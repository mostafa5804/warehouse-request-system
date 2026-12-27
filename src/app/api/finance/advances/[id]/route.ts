import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";
import {
  normalizeNationalCode,
  validateNationalCode,
  validateSheba,
} from "@/lib/iran-validator";
import {
  createLinkedPurchaseForAdvance,
  syncLinkedPurchaseForAdvance,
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
  if (!isPrivileged && !user.canRequestAdvance) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { id } = await context.params;
  const advance = await prisma.advanceRequest.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      approvedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
    },
  });

  if (!advance) {
    return NextResponse.json({ error: "فرم مساعده یافت نشد" }, { status: 404 });
  }
  if (!isPrivileged && advance.createdById !== user.id) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  return NextResponse.json({ advance });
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
  const existing = await prisma.advanceRequest.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "فرم مساعده یافت نشد" }, { status: 404 });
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

    const nextApplicantName =
      typeof body.applicantName === "string" && body.applicantName.trim()
        ? body.applicantName.trim()
        : existing.applicantName;

    const rawNatCode =
      body.nationalCode !== undefined
        ? normalizeNationalCode(String(body.nationalCode || ""))
        : existing.nationalCode
        ? normalizeNationalCode(existing.nationalCode)
        : "";
    if (!rawNatCode || !validateNationalCode(rawNatCode)) {
      return NextResponse.json(
        { error: "کد ملی متقاضی الزامی است و باید ۱۰ رقم معتبر باشد" },
        { status: 400 }
      );
    }

    const rawSheba =
      body.shebaNumber !== undefined
        ? String(body.shebaNumber || "")
        : existing.shebaNumber || "";
    const shebaCheck = validateSheba(rawSheba);
    if (!shebaCheck.valid) {
      return NextResponse.json(
        { error: shebaCheck.error || "شماره شبا نامعتبر است" },
        { status: 400 }
      );
    }

    const clearApplicantSig = Boolean(body.clearApplicantSignature);

    const updated = await prisma.$transaction(async (tx) => {
      const adv = await tx.advanceRequest.update({
        where: { id },
        data: {
          addressedTo:
            typeof body.addressedTo === "string" && body.addressedTo.trim()
              ? body.addressedTo.trim()
              : existing.addressedTo,
          applicantName: nextApplicantName,
          applicantUnit:
            typeof body.applicantUnit === "string" && body.applicantUnit.trim()
              ? body.applicantUnit.trim()
              : existing.applicantUnit,
          nationalCode: rawNatCode,
          shebaNumber: shebaCheck.normalized,
          bankName: shebaCheck.bankName,
          reason:
            typeof body.reason === "string" && body.reason.trim()
              ? body.reason.trim()
              : existing.reason,
          requestedAmount:
            Number(body.requestedAmount) > 0 && Number.isFinite(Number(body.requestedAmount))
              ? Number(body.requestedAmount)
              : existing.requestedAmount,
          ...(isManager
            ? {
                approvedAmount:
                  body.approvedAmount === "" || body.approvedAmount === null
                    ? null
                    : body.approvedAmount !== undefined &&
                      Number(body.approvedAmount) >= 0 &&
                      Number.isFinite(Number(body.approvedAmount))
                    ? Number(body.approvedAmount)
                    : existing.approvedAmount,
                paymentMethod:
                  body.paymentMethod === "CHECK" || body.paymentMethod === "CASH"
                    ? body.paymentMethod
                    : existing.paymentMethod,
                checkNumber:
                  body.checkNumber !== undefined
                    ? String(body.checkNumber || "").trim() || null
                    : existing.checkNumber,
                receivedAmount:
                  body.receivedAmount === "" || body.receivedAmount === null
                    ? null
                    : body.receivedAmount !== undefined &&
                      Number(body.receivedAmount) >= 0 &&
                      Number.isFinite(Number(body.receivedAmount))
                    ? Number(body.receivedAmount)
                    : existing.receivedAmount,
                receiverName:
                  body.receiverName !== undefined
                    ? String(body.receiverName || "").trim() || null
                    : existing.receiverName,
              }
            : {}),
          installmentMonths:
            body.installmentMonths === "" || body.installmentMonths === null
              ? null
              : body.installmentMonths !== undefined && Number(body.installmentMonths) > 0
              ? Number(body.installmentMonths)
              : existing.installmentMonths,
          applicantSignatureDataUrl: clearApplicantSig
            ? null
            : existing.applicantSignatureDataUrl,
          notes:
            body.notes !== undefined
              ? String(body.notes || "").trim() || null
              : existing.notes,
        },
      });

      if (adv.purchaseRequestId) {
        await syncLinkedPurchaseForAdvance(tx, adv);
      }

      await tx.auditLog.create({
        data: {
          entityType: "ADVANCE_REQUEST",
          entityId: existing.formNumber,
          userId: user.id,
          action: "EDIT",
          details: `ویرایش فرم مساعده ${existing.formNumber} توسط ${user.fullName} — متقاضی: ${adv.applicantName}، مبلغ درخواستی: ${adv.requestedAmount.toLocaleString("en-US")} ریال${
            adv.approvedAmount !== null
              ? `، مبلغ تایید: ${adv.approvedAmount.toLocaleString("en-US")} ریال`
              : ""
          }`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return adv;
    });

    return NextResponse.json({ advance: updated });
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

    const updated = await prisma.advanceRequest.update({
      where: { id },
      data: {
        status: action === "APPROVE" ? "APPROVED" : "REJECTED",
        approvedAmount:
          action === "APPROVE"
            ? Number(body.approvedAmount) > 0 && Number.isFinite(Number(body.approvedAmount))
              ? Number(body.approvedAmount)
              : existing.requestedAmount
            : null,
        approvedById: user.id,
        supervisorName: user.fullName,
        supervisorSignatureDataUrl: user.signatureDataUrl,
        supervisorJalaliDate: today,
        installmentMonths:
          body.installmentMonths !== undefined && body.installmentMonths !== ""
            ? Number(body.installmentMonths)
            : existing.installmentMonths,
        notes: body.notes !== undefined ? String(body.notes || "").trim() || null : existing.notes,
      },
    });

    await prisma.auditLog.create({
      data: {
        entityType: "ADVANCE_REQUEST",
        entityId: existing.formNumber,
        userId: user.id,
        action: action === "APPROVE" ? "APPROVE" : "REJECT",
        details: `${
          action === "APPROVE" ? "تایید سرپرست کارگاه" : "رد فرم مساعده"
        } برای ${existing.formNumber} توسط ${user.fullName}${
          updated.approvedAmount
            ? updated.approvedAmount !== existing.requestedAmount
              ? ` — مبلغ تاییدشده: ${updated.approvedAmount.toLocaleString("en-US")} ریال (اصلاح از مبلغ درخواستی ${existing.requestedAmount.toLocaleString("en-US")} ریال)`
              : ` — مبلغ تاییدشده: ${updated.approvedAmount.toLocaleString("en-US")} ریال`
            : ""
        }`,
        jalaliDateTime: toJalaliDateTime(),
      },
    });

    await sendNotifications({
      roles: action === "APPROVE" ? ["FINANCE", "ADMIN"] : ["ADMIN"],
      userIds: [existing.createdById],
      excludeUserId: user.id,
      title:
        action === "APPROVE"
          ? `تایید فرم مساعده (${existing.formNumber})`
          : `رد فرم مساعده (${existing.formNumber})`,
      message:
        action === "APPROVE"
          ? `فرم مساعده «${existing.applicantName}» توسط ${user.fullName} تایید و جهت پرداخت به امور مالی ارجاع شد.`
          : `فرم مساعده «${existing.applicantName}» توسط ${user.fullName} رد شد.`,
      link: "/finance?tab=advances",
    });

    return NextResponse.json({ advance: updated });
  }

  if (action === "PAY") {
    if (!["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role)) {
      return NextResponse.json(
        { error: "فقط امور مالی یا مدیر سیستم مجاز به ثبت پرداخت هستند" },
        { status: 403 }
      );
    }

    if (existing.status !== "APPROVED") {
      return NextResponse.json(
        { error: "فقط فرم‌های تاییدشده توسط سرپرست قابل پرداخت هستند" },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const paid = await tx.advanceRequest.update({
        where: { id },
        data: {
          status: "PAID",
          installmentMonths:
            body.installmentMonths !== undefined && body.installmentMonths !== ""
              ? Number(body.installmentMonths)
              : existing.installmentMonths,
          paymentMethod: body.paymentMethod === "CHECK" ? "CHECK" : "CASH",
          checkNumber: body.checkNumber ? String(body.checkNumber).trim() : null,
          receivedAmount:
            Number(body.receivedAmount) > 0 && Number.isFinite(Number(body.receivedAmount))
              ? Number(body.receivedAmount)
              : existing.approvedAmount ?? existing.requestedAmount,
          receiverName: body.receiverName
            ? String(body.receiverName).trim()
            : existing.applicantName,
          receiverSignatureDataUrl:
            typeof body.receiverSignatureDataUrl === "string" &&
            body.receiverSignatureDataUrl.startsWith("data:image/")
              ? body.receiverSignatureDataUrl
              : existing.receiverSignatureDataUrl,
          notes:
            body.notes !== undefined ? String(body.notes || "").trim() || null : existing.notes,
        },
        include: {
          createdBy: { select: { id: true, fullName: true, departmentId: true } },
        },
      });

      let linkedPurNumber: string | null = null;
      let linkedPurId = paid.purchaseRequestId;

      if (!linkedPurId) {
        const pur = await createLinkedPurchaseForAdvance(
          tx,
          paid,
          {
            id: paid.createdBy.id,
            fullName: paid.createdBy.fullName,
            departmentId: paid.createdBy.departmentId,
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
        await syncLinkedPurchaseForAdvance(tx, paid);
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
              comment: `تایید و پرداخت مالی فرم مساعده ${existing.formNumber}`,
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
          entityType: "ADVANCE_REQUEST",
          entityId: existing.formNumber,
          userId: user.id,
          action: "PAY",
          details: `ثبت پرداخت مالی فرم مساعده ${existing.formNumber} توسط ${user.fullName} — روش: ${
            paid.paymentMethod === "CHECK" ? `چک (${paid.checkNumber || "—"})` : "نقدی/کارت‌به‌کارت"
          }، مبلغ: ${(paid.receivedAmount ?? paid.approvedAmount ?? paid.requestedAmount).toLocaleString("en-US")} ریال${
            linkedPurNumber ? ` — صدور برگه خرید ${linkedPurNumber} با امضای مالی` : ""
          }`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return { ...paid, purchaseRequestId: linkedPurId };
    });

    await sendNotifications({
      userIds: [existing.createdById],
      excludeUserId: user.id,
      title: `پرداخت فرم مساعده (${existing.formNumber})`,
      message: `فرم مساعده «${existing.applicantName}» به مبلغ ${(
        updated.receivedAmount ??
        updated.approvedAmount ??
        updated.requestedAmount
      ).toLocaleString("en-US")} ریال توسط ${user.fullName} پرداخت شد.`,
      link: "/finance?tab=advances",
    });

    return NextResponse.json({ advance: updated });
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
  const existing = await prisma.advanceRequest.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "فرم مساعده یافت نشد" }, { status: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        entityType: "ADVANCE_REQUEST",
        entityId: existing.formNumber,
        userId: user.id,
        action: "DELETE",
        details: `حذف فرم مساعده ${existing.formNumber} توسط ${user.fullName}`,
        jalaliDateTime: toJalaliDateTime(),
      },
    });
    await tx.advanceRequest.delete({ where: { id } });
    if (existing.purchaseRequestId) {
      await tx.purchaseRequest.deleteMany({
        where: { id: existing.purchaseRequestId },
      });
    }
  });

  return NextResponse.json({ ok: true });
}
