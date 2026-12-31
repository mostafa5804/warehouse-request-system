"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Fuel,
  Layers,
  PackageCheck,
  PlusCircle,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { PushNotificationCard } from "@/components/PushNotificationCard";
import { TehranClock } from "@/components/TehranClock";
import { PurchaseStatusBadge, RequestStatusBadge } from "@/components/StatusBadge";
import {
  ADVANCE_STATUS_COLORS,
  ADVANCE_STATUS_LABELS,
  DAILY_WAGE_STATUS_COLORS,
  DAILY_WAGE_STATUS_LABELS,
  EXIT_PERMIT_STATUS_COLORS,
  EXIT_PERMIT_STATUS_LABELS,
  FUEL_STATUS_COLORS,
  FUEL_STATUS_LABELS,
  isRequestDelayed,
  NO_INVOICE_STATUS_COLORS,
  NO_INVOICE_STATUS_LABELS,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  ROLE_LABELS,
} from "@/lib/constants";
import {
  formatJalaliPersian,
  formatNumberFa,
  getTodayFullPersianLabel,
  toPersianDigits,
} from "@/lib/jalali";

interface DashboardData {
  stats: {
    totalRequests: number;
    pendingMyAction: number;
    pendingOtherRoles?: number;
    inProgressRequests: number;
    completedRequests: number;
    openPurchases: number;
    completedPurchases: number;
    exitPermits?: {
      pending: number;
      approved: number;
      rejected: number;
      total: number;
    };
  };
  actionRequiredRequests: Array<{
    id: string;
    requestNumber: string;
    jalaliDate: string;
    status: string;
    priority?: string;
    updatedAt: string;
    department: { name: string };
    requester: { fullName: string };
    _count: { items: number };
  }>;
  actionRequiredPurchases: Array<{
    id: string;
    purchaseNumber: string;
    jalaliDate: string;
    status: string;
    department: { name: string };
    materialRequest: { requestNumber: string };
    batches?: Array<{ id: string; financeStatus: string }>;
    _count: { items: number };
  }>;
  assignedToMePurchases?: Array<{
    id: string;
    purchaseNumber: string;
    jalaliDate: string;
    status: string;
    department: { name: string };
    materialRequest: { requestNumber: string };
    _count: { items: number };
  }>;
  pendingDeliveriesToConfirm: Array<{
    id: string;
    deliveryNumber: string;
    jalaliDate: string;
    receiverName: string;
    materialRequest: { id: string; requestNumber: string };
  }>;
  pendingBatchesForWarehouse: Array<{
    id: string;
    batchNumber: string;
    jalaliDate: string;
    purchaseRequest: { id: string; purchaseNumber: string };
    createdBy: { fullName: string };
    _count: { items: number };
  }>;
  actionRequiredFuelRequests?: Array<{
    id: string;
    requestNumber: string;
    jalaliDate: string;
    status: string;
    recipient: { name: string };
    requester: { fullName: string };
    items: Array<{ id: string; itemName: string; unit: string; requestedQty: number; approvedQty: number | null }>;
  }>;
  actionRequiredExitPermits?: Array<{
    id: string;
    permitNumber: string;
    jalaliDate: string;
    status: string;
    receiverName: string;
    driverOrCarrier: string | null;
    plateNumber: string | null;
    destinationCompany: string | null;
    issuedBy: { fullName: string };
    items: Array<{ id: string; description: string; quantity: number; unit: string }>;
  }>;
  actionRequiredAdvances?: Array<{
    id: string;
    formNumber: string;
    jalaliDate: string;
    status: string;
    applicantName: string;
    applicantUnit: string;
    reason: string;
    requestedAmount: number;
    approvedAmount: number | null;
    createdBy: { fullName: string };
  }>;
  actionRequiredNoInvoice?: Array<{
    id: string;
    formNumber: string;
    jalaliDate: string;
    status: string;
    officeOrSiteName: string;
    requesterName: string;
    totalAmount: number;
    createdBy: { fullName: string };
    items: Array<{ id: string; description: string; quantity: number }>;
  }>;
  actionRequiredDailyWages?: Array<{
    id: string;
    formNumber: string;
    jalaliDate: string;
    status: string;
    workerFullName: string;
    workDays: number;
    fromJalaliDate: string;
    toJalaliDate: string;
    projectName: string;
    totalAmount: number;
    netPayable: number;
    createdBy: { fullName: string };
  }>;
  otherRoles?: {
    unitSupportRequests?: DashboardData["actionRequiredRequests"];
    warehouseRequests: DashboardData["actionRequiredRequests"];
    consolidationQueue?: DashboardData["actionRequiredRequests"];
    warehouseBatches: DashboardData["pendingBatchesForWarehouse"];
    warehouseReturns?: Array<{
      id: string;
      returnNumber: string;
      jalaliDate: string;
      reason: string | null;
      department: { name: string };
      submittedBy: { fullName: string };
      _count: { items: number };
    }>;
    warehouseFuel: NonNullable<DashboardData["actionRequiredFuelRequests"]>;
    procurementPurchases: DashboardData["actionRequiredPurchases"];
    rejectedFinanceBatches?: Array<{
      id: string;
      batchNumber: string;
      jalaliDate: string;
      financeNote: string | null;
      purchaseRequest: { id: string; purchaseNumber: string };
      createdBy: { fullName: string };
      _count: { items: number };
    }>;
    securityExitPermits: NonNullable<DashboardData["actionRequiredExitPermits"]>;
    financeAdvances: NonNullable<DashboardData["actionRequiredAdvances"]>;
    financeNoInvoice: NonNullable<DashboardData["actionRequiredNoInvoice"]>;
    financeDailyWages?: NonNullable<DashboardData["actionRequiredDailyWages"]>;
    financeInvoices: DashboardData["actionRequiredPurchases"];
  } | null;
  recentRequests: Array<{
    id: string;
    requestNumber: string;
    jalaliDate: string;
    status: string;
    priority?: string;
    updatedAt: string;
    department: { name: string };
    requester: { fullName: string };
    _count: { items: number };
  }>;
  recentPurchases: Array<{
    id: string;
    purchaseNumber: string;
    jalaliDate: string;
    status: string;
    department: { name: string };
    materialRequest: { requestNumber: string };
    _count: { items: number };
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [slaHours, setSlaHours] = useState(24);
  const [loading, setLoading] = useState(true);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [dashTab, setDashTab] = useState<"mine" | "others">("mine");

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/dashboard").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([me, dash]) => {
        if (me?.user) setUser(me.user);
        if (me?.settings?.slaThresholdHours) setSlaHours(me.settings.slaThresholdHours);
        if (dash) setData(dash);
      })
      .finally(() => setLoading(false));
  }, []);

  const role = user?.role || "";
  const isExecutive = role === "ADMIN" || role === "SITE_SUPERVISOR";

  // Always build exactly 4 balanced KPI cards for every role (perfect 2x2 mobile & 4x1 desktop)
  const kpiCards = data
    ? role === "SECURITY"
      ? [
          {
            label: "منتظر تایید حراست",
            value: data.stats.exitPermits?.pending ?? data.stats.pendingMyAction,
            sub:
              (data.stats.exitPermits?.pending ?? data.stats.pendingMyAction) > 0
                ? "برگ خروج نیازمند بررسی فوری"
                : "همه موارد بررسی شده",
            subColor: "text-amber-600",
            icon: AlertCircle,
            iconBg: "from-amber-400 to-orange-500",
            href: "/exit-permits",
          },
          {
            label: "خروج‌های تاییدشده",
            value: data.stats.exitPermits?.approved ?? 0,
            sub: "مجوز خروج صادرشده",
            subColor: "text-emerald-600",
            icon: CheckCircle2,
            iconBg: "from-emerald-500 to-teal-700",
            href: "/exit-permits",
          },
          {
            label: "خروج‌های ردشده",
            value: data.stats.exitPermits?.rejected ?? 0,
            sub: "عدم تایید خروج از کارگاه",
            subColor: "text-red-600",
            icon: AlertTriangle,
            iconBg: "from-red-500 to-rose-700",
            href: "/exit-permits",
          },
          {
            label: "کل برگ‌های خروج",
            value: data.stats.exitPermits?.total ?? 0,
            sub: "مجموع برگ‌های خروج ثبت‌شده",
            subColor: "text-sky-600",
            icon: ShieldCheck,
            iconBg: "from-sky-500 to-blue-700",
            href: "/exit-permits",
          },
        ]
      : role === "PROCUREMENT"
      ? [
          {
            label: "منتظر اقدام شما",
            value: data.stats.pendingMyAction,
            sub: data.stats.pendingMyAction > 0 ? "نیازمند بررسی فوری" : "همه موارد بررسی شده",
            subColor: "text-amber-600",
            icon: AlertCircle,
            iconBg: "from-amber-400 to-orange-500",
            href: "#action-center",
          },
          {
            label: "خریدهای باز",
            value: data.stats.openPurchases,
            sub: "در صف تامین و خرید",
            subColor: "text-purple-600",
            icon: ShoppingCart,
            iconBg: "from-purple-500 to-indigo-700",
            href: "/purchases?status=OPEN_ALL",
          },
          {
            label: "خریدهای تکمیل‌شده",
            value: data.stats.completedPurchases,
            sub: "رسید شده در انبار",
            subColor: "text-emerald-600",
            icon: CheckCircle2,
            iconBg: "from-emerald-500 to-teal-700",
            href: "/purchases?status=COMPLETED",
          },
          {
            label: "کل اسناد خرید",
            value: data.stats.openPurchases + data.stats.completedPurchases,
            sub: "مجموع لیست‌های خرید",
            subColor: "text-sky-600",
            icon: Layers,
            iconBg: "from-sky-500 to-blue-700",
            href: "/purchases",
          },
        ]
      : [
          {
            label: "منتظر اقدام شما",
            value: data.stats.pendingMyAction,
            sub:
              data.stats.pendingMyAction > 0
                ? "نیازمند بررسی فوری شما"
                : data.stats.pendingOtherRoles
                ? `کارتابل شما پاک است (${toPersianDigits(data.stats.pendingOtherRoles)} مورد سایر واحدها)`
                : "همه موارد بررسی شده",
            subColor: "text-amber-600",
            icon: AlertCircle,
            iconBg: "from-amber-400 to-orange-500",
            href: role === "SECURITY" ? "/exit-permits" : "#action-center",
          },
          {
            label: "درخواست‌های جاری",
            value: data.stats.inProgressRequests,
            sub: "در حال گردش در سیستم",
            subColor: "text-sky-600",
            icon: Clock,
            iconBg: "from-sky-500 to-blue-700",
            href: role === "FINANCE" ? "/finance" : "/requests?status=IN_PROGRESS",
          },
          {
            label: "تکمیل و تحویل‌شده",
            value: data.stats.completedRequests,
            sub: "تحویل نهایی با رسید",
            subColor: "text-emerald-600",
            icon: CheckCircle2,
            iconBg: "from-emerald-500 to-teal-700",
            href: role === "FINANCE" ? "/finance" : "/requests?status=COMPLETED",
          },
          ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR"].includes(role)
            ? {
                label: "خریدهای باز",
                value: data.stats.openPurchases,
                sub: "کسری‌های ارسال‌شده به خرید",
                subColor: "text-purple-600",
                icon: ShoppingCart,
                iconBg: "from-purple-500 to-indigo-700",
                href: "/purchases?status=OPEN_ALL",
              }
            : {
                label: "کل درخواست‌های من",
                value: data.stats.totalRequests,
                sub: "آرشیو شخصی واحد شما",
                subColor: "text-indigo-600",
                icon: Layers,
                iconBg: "from-indigo-500 to-violet-700",
                href: role === "SECURITY" ? "/exit-permits" : "/requests",
              },
        ]
    : [];

  return (
    <AppShell title="داشبورد و کارتابل عملیات">
      {loading || !data ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-36 rounded-3xl bg-slate-200" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-slate-200" />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Executive Hero Banner — Solid Deep Petrol Background with Separate Grid Overlay */}
          <div className="relative rounded-3xl bg-[#0a1628] p-5 sm:p-6 text-white shadow-xl border border-slate-800 z-20">
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
              <div className="absolute inset-0 bg-gradient-to-l from-[#0a1628] via-[#122c4f]/90 to-[#0c1d36]" />
              <div className="absolute inset-0 bg-industrial-grid opacity-80" />
              <div className="absolute -left-16 -top-16 w-56 h-56 rounded-full bg-amber-400/20 blur-3xl" />
              <div className="absolute -right-10 -bottom-16 w-56 h-56 rounded-full bg-sky-400/20 blur-3xl" />
            </div>

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] text-amber-300 font-bold">
                    <Sparkles className="w-3.5 h-3.5" />
                    {getTodayFullPersianLabel()}
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] text-sky-200 font-bold">
                    <TehranClock withSeconds />
                  </div>
                </div>
                <h2 className="text-lg sm:text-2xl font-extrabold text-white mt-3 leading-snug">
                  خوش آمدید، {user?.fullName}
                </h2>
                <p className="text-xs text-sky-200 mt-1.5">
                  نقش فعلی: <strong className="text-white">{ROLE_LABELS[role] || role}</strong>
                  {user?.department ? ` • ${user.department.name}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {(() => {
                  const createLinks: Array<{
                    href: string;
                    label: string;
                    sub: string;
                    icon: React.ComponentType<{ className?: string }>;
                    color: string;
                  }> = [];
                  if (["REQUESTER", "ADMIN", "SITE_SUPERVISOR"].includes(role)) {
                    createLinks.push({
                      href: "/requests/new",
                      label: "فرم درخواست کالا",
                      sub: "ثبت درخواست جدید کالا و تجهیزات",
                      icon: ClipboardList,
                      color: "text-amber-600 bg-amber-50",
                    });
                  }
                  if (
                    user?.canRequestFuel ||
                    role === "ADMIN" ||
                    role === "SITE_SUPERVISOR"
                  ) {
                    createLinks.push({
                      href: "/fuel/new",
                      label: "درخواست سوخت و روان‌کار",
                      sub: "گازوئیل، بنزین و روغن ماشین‌آلات",
                      icon: Fuel,
                      color: "text-emerald-600 bg-emerald-50",
                    });
                  }
                  if (
                    ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(role) ||
                    user?.canRequestAdvance
                  ) {
                    createLinks.push({
                      href: "/finance?tab=advances&new=1",
                      label: "فرم دریافت مساعده (FM12)",
                      sub: "درخواست مساعده و دستور پرداخت مالی",
                      icon: Wallet,
                      color: "text-sky-600 bg-sky-50",
                    });
                  }
                  if (
                    ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(role) ||
                    user?.canRequestNoInvoice
                  ) {
                    createLinks.push({
                      href: "/finance?tab=no-invoice&new=1",
                      label: "فرم خرید بدون فاکتور (FM15)",
                      sub: "ثبت خریدهای تنخواه بدون فاکتور رسمی",
                      icon: FileSpreadsheet,
                      color: "text-indigo-600 bg-indigo-50",
                    });
                  }
                  if (
                    ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(role) ||
                    user?.canRequestDailyWage
                  ) {
                    createLinks.push({
                      href: "/finance?tab=daily-wages&new=1",
                      label: "فرم کارگر روزمزد (FM16)",
                      sub: "ثبت کارکرد و پرداخت دستمزد کارگران روزمزد",
                      icon: Users,
                      color: "text-teal-600 bg-teal-50",
                    });
                  }

                  if (createLinks.length === 1) {
                    const only = createLinks[0];
                    const Icon = only.icon;
                    return (
                      <Link
                        href={only.href}
                        className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-l from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/25 transition hover:-translate-y-0.5 shrink-0"
                      >
                        <Icon className="w-4 h-4" />
                        {only.label}
                      </Link>
                    );
                  }

                  if (createLinks.length > 1) {
                    return (
                      <div className="relative w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setShowQuickCreate((prev) => !prev)}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-l from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/25 transition cursor-pointer"
                        >
                          <PlusCircle className="w-4 h-4" />
                          ثبت فرم جدید
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              showQuickCreate ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {showQuickCreate && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setShowQuickCreate(false)}
                            />
                            <div className="absolute right-0 sm:right-auto sm:left-0 mt-2 w-full sm:w-72 bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-2 z-40 space-y-1">
                              {createLinks.map((item) => {
                                const Icon = item.icon;
                                return (
                                  <Link
                                    key={item.href}
                                    href={item.href}
                                    onClick={() => setShowQuickCreate(false)}
                                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition"
                                  >
                                    <div
                                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}
                                    >
                                      <Icon className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-extrabold text-slate-900">
                                        {item.label}
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        {item.sub}
                                      </div>
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  }
                  return null;
                })()}
                {role === "SECURITY" && (
                  <Link
                    href="/exit-permits"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-l from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/25 transition hover:-translate-y-0.5 shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    مشاهده برگ‌های خروج از کارگاه
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* Balanced 2x2 (Mobile) / 4x1 (Desktop) Clickable KPI Grid */}
          <PushNotificationCard variant="banner" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              const isHash = card.href.startsWith("#");
              const inner = (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500 leading-snug">
                      {card.label}
                    </span>
                    <div
                      className={`w-9 h-9 rounded-xl bg-gradient-to-br ${card.iconBg} text-white flex items-center justify-center shadow-sm shrink-0`}
                    >
                      <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                  </div>
                  <div className="text-3xl font-black text-slate-900 mt-3">
                    {toPersianDigits(card.value)}
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-1">
                    <span className={`text-[11px] font-semibold ${card.subColor}`}>
                      {card.sub}
                    </span>
                    <ArrowLeft className="w-3.5 h-3.5 text-slate-300 group-hover:text-sky-600 transition shrink-0" />
                  </div>
                </>
              );

              return isHash ? (
                <a
                  key={card.label}
                  href={card.href}
                  onClick={() => {
                    if (card.href === "#action-center") {
                      setDashTab("mine");
                    }
                  }}
                  className="group bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 hover:border-sky-300 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition flex flex-col justify-between cursor-pointer"
                >
                  {inner}
                </a>
              ) : (
                <Link
                  key={card.label}
                  href={card.href}
                  className="group bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 hover:border-sky-300 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition flex flex-col justify-between cursor-pointer"
                >
                  {inner}
                </Link>
              );
            })}
          </div>

          {/* Action Center Anchor */}
          <div id="action-center" className="scroll-mt-20 space-y-5">
            {data.otherRoles && (
              <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDashTab("mine")}
                  className={`flex-1 min-w-[160px] px-4 py-2.5 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2 cursor-pointer ${
                    dashTab === "mine"
                      ? "bg-[#0a1628] text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <span>کارتابل اختصاصی من ({ROLE_LABELS[role] || "مدیریت"})</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                      dashTab === "mine"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {toPersianDigits(data.stats.pendingMyAction)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDashTab("others")}
                  className={`flex-1 min-w-[160px] px-4 py-2.5 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2 cursor-pointer ${
                    dashTab === "others"
                      ? "bg-amber-500 text-slate-950 shadow-sm"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <span>کارتابل سایر واحدها (سرپرستان / انبار / خرید / مالی / حراست)</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                      dashTab === "others"
                        ? "bg-slate-950 text-amber-300"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {toPersianDigits(data.stats.pendingOtherRoles || 0)}
                  </span>
                </button>
              </div>
            )}

            {data.otherRoles && dashTab === "others" ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    این بخش صرفاً برای نظارت و اقدام جایگزین روی کارتابل سایر واحدهاست. موارد تایید اختصاصی شما در تب «کارتابل اختصاصی من» قرار دارند.
                  </span>
                </div>

                {(data.stats.pendingOtherRoles || 0) === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500 font-bold">
                    هیچ مورد منتظر اقدامی در کارتابل سایر واحدها وجود ندارد.
                  </div>
                ) : (
                  <>
                    {data.otherRoles.unitSupportRequests &&
                      data.otherRoles.unitSupportRequests.length > 0 && (
                        <section className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
                          <div className="px-5 py-3 border-b border-amber-100 bg-amber-50/60 flex items-center justify-between">
                            <h3 className="font-extrabold text-xs sm:text-sm text-amber-950">
                              کارتابل سرپرست واحد / پشتیبانی — درخواست‌های منتظر تایید (
                              {toPersianDigits(data.otherRoles.unitSupportRequests.length)})
                            </h3>
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              سرپرستان
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {data.otherRoles.unitSupportRequests.map((r) => (
                              <Link
                                key={r.id}
                                href={`/requests/${r.id}`}
                                className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-extrabold text-slate-900">
                                      {toPersianDigits(r.requestNumber)}
                                    </span>
                                    <RequestStatusBadge status={r.status} />
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {r.department.name} • {r.requester.fullName} • {formatJalaliPersian(r.jalaliDate)}
                                  </div>
                                </div>
                                <ArrowLeft className="w-4 h-4 text-amber-700 shrink-0" />
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                    {data.otherRoles.warehouseRequests.length > 0 && (
                      <section className="bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 border-b border-sky-100 bg-sky-50/60 flex items-center justify-between">
                          <h3 className="font-extrabold text-xs sm:text-sm text-sky-950">
                            کارتابل انبار — فرم‌های درخواست کالا ({toPersianDigits(data.otherRoles.warehouseRequests.length)})
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold">
                            انبار
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {data.otherRoles.warehouseRequests.map((r) => (
                            <Link
                              key={r.id}
                              href={`/requests/${r.id}`}
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-extrabold text-slate-900">
                                    {toPersianDigits(r.requestNumber)}
                                  </span>
                                  <RequestStatusBadge status={r.status} />
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {r.department.name} • {r.requester.fullName} • {formatJalaliPersian(r.jalaliDate)}
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-sky-700 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {data.otherRoles.consolidationQueue &&
                      data.otherRoles.consolidationQueue.length > 0 && (
                        <section className="bg-white rounded-2xl border border-violet-200 shadow-sm overflow-hidden">
                          <div className="px-5 py-3 border-b border-violet-100 bg-violet-50/60 flex items-center justify-between gap-2">
                            <h3 className="font-extrabold text-xs sm:text-sm text-violet-950">
                              صف تجمیع خرید انبار ({toPersianDigits(data.otherRoles.consolidationQueue.length)})
                            </h3>
                            <Link
                              href="/purchases"
                              className="px-2.5 py-0.5 rounded-full bg-violet-100 hover:bg-violet-200 text-violet-800 text-[10px] font-bold transition"
                            >
                              مدیریت تجمیع
                            </Link>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {data.otherRoles.consolidationQueue.map((r) => (
                              <Link
                                key={r.id}
                                href={`/requests/${r.id}`}
                                className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-extrabold text-slate-900">
                                      {toPersianDigits(r.requestNumber)}
                                    </span>
                                    <RequestStatusBadge status={r.status} />
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {r.department.name} • {r.requester.fullName} • {formatJalaliPersian(r.jalaliDate)}
                                  </div>
                                </div>
                                <ArrowLeft className="w-4 h-4 text-violet-700 shrink-0" />
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                    {data.otherRoles.warehouseReturns &&
                      data.otherRoles.warehouseReturns.length > 0 && (
                        <section className="bg-white rounded-2xl border border-teal-200 shadow-sm overflow-hidden">
                          <div className="px-5 py-3 border-b border-teal-100 bg-teal-50/60 flex items-center justify-between">
                            <h3 className="font-extrabold text-xs sm:text-sm text-teal-950">
                              کارتابل انبار — برگشت کالا به انبار منتظر تایید (
                              {toPersianDigits(data.otherRoles.warehouseReturns.length)})
                            </h3>
                            <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold">
                              برگشت کالا
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {data.otherRoles.warehouseReturns.map((ret) => (
                              <Link
                                key={ret.id}
                                href="/returns"
                                className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <div className="font-extrabold text-slate-900">
                                    {toPersianDigits(ret.returnNumber)} — {ret.department.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    ثبت: {ret.submittedBy.fullName} • {toPersianDigits(ret._count.items)} قلم •{" "}
                                    {formatJalaliPersian(ret.jalaliDate)}
                                  </div>
                                </div>
                                <ArrowLeft className="w-4 h-4 text-teal-700 shrink-0" />
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                    {data.otherRoles.warehouseBatches.length > 0 && (
                      <section className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 border-b border-amber-100 bg-amber-50/60 flex items-center justify-between">
                          <h3 className="font-extrabold text-xs sm:text-sm text-amber-950">
                            کارتابل انبار — رسید اقلام خریداری‌شده ({toPersianDigits(data.otherRoles.warehouseBatches.length)})
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            انبار
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {data.otherRoles.warehouseBatches.map((b) => (
                            <Link
                              key={b.id}
                              href={`/purchases/${b.purchaseRequest.id}`}
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  نوبت {toPersianDigits(b.batchNumber)} — خرید {toPersianDigits(b.purchaseRequest.purchaseNumber)}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  ثبت: {b.createdBy.fullName} • {formatJalaliPersian(b.jalaliDate)}
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-amber-700 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {data.otherRoles.warehouseFuel.length > 0 && (
                      <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 border-b border-emerald-100 bg-emerald-50/60 flex items-center justify-between">
                          <h3 className="font-extrabold text-xs sm:text-sm text-emerald-950">
                            کارتابل انبار — حواله‌های سوخت آماده تحویل ({toPersianDigits(data.otherRoles.warehouseFuel.length)})
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            انبار سوخت
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {data.otherRoles.warehouseFuel.map((f) => (
                            <Link
                              key={f.id}
                              href={`/fuel/${f.id}`}
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  {toPersianDigits(f.requestNumber)} — {f.recipient.name}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {f.items.map((it) => `${it.itemName} (${toPersianDigits(it.approvedQty ?? it.requestedQty)} ${it.unit})`).join("، ")}
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-emerald-700 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {data.otherRoles.procurementPurchases.length > 0 && (
                      <section className="bg-white rounded-2xl border border-purple-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 border-b border-purple-100 bg-purple-50/60 flex items-center justify-between">
                          <h3 className="font-extrabold text-xs sm:text-sm text-purple-950">
                            کارتابل خرید — فرم‌های خرید باز ({toPersianDigits(data.otherRoles.procurementPurchases.length)})
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold">
                            تدارکات / خرید
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {data.otherRoles.procurementPurchases.map((p) => (
                            <Link
                              key={p.id}
                              href={`/purchases/${p.id}`}
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-extrabold text-slate-900">
                                    {toPersianDigits(p.purchaseNumber)}
                                  </span>
                                  <PurchaseStatusBadge status={p.status} />
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {p.department.name} • {formatJalaliPersian(p.jalaliDate)}
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-purple-700 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {data.otherRoles.rejectedFinanceBatches &&
                      data.otherRoles.rejectedFinanceBatches.length > 0 && (
                        <section className="bg-white rounded-2xl border border-red-200 shadow-sm overflow-hidden">
                          <div className="px-5 py-3 border-b border-red-100 bg-red-50/60 flex items-center justify-between">
                            <h3 className="font-extrabold text-xs sm:text-sm text-red-950">
                              کارتابل خرید — فاکتورهای ردشده توسط مالی (نیازمند اصلاح) (
                              {toPersianDigits(data.otherRoles.rejectedFinanceBatches.length)})
                            </h3>
                            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-bold">
                              اصلاح فاکتور
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {data.otherRoles.rejectedFinanceBatches.map((b) => (
                              <Link
                                key={b.id}
                                href={`/purchases/${b.purchaseRequest.id}`}
                                className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <div className="font-extrabold text-slate-900">
                                    نوبت {toPersianDigits(b.batchNumber)} — خرید{" "}
                                    {toPersianDigits(b.purchaseRequest.purchaseNumber)}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    ثبت: {b.createdBy.fullName} • {formatJalaliPersian(b.jalaliDate)}
                                    {b.financeNote ? ` • علت: ${b.financeNote}` : ""}
                                  </div>
                                </div>
                                <ArrowLeft className="w-4 h-4 text-red-700 shrink-0" />
                              </Link>
                            ))}
                          </div>
                        </section>
                      )}

                    {data.otherRoles.securityExitPermits.length > 0 && (
                      <section className="bg-white rounded-2xl border border-orange-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 border-b border-orange-100 bg-orange-50/60 flex items-center justify-between">
                          <h3 className="font-extrabold text-xs sm:text-sm text-orange-950">
                            کارتابل حراست — برگ‌های خروج منتظر تایید ({toPersianDigits(data.otherRoles.securityExitPermits.length)})
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold">
                            حراست
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {data.otherRoles.securityExitPermits.map((ep) => (
                            <Link
                              key={ep.id}
                              href={`/exit-permits/${ep.id}`}
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  {toPersianDigits(ep.permitNumber)} — گیرنده: {ep.receiverName}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {formatJalaliPersian(ep.jalaliDate)} {ep.plateNumber ? `• پلاک: ${toPersianDigits(ep.plateNumber)}` : ""}
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-orange-700 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {(data.otherRoles.financeInvoices.length > 0 ||
                      data.otherRoles.financeAdvances.length > 0 ||
                      data.otherRoles.financeNoInvoice.length > 0 ||
                      (data.otherRoles.financeDailyWages?.length || 0) > 0) && (
                      <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-3 border-b border-indigo-100 bg-indigo-50/60 flex items-center justify-between">
                          <h3 className="font-extrabold text-xs sm:text-sm text-indigo-950">
                            کارتابل امور مالی — فاکتورها و فرم‌های تاییدشده (
                            {toPersianDigits(
                              data.otherRoles.financeInvoices.length +
                                data.otherRoles.financeAdvances.length +
                                data.otherRoles.financeNoInvoice.length +
                                (data.otherRoles.financeDailyWages?.length || 0)
                            )}
                            )
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                            امور مالی
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {data.otherRoles.financeInvoices.map((p) => (
                            <Link
                              key={p.id}
                              href="/finance"
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  فاکتور خرید {toPersianDigits(p.purchaseNumber)}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {p.department.name} • منتظر بررسی مالی
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-indigo-700 shrink-0" />
                            </Link>
                          ))}
                          {data.otherRoles.financeAdvances.map((a) => (
                            <Link
                              key={a.id}
                              href="/finance?tab=advances"
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  مساعده {toPersianDigits(a.formNumber)} — {a.applicantName}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {formatNumberFa(a.approvedAmount ?? a.requestedAmount)} ریال • منتظر پرداخت مالی
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-indigo-700 shrink-0" />
                            </Link>
                          ))}
                          {data.otherRoles.financeNoInvoice.map((f) => (
                            <Link
                              key={f.id}
                              href="/finance?tab=no-invoice"
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  خرید بدون فاکتور {toPersianDigits(f.formNumber)} — {f.requesterName}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {formatNumberFa(f.totalAmount)} ریال • منتظر تسویه مالی
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-indigo-700 shrink-0" />
                            </Link>
                          ))}
                          {data.otherRoles.financeDailyWages?.map((w) => (
                            <Link
                              key={w.id}
                              href="/finance?tab=daily-wages"
                              className="p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  کارگر روزمزد {toPersianDigits(w.formNumber)} — {w.workerFullName}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  خالص: {formatNumberFa(w.netPayable)} ریال ({toPersianDigits(w.workDays)} روز) • منتظر پرداخت مالی
                                </div>
                              </div>
                              <ArrowLeft className="w-4 h-4 text-indigo-700 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {data.otherRoles && data.stats.pendingMyAction === 0 && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 text-center text-xs font-bold text-emerald-900">
                    ✅ کارتابل اختصاصی شما ({ROLE_LABELS[role] || "مدیریت"}) کاملاً به‌روز است و مورد منتظری وجود ندارد.
                  </div>
                )}

          {/* Pending Warehouse Receipts from Procurement */}
          {data.pendingBatchesForWarehouse.length > 0 && (
            <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-amber-950 font-extrabold text-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
                اقلام خریداری‌شده منتظر تایید رسید انبار ({toPersianDigits(data.pendingBatchesForWarehouse.length)})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.pendingBatchesForWarehouse.map((b) => (
                  <Link
                    key={b.id}
                    href={`/purchases/${b.purchaseRequest.id}`}
                    className="bg-white p-3.5 rounded-xl border border-amber-200 hover:border-amber-400 hover:shadow transition flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        نوبت {toPersianDigits(b.batchNumber)} — خرید {toPersianDigits(b.purchaseRequest.purchaseNumber)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        توسط {b.createdBy.fullName} | {formatJalaliPersian(b.jalaliDate)} | {toPersianDigits(b._count.items)} قلم
                      </div>
                    </div>
                    <span className="text-xs font-bold text-amber-700 flex items-center gap-1">
                      تایید رسید <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Custom-Assigned Purchases Delegated To Current User */}
          {data.assignedToMePurchases && data.assignedToMePurchases.length > 0 && (
            <section className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-indigo-950 font-extrabold text-sm">
                  <ShoppingCart className="w-5 h-5 text-indigo-700" />
                  خریدهای ارجاع‌شده به من ({toPersianDigits(data.assignedToMePurchases.length)})
                </div>
                <Link
                  href="/purchases?scope=assigned"
                  className="text-xs font-bold text-indigo-700 hover:underline flex items-center gap-1"
                >
                  مشاهده همه <ArrowLeft className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.assignedToMePurchases.map((p) => (
                  <Link
                    key={p.id}
                    href={`/purchases/${p.id}`}
                    className="bg-white p-3.5 rounded-xl border border-indigo-200 hover:border-indigo-400 hover:shadow transition flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-sm text-indigo-950 flex items-center gap-2 flex-wrap">
                        <span>{toPersianDigits(p.purchaseNumber)}</span>
                        <PurchaseStatusBadge status={p.status} />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        واحد: {p.department.name} • {toPersianDigits(p._count.items)} قلم •{" "}
                        {formatJalaliPersian(p.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-indigo-700 flex items-center gap-1 shrink-0">
                      اقدام خرید <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Pending Delivery Confirmations for Requester */}
          {data.pendingDeliveriesToConfirm.length > 0 && (
            <section className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-emerald-950 font-extrabold text-sm">
                <PackageCheck className="w-5 h-5 text-emerald-700" />
                حواله‌های تحویل منتظر تایید دریافت شما ({toPersianDigits(data.pendingDeliveriesToConfirm.length)})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.pendingDeliveriesToConfirm.map((d) => (
                  <Link
                    key={d.id}
                    href={`/requests/${d.materialRequest.id}`}
                    className="bg-white p-3.5 rounded-xl border border-emerald-200 hover:border-emerald-400 hover:shadow transition flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        حواله {toPersianDigits(d.deliveryNumber)} — درخواست {toPersianDigits(d.materialRequest.requestNumber)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        تحویل‌گیرنده: {d.receiverName} | {formatJalaliPersian(d.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                      تایید دریافت <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Action Required Advances (FM12) */}
          {data.actionRequiredAdvances && data.actionRequiredAdvances.length > 0 && (
            <section className="bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-sky-100 bg-sky-50/60 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-sky-950 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-sky-700" />
                  فرم‌های دریافت مساعده (FM12) منتظر اقدام شما
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredAdvances.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredAdvances.map((a) => (
                  <Link
                    key={a.id}
                    href="/finance?tab=advances"
                    className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-sky-600"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {toPersianDigits(a.formNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            ADVANCE_STATUS_COLORS[a.status] || "bg-slate-100"
                          }`}
                        >
                          {ADVANCE_STATUS_LABELS[a.status] || a.status}
                        </span>
                        <span className="text-xs font-extrabold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                          {formatNumberFa(a.approvedAmount ?? a.requestedAmount)} ریال
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        متقاضی: <strong>{a.applicantName}</strong> ({a.applicantUnit}) • بابت:{" "}
                        {a.reason} • ثبت: {a.createdBy.fullName} •{" "}
                        {formatJalaliPersian(a.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-sky-700 inline-flex items-center gap-1">
                      {a.status === "PENDING_SUPERVISOR" ? "بررسی و تایید" : "ثبت پرداخت مالی"}{" "}
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Action Required No-Invoice Purchases (FM15) */}
          {data.actionRequiredNoInvoice && data.actionRequiredNoInvoice.length > 0 && (
            <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-indigo-100 bg-indigo-50/60 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-indigo-950 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-indigo-700" />
                  فرم‌های خرید بدون فاکتور (FM15) منتظر اقدام شما
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredNoInvoice.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredNoInvoice.map((f) => (
                  <Link
                    key={f.id}
                    href="/finance?tab=no-invoice"
                    className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-indigo-600"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {toPersianDigits(f.formNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            NO_INVOICE_STATUS_COLORS[f.status] || "bg-slate-100"
                          }`}
                        >
                          {NO_INVOICE_STATUS_LABELS[f.status] || f.status}
                        </span>
                        <span className="text-xs font-extrabold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200">
                          جمع: {formatNumberFa(f.totalAmount)} ریال
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {f.items
                          .map((it) => `${it.description} (${toPersianDigits(it.quantity)})`)
                          .join("، ")}{" "}
                        • {f.requesterName} • {formatJalaliPersian(f.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-indigo-700 inline-flex items-center gap-1">
                      {f.status === "PENDING_SUPERVISOR" ? "بررسی و تایید" : "تایید و تسویه مالی"}{" "}
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Action Required Daily Wage Forms (FM16) */}
          {data.actionRequiredDailyWages && data.actionRequiredDailyWages.length > 0 && (
            <section className="bg-white rounded-2xl border border-teal-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-teal-100 bg-teal-50/60 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-teal-950 flex items-center gap-2">
                  <Users className="w-4 h-4 text-teal-700" />
                  فرم‌های کارگر روزمزد (FM16) منتظر اقدام شما
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredDailyWages.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredDailyWages.map((w) => (
                  <Link
                    key={w.id}
                    href="/finance?tab=daily-wages"
                    className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-teal-600"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {toPersianDigits(w.formNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            DAILY_WAGE_STATUS_COLORS[w.status] || "bg-slate-100"
                          }`}
                        >
                          {DAILY_WAGE_STATUS_LABELS[w.status] || w.status}
                        </span>
                        <span className="text-xs font-extrabold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-lg border border-teal-200">
                          خالص: {formatNumberFa(w.netPayable)} ریال
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        کارگر: <strong>{w.workerFullName}</strong> ({toPersianDigits(w.workDays)} روز: {formatJalaliPersian(w.fromJalaliDate)} تا {formatJalaliPersian(w.toJalaliDate)}) • پروژه: {w.projectName} • ثبت: {w.createdBy.fullName} • {formatJalaliPersian(w.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-teal-700 inline-flex items-center gap-1">
                      {w.status === "PENDING_SUPERVISOR" ? "بررسی و تایید" : "ثبت پرداخت مالی"}{" "}
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Action Required Exit Permits (Security & Admin) */}
          {data.actionRequiredExitPermits && data.actionRequiredExitPermits.length > 0 && (
            <section className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/60 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-amber-950 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  برگ‌های خروج از کارگاه منتظر تایید حراست
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredExitPermits.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredExitPermits.map((ep) => (
                  <Link
                    key={ep.id}
                    href={`/exit-permits/${ep.id}`}
                    className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-amber-600"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {toPersianDigits(ep.permitNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            EXIT_PERMIT_STATUS_COLORS[ep.status] || "bg-slate-100"
                          }`}
                        >
                          {EXIT_PERMIT_STATUS_LABELS[ep.status] || ep.status}
                        </span>
                        {ep.destinationCompany && (
                          <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg">
                            مقصد: {ep.destinationCompany}
                          </span>
                        )}
                        {ep.plateNumber && (
                          <span className="text-xs font-bold text-sky-800 bg-sky-50 px-2 py-0.5 rounded-lg border border-sky-200">
                            پلاک: {toPersianDigits(ep.plateNumber)}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {ep.items
                          .map((it) => `${it.description} (${toPersianDigits(it.quantity)} ${it.unit})`)
                          .join("، ")}{" "}
                        • گیرنده: {ep.receiverName} • صادرکننده: {ep.issuedBy.fullName} •{" "}
                        {formatJalaliPersian(ep.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-amber-700 inline-flex items-center gap-1">
                      بررسی و اجازه خروج <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Action Required Fuel Requests */}
          {data.actionRequiredFuelRequests && data.actionRequiredFuelRequests.length > 0 && (
            <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-emerald-100 bg-emerald-50/50 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-emerald-950 flex items-center gap-2">
                  <Fuel className="w-4 h-4 text-emerald-600" />
                  درخواست‌های سوخت و روان‌کار منتظر اقدام شما
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredFuelRequests.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredFuelRequests.map((f) => (
                  <Link
                    key={f.id}
                    href={`/fuel/${f.id}`}
                    className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-emerald-600"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-slate-900">
                          {toPersianDigits(f.requestNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            FUEL_STATUS_COLORS[f.status] || "bg-slate-100"
                          }`}
                        >
                          {FUEL_STATUS_LABELS[f.status] || f.status}
                        </span>
                        <span className="text-xs font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                          {f.recipient.name}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {f.items
                          .map(
                            (it) =>
                              `${it.itemName} (${toPersianDigits(
                                it.approvedQty ?? it.requestedQty
                              )} ${it.unit})`
                          )
                          .join("، ")}{" "}
                        • {f.requester.fullName} • {formatJalaliPersian(f.jalaliDate)}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                      بررسی و اقدام <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Action Required Requests */}
          {data.actionRequiredRequests.length > 0 && (
            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-sky-600" />
                  کارتابل درخواست‌های منتظر اقدام شما
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredRequests.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredRequests.map((r) => {
                  const delayed = isRequestDelayed(r.updatedAt, r.status, slaHours);
                  return (
                    <Link
                      key={r.id}
                      href={`/requests/${r.id}`}
                      className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-sky-600"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-slate-900">
                            {toPersianDigits(r.requestNumber)}
                          </span>
                          <RequestStatusBadge status={r.status} />
                          {r.priority && r.priority !== "NORMAL" && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${PRIORITY_COLORS[r.priority]}`}
                            >
                              {PRIORITY_LABELS[r.priority]}
                            </span>
                          )}
                          {delayed && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                              <AlertTriangle className="w-3 h-3" />
                              تاخیر بیش از {toPersianDigits(slaHours)} ساعت
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {r.department.name} • {r.requester.fullName} • {toPersianDigits(r._count.items)} قلم • {formatJalaliPersian(r.jalaliDate)}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-sky-700 inline-flex items-center gap-1">
                        بررسی و اقدام <ArrowLeft className="w-3.5 h-3.5" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Action Required Purchases */}
          {data.actionRequiredPurchases.length > 0 && (
            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-purple-600" />
                  {isExecutive
                    ? "برگه‌های خرید منتظر تایید شما"
                    : role === "FINANCE"
                    ? "فاکتورهای خرید منتظر بررسی مالی"
                    : "لیست خریدهای منتظر تامین و اصلاح"}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-xs font-bold">
                  {toPersianDigits(data.actionRequiredPurchases.length)} مورد
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {data.actionRequiredPurchases.map((p) => {
                  const hasRejectedFinance = p.batches?.some(
                    (b) => b.financeStatus === "REJECTED"
                  );
                  const ctaLabel = isExecutive
                    ? "بررسی و تایید"
                    : role === "FINANCE"
                    ? "بررسی مالی"
                    : hasRejectedFinance
                    ? "اصلاح فاکتور"
                    : "ثبت خرید";
                  return (
                    <Link
                      key={p.id}
                      href={`/purchases/${p.id}`}
                      className="p-4 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 block border-r-4 border-transparent hover:border-purple-600"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-slate-900">
                            {toPersianDigits(p.purchaseNumber)}
                          </span>
                          <PurchaseStatusBadge status={p.status} />
                          {role === "PROCUREMENT" && hasRejectedFinance && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">
                              نیازمند اصلاح فاکتور
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          مربوط به {toPersianDigits(p.materialRequest.requestNumber)} • {p.department.name} • {toPersianDigits(p._count.items)} قلم کسری • {formatJalaliPersian(p.jalaliDate)}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-purple-700 inline-flex items-center gap-1">
                        {ctaLabel} <ArrowLeft className="w-3.5 h-3.5" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

              </>
            )}
          </div>
          {/* Recent Lists */}
          {role !== "SECURITY" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {role !== "PROCUREMENT" && (
              <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-extrabold text-sm text-slate-800">آخرین درخواست‌های انبار</h3>
                  <Link href="/requests" className="text-xs font-bold text-sky-700 hover:underline">
                    مشاهده همه
                  </Link>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.recentRequests.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      هنوز درخواستی ثبت نشده است
                    </div>
                  ) : (
                    data.recentRequests.map((r) => (
                      <Link
                        key={r.id}
                        href={`/requests/${r.id}`}
                        className="p-3.5 hover:bg-slate-50 transition flex items-center justify-between gap-2 block"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-sm text-slate-900">
                              {toPersianDigits(r.requestNumber)}
                            </span>
                            {r.priority && r.priority !== "NORMAL" && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${PRIORITY_COLORS[r.priority]}`}
                              >
                                {PRIORITY_LABELS[r.priority]}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {r.department.name} — {formatJalaliPersian(r.jalaliDate)}
                          </div>
                        </div>
                        <RequestStatusBadge status={r.status} />
                      </Link>
                    ))
                  )}
                </div>
              </section>
            )}

            {["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "PROCUREMENT"].includes(
              role
            ) && (
              <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-extrabold text-sm text-slate-800">آخرین درخواست‌های خرید خودکار</h3>
                  <Link href="/purchases" className="text-xs font-bold text-purple-700 hover:underline">
                    مشاهده همه
                  </Link>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.recentPurchases.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      هنوز درخواست خریدی ایجاد نشده است
                    </div>
                  ) : (
                    data.recentPurchases.map((p) => (
                      <Link
                        key={p.id}
                        href={`/purchases/${p.id}`}
                        className="p-3.5 hover:bg-slate-50 transition flex items-center justify-between gap-2 block"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900">
                            {toPersianDigits(p.purchaseNumber)}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {p.department.name} — {formatJalaliPersian(p.jalaliDate)}
                          </div>
                        </div>
                        <PurchaseStatusBadge status={p.status} />
                      </Link>
                    ))
                  )}
                </div>
              </section>
            )}
          </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
