"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Plus, Send, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SmartBackButton, useSmartBack } from "@/components/SmartBackButton";
import { COMMON_UNITS } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import { compressImageFile } from "@/lib/image-compress";

interface DraftItem {
  uid: string;
  description: string;
  requestedQty: string;
  unit: string;
  notes: string;
  imageUrl: string | null;
  uploading?: boolean;
}

const PRIORITIES = [
  {
    value: "NORMAL",
    label: "عادی",
    desc: "تامین در روند معمول کارگاه",
    activeCls: "bg-slate-900 text-white border-slate-900",
  },
  {
    value: "URGENT",
    label: "فوری",
    desc: "نیازمند بررسی سریع",
    activeCls: "bg-amber-500 text-slate-950 border-amber-500",
  },
  {
    value: "CRITICAL",
    label: "بحرانی (توقف کار)",
    desc: "اولویت مطلق جهت جلوگیری از توقف خط",
    activeCls: "bg-red-600 text-white border-red-600",
  },
] as const;

export default function NewRequestPage() {
  const router = useRouter();
  const smartBack = useSmartBack("/requests");
  const uidSeq = useRef(1);
  const nextUid = () => {
    uidSeq.current += 1;
    return `draft-${uidSeq.current}`;
  };
  const [receiverName, setReceiverName] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "URGENT" | "CRITICAL">("NORMAL");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftItem[]>([
    { uid: "draft-1", description: "", requestedQty: "1", unit: "عدد", notes: "", imageUrl: null },
  ]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const anyUploading = items.some((i) => i.uploading);

  function addRow() {
    setItems((prev) => [
      ...prev,
      { uid: nextUid(), description: "", requestedQty: "1", unit: "عدد", notes: "", imageUrl: null },
    ]);
  }

  function removeRow(uid: string) {
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((row) => row.uid !== uid)));
  }

  function updateRow(
    uid: string,
    field: keyof Omit<DraftItem, "uid">,
    value: string | null | boolean
  ) {
    setItems((prev) =>
      prev.map((row) => (row.uid === uid ? { ...row, [field]: value } : row))
    );
  }

  async function handlePhotoUpload(uid: string, file: File | undefined) {
    if (!file) return;
    updateRow(uid, "uploading", true);
    setError("");
    try {
      const optimized = await compressImageFile(file, {
        maxDimension: 1600,
        quality: 0.8,
      });
      const fd = new FormData();
      fd.set("file", optimized);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در آپلود عکس قطعه");
      } else {
        updateRow(uid, "imageUrl", data.url);
      }
    } catch {
      setError("خطا در آپلود تصویر");
    } finally {
      updateRow(uid, "uploading", false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (anyUploading) return;
    setError("");

    const payloadItems = items
      .filter((i) => i.description.trim())
      .map((i) => ({
        description: i.description.trim(),
        unit: i.unit.trim() || "عدد",
        requestedQty: Number(i.requestedQty),
        notes: i.notes.trim() || undefined,
        imageUrl: i.imageUrl || null,
      }));

    if (payloadItems.length === 0) {
      setError("لطفاً حداقل یک قلم کالا با شرح کامل وارد کنید.");
      return;
    }

    for (const item of payloadItems) {
      if (!item.requestedQty || item.requestedQty <= 0) {
        setError(`مقدار کالا برای «${item.description}» باید بزرگتر از صفر باشد.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverName: receiverName.trim() || undefined,
          priority,
          notes: notes.trim() || undefined,
          items: payloadItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در ثبت درخواست");
        return;
      }
      router.push(`/requests/${data.request.id}`);
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell title="ثبت درخواست کالا از انبار (FM 225-040)">
      <form onSubmit={handleSubmit} className="space-y-5 max-w-4xl mx-auto">
        <div className="flex items-center justify-between gap-2">
          <SmartBackButton fallbackHref="/requests" label="بازگشت" variant="pill" />
        </div>
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
            {error}
          </div>
        )}

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="font-bold text-sm text-slate-800 border-b border-slate-100 pb-2">
            اطلاعات کلی و درجه فوریت درخواست
          </h2>

          {/* Priority Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              درجه فوریت درخواست
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PRIORITIES.map((p) => {
                const active = priority === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPriority(p.value)}
                    className={`p-3 rounded-xl border text-right transition cursor-pointer ${
                      active
                        ? `${p.activeCls} shadow-md`
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <div className="font-extrabold text-xs">{p.label}</div>
                    <div className={`text-[10px] mt-0.5 ${active ? "opacity-90" : "text-slate-500"}`}>
                      {p.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                نام تحویل‌گیرنده (اختیاری — پیش‌فرض نام خودتان)
              </label>
              <input
                type="text"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="مثلاً: آقای محمدی (راننده واحد)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                توضیحات کلی درخواست (اختیاری)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثلاً: فوری جهت جبهه کاری کیلومتر ۱۲"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="font-bold text-sm text-slate-800">
              اقلام درخواستی (متن آزاد + امکان پیوست عکس قطعه)
            </h2>
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              افزودن ردیف کالا
            </button>
          </div>

          <datalist id="common-units-list">
            {COMMON_UNITS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>

          <div className="space-y-3">
            {items.map((item, idx) => (
              <div
                key={item.uid}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-800 bg-sky-100 px-2.5 py-0.5 rounded-full">
                    ردیف {toPersianDigits(idx + 1)}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-sky-400 text-slate-700 text-[11px] font-semibold cursor-pointer transition">
                      <Camera className="w-3.5 h-3.5 text-sky-700" />
                      {item.uploading ? "در حال آپلود..." : "پیوست عکس قطعه"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handlePhotoUpload(item.uid, e.target.files?.[0])}
                      />
                    </label>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(item.uid)}
                        className="text-red-600 hover:bg-red-50 p-1 rounded-lg transition cursor-pointer"
                        title="حذف ردیف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {item.imageUrl && (
                  <div className="flex items-center gap-3 p-2 rounded-xl bg-white border border-sky-200">
                    <img
                      src={item.imageUrl}
                      alt="عکس قطعه"
                      className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                    />
                    <span className="text-xs text-emerald-700 font-semibold flex-1">
                      عکس قطعه پیوست شد (قابل مشاهده توسط انباردار و مسئول خرید)
                    </span>
                    <button
                      type="button"
                      onClick={() => updateRow(item.uid, "imageUrl", null)}
                      className="p-1 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      شرح کالا *
                    </label>
                    <input
                      type="text"
                      required
                      value={item.description}
                      onChange={(e) => updateRow(item.uid, "description", e.target.value)}
                      placeholder="مثلاً: الکترود جوشکاری ۶۰۱۰ سایز ۳.۲"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      مقدار *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      dir="ltr"
                      value={item.requestedQty}
                      onChange={(e) => updateRow(item.uid, "requestedQty", e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-center focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      واحد *
                    </label>
                    <input
                      type="text"
                      list="common-units-list"
                      required
                      value={item.unit}
                      onChange={(e) => updateRow(item.uid, "unit", e.target.value)}
                      placeholder="عدد / کیلوگرم / متر"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                  <div className="sm:col-span-12">
                    <input
                      type="text"
                      value={item.notes}
                      onChange={(e) => updateRow(item.uid, "notes", e.target.value)}
                      placeholder="توضیحات فنی یا برند پیشنهادی برای این قلم (اختیاری)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={smartBack}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={submitting || anyUploading}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white text-sm font-bold shadow-md transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {anyUploading
              ? "در حال آپلود تصویر..."
              : submitting
              ? "در حال ثبت..."
              : "ثبت و ارسال به چرخه تایید"}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
