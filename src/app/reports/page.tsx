"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { BarChart3, Download, FileSpreadsheet, Filter } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { JalaliDatePicker } from "@/components/JalaliDatePicker";
import { PurchaseStatusBadge, RequestStatusBadge } from "@/components/StatusBadge";
import { PURCHASE_STATUS_LABELS, REQUEST_STATUS_LABELS } from "@/lib/constants";
import {
  formatJalaliPersian,
  formatMoneyFa,
  toPersianDigits,
} from "@/lib/jalali";

interface ReportData {
  summary: {
    totalRequests: number;
    completedRequests: number;
    totalPurchases: number;
    completedPurchases: number;
    totalPurchaseAmount: number | null;
  };
  requests: Array<{
    id: string;
    requestNumber: string;
    jalaliDate: string;
    status: string;
    department: { name: string };
    requester: { fullName: string };
    items: Array<{ id: string; description: string; requestedQty: number; deliveredQty: number; unit: string }>;
  }>;
  purchases: Array<{
    id: string;
    purchaseNumber: string;
    jalaliDate: string;
    status: string;
    department: { name: string };
    materialRequest: { requestNumber: string };
    items: Array<{ id: string; description: string; requiredQty: number; receivedByWarehouseQty: number; unit: string }>;
    batches: Array<{ totalAmount: number | null }>;
  }>;
  showFinancials: boolean;
  userRole?: string;
}

const WAREHOUSE_EXCLUDED_REQUEST_STATUSES = [
  "PENDING_UNIT_SUPERVISOR",
  "PENDING_SUPPORT_SUPERVISOR",
  "PENDING_SITE_SUPERVISOR",
  "REJECTED",
];

const PROCUREMENT_EXCLUDED_PURCHASE_STATUSES = [
  "PENDING_SITE_APPROVAL",
  "REJECTED",
];

export default function ReportsPage() {
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [departmentId, setDepartmentId] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const buildParams = useCallback(() => {
    const p = new URLSearchParams();
    if (fromDate.trim()) p.set("fromDate", fromDate.trim());
    if (toDate.trim()) p.set("toDate", toDate.trim());
    if (departmentId !== "ALL") p.set("departmentId", departmentId);
    if (status !== "ALL") p.set("status", status);
    if (q.trim()) p.set("q", q.trim());
    return p;
  }, [fromDate, toDate, departmentId, status, q]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/reports?${buildParams().toString()}`);
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      setError(e.error || "خطا در بارگذاری گزارش");
      setLoading(false);
      return;
    }
    setData(await res.json());
    setLoading(false);
  }, [buildParams]);

  useEffect(() => {
    fetch("/api/admin/departments")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.departments) setDepartments(d.departments);
      });
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  function exportExcel(type: "requests" | "purchases") {
    const p = buildParams();
    p.set("type", type);
    window.location.href = `/api/reports/export?${p.toString()}`;
  }

  const userRole = data?.userRole || "";
  const isPurchaseOnlyRole =
    userRole === "PROCUREMENT" || userRole === "FINANCE";

  const statusOptions = useMemo(() => {
    if (isPurchaseOnlyRole) {
      return Object.entries(PURCHASE_STATUS_LABELS).filter(
        ([k]) =>
          userRole !== "PROCUREMENT" ||
          !PROCUREMENT_EXCLUDED_PURCHASE_STATUSES.includes(k)
      );
    }
    return Object.entries(REQUEST_STATUS_LABELS).filter(
      ([k]) =>
        userRole !== "WAREHOUSE_SUPERVISOR" ||
        !WAREHOUSE_EXCLUDED_REQUEST_STATUSES.includes(k)
    );
  }, [isPurchaseOnlyRole, userRole]);

  // Chart Data: Requests count per department
  const deptRequestStats = useMemo(() => {
    if (!data) return [];
    const counts = new Map<string, number>();
    for (const r of data.requests) {
      counts.set(r.department.name, (counts.get(r.department.name) || 0) + 1);
    }
    const list = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    const max = Math.max(1, ...list.map((x) => x.count));
    return list.map((x) => ({ ...x, pct: Math.round((x.count / max) * 100) }));
  }, [data]);

  // Chart Data: Purchase Spend per department
  const deptSpendStats = useMemo(() => {
    if (!data || !data.showFinancials) return [];
    const totals = new Map<string, number>();
    for (const p of data.purchases) {
      const sum = p.batches.reduce((s, b) => s + (b.totalAmount || 0), 0);
      if (sum > 0) {
        totals.set(p.department.name, (totals.get(p.department.name) || 0) + sum);
      }
    }
    const list = Array.from(totals.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
    const max = Math.max(1, ...list.map((x) => x.amount));
    return list.map((x) => ({ ...x, pct: Math.round((x.amount / max) * 100) }));
  }, [data]);

  return (
    <AppShell title="گزارش‌گیری، نمودارهای تحلیلی و خروجی اکسل">
      <div className="space-y-5">
        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold">
            {error}
          </div>
        )}

        {/* Filters with Graphical Jalali Date Pickers */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Filter className="w-4 h-4 text-sky-700" />
            فیلترهای گزارش (انتخاب تاریخ شمسی کلیکی)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <JalaliDatePicker
              value={fromDate}
              onChange={setFromDate}
              placeholder="از تاریخ شمسی"
            />
            <JalaliDatePicker
              value={toDate}
              onChange={setToDate}
              placeholder="تا تاریخ شمسی"
            />
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">همه واحدها</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">
                {isPurchaseOnlyRole ? "همه وضعیت‌های خرید" : "همه وضعیت‌های درخواست"}
              </option>
              {statusOptions.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="جستجوی کالا یا شماره سند..."
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 flex-wrap pt-2 border-t border-slate-100">
            {!isPurchaseOnlyRole && (
              <button
                onClick={() => exportExcel("requests")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                دانلود اکسل درخواست‌های انبار (.xlsx)
              </button>
            )}
            <button
              onClick={() => exportExcel("purchases")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              دانلود اکسل خریدها و تنخواه (.xlsx)
            </button>
          </div>
        </div>

        {loading || !data ? (
          <div className="h-48 rounded-2xl bg-slate-200 animate-pulse" />
        ) : (
          <>
            {/* Summary KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">تعداد درخواست‌های انبار</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">
                  {toPersianDigits(data.summary.totalRequests)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">درخواست‌های تحویل کامل</div>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {toPersianDigits(data.summary.completedRequests)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">تعداد اسناد خرید خودکار</div>
                <div className="text-2xl font-extrabold text-purple-700 mt-1">
                  {toPersianDigits(data.summary.totalPurchases)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-xs text-slate-500">
                  {data.showFinancials ? "جمع مبالغ خرید ثبت‌شده (ریال)" : "خریدهای تکمیل‌شده"}
                </div>
                <div className="text-lg font-extrabold text-sky-900 mt-1">
                  {data.showFinancials
                    ? formatMoneyFa(data.summary.totalPurchaseAmount)
                    : toPersianDigits(data.summary.completedPurchases)}
                </div>
              </div>
            </div>

            {/* Visual Analytics Charts */}
            {(deptRequestStats.length > 0 || deptSpendStats.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {deptRequestStats.length > 0 && (
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                    <h3 className="font-extrabold text-sm text-slate-800 flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-sky-700" />
                      نمودار فراوانی درخواست‌ها به تفکیک واحد
                    </h3>
                    <div className="space-y-3">
                      {deptRequestStats.map((row) => (
                        <div key={row.name} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-700">{row.name}</span>
                            <span className="font-bold text-sky-800">
                              {toPersianDigits(row.count)} درخواست
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-l from-sky-500 to-sky-700 transition-all duration-500"
                              style={{ width: `${row.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {deptSpendStats.length > 0 && (
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                    <h3 className="font-extrabold text-sm text-slate-800 flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-purple-700" />
                      نمودار هزینه‌های خرید (تنخواه) به تفکیک واحد
                    </h3>
                    <div className="space-y-3">
                      {deptSpendStats.map((row) => (
                        <div key={row.name} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-700">{row.name}</span>
                            <span className="font-bold text-emerald-700">
                              {formatMoneyFa(row.amount)}
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-l from-purple-500 to-indigo-700 transition-all duration-500"
                              style={{ width: `${row.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Requests Table */}
            {data.requests.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-800">
                  جدول درخواست‌های کالا از انبار
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="p-3">شماره درخواست</th>
                        <th className="p-3">تاریخ شمسی</th>
                        <th className="p-3">واحد</th>
                        <th className="p-3">درخواست‌کننده</th>
                        <th className="p-3">تعداد اقلام</th>
                        <th className="p-3">وضعیت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.requests.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="p-3 font-bold">
                            <Link href={`/requests/${r.id}`} className="text-sky-700 hover:underline">
                              {toPersianDigits(r.requestNumber)}
                            </Link>
                          </td>
                          <td className="p-3">{formatJalaliPersian(r.jalaliDate)}</td>
                          <td className="p-3">{r.department.name}</td>
                          <td className="p-3">{r.requester.fullName}</td>
                          <td className="p-3">{toPersianDigits(r.items.length)}</td>
                          <td className="p-3">
                            <RequestStatusBadge status={r.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Purchases Table */}
            {data.purchases.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-800">
                  جدول درخواست‌های خرید و تنخواه
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="p-3">شماره خرید</th>
                        <th className="p-3">درخواست انبار</th>
                        <th className="p-3">تاریخ شمسی</th>
                        <th className="p-3">واحد</th>
                        <th className="p-3">وضعیت</th>
                        {data.showFinancials && <th className="p-3">جمع مبلغ (ریال)</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.purchases.map((p) => {
                        const sum = p.batches.reduce((s, b) => s + (b.totalAmount || 0), 0);
                        return (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="p-3 font-bold">
                              <Link href={`/purchases/${p.id}`} className="text-purple-700 hover:underline">
                                {toPersianDigits(p.purchaseNumber)}
                              </Link>
                            </td>
                            <td className="p-3">{toPersianDigits(p.materialRequest.requestNumber)}</td>
                            <td className="p-3">{formatJalaliPersian(p.jalaliDate)}</td>
                            <td className="p-3">{p.department.name}</td>
                            <td className="p-3">
                              <PurchaseStatusBadge status={p.status} />
                            </td>
                            {data.showFinancials && (
                              <td className="p-3 font-bold text-emerald-800">
                                {sum > 0 ? formatMoneyFa(sum) : "—"}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
