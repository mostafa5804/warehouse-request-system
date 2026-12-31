import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canSeeFinancials, isSuperEditor } from "@/lib/constants";
import {
  canUserActAsBuyer,
  isAssignedCustomBuyer,
  recalculateMaterialRequestStatus,
  sanitizePurchaseForRole,
} from "@/lib/workflow";
import { toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

function canModifyPurchaseRequest(
  user: { id: string; role: string },
  purchase: { status: string; createdById: string | null }
): boolean {
  if (isSuperEditor(user.role)) return true;
  if (
    user.role === "WAREHOUSE_SUPERVISOR" &&
    purchase.status === "PENDING_SITE_APPROVAL"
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

  const purchase = await prisma.purchaseRequest.findUnique({
    where: { id },
    include: {
      department: true,
      requester: { select: { id: true, fullName: true } },
      assignedBuyer: { select: { id: true, fullName: true, role: true } },
      assignedBuyerBy: { select: { id: true, fullName: true } },
      materialRequests: {
        select: {
          id: true,
          requestNumber: true,
          jalaliDate: true,
          receiverName: true,
          status: true,
          department: { select: { name: true } },
        },
      },
      items: {
        orderBy: { rowNumber: "asc" },
        include: {
          allocations: true,
        },
      },
      approvals: { orderBy: { createdAt: "asc" } },
      batches: {
        orderBy: { createdAt: "desc" },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          confirmedBy: { select: { id: true, fullName: true } },
          financeReviewedBy: { select: { id: true, fullName: true } },
          items: {
            include: {
              purchaseRequestItem: {
                select: { id: true, rowNumber: true, description: true, unit: true },
              },
            },
          },
        },
      },
    },
  });

  if (!purchase) {
    return NextResponse.json({ error: "درخواست خرید یافت نشد" }, { status: 404 });
  }

  const assignedToMe = isAssignedCustomBuyer(user, purchase);
  const isPrivilegedViewer = [
    "ADMIN",
    "SITE_SUPERVISOR",
    "WAREHOUSE_SUPERVISOR",
    "PROCUREMENT",
    "FINANCE",
  ].includes(user.role);

  // Unrelated users cannot access purchases not assigned to them
  if (!isPrivilegedViewer && !assignedToMe) {
    return NextResponse.json(
      { error: "شما مجوز مشاهده این درخواست خرید را ندارید" },
      { status: 403 }
    );
  }

  // Default PROCUREMENT buyer is blocked when purchase is delegated to another user
  if (
    user.role === "PROCUREMENT" &&
    purchase.customBuyerEnabled &&
    purchase.assignedBuyerId &&
    purchase.assignedBuyerId !== user.id
  ) {
    return NextResponse.json(
      { error: "این برگه خرید به شخص دیگری ارجاع داده شده و در صف کار شما نیست" },
      { status: 403 }
    );
  }

  if (purchase.isArchived && !isSuperEditor(user.role)) {
    return NextResponse.json(
      { error: "این درخواست خرید آرشیو شده است" },
      { status: 403 }
    );
  }

  if (
    user.role === "PROCUREMENT" &&
    !assignedToMe &&
    ["PENDING_SITE_APPROVAL", "REJECTED"].includes(purchase.status)
  ) {
    return NextResponse.json(
      { error: "این درخواست خرید هنوز توسط سرپرست کارگاه تایید نشده است" },
      { status: 403 }
    );
  }

  if (
    user.role === "FINANCE" &&
    purchase.batches.length === 0 &&
    !["PARTIALLY_DELIVERED", "DELIVERED_TO_WAREHOUSE", "COMPLETED"].includes(
      purchase.status
    )
  ) {
    return NextResponse.json(
      { error: "امور مالی فقط به درخواست‌های خرید نهایی/دارای فاکتور دسترسی دارد" },
      { status: 403 }
    );
  }

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const auditLogs = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entityId: purchase.id },
        { entityId: purchase.purchaseNumber },
      ],
    },
    include: {
      user: { select: { id: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const sanitized = sanitizePurchaseForRole(
    purchase as unknown as Record<string, unknown>,
    user.role,
    user.id
  ) as Record<string, unknown>;

  return NextResponse.json({
    purchase: {
      ...sanitized,
      auditLogs,
      canModify: canModifyPurchaseRequest(user, purchase),
      canArchive: isSuperEditor(user.role),
      canSiteReview:
        purchase.status === "PENDING_SITE_APPROVAL" && isSuperEditor(user.role),
      canActAsBuyer: canUserActAsBuyer(user, purchase),
      canAssignBuyer: ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR"].includes(
        user.role
      ),
      canSeeFinancials: canSeeFinancials(user.role) || assignedToMe,
    },
    settings: settings
      ? {
          companyName: settings.companyName,
          projectName: settings.projectName,
          warehouseFormCode: settings.warehouseFormCode,
          purchaseFormCode: settings.purchaseFormCode,
          logoUrl: settings.logoUrl,
          publicBaseUrl: settings.publicBaseUrl,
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
  const body = await req.json().catch(() => ({}));

  const purchase = await prisma.purchaseRequest.findUnique({
    where: { id },
    include: {
      items: {
        include: {
          allocations: {
            include: {
              materialRequestItem: true,
            },
          },
        },
      },
      materialRequests: { select: { id: true } },
    },
  });
  if (!purchase) {
    return NextResponse.json({ error: "درخواست خرید یافت نشد" }, { status: 404 });
  }

  const jalaliDateTime = toJalaliDateTime();

  // 1. Archive / Unarchive (Admin & Site Supervisor)
  if (typeof body.isArchived === "boolean") {
    if (!isSuperEditor(user.role)) {
      return NextResponse.json({ error: "عدم دسترسی به آرشیو" }, { status: 403 });
    }
    const updated = await prisma.purchaseRequest.update({
      where: { id },
      data: { isArchived: body.isArchived },
    });
    return NextResponse.json({ purchase: updated });
  }

  if (purchase.isArchived && !isSuperEditor(user.role)) {
    return NextResponse.json(
      { error: "این درخواست خرید آرشیو شده و قابل ویرایش نیست" },
      { status: 403 }
    );
  }

  // 2. Site Supervisor Approval / Rejection / Quantity Edit BEFORE sending to Buyer
  if (body.action === "SITE_REVIEW") {
    if (!isSuperEditor(user.role)) {
      return NextResponse.json(
        { error: "فقط سرپرست کارگاه یا مدیر سیستم مجاز به تایید برگه خرید است" },
        { status: 403 }
      );
    }
    if (purchase.status !== "PENDING_SITE_APPROVAL") {
      return NextResponse.json(
        { error: "این درخواست خرید قبلاً بررسی شده است" },
        { status: 400 }
      );
    }

    const decision: "APPROVE" | "REJECT" =
      body.decision === "REJECT" ? "REJECT" : "APPROVE";
    const adjMap = new Map<string, number>(
      Array.isArray(body.itemAdjustments)
        ? body.itemAdjustments.map((a: { itemId: string; requiredQty: number }) => [
            a.itemId,
            Math.max(0, Number(a.requiredQty)),
          ])
        : []
    );

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const changeNotes: string[] = [];

        if (decision === "APPROVE") {
          let sumQty = 0;
          for (const item of purchase.items) {
            const rawNewQty = adjMap.has(item.id) ? adjMap.get(item.id)! : item.requiredQty;
            const newQty = Number.isFinite(rawNewQty) ? Number(rawNewQty.toFixed(4)) : item.requiredQty;
            sumQty += newQty;
            if (newQty !== item.requiredQty) {
              changeNotes.push(
                `ردیف ${item.rowNumber} (${item.description}): تغییر مقدار خرید از ${item.requiredQty} به ${newQty} ${item.unit}`
              );
              await tx.purchaseRequestItem.update({
                where: { id: item.id },
                data: { requiredQty: newQty },
              });

              if (item.allocations.length > 0) {
                const totalOldAlloc = item.allocations.reduce((s, a) => s + a.allocatedQty, 0);
                let assignedSoFar = 0;
                for (let idx = 0; idx < item.allocations.length; idx++) {
                  const alloc = item.allocations[idx];
                  const isLast = idx === item.allocations.length - 1;
                  const nextAlloc = isLast
                    ? Math.max(alloc.receivedQty, Number((newQty - assignedSoFar).toFixed(4)))
                    : totalOldAlloc > 0
                    ? Math.max(
                        alloc.receivedQty,
                        Number(((alloc.allocatedQty / totalOldAlloc) * newQty).toFixed(4))
                      )
                    : Math.max(alloc.receivedQty, 0);
                  assignedSoFar = Number((assignedSoFar + nextAlloc).toFixed(4));

                  const allocDiff = Number((alloc.allocatedQty - nextAlloc).toFixed(4));
                  await tx.purchaseItemAllocation.update({
                    where: { id: alloc.id },
                    data: { allocatedQty: nextAlloc },
                  });

                  if (Math.abs(allocDiff) > 0.0001 && alloc.materialRequestItem) {
                    const mri = alloc.materialRequestItem;
                    const nextShortage = Math.max(
                      mri.receivedFromPurchaseQty,
                      Number((mri.shortageQty - allocDiff).toFixed(4))
                    );
                    const nextApproved = Math.max(
                      mri.deliveredQty,
                      mri.availableQty + nextShortage,
                      Number(((mri.approvedQty ?? mri.requestedQty) - allocDiff).toFixed(4))
                    );
                    await tx.materialRequestItem.update({
                      where: { id: mri.id },
                      data: {
                        shortageQty: nextShortage,
                        approvedQty: nextApproved,
                      },
                    });
                  }
                }
              }
            }
          }
          if (sumQty <= 0) {
            throw new Error(
              "مجموع مقادیر تاییدشده خرید نمی‌تواند صفر باشد؛ در صورت مخالفت برگه خرید را رد کنید."
            );
          }
        } else {
          // REJECT: clear unpurchased shortage on linked MaterialRequestItems so requests are never stuck
          for (const item of purchase.items) {
            for (const alloc of item.allocations) {
              const mri = alloc.materialRequestItem;
              if (!mri) continue;
              const cancelledQty = Math.max(0, alloc.allocatedQty - alloc.receivedQty);
              const nextShortage = Math.max(
                mri.receivedFromPurchaseQty,
                Number((mri.shortageQty - cancelledQty).toFixed(4))
              );
              const nextApproved = Math.max(
                mri.deliveredQty,
                Number((mri.availableQty + nextShortage).toFixed(4))
              );
              const rejectNote = `برگه خرید ${purchase.purchaseNumber} توسط سرپرست کارگاه رد شد`;
              await tx.materialRequestItem.update({
                where: { id: mri.id },
                data: {
                  shortageQty: nextShortage,
                  approvedQty: nextApproved,
                  warehouseNotes: mri.warehouseNotes
                    ? `${mri.warehouseNotes} | ${rejectNote}`
                    : rejectNote,
                },
              });
            }
          }
        }

        const pr = await tx.purchaseRequest.update({
          where: { id },
          data: {
            status: decision === "APPROVE" ? "OPEN" : "REJECTED",
            rejectionReason:
              decision === "REJECT" ? body.comment || "رد شده توسط سرپرست کارگاه" : null,
          },
        });

        // Recalculate all linked MaterialRequests
        const linkedMrIds = new Set<string>();
        if (purchase.materialRequestId) linkedMrIds.add(purchase.materialRequestId);
        for (const mr of purchase.materialRequests) linkedMrIds.add(mr.id);
        for (const item of purchase.items) {
          for (const alloc of item.allocations) {
            if (alloc.materialRequestItem?.requestId) {
              linkedMrIds.add(alloc.materialRequestItem.requestId);
            }
          }
        }

        for (const mrId of linkedMrIds) {
          const nextMrStatus = await recalculateMaterialRequestStatus(tx, mrId);
          if (decision === "REJECT") {
            const mrCheck = await tx.materialRequest.findUnique({
              where: { id: mrId },
              include: { items: true },
            });
            if (mrCheck) {
              const totalDel = mrCheck.items.reduce((s, it) => s + it.deliveredQty, 0);
              const totalReady = mrCheck.items.reduce(
                (s, it) =>
                  s + Math.max(0, it.availableQty + it.receivedFromPurchaseQty - it.deliveredQty),
                0
              );
              if (totalDel <= 0.0001 && totalReady <= 0.0001 && nextMrStatus === "COMPLETED") {
                await tx.materialRequest.update({
                  where: { id: mrId },
                  data: {
                    status: "REJECTED",
                    rejectionReason:
                      body.comment ||
                      `برگه خرید ${purchase.purchaseNumber} توسط سرپرست کارگاه رد شد`,
                  },
                });
              }
            }
          }
        }

        await tx.approvalRecord.create({
          data: {
            purchaseRequestId: id,
            userId: user.id,
            role: "SITE_SUPERVISOR",
            signerName: user.fullName,
            action: decision === "APPROVE" ? "APPROVED" : "REJECTED",
            comment: body.comment || null,
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });

        await tx.auditLog.create({
          data: {
            entityType: "PURCHASE_REQUEST",
            entityId: purchase.purchaseNumber,
            materialRequestId: purchase.materialRequestId,
            userId: user.id,
            action: decision === "APPROVE" ? "APPROVE_PURCHASE" : "REJECT_PURCHASE",
            details:
              decision === "APPROVE"
                ? `تایید برگه خرید ${purchase.purchaseNumber} توسط ${user.fullName} و ارسال به کارتابل مسئول خرید${
                    changeNotes.length > 0 ? ` | اصلاحات: ${changeNotes.join(" ؛ ")}` : ""
                  }`
                : `رد برگه خرید ${purchase.purchaseNumber} توسط ${user.fullName}${
                    body.comment ? ` — علت: ${body.comment}` : ""
                  }`,
            jalaliDateTime,
          },
        });

        return pr;
      });

      if (decision === "APPROVE") {
        if (purchase.customBuyerEnabled && purchase.assignedBuyerId) {
          await sendNotifications({
            userIds: [purchase.assignedBuyerId],
            excludeUserId: user.id,
            title: `درخواست خرید ارجاع‌شده تایید شد (${purchase.purchaseNumber})`,
            message: `سرپرست کارگاه برگه خرید ${purchase.purchaseNumber} را تایید کرد و اکنون در بخش «خریدهای ارجاع‌شده به من» جهت اقدام فعال است.`,
            link: `/purchases/${id}`,
          });
        } else {
          await sendNotifications({
            roles: ["PROCUREMENT"],
            title: `درخواست خرید تاییدشده جدید (${purchase.purchaseNumber})`,
            message: `سرپرست کارگاه برگه خرید ${purchase.purchaseNumber} را تایید کرد و اکنون در کارتابل شما جهت خرید فعال است.`,
            link: `/purchases/${id}`,
          });
        }
      } else if (purchase.createdById) {
        await sendNotifications({
          userIds: [purchase.createdById],
          title: `رد برگه خرید ${purchase.purchaseNumber}`,
          message: `سرپرست کارگاه برگه خرید ${purchase.purchaseNumber} را رد کرد.`,
          link: `/purchases/${id}`,
        });
      }

      return NextResponse.json({ purchase: updated });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "خطا در بررسی برگه خرید";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // 3. Edit Purchase Request (Warehouse before Site Approval, or Admin/Site Supervisor at any stage)
  if (body.action === "EDIT") {
    if (!canModifyPurchaseRequest(user, purchase)) {
      return NextResponse.json(
        { error: "پس از تایید سرپرست کارگاه، امکان ویرایش برگه خرید برای انبار وجود ندارد" },
        { status: 403 }
      );
    }

    try {
      await prisma.$transaction(async (tx) => {
        if (typeof body.notes === "string") {
          await tx.purchaseRequest.update({
            where: { id },
            data: { notes: body.notes.trim() || null },
          });
        }

        const freshItems = await tx.purchaseRequestItem.findMany({
          where: { purchaseRequestId: id },
          include: {
            allocations: {
              include: {
                materialRequestItem: true,
              },
            },
          },
        });
        const freshMap = new Map(freshItems.map((fi) => [fi.id, fi]));

        if (Array.isArray(body.items)) {
          for (const it of body.items) {
            if (!it.id) continue;
            const existingItem = freshMap.get(it.id);
            if (!existingItem) continue;

            const parsedQty = Number(it.requiredQty);
            if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
              throw new Error(`مقدار موردنیاز برای «${existingItem.description}» نامعتبر است`);
            }
            const nextReqQty = Number(parsedQty.toFixed(4));
            if (nextReqQty < existingItem.purchasedQty - 0.0001) {
              throw new Error(
                `مقدار موردنیاز «${existingItem.description}» نمی‌تواند کمتر از مقدار خریداری‌شده (${existingItem.purchasedQty} ${existingItem.unit}) باشد`
              );
            }

            await tx.purchaseRequestItem.updateMany({
              where: { id: existingItem.id, purchaseRequestId: id },
              data: {
                ...(typeof it.description === "string" && it.description.trim()
                  ? { description: it.description.trim() }
                  : {}),
                ...(typeof it.unit === "string" && it.unit.trim()
                  ? { unit: it.unit.trim() }
                  : {}),
                requiredQty: nextReqQty,
                ...(it.notes !== undefined ? { notes: it.notes || null } : {}),
              },
            });

            if (
              Math.abs(nextReqQty - existingItem.requiredQty) > 0.0001 &&
              existingItem.allocations.length > 0
            ) {
              const totalOldAlloc = existingItem.allocations.reduce(
                (s, a) => s + a.allocatedQty,
                0
              );
              let assignedSoFar = 0;
              for (let idx = 0; idx < existingItem.allocations.length; idx++) {
                const alloc = existingItem.allocations[idx];
                const isLast = idx === existingItem.allocations.length - 1;
                const nextAlloc = isLast
                  ? Math.max(
                      alloc.receivedQty,
                      Number((nextReqQty - assignedSoFar).toFixed(4))
                    )
                  : totalOldAlloc > 0
                  ? Math.max(
                      alloc.receivedQty,
                      Number(((alloc.allocatedQty / totalOldAlloc) * nextReqQty).toFixed(4))
                    )
                  : Math.max(alloc.receivedQty, 0);
                assignedSoFar = Number((assignedSoFar + nextAlloc).toFixed(4));
                const allocDiff = Number((alloc.allocatedQty - nextAlloc).toFixed(4));

                await tx.purchaseItemAllocation.update({
                  where: { id: alloc.id },
                  data: { allocatedQty: nextAlloc },
                });

                if (Math.abs(allocDiff) > 0.0001 && alloc.materialRequestItem) {
                  const mri = alloc.materialRequestItem;
                  const nextShortage = Math.max(
                    mri.receivedFromPurchaseQty,
                    Number((mri.shortageQty - allocDiff).toFixed(4))
                  );
                  const nextApproved = Math.max(
                    mri.deliveredQty,
                    mri.availableQty + nextShortage,
                    Number(((mri.approvedQty ?? mri.requestedQty) - allocDiff).toFixed(4))
                  );
                  await tx.materialRequestItem.update({
                    where: { id: mri.id },
                    data: {
                      shortageQty: nextShortage,
                      approvedQty: nextApproved,
                    },
                  });
                }
              }
            }
          }
        }

        // Recalculate PurchaseRequest status when already past site approval
        if (!["PENDING_SITE_APPROVAL", "REJECTED"].includes(purchase.status)) {
          const updatedItems = await tx.purchaseRequestItem.findMany({
            where: { purchaseRequestId: id },
          });
          const allReceived = updatedItems.every(
            (i) => i.receivedByWarehouseQty >= i.requiredQty - 0.0001
          );
          const allPurchased = updatedItems.every(
            (i) => i.purchasedQty >= i.requiredQty - 0.0001
          );
          const anyPurchased = updatedItems.some((i) => i.purchasedQty > 0.0001);

          const nextPurchaseStatus = allReceived
            ? "COMPLETED"
            : allPurchased
            ? "DELIVERED_TO_WAREHOUSE"
            : anyPurchased
            ? "PARTIALLY_DELIVERED"
            : purchase.status === "IN_PROGRESS"
            ? "IN_PROGRESS"
            : "OPEN";

          if (nextPurchaseStatus !== purchase.status) {
            await tx.purchaseRequest.update({
              where: { id },
              data: { status: nextPurchaseStatus },
            });
          }
        }

        // Recalculate all linked MaterialRequests
        const linkedMrIds = new Set<string>();
        if (purchase.materialRequestId) linkedMrIds.add(purchase.materialRequestId);
        for (const mr of purchase.materialRequests) linkedMrIds.add(mr.id);
        for (const item of freshItems) {
          for (const alloc of item.allocations) {
            if (alloc.materialRequestItem?.requestId) {
              linkedMrIds.add(alloc.materialRequestItem.requestId);
            }
          }
        }
        for (const mrId of linkedMrIds) {
          await recalculateMaterialRequestStatus(tx, mrId);
        }

        await tx.auditLog.create({
          data: {
            entityType: "PURCHASE_REQUEST",
            entityId: purchase.purchaseNumber,
            materialRequestId: purchase.materialRequestId,
            userId: user.id,
            action: "EDIT_PURCHASE",
            details: `ویرایش برگه خرید ${purchase.purchaseNumber} توسط ${user.fullName}`,
            jalaliDateTime,
          },
        });
      });

      return NextResponse.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "خطا در ویرایش برگه خرید";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // 3.5. Custom Buyer Assignment (ADMIN, SITE_SUPERVISOR, WAREHOUSE_SUPERVISOR)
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
    const updated = await prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.update({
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

      if (purchase.materialRequestId) {
        await tx.materialRequest.updateMany({
          where: { id: purchase.materialRequestId },
          data: {
            customBuyerEnabled: enabled,
            assignedBuyerId: enabled ? targetUser!.id : null,
            assignedBuyerById: user.id,
            assignedBuyerAt: now,
            assignedBuyerNote: enabled ? note : null,
          },
        });
      }

      const logDetails = enabled
        ? `ارجاع خرید برگه ${purchase.purchaseNumber} به «${targetUser!.fullName}» توسط ${user.fullName}${note ? ` — یادداشت: ${note}` : ""}`
        : `لغو ارجاع موردی برگه ${purchase.purchaseNumber} و بازگشت به مسئول خرید اصلی توسط ${user.fullName}`;

      await tx.auditLog.create({
        data: {
          entityType: "PURCHASE_REQUEST",
          entityId: purchase.purchaseNumber,
          materialRequestId: purchase.materialRequestId,
          userId: user.id,
          action: enabled ? "ASSIGN_CUSTOM_BUYER" : "UNASSIGN_CUSTOM_BUYER",
          details: logDetails,
          jalaliDateTime,
        },
      });

      return pr;
    });

    if (enabled && targetUser) {
      await sendNotifications({
        userIds: [targetUser.id],
        excludeUserId: user.id,
        title: `ارجاع برگه خرید به شما (${purchase.purchaseNumber})`,
        message: `${user.fullName} خرید برگه ${purchase.purchaseNumber} را به شما ارجاع داد.${note ? ` یادداشت: ${note}` : ""}`,
        link: `/purchases/${id}`,
      });
    } else if (
      !enabled &&
      !["PENDING_SITE_APPROVAL", "REJECTED", "COMPLETED"].includes(purchase.status)
    ) {
      await sendNotifications({
        roles: ["PROCUREMENT"],
        excludeUserId: user.id,
        title: `بازگشت برگه خرید به صف خرید (${purchase.purchaseNumber})`,
        message: `برگه خرید ${purchase.purchaseNumber} توسط ${user.fullName} به مسئول خرید اصلی بازگردانده شد.`,
        link: `/purchases/${id}`,
      });
    }

    return NextResponse.json({ purchase: updated });
  }

  // 4. Buyer status update (OPEN -> IN_PROGRESS)
  if (!canUserActAsBuyer(user, purchase)) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  if (
    !isSuperEditor(user.role) &&
    ["PENDING_SITE_APPROVAL", "REJECTED", "COMPLETED"].includes(purchase.status)
  ) {
    return NextResponse.json(
      { error: "در این وضعیت امکان تغییر برگه خرید وجود ندارد" },
      { status: 403 }
    );
  }

  const nextStatus =
    body.status === "IN_PROGRESS" && purchase.status === "OPEN"
      ? "IN_PROGRESS"
      : purchase.status;
  const nextNotes =
    typeof body.notes === "string" ? body.notes.trim() || null : purchase.notes;

  const updated = await prisma.$transaction(async (tx) => {
    const pr = await tx.purchaseRequest.update({
      where: { id },
      data: {
        status: nextStatus,
        notes: nextNotes,
      },
    });

    if (nextStatus !== purchase.status || nextNotes !== purchase.notes) {
      await tx.auditLog.create({
        data: {
          entityType: "PURCHASE_REQUEST",
          entityId: purchase.purchaseNumber,
          materialRequestId: purchase.materialRequestId,
          userId: user.id,
          action: "EDIT_PURCHASE",
          details:
            nextStatus !== purchase.status
              ? `تغییر وضعیت برگه خرید ${purchase.purchaseNumber} به «در حال خرید» توسط ${user.fullName}`
              : `به‌روزرسانی توضیحات برگه خرید ${purchase.purchaseNumber} توسط ${user.fullName}`,
          jalaliDateTime,
        },
      });
    }

    return pr;
  });

  return NextResponse.json({
    purchase: sanitizePurchaseForRole(
      updated as unknown as Record<string, unknown>,
      user.role
    ),
  });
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
  const purchase = await prisma.purchaseRequest.findUnique({ where: { id } });
  if (!purchase) {
    return NextResponse.json({ error: "درخواست خرید یافت نشد" }, { status: 404 });
  }

  if (!canModifyPurchaseRequest(user, purchase)) {
    return NextResponse.json(
      {
        error:
          "پس از تایید سرپرست کارگاه، فقط مدیر سیستم یا سرپرست کارگاه مجاز به حذف برگه خرید هستند",
      },
      { status: 403 }
    );
  }

  const jalaliDateTime = toJalaliDateTime();

  await prisma.$transaction(async (tx) => {
    // Return linked MaterialRequests back to AWAITING_CONSOLIDATION so Warehouse can re-issue if needed
    await tx.materialRequest.updateMany({
      where: { purchaseRequestId: id },
      data: {
        purchaseRequestId: null,
        purchaseMode: "AWAITING_CONSOLIDATION",
      },
    });
    await tx.advanceRequest.updateMany({
      where: { purchaseRequestId: id },
      data: { purchaseRequestId: null },
    });
    await tx.noInvoicePurchase.updateMany({
      where: { purchaseRequestId: id },
      data: { purchaseRequestId: null },
    });
    await tx.dailyWageForm.updateMany({
      where: { purchaseRequestId: id },
      data: { purchaseRequestId: null },
    });
    await tx.auditLog.create({
      data: {
        entityType: "PURCHASE_REQUEST",
        entityId: purchase.purchaseNumber,
        materialRequestId: purchase.materialRequestId,
        userId: user.id,
        action: "DELETE_PURCHASE",
        details: `حذف برگه خرید ${purchase.purchaseNumber} توسط ${user.fullName}`,
        jalaliDateTime,
      },
    });
    await tx.purchaseRequest.delete({ where: { id } });
  });

  return NextResponse.json({ ok: true });
}
