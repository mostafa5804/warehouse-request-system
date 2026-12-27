"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Printer } from "lucide-react";
import {
  RequestPrintSheet,
  type RequestPrintDoc,
  type RequestPrintSettings,
} from "@/components/print/RequestPrintSheet";

interface PrintRequestData {
  request: RequestPrintDoc;
  settings: RequestPrintSettings | null;
}

export default function PrintMaterialRequestPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<PrintRequestData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/requests/${id}`)
      .then(async (res) => {
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(e.error || "خطا در دریافت سند");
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
        <Link href="/requests" className="text-sky-700 font-bold underline text-xs">
          بازگشت به لیست درخواست‌ها
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 text-center text-slate-500 text-sm">
        در حال آماده‌سازی نسخه چاپی فرم FM 225-040...
      </div>
    );
  }

  const { request, settings } = data;

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-slate-200 py-6 px-4 print:bg-white print:p-0"
    >
      <style>{`@media print { @page { size: A5 landscape; margin: 4mm; } thead { display: table-header-group; } tr, .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>

      {/* Print Controls (Hidden in Print) */}
      <div className="no-print max-w-[794px] mx-auto mb-4 flex items-center justify-between bg-white p-3 rounded-xl shadow border border-slate-200">
        <Link
          href={`/requests/${request.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-sky-700"
        >
          <ArrowRight className="w-4 h-4" />
          بازگشت به صفحه درخواست
        </Link>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold shadow cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          چاپ / ذخیره PDF (قطع افقی A5)
        </button>
      </div>

      <RequestPrintSheet request={request} settings={settings} />
    </div>
  );
}
