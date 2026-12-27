import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

const financeSchema = z
  .object({
    financeStatus: z.enum(["APPROVED", "REJECTED"]),
    financeNote: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.financeStatus === "REJECTED" && (!data.financeNote || !data.financeNote.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ثبت دلیل عدم تایید یا اصلاح فاکتور الزامی است",
        path: ["financeNote"],
      });
    }
  });

export async function POST(
  req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["FINANCE", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط واحد امور مالی، سرپرست کارگاه یا مدیر سیستم مجاز به کنترل مالی است" },
      { status: 403 }
    );
  }

  const { batchId } = await context.params;
  const body = await req.json().catch(() => ({}));
  const parsed = financeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
      { status: 400 }
    );
  }

  const batch = await prisma.purchaseBatch.findUnique({
    where: { id: batchId },
    include: { purchaseRequest: true },
  });
  if (!batch) {
    return NextResponse.json({ error: "فاکتور/نوبت خرید یافت نشد" }, { status: 404 });
  }

  const jalaliDateTime = toJalaliDateTime();
  const updated = await prisma.$transaction(async (tx) => {
    const updatedBatch = await tx.purchaseBatch.update({
      where: { id: batchId },
      data: {
        financeStatus: parsed.data.financeStatus,
        financeNote: parsed.data.financeNote || null,
        financeReviewedById: user.id,
        financeReviewedJalali: jalaliDateTime,
      },
    });

    // Record or clean up Finance approver's digital signature on PurchaseRequest for the "تنخواه گردان" signature box
    if (parsed.data.financeStatus === "APPROVED") {
      const existingFinApproval = await tx.approvalRecord.findFirst({
        where: {
          purchaseRequestId: batch.purchaseRequestId,
          role: "FINANCE",
        },
      });
      if (existingFinApproval) {
        await tx.approvalRecord.update({
          where: { id: existingFinApproval.id },
          data: {
            userId: user.id,
            signerName: user.fullName,
            action: "APPROVED",
            comment: parsed.data.financeNote || "تایید امور مالی و تنخواه گردان",
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });
      } else {
        await tx.approvalRecord.create({
          data: {
            purchaseRequestId: batch.purchaseRequestId,
            userId: user.id,
            role: "FINANCE",
            signerName: user.fullName,
            action: "APPROVED",
            comment: parsed.data.financeNote || "تایید امور مالی و تنخواه گردان",
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });
      }
    } else {
      const approvedCount = await tx.purchaseBatch.count({
        where: {
          purchaseRequestId: batch.purchaseRequestId,
          financeStatus: "APPROVED",
        },
      });
      if (approvedCount === 0) {
        await tx.approvalRecord.deleteMany({
          where: {
            purchaseRequestId: batch.purchaseRequestId,
            role: "FINANCE",
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        entityType: "PURCHASE_REQUEST",
        entityId: batch.batchNumber,
        materialRequestId: batch.purchaseRequest.materialRequestId,
        userId: user.id,
        action: "FINANCE_REVIEW",
        details: `${
          parsed.data.financeStatus === "APPROVED" ? "تایید مالی" : "عدم تایید مالی / نیاز به اصلاح"
        } فاکتور ${batch.batchNumber} (${batch.purchaseRequest.purchaseNumber}) توسط ${user.fullName}${
          parsed.data.financeNote ? ` — توضیح: ${parsed.data.financeNote}` : ""
        }`,
        jalaliDateTime,
      },
    });

    return updatedBatch;
  });

  await sendNotifications({
    userIds: [batch.createdById],
    title:
      parsed.data.financeStatus === "APPROVED"
        ? `تایید مالی فاکتور ${batch.batchNumber}`
        : `نیاز به اصلاح فاکتور ${batch.batchNumber}`,
    message: `${user.fullName} (امور مالی) فاکتور نوبت ${batch.batchNumber} را بررسی کرد.${
      parsed.data.financeNote ? ` توضیح: ${parsed.data.financeNote}` : ""
    }`,
    link: `/purchases/${batch.purchaseRequestId}`,
  });

  return NextResponse.json({ batch: updated });
}

const editBatchSchema = z.object({
  supplierName: z.string().trim().max(200).nullable().optional(),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  totalAmount: z.number().finite().min(0).nullable().optional(),
  financeNote: z.string().trim().max(500).nullable().optional(),
  financeStatus: z.enum(["PENDING_REVIEW", "APPROVED", "REJECTED"]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به ویرایش فاکتور مالی هستند" },
      { status: 403 }
    );
  }

  const { batchId } = await context.params;
  const body = await req.json().catch(() => ({}));
  const parsed = editBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "اطلاعات ویرایش نامعتبر است" },
      { status: 400 }
    );
  }

  const batch = await prisma.purchaseBatch.findUnique({
    where: { id: batchId },
    include: { purchaseRequest: true },
  });
  if (!batch) {
    return NextResponse.json({ error: "فاکتور/نوبت خرید یافت نشد" }, { status: 404 });
  }

  const jalaliDateTime = toJalaliDateTime();
  const nextStatus = parsed.data.financeStatus ?? batch.financeStatus;

  const updated = await prisma.$transaction(async (tx) => {
    const updatedBatch = await tx.purchaseBatch.update({
      where: { id: batchId },
      data: {
        supplierName:
          parsed.data.supplierName !== undefined
            ? parsed.data.supplierName || null
            : batch.supplierName,
        invoiceNumber:
          parsed.data.invoiceNumber !== undefined
            ? parsed.data.invoiceNumber || null
            : batch.invoiceNumber,
        totalAmount:
          parsed.data.totalAmount !== undefined ? parsed.data.totalAmount : batch.totalAmount,
        financeNote:
          parsed.data.financeNote !== undefined
            ? parsed.data.financeNote || null
            : batch.financeNote,
        financeStatus: nextStatus,
        ...(nextStatus === "PENDING_REVIEW"
          ? { financeReviewedById: null, financeReviewedJalali: null }
          : nextStatus !== batch.financeStatus
          ? { financeReviewedById: user.id, financeReviewedJalali: jalaliDateTime }
          : {}),
      },
    });

    if (nextStatus === "APPROVED" && batch.financeStatus !== "APPROVED") {
      const existingFin = await tx.approvalRecord.findFirst({
        where: { purchaseRequestId: batch.purchaseRequestId, role: "FINANCE" },
      });
      if (!existingFin) {
        await tx.approvalRecord.create({
          data: {
            purchaseRequestId: batch.purchaseRequestId,
            userId: user.id,
            role: "FINANCE",
            signerName: user.fullName,
            action: "APPROVED",
            comment: updatedBatch.financeNote || "تایید امور مالی و تنخواه گردان",
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });
      }
    } else if (nextStatus !== "APPROVED" && batch.financeStatus === "APPROVED") {
      const approvedCount = await tx.purchaseBatch.count({
        where: {
          purchaseRequestId: batch.purchaseRequestId,
          financeStatus: "APPROVED",
        },
      });
      if (approvedCount === 0) {
        await tx.approvalRecord.deleteMany({
          where: { purchaseRequestId: batch.purchaseRequestId, role: "FINANCE" },
        });
      }
    }

    const changes: string[] = [];
    if (updatedBatch.supplierName !== batch.supplierName) {
      changes.push(`فروشنده: «${batch.supplierName || "—"}» ← «${updatedBatch.supplierName || "—"}»`);
    }
    if (updatedBatch.invoiceNumber !== batch.invoiceNumber) {
      changes.push(`شماره فاکتور: «${batch.invoiceNumber || "—"}» ← «${updatedBatch.invoiceNumber || "—"}»`);
    }
    if (updatedBatch.totalAmount !== batch.totalAmount) {
      changes.push(
        `مبلغ: ${(batch.totalAmount ?? 0).toLocaleString("en-US")} ← ${(updatedBatch.totalAmount ?? 0).toLocaleString("en-US")} ریال`
      );
    }
    if (updatedBatch.financeStatus !== batch.financeStatus) {
      changes.push(`وضعیت مالی: ${batch.financeStatus} ← ${updatedBatch.financeStatus}`);
    }
    if (updatedBatch.financeNote !== batch.financeNote) {
      changes.push(`یادداشت: «${updatedBatch.financeNote || "—"}»`);
    }

    await tx.auditLog.create({
      data: {
        entityType: "PURCHASE_REQUEST",
        entityId: batch.batchNumber,
        materialRequestId: batch.purchaseRequest.materialRequestId,
        userId: user.id,
        action: "FINANCE_EDIT",
        details: `ویرایش فاکتور ${batch.batchNumber} (${batch.purchaseRequest.purchaseNumber}) توسط ${user.fullName}${
          changes.length > 0 ? ` — ${changes.join(" | ")}` : ""
        }`,
        jalaliDateTime,
      },
    });

    return updatedBatch;
  });

  return NextResponse.json({ batch: updated });
}
