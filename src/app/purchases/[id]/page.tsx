"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  History,
  Image as ImageIcon,
  PackageCheck,
  Printer,
  ShoppingBag,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { PurchaseStatusBadge } from "@/components/StatusBadge";
import { SmartBackButton } from "@/components/SmartBackButton";
import { CustomBuyerPanel } from "@/components/CustomBuyerPanel";
import {
  canSeeFinancials,
  FINANCE_STATUS_COLORS,
  FINANCE_STATUS_LABELS,
} from "@/lib/constants";
import {
  formatJalaliPersian,
  formatMoneyFa,
  formatNumberFa,
  toPersianDigits,
} from "@/lib/jalali";
import { compressImageFile } from "@/lib/image-compress";

interface PurchaseItem {
  id: string;
  rowNumber: number;
  description: string;
  unit: string;
  requiredQty: number;
  purchasedQty: number;
  receivedByWarehouseQty: number;
  notes: string | null;
}

interface PurchaseBatch {
  id: string;
  batchNumber: string;
  jalaliDate: string;
  supplierName: string | null;
  invoiceNumber: string | null;
  totalAmount: number | null;
  invoiceImageUrl: string | null;
  notes: string | null;
  status: string;
  financeStatus?: string;
  financeNote?: string | null;
  financeReviewedJalali?: string | null;
  financeReviewedBy?: { fullName: string } | null;
  confirmedJalaliDate: string | null;
  createdBy: { fullName: string };
  confirmedBy: { fullName: string } | null;
  items: Array<{
    id: string;
    quantity: number;
    purchaseRequestItem: { rowNumber: number; description: string; unit: string };
  }>;
}

interface PurchaseDetail {
  id: string;
  purchaseNumber: string;
  documentCode: string;
  jalaliDate: string;
  status: string;
  isConsolidated?: boolean;
  sourceRequestNumbers?: string | null;
  isArchived?: boolean;
  canModify?: boolean;
  canArchive?: boolean;
  canSiteReview?: boolean;
  canActAsBuyer?: boolean;
  canAssignBuyer?: boolean;
  canSeeFinancials?: boolean;
  customBuyerEnabled?: boolean;
  assignedBuyerId?: string | null;
  assignedBuyer?: { id: string; fullName: string; role?: string } | null;
  assignedBuyerBy?: { id: string; fullName: string } | null;
  assignedBuyerNote?: string | null;
  rejectionReason?: string | null;
  notes: string | null;
  department: { name: string };
  requester: { fullName: string };
  materialRequests?: Array<{
    id: string;
    requestNumber: string;
    jalaliDate: string;
    status: string;
    department: { name: string };
  }>;
  items: PurchaseItem[];
  approvals?: Array<{
    id: string;
    role: string;
    signerName: string;
    action: string;
    comment: string | null;
    jalaliDateTime: string;
  }>;
  batches: PurchaseBatch[];
  auditLogs?: Array<{
    id: string;
    action: string;
    details: string;
    jalaliDateTime: string;
    user: { fullName: string };
  }>;
}

export default function PurchaseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [user, setUser] = useState<AuthUser | null>(null);
  const [purchase, setPurchase] = useState<PurchaseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Site Supervisor Approval / Quantity Adjustments
  const [siteQtys, setSiteQtys] = useState<Record<string, string>>({});
  const [siteComment, setSiteComment] = useState("");

  // Edit Modal
  const [showEdit, setShowEdit] = useState(false);
  const [editNotes, setEditNotes] = useState("");
  const [editItems, setEditItems] = useState<
    Array<{ id: string; description: string; unit: string; requiredQty: string }>
  >([]);

  // New Purchase Batch Form
  const [batchQtys, setBatchQtys] = useState<Record<string, string>>({});
  const [supplierName, setSupplierName] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [batchNotes, setBatchNotes] = useState("");
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const invoiceFileInputRef = useRef<HTMLInputElement | null>(null);

  // Resubmit rejected finance batch modal
  const [resubmitBatch, setResubmitBatch] = useState<PurchaseBatch | null>(null);
  const [rsSupplier, setRsSupplier] = useState("");
  const [rsInvoiceNumber, setRsInvoiceNumber] = useState("");
  const [rsAmount, setRsAmount] = useState("");
  const [rsNotes, setRsNotes] = useState("");
  const [rsFile, setRsFile] = useState<File | null>(null);
  const [rsError, setRsError] = useState("");
  const rsFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    const [meRes, purRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch(`/api/purchases/${id}`),
    ]);
    if (meRes.ok) {
      const meData = await meRes.json();
      setUser(meData.user);
    }
    if (!purRes.ok) {
      const e = await purRes.json().catch(() => ({}));
      setError(e.error || "خطا در دریافت اطلاعات خرید");
      setLoading(false);
      return;
    }
    const data = await purRes.json();
    const p: PurchaseDetail = data.purchase;
    setPurchase(p);
    const init: Record<string, string> = {};
    const siteInit: Record<string, string> = {};
    for (const item of p.items) {
      const rem = Math.max(0, item.requiredQty - item.purchasedQty);
      init[item.id] = rem > 0 ? String(rem) : "0";
      siteInit[item.id] = String(item.requiredQty);
    }
    setBatchQtys(init);
    setSiteQtys(siteInit);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSiteReview(decision: "APPROVE" | "REJECT") {
    if (!purchase) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const res = await fetch(`/api/purchases/${purchase.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SITE_REVIEW",
          decision,
          comment: siteComment.trim() || undefined,
          itemAdjustments: purchase.items.map((it) => ({
            itemId: it.id,
            requiredQty: Number(siteQtys[it.id] ?? it.requiredQty),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت تصمیم سرپرست کارگاه");
      } else {
        setMsg(
          decision === "APPROVE"
            ? "برگه خرید تایید و برای مسئول خرید (تنخواه گردان) ارسال شد."
            : "برگه خرید رد شد."
        );
        setSiteComment("");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!purchase) return;
    setBusy(true);
    setError("");
    setMsg("");

    const items = purchase.items
      .map((i) => ({
        purchaseRequestItemId: i.id,
        quantity: Number(batchQtys[i.id] || 0),
      }))
      .filter((x) => x.quantity > 0);

    if (items.length === 0) {
      setError("حداقل یک قلم با مقدار بیشتر از صفر وارد کنید.");
      setBusy(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.set("items", JSON.stringify(items));
      if (supplierName.trim()) formData.set("supplierName", supplierName.trim());
      if (invoiceNumber.trim()) formData.set("invoiceNumber", invoiceNumber.trim());
      if (totalAmount.trim()) formData.set("totalAmount", totalAmount.trim());
      if (batchNotes.trim()) formData.set("notes", batchNotes.trim());
      if (invoiceFile) {
        const optimizedInvoice = await compressImageFile(invoiceFile, {
          maxDimension: 1920,
          quality: 0.85,
        });
        formData.set("invoiceImage", optimizedInvoice);
      }

      const res = await fetch(`/api/purchases/${purchase.id}/batches`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت خرید");
      } else {
        setMsg(
          `نوبت خرید ${data.batch.batchNumber} ثبت و جهت رسید به انبار و کنترل مالی ارسال شد.`
        );
        setSupplierName("");
        setInvoiceNumber("");
        setTotalAmount("");
        setBatchNotes("");
        setInvoiceFile(null);
        if (invoiceFileInputRef.current) invoiceFileInputRef.current.value = "";
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  function openResubmitModal(b: PurchaseBatch) {
    setResubmitBatch(b);
    setRsSupplier(b.supplierName || "");
    setRsInvoiceNumber(b.invoiceNumber || "");
    setRsAmount(b.totalAmount !== null && b.totalAmount !== undefined ? String(b.totalAmount) : "");
    setRsNotes(b.notes || "");
    setRsFile(null);
    setRsError("");
  }

  function closeResubmitModal() {
    setResubmitBatch(null);
    setRsFile(null);
    if (rsFileInputRef.current) rsFileInputRef.current.value = "";
  }

  async function handleResubmitBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!resubmitBatch) return;
    setBusy(true);
    setRsError("");
    setError("");
    setMsg("");
    try {
      const fd = new FormData();
      fd.set("supplierName", rsSupplier.trim());
      fd.set("invoiceNumber", rsInvoiceNumber.trim());
      fd.set("totalAmount", rsAmount.trim());
      fd.set("notes", rsNotes.trim());
      if (rsFile) {
        const optimizedInvoice = await compressImageFile(rsFile, {
          maxDimension: 1920,
          quality: 0.85,
        });
        fd.set("invoiceImage", optimizedInvoice);
      }

      const res = await fetch(`/api/purchases/batches/${resubmitBatch.id}`, {
        method: "PATCH",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRsError(data.error || "خطا در اصلاح و ارسال مجدد به امور مالی");
      } else {
        setMsg("نوبت خرید اصلاح و مجدداً برای بررسی به امور مالی ارسال شد.");
        setRsFile(null);
        if (rsFileInputRef.current) rsFileInputRef.current.value = "";
        setResubmitBatch(null);
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReceiveBatch(batchId: string) {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const res = await fetch(`/api/purchases/batches/${batchId}/receive`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در تایید رسید انبار");
      } else {
        setMsg("رسید ورود به انبار تایید شد. اقلام اکنون در درخواست انبار آماده تحویل هستند.");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  function openEditModal() {
    if (!purchase) return;
    setEditNotes(purchase.notes || "");
    setEditItems(
      purchase.items.map((i) => ({
        id: i.id,
        description: i.description,
        unit: i.unit,
        requiredQty: String(i.requiredQty),
      }))
    );
    setShowEdit(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!purchase) return;
    setBusy(true);
    const res = await fetch(`/api/purchases/${purchase.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "EDIT",
        notes: editNotes,
        items: editItems.map((it) => ({
          id: it.id,
          description: it.description,
          unit: it.unit,
          requiredQty: Number(it.requiredQty),
        })),
      }),
    });
    setBusy(false);
    if (res.ok) {
      setShowEdit(false);
      setMsg("برگه خرید با موفقیت ویرایش شد.");
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "خطا در ویرایش");
    }
  }

  async function handleArchiveToggle() {
    if (!purchase) return;
    setBusy(true);
    const res = await fetch(`/api/purchases/${purchase.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: !purchase.isArchived }),
    });
    setBusy(false);
    if (res.ok) {
      setMsg(!purchase.isArchived ? "برگه خرید آرشیو شد." : "از آرشیو خارج شد.");
      await loadAll();
    }
  }

  async function handleDeletePurchase() {
    if (!purchase) return;
    if (!window.confirm(`آیا از حذف برگه خرید ${purchase.purchaseNumber} مطمئن هستید؟`))
      return;
    setBusy(true);
    const res = await fetch(`/api/purchases/${purchase.id}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      router.replace("/purchases");
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "خطا در حذف برگه خرید");
    }
  }

  const showFin = Boolean(
    purchase?.canSeeFinancials || (user && canSeeFinancials(user.role))
  );
  const hasRemainingToBuy =
    purchase && purchase.items.some((i) => i.requiredQty - i.purchasedQty > 0.0001);
  const canBuy =
    user &&
    purchase &&
    !["PENDING_SITE_APPROVAL", "REJECTED"].includes(purchase.status) &&
    hasRemainingToBuy &&
    Boolean(purchase.canActAsBuyer);

  return (
    <AppShell
      title={
        purchase
          ? `درخواست خرید ${toPersianDigits(purchase.purchaseNumber)}`
          : "جزئیات درخواست خرید"
      }
    >
      {loading ? (
        <div className="h-64 rounded-2xl bg-slate-200 animate-pulse" />
      ) : !purchase ? (
        <div className="bg-red-50 border border-red-200 text-red-700 p-6 rounded-2xl text-sm">
          {error || "یافت نشد"}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <SmartBackButton fallbackHref="/purchases" label="بازگشت" variant="pill" />
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {error}
            </div>
          )}
          {msg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {msg}
            </div>
          )}

          {/* Header Card */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg font-extrabold text-purple-950">
                  شماره خرید: {toPersianDigits(purchase.purchaseNumber)}
                </h2>
                <PurchaseStatusBadge status={purchase.status} />
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {purchase.isConsolidated ? "خرید تجمیعی" : "خرید تفکیکی"}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-1">
                تاریخ شمسی: <strong>{formatJalaliPersian(purchase.jalaliDate)}</strong> | واحد:{" "}
                <strong>{purchase.department.name}</strong> | درخواست‌های انبار مرجع:{" "}
                <strong>{toPersianDigits(purchase.sourceRequestNumbers || "—")}</strong>
              </div>
              {purchase.notes && (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950">
                  <strong>توضیحات خرید:</strong>{" "}
                  <span className="whitespace-pre-wrap">{purchase.notes}</span>
                </div>
              )}
              {(() => {
                const siteAp = [...(purchase.approvals || [])]
                  .reverse()
                  .find((a) => a.role === "SITE_SUPERVISOR" && a.comment?.trim());
                if (
                  !siteAp ||
                  (purchase.status === "REJECTED" &&
                    siteAp.comment?.trim() === purchase.rejectionReason?.trim())
                ) {
                  return null;
                }
                return (
                  <div className="mt-2 p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950">
                    <strong>یادداشت سرپرست کارگاه ({siteAp.signerName}):</strong>{" "}
                    <span className="whitespace-pre-wrap">{siteAp.comment}</span>
                  </div>
                );
              })()}
              {purchase.rejectionReason && (
                <div className="mt-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-semibold">
                  <strong>علت رد سرپرست کارگاه:</strong> {purchase.rejectionReason}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {user &&
                !["PROCUREMENT", "FINANCE"].includes(user.role) &&
                purchase.materialRequests?.map((mr) => (
                  <Link
                    key={mr.id}
                    href={`/requests/${mr.id}`}
                    className="px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold"
                  >
                    برگ {toPersianDigits(mr.requestNumber)}
                  </Link>
                ))}
              <Link
                href={`/purchases/${purchase.id}/print`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                <Printer className="w-4 h-4" />
                چاپ رسمی فرم خرید
              </Link>
              {purchase.canModify && (
                <>
                  <button
                    type="button"
                    onClick={openEditModal}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    ویرایش
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDeletePurchase}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف
                  </button>
                </>
              )}
              {purchase.canArchive && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleArchiveToggle}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {purchase.isArchived ? "خروج از آرشیو" : "آرشیو"}
                </button>
              )}
            </div>
          </div>

          {/* Custom Buyer Delegation Panel */}
          <CustomBuyerPanel
            entityType="purchase"
            entityId={purchase.id}
            canAssign={Boolean(purchase.canAssignBuyer)}
            customBuyerEnabled={Boolean(purchase.customBuyerEnabled)}
            assignedBuyer={purchase.assignedBuyer || null}
            assignedBuyerBy={purchase.assignedBuyerBy || null}
            assignedBuyerNote={purchase.assignedBuyerNote || null}
            onUpdated={loadAll}
          />

          {/* Site Supervisor Pre-Purchase Approval Panel */}
          {purchase.canSiteReview && (
            <div className="bg-orange-50 border-2 border-orange-300 rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="font-bold text-sm text-orange-950 flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-orange-700" />
                  تایید و کنترل مقادیر درخواست خرید توسط سرپرست کارگاه (پیش از ارسال به مسئول خرید)
                </h3>
                <p className="text-xs text-orange-800 mt-1">
                  مقادیر کسری پیشنهادی انبار را بررسی کنید. پس از تایید شما، برگه خرید برای مسئول خرید (تنخواه گردان) ارسال می‌شود.
                </p>
              </div>

              <div className="bg-white rounded-xl border border-orange-200 p-4 space-y-2.5">
                {purchase.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-0 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">
                        {toPersianDigits(item.rowNumber)}. {item.description}
                      </span>
                      {item.notes && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.notes}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-slate-600">مقدار تاییدشده خرید:</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        dir="ltr"
                        value={siteQtys[item.id] ?? String(item.requiredQty)}
                        onChange={(e) =>
                          setSiteQtys((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                      />
                      <span>{item.unit}</span>
                    </div>
                  </div>
                ))}
              </div>

              <input
                type="text"
                value={siteComment}
                onChange={(e) => setSiteComment(e.target.value)}
                placeholder="توضیحات یا علت اصلاح / رد برگه خرید (اختیاری)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-orange-300 bg-white text-xs"
              />

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSiteReview("APPROVE")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  تایید و ارسال به مسئول خرید
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSiteReview("REJECT")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold shadow cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  رد درخواست خرید
                </button>
              </div>
            </div>
          )}

          {/* Items Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-800">
              اقلام برگه خرید
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="p-3">ردیف</th>
                    <th className="p-3">شرح کالا</th>
                    <th className="p-3">واحد</th>
                    <th className="p-3">مقدار تاییدشده</th>
                    <th className="p-3">خریداری‌شده</th>
                    <th className="p-3">رسید انبار</th>
                    <th className="p-3">باقیمانده خرید</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchase.items.map((item) => {
                    const rem = Math.max(0, item.requiredQty - item.purchasedQty);
                    return (
                      <tr key={item.id}>
                        <td className="p-3 font-bold">{toPersianDigits(item.rowNumber)}</td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900">{item.description}</div>
                          {item.notes && (
                            <div className="text-[11px] text-slate-500 mt-0.5">{item.notes}</div>
                          )}
                        </td>
                        <td className="p-3">{item.unit}</td>
                        <td className="p-3 font-bold text-purple-800">
                          {formatNumberFa(item.requiredQty)}
                        </td>
                        <td className="p-3 text-blue-700 font-semibold">
                          {formatNumberFa(item.purchasedQty)}
                        </td>
                        <td className="p-3 text-emerald-700 font-bold">
                          {formatNumberFa(item.receivedByWarehouseQty)}
                        </td>
                        <td className="p-3 font-bold">
                          {rem > 0 ? (
                            <span className="text-amber-700">{formatNumberFa(rem)}</span>
                          ) : (
                            <span className="text-emerald-700">تکمیل</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Procurement Register Batch Form */}
          {canBuy && (
            <form
              onSubmit={handleRegisterBatch}
              className="bg-purple-50 border-2 border-purple-200 rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-bold text-sm text-purple-950 flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-purple-700" />
                ثبت خرید و تحویل به انبار (امکان خرید جزئی در چند نوبت)
              </h3>

              <div className="space-y-2">
                {purchase.items.map((item) => {
                  const rem = Math.max(0, item.requiredQty - item.purchasedQty);
                  if (rem <= 0.0001) return null;
                  return (
                    <div
                      key={item.id}
                      className="bg-white p-3 rounded-xl border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <strong className="text-slate-900">
                          {toPersianDigits(item.rowNumber)}. {item.description}
                        </strong>
                        <span className="text-slate-500 mr-2">
                          (باقیمانده: {formatNumberFa(rem)} {item.unit})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span>مقدار این نوبت:</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={rem}
                          dir="ltr"
                          value={batchQtys[item.id] ?? "0"}
                          onChange={(e) =>
                            setBatchQtys((prev) => ({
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    نام فروشنده / فروشگاه (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="مثلاً: ابزارفروشی صنعت‌گستر"
                    className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    شماره فاکتور (اختیاری)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="INV-1042"
                    className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs text-left"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    جمع مبلغ خرید — ریال (اختیاری)
                  </label>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="2500000"
                    className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs text-left"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    آپلود عکس فاکتور (اختیاری — ارسال برای امور مالی)
                  </label>
                  <input
                    ref={invoiceFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
                    className="w-full px-3 py-1.5 rounded-xl border border-purple-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    توضیحات خرید (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={batchNotes}
                    onChange={(e) => setBatchNotes(e.target.value)}
                    placeholder="توضیحات تحویل به انبار..."
                    className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-sm shadow cursor-pointer"
              >
                ثبت خرید و ارسال جهت رسید انبار و امور مالی
              </button>
            </form>
          )}

          {/* Purchase Batches History */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-purple-700" />
              نوبت‌های خرید، فاکتورها و تحویل به انبار ({toPersianDigits(purchase.batches.length)})
            </h3>

            {purchase.batches.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                هنوز نوبت خریدی ثبت نشده است.
              </div>
            ) : (
              <div className="space-y-3">
                {purchase.batches.map((b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">
                          {toPersianDigits(b.batchNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            b.status === "CONFIRMED_BY_WAREHOUSE"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {b.status === "CONFIRMED_BY_WAREHOUSE"
                            ? "رسید شده در انبار"
                            : "در انتظار تایید رسید انباردار"}
                        </span>
                        {b.financeStatus && showFin && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                              FINANCE_STATUS_COLORS[b.financeStatus] || ""
                            }`}
                          >
                            {FINANCE_STATUS_LABELS[b.financeStatus] || b.financeStatus}
                          </span>
                        )}
                        <span className="text-slate-500">
                          {formatJalaliPersian(b.jalaliDate)}
                        </span>
                      </div>

                      {b.status === "PENDING_WAREHOUSE_RECEIPT" &&
                        user &&
                        ["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(
                          user.role
                        ) && (
                          <button
                            disabled={busy}
                            onClick={() => handleReceiveBatch(b.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            تایید رسید ورود به انبار
                          </button>
                        )}
                    </div>

                    <div className="text-slate-700">
                      اقلام:{" "}
                      {b.items
                        .map(
                          (bi) =>
                            `${bi.purchaseRequestItem.description} (${formatNumberFa(bi.quantity)} ${bi.purchaseRequestItem.unit})`
                        )
                        .join(" • ")}
                    </div>

                    {showFin &&
                      (b.supplierName || b.invoiceNumber || b.totalAmount || b.invoiceImageUrl) && (
                        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-4 text-slate-600">
                          {b.supplierName && (
                            <span>
                              فروشنده: <strong className="text-slate-900">{b.supplierName}</strong>
                            </span>
                          )}
                          {b.invoiceNumber && (
                            <span>
                              شماره فاکتور: <strong dir="ltr">{b.invoiceNumber}</strong>
                            </span>
                          )}
                          {b.totalAmount !== null && (
                            <span>
                              مبلغ: <strong className="text-emerald-800">{formatMoneyFa(b.totalAmount)}</strong>
                            </span>
                          )}
                          {b.invoiceImageUrl && (
                            <a
                              href={b.invoiceImageUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-700 font-bold hover:underline"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              مشاهده عکس فاکتور
                            </a>
                          )}
                        </div>
                      )}

                    {b.confirmedBy && (
                      <div className="text-[11px] text-emerald-700">
                        تایید رسید انبار توسط {b.confirmedBy.fullName} در تاریخ{" "}
                        {formatJalaliPersian(b.confirmedJalaliDate)}
                      </div>
                    )}
                    {b.financeStatus === "REJECTED" &&
                      purchase.canActAsBuyer && (
                        <div className="pt-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openResubmitModal(b)}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            اصلاح و ارسال مجدد به مالی
                          </button>
                        </div>
                      )}
                    {b.financeNote && showFin && (
                      <div className="text-[11px] text-slate-600">
                        یادداشت امور مالی ({b.financeReviewedBy?.fullName}): {b.financeNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Full Audit Log */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-600" />
              تاریخچه کامل عملیات و کنترل نقاط (Audit Log)
            </h3>
            {purchase.auditLogs && purchase.auditLogs.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {purchase.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div className="text-slate-800 leading-relaxed">{log.details}</div>
                    <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                      <span>{log.user?.fullName || "سیستم"}</span>
                      <span>{formatJalaliPersian(log.jalaliDateTime)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-400 py-2">
                هنوز رویدادی در تاریخچه این خرید ثبت نشده است.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Resubmit Rejected Finance Batch Modal */}
      {resubmitBatch && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleResubmitBatch}
            className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-3 text-xs max-h-[90vh] overflow-y-auto animate-fade-up"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                اصلاح و ارسال مجدد نوبت {toPersianDigits(resubmitBatch.batchNumber)} به امور مالی
              </h3>
              <button
                type="button"
                onClick={closeResubmitModal}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resubmitBatch.financeNote && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700">
                علت رد توسط امور مالی: {resubmitBatch.financeNote}
              </div>
            )}
            {rsError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold">
                {rsError}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                نام فروشنده / فروشگاه
              </label>
              <input
                type="text"
                value={rsSupplier}
                onChange={(e) => setRsSupplier(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                شماره فاکتور
              </label>
              <input
                type="text"
                dir="ltr"
                value={rsInvoiceNumber}
                onChange={(e) => setRsInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                جمع مبلغ خرید — ریال
              </label>
              <input
                type="number"
                min="0"
                dir="ltr"
                value={rsAmount}
                onChange={(e) => setRsAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                توضیحات
              </label>
              <input
                type="text"
                value={rsNotes}
                onChange={(e) => setRsNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                عکس جدید فاکتور (اختیاری — در صورت عدم انتخاب، عکس قبلی حفظ می‌شود)
              </label>
              <input
                ref={rsFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setRsFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeResubmitModal}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                ثبت اصلاحات و ارسال مجدد به مالی
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Purchase Modal */}
      {showEdit && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl space-y-4 text-xs max-h-[90vh] overflow-y-auto animate-fade-up"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش برگه خرید {toPersianDigits(purchase?.purchaseNumber || "")}
              </h3>
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="توضیحات برگه خرید"
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />

            <div className="space-y-2">
              {editItems.map((it, idx) => (
                <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) =>
                      setEditItems((p) =>
                        p.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r))
                      )
                    }
                    className="col-span-6 px-2.5 py-2 rounded-lg border border-slate-300"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    dir="ltr"
                    value={it.requiredQty}
                    onChange={(e) =>
                      setEditItems((p) =>
                        p.map((r, i) => (i === idx ? { ...r, requiredQty: e.target.value } : r))
                      )
                    }
                    className="col-span-3 px-2 py-2 rounded-lg border border-slate-300 text-center"
                  />
                  <input
                    type="text"
                    required
                    value={it.unit}
                    onChange={(e) =>
                      setEditItems((p) =>
                        p.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                      )
                    }
                    className="col-span-3 px-2 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold cursor-pointer"
              >
                ذخیره تغییرات
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
