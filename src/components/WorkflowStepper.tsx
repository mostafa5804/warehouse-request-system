"use client";

import React from "react";
import { Check, X } from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";

const STEPS = [
  { key: "SUBMIT", label: "ثبت درخواست" },
  { key: "APPROVE", label: "تایید سرپرستی / کارگاه" },
  { key: "WAREHOUSE", label: "بررسی موجودی انبار" },
  { key: "PROCURE", label: "تامین / خرید کسری" },
  { key: "COMPLETE", label: "تحویل نهایی و مختومه" },
];

function getStepIndex(status: string, hasPurchase: boolean): number {
  if (status === "REJECTED") return 1;
  if (
    status === "PENDING_UNIT_SUPERVISOR" ||
    status === "PENDING_SUPPORT_SUPERVISOR" ||
    status === "PENDING_SITE_SUPERVISOR"
  ) {
    return 1;
  }
  if (status === "PENDING_WAREHOUSE_REVIEW") return 2;
  if (status === "WAITING_FOR_PURCHASE" || status === "PARTIAL_STOCK_AND_PURCHASE") {
    return 3;
  }
  if (status === "READY_FOR_DELIVERY" || status === "PARTIALLY_DELIVERED") {
    return hasPurchase ? 3 : 4;
  }
  if (status === "COMPLETED") return 5;
  return 1;
}

export function WorkflowStepper({
  status,
  hasPurchase,
}: {
  status: string;
  hasPurchase: boolean;
}) {
  const activeIdx = getStepIndex(status, hasPurchase);
  const isRejected = status === "REJECTED";

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 overflow-x-auto">
      <div className="flex items-center justify-between min-w-[540px] gap-2">
        {STEPS.map((step, idx) => {
          const isDone = !isRejected && idx < activeIdx;
          const isCurrent = idx === activeIdx;
          const isError = isRejected && idx === 1;

          return (
            <React.Fragment key={step.key}>
              <div className="flex items-center gap-2.5 shrink-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-extrabold transition ${
                    isError
                      ? "bg-red-600 text-white shadow"
                      : isDone
                      ? "bg-emerald-600 text-white shadow-sm"
                      : isCurrent
                      ? "bg-gradient-to-br from-sky-600 to-sky-800 text-white ring-4 ring-sky-100 shadow"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {isError ? (
                    <X className="w-4 h-4" />
                  ) : isDone ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    toPersianDigits(idx + 1)
                  )}
                </div>
                <div className="text-xs">
                  <div
                    className={`font-bold ${
                      isError
                        ? "text-red-700"
                        : isDone
                        ? "text-emerald-800"
                        : isCurrent
                        ? "text-sky-900"
                        : "text-slate-400"
                    }`}
                  >
                    {step.label}
                  </div>
                </div>
              </div>
              {idx < STEPS.length - 1 && (
                <div
                  className={`flex-1 h-1 rounded-full ${
                    !isRejected && idx < activeIdx ? "bg-emerald-500" : "bg-slate-200"
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
