import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits, toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

const PRIVILEGED_ROLES = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"];

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  const isPrivileged = PRIVILEGED_ROLES.includes(user.role);
  if (!isPrivileged && !user.canRequestNoInvoice) {
    return NextResponse.json(
      { error: "شما مجوز مشاهده فرم‌های خرید بدون فاکتور را ندارید" },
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
      { officeOrSiteName: { contains: q } },
      { requesterName: { contains: q } },
      { items: { some: { description: { contains: q } } } },
    ];
  }

  const forms = await prisma.noInvoicePurchase.findMany({
    where,
    include: {
      createdBy: { select: { id: true, fullName: true } },
      approvedBy: { select: { id: true, fullName: true } },
      settledBy: { select: { id: true, fullName: true } },
      items: { orderBy: { rowNumber: "asc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  return NextResponse.json({ forms });
}

const createNoInvoiceSchema = z.object({
  officeOrSiteName: z.string().trim().min(1, "نام دفتر/پروژه/کارگاه الزامی است"),
  requesterName: z.string().trim().min(1, "نام درخواست‌کننده الزامی است"),
  pettyCashName: z.string().trim().nullable().optional(),
  techManagerName: z.string().trim().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  autoApprove: z.boolean().optional().default(false),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "شرح قلم الزامی است"),
        quantity: z.number().finite().positive("تعداد باید بیشتر از صفر باشد"),
        price: z.number().finite().min(0, "قیمت نمی‌تواند منفی باشد"),
        notes: z.string().trim().max(300).nullable().optional(),
      })
    )
    .min(1, "حداقل یک قلم وارد کنید"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!PRIVILEGED_ROLES.includes(user.role) && !user.canRequestNoInvoice) {
    return NextResponse.json(
      { error: "شما مجوز ثبت فرم خرید بدون فاکتور را ندارید" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createNoInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات فرم نامعتبر است" },
        { status: 400 }
      );
    }

    const jalaliDate = toJalaliDate();
    const totalAmount = parsed.data.items.reduce((s, it) => s + it.price, 0);
    const canSelfApprove =
      parsed.data.autoApprove &&
      ["ADMIN", "SITE_SUPERVISOR"].includes(user.role);

    const isSelfRequester =
      parsed.data.requesterName.trim() === user.fullName.trim();

    const created = await prisma.$transaction(async (tx) => {
      const formNumber = await nextDocumentNumber(tx, "NIF");
      const form = await tx.noInvoicePurchase.create({
        data: {
          formNumber,
          documentCode: "FM15",
          jalaliDate,
          officeOrSiteName: parsed.data.officeOrSiteName,
          requesterName: parsed.data.requesterName,
          requesterSignatureDataUrl: isSelfRequester ? user.signatureDataUrl : null,
          pettyCashName: parsed.data.pettyCashName || null,
          techManagerName: parsed.data.techManagerName || null,
          totalAmount,
          notes: parsed.data.notes || null,
          createdById: user.id,
          status: canSelfApprove ? "APPROVED" : "PENDING_SUPERVISOR",
          ...(canSelfApprove
            ? {
                approvedById: user.id,
                siteSupervisorName: user.fullName,
                siteSupervisorSigDataUrl: user.signatureDataUrl,
                approvedJalaliDate: jalaliDate,
              }
            : {}),
          items: {
            create: parsed.data.items.map((it, idx) => ({
              rowNumber: idx + 1,
              description: it.description,
              quantity: it.quantity,
              price: it.price,
              notes: it.notes || null,
            })),
          },
        },
        include: {
          items: { orderBy: { rowNumber: "asc" } },
          createdBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "NO_INVOICE_PURCHASE",
          entityId: formNumber,
          userId: user.id,
          action: "CREATE",
          details: `ثبت فرم خرید بدون فاکتور ${formNumber} (${form.officeOrSiteName}) با ${form.items.length} قلم به جمع کل ${totalAmount.toLocaleString("en-US")} ریال توسط ${user.fullName}${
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
      title: `فرم خرید بدون فاکتور جدید (${created.formNumber})`,
      message: `فرم خرید بدون فاکتور با ${created.items.length} قلم به جمع کل ${totalAmount.toLocaleString(
        "en-US"
      )} ریال ثبت شد.`,
      link: "/finance?tab=no-invoice",
    });

    return NextResponse.json({ form: created }, { status: 201 });
  } catch (err) {
    console.error("Create no-invoice error:", err);
    return NextResponse.json({ error: "خطا در ثبت خرید بدون فاکتور" }, { status: 500 });
  }
}
