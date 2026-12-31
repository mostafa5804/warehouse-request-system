import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const [settings, unreadCount, assignedPurchasesCount, assignedPurchasesTotal] =
    await Promise.all([
      prisma.systemSetting.findUnique({ where: { id: "default" } }),
      prisma.notification.count({ where: { userId: user.id, isRead: false } }),
      prisma.purchaseRequest.count({
        where: {
          isArchived: false,
          customBuyerEnabled: true,
          assignedBuyerId: user.id,
          status: { notIn: ["COMPLETED", "REJECTED"] },
        },
      }),
      prisma.purchaseRequest.count({
        where: {
          isArchived: false,
          customBuyerEnabled: true,
          assignedBuyerId: user.id,
        },
      }),
    ]);

  return NextResponse.json({
    user: {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      role: user.role,
      departmentId: user.departmentId,
      department: user.department,
      phone: user.phone,
      messengerChatId: user.messengerChatId,
      signatureDataUrl: user.signatureDataUrl,
      canRequestFuel: user.canRequestFuel,
      canRequestAdvance: user.canRequestAdvance,
      canRequestNoInvoice: user.canRequestNoInvoice,
      canRequestDailyWage: user.canRequestDailyWage,
      assignedPurchasesCount,
      hasAssignedPurchases: assignedPurchasesTotal > 0,
    },
    settings: settings
      ? {
          companyName: settings.companyName,
          projectName: settings.projectName,
          warehouseFormCode: settings.warehouseFormCode,
          purchaseFormCode: settings.purchaseFormCode,
          logoUrl: settings.logoUrl,
          enableUnitSupervisor: settings.enableUnitSupervisor,
          enableSupportSupervisor: settings.enableSupportSupervisor,
          slaThresholdHours: settings.slaThresholdHours,
          publicBaseUrl: settings.publicBaseUrl,
        }
      : null,
    unreadCount,
  });
}

const updateProfileSchema = z.object({
  signatureDataUrl: z.string().nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  messengerChatId: z.string().max(100).nullable().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(4, "رمز عبور جدید حداقل ۴ کاراکتر باشد").optional(),
});

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.signatureDataUrl !== undefined) {
      updateData.signatureDataUrl = parsed.data.signatureDataUrl;
    }
    if (parsed.data.phone !== undefined) {
      updateData.phone = parsed.data.phone;
    }
    if (parsed.data.messengerChatId !== undefined) {
      updateData.messengerChatId = parsed.data.messengerChatId;
    }
    if (parsed.data.newPassword) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: "برای تغییر رمز عبور، وارد کردن رمز فعلی الزامی است" },
          { status: 400 }
        );
      }
      const ok = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
      if (!ok) {
        return NextResponse.json({ error: "رمز عبور فعلی اشتباه است" }, { status: 400 });
      }
      updateData.passwordHash = await hashPassword(parsed.data.newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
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
        signatureDataUrl: updated.signatureDataUrl,
        canRequestFuel: updated.canRequestFuel,
        canRequestAdvance: updated.canRequestAdvance,
        canRequestNoInvoice: updated.canRequestNoInvoice,
        canRequestDailyWage: updated.canRequestDailyWage,
      },
    });
  } catch (err) {
    console.error("Profile update error:", err);
    return NextResponse.json({ error: "خطا در به‌روزرسانی پروفایل" }, { status: 500 });
  }
}
