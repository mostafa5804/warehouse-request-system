import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";
import { sendNotifications } from "@/lib/notifications";

const ALLOWED_ROLES = [
  "SECURITY",
  "WAREHOUSE_SUPERVISOR",
  "SITE_SUPERVISOR",
  "ADMIN",
];

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(user.role)) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { id } = await context.params;
  const permit = await prisma.exitPermit.findUnique({
    where: { id },
    include: {
      issuedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      securityReviewer: { select: { id: true, fullName: true, signatureDataUrl: true } },
      items: { orderBy: { rowNumber: "asc" } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "برگ خروج یافت نشد" }, { status: 404 });
  }

  return NextResponse.json({ permit });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["SECURITY", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط واحد حراست یا مدیر سیستم مجاز به تایید/رد خروج هستند" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.exitPermit.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "برگ خروج یافت نشد" }, { status: 404 });
  }
  if (existing.status !== "PENDING_SECURITY") {
    return NextResponse.json(
      { error: "این برگ خروج قبلاً توسط حراست بررسی شده است" },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const action = body.action === "REJECT" ? "REJECT" : "APPROVE";
  const note = String(body.securityNote || "").trim() || null;

  if (action === "REJECT" && !note) {
    return NextResponse.json(
      { error: "برای عدم تایید خروج، ذکر علت الزامی است" },
      { status: 400 }
    );
  }

  const jalaliDateTime = toJalaliDateTime();
  const txResult = await prisma.$transaction(async (tx) => {
    const res = await tx.exitPermit.updateMany({
      where: { id, status: "PENDING_SECURITY" },
      data: {
        status: action === "APPROVE" ? "APPROVED" : "REJECTED",
        securityReviewerId: user.id,
        securityReviewedAt: new Date(),
        securityJalaliDateTime: jalaliDateTime,
        securityNote: note,
      },
    });
    if (res.count !== 1) return null;

    await tx.auditLog.create({
      data: {
        entityType: "SYSTEM",
        entityId: existing.permitNumber,
        userId: user.id,
        action: action === "APPROVE" ? "EXIT_PERMIT_APPROVE" : "EXIT_PERMIT_REJECT",
        details:
          action === "APPROVE"
            ? `تایید خروج برگ ${existing.permitNumber} توسط ${user.fullName}${note ? ` — ${note}` : ""}`
            : `عدم تایید خروج برگ ${existing.permitNumber} توسط ${user.fullName} — علت: ${note}`,
        jalaliDateTime,
      },
    });

    return tx.exitPermit.findUnique({
      where: { id },
      include: {
        issuedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
        securityReviewer: { select: { id: true, fullName: true, signatureDataUrl: true } },
        items: { orderBy: { rowNumber: "asc" } },
      },
    });
  });

  if (!txResult) {
    return NextResponse.json(
      { error: "این برگ خروج قبلاً توسط حراست بررسی شده است" },
      { status: 409 }
    );
  }
  const updated = txResult;

  await sendNotifications({
    userIds: [existing.issuedById],
    roles: ["WAREHOUSE_SUPERVISOR", "ADMIN", "SITE_SUPERVISOR"],
    excludeUserId: user.id,
    title:
      action === "APPROVE"
        ? `تایید خروج توسط حراست (${existing.permitNumber})`
        : `عدم تایید خروج توسط حراست (${existing.permitNumber})`,
    message:
      action === "APPROVE"
        ? `واحد حراست (${user.fullName}) خروج اقلام برگ ${existing.permitNumber} را تایید کرد.`
        : `واحد حراست (${user.fullName}) اجازه خروج برگ ${existing.permitNumber} را نداد. علت: ${note}`,
    link: `/exit-permits/${id}`,
  });

  return NextResponse.json({ permit: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم مجاز به حذف است" }, { status: 403 });
  }
  const { id } = await context.params;
  const found = await prisma.exitPermit.findUnique({ where: { id } });
  if (!found) {
    return NextResponse.json({ error: "برگ خروج یافت نشد" }, { status: 404 });
  }
  await prisma.$transaction(async (tx) => {
    await tx.exitPermit.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        entityType: "SYSTEM",
        entityId: found.permitNumber,
        userId: user.id,
        action: "EXIT_PERMIT_DELETE",
        details: `حذف برگ خروج ${found.permitNumber} توسط ${user.fullName}`,
        jalaliDateTime: toJalaliDateTime(),
      },
    });
  });
  return NextResponse.json({ ok: true });
}
