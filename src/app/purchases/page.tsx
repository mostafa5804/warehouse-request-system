"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { CheckCircle2, CheckSquare, Layers, Printer, Search, ShoppingCart, X } from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { PurchaseStatusBadge } from "@/components/StatusBadge";
import { PURCHASE_STATUS_LABELS } from "@/lib/constants";
import {
  formatJalaliPersian,
  formatNumberFa,
  normalizePersianText,
  toPersianDigits,
} from "@/lib/jalali";
import { loadSavedListState, saveListState, useScrollRestoration } from "@/lib/useListState";

interface PurchaseRow {
  id: string;
  purchaseNumber: string;
  jalaliDate: string;
  status: string;
  isConsolidated?: boolean;
  sourceRequestNumbers?: string | null;
  customBuyerEnabled?: boolean;
  assignedBuyer?: { id: string; fullName: string } | null;
  department: { name: string };
  requester: { fullName: string };
  items: Array<{
    id: string;
    description: string;
    unit: string;
    requiredQty: number;
    purchasedQty: number;
    receivedByWarehouseQty: number;
  }>;
  batches: Array<{ id: string; status: string }>;
}

interface AwaitingRequest {
  id: string;
  requestNumber: string;
  jalaliDate: string;
  department: { name: string };
  requester: { fullName: string };
  items: Array<{
    id: string;
    description: string;
    unit: string;
    shortageQty: number;
  }>;
}

export default function PurchasesListPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [awaitingQueue, setAwaitingQueue] = useState<AwaitingRequest[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedPurchaseIds, setSelectedPurchaseIds] = useState<string[]>([]);
  const [consolidateNotes, setConsolidateNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(() => {
    if (typeof window !== "undefined") {
      const urlStatus = new URLSearchParams(window.location.search).get("status");
      if (urlStatus) return urlStatus;
    }
    return loadSavedListState("purchases", { q: "", status: "ALL", archived: "0", viewMode: "list" }).status;
  });
  const [q, setQ] = useState(
    () => loadSavedListState("purchases", { q: "", status: "ALL", archived: "0", viewMode: "list" }).q
  );
  const [debouncedQ, setDebouncedQ] = useState(
    () => loadSavedListState("purchases", { q: "", status: "ALL", archived: "0", viewMode: "list" }).q
  );
  const [basketPurchases, setBasketPurchases] = useState<PurchaseRow[]>([]);
  const [showArchived, setShowArchived] = useState(
    () => loadSavedListState("purchases", { q: "", status: "ALL", archived: "0", viewMode: "list" }).archived === "1"
  );
  const [viewMode, setViewMode] = useState<"list" | "assigned" | "consolidate" | "basket">(() => {
    if (typeof window !== "undefined") {
      if (new URLSearchParams(window.location.search).get("scope") === "assigned") {
        return "assigned";
      }
    }
    const saved = loadSavedListState("purchases", { q: "", status: "ALL", archived: "0", viewMode: "list" }).viewMode;
    return saved === "assigned" || saved === "consolidate" || saved === "basket" ? saved : "list";
  });
  const [assignedPurchases, setAssignedPurchases] = useState<PurchaseRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    saveListState("purchases", {
      q,
      status,
      archived: showArchived ? "1" : "0",
      viewMode,
    });
  }, [q, status, showArchived, viewMode]);

  useScrollRestoration("purchases", !loading);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (status !== "ALL") params.set("status", status);
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    if (showArchived) params.set("archived", "true");

    let role: string | undefined;
    const meRes = await fetch("/api/auth/me");
    if (meRes.ok) {
      const md = await meRes.json();
      setUser(md.user);
      role = md.user?.role;
    }
    const isPrivilegedPurchaseViewer =
      role !== undefined &&
      ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "PROCUREMENT", "FINANCE"].includes(role);
    if (role !== undefined && !isPrivilegedPurchaseViewer && viewMode !== "assigned") {
      setViewMode("assigned");
    }
    const canSeeQueue =
      role !== undefined &&
      ["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(role);

    const assignedParams = new URLSearchParams(params);
    assignedParams.set("scope", "assigned");

    const [purRes, assignedRes, basketRes, queueRes] = await Promise.all([
      isPrivilegedPurchaseViewer
        ? fetch(`/api/purchases?${params.toString()}`)
        : Promise.resolve(null),
      fetch(`/api/purchases?${assignedParams.toString()}`),
      isPrivilegedPurchaseViewer
        ? fetch("/api/purchases?status=OPEN_ALL")
        : Promise.resolve(null),
      canSeeQueue ? fetch("/api/purchases/consolidate") : Promise.resolve(null),
    ]);

    if (assignedRes.ok) {
      const ad = await assignedRes.json();
      setAssignedPurchases(ad.purchases || []);
    }
    if (basketRes && basketRes.ok) {
      const bd = await basketRes.json();
      setBasketPurchases(bd.purchases || []);
    }
    if (purRes && purRes.ok) {
      const data = await purRes.json();
      const rows: PurchaseRow[] = data.purchases || [];
      setPurchases(rows);
      const validIds = new Set(rows.map((p) => p.id));
      setSelectedPurchaseIds((prev) => prev.filter((id) => validIds.has(id)));
    } else if (!isPrivilegedPurchaseViewer) {
      setPurchases([]);
    }
    if (queueRes && queueRes.ok) {
      const qd = await queueRes.json();
      setAwaitingQueue(qd.requests || []);
    } else if (!canSeeQueue) {
      setAwaitingQueue([]);
    }
    setLoading(false);
  }, [status, debouncedQ, showArchived]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateConsolidated() {
    if (selectedIds.length === 0) {
      setErr("حداقل یک برگ درخواست را برای صدور برگه خرید تجمیعی انتخاب کنید.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/purchases/consolidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestIds: selectedIds,
          notes: consolidateNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در صدور برگه خرید تجمیعی");
      } else {
        setMsg(
          `برگه خرید تجمیعی ${data.purchase.purchaseNumber} صادر و برای تایید سرپرست کارگاه ارسال شد.`
        );
        setSelectedIds([]);
        setConsolidateNotes("");
        setViewMode("list");
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  const consolidatedBasket = useMemo(() => {
    const map = new Map<
      string,
      {
        description: string;
        unit: string;
        totalRemaining: number;
        sources: Array<{ purchaseId: string; purchaseNumber: string; department: string; qty: number }>;
      }
    >();

    for (const p of basketPurchases) {
      if (["COMPLETED", "REJECTED", "PENDING_SITE_APPROVAL"].includes(p.status)) continue;
      for (const item of p.items) {
        const rem = Number(Math.max(0, item.requiredQty - item.purchasedQty).toFixed(4));
        if (rem <= 0.0001) continue;
        const key = `${normalizePersianText(item.description).toLowerCase()}__${normalizePersianText(item.unit)}`;
        const existing = map.get(key);
        if (existing) {
          existing.totalRemaining = Number((existing.totalRemaining + rem).toFixed(4));
          existing.sources.push({
            purchaseId: p.id,
            purchaseNumber: p.purchaseNumber,
            department: p.department.name,
            qty: rem,
          });
        } else {
          map.set(key, {
            description: normalizePersianText(item.description),
            unit: normalizePersianText(item.unit),
            totalRemaining: rem,
            sources: [
              {
                purchaseId: p.id,
                purchaseNumber: p.purchaseNumber,
                department: p.department.name,
                qty: rem,
              },
            ],
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalRemaining - a.totalRemaining);
  }, [basketPurchases]);

  const isWarehouseOrAdmin =
    user && ["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role);
  const canBatchApprovePurchases = Boolean(
    user && ["ADMIN", "SITE_SUPERVISOR"].includes(user.role)
  );
  const allPurchasesSelected =
    purchases.length > 0 && selectedPurchaseIds.length === purchases.length;
  const pendingApprovalSelectedCount = purchases.filter(
    (p) => selectedPurchaseIds.includes(p.id) && p.status === "PENDING_SITE_APPROVAL"
  ).length;

  function toggleSelectPurchase(id: string) {
    setSelectedPurchaseIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllPurchases() {
    if (allPurchasesSelected) {
      setSelectedPurchaseIds([]);
    } else {
      setSelectedPurchaseIds(purchases.map((p) => p.id));
    }
  }

  async function handleBatchApprovePurchases() {
    if (selectedPurchaseIds.length === 0) return;
    if (
      !window.confirm(
        `آیا مطمئن هستید که ${toPersianDigits(pendingApprovalSelectedCount)} برگه خرید منتظر تایید به صورت گروهی تایید و به واحد خرید ارسال شوند؟`
      )
    ) {
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/purchases/batch-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedPurchaseIds, action: "APPROVE" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در تایید گروهی برگه‌های خرید");
      } else {
        const processed = data.processed ?? data.processedCount ?? 0;
        const skipped = data.skipped ?? data.skippedCount ?? 0;
        setMsg(
          `${toPersianDigits(processed)} برگه خرید با موفقیت تایید و برای خرید ارسال شد.${
            skipped > 0
              ? ` (${toPersianDigits(skipped)} مورد در وضعیت منتظر تایید نبود و رد شد)`
              : ""
          }`
        );
        setSelectedPurchaseIds([]);
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="لیست درخواست‌های خرید (تایید کارگاه، تفکیکی و تجمیعی)">
      <div className="space-y-4">
        {err && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
            {err}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            {msg}
          </div>
        )}

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-xl gap-1">
              {user &&
                ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "PROCUREMENT", "FINANCE"].includes(
                  user.role
                ) && (
                  <button
                    onClick={() => setViewMode("list")}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                      viewMode === "list"
                        ? "bg-purple-700 text-white shadow"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    برگه‌های خرید ({toPersianDigits(purchases.length)})
                  </button>
                )}

              {(assignedPurchases.length > 0 ||
                viewMode === "assigned" ||
                (user &&
                  !["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "PROCUREMENT", "FINANCE"].includes(
                    user.role
                  ))) && (
                <button
                  onClick={() => setViewMode("assigned")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    viewMode === "assigned"
                      ? "bg-indigo-600 text-white shadow"
                      : "text-indigo-700 hover:text-indigo-900"
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  خریدهای ارجاع‌شده به من ({toPersianDigits(assignedPurchases.length)})
                </button>
              )}

              {isWarehouseOrAdmin && (
                <button
                  onClick={() => setViewMode("consolidate")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    viewMode === "consolidate"
                      ? "bg-sky-700 text-white shadow"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  صف تجمیع انبار ({toPersianDigits(awaitingQueue.length)})
                </button>
              )}

              <button
                onClick={() => setViewMode("basket")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  viewMode === "basket"
                    ? "bg-purple-700 text-white shadow"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                سبد خرید اقلام باز ({toPersianDigits(consolidatedBasket.length)})
              </button>
            </div>

            {user && ["ADMIN", "SITE_SUPERVISOR"].includes(user.role) && (
              <button
                type="button"
                onClick={() => setShowArchived((s) => !s)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  showArchived
                    ? "bg-slate-900 text-amber-300 border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-300"
                }`}
              >
                {showArchived ? "نمایش فعال‌ها" : "مشاهده آرشیو"}
              </button>
            )}
          </div>

          {(viewMode === "list" || viewMode === "assigned") && (
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="جستجو بر اساس شماره خرید، شماره درخواست انبار یا شرح کالا..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-purple-600"
                />
              </div>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">همه وضعیت‌ها</option>
                <option value="OPEN_ALL">خریدهای باز (جاری)</option>
                {Object.entries(PURCHASE_STATUS_LABELS)
                  .filter(
                    ([k]) =>
                      !(
                        user?.role === "PROCUREMENT" &&
                        ["PENDING_SITE_APPROVAL", "REJECTED"].includes(k)
                      )
                  )
                  .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div className="space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : viewMode === "assigned" ? (
          <div className="space-y-3">
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 text-xs text-indigo-950 font-semibold">
              برگه‌های خریدی که به‌صورت موردی برای اقدام خرید، ثبت قیمت و آپلود فاکتور به شما ارجاع داده شده‌اند:
            </div>
            {assignedPurchases.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
                هیچ برگه خریدی به شما ارجاع داده نشده است.
              </div>
            ) : (
              assignedPurchases.map((p) => (
                <Link
                  key={p.id}
                  href={`/purchases/${p.id}`}
                  className="block rounded-2xl border border-indigo-200 bg-white hover:border-indigo-400 p-4 shadow-sm transition"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <ShoppingCart className="w-4 h-4 text-indigo-700" />
                      <span className="font-bold text-base text-indigo-950">
                        {toPersianDigits(p.purchaseNumber)}
                      </span>
                      <PurchaseStatusBadge status={p.status} />
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
                        ارجاع‌شده به من
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatJalaliPersian(p.jalaliDate)} • {p.department.name}
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 mt-2 truncate">
                    اقلام: {p.items.map((it) => `${it.description} (${formatNumberFa(it.requiredQty)} ${it.unit})`).join("، ")}
                  </div>
                </Link>
              ))
            )}
          </div>
        ) : viewMode === "consolidate" ? (
          <div className="bg-white rounded-2xl border border-sky-200 shadow-sm p-5 space-y-4">
            <div>
              <h2 className="font-bold text-sm text-sky-950">
                تجمیع چند برگ درخواست انبار در یک برگه درخواست خرید
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                درخواست‌هایی که انباردار در صف تجمیع قرار داده را انتخاب کنید تا اقلام مشابه آن‌ها با هم جمع شده و یک برگه خرید تجمیعی جهت تایید سرپرست کارگاه صادر شود.
              </p>
            </div>

            {awaitingQueue.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                در حال حاضر هیچ درخواستی در صف تجمیع انبار وجود ندارد.
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {awaitingQueue.map((req) => {
                    const checked = selectedIds.includes(req.id);
                    return (
                      <label
                        key={req.id}
                        className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition ${
                          checked ? "bg-sky-50 border-sky-500" : "bg-slate-50 border-slate-200"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds((p) => [...p, req.id]);
                            } else {
                              setSelectedIds((p) => p.filter((x) => x !== req.id));
                            }
                          }}
                          className="w-4 h-4 mt-1 accent-sky-700"
                        />
                        <div className="flex-1 text-xs">
                          <div className="font-bold text-slate-900">
                            {toPersianDigits(req.requestNumber)} — {req.department.name} (
                            {req.requester.fullName})
                          </div>
                          <div className="text-slate-600 mt-1">
                            کسری‌ها:{" "}
                            {req.items
                              .map(
                                (it) =>
                                  `${it.description} (${formatNumberFa(it.shortageQty)} ${it.unit})`
                              )
                              .join(" • ")}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <input
                  type="text"
                  value={consolidateNotes}
                  onChange={(e) => setConsolidateNotes(e.target.value)}
                  placeholder="توضیحات برگه خرید تجمیعی (اختیاری)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />

                <button
                  type="button"
                  disabled={busy || selectedIds.length === 0}
                  onClick={handleCreateConsolidated}
                  className="px-6 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                >
                  صدور برگه خرید تجمیعی ({toPersianDigits(selectedIds.length)} درخواست) و ارسال به کارگاه
                </button>
              </>
            )}
          </div>
        ) : viewMode === "basket" ? (
          consolidatedBasket.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              در حال حاضر هیچ قلم تاییدشده‌ای در سبد خرید وجود ندارد.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-purple-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-purple-50 border-b border-purple-100 text-xs font-bold text-purple-950">
                تجمیع اقلام تاییدشده در برگه‌های خرید باز
              </div>
              <div className="divide-y divide-slate-100">
                {consolidatedBasket.map((row, idx) => (
                  <div key={idx} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-extrabold text-sm text-slate-900">
                        {row.description}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {row.sources.map((s, si) => (
                          <Link
                            key={si}
                            href={`/purchases/${s.purchaseId}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-purple-100 text-[11px] text-slate-700 hover:text-purple-900 transition"
                          >
                            <span>{s.department}:</span>
                            <strong>{formatNumberFa(s.qty)} {row.unit}</strong>
                            <span className="text-slate-400">({toPersianDigits(s.purchaseNumber)})</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                    <div className="px-4 py-2 rounded-xl bg-purple-700 text-white text-center shrink-0">
                      <div className="text-[10px] opacity-85">جمع کل خرید</div>
                      <div className="font-black text-base">
                        {formatNumberFa(row.totalRemaining)} {row.unit}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        ) : purchases.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            هیچ درخواست خریدی وجود ندارد.
          </div>
        ) : (
          <div className="space-y-3">
            {selectedPurchaseIds.length > 0 && (
              <div className="sticky top-2 z-20 bg-purple-950 text-white rounded-2xl p-3.5 shadow-lg border border-purple-800 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-purple-600 text-white">
                    {toPersianDigits(selectedPurchaseIds.length)} برگه انتخاب‌شده
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPurchaseIds([])}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-900 hover:bg-purple-800 text-purple-100 text-[11px] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    لغو انتخاب
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        `/purchases/batch-print?ids=${encodeURIComponent(selectedPurchaseIds.join(","))}`,
                        "_blank"
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-purple-950 hover:bg-purple-50 text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    چاپ گروهی برگه‌های خرید ({toPersianDigits(selectedPurchaseIds.length)})
                  </button>

                  {canBatchApprovePurchases && pendingApprovalSelectedCount > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleBatchApprovePurchases}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      تایید گروهی برگه‌های خرید ({toPersianDigits(pendingApprovalSelectedCount)})
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between px-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allPurchasesSelected}
                  onChange={toggleSelectAllPurchases}
                  className="w-4 h-4 accent-purple-700 rounded cursor-pointer"
                />
                انتخاب همه ({toPersianDigits(purchases.length)} برگه)
              </label>
              <span className="text-[11px] text-slate-400">
                برای چاپ یا تایید گروهی، برگه‌های دلخواه را انتخاب کنید
              </span>
            </div>

            {purchases.map((p) => {
              const pendingWarehouseCount = p.batches.filter(
                (b) => b.status === "PENDING_WAREHOUSE_RECEIPT"
              ).length;
              const isSelected = selectedPurchaseIds.includes(p.id);
              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-4 shadow-sm transition ${
                    isSelected
                      ? "bg-purple-50/40 border-purple-500 ring-1 ring-purple-200"
                      : "bg-white border-slate-200 hover:border-purple-300"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectPurchase(p.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`انتخاب ${p.purchaseNumber}`}
                        className="w-4 h-4 accent-purple-700 rounded cursor-pointer shrink-0"
                      />
                      <ShoppingCart className="w-4 h-4 text-purple-700" />
                      <Link
                        href={`/purchases/${p.id}`}
                        className="font-bold text-base text-purple-950 hover:underline"
                      >
                        {toPersianDigits(p.purchaseNumber)}
                      </Link>
                      <PurchaseStatusBadge status={p.status} />
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                        {p.isConsolidated ? "تجمیعی" : "تفکیکی"}
                      </span>
                      {p.customBuyerEnabled && p.assignedBuyer && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
                          ارجاعی: {p.assignedBuyer.fullName}
                        </span>
                      )}
                      {pendingWarehouseCount > 0 && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          {toPersianDigits(pendingWarehouseCount)} نوبت منتظر رسید انبار
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-500">
                      تاریخ شمسی: {formatJalaliPersian(p.jalaliDate)}
                    </span>
                  </div>

                  <div className="mt-2 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      درخواست‌های انبار مرجع:{" "}
                      <strong>{toPersianDigits(p.sourceRequestNumbers || "—")}</strong>
                    </span>
                    <span>
                      واحد: <strong>{p.department.name}</strong>
                    </span>
                    <span>
                      تعداد اقلام: <strong>{toPersianDigits(p.items.length)}</strong>
                    </span>
                  </div>

                  <div className="mt-2 text-xs text-slate-500 line-clamp-1">
                    {p.items.map((i) => i.description).join("، ")}
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <Link
                      href={`/purchases/${p.id}/print`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      چاپ فرم خرید
                    </Link>
                    <Link
                      href={`/purchases/${p.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold"
                    >
                      مدیریت و بررسی
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
