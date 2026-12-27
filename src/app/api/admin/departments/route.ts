import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const departments = await prisma.department.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { users: true, materialRequests: true } } },
  });

  return NextResponse.json({ departments });
}

const createDeptSchema = z.object({
  name: z.string().trim().min(2, "نام واحد الزامی است"),
  code: z
    .string()
    .trim()
    .min(2, "کد واحد حداقل ۲ کاراکتر باشد")
    .max(12)
    .regex(/^[A-Za-z0-9_-]+$/, "کد واحد فقط شامل حروف انگلیسی و عدد باشد"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createDeptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات واحد نامعتبر است" },
        { status: 400 }
      );
    }

    const dept = await prisma.department.create({
      data: {
        name: parsed.data.name,
        code: parsed.data.code.toUpperCase(),
      },
    });

    return NextResponse.json({ department: dept }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "نام یا کد این واحد قبلاً ثبت شده است" },
      { status: 400 }
    );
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
      return NextResponse.json({ error: "شناسه واحد الزامی است" }, { status: 400 });
    }

    const updated = await prisma.department.update({
      where: { id: body.id },
      data: {
        ...(typeof body.name === "string" && body.name.trim()
          ? { name: body.name.trim() }
          : {}),
        ...(typeof body.code === "string" && body.code.trim()
          ? { code: body.code.trim().toUpperCase() }
          : {}),
        ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
      },
    });

    return NextResponse.json({ department: updated });
  } catch {
    return NextResponse.json(
      { error: "خطا در ویرایش واحد (نام یا کد تکراری است)" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "شناسه واحد الزامی است" }, { status: 400 });
  }

  try {
    const [reqCount, purCount, retCount, fuelCount, userCount] = await Promise.all([
      prisma.materialRequest.count({ where: { departmentId: id } }),
      prisma.purchaseRequest.count({ where: { departmentId: id } }),
      prisma.returnRecord.count({ where: { departmentId: id } }),
      prisma.fuelRequest.count({ where: { departmentId: id } }),
      prisma.user.count({ where: { departmentId: id } }),
    ]);

    if (reqCount + purCount + retCount + fuelCount > 0) {
      return NextResponse.json(
        {
          error:
            "این واحد دارای اسناد ثبت‌شده (درخواست کالا، خرید، مرجوعی یا سوخت) در سیستم است؛ به جای حذف، می‌توانید آن را ویرایش یا غیرفعال کنید.",
        },
        { status: 400 }
      );
    }

    if (userCount > 0) {
      return NextResponse.json(
        {
          error:
            "کاربرانی به این واحد اختصاص یافته‌اند. ابتدا واحد کاربران زیرمجموعه را تغییر دهید یا این واحد را غیرفعال کنید.",
        },
        { status: 400 }
      );
    }

    await prisma.department.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete department error:", err);
    return NextResponse.json({ error: "خطا در حذف واحد" }, { status: 500 });
  }
}
