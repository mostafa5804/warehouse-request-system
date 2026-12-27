import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canAccessReports,
  canSeeFinancials,
  PURCHASE_STATUS_LABELS,
} from "@/lib/constants";
import { toEnglishDigits } from "@/lib/jalali";

const WAREHOUSE_EXCLUDED_REQUEST_STATUSES = [
  "PENDING_UNIT_SUPERVISOR",
  "PENDING_SUPPORT_SUPERVISOR",
  "PENDING_SITE_SUPERVISOR",
  "REJECTED",
];

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!canAccessReports(user.role)) {
    return NextResponse.json(
      { error: "شما مجوز دسترسی به بخش گزارش‌گیری را ندارید" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const fromDate = searchParams.get("fromDate")?.trim() || undefined;
  const toDate = searchParams.get("toDate")?.trim() || undefined;
  const departmentId = searchParams.get("departmentId") || undefined;
  const status = searchParams.get("status") || undefined;
  const q = searchParams.get("q")?.trim() || undefined;

  const dateCond: Record<string, string> = {};
  if (fromDate) dateCond.gte = toEnglishDigits(fromDate);
  if (toDate) dateCond.lte = toEnglishDigits(toDate);

  const reqAnd: Record<string, unknown>[] = [{ isArchived: false }];
  if (user.role === "WAREHOUSE_SUPERVISOR") {
    reqAnd.push({ status: { notIn: WAREHOUSE_EXCLUDED_REQUEST_STATUSES } });
  }
  if (Object.keys(dateCond).length > 0) reqAnd.push({ jalaliDate: dateCond });
  if (departmentId && departmentId !== "ALL") reqAnd.push({ departmentId });
  if (status && status !== "ALL") reqAnd.push({ status });
  if (q) {
    const eng = toEnglishDigits(q);
    reqAnd.push({
      OR: [
        { requestNumber: { contains: eng } },
        { items: { some: { description: { contains: q } } } },
        { items: { some: { description: { contains: eng } } } },
      ],
    });
  }
  const reqWhere = { AND: reqAnd };

  const purAnd: Record<string, unknown>[] = [{ isArchived: false }];
  if (user.role === "PROCUREMENT") {
    purAnd.push({ status: { notIn: ["PENDING_SITE_APPROVAL", "REJECTED"] } });
  } else if (user.role === "FINANCE") {
    purAnd.push({
      OR: [
        { status: { in: ["PARTIALLY_DELIVERED", "DELIVERED_TO_WAREHOUSE", "COMPLETED"] } },
        { batches: { some: {} } },
      ],
    });
  }
  if (Object.keys(dateCond).length > 0) purAnd.push({ jalaliDate: dateCond });
  if (departmentId && departmentId !== "ALL") purAnd.push({ departmentId });
  if (status && status !== "ALL" && status in PURCHASE_STATUS_LABELS) {
    purAnd.push({ status });
  }
  if (q) {
    const eng = toEnglishDigits(q);
    purAnd.push({
      OR: [
        { purchaseNumber: { contains: eng } },
        { sourceRequestNumbers: { contains: eng } },
        { items: { some: { description: { contains: q } } } },
        { items: { some: { description: { contains: eng } } } },
      ],
    });
  }
  const purWhere = { AND: purAnd };

  const showFinancials = canSeeFinancials(user.role);

  const [requests, purchases] = await Promise.all([
    user.role === "PROCUREMENT" || user.role === "FINANCE"
      ? Promise.resolve([])
      : prisma.materialRequest.findMany({
          where: reqWhere,
          include: {
            department: true,
            requester: { select: { fullName: true } },
            items: { orderBy: { rowNumber: "asc" } },
          },
          orderBy: { createdAt: "desc" },
        }),
    prisma.purchaseRequest.findMany({
      where: purWhere,
      include: {
        department: true,
        items: { orderBy: { rowNumber: "asc" } },
        batches: {
          orderBy: { createdAt: "desc" },
          include: {
            createdBy: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  let totalPurchaseAmount = 0;
  const sanitizedPurchases = purchases.map((p) => ({
    ...p,
    materialRequest: { requestNumber: p.sourceRequestNumbers || "—" },
    batches: p.batches.map((b) => {
      if (showFinancials && b.totalAmount) {
        totalPurchaseAmount += b.totalAmount;
      }
      return showFinancials
        ? b
        : {
            ...b,
            supplierName: null,
            invoiceNumber: null,
            totalAmount: null,
            invoiceImageUrl: null,
          };
    }),
  }));

  return NextResponse.json({
    summary: {
      totalRequests: requests.length,
      completedRequests: requests.filter((r) => r.status === "COMPLETED").length,
      totalPurchases: sanitizedPurchases.length,
      completedPurchases: sanitizedPurchases.filter((p) => p.status === "COMPLETED").length,
      totalPurchaseAmount: showFinancials ? totalPurchaseAmount : null,
    },
    requests,
    purchases: sanitizedPurchases,
    showFinancials,
    userRole: user.role,
  });
}
