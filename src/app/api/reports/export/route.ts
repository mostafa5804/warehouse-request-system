import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canAccessReports,
  canSeeFinancials,
  FINANCE_STATUS_LABELS,
  PURCHASE_STATUS_LABELS,
  REQUEST_STATUS_LABELS,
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
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "requests";
  const fromDate = searchParams.get("fromDate")?.trim() || undefined;
  const toDate = searchParams.get("toDate")?.trim() || undefined;
  const departmentId = searchParams.get("departmentId") || undefined;
  const status = searchParams.get("status") || undefined;
  const q = searchParams.get("q")?.trim() || undefined;

  const dateCond: Record<string, string> = {};
  if (fromDate) dateCond.gte = toEnglishDigits(fromDate);
  if (toDate) dateCond.lte = toEnglishDigits(toDate);

  const wb = XLSX.utils.book_new();
  const showFinancials = canSeeFinancials(user.role);
  const isPurchasesExport =
    type === "purchases" ||
    user.role === "PROCUREMENT" ||
    user.role === "FINANCE";

  if (isPurchasesExport) {
    const purAnd: Record<string, unknown>[] = [{ isArchived: false }];
    if (user.role === "PROCUREMENT") {
      purAnd.push({ status: { notIn: ["PENDING_SITE_APPROVAL", "REJECTED"] } });
    } else if (user.role === "FINANCE") {
      purAnd.push({
        OR: [
          {
            status: {
              in: ["PARTIALLY_DELIVERED", "DELIVERED_TO_WAREHOUSE", "COMPLETED"],
            },
          },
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

    const purchases = await prisma.purchaseRequest.findMany({
      where: { AND: purAnd },
      include: {
        department: true,
        items: { orderBy: { rowNumber: "asc" } },
        batches: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const rows: Record<string, unknown>[] = [];
    for (const p of purchases) {
      const batchTotal = p.batches.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
      const suppliers = p.batches
        .map((b) => b.supplierName)
        .filter(Boolean)
        .join("، ");
      const invoices = p.batches
        .map((b) => b.invoiceNumber)
        .filter(Boolean)
        .join("، ");
      const finStatuses = p.batches
        .map((b) => FINANCE_STATUS_LABELS[b.financeStatus] || b.financeStatus)
        .join("، ");

      p.items.forEach((item, idx) => {
        const row: Record<string, unknown> = {
          "شماره درخواست خرید": p.purchaseNumber,
          "نوع خرید": p.isConsolidated ? "تجمیعی" : "تفکیکی",
          "درخواست‌های انبار مرجع": p.sourceRequestNumbers || "—",
          "تاریخ شمسی": p.jalaliDate,
          "واحد درخواست‌کننده": p.department.name,
          "شرح کالا": item.description,
          واحد: item.unit,
          "مقدار تاییدشده خرید": item.requiredQty,
          "مقدار خریداری‌شده": item.purchasedQty,
          "رسیدشده در انبار": item.receivedByWarehouseQty,
          "وضعیت خرید": PURCHASE_STATUS_LABELS[p.status] || p.status,
        };
        if (showFinancials) {
          row["فروشندگان"] = suppliers || "—";
          row["شماره فاکتورها"] = invoices || "—";
          row["جمع مبلغ سند (ریال)"] = idx === 0 ? batchTotal || 0 : "";
          row["وضعیت کنترل مالی"] = finStatuses || "—";
        }
        rows.push(row);
      });
    }

    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0 ? rows : [{ پیام: "موردی یافت نشد" }]
    );
    ws["!views"] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(wb, ws, "گزارش خرید و مالی");
  } else {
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

    const requests = await prisma.materialRequest.findMany({
      where: { AND: reqAnd },
      include: {
        department: true,
        requester: { select: { fullName: true } },
        items: { orderBy: { rowNumber: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    const rows: Record<string, unknown>[] = [];
    for (const r of requests) {
      for (const item of r.items) {
        rows.push({
          "شماره درخواست": r.requestNumber,
          "تاریخ شمسی": r.jalaliDate,
          "واحد درخواست‌کننده": r.department.name,
          "درخواست‌کننده": r.requester.fullName,
          "تحویل‌گیرنده": r.receiverName || "—",
          "شرح کالا": item.description,
          واحد: item.unit,
          "مقدار درخواستی": item.requestedQty,
          "مقدار تاییدشده": item.approvedQty ?? "—",
          "موجود در انبار": item.availableQty,
          "کسری ارسال به خرید": item.shortageQty,
          "تحویل‌شده تاکنون": item.deliveredQty,
          وضعیت: REQUEST_STATUS_LABELS[r.status] || r.status,
        });
      }
    }

    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0 ? rows : [{ پیام: "موردی یافت نشد" }]
    );
    ws["!views"] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(wb, ws, "گزارش درخواست کالا");
  }

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const filename = isPurchasesExport
    ? "purchases-finance-report.xlsx"
    : "requests-report.xlsx";

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
