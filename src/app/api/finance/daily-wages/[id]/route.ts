import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits, toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";
import {
  normalizeNationalCode,
  validateNationalCode,
  validateSheba,
} from "@/lib/iran-validator";
import {
  createLinkedPurchaseForDailyWage,
  syncLinkedPurchaseForDailyWage,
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
  if (!isPrivileged && !user.canRequestDailyWage) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { id } = await context.params;
  const dailyWage = await prisma.dailyWageForm.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      approvedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      paidBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
    },
  });

  if (!dailyWage) {
    return NextResponse.json({ error: "فرم دستمزد روزمزد یافت نشد" }, { status: 404 });
  }
  if (!isPrivileged && dailyWage.createdById !== user.id) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  return NextResponse.json({ dailyWage });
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
  const existing = await prisma.dailyWageForm.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "فرم دستمزد روزمزد یافت نشد" }, { status: 404 });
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
            "فقط مدیر سیستم و سرپرست کارگاه (در همه مراحل) یا ثبت‌کننده فرم (پیش از تایید سرپرست) مجاز به ویرایش هستند",
        },
        { status: 403 }
      );
    }

    const nextWorkerFullName =
      typeof body.workerFullName === "string" && body.workerFullName.trim().length >= 2
        ? body.workerFullName.trim()
        : existing.workerFullName;

    const nextProjectName =
      typeof body.projectName === "string" && body.projectName.trim().length >= 2
        ? body.projectName.trim()
        : existing.projectName;

    const nextFromDate =
      typeof body.fromJalaliDate === "string" && body.fromJalaliDate.trim().length >= 6
        ? toEnglishDigits(body.fromJalaliDate.trim())
        : existing.fromJalaliDate;

    const nextToDate =
      typeof body.toJalaliDate === "string" && body.toJalaliDate.trim().length >= 6
        ? toEnglishDigits(body.toJalaliDate.trim())
        : existing.toJalaliDate;

    const nextWorkDays =
      body.workDays !== undefined
        ? Number(body.workDays)
        : existing.workDays;
    if (!Number.isFinite(nextWorkDays) || nextWorkDays <= 0) {
      return NextResponse.json(
        { error: "تعداد روز کارکرد باید بیشتر از صفر باشد" },
        { status: 400 }
      );
    }

    const nextDailyWage =
      body.dailyWage !== undefined
        ? Number(body.dailyWage)
        : existing.dailyWage;
    if (!Number.isFinite(nextDailyWage) || nextDailyWage <= 0) {
      return NextResponse.json(
        { error: "مزد روزانه باید بیشتر از صفر باشد" },
        { status: 400 }
      );
    }

    // Strict Sheba re-validation
    const rawSheba =
      body.shebaNumber !== undefined ? String(body.shebaNumber) : existing.shebaNumber;
    const shebaCheck = validateSheba(rawSheba);
    if (!shebaCheck.valid) {
      return NextResponse.json(
        { error: shebaCheck.error || "شماره شبا نامعتبر است" },
        { status: 400 }
      );
    }

    // Mandatory National Code re-validation
    const rawNatCode =
      body.nationalCode !== undefined
        ? normalizeNationalCode(String(body.nationalCode || ""))
        : existing.nationalCode
        ? normalizeNationalCode(existing.nationalCode)
        : "";
    if (!rawNatCode || !validateNationalCode(rawNatCode)) {
      return NextResponse.json(
        { error: "کد ملی کارگر الزامی است و باید ۱۰ رقم معتبر باشد" },
        { status: 400 }
      );
    }
    const nextNationalCode = rawNatCode;

    // No tax deduction per user instruction
    const totalAmount = Math.round(nextWorkDays * nextDailyWage);
    const taxPercent = 0;
    const taxAmount = 0;
    const netPayable = totalAmount;

    const updated = await prisma.$transaction(async (tx) => {
      const form = await tx.dailyWageForm.update({
        where: { id },
        data: {
          workerFullName: nextWorkerFullName,
          nationalCode: nextNationalCode,
          workDays: nextWorkDays,
          fromJalaliDate: nextFromDate,
          toJalaliDate: nextToDate,
          dailyWage: nextDailyWage,
          projectName: nextProjectName,
          totalAmount,
          taxPercent,
          taxAmount,
          netPayable,
          shebaNumber: shebaCheck.normalized,
          bankName: shebaCheck.bankName,
          ...(isManager && body.paymentMethod !== undefined
            ? { paymentMethod: String(body.paymentMethod || "").trim() || null }
            : {}),
          ...(isManager && body.payerName !== undefined
            ? { payerName: String(body.payerName || "").trim() || null }
            : {}),
          notes:
            body.notes !== undefined
              ? String(body.notes || "").trim() || null
              : existing.notes,
        },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          approvedBy: { select: { id: true, fullName: true } },
          paidBy: { select: { id: true, fullName: true } },
        },
      });

      if (form.purchaseRequestId) {
        await syncLinkedPurchaseForDailyWage(tx, form);
      }

      await tx.auditLog.create({
        data: {
          entityType: "DAILY_WAGE_FORM",
          entityId: existing.formNumber,
          userId: user.id,
          action: "EDIT",
          details: `ویرایش فرم دستمزد روزمزد ${existing.formNumber} توسط ${user.fullName} — کارگر: ${form.workerFullName}، ${form.workDays} روز، مبلغ کل: ${form.totalAmount.toLocaleString("en-US")} ریال، شبا: ${form.shebaNumber}`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return form;
    });

    return NextResponse.json({ dailyWage: updated });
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

    let nextWorkDays = existing.workDays;
    let nextDailyWage = existing.dailyWage;
    if (action === "APPROVE") {
      if (body.workDays !== undefined && body.workDays !== "") {
        const parsedDays = Number(body.workDays);
        if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
          return NextResponse.json(
            { error: "تعداد روز کارکرد باید بیشتر از صفر باشد" },
            { status: 400 }
          );
        }
        nextWorkDays = parsedDays;
      }
      if (body.dailyWage !== undefined && body.dailyWage !== "") {
        const parsedWage = Number(body.dailyWage);
        if (!Number.isFinite(parsedWage) || parsedWage <= 0) {
          return NextResponse.json(
            { error: "مزد روزانه باید بیشتر از صفر باشد" },
            { status: 400 }
          );
        }
        nextDailyWage = parsedWage;
      }
    }

    const nextTotalAmount = Math.round(nextWorkDays * nextDailyWage);
    const adjustedOnApprove =
      action === "APPROVE" &&
      (nextWorkDays !== existing.workDays || nextDailyWage !== existing.dailyWage);

    const updated = await prisma.$transaction(async (tx) => {
      const form = await tx.dailyWageForm.update({
        where: { id },
        data: {
          status: action === "APPROVE" ? "APPROVED" : "REJECTED",
          ...(action === "APPROVE"
            ? {
                workDays: nextWorkDays,
                dailyWage: nextDailyWage,
                totalAmount: nextTotalAmount,
                taxPercent: 0,
                taxAmount: 0,
                netPayable: nextTotalAmount,
              }
            : {}),
          approvedById: user.id,
          supervisorName: user.fullName,
          supervisorSigDataUrl: user.signatureDataUrl,
          approvedJalaliDate: today,
          notes:
            body.notes !== undefined
              ? String(body.notes || "").trim() || null
              : existing.notes,
        },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          approvedBy: { select: { id: true, fullName: true } },
          paidBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "DAILY_WAGE_FORM",
          entityId: existing.formNumber,
          userId: user.id,
          action: action === "APPROVE" ? "APPROVE" : "REJECT",
          details: `${
            action === "APPROVE" ? "تایید سرپرست کارگاه" : "رد فرم دستمزد روزمزد"
          } برای ${existing.formNumber} («${existing.workerFullName}»، مبلغ ${form.totalAmount.toLocaleString("en-US")} ریال${
            adjustedOnApprove
              ? ` — اصلاح حین تایید از ${existing.workDays} روز × ${existing.dailyWage.toLocaleString("en-US")} به ${form.workDays} روز × ${form.dailyWage.toLocaleString("en-US")} ریال`
              : ""
          }) توسط ${user.fullName}`,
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
          ? `تایید فرم دستمزد روزمزد (${existing.formNumber})`
          : `رد فرم دستمزد روزمزد (${existing.formNumber})`,
      message:
        action === "APPROVE"
          ? `فرم دستمزد روزمزد «${existing.workerFullName}» توسط ${user.fullName} تایید و جهت پرداخت به امور مالی ارجاع شد.`
          : `فرم دستمزد روزمزد «${existing.workerFullName}» توسط ${user.fullName} رد شد.`,
      link: "/finance?tab=daily-wages",
    });

    return NextResponse.json({ dailyWage: updated });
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

    const paymentMethod =
      typeof body.paymentMethod === "string" && body.paymentMethod.trim()
        ? body.paymentMethod.trim()
        : "واریز به شبا";
    const payerName =
      typeof body.payerName === "string" && body.payerName.trim()
        ? body.payerName.trim()
        : user.fullName;

    const updated = await prisma.$transaction(async (tx) => {
      const paid = await tx.dailyWageForm.update({
        where: { id },
        data: {
          status: "PAID",
          paidById: user.id,
          paidJalaliDate: today,
          paymentMethod,
          payerName,
          notes:
            body.notes !== undefined
              ? String(body.notes || "").trim() || null
              : existing.notes,
        },
        include: {
          createdBy: {
            select: {
              id: true,
              fullName: true,
              departmentId: true,
              signatureDataUrl: true,
            },
          },
          approvedBy: { select: { id: true, fullName: true } },
          paidBy: { select: { id: true, fullName: true } },
        },
      });

      let linkedPurNumber: string | null = null;
      let linkedPurId = paid.purchaseRequestId;

      if (!linkedPurId) {
        const pur = await createLinkedPurchaseForDailyWage(
          tx,
          paid,
          {
            id: paid.createdBy.id,
            fullName: paid.createdBy.fullName,
            departmentId: paid.createdBy.departmentId,
            signatureDataUrl: paid.createdBy.signatureDataUrl,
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
        await syncLinkedPurchaseForDailyWage(tx, paid);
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
              comment: `تایید و پرداخت مالی فرم دستمزد روزمزد ${existing.formNumber}`,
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
          entityType: "DAILY_WAGE_FORM",
          entityId: existing.formNumber,
          userId: user.id,
          action: "PAY",
          details: `ثبت پرداخت مالی فرم دستمزد روزمزد ${existing.formNumber} توسط ${user.fullName} — روش: ${paymentMethod}، پرداخت‌کننده: ${payerName}، مبلغ: ${paid.totalAmount.toLocaleString("en-US")} ریال، شبا: ${paid.shebaNumber}${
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
      title: `پرداخت فرم دستمزد روزمزد (${existing.formNumber})`,
      message: `فرم دستمزد روزمزد «${existing.workerFullName}» به مبلغ ${updated.totalAmount.toLocaleString(
        "en-US"
      )} ریال توسط ${user.fullName} پرداخت شد.`,
      link: "/finance?tab=daily-wages",
    });

    return NextResponse.json({ dailyWage: updated });
  }

  return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به حذف هستند" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.dailyWageForm.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "فرم دستمزد روزمزد یافت نشد" }, { status: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        entityType: "DAILY_WAGE_FORM",
        entityId: existing.formNumber,
        userId: user.id,
        action: "DELETE",
        details: `حذف فرم دستمزد روزمزد ${existing.formNumber} («${existing.workerFullName}») توسط ${user.fullName}`,
        jalaliDateTime: toJalaliDateTime(),
      },
    });
    await tx.dailyWageForm.delete({ where: { id } });
    if (existing.purchaseRequestId) {
      await tx.purchaseRequest.deleteMany({
        where: { id: existing.purchaseRequestId },
      });
    }
  });

  return NextResponse.json({ ok: true });
}
