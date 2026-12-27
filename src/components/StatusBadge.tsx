import React from "react";
import {
  PURCHASE_STATUS_COLORS,
  PURCHASE_STATUS_LABELS,
  REQUEST_STATUS_COLORS,
  REQUEST_STATUS_LABELS,
} from "@/lib/constants";

export function RequestStatusBadge({ status }: { status: string }) {
  const cls =
    REQUEST_STATUS_COLORS[status] || "bg-slate-100 text-slate-700 border-slate-200";
  const label = REQUEST_STATUS_LABELS[status] || status;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
}

export function PurchaseStatusBadge({ status }: { status: string }) {
  const cls =
    PURCHASE_STATUS_COLORS[status] || "bg-slate-100 text-slate-700 border-slate-200";
  const label = PURCHASE_STATUS_LABELS[status] || status;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
}
