import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode, nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

const batchSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, "حداقل یک درخواست انتخاب کنید").max(50),
  action: z.enum(["APPROVE", "APPROVE_DIRECT_FINANCE"]),
  comment: z.string().trim().max(500).optional(),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به تایید گروهی هستند" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const { ids, action, comment } = parsed.data;
    const uniqueIds = Array.from(new Set(ids));
    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const activeWarehouseUser =
      action === "APPROVE_DIRECT_FINANCE"
        ? await prisma.user.findFirst({
            where: { role: "WAREHOUSE_SUPERVISOR", isActive: true },
            select: { id: true, fullName: true, signatureDataUrl: true },
          })
        : null;

    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();

    const requests = await prisma.materialRequest.findMany({
      where: { id: { in: uniqueIds } },
      include: {
        items: { orderBy: { rowNumber: "asc" } },
        department: true,
        approvals: true,
      },
    });

    const pendingStatuses = [
      "PENDING_UNIT_SUPERVISOR",
      "PENDING_SUPPORT_SUPERVISOR",
      "PENDING_SITE_SUPERVISOR",
    ];

    let processed = 0;
    let skipped = Math.max(0, uniqueIds.length - requests.length);
    const createdPurchaseNumbers: string[] = [];
    const affectedRequesterIds = new Set<string>();

    for (const request of requests) {
      if (request.isArchived || !pendingStatuses.includes(request.status)) {
        skipped++;
        continue;
      }

      if (action === "APPROVE_DIRECT_FINANCE" && request.purchaseRequestId) {
        skipped++;
        continue;
      }

      const totalApprovedQty = request.items.reduce(
        (sum, item) => sum + Math.max(0, item.approvedQty ?? item.requestedQty),
        0
      );
      if (totalApprovedQty <= 0) {
        skipped++;
        continue;
      }

      if (action === "APPROVE") {
        const didProcess = await prisma.$transaction(async (tx) => {
          const claimed = await tx.materialRequest.updateMany({
            where: {
              id: request.id,
              isArchived: false,
              status: { in: pendingStatuses },
            },
            data: { status: "PENDING_WAREHOUSE_REVIEW", rejectionReason: null },
          });
          if (claimed.count !== 1) return false;

          for (const item of request.items) {
            await tx.materialRequestItem.update({
              where: { id: item.id },
              data: { approvedQty: Math.max(0, item.approvedQty ?? item.requestedQty) },
            });
          }
          await tx.approvalRecord.create({
            data: {
              materialRequestId: request.id,
              userId: user.id,
              role: "SITE_SUPERVISOR",
              signerName: user.fullName,
              action: "APPROVED",
              comment: comment || "تایید گروهی سرپرست کارگاه",
              signatureDataUrl: user.signatureDataUrl,
              verificationCode: generateVerificationCode(),
              jalaliDateTime,
            },
          });
          await tx.auditLog.create({
            data: {
              entityType: "MATERIAL_REQUEST",
              entityId: request.requestNumber,
              materialRequestId: request.id,
              userId: user.id,
              action: "BATCH_APPROVE_REQUEST",
              details: `تایید گروهی توسط ${user.fullName} و ارسال به انبار`,
              jalaliDateTime,
            },
          });
          return true;
        });

        if (!didProcess) {
          skipped++;
          continue;
        }
        processed++;
        affectedRequesterIds.add(request.requesterId);
      } else {
        // APPROVE_DIRECT_FINANCE
        const createdPurNumber = await prisma.$transaction(async (tx) => {
          const claimed = await tx.materialRequest.updateMany({
            where: {
              id: request.id,
              isArchived: false,
              status: { in: pendingStatuses },
              purchaseRequestId: null,
            },
            data: {
              status: "COMPLETED",
              rejectionReason: null,
              purchaseMode: "INDIVIDUAL",
            },
          });
          if (claimed.count !== 1) return null;

          const whUserId = activeWarehouseUser?.id || user.id;
          const whFullName = activeWarehouseUser?.fullName || "سرپرست انبار";
          const whSig = activeWarehouseUser?.signatureDataUrl || null;

          const approvedItems: Array<{
            id: string;
            description: string;
            unit: string;
            qty: number;
            notes: string | null;
          }> = [];

          for (const item of request.items) {
            const qty = Math.max(0, item.approvedQty ?? item.requestedQty);
            await tx.materialRequestItem.update({
              where: { id: item.id },
              data: {
                approvedQty: qty,
                availableQty: 0,
                shortageQty: qty,
                receivedFromPurchaseQty: qty,
                deliveredQty: qty,
              },
            });
            if (qty > 0) {
              approvedItems.push({
                id: item.id,
                description: item.description,
                unit: item.unit,
                qty,
                notes: item.notes,
              });
            }
          }

          const purchaseNumber = await nextDocumentNumber(tx, "PUR");
          const batchNumber = await nextDocumentNumber(tx, "GRN");
          const requesterApproval = request.approvals.find((a) => a.role === "REQUESTER");

          const purApprovals: Array<{
            userId: string;
            role: string;
            signerName: string;
            action: string;
            comment: string | null;
            signatureDataUrl: string | null;
            verificationCode: string;
            jalaliDateTime: string;
          }> = [];
          if (requesterApproval) {
            purApprovals.push({
              userId: requesterApproval.userId,
              role: "REQUESTER",
              signerName: requesterApproval.signerName,
              action: "SUBMITTED",
              comment: `درخواست اولیه ${request.requestNumber}`,
              signatureDataUrl: requesterApproval.signatureDataUrl,
              verificationCode: requesterApproval.verificationCode,
              jalaliDateTime: requesterApproval.jalaliDateTime,
            });
          }
          purApprovals.push({
            userId: whUserId,
            role: "WAREHOUSE_SUPERVISOR",
            signerName: whFullName,
            action: "CHECKED",
            comment: "تایید گروهی و ارسال مستقیم به مالی",
            signatureDataUrl: whSig,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          });
          purApprovals.push({
            userId: user.id,
            role: "SITE_SUPERVISOR",
            signerName: user.fullName,
            action: "APPROVED",
            comment: comment || "تایید گروهی و ارسال مستقیم به امور مالی",
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          });

          const pur = await tx.purchaseRequest.create({
            data: {
              purchaseNumber,
              documentCode: settings?.purchaseFormCode || "FM 225-041",
              jalaliDate,
              isConsolidated: false,
              sourceRequestNumbers: request.requestNumber,
              materialRequestId: request.id,
              departmentId: request.departmentId,
              requesterId: request.requesterId,
              createdById: user.id,
              status: "COMPLETED",
              notes: `تایید گروهی و ارسال مستقیم به امور مالی (${request.requestNumber})`,
              items: {
                create: approvedItems.map((ai, idx) => ({
                  materialRequestItemId: ai.id,
                  rowNumber: idx + 1,
                  description: ai.description,
                  unit: ai.unit,
                  initialShortageQty: ai.qty,
                  requiredQty: ai.qty,
                  purchasedQty: ai.qty,
                  receivedByWarehouseQty: ai.qty,
                  notes: ai.notes,
                  allocations: {
                    create: {
                      materialRequestItemId: ai.id,
                      allocatedQty: ai.qty,
                      receivedQty: ai.qty,
                    },
                  },
                })),
              },
              approvals: { create: purApprovals },
            },
            include: { items: true },
          });

          await tx.purchaseBatch.create({
            data: {
              purchaseRequestId: pur.id,
              batchNumber,
              createdById: user.id,
              notes: `ارسال گروهی مستقیم به امور مالی توسط ${user.fullName}`,
              jalaliDate,
              status: "CONFIRMED_BY_WAREHOUSE",
              confirmedById: whUserId,
              confirmedAt: new Date(),
              confirmedJalaliDate: jalaliDateTime,
              financeStatus: "PENDING_REVIEW",
              items: {
                create: pur.items.map((pi) => ({
                  purchaseRequestItemId: pi.id,
                  quantity: pi.requiredQty,
                })),
              },
            },
          });

          await tx.approvalRecord.create({
            data: {
              materialRequestId: request.id,
              userId: whUserId,
              role: "WAREHOUSE_SUPERVISOR",
              signerName: whFullName,
              action: "CHECKED",
              comment: "درج خودکار امضا (تایید گروهی مستقیم به مالی)",
              signatureDataUrl: whSig,
              verificationCode: generateVerificationCode(),
              jalaliDateTime,
            },
          });

          await tx.approvalRecord.create({
            data: {
              materialRequestId: request.id,
              userId: user.id,
              role: "SITE_SUPERVISOR",
              signerName: user.fullName,
              action: "APPROVED",
              comment: comment || "تایید گروهی و ارسال مستقیم به امور مالی",
              signatureDataUrl: user.signatureDataUrl,
              verificationCode: generateVerificationCode(),
              jalaliDateTime,
            },
          });

          await tx.materialRequest.update({
            where: { id: request.id },
            data: { purchaseRequestId: pur.id },
          });

          await tx.auditLog.create({
            data: {
              entityType: "MATERIAL_REQUEST",
              entityId: request.requestNumber,
              materialRequestId: request.id,
              userId: user.id,
              action: "BATCH_APPROVE_DIRECT_FINANCE",
              details: `تایید گروهی و ارسال مستقیم به امور مالی توسط ${user.fullName} (برگه خرید ${purchaseNumber})`,
              jalaliDateTime,
            },
          });

          return purchaseNumber;
        });

        if (!createdPurNumber) {
          skipped++;
          continue;
        }
        createdPurchaseNumbers.push(createdPurNumber);
        processed++;
        affectedRequesterIds.add(request.requesterId);
      }
    }

    if (processed > 0) {
      await sendNotifications({
        roles: action === "APPROVE_DIRECT_FINANCE" ? ["FINANCE"] : ["WAREHOUSE_SUPERVISOR"],
        excludeUserId: user.id,
        title:
          action === "APPROVE_DIRECT_FINANCE"
            ? `ارسال گروهی ${processed} سند به امور مالی`
            : `تایید گروهی ${processed} درخواست کالا`,
        message: `${user.fullName} تعداد ${processed} درخواست را به‌صورت گروهی تایید و ارسال کرد.`,
        link: action === "APPROVE_DIRECT_FINANCE" ? "/finance" : "/requests",
      });

      if (affectedRequesterIds.size > 0) {
        await sendNotifications({
          userIds: Array.from(affectedRequesterIds),
          excludeUserId: user.id,
          title:
            action === "APPROVE_DIRECT_FINANCE"
              ? "تایید و ارسال مستقیم درخواست شما به امور مالی"
              : "تایید درخواست کالای شما",
          message:
            action === "APPROVE_DIRECT_FINANCE"
              ? `${user.fullName} درخواست کالای شما را به‌صورت گروهی تایید و مختومه کرد و مستقیم به امور مالی ارسال نمود.`
              : `${user.fullName} درخواست کالای شما را به‌صورت گروهی تایید و جهت بررسی موجودی به انبار ارسال کرد.`,
          link: "/requests",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      processed,
      skipped,
      createdPurchaseNumbers,
    });
  } catch (err) {
    console.error("Batch request action error:", err);
    return NextResponse.json({ error: "خطا در اجرای عملیات گروهی" }, { status: 500 });
  }
}
