import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits } from "@/lib/jalali";
import { canAccessFuelModule, RECIPIENT_TYPE_LABELS } from "@/lib/constants";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!canAccessFuelModule(user)) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const fromDate = searchParams.get("fromDate")?.trim() || undefined;
  const toDate = searchParams.get("toDate")?.trim() || undefined;
  const recipientId = searchParams.get("recipientId") || undefined;
  const recipientType = searchParams.get("recipientType") || undefined;
  const itemTypeId = searchParams.get("itemTypeId") || undefined;

  const where: Record<string, unknown> = { status: "DELIVERED" };
  if (
    !["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "FINANCE"].includes(
      user.role
    )
  ) {
    where.requesterId = user.id;
  }
  if (recipientId && recipientId !== "ALL") where.recipientId = recipientId;
  if (recipientType && recipientType !== "ALL") where.recipient = { type: recipientType };
  if (fromDate || toDate) {
    const dateCond: Record<string, string> = {};
    if (fromDate) dateCond.gte = toEnglishDigits(fromDate);
    if (toDate) dateCond.lte = toEnglishDigits(toDate);
    where.deliveredJalaliDate = dateCond;
  }

  const requests = await prisma.fuelRequest.findMany({
    where,
    include: {
      recipient: true,
      requester: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      deliveredBy: { select: { fullName: true } },
      items: {
        where: itemTypeId && itemTypeId !== "ALL" ? { itemTypeId } : undefined,
      },
    },
    orderBy: [{ deliveredJalaliDate: "desc" }, { createdAt: "desc" }],
  });

  const ledgerRows: Record<string, unknown>[] = [];
  const recipientSummary = new Map<
    string,
    { name: string; type: string; itemName: string; unit: string; totalQty: number; count: number }
  >();
  const monthlySummary = new Map<
    string,
    { month: string; itemName: string; unit: string; totalQty: number; count: number }
  >();

  for (const r of requests) {
    const delDate = r.deliveredJalaliDate || r.jalaliDate;
    const month = delDate.slice(0, 7);

    for (const item of r.items) {
      const qty = Number((item.deliveredQty ?? 0).toFixed(4));
      if (qty <= 0) continue;

      ledgerRows.push({
        "شماره حواله": r.requestNumber,
        "تاریخ تحویل (شمسی)": delDate,
        "تاریخ درخواست": r.jalaliDate,
        "تحویل‌گیرنده / پیمانکار": r.recipient.name,
        "نوع تحویل‌گیرنده": RECIPIENT_TYPE_LABELS[r.recipient.type] || r.recipient.type,
        "شرح قلم": item.itemName,
        واحد: item.unit,
        "مقدار درخواستی": item.requestedQty,
        "مقدار تاییدشده": item.approvedQty ?? item.requestedQty,
        "مقدار تحویلی": qty,
        "کد دستگاه / پلاک": r.machineInfo || "—",
        "نام راننده / گیرنده": r.driverOrReceiverName || "—",
        "درخواست‌کننده": r.requester.fullName,
        "تاییدکننده (سرپرست کارگاه)": r.approvedBy?.fullName || "—",
        "تحویل‌دهنده (انبار)": r.deliveredBy?.fullName || "—",
        توضیحات: item.notes || r.warehouseNotes || r.notes || "—",
      });

      const rKey = `${r.recipientId}__${item.itemName}__${item.unit}`;
      const rAgg = recipientSummary.get(rKey) || {
        name: r.recipient.name,
        type: RECIPIENT_TYPE_LABELS[r.recipient.type] || r.recipient.type,
        itemName: item.itemName,
        unit: item.unit,
        totalQty: 0,
        count: 0,
      };
      rAgg.totalQty = Number((rAgg.totalQty + qty).toFixed(4));
      rAgg.count += 1;
      recipientSummary.set(rKey, rAgg);

      const mKey = `${month}__${item.itemName}__${item.unit}`;
      const mAgg = monthlySummary.get(mKey) || {
        month,
        itemName: item.itemName,
        unit: item.unit,
        totalQty: 0,
        count: 0,
      };
      mAgg.totalQty = Number((mAgg.totalQty + qty).toFixed(4));
      mAgg.count += 1;
      monthlySummary.set(mKey, mAgg);
    }
  }

  const wb = XLSX.utils.book_new();

  const wsLedger = XLSX.utils.json_to_sheet(
    ledgerRows.length > 0 ? ledgerRows : [{ پیام: "رکوردی در این بازه یافت نشد" }]
  );
  wsLedger["!views"] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, wsLedger, "ریز کاردکس خروجی");

  const recRows = Array.from(recipientSummary.values()).map((x) => ({
    "تحویل‌گیرنده / پیمانکار": x.name,
    نوع: x.type,
    "شرح قلم": x.itemName,
    واحد: x.unit,
    "تعداد حواله": x.count,
    "جمع کل تحویلی": x.totalQty,
  }));
  const wsRec = XLSX.utils.json_to_sheet(
    recRows.length > 0 ? recRows : [{ پیام: "موردی یافت نشد" }]
  );
  wsRec["!views"] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, wsRec, "خلاصه به تفکیک پیمانکار");

  const monthRows = Array.from(monthlySummary.values())
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((x) => ({
      "ماه شمسی": x.month,
      "شرح قلم": x.itemName,
      واحد: x.unit,
      "تعداد حواله": x.count,
      "جمع کل تحویلی": x.totalQty,
    }));
  const wsMonth = XLSX.utils.json_to_sheet(
    monthRows.length > 0 ? monthRows : [{ پیام: "موردی یافت نشد" }]
  );
  wsMonth["!views"] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, wsMonth, "خلاصه ماهانه");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="fuel-kardex-report.xlsx"`,
    },
  });
}
