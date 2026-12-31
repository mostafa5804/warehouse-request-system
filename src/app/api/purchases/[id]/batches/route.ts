import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits, toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode, nextDocumentNumber } from "@/lib/sequence";
import { saveUploadedImage } from "@/lib/uploads";
import { sendNotifications } from "@/lib/notifications";
import { canUserActAsBuyer } from "@/lib/workflow";

const batchItemSchema = z.object({
  purchaseRequestItemId: z.string().min(1, "شناسه قلم خرید نامعتبر است"),
  quantity: z.number().finite("مقدار خرید نامعتبر است").min(0, "مقدار خرید نمی‌تواند منفی باشد"),
  unitPrice: z
    .number()
    .finite("قیمت واحد نامعتبر است")
    .min(0, "قیمت واحد نمی‌تواند منفی باشد")
    .nullable()
    .optional(),
});

const createBatchSchema = z.object({
  supplierName: z.string().trim().max(200).nullable().optional(),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  totalAmount: z
    .number()
    .finite("مبلغ کل فاکتور نامعتبر است")
    .min(0, "مبلغ کل فاکتور نمی‌تواند منفی باشد")
    .nullable()
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(batchItemSchema),
});

async function unlinkUploadedFile(url: string | null) {
  if (!url || !url.startsWith("/uploads/")) return;
  const fullPath = path.join(process.cwd(), "public", url.replace(/^\/+/, ""));
  await fs.unlink(fullPath).catch(() => {});
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;
  let invoiceImageUrl: string | null = null;

  try {
    const precheck = await prisma.purchaseRequest.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        isArchived: true,
        purchaseNumber: true,
        customBuyerEnabled: true,
        assignedBuyerId: true,
      },
    });

    if (!precheck) {
      return NextResponse.json({ error: "درخواست خرید یافت نشد" }, { status: 404 });
    }

    if (!canUserActAsBuyer(user, precheck)) {
      return NextResponse.json(
        {
          error: precheck.customBuyerEnabled
            ? "این برگه خرید به شخص دیگری ارجاع داده شده و شما مجاز به ثبت خرید روی آن نیستید"
            : "فقط مسئول خرید مجاز به ثبت خرید است",
        },
        { status: 403 }
      );
    }

    if (precheck.isArchived) {
      return NextResponse.json(
        { error: "این برگه خرید آرشیو شده و امکان ثبت خرید جدید برای آن وجود ندارد" },
        { status: 403 }
      );
    }

    if (["PENDING_SITE_APPROVAL", "REJECTED"].includes(precheck.status)) {
      return NextResponse.json(
        { error: "این برگه خرید هنوز توسط سرپرست کارگاه تایید نشده است" },
        { status: 400 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let rawSupplierName: string | null = null;
    let rawInvoiceNumber: string | null = null;
    let rawTotalAmount: number | null = null;
    let rawNotes: string | null = null;
    let rawItems: unknown[] = [];
    let invoiceFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      rawSupplierName = (formData.get("supplierName") as string)?.trim() || null;
      rawInvoiceNumber = (formData.get("invoiceNumber") as string)?.trim() || null;
      const amtRaw = toEnglishDigits(
        ((formData.get("totalAmount") as string) || "").trim()
      ).replace(/,/g, "");
      rawTotalAmount = amtRaw !== "" ? Number(amtRaw) : null;
      rawNotes = (formData.get("notes") as string)?.trim() || null;
      const itemsJson = formData.get("items") as string;
      if (itemsJson) {
        try {
          const parsedJson = JSON.parse(itemsJson);
          rawItems = Array.isArray(parsedJson) ? parsedJson : [];
        } catch {
          return NextResponse.json({ error: "فرمت لیست اقلام نامعتبر است" }, { status: 400 });
        }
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
      rawSupplierName = typeof body.supplierName === "string" ? body.supplierName.trim() || null : null;
      rawInvoiceNumber = typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim() || null : null;
      if (body.totalAmount !== undefined && body.totalAmount !== null && body.totalAmount !== "") {
        const amtRaw = toEnglishDigits(String(body.totalAmount).trim()).replace(/,/g, "");
        rawTotalAmount = Number(amtRaw);
      }
      rawNotes = typeof body.notes === "string" ? body.notes.trim() || null : null;
      rawItems = Array.isArray(body.items) ? body.items : [];
    }

    const normalizedRawItems = rawItems.map((entry: unknown) => {
      const rec = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const qtyRaw = toEnglishDigits(String(rec.quantity ?? "0").trim());
      const unitPricePresent =
        rec.unitPrice !== undefined && rec.unitPrice !== null && rec.unitPrice !== "";
      const upRaw = unitPricePresent
        ? Number(toEnglishDigits(String(rec.unitPrice).trim()).replace(/,/g, ""))
        : null;
      return {
        purchaseRequestItemId: String(rec.purchaseRequestItemId ?? ""),
        quantity: Number(qtyRaw),
        unitPrice: upRaw,
      };
    });

    const parsed = createBatchSchema.safeParse({
      supplierName: rawSupplierName,
      invoiceNumber: rawInvoiceNumber,
      totalAmount: rawTotalAmount,
      notes: rawNotes,
      items: normalizedRawItems,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات خرید نامعتبر است" },
        { status: 400 }
      );
    }

    // Aggregate duplicate purchaseRequestItemId entries
    const aggregatedMap = new Map<
      string,
      { purchaseRequestItemId: string; quantity: number; unitPrice: number | null }
    >();
    for (const entry of parsed.data.items) {
      if (entry.quantity <= 0) continue;
      const prev = aggregatedMap.get(entry.purchaseRequestItemId);
      if (prev) {
        prev.quantity = Number((prev.quantity + entry.quantity).toFixed(4));
        if (entry.unitPrice !== undefined && entry.unitPrice !== null) {
          prev.unitPrice = entry.unitPrice;
        }
      } else {
        aggregatedMap.set(entry.purchaseRequestItemId, {
          purchaseRequestItemId: entry.purchaseRequestItemId,
          quantity: Number(entry.quantity.toFixed(4)),
          unitPrice: entry.unitPrice ?? null,
        });
      }
    }

    const validItems = Array.from(aggregatedMap.values());
    if (validItems.length === 0) {
      return NextResponse.json(
        { error: "حداقل یک قلم با مقدار بیشتر از صفر برای ثبت خرید وارد کنید" },
        { status: 400 }
      );
    }

    // Save uploaded invoice image ONLY after validation passes
    if (invoiceFile) {
      invoiceImageUrl = await saveUploadedImage(invoiceFile, "invoices");
    }

    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();
    const supplierName = parsed.data.supplierName ?? null;
    const invoiceNumber = parsed.data.invoiceNumber ?? null;
    const totalAmount = parsed.data.totalAmount ?? null;
    const notes = parsed.data.notes ?? null;

    const { batch, purchaseNumber, materialRequests } = await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchaseRequest.findUnique({
        where: { id },
        include: {
          items: true,
          approvals: true,
          materialRequests: { select: { id: true, requesterId: true } },
        },
      });

      if (!purchase) {
        throw new Error("درخواست خرید یافت نشد");
      }
      if (purchase.isArchived) {
        throw new Error("این برگه خرید آرشیو شده و امکان ثبت خرید جدید برای آن وجود ندارد");
      }
      if (["PENDING_SITE_APPROVAL", "REJECTED"].includes(purchase.status)) {
        throw new Error("این برگه خرید هنوز توسط سرپرست کارگاه تایید نشده است");
      }

      const itemMap = new Map(purchase.items.map((i) => [i.id, i]));
      for (const entry of validItems) {
        const pi = itemMap.get(entry.purchaseRequestItemId);
        if (!pi) {
          throw new Error("قلم خرید یافت نشد");
        }
        const remainingToBuy = Number(Math.max(0, pi.requiredQty - pi.purchasedQty).toFixed(4));
        if (entry.quantity > remainingToBuy + 0.0001) {
          throw new Error(
            `مقدار خریداری‌شده برای «${pi.description}» بیشتر از باقیمانده موردنیاز (${remainingToBuy} ${pi.unit}) است`
          );
        }
      }

      const batchNumber = await nextDocumentNumber(tx, "GRN");

      const createdBatch = await tx.purchaseBatch.create({
        data: {
          batchNumber,
          purchaseRequestId: id,
          createdById: user.id,
          jalaliDate,
          supplierName,
          invoiceNumber,
          totalAmount,
          invoiceImageUrl,
          notes,
          status: "PENDING_WAREHOUSE_RECEIPT",
          financeStatus: "PENDING_REVIEW",
          items: {
            create: validItems.map((entry) => ({
              purchaseRequestItemId: entry.purchaseRequestItemId,
              quantity: entry.quantity,
              unitPrice: entry.unitPrice,
            })),
          },
        },
        include: { items: true },
      });

      for (const entry of validItems) {
        await tx.purchaseRequestItem.update({
          where: { id: entry.purchaseRequestItemId },
          data: { purchasedQty: { increment: entry.quantity } },
        });
      }

      const updatedItems = await tx.purchaseRequestItem.findMany({
        where: { purchaseRequestId: id },
      });
      const allPurchased = updatedItems.every(
        (i) => i.purchasedQty >= i.requiredQty - 0.0001
      );

      await tx.purchaseRequest.update({
        where: { id },
        data: {
          status: allPurchased ? "DELIVERED_TO_WAREHOUSE" : "PARTIALLY_DELIVERED",
        },
      });

      const hasProcApproval = purchase.approvals.some((a) => a.role === "PROCUREMENT");
      if (!hasProcApproval) {
        await tx.approvalRecord.create({
          data: {
            purchaseRequestId: id,
            userId: user.id,
            role: "PROCUREMENT",
            signerName: user.fullName,
            action: "PURCHASED",
            comment: `ثبت خرید و ارسال به انبار (${batchNumber})`,
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          entityType: "PURCHASE_REQUEST",
          entityId: batchNumber,
          materialRequestId: purchase.materialRequestId,
          userId: user.id,
          action: "REGISTER_PURCHASE_BATCH",
          details: `ثبت نوبت خرید ${batchNumber} (${purchase.purchaseNumber}) شامل ${validItems.length} قلم توسط ${user.fullName}`,
          jalaliDateTime,
        },
      });

      return {
        batch: createdBatch,
        purchaseNumber: purchase.purchaseNumber,
        materialRequests: purchase.materialRequests,
      };
    });

    await sendNotifications({
      roles: ["WAREHOUSE_SUPERVISOR"],
      title: `ورود کالای خریداری‌شده به انبار (${batch.batchNumber})`,
      message: `${user.fullName} اقلام مربوط به ${purchaseNumber} را خریداری و به انبار تحویل داد. لطفاً رسید ورود را تایید کنید.`,
      link: `/purchases/${id}`,
    });

    await sendNotifications({
      roles: ["FINANCE"],
      title: `سند خرید و فاکتور جدید جهت کنترل مالی (${batch.batchNumber})`,
      message: `فاکتور خرید جدید برای برگه ${purchaseNumber} توسط ${user.fullName} ثبت شد.`,
      link: "/finance",
    });

    const reqByUser = new Map<string, string[]>();
    for (const mr of materialRequests) {
      const list = reqByUser.get(mr.requesterId) ?? [];
      list.push(mr.id);
      reqByUser.set(mr.requesterId, list);
    }
    for (const [requesterId, mrIds] of reqByUser.entries()) {
      await sendNotifications({
        userIds: [requesterId],
        title: `به‌روزرسانی خرید اقلام درخواستی`,
        message: `اقلام کسری شما در برگه ${purchaseNumber} خریداری و به انبار ارسال شد.`,
        link: mrIds.length === 1 ? `/requests/${mrIds[0]}` : "/requests",
      });
    }

    return NextResponse.json({ batch }, { status: 201 });
  } catch (err: unknown) {
    await unlinkUploadedFile(invoiceImageUrl);
    const msg = err instanceof Error ? err.message : "خطا در ثبت نوبت خرید";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
