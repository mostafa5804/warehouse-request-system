import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ROLES } from "@/lib/constants";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  const users = await prisma.user.findMany({
    include: { department: true },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({
    currentUserId: user.id,
    users: users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      role: u.role,
      departmentId: u.departmentId,
      department: u.department,
      phone: u.phone,
      messengerChatId: u.messengerChatId,
      canRequestFuel: u.canRequestFuel,
      canRequestAdvance: u.canRequestAdvance,
      canRequestNoInvoice: u.canRequestNoInvoice,
      canRequestDailyWage: u.canRequestDailyWage,
      isActive: u.isActive,
      hasSignature: Boolean(u.signatureDataUrl),
    })),
  });
}

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "نام و نام خانوادگی الزامی است"),
  username: z
    .string()
    .trim()
    .min(3, "نام کاربری حداقل ۳ کاراکتر باشد")
    .regex(/^[a-zA-Z0-9._-]+$/, "نام کاربری فقط شامل حروف انگلیسی و اعداد باشد"),
  password: z.string().min(4, "رمز عبور حداقل ۴ کاراکتر باشد"),
  role: z.enum(ROLES),
  departmentId: z.string().nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  messengerChatId: z.string().trim().max(100).nullable().optional(),
  canRequestFuel: z.boolean().optional(),
  canRequestAdvance: z.boolean().optional(),
  canRequestNoInvoice: z.boolean().optional(),
  canRequestDailyWage: z.boolean().optional(),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات کاربر نامعتبر است" },
        { status: 400 }
      );
    }

    const exists = await prisma.user.findUnique({
      where: { username: parsed.data.username.toLowerCase() },
    });
    if (exists) {
      return NextResponse.json(
        { error: "این نام کاربری قبلاً ثبت شده است" },
        { status: 400 }
      );
    }

    const created = await prisma.user.create({
      data: {
        fullName: parsed.data.fullName,
        username: parsed.data.username.toLowerCase(),
        passwordHash: await hashPassword(parsed.data.password),
        role: parsed.data.role,
        departmentId: parsed.data.departmentId || null,
        phone: parsed.data.phone || null,
        messengerChatId: parsed.data.messengerChatId || null,
        canRequestFuel: Boolean(parsed.data.canRequestFuel),
        canRequestAdvance: Boolean(parsed.data.canRequestAdvance),
        canRequestNoInvoice: Boolean(parsed.data.canRequestNoInvoice),
        canRequestDailyWage: Boolean(parsed.data.canRequestDailyWage),
      },
      include: { department: true },
    });

    return NextResponse.json(
      {
        user: {
          id: created.id,
          fullName: created.fullName,
          username: created.username,
          role: created.role,
          departmentId: created.departmentId,
          department: created.department,
          phone: created.phone,
          messengerChatId: created.messengerChatId,
          canRequestFuel: created.canRequestFuel,
          canRequestAdvance: created.canRequestAdvance,
          canRequestNoInvoice: created.canRequestNoInvoice,
          canRequestDailyWage: created.canRequestDailyWage,
          isActive: created.isActive,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create user error:", err);
    return NextResponse.json({ error: "خطا در ایجاد کاربر" }, { status: 500 });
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
      return NextResponse.json({ error: "شناسه کاربر الزامی است" }, { status: 400 });
    }

    // Prevent locking out your own admin account!
    if (body.id === user.id) {
      if (body.isActive === false) {
        return NextResponse.json(
          { error: "نمی‌توانید حساب کاربری خودتان را غیرفعال کنید!" },
          { status: 400 }
        );
      }
      if (body.role && body.role !== user.role) {
        return NextResponse.json(
          { error: "نمی‌توانید نقش حساب کاربری خودتان را تغییر دهید!" },
          { status: 400 }
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (typeof body.fullName === "string" && body.fullName.trim()) {
      data.fullName = body.fullName.trim();
    }
    if (typeof body.username === "string" && body.username.trim().length >= 3) {
      const cleanU = body.username.trim().toLowerCase();
      const conflict = await prisma.user.findFirst({
        where: { username: cleanU, NOT: { id: body.id } },
      });
      if (conflict) {
        return NextResponse.json(
          { error: "این نام کاربری متعلق به کاربر دیگری است" },
          { status: 400 }
        );
      }
      data.username = cleanU;
    }
    if (typeof body.role === "string" && (ROLES as readonly string[]).includes(body.role)) {
      data.role = body.role;
    }
    if (body.departmentId !== undefined) {
      data.departmentId = body.departmentId || null;
    }
    if (body.phone !== undefined) {
      data.phone = body.phone || null;
    }
    if (body.messengerChatId !== undefined) {
      data.messengerChatId = body.messengerChatId || null;
    }
    if (typeof body.canRequestFuel === "boolean") {
      data.canRequestFuel = body.canRequestFuel;
    }
    if (typeof body.canRequestAdvance === "boolean") {
      data.canRequestAdvance = body.canRequestAdvance;
    }
    if (typeof body.canRequestNoInvoice === "boolean") {
      data.canRequestNoInvoice = body.canRequestNoInvoice;
    }
    if (typeof body.canRequestDailyWage === "boolean") {
      data.canRequestDailyWage = body.canRequestDailyWage;
    }
    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
    }
    if (typeof body.newPassword === "string" && body.newPassword.length >= 4) {
      data.passwordHash = await hashPassword(body.newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: body.id },
      data,
      include: { department: true },
    });

    return NextResponse.json({
      user: {
        id: updated.id,
        fullName: updated.fullName,
        username: updated.username,
        role: updated.role,
        departmentId: updated.departmentId,
        department: updated.department,
        phone: updated.phone,
        messengerChatId: updated.messengerChatId,
        canRequestFuel: updated.canRequestFuel,
        canRequestAdvance: updated.canRequestAdvance,
        canRequestNoInvoice: updated.canRequestNoInvoice,
        canRequestDailyWage: updated.canRequestDailyWage,
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    console.error("Update user error:", err);
    return NextResponse.json({ error: "خطا در ویرایش کاربر" }, { status: 500 });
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
    return NextResponse.json({ error: "شناسه کاربر الزامی است" }, { status: 400 });
  }

  if (id === user.id) {
    return NextResponse.json(
      { error: "امکان حذف حساب کاربری خودتان وجود ندارد!" },
      { status: 400 }
    );
  }

  try {
    // Check ALL tables referencing this user so we return a clean 400 instead of FK 500
    const counts = await Promise.all([
      prisma.materialRequest.count({ where: { requesterId: id } }),
      prisma.purchaseRequest.count({
        where: { OR: [{ requesterId: id }, { createdById: id }] },
      }),
      prisma.purchaseBatch.count({
        where: {
          OR: [
            { createdById: id },
            { confirmedById: id },
            { financeReviewedById: id },
          ],
        },
      }),
      prisma.deliveryRecord.count({
        where: { OR: [{ deliveredById: id }, { confirmedById: id }] },
      }),
      prisma.fuelRequest.count({
        where: {
          OR: [
            { requesterId: id },
            { approvedById: id },
            { deliveredById: id },
          ],
        },
      }),
      prisma.exitPermit.count({
        where: { OR: [{ issuedById: id }, { securityReviewerId: id }] },
      }),
      prisma.advanceRequest.count({
        where: { OR: [{ createdById: id }, { approvedById: id }] },
      }),
      prisma.noInvoicePurchase.count({
        where: {
          OR: [
            { createdById: id },
            { approvedById: id },
            { settledById: id },
          ],
        },
      }),
      prisma.dailyWageForm.count({
        where: {
          OR: [
            { createdById: id },
            { approvedById: id },
            { paidById: id },
          ],
        },
      }),
      prisma.returnRecord.count({
        where: { OR: [{ submittedById: id }, { confirmedById: id }] },
      }),
    ]);

    if (counts.some((c) => c > 0)) {
      return NextResponse.json(
        {
          error:
            "این کاربر دارای اسناد ثبت‌شده در سیستم است. برای حفظ تاریخچه انبار، آن را «غیرفعال» کنید یا ابتدا اسناد تستی او را حذف نمایید.",
        },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: id } }),
      prisma.approvalRecord.deleteMany({ where: { userId: id } }),
      prisma.auditLog.deleteMany({ where: { userId: id } }),
      prisma.pushSubscription.deleteMany({ where: { userId: id } }),
      prisma.user.delete({ where: { id } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete user error:", err);
    return NextResponse.json({ error: "خطا در حذف کاربر" }, { status: 500 });
  }
}
