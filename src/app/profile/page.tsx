"use client";

import React, { useEffect, useState } from "react";
import { Bell, ExternalLink, HelpCircle, Save } from "lucide-react";
import {
  AppShell,
  AuthUser,
  updateClientSessionUser,
} from "@/components/AppShell";
import { PushNotificationCard } from "@/components/PushNotificationCard";
import { SignaturePad } from "@/components/SignaturePad";
import { ROLE_LABELS } from "@/lib/constants";

export default function ProfilePage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [messengerChatId, setMessengerChatId] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then(async (r) => {
        if (!r.ok) {
          throw new Error("خطا در دریافت اطلاعات پروفایل");
        }
        return r.json();
      })
      .then((d) => {
        if (cancelled) return;
        if (d?.user) {
          setUser(d.user);
          setSignature(d.user.signatureDataUrl || null);
          setPhone(d.user.phone || "");
          setMessengerChatId(d.user.messengerChatId || "");
        } else {
          setLoadError("اطلاعات کاربری یافت نشد.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError("خطا در ارتباط با سرور برای دریافت اطلاعات پروفایل.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setError("");
    try {
      const payload: Record<string, unknown> = {
        signatureDataUrl: signature,
        phone: phone.trim() || null,
        messengerChatId: messengerChatId.trim() || null,
      };
      if (newPassword.trim()) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword.trim();
      }
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در ذخیره اطلاعات");
      } else {
        const updatedPatch: Partial<AuthUser> = {
          ...(data.user || {}),
          signatureDataUrl:
            data.user?.signatureDataUrl !== undefined
              ? data.user.signatureDataUrl
              : signature,
          phone:
            data.user?.phone !== undefined ? data.user.phone : phone.trim() || null,
          messengerChatId:
            data.user?.messengerChatId !== undefined
              ? data.user.messengerChatId
              : messengerChatId.trim() || null,
        };
        setUser((prev) => (prev ? { ...prev, ...updatedPatch } : prev));
        updateClientSessionUser(updatedPatch);
        setMsg("پروفایل و امضای دیجیتال با موفقیت ذخیره شد.");
        setCurrentPassword("");
        setNewPassword("");
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً اتصال اینترنت را بررسی کرده و دوباره تلاش کنید.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title="پروفایل کاربری و امضای دیجیتال">
      {loading ? (
        <div className="max-w-2xl mx-auto space-y-5 animate-pulse">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="h-5 w-48 bg-slate-200 rounded-lg" />
            <div className="h-4 w-32 bg-slate-100 rounded-lg" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="h-10 bg-slate-100 rounded-xl" />
              <div className="h-10 bg-slate-100 rounded-xl" />
            </div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="h-5 w-64 bg-slate-200 rounded-lg" />
            <div className="h-36 bg-slate-100 rounded-xl" />
          </div>
        </div>
      ) : loadError ? (
        <div className="max-w-2xl mx-auto p-5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold text-center">
          {loadError}
        </div>
      ) : (
        user && (
          <form onSubmit={handleSave} className="max-w-2xl mx-auto space-y-5">
            {error && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {error}
              </div>
            )}
            {msg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                {msg}
              </div>
            )}

            <PushNotificationCard variant="full" />

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs">
              <div className="font-bold text-base text-slate-900">{user.fullName}</div>
              <div className="text-sky-700 font-semibold">
                {ROLE_LABELS[user.role] || user.role}
                {user.department ? ` — ${user.department.name}` : ""}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">شماره موبایل</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Chat ID بله (جهت دریافت اعلان فوری)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={messengerChatId}
                    onChange={(e) => setMessengerChatId(e.target.value)}
                    placeholder="مثلاً: 1234567890"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                  />
                </div>
              </div>

              {/* راهنمای کوتاه و مفید اتصال به ربات بله */}
              <div className="mt-3 p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-extrabold text-sky-950 flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-sky-700" />
                    راهنمای سریع فعال‌سازی اعلان در پیام‌رسان «بله»
                  </div>
                  <a
                    href="https://ble.ir/your_warehouse_bot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-sm transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    باز کردن ربات در بله (@your_warehouse_bot)
                  </a>
                </div>

                <ol className="space-y-1.5 text-slate-700 leading-relaxed list-decimal list-inside">
                  <li>
                    <strong>باز کردن ربات:</strong> روی دکمه سبز بالا کلیک کنید یا آیدی{" "}
                    <span
                      dir="ltr"
                      className="font-mono font-bold text-sky-900 bg-white px-1.5 py-0.5 rounded border border-sky-200"
                    >
                      @your_warehouse_bot
                    </span>{" "}
                    را در بله جستجو کرده و دکمه <strong>شروع (Start)</strong> را بزنید.
                  </li>
                  <li>
                    <strong>پیدا کردن Chat ID عددی:</strong> از ربات‌های نمایش شناسه در بله (مثل{" "}
                    <span dir="ltr" className="font-mono font-semibold text-slate-800">
                      @userinfobot
                    </span>
                    ) عدد شناسه کاربری خود را بگیرید؛ یا پس از استارت زدن ربات، به{" "}
                    <strong>مدیر سیستم</strong> اطلاع دهید تا شناسه را برایتان ثبت کند.
                  </li>
                  <li>
                    <strong>ثبت و ذخیره:</strong> عدد را در کادر «Chat ID بله» بالا وارد کرده و دکمه{" "}
                    <strong>ذخیره تغییرات پروفایل</strong> را بزنید.
                  </li>
                </ol>

                <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  تا زمانی که ربات را در بله استارت نزنید، امکان ارسال پیام خودکار برای شما وجود ندارد.
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <h2 className="font-bold text-sm text-slate-800">
                امضای دیجیتال رسمی (درج خودکار در کادر امضای فرم‌های چاپی)
              </h2>
              <SignaturePad value={signature} onChange={setSignature} />
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs">
              <h2 className="font-bold text-sm text-slate-800">تغییر رمز عبور (اختیاری)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  dir="ltr"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="رمز عبور فعلی"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
                <input
                  type="password"
                  dir="ltr"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="رمز عبور جدید (حداقل ۴ کاراکتر)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold text-sm shadow cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "در حال ذخیره..." : "ذخیره تغییرات پروفایل"}
            </button>
          </form>
        )
      )}
    </AppShell>
  );
}
