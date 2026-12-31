"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { SmartBackButton } from "@/components/SmartBackButton";
import { formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface ExitPermitPrintData {
  id: string;
  permitNumber: string;
  jalaliDate: string;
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
  issuedBy: { fullName: string; signatureDataUrl: string | null };
  securityReviewer: { fullName: string; signatureDataUrl: string | null } | null;
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    quantity: number;
    unit: string;
  }>;
}

function errorMessage(status: number): string {
  if (status === 401) return "برای مشاهده این سند ابتدا وارد سیستم شوید.";
  if (status === 403) return "شما به این سند دسترسی ندارید.";
  if (status === 404) return "سند مورد نظر یافت نشد.";
  return "خطا در دریافت اطلاعات سند.";
}

export default function ExitPermitPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [permit, setPermit] = useState<ExitPermitPrintData | null>(null);
  const [error, setError] = useState("");
  const [logoUrl, setLogoUrl] = useState("/images/company-logo.svg");
  const [companyName, setCompanyName] = useState("شرکت نمونه صنعتی");
  const [projectName, setProjectName] = useState("");

  useEffect(() => {
    Promise.all([
      fetch(`/api/exit-permits/${id}`),
      fetch("/api/auth/me").catch(() => null),
    ])
      .then(async ([pr, mr]) => {
        if (!pr.ok) {
          setError(errorMessage(pr.status));
          return;
        }
        const pd = await pr.json();
        if (pd?.permit) setPermit(pd.permit);
        else setError(errorMessage(404));
        const me = mr && mr.ok ? await mr.json().catch(() => null) : null;
        if (me?.settings?.logoUrl) setLogoUrl(me.settings.logoUrl);
        if (me?.settings?.companyName) setCompanyName(me.settings.companyName);
        if (me?.settings?.projectName) setProjectName(me.settings.projectName);
      })
      .catch(() => setError("خطا در ارتباط با سرور."));
  }, [id]);

  if (error) {
    return (
      <div dir="rtl" className="p-10 text-center space-y-3">
        <div className="text-red-700 font-bold text-sm">{error}</div>
        <Link href="/exit-permits" className="text-sky-700 font-bold underline text-xs">
          بازگشت به مجوزهای خروج
        </Link>
      </div>
    );
  }

  if (!permit) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        در حال آماده‌سازی صورتجلسه خروج کالا...
      </div>
    );
  }

  // Ensure at least 6 numbered slots matching the official form layout
  const totalSlots = Math.max(6, permit.items.length);
  const slots = Array.from({ length: totalSlots }, (_, idx) => {
    const item = permit.items[idx];
    return {
      num: idx + 1,
      description: item?.description || "",
      quantityText: item ? `${formatNumberFa(item.quantity)} ${item.unit}` : "",
    };
  });

  // Format Jalali date as YYYY / MM / DD with Persian digits
  const formattedDate = toPersianDigits(permit.jalaliDate.replace(/\//g, " / "));
  const isRejected = permit.status === "REJECTED";
  const isApproved = permit.status === "APPROVED";

  return (
    <div dir="rtl" className="min-h-screen bg-white p-4 sm:p-6 print:p-0 text-slate-900">
      <style>{`@media print { @page { size: A5 landscape; margin: 8mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } thead { display: table-header-group; } tr, .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>
      <div className="max-w-[794px] mx-auto space-y-2.5">
        <div className="no-print flex items-center justify-between print:hidden">
          <SmartBackButton
            fallbackHref={`/exit-permits/${permit.id}`}
            label="بازگشت"
            variant="inline"
          />
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            چاپ صورتجلسه خروج کالا (قطع افقی A5)
          </button>
        </div>

        {/* Official Form Frame matching PDF — tuned for 1-page A5 landscape with 8mm safe margin */}
        <div className="print-sheet print:w-[194mm] print:max-w-full print:h-[130mm] print:overflow-hidden flex flex-col justify-between box-border">
          <div className="border-2 border-slate-900 flex-1 flex flex-col justify-between box-border">
          {!isApproved && (
            <div
              className={`border-b-2 py-1 px-3 text-center font-black text-xs ${
                isRejected
                  ? "border-red-700 bg-red-50 text-red-700"
                  : "border-amber-600 bg-amber-50 text-amber-800"
              }`}
            >
              {isRejected
                ? "رد شده توسط حراست"
                : "منتظر تایید حراست — فاقد اعتبار خروج"}
            </div>
          )}

          {/* Row 1: Logo | Project Title | Permit Number */}
          <div className="grid grid-cols-12 border-b-2 border-slate-900">
            <div className="col-span-3 border-l-2 border-slate-900 p-1.5 flex flex-col items-center justify-center gap-0.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl} alt={companyName} className="h-9 w-auto object-contain" />
              <span className="text-[9px] font-black">{companyName}</span>
            </div>
            <div className="col-span-6 border-l-2 border-slate-900 p-1.5 flex flex-col items-center justify-center text-center">
              <div className="font-black text-xs">{projectName || " "}</div>
            </div>
            <div className="col-span-3 p-1.5 flex items-center justify-start text-[10px] font-bold">
              <span>شماره: </span>
              <span className="mr-1 font-black">{toPersianDigits(permit.permitNumber)}</span>
            </div>
          </div>

          {/* Row 2: Title Bar + Date */}
          <div className="grid grid-cols-12 border-b-2 border-slate-900 bg-slate-50/70">
            <div className="col-span-9 border-l-2 border-slate-900 py-1.5 px-3 text-center font-black text-sm">
              صورتجلسه خروج کالا از کارگاه
            </div>
            <div className="col-span-3 py-1.5 px-2 flex items-center text-[10px] font-bold">
              <span>تاریخ: </span>
              <span className="mr-1 font-black" dir="ltr">
                {formattedDate}
              </span>
            </div>
          </div>

          {/* Row 3: Body Text + 2-column numbered items + Transport */}
          <div className="p-3 print:p-2.5 flex-1 flex flex-col justify-between gap-2 text-[11px] print:text-[10px] leading-5 border-b-2 border-slate-900">
            <div className="font-bold">
              بدینوسیله تائید می گردد که اقلام و کالاهای مشروحه زیر از کارگاه خارج گردیده است :
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {slots.map((slot) => (
                <div
                  key={slot.num}
                  className="flex items-baseline gap-1 border-b border-dotted border-slate-400 pb-0.5 break-inside-avoid"
                >
                  <span className="font-bold shrink-0">{toPersianDigits(slot.num)}- کالا :</span>
                  <span className="font-bold text-slate-900 flex-1 break-words">
                    {slot.description}
                  </span>
                  <span className="font-bold shrink-0 mr-1">به مقدار:</span>
                  <span className="font-extrabold text-slate-900 min-w-[50px] text-center">
                    {slot.quantityText}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-1 space-y-1.5 font-bold">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span>توسط :</span>
                <span className="border-b border-dotted border-slate-500 px-2 min-w-[110px] inline-block text-center font-extrabold">
                  {permit.driverOrCarrier || permit.receiverName || " "}
                </span>
                <span>با یک دستگاه خودروی :</span>
                <span className="border-b border-dotted border-slate-500 px-2 min-w-[90px] inline-block text-center font-extrabold">
                  {permit.vehicleType || " "}
                </span>
                <span>به شماره انتظامی:</span>
                <span className="border-b border-dotted border-slate-500 px-2 min-w-[100px] inline-block text-center font-extrabold">
                  {permit.plateNumber ? toPersianDigits(permit.plateNumber) : " "}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span>جهت (شرکت / پیمانکاری) :</span>
                <span className="border-b border-dotted border-slate-500 px-2 min-w-[170px] inline-block text-center font-extrabold">
                  {permit.destinationCompany || " "}
                </span>
                <span>
                  از کارگاه{projectName ? ` (${projectName})` : ""} خارج گردید.
                </span>
              </div>
            </div>
          </div>

          {/* Row 4: 4 Signature Boxes */}
          <div className="sig-block grid grid-cols-4 text-center text-[11px] print:text-[10px]">
            <div className="border-l-2 border-slate-900 p-1.5 min-h-24 print:min-h-[23mm] flex flex-col justify-between">
              <div className="font-extrabold">تحویل دهنده:</div>
              {permit.issuedBy.signatureDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={permit.issuedBy.signatureDataUrl}
                  alt="امضای تحویل دهنده"
                  className="h-10 mx-auto object-contain"
                />
              )}
              <div className="font-bold text-[10px]">{permit.delivererName}</div>
            </div>

            <div className="border-l-2 border-slate-900 p-2 min-h-24 print:min-h-[26mm] flex flex-col justify-between">
              <div className="font-extrabold">تحویل گیرنده:</div>
              {permit.receiverSignatureDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={permit.receiverSignatureDataUrl}
                  alt="امضای تحویل گیرنده"
                  className="h-10 mx-auto object-contain"
                />
              )}
              <div className="font-bold text-[10px]">{permit.receiverName}</div>
            </div>

            <div className="border-l-2 border-slate-900 p-2 min-h-24 print:min-h-[26mm] flex flex-col justify-between">
              <div className="font-extrabold">حراست:</div>
              {isApproved && permit.securityReviewer?.signatureDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={permit.securityReviewer.signatureDataUrl}
                  alt="امضای حراست"
                  className="h-10 mx-auto object-contain"
                />
              )}
              {isRejected ? (
                <div className="font-black text-[10px] text-red-700">رد شده</div>
              ) : (
                <div className="font-bold text-[10px]">
                  {isApproved ? permit.securityReviewer?.fullName || " " : " "}
                </div>
              )}
            </div>

            <div className="p-2 min-h-24 print:min-h-[26mm] flex flex-col justify-between">
              <div className="font-extrabold">سرپرست کارگاه:</div>
              {permit.siteSupervisorSigDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={permit.siteSupervisorSigDataUrl}
                  alt="امضای سرپرست کارگاه"
                  className="h-10 mx-auto object-contain"
                />
              )}
              <div className="font-bold text-[10px]">{permit.siteSupervisorName || " "}</div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="text-[9.5px] font-bold text-slate-700 px-1 pt-0.5">
          توزیع نسخ: ۱- تحویل دهنده &nbsp;&nbsp; ۲- تحویل گیرنده &nbsp;&nbsp; ۳- حراست
        </div>
        </div>
      </div>
    </div>
  );
}
