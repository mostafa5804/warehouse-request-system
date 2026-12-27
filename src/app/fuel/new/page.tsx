"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Fuel, Plus, Send, ShieldAlert, Trash2 } from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { RECIPIENT_TYPE_LABELS } from "@/lib/constants";

interface Recipient {
  id: string;
  name: string;
  type: string;
  code: string | null;
}

interface ItemType {
  id: string;
  name: string;
  unit: string;
}

interface DraftItem {
  itemTypeId: string;
  requestedQty: string;
  notes: string;
}

export default function NewFuelRequestPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [itemTypes, setItemTypes] = useState<ItemType[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [recipientId, setRecipientId] = useState("");
  const [machineInfo, setMachineInfo] = useState("");
  const [driverOrReceiverName, setDriverOrReceiverName] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftItem[]>([
    { itemTypeId: "", requestedQty: "", notes: "" },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const [meRes, cfgRes] = await Promise.all([
          fetch("/api/auth/me"),
          fetch("/api/admin/fuel-config?activeOnly=true"),
        ]);
        if (!active) return;

        if (meRes.ok) {
          const meData = await meRes.json().catch(() => null);
          if (meData?.user) setUser(meData.user);
        } else {
          const meErr = await meRes.json().catch(() => ({}));
          setLoadError(meErr.error || "خطا در دریافت اطلاعات کاربر.");
        }

        if (cfgRes.ok) {
          const data = await cfgRes.json().catch(() => null);
          if (data?.recipients) {
            setRecipients(data.recipients);
            if (data.recipients.length > 0) setRecipientId(data.recipients[0].id);
          }
          if (data?.itemTypes) {
            setItemTypes(data.itemTypes);
            if (data.itemTypes.length > 0) {
              setItems([{ itemTypeId: data.itemTypes[0].id, requestedQty: "", notes: "" }]);
            }
          }
        } else {
          const cfgErr = await cfgRes.json().catch(() => ({}));
          setLoadError(cfgErr.error || "خطا در دریافت تنظیمات سوخت و پیمانکاران.");
        }
      } catch {
        if (active) setLoadError("خطا در ارتباط با سرور. لطفاً اتصال اینترنت را بررسی کنید.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function addRow() {
    setItems((prev) => [
      ...prev,
      { itemTypeId: itemTypes[0]?.id || "", requestedQty: "", notes: "" },
    ]);
  }

  function removeRow(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateRow(idx: number, field: keyof DraftItem, val: string) {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!recipientId) {
      setError("لطفاً تحویل‌گیرنده (پیمانکار یا شرکتی) را انتخاب کنید.");
      return;
    }

    const cleanItems = items
      .filter((it) => it.itemTypeId && Number(it.requestedQty) > 0)
      .map((it) => ({
        itemTypeId: it.itemTypeId,
        requestedQty: Number(it.requestedQty),
        notes: it.notes.trim() || null,
      }));

    if (cleanItems.length === 0) {
      setError("حداقل یک قلم سوخت/روغن با مقدار معتبر وارد کنید.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/fuel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId,
          machineInfo: machineInfo.trim() || null,
          driverOrReceiverName: driverOrReceiverName.trim() || null,
          notes: notes.trim() || null,
          items: cleanItems,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در ثبت درخواست");
      } else {
        router.push(`/fuel/${data.request.id}`);
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setSubmitting(false);
    }
  }

  const canCreate = Boolean(
    user?.canRequestFuel ||
      user?.role === "ADMIN" ||
      user?.role === "SITE_SUPERVISOR"
  );

  return (
    <AppShell title="ثبت درخواست گازوئیل، سوخت و روان‌کارها">
      <div className="max-w-3xl mx-auto space-y-5">
        <Link
          href="/fuel"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-sky-700"
        >
          <ArrowRight className="w-4 h-4" />
          بازگشت به لیست سوخت و کاردکس
        </Link>

        {loadError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
            {loadError}
          </div>
        )}

        {loading ? (
          <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            در حال بارگذاری اطلاعات...
          </div>
        ) : !canCreate ? (
          <div className="p-6 bg-red-50 border border-red-200 rounded-2xl text-sm text-red-900 space-y-2">
            <div className="font-extrabold flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-red-600" />
              شما مجوز ثبت درخواست سوخت و روان‌کارها را ندارید
            </div>
            <p className="text-xs leading-relaxed">
              برای فعال‌سازی دسترسی ثبت درخواست سوخت، با مدیر سیستم یا سرپرست کارگاه تماس بگیرید.
            </p>
          </div>
        ) : recipients.length === 0 ? (
          <div className="p-6 bg-amber-50 border border-amber-200 rounded-2xl text-sm text-amber-900 space-y-2">
            <div className="font-extrabold">هنوز هیچ پیمانکار یا تحویل‌گیرنده‌ای تعریف نشده است!</div>
            <p className="text-xs leading-relaxed">
              لطفاً ابتدا از مدیر سیستم بخواهید در بخش{" "}
              <strong>مدیریت سیستم ← تب سوخت و پیمانکاران</strong>، لیست پیمانکاران و واحدهای شرکتی را تعریف کند.
            </p>
          </div>
        ) : itemTypes.length === 0 ? (
          <div className="p-6 bg-amber-50 border border-amber-200 rounded-2xl text-sm text-amber-900 space-y-2">
            <div className="font-extrabold">هنوز هیچ نوع سوخت یا روان‌کاری تعریف نشده است!</div>
            <p className="text-xs leading-relaxed">
              لطفاً ابتدا از مدیر سیستم بخواهید در بخش{" "}
              <strong>مدیریت سیستم ← تب سوخت و پیمانکاران</strong>، انواع سوخت و روان‌کار را تعریف کند.
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden"
          >
            <div className="bg-[#0a1628] text-white p-5 flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                <Fuel className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-extrabold text-base">
                  فرم درخواست مستقیم سوخت و روان‌کارها
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  چرخه سریع: ثبت درخواست ← تایید سرپرست کارگاه ← تحویل انبار و ثبت در کاردکس
                </p>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    تحویل‌گیرنده (پیمانکار / شرکتی) *
                  </label>
                  <select
                    value={recipientId}
                    onChange={(e) => setRecipientId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-emerald-500"
                  >
                    {recipients.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} — ({RECIPIENT_TYPE_LABELS[r.type] || r.type})
                        {r.code ? ` [کد: ${r.code}]` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    کد دستگاه / پلاک خودرو / محل مصرف
                  </label>
                  <input
                    type="text"
                    value={machineInfo}
                    onChange={(e) => setMachineInfo(e.target.value)}
                    placeholder="مثلاً: بیل مکانیکی کد ۱۲ یا کامیون ۴۴ب۱۲۳"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    نام راننده / فرد تحویل‌گیرنده حضوری
                  </label>
                  <input
                    type="text"
                    value={driverOrReceiverName}
                    onChange={(e) => setDriverOrReceiverName(e.target.value)}
                    placeholder="نام و نام خانوادگی راننده یا نماینده"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Items */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-800">
                    اقلام درخواستی (گازوئیل، روغن و...) *
                  </label>
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    افزودن ردیف
                  </button>
                </div>

                <div className="space-y-2.5">
                  {items.map((row, idx) => {
                    const selectedType = itemTypes.find((t) => t.id === row.itemTypeId);
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                      >
                        <div className="sm:col-span-5">
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            نوع سوخت / روان‌کار
                          </label>
                          <select
                            value={row.itemTypeId}
                            onChange={(e) => updateRow(idx, "itemTypeId", e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                          >
                            {itemTypes.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.unit})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            مقدار ({selectedType?.unit || "لیتر"})
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0.1"
                            required
                            dir="ltr"
                            value={row.requestedQty}
                            onChange={(e) => updateRow(idx, "requestedQty", e.target.value)}
                            placeholder="مثلاً ۲۰۰"
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-center font-bold"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            توضیح ردیف
                          </label>
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) => updateRow(idx, "notes", e.target.value)}
                            placeholder="اختیاری"
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end">
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeRow(idx)}
                              className="p-2 rounded-xl text-red-500 hover:bg-red-50 cursor-pointer"
                              title="حذف ردیف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  توضیحات تکمیلی درخواست
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="توضیحات اختیاری برای سرپرست کارگاه یا انبار..."
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-l from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-extrabold text-sm shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {submitting
                    ? "در حال ثبت..."
                    : "ثبت و ارسال به سرپرست کارگاه"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
