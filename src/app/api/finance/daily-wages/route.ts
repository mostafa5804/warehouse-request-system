import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits, toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";
import {
  normalizeNationalCode,
  validateNationalCode,
  validateSheba,
} from "@/lib/iran-validator";

const PRIVILEGED_ROLES = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"];

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  const isPrivileged = PRIVILEGED_ROLES.includes(user.role);
  if (!isPrivileged && !user.canRequestDailyWage) {
    return NextResponse.json(
      { error: "شما مجوز مشاهده فرم‌های دستمزد کارگران روزمزد را ندارید" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = toEnglishDigits(searchParams.get("q")?.trim() || "");

  const where: Record<string, unknown> = {};
  if (!isPrivileged) {
    where.createdById = user.id;
  }
  if (q) {
    where.OR = [
      { formNumber: { contains: q } },
      { workerFullName: { contains: q } },
      { nationalCode: { contains: q } },
      { projectName: { contains: q } },
      { shebaNumber: { contains: q.toUpperCase() } },
      { bankName: { contains: q } },
    ];
  }

  const dailyWages = await prisma.dailyWageForm.findMany({
    where,
    include: {
      createdBy: { select: { id: true, fullName: true } },
      approvedBy: { select: { id: true, fullName: true } },
      paidBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ dailyWages });
}

const createDailyWageSchema = z.object({
  workerFullName: z.string().trim().min(2, "نام و نام خانوادگی کارگر الزامی است"),
  nationalCode: z.string().trim().min(1, "کد ملی کارگر الزامی است"),
  workDays: z.number().finite().positive("تعداد روز کارکرد باید بیشتر از صفر باشد"),
  fromJalaliDate: z.string().trim().min(6, "تاریخ شروع کارکرد الزامی است"),
  toJalaliDate: z.string().trim().min(6, "تاریخ پایان کارکرد الزامی است"),
  dailyWage: z.number().finite().positive("مزد روزانه باید بیشتر از صفر باشد"),
  projectName: z.string().trim().min(2, "نام پروژه الزامی است"),
  shebaNumber: z.string().trim().min(1, "شماره شبا الزامی است"),
  notes: z.string().trim().max(500).nullable().optional(),
  autoApprove: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!PRIVILEGED_ROLES.includes(user.role) && !user.canRequestDailyWage) {
    return NextResponse.json(
      { error: "شما مجوز ثبت فرم دستمزد کارگران روزمزد را ندارید" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createDailyWageSchema.safeParse({
      ...body,
      workDays: Number(body.workDays),
      dailyWage: Number(body.dailyWage),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات فرم نامعتبر است" },
        { status: 400 }
      );
    }

    // Strict Sheba validation (ISO 7064 Mod 97) — reject invalid Sheba immediately
    const shebaCheck = validateSheba(parsed.data.shebaNumber);
    if (!shebaCheck.valid) {
      return NextResponse.json(
        { error: shebaCheck.error || "شماره شبا نامعتبر است" },
        { status: 400 }
      );
    }

    // Mandatory National Code validation
    const rawNationalCode = normalizeNationalCode(parsed.data.nationalCode);
    if (!rawNationalCode || !validateNationalCode(rawNationalCode)) {
      return NextResponse.json(
        { error: "کد ملی کارگر الزامی است و باید ۱۰ رقم معتبر باشد" },
        { status: 400 }
      );
    }

    const fromJalaliDate = toEnglishDigits(parsed.data.fromJalaliDate);
    const toJalaliDateVal = toEnglishDigits(parsed.data.toJalaliDate);
    const totalAmount = Math.round(parsed.data.workDays * parsed.data.dailyWage);
    // No tax deduction per user instruction
    const taxPercent = 0;
    const taxAmount = 0;
    const netPayable = totalAmount;

    const jalaliDate = toJalaliDate();
    const canSelfApprove =
      parsed.data.autoApprove &&
      ["ADMIN", "SITE_SUPERVISOR"].includes(user.role);

    const created = await prisma.$transaction(async (tx) => {
      const formNumber = await nextDocumentNumber(tx, "DWG");
      const form = await tx.dailyWageForm.create({
        data: {
          formNumber,
          documentCode: "FM16",
          jalaliDate,
          workerFullName: parsed.data.workerFullName,
          nationalCode: rawNationalCode || null,
          workDays: parsed.data.workDays,
          fromJalaliDate,
          toJalaliDate: toJalaliDateVal,
          dailyWage: parsed.data.dailyWage,
          projectName: parsed.data.projectName,
          totalAmount,
          taxPercent,
          taxAmount,
          netPayable,
          shebaNumber: shebaCheck.normalized,
          bankName: shebaCheck.bankName,
          notes: parsed.data.notes || null,
          createdById: user.id,
          status: canSelfApprove ? "APPROVED" : "PENDING_SUPERVISOR",
          ...(canSelfApprove
            ? {
                approvedById: user.id,
                supervisorName: user.fullName,
                supervisorSigDataUrl: user.signatureDataUrl,
                approvedJalaliDate: jalaliDate,
              }
            : {}),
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
          entityId: formNumber,
          userId: user.id,
          action: "CREATE",
          details: `ثبت فرم دستمزد کارگر روزمزد ${formNumber} به نام «${form.workerFullName}» (${form.workDays} روز کارکرد، مبلغ کل ${form.totalAmount.toLocaleString("en-US")} ریال، شبا ${form.shebaNumber}${
            form.bankName ? ` — بانک ${form.bankName}` : ""
          }) توسط ${user.fullName}${
            canSelfApprove ? " (با تایید همزمان سرپرست کارگاه)" : ""
          }`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return form;
    });

    await sendNotifications({
      roles: canSelfApprove ? ["FINANCE", "ADMIN"] : ["ADMIN", "SITE_SUPERVISOR"],
      excludeUserId: user.id,
      title: `فرم دستمزد کارگر روزمزد جدید (${created.formNumber})`,
      message: `فرم دستمزد روزمزد به نام «${created.workerFullName}» به مبلغ ${created.totalAmount.toLocaleString(
        "en-US"
      )} ریال (${created.workDays} روز) ثبت شد.`,
      link: "/finance?tab=daily-wages",
    });

    return NextResponse.json({ dailyWage: created }, { status: 201 });
  } catch (err) {
    console.error("Create daily wage error:", err);
    return NextResponse.json(
      { error: "خطا در ثبت فرم دستمزد کارگر روزمزد" },
      { status: 500 }
    );
  }
}
