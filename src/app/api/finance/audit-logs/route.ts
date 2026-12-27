import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const ALLOWED_TYPES = new Set([
  "PURCHASE_REQUEST",
  "ADVANCE_REQUEST",
  "NO_INVOICE_PURCHASE",
  "DAILY_WAGE_FORM",
]);

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const isPrivileged = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role);
  if (
    !isPrivileged &&
    !user.canRequestAdvance &&
    !user.canRequestNoInvoice &&
    !user.canRequestDailyWage
  ) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const entityType = searchParams.get("entityType") || "";
  const entityId = (searchParams.get("entityId") || "").trim();

  if (!ALLOWED_TYPES.has(entityType) || !entityId) {
    return NextResponse.json({ error: "پارامترهای تاریخچه نامعتبر است" }, { status: 400 });
  }

  if (!isPrivileged) {
    if (entityType === "PURCHASE_REQUEST") {
      return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
    }
    if (entityType === "ADVANCE_REQUEST") {
      if (!user.canRequestAdvance) {
        return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
      }
      const advance = await prisma.advanceRequest.findUnique({
        where: { formNumber: entityId },
        select: { createdById: true },
      });
      if (!advance || advance.createdById !== user.id) {
        return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
      }
    }
    if (entityType === "NO_INVOICE_PURCHASE") {
      if (!user.canRequestNoInvoice) {
        return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
      }
      const form = await prisma.noInvoicePurchase.findUnique({
        where: { formNumber: entityId },
        select: { createdById: true },
      });
      if (!form || form.createdById !== user.id) {
        return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
      }
    }
    if (entityType === "DAILY_WAGE_FORM") {
      if (!user.canRequestDailyWage) {
        return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
      }
      const dailyWage = await prisma.dailyWageForm.findUnique({
        where: { formNumber: entityId },
        select: { createdById: true },
      });
      if (!dailyWage || dailyWage.createdById !== user.id) {
        return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
      }
    }
  }

  const logs = await prisma.auditLog.findMany({
    where: {
      entityType,
      entityId,
    },
    include: {
      user: { select: { id: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ logs });
}
