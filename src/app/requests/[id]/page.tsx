"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Edit3,
  History,
  MoreVertical,
  PackageCheck,
  Plus,
  Printer,
  Shield,
  ShoppingCart,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { PurchaseStatusBadge, RequestStatusBadge } from "@/components/StatusBadge";
import { SignaturePad } from "@/components/SignaturePad";
import { SmartBackButton } from "@/components/SmartBackButton";
import { CustomBuyerPanel } from "@/components/CustomBuyerPanel";
import { WorkflowStepper } from "@/components/WorkflowStepper";
import { ROLE_LABELS } from "@/lib/constants";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface RequestItem {
  id: string;
  rowNumber: number;
  description: string;
  unit: string;
  requestedQty: number;
  approvedQty: number | null;
  availableQty: number;
  shortageQty: number;
  receivedFromPurchaseQty: number;
  deliveredQty: number;
  notes: string | null;
  warehouseNotes: string | null;
  imageUrl?: string | null;
}

interface DeliveryItem {
  id: string;
  quantity: number;
  materialRequestItemId: string;
  materialRequestItem: { id: string; rowNumber: number; description: string; unit: string };
}

interface Delivery {
  id: string;
  deliveryNumber: string;
  receiverName: string;
  confirmationMethod: string;
  receiverSignatureDataUrl: string | null;
  status: string;
  jalaliDate: string;
  confirmedJalaliDate: string | null;
  notes: string | null;
  deliveredBy: { fullName: string };
  confirmedBy: { fullName: string } | null;
  items: DeliveryItem[];
}

interface Approval {
  id: string;
  role: string;
  signerName: string;
  action: string;
  comment: string | null;
  signatureDataUrl: string | null;
  verificationCode: string;
  jalaliDateTime: string;
}

interface AuditEntry {
  id: string;
  action: string;
  details: string;
  jalaliDateTime: string;
  user: { fullName: string; role: string };
}

interface LinkedExitPermit {
  id: string;
  permitNumber: string;
  jalaliDate?: string | null;
  status: string;
  receiverName?: string | null;
  driverOrCarrier?: string | null;
  vehicleType?: string | null;
  plateNumber?: string | null;
  destinationCompany?: string | null;
  securityJalaliDateTime?: string | null;
  items?: Array<{
    id?: string;
    description: string;
    quantity: number;
    unit: string;
  }>;
}

interface RequestDetail {
  id: string;
  requestNumber: string;
  documentCode: string;
  jalaliDate: string;
  status: string;
  receiverName: string | null;
  notes: string | null;
  rejectionReason: string | null;
  requesterId: string;
  isArchived?: boolean;
  canModify?: boolean;
  canArchive?: boolean;
  canAssignBuyer?: boolean;
  customBuyerEnabled?: boolean;
  assignedBuyerId?: string | null;
  assignedBuyer?: { id: string; fullName: string; role?: string } | null;
  assignedBuyerBy?: { id: string; fullName: string } | null;
  assignedBuyerNote?: string | null;
  department: { id: string; name: string };
  requester: { id: string; fullName: string; phone: string | null };
  items: RequestItem[];
  approvals: Approval[];
  deliveries: Delivery[];
  purchaseRequest: {
    id: string;
    purchaseNumber: string;
    status: string;
    jalaliDate: string;
    items: Array<{
      id: string;
      description: string;
      unit: string;
      requiredQty: number;
      purchasedQty: number;
      receivedByWarehouseQty: number;
    }>;
  } | null;
  auditLogs: AuditEntry[];
  exitPermits?: LinkedExitPermit[];
}

export default function RequestDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [user, setUser] = useState<AuthUser | null>(null);
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [exitPermits, setExitPermits] = useState<LinkedExitPermit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Supervisor Review State
  const [reviewComment, setReviewComment] = useState("");
  const [approvedQtys, setApprovedQtys] = useState<Record<string, string>>({});
  const [showDirectFinanceFields, setShowDirectFinanceFields] = useState(false);
  const [directSupplierName, setDirectSupplierName] = useState("");
  const [directInvoiceNumber, setDirectInvoiceNumber] = useState("");
  const [directTotalAmount, setDirectTotalAmount] = useState("");

  // Stage Edit (Warehouse Check Edit) Modal State — ADMIN & SITE_SUPERVISOR only
  const [showStageEditModal, setShowStageEditModal] = useState(false);
  const [stageEditAvail, setStageEditAvail] = useState<Record<string, string>>({});
  const [stageEditNotes, setStageEditNotes] = useState<Record<string, string>>({});
  const [stageEditShortageActions, setStageEditShortageActions] = useState<
    Record<string, "PURCHASE" | "CANCEL_NO_PURCHASE" | "SUBSTITUTE">
  >({});
  const [stageEditSubstituteNotes, setStageEditSubstituteNotes] = useState<
    Record<string, string>
  >({});
  const [stageEditGeneralNote, setStageEditGeneralNote] = useState("");
  const [stageSendDirect, setStageSendDirect] = useState(true);
  const [showMoreActions, setShowMoreActions] = useState(false);

  // Warehouse Check State
  const [purchaseMode, setPurchaseMode] = useState<"INDIVIDUAL" | "CONSOLIDATE">("INDIVIDUAL");
  const [availableQtys, setAvailableQtys] = useState<Record<string, string>>({});
  const [shortageActionsMap, setShortageActionsMap] = useState<
    Record<string, "PURCHASE" | "CANCEL_NO_PURCHASE" | "SUBSTITUTE">
  >({});
  const [substituteNotesMap, setSubstituteNotesMap] = useState<Record<string, string>>({});
  const [warehouseNotesMap, setWarehouseNotesMap] = useState<Record<string, string>>({});
  const [warehouseGeneralNotes, setWarehouseGeneralNotes] = useState("");

  // Edit Request Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editNotes, setEditNotes] = useState("");
  const [editReceiver, setEditReceiver] = useState("");
  const [editPriority, setEditPriority] = useState<"NORMAL" | "URGENT" | "CRITICAL">("NORMAL");
  const [editItems, setEditItems] = useState<
    Array<{
      id: string;
      description: string;
      unit: string;
      requestedQty: string;
      approvedQty: string;
      notes: string;
      imageUrl: string | null;
    }>
  >([]);

  // Warehouse Delivery State
  const [deliveryQtys, setDeliveryQtys] = useState<Record<string, string>>({});
  const [deliveryReceiver, setDeliveryReceiver] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState<
    "ON_SCREEN_SIGNATURE" | "REQUESTER_PANEL"
  >("ON_SCREEN_SIGNATURE");
  const [receiverSignature, setReceiverSignature] = useState<string | null>(null);
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [closeAfterDelivery, setCloseAfterDelivery] = useState(false);
  const [issueExitPermit, setIssueExitPermit] = useState(false);
  const [exitDriverOrCarrier, setExitDriverOrCarrier] = useState("");
  const [exitVehicleType, setExitVehicleType] = useState("");
  const [exitPlateNumber, setExitPlateNumber] = useState("");
  const [exitDestinationCompany, setExitDestinationCompany] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, reqRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch(`/api/requests/${id}`),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user);
      }

      if (!reqRes.ok) {
        const errData = await reqRes.json().catch(() => ({}));
        setError(errData.error || "خطا در دریافت اطلاعات درخواست");
        setLoading(false);
        return;
      }

      const reqData = await reqRes.json();
      const r: RequestDetail = reqData.request;
      setRequest(r);
      const linkedPermits = Array.isArray(reqData.exitPermits)
        ? reqData.exitPermits
        : Array.isArray(r?.exitPermits)
        ? r.exitPermits
        : [];
      setExitPermits(linkedPermits);
      setDeliveryReceiver(r.receiverName || r.requester.fullName);

      const appInit: Record<string, string> = {};
      const availInit: Record<string, string> = {};
      const delInit: Record<string, string> = {};

      const pendingByItem: Record<string, number> = {};
      for (const del of r.deliveries) {
        if (del.status === "PENDING_CONFIRMATION") {
          for (const di of del.items) {
            pendingByItem[di.materialRequestItemId] =
              (pendingByItem[di.materialRequestItemId] || 0) + di.quantity;
          }
        }
      }

      for (const item of r.items) {
        appInit[item.id] = String(item.approvedQty ?? item.requestedQty);
        availInit[item.id] = String(item.approvedQty ?? item.requestedQty);
        const readyNow = Math.max(
          0,
          item.availableQty +
            item.receivedFromPurchaseQty -
            item.deliveredQty -
            (pendingByItem[item.id] || 0)
        );
        delInit[item.id] = readyNow > 0 ? String(readyNow) : "0";
      }
      setApprovedQtys(appInit);
      setAvailableQtys(availInit);
      setDeliveryQtys(delInit);
    } catch {
      setError("خطا در ارتباط با سرور هنگام دریافت اطلاعات درخواست");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleReview(
    decision: "APPROVE" | "REJECT" | "APPROVE_DIRECT_FINANCE"
  ) {
    if (!request) return;
    if (
      decision === "APPROVE_DIRECT_FINANCE" &&
      !window.confirm(
        "با این گزینه، درخواست تایید و مختومه شده، امضای انباردار و سرپرست روی برگه درج و مستقیماً برای امور مالی ارسال می‌شود (بدون گردش انبار و خرید). ادامه می‌دهید؟"
      )
    ) {
      return;
    }
    setBusy(true);
    setActionMsg("");
    setError("");
    try {
      const itemAdjustments =
        request.status === "PENDING_SITE_SUPERVISOR" ||
        decision === "APPROVE_DIRECT_FINANCE"
          ? request.items.map((i) => ({
              itemId: i.id,
              approvedQty: Number(approvedQtys[i.id] ?? i.requestedQty),
            }))
          : undefined;

      const res = await fetch(`/api/requests/${request.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          comment: reviewComment.trim() || undefined,
          itemAdjustments,
          ...(decision === "APPROVE_DIRECT_FINANCE"
            ? {
                directSupplierName: directSupplierName.trim() || undefined,
                directInvoiceNumber: directInvoiceNumber.trim() || undefined,
                directTotalAmount: directTotalAmount.trim()
                  ? Number(directTotalAmount)
                  : undefined,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت تصمیم");
      } else {
        setActionMsg(
          decision === "APPROVE_DIRECT_FINANCE"
            ? `درخواست تایید و مختومه شد و برگه خرید ${toPersianDigits(
                data.purchaseRequest?.purchaseNumber || ""
              )} با امضاهای کامل مستقیماً به بخش امور مالی ارسال گردید.`
            : decision === "APPROVE"
            ? "درخواست با موفقیت تایید شد."
            : "درخواست رد شد."
        );
        setReviewComment("");
        setShowDirectFinanceFields(false);
        setDirectSupplierName("");
        setDirectInvoiceNumber("");
        setDirectTotalAmount("");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  function openStageEditModal() {
    if (!request) return;
    const availInit: Record<string, string> = {};
    const notesInit: Record<string, string> = {};
    const shortageActInit: Record<string, "PURCHASE" | "CANCEL_NO_PURCHASE" | "SUBSTITUTE"> = {};
    const subNotesInit: Record<string, string> = {};
    for (const item of request.items) {
      availInit[item.id] = String(item.availableQty);
      notesInit[item.id] = item.warehouseNotes || "";
      shortageActInit[item.id] = "PURCHASE";
      subNotesInit[item.id] = "";
    }
    setStageEditAvail(availInit);
    setStageEditNotes(notesInit);
    setStageEditShortageActions(shortageActInit);
    setStageEditSubstituteNotes(subNotesInit);
    setStageEditGeneralNote("");
    setStageSendDirect(true);
    setShowStageEditModal(true);
  }

  async function handleSaveStageEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true);
    setError("");
    setActionMsg("");
    try {
      const items = request.items.map((item) => ({
        itemId: item.id,
        availableQty: Number(stageEditAvail[item.id] ?? item.availableQty),
        warehouseNotes: (stageEditNotes[item.id] ?? "").trim(),
        shortageAction: stageEditShortageActions[item.id] || "PURCHASE",
        substituteNote: stageEditSubstituteNotes[item.id]?.trim() || undefined,
      }));
      const res = await fetch(`/api/requests/${request.id}/warehouse-check`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sendDirectlyToProcurement: stageSendDirect,
          notes: stageEditGeneralNote.trim() || undefined,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ویرایش مرحله بررسی انبار");
      } else {
        setShowStageEditModal(false);
        setActionMsg(
          data.purchaseRequest
            ? `مرحله بررسی انبار اصلاح شد و برگه خرید ${toPersianDigits(
                data.purchaseRequest.purchaseNumber
              )} همگام‌سازی/صادر گردید.`
            : "مرحله بررسی انبار با موفقیت اصلاح شد."
        );
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleWarehouseCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true);
    setActionMsg("");
    setError("");
    try {
      const items = request.items.map((i) => ({
        itemId: i.id,
        availableQty: Number(availableQtys[i.id] ?? 0),
        warehouseNotes: warehouseNotesMap[i.id]?.trim() || undefined,
        shortageAction: shortageActionsMap[i.id] || "PURCHASE",
        substituteNote: substituteNotesMap[i.id]?.trim() || undefined,
      }));
      const res = await fetch(`/api/requests/${request.id}/warehouse-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchaseMode,
          notes: warehouseGeneralNotes.trim() || undefined,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت بررسی انبار");
      } else {
        setActionMsg(
          data.purchaseRequest
            ? `بررسی انبار ثبت شد و برگه خرید ${toPersianDigits(
                data.purchaseRequest.purchaseNumber
              )} جهت تایید نهایی سرپرست کارگاه ارسال گردید.`
            : data.awaitingConsolidation
            ? "بررسی انبار ثبت شد و اقلام کسری در صف انتظار تجمیع انبار قرار گرفتند."
            : "بررسی انبار ثبت شد. همه اقلام آماده تحویل هستند."
        );
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDelivery(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true);
    setActionMsg("");
    setError("");
    try {
      const itemsToDeliver = request.items
        .map((i) => ({
          materialRequestItemId: i.id,
          quantity: Number(deliveryQtys[i.id] || 0),
        }))
        .filter((x) => x.quantity > 0);

      if (itemsToDeliver.length === 0) {
        setError("حداقل یک قلم با مقدار بیشتر از صفر برای تحویل انتخاب کنید.");
        setBusy(false);
        return;
      }

      const res = await fetch(`/api/requests/${request.id}/deliveries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverName: deliveryReceiver.trim(),
          confirmationMethod: deliveryMethod,
          receiverSignatureDataUrl:
            deliveryMethod === "ON_SCREEN_SIGNATURE" ? receiverSignature : null,
          notes: deliveryNotes.trim() || undefined,
          items: itemsToDeliver,
          closeRequestAfterDelivery: closeAfterDelivery,
          issueExitPermit,
          exitDriverOrCarrier: issueExitPermit ? exitDriverOrCarrier.trim() || undefined : undefined,
          exitVehicleType: issueExitPermit ? exitVehicleType.trim() || undefined : undefined,
          exitPlateNumber: issueExitPermit ? exitPlateNumber.trim() || undefined : undefined,
          exitDestinationCompany: issueExitPermit ? exitDestinationCompany.trim() || undefined : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت حواله تحویل");
      } else {
        setActionMsg(
          data.exitPermit
            ? `حواله تحویل ${toPersianDigits(
                data.delivery.deliveryNumber
              )} و برگ خروج ${toPersianDigits(
                data.exitPermit.permitNumber
              )} (جهت تایید حراست) با موفقیت ثبت شدند.`
            : `حواله تحویل ${toPersianDigits(
                data.delivery.deliveryNumber
              )} با موفقیت ثبت شد.`
        );
        setReceiverSignature(null);
        setDeliveryNotes("");
        setCloseAfterDelivery(false);
        setIssueExitPermit(false);
        setExitDriverOrCarrier("");
        setExitVehicleType("");
        setExitPlateNumber("");
        setExitDestinationCompany("");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelivery(deliveryId: string) {
    setBusy(true);
    setError("");
    setActionMsg("");
    try {
      const res = await fetch(`/api/deliveries/${deliveryId}/confirm`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در تایید دریافت");
      } else {
        setActionMsg("دریافت کالا با موفقیت تایید شد.");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  function openEditModal() {
    if (!request) return;
    setEditReceiver(request.receiverName || "");
    setEditNotes(request.notes || "");
    setEditPriority(
      ((request as unknown as { priority?: string }).priority as
        | "NORMAL"
        | "URGENT"
        | "CRITICAL") || "NORMAL"
    );
    setEditItems(
      request.items.map((i) => ({
        id: i.id,
        description: i.description,
        unit: i.unit,
        requestedQty: String(i.requestedQty),
        approvedQty: String(i.approvedQty ?? i.requestedQty),
        notes: i.notes || "",
        imageUrl: i.imageUrl || null,
      }))
    );
    setShowEditModal(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true);
    setError("");
    try {
      const isPostApproval = ![
        "PENDING_UNIT_SUPERVISOR",
        "PENDING_SUPPORT_SUPERVISOR",
        "PENDING_SITE_SUPERVISOR",
      ].includes(request.status);
      const res = await fetch(`/api/requests/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverName: editReceiver,
          notes: editNotes,
          priority: editPriority,
          items: editItems.map((it) => ({
            id: it.id,
            description: it.description,
            unit: it.unit,
            requestedQty: Number(it.requestedQty),
            notes: it.notes.trim(),
            imageUrl: it.imageUrl,
            ...(isPostApproval ? { approvedQty: Number(it.approvedQty) } : {}),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ویرایش درخواست");
      } else {
        setShowEditModal(false);
        setActionMsg("تغییرات درخواست با موفقیت ذخیره و وضعیت پرونده بازمحاسبه شد.");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseWithDeliveredQty() {
    if (!request) return;
    if (
      !window.confirm(
        "مقدار تاییدشده نهایی تمام اقلام به مقدار تحویل‌شده فعلی تعدیل و پرونده به‌صورت کامل «مختومه» می‌شود. مطمئن هستید؟"
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    setActionMsg("");
    try {
      const res = await fetch(`/api/requests/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closeWithDeliveredQty: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در مختومه کردن پرونده");
      } else {
        setActionMsg("پرونده با مقدار تحویل‌شده فعلی تعدیل و مختومه (تکمیل) شد.");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveToggle() {
    if (!request) return;
    setBusy(true);
    const res = await fetch(`/api/requests/${request.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: !request.isArchived }),
    });
    setBusy(false);
    if (res.ok) {
      setActionMsg(
        !request.isArchived ? "درخواست به آرشیو منتقل شد." : "درخواست از آرشیو خارج شد."
      );
      await loadAll();
    }
  }

  async function handleDeleteRequest() {
    if (!request) return;
    if (
      !window.confirm(
        `آیا از حذف کامل درخواست ${toPersianDigits(request.requestNumber)} مطمئن هستید؟`
      )
    )
      return;
    setBusy(true);
    const res = await fetch(`/api/requests/${request.id}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      router.replace("/requests");
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "خطا در حذف درخواست");
    }
  }

  const canReview =
    user &&
    request &&
    ((request.status === "PENDING_UNIT_SUPERVISOR" &&
      (user.role === "ADMIN" ||
        user.role === "SITE_SUPERVISOR" ||
        (user.role === "UNIT_SUPERVISOR" &&
          user.departmentId === request.department.id))) ||
      (request.status === "PENDING_SUPPORT_SUPERVISOR" &&
        (user.role === "ADMIN" ||
          user.role === "SITE_SUPERVISOR" ||
          user.role === "SUPPORT_SUPERVISOR")) ||
      (request.status === "PENDING_SITE_SUPERVISOR" &&
        (user.role === "ADMIN" || user.role === "SITE_SUPERVISOR")));

  const canWarehouseCheck =
    user &&
    request &&
    request.status === "PENDING_WAREHOUSE_REVIEW" &&
    (user.role === "WAREHOUSE_SUPERVISOR" ||
      user.role === "SITE_SUPERVISOR" ||
      user.role === "ADMIN");

  const pendingByItem: Record<string, number> = {};
  if (request) {
    for (const del of request.deliveries) {
      if (del.status === "PENDING_CONFIRMATION") {
        for (const di of del.items) {
          pendingByItem[di.materialRequestItemId] =
            (pendingByItem[di.materialRequestItemId] || 0) + di.quantity;
        }
      }
    }
  }

  const hasReadyToDeliver =
    request &&
    ![
      "PENDING_UNIT_SUPERVISOR",
      "PENDING_SUPPORT_SUPERVISOR",
      "PENDING_SITE_SUPERVISOR",
      "PENDING_WAREHOUSE_REVIEW",
      "REJECTED",
      "COMPLETED",
    ].includes(request.status) &&
    request.items.some(
      (i) =>
        i.availableQty +
          i.receivedFromPurchaseQty -
          i.deliveredQty -
          (pendingByItem[i.id] || 0) >
        0.0001
    );

  const canDeliver =
    user &&
    hasReadyToDeliver &&
    (user.role === "WAREHOUSE_SUPERVISOR" ||
      user.role === "SITE_SUPERVISOR" ||
      user.role === "ADMIN");

  return (
    <AppShell
      title={
        request
          ? `درخواست کالا ${toPersianDigits(request.requestNumber)}`
          : "جزئیات درخواست کالا"
      }
    >
      {loading ? (
        <div className="h-64 rounded-2xl bg-slate-200 animate-pulse" />
      ) : !request ? (
        <div className="bg-red-50 border border-red-200 text-red-700 p-6 rounded-2xl text-sm font-semibold">
          {error || "درخواست یافت نشد"}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <SmartBackButton fallbackHref="/requests" label="بازگشت" variant="pill" />
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {error}
            </div>
          )}
          {actionMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {actionMsg}
            </div>
          )}

          {/* Visual 5-Stage Progress Stepper */}
          <WorkflowStepper
            status={request.status}
            hasPurchase={Boolean(request.purchaseRequest)}
          />

          {/* Header Summary Card */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    شماره درخواست: {toPersianDigits(request.requestNumber)}
                  </h2>
                  <RequestStatusBadge status={request.status} />
                </div>
                <div className="text-xs text-slate-500">
                  کد سند: <span dir="ltr">{request.documentCode}</span> | تاریخ شمسی:{" "}
                  <strong className="text-slate-700">
                    {formatJalaliPersian(request.jalaliDate)}
                  </strong>
                </div>
              </div>

              {/* Clean, Mobile-Friendly Header Actions */}
              {(() => {
                const isSuperEditor = Boolean(
                  user && ["ADMIN", "SITE_SUPERVISOR"].includes(user.role)
                );
                const isBeforeSite = [
                  "PENDING_UNIT_SUPERVISOR",
                  "PENDING_SUPPORT_SUPERVISOR",
                  "PENDING_SITE_SUPERVISOR",
                ].includes(request.status);
                const isRequesterBeforeSite = Boolean(
                  user &&
                    user.role === "REQUESTER" &&
                    request.requesterId === user.id &&
                    isBeforeSite
                );
                const canEdit = Boolean(
                  request.canModify || isSuperEditor || isRequesterBeforeSite
                );
                const canDelete = Boolean(request.canModify || isSuperEditor);
                const canStageEdit = Boolean(
                  isSuperEditor &&
                    [
                      "READY_FOR_DELIVERY",
                      "PARTIAL_STOCK_AND_PURCHASE",
                      "WAITING_FOR_PURCHASE",
                      "PARTIALLY_DELIVERED",
                      "COMPLETED",
                    ].includes(request.status)
                );
                const hasMoreMenu = Boolean(
                  canEdit || canDelete || request.canArchive || canStageEdit
                );
                const showPurchaseLink = Boolean(
                  request.purchaseRequest &&
                    user &&
                    [
                      "ADMIN",
                      "SITE_SUPERVISOR",
                      "WAREHOUSE_SUPERVISOR",
                      "PROCUREMENT",
                    ].includes(user.role)
                );

                return (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                    <div
                      className={`grid gap-2 w-full sm:w-auto sm:flex ${
                        showPurchaseLink || canEdit ? "grid-cols-2" : "grid-cols-1"
                      }`}
                    >
                      <Link
                        href={`/requests/${request.id}/print`}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition shadow-sm"
                      >
                        <Printer className="w-4 h-4 shrink-0" />
                        <span className="truncate">چاپ رسمی</span>
                      </Link>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={openEditModal}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold transition cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4 shrink-0" />
                          <span className="truncate">ویرایش درخواست</span>
                        </button>
                      )}

                      {showPurchaseLink && request.purchaseRequest && (
                        <Link
                          href={`/purchases/${request.purchaseRequest.id}`}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold transition"
                        >
                          <ShoppingCart className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            فرم خرید ({toPersianDigits(request.purchaseRequest.purchaseNumber)})
                          </span>
                        </Link>
                      )}
                    </div>

                    {hasMoreMenu && (
                      <div className="relative w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setShowMoreActions((p) => !p)}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4 shrink-0" />
                          عملیات و ویرایش
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              showMoreActions ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {showMoreActions && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setShowMoreActions(false)}
                            />
                            <div className="absolute right-0 sm:right-auto sm:left-0 mt-1.5 w-full sm:w-60 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-40 space-y-1 text-xs">
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowMoreActions(false);
                                    openEditModal();
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-sky-50 text-sky-800 font-bold cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4 shrink-0" />
                                  ویرایش اقلام و مشخصات
                                </button>
                              )}
                              {canStageEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowMoreActions(false);
                                    openStageEditModal();
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-purple-50 text-purple-800 font-bold cursor-pointer"
                                >
                                  <PackageCheck className="w-4 h-4 shrink-0" />
                                  ویرایش مرحله انبار / اصلاح خرید
                                </button>
                              )}
                              {isSuperEditor &&
                                request.status === "PARTIALLY_DELIVERED" && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setShowMoreActions(false);
                                      handleCloseWithDeliveredQty();
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-emerald-50 text-emerald-800 font-bold cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    مختومه کردن با مقدار تحویل‌شده فعلی
                                  </button>
                                )}
                              {request.canArchive && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setShowMoreActions(false);
                                    handleArchiveToggle();
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-amber-50 text-amber-800 font-bold cursor-pointer"
                                >
                                  <Archive className="w-4 h-4 shrink-0" />
                                  {request.isArchived ? "خروج از آرشیو" : "انتقال به آرشیو"}
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setShowMoreActions(false);
                                    handleDeleteRequest();
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-red-50 text-red-700 font-bold cursor-pointer border-t border-slate-100 mt-1 pt-2.5"
                                >
                                  <Trash2 className="w-4 h-4 shrink-0" />
                                  حذف کامل درخواست
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 pt-3 text-xs">
              <div className="bg-slate-50 p-2.5 sm:p-3 rounded-xl">
                <span className="text-[11px] text-slate-500 block">واحد درخواست‌کننده</span>
                <strong className="text-slate-900 text-xs sm:text-sm mt-0.5 block truncate">
                  {request.department.name}
                </strong>
              </div>
              <div className="bg-slate-50 p-2.5 sm:p-3 rounded-xl">
                <span className="text-[11px] text-slate-500 block">درخواست‌کننده</span>
                <strong className="text-slate-900 text-xs sm:text-sm mt-0.5 block truncate">
                  {request.requester.fullName}
                </strong>
              </div>
              <div className="bg-slate-50 p-2.5 sm:p-3 rounded-xl col-span-2 sm:col-span-1">
                <span className="text-[11px] text-slate-500 block">تحویل‌گیرنده پیش‌فرض</span>
                <strong className="text-slate-900 text-xs sm:text-sm mt-0.5 block truncate">
                  {request.receiverName || "—"}
                </strong>
              </div>
            </div>

            {request.notes && (
              <div className="mt-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950">
                <strong>توضیحات درخواست:</strong> {request.notes}
              </div>
            )}
            {(() => {
              const siteAp = [...request.approvals]
                .reverse()
                .find((a) => a.role === "SITE_SUPERVISOR" && a.comment?.trim());
              if (!siteAp || (request.status === "REJECTED" && siteAp.comment?.trim() === request.rejectionReason?.trim())) {
                return null;
              }
              return (
                <div className="mt-3 p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950">
                  <strong>یادداشت سرپرست کارگاه ({siteAp.signerName}):</strong>{" "}
                  <span className="whitespace-pre-wrap">{siteAp.comment}</span>
                </div>
              );
            })()}
            {request.rejectionReason && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                <strong>علت رد درخواست:</strong> {request.rejectionReason}
              </div>
            )}
          </div>

          {/* Custom Buyer Delegation Panel */}
          <CustomBuyerPanel
            entityType="request"
            entityId={request.id}
            canAssign={Boolean(request.canAssignBuyer)}
            customBuyerEnabled={Boolean(request.customBuyerEnabled)}
            assignedBuyer={request.assignedBuyer || null}
            assignedBuyerBy={request.assignedBuyerBy || null}
            assignedBuyerNote={request.assignedBuyerNote || null}
            onUpdated={loadAll}
          />

          {/* Pending Delivery Confirmations for Requester */}
          {user &&
            (user.id === request.requesterId ||
              user.role === "ADMIN" ||
              user.role === "SITE_SUPERVISOR") &&
            request.deliveries.some((d) => d.status === "PENDING_CONFIRMATION") && (
              <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 space-y-3">
                <h3 className="font-bold text-sm text-emerald-950 flex items-center gap-2">
                  <PackageCheck className="w-5 h-5 text-emerald-700" />
                  حواله‌های تحویل منتظر تایید دریافت شما
                </h3>
                {request.deliveries
                  .filter((d) => d.status === "PENDING_CONFIRMATION")
                  .map((del) => (
                    <div
                      key={del.id}
                      className="bg-white rounded-xl p-4 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="font-bold text-sm text-slate-900">
                          حواله {toPersianDigits(del.deliveryNumber)} — تحویل‌گیرنده: {del.receiverName}
                        </div>
                        <div className="text-slate-600">
                          اقلام:{" "}
                          {del.items
                            .map(
                              (di) =>
                                `${di.materialRequestItem.description} (${formatNumberFa(di.quantity)} ${di.materialRequestItem.unit})`
                            )
                            .join("، ")}
                        </div>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() => handleConfirmDelivery(del.id)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0 cursor-pointer"
                      >
                        تایید دریافت کالا
                      </button>
                    </div>
                  ))}
              </div>
            )}

          {/* Items Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-800">
              جدول اقلام و وضعیت کنترل ۰ تا ۱۰۰
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="p-3">ردیف</th>
                    <th className="p-3">شرح کالا</th>
                    <th className="p-3">واحد</th>
                    <th className="p-3">درخواستی</th>
                    <th className="p-3">تایید کارگاه</th>
                    <th className="p-3">موجود انبار</th>
                    <th className="p-3">کسری خرید</th>
                    <th className="p-3">رسید خرید</th>
                    <th className="p-3">تحویل‌شده</th>
                    <th className="p-3">آماده تحویل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {request.items.map((item) => {
                    const readyNow = Math.max(
                      0,
                      item.availableQty +
                        item.receivedFromPurchaseQty -
                        item.deliveredQty -
                        (pendingByItem[item.id] || 0)
                    );
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="p-3 font-bold">{toPersianDigits(item.rowNumber)}</td>
                        <td className="p-3">
                          <div className="flex items-start gap-2.5">
                            {item.imageUrl && (
                              <a
                                href={item.imageUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="shrink-0"
                                title="مشاهده عکس بزرگ قطعه"
                              >
                                <img
                                  src={item.imageUrl}
                                  alt={item.description}
                                  className="w-10 h-10 rounded-lg object-cover border border-slate-200 hover:scale-105 transition"
                                />
                              </a>
                            )}
                            <div>
                              <div className="font-semibold text-slate-900">{item.description}</div>
                              {item.notes && (
                                <div className="text-[11px] text-slate-500 mt-0.5">{item.notes}</div>
                              )}
                              {item.warehouseNotes && (
                                <div className="text-[11px] text-sky-700 mt-0.5">
                                  یادداشت انبار: {item.warehouseNotes}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-3">{item.unit}</td>
                        <td className="p-3 font-semibold">{formatNumberFa(item.requestedQty)}</td>
                        <td className="p-3 font-bold text-sky-800">
                          {item.approvedQty !== null ? formatNumberFa(item.approvedQty) : "—"}
                        </td>
                        <td className="p-3 text-emerald-700 font-semibold">
                          {formatNumberFa(item.availableQty)}
                        </td>
                        <td className="p-3 text-purple-700 font-semibold">
                          {formatNumberFa(item.shortageQty)}
                        </td>
                        <td className="p-3 text-indigo-700 font-semibold">
                          {formatNumberFa(item.receivedFromPurchaseQty)}
                        </td>
                        <td className="p-3 text-green-800 font-bold">
                          {formatNumberFa(item.deliveredQty)}
                        </td>
                        <td className="p-3">
                          {readyNow > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              {formatNumberFa(readyNow)}
                            </span>
                          ) : (
                            "۰"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Supervisor Review Action Panel */}
          {canReview && (
            <div className="bg-orange-50 border-2 border-orange-200 rounded-2xl p-5 space-y-4">
              <h3 className="font-bold text-sm text-orange-950 flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-orange-700" />
                پنل بررسی و تایید ({ROLE_LABELS[user.role]})
              </h3>

              {request.status === "PENDING_SITE_SUPERVISOR" && (
                <div className="bg-white rounded-xl border border-orange-200 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">
                    کنترل و اصلاح مقادیر اقلام (در صورت تغییر، در تاریخچه ثبت می‌شود):
                  </div>
                  {request.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-0 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          {toPersianDigits(item.rowNumber)}. {item.description}
                        </span>
                        <span className="text-slate-500 mr-2">
                          (درخواستی: {formatNumberFa(item.requestedQty)} {item.unit})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-slate-600">مقدار تاییدشده:</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          dir="ltr"
                          value={approvedQtys[item.id] ?? String(item.requestedQty)}
                          onChange={(e) =>
                            setApprovedQtys((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                        />
                        <span className="text-slate-600">{item.unit}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  توضیحات یا علت اصلاح / رد درخواست (اختیاری)
                </label>
                <input
                  type="text"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="توضیحات خود را وارد کنید..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-orange-300 bg-white text-sm"
                />
              </div>

              {user &&
                ["ADMIN", "SITE_SUPERVISOR"].includes(user.role) && (
                  <div className="bg-white/90 p-3.5 rounded-xl border border-indigo-200 space-y-2.5 text-xs">
                    <label className="flex items-center gap-2 font-bold text-indigo-950 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showDirectFinanceFields}
                        onChange={(e) =>
                          setShowDirectFinanceFields(e.target.checked)
                        }
                        className="w-4 h-4 accent-indigo-700 rounded"
                      />
                      تایید و مختومه کردن جهت ارسال مستقیم به امور مالی (بدون گردش انبار و خرید)
                    </label>

                    {showDirectFinanceFields && (
                      <div className="space-y-2.5 pt-2 border-t border-indigo-100">
                        <p className="text-[11px] text-indigo-800">
                          برگ درخواست و برگه خرید به‌صورت کامل (با درج خودکار امضای انباردار و سرپرست کارگاه) صادر و مستقیماً وارد کارتابل امور مالی می‌شود.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={directSupplierName}
                            onChange={(e) => setDirectSupplierName(e.target.value)}
                            placeholder="نام فروشنده / پیمانکار (اختیاری)"
                            className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={directInvoiceNumber}
                            onChange={(e) => setDirectInvoiceNumber(e.target.value)}
                            placeholder="شماره فاکتور (اختیاری)"
                            className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-left"
                          />
                          <input
                            type="number"
                            min="0"
                            dir="ltr"
                            value={directTotalAmount}
                            onChange={(e) => setDirectTotalAmount(e.target.value)}
                            placeholder="مبلغ کل به ریال (اختیاری)"
                            className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-left"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReview("APPROVE_DIRECT_FINANCE")}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold shadow cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          تایید، مختومه و ارسال مستقیم به امور مالی
                        </button>
                      </div>
                    )}
                  </div>
                )}

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  disabled={busy}
                  onClick={() => handleReview("APPROVE")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  تایید و ارسال به مرحله بعد
                </button>
                <button
                  disabled={busy}
                  onClick={() => handleReview("REJECT")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold shadow cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  رد درخواست
                </button>
              </div>
            </div>
          )}

          {/* Warehouse Stock Check Panel */}
          {canWarehouseCheck && (
            <form
              onSubmit={handleWarehouseCheck}
              className="bg-sky-50 border-2 border-sky-200 rounded-2xl p-5 space-y-4"
            >
              <div>
                <h3 className="font-bold text-sm text-sky-950 flex items-center gap-2">
                  <PackageCheck className="w-5 h-5 text-sky-700" />
                  بررسی موجودی انبار و تفکیک خودکار کسری خرید
                </h3>
                <p className="text-xs text-sky-800 mt-1">
                  مقدار موجود در انبار هر قلم را وارد کنید. مابقی به‌صورت خودکار به‌عنوان کسری وارد فرم «درخواست خرید» شده و برای مسئول خرید ارسال می‌گردد.
                </p>
              </div>

              <div className="space-y-2.5">
                {request.items.map((item) => {
                  const approved = item.approvedQty ?? item.requestedQty;
                  const avail = Math.min(
                    approved,
                    Math.max(0, Number(availableQtys[item.id] ?? 0))
                  );
                  const rawShortage = Math.max(0, Number((approved - avail).toFixed(2)));
                  const sAction = shortageActionsMap[item.id] || "PURCHASE";
                  const effectiveShortage =
                    sAction === "PURCHASE" ? rawShortage : 0;
                  return (
                    <div
                      key={item.id}
                      className="bg-white p-3.5 rounded-xl border border-sky-200 space-y-2.5 text-xs"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                        <div className="md:col-span-4">
                          <div className="font-bold text-slate-900">
                            {toPersianDigits(item.rowNumber)}. {item.description}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            تایید کارگاه: <strong>{formatNumberFa(approved)}</strong> {item.unit}
                          </div>
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-[11px] text-slate-600 mb-1">
                            مقدار موجود در انبار
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={approved}
                            dir="ltr"
                            value={availableQtys[item.id] ?? "0"}
                            onChange={(e) =>
                              setAvailableQtys((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                          />
                        </div>
                        <div className="md:col-span-2 text-center">
                          <span className="block text-[11px] text-slate-500">کسری خرید</span>
                          <span
                            className={`inline-block mt-1 px-2.5 py-0.5 rounded-full font-bold ${
                              effectiveShortage > 0
                                ? "bg-purple-100 text-purple-800"
                                : sAction === "CANCEL_NO_PURCHASE"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {sAction === "CANCEL_NO_PURCHASE"
                              ? "بدون خرید"
                              : sAction === "SUBSTITUTE"
                              ? "کالای جایگزین"
                              : `${formatNumberFa(effectiveShortage)} ${item.unit}`}
                          </span>
                        </div>
                        <div className="md:col-span-3">
                          <input
                            type="text"
                            value={warehouseNotesMap[item.id] || ""}
                            onChange={(e) =>
                              setWarehouseNotesMap((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="توضیح انباردار (اختیاری)"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      </div>

                      {/* Optional shortage / substitute decision bar */}
                      {(rawShortage > 0 || sAction !== "PURCHASE") && (
                        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50/80 p-2.5 rounded-lg">
                          <span className="text-[11px] font-bold text-slate-600 shrink-0">
                            وضعیت کسری / عدم موجودی:
                          </span>
                          <select
                            value={sAction}
                            onChange={(e) => {
                              const next = e.target.value as
                                | "PURCHASE"
                                | "CANCEL_NO_PURCHASE"
                                | "SUBSTITUTE";
                              setShortageActionsMap((prev) => ({
                                ...prev,
                                [item.id]: next,
                              }));
                              if (next === "SUBSTITUTE") {
                                setAvailableQtys((prev) => ({
                                  ...prev,
                                  [item.id]: String(approved),
                                }));
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold"
                          >
                            <option value="PURCHASE">ارسال کسری به فرآیند خرید</option>
                            <option value="CANCEL_NO_PURCHASE">
                              ناموجود — بدون نیاز به خرید (صرف‌نظر / بستن کسری)
                            </option>
                            <option value="SUBSTITUTE">
                              تحویل کالای جایگزین موجود در انبار (بدون خرید)
                            </option>
                          </select>

                          {sAction === "SUBSTITUTE" && (
                            <input
                              type="text"
                              value={substituteNotesMap[item.id] || ""}
                              onChange={(e) =>
                                setSubstituteNotesMap((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              placeholder="شرح کالای جایگزین (مثلاً: خودکار آبی به‌جای سبز)"
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-[11px]"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <input
                type="text"
                value={warehouseGeneralNotes}
                onChange={(e) => setWarehouseGeneralNotes(e.target.value)}
                placeholder="یادداشت کلی انباردار (اختیاری)"
                className="w-full px-3.5 py-2 rounded-xl border border-sky-200 bg-white text-xs"
              />

              {/* Purchase Mode Selector: hidden when total effective shortage is 0 */}
              {(() => {
                const totalEffectiveShortage = request.items.reduce((sum, item) => {
                  const approved = item.approvedQty ?? item.requestedQty;
                  const avail = Math.min(
                    approved,
                    Math.max(0, Number(availableQtys[item.id] ?? 0))
                  );
                  const rawShortage = Math.max(0, Number((approved - avail).toFixed(2)));
                  const sAction = shortageActionsMap[item.id] || "PURCHASE";
                  return sum + (sAction === "PURCHASE" ? rawShortage : 0);
                }, 0);

                return (
                  <>
                    {totalEffectiveShortage > 0 && (
                      <div className="bg-white p-3.5 rounded-xl border border-sky-200 space-y-2 text-xs">
                        <div className="font-bold text-slate-800">
                          نحوه صدور درخواست خرید (در صورت وجود کسری):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label
                            className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2 ${
                              purchaseMode === "INDIVIDUAL"
                                ? "bg-sky-50 border-sky-500 font-bold"
                                : "border-slate-200"
                            }`}
                          >
                            <input
                              type="radio"
                              name="purchaseMode"
                              checked={purchaseMode === "INDIVIDUAL"}
                              onChange={() => setPurchaseMode("INDIVIDUAL")}
                              className="mt-0.5 accent-sky-700"
                            />
                            <div>
                              <div>صدور تفکیکی مطابق همین برگ درخواست (پیش‌فرض)</div>
                              <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                                مستقیماً یک برگه خرید برای تایید سرپرست کارگاه صادر می‌شود
                              </div>
                            </div>
                          </label>

                          <label
                            className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2 ${
                              purchaseMode === "CONSOLIDATE"
                                ? "bg-purple-50 border-purple-500 font-bold"
                                : "border-slate-200"
                            }`}
                          >
                            <input
                              type="radio"
                              name="purchaseMode"
                              checked={purchaseMode === "CONSOLIDATE"}
                              onChange={() => setPurchaseMode("CONSOLIDATE")}
                              className="mt-0.5 accent-purple-700"
                            />
                            <div>
                              <div>انتقال به صف تجمیع انبار (تجمیع با سایر برگ‌ها)</div>
                              <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                                در تب «صف تجمیع انبار» با سایر درخواست‌ها یکجا خرید بزنید
                              </div>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="px-6 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold text-sm shadow cursor-pointer"
                    >
                      {totalEffectiveShortage > 0
                        ? "ثبت بررسی موجودی و ارسال جهت تایید خرید کارگاه"
                        : "ثبت بررسی موجودی (همه اقلام موجود / بدون نیاز به خرید)"}
                    </button>
                  </>
                );
              })()}
            </form>
          )}

          {/* Warehouse Immediate / Final Delivery Panel */}
          {canDeliver && (
            <form
              onSubmit={handleCreateDelivery}
              className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-bold text-sm text-emerald-950 flex items-center gap-2">
                <Truck className="w-5 h-5 text-emerald-700" />
                ثبت تحویل کالا به تحویل‌گیرنده (تحویل فوری / جزئی / نهایی)
              </h3>

              <div className="space-y-2">
                {request.items.map((item) => {
                  const readyNow = Math.max(
                    0,
                    item.availableQty +
                      item.receivedFromPurchaseQty -
                      item.deliveredQty -
                      (pendingByItem[item.id] || 0)
                  );
                  if (readyNow <= 0.0001) return null;
                  return (
                    <div
                      key={item.id}
                      className="bg-white p-3 rounded-xl border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <strong className="text-slate-900">
                          {toPersianDigits(item.rowNumber)}. {item.description}
                        </strong>
                        <span className="text-emerald-700 mr-2">
                          (آماده تحویل: {formatNumberFa(readyNow)} {item.unit})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span>مقدار این تحویل:</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={readyNow}
                          dir="ltr"
                          value={deliveryQtys[item.id] ?? "0"}
                          onChange={(e) =>
                            setDeliveryQtys((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="w-24 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                        />
                        <span>{item.unit}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    نام تحویل‌گیرنده *
                  </label>
                  <input
                    type="text"
                    required
                    value={deliveryReceiver}
                    onChange={(e) => setDeliveryReceiver(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    روش تایید تحویل
                  </label>
                  <select
                    value={deliveryMethod}
                    onChange={(e) =>
                      setDeliveryMethod(
                        e.target.value as "ON_SCREEN_SIGNATURE" | "REQUESTER_PANEL"
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-sm"
                  >
                    <option value="ON_SCREEN_SIGNATURE">
                      امضای حضوری روی صفحه گوشی/تبلت در لحظه تحویل
                    </option>
                    <option value="REQUESTER_PANEL">
                      ارسال برای تایید دیجیتال در پنل درخواست‌کننده
                    </option>
                  </select>
                </div>
              </div>

              {deliveryMethod === "ON_SCREEN_SIGNATURE" && (
                <div className="bg-white p-3.5 rounded-xl border border-emerald-200">
                  <SignaturePad
                    value={receiverSignature}
                    onChange={setReceiverSignature}
                    allowUpload={false}
                    height={130}
                    label="امضای تحویل‌گیرنده در لحظه تحویل کالا از انبار *"
                  />
                </div>
              )}

              <input
                type="text"
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="توضیحات حواله تحویل (اختیاری)"
                className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white text-xs"
              />

              {user && ["ADMIN", "SITE_SUPERVISOR"].includes(user.role) && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer select-none text-xs">
                  <input
                    type="checkbox"
                    checked={closeAfterDelivery}
                    onChange={(e) => setCloseAfterDelivery(e.target.checked)}
                    className="w-4 h-4 accent-amber-600 mt-0.5 rounded"
                  />
                  <div>
                    <div className="font-extrabold text-amber-950">
                      تعدیل مقدار نهایی به همین مقدار تحویلی و مختومه کردن کامل پرونده
                    </div>
                    <div className="text-[11px] text-amber-800 mt-0.5">
                      مثال: اگر ۵ عدد تایید شده ولی فقط ۳ عدد تحویل می‌دهید، با فعال کردن این گزینه پرونده با همان ۳ عدد «تکمیل و مختومه» می‌شود.
                    </div>
                  </div>
                </label>
              )}

              {/* Optional Exit Permit Toggle */}
              <div className="bg-white p-3.5 rounded-xl border border-emerald-200 space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={issueExitPermit}
                    onChange={(e) => setIssueExitPermit(e.target.checked)}
                    className="w-4 h-4 accent-emerald-700 rounded"
                  />
                  <span className="text-xs font-extrabold text-slate-800">
                    صدور برگ خروج کالا از کارگاه (ارسال به واحد حراست)
                  </span>
                </label>

                {issueExitPermit && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        حامل / راننده (توسط)
                      </label>
                      <input
                        type="text"
                        value={exitDriverOrCarrier}
                        onChange={(e) => setExitDriverOrCarrier(e.target.value)}
                        placeholder={deliveryReceiver || "نام حامل یا راننده"}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        نوع خودرو
                      </label>
                      <input
                        type="text"
                        value={exitVehicleType}
                        onChange={(e) => setExitVehicleType(e.target.value)}
                        placeholder="مثلاً: نیسان، وانت، کامیونت"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        شماره انتظامی (پلاک)
                      </label>
                      <input
                        type="text"
                        value={exitPlateNumber}
                        onChange={(e) => setExitPlateNumber(e.target.value)}
                        placeholder="مثلاً: ۱۲ ب ۳۴۵ ایران ۱۵"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        جهت (شرکت / پیمانکاری مقصد)
                      </label>
                      <input
                        type="text"
                        value={exitDestinationCompany}
                        onChange={(e) => setExitDestinationCompany(e.target.value)}
                        placeholder={request.department.name}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm shadow cursor-pointer"
              >
                ثبت حواله تحویل کالا
              </button>
            </form>
          )}

          {/* Linked Purchase Progress Card (visible to Requester without financials) */}
          {request.purchaseRequest && (
            <div className="bg-white rounded-2xl border border-purple-200 shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-purple-700" />
                  <h3 className="font-bold text-sm text-purple-950">
                    وضعیت تامین کسری — درخواست خرید{" "}
                    {toPersianDigits(request.purchaseRequest.purchaseNumber)}
                  </h3>
                </div>
                <PurchaseStatusBadge status={request.purchaseRequest.status} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {request.purchaseRequest.items.map((pi) => (
                  <div
                    key={pi.id}
                    className="p-2.5 rounded-xl bg-purple-50/50 border border-purple-100 flex items-center justify-between"
                  >
                    <span className="font-semibold text-slate-800">{pi.description}</span>
                    <span className="text-purple-800">
                      رسید انبار: <strong>{formatNumberFa(pi.receivedByWarehouseQty)}</strong> از{" "}
                      {formatNumberFa(pi.requiredQty)} {pi.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Deliveries History */}
          {request.deliveries.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <Truck className="w-4 h-4 text-emerald-700" />
                حواله‌های تحویل صادرشده ({toPersianDigits(request.deliveries.length)})
              </h3>
              <div className="space-y-2.5">
                {request.deliveries.map((del) => (
                  <div
                    key={del.id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">
                          {toPersianDigits(del.deliveryNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            del.status === "CONFIRMED"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {del.status === "CONFIRMED"
                            ? "تحویل نهایی و تاییدشده"
                            : "در انتظار تایید درخواست‌کننده"}
                        </span>
                        <span className="text-slate-500">
                          {formatJalaliPersian(del.jalaliDate)}
                        </span>
                      </div>
                      <div className="text-slate-600">
                        تحویل‌دهنده: {del.deliveredBy.fullName} | تحویل‌گیرنده:{" "}
                        <strong>{del.receiverName}</strong>
                      </div>
                      <div className="text-slate-700">
                        {del.items
                          .map(
                            (di) =>
                              `${di.materialRequestItem.description}: ${formatNumberFa(di.quantity)} ${di.materialRequestItem.unit}`
                          )
                          .join(" • ")}
                      </div>
                    </div>
                    {del.receiverSignatureDataUrl && (
                      <div className="shrink-0 bg-white border border-slate-200 rounded-lg p-1.5 text-center">
                        <img
                          src={del.receiverSignatureDataUrl}
                          alt="امضای تحویل‌گیرنده"
                          className="h-12 w-28 object-contain mx-auto"
                        />
                        <div className="text-[10px] text-slate-400">امضای تحویل‌گیرنده</div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Linked Exit Permits */}
          {exitPermits.length > 0 && (
            <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-700" />
                برگ‌های خروج کالا مرتبط ({toPersianDigits(exitPermits.length)})
              </h3>
              <div className="space-y-2.5">
                {exitPermits.map((ep) => {
                  const statusLabel =
                    ep.status === "APPROVED"
                      ? "تاییدشده توسط حراست"
                      : ep.status === "REJECTED"
                      ? "ردشده توسط حراست"
                      : "در انتظار تایید حراست";
                  const statusCls =
                    ep.status === "APPROVED"
                      ? "bg-emerald-100 text-emerald-800"
                      : ep.status === "REJECTED"
                      ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-800";
                  return (
                    <div
                      key={ep.id}
                      className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">
                            {toPersianDigits(ep.permitNumber)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusCls}`}>
                            {statusLabel}
                          </span>
                          {ep.jalaliDate && (
                            <span className="text-slate-500">
                              {formatJalaliPersian(ep.jalaliDate)}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                          {ep.receiverName && (
                            <span>
                              تحویل‌گیرنده: <strong>{ep.receiverName}</strong>
                            </span>
                          )}
                          {ep.driverOrCarrier && (
                            <span>
                              حامل/راننده: <strong>{ep.driverOrCarrier}</strong>
                            </span>
                          )}
                          {ep.vehicleType && (
                            <span>
                              خودرو: <strong>{ep.vehicleType}</strong>
                            </span>
                          )}
                          {ep.plateNumber && (
                            <span>
                              پلاک: <strong>{toPersianDigits(ep.plateNumber)}</strong>
                            </span>
                          )}
                        </div>
                        {Array.isArray(ep.items) && ep.items.length > 0 && (
                          <div className="text-slate-700">
                            {ep.items
                              .map(
                                (it) =>
                                  `${it.description}: ${formatNumberFa(it.quantity)} ${it.unit}`
                              )
                              .join(" • ")}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={`/exit-permits/${ep.id}/print`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          چاپ
                        </Link>
                        <Link
                          href={`/exit-permits/${ep.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                        >
                          مشاهده برگ خروج
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Approvals & Audit Log */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-800">امضاها و تاییدات ثبت‌شده</h3>
              <div className="space-y-2.5">
                {request.approvals.map((ap) => (
                  <div
                    key={ap.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{ap.signerName}</div>
                      <div className="text-sky-700 text-[11px]">
                        {ROLE_LABELS[ap.role] || ap.role}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatJalaliPersian(ap.jalaliDateTime)} | کد: {ap.verificationCode}
                      </div>
                      {ap.comment && (
                        <div className="text-[11px] text-slate-600 mt-1">{ap.comment}</div>
                      )}
                    </div>
                    {ap.signatureDataUrl && (
                      <img
                        src={ap.signatureDataUrl}
                        alt="امضا"
                        className="h-10 max-w-[100px] object-contain bg-white rounded border border-slate-200 p-1"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-600" />
                تاریخچه کامل عملیات و کنترل نقاط (Audit Log)
              </h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {request.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div className="text-slate-800 leading-relaxed">{log.details}</div>
                    <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                      <span>{log.user.fullName}</span>
                      <span>{formatJalaliPersian(log.jalaliDateTime)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Request Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl space-y-4 text-xs max-h-[90vh] overflow-y-auto animate-fade-up"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش درخواست {toPersianDigits(request?.requestNumber || "")}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">تحویل‌گیرنده</label>
                <input
                  type="text"
                  value={editReceiver}
                  onChange={(e) => setEditReceiver(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">درجه فوریت</label>
                <select
                  value={editPriority}
                  onChange={(e) =>
                    setEditPriority(e.target.value as "NORMAL" | "URGENT" | "CRITICAL")
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="NORMAL">عادی</option>
                  <option value="URGENT">فوری</option>
                  <option value="CRITICAL">بحرانی (توقف کار)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">توضیحات</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-bold text-slate-700">اقلام درخواست:</div>
                <button
                  type="button"
                  onClick={() =>
                    setEditItems((prev) => [
                      ...prev,
                      {
                        id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        description: "",
                        unit: "عدد",
                        requestedQty: "1",
                        approvedQty: "1",
                        notes: "",
                        imageUrl: null,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن قلم جدید
                </button>
              </div>
              {(() => {
                const isPostApproval = Boolean(
                  request &&
                    ![
                      "PENDING_UNIT_SUPERVISOR",
                      "PENDING_SUPPORT_SUPERVISOR",
                      "PENDING_SITE_SUPERVISOR",
                    ].includes(request.status)
                );
                return (
                  <>
                    <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2 text-[11px] font-semibold text-slate-500">
                      <div className={isPostApproval ? "sm:col-span-5" : "sm:col-span-6"}>
                        شرح کالا
                      </div>
                      <div className="sm:col-span-2 text-center">درخواستی</div>
                      {isPostApproval && (
                        <div className="sm:col-span-2 text-center">تایید نهایی</div>
                      )}
                      <div className={isPostApproval ? "sm:col-span-2" : "sm:col-span-3"}>
                        واحد
                      </div>
                      <div className="sm:col-span-1" />
                    </div>
                    {editItems.map((it, idx) => (
                      <div
                        key={it.id}
                        className="p-2.5 sm:p-2 rounded-xl bg-slate-50/70 sm:bg-slate-50/40 border border-slate-200 sm:border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <div className={isPostApproval ? "sm:col-span-5" : "sm:col-span-6"}>
                          <label className="block sm:hidden text-[11px] font-semibold text-slate-600 mb-1">
                            شرح کالا *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="شرح کالا"
                            value={it.description}
                            onChange={(e) =>
                              setEditItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, description: e.target.value } : row
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block sm:hidden text-[11px] font-semibold text-slate-600 mb-1">
                            مقدار درخواستی *
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            required
                            dir="ltr"
                            title="مقدار درخواستی"
                            placeholder="درخواستی"
                            value={it.requestedQty}
                            onChange={(e) =>
                              setEditItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, requestedQty: e.target.value } : row
                                )
                              )
                            }
                            className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white text-center"
                          />
                        </div>
                        {isPostApproval && (
                          <div className="sm:col-span-2">
                            <label className="block sm:hidden text-[11px] font-semibold text-emerald-700 mb-1">
                              مقدار تاییدشده نهایی *
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              required
                              dir="ltr"
                              title="مقدار تاییدشده نهایی"
                              placeholder="تایید نهایی"
                              value={it.approvedQty}
                              onChange={(e) =>
                                setEditItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, approvedQty: e.target.value } : row
                                  )
                                )
                              }
                              className="w-full px-2 py-2 rounded-lg border border-emerald-400 bg-emerald-50/40 text-center font-bold"
                            />
                          </div>
                        )}
                        <div className={isPostApproval ? "sm:col-span-2" : "sm:col-span-3"}>
                          <label className="block sm:hidden text-[11px] font-semibold text-slate-600 mb-1">
                            واحد *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="واحد"
                            value={it.unit}
                            onChange={(e) =>
                              setEditItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, unit: e.target.value } : row
                                )
                              )
                            }
                            className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end sm:justify-center">
                          {editItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="inline-flex items-center gap-1 p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                              title="حذف این قلم"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span className="sm:hidden text-[11px] font-semibold">حذف</span>
                            </button>
                          )}
                        </div>
                        <div className="sm:col-span-12 flex items-center gap-2">
                          {it.imageUrl && (
                            <img
                              src={it.imageUrl}
                              alt="عکس قطعه"
                              className="w-8 h-8 rounded-md object-cover border border-slate-200 shrink-0"
                              title="تصویر پیوست‌شده حفظ می‌شود"
                            />
                          )}
                          <div className="flex-1">
                            <label className="block sm:hidden text-[11px] font-semibold text-slate-600 mb-1">
                              توضیحات قلم (اختیاری)
                            </label>
                            <input
                              type="text"
                              placeholder="توضیحات فنی قلم (اختیاری)"
                              value={it.notes}
                              onChange={(e) =>
                                setEditItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, notes: e.target.value } : row
                                  )
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
              >
                ذخیره تغییرات
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Edit Warehouse Stage / Sync Purchase Modal (ADMIN & SITE_SUPERVISOR only) */}
      {showStageEditModal && request && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveStageEdit}
            className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-4 shadow-2xl my-8 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">
                  ویرایش مرحله بررسی انبار و اصلاح/صدور برگه خرید
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  اگر قلمی به‌اشتباه «موجود» ثبت شده، مقدار موجودی آن را صفر یا کاهش دهید تا کسری آن به‌صورت خودکار وارد برگه خرید شود.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStageEditModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {request.items.map((item) => {
                const approved = item.approvedQty ?? item.requestedQty;
                const avail = Math.min(
                  approved,
                  Math.max(0, Number(stageEditAvail[item.id] ?? item.availableQty))
                );
                const rawShortage = Math.max(0, Number((approved - avail).toFixed(2)));
                const sAction = stageEditShortageActions[item.id] || "PURCHASE";
                const effectiveShortage = sAction === "PURCHASE" ? rawShortage : 0;
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">
                          {toPersianDigits(item.rowNumber)}. {item.description}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          تایید کارگاه: <strong>{formatNumberFa(approved)}</strong>{" "}
                          {item.unit} • تحویل‌شده:{" "}
                          <strong>{formatNumberFa(item.deliveredQty)}</strong> {item.unit}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div>
                          <label className="block text-[10px] text-slate-600 mb-0.5">
                            موجود در انبار
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={approved}
                            dir="ltr"
                            value={stageEditAvail[item.id] ?? String(item.availableQty)}
                            onChange={(e) =>
                              setStageEditAvail((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="w-24 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-bold"
                          />
                        </div>
                        <div className="text-center min-w-[75px]">
                          <span className="block text-[10px] text-slate-500">
                            کسری (برگه خرید)
                          </span>
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-full font-bold ${
                              effectiveShortage > 0
                                ? "bg-purple-100 text-purple-800"
                                : sAction === "CANCEL_NO_PURCHASE"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {sAction === "CANCEL_NO_PURCHASE"
                              ? "بدون خرید"
                              : sAction === "SUBSTITUTE"
                              ? "کالای جایگزین"
                              : `${formatNumberFa(effectiveShortage)} ${item.unit}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {(rawShortage > 0 || sAction !== "PURCHASE") && (
                      <div className="pt-2 border-t border-slate-200/70 flex flex-col sm:flex-row sm:items-center gap-2 bg-white p-2 rounded-lg">
                        <span className="text-[11px] font-bold text-slate-600 shrink-0">
                          وضعیت کسری:
                        </span>
                        <select
                          value={sAction}
                          onChange={(e) => {
                            const next = e.target.value as
                              | "PURCHASE"
                              | "CANCEL_NO_PURCHASE"
                              | "SUBSTITUTE";
                            setStageEditShortageActions((prev) => ({
                              ...prev,
                              [item.id]: next,
                            }));
                            if (next === "SUBSTITUTE") {
                              setStageEditAvail((prev) => ({
                                ...prev,
                                [item.id]: String(approved),
                              }));
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold"
                        >
                          <option value="PURCHASE">ارسال کسری به فرآیند خرید</option>
                          <option value="CANCEL_NO_PURCHASE">
                            ناموجود — بدون نیاز به خرید (صرف‌نظر / بستن کسری)
                          </option>
                          <option value="SUBSTITUTE">
                            تحویل کالای جایگزین موجود در انبار (بدون خرید)
                          </option>
                        </select>

                        {sAction === "SUBSTITUTE" && (
                          <input
                            type="text"
                            value={stageEditSubstituteNotes[item.id] || ""}
                            onChange={(e) =>
                              setStageEditSubstituteNotes((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="شرح کالای جایگزین..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-[11px]"
                          />
                        )}
                      </div>
                    )}

                    <input
                      type="text"
                      value={stageEditNotes[item.id] || ""}
                      onChange={(e) =>
                        setStageEditNotes((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="توضیح قلم (اختیاری)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                    />
                  </div>
                );
              })}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 font-bold text-purple-900 bg-purple-50 border border-purple-200 p-2.5 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={stageSendDirect}
                  onChange={(e) => setStageSendDirect(e.target.checked)}
                  className="w-4 h-4 accent-purple-700"
                />
                ارسال مستقیم برگه خرید به کارتابل «مسئول خرید» (بدون نیاز به تایید مجدد سرپرست کارگاه)
              </label>

              <input
                type="text"
                value={stageEditGeneralNote}
                onChange={(e) => setStageEditGeneralNote(e.target.value)}
                placeholder="علت اصلاح مرحله (در تاریخچه عملیات ثبت می‌شود)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowStageEditModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold cursor-pointer"
              >
                ذخیره اصلاحات و همگام‌سازی برگه خرید
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
