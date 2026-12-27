"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Edit3,
  History,
  Landmark,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { FinanceAuditModal } from "@/components/FinanceAuditModal";
import { JalaliDatePicker } from "@/components/JalaliDatePicker";
import {
  DAILY_WAGE_STATUS_COLORS,
  DAILY_WAGE_STATUS_LABELS,
} from "@/lib/constants";
import {
  formatJalaliPersian,
  formatMoneyFa,
  formatNumberFa,
  toEnglishDigits,
  toJalaliDate,
  toPersianDigits,
} from "@/lib/jalali";
import {
  formatShebaDisplay,
  normalizeNationalCode,
  validateNationalCode,
  validateSheba,
} from "@/lib/iran-validator";

export interface DailyWageRow {
  id: string;
  formNumber: string;
  documentCode: string;
  jalaliDate: string;
  workerFullName: string;
  nationalCode: string | null;
  workDays: number;
  fromJalaliDate: string;
  toJalaliDate: string;
  dailyWage: number;
  projectName: string;
  totalAmount: number;
  taxPercent: number;
  taxAmount: number;
  netPayable: number;
  shebaNumber: string;
  bankName: string | null;
  paymentMethod: string | null;
  payerName: string | null;
  supervisorName: string | null;
  approvedJalaliDate: string | null;
  paidJalaliDate: string | null;
  status: string;
  notes: string | null;
  purchaseRequestId?: string | null;
  createdById: string;
  createdBy: { id: string; fullName: string };
  approvedBy?: { id: string; fullName: string } | null;
  paidBy?: { id: string; fullName: string } | null;
}

const PAYMENT_METHOD_OPTIONS = [
  "واریز به شبا (پایا/ساتنا)",
  "کارت‌به‌کارت",
  "چک",
  "نقدی",
];

export function DailyWageTab({
  userRole,
  currentUserId,
  userFullName = "",
  projectName = "",
  openNewOnMount = false,
}: {
  userRole: string;
  currentUserId?: string;
  userFullName?: string;
  projectName?: string;
  openNewOnMount?: boolean;
}) {
  const [list, setList] = useState<DailyWageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(openNewOnMount);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [auditTarget, setAuditTarget] = useState<{
    entityId: string;
    title: string;
  } | null>(null);

  // Fallback current user info if parent doesn't pass currentUserId / userFullName
  const [meId, setMeId] = useState(currentUserId || "");
  const [meFullName, setMeFullName] = useState(userFullName || "");

  useEffect(() => {
    if (currentUserId) setMeId(currentUserId);
    if (userFullName) setMeFullName(userFullName);
  }, [currentUserId, userFullName]);

  useEffect(() => {
    if (currentUserId && userFullName) return;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user?.id && !currentUserId) setMeId(d.user.id);
        if (d?.user?.fullName && !userFullName) setMeFullName(d.user.fullName);
      })
      .catch(() => {});
  }, [currentUserId, userFullName]);

  const isManager = ["ADMIN", "SITE_SUPERVISOR"].includes(userRole);
  const isPrivileged = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(userRole);

  // New form fields
  const todayDefault = useMemo(() => toJalaliDate(), []);
  const [workerFullName, setWorkerFullName] = useState("");
  const [nationalCode, setNationalCode] = useState("");
  const [formProjectName, setFormProjectName] = useState(projectName);
  const [workDays, setWorkDays] = useState("");
  const [fromJalaliDate, setFromJalaliDate] = useState(todayDefault);
  const [toJalaliDateVal, setToJalaliDateVal] = useState(todayDefault);
  const [dailyWage, setDailyWage] = useState("");
  const [shebaNumber, setShebaNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [autoApprove, setAutoApprove] = useState(isManager);

  useEffect(() => {
    if (projectName && !formProjectName) {
      setFormProjectName(projectName);
    }
  }, [projectName, formProjectName]);

  // Edit modal fields
  const [editRow, setEditRow] = useState<DailyWageRow | null>(null);
  const [eWorkerFullName, setEWorkerFullName] = useState("");
  const [eNationalCode, setENationalCode] = useState("");
  const [eProjectName, setEProjectName] = useState("");
  const [eWorkDays, setEWorkDays] = useState("");
  const [eFromDate, setEFromDate] = useState("");
  const [eToDate, setEToDate] = useState("");
  const [eDailyWage, setEDailyWage] = useState("");
  const [eShebaNumber, setEShebaNumber] = useState("");
  const [ePaymentMethod, setEPaymentMethod] = useState("");
  const [ePayerName, setEPayerName] = useState("");
  const [eNotes, setENotes] = useState("");

  // Supervisor Approve-with-Adjustment modal
  const [approveRow, setApproveRow] = useState<DailyWageRow | null>(null);
  const [aWorkDays, setAWorkDays] = useState("");
  const [aDailyWage, setADailyWage] = useState("");
  const [aNotes, setANotes] = useState("");

  // Pay modal fields
  const [payRow, setPayRow] = useState<DailyWageRow | null>(null);
  const [payMethod, setPayMethod] = useState(PAYMENT_METHOD_OPTIONS[0]);
  const [payerName, setPayerName] = useState("");
  const [payNotes, setPayNotes] = useState("");

  // Live validations & auto-calculation for New Form
  const newShebaResult = useMemo(() => validateSheba(shebaNumber), [shebaNumber]);
  const newCleanNationalCode = useMemo(
    () => normalizeNationalCode(nationalCode),
    [nationalCode]
  );
  const newNationalCodeValid = useMemo(
    () =>
      newCleanNationalCode.length === 10 &&
      validateNationalCode(newCleanNationalCode),
    [newCleanNationalCode]
  );
  const newWorkDaysNum = Number(toEnglishDigits(workDays)) || 0;
  const newDailyWageNum = Number(toEnglishDigits(dailyWage)) || 0;
  const newTotalAmount = useMemo(
    () =>
      newWorkDaysNum > 0 && newDailyWageNum > 0
        ? Math.round(newWorkDaysNum * newDailyWageNum)
        : 0,
    [newWorkDaysNum, newDailyWageNum]
  );

  // Live validations & auto-calculation for Edit Form
  const editShebaResult = useMemo(() => validateSheba(eShebaNumber), [eShebaNumber]);
  const editCleanNationalCode = useMemo(
    () => normalizeNationalCode(eNationalCode),
    [eNationalCode]
  );
  const editNationalCodeValid = useMemo(
    () =>
      editCleanNationalCode.length === 10 &&
      validateNationalCode(editCleanNationalCode),
    [editCleanNationalCode]
  );
  const editWorkDaysNum = Number(toEnglishDigits(eWorkDays)) || 0;
  const editDailyWageNum = Number(toEnglishDigits(eDailyWage)) || 0;
  const editTotalAmount = useMemo(
    () =>
      editWorkDaysNum > 0 && editDailyWageNum > 0
        ? Math.round(editWorkDaysNum * editDailyWageNum)
        : 0,
    [editWorkDaysNum, editDailyWageNum]
  );

  const approveWorkDaysNum = Number(toEnglishDigits(aWorkDays)) || 0;
  const approveDailyWageNum = Number(toEnglishDigits(aDailyWage)) || 0;
  const approveTotalAmount = useMemo(
    () =>
      approveWorkDaysNum > 0 && approveDailyWageNum > 0
        ? Math.round(approveWorkDaysNum * approveDailyWageNum)
        : 0,
    [approveWorkDaysNum, approveDailyWageNum]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/finance/daily-wages");
      if (res.ok) {
        const d = await res.json();
        setList(d.dailyWages || []);
      } else {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "خطا در دریافت لیست فرم‌های دستمزد روزمزد");
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c = {
      ALL: list.length,
      PENDING_SUPERVISOR: 0,
      APPROVED: 0,
      PAID: 0,
      REJECTED: 0,
    };
    for (const d of list) {
      if (d.status in c) c[d.status as keyof typeof c]++;
    }
    return c;
  }, [list]);

  const filteredList = useMemo(() => {
    const qClean = toEnglishDigits(searchQ.trim()).toLowerCase();
    return list.filter((d) => {
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      if (!qClean) return true;
      return (
        d.formNumber.toLowerCase().includes(qClean) ||
        d.workerFullName.toLowerCase().includes(qClean) ||
        (d.nationalCode || "").toLowerCase().includes(qClean) ||
        d.projectName.toLowerCase().includes(qClean) ||
        d.shebaNumber.toLowerCase().includes(qClean) ||
        (d.bankName || "").toLowerCase().includes(qClean)
      );
    });
  }, [list, statusFilter, searchQ]);

  const filteredTotalAmount = useMemo(
    () => filteredList.reduce((sum, d) => sum + (d.totalAmount || 0), 0),
    [filteredList]
  );

  function copySheba(id: string, sheba: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(sheba).catch(() => {});
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newShebaResult.valid) {
      setErr(newShebaResult.error || "شماره شبا نامعتبر است.");
      return;
    }
    if (!newNationalCodeValid) {
      setErr("کد ملی واردشده نامعتبر است.");
      return;
    }
    if (!fromJalaliDate || !toJalaliDateVal) {
      setErr("انتخاب تاریخ شروع و پایان کارکرد الزامی است.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/finance/daily-wages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerFullName,
          nationalCode: newCleanNationalCode || null,
          projectName: formProjectName,
          workDays: newWorkDaysNum,
          fromJalaliDate,
          toJalaliDate: toJalaliDateVal,
          dailyWage: newDailyWageNum,
          shebaNumber: newShebaResult.normalized,
          notes: notes.trim() || null,
          autoApprove,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت فرم دستمزد روزمزد");
      } else {
        setShowNew(false);
        setWorkerFullName("");
        setNationalCode("");
        setWorkDays("");
        setDailyWage("");
        setShebaNumber("");
        setNotes("");
        setMsg(`فرم دستمزد کارگر روزمزد ${data.dailyWage.formNumber} ثبت شد.`);
        await load();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(d: DailyWageRow) {
    setEditRow(d);
    setEWorkerFullName(d.workerFullName);
    setENationalCode(d.nationalCode || "");
    setEProjectName(d.projectName);
    setEWorkDays(String(d.workDays));
    setEFromDate(d.fromJalaliDate);
    setEToDate(d.toJalaliDate);
    setEDailyWage(String(d.dailyWage));
    setEShebaNumber(d.shebaNumber);
    setEPaymentMethod(d.paymentMethod || "");
    setEPayerName(d.payerName || "");
    setENotes(d.notes || "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editRow) return;
    if (!editShebaResult.valid) {
      setErr(editShebaResult.error || "شماره شبا نامعتبر است.");
      return;
    }
    if (!editNationalCodeValid) {
      setErr("کد ملی واردشده نامعتبر است.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/daily-wages/${editRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EDIT",
          workerFullName: eWorkerFullName,
          nationalCode: editCleanNationalCode || null,
          projectName: eProjectName,
          workDays: editWorkDaysNum,
          fromJalaliDate: eFromDate,
          toJalaliDate: eToDate,
          dailyWage: editDailyWageNum,
          shebaNumber: editShebaResult.normalized,
          ...(isManager && editRow.status === "PAID"
            ? {
                paymentMethod: ePaymentMethod.trim() || null,
                payerName: ePayerName.trim() || null,
              }
            : {}),
          notes: eNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ویرایش فرم دستمزد روزمزد");
      } else {
        setEditRow(null);
        setMsg(`فرم دستمزد روزمزد ${editRow.formNumber} با موفقیت ویرایش شد.`);
        await load();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  }

  function openApproveModal(d: DailyWageRow) {
    setApproveRow(d);
    setAWorkDays(String(d.workDays));
    setADailyWage(String(d.dailyWage));
    setANotes(d.notes || "");
  }

  async function handleConfirmApprove(e: React.FormEvent) {
    e.preventDefault();
    if (!approveRow) return;
    if (approveWorkDaysNum <= 0 || approveDailyWageNum <= 0) {
      setErr("تعداد روز کارکرد و مزد روزانه باید بیشتر از صفر باشد.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/daily-wages/${approveRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          workDays: approveWorkDaysNum,
          dailyWage: approveDailyWageNum,
          notes: aNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در تایید فرم دستمزد روزمزد");
      } else {
        setApproveRow(null);
        setMsg(
          `فرم دستمزد روزمزد ${approveRow.formNumber} با مبلغ ${formatMoneyFa(
            approveTotalAmount
          )} تایید و به امور مالی ارجاع شد.`
        );
        await load();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  }

  async function handleSupervisorAction(id: string, action: "APPROVE" | "REJECT") {
    let rejectNote: string | undefined;
    if (action === "REJECT") {
      const entered = window.prompt("علت رد فرم دستمزد روزمزد را وارد کنید (اختیاری):");
      if (entered === null) return;
      rejectNote = entered.trim() || undefined;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/daily-wages/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(rejectNote !== undefined ? { notes: rejectNote } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت عملیات");
      } else {
        setMsg(
          action === "APPROVE"
            ? "فرم دستمزد روزمزد تایید و به امور مالی ارجاع شد."
            : "فرم دستمزد روزمزد رد شد."
        );
        await load();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  }

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!payRow) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/daily-wages/${payRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PAY",
          paymentMethod: payMethod,
          payerName: payerName.trim() || meFullName,
          notes: payNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت پرداخت مالی");
      } else {
        setPayRow(null);
        setPayNotes("");
        setMsg(`پرداخت فرم ${payRow.formNumber} با موفقیت ثبت و برگه خرید صادر شد.`);
        await load();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(d: DailyWageRow) {
    if (
      !window.confirm(
        `آیا از حذف کامل فرم دستمزد روزمزد ${d.formNumber} («${d.workerFullName}») مطمئن هستید؟`
      )
    ) {
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/daily-wages/${d.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error || "خطا در حذف فرم دستمزد روزمزد");
      } else {
        setMsg(`فرم دستمزد روزمزد ${d.formNumber} حذف شد.`);
        await load();
      }
    } catch {
      setErr("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
          <span>{err}</span>
          <button type="button" onClick={() => setErr("")} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg("")} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs text-slate-600 font-bold">
          فرم‌های دستمزد کارگران روزمزد (کد سند FM16) — صحت‌سنجی هوشمند شماره شبا
        </div>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          ثبت فرم دستمزد روزمزد (FM16)
        </button>
      </div>

      {/* Search, Status Filters & Totals Banner */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="جستجو بر اساس شماره فرم، نام کارگر، کد ملی، پروژه، شبا یا بانک..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs shrink-0">
            <span className="text-slate-600">جمع کل مبالغ نمایش‌داده‌شده: </span>
            <strong className="text-emerald-800 text-sm">
              {formatMoneyFa(filteredTotalAmount)}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "ALL", label: "همه", activeCls: "bg-slate-900 text-white" },
            {
              key: "PENDING_SUPERVISOR",
              label: "منتظر تایید سرپرست",
              activeCls: "bg-amber-500 text-slate-950",
            },
            {
              key: "APPROVED",
              label: "منتظر پرداخت مالی",
              activeCls: "bg-sky-700 text-white",
            },
            {
              key: "PAID",
              label: "پرداخت‌شده‌ها",
              activeCls: "bg-emerald-600 text-white",
            },
            { key: "REJECTED", label: "ردشده", activeCls: "bg-red-600 text-white" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                statusFilter === f.key
                  ? f.activeCls
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {f.label} ({toPersianDigits(counts[f.key as keyof typeof counts] ?? 0)})
            </button>
          ))}
        </div>
      </div>

      {/* Cards List */}
      {loading ? (
        <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          در حال بارگذاری...
        </div>
      ) : filteredList.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
          هیچ فرم دستمزد روزمزدی با این فیلتر یافت نشد.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredList.map((d) => {
            const canEdit =
              isManager ||
              (Boolean(meId) &&
                d.createdById === meId &&
                d.status === "PENDING_SUPERVISOR");
            return (
              <div
                key={d.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-slate-900">
                      {toPersianDigits(d.formNumber)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        DAILY_WAGE_STATUS_COLORS[d.status] || "bg-slate-100"
                      }`}
                    >
                      {DAILY_WAGE_STATUS_LABELS[d.status] || d.status}
                    </span>
                    <span className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                      {formatMoneyFa(d.totalAmount)}
                    </span>
                  </div>

                  <div className="text-slate-700 font-semibold">
                    کارگر: <strong>{d.workerFullName}</strong>
                    {d.nationalCode
                      ? ` (کد ملی: ${toPersianDigits(d.nationalCode)})`
                      : ""}{" "}
                    • {formatNumberFa(d.workDays)} روز × {formatNumberFa(d.dailyWage)}{" "}
                    ریال
                  </div>

                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>پروژه: {d.projectName}</span>
                    <span>
                      بازه: {formatJalaliPersian(d.fromJalaliDate)} لغایت{" "}
                      {formatJalaliPersian(d.toJalaliDate)}
                    </span>
                    <span>ثبت: {formatJalaliPersian(d.jalaliDate)}</span>
                    {d.createdBy?.fullName && (
                      <span>ثبت‌کننده: {d.createdBy.fullName}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap pt-0.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700">
                      <Landmark className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span dir="ltr" className="font-mono tracking-wide">
                        {formatShebaDisplay(d.shebaNumber)}
                      </span>
                      {d.bankName && (
                        <span className="text-emerald-700">({d.bankName})</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => copySheba(d.id, d.shebaNumber)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold cursor-pointer"
                      title="کپی شماره شبا"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === d.id ? "کپی شد" : "کپی شبا"}
                    </button>
                    {d.status === "PAID" && d.paymentMethod && (
                      <span className="text-[11px] text-emerald-700 font-semibold">
                        پرداخت: {d.paymentMethod}
                        {d.payerName ? ` (توسط ${d.payerName})` : ""}
                      </span>
                    )}
                  </div>
                  {d.notes && (
                    <div
                      className={`mt-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                        d.status === "REJECTED"
                          ? "bg-red-50 border-red-200 text-red-800"
                          : "bg-sky-50 border-sky-200 text-sky-900"
                      }`}
                    >
                      <strong>
                        {d.status === "REJECTED"
                          ? "علت رد / یادداشت سرپرست: "
                          : "یادداشت / توضیحات: "}
                      </strong>
                      {d.notes}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {d.status === "PENDING_SUPERVISOR" && isManager && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openApproveModal(d)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        تایید سرپرست
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSupervisorAction(d.id, "REJECT")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        رد
                      </button>
                    </>
                  )}

                  {d.status === "APPROVED" && isPrivileged && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setPayRow(d);
                        setPayMethod(PAYMENT_METHOD_OPTIONS[0]);
                        setPayerName(meFullName);
                        setPayNotes(d.notes || "");
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      ثبت پرداخت مالی
                    </button>
                  )}

                  {isPrivileged && d.purchaseRequestId && (
                    <Link
                      href={`/purchases/${d.purchaseRequestId}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-bold"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      برگه خرید
                    </Link>
                  )}

                  <Link
                    href={`/finance/daily-wages/${d.id}/print`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    چاپ FM16
                  </Link>

                  <button
                    type="button"
                    onClick={() =>
                      setAuditTarget({
                        entityId: d.formNumber,
                        title: `فرم دستمزد روزمزد ${toPersianDigits(d.formNumber)} (${d.workerFullName})`,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    تاریخچه
                  </button>

                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditModal(d)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      ویرایش
                    </button>
                  )}

                  {isManager && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(d)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Daily Wage Modal (FM16) */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-3xl max-w-xl w-full p-5 space-y-3.5 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ثبت فرم دستمزد کارگران روزمزد (FM16)
              </h3>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  نام و نام خانوادگی کارگر *
                </label>
                <input
                  type="text"
                  required
                  value={workerFullName}
                  onChange={(e) => setWorkerFullName(e.target.value)}
                  placeholder="نام و نام خانوادگی..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  کد ملی *
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  maxLength={12}
                  value={nationalCode}
                  onChange={(e) => setNationalCode(e.target.value)}
                  placeholder="0012345678"
                  className={`w-full px-3 py-2 rounded-xl border text-left font-mono ${
                    newCleanNationalCode.length === 0
                      ? "border-slate-300"
                      : newNationalCodeValid
                      ? "border-emerald-400 bg-emerald-50/40"
                      : "border-red-400 bg-red-50/40"
                  }`}
                />
                {newCleanNationalCode.length > 0 && (
                  <p
                    className={`mt-1 text-[10px] font-bold flex items-center gap-1 ${
                      newNationalCodeValid ? "text-emerald-700" : "text-red-600"
                    }`}
                  >
                    {newNationalCodeValid ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> کد ملی معتبر است
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3 h-3" /> کد ملی ۱۰ رقمی نامعتبر است
                      </>
                    )}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  نام پروژه *
                </label>
                <input
                  type="text"
                  required
                  value={formProjectName}
                  onChange={(e) => setFormProjectName(e.target.value)}
                  placeholder="نام پروژه یا کارگاه..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  از تاریخ *
                </label>
                <JalaliDatePicker
                  value={fromJalaliDate}
                  onChange={setFromJalaliDate}
                  placeholder="انتخاب تاریخ شروع"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  لغایت *
                </label>
                <JalaliDatePicker
                  value={toJalaliDateVal}
                  onChange={setToJalaliDateVal}
                  placeholder="انتخاب تاریخ پایان"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تعداد روز کارکرد *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  dir="ltr"
                  value={workDays}
                  onChange={(e) => setWorkDays(e.target.value)}
                  placeholder="مثلاً: 5"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مزد روزانه (ریال) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  dir="ltr"
                  value={dailyWage}
                  onChange={(e) => setDailyWage(e.target.value)}
                  placeholder="مثلاً: 15000000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>
            </div>

            {/* Live Auto-Calculation Banner (NO tax deduction) */}
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between flex-wrap gap-2">
              <span className="text-slate-700 font-bold">
                تعداد روز کارکرد ({formatNumberFa(newWorkDaysNum)}) × مزد روزانه (
                {formatNumberFa(newDailyWageNum)} ریال)
              </span>
              <span className="font-black text-sm text-emerald-800">
                مبلغ کل: {formatMoneyFa(newTotalAmount)}
              </span>
            </div>

            {/* Live Sheba Validation */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                شماره شبا (۲۶ کاراکتر با IR یا ۲۴ رقم) *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={shebaNumber}
                onChange={(e) => setShebaNumber(e.target.value)}
                placeholder="IR00 0000 0000 0000 0000 0000 00"
                className={`w-full px-3 py-2.5 rounded-xl border text-left font-mono font-bold tracking-wider ${
                  !shebaNumber.trim()
                    ? "border-slate-300"
                    : newShebaResult.valid
                    ? "border-emerald-500 bg-emerald-50/40 text-emerald-900"
                    : "border-red-400 bg-red-50/40 text-red-900"
                }`}
              />
              {shebaNumber.trim() && (
                <div
                  className={`mt-1.5 p-2 rounded-xl text-[11px] font-bold flex items-center justify-between gap-2 ${
                    newShebaResult.valid
                      ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                      : "bg-red-50 border border-red-200 text-red-700"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {newShebaResult.valid ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        شماره شبا معتبر است
                        {newShebaResult.bankName
                          ? ` — بانک ${newShebaResult.bankName}`
                          : ""}
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                        {newShebaResult.error || "شماره شبا نامعتبر است"}
                      </>
                    )}
                  </span>
                  {newShebaResult.bankName && !newShebaResult.valid && (
                    <span className="text-[10px] text-slate-600 shrink-0">
                      بانک {newShebaResult.bankName}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                توضیحات (اختیاری)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="شرح کار یا یادداشت تکمیلی..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            {isManager && (
              <label className="flex items-center gap-2 font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoApprove}
                  onChange={(e) => setAutoApprove(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                تایید همزمان سرپرست کارگاه و ارسال مستقیم به امور مالی
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy || !newShebaResult.valid || !newNationalCodeValid}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold cursor-pointer"
              >
                {busy ? "در حال ثبت..." : "ثبت فرم دستمزد (FM16)"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Modal */}
      {editRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-3xl max-w-xl w-full p-5 space-y-3.5 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش فرم دستمزد روزمزد {toPersianDigits(editRow.formNumber)}
              </h3>
              <button
                type="button"
                onClick={() => setEditRow(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  نام و نام خانوادگی کارگر *
                </label>
                <input
                  type="text"
                  required
                  value={eWorkerFullName}
                  onChange={(e) => setEWorkerFullName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  کد ملی *
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  maxLength={12}
                  value={eNationalCode}
                  onChange={(e) => setENationalCode(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-left font-mono ${
                    editCleanNationalCode.length === 0
                      ? "border-slate-300"
                      : editNationalCodeValid
                      ? "border-emerald-400 bg-emerald-50/40"
                      : "border-red-400 bg-red-50/40"
                  }`}
                />
                {editCleanNationalCode.length > 0 && !editNationalCodeValid && (
                  <p className="mt-1 text-[10px] font-bold text-red-600">
                    کد ملی ۱۰ رقمی نامعتبر است
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  نام پروژه *
                </label>
                <input
                  type="text"
                  required
                  value={eProjectName}
                  onChange={(e) => setEProjectName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  از تاریخ *
                </label>
                <JalaliDatePicker value={eFromDate} onChange={setEFromDate} />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  لغایت *
                </label>
                <JalaliDatePicker value={eToDate} onChange={setEToDate} />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تعداد روز کارکرد *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  dir="ltr"
                  value={eWorkDays}
                  onChange={(e) => setEWorkDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مزد روزانه (ریال) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  dir="ltr"
                  value={eDailyWage}
                  onChange={(e) => setEDailyWage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between flex-wrap gap-2">
              <span className="text-slate-700 font-bold">
                تعداد روز کارکرد ({formatNumberFa(editWorkDaysNum)}) × مزد روزانه (
                {formatNumberFa(editDailyWageNum)} ریال)
              </span>
              <span className="font-black text-sm text-emerald-800">
                مبلغ کل: {formatMoneyFa(editTotalAmount)}
              </span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                شماره شبا *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={eShebaNumber}
                onChange={(e) => setEShebaNumber(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-left font-mono font-bold tracking-wider ${
                  editShebaResult.valid
                    ? "border-emerald-500 bg-emerald-50/40 text-emerald-900"
                    : "border-red-400 bg-red-50/40 text-red-900"
                }`}
              />
              <div
                className={`mt-1.5 p-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 ${
                  editShebaResult.valid
                    ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                    : "bg-red-50 border border-red-200 text-red-700"
                }`}
              >
                {editShebaResult.valid ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    شماره شبا معتبر است
                    {editShebaResult.bankName
                      ? ` — بانک ${editShebaResult.bankName}`
                      : ""}
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    {editShebaResult.error || "شماره شبا نامعتبر است"}
                  </>
                )}
              </div>
            </div>

            {isManager && editRow.status === "PAID" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نحوه پرداخت (رسید پایین فرم)
                  </label>
                  <input
                    type="text"
                    value={ePaymentMethod}
                    onChange={(e) => setEPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام پرداخت‌کننده
                  </label>
                  <input
                    type="text"
                    value={ePayerName}
                    onChange={(e) => setEPayerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">توضیحات</label>
              <input
                type="text"
                value={eNotes}
                onChange={(e) => setENotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy || !editShebaResult.valid || !editNationalCodeValid}
                className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold cursor-pointer"
              >
                {busy ? "در حال ذخیره..." : "ذخیره تغییرات"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supervisor Approve-with-Adjustment Modal */}
      {approveRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmApprove}
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                تایید سرپرست — روزمزد {toPersianDigits(approveRow.formNumber)}
              </h3>
              <button
                type="button"
                onClick={() => setApproveRow(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">کارگر:</span>
                <strong className="text-slate-900">{approveRow.workerFullName}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">پروژه:</span>
                <strong className="text-slate-800">{approveRow.projectName}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">مبلغ ثبت‌شده اولیه:</span>
                <strong className="text-slate-700">
                  {formatMoneyFa(approveRow.totalAmount)} ({formatNumberFa(approveRow.workDays)} روز ×{" "}
                  {formatNumberFa(approveRow.dailyWage)})
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تعداد روز کارکرد *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  dir="ltr"
                  value={aWorkDays}
                  onChange={(e) => setAWorkDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-emerald-400 bg-emerald-50/30 text-left font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مزد روزانه (ریال) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  dir="ltr"
                  value={aDailyWage}
                  onChange={(e) => setADailyWage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-emerald-400 bg-emerald-50/30 text-left font-bold"
                />
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <span className="text-slate-700 font-bold">مبلغ نهایی تاییدشده:</span>
              <span className="font-black text-sm text-emerald-800">
                {formatMoneyFa(approveTotalAmount)}
              </span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                توضیحات / یادداشت سرپرست (اختیاری)
              </label>
              <input
                type="text"
                value={aNotes}
                onChange={(e) => setANotes(e.target.value)}
                placeholder="یادداشت در صورت تغییر روز یا مزد..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy || approveTotalAmount <= 0}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold cursor-pointer"
              >
                {busy ? "در حال ثبت..." : "تایید و ارسال به مالی"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Modal */}
      {payRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePay}
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ثبت پرداخت دستمزد روزمزد {toPersianDigits(payRow.formNumber)}
              </h3>
              <button
                type="button"
                onClick={() => setPayRow(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">کارگر:</span>
                <strong className="text-slate-900">{payRow.workerFullName}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">مبلغ قابل پرداخت:</span>
                <strong className="text-emerald-700 text-sm">
                  {formatMoneyFa(payRow.totalAmount)}
                </strong>
              </div>
              <div className="pt-1 border-t border-slate-200">
                <div className="text-[10px] text-slate-500 mb-0.5">
                  شماره شبا {payRow.bankName ? `(بانک ${payRow.bankName})` : ""}:
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono font-bold text-slate-800">
                    {formatShebaDisplay(payRow.shebaNumber)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copySheba(`pay-${payRow.id}`, payRow.shebaNumber)}
                    className="px-2 py-0.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-[10px] font-bold cursor-pointer"
                  >
                    {copiedId === `pay-${payRow.id}` ? "کپی شد" : "کپی"}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                نحوه پرداخت (برای درج در رسید پایین فرم)
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                {PAYMENT_METHOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                نام پرداخت‌کننده (از آقای ...)
              </label>
              <input
                type="text"
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="نام مسئول پرداخت..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                یادداشت مالی / شماره پیگیری بانکی (اختیاری)
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="شماره پیگیری پایا یا یادداشت..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                {busy ? "در حال ثبت..." : "تایید و ثبت پرداخت"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Audit Log Modal */}
      {auditTarget && (
        <FinanceAuditModal
          entityType="DAILY_WAGE_FORM"
          entityId={auditTarget.entityId}
          title={auditTarget.title}
          onClose={() => setAuditTarget(null)}
        />
      )}
    </div>
  );
}

export default DailyWageTab;
