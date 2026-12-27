import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";
import { sendNotifications } from "@/lib/notifications";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط سرپرست انبار مجاز به تایید رسید برگشتی است" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const record = await prisma.returnRecord.findUnique({ where: { id } });
  if (!record) {
    return NextResponse.json({ error: "سند برگشتی یافت نشد" }, { status: 404 });
  }

  if (record.status === "CONFIRMED") {
    return NextResponse.json({ error: "این برگشتی قبلاً تایید شده است" }, { status: 400 });
  }

  const jalaliDateTime = toJalaliDateTime();
  const warehouseNotes =
    typeof body.warehouseNotes === "string" ? body.warehouseNotes.trim().slice(0, 500) || null : null;

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.returnRecord.updateMany({
      where: { id, status: { not: "CONFIRMED" } },
      data: {
        status: "CONFIRMED",
        confirmedById: user.id,
        confirmedJalaliDate: jalaliDateTime,
        warehouseNotes,
      },
    });
    if (res.count !== 1) return null;

    await tx.auditLog.create({
      data: {
        entityType: "SYSTEM",
        entityId: record.returnNumber,
        userId: user.id,
        action: "CONFIRM_RETURN",
        details: `تایید رسید برگشت کالا (${record.returnNumber}) توسط ${user.fullName}${warehouseNotes ? ` — ${warehouseNotes}` : ""}`,
        jalaliDateTime,
      },
    });
    return tx.returnRecord.findUnique({ where: { id } });
  });

  if (!updated) {
    return NextResponse.json({ error: "این برگشتی قبلاً تایید شده است" }, { status: 409 });
  }

  await sendNotifications({
    userIds: [record.submittedById],
    title: `تایید رسید برگشت کالا (${record.returnNumber})`,
    message: `${user.fullName} تحویل اقلام برگشتی شما به انبار را تایید کرد.`,
    link: "/returns",
  });

  return NextResponse.json({ returnRecord: updated });
}
