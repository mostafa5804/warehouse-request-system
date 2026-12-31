import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const WAREHOUSE_ACTIVE_REQUEST_STATUSES = [
  "PENDING_WAREHOUSE_REVIEW",
  "READY_FOR_DELIVERY",
  "PARTIAL_STOCK_AND_PURCHASE",
  "PARTIALLY_DELIVERED",
];

const WAREHOUSE_EXCLUDED_REQUEST_STATUSES = [
  "PENDING_UNIT_SUPERVISOR",
  "PENDING_SUPPORT_SUPERVISOR",
  "PENDING_SITE_SUPERVISOR",
  "REJECTED",
];

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const isExecutive = user.role === "ADMIN" || user.role === "SITE_SUPERVISOR";

  const reqWhere: Record<string, unknown> = { isArchived: false };
  if (user.role === "REQUESTER") {
    reqWhere.requesterId = user.id;
  } else if (user.role === "UNIT_SUPERVISOR") {
    reqWhere.departmentId = user.departmentId ?? "__none__";
  } else if (user.role === "WAREHOUSE_SUPERVISOR") {
    reqWhere.status = { notIn: WAREHOUSE_EXCLUDED_REQUEST_STATUSES };
  }

  const showRequests =
    user.role !== "PROCUREMENT" && user.role !== "FINANCE" && user.role !== "SECURITY";
  const showPurchases = [
    "ADMIN",
    "SITE_SUPERVISOR",
    "WAREHOUSE_SUPERVISOR",
    "PROCUREMENT",
    "FINANCE",
  ].includes(user.role);

  const purWhere: Record<string, unknown> = { isArchived: false };
  if (user.role === "PROCUREMENT") {
    purWhere.status = { notIn: ["PENDING_SITE_APPROVAL", "REJECTED"] };
    purWhere.OR = [{ customBuyerEnabled: false }, { assignedBuyerId: user.id }];
  } else if (user.role === "FINANCE") {
    purWhere.OR = [
      { status: { in: ["PARTIALLY_DELIVERED", "DELIVERED_TO_WAREHOUSE", "COMPLETED"] } },
      { batches: { some: {} } },
    ];
  }

  // Exact action-required query filters (no 25-row cap)
  let actionReqWhere: Record<string, unknown> | null = null;
  if (user.role === "UNIT_SUPERVISOR") {
    actionReqWhere = { AND: [reqWhere, { status: "PENDING_UNIT_SUPERVISOR" }] };
  } else if (user.role === "SUPPORT_SUPERVISOR") {
    actionReqWhere = { AND: [reqWhere, { status: "PENDING_SUPPORT_SUPERVISOR" }] };
  } else if (isExecutive) {
    actionReqWhere = { AND: [reqWhere, { status: "PENDING_SITE_SUPERVISOR" }] };
  } else if (user.role === "WAREHOUSE_SUPERVISOR") {
    actionReqWhere = {
      AND: [reqWhere, { status: { in: WAREHOUSE_ACTIVE_REQUEST_STATUSES } }],
    };
  }

  let actionPurWhere: Record<string, unknown> | null = null;
  if (isExecutive) {
    actionPurWhere = { AND: [purWhere, { status: "PENDING_SITE_APPROVAL" }] };
  } else if (user.role === "PROCUREMENT") {
    actionPurWhere = {
      AND: [
        purWhere,
        {
          OR: [
            { status: { in: ["OPEN", "IN_PROGRESS", "PARTIALLY_DELIVERED"] } },
            { batches: { some: { financeStatus: "REJECTED" } } },
          ],
        },
      ],
    };
  } else if (user.role === "FINANCE") {
    actionPurWhere = {
      AND: [purWhere, { batches: { some: { financeStatus: "PENDING_REVIEW" } } }],
    };
  }

  const requestInclude = {
    department: true,
    requester: { select: { id: true, fullName: true } },
    _count: { select: { items: true } },
  } as const;

  const purchaseInclude = {
    department: true,
    batches: { select: { id: true, financeStatus: true } },
    _count: { select: { items: true } },
  } as const;

  const [
    recentRequests,
    recentPurchasesRaw,
    totalRequestsCount,
    inProgressRequestsCount,
    completedRequestsCount,
    openPurchasesCount,
    completedPurchasesCount,
    actionRequiredRequests,
    actionRequiredPurchasesRaw,
    pendingDeliveriesToConfirm,
    pendingBatchesForWarehouse,
    actionRequiredFuelRequests,
    actionRequiredExitPermits,
    actionRequiredAdvances,
    actionRequiredNoInvoice,
    actionRequiredDailyWages,
    securityExitCounts,
    assignedToMePurchasesRaw,
    otherUnitSupportRequests,
    otherWarehouseRequests,
    otherConsolidationQueue,
    otherWarehouseReturns,
    otherProcurementPurchasesRaw,
    otherRejectedFinanceBatches,
    otherFinanceInvoicesRaw,
  ] = await Promise.all([
    showRequests
      ? prisma.materialRequest.findMany({
          where: reqWhere,
          include: requestInclude,
          orderBy: { createdAt: "desc" },
          take: 8,
        })
      : Promise.resolve([]),
    showPurchases
      ? prisma.purchaseRequest.findMany({
          where: purWhere,
          include: purchaseInclude,
          orderBy: { createdAt: "desc" },
          take: 8,
        })
      : Promise.resolve([]),
    showRequests
      ? prisma.materialRequest.count({ where: reqWhere })
      : Promise.resolve(0),
    showRequests
      ? prisma.materialRequest.count({
          where: {
            AND: [reqWhere, { status: { notIn: ["COMPLETED", "REJECTED"] } }],
          },
        })
      : Promise.resolve(0),
    showRequests
      ? prisma.materialRequest.count({
          where: { AND: [reqWhere, { status: "COMPLETED" }] },
        })
      : Promise.resolve(0),
    showPurchases
      ? prisma.purchaseRequest.count({
          where: {
            AND: [purWhere, { status: { notIn: ["COMPLETED", "REJECTED"] } }],
          },
        })
      : Promise.resolve(0),
    showPurchases
      ? prisma.purchaseRequest.count({
          where: { AND: [purWhere, { status: "COMPLETED" }] },
        })
      : Promise.resolve(0),
    actionReqWhere
      ? prisma.materialRequest.findMany({
          where: actionReqWhere,
          include: requestInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    actionPurWhere
      ? prisma.purchaseRequest.findMany({
          where: actionPurWhere,
          include: purchaseInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    user.role === "REQUESTER"
      ? prisma.deliveryRecord.findMany({
          where: {
            status: "PENDING_CONFIRMATION",
            materialRequest: { requesterId: user.id, isArchived: false },
          },
          include: {
            materialRequest: { select: { id: true, requestNumber: true } },
            items: { include: { materialRequestItem: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    user.role === "WAREHOUSE_SUPERVISOR" || isExecutive
      ? prisma.purchaseBatch.findMany({
          where: {
            status: "PENDING_WAREHOUSE_RECEIPT",
            purchaseRequest: { isArchived: false },
          },
          include: {
            purchaseRequest: { select: { id: true, purchaseNumber: true } },
            createdBy: { select: { fullName: true } },
            _count: { select: { items: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR"].includes(user.role)
      ? prisma.fuelRequest.findMany({
          where:
            user.role === "WAREHOUSE_SUPERVISOR"
              ? { status: "PENDING_WAREHOUSE" }
              : { status: { in: ["PENDING_SUPERVISOR", "PENDING_WAREHOUSE"] } },
          include: {
            recipient: true,
            requester: { select: { fullName: true } },
            items: true,
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    ["ADMIN", "SITE_SUPERVISOR", "SECURITY"].includes(user.role)
      ? prisma.exitPermit.findMany({
          where: { status: "PENDING_SECURITY" },
          include: {
            issuedBy: { select: { fullName: true } },
            items: { orderBy: { rowNumber: "asc" } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role)
      ? prisma.advanceRequest.findMany({
          where:
            user.role === "FINANCE"
              ? { status: "APPROVED" }
              : { status: { in: ["PENDING_SUPERVISOR", "APPROVED"] } },
          include: {
            createdBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role)
      ? prisma.noInvoicePurchase.findMany({
          where:
            user.role === "FINANCE"
              ? { status: "APPROVED" }
              : { status: { in: ["PENDING_SUPERVISOR", "APPROVED"] } },
          include: {
            createdBy: { select: { fullName: true } },
            items: { orderBy: { rowNumber: "asc" } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role)
      ? prisma.dailyWageForm.findMany({
          where:
            user.role === "FINANCE"
              ? { status: "APPROVED" }
              : { status: { in: ["PENDING_SUPERVISOR", "APPROVED"] } },
          include: {
            createdBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    user.role === "SECURITY"
      ? Promise.all([
          prisma.exitPermit.count({ where: { status: "PENDING_SECURITY" } }),
          prisma.exitPermit.count({ where: { status: "APPROVED" } }),
          prisma.exitPermit.count({ where: { status: "REJECTED" } }),
          prisma.exitPermit.count(),
        ])
      : Promise.resolve(null),
    prisma.purchaseRequest.findMany({
      where: {
        isArchived: false,
        customBuyerEnabled: true,
        assignedBuyerId: user.id,
        status: { notIn: ["COMPLETED", "REJECTED"] },
      },
      include: purchaseInclude,
      orderBy: { createdAt: "desc" },
    }),
    isExecutive
      ? prisma.materialRequest.findMany({
          where: {
            isArchived: false,
            status: { in: ["PENDING_UNIT_SUPERVISOR", "PENDING_SUPPORT_SUPERVISOR"] },
          },
          include: requestInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isExecutive
      ? prisma.materialRequest.findMany({
          where: {
            isArchived: false,
            status: { in: WAREHOUSE_ACTIVE_REQUEST_STATUSES },
          },
          include: requestInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isExecutive
      ? prisma.materialRequest.findMany({
          where: {
            isArchived: false,
            purchaseMode: "AWAITING_CONSOLIDATION",
            purchaseRequestId: null,
            status: { notIn: ["REJECTED", "COMPLETED"] },
          },
          include: requestInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isExecutive
      ? prisma.returnRecord.findMany({
          where: { status: "PENDING_WAREHOUSE" },
          include: {
            department: true,
            submittedBy: { select: { fullName: true } },
            _count: { select: { items: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isExecutive
      ? prisma.purchaseRequest.findMany({
          where: {
            isArchived: false,
            status: { in: ["OPEN", "IN_PROGRESS", "PARTIALLY_DELIVERED"] },
          },
          include: purchaseInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isExecutive
      ? prisma.purchaseBatch.findMany({
          where: {
            financeStatus: "REJECTED",
            purchaseRequest: { isArchived: false },
          },
          include: {
            purchaseRequest: { select: { id: true, purchaseNumber: true } },
            createdBy: { select: { fullName: true } },
            _count: { select: { items: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isExecutive
      ? prisma.purchaseRequest.findMany({
          where: {
            isArchived: false,
            batches: { some: { financeStatus: "PENDING_REVIEW" } },
          },
          include: purchaseInclude,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
  ]);

  const formatPurchase = <T extends { sourceRequestNumbers: string | null }>(p: T) => ({
    ...p,
    materialRequest: {
      requestNumber: p.sourceRequestNumbers || "—",
    },
  });

  const recentPurchases = recentPurchasesRaw.map(formatPurchase);
  const formattedActionPurchases = actionRequiredPurchasesRaw.map(formatPurchase);

  // For ADMIN and SITE_SUPERVISOR, separate "My Actions" from "Other Roles' Actions"
  const myFuelRequests = isExecutive
    ? actionRequiredFuelRequests.filter((f) => f.status === "PENDING_SUPERVISOR")
    : actionRequiredFuelRequests;
  const myAdvances = isExecutive
    ? actionRequiredAdvances.filter((a) => a.status === "PENDING_SUPERVISOR")
    : actionRequiredAdvances;
  const myNoInvoice = isExecutive
    ? actionRequiredNoInvoice.filter((n) => n.status === "PENDING_SUPERVISOR")
    : actionRequiredNoInvoice;
  const myDailyWages = isExecutive
    ? actionRequiredDailyWages.filter((w) => w.status === "PENDING_SUPERVISOR")
    : actionRequiredDailyWages;
  const myBatchesForWarehouse = isExecutive ? [] : pendingBatchesForWarehouse;
  const myExitPermits = isExecutive ? [] : actionRequiredExitPermits;

  const otherRoles = isExecutive
    ? {
        unitSupportRequests: otherUnitSupportRequests,
        warehouseRequests: otherWarehouseRequests,
        consolidationQueue: otherConsolidationQueue,
        warehouseBatches: pendingBatchesForWarehouse,
        warehouseReturns: otherWarehouseReturns,
        warehouseFuel: actionRequiredFuelRequests.filter(
          (f) => f.status === "PENDING_WAREHOUSE"
        ),
        procurementPurchases: otherProcurementPurchasesRaw.map(formatPurchase),
        rejectedFinanceBatches: otherRejectedFinanceBatches,
        securityExitPermits: actionRequiredExitPermits,
        financeAdvances: actionRequiredAdvances.filter((a) => a.status === "APPROVED"),
        financeNoInvoice: actionRequiredNoInvoice.filter((n) => n.status === "APPROVED"),
        financeDailyWages: actionRequiredDailyWages.filter((w) => w.status === "APPROVED"),
        financeInvoices: otherFinanceInvoicesRaw.map(formatPurchase),
      }
    : null;

  const pendingOtherRoles = otherRoles
    ? otherRoles.unitSupportRequests.length +
      otherRoles.warehouseRequests.length +
      otherRoles.consolidationQueue.length +
      otherRoles.warehouseBatches.length +
      otherRoles.warehouseReturns.length +
      otherRoles.warehouseFuel.length +
      otherRoles.procurementPurchases.length +
      otherRoles.rejectedFinanceBatches.length +
      otherRoles.securityExitPermits.length +
      otherRoles.financeAdvances.length +
      otherRoles.financeNoInvoice.length +
      otherRoles.financeDailyWages.length +
      otherRoles.financeInvoices.length
    : 0;

  const stats: {
    totalRequests: number;
    pendingMyAction: number;
    pendingOtherRoles: number;
    inProgressRequests: number;
    completedRequests: number;
    openPurchases: number;
    completedPurchases: number;
    exitPermits?: {
      pending: number;
      approved: number;
      rejected: number;
      total: number;
    };
  } = {
    totalRequests: totalRequestsCount,
    pendingMyAction:
      actionRequiredRequests.length +
      formattedActionPurchases.length +
      pendingDeliveriesToConfirm.length +
      myBatchesForWarehouse.length +
      myFuelRequests.length +
      myExitPermits.length +
      myAdvances.length +
      myNoInvoice.length +
      myDailyWages.length,
    pendingOtherRoles,
    inProgressRequests: inProgressRequestsCount,
    completedRequests: completedRequestsCount,
    openPurchases: openPurchasesCount,
    completedPurchases: completedPurchasesCount,
  };

  if (securityExitCounts) {
    const [pending, approved, rejected, total] = securityExitCounts;
    stats.exitPermits = { pending, approved, rejected, total };
  }

  return NextResponse.json({
    stats,
    actionRequiredRequests,
    actionRequiredPurchases: formattedActionPurchases,
    pendingDeliveriesToConfirm,
    pendingBatchesForWarehouse: myBatchesForWarehouse,
    actionRequiredFuelRequests: myFuelRequests,
    actionRequiredExitPermits: myExitPermits,
    actionRequiredAdvances: myAdvances,
    actionRequiredNoInvoice: myNoInvoice,
    actionRequiredDailyWages: myDailyWages,
    otherRoles,
    assignedToMePurchases: assignedToMePurchasesRaw.map(formatPurchase),
    recentRequests,
    recentPurchases,
  });
}
