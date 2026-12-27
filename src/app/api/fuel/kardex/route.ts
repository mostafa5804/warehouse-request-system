import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits } from "@/lib/jalali";
import { canAccessFuelModule } from "@/lib/constants";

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

  const where: Record<string, unknown> = {
    status: "DELIVERED",
  };

  if (
    !["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "FINANCE"].includes(
      user.role
    )
  ) {
    where.requesterId = user.id;
  }

  if (recipientId && recipientId !== "ALL") {
    where.recipientId = recipientId;
  }
  if (recipientType && recipientType !== "ALL") {
    where.recipient = { type: recipientType };
  }
  if (fromDate || toDate) {
    const dateCond: Record<string, string> = {};
    if (fromDate) dateCond.gte = toEnglishDigits(fromDate);
    if (toDate) dateCond.lte = toEnglishDigits(toDate);
    where.deliveredJalaliDate = dateCond;
  }

  const deliveredRequests = await prisma.fuelRequest.findMany({
    where,
    include: {
      recipient: true,
      requester: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      deliveredBy: { select: { fullName: true } },
      items: {
        where: itemTypeId && itemTypeId !== "ALL" ? { itemTypeId } : undefined,
        include: { itemType: true },
      },
    },
    orderBy: [{ deliveredJalaliDate: "desc" }, { createdAt: "desc" }],
  });

  // Flatten kardex ledger rows
  const ledger: Array<{
    id: string;
    requestId: string;
    requestNumber: string;
    deliveredDate: string;
    requestDate: string;
    recipientId: string;
    recipientName: string;
    recipientType: string;
    machineInfo: string | null;
    driverOrReceiverName: string | null;
    itemTypeId: string;
    itemName: string;
    unit: string;
    requestedQty: number;
    approvedQty: number;
    deliveredQty: number;
    requesterName: string;
    deliveredByName: string;
    notes: string | null;
  }> = [];

  // Aggregations
  const byItemMap = new Map<string, { itemName: string; unit: string; totalQty: number; count: number }>();
  const byRecipientMap = new Map<
    string,
    {
      recipientId: string;
      recipientName: string;
      recipientType: string;
      deliveriesCount: number;
      items: Record<string, { itemName: string; unit: string; totalQty: number }>;
    }
  >();
  const byDayMap = new Map<
    string,
    { date: string; deliveriesCount: number; items: Record<string, { itemName: string; unit: string; totalQty: number }> }
  >();
  const byMonthMap = new Map<
    string,
    { month: string; deliveriesCount: number; items: Record<string, { itemName: string; unit: string; totalQty: number }> }
  >();

  let totalDeliveries = 0;

  for (const r of deliveredRequests) {
    const positiveItems = r.items.filter((item) => (item.deliveredQty ?? 0) > 0);
    if (positiveItems.length === 0) continue;
    totalDeliveries += 1;

    const delDate = r.deliveredJalaliDate || r.jalaliDate;
    const monthKey = delDate.slice(0, 7); // e.g. 1405/09

    // Recipient bucket
    if (!byRecipientMap.has(r.recipientId)) {
      byRecipientMap.set(r.recipientId, {
        recipientId: r.recipientId,
        recipientName: r.recipient.name,
        recipientType: r.recipient.type,
        deliveriesCount: 0,
        items: {},
      });
    }
    const recBucket = byRecipientMap.get(r.recipientId)!;
    recBucket.deliveriesCount += 1;

    // Day bucket
    if (!byDayMap.has(delDate)) {
      byDayMap.set(delDate, { date: delDate, deliveriesCount: 0, items: {} });
    }
    const dayBucket = byDayMap.get(delDate)!;
    dayBucket.deliveriesCount += 1;

    // Month bucket
    if (!byMonthMap.has(monthKey)) {
      byMonthMap.set(monthKey, { month: monthKey, deliveriesCount: 0, items: {} });
    }
    const monthBucket = byMonthMap.get(monthKey)!;
    monthBucket.deliveriesCount += 1;

    for (const item of positiveItems) {
      const qty = Number((item.deliveredQty ?? 0).toFixed(4));
      const key = `${item.itemName}__${item.unit}`;

      ledger.push({
        id: item.id,
        requestId: r.id,
        requestNumber: r.requestNumber,
        deliveredDate: delDate,
        requestDate: r.jalaliDate,
        recipientId: r.recipientId,
        recipientName: r.recipient.name,
        recipientType: r.recipient.type,
        machineInfo: r.machineInfo,
        driverOrReceiverName: r.driverOrReceiverName,
        itemTypeId: item.itemTypeId,
        itemName: item.itemName,
        unit: item.unit,
        requestedQty: item.requestedQty,
        approvedQty: item.approvedQty ?? item.requestedQty,
        deliveredQty: qty,
        requesterName: r.requester.fullName,
        deliveredByName: r.deliveredBy?.fullName || "—",
        notes: item.notes || r.warehouseNotes || r.notes || null,
      });

      // Totals by item
      const itemAgg = byItemMap.get(key) || {
        itemName: item.itemName,
        unit: item.unit,
        totalQty: 0,
        count: 0,
      };
      itemAgg.totalQty = Number((itemAgg.totalQty + qty).toFixed(4));
      itemAgg.count += 1;
      byItemMap.set(key, itemAgg);

      // Recipient item totals
      if (!recBucket.items[key]) {
        recBucket.items[key] = { itemName: item.itemName, unit: item.unit, totalQty: 0 };
      }
      recBucket.items[key].totalQty = Number((recBucket.items[key].totalQty + qty).toFixed(4));

      // Day item totals
      if (!dayBucket.items[key]) {
        dayBucket.items[key] = { itemName: item.itemName, unit: item.unit, totalQty: 0 };
      }
      dayBucket.items[key].totalQty = Number((dayBucket.items[key].totalQty + qty).toFixed(4));

      // Month item totals
      if (!monthBucket.items[key]) {
        monthBucket.items[key] = { itemName: item.itemName, unit: item.unit, totalQty: 0 };
      }
      monthBucket.items[key].totalQty = Number((monthBucket.items[key].totalQty + qty).toFixed(4));
    }
  }

  return NextResponse.json({
    summary: {
      totalDeliveries,
      byItem: Array.from(byItemMap.values()),
    },
    byRecipient: Array.from(byRecipientMap.values()).map((r) => ({
      ...r,
      items: Object.values(r.items),
    })),
    byDay: Array.from(byDayMap.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => ({ ...d, items: Object.values(d.items) })),
    byMonth: Array.from(byMonthMap.values())
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((m) => ({ ...m, items: Object.values(m.items) })),
    ledger,
  });
}
