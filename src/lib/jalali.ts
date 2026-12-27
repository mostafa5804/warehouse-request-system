import jalaali from "jalaali-js";

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export function toPersianDigits(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return "";
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function toEnglishDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function normalizePersianText(input: string): string {
  return toEnglishDigits(String(input ?? ""))
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/\u200C/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const TEHRAN_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  weekday: "short",
});

function getTehranParts(date: Date = new Date()) {
  const fmt = TEHRAN_FORMATTER;
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const gy = Number(map.year);
  const gm = Number(map.month);
  const gd = Number(map.day);
  const hh = Number(map.hour) === 24 ? 0 : Number(map.hour);
  const mm = Number(map.minute);
  const ss = Number(map.second);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = weekdayMap[map.weekday] ?? date.getDay();
  return { gy, gm, gd, hh, mm, ss, dayOfWeek };
}

export function getTehranTimeString(
  date: Date = new Date(),
  withSeconds = false
): string {
  const { hh, mm, ss } = getTehranParts(date);
  const base = withSeconds
    ? `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`
    : `${pad2(hh)}:${pad2(mm)}`;
  return toPersianDigits(base);
}

export function toJalaliDate(date: Date = new Date()): string {
  const { gy, gm, gd } = getTehranParts(date);
  const { jy, jm, jd } = jalaali.toJalaali(gy, gm, gd);
  return `${jy}/${pad2(jm)}/${pad2(jd)}`;
}

export function getTodayJalali(): string {
  return toJalaliDate(new Date());
}

export function toJalaliDateTime(date: Date = new Date()): string {
  const { gy, gm, gd, hh, mm } = getTehranParts(date);
  const { jy, jm, jd } = jalaali.toJalaali(gy, gm, gd);
  return `${jy}/${pad2(jm)}/${pad2(jd)} - ${pad2(hh)}:${pad2(mm)}`;
}

export function getCurrentJalaliYear(date: Date = new Date()): number {
  const { gy, gm, gd } = getTehranParts(date);
  return jalaali.toJalaali(gy, gm, gd).jy;
}

export function formatJalaliPersian(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return toPersianDigits(dateStr);
}

export function formatNumberFa(num: number | null | undefined): string {
  if (num === null || num === undefined || Number.isNaN(num)) return "۰";
  const formatted = Number.isInteger(num)
    ? num.toLocaleString("en-US")
    : Number(num.toFixed(2)).toLocaleString("en-US");
  return toPersianDigits(formatted);
}

export function formatMoneyFa(num: number | null | undefined): string {
  if (num === null || num === undefined || Number.isNaN(num)) return "—";
  return `${formatNumberFa(num)} ریال`;
}

export function getTodayFullPersianLabel(date: Date = new Date()): string {
  const weekdays = [
    "یکشنبه",
    "دوشنبه",
    "سه‌شنبه",
    "چهارشنبه",
    "پنج‌شنبه",
    "جمعه",
    "شنبه",
  ];
  const months = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
  ];
  const { gy, gm, gd, dayOfWeek } = getTehranParts(date);
  const { jy, jm, jd } = jalaali.toJalaali(gy, gm, gd);
  return `${weekdays[dayOfWeek]} ${toPersianDigits(jd)} ${months[jm - 1]} ${toPersianDigits(jy)}`;
}
