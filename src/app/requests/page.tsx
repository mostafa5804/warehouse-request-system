"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FastForward,
  PlusCircle,
  Printer,
  Search,
  Shield,
  ShoppingCart,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RequestStatusBadge } from "@/components/StatusBadge";
import {
  isRequestDelayed,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  REQUEST_STATUS_LABELS,
} from "@/lib/constants";
import { formatJalaliPersian, toPersianDigits } from "@/lib/jalali";
import { loadSavedListState, saveListState, useScrollRestoration } from "@/lib/useListState";

interface RequestRow {
  id: string;
  requestNumber: string;
  jalaliDate: string;
  status: string;
  priority?: string;
  updatedAt: string;
  receiverName: string | null;
  department: { id: string; name: string };
  requester: { id: string; fullName: string };
  items: Array<{ id: string; description: string }>;
  purchaseRequest: { id: string; purchaseNumber: string; status: string } | null;
}

export default function RequestsListPage() {
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [role, setRole] = useState("");
  const [slaHours, setSlaHours] = useState(24);
  const [warehouseFormCode, setWarehouseFormCode] = useState("FM 225-040");
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [q, setQ] = useState(() => loadSavedListState("requests", { q: "", status: "ALL", archived: "0" }).q);
  const [debouncedQ, setDebouncedQ] = useState(() => loadSavedListState("requests", { q: "", status: "ALL", archived: "0" }).q);
  const [status, setStatus] = useState(() => {
    if (typeof window !== "undefined") {
      const urlStatus = new URLSearchParams(window.location.search).get("status");
      if (urlStatus) return urlStatus;
    }
    return loadSavedListState("requests", { q: "", status: "ALL", archived: "0" }).status;
  });
  const [showArchived, setShowArchived] = useState(
    () => loadSavedListState("requests", { q: "", status: "ALL", archived: "0" }).archived === "1"
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchMsg, setBatchMsg] = useState("");
  const [batchErr, setBatchErr] = useState("");

  useEffect(() => {
    saveListState("requests", { q, status, archived: showArchived ? "1" : "0" });
  }, [q, status, showArchived]);

  useScrollRestoration("requests", !loading);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadErr("");
    try {
      const params = new URLSearchParams();
      if (status !== "ALL") params.set("status", status);
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
      if (showArchived) params.set("archived", "true");

      const res = await fetch(`/api/requests?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setLoadErr(errData.error || "خطا در دریافت لیست درخواست‌ها");
        return;
      }
      const data = await res.json();
      const rows: RequestRow[] = data.requests || [];
      setRequests(rows);
      const validIds = new Set(rows.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
    } catch {
      setLoadErr("خطا در ارتباط با سرور هنگام بارگذاری لیست درخواست‌ها");
    } finally {
      setLoading(false);
    }
  }, [status, debouncedQ, showArchived]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user?.role) setRole(d.user.role);
        if (d?.settings?.slaThresholdHours && Number(d.settings.slaThresholdHours) > 0) {
          setSlaHours(Number(d.settings.slaThresholdHours));
        }
        if (d?.settings?.warehouseFormCode) {
          setWarehouseFormCode(d.settings.warehouseFormCode);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canBatchApprove = role === "ADMIN" || role === "SITE_SUPERVISOR";
  const allSelected = requests.length > 0 && selectedIds.length === requests.length;
  const selectedRequests = requests.filter((r) => selectedIds.includes(r.id));
  const linkedPurchaseIds = Array.from(
    new Set(
      selectedRequests
        .map((r) => r.purchaseRequest?.id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const approvableCount = selectedRequests.filter((r) =>
    [
      "PENDING_UNIT_SUPERVISOR",
      "PENDING_SUPPORT_SUPERVISOR",
      "PENDING_SITE_SUPERVISOR",
    ].includes(r.status)
  ).length;

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(requests.map((r) => r.id));
    }
  }

  async function handleBatchAction(action: "APPROVE" | "APPROVE_DIRECT_FINANCE") {
    if (selectedIds.length === 0) return;
    const confirmText =
      action === "APPROVE_DIRECT_FINANCE"
        ? `آیا مطمئن هستید؟ ${toPersianDigits(approvableCount)} درخواست منتظر تایید از میان موارد منتخب، مستقیماً تایید و مختومه شده و به بخش مالی ارسال می‌شوند.`
        : `آیا مطمئن هستید که ${toPersianDigits(approvableCount)} درخواست منتظر تایید به صورت گروهی تایید و به انبار ارسال شوند؟`;
    if (!window.confirm(confirmText)) return;

    setBatchBusy(true);
    setBatchErr("");
    setBatchMsg("");
    try {
      const res = await fetch("/api/requests/batch-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBatchErr(data.error || "خطا در انجام عملیات گروهی");
      } else {
        const processed = data.processed ?? data.processedCount ?? 0;
        const skipped = data.skipped ?? data.skippedCount ?? 0;
        const label =
          action === "APPROVE_DIRECT_FINANCE"
            ? "تایید و مختومه (ارسال مستقیم به مالی)"
            : "تایید و ارسال به انبار";
        setBatchMsg(
          `${toPersianDigits(processed)} درخواست با موفقیت ${label} شد.${
            skipped > 0
              ? ` (${toPersianDigits(skipped)} مورد به دلیل وضعیت غیرقابل تایید رد شد)`
              : ""
          }`
        );
        setSelectedIds([]);
        await loadData();
      }
    } catch {
      setBatchErr("خطا در ارتباط با سرور هنگام انجام عملیات گروهی");
    } finally {
      setBatchBusy(false);
    }
  }

  return (
    <AppShell title="لیست درخواست‌های کالا از انبار">
      <div className="space-y-4">
        {role === "REQUESTER" && (
          <div className="bg-sky-50 border border-sky-200 rounded-2xl px-4 py-3 flex items-center gap-2 text-xs text-sky-900">
            <Shield className="w-4 h-4 shrink-0 text-sky-700" />
            <span>
              حریم خصوصی فعال است: در این بخش فقط درخواست‌های ثبت‌شده توسط شخص شما نمایش داده می‌شوند.
            </span>
          </div>
        )}

        {/* Toolbar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="flex flex-col sm:flex-row gap-2 flex-1">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="جستجو بر اساس شماره درخواست یا شرح کالا..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
            >
              <option value="ALL">همه وضعیت‌ها</option>
              <option value="IN_PROGRESS">درخواست‌های جاری (باز)</option>
              {Object.entries(REQUEST_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            {(role === "ADMIN" || role === "SITE_SUPERVISOR") && (
              <button
                type="button"
                onClick={() => setShowArchived((s) => !s)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  showArchived
                    ? "bg-slate-900 text-amber-300 border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-300"
                }`}
              >
                {showArchived ? "نمایش درخواست‌های فعال" : "مشاهده آرشیو"}
              </button>
            )}
          </div>

          {(role === "REQUESTER" || role === "ADMIN" || role === "SITE_SUPERVISOR") && (
            <Link
              href="/requests/new"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold transition"
            >
              <PlusCircle className="w-4 h-4" />
              درخواست جدید
            </Link>
          )}
        </div>

        {loadErr && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
            <span>{loadErr}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadData}
                className="px-2.5 py-1 rounded-lg bg-red-100 hover:bg-red-200 text-red-800 cursor-pointer"
              >
                تلاش مجدد
              </button>
              <button type="button" onClick={() => setLoadErr("")} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {batchErr && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
            <span>{batchErr}</span>
            <button type="button" onClick={() => setBatchErr("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {batchMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2">
            <span>{batchMsg}</span>
            <button type="button" onClick={() => setBatchMsg("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Batch Action Bar */}
        {selectedIds.length > 0 && (
          <div className="sticky top-2 z-20 bg-slate-900 text-white rounded-2xl p-3.5 shadow-lg border border-slate-700 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-sky-500 text-white">
                {toPersianDigits(selectedIds.length)} مورد انتخاب‌شده
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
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
                    `/requests/batch-print?ids=${encodeURIComponent(selectedIds.join(","))}`,
                    "_blank"
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                چاپ گروهی درخواست‌ها ({toPersianDigits(selectedIds.length)})
              </button>

              {role !== "REQUESTER" && linkedPurchaseIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      `/purchases/batch-print?ids=${encodeURIComponent(linkedPurchaseIds.join(","))}`,
                      "_blank"
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  چاپ گروهی برگه‌های خرید مرتبط ({toPersianDigits(linkedPurchaseIds.length)})
                </button>
              )}

              {canBatchApprove && approvableCount > 0 && (
                <>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => handleBatchAction("APPROVE")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    تایید گروهی به انبار ({toPersianDigits(approvableCount)})
                  </button>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => handleBatchAction("APPROVE_DIRECT_FINANCE")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    تایید و مختومه مستقیم به مالی ({toPersianDigits(approvableCount)})
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : requests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            هیچ درخواستی با این فیلتر یافت نشد.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 accent-sky-700 rounded cursor-pointer"
                />
                انتخاب همه ({toPersianDigits(requests.length)} مورد)
              </label>
              <span className="text-[11px] text-slate-400">
                برای چاپ یا تایید گروهی، موارد دلخواه را تیک بزنید
              </span>
            </div>

            {requests.map((r) => {
              const isSelected = selectedIds.includes(r.id);
              return (
              <div
                key={r.id}
                className={`rounded-2xl border p-4 shadow-sm transition ${
                  isSelected
                    ? "bg-sky-50/40 border-sky-500 ring-1 ring-sky-200"
                    : "bg-white border-slate-200 hover:border-sky-300"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(r.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`انتخاب ${r.requestNumber}`}
                      className="w-4 h-4 accent-sky-700 rounded cursor-pointer shrink-0"
                    />
                    <Link
                      href={`/requests/${r.id}`}
                      className="font-bold text-base text-sky-900 hover:underline"
                    >
                      {toPersianDigits(r.requestNumber)}
                    </Link>
                    <RequestStatusBadge status={r.status} />
                    {r.priority && r.priority !== "NORMAL" && (
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${PRIORITY_COLORS[r.priority]}`}
                      >
                        {PRIORITY_LABELS[r.priority]}
                      </span>
                    )}
                    {isRequestDelayed(r.updatedAt, r.status, slaHours) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white">
                        <AlertTriangle className="w-3 h-3" />
                        تاخیر SLA
                      </span>
                    )}
                    {r.purchaseRequest && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
                        خرید: {toPersianDigits(r.purchaseRequest.purchaseNumber)}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 font-medium">
                    تاریخ شمسی: {formatJalaliPersian(r.jalaliDate)}
                  </div>
                </div>

                <div className="mt-2 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    واحد: <strong className="text-slate-800">{r.department.name}</strong>
                  </span>
                  <span>
                    درخواست‌کننده: <strong className="text-slate-800">{r.requester.fullName}</strong>
                  </span>
                  {r.receiverName && (
                    <span>
                      تحویل‌گیرنده: <strong className="text-slate-800">{r.receiverName}</strong>
                    </span>
                  )}
                </div>

                <div className="mt-2.5 text-xs text-slate-500 line-clamp-1">
                  اقلام ({toPersianDigits(r.items.length)} مورد):{" "}
                  {r.items.map((i) => i.description).join("، ")}
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <Link
                    href={`/requests/${r.id}/print`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    چاپ فرم {warehouseFormCode}
                  </Link>
                  <Link
                    href={`/requests/${r.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold"
                  >
                    مشاهده و پیگیری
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
