import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import jalaali from "jalaali-js";

const prisma = new PrismaClient();

function pad2(n) {
  return String(n).padStart(2, "0");
}

function getTehranDateInfo(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const map = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const { jy, jm, jd } = jalaali.toJalaali(
    Number(map.year),
    Number(map.month),
    Number(map.day)
  );
  const hh = Number(map.hour) === 24 ? 0 : Number(map.hour);
  const mm = Number(map.minute);
  return {
    jy,
    jalaliDate: `${jy}/${pad2(jm)}/${pad2(jd)}`,
    jalaliDateTime: `${jy}/${pad2(jm)}/${pad2(jd)} - ${pad2(hh)}:${pad2(mm)}`,
  };
}

async function nextDocNumber(tx, docType, jy) {
  const seq = await tx.documentSequence.upsert({
    where: { docType_jalaliYear: { docType, jalaliYear: jy } },
    update: { lastNumber: { increment: 1 } },
    create: { docType, jalaliYear: jy, lastNumber: 1 },
  });
  return `${docType}-${jy}-${String(seq.lastNumber).padStart(4, "0")}`;
}

async function main() {
  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const fallbackDept = await prisma.department.findFirst({ orderBy: { createdAt: "asc" } });
  if (!fallbackDept) {
    console.log("No department found, skipping backfill.");
    return;
  }

  const info = getTehranDateInfo();
  let createdCount = 0;

  const advances = await prisma.advanceRequest.findMany({
    where: { purchaseRequestId: null },
    include: { createdBy: true },
  });

  for (const adv of advances) {
    await prisma.$transaction(async (tx) => {
      const purchaseNumber = await nextDocNumber(tx, "PUR", info.jy);
      const batchNumber = await nextDocNumber(tx, "GRN", info.jy);
      const amount = adv.approvedAmount ?? adv.requestedAmount;
      const isApprovedOrPaid = adv.status === "APPROVED" || adv.status === "PAID";
      const isPaid = adv.status === "PAID";

      const approvals = [
        {
          userId: adv.createdById,
          role: "REQUESTER",
          signerName: adv.applicantName,
          action: "SUBMITTED",
          comment: `فرم دریافت مساعده ${adv.formNumber}`,
          signatureDataUrl: adv.applicantSignatureDataUrl,
          verificationCode: crypto.randomBytes(4).toString("hex").toUpperCase(),
          jalaliDateTime: info.jalaliDateTime,
        },
      ];
      if (isApprovedOrPaid) {
        approvals.push({
          userId: adv.approvedById || adv.createdById,
          role: "SITE_SUPERVISOR",
          signerName: adv.supervisorName || adv.createdBy.fullName,
          action: "APPROVED",
          comment: `تایید فرم مساعده ${adv.formNumber}`,
          signatureDataUrl: adv.supervisorSignatureDataUrl,
          verificationCode: crypto.randomBytes(4).toString("hex").toUpperCase(),
          jalaliDateTime: info.jalaliDateTime,
        });
      }

      const pur = await tx.purchaseRequest.create({
        data: {
          purchaseNumber,
          documentCode: settings?.purchaseFormCode || "FM 225-041",
          jalaliDate: adv.jalaliDate || info.jalaliDate,
          isConsolidated: false,
          sourceRequestNumbers: adv.formNumber,
          departmentId: adv.createdBy.departmentId || fallbackDept.id,
          requesterId: adv.createdById,
          createdById: adv.createdById,
          status: isApprovedOrPaid ? "COMPLETED" : "PENDING_SITE_APPROVAL",
          notes: `برگه خرید بابت فرم مساعده ${adv.formNumber} — متقاضی: ${adv.applicantName} (${adv.applicantUnit}) — بابت: ${adv.reason}`,
          items: {
            create: [
              {
                rowNumber: 1,
                description: `مساعده ${adv.applicantName} (${adv.applicantUnit}) — بابت: ${adv.reason}`,
                unit: "فقره",
                initialShortageQty: 1,
                requiredQty: 1,
                purchasedQty: 1,
                receivedByWarehouseQty: 1,
                notes: `مبلغ: ${amount.toLocaleString("en-US")} ریال`,
              },
            ],
          },
          approvals: { create: approvals },
        },
        include: { items: true },
      });

      await tx.purchaseBatch.create({
        data: {
          purchaseRequestId: pur.id,
          batchNumber,
          createdById: adv.createdById,
          supplierName: adv.applicantName,
          invoiceNumber: adv.formNumber,
          totalAmount: amount,
          notes: `مربوط به فرم دریافت مساعده ${adv.formNumber}`,
          jalaliDate: adv.jalaliDate || info.jalaliDate,
          status: "CONFIRMED_BY_WAREHOUSE",
          confirmedById: adv.createdById,
          confirmedAt: new Date(),
          confirmedJalaliDate: info.jalaliDateTime,
          financeStatus: isPaid ? "APPROVED" : "PENDING_REVIEW",
          items: {
            create: pur.items.map((pi) => ({
              purchaseRequestItemId: pi.id,
              quantity: pi.requiredQty,
              unitPrice: amount,
            })),
          },
        },
      });

      await tx.advanceRequest.update({
        where: { id: adv.id },
        data: { purchaseRequestId: pur.id },
      });
      createdCount++;
    });
  }

  const noInvoices = await prisma.noInvoicePurchase.findMany({
    where: { purchaseRequestId: null },
    include: { createdBy: true, items: { orderBy: { rowNumber: "asc" } } },
  });

  for (const form of noInvoices) {
    await prisma.$transaction(async (tx) => {
      const purchaseNumber = await nextDocNumber(tx, "PUR", info.jy);
      const batchNumber = await nextDocNumber(tx, "GRN", info.jy);
      const isApprovedOrSettled = form.status === "APPROVED" || form.status === "SETTLED";
      const isSettled = form.status === "SETTLED";

      const approvals = [
        {
          userId: form.createdById,
          role: "REQUESTER",
          signerName: form.requesterName,
          action: "SUBMITTED",
          comment: `فرم خرید بدون فاکتور ${form.formNumber}`,
          signatureDataUrl: form.requesterSignatureDataUrl,
          verificationCode: crypto.randomBytes(4).toString("hex").toUpperCase(),
          jalaliDateTime: info.jalaliDateTime,
        },
      ];
      if (isApprovedOrSettled) {
        approvals.push({
          userId: form.approvedById || form.createdById,
          role: "SITE_SUPERVISOR",
          signerName: form.siteSupervisorName || form.createdBy.fullName,
          action: "APPROVED",
          comment: `تایید خرید بدون فاکتور ${form.formNumber}`,
          signatureDataUrl: form.siteSupervisorSigDataUrl,
          verificationCode: crypto.randomBytes(4).toString("hex").toUpperCase(),
          jalaliDateTime: info.jalaliDateTime,
        });
      }

      const pur = await tx.purchaseRequest.create({
        data: {
          purchaseNumber,
          documentCode: settings?.purchaseFormCode || "FM 225-041",
          jalaliDate: form.jalaliDate || info.jalaliDate,
          isConsolidated: false,
          sourceRequestNumbers: form.formNumber,
          departmentId: form.createdBy.departmentId || fallbackDept.id,
          requesterId: form.createdById,
          createdById: form.createdById,
          status: isApprovedOrSettled ? "COMPLETED" : "PENDING_SITE_APPROVAL",
          notes: `برگه خرید بابت فرم خرید بدون فاکتور ${form.formNumber} — ${form.officeOrSiteName}`,
          items: {
            create: form.items.map((it) => ({
              rowNumber: it.rowNumber,
              description: it.description,
              unit: "عدد",
              initialShortageQty: it.quantity,
              requiredQty: it.quantity,
              purchasedQty: it.quantity,
              receivedByWarehouseQty: it.quantity,
              notes: it.notes || `مبلغ: ${it.price.toLocaleString("en-US")} ریال`,
            })),
          },
          approvals: { create: approvals },
        },
        include: { items: { orderBy: { rowNumber: "asc" } } },
      });

      await tx.purchaseBatch.create({
        data: {
          purchaseRequestId: pur.id,
          batchNumber,
          createdById: form.createdById,
          supplierName: form.requesterName,
          invoiceNumber: form.formNumber,
          totalAmount: form.totalAmount,
          notes: `مربوط به فرم خرید بدون فاکتور ${form.formNumber} (${form.officeOrSiteName})`,
          jalaliDate: form.jalaliDate || info.jalaliDate,
          status: "CONFIRMED_BY_WAREHOUSE",
          confirmedById: form.createdById,
          confirmedAt: new Date(),
          confirmedJalaliDate: info.jalaliDateTime,
          financeStatus: isSettled ? "APPROVED" : "PENDING_REVIEW",
          items: {
            create: pur.items.map((pi, idx) => ({
              purchaseRequestItemId: pi.id,
              quantity: pi.requiredQty,
              unitPrice: form.items[idx]?.price ?? null,
            })),
          },
        },
      });

      await tx.noInvoicePurchase.update({
        where: { id: form.id },
        data: { purchaseRequestId: pur.id },
      });
      createdCount++;
    });
  }

  console.log(`Backfilled linked PurchaseRequests for ${createdCount} finance forms.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
