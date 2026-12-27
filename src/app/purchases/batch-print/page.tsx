"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Printer } from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";
import {
  PurchasePrintSheet,
  type PurchasePrintDoc,
  type PurchasePrintSettings,
} from "@/components/print/PurchasePrintSheet";

export default function BatchPrintPurchasesPage() {
  const [docs, setDocs] = useState<PurchasePrintDoc[]>([]);
  const [settings, setSettings] = useState<PurchasePrintSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [failedIds, setFailedIds] = useState<string[]>([]);

  useEffect(() => {
    const idsParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("ids") || ""
        : "";
    const ids = Array.from(
      new Set(
        idsParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

    if (ids.length === 0) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    (async () => {
      const valid: PurchasePrintDoc[] = [];
      const failed: string[] = [];
      let loadedSettings: PurchasePrintSettings | null = null;

      // Fetch in small chunks to avoid flooding the server.
      const CHUNK = 5;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        const results = await Promise.all(
          chunk.map(async (id) => {
            try {
              const r = await fetch(`/api/purchases/${encodeURIComponent(id)}`);
              if (!r.ok) return { id, body: null };
              return { id, body: await r.json() };
            } catch {
              return { id, body: null };
            }
          })
        );
        for (const { id, body } of results) {
          if (body?.purchase) {
            valid.push(body.purchase);
            if (body.settings && !loadedSettings) loadedSettings = body.settings;
          } else {
            failed.push(id);
          }
        }
      }

      if (cancelled) return;
      setSettings(loadedSettings);
      setDocs(valid);
      setFailedIds(failed);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        در حال آماده‌سازی چاپ گروهی برگه‌های خرید...
      </div>
    );
  }

  if (docs.length === 0) {
    return (
      <div dir="rtl" className="p-10 text-center space-y-3 text-sm text-slate-600">
        <div>
          {failedIds.length > 0
            ? "هیچ‌یک از برگه‌های انتخاب‌شده قابل دریافت نبود (عدم دسترسی یا حذف شده)."
            : "هیچ برگه خریدی برای چاپ گروهی انتخاب نشده است."}
        </div>
        <Link href="/purchases" className="text-purple-700 font-bold underline">
          بازگشت به لیست فرم‌های خرید
        </Link>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-200 py-6 px-4 print:bg-white print:p-0">
      <style>{`@media print { @page { size: A5 landscape; margin: 4mm; } .batch-page { page-break-after: always; break-after: page; } .batch-page:last-child { page-break-after: auto; break-after: auto; } thead { display: table-header-group; } tr, .sig-block { break-inside: avoid; page-break-inside: avoid; } }`}</style>

      <div className="no-print max-w-[794px] mx-auto mb-4 flex items-center justify-between bg-white p-3 rounded-xl shadow border border-slate-200">
        <Link
          href="/purchases"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-purple-700"
        >
          <ArrowRight className="w-4 h-4" />
          بازگشت به فرم‌های خرید
        </Link>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          چاپ گروهی ({toPersianDigits(docs.length)} برگه خرید — قطع افقی A5)
        </button>
      </div>

      {failedIds.length > 0 && (
        <div className="no-print max-w-[794px] mx-auto mb-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            {toPersianDigits(failedIds.length)} برگه به دلیل عدم دسترسی یا خطا در دریافت، چاپ نمی‌شود
            (شناسه: <span dir="ltr">{failedIds.join(", ")}</span>)
          </div>
        </div>
      )}

      <div className="space-y-8 print:space-y-0">
        {docs.map((purchase) => (
          <div key={purchase.id} className="batch-page">
            <PurchasePrintSheet purchase={purchase} settings={settings} />
          </div>
        ))}
      </div>
    </div>
  );
}
