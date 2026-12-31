import { Prisma } from "@prisma/client";
import { canSeeFinancials } from "./constants";

/**
 * Recalculates the MaterialRequest status based on its items and deliveries.
 */
export async function recalculateMaterialRequestStatus(
  tx: Prisma.TransactionClient,
  requestId: string
): Promise<string> {
  const req = await tx.materialRequest.findUnique({
    where: { id: requestId },
    include: {
      items: true,
      purchaseRequest: true,
    },
  });

  if (!req) throw new Error("درخواست یافت نشد.");
  if (
    req.status === "REJECTED" ||
    req.status === "PENDING_UNIT_SUPERVISOR" ||
    req.status === "PENDING_SUPPORT_SUPERVISOR" ||
    req.status === "PENDING_SITE_SUPERVISOR" ||
    req.status === "PENDING_WAREHOUSE_REVIEW"
  ) {
    return req.status;
  }

  let totalApproved = 0;
  let totalDelivered = 0;
  let totalReadyInWarehouse = 0;
  let totalRemainingShortage = 0;

  for (const item of req.items) {
    const approved = item.approvedQty ?? item.requestedQty;
    totalApproved += approved;
    totalDelivered += item.deliveredQty;
    const readyNow = Math.max(
      0,
      item.availableQty + item.receivedFromPurchaseQty - item.deliveredQty
    );
    totalReadyInWarehouse += readyNow;
    const remainingShortage = Math.max(
      0,
      item.shortageQty - item.receivedFromPurchaseQty
    );
    totalRemainingShortage += remainingShortage;
  }

  const allItemsCompleted =
    req.items.length > 0 &&
    req.items.every((i) => {
      const app = i.approvedQty ?? i.requestedQty;
      return app <= 0 || i.deliveredQty >= app - 0.0001;
    });

  let nextStatus = req.status;

  if (
    (totalApproved > 0 && allItemsCompleted) ||
    (totalApproved <= 0.0001 &&
      totalRemainingShortage <= 0.0001 &&
      totalReadyInWarehouse <= 0.0001)
  ) {
    nextStatus = "COMPLETED";
  } else if (totalDelivered > 0) {
    nextStatus = "PARTIALLY_DELIVERED";
  } else if (totalReadyInWarehouse > 0 && totalRemainingShortage > 0) {
    nextStatus = "PARTIAL_STOCK_AND_PURCHASE";
  } else if (totalReadyInWarehouse > 0 && totalRemainingShortage <= 0.0001) {
    nextStatus = "READY_FOR_DELIVERY";
  } else if (totalRemainingShortage > 0) {
    nextStatus = "WAITING_FOR_PURCHASE";
  }

  if (nextStatus !== req.status) {
    await tx.materialRequest.update({
      where: { id: requestId },
      data: { status: nextStatus },
    });
  }

  return nextStatus;
}

/**
 * Returns true if the purchase is explicitly delegated to a custom buyer and
 * the given user is that assigned buyer.
 */
export function isAssignedCustomBuyer(
  user: { id: string } | null | undefined,
  purchase: { customBuyerEnabled?: boolean | null; assignedBuyerId?: string | null } | null | undefined
): boolean {
  if (!user || !purchase) return false;
  return Boolean(
    purchase.customBuyerEnabled &&
      purchase.assignedBuyerId &&
      purchase.assignedBuyerId === user.id
  );
}

/**
 * Returns true if the user is allowed to perform buyer actions (register purchase
 * batches, upload invoices, update status, resubmit rejected batches) on this purchase.
 * - ADMIN / SITE_SUPERVISOR: always allowed.
 * - Custom-assigned purchase: ONLY assignedBuyerId is allowed (default PROCUREMENT is blocked!).
 * - Default purchase: PROCUREMENT role is allowed.
 */
export function canUserActAsBuyer(
  user: { id: string; role: string } | null | undefined,
  purchase: { customBuyerEnabled?: boolean | null; assignedBuyerId?: string | null } | null | undefined
): boolean {
  if (!user || !purchase) return false;
  if (user.role === "ADMIN" || user.role === "SITE_SUPERVISOR") return true;
  if (purchase.customBuyerEnabled && purchase.assignedBuyerId) {
    return purchase.assignedBuyerId === user.id;
  }
  return user.role === "PROCUREMENT";
}

/**
 * Strips financial fields (amounts, supplier names, invoice numbers & photos)
 * from purchase batches for roles that are not allowed to see financials.
 * Exception: a user explicitly assigned as custom buyer on this purchase can
 * see its financial details so they can complete the purchase & upload invoices.
 */
export function sanitizePurchaseForRole<T extends Record<string, unknown>>(
  purchase: T | null | undefined,
  role: string,
  userId?: string
): T | null {
  if (!purchase) return null;
  if (canSeeFinancials(role)) return purchase;
  if (
    userId &&
    Boolean(purchase.customBuyerEnabled) &&
    purchase.assignedBuyerId === userId
  ) {
    return purchase;
  }

  const clone = { ...purchase } as Record<string, unknown>;
  if (Array.isArray(clone.batches)) {
    clone.batches = clone.batches.map((b: Record<string, unknown>) => ({
      ...b,
      supplierName: null,
      invoiceNumber: null,
      totalAmount: null,
      invoiceImageUrl: null,
      financeStatus: null,
      financeNote: null,
      financeReviewedBy: null,
      financeReviewedById: null,
      financeReviewedJalali: null,
      items: Array.isArray(b.items)
        ? b.items.map((bi: Record<string, unknown>) => ({
            ...bi,
            unitPrice: null,
          }))
        : b.items,
    }));
  }
  return clone as T;
}

/**
 * Privacy check: verifies whether the user is allowed to view a specific MaterialRequest.
 */
export function canUserViewRequest(
  user: { id: string; role: string; departmentId: string | null },
  request: { requesterId: string; departmentId: string; status: string }
): boolean {
  if (
    user.role === "ADMIN" ||
    user.role === "SITE_SUPERVISOR" ||
    user.role === "SUPPORT_SUPERVISOR"
  ) {
    return true;
  }
  if (user.role === "REQUESTER") {
    return request.requesterId === user.id;
  }
  if (user.role === "UNIT_SUPERVISOR") {
    return Boolean(user.departmentId && request.departmentId === user.departmentId);
  }
  if (user.role === "WAREHOUSE_SUPERVISOR") {
    // Warehouse sees requests once approved by site supervisor (or already past that stage)
    return ![
      "PENDING_UNIT_SUPERVISOR",
      "PENDING_SUPPORT_SUPERVISOR",
      "PENDING_SITE_SUPERVISOR",
      "REJECTED",
    ].includes(request.status);
  }
  // Procurement only sees PurchaseRequests, not raw MaterialRequests
  return false;
}
