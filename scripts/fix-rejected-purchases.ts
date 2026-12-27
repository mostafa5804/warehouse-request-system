import { PrismaClient } from "@prisma/client";
import { recalculateMaterialRequestStatus } from "../src/lib/workflow";

const prisma = new PrismaClient();

async function main() {
  const rejectedPurchases = await prisma.purchaseRequest.findMany({
    where: { status: "REJECTED" },
    include: {
      items: {
        include: {
          allocations: {
            include: { materialRequestItem: true },
          },
        },
      },
      materialRequests: { select: { id: true, requestNumber: true, status: true } },
    },
  });

  let fixedCount = 0;

  for (const purchase of rejectedPurchases) {
    const linkedMrIds = new Set<string>();
    if (purchase.materialRequestId) linkedMrIds.add(purchase.materialRequestId);
    for (const mr of purchase.materialRequests) linkedMrIds.add(mr.id);
    for (const item of purchase.items) {
      for (const alloc of item.allocations) {
        if (alloc.materialRequestItem?.requestId) {
          linkedMrIds.add(alloc.materialRequestItem.requestId);
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const item of purchase.items) {
        for (const alloc of item.allocations) {
          const mri = alloc.materialRequestItem;
          if (!mri) continue;
          const remaining = mri.shortageQty - mri.receivedFromPurchaseQty;
          if (remaining <= 0.0001) continue;

          const cancelledQty = Math.min(
            remaining,
            Math.max(0, alloc.allocatedQty - alloc.receivedQty)
          );
          const nextShortage = Math.max(
            mri.receivedFromPurchaseQty,
            Number((mri.shortageQty - cancelledQty).toFixed(4))
          );
          const nextApproved = Math.max(
            mri.deliveredQty,
            Number((mri.availableQty + nextShortage).toFixed(4))
          );
          await tx.materialRequestItem.update({
            where: { id: mri.id },
            data: {
              shortageQty: nextShortage,
              approvedQty: nextApproved,
            },
          });
        }
      }

      for (const mrId of linkedMrIds) {
        const mr = await tx.materialRequest.findUnique({
          where: { id: mrId },
          include: { items: true },
        });
        if (!mr || mr.status === "COMPLETED" || mr.status === "REJECTED") continue;

        const nextStatus = await recalculateMaterialRequestStatus(tx, mrId);
        const totalDel = mr.items.reduce((s, it) => s + it.deliveredQty, 0);
        const totalReady = mr.items.reduce(
          (s, it) =>
            s + Math.max(0, it.availableQty + it.receivedFromPurchaseQty - it.deliveredQty),
          0
        );
        if (totalDel <= 0.0001 && totalReady <= 0.0001 && nextStatus === "COMPLETED") {
          await tx.materialRequest.update({
            where: { id: mrId },
            data: {
              status: "REJECTED",
              rejectionReason:
                purchase.rejectionReason ||
                `برگه خرید ${purchase.purchaseNumber} توسط سرپرست کارگاه رد شد`,
            },
          });
        }
        fixedCount++;
        console.log(`Fixed MaterialRequest ${mr.requestNumber} -> ${nextStatus}`);
      }
    });
  }

  console.log(`Done. Fixed ${fixedCount} stuck request(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
