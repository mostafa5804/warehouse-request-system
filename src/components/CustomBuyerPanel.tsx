"use client";

import React, { useEffect, useState } from "react";
import { UserCheck, UserRoundCog } from "lucide-react";
import { ROLE_LABELS } from "@/lib/constants";

interface AssignableUser {
  id: string;
  fullName: string;
  username: string;
  role: string;
  departmentName: string | null;
}

export interface CustomBuyerPanelProps {
  entityType: "request" | "purchase";
  entityId: string;
  canAssign: boolean;
  customBuyerEnabled?: boolean;
  assignedBuyer?: { id: string; fullName: string; role?: string } | null;
  assignedBuyerBy?: { id: string; fullName: string } | null;
  assignedBuyerNote?: string | null;
  onUpdated: () => Promise<void> | void;
}

export function CustomBuyerPanel({
  entityType,
  entityId,
  canAssign,
  customBuyerEnabled = false,
  assignedBuyer = null,
  assignedBuyerBy = null,
  assignedBuyerNote = null,
  onUpdated,
}: CustomBuyerPanelProps) {
  const [enabled, setEnabled] = useState(Boolean(customBuyerEnabled));
  const [selectedUserId, setSelectedUserId] = useState(assignedBuyer?.id || "");
  const [note, setNote] = useState(assignedBuyerNote || "");
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setEnabled(Boolean(customBuyerEnabled));
    setSelectedUserId(assignedBuyer?.id || "");
    setNote(assignedBuyerNote || "");
  }, [customBuyerEnabled, assignedBuyer?.id, assignedBuyerNote]);

  useEffect(() => {
    if (!canAssign || !enabled || users.length > 0) return;
    setLoadingUsers(true);
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.users)) setUsers(d.users);
      })
      .finally(() => setLoadingUsers(false));
  }, [canAssign, enabled, users.length]);

  if (!canAssign && !(customBuyerEnabled && assignedBuyer)) {
    return null;
  }

  const endpoint =
    entityType === "purchase"
      ? `/api/purchases/${entityId}`
      : `/api/requests/${entityId}`;

  async function saveAssignment(nextEnabled: boolean, buyerId?: string, buyerNote?: string) {
    setSaving(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ASSIGN_BUYER",
          customBuyerEnabled: nextEnabled,
          assignedBuyerId: nextEnabled ? buyerId || selectedUserId : null,
          assignedBuyerNote: nextEnabled ? (buyerNote ?? note).trim() || null : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ذخیره ارجاع خرید");
        if (!nextEnabled) setEnabled(Boolean(customBuyerEnabled));
      } else {
        setMsg(
          nextEnabled
            ? "ارجاع موردی خرید با موفقیت ثبت شد."
            : "ارجاع موردی لغو شد و خرید به مسئول خرید اصلی بازگشت."
        );
        await onUpdated();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  }

  function handleToggle(checked: boolean) {
    setEnabled(checked);
    setErr("");
    setMsg("");
    if (!checked && customBuyerEnabled) {
      // Turning OFF immediately returns purchase to default PROCUREMENT buyer
      void saveAssignment(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-indigo-200/90 shadow-sm p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <UserRoundCog className="w-4 h-4" />
          </div>
          <div>
            <div className="font-extrabold text-slate-900">
              ارجاع موردی خرید به شخص دیگر
            </div>
            <div className="text-[11px] text-slate-500">
              {customBuyerEnabled && assignedBuyer
                ? "این خرید از صف مسئول خرید اصلی خارج شده و فقط در کارتابل شخص انتخاب‌شده قرار دارد."
                : "حالت پیش‌فرض: ارسال به مسئول خرید اصلی (تنخواه گردان)"}
            </div>
          </div>
        </div>

        {canAssign && (
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <span className="text-[11px] font-bold text-slate-700">
              {enabled ? "فعال (ارجاع به شخص دیگر)" : "غیرفعال (مسئول خرید اصلی)"}
            </span>
            <input
              type="checkbox"
              checked={enabled}
              disabled={saving}
              onChange={(e) => handleToggle(e.target.checked)}
              className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
            />
          </label>
        )}
      </div>

      {customBuyerEnabled && assignedBuyer && (
        <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <UserCheck className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>
              مسئول خرید (ارجاعی): <strong>{assignedBuyer.fullName}</strong>
              {assignedBuyer.role ? ` (${ROLE_LABELS[assignedBuyer.role] || assignedBuyer.role})` : ""}
            </span>
            {assignedBuyerBy && (
              <span className="text-[11px] text-indigo-700">
                • ارجاع توسط: {assignedBuyerBy.fullName}
              </span>
            )}
          </div>
          {assignedBuyerNote && (
            <div className="text-[11px] text-indigo-800 bg-white/80 px-2.5 py-1 rounded-lg border border-indigo-200">
              یادداشت: {assignedBuyerNote}
            </div>
          )}
        </div>
      )}

      {err && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
          {msg}
        </div>
      )}

      {canAssign && enabled && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1 border-t border-slate-100">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              انتخاب شخص مسئول خرید *
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              disabled={loadingUsers || saving}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
            >
              <option value="">
                {loadingUsers ? "در حال بارگذاری لیست کاربران..." : "-- انتخاب کاربر --"}
              </option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({ROLE_LABELS[u.role] || u.role}
                  {u.departmentName ? ` - ${u.departmentName}` : ""})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              یادداشت / دلیل ارجاع (اختیاری)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={saving}
              placeholder="مثلاً: خرید فوری در مسیر ماموریت..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
            />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="button"
              disabled={saving || !selectedUserId}
              onClick={() => void saveAssignment(true, selectedUserId, note)}
              className="w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
            >
              {saving ? "ثبت..." : "ذخیره ارجاع"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
