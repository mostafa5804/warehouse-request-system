"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  CheckCheck,
  ClipboardList,
  FileBarChart2,
  Fuel,
  Home,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sun,
  UserCircle,
  X,
} from "lucide-react";
import { canAccessReports, ROLE_LABELS } from "@/lib/constants";
import {
  formatJalaliPersian,
  getTodayFullPersianLabel,
  toPersianDigits,
} from "@/lib/jalali";
import { TehranClock } from "@/components/TehranClock";

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  role: string;
  departmentId: string | null;
  department: { id: string; name: string; code: string } | null;
  phone: string | null;
  messengerChatId: string | null;
  signatureDataUrl: string | null;
  canRequestFuel?: boolean;
  canRequestAdvance?: boolean;
  canRequestNoInvoice?: boolean;
  canRequestDailyWage?: boolean;
  assignedPurchasesCount?: number;
  hasAssignedPurchases?: boolean;
}

export interface PublicSettings {
  companyName: string;
  projectName: string;
  warehouseFormCode: string;
  purchaseFormCode: string;
  logoUrl: string;
  enableUnitSupervisor: boolean;
  enableSupportSupervisor: boolean;
  slaThresholdHours?: number;
  publicBaseUrl?: string | null;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  jalaliDateTime: string;
}

// Module-level session cache so page-to-page navigation renders in 0ms without spinner
let cachedUser: AuthUser | null = null;
let cachedSettings: PublicSettings | null = null;
let cachedUnread = 0;

export function clearClientSessionCache() {
  cachedUser = null;
  cachedSettings = null;
  cachedUnread = 0;
}

export function updateClientSessionUser(partial: Partial<AuthUser>) {
  if (cachedUser) {
    cachedUser = { ...cachedUser, ...partial };
  }
}

export function AppShell({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(cachedUser);
  const [settings, setSettings] = useState<PublicSettings | null>(cachedSettings);
  const [loading, setLoading] = useState(!cachedUser);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(cachedUnread);
  const [showNotif, setShowNotif] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("nasr_theme");
    if (saved === "dark") {
      document.documentElement.classList.add("dark");
      setDarkMode(true);
    }
  }, []);

  function toggleDarkMode() {
    const next = !darkMode;
    setDarkMode(next);
    if (next) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("nasr_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("nasr_theme", "light");
    }
  }

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.status === 401) {
        clearClientSessionCache();
        router.replace("/login");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        cachedUser = data.user;
        cachedSettings = data.settings;
        cachedUnread = data.unreadCount || 0;
        setUser(data.user);
        setSettings(data.settings);
        setUnreadCount(data.unreadCount || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadNotifications = useCallback(async () => {
    const res = await fetch("/api/notifications");
    if (res.ok) {
      const data = await res.json();
      setNotifications(data.notifications || []);
      cachedUnread = data.unreadCount || 0;
      setUnreadCount(data.unreadCount || 0);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (!user) return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const handleOnline = () => {
      loadNotifications();
    };
    window.addEventListener("online", handleOnline);
    const timer = setInterval(() => {
      loadNotifications();
    }, 30000);
    return () => {
      window.removeEventListener("online", handleOnline);
      clearInterval(timer);
    };
  }, [user, loadNotifications]);

  async function handleLogout() {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        const sub = await reg?.pushManager?.getSubscription();
        if (sub?.endpoint) {
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
      }
    } catch {
      // Ignore push subscription cleanup errors during logout
    }
    clearClientSessionCache();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    cachedUnread = 0;
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  async function openNotification(n: NotificationItem) {
    if (!n.isRead) {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
      });
      const nextCount = Math.max(0, unreadCount - 1);
      cachedUnread = nextCount;
      setUnreadCount(nextCount);
      setNotifications((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x))
      );
    }
    setShowNotif(false);
    if (n.link) router.push(n.link);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="w-10 h-10 border-4 border-sky-700 border-t-amber-400 rounded-full animate-spin" />
          <p className="text-xs font-bold">در حال ورود به کارتابل...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const navItems = [
    { href: "/dashboard", label: "داشبورد", shortLabel: "داشبورد", icon: Home, show: true },
    {
      href: "/requests/new",
      label: "ثبت فرم درخواست کالا",
      shortLabel: "جدید",
      icon: PlusCircle,
      show:
        user.role === "REQUESTER" ||
        user.role === "ADMIN" ||
        user.role === "SITE_SUPERVISOR",
    },
    {
      href: "/requests",
      label: "فرم درخواست کالا",
      shortLabel: "درخواست کالا",
      icon: ClipboardList,
      show:
        user.role !== "PROCUREMENT" &&
        user.role !== "FINANCE" &&
        user.role !== "SECURITY",
    },
    {
      href: "/fuel",
      label: "سوخت و روان‌کارها",
      shortLabel: "سوخت",
      icon: Fuel,
      show:
        ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "FINANCE"].includes(
          user.role
        ) || Boolean(user.canRequestFuel),
    },
    {
      href: "/purchases",
      label: "فرم خرید",
      shortLabel: "فرم خرید",
      icon: ShoppingCart,
      show: ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR", "PROCUREMENT"].includes(
        user.role
      ),
    },
    {
      href: "/purchases?scope=assigned",
      label:
        user.assignedPurchasesCount && user.assignedPurchasesCount > 0
          ? `خریدهای ارجاع‌شده به من (${toPersianDigits(user.assignedPurchasesCount)})`
          : "خریدهای ارجاع‌شده به من",
      shortLabel: "ارجاعی من",
      icon: ShoppingCart,
      show: Boolean(user.hasAssignedPurchases),
    },
    {
      href: "/finance",
      label: "امور مالی و فرم‌ها",
      shortLabel: "فرم‌ها/مالی",
      icon: Receipt,
      show:
        ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(user.role) ||
        Boolean(user.canRequestAdvance) ||
        Boolean(user.canRequestNoInvoice) ||
        Boolean(user.canRequestDailyWage),
    },
    {
      href: "/returns",
      label: "برگشت به انبار",
      shortLabel: "برگشتی",
      icon: RotateCcw,
      show: ["ADMIN", "REQUESTER", "WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR"].includes(
        user.role
      ),
    },
    {
      href: "/exit-permits",
      label: "برگ خروج از کارگاه",
      shortLabel: "برگ خروج",
      icon: ShieldCheck,
      show: ["SECURITY", "WAREHOUSE_SUPERVISOR", "SITE_SUPERVISOR", "ADMIN"].includes(
        user.role
      ),
    },
    {
      href: "/reports",
      label: "گزارش و نمودار",
      shortLabel: "گزارش",
      icon: FileBarChart2,
      show: canAccessReports(user.role),
    },
    {
      href: "/admin",
      label: "مدیریت سیستم",
      shortLabel: "مدیریت",
      icon: Settings,
      show: user.role === "ADMIN" || user.role === "SITE_SUPERVISOR",
    },
    {
      href: "/profile",
      label: "پروفایل و امضا",
      shortLabel: "پروفایل",
      icon: UserCircle,
      show: true,
    },
  ].filter((i) => i.show);

  const initials = user.fullName.trim().slice(0, 2);
  const hasOverflowMobile = navItems.length > 5;
  const mobileItems = hasOverflowMobile ? navItems.slice(0, 4) : navItems;
  const overflowItems = hasOverflowMobile ? navItems.slice(4) : [];
  const isNavItemActive = (href: string) =>
    pathname === href ||
    (href !== "/dashboard" &&
      href !== "/requests/new" &&
      pathname.startsWith(href) &&
      !(href === "/requests" && pathname === "/requests/new"));
  const isOverflowRouteActive = overflowItems.some((item) => isNavItemActive(item.href));

  return (
    <div className="min-h-screen flex flex-col lg:flex-row pb-24 lg:pb-0">
      {/* Desktop Deep Petrol Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 bg-[#0a1628] text-slate-100 shrink-0 shadow-2xl relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-industrial-grid" />
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-l from-amber-400 via-sky-400 to-emerald-400 z-10" />

        <div className="relative z-10 p-5 border-b border-white/10 flex items-center gap-3.5">
          <img
            src={settings?.logoUrl || "/images/company-logo.svg"}
            alt="لوگو"
            className="w-12 h-12 rounded-2xl bg-white p-1.5 object-contain shrink-0 shadow-md"
          />
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-white truncate">
              {settings?.companyName || "شرکت نمونه صنعتی"}
            </div>
            <div className="text-[11px] text-amber-300/90 leading-snug mt-0.5 line-clamp-2 font-medium">
              {settings?.projectName || "پروژه خط انتقال نهم کارگاه مرکزی"}
            </div>
          </div>
        </div>

        <nav className="relative z-10 flex-1 p-3.5 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" &&
                item.href !== "/requests/new" &&
                pathname.startsWith(item.href) &&
                !(item.href === "/requests" && pathname === "/requests/new"));
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? "bg-gradient-to-l from-sky-600/90 to-sky-700/80 text-white shadow-lg shadow-sky-900/40 border-r-4 border-amber-400"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-amber-300" : ""}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="relative z-10 p-4 m-3 rounded-2xl bg-white/5 border border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0 shadow">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-sky-300 truncate mt-0.5">
                {ROLE_LABELS[user.role] || user.role}
              </div>
              {user.department && (
                <div className="text-[10px] text-slate-400 truncate">
                  {user.department.name}
                </div>
              )}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-red-600 text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            خروج از سامانه
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Frosted Top Header */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 px-4 lg:px-7 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowMobileMenu(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 hover:bg-sky-50 cursor-pointer shrink-0"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src={settings?.logoUrl || "/images/company-logo.svg"}
              alt="لوگو"
              className="w-9 h-9 rounded-xl border border-slate-200 p-0.5 object-contain lg:hidden bg-white shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-extrabold text-slate-900 text-sm sm:text-base truncate">
                {title || "سامانه انبارداری و تدارکات"}
              </h1>
              <div className="text-[11px] text-slate-500 hidden sm:flex items-center gap-2 mt-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-500" />
                  {getTodayFullPersianLabel()}
                </span>
                <span className="text-slate-300">|</span>
                <TehranClock withSeconds className="text-slate-600 font-semibold" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#0a1628] text-amber-300 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {ROLE_LABELS[user.role] || user.role}
            </span>

            {/* Dark Mode Toggle */}
            <button
              onClick={toggleDarkMode}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-amber-50 border border-slate-200 text-slate-700 transition cursor-pointer"
              title={darkMode ? "حالت روز" : "حالت شب"}
              aria-label="تغییر تم"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => {
                  const next = !showNotif;
                  setShowNotif(next);
                  if (next) loadNotifications();
                }}
                className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-slate-700 hover:text-sky-800 transition cursor-pointer"
                aria-label="اعلان‌ها"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                    {toPersianDigits(unreadCount > 9 ? "9+" : unreadCount)}
                  </span>
                )}
              </button>

              {showNotif && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowNotif(false)}
                  />
                  <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-auto sm:mt-2 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden animate-fade-up">
                    <div className="px-4 py-3 bg-[#0a1628] text-white flex items-center justify-between">
                      <span className="font-bold text-sm">اعلان‌های کارتابل</span>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-xs text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          خواندن همه
                        </button>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-sm text-slate-500">
                          اعلانی وجود ندارد
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            onClick={() => openNotification(n)}
                            className={`w-full text-right p-3.5 hover:bg-slate-50 transition block cursor-pointer ${
                              !n.isRead ? "bg-sky-50/70" : ""
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold text-xs text-slate-900">
                                {n.title}
                              </span>
                              {!n.isRead && (
                                <span className="w-2 h-2 rounded-full bg-sky-600 shrink-0 mt-1" />
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {n.message}
                            </p>
                            <div className="text-[10px] text-slate-400 mt-1.5">
                              {formatJalaliPersian(n.jalaliDateTime)}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={handleLogout}
              className="lg:hidden p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
              aria-label="خروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 lg:p-7 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Floating Mobile Dock */}
      <nav
        style={{
          gridTemplateColumns: `repeat(${
            hasOverflowMobile ? 5 : mobileItems.length
          }, minmax(0, 1fr))`,
        }}
        className="lg:hidden fixed bottom-3 inset-x-3 z-30 bg-[#0a1628]/95 backdrop-blur-xl border border-white/10 rounded-2xl px-1.5 py-2 grid gap-1 shadow-2xl"
      >
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" &&
              item.href !== "/requests/new" &&
              pathname.startsWith(item.href) &&
              !(item.href === "/requests" && pathname === "/requests/new"));
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
                active
                  ? "bg-sky-600 text-white font-bold shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? "text-amber-300" : ""}`} />
              <span className="text-[10px] whitespace-nowrap">{item.shortLabel}</span>
            </Link>
          );
        })}
        {hasOverflowMobile && (
          <button
            type="button"
            onClick={() => setShowMobileMenu(true)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition cursor-pointer ${
              showMobileMenu
                ? "bg-amber-500 text-slate-950 font-bold shadow"
                : isOverflowRouteActive
                  ? "bg-sky-600 text-white font-bold shadow"
                  : "text-amber-300 hover:text-white"
            }`}
          >
            <Menu className={`w-4 h-4 ${isOverflowRouteActive && !showMobileMenu ? "text-amber-300" : ""}`} />
            <span className="text-[10px] whitespace-nowrap">سایر منوها</span>
          </button>
        )}
      </nav>

      {/* Mobile Full Drawer (All Role Menus) */}
      {showMobileMenu && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowMobileMenu(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#0a1628] text-white h-full flex flex-col shadow-2xl animate-fade-up">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={settings?.logoUrl || "/images/company-logo.svg"}
                  alt="لوگو"
                  className="w-10 h-10 rounded-xl bg-white p-1 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-bold text-xs truncate">
                    {settings?.companyName || "شرکت نمونه صنعتی"}
                  </div>
                  <div className="text-[10px] text-amber-300 truncate">
                    {ROLE_LABELS[user.role] || user.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileMenu(false)}
                className="p-1.5 rounded-lg bg-white/10 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 p-3 space-y-1.5 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard" &&
                    item.href !== "/requests/new" &&
                    pathname.startsWith(item.href) &&
                    !(item.href === "/requests" && pathname === "/requests/new"));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setShowMobileMenu(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                      active
                        ? "bg-sky-600 text-white border-r-4 border-amber-400"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-amber-300" : ""}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="p-4 border-t border-white/10 bg-black/20">
              <div className="text-xs font-bold text-white truncate">{user.fullName}</div>
              {user.department && (
                <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                  {user.department.name}
                </div>
              )}
              <button
                onClick={handleLogout}
                className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-red-600/90 hover:bg-red-600 text-xs font-bold text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                خروج از سامانه
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
