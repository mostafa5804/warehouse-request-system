import { toEnglishDigits } from "./jalali";

/**
 * نقشه کد ۳ رقمی بانک‌های عضو شتاب در شماره شبا (ارقام ۵ تا ۷ پس از IR، بدون صفر ابتدایی)
 * برگرفته از سامانه صحت‌سنج هویتی و بانکی ایران
 */
export const IRAN_BANK_SHABA_MAP: Record<string, string> = {
  "10": "مرکزی ایران",
  "11": "صنعت و معدن",
  "12": "ملت",
  "13": "رفاه کارگران",
  "14": "مسکن",
  "15": "سپه",
  "16": "کشاورزی",
  "17": "ملی ایران",
  "18": "تجارت",
  "19": "صادرات ایران",
  "20": "توسعه صادرات ایران",
  "21": "پست بانک ایران",
  "22": "توسعه تعاون",
  "53": "کارآفرین",
  "54": "پارسیان",
  "55": "اقتصاد نوین",
  "56": "سامان",
  "57": "پاسارگاد",
  "58": "سرمایه",
  "59": "سینا",
  "60": "قرض الحسنه مهر ایران",
  "61": "شهر",
  "62": "آینده",
  "64": "گردشگری",
  "66": "دی",
  "69": "ایران زمین",
  "70": "قرض الحسنه رسالت",
  "75": "موسسه اعتباری ملل",
  "80": "خاورمیانه",
};

/**
 * پاکسازی و استانداردسازی شماره شبا:
 * تبدیل ارقام فارسی/عربی به انگلیسی، حذف فاصله و خط تیره، حروف بزرگ، و افزودن IR در صورت ۲۴ رقمی بودن
 */
export function normalizeSheba(input: string): string {
  let clean = toEnglishDigits(String(input ?? ""))
    .replace(/[\s\-_\u200c]/g, "")
    .toUpperCase();

  if (/^\d{24}$/.test(clean)) {
    clean = `IR${clean}`;
  }
  return clean;
}

/**
 * قالب‌بندی خوانا برای نمایش شماره شبا (چهار رقم چهار رقم)
 */
export function formatShebaDisplay(input: string): string {
  const clean = normalizeSheba(input);
  if (!clean) return "";
  return clean.replace(/(.{4})/g, "$1 ").trim();
}

export interface ShebaValidationResult {
  valid: boolean;
  normalized: string;
  bankName: string | null;
  error?: string;
}

/**
 * صحت‌سنجی رسمی شماره شبا بر اساس استاندارد ISO 7064 (الگوریتم Mod 97 زنجیره‌ای)
 */
export function validateSheba(input: string): ShebaValidationResult {
  const normalized = normalizeSheba(input);

  if (!normalized) {
    return {
      valid: false,
      normalized,
      bankName: null,
      error: "شماره شبا وارد نشده است.",
    };
  }

  let bankName: string | null = null;
  if (normalized.startsWith("IR") && normalized.length >= 7) {
    const bankCodePart = normalized.substring(4, 7);
    if (/^\d{3}$/.test(bankCodePart)) {
      const shortCode = String(parseInt(bankCodePart, 10));
      bankName = IRAN_BANK_SHABA_MAP[shortCode] ?? null;
    }
  }

  if (!normalized.startsWith("IR")) {
    return {
      valid: false,
      normalized,
      bankName,
      error: "شماره شبا باید با IR شروع شود یا دقیقاً ۲۴ رقم باشد.",
    };
  }

  if (normalized.length !== 26) {
    return {
      valid: false,
      normalized,
      bankName,
      error: "شماره شبا باید دقیقاً ۲۶ کاراکتر (IR به همراه ۲۴ رقم) باشد.",
    };
  }

  const checkDigits = normalized.substring(2, 4);
  const bban = normalized.substring(4);
  if (!/^\d{2}$/.test(checkDigits) || !/^\d{22}$/.test(bban)) {
    return {
      valid: false,
      normalized,
      bankName,
      error: "پس از IR فقط باید ۲۴ رقم عددی وارد شود.",
    };
  }

  // ISO 7064 Mod 97: انتقال ۴ کاراکتر اول به انتها و تبدیل I=18 و R=27
  const rearranged = `${bban}1827${checkDigits}`;
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    remainder = (remainder * 10 + Number(rearranged[i])) % 97;
  }

  if (remainder !== 1) {
    return {
      valid: false,
      normalized,
      bankName,
      error: "شماره شبا نامعتبر است (عدم تطابق رقم کنترلی بانکی).",
    };
  }

  return {
    valid: true,
    normalized,
    bankName,
  };
}

/**
 * نرمال‌سازی کد ملی (فقط ارقام انگلیسی)
 */
export function normalizeNationalCode(input: string): string {
  return toEnglishDigits(String(input ?? "")).replace(/[\s\-]/g, "");
}

/**
 * صحت‌سنجی کد ملی ۱۰ رقمی ایران (بررسی عدم تکرار یکسان ارقام و کنترل باقیمانده بر ۱۱)
 */
export function validateNationalCode(input: string): boolean {
  const code = normalizeNationalCode(input);
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(code[i], 10) * (10 - i);
  }
  const remainder = sum % 11;
  const controlDigit = parseInt(code[9], 10);

  if (remainder < 2) {
    return controlDigit === remainder;
  }
  return controlDigit === 11 - remainder;
}
