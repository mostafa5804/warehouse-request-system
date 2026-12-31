"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { SmartBackButton } from "@/components/SmartBackButton";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface NoInvoicePrintData {
  id: string;
  formNumber: string;
  documentCode: string;
  jalaliDate: string;
  status?: string;
  approvedJalaliDate?: string | null;
  settledJalaliDate?: string | null;
  officeOrSiteName: string;
  requesterName: string;
  requesterSignatureDataUrl: string | null;
  pettyCashName: string | null;
  pettyCashSignatureDataUrl: string | null;
  siteSupervisorName: string | null;
  siteSupervisorSigDataUrl: string | null;
  techManagerName: string | null;
  techManagerSigDataUrl: string | null;
  notes?: string | null;
  totalAmount: number;
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    quantity: number;
    price: number;
    notes: string | null;
  }>;
}

function errorMessage(status: number): string {
  if (status === 401) return "برای مشاهده این سند ابتدا وارد سیستم شوید.";
  if (status === 403) return "شما به این سند دسترسی ندارید.";
  if (status === 404) return "فرم خرید بدون فاکتور مورد نظر یافت نشد.";
  return "خطا در دریافت اطلاعات سند.";
}

export default function NoInvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [form, setForm] = useState<NoInvoicePrintData | null>(null);
  const [error, setError] = useState("");
  const [logoUrl, setLogoUrl] = useState("/images/company-logo.svg");
  const [companyName, setCompanyName] = useState("شرکت نمونه صنعتی");

  useEffect(() => {
    Promise.all([
      fetch(`/api/finance/no-invoice/${id}`),
      fetch("/api/auth/me").catch(() => null),
    ])
      .then(async ([fr, mr]) => {
        if (!fr.ok) {
          setError(errorMessage(fr.status));
          return;
        }
        const fd = await fr.json();
        if (fd?.form) setForm(fd.form);
        else setError(errorMessage(404));
        const me = mr && mr.ok ? await mr.json().catch(() => null) : null;
        if (me?.settings?.logoUrl) setLogoUrl(me.settings.logoUrl);
        if (me?.settings?.companyName) setCompanyName(me.settings.companyName);
      })
      .catch(() => setError("خطا در ارتباط با سرور."));
  }, [id]);

  if (error) {
    return (
      <div dir="rtl" className="p-10 text-center space-y-3">
        <div className="text-red-700 font-bold text-sm">{error}</div>
        <Link href="/finance" className="text-sky-700 font-bold underline text-xs">
          بازگشت به امور مالی
        </Link>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        در حال آماده‌سازی نسخه چاپی فرم خریدهای بدون فاکتور (FM15)...
      </div>
    );
  }

  const totalRows = Math.max(8, form.items.length);
  const rows = Array.from({ length: totalRows }, (_, idx) => form.items[idx] || null);
  const isRejected = form.status === "REJECTED";

  return (
    <div dir="rtl" className="min-h-screen bg-white p-4 sm:p-6 print:p-0 text-slate-900">
      <style>{`@media print { @page { size: A5 landscape; margin: 8mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } thead { display: table-header-group; } tr, .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>
      <div className="max-w-5xl mx-auto space-y-3">
        <div className="no-print flex items-center justify-between print:hidden">
          <SmartBackButton
            fallbackHref="/finance?tab=no-invoice"
            label="بازگشت"
            variant="inline"
          />
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            چاپ فرم خریدهای بدون فاکتور (FM15)
          </button>
        </div>

        <div className="print-sheet print:w-[194mm] print:max-w-full print:h-[130mm] print:overflow-hidden box-border">
          {/* Double rounded outer frame matching PDF FM15 — tuned for 1-page A5 landscape with 8mm safe margin */}
          <div className="border-2 border-slate-900 rounded-2xl p-1 print:h-full box-border">
            <div className="border border-slate-900 rounded-xl overflow-hidden print:h-full flex flex-col justify-between">
              {isRejected && (
                <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-sm py-1">
                  رد شده
                </div>
              )}

              {/* Header */}
              <div className="grid grid-cols-12 border-b-2 border-slate-900">
                <div className="col-span-2 border-l border-slate-900 p-2 flex flex-col items-center justify-center gap-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl}
                    alt={companyName}
                    className="h-11 print:h-10 w-auto object-contain"
                  />
                  <span className="text-[9px] font-black">{companyName}</span>
                </div>
                <div className="col-span-7 p-2 flex flex-col items-center justify-center text-center">
                  <h1 className="font-black text-xl print:text-lg">خرید های بدون فاکتور</h1>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    شماره پیگیری: {toPersianDigits(form.formNumber)}
                  </div>
                </div>
                <div className="col-span-3 p-2 flex flex-col justify-center gap-1 text-[10px] font-bold">
                  <div className="flex items-center justify-between">
                    <span>کد سند:</span>
                    <span dir="ltr" className="font-black">
                      {form.documentCode || "FM15"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>تاریخ :</span>
                    <span className="font-black">
                      {formatJalaliPersian(form.jalaliDate)}
                    </span>
                  </div>
                  {form.approvedJalaliDate && (
                    <div className="flex items-center justify-between text-[9px]">
                      <span>تاریخ تایید:</span>
                      <span className="font-bold">
                        {formatJalaliPersian(form.approvedJalaliDate)}
                      </span>
                    </div>
                  )}
                  {form.settledJalaliDate && (
                    <div className="flex items-center justify-between text-[9px]">
                      <span>تاریخ تسویه:</span>
                      <span className="font-bold">
                        {formatJalaliPersian(form.settledJalaliDate)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Body */}
              <div className="p-3 print:p-2.5 flex-1 flex flex-col justify-between gap-2">
                <div className="text-[11px] font-bold">
                  <span>نام دفتر/پروژه/کارگاه: </span>
                  <span className="font-extrabold mr-1">{form.officeOrSiteName}</span>
                </div>

                {/* 5-column Table matching PDF FM15 (8 rows for full A5 landscape) */}
                <div className="border-2 border-slate-900 rounded-xl overflow-hidden flex-1 flex flex-col">
                  <table className="w-full flex-1 text-[11px] print:text-[10px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-900 text-center">
                        <th className="border-l border-slate-900 p-1.5 w-12 font-extrabold">
                          ردیف
                        </th>
                        <th className="border-l border-slate-900 p-1.5 font-extrabold">
                          شرح
                        </th>
                        <th className="border-l border-slate-900 p-1.5 w-20 font-extrabold">
                          تعداد
                        </th>
                        <th className="border-l border-slate-900 p-1.5 w-32 font-extrabold">
                          مبلغ (ریال)
                        </th>
                        <th className="p-1.5 w-48 font-extrabold">توضیحات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((it, idx) => (
                        <tr key={idx} className="border-b border-slate-800 h-7 print:h-[5.6mm]">
                          <td className="border-l border-slate-900 px-1.5 py-0.5 text-center font-bold">
                            {toPersianDigits(idx + 1)}
                          </td>
                          <td className="border-l border-slate-900 px-1.5 py-0.5 font-bold">
                            {it?.description || ""}
                          </td>
                          <td className="border-l border-slate-900 px-1.5 py-0.5 text-center font-bold">
                            {it ? formatNumberFa(it.quantity) : ""}
                          </td>
                          <td className="border-l border-slate-900 px-1.5 py-0.5 text-center font-extrabold">
                            {it ? formatNumberFa(it.price) : ""}
                          </td>
                          <td className="px-1.5 py-0.5">{it?.notes || ""}</td>
                        </tr>
                      ))}
                      {/* Total Row */}
                      <tr className="bg-slate-50/70 h-8 print:h-[6.5mm] font-black">
                        <td colSpan={3} className="border-l border-slate-900 px-2 py-1 text-right">
                          جمع:
                        </td>
                        <td className="border-l border-slate-900 px-2 py-1 text-center text-xs">
                          {formatNumberFa(form.totalAmount)} ریال
                        </td>
                        <td className="px-2 py-1" />
                      </tr>
                    </tbody>
                  </table>
                </div>

                {form.notes && (
                  <div
                    className={`px-2.5 py-1 rounded-lg border text-[10px] leading-tight ${
                      isRejected
                        ? "bg-red-50 border-red-300 text-red-800 font-bold"
                        : "bg-slate-50 border-slate-300 text-slate-800"
                    }`}
                  >
                    <span className="font-extrabold">
                      {isRejected ? "علت رد / یادداشت سرپرست کارگاه: " : "یادداشت سرپرست / توضیحات: "}
                    </span>
                    <span>{form.notes}</span>
                  </div>
                )}

                {/* 4 Footer Signatures matching PDF FM15 */}
                <div className="sig-block grid grid-cols-4 gap-3 pt-1 text-center text-[11px] print:text-[10px]">
                  <div className="min-h-20 print:min-h-[22mm] flex flex-col justify-between items-center">
                    <div className="font-extrabold">درخواست کننده:</div>
                    {form.requesterSignatureDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.requesterSignatureDataUrl}
                        alt="امضا"
                        className="h-10 object-contain"
                      />
                    )}
                    <div className="font-bold text-[10px]">{form.requesterName}</div>
                  </div>

                  <div className="min-h-20 print:min-h-[22mm] flex flex-col justify-between items-center">
                    <div className="font-extrabold">تنخواه دار:</div>
                    {form.pettyCashSignatureDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.pettyCashSignatureDataUrl}
                        alt="امضا"
                        className="h-10 object-contain"
                      />
                    )}
                    <div className="font-bold text-[10px]">
                      {form.pettyCashName || " "}
                    </div>
                  </div>

                  <div className="min-h-20 print:min-h-[22mm] flex flex-col justify-between items-center">
                    <div className="font-extrabold">مسئول مربوطه/کارگاه:</div>
                    {!isRejected && form.siteSupervisorSigDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.siteSupervisorSigDataUrl}
                        alt="امضا"
                        className="h-10 object-contain"
                      />
                    )}
                    <div className="font-bold text-[10px]">
                      {!isRejected ? form.siteSupervisorName || " " : " "}
                    </div>
                  </div>

                  <div className="min-h-20 print:min-h-[22mm] flex flex-col justify-between items-center">
                    <div className="font-extrabold">مدیر فنی و پشتیبانی:</div>
                    {!isRejected && form.techManagerSigDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.techManagerSigDataUrl}
                        alt="امضا"
                        className="h-10 object-contain"
                      />
                    )}
                    <div className="font-bold text-[10px]">
                      {!isRejected ? form.techManagerName || " " : " "}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
