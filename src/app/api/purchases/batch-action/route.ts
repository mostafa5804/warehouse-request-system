import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode } from "@/lib/sequence";
import { recalculateMaterialRequestStatus } from "@/lib/workflow";
import { sendNotifications } from "@/lib/notifications";

const batchPurchaseSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, "حداقل یک برگه خرید انتخاب کنید").max(50),
  action: z.enum(["APPROVE"]),
  comment: z.string().trim().max(500).optional(),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به تایید گروهی برگه‌های خرید هستند" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = batchPurchaseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const { ids, comment } = parsed.data;
    const jalaliDateTime = toJalaliDateTime();

    const purchases = await prisma.purchaseRequest.findMany({
      where: {
        id: { in: ids },
        isArchived: false,
      },
      include: {
        materialRequests: { select: { id: true } },
        items: {
          include: {
            allocations: {
              include: {
                materialRequestItem: { select: { requestId: true } },
              },
            },
          },
        },
      },
    });

    let processed = 0;
    let skipped = Math.max(0, ids.length - purchases.length);
    let defaultProcCount = 0;
    const assignedNotifyMap = new Map<string, string[]>();

    for (const pur of purchases) {
      if (pur.status !== "PENDING_SITE_APPROVAL") {
        skipped++;
        continue;
      }

      const didProcess = await prisma.$transaction(async (tx) => {
        const claimed = await tx.purchaseRequest.updateMany({
          where: {
            id: pur.id,
            status: "PENDING_SITE_APPROVAL",
            isArchived: false,
          },
          data: {
            status: "OPEN",
            rejectionReason: null,
          },
        });

        if (claimed.count === 0) {
          return false;
        }

        await tx.approvalRecord.create({
          data: {
            purchaseRequestId: pur.id,
            userId: user.id,
            role: "SITE_SUPERVISOR",
            signerName: user.fullName,
            action: "APPROVED",
            comment: comment || "تایید گروهی برگه خرید",
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });

        const linkedMrIds = new Set<string>();
        if (pur.materialRequestId) linkedMrIds.add(pur.materialRequestId);
        for (const mr of pur.materialRequests) linkedMrIds.add(mr.id);
        for (const item of pur.items) {
          for (const alloc of item.allocations) {
            if (alloc.materialRequestItem?.requestId) {
              linkedMrIds.add(alloc.materialRequestItem.requestId);
            }
          }
        }
        for (const mrId of linkedMrIds) {
          await recalculateMaterialRequestStatus(tx, mrId);
        }

        await tx.auditLog.create({
          data: {
            entityType: "PURCHASE_REQUEST",
            entityId: pur.purchaseNumber,
            materialRequestId: pur.materialRequestId,
            userId: user.id,
            action: "APPROVE_PURCHASE",
            details: `تایید گروهی برگه خرید ${pur.purchaseNumber} توسط ${user.fullName}${
              comment ? ` — ${comment}` : ""
            }`,
            jalaliDateTime,
          },
        });

        return true;
      });

      if (didProcess) {
        processed++;
        if (pur.customBuyerEnabled && pur.assignedBuyerId) {
          const arr = assignedNotifyMap.get(pur.assignedBuyerId) || [];
          arr.push(pur.purchaseNumber);
          assignedNotifyMap.set(pur.assignedBuyerId, arr);
        } else {
          defaultProcCount++;
        }
      } else {
        skipped++;
      }
    }

    if (defaultProcCount > 0) {
      await sendNotifications({
        roles: ["PROCUREMENT"],
        excludeUserId: user.id,
        title: `تایید گروهی ${defaultProcCount} برگه خرید`,
        message: `${user.fullName} تعداد ${defaultProcCount} برگه خرید را به‌صورت گروهی تایید و برای خرید باز کرد.`,
        link: "/purchases",
      });
    }
    for (const [buyerId, nums] of assignedNotifyMap.entries()) {
      await sendNotifications({
        userIds: [buyerId],
        excludeUserId: user.id,
        title: `تایید ${nums.length} برگه خرید ارجاع‌شده به شما`,
        message: `${user.fullName} برگه(های) خرید ${nums.join("، ")} ارجاع‌شده به شما را تایید کرد.`,
        link: "/purchases?scope=assigned",
      });
    }

    return NextResponse.json({ ok: true, processed, skipped });
  } catch (err) {
    console.error("Batch purchase action error:", err);
    return NextResponse.json({ error: "خطا در تایید گروهی خرید" }, { status: 500 });
  }
}
