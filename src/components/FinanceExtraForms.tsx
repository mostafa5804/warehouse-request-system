"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  History,
  Landmark,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { FinanceAuditModal } from "@/components/FinanceAuditModal";
import {
  ADVANCE_STATUS_COLORS,
  ADVANCE_STATUS_LABELS,
  NO_INVOICE_STATUS_COLORS,
  NO_INVOICE_STATUS_LABELS,
} from "@/lib/constants";
import {
  formatJalaliPersian,
  formatNumberFa,
  toEnglishDigits,
  toPersianDigits,
} from "@/lib/jalali";
import {
  formatShebaDisplay,
  normalizeNationalCode,
  validateNationalCode,
  validateSheba,
} from "@/lib/iran-validator";

const PURCHASE_LINK_ROLES = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"];

interface AdvanceRow {
  id: string;
  formNumber: string;
  jalaliDate: string;
  addressedTo: string;
  applicantName: string;
  applicantUnit: string;
  nationalCode?: string | null;
  shebaNumber?: string | null;
  bankName?: string | null;
  reason: string;
  requestedAmount: number;
  approvedAmount: number | null;
  installmentMonths: number | null;
  paymentMethod: string | null;
  checkNumber: string | null;
  receivedAmount: number | null;
  receiverName?: string | null;
  notes?: string | null;
  status: string;
  purchaseRequestId?: string | null;
  workerCode?: string | null;
  workerName?: string | null;
  syncStatus?: string | null;
  syncError?: string | null;
  syncedAt?: string | null;
  targetPayrollMonth?: string | null;
  createdById?: string;
  createdBy: { id?: string; fullName: string };
}

interface KarkardWorkerOption {
  workerCode: string;
  fullName: string;
  unitName: string;
  jobTitle: string;
  nationalId?: string;
  iban?: string;
  bankName?: string;
  accountNo?: string;
  currentMonthAdvanceCount: number;
}

interface NoInvoiceRow {
  id: string;
  formNumber: string;
  jalaliDate: string;
  officeOrSiteName: string;
  requesterName: string;
  pettyCashName?: string | null;
  techManagerName?: string | null;
  notes?: string | null;
  totalAmount: number;
  status: string;
  purchaseRequestId?: string | null;
  createdById?: string;
  createdBy?: { id?: string; fullName: string };
  items: Array<{
    id: string;
    rowNumber: number;
    description: string;
    quantity: number;
    price: number;
    notes: string | null;
  }>;
}

export function AdvancesTab({
  userRole,
  currentUserId,
  openNewOnMount = false,
}: {
  userRole: string;
  currentUserId?: string;
  openNewOnMount?: boolean;
}) {
  const [list, setList] = useState<AdvanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(openNewOnMount);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [auditTarget, setAuditTarget] = useState<{
    entityId: string;
    title: string;
  } | null>(null);

  // New form fields
  const [addressedTo, setAddressedTo] = useState("سرپرست کارگاه");
  const [applicantName, setApplicantName] = useState("");
  const [workerCode, setWorkerCode] = useState<string>("");
  const [workerName, setWorkerName] = useState<string>("");
  const [selectedWorkerAdvanceCount, setSelectedWorkerAdvanceCount] = useState<number>(0);
  const [workerSuggestions, setWorkerSuggestions] = useState<KarkardWorkerOption[]>([]);
  const [showWorkerDrop, setShowWorkerDrop] = useState(false);
  const [workerSearchLoading, setWorkerSearchLoading] = useState(false);
  const [applicantUnit, setApplicantUnit] = useState("");
  const [nationalCode, setNationalCode] = useState("");
  const [shebaNumber, setShebaNumber] = useState("");
  const [karkardBankName, setKarkardBankName] = useState("");
  const [karkardAccountNo, setKarkardAccountNo] = useState("");
  const [reason, setReason] = useState("");
  const [requestedAmount, setRequestedAmount] = useState("");
  const [installmentMonths, setInstallmentMonths] = useState("");
  const [autoApprove, setAutoApprove] = useState(
    userRole === "ADMIN" || userRole === "SITE_SUPERVISOR"
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Supervisor Approve-with-Adjustment modal
  const [approveRow, setApproveRow] = useState<AdvanceRow | null>(null);
  const [aApprovedAmount, setAApprovedAmount] = useState("");
  const [aInstallmentMonths, setAInstallmentMonths] = useState("");
  const [aNotes, setANotes] = useState("");

  // Payment modal
  const [payRow, setPayRow] = useState<AdvanceRow | null>(null);
  const [payMethod, setPayMethod] = useState<"CASH" | "CHECK">("CASH");
  const [payCheckNumber, setPayCheckNumber] = useState("");
  const [payMonths, setPayMonths] = useState("");
  const [payReceivedAmount, setPayReceivedAmount] = useState("");
  const [payReceiverName, setPayReceiverName] = useState("");

  // Full Edit Modal (ADMIN & SITE_SUPERVISOR)
  const [editRow, setEditRow] = useState<AdvanceRow | null>(null);
  const [eAddressedTo, setEAddressedTo] = useState("");
  const [eApplicantName, setEApplicantName] = useState("");
  const [eWorkerCode, setEWorkerCode] = useState<string>("");
  const [eWorkerName, setEWorkerName] = useState<string>("");
  const [eWorkerSuggestions, setEWorkerSuggestions] = useState<KarkardWorkerOption[]>([]);
  const [showEWorkerDrop, setShowEWorkerDrop] = useState(false);
  const [eApplicantUnit, setEApplicantUnit] = useState("");
  const [eNationalCode, setENationalCode] = useState("");
  const [eShebaNumber, setEShebaNumber] = useState("");
  const [eReason, setEReason] = useState("");
  const [eRequestedAmount, setERequestedAmount] = useState("");
  const [eApprovedAmount, setEApprovedAmount] = useState("");
  const [eInstallmentMonths, setEInstallmentMonths] = useState("");
  const [ePaymentMethod, setEPaymentMethod] = useState<"" | "CASH" | "CHECK">("");
  const [eCheckNumber, setECheckNumber] = useState("");
  const [eReceivedAmount, setEReceivedAmount] = useState("");
  const [eReceiverName, setEReceiverName] = useState("");
  const [eNotes, setENotes] = useState("");
  const [eClearApplicantSig, setEClearApplicantSig] = useState(false);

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

  function copySheba(id: string, sheba: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(sheba).catch(() => {});
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    }
  }

  const isManager = ["ADMIN", "SITE_SUPERVISOR"].includes(userRole);
  const canViewPurchaseLink = PURCHASE_LINK_ROLES.includes(userRole);

  const advCounts = useMemo(() => {
    const c = { ALL: list.length, PENDING_SUPERVISOR: 0, APPROVED: 0, PAID: 0, REJECTED: 0 };
    for (const a of list) {
      if (a.status in c) c[a.status as keyof typeof c]++;
    }
    return c;
  }, [list]);

  const filteredAdvances = useMemo(() => {
    const qNorm = toEnglishDigits(searchQ.trim()).toLowerCase();
    return list.filter((a) => {
      if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
      if (!qNorm) return true;
      return (
        toEnglishDigits(a.formNumber).toLowerCase().includes(qNorm) ||
        toEnglishDigits(a.applicantName).toLowerCase().includes(qNorm) ||
        toEnglishDigits(a.applicantUnit).toLowerCase().includes(qNorm) ||
        toEnglishDigits(a.reason).toLowerCase().includes(qNorm) ||
        toEnglishDigits(a.nationalCode || "").toLowerCase().includes(qNorm) ||
        toEnglishDigits(a.shebaNumber || "").toLowerCase().includes(qNorm)
      );
    });
  }, [list, statusFilter, searchQ]);

  const filteredAdvancesTotal = useMemo(
    () =>
      filteredAdvances.reduce(
        (sum, a) =>
          sum +
          (a.status === "PAID"
            ? a.receivedAmount ?? a.approvedAmount ?? a.requestedAmount
            : a.approvedAmount ?? a.requestedAmount),
        0
      ),
    [filteredAdvances]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/finance/advances");
      if (res.ok) {
        const d = await res.json();
        setList(d.advances || []);
      } else {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "خطا در دریافت لیست فرم‌های مساعده");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Live Autocomplete for Karkard workers (New Modal)
  useEffect(() => {
    if (!showNew || !showWorkerDrop) return;
    const t = setTimeout(async () => {
      setWorkerSearchLoading(true);
      try {
        const res = await fetch(
          `/api/finance/advances/workers?q=${encodeURIComponent(applicantName.trim())}`
        );
        if (res.ok) {
          const d = await res.json();
          setWorkerSuggestions(Array.isArray(d.workers) ? d.workers : []);
        }
      } catch {
        // ignore
      } finally {
        setWorkerSearchLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [applicantName, showNew, showWorkerDrop]);

  // Live Autocomplete for Karkard workers (Edit Modal)
  useEffect(() => {
    if (!editRow || !showEWorkerDrop) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/finance/advances/workers?q=${encodeURIComponent(eApplicantName.trim())}`
        );
        if (res.ok) {
          const d = await res.json();
          setEWorkerSuggestions(Array.isArray(d.workers) ? d.workers : []);
        }
      } catch {
        // ignore
      }
    }, 220);
    return () => clearTimeout(t);
  }, [eApplicantName, editRow, showEWorkerDrop]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newNationalCodeValid) {
      setErr("کد ملی متقاضی الزامی است و باید ۱۰ رقم معتبر باشد.");
      return;
    }
    if (!newShebaResult.valid) {
      setErr(newShebaResult.error || "شماره شبا نامعتبر است.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/finance/advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          addressedTo,
          applicantName,
          workerCode: workerCode || null,
          workerName: workerName || null,
          applicantUnit,
          nationalCode: newCleanNationalCode,
          shebaNumber: newShebaResult.normalized,
          reason,
          requestedAmount: Number(requestedAmount),
          installmentMonths: installmentMonths ? Number(installmentMonths) : null,
          autoApprove,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت فرم مساعده");
      } else {
        setShowNew(false);
        setApplicantName("");
        setWorkerCode("");
        setWorkerName("");
        setSelectedWorkerAdvanceCount(0);
        setApplicantUnit("");
        setNationalCode("");
        setShebaNumber("");
        setKarkardBankName("");
        setKarkardAccountNo("");
        setReason("");
        setRequestedAmount("");
        setInstallmentMonths("");
        setMsg(`فرم مساعده ${data.advance.formNumber} ثبت شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  function openApproveAdvanceModal(a: AdvanceRow) {
    setApproveRow(a);
    setAApprovedAmount(String(a.approvedAmount ?? a.requestedAmount));
    setAInstallmentMonths(a.installmentMonths ? String(a.installmentMonths) : "");
    setANotes(a.notes || "");
  }

  async function handleConfirmApproveAdvance(e: React.FormEvent) {
    e.preventDefault();
    if (!approveRow) return;
    const amt = Number(toEnglishDigits(aApprovedAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      setErr("مبلغ تاییدشده باید بیشتر از صفر باشد.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${approveRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          approvedAmount: amt,
          installmentMonths: aInstallmentMonths ? Number(aInstallmentMonths) : undefined,
          notes: aNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در تایید فرم مساعده");
      } else {
        setApproveRow(null);
        setMsg(`فرم مساعده ${approveRow.formNumber} با مبلغ ${formatNumberFa(amt)} ریال تایید شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(id: string, action: "APPROVE" | "REJECT") {
    let rejectNote: string | undefined;
    if (action === "REJECT") {
      const entered = window.prompt("علت رد فرم مساعده را وارد کنید (اختیاری):");
      if (entered === null) return;
      rejectNote = entered.trim() || undefined;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(rejectNote !== undefined ? { notes: rejectNote } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت عملیات");
      } else {
        setMsg(action === "APPROVE" ? "فرم مساعده تایید شد." : "فرم مساعده رد شد.");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  function openPayModal(a: AdvanceRow) {
    setPayRow(a);
    setPayMethod(a.paymentMethod === "CHECK" ? "CHECK" : "CASH");
    setPayCheckNumber(a.checkNumber || "");
    setPayMonths(a.installmentMonths ? String(a.installmentMonths) : "");
    setPayReceivedAmount(
      String(a.receivedAmount ?? a.approvedAmount ?? a.requestedAmount)
    );
    setPayReceiverName(a.receiverName || a.applicantName || "");
  }

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!payRow) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${payRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PAY",
          paymentMethod: payMethod,
          checkNumber: payMethod === "CHECK" ? payCheckNumber.trim() || null : null,
          installmentMonths: payMonths ? Number(payMonths) : undefined,
          receivedAmount:
            payReceivedAmount !== "" && Number(payReceivedAmount) > 0
              ? Number(payReceivedAmount)
              : undefined,
          receiverName: payReceiverName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت پرداخت");
      } else {
        setPayRow(null);
        setPayMethod("CASH");
        setPayCheckNumber("");
        setPayMonths("");
        setPayReceivedAmount("");
        setPayReceiverName("");
        setMsg("پرداخت مساعده ثبت و تکمیل شد.");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResyncAdvance(a: AdvanceRow) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESYNC" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ارسال مجدد به سامانه کارکرد");
      } else {
        setMsg(
          `مساعده ${a.formNumber} با موفقیت به سامانه کارکرد همگام‌سازی شد${
            data.deferredToNextMonth ? " (منتقل‌شده به ماه باز بعدی)" : ""
          }.`
        );
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleVoidPayment(a: AdvanceRow) {
    if (
      !window.confirm(
        `آیا از ابطال واریز فرم مساعده ${a.formNumber} و حذف ردیف کسورات آن از سامانه کارکرد مطمئن هستید؟`
      )
    ) {
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "VOID_PAYMENT" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "خطا در ابطال واریز");
      } else {
        setMsg(`واریز فرم مساعده ${a.formNumber} ابطال شد و ردیف کسورات در کارکرد حذف گردید.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  function openEditAdvance(a: AdvanceRow) {
    setEditRow(a);
    setEAddressedTo(a.addressedTo);
    setEApplicantName(a.applicantName);
    setEWorkerCode(a.workerCode || "");
    setEWorkerName(a.workerName || "");
    setShowEWorkerDrop(false);
    setEApplicantUnit(a.applicantUnit);
    setENationalCode(a.nationalCode || "");
    setEShebaNumber(a.shebaNumber || "");
    setEReason(a.reason);
    setERequestedAmount(String(a.requestedAmount));
    setEApprovedAmount(a.approvedAmount !== null ? String(a.approvedAmount) : "");
    setEInstallmentMonths(a.installmentMonths ? String(a.installmentMonths) : "");
    setEPaymentMethod(
      a.paymentMethod === "CHECK"
        ? "CHECK"
        : a.paymentMethod === "CASH"
        ? "CASH"
        : ""
    );
    setECheckNumber(a.checkNumber || "");
    setEReceivedAmount(
      a.receivedAmount !== null && a.receivedAmount !== undefined
        ? String(a.receivedAmount)
        : ""
    );
    setEReceiverName(a.receiverName || "");
    setENotes(a.notes || "");
    setEClearApplicantSig(false);
  }

  async function handleSaveEditAdvance(e: React.FormEvent) {
    e.preventDefault();
    if (!editRow) return;
    if (editCleanNationalCode.length > 0 && !editNationalCodeValid) {
      setErr("کد ملی واردشده نامعتبر است (باید ۱۰ رقم معتبر باشد).");
      return;
    }
    if (!isManager && !editNationalCodeValid) {
      setErr("کد ملی متقاضی الزامی است و باید ۱۰ رقم معتبر باشد.");
      return;
    }
    if (eShebaNumber.trim() && !editShebaResult.valid) {
      setErr(editShebaResult.error || "شماره شبا نامعتبر است.");
      return;
    }
    if (!isManager && !editShebaResult.valid) {
      setErr(editShebaResult.error || "شماره شبا نامعتبر است.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${editRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EDIT",
          addressedTo: eAddressedTo,
          applicantName: eApplicantName,
          workerCode: eWorkerCode || null,
          workerName: eWorkerName || null,
          applicantUnit: eApplicantUnit,
          nationalCode: editCleanNationalCode || "",
          shebaNumber: eShebaNumber.trim() ? editShebaResult.normalized : "",
          reason: eReason,
          requestedAmount: Number(eRequestedAmount),
          installmentMonths: eInstallmentMonths !== "" ? Number(eInstallmentMonths) : null,
          ...(isManager
            ? {
                approvedAmount: eApprovedAmount !== "" ? Number(eApprovedAmount) : null,
                paymentMethod: ePaymentMethod || undefined,
                checkNumber:
                  ePaymentMethod === "CASH" ? null : eCheckNumber.trim() || null,
                receivedAmount: eReceivedAmount !== "" ? Number(eReceivedAmount) : null,
                receiverName: eReceiverName.trim() || null,
              }
            : {}),
          notes: eNotes.trim() || null,
          clearApplicantSignature: eClearApplicantSig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ویرایش فرم مساعده");
      } else {
        setEditRow(null);
        setMsg(`فرم مساعده ${editRow.formNumber} با موفقیت ویرایش شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAdvance(a: AdvanceRow) {
    if (!window.confirm(`آیا از حذف کامل فرم مساعده ${a.formNumber} مطمئن هستید؟`))
      return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/advances/${a.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "خطا در حذف فرم مساعده");
      } else {
        setMsg(`فرم مساعده ${a.formNumber} حذف شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => setErr("")}
            aria-label="بستن خطا"
            className="p-0.5 rounded hover:bg-red-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg("")}
            aria-label="بستن پیام"
            className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs text-slate-600 font-bold">
          فرم‌های دریافت مساعده (کد سند FM12)
        </div>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          ثبت فرم مساعده جدید (FM12)
        </button>
      </div>

      {/* Search, Filtered Total & Status Filters */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="جستجو بر اساس شماره فرم، نام متقاضی، واحد یا بابت..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs shrink-0">
            <span className="text-slate-600">
              جمع مبالغ نمایش‌داده‌شده ({toPersianDigits(filteredAdvances.length)} فرم):{" "}
            </span>
            <strong className="text-emerald-800 text-sm">
              {formatNumberFa(filteredAdvancesTotal)} ریال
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
            { key: "PAID", label: "پرداخت‌شده‌ها", activeCls: "bg-emerald-600 text-white" },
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
              {f.label} ({toPersianDigits(advCounts[f.key as keyof typeof advCounts] ?? 0)})
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          در حال بارگذاری...
        </div>
      ) : filteredAdvances.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
          هیچ فرم مساعده‌ای با این فیلتر یافت نشد.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAdvances.map((a) => (
            <div
              key={a.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-black text-sm text-slate-900">
                    {toPersianDigits(a.formNumber)}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      ADVANCE_STATUS_COLORS[a.status] || "bg-slate-100"
                    }`}
                  >
                    {ADVANCE_STATUS_LABELS[a.status] || a.status}
                  </span>
                  <span className="font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                    {formatNumberFa(
                      a.status === "PAID"
                        ? a.receivedAmount ?? a.approvedAmount ?? a.requestedAmount
                        : a.approvedAmount ?? a.requestedAmount
                    )}{" "}
                    ریال
                  </span>
                </div>
                <div className="text-slate-700 font-semibold">
                  متقاضی: <strong>{a.applicantName}</strong>
                  {a.workerCode && (
                    <span
                      dir="ltr"
                      className="inline-block mx-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-mono font-bold"
                    >
                      {a.workerCode}
                    </span>
                  )}
                  {a.nationalCode
                    ? ` (کد ملی: ${toPersianDigits(a.nationalCode)})`
                    : ""}{" "}
                  • {a.applicantUnit} • بابت: {a.reason}
                </div>
                {(a.syncStatus || (a.workerCode && a.status === "PAID")) && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {a.syncStatus === "SYNCED" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        همگام‌شده با کارکرد ✓
                        {a.targetPayrollMonth
                          ? ` (ماه ${toPersianDigits(a.targetPayrollMonth)})`
                          : ""}
                        {a.syncedAt
                          ? ` • ${new Intl.DateTimeFormat("fa-IR", {
                              timeZone: "Asia/Tehran",
                              year: "numeric",
                              month: "2-digit",
                              day: "2-digit",
                            }).format(new Date(a.syncedAt))}`
                          : ""}
                      </span>
                    )}
                    {a.syncStatus === "FAILED" && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[10px] font-bold"
                        title={a.syncError || ""}
                      >
                        <AlertCircle className="w-3 h-3" />
                        خطا در ارسال به کارکرد{a.syncError ? `: ${a.syncError}` : ""}
                      </span>
                    )}
                    {a.syncStatus === "VOIDED" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-slate-700 text-[10px] font-bold">
                        <RotateCcw className="w-3 h-3" />
                        باطل‌شده در کسورات کارکرد
                      </span>
                    )}
                    {a.syncStatus === "PENDING" && a.status !== "PAID" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                        متصل به کارکرد — ارسال پس از ثبت واریز
                      </span>
                    )}
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  تاریخ: {formatJalaliPersian(a.jalaliDate)}
                  {a.approvedAmount !== null &&
                  a.approvedAmount !== a.requestedAmount
                    ? ` • درخواستی: ${formatNumberFa(a.requestedAmount)} ریال`
                    : ""}
                  {a.installmentMonths
                    ? ` • کسر ${toPersianDigits(a.installmentMonths)} ماهه`
                    : ""}
                  {a.checkNumber ? ` • چک: ${toPersianDigits(a.checkNumber)}` : ""}
                </div>
                {a.shebaNumber && (
                  <div className="flex items-center gap-2 flex-wrap pt-0.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700">
                      <Landmark className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span dir="ltr" className="font-mono tracking-wide">
                        {formatShebaDisplay(a.shebaNumber)}
                      </span>
                      {a.bankName && (
                        <span className="text-emerald-700">({a.bankName})</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => copySheba(a.id, a.shebaNumber!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold cursor-pointer"
                      title="کپی شماره شبا"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === a.id ? "کپی شد" : "کپی شبا"}
                    </button>
                  </div>
                )}
                {a.notes && (
                  <div
                    className={`mt-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                      a.status === "REJECTED"
                        ? "bg-red-50 border-red-200 text-red-800"
                        : "bg-sky-50 border-sky-200 text-sky-900"
                    }`}
                  >
                    <strong>
                      {a.status === "REJECTED"
                        ? "علت رد / یادداشت سرپرست: "
                        : "یادداشت / توضیحات: "}
                    </strong>
                    {a.notes}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {a.status === "PENDING_SUPERVISOR" &&
                  ["ADMIN", "SITE_SUPERVISOR"].includes(userRole) && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openApproveAdvanceModal(a)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        تایید سرپرست
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(a.id, "REJECT")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        رد
                      </button>
                    </>
                  )}
                {a.status === "APPROVED" &&
                  ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(userRole) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openPayModal(a)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      ثبت پرداخت مالی
                    </button>
                  )}
                {a.status === "PAID" &&
                  ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(userRole) && (
                    <>
                      {a.workerCode && a.syncStatus !== "SYNCED" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleResyncAdvance(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold cursor-pointer"
                          title="ارسال مجدد به کسورات سامانه کارکرد"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          ارسال مجدد
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVoidPayment(a)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold cursor-pointer"
                        title="ابطال واریز و حذف ردیف کسورات در کارکرد"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        ابطال واریز
                      </button>
                    </>
                  )}
                {a.purchaseRequestId && canViewPurchaseLink && (
                  <Link
                    href={`/purchases/${a.purchaseRequestId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-bold"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    برگه خرید
                  </Link>
                )}
                <Link
                  href={`/finance/advances/${a.id}/print`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  چاپ FM12
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setAuditTarget({
                      entityId: a.formNumber,
                      title: `فرم مساعده ${toPersianDigits(a.formNumber)} (${a.applicantName})`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  تاریخچه
                </button>
                {(isManager ||
                  (Boolean(currentUserId) &&
                    (a.createdById ?? a.createdBy?.id) === currentUserId &&
                    a.status === "PENDING_SUPERVISOR")) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditAdvance(a)}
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
                    onClick={() => handleDeleteAdvance(a)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New Advance Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-3 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ثبت فرم دریافت مساعده (FM12)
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
                  خطاب به (سرپرست/مدیریت محترم)
                </label>
                <input
                  type="text"
                  required
                  value={addressedTo}
                  onChange={(e) => setAddressedTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="relative">
                <label className="block font-bold text-slate-700 mb-1">
                  نام و نام خانوادگی متقاضی (جستجو از کارکرد) *
                </label>
                <input
                  type="text"
                  required
                  value={applicantName}
                  onFocus={() => setShowWorkerDrop(true)}
                  onBlur={() => setTimeout(() => setShowWorkerDrop(false), 180)}
                  onChange={(e) => {
                    setApplicantName(e.target.value);
                    setWorkerCode("");
                    setWorkerName("");
                    setSelectedWorkerAdvanceCount(0);
                    setShowWorkerDrop(true);
                  }}
                  placeholder="نام یا کد پرسنلی را تایپ کنید..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
                {workerCode && (
                  <div className="mt-1 text-[10px] font-bold text-indigo-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    متصل به پرسنل کارکرد: <span dir="ltr" className="font-mono">{workerCode}</span>
                  </div>
                )}
                {showWorkerDrop && (workerSearchLoading || workerSuggestions.length > 0) && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                    {workerSearchLoading && workerSuggestions.length === 0 ? (
                      <div className="p-2.5 text-[11px] text-slate-400 text-center">
                        در حال جستجو در سامانه کارکرد...
                      </div>
                    ) : (
                      workerSuggestions.map((w) => (
                        <button
                          key={w.workerCode}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setApplicantName(w.fullName);
                            setWorkerCode(w.workerCode);
                            setWorkerName(w.fullName);
                            if (w.unitName) setApplicantUnit(w.unitName);
                            setNationalCode(w.nationalId || "");
                            setShebaNumber(w.iban || "");
                            setKarkardBankName(w.bankName || "");
                            setKarkardAccountNo(w.accountNo || "");
                            setSelectedWorkerAdvanceCount(w.currentMonthAdvanceCount || 0);
                            setShowWorkerDrop(false);
                          }}
                          className="w-full text-right px-3 py-2 hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{w.fullName}</div>
                            <div className="text-[10px] text-slate-500">
                              {w.unitName || "—"} {w.jobTitle ? `• ${w.jobTitle}` : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {w.currentMonthAdvanceCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                                {toPersianDigits(w.currentMonthAdvanceCount)} مساعده این ماه
                              </span>
                            )}
                            <span dir="ltr" className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                              {w.workerCode}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  شاغل در واحد *
                </label>
                <input
                  type="text"
                  required
                  value={applicantUnit}
                  onChange={(e) => setApplicantUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مبلغ درخواستی (ریال) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  dir="ltr"
                  value={requestedAmount}
                  onChange={(e) => setRequestedAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  کد ملی متقاضی *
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
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تعداد ماه کسر از حقوق (اختیاری)
                </label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  dir="ltr"
                  value={installmentMonths}
                  onChange={(e) => setInstallmentMonths(e.target.value)}
                  placeholder="مثلاً: 2"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
            </div>

            {selectedWorkerAdvanceCount > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  هشدار: برای این پرسنل در ماه جاری قبلاً {toPersianDigits(selectedWorkerAdvanceCount)} فقره مساعده در سامانه کارکرد ثبت شده است (ثبت همچنان مجاز است).
                </span>
              </div>
            )}

            {(karkardBankName || karkardAccountNo) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام بانک (تکمیل خودکار از کارکرد — قابل ویرایش)
                  </label>
                  <input
                    type="text"
                    value={karkardBankName}
                    onChange={(e) => setKarkardBankName(e.target.value)}
                    placeholder="نام بانک"
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    شماره حساب (اختیاری — قابل ویرایش)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={karkardAccountNo}
                    onChange={(e) => setKarkardAccountNo(e.target.value)}
                    placeholder="شماره حساب"
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-left font-mono text-xs"
                  />
                </div>
              </div>
            )}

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
                className={`w-full px-3 py-2 rounded-xl border text-left font-mono font-bold tracking-wider ${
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
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">بابت *</label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="علت درخواست مساعده..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            {["ADMIN", "SITE_SUPERVISOR"].includes(userRole) && (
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
                {busy ? "در حال ثبت..." : "ثبت فرم مساعده"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supervisor Approve-with-Adjustment Modal (FM12) */}
      {approveRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmApproveAdvance}
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                تایید سرپرست — مساعده {toPersianDigits(approveRow.formNumber)}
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
                <span className="text-slate-500">متقاضی:</span>
                <strong className="text-slate-900">
                  {approveRow.applicantName} ({approveRow.applicantUnit})
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">مبلغ درخواستی متقاضی:</span>
                <strong className="text-slate-800">
                  {formatNumberFa(approveRow.requestedAmount)} ریال
                </strong>
              </div>
              <div className="text-[11px] text-slate-600 pt-0.5">
                بابت: {approveRow.reason}
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                مبلغ تاییدشده سرپرست (ریال) *
              </label>
              <input
                type="number"
                min="1"
                required
                dir="ltr"
                value={aApprovedAmount}
                onChange={(e) => setAApprovedAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-emerald-400 bg-emerald-50/30 text-left font-black text-sm"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                می‌توانید مبلغ را بدون تغییر تایید کنید یا عدد مورد نظر خود را جایگزین نمایید.
              </p>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                تعداد ماه کسر از حقوق (اختیاری)
              </label>
              <input
                type="number"
                min="1"
                max="60"
                dir="ltr"
                value={aInstallmentMonths}
                onChange={(e) => setAInstallmentMonths(e.target.value)}
                placeholder="مثلاً: 2"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                توضیحات / یادداشت سرپرست (اختیاری)
              </label>
              <input
                type="text"
                value={aNotes}
                onChange={(e) => setANotes(e.target.value)}
                placeholder="یادداشت در صورت تغییر مبلغ..."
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
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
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
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-3 shadow-2xl text-xs"
          >
            <h3 className="font-extrabold text-sm text-slate-900">
              ثبت پرداخت مساعده {toPersianDigits(payRow.formNumber)}
            </h3>
            {payRow.shebaNumber && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                <div className="text-slate-500">
                  شماره شبا {payRow.bankName ? `(بانک ${payRow.bankName})` : ""}:
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono font-bold text-slate-800">
                    {formatShebaDisplay(payRow.shebaNumber)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copySheba(`pay-${payRow.id}`, payRow.shebaNumber!)}
                    className="px-2 py-0.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-[10px] font-bold cursor-pointer"
                  >
                    {copiedId === `pay-${payRow.id}` ? "کپی شد" : "کپی"}
                  </button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="p-2.5 rounded-xl border border-slate-200 flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={payMethod === "CASH"}
                  onChange={() => setPayMethod("CASH")}
                />
                پرداخت نقدی / کارت‌به‌کارت
              </label>
              <label className="p-2.5 rounded-xl border border-slate-200 flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={payMethod === "CHECK"}
                  onChange={() => setPayMethod("CHECK")}
                />
                پرداخت طی چک
              </label>
            </div>
            {payMethod === "CHECK" && (
              <input
                type="text"
                required
                dir="ltr"
                value={payCheckNumber}
                onChange={(e) => setPayCheckNumber(e.target.value)}
                placeholder="شماره چک"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مبلغ پرداختی (ریال)
                </label>
                <input
                  type="number"
                  min="1"
                  dir="ltr"
                  value={payReceivedAmount}
                  onChange={(e) => setPayReceivedAmount(e.target.value)}
                  placeholder="مبلغ پرداختی (ریال)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  نام دریافت‌کننده
                </label>
                <input
                  type="text"
                  value={payReceiverName}
                  onChange={(e) => setPayReceiverName(e.target.value)}
                  placeholder="نام دریافت‌کننده وجه"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <input
              type="number"
              min="1"
              dir="ltr"
              value={payMonths}
              onChange={(e) => setPayMonths(e.target.value)}
              placeholder="تعداد ماه کسر از حقوق (اختیاری)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
            />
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
                تایید و ثبت پرداخت
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Edit Advance Modal (ADMIN & SITE_SUPERVISOR) */}
      {editRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEditAdvance}
            className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-3 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش فرم مساعده {toPersianDigits(editRow.formNumber)}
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
                <label className="block font-bold text-slate-700 mb-1">خطاب به</label>
                <input
                  type="text"
                  required
                  value={eAddressedTo}
                  onChange={(e) => setEAddressedTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="relative">
                <label className="block font-bold text-slate-700 mb-1">
                  نام متقاضی (جستجو از کارکرد) *
                </label>
                <input
                  type="text"
                  required
                  value={eApplicantName}
                  onFocus={() => setShowEWorkerDrop(true)}
                  onBlur={() => setTimeout(() => setShowEWorkerDrop(false), 180)}
                  onChange={(e) => {
                    setEApplicantName(e.target.value);
                    setEWorkerCode("");
                    setEWorkerName("");
                    setShowEWorkerDrop(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
                {eWorkerCode && (
                  <div className="mt-1 text-[10px] font-bold text-indigo-700">
                    کد کارکرد: <span dir="ltr" className="font-mono">{eWorkerCode}</span>
                  </div>
                )}
                {showEWorkerDrop && eWorkerSuggestions.length > 0 && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                    {eWorkerSuggestions.map((w) => (
                      <button
                        key={w.workerCode}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setEApplicantName(w.fullName);
                          setEWorkerCode(w.workerCode);
                          setEWorkerName(w.fullName);
                          if (w.unitName) setEApplicantUnit(w.unitName);
                          if (w.nationalId) setENationalCode(w.nationalId);
                          if (w.iban) setEShebaNumber(w.iban);
                          setShowEWorkerDrop(false);
                        }}
                        className="w-full text-right px-3 py-2 hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-slate-900">{w.fullName}</div>
                          <div className="text-[10px] text-slate-500">{w.unitName || "—"}</div>
                        </div>
                        <span dir="ltr" className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                          {w.workerCode}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">واحد *</label>
                <input
                  type="text"
                  required
                  value={eApplicantUnit}
                  onChange={(e) => setEApplicantUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">مبلغ درخواستی (ریال) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  dir="ltr"
                  value={eRequestedAmount}
                  onChange={(e) => setERequestedAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                />
              </div>
              {isManager && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    مبلغ تایید سرپرست (ریال)
                  </label>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    value={eApprovedAmount}
                    onChange={(e) => setEApprovedAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                  />
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">تعداد ماه کسر از حقوق</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  dir="ltr"
                  value={eInstallmentMonths}
                  onChange={(e) => setEInstallmentMonths(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  کد ملی متقاضی {!isManager ? "*" : "(اختیاری برای فرم‌های قدیمی)"}
                </label>
                <input
                  type="text"
                  required={!isManager}
                  dir="ltr"
                  maxLength={12}
                  value={eNationalCode}
                  onChange={(e) => setENationalCode(e.target.value)}
                  placeholder="0012345678"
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
            </div>

            {selectedWorkerAdvanceCount > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  هشدار: برای این پرسنل در ماه جاری قبلاً {toPersianDigits(selectedWorkerAdvanceCount)} فقره مساعده در سامانه کارکرد ثبت شده است (ثبت همچنان مجاز است).
                </span>
              </div>
            )}

            {(karkardBankName || karkardAccountNo) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام بانک (تکمیل خودکار از کارکرد — قابل ویرایش)
                  </label>
                  <input
                    type="text"
                    value={karkardBankName}
                    onChange={(e) => setKarkardBankName(e.target.value)}
                    placeholder="نام بانک"
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    شماره حساب (اختیاری — قابل ویرایش)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={karkardAccountNo}
                    onChange={(e) => setKarkardAccountNo(e.target.value)}
                    placeholder="شماره حساب"
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-left font-mono text-xs"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                شماره شبا (۲۶ کاراکتر با IR یا ۲۴ رقم) {!isManager ? "*" : "(اختیاری برای فرم‌های قدیمی)"}
              </label>
              <input
                type="text"
                required={!isManager}
                dir="ltr"
                value={eShebaNumber}
                onChange={(e) => setEShebaNumber(e.target.value)}
                placeholder="IR00 0000 0000 0000 0000 0000 00"
                className={`w-full px-3 py-2 rounded-xl border text-left font-mono font-bold tracking-wider ${
                  !eShebaNumber.trim()
                    ? "border-slate-300"
                    : editShebaResult.valid
                    ? "border-emerald-500 bg-emerald-50/40 text-emerald-900"
                    : "border-red-400 bg-red-50/40 text-red-900"
                }`}
              />
              {eShebaNumber.trim() && (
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
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">بابت *</label>
              <input
                type="text"
                required
                value={eReason}
                onChange={(e) => setEReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            {isManager && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">نحوه پرداخت</label>
                  <select
                    value={ePaymentMethod}
                    onChange={(e) =>
                      setEPaymentMethod(e.target.value as "" | "CASH" | "CHECK")
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">نامشخص</option>
                    <option value="CASH">نقدی / کارت‌به‌کارت</option>
                    <option value="CHECK">چک</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">شماره چک</label>
                  <input
                    type="text"
                    dir="ltr"
                    disabled={ePaymentMethod === "CASH"}
                    value={ePaymentMethod === "CASH" ? "" : eCheckNumber}
                    onChange={(e) => setECheckNumber(e.target.value)}
                    placeholder="در صورت پرداخت با چک"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    مبلغ پرداختی (ریال)
                  </label>
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    value={eReceivedAmount}
                    onChange={(e) => setEReceivedAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام دریافت‌کننده
                  </label>
                  <input
                    type="text"
                    value={eReceiverName}
                    onChange={(e) => setEReceiverName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                توضیحات / یادداشت (اختیاری)
              </label>
              <textarea
                rows={2}
                value={eNotes}
                onChange={(e) => setENotes(e.target.value)}
                placeholder="یادداشت یا توضیحات تکمیلی..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <label className="flex items-center gap-2 font-bold text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={eClearApplicantSig}
                onChange={(e) => setEClearApplicantSig(e.target.checked)}
                className="w-4 h-4 accent-amber-600"
              />
              پاک کردن امضای دیجیتال بخش «متقاضی» (جهت امضای دستی روی برگه)
            </label>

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
                disabled={
                  busy ||
                  (!isManager && (!editShebaResult.valid || !editNationalCodeValid)) ||
                  (eShebaNumber.trim().length > 0 && !editShebaResult.valid) ||
                  (editCleanNationalCode.length > 0 && !editNationalCodeValid)
                }
                className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold cursor-pointer"
              >
                {busy ? "در حال ذخیره..." : "ذخیره تغییرات"}
              </button>
            </div>
          </form>
        </div>
      )}
      {auditTarget && (
        <FinanceAuditModal
          entityType="ADVANCE_REQUEST"
          entityId={auditTarget.entityId}
          title={auditTarget.title}
          onClose={() => setAuditTarget(null)}
        />
      )}
    </div>
  );
}

export function NoInvoiceTab({
  userRole,
  currentUserId,
  userFullName,
  projectName,
  openNewOnMount = false,
}: {
  userRole: string;
  currentUserId?: string;
  userFullName: string;
  projectName: string;
  openNewOnMount?: boolean;
}) {
  const [list, setList] = useState<NoInvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(openNewOnMount);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [auditTarget, setAuditTarget] = useState<{
    entityId: string;
    title: string;
  } | null>(null);

  const [officeOrSiteName, setOfficeOrSiteName] = useState(
    projectName || "کارگاه خط انتقال نهم کارگاه مرکزی"
  );
  useEffect(() => {
    if (projectName) {
      setOfficeOrSiteName((prev) =>
        !prev || prev === "کارگاه خط انتقال نهم کارگاه مرکزی" ? projectName : prev
      );
    }
  }, [projectName]);
  const [requesterName, setRequesterName] = useState(userFullName || "");
  const [pettyCashName, setPettyCashName] = useState("");
  const [techManagerName, setTechManagerName] = useState("");
  const [autoApprove, setAutoApprove] = useState(
    userRole === "ADMIN" || userRole === "SITE_SUPERVISOR"
  );
  const [items, setItems] = useState<
    Array<{ description: string; quantity: string; price: string; notes: string }>
  >([{ description: "", quantity: "1", price: "", notes: "" }]);

  // Supervisor Approve-with-Adjustment Modal (FM15)
  const [approveForm, setApproveForm] = useState<NoInvoiceRow | null>(null);
  const [aItems, setAItems] = useState<
    Array<{ description: string; quantity: string; price: string; notes: string }>
  >([]);
  const [aNotes, setANotes] = useState("");

  // Full Edit Modal (ADMIN & SITE_SUPERVISOR)
  const [editForm, setEditForm] = useState<NoInvoiceRow | null>(null);
  const [eOffice, setEOffice] = useState("");
  const [eRequester, setERequester] = useState("");
  const [ePettyCashName, setEPettyCashName] = useState("");
  const [eTechManagerName, setETechManagerName] = useState("");
  const [eNotes, setENotes] = useState("");
  const [eItems, setEItems] = useState<
    Array<{ description: string; quantity: string; price: string; notes: string }>
  >([]);
  const [eClearReqSig, setEClearReqSig] = useState(false);

  const isManager = ["ADMIN", "SITE_SUPERVISOR"].includes(userRole);
  const canViewPurchaseLink = PURCHASE_LINK_ROLES.includes(userRole);

  const nifCounts = useMemo(() => {
    const c = { ALL: list.length, PENDING_SUPERVISOR: 0, APPROVED: 0, SETTLED: 0, REJECTED: 0 };
    for (const f of list) {
      if (f.status in c) c[f.status as keyof typeof c]++;
    }
    return c;
  }, [list]);

  const filteredForms = useMemo(() => {
    const qNorm = toEnglishDigits(searchQ.trim()).toLowerCase();
    return list.filter((f) => {
      if (statusFilter !== "ALL" && f.status !== statusFilter) return false;
      if (!qNorm) return true;
      return (
        toEnglishDigits(f.formNumber).toLowerCase().includes(qNorm) ||
        toEnglishDigits(f.officeOrSiteName).toLowerCase().includes(qNorm) ||
        toEnglishDigits(f.requesterName).toLowerCase().includes(qNorm) ||
        f.items.some((it) =>
          toEnglishDigits(it.description).toLowerCase().includes(qNorm)
        )
      );
    });
  }, [list, statusFilter, searchQ]);

  const filteredFormsTotal = useMemo(
    () => filteredForms.reduce((sum, f) => sum + (f.totalAmount || 0), 0),
    [filteredForms]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/finance/no-invoice");
      if (res.ok) {
        const d = await res.json();
        setList(d.forms || []);
      } else {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "خطا در دریافت لیست فرم‌های خرید بدون فاکتور");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const cleanItems = items
      .filter((it) => it.description.trim() && Number(it.quantity) > 0)
      .map((it) => ({
        description: it.description.trim(),
        quantity: Number(it.quantity),
        price: Number(it.price) || 0,
        notes: it.notes.trim() || null,
      }));
    if (cleanItems.length === 0) {
      setErr("حداقل یک ردیف با شرح معتبر وارد کنید.");
      return;
    }

    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/finance/no-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          officeOrSiteName,
          requesterName,
          pettyCashName: pettyCashName.trim() || null,
          techManagerName: techManagerName.trim() || null,
          autoApprove,
          items: cleanItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت فرم");
      } else {
        setShowNew(false);
        setItems([{ description: "", quantity: "1", price: "", notes: "" }]);
        setMsg(`فرم خرید بدون فاکتور ${data.form.formNumber} ثبت شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(id: string, action: "APPROVE" | "REJECT" | "SETTLE") {
    let rejectNote: string | undefined;
    if (action === "REJECT") {
      const entered = window.prompt("علت رد فرم خرید بدون فاکتور را وارد کنید (اختیاری):");
      if (entered === null) return;
      rejectNote = entered.trim() || undefined;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/no-invoice/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(rejectNote !== undefined ? { notes: rejectNote } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ثبت عملیات");
      } else {
        setMsg(
          action === "SETTLE"
            ? "فرم تایید و تسویه مالی شد."
            : action === "APPROVE"
            ? "فرم توسط سرپرست کارگاه تایید شد."
            : "فرم رد شد."
        );
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  const draftTotal = items.reduce((s, it) => s + (Number(it.price) || 0), 0);
  const editTotal = eItems.reduce((s, it) => s + (Number(it.price) || 0), 0);
  const approveTotal = aItems.reduce((s, it) => s + (Number(it.price) || 0), 0);

  function openApproveNoInvoiceModal(f: NoInvoiceRow) {
    setApproveForm(f);
    setAItems(
      f.items.map((it) => ({
        description: it.description,
        quantity: String(it.quantity),
        price: String(it.price),
        notes: it.notes || "",
      }))
    );
    setANotes(f.notes || "");
  }

  async function handleConfirmApproveNoInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!approveForm) return;
    const cleanItems = aItems
      .filter((it) => it.description.trim() && Number(it.quantity) > 0)
      .map((it) => ({
        description: it.description.trim(),
        quantity: Number(it.quantity),
        price: Math.max(0, Number(it.price) || 0),
        notes: it.notes.trim() || null,
      }));
    if (cleanItems.length === 0) {
      setErr("حداقل یک ردیف معتبر باید در فرم وجود داشته باشد.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/no-invoice/${approveForm.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          items: cleanItems,
          notes: aNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در تایید فرم خرید بدون فاکتور");
      } else {
        setApproveForm(null);
        setMsg(
          `فرم خرید بدون فاکتور ${approveForm.formNumber} با جمع ${formatNumberFa(
            approveTotal
          )} ریال تایید شد.`
        );
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  function openEditNoInvoice(f: NoInvoiceRow) {
    setEditForm(f);
    setEOffice(f.officeOrSiteName);
    setERequester(f.requesterName);
    setEPettyCashName(f.pettyCashName || "");
    setETechManagerName(f.techManagerName || "");
    setENotes(f.notes || "");
    setEItems(
      f.items.map((it) => ({
        description: it.description,
        quantity: String(it.quantity),
        price: String(it.price),
        notes: it.notes || "",
      }))
    );
    setEClearReqSig(false);
  }

  async function handleSaveEditNoInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!editForm) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/no-invoice/${editForm.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EDIT",
          officeOrSiteName: eOffice,
          requesterName: eRequester,
          pettyCashName: ePettyCashName.trim() || null,
          techManagerName: eTechManagerName.trim() || null,
          notes: eNotes.trim() || null,
          clearRequesterSignature: eClearReqSig,
          items: eItems
            .filter((it) => it.description.trim() && Number(it.quantity) > 0)
            .map((it) => ({
              description: it.description.trim(),
              quantity: Number(it.quantity),
              price: Number(it.price) || 0,
              notes: it.notes.trim() || null,
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "خطا در ویرایش فرم");
      } else {
        setEditForm(null);
        setMsg(`فرم خرید بدون فاکتور ${editForm.formNumber} ویرایش شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteNoInvoice(f: NoInvoiceRow) {
    if (!window.confirm(`آیا از حذف کامل فرم ${f.formNumber} مطمئن هستید؟`)) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`/api/finance/no-invoice/${f.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "خطا در حذف فرم");
      } else {
        setMsg(`فرم ${f.formNumber} حذف شد.`);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-2">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => setErr("")}
            aria-label="بستن خطا"
            className="p-0.5 rounded hover:bg-red-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg("")}
            aria-label="بستن پیام"
            className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs text-slate-600 font-bold">
          فرم‌های خریدهای بدون فاکتور (کد سند FM15)
        </div>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          ثبت خرید بدون فاکتور جدید (FM15)
        </button>
      </div>

      {/* Search, Filtered Total & Status Filters */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="جستجو بر اساس شماره فرم، کارگاه/پروژه، درخواست‌کننده یا شرح اقلام..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs shrink-0">
            <span className="text-slate-600">
              جمع مبالغ نمایش‌داده‌شده ({toPersianDigits(filteredForms.length)} فرم):{" "}
            </span>
            <strong className="text-indigo-800 text-sm">
              {formatNumberFa(filteredFormsTotal)} ریال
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
              label: "منتظر تسویه مالی",
              activeCls: "bg-sky-700 text-white",
            },
            { key: "SETTLED", label: "تسویه‌شده‌ها", activeCls: "bg-emerald-600 text-white" },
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
              {f.label} ({toPersianDigits(nifCounts[f.key as keyof typeof nifCounts] ?? 0)})
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          در حال بارگذاری...
        </div>
      ) : filteredForms.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
          هیچ فرم خرید بدون فاکتوری با این فیلتر یافت نشد.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredForms.map((f) => (
            <div
              key={f.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-black text-sm text-slate-900">
                    {toPersianDigits(f.formNumber)}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      NO_INVOICE_STATUS_COLORS[f.status] || "bg-slate-100"
                    }`}
                  >
                    {NO_INVOICE_STATUS_LABELS[f.status] || f.status}
                  </span>
                  <span className="font-extrabold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-lg">
                    جمع: {formatNumberFa(f.totalAmount)} ریال
                  </span>
                </div>
                <div className="text-slate-700 font-semibold">
                  {f.items.map((it) => `${it.description} (${toPersianDigits(it.quantity)})`).join(" • ")}
                </div>
                <div className="text-[11px] text-slate-500">
                  تاریخ: {formatJalaliPersian(f.jalaliDate)} • کارگاه/پروژه:{" "}
                  {f.officeOrSiteName} • درخواست‌کننده: {f.requesterName}
                </div>
                {f.notes && (
                  <div
                    className={`mt-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                      f.status === "REJECTED"
                        ? "bg-red-50 border-red-200 text-red-800"
                        : "bg-sky-50 border-sky-200 text-sky-900"
                    }`}
                  >
                    <strong>
                      {f.status === "REJECTED"
                        ? "علت رد / یادداشت سرپرست: "
                        : "یادداشت / توضیحات: "}
                    </strong>
                    {f.notes}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {f.status === "PENDING_SUPERVISOR" &&
                  ["ADMIN", "SITE_SUPERVISOR"].includes(userRole) && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openApproveNoInvoiceModal(f)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        تایید سرپرست
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(f.id, "REJECT")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        رد
                      </button>
                    </>
                  )}
                {f.status === "APPROVED" &&
                  ["ADMIN", "SITE_SUPERVISOR", "FINANCE"].includes(userRole) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(f.id, "SETTLE")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      تایید و تسویه مالی
                    </button>
                  )}
                {f.purchaseRequestId && canViewPurchaseLink && (
                  <Link
                    href={`/purchases/${f.purchaseRequestId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-bold"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    برگه خرید
                  </Link>
                )}
                <Link
                  href={`/finance/no-invoice/${f.id}/print`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  چاپ FM15
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setAuditTarget({
                      entityId: f.formNumber,
                      title: `خرید بدون فاکتور ${toPersianDigits(f.formNumber)} (${f.officeOrSiteName})`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  تاریخچه
                </button>
                {(isManager ||
                  (Boolean(currentUserId) &&
                    (f.createdById ?? f.createdBy?.id) === currentUserId &&
                    f.status === "PENDING_SUPERVISOR")) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditNoInvoice(f)}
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
                    onClick={() => handleDeleteNoInvoice(f)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New No-Invoice Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-3 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ثبت فرم خریدهای بدون فاکتور (FM15)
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
                  نام دفتر / پروژه / کارگاه *
                </label>
                <input
                  type="text"
                  required
                  value={officeOrSiteName}
                  onChange={(e) => setOfficeOrSiteName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  درخواست‌کننده *
                </label>
                <input
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تنخواه‌دار (اختیاری)
                </label>
                <input
                  type="text"
                  value={pettyCashName}
                  onChange={(e) => setPettyCashName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مدیر فنی و پشتیبانی (اختیاری)
                </label>
                <input
                  type="text"
                  value={techManagerName}
                  onChange={(e) => setTechManagerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">اقلام خرید بدون فاکتور *</span>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { description: "", quantity: "1", price: "", notes: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-indigo-700 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن ردیف
                </button>
              </div>

              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, description: e.target.value } : x
                        )
                      )
                    }
                    placeholder="شرح *"
                    className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    dir="ltr"
                    value={it.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, quantity: e.target.value } : x
                        )
                      )
                    }
                    placeholder="تعداد"
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 text-center"
                  />
                  <input
                    type="number"
                    min="0"
                    required
                    dir="ltr"
                    value={it.price}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, price: e.target.value } : x
                        )
                      )
                    }
                    placeholder="قیمت (ریال)"
                    className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-300 text-left font-bold"
                  />
                  <input
                    type="text"
                    value={it.notes}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, notes: e.target.value } : x
                        )
                      )
                    }
                    placeholder="توضیحات"
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300"
                  />
                  <button
                    type="button"
                    disabled={items.length <= 1}
                    onClick={() =>
                      setItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer flex justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              <div className="text-left font-black text-indigo-800 pt-1">
                جمع کل: {formatNumberFa(draftTotal)} ریال
              </div>
            </div>

            {["ADMIN", "SITE_SUPERVISOR"].includes(userRole) && (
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
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold cursor-pointer"
              >
                {busy ? "در حال ثبت..." : "ثبت خرید بدون فاکتور"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit No-Invoice Modal (ADMIN & SITE_SUPERVISOR) */}
      {editForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEditNoInvoice}
            className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-3 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش فرم خرید بدون فاکتور {toPersianDigits(editForm.formNumber)}
              </h3>
              <button
                type="button"
                onClick={() => setEditForm(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  نام دفتر / پروژه / کارگاه *
                </label>
                <input
                  type="text"
                  required
                  value={eOffice}
                  onChange={(e) => setEOffice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  درخواست‌کننده *
                </label>
                <input
                  type="text"
                  required
                  value={eRequester}
                  onChange={(e) => setERequester(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تنخواه‌دار (اختیاری)
                </label>
                <input
                  type="text"
                  value={ePettyCashName}
                  onChange={(e) => setEPettyCashName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  مدیر فنی و پشتیبانی (اختیاری)
                </label>
                <input
                  type="text"
                  value={eTechManagerName}
                  onChange={(e) => setETechManagerName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                توضیحات کلی فرم (اختیاری)
              </label>
              <textarea
                rows={2}
                value={eNotes}
                onChange={(e) => setENotes(e.target.value)}
                placeholder="یادداشت یا توضیحات تکمیلی..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">اقلام فرم *</span>
                <button
                  type="button"
                  onClick={() =>
                    setEItems((prev) => [
                      ...prev,
                      { description: "", quantity: "1", price: "0", notes: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-indigo-700 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن ردیف
                </button>
              </div>
              {eItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) =>
                      setEItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, description: e.target.value } : x
                        )
                      )
                    }
                    placeholder="شرح"
                    className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    dir="ltr"
                    value={it.quantity}
                    onChange={(e) =>
                      setEItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, quantity: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 text-center"
                  />
                  <input
                    type="number"
                    min="0"
                    required
                    dir="ltr"
                    value={it.price}
                    onChange={(e) =>
                      setEItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, price: e.target.value } : x
                        )
                      )
                    }
                    placeholder="قیمت (ریال)"
                    className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-300 text-left font-bold"
                  />
                  <input
                    type="text"
                    value={it.notes}
                    onChange={(e) =>
                      setEItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, notes: e.target.value } : x
                        )
                      )
                    }
                    placeholder="توضیحات"
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300"
                  />
                  <button
                    type="button"
                    disabled={eItems.length <= 1}
                    onClick={() =>
                      setEItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer flex justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              <div className="text-left font-black text-indigo-800 pt-1">
                جمع کل: {formatNumberFa(editTotal)} ریال
              </div>
            </div>

            <label className="flex items-center gap-2 font-bold text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={eClearReqSig}
                onChange={(e) => setEClearReqSig(e.target.checked)}
                className="w-4 h-4 accent-amber-600"
              />
              پاک کردن امضای دیجیتال بخش «درخواست‌کننده»
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditForm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold cursor-pointer"
              >
                ذخیره تغییرات
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supervisor Approve-with-Adjustment Modal (FM15) */}
      {approveForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmApproveNoInvoice}
            className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-3 shadow-2xl text-xs my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                تایید سرپرست — خرید بدون فاکتور {toPersianDigits(approveForm.formNumber)}
              </h3>
              <button
                type="button"
                onClick={() => setApproveForm(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between flex-wrap gap-2 text-[11px]">
              <span>
                پروژه/کارگاه: <strong>{approveForm.officeOrSiteName}</strong> • درخواست‌کننده:{" "}
                <strong>{approveForm.requesterName}</strong>
              </span>
              <span className="text-slate-600">
                جمع اولیه: <strong>{formatNumberFa(approveForm.totalAmount)} ریال</strong>
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">
                  بررسی و اصلاح اقلام و مبالغ (در صورت نیاز)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAItems((prev) => [
                      ...prev,
                      { description: "", quantity: "1", price: "0", notes: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-emerald-700 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن ردیف
                </button>
              </div>
              {aItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) =>
                      setAItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, description: e.target.value } : x
                        )
                      )
                    }
                    placeholder="شرح"
                    className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    dir="ltr"
                    value={it.quantity}
                    onChange={(e) =>
                      setAItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, quantity: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 text-center"
                  />
                  <input
                    type="number"
                    min="0"
                    required
                    dir="ltr"
                    value={it.price}
                    onChange={(e) =>
                      setAItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, price: e.target.value } : x
                        )
                      )
                    }
                    placeholder="قیمت (ریال)"
                    className="col-span-3 px-2 py-1.5 rounded-lg border border-emerald-400 bg-emerald-50/30 text-left font-bold"
                  />
                  <input
                    type="text"
                    value={it.notes}
                    onChange={(e) =>
                      setAItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, notes: e.target.value } : x
                        )
                      )
                    }
                    placeholder="توضیحات"
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300"
                  />
                  <button
                    type="button"
                    disabled={aItems.length <= 1}
                    onClick={() =>
                      setAItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer flex justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <div className="text-left font-black text-emerald-800 pt-1">
                جمع کل تاییدشده: {formatNumberFa(approveTotal)} ریال
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                توضیحات سرپرست (اختیاری)
              </label>
              <input
                type="text"
                value={aNotes}
                onChange={(e) => setANotes(e.target.value)}
                placeholder="یادداشت در صورت اصلاح اقلام یا مبالغ..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveForm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
              >
                {busy ? "در حال ثبت..." : "تایید و ارسال به مالی"}
              </button>
            </div>
          </form>
        </div>
      )}

      {auditTarget && (
        <FinanceAuditModal
          entityType="NO_INVOICE_PURCHASE"
          entityId={auditTarget.entityId}
          title={auditTarget.title}
          onClose={() => setAuditTarget(null)}
        />
      )}
    </div>
  );
}
