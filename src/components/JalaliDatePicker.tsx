"use client";

import React, { useState } from "react";
import jalaali from "jalaali-js";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { toJalaliDate, toPersianDigits } from "@/lib/jalali";

const MONTHS = [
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

const WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

interface JalaliDatePickerProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}

export function JalaliDatePicker({
  value,
  onChange,
  placeholder = "انتخاب تاریخ شمسی",
}: JalaliDatePickerProps) {
  const [todayJy, todayJm, todayJd] = toJalaliDate().split("/").map(Number);
  const today = { jy: todayJy, jm: todayJm, jd: todayJd };
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(today.jy);
  const [viewMonth, setViewMonth] = useState(today.jm);

  const monthLen = jalaali.jalaaliMonthLength(viewYear, viewMonth);
  const firstGreg = jalaali.toGregorian(viewYear, viewMonth, 1);
  const firstJsDay = new Date(
    Date.UTC(firstGreg.gy, firstGreg.gm - 1, firstGreg.gd)
  ).getUTCDay();
  // Convert JS weekday (0=Sun..6=Sat) to Persian week index (0=Sat..6=Fri)
  const startOffset = (firstJsDay + 1) % 7;

  function prevMonth() {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function selectDay(day: number) {
    const mm = String(viewMonth).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    onChange(`${viewYear}/${mm}/${dd}`);
    setOpen(false);
  }

  function selectToday() {
    const mm = String(today.jm).padStart(2, "0");
    const dd = String(today.jd).padStart(2, "0");
    setViewYear(today.jy);
    setViewMonth(today.jm);
    onChange(`${today.jy}/${mm}/${dd}`);
    setOpen(false);
  }

  const cells: Array<number | null> = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: monthLen }, (_, i) => i + 1),
  ];

  return (
    <div className="relative">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-700 hover:border-sky-500 transition cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5 text-sky-700" />
            {value ? toPersianDigits(value) : <span className="text-slate-400">{placeholder}</span>}
          </span>
          {value && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              className="p-0.5 rounded hover:bg-red-100 text-slate-400 hover:text-red-600"
              title="پاک کردن"
            >
              <X className="w-3 h-3" />
            </span>
          )}
        </button>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50 animate-fade-up">
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="font-bold text-xs text-slate-900">
                {MONTHS[viewMonth - 1]} {toPersianDigits(viewYear)}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {cells.map((day, idx) => {
                if (!day) return <div key={idx} />;
                const formatted = `${viewYear}/${String(viewMonth).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
                const selected = value === formatted;
                const isToday =
                  viewYear === today.jy && viewMonth === today.jm && day === today.jd;

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => selectDay(day)}
                    className={`h-7 rounded-lg font-semibold transition cursor-pointer ${
                      selected
                        ? "bg-sky-700 text-white shadow"
                        : isToday
                        ? "bg-amber-100 text-amber-900 border border-amber-300"
                        : "hover:bg-slate-100 text-slate-800"
                    }`}
                  >
                    {toPersianDigits(day)}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={selectToday}
                className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
              >
                انتخاب امروز
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[11px] text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
