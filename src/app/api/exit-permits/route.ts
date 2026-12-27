import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits, toJalaliDate } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

const ALLOWED_ROLES = [
  "SECURITY",
  "WAREHOUSE_SUPERVISOR",
  "SITE_SUPERVISOR",
  "ADMIN",
];

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(user.role)) {
    return NextResponse.json(
      { error: "شما دسترسی به برگ‌های خروج از کارگاه ندارید" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const q = searchParams.get("q")?.trim() || undefined;
  const fromDate = searchParams.get("fromDate")?.trim() || undefined;
  const toDate = searchParams.get("toDate")?.trim() || undefined;

  const where: Record<string, unknown> = {};
  if (status && status !== "ALL") where.status = status;
  if (fromDate || toDate) {
    const cond: Record<string, string> = {};
    if (fromDate) cond.gte = toEnglishDigits(fromDate);
    if (toDate) cond.lte = toEnglishDigits(toDate);
    where.jalaliDate = cond;
  }
  if (q) {
    const qe = toEnglishDigits(q);
    where.OR = [
      { permitNumber: { contains: qe } },
      { sourceReference: { contains: qe } },
      { permitNumber: { contains: q } },
      { sourceReference: { contains: q } },
      { receiverName: { contains: q } },
      { driverOrCarrier: { contains: q } },
      { plateNumber: { contains: q } },
      { destinationCompany: { contains: q } },
      { items: { some: { description: { contains: q } } } },
    ];
  }

  const permits = await prisma.exitPermit.findMany({
    where,
    include: {
      issuedBy: { select: { id: true, fullName: true } },
      securityReviewer: { select: { id: true, fullName: true } },
      items: { orderBy: { rowNumber: "asc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  return NextResponse.json({ permits });
}

const createExitPermitSchema = z.object({
  receiverName: z.string().trim().min(1, "نام تحویل‌گیرنده الزامی است"),
  driverOrCarrier: z.string().trim().max(150).nullable().optional(),
  vehicleType: z.string().trim().max(100).nullable().optional(),
  plateNumber: z.string().trim().max(50).nullable().optional(),
  destinationCompany: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "شرح کالا الزامی است"),
        quantity: z.number().positive("مقدار باید بزرگتر از صفر باشد"),
        unit: z.string().trim().min(1).default("عدد"),
      })
    )
    .min(1, "حداقل یک قلم کالا وارد کنید"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط سرپرست انبار یا مدیر سیستم مجاز به صدور برگ خروج هستند" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createExitPermitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const jalaliDate = toJalaliDate();
    // Only a SITE_SUPERVISOR issuing the permit may sign as site supervisor.
    const siteSup =
      user.role === "SITE_SUPERVISOR"
        ? await prisma.user.findUnique({
            where: { id: user.id },
            select: { fullName: true, signatureDataUrl: true },
          })
        : null;

    const permit = await prisma.$transaction(async (tx) => {
      const permitNumber = await nextDocumentNumber(tx, "EXIT");
      return tx.exitPermit.create({
        data: {
          permitNumber,
          jalaliDate,
          sourceType: "MANUAL",
          issuedById: user.id,
          delivererName: user.fullName,
          receiverName: parsed.data.receiverName,
          driverOrCarrier: parsed.data.driverOrCarrier || parsed.data.receiverName,
          vehicleType: parsed.data.vehicleType || null,
          plateNumber: parsed.data.plateNumber || null,
          destinationCompany: parsed.data.destinationCompany || null,
          siteSupervisorName: siteSup?.fullName || null,
          siteSupervisorSigDataUrl: siteSup?.signatureDataUrl || null,
          notes: parsed.data.notes || null,
          status: "PENDING_SECURITY",
          items: {
            create: parsed.data.items.map((it, idx) => ({
              rowNumber: idx + 1,
              description: it.description,
              quantity: it.quantity,
              unit: it.unit,
            })),
          },
        },
        include: { items: true },
      });
    });

    await sendNotifications({
      roles: ["SECURITY", "ADMIN", "SITE_SUPERVISOR"],
      excludeUserId: user.id,
      title: `برگ خروج جدید منتظر تایید حراست (${permit.permitNumber})`,
      message: `${user.fullName} برگ خروج ${permit.permitNumber} به مقصد «${
        permit.destinationCompany || "نامشخص"
      }» را صادر کرد.`,
      link: `/exit-permits/${permit.id}`,
    });

    return NextResponse.json({ permit }, { status: 201 });
  } catch (err) {
    console.error("Create exit permit error:", err);
    return NextResponse.json({ error: "خطا در صدور برگ خروج" }, { status: 500 });
  }
}
