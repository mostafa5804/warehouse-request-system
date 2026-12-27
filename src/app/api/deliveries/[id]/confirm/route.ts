import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";
import { recalculateMaterialRequestStatus } from "@/lib/workflow";
import { sendNotifications } from "@/lib/notifications";

const DELIVERABLE_STATUSES = [
  "READY_FOR_DELIVERY",
  "PARTIAL_STOCK_AND_PURCHASE",
  "PARTIALLY_DELIVERED",
];

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;

  const delivery = await prisma.deliveryRecord.findUnique({
    where: { id },
    include: {
      materialRequest: true,
      items: true,
    },
  });

  if (!delivery) {
    return NextResponse.json({ error: "حواله تحویل یافت نشد" }, { status: 404 });
  }

  if (
    !["ADMIN", "SITE_SUPERVISOR"].includes(user.role) &&
    delivery.materialRequest.requesterId !== user.id
  ) {
    return NextResponse.json(
      { error: "فقط درخواست‌کننده اصلی مجاز به تایید دریافت این حواله است" },
      { status: 403 }
    );
  }

  if (delivery.status !== "PENDING_CONFIRMATION") {
    return NextResponse.json(
      { error: "این تحویل قبلاً تایید شده یا در انتظار تایید نیست" },
      { status: 400 }
    );
  }

  if (!DELIVERABLE_STATUSES.includes(delivery.materialRequest.status)) {
    return NextResponse.json(
      { error: "درخواست مرتبط در وضعیت قابل تحویل قرار ندارد" },
      { status: 400 }
    );
  }

  const jalaliDateTime = toJalaliDateTime();

  const txResult = await prisma.$transaction(async (tx) => {
    const freshRequest = await tx.materialRequest.findUnique({
      where: { id: delivery.materialRequestId },
      select: { status: true },
    });
    if (!freshRequest || !DELIVERABLE_STATUSES.includes(freshRequest.status)) {
      return {
        error: "درخواست مرتبط در وضعیت قابل تحویل قرار ندارد",
        status: 400,
      } as const;
    }

    const claimed = await tx.deliveryRecord.updateMany({
      where: { id, status: "PENDING_CONFIRMATION" },
      data: {
        status: "CONFIRMED",
        confirmedById: user.id,
        confirmedAt: new Date(),
        confirmedJalaliDate: jalaliDateTime,
        receiverSignatureDataUrl:
          delivery.receiverSignatureDataUrl || user.signatureDataUrl,
      },
    });

    if (claimed.count !== 1) {
      return { error: "این تحویل قبلاً تایید شده است", status: 400 } as const;
    }

    for (const item of delivery.items) {
      await tx.materialRequestItem.update({
        where: { id: item.materialRequestItemId },
        data: { deliveredQty: { increment: item.quantity } },
      });
    }

    const updatedStatus = await recalculateMaterialRequestStatus(
      tx,
      delivery.materialRequestId
    );

    await tx.auditLog.create({
      data: {
        entityType: "DELIVERY",
        entityId: delivery.deliveryNumber,
        materialRequestId: delivery.materialRequestId,
        userId: user.id,
        action: "CONFIRM_DELIVERY",
        details: `تایید دریافت حواله ${delivery.deliveryNumber} توسط ${user.fullName}`,
        jalaliDateTime,
      },
    });

    return { nextStatus: updatedStatus } as const;
  });

  if ("error" in txResult) {
    return NextResponse.json({ error: txResult.error }, { status: txResult.status });
  }

  await sendNotifications({
    userIds: [delivery.deliveredById],
    title: `تایید دریافت حواله ${delivery.deliveryNumber}`,
    message: `${user.fullName} دریافت اقلام حواله ${delivery.deliveryNumber} را تایید کرد.`,
    link: `/requests/${delivery.materialRequestId}`,
  });

  return NextResponse.json({ ok: true, requestStatus: txResult.nextStatus });
}
