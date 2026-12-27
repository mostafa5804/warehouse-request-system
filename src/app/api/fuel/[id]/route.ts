import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTodayJalali, toJalaliDateTime } from "@/lib/jalali";
import { nextDocumentNumber } from "@/lib/sequence";
import { sendNotifications } from "@/lib/notifications";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const { id } = await context.params;
  const fuelRequest = await prisma.fuelRequest.findUnique({
    where: { id },
    include: {
      department: true,
      requester: { select: { id: true, fullName: true, role: true, signatureDataUrl: true } },
      recipient: true,
      approvedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      deliveredBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
      items: {
        include: { itemType: true },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!fuelRequest) {
    return NextResponse.json({ error: "درخواست سوخت یافت نشد" }, { status: 404 });
  }

  const isPrivileged = [
    "ADMIN",
    "SITE_SUPERVISOR",
    "WAREHOUSE_SUPERVISOR",
    "FINANCE",
  ].includes(user.role);

  if (!isPrivileged && fuelRequest.requesterId !== user.id) {
    return NextResponse.json({ error: "عدم دسترسی به این سند" }, { status: 403 });
  }

  const canEdit =
    fuelRequest.status === "PENDING_SUPERVISOR"
      ? fuelRequest.requesterId === user.id ||
        ["SITE_SUPERVISOR", "ADMIN"].includes(user.role)
      : ["SITE_SUPERVISOR", "ADMIN"].includes(user.role);

  const canDelete =
    ["SITE_SUPERVISOR", "ADMIN"].includes(user.role) ||
    (fuelRequest.requesterId === user.id &&
      fuelRequest.status === "PENDING_SUPERVISOR");

  const exitPermits = await prisma.exitPermit.findMany({
    where: { fuelRequestId: id },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      jalaliDate: true,
      securityJalaliDateTime: true,
      securityNote: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const auditLogs = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entityId: fuelRequest.requestNumber },
        { entityId: fuelRequest.id },
      ],
    },
    include: {
      user: { select: { id: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    request: { ...fuelRequest, canEdit, canDelete, exitPermits, auditLogs },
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
  const existing = await prisma.fuelRequest.findUnique({
    where: { id },
    include: {
      recipient: true,
      items: true,
      requester: { select: { id: true, fullName: true } },
      approvedBy: { select: { id: true, fullName: true, signatureDataUrl: true } },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "درخواست سوخت یافت نشد" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const action = body.action as string;

    // 0. Full Edit of Fuel Request
    // - Before supervisor approval (PENDING_SUPERVISOR): requester, SITE_SUPERVISOR, ADMIN
    // - After supervisor approval (PENDING_WAREHOUSE / DELIVERED / REJECTED): only SITE_SUPERVISOR, ADMIN
    if (action === "EDIT") {
      const canEdit =
        existing.status === "PENDING_SUPERVISOR"
          ? existing.requesterId === user.id ||
            ["SITE_SUPERVISOR", "ADMIN"].includes(user.role)
          : ["SITE_SUPERVISOR", "ADMIN"].includes(user.role);

      if (!canEdit) {
        return NextResponse.json(
          {
            error:
              existing.status === "PENDING_SUPERVISOR"
                ? "شما مجاز به ویرایش این درخواست نیستید"
                : "پس از تایید، ویرایش درخواست فقط توسط سرپرست کارگاه یا مدیر سیستم مجاز است",
          },
          { status: 403 }
        );
      }

      const recipientId = String(body.recipientId || existing.recipientId).trim();
      const recipient = await prisma.fuelRecipient.findUnique({
        where: { id: recipientId },
      });
      if (!recipient || !recipient.isActive) {
        return NextResponse.json(
          { error: "تحویل‌گیرنده / پیمانکار انتخاب‌شده معتبر یا فعال نیست" },
          { status: 400 }
        );
      }

      if (!Array.isArray(body.items) || body.items.length === 0) {
        return NextResponse.json(
          { error: "حداقل یک قلم سوخت یا روان‌کار باید در درخواست باشد" },
          { status: 400 }
        );
      }

      const itemTypes = await prisma.fuelItemType.findMany({
        where: { isActive: true },
      });
      const typeById = new Map(itemTypes.map((t) => [t.id, t]));
      const typeByName = new Map(itemTypes.map((t) => [t.name, t]));

      const normalizedItems: Array<{
        itemTypeId: string;
        itemName: string;
        unit: string;
        requestedQty: number;
        approvedQty: number | null;
        deliveredQty: number | null;
        notes: string | null;
      }> = [];

      for (const raw of body.items) {
        const matchedType =
          (raw.itemTypeId && typeById.get(String(raw.itemTypeId))) ||
          (raw.itemName && typeByName.get(String(raw.itemName).trim()));
        if (!matchedType) {
          return NextResponse.json(
            { error: "نوع سوخت/روان‌کار انتخاب‌شده معتبر یا فعال نیست" },
            { status: 400 }
          );
        }
        const reqQty = Number(raw.requestedQty);
        if (!Number.isFinite(reqQty) || reqQty <= 0) {
          return NextResponse.json(
            { error: `مقدار درخواستی برای «${matchedType.name}» باید بیشتر از صفر باشد` },
            { status: 400 }
          );
        }

        const hasAppQty =
          raw.approvedQty !== undefined && raw.approvedQty !== null && raw.approvedQty !== "";
        const appQtyRaw = hasAppQty ? Number(raw.approvedQty) : null;
        if (hasAppQty && (!Number.isFinite(appQtyRaw) || (appQtyRaw as number) < 0)) {
          return NextResponse.json(
            { error: `مقدار تاییدشده برای «${matchedType.name}» نامعتبر است` },
            { status: 400 }
          );
        }

        const hasDelQty =
          raw.deliveredQty !== undefined && raw.deliveredQty !== null && raw.deliveredQty !== "";
        const delQtyRaw = hasDelQty ? Number(raw.deliveredQty) : null;
        if (hasDelQty && (!Number.isFinite(delQtyRaw) || (delQtyRaw as number) < 0)) {
          return NextResponse.json(
            { error: `مقدار تحویلی برای «${matchedType.name}» نامعتبر است` },
            { status: 400 }
          );
        }

        let approvedQty: number | null = null;
        let deliveredQty: number | null = null;

        if (existing.status === "PENDING_WAREHOUSE") {
          approvedQty = appQtyRaw !== null ? appQtyRaw : reqQty;
        } else if (existing.status === "DELIVERED") {
          approvedQty = appQtyRaw !== null ? appQtyRaw : reqQty;
          deliveredQty = delQtyRaw !== null ? delQtyRaw : approvedQty;
        } else if (existing.status === "REJECTED") {
          approvedQty = appQtyRaw;
          deliveredQty = delQtyRaw;
        }

        normalizedItems.push({
          itemTypeId: matchedType.id,
          itemName: matchedType.name,
          unit: String(raw.unit || matchedType.unit).trim() || matchedType.unit,
          requestedQty: reqQty,
          approvedQty,
          deliveredQty,
          notes: raw.notes ? String(raw.notes).trim() : null,
        });
      }

      if (
        existing.status === "DELIVERED" &&
        normalizedItems.reduce((sum, it) => sum + (it.deliveredQty ?? 0), 0) <= 0
      ) {
        return NextResponse.json(
          { error: "مجموع مقدار تحویلی باید بیشتر از صفر باشد" },
          { status: 400 }
        );
      }

      const jalaliDateTime = toJalaliDateTime();
      const updated = await prisma.$transaction(async (tx) => {
        await tx.fuelRequestItem.deleteMany({
          where: { fuelRequestId: id },
        });
        const rec = await tx.fuelRequest.update({
          where: { id },
          data: {
            recipientId,
            machineInfo:
              body.machineInfo !== undefined
                ? String(body.machineInfo || "").trim() || null
                : existing.machineInfo,
            driverOrReceiverName:
              body.driverOrReceiverName !== undefined
                ? String(body.driverOrReceiverName || "").trim() || null
                : existing.driverOrReceiverName,
            notes:
              body.notes !== undefined
                ? String(body.notes || "").trim() || null
                : existing.notes,
            items: {
              create: normalizedItems,
            },
          },
          include: {
            recipient: true,
            items: { include: { itemType: true }, orderBy: { id: "asc" } },
          },
        });
        await tx.auditLog.create({
          data: {
            entityType: "SYSTEM",
            entityId: existing.requestNumber,
            userId: user.id,
            action: "FUEL_EDIT",
            details: `ویرایش درخواست سوخت (${existing.requestNumber}) توسط ${user.fullName} شامل ${normalizedItems.length} قلم`,
            jalaliDateTime,
          },
        });
        return rec;
      });

      return NextResponse.json({ request: updated });
    }

    // 1. Supervisor Approval or Rejection (SITE_SUPERVISOR or ADMIN)
    if (action === "APPROVE" || action === "REJECT") {
      if (!["SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
        return NextResponse.json(
          { error: "فقط سرپرست کارگاه یا مدیر سیستم مجاز به تایید/رد هستند" },
          { status: 403 }
        );
      }
      if (existing.status !== "PENDING_SUPERVISOR") {
        return NextResponse.json(
          { error: "این درخواست در مرحله تایید سرپرست نیست" },
          { status: 400 }
        );
      }

      const today = getTodayJalali();
      const jalaliDateTime = toJalaliDateTime();

      if (action === "REJECT") {
        const reason = String(body.rejectionReason || "").trim();
        if (!reason) {
          return NextResponse.json(
            { error: "ذکر دلیل رد درخواست الزامی است" },
            { status: 400 }
          );
        }

        const updated = await prisma.$transaction(async (tx) => {
          const res = await tx.fuelRequest.updateMany({
            where: { id, status: "PENDING_SUPERVISOR" },
            data: {
              status: "REJECTED",
              rejectionReason: reason,
              approvedById: user.id,
              approvedAt: new Date(),
              approvedJalaliDate: today,
            },
          });
          if (res.count !== 1) return null;

          await tx.auditLog.create({
            data: {
              entityType: "SYSTEM",
              entityId: existing.requestNumber,
              userId: user.id,
              action: "FUEL_REJECT",
              details: `رد درخواست سوخت (${existing.requestNumber}) توسط ${user.fullName} — علت: ${reason}`,
              jalaliDateTime,
            },
          });

          return tx.fuelRequest.findUnique({
            where: { id },
            include: { recipient: true, items: true },
          });
        });

        if (!updated) {
          return NextResponse.json(
            { error: "این درخواست قبلاً بررسی شده است" },
            { status: 409 }
          );
        }

        await sendNotifications({
          userIds: [existing.requesterId],
          excludeUserId: user.id,
          title: `رد درخواست سوخت (${existing.requestNumber})`,
          message: `درخواست سوخت برای «${existing.recipient.name}» توسط ${user.fullName} رد شد. علت: ${reason}`,
          link: `/fuel/${id}`,
        });

        return NextResponse.json({ request: updated });
      }

      // APPROVE
      const approvedMap = new Map<string, number>();
      if (Array.isArray(body.items)) {
        for (const it of body.items) {
          if (!it || !it.id) continue;
          if (it.approvedQty === undefined || it.approvedQty === null || it.approvedQty === "") {
            continue;
          }
          const qty = Number(it.approvedQty);
          if (!Number.isFinite(qty) || qty < 0) {
            return NextResponse.json(
              { error: "مقدار تاییدشده نمی‌تواند منفی یا نامعتبر باشد" },
              { status: 400 }
            );
          }
          approvedMap.set(String(it.id), qty);
        }
      }

      const totalApproved = existing.items.reduce(
        (sum, item) => sum + (approvedMap.has(item.id) ? approvedMap.get(item.id)! : item.requestedQty),
        0
      );
      if (totalApproved <= 0) {
        return NextResponse.json(
          { error: "مجموع مقدار تاییدشده باید بیشتر از صفر باشد" },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.fuelRequest.updateMany({
          where: { id, status: "PENDING_SUPERVISOR" },
          data: {
            status: "PENDING_WAREHOUSE",
            approvedById: user.id,
            approvedAt: new Date(),
            approvedJalaliDate: today,
            supervisorNotes: body.supervisorNotes ? String(body.supervisorNotes).trim() : null,
          },
        });
        if (res.count !== 1) return null;

        for (const item of existing.items) {
          const approvedQty = approvedMap.has(item.id)
            ? approvedMap.get(item.id)!
            : item.requestedQty;
          await tx.fuelRequestItem.update({
            where: { id: item.id },
            data: { approvedQty },
          });
        }

        await tx.auditLog.create({
          data: {
            entityType: "SYSTEM",
            entityId: existing.requestNumber,
            userId: user.id,
            action: "FUEL_APPROVE",
            details: `تایید درخواست سوخت (${existing.requestNumber}) توسط ${user.fullName} و ارجاع به انبار${
              body.supervisorNotes && String(body.supervisorNotes).trim()
                ? ` — یادداشت: ${String(body.supervisorNotes).trim()}`
                : ""
            }`,
            jalaliDateTime,
          },
        });

        return tx.fuelRequest.findUnique({
          where: { id },
          include: { recipient: true, items: true },
        });
      });

      if (!updated) {
        return NextResponse.json(
          { error: "این درخواست قبلاً بررسی شده است" },
          { status: 409 }
        );
      }

      const itemsSummary = updated.items
        .map((i) => `${i.itemName} (${i.approvedQty ?? i.requestedQty} ${i.unit})`)
        .join("، ");

      await Promise.all([
        sendNotifications({
          roles: ["WAREHOUSE_SUPERVISOR", "ADMIN"],
          excludeUserId: user.id,
          title: `حواله سوخت آماده تحویل (${existing.requestNumber})`,
          message: `درخواست سوخت «${existing.recipient.name}» شامل ${itemsSummary} توسط سرپرست کارگاه تایید شد و آماده تحویل در انبار است.`,
          link: `/fuel/${id}`,
        }),
        sendNotifications({
          userIds: [existing.requesterId],
          excludeUserId: user.id,
          title: `تایید درخواست سوخت (${existing.requestNumber})`,
          message: `درخواست سوخت شما برای «${existing.recipient.name}» توسط ${user.fullName} تایید و به انبار ارجاع شد.`,
          link: `/fuel/${id}`,
        }),
      ]);

      return NextResponse.json({ request: updated });
    }

    // 2. Warehouse Delivery (WAREHOUSE_SUPERVISOR or ADMIN) -> DELIVERED (Final, NO purchase flow)
    if (action === "DELIVER") {
      if (!["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role)) {
        return NextResponse.json(
          { error: "فقط سرپرست انبار یا مدیر سیستم مجاز به ثبت تحویل هستند" },
          { status: 403 }
        );
      }
      if (existing.status !== "PENDING_WAREHOUSE") {
        return NextResponse.json(
          { error: "این درخواست هنوز به مرحله تحویل انبار نرسیده یا قبلاً تحویل شده است" },
          { status: 400 }
        );
      }

      const deliveredMap = new Map<string, number>();
      if (Array.isArray(body.items)) {
        for (const it of body.items) {
          if (!it || !it.id) continue;
          if (
            it.deliveredQty === undefined ||
            it.deliveredQty === null ||
            it.deliveredQty === ""
          ) {
            continue;
          }
          const qty = Number(it.deliveredQty);
          if (!Number.isFinite(qty) || qty < 0) {
            return NextResponse.json(
              { error: "مقدار تحویلی نمی‌تواند منفی یا نامعتبر باشد" },
              { status: 400 }
            );
          }
          deliveredMap.set(String(it.id), qty);
        }
      }

      const today = getTodayJalali();
      const jalaliDateTime = toJalaliDateTime();
      const issueExitPermit = Boolean(body.issueExitPermit);

      let totalDeliveredQty = 0;
      for (const item of existing.items) {
        const baseQty = item.approvedQty ?? item.requestedQty;
        const deliveredQty = deliveredMap.has(item.id)
          ? deliveredMap.get(item.id)!
          : baseQty;
        const maxAllowed = Math.floor(baseQty * 1.1 * 10000) / 10000;
        if (!Number.isFinite(deliveredQty) || deliveredQty < 0) {
          return NextResponse.json(
            { error: `مقدار تحویلی برای «${item.itemName}» نمی‌تواند منفی یا نامعتبر باشد` },
            { status: 400 }
          );
        }
        if (deliveredQty > maxAllowed + 1e-9) {
          return NextResponse.json(
            {
              error: `مقدار تحویلی «${item.itemName}» حداکثر می‌تواند ۱۰٪ بیشتر از مقدار تاییدشده (${maxAllowed} ${item.unit}) باشد`,
            },
            { status: 400 }
          );
        }
        totalDeliveredQty += deliveredQty;
      }

      if (totalDeliveredQty <= 0) {
        return NextResponse.json(
          { error: "مجموع مقدار تحویلی باید بیشتر از صفر باشد" },
          { status: 400 }
        );
      }

      const txResult = await prisma.$transaction(async (tx) => {
        const lockRes = await tx.fuelRequest.updateMany({
          where: { id, status: "PENDING_WAREHOUSE" },
          data: {
            status: "DELIVERED",
            deliveredById: user.id,
            deliveredAt: new Date(),
            deliveredJalaliDate: today,
            driverOrReceiverName:
              body.driverOrReceiverName !== undefined
                ? String(body.driverOrReceiverName || "").trim() || null
                : existing.driverOrReceiverName,
            machineInfo:
              body.machineInfo !== undefined
                ? String(body.machineInfo || "").trim() || null
                : existing.machineInfo,
            receiverSignatureDataUrl:
              typeof body.receiverSignatureDataUrl === "string" &&
              body.receiverSignatureDataUrl.startsWith("data:image/")
                ? body.receiverSignatureDataUrl
                : null,
            warehouseNotes: body.warehouseNotes ? String(body.warehouseNotes).trim() : null,
          },
        });
        if (lockRes.count !== 1) return null;

        const deliveredItemsData: Array<{ description: string; quantity: number; unit: string }> = [];
        for (const item of existing.items) {
          const defaultQty = item.approvedQty ?? item.requestedQty;
          const deliveredQty = deliveredMap.has(item.id)
            ? deliveredMap.get(item.id)!
            : defaultQty;
          await tx.fuelRequestItem.update({
            where: { id: item.id },
            data: { deliveredQty },
          });
          if (deliveredQty > 0) {
            deliveredItemsData.push({
              description: item.itemName,
              quantity: deliveredQty,
              unit: item.unit,
            });
          }
        }

        const updatedReq = await tx.fuelRequest.findUnique({
          where: { id },
          include: { recipient: true, items: true },
        });
        if (!updatedReq) return null;

        let exitPermit: { id: string; permitNumber: string } | null = null;
        if (issueExitPermit && deliveredItemsData.length > 0) {
          const permitNumber = await nextDocumentNumber(tx, "EXIT");
          const createdPermit = await tx.exitPermit.create({
            data: {
              permitNumber,
              jalaliDate: today,
              sourceType: "FUEL",
              sourceReference: existing.requestNumber,
              fuelRequestId: id,
              issuedById: user.id,
              delivererName: user.fullName,
              receiverName:
                updatedReq.driverOrReceiverName || existing.recipient.name,
              receiverSignatureDataUrl: updatedReq.receiverSignatureDataUrl,
              driverOrCarrier:
                body.exitDriverOrCarrier?.trim() ||
                updatedReq.driverOrReceiverName ||
                existing.recipient.name,
              vehicleType:
                body.exitVehicleType?.trim() || updatedReq.machineInfo || null,
              plateNumber: body.exitPlateNumber?.trim() || null,
              destinationCompany:
                body.exitDestinationCompany?.trim() || existing.recipient.name,
              siteSupervisorName: existing.approvedBy?.fullName || null,
              siteSupervisorSigDataUrl: existing.approvedBy?.signatureDataUrl || null,
              status: "PENDING_SECURITY",
              notes: updatedReq.warehouseNotes || null,
              items: {
                create: deliveredItemsData.map((it, idx) => ({
                  rowNumber: idx + 1,
                  description: it.description,
                  quantity: it.quantity,
                  unit: it.unit,
                })),
              },
            },
          });
          exitPermit = { id: createdPermit.id, permitNumber: createdPermit.permitNumber };
        }

        await tx.auditLog.create({
          data: {
            entityType: "SYSTEM",
            entityId: existing.requestNumber,
            userId: user.id,
            action: "FUEL_DELIVER",
            details: `تحویل سوخت (${existing.requestNumber}) برای «${existing.recipient.name}» توسط ${user.fullName}${exitPermit ? ` — برگ خروج ${exitPermit.permitNumber}` : ""}`,
            jalaliDateTime,
          },
        });

        return { updatedReq, exitPermit };
      });

      if (!txResult) {
        return NextResponse.json(
          { error: "این درخواست قبلاً تحویل شده یا وضعیت آن تغییر کرده است" },
          { status: 409 }
        );
      }

      const updated = txResult.updatedReq;
      const itemsSummary = updated.items
        .map((i) => `${i.itemName} (${i.deliveredQty ?? 0} ${i.unit})`)
        .join("، ");

      await sendNotifications({
        userIds: [existing.requesterId],
        excludeUserId: user.id,
        title: `تحویل سوخت انجام شد (${existing.requestNumber})`,
        message: `مقدار ${itemsSummary} برای «${existing.recipient.name}» توسط انبار تحویل داده شد و در کاردکس ثبت گردید.`,
        link: `/fuel/${id}`,
      });

      if (txResult.exitPermit) {
        await sendNotifications({
          roles: ["SECURITY", "ADMIN", "SITE_SUPERVISOR"],
          excludeUserId: user.id,
          title: `برگ خروج سوخت منتظر تایید حراست (${txResult.exitPermit.permitNumber})`,
          message: `${user.fullName} برگ خروج ${txResult.exitPermit.permitNumber} (مربوط به ${existing.requestNumber}) را صادر کرد و منتظر تایید حراست است.`,
          link: `/exit-permits/${txResult.exitPermit.id}`,
        });
      }

      return NextResponse.json({ request: updated, exitPermit: txResult.exitPermit });
    }

    return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
  } catch (err) {
    console.error("Fuel PATCH error:", err);
    return NextResponse.json({ error: "خطا در پردازش درخواست سوخت" }, { status: 500 });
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
  const existing = await prisma.fuelRequest.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "درخواست سوخت یافت نشد" }, { status: 404 });
  }

  const isManager = ["ADMIN", "SITE_SUPERVISOR"].includes(user.role);
  const isOwnerBeforeApproval =
    existing.requesterId === user.id && existing.status === "PENDING_SUPERVISOR";
  if (!isManager && !isOwnerBeforeApproval) {
    return NextResponse.json(
      { error: "شما مجاز به حذف این درخواست سوخت نیستید" },
      { status: 403 }
    );
  }

  const jalaliDateTime = toJalaliDateTime();
  await prisma.$transaction(async (tx) => {
    await tx.fuelRequest.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        entityType: "SYSTEM",
        entityId: existing.requestNumber,
        userId: user.id,
        action: "FUEL_DELETE",
        details: `حذف درخواست سوخت (${existing.requestNumber}) توسط ${user.fullName}`,
        jalaliDateTime,
      },
    });
  });

  return NextResponse.json({ ok: true });
}
