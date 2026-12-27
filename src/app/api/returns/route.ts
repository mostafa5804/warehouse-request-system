import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (
    !["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "UNIT_SUPERVISOR", "REQUESTER"].includes(
      user.role
    )
  ) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const where: Record<string, unknown> = {};
  if (user.role === "REQUESTER") {
    where.submittedById = user.id;
  } else if (user.role === "UNIT_SUPERVISOR") {
    where.departmentId = user.departmentId ?? "__none__";
  }

  const returns = await prisma.returnRecord.findMany({
    where,
    include: {
      department: true,
      submittedBy: { select: { id: true, fullName: true } },
      confirmedBy: { select: { id: true, fullName: true } },
      items: { orderBy: { rowNumber: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ returns });
}

const createReturnSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "شرح کالا الزامی است"),
        unit: z.string().trim().min(1, "واحد الزامی است"),
        quantity: z.number().positive("مقدار باید بزرگتر از صفر باشد"),
        condition: z.enum(["سالم", "مستعمل", "معیوب"]).default("سالم"),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .min(1, "حداقل یک قلم کالا ثبت کنید"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!["REQUESTER", "ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "شما مجاز به ثبت برگشت کالا نیستید" },
      { status: 403 }
    );
  }

  let departmentId = user.departmentId;
  if (!departmentId && ["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    const firstDept = await prisma.department.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    departmentId = firstDept?.id || null;
  }

  if (!departmentId) {
    return NextResponse.json({ error: "واحد سازمانی کاربر مشخص نیست" }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = createReturnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();

    const created = await prisma.$transaction(async (tx) => {
      const returnNumber = await nextDocumentNumber(tx, "RET");
      const rec = await tx.returnRecord.create({
        data: {
          returnNumber,
          jalaliDate,
          departmentId: departmentId!,
          submittedById: user.id,
          reason: parsed.data.reason || null,
          status: "PENDING_WAREHOUSE",
          items: {
            create: parsed.data.items.map((item, idx) => ({
              rowNumber: idx + 1,
              description: item.description,
              unit: item.unit,
              quantity: item.quantity,
              condition: item.condition,
              notes: item.notes || null,
            })),
          },
        },
        include: {
          department: true,
          items: true,
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "SYSTEM",
          entityId: returnNumber,
          userId: user.id,
          action: "CREATE_RETURN",
          details: `ثبت برگشت کالا به انبار (${returnNumber}) توسط ${user.fullName} شامل ${parsed.data.items.length} قلم`,
          jalaliDateTime,
        },
      });

      return rec;
    });

    await sendNotifications({
      roles: ["WAREHOUSE_SUPERVISOR"],
      excludeUserId: user.id,
      title: `فرم برگشت کالا به انبار (${created.returnNumber})`,
      message: `${user.fullName} از ${created.department.name} تعداد ${created.items.length} قلم کالا جهت برگشت به انبار ثبت کرد.`,
      link: "/returns",
    });

    return NextResponse.json({ returnRecord: created }, { status: 201 });
  } catch (err) {
    console.error("Create return error:", err);
    return NextResponse.json({ error: "خطا در ثبت برگشت کالا" }, { status: 500 });
  }
}
