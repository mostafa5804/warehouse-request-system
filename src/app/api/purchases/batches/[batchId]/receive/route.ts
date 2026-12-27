import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";
import { recalculateMaterialRequestStatus } from "@/lib/workflow";
import { sendNotifications } from "@/lib/notifications";

export async function POST(
  _req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط سرپرست انبار مجاز به تایید رسید ورود خرید است" },
      { status: 403 }
    );
  }

  const { batchId } = await context.params;
  const jalaliDateTime = toJalaliDateTime();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingCheck = await tx.purchaseBatch.findUnique({
        where: { id: batchId },
        select: { id: true, status: true },
      });

      if (!existingCheck) {
        throw new Error("NOT_FOUND");
      }

      const claimed = await tx.purchaseBatch.updateMany({
        where: { id: batchId, status: "PENDING_WAREHOUSE_RECEIPT" },
        data: {
          status: "CONFIRMED_BY_WAREHOUSE",
          confirmedById: user.id,
          confirmedAt: new Date(),
          confirmedJalaliDate: jalaliDateTime,
        },
      });

      if (claimed.count === 0) {
        throw new Error("ALREADY_CONFIRMED");
      }

      const batch = await tx.purchaseBatch.findUnique({
        where: { id: batchId },
        include: {
          purchaseRequest: {
            include: {
              materialRequests: { select: { id: true, requesterId: true } },
            },
          },
          items: {
            include: {
              purchaseRequestItem: {
                include: {
                  allocations: {
                    include: {
                      materialRequestItem: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!batch) {
        throw new Error("NOT_FOUND");
      }

      const touchedRequestIds = new Set<string>();

      for (const bi of batch.items) {
        await tx.purchaseRequestItem.update({
          where: { id: bi.purchaseRequestItemId },
          data: { receivedByWarehouseQty: { increment: bi.quantity } },
        });

        const allocations = bi.purchaseRequestItem.allocations;
        if (allocations.length > 0) {
          let remainingToDistribute = bi.quantity;
          for (const alloc of allocations) {
            if (remainingToDistribute <= 0.0001) break;
            const stillNeeded = Math.max(0, alloc.allocatedQty - alloc.receivedQty);
            const give = Number(Math.min(remainingToDistribute, stillNeeded).toFixed(4));

            if (give > 0) {
              await tx.purchaseItemAllocation.update({
                where: { id: alloc.id },
                data: { receivedQty: { increment: give } },
              });
              await tx.materialRequestItem.update({
                where: { id: alloc.materialRequestItemId },
                data: { receivedFromPurchaseQty: { increment: give } },
              });
              touchedRequestIds.add(alloc.materialRequestItem.requestId);
              remainingToDistribute = Number((remainingToDistribute - give).toFixed(4));
            }
          }
        } else if (bi.purchaseRequestItem.materialRequestItemId) {
          // Legacy fallback if no allocation record existed
          const mri = await tx.materialRequestItem.update({
            where: { id: bi.purchaseRequestItem.materialRequestItemId },
            data: { receivedFromPurchaseQty: { increment: bi.quantity } },
          });
          touchedRequestIds.add(mri.requestId);
        }
      }

      for (const mr of batch.purchaseRequest.materialRequests) {
        touchedRequestIds.add(mr.id);
      }
      if (batch.purchaseRequest.materialRequestId) {
        touchedRequestIds.add(batch.purchaseRequest.materialRequestId);
      }

      const allPurchaseItems = await tx.purchaseRequestItem.findMany({
        where: { purchaseRequestId: batch.purchaseRequestId },
      });
      const allReceived = allPurchaseItems.every(
        (i) => i.receivedByWarehouseQty >= i.requiredQty - 0.0001
      );
      const allPurchased = allPurchaseItems.every(
        (i) => i.purchasedQty >= i.requiredQty - 0.0001
      );

      const nextPurchaseStatus = allReceived
        ? "COMPLETED"
        : allPurchased
        ? "DELIVERED_TO_WAREHOUSE"
        : "PARTIALLY_DELIVERED";

      await tx.purchaseRequest.update({
        where: { id: batch.purchaseRequestId },
        data: { status: nextPurchaseStatus },
      });

      let lastRequestStatus = "";
      for (const reqId of touchedRequestIds) {
        lastRequestStatus = await recalculateMaterialRequestStatus(tx, reqId);
      }

      await tx.auditLog.create({
        data: {
          entityType: "PURCHASE_REQUEST",
          entityId: batch.batchNumber,
          materialRequestId: batch.purchaseRequest.materialRequestId,
          userId: user.id,
          action: "CONFIRM_WAREHOUSE_RECEIPT",
          details: `تایید رسید ورود کالای خریداری‌شده (${batch.batchNumber}) به انبار توسط ${user.fullName}. اقلام آماده تحویل هستند.`,
          jalaliDateTime,
        },
      });

      return {
        nextPurchaseStatus,
        nextRequestStatus: lastRequestStatus,
        batchNumber: batch.batchNumber,
        purchaseRequestId: batch.purchaseRequestId,
        purchaseNumber: batch.purchaseRequest.purchaseNumber,
        createdById: batch.createdById,
        materialRequests: batch.purchaseRequest.materialRequests,
      };
    });

    const reqByUser = new Map<string, string[]>();
    for (const mr of result.materialRequests) {
      const list = reqByUser.get(mr.requesterId) ?? [];
      list.push(mr.id);
      reqByUser.set(mr.requesterId, list);
    }
    for (const [requesterId, mrIds] of reqByUser.entries()) {
      await sendNotifications({
        userIds: [requesterId],
        title: `اقلام خریداری‌شده آماده تحویل است (${result.purchaseNumber})`,
        message: `انباردار رسید اقلام خریداری‌شده (${result.batchNumber}) را تایید کرد. جهت تحویل کالا به انبار مراجعه کنید.`,
        link: mrIds.length === 1 ? `/requests/${mrIds[0]}` : "/requests",
      });
    }

    await sendNotifications({
      userIds: [result.createdById],
      title: `تایید رسید انبار برای ${result.batchNumber}`,
      message: `${user.fullName} دریافت اقلام خریداری‌شده در نوبت ${result.batchNumber} را تایید کرد.`,
      link: `/purchases/${result.purchaseRequestId}`,
    });

    return NextResponse.json({
      ok: true,
      nextPurchaseStatus: result.nextPurchaseStatus,
      nextRequestStatus: result.nextRequestStatus,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return NextResponse.json({ error: "نوبت خرید یافت نشد" }, { status: 404 });
    }
    if (err instanceof Error && err.message === "ALREADY_CONFIRMED") {
      return NextResponse.json(
        { error: "رسید این نوبت خرید قبلاً توسط انبار تایید شده است" },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : "خطا در تایید رسید ورود انبار";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
