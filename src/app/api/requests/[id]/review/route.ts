import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDate, toJalaliDateTime } from "@/lib/jalali";
import { generateVerificationCode, nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

const reviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT", "APPROVE_DIRECT_FINANCE"]),
  comment: z.string().trim().max(1000).optional(),
  directSupplierName: z.string().trim().max(200).optional(),
  directInvoiceNumber: z.string().trim().max(100).optional(),
  directTotalAmount: z.number().min(0).optional(),
  itemAdjustments: z
    .array(
      z.object({
        itemId: z.string(),
        approvedQty: z.number().min(0, "مقدار تاییدشده نمی‌تواند منفی باشد"),
      })
    )
    .optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const request = await prisma.materialRequest.findUnique({
      where: { id },
      include: { items: true, department: true, approvals: true },
    });

    if (!request) {
      return NextResponse.json({ error: "درخواست یافت نشد" }, { status: 404 });
    }

    // Validate which role can act on the current status
    let expectedRole = "";
    let actingApprovalRole = "";
    if (request.status === "PENDING_UNIT_SUPERVISOR") {
      expectedRole = "UNIT_SUPERVISOR";
      actingApprovalRole = "UNIT_SUPERVISOR";
      if (
        !["ADMIN", "SITE_SUPERVISOR"].includes(user.role) &&
        (user.role !== "UNIT_SUPERVISOR" || user.departmentId !== request.departmentId)
      ) {
        return NextResponse.json(
          { error: "فقط سرپرست همین واحد مجاز به بررسی این مرحله است" },
          { status: 403 }
        );
      }
    } else if (request.status === "PENDING_SUPPORT_SUPERVISOR") {
      expectedRole = "SUPPORT_SUPERVISOR";
      actingApprovalRole = "SUPPORT_SUPERVISOR";
      if (!["ADMIN", "SITE_SUPERVISOR", "SUPPORT_SUPERVISOR"].includes(user.role)) {
        return NextResponse.json(
          { error: "فقط سرپرست پشتیبانی مجاز به بررسی این مرحله است" },
          { status: 403 }
        );
      }
    } else if (request.status === "PENDING_SITE_SUPERVISOR") {
      expectedRole = "SITE_SUPERVISOR";
      actingApprovalRole = "SITE_SUPERVISOR";
      if (user.role !== "ADMIN" && user.role !== "SITE_SUPERVISOR") {
        return NextResponse.json(
          { error: "فقط سرپرست کارگاه مجاز به بررسی این مرحله است" },
          { status: 403 }
        );
      }
    } else {
      return NextResponse.json(
        { error: "این درخواست در مرحله تایید سرپرستی قرار ندارد" },
        { status: 400 }
      );
    }

    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    const jalaliDate = toJalaliDate();
    const jalaliDateTime = toJalaliDateTime();
    const {
      decision,
      comment,
      itemAdjustments,
      directSupplierName,
      directInvoiceNumber,
      directTotalAmount,
    } = parsed.data;

    const isDirectFinance = decision === "APPROVE_DIRECT_FINANCE";
    if (isDirectFinance) {
      if (!["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
        return NextResponse.json(
          { error: "فقط مدیر سیستم یا سرپرست کارگاه مجاز به تایید و ارسال مستقیم به مالی هستند" },
          { status: 403 }
        );
      }
      if (request.purchaseRequestId) {
        return NextResponse.json(
          { error: "برای این درخواست قبلاً برگه خرید ثبت شده است" },
          { status: 400 }
        );
      }
    }

    let nextStatus = "REJECTED";
    let notifyNextRoles: string[] = [];

    if (isDirectFinance) {
      nextStatus = "COMPLETED";
      notifyNextRoles = ["FINANCE"];
    } else if (decision === "APPROVE") {
      if (expectedRole === "UNIT_SUPERVISOR") {
        if (settings?.enableSupportSupervisor) {
          nextStatus = "PENDING_SUPPORT_SUPERVISOR";
          notifyNextRoles = ["SUPPORT_SUPERVISOR"];
        } else {
          nextStatus = "PENDING_SITE_SUPERVISOR";
          notifyNextRoles = ["ADMIN", "SITE_SUPERVISOR"];
        }
      } else if (expectedRole === "SUPPORT_SUPERVISOR") {
        nextStatus = "PENDING_SITE_SUPERVISOR";
        notifyNextRoles = ["ADMIN", "SITE_SUPERVISOR"];
      } else if (expectedRole === "SITE_SUPERVISOR") {
        nextStatus = "PENDING_WAREHOUSE_REVIEW";
        notifyNextRoles = ["WAREHOUSE_SUPERVISOR"];
      }
    }

    const adjustmentMap = new Map(
      (itemAdjustments || []).map((a) => [a.itemId, a.approvedQty])
    );

    const activeWarehouseUser = isDirectFinance
      ? await prisma.user.findFirst({
          where: { role: "WAREHOUSE_SUPERVISOR", isActive: true },
          select: { id: true, fullName: true, signatureDataUrl: true },
        })
      : null;

    const txResult = await prisma.$transaction(async (tx) => {
      // Atomic in-transaction status (+ !purchaseRequestId for direct finance) guard
      const claimed = await tx.materialRequest.updateMany({
        where: {
          id,
          status: request.status,
          ...(isDirectFinance ? { purchaseRequestId: null } : {}),
        },
        data: {
          status: nextStatus,
          rejectionReason: decision === "REJECT" ? comment || "رد شده توسط سرپرست" : null,
        },
      });
      if (claimed.count !== 1) {
        throw new Error(
          isDirectFinance
            ? "این درخواست قبلاً بررسی شده یا برگه خرید برای آن ثبت شده است"
            : "وضعیت این درخواست تغییر کرده یا قبلاً بررسی شده است"
        );
      }

      const changeNotes: string[] = [];
      const approvedItemsList: Array<{
        id: string;
        rowNumber: number;
        description: string;
        unit: string;
        qty: number;
        notes: string | null;
      }> = [];

      if (
        (decision === "APPROVE" && expectedRole === "SITE_SUPERVISOR") ||
        isDirectFinance
      ) {
        let totalApprovedQty = 0;
        for (const item of request.items) {
          const newQty = adjustmentMap.has(item.id)
            ? adjustmentMap.get(item.id)!
            : item.requestedQty;
          totalApprovedQty += newQty;

          await tx.materialRequestItem.update({
            where: { id: item.id },
            data: isDirectFinance
              ? {
                  approvedQty: newQty,
                  availableQty: 0,
                  shortageQty: newQty,
                  receivedFromPurchaseQty: newQty,
                  deliveredQty: newQty,
                }
              : { approvedQty: newQty },
          });

          if (newQty > 0) {
            approvedItemsList.push({
              id: item.id,
              rowNumber: item.rowNumber,
              description: item.description,
              unit: item.unit,
              qty: newQty,
              notes: item.notes,
            });
          }

          if (newQty !== item.requestedQty) {
            changeNotes.push(
              `ردیف ${item.rowNumber} (${item.description}): تغییر مقدار از ${item.requestedQty} به ${newQty} ${item.unit}`
            );
          }
        }
        if (totalApprovedQty <= 0) {
          throw new Error(
            "مجموع مقادیر تاییدشده نمی‌تواند صفر باشد. در صورت مخالفت، درخواست را رد کنید."
          );
        }
      }

      let createdPurchase: { id: string; purchaseNumber: string } | null = null;

      if (isDirectFinance) {
        const purchaseNumber = await nextDocumentNumber(tx, "PUR");
        const requesterApproval = request.approvals.find((a) => a.role === "REQUESTER");
        const whUserId = activeWarehouseUser?.id || user.id;
        const whFullName = activeWarehouseUser?.fullName || "سرپرست انبار";
        const whSig = activeWarehouseUser?.signatureDataUrl || null;

        const purApprovals: Array<{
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
          purApprovals.push({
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
        purApprovals.push({
          userId: whUserId,
          role: "WAREHOUSE_SUPERVISOR",
          signerName: whFullName,
          action: "CHECKED",
          comment: "تایید و مختومه مستقیم به مالی",
          signatureDataUrl: whSig,
          verificationCode: generateVerificationCode(),
          jalaliDateTime,
        });
        purApprovals.push({
          userId: user.id,
          role: "SITE_SUPERVISOR",
          signerName: user.fullName,
          action: "APPROVED",
          comment: comment || "تایید، مختومه و ارسال مستقیم به امور مالی",
          signatureDataUrl: user.signatureDataUrl,
          verificationCode: generateVerificationCode(),
          jalaliDateTime,
        });

        const pur = await tx.purchaseRequest.create({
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
            status: "COMPLETED",
            notes: `تایید و مختومه مستقیم جهت امور مالی (مطابق درخواست ${request.requestNumber})${
              comment ? ` — ${comment}` : ""
            }`,
            items: {
              create: approvedItemsList.map((ai, idx) => ({
                materialRequestItemId: ai.id,
                rowNumber: idx + 1,
                description: ai.description,
                unit: ai.unit,
                initialShortageQty: ai.qty,
                requiredQty: ai.qty,
                purchasedQty: ai.qty,
                receivedByWarehouseQty: ai.qty,
                notes: ai.notes,
                allocations: {
                  create: {
                    materialRequestItemId: ai.id,
                    allocatedQty: ai.qty,
                    receivedQty: ai.qty,
                  },
                },
              })),
            },
            approvals: {
              create: purApprovals,
            },
          },
          include: { items: true },
        });

        const batchNumber = await nextDocumentNumber(tx, "GRN");
        await tx.purchaseBatch.create({
          data: {
            purchaseRequestId: pur.id,
            batchNumber,
            createdById: user.id,
            supplierName: directSupplierName || null,
            invoiceNumber: directInvoiceNumber || null,
            totalAmount: directTotalAmount ?? null,
            notes:
              comment ||
              `ارسال مستقیم به امور مالی توسط ${user.fullName} (بدون گردش انبار و خرید)`,
            jalaliDate,
            status: "CONFIRMED_BY_WAREHOUSE",
            confirmedById: whUserId,
            confirmedAt: new Date(),
            confirmedJalaliDate: jalaliDateTime,
            financeStatus: "PENDING_REVIEW",
            items: {
              create: pur.items.map((pi) => ({
                purchaseRequestItemId: pi.id,
                quantity: pi.requiredQty,
              })),
            },
          },
        });

        createdPurchase = { id: pur.id, purchaseNumber: pur.purchaseNumber };

        // Also stamp WAREHOUSE_SUPERVISOR signature on MaterialRequest so the printable request form has all signatures
        await tx.approvalRecord.create({
          data: {
            materialRequestId: id,
            userId: whUserId,
            role: "WAREHOUSE_SUPERVISOR",
            signerName: whFullName,
            action: "CHECKED",
            comment: "درج خودکار امضا (تایید و مختومه مستقیم به مالی)",
            signatureDataUrl: whSig,
            verificationCode: generateVerificationCode(),
            jalaliDateTime,
          },
        });
      }

      const mr = createdPurchase
        ? await tx.materialRequest.update({
            where: { id },
            data: {
              purchaseRequestId: createdPurchase.id,
              purchaseMode: "INDIVIDUAL",
            },
            include: { items: { orderBy: { rowNumber: "asc" } } },
          })
        : await tx.materialRequest.findUniqueOrThrow({
            where: { id },
            include: { items: { orderBy: { rowNumber: "asc" } } },
          });

      await tx.approvalRecord.create({
        data: {
          materialRequestId: id,
          userId: user.id,
          role: isDirectFinance ? "SITE_SUPERVISOR" : actingApprovalRole,
          signerName: user.fullName,
          action: decision === "REJECT" ? "REJECTED" : "APPROVED",
          comment:
            comment ||
            (isDirectFinance ? "تایید، مختومه و ارسال مستقیم به امور مالی" : null),
          signatureDataUrl: user.signatureDataUrl,
          verificationCode: generateVerificationCode(),
          jalaliDateTime,
        },
      });

      const auditDetail =
        decision === "REJECT"
          ? `رد درخواست توسط ${user.fullName}${comment ? ` — علت: ${comment}` : ""}`
          : isDirectFinance
          ? `تایید، مختومه و ارسال مستقیم به امور مالی توسط ${user.fullName} (برگه خرید ${
              createdPurchase?.purchaseNumber || ""
            } صادر شد)${comment ? ` | توضیحات: ${comment}` : ""}`
          : `تایید درخواست توسط ${user.fullName}${
              changeNotes.length > 0 ? ` | اصلاحات: ${changeNotes.join(" ؛ ")}` : ""
            }${comment ? ` | توضیحات: ${comment}` : ""}`;

      await tx.auditLog.create({
        data: {
          entityType: "MATERIAL_REQUEST",
          entityId: request.requestNumber,
          materialRequestId: id,
          userId: user.id,
          action:
            decision === "REJECT"
              ? "REJECT_REQUEST"
              : isDirectFinance
              ? "APPROVE_DIRECT_FINANCE"
              : "APPROVE_REQUEST",
          details: auditDetail,
          jalaliDateTime,
        },
      });

      return { mr, createdPurchase };
    });

    const updated = txResult.mr;

    // Notify requester and next role
    if (decision === "REJECT") {
      await sendNotifications({
        userIds: [request.requesterId],
        title: `درخواست ${request.requestNumber} رد شد`,
        message: `${user.fullName} درخواست شما را رد کرد.${comment ? ` علت: ${comment}` : ""}`,
        link: `/requests/${id}`,
      });
    } else if (isDirectFinance) {
      await sendNotifications({
        userIds: [request.requesterId],
        title: `تایید و مختومه درخواست ${request.requestNumber}`,
        message: `${user.fullName} درخواست شما را تایید و مختومه کرد و مستقیم به امور مالی ارسال نمود.`,
        link: `/requests/${id}`,
      });
      await sendNotifications({
        roles: ["FINANCE"],
        excludeUserId: user.id,
        title: `سند مستقیم جهت بررسی مالی (${txResult.createdPurchase?.purchaseNumber || request.requestNumber})`,
        message: `درخواست ${request.requestNumber} (${request.department.name}) توسط ${user.fullName} تایید و مختومه شد و مستقیم به کارتابل امور مالی ارسال گردید.`,
        link: `/finance`,
      });
    } else {
      await sendNotifications({
        userIds: [request.requesterId],
        title: `تایید درخواست ${request.requestNumber}`,
        message: `${user.fullName} درخواست شما را تایید کرد.`,
        link: `/requests/${id}`,
      });
      if (notifyNextRoles.length > 0) {
        await sendNotifications({
          roles: notifyNextRoles,
          excludeUserId: user.id,
          title: `درخواست ${request.requestNumber} در کارتابل شما`,
          message: `درخواست ${request.department.name} پس از تایید ${user.fullName} به کارتابل شما ارجاع شد.`,
          link: `/requests/${id}`,
        });
      }
    }

    return NextResponse.json({
      request: updated,
      purchaseRequest: txResult.createdPurchase,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در ثبت بررسی";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
