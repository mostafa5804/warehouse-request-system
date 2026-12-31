import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isBeforeSiteApproval, isSuperEditor } from "@/lib/constants";
import { toJalaliDateTime } from "@/lib/jalali";
import {
  canUserViewRequest,
  recalculateMaterialRequestStatus,
  sanitizePurchaseForRole,
} from "@/lib/workflow";
import { sendNotifications } from "@/lib/notifications";

function canModifyMaterialRequest(
  user: { id: string; role: string; departmentId: string | null },
  request: { requesterId: string; departmentId: string; status: string }
): boolean {
  if (isSuperEditor(user.role)) return true;
  if (!isBeforeSiteApproval(request.status)) return false;
  if (user.role === "REQUESTER" && request.requesterId === user.id) return true;
  if (
    user.role === "UNIT_SUPERVISOR" &&
    request.status === "PENDING_UNIT_SUPERVISOR" &&
    Boolean(user.departmentId && user.departmentId === request.departmentId)
  ) {
    return true;
  }
  if (
    user.role === "SUPPORT_SUPERVISOR" &&
    request.status === "PENDING_SUPPORT_SUPERVISOR"
  ) {
    return true;
  }
  return false;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;

  const request = await prisma.materialRequest.findUnique({
    where: { id },
    include: {
      department: true,
      requester: { select: { id: true, fullName: true, username: true, phone: true } },
      assignedBuyer: { select: { id: true, fullName: true, role: true } },
      assignedBuyerBy: { select: { id: true, fullName: true } },
      items: {
        orderBy: { rowNumber: "asc" },
        include: {
          purchaseAllocations: true,
        },
      },
      approvals: {
        orderBy: { createdAt: "asc" },
      },
      deliveries: {
        orderBy: { createdAt: "desc" },
        include: {
          deliveredBy: { select: { id: true, fullName: true } },
          confirmedBy: { select: { id: true, fullName: true } },
          items: {
            include: {
              materialRequestItem: {
                select: { id: true, rowNumber: true, description: true, unit: true },
              },
            },
          },
        },
      },
      purchaseRequest: {
        include: {
          items: { orderBy: { rowNumber: "asc" } },
          batches: {
            orderBy: { createdAt: "desc" },
            include: {
              createdBy: { select: { id: true, fullName: true } },
              confirmedBy: { select: { id: true, fullName: true } },
              items: true,
            },
          },
        },
      },
      auditLogs: {
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, fullName: true, role: true } },
        },
      },
    },
  });

  if (!request) {
    return NextResponse.json({ error: "درخواست یافت نشد" }, { status: 404 });
  }

  if (!canUserViewRequest(user, request)) {
    return NextResponse.json(
      { error: "شما مجوز مشاهده این درخواست را ندارید" },
      { status: 403 }
    );
  }

  const [settings, exitPermits] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { id: "default" } }),
    prisma.exitPermit.findMany({
      where: { materialRequestId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        permitNumber: true,
        jalaliDate: true,
        status: true,
        receiverName: true,
        driverOrCarrier: true,
        vehicleType: true,
        plateNumber: true,
        destinationCompany: true,
        securityJalaliDateTime: true,
        items: {
          orderBy: { rowNumber: "asc" },
          select: { id: true, description: true, quantity: true, unit: true },
        },
      },
    }),
  ]);

  const sanitized = {
    ...request,
    canModify: canModifyMaterialRequest(user, request),
    canArchive: isSuperEditor(user.role),
    canAssignBuyer: ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR"].includes(
      user.role
    ),
    purchaseRequest: sanitizePurchaseForRole(
      request.purchaseRequest as unknown as Record<string, unknown> | null,
      user.role,
      user.id
    ),
    exitPermits,
  };

  return NextResponse.json({
    request: sanitized,
    exitPermits,
    settings: settings
      ? {
          companyName: settings.companyName,
          projectName: settings.projectName,
          warehouseFormCode: settings.warehouseFormCode,
          purchaseFormCode: settings.purchaseFormCode,
          logoUrl: settings.logoUrl,
          publicBaseUrl: settings.publicBaseUrl,
          enableUnitSupervisor: settings.enableUnitSupervisor,
          enableSupportSupervisor: settings.enableSupportSupervisor,
        }
      : null,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.materialRequest.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { rowNumber: "asc" },
        include: {
          _count: { select: { purchaseAllocations: true, deliveryItems: true } },
        },
      },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "درخواست یافت نشد" }, { status: 404 });
  }

  const body = await req.json();

  // Custom Buyer Assignment (ADMIN, SITE_SUPERVISOR, WAREHOUSE_SUPERVISOR)
  if (body.action === "ASSIGN_BUYER") {
    if (
      !["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR"].includes(user.role)
    ) {
      return NextResponse.json(
        { error: "فقط مدیر سیستم، سرپرست کارگاه و سرپرست انبار مجاز به ارجاع خرید هستند" },
        { status: 403 }
      );
    }

    const enabled = Boolean(body.customBuyerEnabled);
    const targetUserId =
      enabled && typeof body.assignedBuyerId === "string"
        ? body.assignedBuyerId.trim()
        : null;
    const note =
      typeof body.assignedBuyerNote === "string"
        ? body.assignedBuyerNote.trim().slice(0, 500) || null
        : null;

    let targetUser: { id: string; fullName: string } | null = null;
    if (enabled) {
      if (!targetUserId) {
        return NextResponse.json(
          { error: "لطفاً شخص مقصد جهت ارجاع خرید را انتخاب کنید" },
          { status: 400 }
        );
      }
      targetUser = await prisma.user.findFirst({
        where: { id: targetUserId, isActive: true },
        select: { id: true, fullName: true },
      });
      if (!targetUser) {
        return NextResponse.json(
          { error: "کاربر انتخاب‌شده یافت نشد یا غیرفعال است" },
          { status: 400 }
        );
      }
    }

    const now = new Date();
    const jalaliNow = toJalaliDateTime();

    const updated = await prisma.$transaction(async (tx) => {
      const mr = await tx.materialRequest.update({
        where: { id },
        data: {
          customBuyerEnabled: enabled,
          assignedBuyerId: enabled ? targetUser!.id : null,
          assignedBuyerById: user.id,
          assignedBuyerAt: now,
          assignedBuyerNote: enabled ? note : null,
        },
        include: {
          assignedBuyer: { select: { id: true, fullName: true, role: true } },
          assignedBuyerBy: { select: { id: true, fullName: true } },
        },
      });

      const logDetails = enabled
        ? `ارجاع موردی خرید درخواست ${existing.requestNumber} به «${targetUser!.fullName}» توسط ${user.fullName}${note ? ` — یادداشت: ${note}` : ""}`
        : `لغو ارجاع موردی خرید درخواست ${existing.requestNumber} و بازگشت به مسئول خرید اصلی توسط ${user.fullName}`;

      if (existing.purchaseRequestId) {
        const linkedPr = await tx.purchaseRequest.update({
          where: { id: existing.purchaseRequestId },
          data: {
            customBuyerEnabled: enabled,
            assignedBuyerId: enabled ? targetUser!.id : null,
            assignedBuyerById: user.id,
            assignedBuyerAt: now,
            assignedBuyerNote: enabled ? note : null,
          },
        });
        await tx.auditLog.create({
          data: {
            entityType: "PURCHASE_REQUEST",
            entityId: linkedPr.purchaseNumber,
            materialRequestId: id,
            userId: user.id,
            action: enabled ? "ASSIGN_CUSTOM_BUYER" : "UNASSIGN_CUSTOM_BUYER",
            details: logDetails,
            jalaliDateTime: jalaliNow,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          entityType: "MATERIAL_REQUEST",
          entityId: existing.requestNumber,
          materialRequestId: id,
          userId: user.id,
          action: enabled ? "ASSIGN_CUSTOM_BUYER" : "UNASSIGN_CUSTOM_BUYER",
          details: logDetails,
          jalaliDateTime: jalaliNow,
        },
      });

      return mr;
    });

    if (enabled && targetUser && existing.purchaseRequestId) {
      await sendNotifications({
        userIds: [targetUser.id],
        excludeUserId: user.id,
        title: `ارجاع خرید درخواست ${existing.requestNumber} به شما`,
        message: `${user.fullName} خرید مربوط به درخواست ${existing.requestNumber} را به شما ارجاع داد.${note ? ` یادداشت: ${note}` : ""}`,
        link: `/purchases/${existing.purchaseRequestId}`,
      });
    }

    return NextResponse.json({ request: updated });
  }

  // Archive / Unarchive (only Admin & Site Supervisor)
  if (typeof body.isArchived === "boolean") {
    if (!isSuperEditor(user.role)) {
      return NextResponse.json(
        { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به آرشیو کردن است" },
        { status: 403 }
      );
    }
    const updated = await prisma.materialRequest.update({
      where: { id },
      data: { isArchived: body.isArchived },
    });
    await prisma.auditLog.create({
      data: {
        entityType: "MATERIAL_REQUEST",
        entityId: existing.requestNumber,
        materialRequestId: id,
        userId: user.id,
        action: body.isArchived ? "ARCHIVE_REQUEST" : "UNARCHIVE_REQUEST",
        details: `${body.isArchived ? "انتقال به آرشیو" : "خروج از آرشیو"} توسط ${user.fullName}`,
        jalaliDateTime: toJalaliDateTime(),
      },
    });
    return NextResponse.json({ request: updated });
  }

  // Close request with currently delivered quantities (only Admin & Site Supervisor)
  if (body.closeWithDeliveredQty === true) {
    if (!isSuperEditor(user.role)) {
      return NextResponse.json(
        { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به تعدیل و مختومه کردن پرونده هستند" },
        { status: 403 }
      );
    }

    const nonClosableStatuses = [
      "PENDING_UNIT_SUPERVISOR",
      "PENDING_SUPPORT_SUPERVISOR",
      "PENDING_SITE_SUPERVISOR",
      "PENDING_WAREHOUSE_REVIEW",
      "REJECTED",
    ];
    if (nonClosableStatuses.includes(existing.status)) {
      return NextResponse.json(
        {
          error:
            "امکان تعدیل و مختومه کردن درخواست قبل از بررسی انبار یا برای درخواست ردشده وجود ندارد",
        },
        { status: 400 }
      );
    }

    const jalaliDateTime = toJalaliDateTime();
    const closeResult = await prisma.$transaction(async (tx) => {
      const pendingDeliveriesCount = await tx.deliveryRecord.count({
        where: { materialRequestId: id, status: "PENDING_CONFIRMATION" },
      });
      if (pendingDeliveriesCount > 0) {
        return {
          error:
            "حواله تحویل در انتظار تایید برای این درخواست وجود دارد. ابتدا حواله‌های باز را تعیین تکلیف کنید.",
          status: 400,
        } as const;
      }

      const freshReq = await tx.materialRequest.findUnique({
        where: { id },
        include: {
          items: {
            orderBy: { rowNumber: "asc" },
            include: {
              purchaseAllocations: {
                include: {
                  purchaseRequestItem: {
                    include: {
                      purchaseRequest: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!freshReq || nonClosableStatuses.includes(freshReq.status)) {
        return {
          error: "درخواست در وضعیت قابل مختومه‌کردن قرار ندارد",
          status: 400,
        } as const;
      }

      const touchedPurchaseIds = new Set<string>();
      const touchedPurchaseItemIds = new Set<string>();
      const requestItemIds = freshReq.items.map((it) => it.id);

      if (freshReq.purchaseRequestId) {
        touchedPurchaseIds.add(freshReq.purchaseRequestId);
      }

      for (const item of freshReq.items) {
        const finalQty = Math.max(0, Number(item.deliveredQty.toFixed(4)));
        const nextAvailable = Math.max(
          0,
          Number((finalQty - item.receivedFromPurchaseQty).toFixed(4))
        );
        await tx.materialRequestItem.update({
          where: { id: item.id },
          data: {
            approvedQty: finalQty,
            availableQty: nextAvailable,
            shortageQty: 0,
          },
        });

        for (const alloc of item.purchaseAllocations) {
          const pi = alloc.purchaseRequestItem;
          const pr = pi.purchaseRequest;
          touchedPurchaseIds.add(pr.id);
          touchedPurchaseItemIds.add(pi.id);

          if (pr.isConsolidated) {
            const nextAllocQty = Number(Math.max(0, alloc.receivedQty).toFixed(4));
            if (nextAllocQty <= 0.0001) {
              await tx.purchaseItemAllocation.delete({ where: { id: alloc.id } });
            } else if (Math.abs(nextAllocQty - alloc.allocatedQty) > 0.0001) {
              await tx.purchaseItemAllocation.update({
                where: { id: alloc.id },
                data: { allocatedQty: nextAllocQty },
              });
            }
          } else {
            const minPurchased = Number(
              Math.max(pi.purchasedQty, pi.receivedByWarehouseQty, alloc.receivedQty).toFixed(4)
            );
            if (minPurchased <= 0.0001) {
              await tx.purchaseItemAllocation.delete({ where: { id: alloc.id } });
            } else if (Math.abs(minPurchased - alloc.allocatedQty) > 0.0001) {
              await tx.purchaseItemAllocation.update({
                where: { id: alloc.id },
                data: { allocatedQty: minPurchased },
              });
            }
          }
        }
      }

      // Also include any PurchaseRequestItem linked directly by materialRequestItemId
      if (requestItemIds.length > 0) {
        const directPItems = await tx.purchaseRequestItem.findMany({
          where: { materialRequestItemId: { in: requestItemIds } },
          select: { id: true, purchaseRequestId: true },
        });
        for (const dpi of directPItems) {
          touchedPurchaseIds.add(dpi.purchaseRequestId);
          touchedPurchaseItemIds.add(dpi.id);
        }
      }

      // Recompute or remove touched PurchaseRequestItems
      for (const piId of touchedPurchaseItemIds) {
        const pi = await tx.purchaseRequestItem.findUnique({
          where: { id: piId },
          include: { allocations: true },
        });
        if (!pi) continue;

        const sumAlloc = Number(
          pi.allocations.reduce((sum, a) => sum + a.allocatedQty, 0).toFixed(4)
        );
        const minFloor = Number(
          Math.max(pi.purchasedQty, pi.receivedByWarehouseQty).toFixed(4)
        );

        if (sumAlloc <= 0.0001 && minFloor <= 0.0001) {
          await tx.purchaseRequestItem.delete({ where: { id: pi.id } });
        } else {
          const nextRequiredQty = Number(Math.max(minFloor, sumAlloc).toFixed(4));
          if (Math.abs(nextRequiredQty - pi.requiredQty) > 0.0001) {
            await tx.purchaseRequestItem.update({
              where: { id: pi.id },
              data: { requiredQty: nextRequiredQty },
            });
          }
        }
      }

      // Clean up or update status of affected PurchaseRequests
      for (const prId of touchedPurchaseIds) {
        const pr = await tx.purchaseRequest.findUnique({
          where: { id: prId },
          include: {
            items: true,
            batches: { select: { status: true, financeStatus: true } },
          },
        });
        if (!pr) continue;

        if (pr.items.length === 0) {
          if (!pr.isConsolidated && pr.batches.length === 0) {
            await tx.materialRequest.updateMany({
              where: { purchaseRequestId: pr.id },
              data: { purchaseRequestId: null },
            });
            await tx.purchaseRequest.delete({ where: { id: pr.id } });
          } else if (!["COMPLETED", "REJECTED"].includes(pr.status)) {
            await tx.purchaseRequest.update({
              where: { id: pr.id },
              data: { status: pr.batches.length > 0 ? "COMPLETED" : "REJECTED" },
            });
          }
        } else if (["OPEN", "IN_PROGRESS", "PARTIALLY_DELIVERED"].includes(pr.status)) {
          const allReceived = pr.items.every(
            (pi) => pi.receivedByWarehouseQty >= pi.requiredQty - 0.0001
          );
          if (allReceived && pr.batches.length > 0) {
            const hasPendingWarehouse = pr.batches.some(
              (b) => b.status === "PENDING_WAREHOUSE_RECEIPT"
            );
            if (!hasPendingWarehouse) {
              const allFinanceApproved = pr.batches.every(
                (b) => b.financeStatus === "APPROVED"
              );
              await tx.purchaseRequest.update({
                where: { id: pr.id },
                data: { status: allFinanceApproved ? "COMPLETED" : "DELIVERED_TO_WAREHOUSE" },
              });
            }
          }
        }
      }

      await tx.materialRequest.update({
        where: { id },
        data: { status: "COMPLETED" },
      });
      await tx.auditLog.create({
        data: {
          entityType: "MATERIAL_REQUEST",
          entityId: existing.requestNumber,
          materialRequestId: id,
          userId: user.id,
          action: "CLOSE_WITH_DELIVERED_QTY",
          details: `تعدیل مقدار نهایی به مقدار تحویل‌شده فعلی و مختومه کردن پرونده توسط ${user.fullName}`,
          jalaliDateTime,
        },
      });
      const updated = await tx.materialRequest.findUnique({
        where: { id },
        include: { items: { orderBy: { rowNumber: "asc" } } },
      });
      return { request: updated } as const;
    });

    if ("error" in closeResult) {
      return NextResponse.json(
        { error: closeResult.error },
        { status: closeResult.status }
      );
    }

    return NextResponse.json({ request: closeResult.request });
  }

  if (!canModifyMaterialRequest(user, existing)) {
    return NextResponse.json(
      {
        error:
          "پس از تایید سرپرست کارگاه، فقط مدیر سیستم یا سرپرست کارگاه مجاز به ویرایش درخواست هستند",
      },
      { status: 403 }
    );
  }

  if (body.items !== undefined) {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "حداقل یک قلم کالا باید در درخواست وجود داشته باشد" },
        { status: 400 }
      );
    }
    const existingItemIdSet = new Set(existing.items.map((x) => x.id));
    for (const rawItem of body.items) {
      const desc =
        typeof rawItem?.description === "string" ? rawItem.description.trim() : "";
      if (!desc) {
        return NextResponse.json(
          { error: "شرح کالا برای تمامی ردیف‌ها الزامی است" },
          { status: 400 }
        );
      }
      const reqQty = Number(rawItem?.requestedQty);
      if (!Number.isFinite(reqQty) || reqQty <= 0) {
        return NextResponse.json(
          { error: "مقدار درخواستی تمامی ردیف‌ها باید عدد مثبت و معتبر باشد" },
          { status: 400 }
        );
      }
      if (rawItem?.approvedQty !== undefined && rawItem?.approvedQty !== null) {
        const appQty = Number(rawItem.approvedQty);
        if (!Number.isFinite(appQty) || appQty < 0) {
          return NextResponse.json(
            { error: "مقدار تاییدشده باید عدد نامنفی و معتبر باشد" },
            { status: 400 }
          );
        }
      }
      if (
        rawItem?.id &&
        !String(rawItem.id).startsWith("new-") &&
        !existingItemIdSet.has(String(rawItem.id))
      ) {
        return NextResponse.json(
          { error: "شناسه قلم ارسال‌شده متعلق به این درخواست نیست" },
          { status: 400 }
        );
      }
    }
  }

  try {
    const jalaliDateTime = toJalaliDateTime();
    const updated = await prisma.$transaction(async (tx) => {
      const headerData: Record<string, unknown> = {};
      if (typeof body.receiverName === "string")
        headerData.receiverName = body.receiverName.trim() || null;
      if (
        typeof body.priority === "string" &&
        ["NORMAL", "URGENT", "CRITICAL"].includes(body.priority)
      ) {
        headerData.priority = body.priority;
      }
      if (typeof body.notes === "string") headerData.notes = body.notes.trim() || null;

      await tx.materialRequest.update({
        where: { id },
        data: headerData,
      });

      if (Array.isArray(body.items) && body.items.length > 0) {
        const beforeSite = isBeforeSiteApproval(existing.status);
        const existingById = new Map(existing.items.map((x) => [x.id, x]));

        if (beforeSite && !existing.purchaseRequestId) {
          // Pre-approval edit: preserve notes & imageUrl on existing items
          const incomingIds = new Set(
            body.items
              .map((it: { id?: string }) => it.id)
              .filter(
                (itemId: string | undefined): itemId is string =>
                  Boolean(itemId && existingById.has(itemId))
              )
          );

          for (const oldItem of existing.items) {
            if (!incomingIds.has(oldItem.id)) {
              await tx.materialRequestItem.delete({ where: { id: oldItem.id } });
            }
          }

          let rowNum = 1;
          for (const it of body.items) {
            const desc = String(it.description).trim();
            const unit = String(it.unit || "عدد").trim() || "عدد";
            const reqQty = Number(Number(it.requestedQty).toFixed(4));
            const existingItem =
              it.id && !String(it.id).startsWith("new-")
                ? existingById.get(String(it.id))
                : undefined;

            if (existingItem) {
              await tx.materialRequestItem.update({
                where: { id: existingItem.id },
                data: {
                  rowNumber: rowNum++,
                  description: desc,
                  unit,
                  requestedQty: reqQty,
                  ...(it.notes !== undefined
                    ? { notes: it.notes ? String(it.notes).trim() : null }
                    : {}),
                  ...(it.imageUrl !== undefined
                    ? { imageUrl: it.imageUrl ? String(it.imageUrl) : null }
                    : {}),
                },
              });
            } else {
              await tx.materialRequestItem.create({
                data: {
                  requestId: id,
                  rowNumber: rowNum++,
                  description: desc,
                  unit,
                  requestedQty: reqQty,
                  notes: it.notes ? String(it.notes).trim() : null,
                  imageUrl: it.imageUrl ? String(it.imageUrl) : null,
                },
              });
            }
          }
        } else {
          // Post-approval edit by Admin / Site Supervisor: update, add, and safely remove items
          const incomingIds = new Set(
            body.items
              .map((it: { id?: string }) => it.id)
              .filter(
                (itemId: string | undefined): itemId is string =>
                  Boolean(itemId && existingById.has(itemId))
              )
          );

          // Safely delete removed items that have no deliveries or purchase links
          for (const oldItem of existing.items) {
            if (!incomingIds.has(oldItem.id)) {
              if (
                oldItem.deliveredQty === 0 &&
                oldItem._count.deliveryItems === 0 &&
                oldItem._count.purchaseAllocations === 0
              ) {
                await tx.materialRequestItem.delete({ where: { id: oldItem.id } });
              }
            }
          }

          const isPostWarehouse =
            !isBeforeSiteApproval(existing.status) &&
            existing.status !== "PENDING_WAREHOUSE_REVIEW" &&
            existing.status !== "REJECTED";

          let rowNum = 1;
          for (const it of body.items) {
            const desc = String(it.description).trim();
            const unit = String(it.unit || "عدد").trim() || "عدد";
            const reqQty = Number(Number(it.requestedQty).toFixed(4));
            const existingItem =
              it.id && !String(it.id).startsWith("new-")
                ? existingById.get(String(it.id))
                : undefined;

            if (!existingItem) {
              const newApproved =
                it.approvedQty !== undefined && it.approvedQty !== null
                  ? Number(Math.max(0, Number(it.approvedQty)).toFixed(4))
                  : reqQty;
              await tx.materialRequestItem.create({
                data: {
                  requestId: id,
                  rowNumber: rowNum++,
                  description: desc,
                  unit,
                  requestedQty: reqQty,
                  approvedQty: newApproved,
                  availableQty: 0,
                  shortageQty: isPostWarehouse ? newApproved : 0,
                  notes: it.notes ? String(it.notes).trim() : null,
                  imageUrl: it.imageUrl ? String(it.imageUrl) : null,
                },
              });
            } else {
              const nextApproved =
                it.approvedQty !== undefined && it.approvedQty !== null
                  ? Number(
                      Math.max(
                        existingItem.deliveredQty,
                        Math.max(0, Number(it.approvedQty))
                      ).toFixed(4)
                    )
                  : undefined;

              const itemUpdateData: Record<string, unknown> = {
                rowNumber: rowNum++,
                description: desc,
                unit,
                requestedQty: reqQty,
                ...(it.notes !== undefined
                  ? { notes: it.notes ? String(it.notes).trim() : null }
                  : {}),
                ...(it.imageUrl !== undefined
                  ? { imageUrl: it.imageUrl ? String(it.imageUrl) : null }
                  : {}),
              };

              if (nextApproved !== undefined) {
                itemUpdateData.approvedQty = nextApproved;
                if (isPostWarehouse) {
                  const nextAvail = Math.min(existingItem.availableQty, nextApproved);
                  const nextShortage = Math.max(
                    0,
                    Number((nextApproved - nextAvail).toFixed(4))
                  );
                  itemUpdateData.availableQty = nextAvail;
                  itemUpdateData.shortageQty = nextShortage;
                }
              }

              await tx.materialRequestItem.update({
                where: { id: existingItem.id },
                data: itemUpdateData,
              });
            }
          }
          await recalculateMaterialRequestStatus(tx, id);
        }
      }

      await tx.auditLog.create({
        data: {
          entityType: "MATERIAL_REQUEST",
          entityId: existing.requestNumber,
          materialRequestId: id,
          userId: user.id,
          action: "EDIT_REQUEST",
          details: `ویرایش اطلاعات/اقلام درخواست ${existing.requestNumber} توسط ${user.fullName}`,
          jalaliDateTime,
        },
      });

      return tx.materialRequest.findUnique({
        where: { id },
        include: { items: { orderBy: { rowNumber: "asc" } } },
      });
    });

    return NextResponse.json({ request: updated });
  } catch (err) {
    console.error("Edit request error:", err);
    return NextResponse.json({ error: "خطا در ویرایش درخواست" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.materialRequest.findUnique({ where: { id } });

  if (!existing) {
    return NextResponse.json({ error: "درخواست یافت نشد" }, { status: 404 });
  }

  if (!canModifyMaterialRequest(user, existing)) {
    return NextResponse.json(
      {
        error:
          "پس از تایید سرپرست کارگاه، فقط مدیر سیستم یا سرپرست کارگاه مجاز به حذف درخواست هستند",
      },
      { status: 403 }
    );
  }

  await prisma.$transaction(async (tx) => {
    // If this was the sole source of a non-consolidated purchase request, remove that purchase request too
    if (existing.purchaseRequestId) {
      const siblingCount = await tx.materialRequest.count({
        where: { purchaseRequestId: existing.purchaseRequestId },
      });
      if (siblingCount <= 1) {
        await tx.purchaseRequest.deleteMany({
          where: { id: existing.purchaseRequestId },
        });
      }
    }
    await tx.materialRequest.delete({ where: { id } });
  });

  return NextResponse.json({ ok: true });
}
