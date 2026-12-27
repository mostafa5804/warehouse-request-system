"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Send,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function subMatchesPublicKey(sub: PushSubscription, publicKey: string): boolean {
  if (!publicKey) return true;
  const appServerKey = sub.options?.applicationServerKey;
  if (!appServerKey) return true;
  try {
    const existing = new Uint8Array(appServerKey);
    const expected = urlBase64ToUint8Array(publicKey);
    return uint8ArraysEqual(existing, expected);
  } catch {
    return true;
  }
}

export function PushNotificationCard({
  variant = "full",
}: {
  variant?: "full" | "banner";
}) {
  const [supported, setSupported] = useState(false);
  const [isIosNotStandalone, setIsIosNotStandalone] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribedOnThisDevice, setSubscribedOnThisDevice] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [pushEnabled, setPushEnabled] = useState(true);
  const [pushSoundEnabled, setPushSoundEnabled] = useState(true);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [dismissed, setDismissed] = useState(false);

  const checkStatus = useCallback(async () => {
    if (typeof window === "undefined") return;

    const ua = navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      // @ts-expect-error iOS Safari standalone property
      Boolean(navigator.standalone);
    setIsIosNotStandalone(isIos && !isStandalone);

    const hasPush =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(hasPush);

    if (hasPush) {
      setPermission(Notification.permission);
    }

    try {
      let serverPublicKey = "";
      let serverSubCount = 0;
      let serverEndpoints: string[] | null = null;

      const res = await fetch("/api/push/subscribe");
      if (res.ok) {
        const data = await res.json();
        serverPublicKey = data.publicKey || "";
        serverSubCount = data.subscriptionCount || 0;
        if (Array.isArray(data.endpoints)) {
          serverEndpoints = data.endpoints;
        }
        setPublicKey(serverPublicKey);
        setPushEnabled(data.pushEnabled ?? true);
        setPushSoundEnabled(data.pushSoundEnabled ?? true);
        setSubscriptionCount(serverSubCount);
      }

      if (hasPush) {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const existingSub = await reg.pushManager.getSubscription();
        if (!existingSub) {
          setSubscribedOnThisDevice(false);
        } else if (!subMatchesPublicKey(existingSub, serverPublicKey)) {
          // VAPID key rotated; drop stale browser subscription so user can cleanly re-subscribe
          await existingSub.unsubscribe().catch(() => {});
          setSubscribedOnThisDevice(false);
        } else if (serverEndpoints !== null) {
          setSubscribedOnThisDevice(serverEndpoints.includes(existingSub.endpoint));
        } else {
          setSubscribedOnThisDevice(serverSubCount > 0);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (variant === "banner") {
      try {
        if (localStorage.getItem("nasr_push_banner_dismissed") === "1") {
          setDismissed(true);
        }
      } catch {
        // ignore
      }
    }
    checkStatus();
  }, [checkStatus, variant]);

  async function handleEnableDevice() {
    setErr("");
    setMsg("");
    if (!supported) {
      setErr(
        isIosNotStandalone
          ? "در آیفون ابتدا سایت را با گزینه Add to Home Screen روی صفحه اصلی نصب کنید و از آیکون نصب‌شده وارد شوید."
          : "مرورگر فعلی از نوتیفیکیشن مستقیم پشتیبانی نمی‌کند."
      );
      return;
    }

    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setErr(
          "مجوز نوتیفیکیشن تایید نشد. لطفاً از تنظیمات مرورگر/گوشی مجوز اعلان سایت را فعال کنید."
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let keyToUse = publicKey;
      if (!keyToUse) {
        const keyRes = await fetch("/api/push/subscribe");
        if (keyRes.ok) {
          const keyData = await keyRes.json();
          keyToUse = keyData.publicKey || "";
          if (keyToUse) setPublicKey(keyToUse);
        }
      }

      let sub = await reg.pushManager.getSubscription();
      if (sub && keyToUse && !subMatchesPublicKey(sub, keyToUse)) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
      if (!sub) {
        if (!keyToUse) {
          setErr("کلید امنیتی اعلان از سرور دریافت نشد. صفحه را رفرش کنید.");
          return;
        }
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyToUse) as BufferSource,
        });
      }

      const jsonSub = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jsonSub),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت اشتراک گوشی");
      } else {
        setSubscribedOnThisDevice(true);
        setPushEnabled(true);
        setSubscriptionCount(data.subscriptionCount || 1);
        setMsg("نوتیفیکیشن مستقیم روی این گوشی با موفقیت فعال شد.");
      }
    } catch (e) {
      console.error(e);
      setErr("خطا در فعال‌سازی نوتیفیکیشن گوشی. اتصال اینترنت را بررسی کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableDevice() {
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      let endpoint = "";
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }
      const res = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      if (res.ok) {
        const data = await res.json();
        setSubscribedOnThisDevice(false);
        setSubscriptionCount(data.subscriptionCount || 0);
        setMsg("نوتیفیکیشن روی این گوشی غیرفعال شد.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePreference(
    field: "pushEnabled" | "pushSoundEnabled",
    nextVal: boolean
  ) {
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: nextVal }),
      });
      if (res.ok) {
        const data = await res.json();
        setPushEnabled(data.pushEnabled);
        setPushSoundEnabled(data.pushSoundEnabled);
        setMsg("تنظیمات اعلان با موفقیت ذخیره شد.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTest() {
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ارسال اعلان تستی");
      } else {
        setMsg(data.message || "اعلان تستی ارسال شد.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) return null;

  if (variant === "banner") {
    if (dismissed || subscribedOnThisDevice || !supported || permission === "denied") {
      return null;
    }
    return (
      <div className="bg-gradient-to-l from-sky-50 to-amber-50 border border-sky-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="text-xs space-y-0.5">
            <div className="font-extrabold text-slate-900">
              دریافت آنی نوتیفیکیشن درخواست‌ها مستقیم روی گوشی
            </div>
            <div className="text-slate-600">
              با فعال‌سازی اعلان وب‌اپ، حتی هنگام بسته بودن برنامه (و بلافاصله پس از اتصال اینترنت) پیام‌ها با صدا در نوار اعلان گوشی نمایش داده می‌شوند.
            </div>
            {err && <div className="text-red-600 font-bold pt-1">{err}</div>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleEnableDevice}
            className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold shadow-sm cursor-pointer"
          >
            {busy ? "در حال فعال‌سازی..." : "فعال‌سازی اعلان گوشی"}
          </button>
          <button
            type="button"
            onClick={() => {
              setDismissed(true);
              try {
                localStorage.setItem("nasr_push_banner_dismissed", "1");
              } catch {
                // ignore
              }
            }}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-white/70 cursor-pointer"
            title="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Full settings card for Profile page
  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-sm text-slate-900">
              تنظیمات نوتیفیکیشن مستقیم گوشی (وب‌اپ / PWA)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              نمایش اعلان با متن کامل در نوار بالای گوشی حتی در حالت بسته بودن برنامه
            </p>
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
            subscribedOnThisDevice && pushEnabled
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-slate-100 text-slate-600 border-slate-200"
          }`}
        >
          {subscribedOnThisDevice && pushEnabled
            ? `فعال (${toPersianDigits(subscriptionCount)} دستگاه)`
            : "غیرفعال روی این گوشی"}
        </span>
      </div>

      {isIosNotStandalone && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-6">
          <strong>راهنمای گوشی آیفون (iOS):</strong> برای دریافت نوتیفیکیشن مستقیم، ابتدا از منوی Share مرورگر Safari گزینه <strong>Add to Home Screen</strong> را بزنید و سپس وب‌اپ را از آیکون صفحه اصلی باز کرده و دکمه فعال‌سازی زیر را لمس کنید.
        </div>
      )}

      {err && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg}
        </div>
      )}

      {/* Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div className="flex items-center gap-2">
            {pushEnabled ? (
              <Bell className="w-4 h-4 text-emerald-600" />
            ) : (
              <BellOff className="w-4 h-4 text-slate-400" />
            )}
            <div>
              <div className="font-bold text-slate-800">دریافت اعلان مستقیم گوشی</div>
              <div className="text-[10px] text-slate-500">
                {pushEnabled ? "اعلان‌ها ارسال می‌شوند" : "اعلان گوشی متوقف شده"}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            disabled={busy}
            checked={pushEnabled}
            onChange={(e) => handleTogglePreference("pushEnabled", e.target.checked)}
            className="w-4 h-4 accent-emerald-600 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div className="flex items-center gap-2">
            {pushSoundEnabled ? (
              <Volume2 className="w-4 h-4 text-sky-600" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            <div>
              <div className="font-bold text-slate-800">صدای اعلان و ویبره</div>
              <div className="text-[10px] text-slate-500">
                {pushSoundEnabled ? "با صدا و ویبره" : "بی‌صدا (Silent)"}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            disabled={busy}
            checked={pushSoundEnabled}
            onChange={(e) =>
              handleTogglePreference("pushSoundEnabled", e.target.checked)
            }
            className="w-4 h-4 accent-sky-600 cursor-pointer"
          />
        </label>
      </div>

      {/* Device Actions */}
      <div className="flex items-center gap-2.5 flex-wrap pt-1">
        {!subscribedOnThisDevice ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleEnableDevice}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-extrabold shadow-sm cursor-pointer"
          >
            <BellRing className="w-4 h-4" />
            {busy ? "در حال فعال‌سازی..." : "فعال‌سازی اعلان روی این گوشی"}
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleSendTest}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold shadow-sm cursor-pointer"
            >
              <Send className="w-4 h-4" />
              ارسال اعلان تستی به گوشی
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDisableDevice}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 hover:bg-red-50 font-bold cursor-pointer"
            >
              <BellOff className="w-4 h-4" />
              لغو اتصال این گوشی
            </button>
          </>
        )}
      </div>

      <p className="text-[10px] text-slate-500 leading-5">
        نکته: در صورت قطع بودن اینترنت گوشی، پیام‌ها توسط سرویس اعلان تا ۲۴ ساعت نگه‌داری شده و به محض اتصال مجدد اینترنت به‌صورت خودکار نمایش داده می‌شوند. همچنین در صورت ثبت Chat ID «بله»، اعلان‌ها به‌طور همزمان در بله نیز ارسال می‌گردند.
      </p>
    </div>
  );
}
