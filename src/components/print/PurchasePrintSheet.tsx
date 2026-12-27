"use client";

import React from "react";
import { QrCodeBox } from "@/components/QrCodeBox";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

export interface PurchasePrintApproval {
  role: string;
  signerName: string;
  action?: string;
  comment?: string | null;
  signatureDataUrl: string | null;
  verificationCode?: string | null;
  jalaliDateTime: string;
}

export interface PurchasePrintDoc {
  id: string;
  purchaseNumber: string;
  documentCode?: string | null;
  jalaliDate: string;
  status?: string;
  notes?: string | null;
  rejectionReason?: string | null;
  department: { name: string };
  sourceRequestNumbers?: string | null;
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    unit: string;
    requiredQty: number;
    notes: string | null;
  }>;
  approvals: PurchasePrintApproval[];
}

export interface PurchasePrintSettings {
  companyName?: string;
  projectName?: string;
  purchaseFormCode?: string;
  logoUrl?: string;
  publicBaseUrl?: string | null;
}

/** Latest approval record for a role, ignoring REJECTED records. */
function latestValidApproval(
  approvals: PurchasePrintApproval[],
  role: string
): PurchasePrintApproval | undefined {
  for (let i = approvals.length - 1; i >= 0; i--) {
    const a = approvals[i];
    if (a.role === role && a.action !== "REJECTED") return a;
  }
  return undefined;
}

export function PurchasePrintSheet({
  purchase,
  settings,
}: {
  purchase: PurchasePrintDoc;
  settings: PurchasePrintSettings | null;
}) {
  const approvals = purchase.approvals || [];

  const latestSiteSupervisorRecord = [...approvals]
    .reverse()
    .find((a) => a.role === "SITE_SUPERVISOR" && a.comment?.trim());
  const supervisorNote =
    (purchase.status === "REJECTED" && purchase.rejectionReason?.trim()) ||
    latestSiteSupervisorRecord?.comment?.trim() ||
    null;
  const generalNote =
    purchase.notes?.trim() && purchase.notes.trim() !== supervisorNote
      ? purchase.notes.trim()
      : null;
  const hasNoteBar = Boolean(supervisorNote || generalNote);

  const minRows = Math.max(hasNoteBar ? 9 : 10, purchase.items.length);
  const rows = Array.from({ length: minRows }, (_, i) => purchase.items[i] || null);

  const signatureBoxes = [
    { label: "درخواست کننده:", approval: latestValidApproval(approvals, "REQUESTER") },
    {
      label: "تنخواه گردان:",
      approval:
        latestValidApproval(approvals, "FINANCE") ||
        latestValidApproval(approvals, "PROCUREMENT"),
    },
    { label: "سرپرست کارگاه:", approval: latestValidApproval(approvals, "SITE_SUPERVISOR") },
  ];

  const isRejected = purchase.status === "REJECTED";

  return (
    <div className="print-sheet relative max-w-[794px] mx-auto bg-white p-4 print:p-0 shadow-xl border-2 border-black text-black print:h-[139mm] print:overflow-hidden">
      <div className="relative border-2 border-black print:h-full flex flex-col justify-between">
        {isRejected && (
          <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-base py-1 tracking-wide">
            رد شده / باطل
          </div>
        )}

        {/* Header */}
        <div className="grid grid-cols-12 border-b border-black py-1.5 px-2.5 items-center">
          <div className="col-span-3 flex items-center justify-around gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={settings?.logoUrl || "/images/company-logo.svg"}
              alt={settings?.companyName || "شرکت نمونه"}
              className="h-14 print:h-12 w-auto object-contain"
            />
            <QrCodeBox
              path={`/purchases/${purchase.id}`}
              baseUrl={settings?.publicBaseUrl}
              size={46}
              label="استعلام خرید"
            />
          </div>

          <div className="col-span-6 text-center">
            <h1 className="text-lg print:text-base font-extrabold">درخواست خرید</h1>
            <h2 className="text-sm print:text-xs font-bold mt-1">
              {settings?.projectName || "پروژه نمونه کارگاهی"}
            </h2>
          </div>

          <div className="col-span-3 text-[11px] print:text-[10px] space-y-1 pr-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold">کد سند:</span>
              <span dir="ltr" className="font-bold">
                {purchase.documentCode || settings?.purchaseFormCode || "FM 225-041"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold">شماره خرید:</span>
              <span className="font-extrabold">{toPersianDigits(purchase.purchaseNumber)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold">تاریخ :</span>
              <span className="font-semibold">{formatJalaliPersian(purchase.jalaliDate)}</span>
            </div>
          </div>
        </div>

        {/* Subheader */}
        <div className="border-b-2 border-black px-3 py-1 text-[11px] print:text-[10px] flex items-center justify-between">
          <div>
            <span className="font-bold">واحد درخواست کننده: </span>
            <span className="font-semibold">{purchase.department.name}</span>
          </div>
          <div className="text-[10px] text-slate-700">
            مربوط به درخواست انبار شماره:{" "}
            <strong>{toPersianDigits(purchase.sourceRequestNumbers || "—")}</strong>
          </div>
        </div>

        {/* Items Table */}
        <div className="flex-1 flex flex-col">
        <table className="w-full table-fixed flex-1 border-collapse text-[11px] print:text-[10px]">
          <thead>
            <tr className="border-b-2 border-black bg-slate-50 text-center font-bold">
              <th className="border-l border-black py-1.5 px-1 w-[6%]">ردیف</th>
              <th className="border-l border-black py-1.5 px-2 w-[42%]">شرح کالا</th>
              <th className="border-l border-black py-1.5 px-1 w-[11%]">مقدار</th>
              <th className="border-l border-black py-1.5 px-1 w-[11%]">واحد</th>
              <th className="py-1.5 px-2 w-[30%]">توضیحات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item, idx) => (
              <tr key={idx} className="border-b border-black h-7 print:h-[6.6mm]">
                <td className="border-l border-black text-center font-semibold">
                  {toPersianDigits(idx + 1)}
                </td>
                <td className="border-l border-black px-2 font-medium break-words">
                  {item ? item.description : ""}
                </td>
                <td className="border-l border-black text-center font-bold">
                  {item ? formatNumberFa(item.requiredQty) : ""}
                </td>
                <td className="border-l border-black text-center">{item ? item.unit : ""}</td>
                <td className="px-2 text-[9.5px] leading-tight break-words">{item ? item.notes || "" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        {/* Notes / Supervisor Comment Strip */}
        {hasNoteBar ? (
          <div
            className={`px-2.5 py-1 border-b-2 border-black text-[9.5px] leading-tight space-y-0.5 ${
              isRejected ? "bg-red-50/70" : "bg-slate-50/80"
            }`}
          >
            {supervisorNote && (
              <div className={isRejected ? "text-red-800" : "text-slate-900"}>
                <span className="font-extrabold">
                  {isRejected ? "علت رد / یادداشت سرپرست کارگاه: " : "یادداشت سرپرست کارگاه: "}
                </span>
                <span className="font-semibold">{supervisorNote}</span>
              </div>
            )}
            {generalNote && (
              <div className="text-slate-800">
                <span className="font-extrabold">توضیحات خرید: </span>
                <span>{generalNote}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="h-1.5 border-b-2 border-black" />
        )}

        {/* Signature Boxes */}
        <div className="sig-block grid grid-cols-3 divide-x divide-x-reverse divide-black min-h-[104px] print:min-h-[27mm]">
          {signatureBoxes.map((box) => (
            <div key={box.label} className="p-2 flex flex-col justify-between text-[11px] print:text-[10px]">
              <div className="font-bold text-center">{box.label}</div>
              {box.approval ? (
                <div className="my-1 flex flex-col items-center text-center">
                  {box.approval.signatureDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={box.approval.signatureDataUrl}
                      alt={box.approval.signerName}
                      className="h-11 print:h-10 max-w-[130px] object-contain"
                    />
                  ) : (
                    <div className="px-2 py-0.5 border border-purple-900 rounded text-[9px] font-bold text-purple-950">
                      تایید سیستمی ({box.approval.verificationCode || "—"})
                    </div>
                  )}
                  <div className="font-bold text-[10px] mt-0.5">{box.approval.signerName}</div>
                  <div className="text-[9px] text-slate-600">
                    {formatJalaliPersian(box.approval.jalaliDateTime)}
                  </div>
                </div>
              ) : (
                <div className="flex-1" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
