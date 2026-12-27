export const ROLES = [
  "ADMIN",
  "REQUESTER",
  "UNIT_SUPERVISOR",
  "SUPPORT_SUPERVISOR",
  "SITE_SUPERVISOR",
  "WAREHOUSE_SUPERVISOR",
  "PROCUREMENT",
  "FINANCE",
  "SECURITY",
] as const;

export type UserRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر سیستم",
  REQUESTER: "مسئول بخش (درخواست‌کننده)",
  UNIT_SUPERVISOR: "سرپرست واحد",
  SUPPORT_SUPERVISOR: "سرپرست پشتیبانی",
  SITE_SUPERVISOR: "سرپرست کارگاه",
  WAREHOUSE_SUPERVISOR: "سرپرست انبار",
  PROCUREMENT: "مسئول خرید / تنخواه گردان",
  FINANCE: "امور مالی و حسابداری",
  SECURITY: "حراست و انتظامات",
};

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  PENDING_UNIT_SUPERVISOR: "در انتظار تایید سرپرست واحد",
  PENDING_SUPPORT_SUPERVISOR: "در انتظار تایید سرپرست پشتیبانی",
  PENDING_SITE_SUPERVISOR: "در انتظار تایید سرپرست کارگاه",
  REJECTED: "رد شده",
  PENDING_WAREHOUSE_REVIEW: "در انتظار بررسی موجودی انبار",
  READY_FOR_DELIVERY: "موجود در انبار — آماده تحویل",
  WAITING_FOR_PURCHASE: "در فرآیند خرید کسری",
  PARTIAL_STOCK_AND_PURCHASE: "موجودی جزئی + کسری در خرید",
  PARTIALLY_DELIVERED: "تحویل جزئی انجام شده",
  COMPLETED: "تحویل کامل و مختومه",
};

export const REQUEST_STATUS_COLORS: Record<string, string> = {
  PENDING_UNIT_SUPERVISOR: "bg-amber-100 text-amber-800 border-amber-200",
  PENDING_SUPPORT_SUPERVISOR: "bg-amber-100 text-amber-800 border-amber-200",
  PENDING_SITE_SUPERVISOR: "bg-orange-100 text-orange-800 border-orange-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
  PENDING_WAREHOUSE_REVIEW: "bg-sky-100 text-sky-800 border-sky-200",
  READY_FOR_DELIVERY: "bg-emerald-100 text-emerald-800 border-emerald-200",
  WAITING_FOR_PURCHASE: "bg-purple-100 text-purple-800 border-purple-200",
  PARTIAL_STOCK_AND_PURCHASE: "bg-indigo-100 text-indigo-800 border-indigo-200",
  PARTIALLY_DELIVERED: "bg-teal-100 text-teal-800 border-teal-200",
  COMPLETED: "bg-green-100 text-green-900 border-green-300",
};

export const PURCHASE_STATUS_LABELS: Record<string, string> = {
  PENDING_SITE_APPROVAL: "در انتظار تایید سرپرست کارگاه",
  REJECTED: "رد شده توسط سرپرست کارگاه",
  OPEN: "تاییدشده — در صف خرید",
  IN_PROGRESS: "در حال خرید",
  PARTIALLY_DELIVERED: "خرید و تحویل جزئی به انبار",
  DELIVERED_TO_WAREHOUSE: "تحویل کامل به انبار (در انتظار رسید)",
  COMPLETED: "نهایی و رسید شده در انبار",
};

export const PURCHASE_STATUS_COLORS: Record<string, string> = {
  PENDING_SITE_APPROVAL: "bg-orange-100 text-orange-800 border-orange-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
  OPEN: "bg-purple-100 text-purple-800 border-purple-200",
  IN_PROGRESS: "bg-blue-100 text-blue-800 border-blue-200",
  PARTIALLY_DELIVERED: "bg-indigo-100 text-indigo-800 border-indigo-200",
  DELIVERED_TO_WAREHOUSE: "bg-amber-100 text-amber-800 border-amber-200",
  COMPLETED: "bg-green-100 text-green-800 border-green-200",
};

export const FINANCE_STATUS_LABELS: Record<string, string> = {
  PENDING_REVIEW: "در انتظار بررسی مالی",
  APPROVED: "تایید مالی شده",
  REJECTED: "نیازمند اصلاح فاکتور",
};

export const FINANCE_STATUS_COLORS: Record<string, string> = {
  PENDING_REVIEW: "bg-amber-100 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

export const COMMON_UNITS = [
  "عدد",
  "متر",
  "کیلوگرم",
  "لیتر",
  "شاخه",
  "کارتن",
  "بسته",
  "جفت",
  "دست",
  "حلقه",
  "بشکه",
  "تن",
  "مترمربع",
  "مترمکعب",
];

export function canSeeFinancials(role: string): boolean {
  return (
    role === "ADMIN" ||
    role === "SITE_SUPERVISOR" ||
    role === "PROCUREMENT" ||
    role === "FINANCE"
  );
}

export function canAccessReports(role: string): boolean {
  return (
    role === "ADMIN" ||
    role === "SITE_SUPERVISOR" ||
    role === "WAREHOUSE_SUPERVISOR" ||
    role === "PROCUREMENT" ||
    role === "FINANCE"
  );
}

export function isSuperEditor(role: string): boolean {
  return role === "ADMIN" || role === "SITE_SUPERVISOR";
}

export function isBeforeSiteApproval(status: string): boolean {
  return [
    "PENDING_UNIT_SUPERVISOR",
    "PENDING_SUPPORT_SUPERVISOR",
    "PENDING_SITE_SUPERVISOR",
  ].includes(status);
}

export const PRIORITY_LABELS: Record<string, string> = {
  NORMAL: "عادی",
  URGENT: "فوری",
  CRITICAL: "بحرانی (توقف کار)",
};

export const PRIORITY_COLORS: Record<string, string> = {
  NORMAL: "bg-slate-100 text-slate-700 border-slate-200",
  URGENT: "bg-amber-100 text-amber-800 border-amber-300",
  CRITICAL: "bg-red-100 text-red-800 border-red-300",
};

export function isRequestDelayed(
  updatedAt: string | Date,
  status: string,
  slaHours = 24
): boolean {
  if (status === "COMPLETED" || status === "REJECTED") return false;
  const ms = Date.now() - new Date(updatedAt).getTime();
  return ms > slaHours * 60 * 60 * 1000;
}

export const FUEL_STATUS_LABELS: Record<string, string> = {
  PENDING_SUPERVISOR: "در انتظار تایید سرپرست کارگاه",
  PENDING_WAREHOUSE: "تاییدشده — در انتظار تحویل انبار",
  DELIVERED: "تحویل‌شده و ثبت در کاردکس",
  REJECTED: "رد شده",
};

export const FUEL_STATUS_COLORS: Record<string, string> = {
  PENDING_SUPERVISOR: "bg-orange-100 text-orange-800 border-orange-200",
  PENDING_WAREHOUSE: "bg-sky-100 text-sky-800 border-sky-200",
  DELIVERED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

export const RECIPIENT_TYPE_LABELS: Record<string, string> = {
  CONTRACTOR: "پیمانکار",
  COMPANY: "شرکتی",
  OTHER: "سایر",
};

export function canAccessFuelModule(user: {
  role: string;
  canRequestFuel?: boolean;
}): boolean {
  if (
    ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "FINANCE"].includes(
      user.role
    )
  ) {
    return true;
  }
  return Boolean(user.canRequestFuel);
}

export const EXIT_PERMIT_STATUS_LABELS: Record<string, string> = {
  PENDING_SECURITY: "در انتظار تایید و اجازه خروج حراست",
  APPROVED: "تایید حراست — مجوز خروج صادر شد",
  REJECTED: "عدم تایید خروج توسط حراست",
};

export const EXIT_PERMIT_STATUS_COLORS: Record<string, string> = {
  PENDING_SECURITY: "bg-amber-100 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

export const ADVANCE_STATUS_LABELS: Record<string, string> = {
  PENDING_SUPERVISOR: "در انتظار تایید سرپرست کارگاه",
  APPROVED: "تاییدشده — در انتظار پرداخت مالی",
  PAID: "پرداخت و تسویه‌شده",
  REJECTED: "ردشده",
};

export const ADVANCE_STATUS_COLORS: Record<string, string> = {
  PENDING_SUPERVISOR: "bg-orange-100 text-orange-800 border-orange-200",
  APPROVED: "bg-sky-100 text-sky-800 border-sky-200",
  PAID: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

export const NO_INVOICE_STATUS_LABELS: Record<string, string> = {
  PENDING_SUPERVISOR: "در انتظار تایید سرپرست کارگاه",
  APPROVED: "تاییدشده — در انتظار ثبت مالی",
  SETTLED: "تایید و تسویه مالی شد",
  REJECTED: "ردشده",
};

export const NO_INVOICE_STATUS_COLORS: Record<string, string> = {
  PENDING_SUPERVISOR: "bg-orange-100 text-orange-800 border-orange-200",
  APPROVED: "bg-sky-100 text-sky-800 border-sky-200",
  SETTLED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

export const DAILY_WAGE_STATUS_LABELS: Record<string, string> = {
  PENDING_SUPERVISOR: "در انتظار تایید سرپرست کارگاه",
  APPROVED: "تاییدشده — در انتظار پرداخت مالی",
  PAID: "پرداخت و تسویه‌شده",
  REJECTED: "ردشده",
};

export const DAILY_WAGE_STATUS_COLORS: Record<string, string> = {
  PENDING_SUPERVISOR: "bg-orange-100 text-orange-800 border-orange-200",
  APPROVED: "bg-sky-100 text-sky-800 border-sky-200",
  PAID: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};
