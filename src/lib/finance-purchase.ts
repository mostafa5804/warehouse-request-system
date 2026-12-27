import { Prisma } from "@prisma/client";
import { toJalaliDate, toJalaliDateTime } from "./jalali";
import { generateVerificationCode, nextDocumentNumber } from "./sequence";

async function resolveDepartmentId(
  tx: Prisma.TransactionClient,
  preferredDeptId?: string | null
): Promise<string> {
  if (preferredDeptId) return preferredDeptId;
  const firstDept = await tx.department.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!firstDept) {
    const anyDept = await tx.department.findFirst({ select: { id: true } });
    if (!anyDept) throw new Error("هیچ واحد سازمانی در سیستم تعریف نشده است");
    return anyDept.id;
  }
  return firstDept.id;
}

export async function createLinkedPurchaseForAdvance(
  tx: Prisma.TransactionClient,
  advance: {
    id: string;
    formNumber: string;
    jalaliDate: string;
    applicantName: string;
    applicantUnit: string;
    reason: string;
    requestedAmount: number;
    approvedAmount: number | null;
    receivedAmount?: number | null;
    applicantSignatureDataUrl: string | null;
    approvedById?: string | null;
    supervisorName: string | null;
    supervisorSignatureDataUrl: string | null;
    supervisorJalaliDate?: string | null;
    status: string;
  },
  creator: { id: string; fullName: string; departmentId: string | null },
  financeApprover?: {
    id: string;
    fullName: string;
    signatureDataUrl: string | null;
  }
): Promise<{ id: string; purchaseNumber: string }> {
  const settings = await tx.systemSetting.findUnique({ where: { id: "default" } });
  const deptId = await resolveDepartmentId(tx, creator.departmentId);
  const purchaseNumber = await nextDocumentNumber(tx, "PUR");
  const batchNumber = await nextDocumentNumber(tx, "GRN");
  const jalaliDateTime = toJalaliDateTime();

  const amount =
    advance.receivedAmount ?? advance.approvedAmount ?? advance.requestedAmount;
  const isApprovedOrPaid = advance.status === "APPROVED" || advance.status === "PAID";
  const isPaid = advance.status === "PAID" || Boolean(financeApprover);

  const approvals: Array<{
    userId: string;
    role: string;
    signerName: string;
    action: string;
    comment: string | null;
    signatureDataUrl: string | null;
    verificationCode: string;
    jalaliDateTime: string;
  }> = [
    {
      userId: creator.id,
      role: "REQUESTER",
      signerName: advance.applicantName,
      action: "SUBMITTED",
      comment: `فرم دریافت مساعده ${advance.formNumber}`,
      signatureDataUrl: advance.applicantSignatureDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime,
    },
  ];

  if (isApprovedOrPaid && advance.approvedById) {
    approvals.push({
      userId: advance.approvedById,
      role: "SITE_SUPERVISOR",
      signerName: advance.supervisorName || creator.fullName,
      action: "APPROVED",
      comment: `تایید فرم مساعده ${advance.formNumber}`,
      signatureDataUrl: advance.supervisorSignatureDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime: advance.supervisorJalaliDate || jalaliDateTime,
    });
  }

  if (financeApprover) {
    approvals.push({
      userId: financeApprover.id,
      role: "FINANCE",
      signerName: financeApprover.fullName,
      action: "APPROVED",
      comment: `تایید و پرداخت مالی فرم مساعده ${advance.formNumber}`,
      signatureDataUrl: financeApprover.signatureDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime,
    });
  }

  const pur = await tx.purchaseRequest.create({
    data: {
      purchaseNumber,
      documentCode: settings?.purchaseFormCode || "FM 225-041",
      jalaliDate: advance.jalaliDate || toJalaliDate(),
      isConsolidated: false,
      sourceRequestNumbers: advance.formNumber,
      departmentId: deptId,
      requesterId: creator.id,
      createdById: creator.id,
      status: isApprovedOrPaid ? "COMPLETED" : "PENDING_SITE_APPROVAL",
      notes: `برگه خرید بابت فرم مساعده ${advance.formNumber} — متقاضی: ${advance.applicantName} (${advance.applicantUnit}) — بابت: ${advance.reason}`,
      items: {
        create: [
          {
            rowNumber: 1,
            description: `مساعده ${advance.applicantName} (${advance.applicantUnit}) — بابت: ${advance.reason}`,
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
      createdById: creator.id,
      supplierName: advance.applicantName,
      invoiceNumber: advance.formNumber,
      totalAmount: amount,
      notes: `مربوط به فرم دریافت مساعده ${advance.formNumber}`,
      jalaliDate: advance.jalaliDate || toJalaliDate(),
      status: "CONFIRMED_BY_WAREHOUSE",
      confirmedById: creator.id,
      confirmedAt: new Date(),
      confirmedJalaliDate: jalaliDateTime,
      financeStatus: isPaid ? "APPROVED" : "PENDING_REVIEW",
      financeReviewedById: financeApprover?.id ?? null,
      financeReviewedJalali: financeApprover ? jalaliDateTime : null,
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
    where: { id: advance.id },
    data: { purchaseRequestId: pur.id },
  });

  return { id: pur.id, purchaseNumber: pur.purchaseNumber };
}

export async function createLinkedPurchaseForNoInvoice(
  tx: Prisma.TransactionClient,
  form: {
    id: string;
    formNumber: string;
    jalaliDate: string;
    officeOrSiteName: string;
    requesterName: string;
    requesterSignatureDataUrl: string | null;
    approvedById?: string | null;
    siteSupervisorName: string | null;
    siteSupervisorSigDataUrl: string | null;
    approvedJalaliDate?: string | null;
    totalAmount: number;
    status: string;
    items: Array<{
      rowNumber: number;
      description: string;
      quantity: number;
      price: number;
      notes: string | null;
    }>;
  },
  creator: { id: string; fullName: string; departmentId: string | null },
  financeApprover?: {
    id: string;
    fullName: string;
    signatureDataUrl: string | null;
  }
): Promise<{ id: string; purchaseNumber: string }> {
  const settings = await tx.systemSetting.findUnique({ where: { id: "default" } });
  const deptId = await resolveDepartmentId(tx, creator.departmentId);
  const purchaseNumber = await nextDocumentNumber(tx, "PUR");
  const batchNumber = await nextDocumentNumber(tx, "GRN");
  const jalaliDateTime = toJalaliDateTime();

  const isApprovedOrSettled = form.status === "APPROVED" || form.status === "SETTLED";
  const isSettled = form.status === "SETTLED" || Boolean(financeApprover);

  const approvals: Array<{
    userId: string;
    role: string;
    signerName: string;
    action: string;
    comment: string | null;
    signatureDataUrl: string | null;
    verificationCode: string;
    jalaliDateTime: string;
  }> = [
    {
      userId: creator.id,
      role: "REQUESTER",
      signerName: form.requesterName,
      action: "SUBMITTED",
      comment: `فرم خرید بدون فاکتور ${form.formNumber}`,
      signatureDataUrl: form.requesterSignatureDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime,
    },
  ];

  if (isApprovedOrSettled && form.approvedById) {
    approvals.push({
      userId: form.approvedById,
      role: "SITE_SUPERVISOR",
      signerName: form.siteSupervisorName || creator.fullName,
      action: "APPROVED",
      comment: `تایید خرید بدون فاکتور ${form.formNumber}`,
      signatureDataUrl: form.siteSupervisorSigDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime: form.approvedJalaliDate || jalaliDateTime,
    });
  }

  if (financeApprover) {
    approvals.push({
      userId: financeApprover.id,
      role: "FINANCE",
      signerName: financeApprover.fullName,
      action: "APPROVED",
      comment: `تایید و تسویه مالی خرید بدون فاکتور ${form.formNumber}`,
      signatureDataUrl: financeApprover.signatureDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime,
    });
  }

  const pur = await tx.purchaseRequest.create({
    data: {
      purchaseNumber,
      documentCode: settings?.purchaseFormCode || "FM 225-041",
      jalaliDate: form.jalaliDate || toJalaliDate(),
      isConsolidated: false,
      sourceRequestNumbers: form.formNumber,
      departmentId: deptId,
      requesterId: creator.id,
      createdById: creator.id,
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
      createdById: creator.id,
      supplierName: form.requesterName,
      invoiceNumber: form.formNumber,
      totalAmount: form.totalAmount,
      notes: `مربوط به فرم خرید بدون فاکتور ${form.formNumber} (${form.officeOrSiteName})`,
      jalaliDate: form.jalaliDate || toJalaliDate(),
      status: "CONFIRMED_BY_WAREHOUSE",
      confirmedById: creator.id,
      confirmedAt: new Date(),
      confirmedJalaliDate: jalaliDateTime,
      financeStatus: isSettled ? "APPROVED" : "PENDING_REVIEW",
      financeReviewedById: financeApprover?.id ?? null,
      financeReviewedJalali: financeApprover ? jalaliDateTime : null,
      items: {
        create: pur.items.map((pi, idx) => {
          const src = form.items[idx];
          const unitPrice = src
            ? src.quantity > 0
              ? Number((src.price / src.quantity).toFixed(2))
              : src.price
            : null;
          return {
            purchaseRequestItemId: pi.id,
            quantity: pi.requiredQty,
            unitPrice,
          };
        }),
      },
    },
  });

  await tx.noInvoicePurchase.update({
    where: { id: form.id },
    data: { purchaseRequestId: pur.id },
  });

  return { id: pur.id, purchaseNumber: pur.purchaseNumber };
}

export async function syncLinkedPurchaseForAdvance(
  tx: Prisma.TransactionClient,
  advance: {
    purchaseRequestId: string | null;
    formNumber: string;
    applicantName: string;
    applicantUnit: string;
    reason: string;
    requestedAmount: number;
    approvedAmount: number | null;
    receivedAmount: number | null;
    applicantSignatureDataUrl: string | null;
  }
): Promise<void> {
  if (!advance.purchaseRequestId) return;

  const pr = await tx.purchaseRequest.findUnique({
    where: { id: advance.purchaseRequestId },
    include: {
      items: { orderBy: { rowNumber: "asc" } },
      batches: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!pr) return;

  const amount =
    advance.receivedAmount ?? advance.approvedAmount ?? advance.requestedAmount;

  await tx.purchaseRequest.update({
    where: { id: pr.id },
    data: {
      notes: `برگه خرید بابت فرم مساعده ${advance.formNumber} — متقاضی: ${advance.applicantName} (${advance.applicantUnit}) — بابت: ${advance.reason}`,
    },
  });

  await tx.approvalRecord.updateMany({
    where: { purchaseRequestId: pr.id, role: "REQUESTER" },
    data: {
      signerName: advance.applicantName,
      signatureDataUrl: advance.applicantSignatureDataUrl,
    },
  });

  const itemDesc = `مساعده ${advance.applicantName} (${advance.applicantUnit}) — بابت: ${advance.reason}`;
  const itemNotes = `مبلغ: ${amount.toLocaleString("en-US")} ریال`;

  if (pr.items.length > 0) {
    await tx.purchaseRequestItem.update({
      where: { id: pr.items[0].id },
      data: {
        description: itemDesc,
        notes: itemNotes,
      },
    });
  } else {
    await tx.purchaseRequestItem.create({
      data: {
        purchaseRequestId: pr.id,
        rowNumber: 1,
        description: itemDesc,
        unit: "فقره",
        initialShortageQty: 1,
        requiredQty: 1,
        purchasedQty: 1,
        receivedByWarehouseQty: 1,
        notes: itemNotes,
      },
    });
  }

  await tx.purchaseBatch.updateMany({
    where: { purchaseRequestId: pr.id },
    data: {
      supplierName: advance.applicantName,
      totalAmount: amount,
      notes: `مربوط به فرم دریافت مساعده ${advance.formNumber}`,
    },
  });

  if (pr.batches.length > 0) {
    await tx.purchaseBatchItem.updateMany({
      where: { batchId: { in: pr.batches.map((b) => b.id) } },
      data: { unitPrice: amount },
    });
  }
}

export async function syncLinkedPurchaseForNoInvoice(
  tx: Prisma.TransactionClient,
  form: {
    purchaseRequestId: string | null;
    formNumber: string;
    officeOrSiteName: string;
    requesterName: string;
    requesterSignatureDataUrl: string | null;
    totalAmount: number;
    items: Array<{
      rowNumber: number;
      description: string;
      quantity: number;
      price: number;
      notes: string | null;
    }>;
  }
): Promise<void> {
  if (!form.purchaseRequestId) return;

  const pr = await tx.purchaseRequest.findUnique({
    where: { id: form.purchaseRequestId },
    include: {
      batches: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!pr) return;

  await tx.purchaseRequest.update({
    where: { id: pr.id },
    data: {
      notes: `برگه خرید بابت فرم خرید بدون فاکتور ${form.formNumber} — ${form.officeOrSiteName}`,
    },
  });

  await tx.approvalRecord.updateMany({
    where: { purchaseRequestId: pr.id, role: "REQUESTER" },
    data: {
      signerName: form.requesterName,
      signatureDataUrl: form.requesterSignatureDataUrl,
    },
  });

  if (pr.batches.length > 0) {
    await tx.purchaseBatchItem.deleteMany({
      where: { batchId: { in: pr.batches.map((b) => b.id) } },
    });
  }

  await tx.purchaseRequestItem.deleteMany({
    where: { purchaseRequestId: pr.id },
  });

  const createdPrItems: Array<{
    id: string;
    quantity: number;
    unitPrice: number;
  }> = [];

  for (const it of form.items) {
    const createdItem = await tx.purchaseRequestItem.create({
      data: {
        purchaseRequestId: pr.id,
        rowNumber: it.rowNumber,
        description: it.description,
        unit: "عدد",
        initialShortageQty: it.quantity,
        requiredQty: it.quantity,
        purchasedQty: it.quantity,
        receivedByWarehouseQty: it.quantity,
        notes: it.notes || `مبلغ: ${it.price.toLocaleString("en-US")} ریال`,
      },
    });
    const unitPrice =
      it.quantity > 0 ? Number((it.price / it.quantity).toFixed(2)) : it.price;
    createdPrItems.push({
      id: createdItem.id,
      quantity: it.quantity,
      unitPrice,
    });
  }

  await tx.purchaseBatch.updateMany({
    where: { purchaseRequestId: pr.id },
    data: {
      supplierName: form.requesterName,
      totalAmount: form.totalAmount,
      notes: `مربوط به فرم خرید بدون فاکتور ${form.formNumber} (${form.officeOrSiteName})`,
    },
  });

  const primaryBatch = pr.batches[0];
  if (primaryBatch && createdPrItems.length > 0) {
    await tx.purchaseBatchItem.createMany({
      data: createdPrItems.map((ci) => ({
        batchId: primaryBatch.id,
        purchaseRequestItemId: ci.id,
        quantity: ci.quantity,
        unitPrice: ci.unitPrice,
      })),
    });
  }
}

export async function createLinkedPurchaseForDailyWage(
  tx: Prisma.TransactionClient,
  form: {
    id: string;
    formNumber: string;
    jalaliDate: string;
    workerFullName: string;
    workDays: number;
    fromJalaliDate: string;
    toJalaliDate: string;
    dailyWage: number;
    projectName: string;
    totalAmount: number;
    taxPercent: number;
    taxAmount: number;
    netPayable: number;
    shebaNumber: string;
    bankName: string | null;
    approvedById?: string | null;
    supervisorName: string | null;
    supervisorSigDataUrl: string | null;
    approvedJalaliDate?: string | null;
    status: string;
  },
  creator: {
    id: string;
    fullName: string;
    departmentId: string | null;
    signatureDataUrl?: string | null;
  },
  financeApprover?: {
    id: string;
    fullName: string;
    signatureDataUrl: string | null;
  }
): Promise<{ id: string; purchaseNumber: string }> {
  const settings = await tx.systemSetting.findUnique({ where: { id: "default" } });
  const deptId = await resolveDepartmentId(tx, creator.departmentId);
  const purchaseNumber = await nextDocumentNumber(tx, "PUR");
  const batchNumber = await nextDocumentNumber(tx, "GRN");
  const jalaliDateTime = toJalaliDateTime();

  const isApprovedOrPaid = form.status === "APPROVED" || form.status === "PAID";
  const isPaid = form.status === "PAID" || Boolean(financeApprover);

  const approvals: Array<{
    userId: string;
    role: string;
    signerName: string;
    action: string;
    comment: string | null;
    signatureDataUrl: string | null;
    verificationCode: string;
    jalaliDateTime: string;
  }> = [
    {
      userId: creator.id,
      role: "REQUESTER",
      signerName: creator.fullName,
      action: "SUBMITTED",
      comment: `فرم دستمزد کارگران روزمزد ${form.formNumber}`,
      signatureDataUrl: creator.signatureDataUrl ?? null,
      verificationCode: generateVerificationCode(),
      jalaliDateTime,
    },
  ];

  if (isApprovedOrPaid && form.approvedById) {
    approvals.push({
      userId: form.approvedById,
      role: "SITE_SUPERVISOR",
      signerName: form.supervisorName || creator.fullName,
      action: "APPROVED",
      comment: `تایید فرم دستمزد کارگران روزمزد ${form.formNumber}`,
      signatureDataUrl: form.supervisorSigDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime: form.approvedJalaliDate || jalaliDateTime,
    });
  }

  if (financeApprover) {
    approvals.push({
      userId: financeApprover.id,
      role: "FINANCE",
      signerName: financeApprover.fullName,
      action: "APPROVED",
      comment: `تایید و پرداخت مالی فرم دستمزد کارگران روزمزد ${form.formNumber}`,
      signatureDataUrl: financeApprover.signatureDataUrl,
      verificationCode: generateVerificationCode(),
      jalaliDateTime,
    });
  }

  const itemDesc = `دستمزد کارگر روزمزد: ${form.workerFullName} — پروژه ${form.projectName} (${form.fromJalaliDate} لغایت ${form.toJalaliDate})`;
  const itemNotes = `مبلغ کل کارکرد: ${form.totalAmount.toLocaleString("en-US")} ریال | شبا: ${form.shebaNumber}`;
  const qty = form.workDays > 0 ? form.workDays : 1;
  const unitPrice = Number((form.totalAmount / qty).toFixed(2));

  const pur = await tx.purchaseRequest.create({
    data: {
      purchaseNumber,
      documentCode: settings?.purchaseFormCode || "FM 225-041",
      jalaliDate: form.jalaliDate || toJalaliDate(),
      isConsolidated: false,
      sourceRequestNumbers: form.formNumber,
      departmentId: deptId,
      requesterId: creator.id,
      createdById: creator.id,
      status: isApprovedOrPaid ? "COMPLETED" : "PENDING_SITE_APPROVAL",
      notes: `برگه خرید بابت فرم دستمزد کارگران روزمزد ${form.formNumber} — کارگر: ${form.workerFullName} — پروژه: ${form.projectName}`,
      items: {
        create: [
          {
            rowNumber: 1,
            description: itemDesc,
            unit: "روز",
            initialShortageQty: qty,
            requiredQty: qty,
            purchasedQty: qty,
            receivedByWarehouseQty: qty,
            notes: itemNotes,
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
      createdById: creator.id,
      supplierName: form.workerFullName,
      invoiceNumber: form.formNumber,
      totalAmount: form.totalAmount,
      notes: `مربوط به فرم دستمزد کارگران روزمزد ${form.formNumber}${
        form.bankName ? ` — بانک ${form.bankName}` : ""
      } — شبا: ${form.shebaNumber}`,
      jalaliDate: form.jalaliDate || toJalaliDate(),
      status: "CONFIRMED_BY_WAREHOUSE",
      confirmedById: creator.id,
      confirmedAt: new Date(),
      confirmedJalaliDate: jalaliDateTime,
      financeStatus: isPaid ? "APPROVED" : "PENDING_REVIEW",
      financeReviewedById: financeApprover?.id ?? null,
      financeReviewedJalali: financeApprover ? jalaliDateTime : null,
      items: {
        create: pur.items.map((pi) => ({
          purchaseRequestItemId: pi.id,
          quantity: pi.requiredQty,
          unitPrice,
        })),
      },
    },
  });

  await tx.dailyWageForm.update({
    where: { id: form.id },
    data: { purchaseRequestId: pur.id },
  });

  return { id: pur.id, purchaseNumber: pur.purchaseNumber };
}

export async function syncLinkedPurchaseForDailyWage(
  tx: Prisma.TransactionClient,
  form: {
    purchaseRequestId: string | null;
    formNumber: string;
    workerFullName: string;
    workDays: number;
    fromJalaliDate: string;
    toJalaliDate: string;
    dailyWage: number;
    projectName: string;
    totalAmount: number;
    taxPercent: number;
    taxAmount: number;
    netPayable: number;
    shebaNumber: string;
    bankName: string | null;
  }
): Promise<void> {
  if (!form.purchaseRequestId) return;

  const pr = await tx.purchaseRequest.findUnique({
    where: { id: form.purchaseRequestId },
    include: {
      items: { orderBy: { rowNumber: "asc" } },
      batches: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!pr) return;

  const qty = form.workDays > 0 ? form.workDays : 1;
  const unitPrice = Number((form.totalAmount / qty).toFixed(2));
  const itemDesc = `دستمزد کارگر روزمزد: ${form.workerFullName} — پروژه ${form.projectName} (${form.fromJalaliDate} لغایت ${form.toJalaliDate})`;
  const itemNotes = `مبلغ کل کارکرد: ${form.totalAmount.toLocaleString("en-US")} ریال | شبا: ${form.shebaNumber}`;

  await tx.purchaseRequest.update({
    where: { id: pr.id },
    data: {
      notes: `برگه خرید بابت فرم دستمزد کارگران روزمزد ${form.formNumber} — کارگر: ${form.workerFullName} — پروژه: ${form.projectName}`,
    },
  });

  if (pr.items.length > 0) {
    await tx.purchaseRequestItem.update({
      where: { id: pr.items[0].id },
      data: {
        description: itemDesc,
        initialShortageQty: qty,
        requiredQty: qty,
        purchasedQty: qty,
        receivedByWarehouseQty: qty,
        notes: itemNotes,
      },
    });
  } else {
    await tx.purchaseRequestItem.create({
      data: {
        purchaseRequestId: pr.id,
        rowNumber: 1,
        description: itemDesc,
        unit: "روز",
        initialShortageQty: qty,
        requiredQty: qty,
        purchasedQty: qty,
        receivedByWarehouseQty: qty,
        notes: itemNotes,
      },
    });
  }

  await tx.purchaseBatch.updateMany({
    where: { purchaseRequestId: pr.id },
    data: {
      supplierName: form.workerFullName,
      totalAmount: form.totalAmount,
      notes: `مربوط به فرم دستمزد کارگران روزمزد ${form.formNumber}${
        form.bankName ? ` — بانک ${form.bankName}` : ""
      } — شبا: ${form.shebaNumber}`,
    },
  });

  if (pr.batches.length > 0) {
    await tx.purchaseBatchItem.updateMany({
      where: { batchId: { in: pr.batches.map((b) => b.id) } },
      data: { quantity: qty, unitPrice },
    });
  }
}
