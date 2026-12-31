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
  if (!isPrivileged && !user.canRequestAdvance) {
    return NextResponse.json(
      { error: "شما مجوز مشاهده فرم‌های مساعده را ندارید" },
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
      { applicantName: { contains: q } },
      { applicantUnit: { contains: q } },
      { reason: { contains: q } },
      { nationalCode: { contains: q } },
      { shebaNumber: { contains: q } },
    ];
  }

  const advances = await prisma.advanceRequest.findMany({
    where,
    include: {
      createdBy: { select: { id: true, fullName: true } },
      approvedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  return NextResponse.json({ advances });
}

const createAdvanceSchema = z.object({
  addressedTo: z.string().trim().min(1).default("سرپرست کارگاه"),
  applicantName: z.string().trim().min(2, "نام متقاضی الزامی است"),
  applicantUnit: z.string().trim().min(1, "واحد محل خدمت الزامی است"),
  nationalCode: z.string().trim().min(1, "کد ملی متقاضی الزامی است"),
  shebaNumber: z.string().trim().min(1, "شماره شبا الزامی است"),
  reason: z.string().trim().min(2, "شرح بابت مساعده الزامی است"),
  requestedAmount: z.number().finite().positive("مبلغ مساعده باید بیشتر از صفر باشد"),
  workerCode: z.string().trim().max(40).nullable().optional(),
  workerName: z.string().trim().max(120).nullable().optional(),
  applicantSignatureDataUrl: z.string().nullable().optional(),
  installmentMonths: z.number().int().min(1).max(60).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  autoApprove: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!PRIVILEGED_ROLES.includes(user.role) && !user.canRequestAdvance) {
    return NextResponse.json(
      { error: "شما مجوز ثبت فرم مساعده را ندارید" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createAdvanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات فرم نامعتبر است" },
        { status: 400 }
      );
    }

    const normalizedNatCode = normalizeNationalCode(parsed.data.nationalCode);
    if (!normalizedNatCode || !validateNationalCode(normalizedNatCode)) {
      return NextResponse.json(
        { error: "کد ملی متقاضی الزامی است و باید ۱۰ رقم معتبر باشد" },
        { status: 400 }
      );
    }

    const shebaCheck = validateSheba(parsed.data.shebaNumber);
    if (!shebaCheck.valid) {
      return NextResponse.json(
        { error: shebaCheck.error || "شماره شبا نامعتبر است" },
        { status: 400 }
      );
    }

    const jalaliDate = toJalaliDate();
    const canSelfApprove =
      parsed.data.autoApprove &&
      ["ADMIN", "SITE_SUPERVISOR"].includes(user.role);

    const isSelfApplicant =
      parsed.data.applicantName.trim() === user.fullName.trim();
    const applicantSig =
      parsed.data.applicantSignatureDataUrl ||
      (isSelfApplicant ? user.signatureDataUrl : null) ||
      null;

    const created = await prisma.$transaction(async (tx) => {
      const formNumber = await nextDocumentNumber(tx, "ADV");
      const adv = await tx.advanceRequest.create({
        data: {
          formNumber,
          documentCode: "FM12",
          jalaliDate,
          addressedTo: parsed.data.addressedTo,
          applicantName: parsed.data.applicantName,
          applicantUnit: parsed.data.applicantUnit,
          nationalCode: normalizedNatCode,
          shebaNumber: shebaCheck.normalized,
          bankName: shebaCheck.bankName,
          reason: parsed.data.reason,
          requestedAmount: parsed.data.requestedAmount,
          workerCode: parsed.data.workerCode || null,
          workerName: parsed.data.workerName || null,
          syncStatus: parsed.data.workerCode ? "PENDING" : null,
          applicantSignatureDataUrl: applicantSig,
          installmentMonths: parsed.data.installmentMonths ?? null,
          notes: parsed.data.notes || null,
          createdById: user.id,
          status: canSelfApprove ? "APPROVED" : "PENDING_SUPERVISOR",
          ...(canSelfApprove
            ? {
                approvedAmount: parsed.data.requestedAmount,
                approvedById: user.id,
                supervisorName: user.fullName,
                supervisorSignatureDataUrl: user.signatureDataUrl,
                supervisorJalaliDate: jalaliDate,
              }
            : {}),
        },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          approvedBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "ADVANCE_REQUEST",
          entityId: formNumber,
          userId: user.id,
          action: "CREATE",
          details: `ثبت فرم مساعده ${formNumber} به نام «${adv.applicantName}» (${adv.applicantUnit}) به مبلغ ${adv.requestedAmount.toLocaleString("en-US")} ریال توسط ${user.fullName}${
            canSelfApprove ? " (با تایید همزمان سرپرست کارگاه)" : ""
          }`,
          jalaliDateTime: toJalaliDateTime(),
        },
      });

      return adv;
    });

    await sendNotifications({
      roles: canSelfApprove ? ["FINANCE", "ADMIN"] : ["ADMIN", "SITE_SUPERVISOR"],
      excludeUserId: user.id,
      title: `فرم دریافت مساعده جدید (${created.formNumber})`,
      message: `فرم مساعده به نام «${created.applicantName}» به مبلغ ${created.requestedAmount.toLocaleString(
        "en-US"
      )} ریال ثبت شد.`,
      link: "/finance?tab=advances",
    });

    return NextResponse.json({ advance: created }, { status: 201 });
  } catch (err) {
    console.error("Create advance error:", err);
    return NextResponse.json({ error: "خطا در ثبت فرم مساعده" }, { status: 500 });
  }
}
