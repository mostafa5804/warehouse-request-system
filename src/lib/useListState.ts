"use client";

import { useEffect, useRef } from "react";

const STATE_PREFIX = "nasr_list_state_v1:";
const SCROLL_PREFIX = "nasr_list_scroll_v1:";

export function loadSavedListState<T extends Record<string, string>>(
  key: string,
  defaults: T
): T {
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.sessionStorage.getItem(`${STATE_PREFIX}${key}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaults;
    const merged = { ...defaults };
    for (const k of Object.keys(defaults) as Array<keyof T>) {
      if (typeof parsed[k] === "string") {
        merged[k] = parsed[k] as T[keyof T];
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveListState<T extends Record<string, string>>(
  key: string,
  state: T
) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${STATE_PREFIX}${key}`, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

/**
 * Restores vertical scroll position for a list page once its data finishes loading,
 * and saves scroll position automatically so navigating to a detail page and returning
 * lands the user back at their exact previous spot.
 */
export function useScrollRestoration(key: string, ready: boolean) {
  const restoredRef = useRef(false);

  useEffect(() => {
    if (!ready || restoredRef.current || typeof window === "undefined") return;
    restoredRef.current = true;
    try {
      const saved = window.sessionStorage.getItem(`${SCROLL_PREFIX}${key}`);
      const y = saved ? Number(saved) : 0;
      if (Number.isFinite(y) && y > 0) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
        });
      }
    } catch {
      // ignore
    }
  }, [key, ready]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          window.sessionStorage.setItem(
            `${SCROLL_PREFIX}${key}`,
            String(Math.round(window.scrollY))
          );
        } catch {
          // ignore
        }
      }, 150);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [key]);
}
