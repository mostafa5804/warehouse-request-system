import { PrismaClient } from "@prisma/client";
import jalaali from "jalaali-js";

const prisma = new PrismaClient();

function pad2(n) {
  return String(n).padStart(2, "0");
}

function getTehranParts(date) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const gy = Number(map.year);
  const gm = Number(map.month);
  const gd = Number(map.day);
  const hh = Number(map.hour) === 24 ? 0 : Number(map.hour);
  const mm = Number(map.minute);
  return { gy, gm, gd, hh, mm };
}

function toJalaliDateTehran(date) {
  const { gy, gm, gd } = getTehranParts(date);
  const { jy, jm, jd } = jalaali.toJalaali(gy, gm, gd);
  return `${jy}/${pad2(jm)}/${pad2(jd)}`;
}

function toJalaliDateTimeTehran(date) {
  const { gy, gm, gd, hh, mm } = getTehranParts(date);
  const { jy, jm, jd } = jalaali.toJalaali(gy, gm, gd);
  return `${jy}/${pad2(jm)}/${pad2(jd)} - ${pad2(hh)}:${pad2(mm)}`;
}

async function main() {
  let updatedCount = 0;

  const approvals = await prisma.approvalRecord.findMany({
    select: { id: true, createdAt: true, jalaliDateTime: true },
  });
  for (const r of approvals) {
    const next = toJalaliDateTimeTehran(r.createdAt);
    if (r.jalaliDateTime !== next) {
      await prisma.approvalRecord.update({
        where: { id: r.id },
        data: { jalaliDateTime: next },
      });
      updatedCount++;
    }
  }

  const audits = await prisma.auditLog.findMany({
    select: { id: true, createdAt: true, jalaliDateTime: true },
  });
  for (const r of audits) {
    const next = toJalaliDateTimeTehran(r.createdAt);
    if (r.jalaliDateTime !== next) {
      await prisma.auditLog.update({
        where: { id: r.id },
        data: { jalaliDateTime: next },
      });
      updatedCount++;
    }
  }

  const notifications = await prisma.notification.findMany({
    select: { id: true, createdAt: true, jalaliDateTime: true },
  });
  for (const r of notifications) {
    const next = toJalaliDateTimeTehran(r.createdAt);
    if (r.jalaliDateTime !== next) {
      await prisma.notification.update({
        where: { id: r.id },
        data: { jalaliDateTime: next },
      });
      updatedCount++;
    }
  }

  const deliveries = await prisma.deliveryRecord.findMany({
    select: {
      id: true,
      createdAt: true,
      jalaliDate: true,
      confirmedAt: true,
      confirmedJalaliDate: true,
    },
  });
  for (const r of deliveries) {
    const data = {};
    const nextDate = toJalaliDateTehran(r.createdAt);
    if (r.jalaliDate !== nextDate) data.jalaliDate = nextDate;
    if (r.confirmedAt) {
      const nextConf = toJalaliDateTimeTehran(r.confirmedAt);
      if (r.confirmedJalaliDate !== nextConf) data.confirmedJalaliDate = nextConf;
    }
    if (Object.keys(data).length > 0) {
      await prisma.deliveryRecord.update({ where: { id: r.id }, data });
      updatedCount++;
    }
  }

  const batches = await prisma.purchaseBatch.findMany({
    select: {
      id: true,
      createdAt: true,
      jalaliDate: true,
      confirmedAt: true,
      confirmedJalaliDate: true,
    },
  });
  for (const r of batches) {
    const data = {};
    const nextDate = toJalaliDateTehran(r.createdAt);
    if (r.jalaliDate !== nextDate) data.jalaliDate = nextDate;
    if (r.confirmedAt) {
      const nextConf = toJalaliDateTimeTehran(r.confirmedAt);
      if (r.confirmedJalaliDate !== nextConf) data.confirmedJalaliDate = nextConf;
    }
    if (Object.keys(data).length > 0) {
      await prisma.purchaseBatch.update({ where: { id: r.id }, data });
      updatedCount++;
    }
  }

  const requests = await prisma.materialRequest.findMany({
    select: { id: true, createdAt: true, jalaliDate: true },
  });
  for (const r of requests) {
    const next = toJalaliDateTehran(r.createdAt);
    if (r.jalaliDate !== next) {
      await prisma.materialRequest.update({
        where: { id: r.id },
        data: { jalaliDate: next },
      });
      updatedCount++;
    }
  }

  const purchases = await prisma.purchaseRequest.findMany({
    select: { id: true, createdAt: true, jalaliDate: true },
  });
  for (const r of purchases) {
    const next = toJalaliDateTehran(r.createdAt);
    if (r.jalaliDate !== next) {
      await prisma.purchaseRequest.update({
        where: { id: r.id },
        data: { jalaliDate: next },
      });
      updatedCount++;
    }
  }

  const fuelRequests = await prisma.fuelRequest.findMany({
    select: {
      id: true,
      createdAt: true,
      jalaliDate: true,
      approvedAt: true,
      approvedJalaliDate: true,
      deliveredAt: true,
      deliveredJalaliDate: true,
    },
  });
  for (const r of fuelRequests) {
    const data = {};
    const nextDate = toJalaliDateTehran(r.createdAt);
    if (r.jalaliDate !== nextDate) data.jalaliDate = nextDate;
    if (r.approvedAt) {
      const nextApp = toJalaliDateTehran(r.approvedAt);
      if (r.approvedJalaliDate !== nextApp) data.approvedJalaliDate = nextApp;
    }
    if (r.deliveredAt) {
      const nextDel = toJalaliDateTehran(r.deliveredAt);
      if (r.deliveredJalaliDate !== nextDel) data.deliveredJalaliDate = nextDel;
    }
    if (Object.keys(data).length > 0) {
      await prisma.fuelRequest.update({ where: { id: r.id }, data });
      updatedCount++;
    }
  }

  const exitPermits = await prisma.exitPermit.findMany({
    select: {
      id: true,
      createdAt: true,
      jalaliDate: true,
      securityReviewedAt: true,
      securityJalaliDateTime: true,
    },
  });
  for (const r of exitPermits) {
    const data = {};
    const nextDate = toJalaliDateTehran(r.createdAt);
    if (r.jalaliDate !== nextDate) data.jalaliDate = nextDate;
    if (r.securityReviewedAt) {
      const nextSec = toJalaliDateTimeTehran(r.securityReviewedAt);
      if (r.securityJalaliDateTime !== nextSec) data.securityJalaliDateTime = nextSec;
    }
    if (Object.keys(data).length > 0) {
      await prisma.exitPermit.update({ where: { id: r.id }, data });
      updatedCount++;
    }
  }

  console.log(`Updated ${updatedCount} records to Asia/Tehran timestamps.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
