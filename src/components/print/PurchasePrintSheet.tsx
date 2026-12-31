"use client";

import React from "react";
import { QrCodeBox } from "@/components/QrCodeBox";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

export const ROWS_PER_PAGE = 9;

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
  customBuyerEnabled?: boolean;
  assignedBuyer?: { fullName: string } | null;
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

  const isCustomBuyer = Boolean(purchase.customBuyerEnabled && purchase.assignedBuyer?.fullName);

  const signatureBoxes = [
    { label: "درخواست کننده:", approval: latestValidApproval(approvals, "REQUESTER") },
    {
      label: isCustomBuyer ? "مسئول خرید (ارجاعی):" : "تنخواه گردان:",
      approval:
        latestValidApproval(approvals, "FINANCE") ||
        latestValidApproval(approvals, "PROCUREMENT"),
      fallbackSigner: isCustomBuyer ? purchase.assignedBuyer?.fullName : undefined,
    },
    { label: "سرپرست کارگاه:", approval: latestValidApproval(approvals, "SITE_SUPERVISOR") },
  ];

  const isRejected = purchase.status === "REJECTED";
  const allItems = purchase.items || [];
  const totalPages = Math.max(1, Math.ceil(allItems.length / ROWS_PER_PAGE));

  const pages = Array.from({ length: totalPages }, (_, pageIndex) => {
    const startIndex = pageIndex * ROWS_PER_PAGE;
    const slice = allItems.slice(startIndex, startIndex + ROWS_PER_PAGE);
    const paddedRows = Array.from({ length: ROWS_PER_PAGE }, (_, i) => slice[i] || null);
    return { pageIndex, startIndex, rows: paddedRows };
  });

  return (
    <div className="space-y-6 print:space-y-0">
      {pages.map(({ pageIndex, startIndex, rows }) => {
        const isLastPage = pageIndex === totalPages - 1;
        return (
          <div
            key={`${purchase.id}-p-${pageIndex + 1}`}
            style={{
              pageBreakAfter: isLastPage ? "auto" : "always",
              breakAfter: isLastPage ? "auto" : "page",
            }}
            className="print-sheet relative max-w-[794px] mx-auto bg-white p-4 print:p-0 shadow-xl border-2 border-black text-black print:w-[194mm] print:max-w-full print:h-[130mm] print:overflow-hidden box-border"
          >
            <div className="relative border-2 border-black print:h-full flex flex-col justify-between box-border">
              {isRejected && (
                <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-base py-1 tracking-wide">
                  رد شده / باطل
                </div>
              )}

              {/* Header (repeated on every page) */}
              <div className="grid grid-cols-12 border-b border-black py-1.5 px-2.5 items-center">
                <div className="col-span-3 flex items-center justify-around gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={settings?.logoUrl || "/images/company-logo.svg"}
                    alt={settings?.companyName || "شرکت نمونه صنعتی"}
                    className="h-14 print:h-11 w-auto object-contain"
                  />
                  <QrCodeBox
                    path={`/purchases/${purchase.id}`}
                    baseUrl={settings?.publicBaseUrl}
                    size={44}
                    label="استعلام خرید"
                  />
                </div>

                <div className="col-span-6 text-center">
                  <h1 className="text-lg print:text-base font-extrabold">درخواست خرید</h1>
                  <h2 className="text-sm print:text-xs font-bold mt-0.5">
                    {settings?.projectName || "پروژه اجرایی نمونه"}
                  </h2>
                </div>

                <div className="col-span-3 text-[11px] print:text-[9.5px] space-y-0.5 pr-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">کد سند:</span>
                    <span dir="ltr" className="font-bold">
                      {purchase.documentCode || settings?.purchaseFormCode || "FM 225-041"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold">شماره خرید:</span>
                    <span className="font-extrabold">
                      {toPersianDigits(purchase.purchaseNumber)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold">تاریخ :</span>
                    <span className="font-semibold">
                      {formatJalaliPersian(purchase.jalaliDate)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-300 pt-0.5">
                    <span className="font-bold">صفحه:</span>
                    <span className="font-extrabold">
                      برگ {toPersianDigits(pageIndex + 1)} از {toPersianDigits(totalPages)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Subheader (repeated on every page) */}
              <div className="border-b-2 border-black px-3 py-1 text-[11px] print:text-[10px] flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="font-bold">واحد درخواست کننده: </span>
                  <span className="font-semibold">{purchase.department.name}</span>
                </div>
                {isCustomBuyer && (
                  <div className="text-[10px] text-slate-900">
                    <span className="font-bold">مسئول خرید: </span>
                    <strong className="font-extrabold">{purchase.assignedBuyer?.fullName}</strong>
                  </div>
                )}
                <div className="text-[10px] text-slate-700">
                  مربوط به درخواست انبار شماره:{" "}
                  <strong>{toPersianDigits(purchase.sourceRequestNumbers || "—")}</strong>
                </div>
              </div>

              {/* Items Table (always exactly ROWS_PER_PAGE = 9 rows) */}
              <div className="flex-1 flex flex-col">
                <table className="w-full table-fixed flex-1 border-collapse text-[11px] print:text-[10px]">
                  <thead>
                    <tr className="border-b-2 border-black bg-slate-50 text-center font-bold">
                      <th className="border-l border-black py-1 px-1 w-[6%]">ردیف</th>
                      <th className="border-l border-black py-1 px-2 w-[42%]">شرح کالا</th>
                      <th className="border-l border-black py-1 px-1 w-[11%]">مقدار</th>
                      <th className="border-l border-black py-1 px-1 w-[11%]">واحد</th>
                      <th className="py-1 px-2 w-[30%]">توضیحات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((item, idx) => (
                      <tr key={idx} className="border-b border-black h-7 print:h-[5.5mm]">
                        <td className="border-l border-black text-center font-semibold">
                          {toPersianDigits(startIndex + idx + 1)}
                        </td>
                        <td className="border-l border-black px-2 font-medium break-words">
                          {item ? item.description : ""}
                        </td>
                        <td className="border-l border-black text-center font-bold">
                          {item ? formatNumberFa(item.requiredQty) : ""}
                        </td>
                        <td className="border-l border-black text-center">
                          {item ? item.unit : ""}
                        </td>
                        <td className="px-2 text-[9.5px] leading-tight break-words">
                          {item ? item.notes || "" : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Continuation / Total / Notes Strip */}
              {!isLastPage ? (
                <div className="px-3 py-1 border-b-2 border-black bg-slate-50/90 text-[10px] font-extrabold text-slate-800 flex items-center justify-between">
                  <span>
                    ادامه در برگ بعد... (برگ {toPersianDigits(pageIndex + 2)} از{" "}
                    {toPersianDigits(totalPages)})
                  </span>
                  <span className="text-[9.5px] font-bold text-slate-600">
                    جمع اقلام این برگ: {toPersianDigits(ROWS_PER_PAGE)} قلم
                  </span>
                </div>
              ) : hasNoteBar || totalPages > 1 ? (
                <div
                  className={`px-2.5 py-1 border-b-2 border-black text-[9.5px] leading-tight space-y-0.5 ${
                    isRejected ? "bg-red-50/70" : "bg-slate-50/80"
                  }`}
                >
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between font-extrabold text-slate-900">
                      <span>جمع کل اقلام سند خرید: {toPersianDigits(allItems.length)} قلم</span>
                      <span className="text-[9px] text-slate-600">
                        پایان لیست (برگ {toPersianDigits(totalPages)} از{" "}
                        {toPersianDigits(totalPages)})
                      </span>
                    </div>
                  )}
                  {supervisorNote && (
                    <div className={isRejected ? "text-red-800" : "text-slate-900"}>
                      <span className="font-extrabold">
                        {isRejected
                          ? "علت رد / یادداشت سرپرست کارگاه: "
                          : "یادداشت سرپرست کارگاه: "}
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

              {/* Signature Boxes (repeated cleanly at bottom of every page) */}
              <div className="sig-block grid grid-cols-3 divide-x divide-x-reverse divide-black min-h-[92px] print:min-h-[24mm]">
                {signatureBoxes.map((box) => (
                  <div
                    key={box.label}
                    className="p-1.5 flex flex-col justify-between text-[11px] print:text-[10px]"
                  >
                    <div className="font-bold text-center">{box.label}</div>
                    {box.approval ? (
                      <div className="my-0.5 flex flex-col items-center text-center">
                        {box.approval.signatureDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={box.approval.signatureDataUrl}
                            alt={box.approval.signerName}
                            className="h-10 print:h-9 max-w-[130px] object-contain"
                          />
                        ) : (
                          <div className="px-2 py-0.5 border border-purple-900 rounded text-[9px] font-bold text-purple-950">
                            تایید سیستمی ({box.approval.verificationCode || "—"})
                          </div>
                        )}
                        <div className="font-bold text-[10px] mt-0.5">
                          {box.approval.signerName}
                        </div>
                        <div className="text-[9px] text-slate-600">
                          {formatJalaliPersian(box.approval.jalaliDateTime)}
                        </div>
                      </div>
                    ) : "fallbackSigner" in box && box.fallbackSigner ? (
                      <div className="my-0.5 flex flex-col items-center justify-end flex-1 text-center">
                        <div className="font-bold text-[10px] mt-0.5">{box.fallbackSigner}</div>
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
      })}
    </div>
  );
}
