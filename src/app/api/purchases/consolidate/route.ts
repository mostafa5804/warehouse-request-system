import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizePersianText, toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode, nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const awaitingRequests = await prisma.materialRequest.findMany({
    where: {
      purchaseMode: "AWAITING_CONSOLIDATION",
      purchaseRequestId: null,
      isArchived: false,
      status: { notIn: ["REJECTED", "COMPLETED"] },
    },
    include: {
      department: true,
      requester: { select: { id: true, fullName: true } },
      items: {
        where: { shortageQty: { gt: 0 } },
        orderBy: { rowNumber: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const filteredRequests = awaitingRequests
    .map((req) => ({
      ...req,
      items: req.items
        .map((item) => ({
          ...item,
          remainingShortageQty: Number(
            Math.max(0, item.shortageQty - item.receivedFromPurchaseQty).toFixed(4)
          ),
        }))
        .filter((item) => item.remainingShortageQty > 0.0001),
    }))
    .filter((req) => req.items.length > 0);

  return NextResponse.json({ requests: filteredRequests });
}

const consolidateSchema = z.object({
  requestIds: z.array(z.string().min(1)).min(1, "حداقل یک درخواست را برای تجمیع انتخاب کنید"),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط سرپرست انبار مجاز به صدور برگه خرید تجمیعی است" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = consolidateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();
    const uniqueRequestIds = Array.from(new Set(parsed.data.requestIds));

    const { createdPurchase, requestCount } = await prisma.$transaction(async (tx) => {
      const requests = await tx.materialRequest.findMany({
        where: {
          id: { in: uniqueRequestIds },
          purchaseMode: "AWAITING_CONSOLIDATION",
          purchaseRequestId: null,
          isArchived: false,
          status: { notIn: ["REJECTED", "COMPLETED"] },
        },
        include: {
          department: true,
          items: {
            where: { shortageQty: { gt: 0 } },
            orderBy: { rowNumber: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
      });

      if (requests.length === 0) {
        throw new Error("درخواست معتبری برای تجمیع یافت نشد");
      }

      // Merge remaining shortage items with normalized description + unit
      const mergedMap = new Map<
        string,
        {
          description: string;
          unit: string;
          totalQty: number;
          sourceLabels: string[];
          allocations: Array<{ materialRequestItemId: string; allocatedQty: number }>;
        }
      >();

      const validRequestIds = new Set<string>();

      for (const r of requests) {
        for (const item of r.items) {
          const remainingShortage = Number(
            Math.max(0, item.shortageQty - item.receivedFromPurchaseQty).toFixed(4)
          );
          if (remainingShortage <= 0.0001) continue;
          validRequestIds.add(r.id);

          const key = `${normalizePersianText(item.description)}__${normalizePersianText(
            item.unit
          )}`;
          const existing = mergedMap.get(key);
          const label = `${r.requestNumber} (${r.department.name}: ${remainingShortage})`;
          if (existing) {
            existing.totalQty = Number((existing.totalQty + remainingShortage).toFixed(4));
            existing.sourceLabels.push(label);
            existing.allocations.push({
              materialRequestItemId: item.id,
              allocatedQty: remainingShortage,
            });
          } else {
            mergedMap.set(key, {
              description: item.description.trim(),
              unit: item.unit.trim(),
              totalQty: remainingShortage,
              sourceLabels: [label],
              allocations: [
                {
                  materialRequestItemId: item.id,
                  allocatedQty: remainingShortage,
                },
              ],
            });
          }
        }
      }

      const mergedItems = Array.from(mergedMap.values());
      const activeRequests = requests.filter((r) => validRequestIds.has(r.id));
      if (mergedItems.length === 0 || activeRequests.length === 0) {
        throw new Error("هیچ قلم دارای کسری باقیمانده در درخواست‌های انتخاب‌شده وجود ندارد");
      }

      const reqNumbers = activeRequests.map((r) => r.requestNumber).join("، ");
      const purchaseNumber = await nextDocumentNumber(tx, "PUR");

      const pr = await tx.purchaseRequest.create({
        data: {
          purchaseNumber,
          documentCode: settings?.purchaseFormCode || "FM 225-041",
          jalaliDate,
          isConsolidated: activeRequests.length > 1,
          sourceRequestNumbers: reqNumbers,
          materialRequestId: activeRequests[0].id,
          departmentId: activeRequests[0].departmentId,
          requesterId: user.id,
          createdById: user.id,
          status: "PENDING_SITE_APPROVAL",
          notes:
            parsed.data.notes ||
            `برگه خرید تجمیعی انبار برای درخواست‌های: ${reqNumbers}`,
          items: {
            create: mergedItems.map((mi, idx) => ({
              materialRequestItemId: mi.allocations[0]?.materialRequestItemId || null,
              rowNumber: idx + 1,
              description: mi.description,
              unit: mi.unit,
              initialShortageQty: mi.totalQty,
              requiredQty: mi.totalQty,
              notes: mi.sourceLabels.join(" + "),
              allocations: {
                create: mi.allocations,
              },
            })),
          },
          approvals: {
            create: {
              userId: user.id,
              role: "REQUESTER",
              signerName: `${user.fullName} (تجمیع انبار)`,
              action: "SUBMITTED",
              comment: `تجمیع درخواست‌های ${reqNumbers}`,
              signatureDataUrl: user.signatureDataUrl,
              verificationCode: generateVerificationCode(),
              jalaliDateTime,
            },
          },
        },
        include: { items: true },
      });

      const activeIds = activeRequests.map((r) => r.id);
      const claimed = await tx.materialRequest.updateMany({
        where: {
          id: { in: activeIds },
          purchaseRequestId: null,
          purchaseMode: "AWAITING_CONSOLIDATION",
          isArchived: false,
          status: { notIn: ["REJECTED", "COMPLETED"] },
        },
        data: {
          purchaseRequestId: pr.id,
          purchaseMode: activeRequests.length > 1 ? "CONSOLIDATED" : "INDIVIDUAL",
        },
      });

      if (claimed.count !== activeIds.length) {
        throw new Error(
          "یک یا چند درخواست هم‌زمان در برگه خرید دیگری ثبت شده است؛ لطفاً صفحه را تازه‌سازی کنید."
        );
      }

      await tx.auditLog.create({
        data: {
          entityType: "PURCHASE_REQUEST",
          entityId: purchaseNumber,
          materialRequestId: activeRequests[0].id,
          userId: user.id,
          action: "CREATE_CONSOLIDATED_PURCHASE",
          details: `صدور برگه خرید تجمیعی ${purchaseNumber} از ${activeRequests.length} برگ درخواست (${reqNumbers}) توسط ${user.fullName} و ارسال جهت تایید سرپرست کارگاه`,
          jalaliDateTime,
        },
      });

      return { createdPurchase: pr, requestCount: activeRequests.length };
    });

    await sendNotifications({
      roles: ["SITE_SUPERVISOR"],
      title: `تایید برگه خرید تجمیعی (${createdPurchase.purchaseNumber})`,
      message: `انباردار برگه خرید تجمیعی ${createdPurchase.purchaseNumber} (شامل ${createdPurchase.items.length} قلم از ${requestCount} درخواست) صادر کرد و منتظر تایید شماست.`,
      link: `/purchases/${createdPurchase.id}`,
    });

    return NextResponse.json({ purchase: createdPurchase }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در صدور برگه خرید تجمیعی";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
