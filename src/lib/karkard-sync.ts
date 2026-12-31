import { toEnglishDigits, toJalaliDate } from "@/lib/jalali";

export interface KarkardWorkerOption {
  workerCode: string;
  fullName: string;
  unitName: string;
  jobTitle: string;
  nationalId?: string;
  iban?: string;
  bankName?: string;
  accountNo?: string;
  currentMonthAdvanceCount: number;
}

export interface KarkardAdvanceSyncPayload {
  externalRef: string;
  workerCode: string;
  amount: number;
  jalaliYearMonth: string;
  paidAt?: string;
  note?: string;
  action: "upsert" | "void";
}

export interface KarkardAdvanceSyncResult {
  ok: boolean;
  status?: "ACTIVE" | "VOIDED";
  targetMonth?: string;
  originalMonth?: string;
  deferredToNextMonth?: boolean;
  error?: string;
}

function getSyncConfig() {
  const baseUrl = (
    process.env.KARKARD_INTERNAL_URL || "http://127.0.0.1:3010"
  ).replace(/\/+$/, "");
  const apiKey = (process.env.INTERNAL_SYNC_KEY || "").trim();
  return { baseUrl, apiKey };
}

export function jalaliDateToYearMonth(jalaliDate?: string | null): string {
  const clean = toEnglishDigits((jalaliDate || toJalaliDate()).trim());
  const m = /^(\d{4})[/-](\d{1,2})/.exec(clean);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, "0")}`;
  }
  const today = toEnglishDigits(toJalaliDate());
  const tm = /^(\d{4})[/-](\d{1,2})/.exec(today);
  if (tm) return `${tm[1]}-${tm[2].padStart(2, "0")}`;
  return "1405-10";
}

export async function searchKarkardWorkers(
  q: string
): Promise<{ ok: boolean; workers: KarkardWorkerOption[]; currentMonthKey?: string; error?: string }> {
  const { baseUrl, apiKey } = getSyncConfig();
  if (!apiKey) {
    return {
      ok: false,
      workers: [],
      error: "کلید ارتباط داخلی با سامانه کارکرد تنظیم نشده است.",
    };
  }

  try {
    const url = `${baseUrl}/api/internal/workers?q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "X-Internal-Key": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        workers: [],
        error: data.error || `خطای سامانه کارکرد (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      workers: Array.isArray(data.workers) ? data.workers : [],
      currentMonthKey: data.currentMonthKey,
    };
  } catch (err) {
    return {
      ok: false,
      workers: [],
      error:
        err instanceof Error
          ? `عدم دسترسی به سامانه کارکرد: ${err.message}`
          : "عدم دسترسی به سامانه کارکرد",
    };
  }
}

export async function syncAdvanceToKarkard(
  payload: KarkardAdvanceSyncPayload
): Promise<KarkardAdvanceSyncResult> {
  const { baseUrl, apiKey } = getSyncConfig();
  if (!apiKey) {
    return {
      ok: false,
      error: "کلید ارتباط داخلی با سامانه کارکرد تنظیم نشده است.",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/api/internal/advances`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Key": apiKey,
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || `خطای همگام‌سازی با کارکرد (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      status: data.status,
      targetMonth: data.targetMonth,
      originalMonth: data.originalMonth,
      deferredToNextMonth: Boolean(data.deferredToNextMonth),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `خطای اتصال به سامانه کارکرد: ${err.message}`
          : "خطای اتصال به سامانه کارکرد",
    };
  }
}
