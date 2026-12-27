"use client";

import React, { useEffect, useState, useCallback, use } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Printer,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import {
  EXIT_PERMIT_STATUS_COLORS,
  EXIT_PERMIT_STATUS_LABELS,
} from "@/lib/constants";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface ExitPermitDetail {
  id: string;
  permitNumber: string;
  jalaliDate: string;
  sourceType: string;
  sourceReference: string | null;
  materialRequestId?: string | null;
  fuelRequestId?: string | null;
  status: string;
  delivererName: string;
  receiverName: string;
  receiverSignatureDataUrl: string | null;
  driverOrCarrier: string | null;
  vehicleType: string | null;
  plateNumber: string | null;
  destinationCompany: string | null;
  siteSupervisorName: string | null;
  siteSupervisorSigDataUrl: string | null;
  securityJalaliDateTime: string | null;
  securityNote: string | null;
  notes: string | null;
  issuedBy: { id: string; fullName: string; signatureDataUrl: string | null };
  securityReviewer: {
    id: string;
    fullName: string;
    signatureDataUrl: string | null;
  } | null;
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    quantity: number;
    unit: string;
  }>;
}

export default function ExitPermitDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permit, setPermit] = useState<ExitPermitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [securityNote, setSecurityNote] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, permRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch(`/api/exit-permits/${id}`),
      ]);
      if (meRes.ok) {
        const md = await meRes.json().catch(() => null);
        if (md?.user) setUser(md.user);
      }
      if (permRes.ok) {
        const pd = await permRes.json();
        setPermit(pd.permit);
      } else {
        const pd = await permRes.json().catch(() => ({}));
        setError(pd.error || "برگ خروج یافت نشد");
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSecurityAction(action: "APPROVE" | "REJECT") {
    if (!permit) return;
    setError("");
    setMsg("");

    if (action === "REJECT" && !securityNote.trim()) {
      setError("برای عدم تایید خروج، ذکر علت در بخش توضیحات حراست الزامی است.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/exit-permits/${permit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          securityNote: securityNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در ثبت تصمیم حراست");
      } else {
        setMsg(
          action === "APPROVE"
            ? "اجازه خروج کالا توسط حراست تایید و امضا شد."
            : "عدم تایید خروج کالا ثبت شد."
        );
        setSecurityNote("");
        await loadData();
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  const canReview =
    permit?.status === "PENDING_SECURITY" &&
    (user?.role === "SECURITY" ||
      user?.role === "SITE_SUPERVISOR" ||
      user?.role === "ADMIN");

  return (
    <AppShell title="جزئیات برگ خروج کالا از کارگاه">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Link
            href="/exit-permits"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-sky-700"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به لیست برگ‌های خروج
          </Link>
          {permit && (
            <Link
              href={`/exit-permits/${permit.id}/print`}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-sm"
            >
              <Printer className="w-4 h-4" />
              نسخه چاپی صورتجلسه خروج
            </Link>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
            <span>{error}</span>
            {!permit && (
              <button
                type="button"
                onClick={() => loadData()}
                className="px-3 py-1 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer shrink-0"
              >
                تلاش مجدد
              </button>
            )}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            {msg}
          </div>
        )}

        {loading || !permit ? (
          <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            {loading ? "در حال بارگذاری..." : "برگ خروج یافت نشد."}
          </div>
        ) : (
          <>
            {/* Header Card */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-black text-base text-slate-900">
                        برگ خروج {toPersianDigits(permit.permitNumber)}
                      </h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          EXIT_PERMIT_STATUS_COLORS[permit.status] || "bg-slate-100"
                        }`}
                      >
                        {EXIT_PERMIT_STATUS_LABELS[permit.status] || permit.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        تاریخ صدور: {formatJalaliPersian(permit.jalaliDate)} • صادرکننده:{" "}
                        <strong>{permit.delivererName}</strong>
                      </span>
                      {permit.sourceReference && (
                        <span>• مرجع: {toPersianDigits(permit.sourceReference)}</span>
                      )}
                      {permit.materialRequestId && (
                        <Link
                          href={`/requests/${permit.materialRequestId}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100 font-bold text-[11px]"
                        >
                          مشاهده درخواست کالا
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                      {permit.fuelRequestId && (
                        <Link
                          href={`/fuel/${permit.fuelRequestId}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-bold text-[11px]"
                        >
                          مشاهده حواله سوخت
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 text-[11px]">تحویل‌گیرنده</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {permit.receiverName}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 text-[11px]">توسط (حامل / راننده)</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {permit.driverOrCarrier || "—"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 text-[11px] flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5" />
                    خودرو / شماره انتظامی
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {[permit.vehicleType, permit.plateNumber].filter(Boolean).join(" — ") ||
                      "—"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="text-slate-500 text-[11px]">
                    جهت (شرکت / پیمانکاری)
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {permit.destinationCompany || "—"}
                  </div>
                </div>
              </div>

              {permit.notes && (
                <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
                  <strong>توضیحات انبار:</strong> {permit.notes}
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3 font-extrabold w-16">ردیف</th>
                    <th className="p-3 font-extrabold">شرح کالا</th>
                    <th className="p-3 font-extrabold">مقدار</th>
                    <th className="p-3 font-extrabold">واحد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {permit.items.map((it) => (
                    <tr key={it.id}>
                      <td className="p-3 font-bold text-slate-500">
                        {toPersianDigits(it.rowNumber)}
                      </td>
                      <td className="p-3 font-bold text-slate-900">{it.description}</td>
                      <td className="p-3 font-extrabold text-sky-800">
                        {formatNumberFa(it.quantity)}
                      </td>
                      <td className="p-3">{it.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Security Review Box */}
            {canReview && (
              <div className="bg-amber-50 border-2 border-amber-200 rounded-3xl p-5 space-y-4 shadow-sm">
                <h3 className="font-extrabold text-sm text-amber-950 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-amber-700" />
                  تایید و صدور اجازه خروج توسط واحد حراست
                </h3>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    توضیحات حراست (برای عدم تایید الزامی است)
                  </label>
                  <input
                    type="text"
                    value={securityNote}
                    onChange={(e) => setSecurityNote(e.target.value)}
                    placeholder="توضیحات، ساعت خروج یا علت عدم تایید..."
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-amber-300 bg-white"
                  />
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSecurityAction("APPROVE")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    تایید و صدور اجازه خروج
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSecurityAction("REJECT")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    عدم تایید خروج
                  </button>
                </div>
              </div>
            )}

            {/* Security Decision Result */}
            {permit.status !== "PENDING_SECURITY" && (
              <div
                className={`rounded-2xl border p-4 text-xs space-y-1 ${
                  permit.status === "APPROVED"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}
              >
                <div className="font-extrabold">
                  {permit.status === "APPROVED"
                    ? "خروج کالا توسط حراست تایید شده است."
                    : "اجازه خروج کالا توسط حراست داده نشد."}
                </div>
                <div>
                  بررسی‌کننده: <strong>{permit.securityReviewer?.fullName || "—"}</strong>{" "}
                  {permit.securityJalaliDateTime
                    ? `• زمان: ${toPersianDigits(permit.securityJalaliDateTime)}`
                    : ""}
                </div>
                {permit.securityNote && <div>توضیحات حراست: {permit.securityNote}</div>}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
