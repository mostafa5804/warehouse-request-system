import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode, nextDocumentNumber } from "@/lib/sequence";
import { recalculateMaterialRequestStatus } from "@/lib/workflow";
import { sendNotifications } from "@/lib/notifications";

const warehouseCheckSchema = z.object({
  purchaseMode: z.enum(["INDIVIDUAL", "CONSOLIDATE"]).optional().default("INDIVIDUAL"),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        itemId: z.string(),
        availableQty: z.number().min(0, "مقدار موجود نمی‌تواند منفی باشد"),
        warehouseNotes: z.string().trim().max(500).optional(),
        shortageAction: z
          .enum(["PURCHASE", "CANCEL_NO_PURCHASE", "SUBSTITUTE"])
          .optional()
          .default("PURCHASE"),
        substituteNote: z.string().trim().max(300).optional(),
      })
    )
    .min(1),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط سرپرست انبار مجاز به بررسی موجودی است" },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = warehouseCheckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const request = await prisma.materialRequest.findUnique({
      where: { id },
      include: {
        items: { orderBy: { rowNumber: "asc" } },
        department: true,
        approvals: true,
        purchaseRequest: true,
      },
    });

    if (!request) {
      return NextResponse.json({ error: "درخواست یافت نشد" }, { status: 404 });
    }

    if (request.status !== "PENDING_WAREHOUSE_REVIEW") {
      return NextResponse.json(
        { error: "بررسی موجودی این درخواست قبلاً انجام شده یا در مرحله انبار نیست" },
        { status: 400 }
      );
    }

    const inputMap = new Map(parsed.data.items.map((i) => [i.itemId, i]));
    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();
    const isConsolidateQueue = parsed.data.purchaseMode === "CONSOLIDATE";

    const result = await prisma.$transaction(async (tx) => {
      const shortageItems: Array<{
        materialRequestItemId: string;
        rowNumber: number;
        description: string;
        unit: string;
        requiredQty: number;
        notes: string | null;
      }> = [];

      let totalAvailable = 0;
      let totalNextApproved = 0;
      let hasCancelledNoPurchase = false;

      for (const item of request.items) {
        const approved = item.approvedQty ?? item.requestedQty;
        if (approved <= 0) {
          await tx.materialRequestItem.update({
            where: { id: item.id },
            data: { availableQty: 0, shortageQty: 0 },
          });
          continue;
        }

        const entry = inputMap.get(item.id);
        const shortageAction = entry?.shortageAction || "PURCHASE";
        const avail = Math.min(approved, Math.max(0, entry?.availableQty ?? 0));
        let shortage = Math.max(0, Number((approved - avail).toFixed(4)));
        let nextApproved = approved;
        let finalWarehouseNote = entry?.warehouseNotes || null;

        if (shortageAction === "CANCEL_NO_PURCHASE" && shortage > 0) {
          hasCancelledNoPurchase = true;
          shortage = 0;
          nextApproved = avail;
          const prefix = "ناموجود — بدون نیاز به خرید (صرف‌نظر شد)";
          finalWarehouseNote = finalWarehouseNote
            ? `${prefix} | ${finalWarehouseNote}`
            : prefix;
        } else if (shortageAction === "SUBSTITUTE") {
          shortage = 0;
          nextApproved = avail;
          const subText = entry?.substituteNote
            ? `تحویل کالای جایگزین: ${entry.substituteNote}`
            : "تحویل کالای جایگزین از موجودی انبار";
          finalWarehouseNote = finalWarehouseNote
            ? `${subText} | ${finalWarehouseNote}`
            : subText;
        }

        totalAvailable += avail;
        totalNextApproved += nextApproved;

        await tx.materialRequestItem.update({
          where: { id: item.id },
          data: {
            approvedQty: nextApproved,
            availableQty: avail,
            shortageQty: shortage,
            warehouseNotes: finalWarehouseNote,
          },
        });

        if (shortage > 0) {
          shortageItems.push({
            materialRequestItemId: item.id,
            rowNumber: shortageItems.length + 1,
            description: item.description,
            unit: item.unit,
            requiredQty: shortage,
            notes: finalWarehouseNote || item.notes || null,
          });
        }
      }

      const allCancelledWithZeroStock =
        hasCancelledNoPurchase &&
        shortageItems.length === 0 &&
        totalAvailable <= 0.0001 &&
        totalNextApproved <= 0.0001;

      let createdPurchase = null;
      let nextMode = "INDIVIDUAL";

      if (shortageItems.length > 0 && !request.purchaseRequestId) {
        if (isConsolidateQueue) {
          nextMode = "AWAITING_CONSOLIDATION";
        } else {
          // Default INDIVIDUAL mode: create dedicated PurchaseRequest in PENDING_SITE_APPROVAL
          const purchaseNumber = await nextDocumentNumber(tx, "PUR");
          const requesterApproval = request.approvals.find((a) => a.role === "REQUESTER");

          createdPurchase = await tx.purchaseRequest.create({
            data: {
              purchaseNumber,
              documentCode: settings?.purchaseFormCode || "FM 225-041",
              jalaliDate,
              isConsolidated: false,
              sourceRequestNumbers: request.requestNumber,
              materialRequestId: id,
              departmentId: request.departmentId,
              requesterId: request.requesterId,
              createdById: user.id,
              status: "PENDING_SITE_APPROVAL",
              customBuyerEnabled: request.customBuyerEnabled,
              assignedBuyerId: request.assignedBuyerId,
              assignedBuyerById: request.assignedBuyerById,
              assignedBuyerAt: request.assignedBuyerAt,
              assignedBuyerNote: request.assignedBuyerNote,
              notes: `درخواست خرید تفکیکی مطابق برگ درخواست انبار ${request.requestNumber}`,
              items: {
                create: shortageItems.map((si) => ({
                  materialRequestItemId: si.materialRequestItemId,
                  rowNumber: si.rowNumber,
                  description: si.description,
                  unit: si.unit,
                  initialShortageQty: si.requiredQty,
                  requiredQty: si.requiredQty,
                  notes: si.notes,
                  allocations: {
                    create: {
                      materialRequestItemId: si.materialRequestItemId,
                      allocatedQty: si.requiredQty,
                    },
                  },
                })),
              },
              ...(requesterApproval
                ? {
                    approvals: {
                      create: {
                        userId: requesterApproval.userId,
                        role: "REQUESTER",
                        signerName: requesterApproval.signerName,
                        action: "SUBMITTED",
                        comment: `درخواست اولیه ${request.requestNumber}`,
                        signatureDataUrl: requesterApproval.signatureDataUrl,
                        verificationCode: requesterApproval.verificationCode,
                        jalaliDateTime: requesterApproval.jalaliDateTime,
                      },
                    },
                  }
                : {}),
            },
            include: { items: true },
          });
        }
      }

      await tx.materialRequest.update({
        where: { id },
        data: {
          status: allCancelledWithZeroStock ? "REJECTED" : "READY_FOR_DELIVERY",
          purchaseMode: nextMode,
          ...(allCancelledWithZeroStock
            ? {
                rejectionReason:
                  parsed.data.notes ||
                  "تمامی اقلام در انبار ناموجود بوده و بدون نیاز به خرید لغو شدند",
              }
            : {}),
          ...(createdPurchase ? { purchaseRequestId: createdPurchase.id } : {}),
        },
      });

      await tx.approvalRecord.create({
        data: {
          materialRequestId: id,
          userId: user.id,
          role: "WAREHOUSE_SUPERVISOR",
          signerName: user.fullName,
          action: allCancelledWithZeroStock ? "REJECTED" : "CHECKED",
          comment:
            parsed.data.notes ||
            (allCancelledWithZeroStock
              ? "ناموجود در انبار — بدون نیاز به خرید (لغو درخواست)"
              : null),
          signatureDataUrl: user.signatureDataUrl,
          verificationCode: generateVerificationCode(),
          jalaliDateTime,
        },
      });

      const nextStatus = allCancelledWithZeroStock
        ? "REJECTED"
        : await recalculateMaterialRequestStatus(tx, id);

      await tx.auditLog.create({
        data: {
          entityType: "MATERIAL_REQUEST",
          entityId: request.requestNumber,
          materialRequestId: id,
          userId: user.id,
          action: "WAREHOUSE_CHECK",
          details: allCancelledWithZeroStock
            ? `بررسی موجودی توسط ${user.fullName} انجام شد. تمامی اقلام ناموجود و بدون نیاز به خرید (صرف‌نظر شد) ثبت شدند و درخواست لغو (رد) گردید.`
            : createdPurchase
            ? `بررسی موجودی توسط ${user.fullName} انجام شد. برگه خرید تفکیکی (${createdPurchase.purchaseNumber}) صادر و جهت تایید نهایی برای سرپرست کارگاه ارسال شد.`
            : shortageItems.length > 0 && isConsolidateQueue
            ? `بررسی موجودی توسط ${user.fullName} انجام شد. ${shortageItems.length} قلم کسری در سبد انتظار تجمیع انبار قرار گرفت.`
            : `بررسی موجودی توسط ${user.fullName} انجام شد. تمامی اقلام در انبار موجود و آماده تحویل هستند.`,
          jalaliDateTime,
        },
      });

      return {
        nextStatus,
        createdPurchase,
        totalAvailable,
        shortageCount: shortageItems.length,
        allCancelledWithZeroStock,
      };
    });

    await sendNotifications({
      userIds: [request.requesterId],
      title: `نتیجه بررسی انبار (${request.requestNumber})`,
      message: result.allCancelledWithZeroStock
        ? `بررسی انبار انجام شد؛ اقلام درخواست ${request.requestNumber} در انبار ناموجود بوده و بدون نیاز به خرید لغو (رد) گردید.`
        : result.createdPurchase
        ? `بررسی انبار انجام شد و برگه خرید ${result.createdPurchase.purchaseNumber} جهت تایید سرپرست کارگاه صادر گردید.`
        : result.shortageCount > 0
        ? `بررسی انبار انجام شد و اقلام کسری در نوبت صدور برگه خرید تجمیعی انبار قرار گرفت.`
        : `تمامی اقلام درخواست ${request.requestNumber} در انبار موجود و آماده تحویل است.`,
      link: `/requests/${id}`,
    });

    if (result.createdPurchase) {
      await sendNotifications({
        roles: ["ADMIN", "SITE_SUPERVISOR"],
        title: `تایید درخواست خرید جدید (${result.createdPurchase.purchaseNumber})`,
        message: `برگه خرید ${result.createdPurchase.purchaseNumber} مربوط به درخواست ${request.requestNumber} توسط انبار صادر شد و منتظر بررسی و تایید شما قبل از ارسال به مسئول خرید است.`,
        link: `/purchases/${result.createdPurchase.id}`,
      });
    }

    return NextResponse.json({
      status: result.nextStatus,
      purchaseRequest: result.createdPurchase,
      awaitingConsolidation: isConsolidateQueue && result.shortageCount > 0,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در ثبت بررسی انبار";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

const editWarehouseCheckSchema = z.object({
  sendDirectlyToProcurement: z.boolean().optional().default(true),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        itemId: z.string(),
        availableQty: z.number().min(0, "مقدار موجود نمی‌تواند منفی باشد"),
        warehouseNotes: z.string().trim().max(500).optional(),
        shortageAction: z
          .enum(["PURCHASE", "CANCEL_NO_PURCHASE", "SUBSTITUTE"])
          .optional()
          .default("PURCHASE"),
        substituteNote: z.string().trim().max(300).optional(),
      })
    )
    .min(1),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  // Strictly only ADMIN and SITE_SUPERVISOR can edit the warehouse check stage
  if (!["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به ویرایش مرحله بررسی انبار هستند" },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = editWarehouseCheckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const request = await prisma.materialRequest.findUnique({
      where: { id },
      include: {
        items: { orderBy: { rowNumber: "asc" } },
        department: true,
        approvals: true,
        purchaseRequest: {
          include: {
            items: {
              orderBy: { rowNumber: "asc" },
              include: { allocations: true },
            },
          },
        },
      },
    });

    if (!request) {
      return NextResponse.json({ error: "درخواست یافت نشد" }, { status: 404 });
    }

    const editableStatuses = [
      "READY_FOR_DELIVERY",
      "PARTIAL_STOCK_AND_PURCHASE",
      "WAITING_FOR_PURCHASE",
      "PARTIALLY_DELIVERED",
      "COMPLETED",
    ];
    if (!editableStatuses.includes(request.status)) {
      return NextResponse.json(
        { error: "این درخواست هنوز از مرحله بررسی انبار عبور نکرده یا رد شده است" },
        { status: 400 }
      );
    }

    const inputMap = new Map(parsed.data.items.map((i) => [i.itemId, i]));
    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();
    const sendDirect = parsed.data.sendDirectlyToProcurement;

    const result = await prisma.$transaction(async (tx) => {
      const shortageItems: Array<{
        materialRequestItemId: string;
        description: string;
        unit: string;
        requiredQty: number;
        notes: string | null;
      }> = [];

      const zeroShortageItemIds = new Set<string>();

      for (const item of request.items) {
        const entry = inputMap.get(item.id);
        if (!entry) {
          if (item.shortageQty > 0) {
            shortageItems.push({
              materialRequestItemId: item.id,
              description: item.description,
              unit: item.unit,
              requiredQty: item.shortageQty,
              notes: item.warehouseNotes || item.notes || null,
            });
          }
          continue;
        }

        const approved = item.approvedQty ?? item.requestedQty;
        const shortageAction = entry.shortageAction || "PURCHASE";
        const minAvail = Math.max(
          0,
          Number((item.deliveredQty - item.receivedFromPurchaseQty).toFixed(4))
        );
        if (entry.availableQty < minAvail - 0.0001) {
          throw new Error(
            `مقدار موجودی انبار برای «${item.description}» نمی‌تواند کمتر از مقدار تحویل‌شده از انبار (${minAvail} ${item.unit}) باشد`
          );
        }
        const avail = Math.min(approved, Math.max(minAvail, entry.availableQty));
        let shortage = Math.max(0, Number((approved - avail).toFixed(4)));
        let nextApproved = approved;
        let finalWarehouseNote = entry.warehouseNotes ?? item.warehouseNotes ?? null;

        if (shortageAction === "CANCEL_NO_PURCHASE" && shortage > 0) {
          nextApproved = Math.max(
            Number((avail + item.receivedFromPurchaseQty).toFixed(4)),
            item.deliveredQty
          );
          shortage = Math.max(0, Number((nextApproved - avail).toFixed(4)));
          const prefix = "ناموجود — بدون نیاز به خرید (صرف‌نظر شد)";
          finalWarehouseNote = finalWarehouseNote
            ? finalWarehouseNote.includes(prefix)
              ? finalWarehouseNote
              : `${prefix} | ${finalWarehouseNote}`
            : prefix;
        } else if (shortageAction === "SUBSTITUTE") {
          nextApproved = Math.max(
            Number((avail + item.receivedFromPurchaseQty).toFixed(4)),
            item.deliveredQty
          );
          shortage = Math.max(0, Number((nextApproved - avail).toFixed(4)));
          const subText = entry.substituteNote
            ? `تحویل کالای جایگزین: ${entry.substituteNote}`
            : "تحویل کالای جایگزین از موجودی انبار";
          finalWarehouseNote = finalWarehouseNote
            ? `${subText} | ${finalWarehouseNote}`
            : subText;
        }

        await tx.materialRequestItem.update({
          where: { id: item.id },
          data: {
            approvedQty: nextApproved,
            availableQty: avail,
            shortageQty: shortage,
            warehouseNotes: finalWarehouseNote,
          },
        });

        if (shortage > 0) {
          shortageItems.push({
            materialRequestItemId: item.id,
            description: item.description,
            unit: item.unit,
            requiredQty: shortage,
            notes: finalWarehouseNote || item.notes || null,
          });
        } else {
          zeroShortageItemIds.add(item.id);
        }
      }

      let syncedPurchase: {
        id: string;
        purchaseNumber: string;
        status: string;
        customBuyerEnabled: boolean;
        assignedBuyerId: string | null;
      } | null = null;
      let addedItemsCount = 0;

      if (shortageItems.length > 0 && !request.purchaseRequest) {
        // No purchase request existed yet -> create one now
        const purchaseNumber = await nextDocumentNumber(tx, "PUR");
        const requesterApproval = request.approvals.find((a) => a.role === "REQUESTER");
        const warehouseApproval = request.approvals.find(
          (a) => a.role === "WAREHOUSE_SUPERVISOR"
        );
        const initialPurStatus = sendDirect ? "OPEN" : "PENDING_SITE_APPROVAL";

        const approvalsToCreate: Array<{
          userId: string;
          role: string;
          signerName: string;
          action: string;
          comment: string | null;
          signatureDataUrl: string | null;
          verificationCode: string;
          jalaliDateTime: string;
        }> = [];

        if (requesterApproval) {
          approvalsToCreate.push({
            userId: requesterApproval.userId,
            role: "REQUESTER",
            signerName: requesterApproval.signerName,
            action: "SUBMITTED",
            comment: `درخواست اولیه ${request.requestNumber}`,
            signatureDataUrl: requesterApproval.signatureDataUrl,
            verificationCode: requesterApproval.verificationCode,
            jalaliDateTime: requesterApproval.jalaliDateTime,
          });
        }
        if (warehouseApproval) {
          approvalsToCreate.push({
            userId: warehouseApproval.userId,
            role: "WAREHOUSE_SUPERVISOR",
            signerName: warehouseApproval.signerName,
            action: "CHECKED",
            comment: "اصلاح بررسی موجودی انبار",
            signatureDataUrl: warehouseApproval.signatureDataUrl,
            verificationCode: warehouseApproval.verificationCode,
            jalaliDateTime: warehouseApproval.jalaliDateTime,
          });
        }
        if (sendDirect) {
          approvalsToCreate.push({
            userId: user.id,
            role: "SITE_SUPERVISOR",
            signerName: user.fullName,
            action: "APPROVED",
            comment: parsed.data.notes || "صدور و تایید مستقیم پس از ویرایش مرحله انبار",
            signatureDataUrl: user.signatureDataUrl,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          });
        }

        const created = await tx.purchaseRequest.create({
          data: {
            purchaseNumber,
            documentCode: settings?.purchaseFormCode || "FM 225-041",
            jalaliDate,
            isConsolidated: false,
            sourceRequestNumbers: request.requestNumber,
            materialRequestId: id,
            departmentId: request.departmentId,
            requesterId: request.requesterId,
            createdById: user.id,
            status: initialPurStatus,
            customBuyerEnabled: request.customBuyerEnabled,
            assignedBuyerId: request.assignedBuyerId,
            assignedBuyerById: request.assignedBuyerById,
            assignedBuyerAt: request.assignedBuyerAt,
            assignedBuyerNote: request.assignedBuyerNote,
            notes: `برگه خرید صادره پس از ویرایش مرحله بررسی انبار (${request.requestNumber})`,
            items: {
              create: shortageItems.map((si, idx) => ({
                materialRequestItemId: si.materialRequestItemId,
                rowNumber: idx + 1,
                description: si.description,
                unit: si.unit,
                initialShortageQty: si.requiredQty,
                requiredQty: si.requiredQty,
                notes: si.notes,
                allocations: {
                  create: {
                    materialRequestItemId: si.materialRequestItemId,
                    allocatedQty: si.requiredQty,
                  },
                },
              })),
            },
            ...(approvalsToCreate.length > 0
              ? { approvals: { create: approvalsToCreate } }
              : {}),
          },
        });

        await tx.materialRequest.update({
          where: { id },
          data: { purchaseRequestId: created.id, purchaseMode: "INDIVIDUAL" },
        });

        syncedPurchase = {
          id: created.id,
          purchaseNumber: created.purchaseNumber,
          status: created.status,
          customBuyerEnabled: created.customBuyerEnabled,
          assignedBuyerId: created.assignedBuyerId,
        };
        addedItemsCount = shortageItems.length;
      } else if (request.purchaseRequest) {
        // Sync with existing PurchaseRequest
        const pur = request.purchaseRequest;
        let maxRow = pur.items.reduce((m, it) => Math.max(m, it.rowNumber), 0);
        let hasUnpurchasedItems = false;

        for (const si of shortageItems) {
          const existingPItem = pur.items.find(
            (pi) =>
              pi.allocations.some(
                (a) => a.materialRequestItemId === si.materialRequestItemId
              ) || pi.materialRequestItemId === si.materialRequestItemId
          );

          if (existingPItem) {
            const existingAlloc = existingPItem.allocations.find(
              (a) => a.materialRequestItemId === si.materialRequestItemId
            );

            if (pur.isConsolidated) {
              // Consolidated purchase: update ONLY this request's allocation, then recompute requiredQty as sum of all allocations
              const nextAllocQty = Number(
                Math.max(existingAlloc?.receivedQty ?? 0, si.requiredQty).toFixed(4)
              );
              if (existingAlloc) {
                await tx.purchaseItemAllocation.update({
                  where: { id: existingAlloc.id },
                  data: { allocatedQty: nextAllocQty },
                });
              } else {
                await tx.purchaseItemAllocation.create({
                  data: {
                    purchaseRequestItemId: existingPItem.id,
                    materialRequestItemId: si.materialRequestItemId,
                    allocatedQty: nextAllocQty,
                  },
                });
              }

              const freshAllocs = await tx.purchaseItemAllocation.findMany({
                where: { purchaseRequestItemId: existingPItem.id },
              });
              const sumAllocQty = Number(
                freshAllocs.reduce((sum, a) => sum + a.allocatedQty, 0).toFixed(4)
              );
              const safeReqQty = Number(
                Math.max(
                  existingPItem.purchasedQty,
                  existingPItem.receivedByWarehouseQty,
                  sumAllocQty
                ).toFixed(4)
              );
              await tx.purchaseRequestItem.update({
                where: { id: existingPItem.id },
                data: { requiredQty: safeReqQty },
              });
              if (safeReqQty > existingPItem.purchasedQty + 0.0001) {
                hasUnpurchasedItems = true;
              }
            } else {
              const safeReqQty = Number(
                Math.max(
                  existingPItem.purchasedQty,
                  existingPItem.receivedByWarehouseQty,
                  si.requiredQty
                ).toFixed(4)
              );
              await tx.purchaseRequestItem.update({
                where: { id: existingPItem.id },
                data: {
                  requiredQty: safeReqQty,
                  notes: si.notes ?? existingPItem.notes,
                },
              });
              if (existingAlloc) {
                await tx.purchaseItemAllocation.update({
                  where: { id: existingAlloc.id },
                  data: { allocatedQty: safeReqQty },
                });
              }
              if (safeReqQty > existingPItem.purchasedQty + 0.0001) {
                hasUnpurchasedItems = true;
              }
            }
          } else {
            maxRow += 1;
            await tx.purchaseRequestItem.create({
              data: {
                purchaseRequestId: pur.id,
                materialRequestItemId: si.materialRequestItemId,
                rowNumber: maxRow,
                description: si.description,
                unit: si.unit,
                initialShortageQty: si.requiredQty,
                requiredQty: si.requiredQty,
                notes: si.notes,
                allocations: {
                  create: {
                    materialRequestItemId: si.materialRequestItemId,
                    allocatedQty: si.requiredQty,
                  },
                },
              },
            });
            addedItemsCount += 1;
            hasUnpurchasedItems = true;
          }
        }

        // Handle items changed to 0 shortage
        if (zeroShortageItemIds.size > 0) {
          for (const pi of pur.items) {
            if (pur.isConsolidated) {
              const myAllocs = pi.allocations.filter((a) =>
                zeroShortageItemIds.has(a.materialRequestItemId)
              );
              if (myAllocs.length === 0) continue;

              for (const myAlloc of myAllocs) {
                const nextAllocQty = Number(Math.max(0, myAlloc.receivedQty).toFixed(4));
                if (nextAllocQty <= 0.0001) {
                  await tx.purchaseItemAllocation.delete({ where: { id: myAlloc.id } });
                } else {
                  await tx.purchaseItemAllocation.update({
                    where: { id: myAlloc.id },
                    data: { allocatedQty: nextAllocQty },
                  });
                }
              }

              const freshAllocs = await tx.purchaseItemAllocation.findMany({
                where: { purchaseRequestItemId: pi.id },
              });
              const sumAllocQty = Number(
                freshAllocs.reduce((sum, a) => sum + a.allocatedQty, 0).toFixed(4)
              );
              const minFloor = Number(
                Math.max(pi.purchasedQty, pi.receivedByWarehouseQty).toFixed(4)
              );
              if (sumAllocQty <= 0.0001 && minFloor <= 0.0001) {
                await tx.purchaseRequestItem.delete({ where: { id: pi.id } });
              } else {
                const nextReq = Number(Math.max(minFloor, sumAllocQty).toFixed(4));
                await tx.purchaseRequestItem.update({
                  where: { id: pi.id },
                  data: { requiredQty: nextReq },
                });
              }
            } else {
              const matchMrItemId =
                pi.materialRequestItemId || pi.allocations[0]?.materialRequestItemId;
              if (matchMrItemId && zeroShortageItemIds.has(matchMrItemId)) {
                if (pi.purchasedQty <= 0 && pi.receivedByWarehouseQty <= 0) {
                  await tx.purchaseRequestItem.delete({ where: { id: pi.id } });
                } else {
                  const floorQty = Number(
                    Math.max(pi.purchasedQty, pi.receivedByWarehouseQty).toFixed(4)
                  );
                  await tx.purchaseRequestItem.update({
                    where: { id: pi.id },
                    data: { requiredQty: floorQty },
                  });
                  for (const alloc of pi.allocations) {
                    if (alloc.materialRequestItemId === matchMrItemId) {
                      await tx.purchaseItemAllocation.update({
                        where: { id: alloc.id },
                        data: { allocatedQty: floorQty },
                      });
                    }
                  }
                }
              }
            }
          }
        }

        // Delete or close 0-item non-consolidated purchases
        const remainingPurItems = await tx.purchaseRequestItem.findMany({
          where: { purchaseRequestId: pur.id },
          select: { id: true, purchasedQty: true, requiredQty: true },
        });
        const purBatchesCount = await tx.purchaseBatch.count({
          where: { purchaseRequestId: pur.id },
        });

        if (!pur.isConsolidated && remainingPurItems.length === 0) {
          if (purBatchesCount === 0) {
            await tx.materialRequest.updateMany({
              where: { purchaseRequestId: pur.id },
              data: { purchaseRequestId: null },
            });
            await tx.purchaseRequest.delete({ where: { id: pur.id } });
            syncedPurchase = null;
          } else {
            await tx.purchaseRequest.update({
              where: { id: pur.id },
              data: { status: "COMPLETED" },
            });
            syncedPurchase = {
              id: pur.id,
              purchaseNumber: pur.purchaseNumber,
              status: "COMPLETED",
              customBuyerEnabled: pur.customBuyerEnabled,
              assignedBuyerId: pur.assignedBuyerId,
            };
          }
        } else {
          const anyPurchased = remainingPurItems.some((it) => it.purchasedQty > 0);
          let nextPurStatus = pur.status;
          if (hasUnpurchasedItems) {
            if (["COMPLETED", "DELIVERED_TO_WAREHOUSE"].includes(pur.status)) {
              nextPurStatus = sendDirect ? "IN_PROGRESS" : "PENDING_SITE_APPROVAL";
            } else if (pur.status === "REJECTED") {
              nextPurStatus = sendDirect
                ? anyPurchased
                  ? "IN_PROGRESS"
                  : "OPEN"
                : "PENDING_SITE_APPROVAL";
            } else if (pur.status === "PENDING_SITE_APPROVAL" && sendDirect) {
              nextPurStatus = "OPEN";
            }
          }

          if (nextPurStatus !== pur.status) {
            await tx.purchaseRequest.update({
              where: { id: pur.id },
              data: {
                status: nextPurStatus,
                ...(pur.status === "REJECTED" ? { rejectionReason: null } : {}),
              },
            });

            if (
              ["PENDING_SITE_APPROVAL", "REJECTED"].includes(pur.status) &&
              sendDirect &&
              ["OPEN", "IN_PROGRESS"].includes(nextPurStatus)
            ) {
              await tx.approvalRecord.create({
                data: {
                  purchaseRequestId: pur.id,
                  userId: user.id,
                  role: "SITE_SUPERVISOR",
                  signerName: user.fullName,
                  action: "APPROVED",
                  comment:
                    parsed.data.notes ||
                    "تایید و ارسال مستقیم به مسئول خرید پس از ویرایش مرحله انبار",
                  signatureDataUrl: user.signatureDataUrl,
                  verificationCode: generateVerificationCode(),
                  jalaliDateTime,
                },
              });
            }
          }

          syncedPurchase = {
            id: pur.id,
            purchaseNumber: pur.purchaseNumber,
            status: nextPurStatus,
            customBuyerEnabled: pur.customBuyerEnabled,
            assignedBuyerId: pur.assignedBuyerId,
          };
        }
      }

      const nextStatus = await recalculateMaterialRequestStatus(tx, id);

      await tx.auditLog.create({
        data: {
          entityType: "MATERIAL_REQUEST",
          entityId: request.requestNumber,
          materialRequestId: id,
          userId: user.id,
          action: "EDIT_WAREHOUSE_CHECK",
          details: `ویرایش مرحله بررسی انبار توسط ${user.fullName}${
            syncedPurchase
              ? ` | همگام‌سازی با برگه خرید ${syncedPurchase.purchaseNumber}${
                  addedItemsCount > 0 ? ` (${addedItemsCount} قلم جدید اضافه شد)` : ""
                }`
              : ""
          }${parsed.data.notes ? ` | توضیح: ${parsed.data.notes}` : ""}`,
          jalaliDateTime,
        },
      });

      return { nextStatus, syncedPurchase, addedItemsCount };
    });

    if (result.syncedPurchase) {
      if (["OPEN", "IN_PROGRESS"].includes(result.syncedPurchase.status)) {
        if (
          result.syncedPurchase.customBuyerEnabled &&
          result.syncedPurchase.assignedBuyerId
        ) {
          await sendNotifications({
            userIds: [result.syncedPurchase.assignedBuyerId],
            excludeUserId: user.id,
            title: `بروزرسانی / صدور برگه خرید ارجاع‌شده (${result.syncedPurchase.purchaseNumber})`,
            message: `برگه خرید ${result.syncedPurchase.purchaseNumber} مربوط به درخواست ${request.requestNumber} توسط ${user.fullName} اصلاح/صادر شد و در بخش «خریدهای ارجاع‌شده به من» آماده اقدام است.`,
            link: `/purchases/${result.syncedPurchase.id}`,
          });
        } else {
          await sendNotifications({
            roles: ["PROCUREMENT"],
            excludeUserId: user.id,
            title: `بروزرسانی / صدور برگه خرید (${result.syncedPurchase.purchaseNumber})`,
            message: `برگه خرید ${result.syncedPurchase.purchaseNumber} مربوط به درخواست ${request.requestNumber} توسط ${user.fullName} اصلاح/صادر شد و آماده اقدام خرید است.`,
            link: `/purchases/${result.syncedPurchase.id}`,
          });
        }
      } else if (result.syncedPurchase.status === "PENDING_SITE_APPROVAL") {
        await sendNotifications({
          roles: ["ADMIN", "SITE_SUPERVISOR"],
          excludeUserId: user.id,
          title: `تایید برگه خرید اصلاح‌شده (${result.syncedPurchase.purchaseNumber})`,
          message: `برگه خرید ${result.syncedPurchase.purchaseNumber} مربوط به درخواست ${request.requestNumber} منتظر تایید سرپرست کارگاه است.`,
          link: `/purchases/${result.syncedPurchase.id}`,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      status: result.nextStatus,
      purchaseRequest: result.syncedPurchase,
      addedItemsCount: result.addedItemsCount,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در ویرایش مرحله بررسی انبار";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
