"use client";

import React from "react";
import { QrCodeBox } from "@/components/QrCodeBox";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

export interface RequestPrintApproval {
  role: string;
  signerName: string;
  action?: string;
  comment?: string | null;
  signatureDataUrl: string | null;
  verificationCode?: string | null;
  jalaliDateTime: string;
}

export interface RequestPrintDoc {
  id: string;
  requestNumber: string;
  documentCode?: string | null;
  jalaliDate: string;
  status?: string;
  notes?: string | null;
  rejectionReason?: string | null;
  receiverName: string | null;
  department: { name: string };
  requester: { fullName: string };
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    unit: string;
    requestedQty: number;
    approvedQty: number | null;
    notes: string | null;
  }>;
  approvals: RequestPrintApproval[];
}

export interface RequestPrintSettings {
  companyName?: string;
  projectName?: string;
  warehouseFormCode?: string;
  logoUrl?: string;
  publicBaseUrl?: string | null;
}

/** Latest approval record for a role, ignoring REJECTED records. */
function latestValidApproval(
  approvals: RequestPrintApproval[],
  role: string
): RequestPrintApproval | undefined {
  for (let i = approvals.length - 1; i >= 0; i--) {
    const a = approvals[i];
    if (a.role === role && a.action !== "REJECTED") return a;
  }
  return undefined;
}

export function RequestPrintSheet({
  request,
  settings,
}: {
  request: RequestPrintDoc;
  settings: RequestPrintSettings | null;
}) {
  const approvals = request.approvals || [];

  const latestSiteSupervisorRecord = [...approvals]
    .reverse()
    .find((a) => a.role === "SITE_SUPERVISOR" && a.comment?.trim());
  const supervisorNote =
    (request.status === "REJECTED" && request.rejectionReason?.trim()) ||
    latestSiteSupervisorRecord?.comment?.trim() ||
    null;
  const requesterNote = request.notes?.trim() || null;
  const hasNoteBar = Boolean(supervisorNote || requesterNote);

  const minRows = Math.max(hasNoteBar ? 9 : 10, request.items.length);
  const rows = Array.from({ length: minRows }, (_, i) => request.items[i] || null);

  const support = latestValidApproval(approvals, "SUPPORT_SUPERVISOR");
  const warehouse = latestValidApproval(approvals, "WAREHOUSE_SUPERVISOR");

  const thirdBox = support
    ? { label: "سرپرست پشتیبانی:", approval: support }
    : warehouse
      ? { label: "سرپرست انبار:", approval: warehouse }
      : { label: "سرپرست پشتیبانی:", approval: undefined };

  const signatureBoxes: Array<{ label: string; approval: RequestPrintApproval | undefined }> = [
    { label: "درخواست کننده:", approval: latestValidApproval(approvals, "REQUESTER") },
    { label: "سرپرست واحد:", approval: latestValidApproval(approvals, "UNIT_SUPERVISOR") },
    thirdBox,
    { label: "سرپرست کارگاه:", approval: latestValidApproval(approvals, "SITE_SUPERVISOR") },
  ];

  const isRejected = request.status === "REJECTED";

  return (
    <div className="print-sheet relative max-w-[794px] mx-auto bg-white p-4 print:p-0 shadow-xl border-2 border-black text-black print:w-[194mm] print:max-w-full print:h-[130mm] print:overflow-hidden box-border">
      <div className="relative border-2 border-black print:h-full flex flex-col justify-between box-border">
        {isRejected && (
          <div className="border-b-2 border-red-700 bg-red-50 text-red-700 text-center font-black text-base py-1 tracking-wide">
            رد شده / باطل
          </div>
        )}

        {/* Header Grid */}
        <div className="grid grid-cols-12 border-b-2 border-black">
          <div className="col-span-3 border-l border-black p-1.5 flex items-center justify-around gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={settings?.logoUrl || "/images/company-logo.svg"}
              alt={settings?.companyName || "شرکت نمونه صنعتی"}
              className="h-14 print:h-12 w-auto object-contain"
            />
            <QrCodeBox
              path={`/requests/${request.id}`}
              baseUrl={settings?.publicBaseUrl}
              size={46}
              label="استعلام آنلاین"
            />
          </div>

          <div className="col-span-5 border-l border-black p-2 flex flex-col items-center justify-center text-center">
            <h1 className="text-lg print:text-base font-extrabold tracking-tight">درخواست کالا از انبار</h1>
            <h2 className="text-sm print:text-xs font-bold mt-1">
              {settings?.projectName || "پروژه اجرایی نمونه"}
            </h2>
          </div>

          <div className="col-span-4 text-[11px] print:text-[10px] divide-y divide-black">
            <div className="grid grid-cols-12">
              <div className="col-span-5 p-1 font-bold border-l border-black bg-slate-50">
                کد سند
              </div>
              <div className="col-span-7 p-1 text-center font-bold" dir="ltr">
                {request.documentCode || settings?.warehouseFormCode || "FM 225-040"}
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-5 p-1 font-bold border-l border-black bg-slate-50">
                تاریخ درخواست:
              </div>
              <div className="col-span-7 p-1 text-center font-semibold">
                {formatJalaliPersian(request.jalaliDate)}
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-5 p-1 font-bold border-l border-black bg-slate-50">
                واحد درخواست کننده:
              </div>
              <div className="col-span-7 p-1 text-center font-semibold">
                {request.department.name}
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-5 p-1 font-bold border-l border-black bg-slate-50">
                تحویل گیرنده:
              </div>
              <div className="col-span-7 p-1 text-center font-semibold">
                {request.receiverName || request.requester.fullName}
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-5 p-1 font-bold border-l border-black bg-slate-50">
                شماره درخواست:
              </div>
              <div className="col-span-7 p-1 text-center font-extrabold">
                {toPersianDigits(request.requestNumber)}
              </div>
            </div>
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
            {rows.map((item, idx) => {
              const qty = item
                ? item.approvedQty !== null
                  ? item.approvedQty
                  : item.requestedQty
                : null;
              const adjustedNote =
                item && item.approvedQty !== null && item.approvedQty !== item.requestedQty
                  ? ` (درخواستی اولیه: ${formatNumberFa(item.requestedQty)})`
                  : "";

              return (
                <tr key={idx} className="border-b border-black h-7 print:h-[5.6mm]">
                  <td className="border-l border-black text-center font-semibold">
                    {toPersianDigits(idx + 1)}
                  </td>
                  <td className="border-l border-black px-2 font-medium break-words">
                    {item ? item.description : ""}
                  </td>
                  <td className="border-l border-black text-center font-bold">
                    {qty !== null ? formatNumberFa(qty) : ""}
                  </td>
                  <td className="border-l border-black text-center">{item ? item.unit : ""}</td>
                  <td className="px-2 text-[9.5px] leading-tight break-words">
                    {item ? `${item.notes || ""}${adjustedNote}` : ""}
                  </td>
                </tr>
              );
            })}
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
            {requesterNote && (
              <div className="text-slate-800">
                <span className="font-extrabold">توضیحات درخواست: </span>
                <span>{requesterNote}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="h-1.5 border-b-2 border-black" />
        )}

        {/* 4 Signature Boxes (always rendered, enlarged for A5 full-page balance) */}
        <div className="sig-block grid grid-cols-4 divide-x divide-x-reverse divide-black min-h-[104px] print:min-h-[25mm]">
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
                      className="h-11 print:h-10 max-w-[120px] object-contain"
                    />
                  ) : (
                    <div className="px-2 py-0.5 border border-sky-800 rounded text-[9px] font-bold text-sky-900">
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
