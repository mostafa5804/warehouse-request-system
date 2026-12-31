"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Flame,
  HelpCircle,
  KeyRound,
  Lock,
  LogIn,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { clearClientSessionCache } from "@/components/AppShell";
import { getTodayFullPersianLabel } from "@/lib/jalali";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot password modal state
  const [showForgot, setShowForgot] = useState(false);
  const [forgotTab, setForgotTab] = useState<"USER_REQUEST" | "ADMIN_RECOVERY">(
    "USER_REQUEST"
  );
  const [fUsername, setFUsername] = useState("");
  const [fCode, setFCode] = useState("");
  const [fNewPass, setFNewPass] = useState("");
  const [fNote, setFNote] = useState("");
  const [fMsg, setFMsg] = useState("");
  const [fErr, setFErr] = useState("");
  const [fBusy, setFBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      clearClientSessionCache();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ورود ناموفق بود");
        return;
      }
      if (data.user?.role === "FINANCE") {
        router.replace("/finance");
      } else {
        router.replace("/dashboard");
      }
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFErr("");
    setFMsg("");
    setFBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: forgotTab,
          username: fUsername,
          recoveryCode: forgotTab === "ADMIN_RECOVERY" ? fCode : undefined,
          newPassword: forgotTab === "ADMIN_RECOVERY" ? fNewPass : undefined,
          phoneOrNote: forgotTab === "USER_REQUEST" ? fNote : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFErr(data.error || "خطا در بازیابی رمز");
      } else {
        setFMsg(data.message);
        if (forgotTab === "ADMIN_RECOVERY") {
          setUsername(fUsername);
          setPassword(fNewPass);
        }
      }
    } catch {
      setFErr("خطا در ارتباط با سرور");
    } finally {
      setFBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#07111f] p-4 relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-industrial-grid" />
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-amber-500/15 blur-3xl" />

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.55)] border border-white/10 animate-fade-up relative z-10">
        {/* Right Hero Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#0c1b30] via-[#102947] to-[#081526] p-7 text-white flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-l from-amber-400 via-sky-400 to-emerald-400" />

          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-amber-300 font-medium">
              <Flame className="w-3.5 h-3.5" />
              {getTodayFullPersianLabel()}
            </div>

            <div className="mt-6 flex items-center gap-3.5">
              <img
                src="/images/company-logo.svg"
                alt="شرکت نمونه صنعتی"
                className="w-16 h-16 bg-white rounded-2xl p-1.5 object-contain shadow-lg shrink-0"
              />
              <div>
                <h1 className="text-lg font-extrabold tracking-tight text-white">
                  شرکت نمونه صنعتی
                </h1>
                <p className="text-xs text-sky-300 mt-0.5 leading-relaxed">
                  پروژه اجرایی نمونه
                </p>
              </div>
            </div>

            <p className="mt-5 text-xs text-slate-300 leading-7">
              سامانه یکپارچه اتوماسیون درخواست کالا، کنترل موجودی انبار، تدارکات و کنترل مالی کارگاه (FM 225-040).
            </p>
          </div>

          <div className="mt-8 space-y-2.5 text-xs text-slate-200">
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>کنترل کامل از ثبت درخواست تا تایید امور مالی</span>
            </div>
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>حریم خصوصی واحدها و امضای دیجیتال رسمی</span>
            </div>
            <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5">
              <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
              <span>تقویم کامل شمسی، گزارش اکسل و چاپ رسمی A4</span>
            </div>
          </div>
        </div>

        {/* Left Form Panel */}
        <div className="lg:col-span-7 bg-white p-6 sm:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="text-xl font-extrabold text-slate-900">ورود به کارتابل سازمانی</h2>
            <p className="text-xs text-slate-500 mt-1">
              نام کاربری و رمز عبور خود را جهت ورود به سامانه وارد نمایید
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                نام کاربری
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  dir="ltr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  required
                  className="w-full pr-10 pl-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent text-left transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                رمز عبور
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  required
                  className="w-full pr-10 pl-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent text-left transition"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
              <label className="flex items-center gap-2 text-slate-700 font-semibold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded accent-sky-700"
                />
                مرا به خاطر بسپار (ذخیره در گوشی)
              </label>

              <button
                type="button"
                onClick={() => {
                  setFUsername(username.trim());
                  setFErr("");
                  setFMsg("");
                  setShowForgot(true);
                }}
                className="text-sky-700 hover:text-sky-900 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                فراموشی رمز عبور؟
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-l from-sky-700 to-sky-900 hover:from-sky-800 hover:to-slate-900 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-sky-900/20 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {loading ? "در حال ورود..." : "ورود به سامانه"}
            </button>
          </form>
        </div>
      </div>

      {/* Forgot Password / Admin Recovery Modal */}
      {showForgot && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 animate-fade-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900">
                بازیابی و بازنشانی رمز عبور
              </h3>
              <button
                type="button"
                onClick={() => setShowForgot(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => {
                  setForgotTab("USER_REQUEST");
                  setFErr("");
                  setFMsg("");
                }}
                className={`py-2 rounded-lg font-bold cursor-pointer ${
                  forgotTab === "USER_REQUEST"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                کاربران واحدها
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotTab("ADMIN_RECOVERY");
                  setFErr("");
                  setFMsg("");
                }}
                className={`py-2 rounded-lg font-bold cursor-pointer ${
                  forgotTab === "ADMIN_RECOVERY"
                    ? "bg-sky-700 text-white shadow-sm"
                    : "text-slate-600"
                }`}
              >
                بازیابی رمز مدیر (Admin)
              </button>
            </div>

            {fErr && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {fErr}
              </div>
            )}
            {fMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                {fMsg}
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">نام کاربری</label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={fUsername}
                  onChange={(e) => setFUsername(e.target.value)}
                  placeholder="username"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-left"
                />
              </div>

              {forgotTab === "ADMIN_RECOVERY" ? (
                <>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      کد بازیابی مدیریت سرور (Recovery Key)
                    </label>
                    <input
                      type="password"
                      required
                      dir="ltr"
                      value={fCode}
                      onChange={(e) => setFCode(e.target.value)}
                      placeholder="کد بازیابی مدیریت"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-left"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      رمز عبور جدید مدیر
                    </label>
                    <input
                      type="password"
                      required
                      dir="ltr"
                      value={fNewPass}
                      onChange={(e) => setFNewPass(e.target.value)}
                      placeholder="حداقل ۴ کاراکتر"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-left"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    شماره تماس یا توضیح برای مدیر سیستم (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={fNote}
                    onChange={(e) => setFNote(e.target.value)}
                    placeholder="مثلاً: لطفاً رمز واحد مکانیک را ریست کنید"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={fBusy}
                className="w-full py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
              >
                {fBusy
                  ? "در حال انجام..."
                  : forgotTab === "ADMIN_RECOVERY"
                  ? "بازنشانی فوری رمز مدیر و فعال‌سازی حساب"
                  : "ارسال درخواست بازنشانی به مدیر سیستم"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
