import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  let removedPremature = 0;
  let fixedFinalized = 0;

  const advances = await prisma.advanceRequest.findMany({
    where: { purchaseRequestId: { not: null } },
  });

  for (const adv of advances) {
    if (!adv.purchaseRequestId) continue;
    if (adv.status !== "PAID") {
      await prisma.advanceRequest.update({
        where: { id: adv.id },
        data: { purchaseRequestId: null },
      });
      await prisma.purchaseRequest
        .delete({ where: { id: adv.purchaseRequestId } })
        .catch(() => {});
      removedPremature++;
    } else {
      await prisma.purchaseBatch.updateMany({
        where: { purchaseRequestId: adv.purchaseRequestId },
        data: { financeStatus: "APPROVED" },
      });
      fixedFinalized++;
    }
  }

  const noInvoices = await prisma.noInvoicePurchase.findMany({
    where: { purchaseRequestId: { not: null } },
  });

  for (const f of noInvoices) {
    if (!f.purchaseRequestId) continue;
    if (f.status !== "SETTLED") {
      await prisma.noInvoicePurchase.update({
        where: { id: f.id },
        data: { purchaseRequestId: null },
      });
      await prisma.purchaseRequest
        .delete({ where: { id: f.purchaseRequestId } })
        .catch(() => {});
      removedPremature++;
    } else {
      await prisma.purchaseBatch.updateMany({
        where: { purchaseRequestId: f.purchaseRequestId },
        data: { financeStatus: "APPROVED" },
      });
      fixedFinalized++;
    }
  }

  console.log(
    `Finance sync complete: removed ${removedPremature} premature PurchaseRequest(s), verified ${fixedFinalized} finalized form(s).`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
