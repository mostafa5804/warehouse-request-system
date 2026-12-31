"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { SmartBackButton } from "@/components/SmartBackButton";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";
import { formatShebaDisplay } from "@/lib/iran-validator";

interface AdvancePrintData {
  id: string;
  formNumber: string;
  documentCode: string;
  jalaliDate: string;
  addressedTo: string;
  applicantName: string;
  applicantUnit: string;
  nationalCode?: string | null;
  shebaNumber?: string | null;
  bankName?: string | null;
  reason: string;
  requestedAmount: number;
  applicantSignatureDataUrl: string | null;
  approvedAmount: number | null;
  supervisorName: string | null;
  supervisorSignatureDataUrl: string | null;
  supervisorJalaliDate: string | null;
  installmentMonths: number | null;
  paymentMethod: string | null;
  checkNumber: string | null;
  receivedAmount: number | null;
  receiverName: string | null;
  receiverSignatureDataUrl: string | null;
  notes?: string | null;
  status: string;
}

function errorMessage(status: number): string {
  if (status === 401) return "برای مشاهده این سند ابتدا وارد سیستم شوید.";
  if (status === 403) return "شما به این سند دسترسی ندارید.";
  if (status === 404) return "فرم مساعده مورد نظر یافت نشد.";
  return "خطا در دریافت اطلاعات سند.";
}

export default function AdvancePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [advance, setAdvance] = useState<AdvancePrintData | null>(null);
  const [error, setError] = useState("");
  const [logoUrl, setLogoUrl] = useState("/images/company-logo.svg");
  const [companyName, setCompanyName] = useState("شرکت نمونه صنعتی");

  useEffect(() => {
    Promise.all([
      fetch(`/api/finance/advances/${id}`),
      fetch("/api/auth/me").catch(() => null),
    ])
      .then(async ([ar, mr]) => {
        if (!ar.ok) {
          setError(errorMessage(ar.status));
          return;
        }
        const ad = await ar.json();
        if (ad?.advance) setAdvance(ad.advance);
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

  if (!advance) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        در حال آماده‌سازی نسخه چاپی فرم دریافت مساعده (FM12)...
      </div>
    );
  }

  const isRejected = advance.status === "REJECTED";

  return (
    <div dir="rtl" className="min-h-screen bg-white p-3 sm:p-5 print:p-0 text-slate-900">
      <style>{`@media print { @page { size: A5 portrait; margin: 8mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>
      <div className="max-w-xl mx-auto space-y-2">
        <div className="no-print flex items-center justify-between print:hidden">
          <SmartBackButton
            fallbackHref="/finance?tab=advances"
            label="بازگشت"
            variant="inline"
          />
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            چاپ فرم دریافت مساعده (A5 — FM12)
          </button>
        </div>

        <div className="print-sheet print:w-[132mm] print:max-w-full print:h-[192mm] print:overflow-hidden box-border">
          {/* Double rounded outer border matching PDF FM12 (sized cleanly for 1-page A5 portrait with 8mm safe margin) */}
          <div className="border-2 border-slate-900 rounded-2xl p-1 print:h-full box-border">
            <div className="border border-slate-900 rounded-xl overflow-hidden print:h-full flex flex-col justify-between">
              {isRejected && (
                <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-sm py-1">
                  رد شده
                </div>
              )}

              {/* Header */}
              <div className="grid grid-cols-12 border-b-2 border-slate-900">
                <div className="col-span-3 border-l border-slate-900 p-1.5 flex flex-col items-center justify-center gap-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl}
                    alt={companyName}
                    className="h-9 w-auto object-contain"
                  />
                  <span className="text-[8.5px] font-black">{companyName}</span>
                </div>
                <div className="col-span-6 p-1.5 flex flex-col items-center justify-center text-center">
                  <h1 className="font-black text-base">فرم دریافت مساعده</h1>
                  <div className="text-[9.5px] text-slate-500 mt-0.5">
                    شماره پیگیری: {toPersianDigits(advance.formNumber)}
                  </div>
                </div>
                <div className="col-span-3 p-1.5 flex flex-col justify-center gap-1 text-[10px] font-bold">
                  <div className="flex items-center justify-between">
                    <span>کد سند:</span>
                    <span dir="ltr" className="font-black">
                      {advance.documentCode || "FM12"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>تاریخ :</span>
                    <span className="font-black">
                      {formatJalaliPersian(advance.jalaliDate)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 1: Applicant */}
              <div className="px-3 py-2 border-b-2 border-slate-900 space-y-1 text-[10.5px] leading-5">
                <div>
                  <span>سرپرست/مدیریت محترم </span>
                  <span className="border-b border-dotted border-slate-600 px-2 min-w-[140px] inline-block font-bold">
                    {advance.addressedTo}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                  <span>احتراما اینجانب</span>
                  <span className="border-b border-dotted border-slate-600 px-2 min-w-[85px] inline-block text-center font-extrabold">
                    {advance.applicantName}
                  </span>
                  {advance.nationalCode && (
                    <>
                      <span>به کد ملی</span>
                      <span
                        dir="ltr"
                        className="border-b border-dotted border-slate-600 px-1.5 inline-block text-center font-bold font-mono text-[10px]"
                      >
                        {toPersianDigits(advance.nationalCode)}
                      </span>
                    </>
                  )}
                  <span>شاغل در واحد</span>
                  <span className="border-b border-dotted border-slate-600 px-2 min-w-[70px] inline-block text-center font-extrabold">
                    {advance.applicantUnit}
                  </span>
                  <span>بابت</span>
                  <span className="border-b border-dotted border-slate-600 px-2 min-w-[90px] inline-block font-bold">
                    {advance.reason}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <span>درخواست دریافت مبلغ</span>
                  <span className="border-b border-dotted border-slate-600 px-2.5 min-w-[95px] inline-block text-center font-black">
                    {formatNumberFa(advance.requestedAmount)}
                  </span>
                  <span>ریال مساعده را دارم</span>
                </div>

                {advance.shebaNumber && (
                  <div className="flex flex-wrap items-center gap-x-1.5 text-[10px]">
                    <span className="font-bold">شماره شبا جهت واریز:</span>
                    <span
                      dir="ltr"
                      className="border-b border-dotted border-slate-600 px-1.5 font-mono font-extrabold tracking-wide"
                    >
                      {formatShebaDisplay(advance.shebaNumber)}
                    </span>
                    {advance.bankName && (
                      <span className="text-slate-600 font-bold">
                        (بانک {advance.bankName})
                      </span>
                    )}
                  </div>
                )}

                <div className="flex justify-end pl-4 pt-0.5">
                  <div className="text-center space-y-0.5 min-w-[130px]">
                    <div className="font-bold text-[10px]">تاریخ و امضا متقاضی</div>
                    {advance.applicantSignatureDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={advance.applicantSignatureDataUrl}
                        alt="امضا متقاضی"
                        className="h-7 mx-auto object-contain"
                      />
                    ) : (
                      <div className="h-5" />
                    )}
                    <div className="text-[9.5px] text-slate-600">
                      {formatJalaliPersian(advance.jalaliDate)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Supervisor / Management */}
              <div className="sig-block px-3 py-2 border-b-2 border-slate-900 space-y-1 text-[10.5px] leading-5">
                <div className="font-extrabold">مقام محترم مدیریت عامل</div>
                {isRejected ? (
                  <div className="font-bold text-red-700 py-0.5">
                    درخواست مساعده توسط سرپرست/مدیریت رد شده است.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-baseline gap-x-1.5">
                      <span>پرداخت مبلغ</span>
                      <span className="border-b border-dotted border-slate-600 px-2.5 min-w-[100px] inline-block text-center font-black">
                        {advance.approvedAmount !== null
                          ? formatNumberFa(advance.approvedAmount)
                          : " "}
                      </span>
                      <span>ریال در وجه نامبرده از نظر این واحد بلا مانع می باشد.</span>
                    </div>
                    <div>خواهشمند است دستور مقتضی صادر فرمایید.</div>
                  </>
                )}
                {advance.notes && (
                  <div
                    className={`text-[10px] leading-4 ${
                      isRejected ? "text-red-700 font-bold" : "text-slate-700"
                    }`}
                  >
                    <span className="font-extrabold">
                      {isRejected ? "علت رد / یادداشت سرپرست: " : "یادداشت سرپرست / توضیحات: "}
                    </span>
                    <span>{advance.notes}</span>
                  </div>
                )}

                <div className="flex items-end justify-between pt-0.5 gap-2">
                  <div>
                    <span className="font-bold text-[10px]">
                      نام و نام خانوادگی سرپرست/مدیریت:{" "}
                    </span>
                    <span className="border-b border-dotted border-slate-600 px-2 min-w-[100px] inline-block font-bold text-[10px]">
                      {!isRejected ? advance.supervisorName || " " : " "}
                    </span>
                  </div>
                  <div className="text-center min-w-[110px]">
                    <div className="font-bold text-[10px]">تاریخ و امضا</div>
                    {!isRejected && advance.supervisorSignatureDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={advance.supervisorSignatureDataUrl}
                        alt="امضا سرپرست"
                        className="h-8 mx-auto object-contain"
                      />
                    ) : (
                      <div className="h-6" />
                    )}
                    {!isRejected && advance.supervisorJalaliDate && (
                      <div className="text-[9.5px] text-slate-600">
                        {formatJalaliPersian(advance.supervisorJalaliDate)}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 3: Finance / CEO */}
              <div className="sig-block px-3 py-2 border-b-2 border-slate-900 space-y-1 text-[10.5px] leading-5">
                <div className="font-extrabold">امور مالی</div>
                <div>جهت بررسی و اقدامات لازم</div>
                <div>
                  <span>ضمنا مبلغ مساعده </span>
                  <span className="border-b border-dotted border-slate-600 px-2 min-w-[45px] inline-block text-center font-black">
                    {!isRejected && advance.installmentMonths
                      ? toPersianDigits(advance.installmentMonths)
                      : " "}
                  </span>
                  <span> ماهه از حقوق و مزایای نامبرده کسر گردد.</span>
                </div>
                <div className="flex justify-end pl-10 pt-0.5">
                  <div className="font-extrabold text-[11px]">مدیر عامل</div>
                </div>
              </div>

              {/* Section 4: Receipt */}
              <div className="sig-block px-3 py-2 space-y-1 text-[10.5px] leading-5">
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <span>بدینوسیله تایید می نمایم مبلغ</span>
                  <span className="border-b border-dotted border-slate-600 px-2.5 min-w-[95px] inline-block text-center font-black">
                    {advance.receivedAmount !== null
                      ? formatNumberFa(advance.receivedAmount)
                      : " "}
                  </span>
                  {advance.paymentMethod === "CASH" ? (
                    <span>ریال به صورت نقدی دریافت نمودم.</span>
                  ) : advance.paymentMethod === "CHECK" ? (
                    <>
                      <span>ریال طی چک شماره</span>
                      <span className="border-b border-dotted border-slate-600 px-2 min-w-[80px] inline-block text-center font-bold">
                        {advance.checkNumber ? toPersianDigits(advance.checkNumber) : " "}
                      </span>
                      <span>دریافت نمودم.</span>
                    </>
                  ) : (
                    <>
                      <span>ریال طی چک شماره</span>
                      <span className="border-b border-dotted border-slate-600 px-2 min-w-[80px] inline-block text-center font-bold">
                        {advance.checkNumber ? toPersianDigits(advance.checkNumber) : " "}
                      </span>
                      <span>/ نقداً دریافت نمودم.</span>
                    </>
                  )}
                </div>

                <div className="flex items-end justify-between pt-0.5 gap-2">
                  <div>
                    <span className="font-bold text-[10px]">
                      نام و نام خانوادگی دریافت کننده:{" "}
                    </span>
                    <span className="border-b border-dotted border-slate-600 px-2 min-w-[110px] inline-block font-bold text-[10px]">
                      {advance.receiverName || " "}
                    </span>
                  </div>
                  <div className="text-center min-w-[100px]">
                    <div className="font-bold text-[10px]">امضاء</div>
                    {advance.receiverSignatureDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={advance.receiverSignatureDataUrl}
                        alt="امضای دریافت کننده"
                        className="h-8 mx-auto object-contain"
                      />
                    ) : (
                      <div className="h-6" />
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
