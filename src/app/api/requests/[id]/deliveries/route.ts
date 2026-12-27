import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { recalculateMaterialRequestStatus } from "@/lib/workflow";
import { sendNotifications } from "@/lib/notifications";

const DELIVERABLE_STATUSES = [
  "READY_FOR_DELIVERY",
  "PARTIAL_STOCK_AND_PURCHASE",
  "PARTIALLY_DELIVERED",
];

const createDeliverySchema = z.object({
  receiverName: z.string().trim().min(1, "نام تحویل‌گیرنده الزامی است"),
  confirmationMethod: z.enum(["ON_SCREEN_SIGNATURE", "REQUESTER_PANEL"]),
  receiverSignatureDataUrl: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional(),
  closeRequestAfterDelivery: z.boolean().optional().default(false),
  issueExitPermit: z.boolean().optional().default(false),
  exitDriverOrCarrier: z.string().trim().max(150).optional().nullable(),
  exitVehicleType: z.string().trim().max(100).optional().nullable(),
  exitPlateNumber: z.string().trim().max(50).optional().nullable(),
  exitDestinationCompany: z.string().trim().max(200).optional().nullable(),
  items: z
    .array(
      z.object({
        materialRequestItemId: z.string(),
        quantity: z.number().positive("مقدار تحویلی باید بیشتر از صفر باشد"),
      })
    )
    .min(1, "حداقل یک قلم برای تحویل انتخاب کنید"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط سرپرست انبار مجاز به ثبت تحویل کالا است" },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = createDeliverySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات تحویل نامعتبر است" },
        { status: 400 }
      );
    }

    if (
      parsed.data.confirmationMethod === "ON_SCREEN_SIGNATURE" &&
      !parsed.data.receiverSignatureDataUrl
    ) {
      return NextResponse.json(
        { error: "برای تحویل حضوری، ثبت امضای تحویل‌گیرنده روی صفحه الزامی است" },
        { status: 400 }
      );
    }

    // Aggregate duplicate materialRequestItemId entries before stock check & persistence
    const aggregatedMap = new Map<string, number>();
    for (const entry of parsed.data.items) {
      const prev = aggregatedMap.get(entry.materialRequestItemId) || 0;
      aggregatedMap.set(
        entry.materialRequestItemId,
        Number((prev + entry.quantity).toFixed(4))
      );
    }
    const aggregatedItems = Array.from(aggregatedMap.entries()).map(
      ([materialRequestItemId, quantity]) => ({ materialRequestItemId, quantity })
    );

    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();
    const isImmediateConfirm =
      parsed.data.confirmationMethod === "ON_SCREEN_SIGNATURE";
    const shouldCloseAfterDelivery =
      parsed.data.closeRequestAfterDelivery &&
      ["ADMIN", "SITE_SUPERVISOR"].includes(user.role);
    const isEffectiveConfirm = isImmediateConfirm || shouldCloseAfterDelivery;

    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.materialRequest.findUnique({
        where: { id },
        include: {
          department: true,
          items: true,
          approvals: true,
          deliveries: {
            where: { status: "PENDING_CONFIRMATION" },
            include: { items: true },
          },
        },
      });

      if (!request) {
        return { error: "درخواست یافت نشد", status: 404 } as const;
      }

      if (!DELIVERABLE_STATUSES.includes(request.status)) {
        return {
          error: "این درخواست در وضعیت قابل تحویل قرار ندارد",
          status: 400,
        } as const;
      }

      if (shouldCloseAfterDelivery && request.deliveries.length > 0) {
        return {
          error:
            "حواله تحویل تاییدنشده دیگری برای این درخواست وجود دارد. ابتدا حواله‌های باز را تعیین تکلیف کنید.",
          status: 400,
        } as const;
      }

      // Track pending unconfirmed deliveries per item so warehouse doesn't over-deliver
      const pendingByItem = new Map<string, number>();
      for (const del of request.deliveries) {
        for (const di of del.items) {
          pendingByItem.set(
            di.materialRequestItemId,
            Number(((pendingByItem.get(di.materialRequestItemId) || 0) + di.quantity).toFixed(4))
          );
        }
      }

      const itemMap = new Map(request.items.map((i) => [i.id, i]));
      for (const entry of aggregatedItems) {
        const item = itemMap.get(entry.materialRequestItemId);
        if (!item) {
          return { error: "قلم انتخاب‌شده یافت نشد", status: 400 } as const;
        }
        const readyInWarehouse = Number(
          (
            item.availableQty +
            item.receivedFromPurchaseQty -
            item.deliveredQty -
            (pendingByItem.get(item.id) || 0)
          ).toFixed(4)
        );

        if (entry.quantity > readyInWarehouse + 0.0001) {
          return {
            error: `مقدار تحویلی برای «${item.description}» بیشتر از موجودی آماده تحویل (${Math.max(
              0,
              readyInWarehouse
            )} ${item.unit}) است`,
            status: 400,
          } as const;
        }
      }

      const deliveryNumber = await nextDocumentNumber(tx, "DEL");

      const rec = await tx.deliveryRecord.create({
        data: {
          deliveryNumber,
          materialRequestId: id,
          deliveredById: user.id,
          receiverName: parsed.data.receiverName,
          confirmationMethod: parsed.data.confirmationMethod,
          receiverSignatureDataUrl: parsed.data.receiverSignatureDataUrl || null,
          status: isEffectiveConfirm ? "CONFIRMED" : "PENDING_CONFIRMATION",
          confirmedById: isEffectiveConfirm ? user.id : null,
          confirmedAt: isEffectiveConfirm ? new Date() : null,
          confirmedJalaliDate: isEffectiveConfirm ? jalaliDateTime : null,
          jalaliDate,
          notes: parsed.data.notes || null,
          items: {
            create: aggregatedItems.map((entry) => ({
              materialRequestItemId: entry.materialRequestItemId,
              quantity: entry.quantity,
            })),
          },
        },
        include: { items: true },
      });

      if (isEffectiveConfirm) {
        for (const entry of aggregatedItems) {
          await tx.materialRequestItem.update({
            where: { id: entry.materialRequestItemId },
            data: { deliveredQty: { increment: entry.quantity } },
          });
        }

        if (shouldCloseAfterDelivery) {
          for (const item of request.items) {
            const addedNow = aggregatedMap.get(item.id) || 0;
            const totalDelivered = Number((item.deliveredQty + addedNow).toFixed(4));
            const nextAvailable = Math.max(
              0,
              Number((totalDelivered - item.receivedFromPurchaseQty).toFixed(4))
            );
            await tx.materialRequestItem.update({
              where: { id: item.id },
              data: {
                approvedQty: totalDelivered,
                availableQty: nextAvailable,
                shortageQty: 0,
              },
            });
          }
          await tx.materialRequest.update({
            where: { id },
            data: { status: "COMPLETED" },
          });
        } else {
          await recalculateMaterialRequestStatus(tx, id);
        }
      }

      let exitPermit: { id: string; permitNumber: string } | null = null;
      if (parsed.data.issueExitPermit) {
        const permitNumber = await nextDocumentNumber(tx, "EXIT");
        const siteSupApproval = request.approvals.find(
          (a) => a.role === "SITE_SUPERVISOR" && a.action === "APPROVED"
        );
        const createdPermit = await tx.exitPermit.create({
          data: {
            permitNumber,
            jalaliDate,
            sourceType: "DELIVERY",
            sourceReference: `${request.requestNumber} / ${deliveryNumber}`,
            materialRequestId: id,
            issuedById: user.id,
            delivererName: user.fullName,
            receiverName: parsed.data.receiverName,
            receiverSignatureDataUrl: parsed.data.receiverSignatureDataUrl || null,
            driverOrCarrier:
              parsed.data.exitDriverOrCarrier?.trim() || parsed.data.receiverName,
            vehicleType: parsed.data.exitVehicleType?.trim() || null,
            plateNumber: parsed.data.exitPlateNumber?.trim() || null,
            destinationCompany:
              parsed.data.exitDestinationCompany?.trim() || request.department.name,
            siteSupervisorName: siteSupApproval?.signerName || null,
            siteSupervisorSigDataUrl: siteSupApproval?.signatureDataUrl || null,
            status: "PENDING_SECURITY",
            notes: parsed.data.notes || null,
            items: {
              create: aggregatedItems.map((entry, idx) => {
                const it = itemMap.get(entry.materialRequestItemId)!;
                return {
                  rowNumber: idx + 1,
                  description: it.description,
                  quantity: entry.quantity,
                  unit: it.unit,
                };
              }),
            },
          },
        });
        exitPermit = { id: createdPermit.id, permitNumber: createdPermit.permitNumber };
      }

      const exitPermitSuffix = exitPermit
        ? ` (برگ خروج ${exitPermit.permitNumber} برای حراست صادر شد)`
        : "";

      await tx.auditLog.create({
        data: {
          entityType: "DELIVERY",
          entityId: deliveryNumber,
          materialRequestId: id,
          userId: user.id,
          action: isEffectiveConfirm ? "DELIVER_WITH_SIGNATURE" : "DELIVER_PENDING_CONFIRM",
          details: isImmediateConfirm
            ? `تحویل حضوری با شماره ${deliveryNumber} به «${parsed.data.receiverName}» همراه با امضای روی صفحه ثبت و نهایی شد.${
                shouldCloseAfterDelivery ? " (پرونده با مقدار تحویل‌شده مختومه گردید)" : ""
              }${exitPermitSuffix}`
            : isEffectiveConfirm
            ? `حواله تحویل شماره ${deliveryNumber} به نام «${parsed.data.receiverName}» ثبت، تایید و پرونده درخواست توسط ${user.fullName} مختومه گردید.${exitPermitSuffix}`
            : `حواله تحویل شماره ${deliveryNumber} به نام «${parsed.data.receiverName}» ثبت و برای تایید دیجیتال به درخواست‌کننده ارسال شد.${exitPermitSuffix}`,
          jalaliDateTime,
        },
      });

      return {
        rec,
        exitPermit,
        requesterId: request.requesterId,
        requestNumber: request.requestNumber,
      } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const delivery = result.rec;

    await sendNotifications({
      userIds: [result.requesterId],
      title: isEffectiveConfirm
        ? `تحویل کالا ثبت شد (${delivery.deliveryNumber})`
        : `تایید دریافت کالا (${delivery.deliveryNumber})`,
      message: isImmediateConfirm
        ? `اقلام درخواست ${result.requestNumber} با امضای حضوری به ${parsed.data.receiverName} تحویل داده شد.${
            shouldCloseAfterDelivery ? " پرونده درخواست مختومه گردید." : ""
          }`
        : isEffectiveConfirm
        ? `حواله تحویل ${delivery.deliveryNumber} به نام ${parsed.data.receiverName} ثبت و تایید شد و پرونده درخواست ${result.requestNumber} توسط ${user.fullName} مختومه گردید.`
        : `انباردار حواله تحویل ${delivery.deliveryNumber} را ثبت کرد. لطفاً جهت تایید دریافت به صفحه درخواست مراجعه کنید.`,
      link: `/requests/${id}`,
    });

    if (result.exitPermit) {
      await sendNotifications({
        roles: ["SECURITY", "ADMIN"],
        excludeUserId: user.id,
        title: `برگ خروج جدید منتظر تایید حراست (${result.exitPermit.permitNumber})`,
        message: `${user.fullName} برگ خروج ${result.exitPermit.permitNumber} (مربوط به ${result.requestNumber}) را صادر کرد و منتظر تایید حراست است.`,
        link: `/exit-permits/${result.exitPermit.id}`,
      });
    }

    return NextResponse.json(
      { delivery, exitPermit: result.exitPermit },
      { status: 201 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در ثبت تحویل کالا";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
