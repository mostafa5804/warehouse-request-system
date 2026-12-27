"use client";

import React, { useEffect, useState, useCallback } from "react";
import { CheckCircle2, Plus, RotateCcw, Send, Trash2 } from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { COMMON_UNITS } from "@/lib/constants";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface ReturnRec {
  id: string;
  returnNumber: string;
  jalaliDate: string;
  reason: string | null;
  status: string;
  confirmedJalaliDate: string | null;
  warehouseNotes: string | null;
  department: { name: string };
  submittedBy: { fullName: string };
  confirmedBy: { fullName: string } | null;
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    unit: string;
    quantity: number;
    condition: string;
  }>;
}

export default function ReturnsPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [returns, setReturns] = useState<ReturnRec[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState("");
  const [items, setItems] = useState<
    Array<{
      description: string;
      quantity: string;
      unit: string;
      condition: "سالم" | "مستعمل" | "معیوب";
    }>
  >([{ description: "", quantity: "1", unit: "عدد", condition: "سالم" }]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmNotes, setConfirmNotes] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, retRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/returns"),
      ]);
      if (meRes.ok) {
        const md = await meRes.json().catch(() => null);
        if (md?.user) setUser(md.user);
      }
      if (retRes.ok) {
        const rd = await retRes.json();
        setReturns(rd.returns || []);
      } else {
        const rd = await retRes.json().catch(() => ({}));
        setError(rd.error || "خطا در دریافت لیست فرم‌های برگشت کالا.");
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const payload = items
        .filter((i) => i.description.trim())
        .map((i) => ({
          description: i.description.trim(),
          unit: i.unit.trim() || "عدد",
          quantity: Number(i.quantity),
          condition: i.condition,
        }));
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined, items: payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در ثبت برگشتی");
      } else {
        setMsg(
          `فرم برگشت کالا ${toPersianDigits(data.returnRecord?.returnNumber || "")} ثبت و به انبار ارسال شد.`
        );
        setShowForm(false);
        setReason("");
        setItems([{ description: "", quantity: "1", unit: "عدد", condition: "سالم" }]);
        await loadAll();
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(id: string) {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const note = (confirmNotes[id] || "").trim();
      const res = await fetch(`/api/returns/${id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warehouseNotes: note || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در تایید رسید برگشتی");
      } else {
        const num = data.returnRecord?.returnNumber;
        setMsg(
          num
            ? `رسید برگشت کالا ${toPersianDigits(num)} در انبار تایید شد.`
            : "رسید برگشت کالا به انبار تایید شد."
        );
        setConfirmNotes((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        await loadAll();
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="برگشت کالا به انبار (برگشت از مصرف / امانی)">
      <div className="space-y-5">
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadAll()}
              className="px-3 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer shrink-0"
            >
              تلاش مجدد
            </button>
          </div>
        )}
        {msg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            {msg}
          </div>
        )}

        <div className="flex items-center justify-between flex-wrap gap-3">
          <p className="text-xs text-slate-600">
            ثبت عودت ابزارآلات امانی یا اقلام مازاد مصرف واحدها به انبار و تایید دریافت توسط انباردار
          </p>
          {user && ["REQUESTER", "ADMIN", "SITE_SUPERVISOR"].includes(user.role) && (
            <button
              onClick={() => setShowForm((s) => !s)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold shadow cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {showForm ? "بستن فرم" : "ثبت فرم برگشت کالا"}
            </button>
          )}
        </div>

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="bg-white p-5 rounded-2xl border border-sky-200 shadow-sm space-y-4"
          >
            <h2 className="font-bold text-sm text-slate-900">ثبت اقلام برگشتی به انبار</h2>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="علت برگشت (مثلاً: مازاد مصرف جبهه کاری یا پایان استفاده از ابزار امانی)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
            />

            <datalist id="return-units-list">
              {COMMON_UNITS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>

            <div className="space-y-2.5">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs items-end"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-bold text-slate-500 mb-1 sm:hidden">
                      شرح کالا یا ابزار برگشتی *
                    </label>
                    <input
                      type="text"
                      required
                      value={item.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, description: e.target.value } : r
                          )
                        )
                      }
                      placeholder="شرح کالا یا ابزار برگشتی *"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-500 mb-1 sm:hidden">
                      تعداد / مقدار
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      dir="ltr"
                      placeholder="۱"
                      value={item.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, quantity: e.target.value } : r
                          )
                        )
                      }
                      className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white text-center"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-500 mb-1 sm:hidden">
                      واحد
                    </label>
                    <input
                      type="text"
                      list="return-units-list"
                      required
                      value={item.unit}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                        )
                      }
                      placeholder="واحد"
                      className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-500 mb-1 sm:hidden">
                      وضعیت سلامت کالا
                    </label>
                    <select
                      value={item.condition}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? {
                                  ...r,
                                  condition: e.target.value as "سالم" | "مستعمل" | "معیوب",
                                }
                              : r
                          )
                        )
                      }
                      className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="سالم">سالم</option>
                      <option value="مستعمل">مستعمل</option>
                      <option value="معیوب">معیوب</option>
                    </select>
                  </div>
                  <div className="sm:col-span-1 text-left">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        title="حذف ردیف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { description: "", quantity: "1", unit: "عدد", condition: "سالم" },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> افزودن ردیف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
              >
                <Send className="w-4 h-4" /> ثبت و ارسال به انبار
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="h-32 rounded-2xl bg-slate-200 animate-pulse" />
        ) : returns.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
            هنوز فرم برگشت کالایی ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-3">
            {returns.map((ret) => (
              <div
                key={ret.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900">
                      {toPersianDigits(ret.returnNumber)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                        ret.status === "CONFIRMED"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {ret.status === "CONFIRMED"
                        ? "رسید برگشتی تایید شده"
                        : "در انتظار تحویل به انبار"}
                    </span>
                    <span className="text-slate-500">
                      {formatJalaliPersian(ret.jalaliDate)}
                    </span>
                  </div>
                </div>

                <div className="text-slate-600">
                  واحد: <strong>{ret.department.name}</strong> • ثبت‌کننده:{" "}
                  <strong>{ret.submittedBy.fullName}</strong>
                  {ret.reason && ` • علت: ${ret.reason}`}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {ret.items.map((it) => (
                    <div
                      key={it.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between"
                    >
                      <span className="font-semibold text-slate-800">{it.description}</span>
                      <span className="text-slate-600">
                        <strong>{formatNumberFa(it.quantity)}</strong> {it.unit} ({it.condition})
                      </span>
                    </div>
                  ))}
                </div>

                {ret.status === "PENDING_WAREHOUSE" &&
                  user &&
                  ["WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(user.role) && (
                    <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={confirmNotes[ret.id] || ""}
                        onChange={(e) =>
                          setConfirmNotes((prev) => ({ ...prev, [ret.id]: e.target.value }))
                        }
                        placeholder="یادداشت انبار هنگام تحویل گرفتن (اختیاری)..."
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleConfirm(ret.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        تایید دریافت برگشتی در انبار
                      </button>
                    </div>
                  )}

                {ret.confirmedBy && (
                  <div className="text-[11px] text-emerald-700 space-y-1">
                    <div>
                      تایید دریافت توسط {ret.confirmedBy.fullName} در{" "}
                      {formatJalaliPersian(ret.confirmedJalaliDate)}
                    </div>
                    {ret.warehouseNotes && (
                      <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                        <strong>توضیحات انبار:</strong> {ret.warehouseNotes}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
