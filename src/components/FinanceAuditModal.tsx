"use client";

import React, { useEffect, useState } from "react";
import { Clock, History, User as UserIcon, X } from "lucide-react";
import { ROLE_LABELS } from "@/lib/constants";
import { formatJalaliPersian } from "@/lib/jalali";

interface AuditLogRow {
  id: string;
  action: string;
  details: string;
  jalaliDateTime: string;
  user: {
    id: string;
    fullName: string;
    role: string;
  };
}

const ACTION_BADGE: Record<string, { label: string; cls: string }> = {
  CREATE: { label: "ثبت اولیه", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  APPROVE: { label: "تایید سرپرست", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  REJECT: { label: "رد / عدم تایید", cls: "bg-red-50 text-red-700 border-red-200" },
  PAY: { label: "پرداخت مالی", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  SETTLE: { label: "تسویه مالی", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  FINANCE_REVIEW: { label: "بررسی مالی", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  FINANCE_EDIT: { label: "ویرایش مالی", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  EDIT: { label: "ویرایش فرم", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  DELETE: { label: "حذف", cls: "bg-red-50 text-red-700 border-red-200" },
  CONFIRM_WAREHOUSE_RECEIPT: {
    label: "تایید دریافت انبار",
    cls: "bg-teal-50 text-teal-800 border-teal-200",
  },
  REGISTER_PURCHASE_BATCH: {
    label: "ثبت فاکتور خرید",
    cls: "bg-sky-50 text-sky-800 border-sky-200",
  },
  RESUBMIT_BATCH: {
    label: "ارسال مجدد فاکتور",
    cls: "bg-violet-50 text-violet-800 border-violet-200",
  },
};

export function FinanceAuditModal({
  entityType,
  entityId,
  title,
  onClose,
}: {
  entityType:
    | "PURCHASE_REQUEST"
    | "ADVANCE_REQUEST"
    | "NO_INVOICE_PURCHASE"
    | "DAILY_WAGE_FORM";
  entityId: string;
  title: string;
  onClose: () => void;
}) {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch(
      `/api/finance/audit-logs?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(
        entityId
      )}`
    )
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!active) return;
        if (!r.ok) {
          setError(d.error || "خطا در دریافت تاریخچه تغییرات");
        } else {
          setLogs(d.logs || []);
        }
      })
      .catch(() => {
        if (active) setError("خطا در ارتباط با سرور");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [entityType, entityId]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-2xl text-xs my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900">تاریخچه تغییرات (چنج‌لاگ)</h3>
              <p className="text-[11px] text-slate-500">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-slate-400">در حال بارگذاری تاریخچه...</div>
        ) : error ? (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold">
            {error}
          </div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl">
            هنوز رویدادی در چنج‌لاگ برای این مورد ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pl-1">
            {logs.map((log) => {
              const badge = ACTION_BADGE[log.action] || {
                label: log.action,
                cls: "bg-slate-100 text-slate-700 border-slate-200",
              };
              return (
                <div
                  key={log.id}
                  className="p-3 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                      <Clock className="w-3 h-3" />
                      {formatJalaliPersian(log.jalaliDateTime)}
                    </span>
                  </div>
                  <p className="text-slate-800 leading-relaxed font-medium">{log.details}</p>
                  <div className="flex items-center gap-1 text-[10px] text-slate-500">
                    <UserIcon className="w-3 h-3" />
                    <span>{log.user.fullName}</span>
                    <span>({ROLE_LABELS[log.user.role] || log.user.role})</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
}
