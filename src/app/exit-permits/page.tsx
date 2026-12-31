"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import {
  EXIT_PERMIT_STATUS_COLORS,
  EXIT_PERMIT_STATUS_LABELS,
} from "@/lib/constants";
import { formatJalaliPersian, formatNumberFa, toEnglishDigits, toPersianDigits } from "@/lib/jalali";
import { loadSavedListState, saveListState, useScrollRestoration } from "@/lib/useListState";

interface ExitPermitRow {
  id: string;
  permitNumber: string;
  jalaliDate: string;
  sourceType: string;
  sourceReference: string | null;
  status: string;
  receiverName: string;
  driverOrCarrier: string | null;
  vehicleType: string | null;
  plateNumber: string | null;
  destinationCompany: string | null;
  issuedBy: { id: string; fullName: string };
  securityReviewer: { id: string; fullName: string } | null;
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    quantity: number;
    unit: string;
  }>;
}

export default function ExitPermitsPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permits, setPermits] = useState<ExitPermitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(
    () => loadSavedListState("exit-permits", { status: "ALL", search: "" }).status
  );
  const [search, setSearch] = useState(
    () => loadSavedListState("exit-permits", { status: "ALL", search: "" }).search
  );
  const [debouncedSearch, setDebouncedSearch] = useState(
    () => loadSavedListState("exit-permits", { status: "ALL", search: "" }).search
  );
  const [listError, setListError] = useState("");

  useEffect(() => {
    saveListState("exit-permits", { status: statusFilter, search });
  }, [statusFilter, search]);

  useScrollRestoration("exit-permits", !loading);

  // Manual creation modal
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [receiverName, setReceiverName] = useState("");
  const [driverOrCarrier, setDriverOrCarrier] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [destinationCompany, setDestinationCompany] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<
    Array<{ description: string; quantity: string; unit: string }>
  >([{ description: "", quantity: "1", unit: "عدد" }]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((md) => {
        if (md?.user) setUser(md.user);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (debouncedSearch.trim()) params.set("q", toEnglishDigits(debouncedSearch.trim()));

      const listRes = await fetch(`/api/exit-permits?${params.toString()}`);
      if (listRes.ok) {
        const ld = await listRes.json();
        setPermits(ld.permits || []);
      } else {
        const ld = await listRes.json().catch(() => ({}));
        setListError(ld.error || "خطا در دریافت لیست برگ‌های خروج.");
      }
    } catch {
      setListError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canCreate =
    user?.role === "WAREHOUSE_SUPERVISOR" ||
    user?.role === "SITE_SUPERVISOR" ||
    user?.role === "ADMIN";

  async function handleCreateManual(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const cleanItems = items
      .filter((it) => it.description.trim() && Number(it.quantity) > 0)
      .map((it) => ({
        description: it.description.trim(),
        quantity: Number(it.quantity),
        unit: it.unit.trim() || "عدد",
      }));

    if (cleanItems.length === 0) {
      setFormError("حداقل یک قلم کالا با مقدار معتبر وارد کنید.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/exit-permits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverName: receiverName.trim(),
          driverOrCarrier: driverOrCarrier.trim() || null,
          vehicleType: vehicleType.trim() || null,
          plateNumber: plateNumber.trim() || null,
          destinationCompany: destinationCompany.trim() || null,
          notes: notes.trim() || null,
          items: cleanItems,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "خطا در صدور برگ خروج");
      } else {
        setShowModal(false);
        setReceiverName("");
        setDriverOrCarrier("");
        setVehicleType("");
        setPlateNumber("");
        setDestinationCompany("");
        setNotes("");
        setItems([{ description: "", quantity: "1", unit: "عدد" }]);
        await loadData();
      }
    } catch {
      setFormError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title="برگ‌های خروج کالا از کارگاه (واحد حراست)">
      <div className="space-y-5">
        {/* Top Bar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو شماره برگ، کالا، پلاک، گیرنده..."
                className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { key: "ALL", label: "همه" },
                { key: "PENDING_SECURITY", label: "منتظر تایید حراست" },
                { key: "APPROVED", label: "تاییدشده" },
                { key: "REJECTED", label: "عدم تایید" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    statusFilter === tab.key
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {canCreate && (
            <button
              onClick={() => setShowModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              صدور برگ خروج دستی
            </button>
          )}
        </div>

        {listError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
            <span>{listError}</span>
            <button
              onClick={() => loadData()}
              className="px-3 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
            >
              تلاش مجدد
            </button>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            در حال بارگذاری برگ‌های خروج...
          </div>
        ) : permits.length === 0 ? (
          <div className="p-12 bg-white rounded-2xl border border-slate-200 text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              برگ خروجی یافت نشد
            </div>
            <p className="text-xs text-slate-400">
              برگ‌های خروج هنگام تحویل کالا یا سوخت توسط انباردار (در صورت فعال کردن گزینه خروج) صادر می‌شوند.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {permits.map((p) => (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-amber-300 transition flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-slate-900">
                      {toPersianDigits(p.permitNumber)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        EXIT_PERMIT_STATUS_COLORS[p.status] || "bg-slate-100"
                      }`}
                    >
                      {EXIT_PERMIT_STATUS_LABELS[p.status] || p.status}
                    </span>
                    {p.sourceReference && (
                      <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg font-bold">
                        مرجع: {toPersianDigits(p.sourceReference)}
                      </span>
                    )}
                    {p.plateNumber && (
                      <span className="text-[11px] bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-lg font-bold">
                        پلاک: {toPersianDigits(p.plateNumber)}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-700 font-semibold">
                    {p.items
                      .map(
                        (it) =>
                          `${it.description} (${formatNumberFa(it.quantity)} ${it.unit})`
                      )
                      .join(" • ")}
                  </div>

                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                    <span>تاریخ: {formatJalaliPersian(p.jalaliDate)}</span>
                    <span>گیرنده: {p.receiverName}</span>
                    {p.destinationCompany && <span>مقصد: {p.destinationCompany}</span>}
                    <span>تحویل‌دهنده: {p.issuedBy.fullName}</span>
                    {p.securityReviewer && (
                      <span>بررسی حراست: {p.securityReviewer.fullName}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={`/exit-permits/${p.id}/print`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    چاپ
                  </Link>
                  <Link
                    href={`/exit-permits/${p.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                  >
                    مشاهده و اقدام
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Manual Exit Permit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900">
                صدور برگ خروج کالا از کارگاه
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateManual} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام تحویل‌گیرنده *
                  </label>
                  <input
                    type="text"
                    required
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    حامل / راننده (توسط)
                  </label>
                  <input
                    type="text"
                    value={driverOrCarrier}
                    onChange={(e) => setDriverOrCarrier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نوع خودرو
                  </label>
                  <input
                    type="text"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    placeholder="مثلاً: نیسان، وانت"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    شماره انتظامی (پلاک)
                  </label>
                  <input
                    type="text"
                    value={plateNumber}
                    onChange={(e) => setPlateNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  جهت (شرکت / پیمانکاری مقصد)
                </label>
                <input
                  type="text"
                  value={destinationCompany}
                  onChange={(e) => setDestinationCompany(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">اقلام خروجی *</span>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [
                        ...prev,
                        { description: "", quantity: "1", unit: "عدد" },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-sky-700 font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    افزودن قلم
                  </button>
                </div>
                {items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      required
                      value={it.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, description: e.target.value } : x
                          )
                        )
                      }
                      placeholder="شرح کالا"
                      className="col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-300"
                    />
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      dir="ltr"
                      value={it.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, quantity: e.target.value } : x
                          )
                        )
                      }
                      className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-300 text-center"
                    />
                    <input
                      type="text"
                      value={it.unit}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, unit: e.target.value } : x
                          )
                        )
                      }
                      placeholder="واحد"
                      className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 text-center"
                    />
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer flex justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold cursor-pointer"
                >
                  {saving ? "در حال ثبت..." : "صدور و ارسال به حراست"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
