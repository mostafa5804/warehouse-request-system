import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperEditor } from "@/lib/constants";
import { toEnglishDigits, toJalaliDateTime } from "@/lib/jalali";
import { saveUploadedImage } from "@/lib/uploads";
import { sendNotifications } from "@/lib/notifications";
import { canUserActAsBuyer } from "@/lib/workflow";

const resubmitBatchSchema = z.object({
  supplierName: z.string().trim().max(200).nullable().optional(),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  totalAmount: z
    .number()
    .finite("مبلغ فاکتور نامعتبر است")
    .min(0, "مبلغ فاکتور نمی‌تواند منفی باشد")
    .nullable()
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

async function unlinkUploadedFile(url: string | null) {
  if (!url || !url.startsWith("/uploads/")) return;
  const fullPath = path.join(process.cwd(), "public", url.replace(/^\/+/, ""));
  await fs.unlink(fullPath).catch(() => {});
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ batchId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { batchId } = await context.params;
  let newInvoiceImageUrl: string | null = null;

  try {
    const existing = await prisma.purchaseBatch.findUnique({
      where: { id: batchId },
      include: {
        purchaseRequest: {
          select: {
            id: true,
            purchaseNumber: true,
            isArchived: true,
            materialRequestId: true,
            customBuyerEnabled: true,
            assignedBuyerId: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "نوبت خرید یافت نشد" }, { status: 404 });
    }

    if (!canUserActAsBuyer(user, existing.purchaseRequest)) {
      return NextResponse.json(
        { error: "شما مجوز اصلاح و ارسال مجدد نوبت خرید این برگه را ندارید" },
        { status: 403 }
      );
    }

    if (existing.purchaseRequest.isArchived && !isSuperEditor(user.role)) {
      return NextResponse.json(
        { error: "این برگه خرید آرشیو شده و قابل ویرایش نیست" },
        { status: 403 }
      );
    }

    if (
      !isSuperEditor(user.role) &&
      existing.createdById !== user.id &&
      existing.purchaseRequest.assignedBuyerId !== user.id
    ) {
      return NextResponse.json(
        { error: "فقط ثبت‌کننده این نوبت خرید مجاز به اصلاح و ارسال مجدد آن است" },
        { status: 403 }
      );
    }

    if (existing.financeStatus !== "REJECTED") {
      return NextResponse.json(
        { error: "فقط نوبت‌های خرید ردشده توسط امور مالی قابل اصلاح و ارسال مجدد هستند" },
        { status: 400 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let rawSupplierName: string | null | undefined;
    let rawInvoiceNumber: string | null | undefined;
    let rawTotalAmount: number | null | undefined;
    let rawNotes: string | null | undefined;
    let invoiceFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();

      if (formData.has("supplierName")) {
        const val = String(formData.get("supplierName") ?? "").trim();
        rawSupplierName = val || null;
      }
      if (formData.has("invoiceNumber")) {
        const val = String(formData.get("invoiceNumber") ?? "").trim();
        rawInvoiceNumber = val || null;
      }
      if (formData.has("totalAmount")) {
        const raw = toEnglishDigits(String(formData.get("totalAmount") ?? "").trim()).replace(
          /,/g,
          ""
        );
        rawTotalAmount = raw === "" ? null : Number(raw);
      }
      if (formData.has("notes")) {
        const val = String(formData.get("notes") ?? "").trim();
        rawNotes = val || null;
      }

      const fileEntry = formData.get("invoiceImage");
      if (fileEntry && fileEntry instanceof File && fileEntry.size > 0) {
        invoiceFile = fileEntry;
      }
    } else {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 });
      }
      if ("supplierName" in body) {
        rawSupplierName =
          typeof body.supplierName === "string" ? body.supplierName.trim() || null : null;
      }
      if ("invoiceNumber" in body) {
        rawInvoiceNumber =
          typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim() || null : null;
      }
      if ("totalAmount" in body) {
        if (body.totalAmount === null || body.totalAmount === "") {
          rawTotalAmount = null;
        } else {
          const raw = toEnglishDigits(String(body.totalAmount).trim()).replace(/,/g, "");
          rawTotalAmount = Number(raw);
        }
      }
      if ("notes" in body) {
        rawNotes = typeof body.notes === "string" ? body.notes.trim() || null : null;
      }
    }

    const parsed = resubmitBatchSchema.safeParse({
      supplierName: rawSupplierName,
      invoiceNumber: rawInvoiceNumber,
      totalAmount: rawTotalAmount,
      notes: rawNotes,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات واردشده نامعتبر است" },
        { status: 400 }
      );
    }

    // Validate before uploading image
    if (invoiceFile) {
      newInvoiceImageUrl = await saveUploadedImage(invoiceFile, "invoices");
    }

    const jalaliDateTime = toJalaliDateTime();
    const data = parsed.data;

    const updatedBatch = await prisma.$transaction(async (tx) => {
      const updateData = {
        ...(data.supplierName !== undefined ? { supplierName: data.supplierName } : {}),
        ...(data.invoiceNumber !== undefined ? { invoiceNumber: data.invoiceNumber } : {}),
        ...(data.totalAmount !== undefined ? { totalAmount: data.totalAmount } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(newInvoiceImageUrl ? { invoiceImageUrl: newInvoiceImageUrl } : {}),
        financeStatus: "PENDING_REVIEW",
        financeNote: null,
        financeReviewedById: null,
        financeReviewedJalali: null,
      };

      const claimed = await tx.purchaseBatch.updateMany({
        where: { id: batchId, financeStatus: "REJECTED" },
        data: updateData,
      });

      if (claimed.count === 0) {
        throw new Error("NOT_REJECTED");
      }

      const fresh = await tx.purchaseBatch.findUnique({
        where: { id: batchId },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          confirmedBy: { select: { id: true, fullName: true } },
          financeReviewedBy: { select: { id: true, fullName: true } },
          items: {
            include: {
              purchaseRequestItem: {
                select: { id: true, rowNumber: true, description: true, unit: true },
              },
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "PURCHASE_REQUEST",
          entityId: existing.batchNumber,
          materialRequestId: existing.purchaseRequest.materialRequestId,
          userId: user.id,
          action: "RESUBMIT_BATCH",
          details: `اصلاح و ارسال مجدد نوبت خرید ${existing.batchNumber} (${existing.purchaseRequest.purchaseNumber}) به امور مالی توسط ${user.fullName}`,
          jalaliDateTime,
        },
      });

      return fresh;
    });

    await sendNotifications({
      roles: ["FINANCE"],
      title: `ارسال مجدد سند خرید اصلاح‌شده (${existing.batchNumber})`,
      message: `${user.fullName} سند خرید ${existing.batchNumber} مربوط به برگه ${existing.purchaseRequest.purchaseNumber} را اصلاح و مجدداً جهت بررسی مالی ارسال کرد.`,
      link: "/finance",
    });

    return NextResponse.json({ ok: true, batch: updatedBatch });
  } catch (err: unknown) {
    await unlinkUploadedFile(newInvoiceImageUrl);
    if (err instanceof Error && err.message === "NOT_REJECTED") {
      return NextResponse.json(
        { error: "این نوبت خرید دیگر در وضعیت ردشده توسط مالی نیست" },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : "خطا در اصلاح و ارسال مجدد نوبت خرید";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
