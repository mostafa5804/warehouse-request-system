"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Edit3,
  History,
  Image as ImageIcon,
  Printer,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { FinanceAuditModal } from "@/components/FinanceAuditModal";
import { AdvancesTab, NoInvoiceTab } from "@/components/FinanceExtraForms";
import { DailyWageTab } from "@/components/DailyWageTab";
import { FINANCE_STATUS_COLORS, FINANCE_STATUS_LABELS } from "@/lib/constants";
import {
  formatJalaliPersian,
  formatMoneyFa,
  formatNumberFa,
  toPersianDigits,
} from "@/lib/jalali";
import { loadSavedListState, saveListState, useScrollRestoration } from "@/lib/useListState";

interface FinanceBatch {
  id: string;
  batchNumber: string;
  jalaliDate: string;
  supplierName: string | null;
  invoiceNumber: string | null;
  totalAmount: number | null;
  invoiceImageUrl: string | null;
  status: string;
  financeStatus: string;
  financeNote: string | null;
  financeReviewedJalali: string | null;
  createdBy: { fullName: string };
  financeReviewedBy: { fullName: string } | null;
  items: Array<{
    id: string;
    quantity: number;
    purchaseRequestItem: { description: string; unit: string };
  }>;
}

interface FinancePurchase {
  id: string;
  purchaseNumber: string;
  jalaliDate: string;
  status: string;
  isConsolidated?: boolean;
  sourceRequestNumbers?: string | null;
  department: { name: string };
  batches: FinanceBatch[];
}

interface FlatInvoice {
  batch: FinanceBatch;
  purchase: FinancePurchase;
}

export default function FinancePage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [activeTab, setActiveTab] = useState<
    "invoices" | "advances" | "no-invoice" | "daily-wages"
  >(() => {
    const saved = loadSavedListState("finance", {
      tab: "invoices",
      q: "",
      invoiceFilter: "PENDING_REVIEW",
    }).tab;
    return saved === "advances" || saved === "no-invoice" || saved === "daily-wages"
      ? saved
      : "invoices";
  });
  const [openNewModal, setOpenNewModal] = useState(false);
  const [purchases, setPurchases] = useState<FinancePurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(
    () =>
      loadSavedListState("finance", {
        tab: "invoices",
        q: "",
        invoiceFilter: "PENDING_REVIEW",
      }).q
  );
  const [debouncedQ, setDebouncedQ] = useState(
    () =>
      loadSavedListState("finance", {
        tab: "invoices",
        q: "",
        invoiceFilter: "PENDING_REVIEW",
      }).q
  );
  const [invoiceFilter, setInvoiceFilter] = useState<
    "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "ALL"
  >(() => {
    const saved = loadSavedListState("finance", {
      tab: "invoices",
      q: "",
      invoiceFilter: "PENDING_REVIEW",
    }).invoiceFilter;
    return saved === "APPROVED" || saved === "REJECTED" || saved === "ALL"
      ? saved
      : "PENDING_REVIEW";
  });

  useEffect(() => {
    saveListState("finance", { tab: activeTab, q, invoiceFilter });
  }, [activeTab, q, invoiceFilter]);

  useScrollRestoration("finance", !loading);
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // Quick review modal (Approve / Reject with optional note)
  const [reviewModal, setReviewModal] = useState<{
    batch: FinanceBatch;
    purchase: FinancePurchase;
    action: "APPROVED" | "REJECTED";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");

  // Edit modal (ADMIN & SITE_SUPERVISOR)
  const [editModal, setEditModal] = useState<FlatInvoice | null>(null);
  const [eSupplier, setESupplier] = useState("");
  const [eInvoiceNo, setEInvoiceNo] = useState("");
  const [eTotalAmount, setETotalAmount] = useState("");
  const [eFinanceStatus, setEFinanceStatus] = useState<
    "PENDING_REVIEW" | "APPROVED" | "REJECTED"
  >("PENDING_REVIEW");
  const [eFinanceNote, setEFinanceNote] = useState("");

  // Audit log modal
  const [auditTarget, setAuditTarget] = useState<{
    entityId: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      if (t === "advances" || t === "no-invoice" || t === "daily-wages") {
        setActiveTab(t);
        if (sp.get("new") === "1") setOpenNewModal(true);
      }
    }
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setUser(d.user);
          const isFin = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(d.user.role);
          if (!isFin) {
            const sp = new URLSearchParams(window.location.search);
            const t = sp.get("tab");
            if (t === "daily-wages" && d.user.canRequestDailyWage) {
              setActiveTab("daily-wages");
            } else if (t === "no-invoice" && d.user.canRequestNoInvoice) {
              setActiveTab("no-invoice");
            } else if (t === "advances" && d.user.canRequestAdvance) {
              setActiveTab("advances");
            } else if (d.user.canRequestAdvance) {
              setActiveTab("advances");
            } else if (d.user.canRequestNoInvoice) {
              setActiveTab("no-invoice");
            } else if (d.user.canRequestDailyWage) {
              setActiveTab("daily-wages");
            }
          }
        }
        if (d?.settings?.projectName) setProjectName(d.settings.projectName);
      })
      .finally(() => {
        setUserLoaded(true);
      });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const canViewInvoices = Boolean(
    user && ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role)
  );

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      if (!canViewInvoices) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams();
        if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
        const res = await fetch(`/api/purchases?${params.toString()}`, { signal });
        if (res.ok) {
          const data = await res.json();
          setPurchases(data.purchases || []);
        } else {
          const e = await res.json().catch(() => ({}));
          setError(e.error || "عدم دسترسی به بخش امور مالی");
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError("خطا در ارتباط با سرور");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [canViewInvoices, debouncedQ]
  );

  useEffect(() => {
    if (!userLoaded || !canViewInvoices || activeTab !== "invoices") return;
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [userLoaded, canViewInvoices, activeTab, loadData]);

  const isManager = Boolean(
    user && ["ADMIN", "SITE_SUPERVISOR"].includes(user.role)
  );

  // Flatten only purchases that actually have invoice batches
  const allInvoices = useMemo<FlatInvoice[]>(() => {
    const out: FlatInvoice[] = [];
    for (const p of purchases) {
      if (!p.batches || p.batches.length === 0) continue;
      for (const b of p.batches) {
        out.push({ batch: b, purchase: p });
      }
    }
    return out;
  }, [purchases]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const inv of allInvoices) {
      if (inv.batch.financeStatus === "APPROVED") approved++;
      else if (inv.batch.financeStatus === "REJECTED") rejected++;
      else pending++;
    }
    return {
      PENDING_REVIEW: pending,
      APPROVED: approved,
      REJECTED: rejected,
      ALL: allInvoices.length,
    };
  }, [allInvoices]);

  const filteredInvoices = useMemo(() => {
    if (invoiceFilter === "ALL") return allInvoices;
    return allInvoices.filter((inv) => {
      const st = inv.batch.financeStatus || "PENDING_REVIEW";
      return st === invoiceFilter;
    });
  }, [allInvoices, invoiceFilter]);

  const totalFiltered = filteredInvoices.reduce(
    (sum, inv) => sum + (inv.batch.totalAmount || 0),
    0
  );

  const toggleSelectBatch = (batchId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  const allFilteredSelected =
    filteredInvoices.length > 0 &&
    filteredInvoices.every((inv) => selectedBatchIds.has(inv.batch.id));

  const toggleSelectAllFiltered = () => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const inv of filteredInvoices) next.delete(inv.batch.id);
      } else {
        for (const inv of filteredInvoices) next.add(inv.batch.id);
      }
      return next;
    });
  };

  const selectedPurchaseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const inv of allInvoices) {
      if (selectedBatchIds.has(inv.batch.id)) {
        ids.add(inv.purchase.id);
      }
    }
    return Array.from(ids);
  }, [allInvoices, selectedBatchIds]);

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const inv of allInvoices) {
      if (selectedBatchIds.has(inv.batch.id)) count++;
    }
    return count;
  }, [allInvoices, selectedBatchIds]);

  async function handleConfirmReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewModal) return;
    const { batch, action } = reviewModal;
    setBusyId(batch.id);
    setMsg("");
    setError("");
    try {
      const res = await fetch(`/api/purchases/batches/${batch.id}/finance-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          financeStatus: action,
          financeNote: reviewNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت بررسی مالی");
      } else {
        setReviewModal(null);
        setReviewNote("");
        setMsg(
          action === "APPROVED"
            ? `فاکتور ${batch.batchNumber} با موفقیت تایید مالی شد و به بخش تاییدشده‌ها منتقل گردید.`
            : `فاکتور ${batch.batchNumber} جهت اصلاح به مسئول خرید ارجاع شد.`
        );
        await loadData();
      }
    } finally {
      setBusyId(null);
    }
  }

  function openEditInvoice(inv: FlatInvoice) {
    setEditModal(inv);
    setESupplier(inv.batch.supplierName || "");
    setEInvoiceNo(inv.batch.invoiceNumber || "");
    setETotalAmount(
      inv.batch.totalAmount !== null && inv.batch.totalAmount !== undefined
        ? String(inv.batch.totalAmount)
        : ""
    );
    setEFinanceStatus(
      (inv.batch.financeStatus as "PENDING_REVIEW" | "APPROVED" | "REJECTED") ||
        "PENDING_REVIEW"
    );
    setEFinanceNote(inv.batch.financeNote || "");
  }

  async function handleSaveEditInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!editModal) return;
    setBusyId(editModal.batch.id);
    setMsg("");
    setError("");
    try {
      const res = await fetch(
        `/api/purchases/batches/${editModal.batch.id}/finance-review`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            supplierName: eSupplier.trim() || null,
            invoiceNumber: eInvoiceNo.trim() || null,
            totalAmount: eTotalAmount !== "" ? Number(eTotalAmount) : null,
            financeStatus: eFinanceStatus,
            financeNote: eFinanceNote.trim() || null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ویرایش فاکتور");
      } else {
        setEditModal(null);
        setMsg(`فاکتور ${editModal.batch.batchNumber} با موفقیت ویرایش شد.`);
        await loadData();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell title="کارتابل امور مالی و فرم‌ها">
      {!userLoaded ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-12 rounded-2xl bg-slate-200" />
          <div className="h-24 rounded-2xl bg-slate-200" />
          <div className="h-24 rounded-2xl bg-slate-200" />
        </div>
      ) : (
      <div className="space-y-5">
        {/* Clean Role-Aware Tab Switcher */}
        <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap gap-1.5">
          {[
            {
              key: "invoices",
              label: "فاکتورهای خرید",
              show: canViewInvoices,
            },
            {
              key: "advances",
              label: "فرم مساعده (FM12)",
              show: Boolean(
                user && (canViewInvoices || Boolean(user.canRequestAdvance))
              ),
            },
            {
              key: "no-invoice",
              label: "خریدهای بدون فاکتور (FM15)",
              show: Boolean(
                user && (canViewInvoices || Boolean(user.canRequestNoInvoice))
              ),
            },
            {
              key: "daily-wages",
              label: "کارگر روزمزد (FM16)",
              show: Boolean(
                user && (canViewInvoices || Boolean(user.canRequestDailyWage))
              ),
            },
          ]
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveTab(
                    t.key as "invoices" | "advances" | "no-invoice" | "daily-wages"
                  );
                  setOpenNewModal(false);
                }}
                className={`flex-1 min-w-[130px] px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  activeTab === t.key
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>

        {activeTab === "advances" && user && (
          <AdvancesTab
            userRole={user.role}
            currentUserId={user.id}
            openNewOnMount={openNewModal}
          />
        )}

        {activeTab === "no-invoice" && user && (
          <NoInvoiceTab
            userRole={user.role}
            currentUserId={user.id}
            userFullName={user.fullName}
            projectName={projectName}
            openNewOnMount={openNewModal}
          />
        )}

        {activeTab === "daily-wages" && user && (
          <DailyWageTab
            userRole={user.role}
            currentUserId={user.id}
            userFullName={user.fullName}
            projectName={projectName}
            openNewOnMount={openNewModal}
          />
        )}

        {activeTab === "invoices" && canViewInvoices && (
          <>
            {error && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
                <span>{error}</span>
                <button type="button" onClick={() => setError("")} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {msg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2">
                <span>{msg}</span>
                <button type="button" onClick={() => setMsg("")} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Search, Filter Pills & Total */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="جستجو بر اساس شماره خرید، شماره درخواست انبار یا نام کالا..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
                  />
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs shrink-0">
                  <span className="text-slate-600">جمع مبالغ نمایش‌داده‌شده: </span>
                  <strong className="text-emerald-800 text-sm">
                    {formatMoneyFa(totalFiltered)}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    key: "PENDING_REVIEW" as const,
                    label: "منتظر بررسی مالی",
                    activeCls: "bg-amber-500 text-slate-950",
                  },
                  {
                    key: "APPROVED" as const,
                    label: "تایید شده‌ها",
                    activeCls: "bg-emerald-600 text-white",
                  },
                  {
                    key: "REJECTED" as const,
                    label: "نیاز به اصلاح",
                    activeCls: "bg-red-600 text-white",
                  },
                  {
                    key: "ALL" as const,
                    label: "همه فاکتورها",
                    activeCls: "bg-slate-900 text-white",
                  },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setInvoiceFilter(f.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      invoiceFilter === f.key
                        ? f.activeCls
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {f.label} ({toPersianDigits(counts[f.key])})
                  </button>
                ))}
                </div>

                {filteredInvoices.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      className="w-4 h-4 accent-slate-900 cursor-pointer"
                    />
                    انتخاب همه ({toPersianDigits(filteredInvoices.length)})
                  </label>
                )}
              </div>
            </div>

            {/* Compact Invoice Cards (matching FM15 design) */}
            {loading ? (
              <div className="space-y-3 animate-pulse">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-slate-200" />
                ))}
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs sm:text-sm text-slate-500">
                هیچ فاکتوری در این وضعیت یافت نشد.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredInvoices.map(({ batch: b, purchase: p }) => {
                  const isApproved = b.financeStatus === "APPROVED";
                  const isRejected = b.financeStatus === "REJECTED";
                  const isSelected = selectedBatchIds.has(b.id);
                  return (
                    <div
                      key={b.id}
                      className={`bg-white rounded-2xl border p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs transition ${
                        isSelected
                          ? "ring-2 ring-slate-900 border-slate-900"
                          : isApproved
                          ? "border-emerald-200 bg-emerald-50/20"
                          : isRejected
                          ? "border-red-200 bg-red-50/20"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectBatch(b.id)}
                          aria-label={`انتخاب فاکتور ${b.batchNumber}`}
                          className="mt-1 w-4 h-4 accent-slate-900 cursor-pointer shrink-0"
                        />
                        <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-slate-900">
                            {toPersianDigits(b.batchNumber)}
                          </span>
                          <Link
                            href={`/purchases/${p.id}`}
                            className="px-2 py-0.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 font-bold hover:underline"
                          >
                            {toPersianDigits(p.purchaseNumber)}
                          </Link>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              FINANCE_STATUS_COLORS[b.financeStatus] || "bg-slate-100"
                            }`}
                          >
                            {FINANCE_STATUS_LABELS[b.financeStatus] || b.financeStatus}
                          </span>
                          {b.totalAmount !== null && (
                            <span className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                              {formatMoneyFa(b.totalAmount)}
                            </span>
                          )}
                        </div>

                        <div className="text-slate-700 font-semibold line-clamp-2">
                          {b.items
                            .map(
                              (it) =>
                                `${it.purchaseRequestItem.description} (${formatNumberFa(
                                  it.quantity
                                )} ${it.purchaseRequestItem.unit})`
                            )
                            .join(" • ")}
                        </div>

                        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>تاریخ: {formatJalaliPersian(b.jalaliDate)}</span>
                          <span>واحد: {p.department.name}</span>
                          {p.sourceRequestNumbers && (
                            <span>مرجع: {toPersianDigits(p.sourceRequestNumbers)}</span>
                          )}
                          <span>فروشنده: {b.supplierName || "—"}</span>
                          {b.invoiceNumber && (
                            <span>شماره فاکتور: {toPersianDigits(b.invoiceNumber)}</span>
                          )}
                          <span>ثبت‌کننده: {b.createdBy.fullName}</span>
                        </div>

                        {b.financeReviewedBy && (
                          <div
                            className={`text-[11px] font-semibold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                              isApproved
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-red-50 text-red-700 border-red-200"
                            }`}
                          >
                            {isApproved ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isApproved ? "تایید شده" : "ارجاع جهت اصلاح"} توسط{" "}
                              {b.financeReviewedBy.fullName} در{" "}
                              {formatJalaliPersian(b.financeReviewedJalali)}
                              {b.financeNote ? ` — یادداشت: ${b.financeNote}` : ""}
                            </span>
                          </div>
                        )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        {!isApproved && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === b.id}
                              onClick={() => {
                                setReviewModal({
                                  batch: b,
                                  purchase: p,
                                  action: "APPROVED",
                                });
                                setReviewNote(b.financeNote || "");
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              تایید مالی
                            </button>
                            <button
                              type="button"
                              disabled={busyId === b.id}
                              onClick={() => {
                                setReviewModal({
                                  batch: b,
                                  purchase: p,
                                  action: "REJECTED",
                                });
                                setReviewNote(b.financeNote || "");
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              نیاز به اصلاح
                            </button>
                          </>
                        )}

                        {b.invoiceImageUrl && (
                          <a
                            href={b.invoiceImageUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            تصویر فاکتور
                          </a>
                        )}

                        <Link
                          href={`/purchases/${p.id}/print`}
                          target="_blank"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          چاپ خرید
                        </Link>

                        <button
                          type="button"
                          onClick={() =>
                            setAuditTarget({
                              entityId: b.batchNumber,
                              title: `فاکتور ${toPersianDigits(b.batchNumber)} (${toPersianDigits(
                                p.purchaseNumber
                              )})`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          تاریخچه
                        </button>

                        {isManager && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => openEditInvoice({ batch: b, purchase: p })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            ویرایش
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Sticky Multi-Select Batch Print Bar */}
            {selectedPurchaseIds.length > 0 && (
              <div className="sticky bottom-4 z-30 bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 font-bold">
                  <span>
                    {toPersianDigits(selectedCount)} فاکتور انتخاب شده (
                    {toPersianDigits(selectedPurchaseIds.length)} برگه خرید یکتا)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedBatchIds(new Set())}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                  >
                    لغو انتخاب
                  </button>
                  <Link
                    href={`/purchases/batch-print?ids=${selectedPurchaseIds
                      .map((id) => encodeURIComponent(id))
                      .join(",")}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold transition"
                  >
                    <Printer className="w-4 h-4" />
                    چاپ گروهی برگه‌های خرید
                  </Link>
                </div>
              </div>
            )}
          </>
        )}

        {/* Quick Review Confirm Modal */}
        {reviewModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleConfirmReview}
              className="bg-white rounded-3xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="font-extrabold text-sm text-slate-900">
                  {reviewModal.action === "APPROVED"
                    ? `تایید مالی فاکتور ${toPersianDigits(reviewModal.batch.batchNumber)}`
                    : `ارجاع جهت اصلاح فاکتور ${toPersianDigits(reviewModal.batch.batchNumber)}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {reviewModal.action === "APPROVED"
                    ? "شماره سند حسابداری یا یادداشت (اختیاری)"
                    : "دلیل نیاز به اصلاح (توضیح برای مسئول خرید)"}
                </label>
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  required={reviewModal.action === "REJECTED"}
                  placeholder={
                    reviewModal.action === "APPROVED"
                      ? "مثلاً: سند شماره ۱۲۴۵"
                      : "علت مغایرت یا اصلاح مورد نیاز..."
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={busyId === reviewModal.batch.id}
                  className={`px-5 py-2 rounded-xl text-white font-extrabold cursor-pointer ${
                    reviewModal.action === "APPROVED"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {reviewModal.action === "APPROVED" ? "ثبت تایید مالی" : "ارسال جهت اصلاح"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Full Edit Modal for Purchase Invoice (ADMIN & SITE_SUPERVISOR) */}
        {editModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
            <form
              onSubmit={handleSaveEditInvoice}
              className="bg-white rounded-3xl max-w-md w-full p-5 space-y-3 shadow-2xl text-xs my-8"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="font-extrabold text-sm text-slate-900">
                  ویرایش فاکتور {toPersianDigits(editModal.batch.batchNumber)}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">نام فروشنده</label>
                  <input
                    type="text"
                    value={eSupplier}
                    onChange={(e) => setESupplier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">شماره فاکتور</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={eInvoiceNo}
                    onChange={(e) => setEInvoiceNo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مبلغ کل (ریال)</label>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    value={eTotalAmount}
                    onChange={(e) => setETotalAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">وضعیت مالی</label>
                  <select
                    value={eFinanceStatus}
                    onChange={(e) =>
                      setEFinanceStatus(
                        e.target.value as "PENDING_REVIEW" | "APPROVED" | "REJECTED"
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                  >
                    <option value="PENDING_REVIEW">منتظر بررسی مالی</option>
                    <option value="APPROVED">تایید شده مالی</option>
                    <option value="REJECTED">نیاز به اصلاح</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  یادداشت / شماره سند مالی
                </label>
                <input
                  type="text"
                  value={eFinanceNote}
                  onChange={(e) => setEFinanceNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={busyId === editModal.batch.id}
                  className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-extrabold cursor-pointer"
                >
                  ذخیره تغییرات
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Audit Log Modal */}
        {auditTarget && (
          <FinanceAuditModal
            entityType="PURCHASE_REQUEST"
            entityId={auditTarget.entityId}
            title={auditTarget.title}
            onClose={() => setAuditTarget(null)}
          />
        )}
      </div>
      )}
    </AppShell>
  );
}
