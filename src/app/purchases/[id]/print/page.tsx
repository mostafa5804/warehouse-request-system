"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { SmartBackButton } from "@/components/SmartBackButton";
import {
  PurchasePrintSheet,
  ROWS_PER_PAGE,
  type PurchasePrintDoc,
  type PurchasePrintSettings,
} from "@/components/print/PurchasePrintSheet";
import { toPersianDigits } from "@/lib/jalali";

interface PrintPurchaseData {
  purchase: PurchasePrintDoc;
  settings: PurchasePrintSettings | null;
}

export default function PrintPurchaseRequestPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<PrintPurchaseData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/purchases/${id}`)
      .then(async (res) => {
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(e.error || "خطا در دریافت سند خرید");
        }
        return res.json();
      })
      .then((d) => setData(d))
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <div dir="rtl" className="p-8 text-center space-y-3">
        <div className="text-red-700 font-bold text-sm">{error}</div>
        <Link href="/purchases" className="text-purple-700 font-bold underline text-xs">
          بازگشت به فرم‌های خرید
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 text-center text-slate-500 text-sm">
        در حال آماده‌سازی نسخه چاپی فرم درخواست خرید...
      </div>
    );
  }

  const { purchase, settings } = data;
  const totalPages = Math.max(1, Math.ceil((purchase.items?.length || 0) / ROWS_PER_PAGE));

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-slate-200 py-6 px-4 print:bg-white print:p-0"
    >
      <style>{`@media print { @page { size: A5 landscape; margin: 8mm; } html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } thead { display: table-header-group; } tr, .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>

      {/* Print Controls */}
      <div className="no-print max-w-[794px] mx-auto mb-4 flex items-center justify-between bg-white p-3 rounded-xl shadow border border-slate-200">
        <SmartBackButton
          fallbackHref={`/purchases/${purchase.id}`}
          label="بازگشت"
          variant="inline"
        />
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          چاپ / ذخیره PDF ({toPersianDigits(totalPages)} برگ — قطع افقی A5)
        </button>
      </div>

      <PurchasePrintSheet purchase={purchase} settings={settings} />
    </div>
  );
}
