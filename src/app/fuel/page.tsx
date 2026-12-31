"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Calendar,
  Download,
  FileSpreadsheet,
  Fuel,
  PlusCircle,
  Search,
  Truck,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { JalaliDatePicker } from "@/components/JalaliDatePicker";
import {
  FUEL_STATUS_COLORS,
  FUEL_STATUS_LABELS,
  RECIPIENT_TYPE_LABELS,
} from "@/lib/constants";
import {
  formatJalaliPersian,
  formatNumberFa,
  getTodayJalali,
  toEnglishDigits,
  toPersianDigits,
} from "@/lib/jalali";
import { loadSavedListState, saveListState, useScrollRestoration } from "@/lib/useListState";

function isJalaliLeapYear(y: number): boolean {
  return [1, 5, 9, 13, 17, 22, 26, 30].includes(y % 33);
}

function jalaliMonthLength(y: number, m: number): number {
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  return isJalaliLeapYear(y) ? 30 : 29;
}

interface FuelRecipient {
  id: string;
  name: string;
  type: string;
  code: string | null;
}

interface FuelItemType {
  id: string;
  name: string;
  unit: string;
}

interface FuelRequestItem {
  id: string;
  itemName: string;
  unit: string;
  requestedQty: number;
  approvedQty: number | null;
  deliveredQty: number | null;
}

interface FuelRequestRow {
  id: string;
  requestNumber: string;
  jalaliDate: string;
  deliveredJalaliDate: string | null;
  status: string;
  machineInfo: string | null;
  driverOrReceiverName: string | null;
  recipient: FuelRecipient;
  requester: { id: string; fullName: string };
  items: FuelRequestItem[];
}

interface KardexResponse {
  summary: {
    totalDeliveries: number;
    byItem: Array<{ itemName: string; unit: string; totalQty: number; count: number }>;
  };
  byRecipient: Array<{
    recipientId: string;
    recipientName: string;
    recipientType: string;
    deliveriesCount: number;
    items: Array<{ itemName: string; unit: string; totalQty: number }>;
  }>;
  byDay: Array<{
    date: string;
    deliveriesCount: number;
    items: Array<{ itemName: string; unit: string; totalQty: number }>;
  }>;
  byMonth: Array<{
    month: string;
    deliveriesCount: number;
    items: Array<{ itemName: string; unit: string; totalQty: number }>;
  }>;
  ledger: Array<{
    id: string;
    requestId: string;
    requestNumber: string;
    deliveredDate: string;
    recipientName: string;
    recipientType: string;
    machineInfo: string | null;
    driverOrReceiverName: string | null;
    itemName: string;
    unit: string;
    requestedQty: number;
    approvedQty: number;
    deliveredQty: number;
    requesterName: string;
    deliveredByName: string;
  }>;
}

export default function FuelPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tab, setTab] = useState<"requests" | "kardex">(() =>
    loadSavedListState("fuel", { tab: "requests", status: "ALL", recipient: "ALL", q: "" }).tab === "kardex"
      ? "kardex"
      : "requests"
  );
  const [recipients, setRecipients] = useState<FuelRecipient[]>([]);
  const [itemTypes, setItemTypes] = useState<FuelItemType[]>([]);

  // List filters
  const [requests, setRequests] = useState<FuelRequestRow[]>([]);
  const [statusFilter, setStatusFilter] = useState(
    () => loadSavedListState("fuel", { tab: "requests", status: "ALL", recipient: "ALL", q: "" }).status
  );
  const [recipientFilter, setRecipientFilter] = useState(
    () => loadSavedListState("fuel", { tab: "requests", status: "ALL", recipient: "ALL", q: "" }).recipient
  );
  const [searchQ, setSearchQ] = useState(
    () => loadSavedListState("fuel", { tab: "requests", status: "ALL", recipient: "ALL", q: "" }).q
  );
  const [debouncedQ, setDebouncedQ] = useState(
    () => loadSavedListState("fuel", { tab: "requests", status: "ALL", recipient: "ALL", q: "" }).q
  );
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    saveListState("fuel", {
      tab,
      status: statusFilter,
      recipient: recipientFilter,
      q: searchQ,
    });
  }, [tab, statusFilter, recipientFilter, searchQ]);

  useScrollRestoration("fuel", !loadingList);
  const [listError, setListError] = useState("");
  const [kardexError, setKardexError] = useState("");
  const [initError, setInitError] = useState("");

  // Kardex filters
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [kRecipientId, setKRecipientId] = useState("ALL");
  const [kRecipientType, setKRecipientType] = useState("ALL");
  const [kItemTypeId, setKItemTypeId] = useState("ALL");
  const [kardexView, setKardexView] = useState<"ledger" | "recipient" | "day" | "month">(
    "recipient"
  );
  const [kardex, setKardex] = useState<KardexResponse | null>(null);
  const [loadingKardex, setLoadingKardex] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/fuel-config").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([me, cfg]) => {
        if (me?.user) setUser(me.user);
        if (cfg?.recipients) setRecipients(cfg.recipients);
        if (cfg?.itemTypes) setItemTypes(cfg.itemTypes);
        if (!me?.user) setInitError("خطا در دریافت اطلاعات کاربر. لطفاً صفحه را دوباره بارگذاری کنید.");
      })
      .catch(() => {
        setInitError("خطا در ارتباط با سرور. اتصال اینترنت را بررسی کنید.");
      });
  }, []);

  // Debounce search input (300ms)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(searchQ), 300);
    return () => clearTimeout(t);
  }, [searchQ]);

  const loadRequests = useCallback(async () => {
    setLoadingList(true);
    setListError("");
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (recipientFilter !== "ALL") params.set("recipientId", recipientFilter);
      if (debouncedQ.trim()) params.set("q", toEnglishDigits(debouncedQ.trim()));
      const res = await fetch(`/api/fuel?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRequests(data.requests || []);
      } else {
        const data = await res.json().catch(() => ({}));
        setListError(data.error || "خطا در دریافت لیست حواله‌های سوخت.");
      }
    } catch {
      setListError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter, recipientFilter, debouncedQ]);

  const loadKardex = useCallback(async () => {
    setLoadingKardex(true);
    setKardexError("");
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
      if (kRecipientId !== "ALL") params.set("recipientId", kRecipientId);
      if (kRecipientType !== "ALL") params.set("recipientType", kRecipientType);
      if (kItemTypeId !== "ALL") params.set("itemTypeId", kItemTypeId);
      const res = await fetch(`/api/fuel/kardex?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setKardex(data);
      } else {
        const data = await res.json().catch(() => ({}));
        setKardexError(data.error || "خطا در دریافت کاردکس سوخت.");
      }
    } catch {
      setKardexError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoadingKardex(false);
    }
  }, [fromDate, toDate, kRecipientId, kRecipientType, kItemTypeId]);

  useEffect(() => {
    if (tab === "requests") {
      loadRequests();
    } else {
      loadKardex();
    }
  }, [tab, loadRequests, loadKardex]);

  function applyQuickRange(mode: "today" | "thisMonth" | "all") {
    if (mode === "all") {
      setFromDate("");
      setToDate("");
      return;
    }
    const today = getTodayJalali(); // YYYY/MM/DD
    if (mode === "today") {
      setFromDate(today);
      setToDate(today);
    } else if (mode === "thisMonth") {
      const parts = toEnglishDigits(today).split("/");
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const prefix = today.slice(0, 7);
      const lastDay = jalaliMonthLength(y, m);
      setFromDate(`${prefix}/01`);
      setToDate(`${prefix}/${String(lastDay).padStart(2, "0")}`);
    }
  }

  function getExportUrl() {
    const params = new URLSearchParams();
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    if (kRecipientId !== "ALL") params.set("recipientId", kRecipientId);
    if (kRecipientType !== "ALL") params.set("recipientType", kRecipientType);
    if (kItemTypeId !== "ALL") params.set("itemTypeId", kItemTypeId);
    return `/api/fuel/kardex/export?${params.toString()}`;
  }

  const canCreate = Boolean(
    user?.canRequestFuel ||
      user?.role === "ADMIN" ||
      user?.role === "SITE_SUPERVISOR"
  );

  return (
    <AppShell title="سوخت، گازوئیل و روان‌کارها">
      <div className="space-y-5">
        {/* Top Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab("requests")}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 ${
                tab === "requests"
                  ? "bg-[#0a1628] text-white shadow"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Fuel className="w-4 h-4 text-amber-400" />
              درخواست‌ها و حواله‌ها
            </button>
            <button
              onClick={() => setTab("kardex")}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 ${
                tab === "kardex"
                  ? "bg-[#0a1628] text-white shadow"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              کاردکس و گزارش خروجی
            </button>
          </div>

          {canCreate && (
            <Link
              href="/fuel/new"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-extrabold text-xs shadow-md transition"
            >
              <PlusCircle className="w-4 h-4" />
              ثبت درخواست گازوئیل / سوخت جدید
            </Link>
          )}
        </div>

        {initError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
            {initError}
          </div>
        )}

        {/* TAB 1: Requests List */}
        {tab === "requests" && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 shadow-sm">
              <div className="relative md:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="جستجو شماره حواله، پیمانکار، کد دستگاه، نام راننده..."
                  className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-sky-500"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="ALL">همه وضعیت‌ها</option>
                {Object.entries(FUEL_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={recipientFilter}
                onChange={(e) => setRecipientFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="ALL">همه پیمانکاران / تحویل‌گیرندگان</option>
                {recipients.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({RECIPIENT_TYPE_LABELS[r.type] || r.type})
                  </option>
                ))}
              </select>
            </div>

            {listError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
                <span>{listError}</span>
                <button
                  onClick={() => loadRequests()}
                  className="px-3 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  تلاش مجدد
                </button>
              </div>
            )}

            {/* List */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {loadingList ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  در حال بارگذاری لیست حواله‌های سوخت...
                </div>
              ) : requests.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  هنوز درخواستی در بخش سوخت و روان‌کارها ثبت نشده است.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {requests.map((r) => (
                    <Link
                      key={r.id}
                      href={`/fuel/${r.id}`}
                      className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 block"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-slate-900">
                            {toPersianDigits(r.requestNumber)}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              FUEL_STATUS_COLORS[r.status] || "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {FUEL_STATUS_LABELS[r.status] || r.status}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            {r.recipient.name} (
                            {RECIPIENT_TYPE_LABELS[r.recipient.type] || r.recipient.type})
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 font-semibold flex flex-wrap gap-2">
                          {r.items.map((it) => (
                            <span
                              key={it.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100"
                            >
                              {it.itemName}:{" "}
                              <strong>
                                {formatNumberFa(
                                  it.deliveredQty ?? it.approvedQty ?? it.requestedQty
                                )}{" "}
                                {it.unit}
                              </strong>
                            </span>
                          ))}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-3 flex-wrap">
                          <span>ثبت: {formatJalaliPersian(r.jalaliDate)}</span>
                          <span>درخواست‌کننده: {r.requester.fullName}</span>
                          {r.machineInfo && (
                            <span className="inline-flex items-center gap-1">
                              <Truck className="w-3 h-3" />
                              {r.machineInfo}
                            </span>
                          )}
                          {r.driverOrReceiverName && (
                            <span>راننده/گیرنده: {r.driverOrReceiverName}</span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-sky-700 inline-flex items-center gap-1 shrink-0">
                        مشاهده و اقدام <ArrowLeft className="w-3.5 h-3.5" />
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Kardex & Reporting */}
        {tab === "kardex" && (
          <div className="space-y-4">
            {/* Filters Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-extrabold text-slate-700">بازه سریع:</span>
                  <button
                    onClick={() => applyQuickRange("today")}
                    className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-sky-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    امروز
                  </button>
                  <button
                    onClick={() => applyQuickRange("thisMonth")}
                    className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-sky-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    این ماه
                  </button>
                  <button
                    onClick={() => applyQuickRange("all")}
                    className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-sky-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    کل دوره
                  </button>
                </div>

                <a
                  href={getExportUrl()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  خروجی اکسل کاردکس (.xlsx)
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    از تاریخ تحویل
                  </label>
                  <JalaliDatePicker value={fromDate} onChange={setFromDate} />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    تا تاریخ تحویل
                  </label>
                  <JalaliDatePicker value={toDate} onChange={setToDate} />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    پیمانکار / تحویل‌گیرنده
                  </label>
                  <select
                    value={kRecipientId}
                    onChange={(e) => setKRecipientId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="ALL">همه تحویل‌گیرندگان</option>
                    {recipients.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    نوع (پیمانکار / شرکتی)
                  </label>
                  <select
                    value={kRecipientType}
                    onChange={(e) => setKRecipientType(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="ALL">همه انواع</option>
                    <option value="CONTRACTOR">فقط پیمانکاران</option>
                    <option value="COMPANY">فقط شرکتی</option>
                    <option value="OTHER">سایر</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    نوع سوخت / روغن
                  </label>
                  <select
                    value={kItemTypeId}
                    onChange={(e) => setKItemTypeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="ALL">همه اقلام</option>
                    {itemTypes.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {kardexError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
                <span>{kardexError}</span>
                <button
                  onClick={() => loadKardex()}
                  className="px-3 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  تلاش مجدد
                </button>
              </div>
            )}

            {/* KPI Totals */}
            {loadingKardex || !kardex ? (
              <div className="p-10 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
                در حال محاسبه کاردکس...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <div className="text-xs font-bold text-slate-500">تعداد حواله‌های تحویلی</div>
                    <div className="text-2xl font-black text-slate-900 mt-2">
                      {toPersianDigits(kardex.summary.totalDeliveries)}
                    </div>
                  </div>
                  {kardex.summary.byItem.map((it) => (
                    <div
                      key={`${it.itemName}-${it.unit}`}
                      className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-sm"
                    >
                      <div className="text-xs font-bold text-emerald-700">
                        مجموع {it.itemName}
                      </div>
                      <div className="text-2xl font-black text-slate-900 mt-2">
                        {formatNumberFa(it.totalQty)}{" "}
                        <span className="text-xs font-bold text-slate-500">{it.unit}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        در {toPersianDigits(it.count)} نوبت تحویل
                      </div>
                    </div>
                  ))}
                </div>

                {/* Sub-views switcher */}
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { id: "recipient", label: "تفکیک پیمانکار / شرکتی", icon: Building2 },
                    { id: "month", label: "تفکیک ماهانه", icon: Calendar },
                    { id: "day", label: "تفکیک روزانه", icon: Calendar },
                    { id: "ledger", label: "ریز کاردکس (حواله‌به‌حواله)", icon: Download },
                  ].map((v) => {
                    const Icon = v.icon;
                    return (
                      <button
                        key={v.id}
                        onClick={() =>
                          setKardexView(v.id as "ledger" | "recipient" | "day" | "month")
                        }
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                          kardexView === v.id
                            ? "bg-sky-600 text-white shadow"
                            : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {v.label}
                      </button>
                    );
                  })}
                </div>

                {/* View: By Recipient */}
                {kardexView === "recipient" && (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="p-3 font-extrabold">پیمانکار / تحویل‌گیرنده</th>
                          <th className="p-3 font-extrabold">نوع</th>
                          <th className="p-3 font-extrabold">تعداد حواله</th>
                          <th className="p-3 font-extrabold">جمع اقلام تحویلی</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {kardex.byRecipient.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="p-8 text-center text-slate-400">
                              داده‌ای در این بازه ثبت نشده است.
                            </td>
                          </tr>
                        ) : (
                          kardex.byRecipient.map((r) => (
                            <tr key={r.recipientId} className="hover:bg-slate-50">
                              <td className="p-3 font-bold text-slate-900">
                                {r.recipientName}
                              </td>
                              <td className="p-3">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold">
                                  {RECIPIENT_TYPE_LABELS[r.recipientType] || r.recipientType}
                                </span>
                              </td>
                              <td className="p-3 font-bold">
                                {toPersianDigits(r.deliveriesCount)}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1.5">
                                  {r.items.map((it) => (
                                    <span
                                      key={`${it.itemName}-${it.unit}`}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold"
                                    >
                                      {it.itemName}:{" "}
                                      {formatNumberFa(it.totalQty)}{" "}
                                      {it.unit}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* View: By Month */}
                {kardexView === "month" && (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="p-3 font-extrabold">ماه شمسی</th>
                          <th className="p-3 font-extrabold">تعداد حواله</th>
                          <th className="p-3 font-extrabold">جمع اقلام تحویلی</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {kardex.byMonth.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="p-8 text-center text-slate-400">
                              داده‌ای یافت نشد.
                            </td>
                          </tr>
                        ) : (
                          kardex.byMonth.map((m) => (
                            <tr key={m.month} className="hover:bg-slate-50">
                              <td className="p-3 font-extrabold text-slate-900">
                                {toPersianDigits(m.month)}
                              </td>
                              <td className="p-3 font-bold">
                                {toPersianDigits(m.deliveriesCount)}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1.5">
                                  {m.items.map((it) => (
                                    <span
                                      key={`${it.itemName}-${it.unit}`}
                                      className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 font-bold"
                                    >
                                      {it.itemName}:{" "}
                                      {formatNumberFa(it.totalQty)}{" "}
                                      {it.unit}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* View: By Day */}
                {kardexView === "day" && (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="p-3 font-extrabold">تاریخ تحویل (شمسی)</th>
                          <th className="p-3 font-extrabold">تعداد حواله</th>
                          <th className="p-3 font-extrabold">جمع اقلام تحویلی</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {kardex.byDay.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="p-8 text-center text-slate-400">
                              داده‌ای یافت نشد.
                            </td>
                          </tr>
                        ) : (
                          kardex.byDay.map((d) => (
                            <tr key={d.date} className="hover:bg-slate-50">
                              <td className="p-3 font-extrabold text-slate-900">
                                {formatJalaliPersian(d.date)}
                              </td>
                              <td className="p-3 font-bold">
                                {toPersianDigits(d.deliveriesCount)}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1.5">
                                  {d.items.map((it) => (
                                    <span
                                      key={`${it.itemName}-${it.unit}`}
                                      className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold"
                                    >
                                      {it.itemName}:{" "}
                                      {formatNumberFa(it.totalQty)}{" "}
                                      {it.unit}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* View: Full Ledger */}
                {kardexView === "ledger" && (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="p-3 font-extrabold">شماره حواله</th>
                          <th className="p-3 font-extrabold">تاریخ تحویل</th>
                          <th className="p-3 font-extrabold">پیمانکار / تحویل‌گیرنده</th>
                          <th className="p-3 font-extrabold">شرح قلم</th>
                          <th className="p-3 font-extrabold">مقدار تحویلی</th>
                          <th className="p-3 font-extrabold">دستگاه / راننده</th>
                          <th className="p-3 font-extrabold">تحویل‌دهنده انبار</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {kardex.ledger.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="p-8 text-center text-slate-400">
                              رکوردی یافت نشد.
                            </td>
                          </tr>
                        ) : (
                          kardex.ledger.map((row) => (
                            <tr key={row.id} className="hover:bg-slate-50">
                              <td className="p-3 font-bold">
                                <Link
                                  href={`/fuel/${row.requestId}`}
                                  className="text-sky-700 hover:underline"
                                >
                                  {toPersianDigits(row.requestNumber)}
                                </Link>
                              </td>
                              <td className="p-3">
                                {formatJalaliPersian(row.deliveredDate)}
                              </td>
                              <td className="p-3 font-bold text-slate-900">
                                {row.recipientName}
                              </td>
                              <td className="p-3 font-semibold">{row.itemName}</td>
                              <td className="p-3 font-extrabold text-emerald-700">
                                {formatNumberFa(row.deliveredQty)} {row.unit}
                              </td>
                              <td className="p-3 text-slate-600">
                                {[row.machineInfo, row.driverOrReceiverName]
                                  .filter(Boolean)
                                  .join(" — ") || "—"}
                              </td>
                              <td className="p-3 text-slate-600">{row.deliveredByName}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
