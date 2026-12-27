import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTodayJalali, toEnglishDigits, toJalaliDateTime } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";
import { canAccessFuelModule } from "@/lib/constants";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!canAccessFuelModule(user)) {
    return NextResponse.json(
      { error: "شما دسترسی به بخش سوخت و روان‌کارها ندارید" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const recipientId = searchParams.get("recipientId") || undefined;
  const fromDate = searchParams.get("fromDate")?.trim() || undefined;
  const toDate = searchParams.get("toDate")?.trim() || undefined;
  const q = searchParams.get("q")?.trim() || undefined;

  const where: Record<string, unknown> = {};

  if (
    !["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "FINANCE"].includes(
      user.role
    )
  ) {
    where.requesterId = user.id;
  } else if (user.role === "WAREHOUSE_SUPERVISOR") {
    // Warehouse sees only approved and delivered fuel requests; ?status= cannot widen this.
    const allowed = ["PENDING_WAREHOUSE", "DELIVERED"];
    if (!status || status === "ALL" || !allowed.includes(status)) {
      where.status = { in: allowed };
    }
  }

  if (
    status &&
    status !== "ALL" &&
    (user.role !== "WAREHOUSE_SUPERVISOR" ||
      ["PENDING_WAREHOUSE", "DELIVERED"].includes(status))
  ) {
    where.status = status;
  }
  if (recipientId && recipientId !== "ALL") {
    where.recipientId = recipientId;
  }
  if (fromDate || toDate) {
    const dateCond: Record<string, string> = {};
    if (fromDate) dateCond.gte = toEnglishDigits(fromDate);
    if (toDate) dateCond.lte = toEnglishDigits(toDate);
    where.jalaliDate = dateCond;
  }
  if (q) {
    const qe = toEnglishDigits(q);
    where.OR = [
      { requestNumber: { contains: qe } },
      { requestNumber: { contains: q } },
      { machineInfo: { contains: q } },
      { machineInfo: { contains: qe } },
      { driverOrReceiverName: { contains: q } },
      { recipient: { name: { contains: q } } },
      { items: { some: { itemName: { contains: q } } } },
    ];
  }

  const requests = await prisma.fuelRequest.findMany({
    where,
    include: {
      department: true,
      requester: { select: { id: true, fullName: true, role: true } },
      recipient: true,
      approvedBy: { select: { id: true, fullName: true } },
      deliveredBy: { select: { id: true, fullName: true } },
      items: {
        include: { itemType: true },
        orderBy: { id: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  return NextResponse.json({ requests });
}

const createFuelRequestSchema = z.object({
  recipientId: z.string().min(1, "انتخاب تحویل‌گیرنده / پیمانکار الزامی است"),
  machineInfo: z.string().trim().max(200).nullable().optional(),
  driverOrReceiverName: z.string().trim().max(150).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        itemTypeId: z.string().min(1, "انتخاب نوع سوخت/روغن الزامی است"),
        requestedQty: z.number().positive("مقدار درخواستی باید بزرگتر از صفر باشد"),
        notes: z.string().trim().max(300).nullable().optional(),
      })
    )
    .min(1, "حداقل یک قلم سوخت یا روغن وارد کنید"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (
    !user.canRequestFuel &&
    user.role !== "ADMIN" &&
    user.role !== "SITE_SUPERVISOR"
  ) {
    return NextResponse.json(
      { error: "شما مجوز ثبت درخواست سوخت و روان‌کارها را ندارید" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createFuelRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات درخواست نامعتبر است" },
        { status: 400 }
      );
    }

    const recipient = await prisma.fuelRecipient.findUnique({
      where: { id: parsed.data.recipientId },
    });
    if (!recipient || !recipient.isActive) {
      return NextResponse.json(
        { error: "تحویل‌گیرنده / پیمانکار انتخاب‌شده معتبر یا فعال نیست" },
        { status: 400 }
      );
    }

    const itemTypeIds = Array.from(new Set(parsed.data.items.map((i) => i.itemTypeId)));
    const itemTypes = await prisma.fuelItemType.findMany({
      where: { id: { in: itemTypeIds }, isActive: true },
    });
    const itemTypeMap = new Map(itemTypes.map((t) => [t.id, t]));

    for (const item of parsed.data.items) {
      if (!itemTypeMap.has(item.itemTypeId)) {
        return NextResponse.json(
          { error: "یکی از اقلام انتخاب‌شده معتبر یا فعال نیست" },
          { status: 400 }
        );
      }
    }

    const jalaliDate = getTodayJalali();
    const jalaliDateTime = toJalaliDateTime();

    const created = await prisma.$transaction(async (tx) => {
      const requestNumber = await nextDocumentNumber(tx, "FUEL");

      const rec = await tx.fuelRequest.create({
        data: {
          requestNumber,
          jalaliDate,
          departmentId: user.departmentId || null,
          requesterId: user.id,
          recipientId: recipient.id,
          machineInfo: parsed.data.machineInfo || null,
          driverOrReceiverName: parsed.data.driverOrReceiverName || null,
          notes: parsed.data.notes || null,
          status: "PENDING_SUPERVISOR",
          items: {
            create: parsed.data.items.map((item) => {
              const t = itemTypeMap.get(item.itemTypeId)!;
              return {
                itemTypeId: t.id,
                itemName: t.name,
                unit: t.unit,
                requestedQty: item.requestedQty,
                notes: item.notes || null,
              };
            }),
          },
        },
        include: {
          recipient: true,
          items: true,
          requester: { select: { id: true, fullName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "SYSTEM",
          entityId: requestNumber,
          userId: user.id,
          action: "FUEL_CREATE",
          details: `ثبت درخواست سوخت (${requestNumber}) برای «${recipient.name}» توسط ${user.fullName} شامل ${parsed.data.items.length} قلم`,
          jalaliDateTime,
        },
      });

      return rec;
    });

    const itemsSummary = created.items
      .map((i) => `${i.itemName} (${i.requestedQty} ${i.unit})`)
      .join("، ");

    // Direct to SITE_SUPERVISOR (and ADMIN)
    await sendNotifications({
      roles: ["SITE_SUPERVISOR", "ADMIN"],
      excludeUserId: user.id,
      title: `درخواست سوخت جدید (${created.requestNumber})`,
      message: `${user.fullName} برای «${recipient.name}» درخواست ${itemsSummary} ثبت کرد.`,
      link: `/fuel/${created.id}`,
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (err) {
    console.error("Create fuel request error:", err);
    return NextResponse.json({ error: "خطا در ثبت درخواست سوخت" }, { status: 500 });
  }
}
