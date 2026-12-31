"use client";

import React, { useCallback, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

const NAV_STACK_KEY = "nasr_internal_nav_stack_v1";
const MAX_STACK = 25;

function readStack(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(NAV_STACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeStack(stack: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      NAV_STACK_KEY,
      JSON.stringify(stack.slice(-MAX_STACK))
    );
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Mount once in RootLayout so we reliably know whether the user arrived from
 * another internal page of this app vs opened a URL directly / in a new tab.
 */
export function NavigationHistoryTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname === "/login") return;
    const full =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : pathname;
    const stack = readStack();
    if (stack[stack.length - 1] !== full) {
      stack.push(full);
      writeStack(stack);
    }
  }, [pathname]);

  return null;
}

/**
 * Smart back navigation hook:
 * - Uses `router.back()` when the user navigated here from another internal page.
 * - Falls back cleanly to the logical parent route (`fallbackHref`) when opened directly
 *   (e.g. from a notification, bookmark, new tab, or print window).
 */
export function useSmartBack(fallbackHref: string) {
  const router = useRouter();

  return useCallback(() => {
    if (typeof window === "undefined") {
      router.push(fallbackHref);
      return;
    }

    const stack = readStack();
    const currentFull = `${window.location.pathname}${window.location.search}`;
    const hasInternalPrev =
      stack.length >= 2 &&
      stack[stack.length - 1] === currentFull &&
      stack[stack.length - 2] !== "/login" &&
      !stack[stack.length - 2].startsWith("/login?");

    let sameOriginReferrer = false;
    try {
      if (document.referrer) {
        const refUrl = new URL(document.referrer);
        sameOriginReferrer =
          refUrl.origin === window.location.origin &&
          refUrl.pathname !== "/login" &&
          refUrl.pathname !== window.location.pathname;
      }
    } catch {
      sameOriginReferrer = false;
    }

    if ((hasInternalPrev || sameOriginReferrer) && window.history.length > 1) {
      if (hasInternalPrev) {
        stack.pop();
        writeStack(stack);
      }
      router.back();
      return;
    }

    router.push(fallbackHref);
  }, [fallbackHref, router]);
}

interface SmartBackButtonProps {
  fallbackHref: string;
  label?: string;
  variant?: "default" | "pill" | "inline";
  className?: string;
}

export function SmartBackButton({
  fallbackHref,
  label = "بازگشت",
  variant = "default",
  className = "",
}: SmartBackButtonProps) {
  const goBack = useSmartBack(fallbackHref);

  const baseCls =
    variant === "inline"
      ? "inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-sky-700 transition cursor-pointer"
      : variant === "pill"
      ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 hover:text-slate-900 shadow-xs transition cursor-pointer"
      : "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200/80 text-xs font-bold text-slate-800 transition cursor-pointer";

  return (
    <button
      type="button"
      onClick={goBack}
      className={`${baseCls} ${className}`.trim()}
    >
      <ArrowRight className="w-4 h-4 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
