"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { SmartBackButton } from "@/components/SmartBackButton";
import {
  formatJalaliPersian,
  formatNumberFa,
  toPersianDigits,
} from "@/lib/jalali";
import { formatShebaDisplay } from "@/lib/iran-validator";

interface DailyWagePrintData {
  id: string;
  formNumber: string;
  documentCode: string;
  jalaliDate: string;
  workerFullName: string;
  nationalCode: string | null;
  workDays: number;
  fromJalaliDate: string;
  toJalaliDate: string;
  dailyWage: number;
  projectName: string;
  totalAmount: number;
  taxPercent: number;
  taxAmount: number;
  netPayable: number;
  shebaNumber: string;
  bankName: string | null;
  paymentMethod: string | null;
  payerName: string | null;
  supervisorName: string | null;
  supervisorSigDataUrl: string | null;
  approvedJalaliDate: string | null;
  paidJalaliDate: string | null;
  status: string;
  notes: string | null;
}

function errorMessage(status: number): string {
  if (status === 401) return "برای مشاهده این سند ابتدا وارد سیستم شوید.";
  if (status === 403) return "شما به این سند دسترسی ندارید.";
  if (status === 404) return "فرم دستمزد کارگران روزمزد مورد نظر یافت نشد.";
  return "خطا در دریافت اطلاعات سند.";
}

export default function DailyWagePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [form, setForm] = useState<DailyWagePrintData | null>(null);
  const [error, setError] = useState("");
  const [logoUrl, setLogoUrl] = useState("/images/company-logo.svg");
  const [companyName, setCompanyName] = useState("شرکت نمونه صنعتی");

  useEffect(() => {
    Promise.all([
      fetch(`/api/finance/daily-wages/${id}`),
      fetch("/api/auth/me").catch(() => null),
    ])
      .then(async ([dr, mr]) => {
        if (!dr.ok) {
          setError(errorMessage(dr.status));
          return;
        }
        const dd = await dr.json();
        if (dd?.dailyWage) setForm(dd.dailyWage);
        else setError(errorMessage(404));

        const me = mr && mr.ok ? await mr.json().catch(() => null) : null;
        if (me?.settings?.logoUrl) setLogoUrl(me.settings.logoUrl);
        if (me?.settings?.companyName) setCompanyName(me.settings.companyName);
      })
      .catch(() => setError("خطا در ارتباط با سرور."));
  }, [id]);

  if (error) {
    return (
      <div dir="rtl" className="min-h-screen bg-white p-10 text-center space-y-3">
        <div className="text-red-700 font-bold text-sm">{error}</div>
        <Link
          href="/finance?tab=daily-wages"
          className="text-sky-700 font-bold underline text-xs"
        >
          بازگشت به امور مالی
        </Link>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen bg-white p-10 text-center text-sm text-slate-500">
        در حال آماده‌سازی نسخه چاپی فرم دستمزد کارگران روزمزد (FM16)...
      </div>
    );
  }

  const isRejected = form.status === "REJECTED";
  const isApprovedOrPaid = form.status === "APPROVED" || form.status === "PAID";
  const payableAmount = form.totalAmount;

  return (
    <div dir="rtl" className="min-h-screen bg-white p-3 sm:p-5 print:p-0 text-slate-900">
      <style>{`@media print { @page { size: A5 portrait; margin: 8mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: #fff !important; } .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>

      <div className="max-w-xl mx-auto space-y-2.5">
        <div className="no-print flex items-center justify-between print:hidden">
          <SmartBackButton
            fallbackHref="/finance?tab=daily-wages"
            label="بازگشت"
            variant="inline"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            چاپ فرم دستمزد کارگران روزمزد (A5 — FM16)
          </button>
        </div>

        <div className="print-sheet bg-white text-slate-900 print:w-[132mm] print:max-w-full print:h-[192mm] print:overflow-hidden box-border">
          {/* Double rounded outer frame matching official FM16 — tuned for full 1-page A5 portrait with 8mm safe margin */}
          <div className="border-2 border-slate-900 rounded-2xl p-1 print:h-full box-border">
            <div className="border border-slate-900 rounded-xl overflow-hidden relative print:h-full flex flex-col justify-between">
              {isRejected && (
                <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-sm py-1">
                  رد شده / باطل
                </div>
              )}

              {/* Header */}
              <div className="grid grid-cols-12 border-b-2 border-slate-900">
                <div className="col-span-3 border-l border-slate-900 p-2 flex flex-col items-center justify-center gap-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl}
                    alt={companyName}
                    className="h-11 w-auto object-contain"
                  />
                  <span className="text-[9px] font-black text-center">{companyName}</span>
                </div>
                <div className="col-span-6 p-2 flex flex-col items-center justify-center text-center">
                  <h1 className="font-black text-base sm:text-lg">
                    فرم دستمزد کارگران روزمزد
                  </h1>
                  <div className="text-[10px] text-slate-600 mt-0.5 font-bold">
                    شماره پیگیری: {toPersianDigits(form.formNumber)}
                  </div>
                </div>
                <div className="col-span-3 border-r border-slate-900 p-2 flex flex-col justify-center gap-1.5 text-[10px] font-bold">
                  <div className="flex items-center justify-between">
                    <span>کد سند:</span>
                    <span dir="ltr" className="font-black">
                      {form.documentCode || "FM16"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>تاریخ:</span>
                    <span className="font-black">
                      {formatJalaliPersian(form.jalaliDate)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Box 1: Worker & Work Details */}
              <div className="p-4 border-b-2 border-slate-900 space-y-3.5 text-xs flex-1 flex flex-col justify-center">
                <div className="grid grid-cols-12 gap-2 pb-2.5 border-b border-slate-300">
                  <div className="col-span-7 flex items-baseline gap-1.5">
                    <span className="font-bold text-slate-700 shrink-0">
                      نام و نام خانوادگی:
                    </span>
                    <span className="font-black text-[13px] border-b border-dotted border-slate-600 flex-1 px-1">
                      {form.workerFullName}
                    </span>
                  </div>
                  <div className="col-span-5 flex items-baseline gap-1.5">
                    <span className="font-bold text-slate-700 shrink-0">کد ملی:</span>
                    <span className="font-extrabold border-b border-dotted border-slate-600 flex-1 px-1 text-center">
                      {form.nationalCode ? toPersianDigits(form.nationalCode) : "—"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-2 pb-2.5 border-b border-slate-300">
                  <div className="col-span-4 flex items-baseline gap-1">
                    <span className="font-bold text-slate-700 shrink-0">
                      تعداد روز:
                    </span>
                    <span className="font-black border-b border-dotted border-slate-600 flex-1 px-1 text-center">
                      {formatNumberFa(form.workDays)} روز
                    </span>
                  </div>
                  <div className="col-span-4 flex items-baseline gap-1">
                    <span className="font-bold text-slate-700 shrink-0">از تاریخ:</span>
                    <span className="font-extrabold border-b border-dotted border-slate-600 flex-1 px-1 text-center">
                      {formatJalaliPersian(form.fromJalaliDate)}
                    </span>
                  </div>
                  <div className="col-span-4 flex items-baseline gap-1">
                    <span className="font-bold text-slate-700 shrink-0">لغایت:</span>
                    <span className="font-extrabold border-b border-dotted border-slate-600 flex-1 px-1 text-center">
                      {formatJalaliPersian(form.toJalaliDate)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-2 pb-2.5 border-b border-slate-300">
                  <div className="col-span-5 flex items-baseline gap-1">
                    <span className="font-bold text-slate-700 shrink-0">مزد روزانه:</span>
                    <span className="font-black border-b border-dotted border-slate-600 flex-1 px-1 text-center">
                      {formatNumberFa(form.dailyWage)} ریال
                    </span>
                  </div>
                  <div className="col-span-7 flex items-baseline gap-1">
                    <span className="font-bold text-slate-700 shrink-0">نام پروژه:</span>
                    <span className="font-extrabold border-b border-dotted border-slate-600 flex-1 px-1">
                      {form.projectName}
                    </span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between gap-2 pt-0.5">
                  <span className="font-extrabold text-slate-800">
                    مبلغ کل کارکرد:
                  </span>
                  <span className="font-black text-sm px-3.5 py-1 rounded-lg border border-slate-900 bg-slate-50">
                    {formatNumberFa(form.totalAmount)} ریال
                  </span>
                </div>
              </div>

              {/* Box 2: Legal Deductions (Left blank per user instruction — no 10% tax deduction) */}
              <div className="px-4 py-3.5 border-b-2 border-slate-900 space-y-2.5 text-xs">
                <div className="font-extrabold text-slate-900">کسورات قانونی:</div>
                <div className="flex items-baseline gap-2">
                  <span className="font-bold text-slate-700 shrink-0">
                    مبلغ مالیات / سایر کسورات:
                  </span>
                  <span className="text-slate-500 tracking-widest overflow-hidden">
                    ........................................................
                  </span>
                </div>
              </div>

              {/* Box 3: Net Payable & Bank Sheba */}
              <div className="px-4 py-3.5 border-b-2 border-slate-900 space-y-3 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-extrabold text-slate-900">خالص پرداختی:</span>
                  <span className="font-black text-sm px-4 py-1 rounded-lg border-2 border-slate-900 bg-slate-50">
                    {formatNumberFa(payableAmount)} ریال
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                  <span className="font-bold text-slate-700">
                    شماره حساب (شبا):
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      dir="ltr"
                      className="font-mono font-black text-[11px] tracking-wide px-2.5 py-1 rounded-lg border border-slate-900 bg-slate-50"
                    >
                      {formatShebaDisplay(form.shebaNumber)}
                    </span>
                    {form.bankName && (
                      <span className="font-extrabold text-[10px] text-slate-800">
                        (بانک {form.bankName})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Box 4: Receipt Statement */}
              <div className="px-4 py-3.5 border-b-2 border-slate-900 text-xs leading-7">
                <p className="text-justify">
                  اینجانب آقای{" "}
                  <span className="font-black border-b border-dotted border-slate-700 px-1.5">
                    {form.workerFullName}
                  </span>{" "}
                  به عنوان کارگر روزمزد گواهی می دهم مبلغ{" "}
                  <span className="font-black border-b border-dotted border-slate-700 px-1.5">
                    {formatNumberFa(payableAmount)}
                  </span>{" "}
                  ریال به عنوان حق العمل به صورت{" "}
                  <span className="font-bold border-b border-dotted border-slate-700 px-1.5">
                    {form.paymentMethod || ".................."}
                  </span>{" "}
                  از آقای{" "}
                  <span className="font-bold border-b border-dotted border-slate-700 px-1.5">
                    {form.payerName || ".................."}
                  </span>{" "}
                  دریافت نموده ام.
                </p>
                {form.notes && (
                  <div className="mt-1.5 text-[11px] text-slate-600">
                    <span className="font-bold">توضیحات: </span>
                    {form.notes}
                  </div>
                )}
              </div>

              {/* Footer Signatures */}
              <div className="sig-block grid grid-cols-2 divide-x divide-x-reverse divide-slate-900 text-xs">
                <div className="p-3 print:p-2 min-h-28 print:min-h-[28mm] flex flex-col justify-between items-center text-center">
                  <div className="font-extrabold text-xs">امضا کارگر:</div>
                  <div className="h-10" />
                  <div className="font-bold text-[11px] text-slate-700">
                    {form.workerFullName}
                  </div>
                </div>

                <div className="p-3 print:p-2 min-h-28 print:min-h-[28mm] flex flex-col justify-between items-center text-center relative">
                  <div className="font-extrabold text-xs">تایید کننده:</div>
                  {isRejected ? (
                    <div className="my-1 px-3 py-1 rounded-xl border-2 border-red-700 text-red-700 font-black text-sm -rotate-6">
                      رد شده / باطل
                    </div>
                  ) : isApprovedOrPaid && form.supervisorSigDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={form.supervisorSigDataUrl}
                      alt="امضا تایید کننده"
                      className="h-12 mx-auto object-contain"
                    />
                  ) : (
                    <div className="h-12" />
                  )}
                  <div className="space-y-0.5">
                    <div className="font-bold text-[11px] text-slate-800">
                      {!isRejected && isApprovedOrPaid
                        ? form.supervisorName || " "
                        : " "}
                    </div>
                    {!isRejected && form.approvedJalaliDate && (
                      <div className="text-[10px] text-slate-500">
                        {formatJalaliPersian(form.approvedJalaliDate)}
                      </div>
                    )}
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
