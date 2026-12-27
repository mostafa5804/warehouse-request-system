import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { canAccessFuelModule } from "@/lib/constants";
import { prisma } from "@/lib/prisma";

const DEFAULT_FUEL_ITEMS = [
  { name: "گازوئیل", unit: "لیتر" },
  { name: "بنزین", unit: "لیتر" },
  { name: "روغن موتور", unit: "لیتر" },
  { name: "روغن هیدرولیک", unit: "لیتر" },
  { name: "روغن واسکازین / دنده", unit: "لیتر" },
  { name: "گریس", unit: "کیلوگرم" },
  { name: "ضد یخ", unit: "لیتر" },
];

async function ensureDefaultFuelItems() {
  const count = await prisma.fuelItemType.count();
  if (count === 0) {
    for (const item of DEFAULT_FUEL_ITEMS) {
      await prisma.fuelItemType.upsert({
        where: { name: item.name },
        update: {},
        create: item,
      });
    }
  }
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!canAccessFuelModule(user)) {
    return NextResponse.json({ error: "دسترسی به تنظیمات سوخت ندارید" }, { status: 403 });
  }

  await ensureDefaultFuelItems();

  const { searchParams } = new URL(req.url);
  const activeOnly = searchParams.get("activeOnly") === "true";

  const [recipients, itemTypes] = await Promise.all([
    prisma.fuelRecipient.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      include: { _count: { select: { fuelRequests: true } } },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    }),
    prisma.fuelItemType.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      include: { _count: { select: { fuelRequestItems: true } } },
      orderBy: { name: "asc" },
    }),
  ]);

  return NextResponse.json({ recipients, itemTypes });
}

const createRecipientSchema = z.object({
  entity: z.literal("recipient"),
  name: z.string().trim().min(2, "نام تحویل‌گیرنده/پیمانکار الزامی است"),
  type: z.enum(["CONTRACTOR", "COMPANY", "OTHER"]).default("CONTRACTOR"),
  code: z.string().trim().max(40).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

const createItemTypeSchema = z.object({
  entity: z.literal("itemType"),
  name: z.string().trim().min(2, "نام قلم (مثلاً گازوئیل یا روغن) الزامی است"),
  unit: z.string().trim().min(1, "واحد الزامی است").default("لیتر"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  try {
    const body = await req.json();

    if (body.entity === "recipient") {
      const parsed = createRecipientSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
          { status: 400 }
        );
      }
      const exists = await prisma.fuelRecipient.findUnique({
        where: { name: parsed.data.name },
      });
      if (exists) {
        return NextResponse.json(
          { error: "این نام پیمانکار/تحویل‌گیرنده قبلاً ثبت شده است" },
          { status: 400 }
        );
      }
      const recipient = await prisma.fuelRecipient.create({
        data: {
          name: parsed.data.name,
          type: parsed.data.type,
          code: parsed.data.code || null,
          phone: parsed.data.phone || null,
          notes: parsed.data.notes || null,
        },
      });
      return NextResponse.json({ recipient }, { status: 201 });
    }

    if (body.entity === "itemType") {
      const parsed = createItemTypeSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
          { status: 400 }
        );
      }
      const exists = await prisma.fuelItemType.findUnique({
        where: { name: parsed.data.name },
      });
      if (exists) {
        return NextResponse.json(
          { error: "این قلم قبلاً ثبت شده است" },
          { status: 400 }
        );
      }
      const itemType = await prisma.fuelItemType.create({
        data: {
          name: parsed.data.name,
          unit: parsed.data.unit,
        },
      });
      return NextResponse.json({ itemType }, { status: 201 });
    }

    return NextResponse.json({ error: "نوع موجودیت نامعتبر است" }, { status: 400 });
  } catch (err) {
    console.error("fuel-config POST error:", err);
    return NextResponse.json({ error: "خطا در ثبت اطلاعات" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });
    }

    if (body.entity === "recipient") {
      const data: Record<string, unknown> = {};
      if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
      if (["CONTRACTOR", "COMPANY", "OTHER"].includes(body.type)) data.type = body.type;
      if (body.code !== undefined) data.code = body.code || null;
      if (body.phone !== undefined) data.phone = body.phone || null;
      if (body.notes !== undefined) data.notes = body.notes || null;
      if (typeof body.isActive === "boolean") data.isActive = body.isActive;

      const recipient = await prisma.fuelRecipient.update({
        where: { id: body.id },
        data,
      });
      return NextResponse.json({ recipient });
    }

    if (body.entity === "itemType") {
      const data: Record<string, unknown> = {};
      if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
      if (typeof body.unit === "string" && body.unit.trim()) data.unit = body.unit.trim();
      if (typeof body.isActive === "boolean") data.isActive = body.isActive;

      const itemType = await prisma.fuelItemType.update({
        where: { id: body.id },
        data,
      });
      return NextResponse.json({ itemType });
    }

    return NextResponse.json({ error: "نوع موجودیت نامعتبر است" }, { status: 400 });
  } catch (err) {
    console.error("fuel-config PATCH error:", err);
    return NextResponse.json({ error: "خطا در ویرایش اطلاعات" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const entity = searchParams.get("entity");
  const id = searchParams.get("id");
  if (!entity || !id) {
    return NextResponse.json({ error: "پارامترهای حذف ناقص است" }, { status: 400 });
  }

  try {
    if (entity === "recipient") {
      const used = await prisma.fuelRequest.count({ where: { recipientId: id } });
      if (used > 0) {
        return NextResponse.json(
          { error: "برای این تحویل‌گیرنده حواله ثبت شده است. به جای حذف، آن را غیرفعال کنید." },
          { status: 400 }
        );
      }
      await prisma.fuelRecipient.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    if (entity === "itemType") {
      const used = await prisma.fuelRequestItem.count({ where: { itemTypeId: id } });
      if (used > 0) {
        return NextResponse.json(
          { error: "برای این قلم حواله ثبت شده است. به جای حذف، آن را غیرفعال کنید." },
          { status: 400 }
        );
      }
      await prisma.fuelItemType.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "نوع موجودیت نامعتبر است" }, { status: 400 });
  } catch (err) {
    console.error("fuel-config DELETE error:", err);
    return NextResponse.json({ error: "خطا در حذف" }, { status: 500 });
  }
}
