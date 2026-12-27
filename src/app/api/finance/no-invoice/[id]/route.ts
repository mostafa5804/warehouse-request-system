import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";
import {
  createLinkedPurchaseForNoInvoice,
  syncLinkedPurchaseForNoInvoice,
} from "@/lib/finance-purchase";

const PRIVILEGED_ROLES = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"];

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  const isPrivileged = PRIVILEGED_ROLES.includes(user.role);
  if (!isPrivileged && !user.canRequestNoInvoice) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { id } = await context.params;
  const form = await prisma.noInvoicePurchase.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      approvedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      settledBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      items: { orderBy: { rowNumber: "asc" } },
    },
  });

  if (!form) {
    return NextResponse.json({ error: "فرم یافت نشد" }, { status: 404 });
  }
  if (!isPrivileged && form.createdById !== user.id) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  return NextResponse.json({ form });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.noInvoicePurchase.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "فرم یافت نشد" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const today = toJalaliDate();

  if (action === "EDIT") {
    const isManager = ["ADMIN", "SITE_SUPERVISOR"].includes(user.role);
    const isCreatorPending =
      existing.createdById === user.id && existing.status === "PENDING_SUPERVISOR";

    if (!isManager && !isCreatorPending) {
      return NextResponse.json(
        {
          error:
            "فقط مدیر سیستم، سرپرست کارگاه یا ثبت‌کننده (پیش از تایید سرپرست) مجاز به ویرایش فرم هستند",
        },
        { status: 403 }
      );
    }

    const incomingItems = Array.isArray(body.items)
      ? body.items
          .filter(
            (it: { description?: string; quantity?: number }) =>
              String(it.description || "").trim() && Number(it.quantity) > 0
          )
          .map(
            (
              it: {
                description: string;
                quantity: number;
                price: number;
                notes?: string | null;
              },
              idx: number
            ) => ({
              rowNumber: idx + 1,
              description: String(it.description).trim(),
              quantity: Number(it.quantity),
              price: Math.max(0, Number(it.price) || 0),
              notes: it.notes ? String(it.notes).trim() : null,
            })
          )
      : null;

    if (incomingItems && incomingItems.length === 0) {
      return NextResponse.json(
        { error: "حداقل یک ردیف معتبر باید در فرم وجود داشته باشد" },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (incomingItems) {
        await tx.noInvoicePurchaseItem.deleteMany({
          where: { noInvoicePurchaseId: id },
        });
      }
      const nextTotal = incomingItems
        ? incomingItems.reduce((s: number, it: { price: number }) => s + it.price, 0)
        : existing.totalAmount;

      const form = await tx.noInvoicePurchase.update({
        where: { id },
        data: {
          officeOrSiteName:
            typeof body.officeOrSiteName === "string" && body.officeOrSiteName.trim()
              ? body.officeOrSiteName.trim()
              : existing.officeOrSiteName,
          requesterName:
            typeof body.requesterName === "string" && body.requesterName.trim()
              ? body.requesterName.trim()
              : existing.requesterName,
          requesterSignatureDataUrl: body.clearRequesterSignature
            ? null
            : existing.requesterSignatureDataUrl,
          pettyCashName:
            body.pettyCashName !== undefined
              ? String(body.pettyCashName || "").trim() || null
              : existing.pettyCashName,
          techManagerName:
            body.techManagerName !== undefined
              ? String(body.techManagerName || "").trim() || null
              : existing.techManagerName,
          totalAmount: nextTotal,
          notes:
            body.notes !== undefined
              ? String(body.notes || "").trim() || null
              : existing.notes,
          ...(incomingItems ? { items: { create: incomingItems } } : {}),
        },
        include: { items: { orderBy: { rowNumber: "asc" } } },
      });

      if (form.purchaseRequestId) {
        await syncLinkedPurchaseForNoInvoice(tx, form);
      }

      await tx.auditLog.create({
        data: {
          entityType: "NO_INVOICE_PURCHASE",
          entityId: existing.formNumber,
          userId: user.id,
          action: "EDIT",
          details: `ویرایش فرم خرید بدون فاکتور ${existing.formNumber} توسط ${user.fullName} — جمع کل جدید: ${form.totalAmount.toLocaleString("en-US")} ریال (${form.items.length} قلم)`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return form;
    });

    return NextResponse.json({ form: updated });
  }

  if (!PRIVILEGED_ROLES.includes(user.role)) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  if (action === "APPROVE" || action === "REJECT") {
    if (!["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
      return NextResponse.json(
        { error: "فقط سرپرست کارگاه یا مدیر سیستم مجاز به تایید/رد هستند" },
        { status: 403 }
      );
    }

    if (existing.status !== "PENDING_SUPERVISOR") {
      return NextResponse.json(
        { error: "فقط فرم‌های در انتظار تایید سرپرست قابل تایید یا رد هستند" },
        { status: 400 }
      );
    }

    const incomingApproveItems =
      action === "APPROVE" && Array.isArray(body.items)
        ? body.items
            .filter(
              (it: { description?: string; quantity?: number }) =>
                String(it.description || "").trim() && Number(it.quantity) > 0
            )
            .map(
              (
                it: {
                  description: string;
                  quantity: number;
                  price: number;
                  notes?: string | null;
                },
                idx: number
              ) => ({
                rowNumber: idx + 1,
                description: String(it.description).trim(),
                quantity: Number(it.quantity),
                price: Math.max(0, Number(it.price) || 0),
                notes: it.notes ? String(it.notes).trim() : null,
              })
            )
        : null;

    if (incomingApproveItems && incomingApproveItems.length === 0) {
      return NextResponse.json(
        { error: "حداقل یک ردیف معتبر باید در فرم وجود داشته باشد" },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (incomingApproveItems) {
        await tx.noInvoicePurchaseItem.deleteMany({
          where: { noInvoicePurchaseId: id },
        });
      }

      const nextTotal = incomingApproveItems
        ? incomingApproveItems.reduce(
            (s: number, it: { price: number }) => s + it.price,
            0
          )
        : existing.totalAmount;

      const form = await tx.noInvoicePurchase.update({
        where: { id },
        data: {
          status: action === "APPROVE" ? "APPROVED" : "REJECTED",
          approvedById: user.id,
          siteSupervisorName: user.fullName,
          siteSupervisorSigDataUrl: user.signatureDataUrl,
          approvedJalaliDate: today,
          totalAmount: nextTotal,
          notes:
            body.notes !== undefined
              ? String(body.notes || "").trim() || null
              : existing.notes,
          ...(incomingApproveItems ? { items: { create: incomingApproveItems } } : {}),
        },
        include: { items: { orderBy: { rowNumber: "asc" } } },
      });

      await tx.auditLog.create({
        data: {
          entityType: "NO_INVOICE_PURCHASE",
          entityId: existing.formNumber,
          userId: user.id,
          action: action === "APPROVE" ? "APPROVE" : "REJECT",
          details: `${
            action === "APPROVE" ? "تایید سرپرست کارگاه" : "رد فرم"
          } برای خرید بدون فاکتور ${existing.formNumber} توسط ${user.fullName}${
            action === "APPROVE" && nextTotal !== existing.totalAmount
              ? ` — جمع کل تاییدشده: ${nextTotal.toLocaleString("en-US")} ریال (اصلاح از ${existing.totalAmount.toLocaleString("en-US")} ریال)`
              : action === "APPROVE"
              ? ` — جمع کل: ${nextTotal.toLocaleString("en-US")} ریال`
              : ""
          }`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return form;
    });

    await sendNotifications({
      roles: action === "APPROVE" ? ["FINANCE", "ADMIN"] : ["ADMIN"],
      userIds: [existing.createdById],
      excludeUserId: user.id,
      title:
        action === "APPROVE"
          ? `تایید فرم خرید بدون فاکتور (${existing.formNumber})`
          : `رد فرم خرید بدون فاکتور (${existing.formNumber})`,
      message:
        action === "APPROVE"
          ? `فرم خرید بدون فاکتور ${existing.formNumber} توسط ${user.fullName} تایید و جهت تسویه به مالی ارسال شد.`
          : `فرم خرید بدون فاکتور ${existing.formNumber} توسط ${user.fullName} رد شد.`,
      link: "/finance?tab=no-invoice",
    });

    return NextResponse.json({ form: updated });
  }

  if (action === "SETTLE") {
    if (!["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role)) {
      return NextResponse.json(
        { error: "فقط امور مالی یا مدیر سیستم مجاز به ثبت تسویه هستند" },
        { status: 403 }
      );
    }

    if (existing.status !== "APPROVED") {
      return NextResponse.json(
        { error: "فقط فرم‌های تاییدشده توسط سرپرست قابل تسویه هستند" },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const settled = await tx.noInvoicePurchase.update({
        where: { id },
        data: {
          status: "SETTLED",
          settledById: user.id,
          settledJalaliDate: today,
          pettyCashName: body.pettyCashName
            ? String(body.pettyCashName).trim()
            : existing.pettyCashName || user.fullName,
          pettyCashSignatureDataUrl: user.signatureDataUrl,
          notes:
            body.notes !== undefined ? String(body.notes || "").trim() || null : existing.notes,
        },
        include: {
          items: { orderBy: { rowNumber: "asc" } },
          createdBy: { select: { id: true, fullName: true, departmentId: true } },
        },
      });

      let linkedPurNumber: string | null = null;
      let linkedPurId = settled.purchaseRequestId;

      if (!linkedPurId) {
        const pur = await createLinkedPurchaseForNoInvoice(
          tx,
          settled,
          {
            id: settled.createdBy.id,
            fullName: settled.createdBy.fullName,
            departmentId: settled.createdBy.departmentId,
          },
          {
            id: user.id,
            fullName: user.fullName,
            signatureDataUrl: user.signatureDataUrl,
          }
        );
        linkedPurId = pur.id;
        linkedPurNumber = pur.purchaseNumber;
      } else {
        await syncLinkedPurchaseForNoInvoice(tx, settled);
        const existingFin = await tx.approvalRecord.findFirst({
          where: { purchaseRequestId: linkedPurId, role: "FINANCE" },
        });
        if (!existingFin) {
          await tx.approvalRecord.create({
            data: {
              purchaseRequestId: linkedPurId,
              userId: user.id,
              role: "FINANCE",
              signerName: user.fullName,
              action: "APPROVED",
              comment: `تایید و تسویه مالی خرید بدون فاکتور ${existing.formNumber}`,
              signatureDataUrl: user.signatureDataUrl,
              verificationCode: generateVerificationCode(),
              jalaliDateTime: toJalaliDateTime(),
            },
          });
        }
        await tx.purchaseBatch.updateMany({
          where: { purchaseRequestId: linkedPurId },
          data: {
            financeStatus: "APPROVED",
            financeReviewedById: user.id,
            financeReviewedJalali: toJalaliDateTime(),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          entityType: "NO_INVOICE_PURCHASE",
          entityId: existing.formNumber,
          userId: user.id,
          action: "SETTLE",
          details: `تایید و تسویه مالی فرم خرید بدون فاکتور ${existing.formNumber} توسط ${user.fullName} — مبلغ: ${settled.totalAmount.toLocaleString("en-US")} ریال${
            linkedPurNumber ? ` — صدور برگه خرید ${linkedPurNumber} با امضای مالی` : ""
          }`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return { ...settled, purchaseRequestId: linkedPurId };
    });

    await sendNotifications({
      userIds: [existing.createdById],
      excludeUserId: user.id,
      title: `تسویه فرم خرید بدون فاکتور (${existing.formNumber})`,
      message: `فرم خرید بدون فاکتور ${existing.formNumber} به مبلغ ${updated.totalAmount.toLocaleString(
        "en-US"
      )} ریال توسط ${user.fullName} تسویه شد.`,
      link: "/finance?tab=no-invoice",
    });

    return NextResponse.json({ form: updated });
  }

  return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم مجاز به حذف است" }, { status: 403 });
  }
  const { id } = await context.params;
  const existing = await prisma.noInvoicePurchase.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "فرم یافت نشد" }, { status: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        entityType: "NO_INVOICE_PURCHASE",
        entityId: existing.formNumber,
        userId: user.id,
        action: "DELETE",
        details: `حذف فرم خرید بدون فاکتور ${existing.formNumber} توسط ${user.fullName}`,
        jalaliDateTime: toJalaliDateTime(),
      },
    });
    await tx.noInvoicePurchase.delete({ where: { id } });
    if (existing.purchaseRequestId) {
      await tx.purchaseRequest.deleteMany({
        where: { id: existing.purchaseRequestId },
      });
    }
  });

  return NextResponse.json({ ok: true });
}
