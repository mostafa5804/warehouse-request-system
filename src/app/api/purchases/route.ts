import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperEditor } from "@/lib/constants";
import { sanitizePurchaseForRole } from "@/lib/workflow";
import { toEnglishDigits } from "@/lib/jalali";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (
    ![
      "ADMIN",
      "SITE_SUPERVISOR",
      "WAREHOUSE_SUPERVISOR",
      "PROCUREMENT",
      "FINANCE",
    ].includes(user.role)
  ) {
    return NextResponse.json(
      { error: "شما مجوز مشاهده لیست درخواست‌های خرید را ندارید" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const search = searchParams.get("q")?.trim() || undefined;
  const showArchived = searchParams.get("archived") === "true";

  const where: Record<string, unknown> = {
    isArchived: isSuperEditor(user.role) ? showArchived : false,
  };

  if (user.role === "PROCUREMENT") {
    // Buyer only sees PurchaseRequests AFTER Site Supervisor approves them!
    where.status = {
      notIn: ["PENDING_SITE_APPROVAL", "REJECTED"],
    };
  } else if (user.role === "FINANCE") {
    // Finance only sees finalized / purchased requests with batches
    where.OR = [
      { status: { in: ["PARTIALLY_DELIVERED", "DELIVERED_TO_WAREHOUSE", "COMPLETED"] } },
      { batches: { some: {} } },
    ];
  }

  if (status && status !== "ALL") {
    if (status === "OPEN_ALL") {
      where.status =
        user.role === "PROCUREMENT"
          ? { notIn: ["PENDING_SITE_APPROVAL", "COMPLETED", "REJECTED"] }
          : { notIn: ["COMPLETED", "REJECTED"] };
    } else if (
      user.role === "PROCUREMENT" &&
      ["PENDING_SITE_APPROVAL", "REJECTED"].includes(status)
    ) {
      return NextResponse.json({ purchases: [] });
    } else {
      where.status = status;
    }
  }

  if (search) {
    const engSearch = toEnglishDigits(search);
    where.AND = [
      {
        OR: [
          { purchaseNumber: { contains: engSearch } },
          { sourceRequestNumbers: { contains: engSearch } },
          { items: { some: { description: { contains: search } } } },
          {
            batches: {
              some: {
                OR: [
                  { batchNumber: { contains: engSearch } },
                  { invoiceNumber: { contains: engSearch } },
                  { supplierName: { contains: search } },
                ],
              },
            },
          },
        ],
      },
    ];
  }

  const purchases = await prisma.purchaseRequest.findMany({
    where,
    include: {
      department: true,
      requester: { select: { id: true, fullName: true } },
      materialRequests: { select: { id: true, requestNumber: true, jalaliDate: true } },
      items: { orderBy: { rowNumber: "asc" } },
      batches: {
        orderBy: { createdAt: "desc" },
        include: {
          createdBy: { select: { fullName: true } },
          financeReviewedBy: { select: { fullName: true } },
          items: {
            include: {
              purchaseRequestItem: {
                select: { description: true, unit: true },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const sanitized = purchases.map((p) =>
    sanitizePurchaseForRole(p as unknown as Record<string, unknown>, user.role)
  );

  return NextResponse.json({ purchases: sanitized });
}
