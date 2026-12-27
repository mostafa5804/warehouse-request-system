"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { ArrowRight, Printer } from "lucide-react";
import { RECIPIENT_TYPE_LABELS } from "@/lib/constants";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface FuelPrintData {
  id: string;
  requestNumber: string;
  jalaliDate: string;
  status: string;
  machineInfo: string | null;
  driverOrReceiverName: string | null;
  notes: string | null;
  rejectionReason?: string | null;
  supervisorNotes?: string | null;
  approvedJalaliDate: string | null;
  deliveredJalaliDate: string | null;
  warehouseNotes: string | null;
  receiverSignatureDataUrl: string | null;
  recipient: { name: string; type: string; code: string | null };
  requester: { fullName: string; signatureDataUrl: string | null };
  approvedBy: { fullName: string; signatureDataUrl: string | null } | null;
  deliveredBy: { fullName: string; signatureDataUrl: string | null } | null;
  items: Array<{
    id: string;
    itemName: string;
    unit: string;
    requestedQty: number;
    approvedQty: number | null;
    deliveredQty: number | null;
    notes: string | null;
  }>;
}

function errorMessage(status: number): string {
  if (status === 401) return "برای مشاهده این سند ابتدا وارد سیستم شوید.";
  if (status === 403) return "شما به این سند دسترسی ندارید.";
  if (status === 404) return "سند مورد نظر یافت نشد.";
  return "خطا در دریافت اطلاعات سند.";
}

export default function FuelPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [reqData, setReqData] = useState<FuelPrintData | null>(null);
  const [error, setError] = useState("");
  const [logoUrl, setLogoUrl] = useState("/images/company-logo.svg");
  const [companyName, setCompanyName] = useState("شرکت نمونه");
  const [projectName, setProjectName] = useState(
    "پروژه نمونه کارگاهی"
  );

  useEffect(() => {
    Promise.all([
      fetch(`/api/fuel/${id}`),
      fetch("/api/auth/me").catch(() => null),
    ])
      .then(async ([fr, mr]) => {
        if (!fr.ok) {
          setError(errorMessage(fr.status));
          return;
        }
        const fd = await fr.json();
        if (fd?.request) setReqData(fd.request);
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
        <Link href="/fuel" className="text-sky-700 font-bold underline text-xs">
          بازگشت به لیست سوخت
        </Link>
      </div>
    );
  }

  if (!reqData) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        در حال آماده‌سازی نسخه چاپی...
      </div>
    );
  }

  const isRejected = reqData.status === "REJECTED";
  const hasNotes = Boolean(
    reqData.notes?.trim() ||
      reqData.supervisorNotes?.trim() ||
      reqData.warehouseNotes?.trim()
  );
  const minRows = Math.max(hasNotes ? 6 : 7, reqData.items.length);
  const rows = Array.from({ length: minRows }, (_, i) => reqData.items[i] || null);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-200 py-5 px-4 print:bg-white print:p-0 text-slate-900">
      <style>{`@media print { @page { size: A5 landscape; margin: 4mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } thead { display: table-header-group; } tr, .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>
      <div className="max-w-[794px] mx-auto space-y-3">
        <div className="no-print flex items-center justify-between bg-white p-3 rounded-xl shadow border border-slate-200 print:hidden">
          <Link
            href={`/fuel/${reqData.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-sky-700"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به صفحه حواله
          </Link>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            چاپ حواله سوخت (قطع افقی A5)
          </button>
        </div>

        <div className="print-sheet relative max-w-[794px] mx-auto bg-white p-3 print:p-0 shadow-xl border-2 border-black text-black print:h-[139mm] print:overflow-hidden">
          <div className="border-2 border-black print:h-full flex flex-col justify-between">
            {isRejected && (
              <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-sm py-1 px-2">
                رد شده / باطل
                {reqData.rejectionReason ? (
                  <span className="text-[10px] font-bold mr-2">
                    (علت رد سرپرست کارگاه: {reqData.rejectionReason})
                  </span>
                ) : null}
              </div>
            )}

            {/* Header */}
            <div className="grid grid-cols-12 border-b-2 border-black py-1.5 px-2.5 items-center">
              <div className="col-span-3 flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt={companyName} className="h-11 print:h-10 w-auto object-contain" />
                <div className="leading-tight">
                  <div className="font-black text-[11px]">{companyName}</div>
                  <div className="text-[9px] text-slate-600 mt-0.5">{projectName}</div>
                </div>
              </div>
              <div className="col-span-6 text-center">
                <h1 className="font-black text-base print:text-sm">
                  حواله درخواست و تحویل سوخت و روان‌کارها
                </h1>
              </div>
              <div className="col-span-3 text-[10px] space-y-0.5 pr-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold">شماره سند:</span>
                  <strong className="font-extrabold">{toPersianDigits(reqData.requestNumber)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold">تاریخ ثبت:</span>
                  <span className="font-semibold">{formatJalaliPersian(reqData.jalaliDate)}</span>
                </div>
                {reqData.deliveredJalaliDate && (
                  <div className="flex items-center justify-between">
                    <span className="font-bold">تاریخ تحویل:</span>
                    <span className="font-semibold">
                      {formatJalaliPersian(reqData.deliveredJalaliDate)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Meta Strip */}
            <div className="grid grid-cols-3 gap-2 text-[10.5px] print:text-[10px] border-b-2 border-black px-2.5 py-1.5 bg-slate-50/70">
              <div>
                <span className="font-bold">پیمانکار / تحویل‌گیرنده: </span>
                <strong className="font-extrabold">
                  {reqData.recipient.name} (
                  {RECIPIENT_TYPE_LABELS[reqData.recipient.type] || reqData.recipient.type})
                </strong>
              </div>
              <div>
                <span className="font-bold">کد دستگاه / پلاک: </span>
                <strong>{reqData.machineInfo || "—"}</strong>
              </div>
              <div>
                <span className="font-bold">راننده / گیرنده: </span>
                <strong>{reqData.driverOrReceiverName || "—"}</strong>
              </div>
            </div>

            {/* Table */}
            <div className="flex-1 flex flex-col">
              <table className="w-full table-fixed flex-1 text-[10.5px] print:text-[10px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b-2 border-black text-center font-bold">
                    <th className="border-l border-black py-1 px-1 w-[6%]">ردیف</th>
                    <th className="border-l border-black py-1 px-2 w-[30%]">شرح سوخت / روان‌کار</th>
                    <th className="border-l border-black py-1 px-1 w-[9%]">واحد</th>
                    <th className="border-l border-black py-1 px-1 w-[11%]">درخواستی</th>
                    <th className="border-l border-black py-1 px-1 w-[11%]">تاییدشده</th>
                    <th className="border-l border-black py-1 px-1 w-[11%]">تحویلی</th>
                    <th className="py-1 px-2 w-[22%]">توضیحات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((it, idx) => (
                    <tr key={it ? it.id : `empty-${idx}`} className="border-b border-black h-7 print:h-[6.5mm] text-center">
                      <td className="border-l border-black font-semibold">{toPersianDigits(idx + 1)}</td>
                      <td className="border-l border-black px-2 font-bold text-right break-words">
                        {it ? it.itemName : ""}
                      </td>
                      <td className="border-l border-black">{it ? it.unit : ""}</td>
                      <td className="border-l border-black">
                        {it ? formatNumberFa(it.requestedQty) : ""}
                      </td>
                      <td className="border-l border-black">
                        {it ? (it.approvedQty !== null ? formatNumberFa(it.approvedQty) : "—") : ""}
                      </td>
                      <td className="border-l border-black font-extrabold">
                        {it ? (it.deliveredQty !== null ? formatNumberFa(it.deliveredQty) : "—") : ""}
                      </td>
                      <td className="px-2 text-[9.5px] text-right break-words">
                        {it ? it.notes || "" : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Notes Strip */}
            {hasNotes ? (
              <div className="px-2.5 py-1 border-b-2 border-black bg-slate-50/80 text-[9.5px] leading-tight space-y-0.5">
                {reqData.notes?.trim() && (
                  <div>
                    <span className="font-extrabold">توضیحات درخواست‌کننده: </span>
                    <span className="whitespace-pre-wrap">{reqData.notes}</span>
                  </div>
                )}
                {reqData.supervisorNotes?.trim() && (
                  <div>
                    <span className="font-extrabold">یادداشت سرپرست کارگاه: </span>
                    <span className="whitespace-pre-wrap">{reqData.supervisorNotes}</span>
                  </div>
                )}
                {reqData.warehouseNotes?.trim() && (
                  <div>
                    <span className="font-extrabold">توضیحات انبار: </span>
                    <span className="whitespace-pre-wrap">{reqData.warehouseNotes}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-1 border-b-2 border-black" />
            )}

            {/* 4 Signature Boxes */}
            <div className="sig-block grid grid-cols-4 divide-x divide-x-reverse divide-black min-h-[96px] print:min-h-[26mm] text-center text-[10px]">
              <div className="p-1.5 flex flex-col justify-between items-center">
                <div className="font-bold">درخواست‌کننده</div>
                {reqData.requester.signatureDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={reqData.requester.signatureDataUrl}
                    alt="امضا"
                    className="h-10 print:h-9 mx-auto object-contain"
                  />
                ) : (
                  <div className="h-8" />
                )}
                <div className="font-bold text-[9.5px]">{reqData.requester.fullName}</div>
              </div>
              <div className="p-1.5 flex flex-col justify-between items-center">
                <div className="font-bold">سرپرست کارگاه</div>
                {!isRejected && reqData.approvedBy?.signatureDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={reqData.approvedBy.signatureDataUrl}
                    alt="امضا"
                    className="h-10 print:h-9 mx-auto object-contain"
                  />
                ) : (
                  <div className="h-8" />
                )}
                <div className="font-bold text-[9.5px]">
                  {!isRejected ? reqData.approvedBy?.fullName || "—" : "—"}
                </div>
              </div>
              <div className="p-1.5 flex flex-col justify-between items-center">
                <div className="font-bold">سرپرست انبار</div>
                {reqData.deliveredBy?.signatureDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={reqData.deliveredBy.signatureDataUrl}
                    alt="امضا"
                    className="h-10 print:h-9 mx-auto object-contain"
                  />
                ) : (
                  <div className="h-8" />
                )}
                <div className="font-bold text-[9.5px]">
                  {reqData.deliveredBy?.fullName || "—"}
                </div>
              </div>
              <div className="p-1.5 flex flex-col justify-between items-center">
                <div className="font-bold">تحویل‌گیرنده / راننده</div>
                {reqData.receiverSignatureDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={reqData.receiverSignatureDataUrl}
                    alt="امضا"
                    className="h-10 print:h-9 mx-auto object-contain"
                  />
                ) : (
                  <div className="h-8" />
                )}
                <div className="font-bold text-[9.5px]">
                  {reqData.driverOrReceiverName || reqData.recipient.name}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
