import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperEditor } from "@/lib/constants";
import { toEnglishDigits, toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode, nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (["PROCUREMENT", "FINANCE", "SECURITY"].includes(user.role)) {
    return NextResponse.json(
      { error: "این نقش به لیست درخواست‌های کالا دسترسی ندارد" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const departmentId = searchParams.get("departmentId") || undefined;
  const search = searchParams.get("q")?.trim() || undefined;
  const fromDate = searchParams.get("fromDate")?.trim() || undefined;
  const toDate = searchParams.get("toDate")?.trim() || undefined;
  const showArchived = searchParams.get("archived") === "true";

  const where: Record<string, unknown> = {
    isArchived: isSuperEditor(user.role) ? showArchived : false,
  };

  if (user.role === "REQUESTER") {
    where.requesterId = user.id;
  } else if (user.role === "UNIT_SUPERVISOR") {
    where.departmentId = user.departmentId ?? "__none__";
  } else if (user.role === "WAREHOUSE_SUPERVISOR") {
    where.status = {
      notIn: [
        "PENDING_UNIT_SUPERVISOR",
        "PENDING_SUPPORT_SUPERVISOR",
        "PENDING_SITE_SUPERVISOR",
        "REJECTED",
      ],
    };
  }

  if (status && status !== "ALL") {
    if (status === "IN_PROGRESS") {
      if (user.role === "WAREHOUSE_SUPERVISOR") {
        where.status = {
          notIn: [
            "PENDING_UNIT_SUPERVISOR",
            "PENDING_SUPPORT_SUPERVISOR",
            "PENDING_SITE_SUPERVISOR",
            "REJECTED",
            "COMPLETED",
          ],
        };
      } else {
        where.status = { notIn: ["COMPLETED", "REJECTED"] };
      }
    } else if (user.role === "WAREHOUSE_SUPERVISOR") {
      if (
        ![
          "PENDING_UNIT_SUPERVISOR",
          "PENDING_SUPPORT_SUPERVISOR",
          "PENDING_SITE_SUPERVISOR",
          "REJECTED",
        ].includes(status)
      ) {
        where.status = status;
      }
    } else {
      where.status = status;
    }
  }

  if (
    departmentId &&
    departmentId !== "ALL" &&
    user.role !== "REQUESTER" &&
    user.role !== "UNIT_SUPERVISOR"
  ) {
    where.departmentId = departmentId;
  }

  if (fromDate || toDate) {
    const dateCond: Record<string, string> = {};
    if (fromDate) dateCond.gte = toEnglishDigits(fromDate);
    if (toDate) dateCond.lte = toEnglishDigits(toDate);
    where.jalaliDate = dateCond;
  }

  if (search) {
    const engSearch = toEnglishDigits(search);
    where.OR = [
      { requestNumber: { contains: engSearch } },
      { receiverName: { contains: search } },
      { notes: { contains: search } },
      { items: { some: { description: { contains: search } } } },
    ];
  }

  const requests = await prisma.materialRequest.findMany({
    where,
    include: {
      department: true,
      requester: { select: { id: true, fullName: true, username: true } },
      items: { orderBy: { rowNumber: "asc" } },
      purchaseRequest: {
        select: { id: true, purchaseNumber: true, status: true, isConsolidated: true },
      },
      _count: { select: { deliveries: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ requests });
}

const createRequestSchema = z.object({
  departmentId: z.string().optional(),
  receiverName: z.string().trim().max(120).optional(),
  priority: z.enum(["NORMAL", "URGENT", "CRITICAL"]).optional().default("NORMAL"),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "شرح کالا الزامی است"),
        unit: z.string().trim().min(1, "واحد کالا الزامی است"),
        requestedQty: z.number().positive("مقدار باید بزرگتر از صفر باشد"),
        notes: z.string().trim().max(500).optional(),
        imageUrl: z.string().max(500).nullable().optional(),
      })
    )
    .min(1, "حداقل یک قلم کالا باید ثبت شود"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["REQUESTER", "ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مسئولین بخش مجاز به ثبت درخواست کالا هستند" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات فرم نامعتبر است" },
        { status: 400 }
      );
    }

    let departmentId =
      isSuperEditor(user.role) && parsed.data.departmentId
        ? parsed.data.departmentId
        : user.departmentId;

    if (!departmentId && isSuperEditor(user.role)) {
      const firstDept = await prisma.department.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      departmentId = firstDept?.id || null;
    }

    if (!departmentId) {
      return NextResponse.json(
        { error: "واحد سازمانی برای کاربر تعریف نشده است" },
        { status: 400 }
      );
    }

    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    let initialStatus = "PENDING_SITE_SUPERVISOR";
    let notifyRoles: string[] = ["ADMIN", "SITE_SUPERVISOR"];
    let notifyDepartmentId: string | undefined = undefined;

    if (settings?.enableUnitSupervisor) {
      initialStatus = "PENDING_UNIT_SUPERVISOR";
      notifyRoles = ["UNIT_SUPERVISOR"];
      notifyDepartmentId = departmentId;
    } else if (settings?.enableSupportSupervisor) {
      initialStatus = "PENDING_SUPPORT_SUPERVISOR";
      notifyRoles = ["SUPPORT_SUPERVISOR"];
    }

    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();

    const created = await prisma.$transaction(async (tx) => {
      const requestNumber = await nextDocumentNumber(tx, "REQ");

      const mr = await tx.materialRequest.create({
        data: {
          requestNumber,
          documentCode: settings?.warehouseFormCode || "FM 225-040",
          jalaliDate,
          departmentId,
          requesterId: user.id,
          receiverName: parsed.data.receiverName || user.fullName,
          priority: parsed.data.priority || "NORMAL",
          notes: parsed.data.notes || null,
          status: initialStatus,
          items: {
            create: parsed.data.items.map((item, idx) => ({
              rowNumber: idx + 1,
              description: item.description,
              unit: item.unit,
              requestedQty: item.requestedQty,
              notes: item.notes || null,
              imageUrl: item.imageUrl || null,
            })),
          },
          approvals: {
            create: {
              userId: user.id,
              role: "REQUESTER",
              signerName: user.fullName,
              action: "SUBMITTED",
              signatureDataUrl: user.signatureDataUrl,
              verificationCode: generateVerificationCode(),
              jalaliDateTime,
            },
          },
          auditLogs: {
            create: {
              entityType: "MATERIAL_REQUEST",
              entityId: requestNumber,
              userId: user.id,
              action: "CREATE_REQUEST",
              details: `ثبت درخواست کالا با شماره ${requestNumber} شامل ${parsed.data.items.length} قلم کالا`,
              jalaliDateTime,
            },
          },
        },
        include: {
          department: true,
          items: { orderBy: { rowNumber: "asc" } },
        },
      });

      return mr;
    });

    await sendNotifications({
      roles: notifyRoles,
      departmentId: notifyDepartmentId,
      excludeUserId: user.id,
      title: `درخواست کالای جدید (${created.requestNumber})`,
      message: `${user.fullName} از ${created.department.name} درخواست کالایی با ${created.items.length} قلم ثبت کرد و منتظر تایید شماست.`,
      link: `/requests/${created.id}`,
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (err) {
    console.error("Create request error:", err);
    return NextResponse.json({ error: "خطا در ثبت درخواست کالا" }, { status: 500 });
  }
}
