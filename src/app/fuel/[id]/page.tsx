"use client";

import React, { useEffect, useState, useCallback, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Edit3,
  Fuel,
  History,
  PackageCheck,
  Plus,
  Printer,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { AppShell, AuthUser } from "@/components/AppShell";
import { SignaturePad } from "@/components/SignaturePad";
import {
  FUEL_STATUS_COLORS,
  FUEL_STATUS_LABELS,
  RECIPIENT_TYPE_LABELS,
} from "@/lib/constants";
import { formatJalaliPersian, formatNumberFa, toPersianDigits } from "@/lib/jalali";

interface FuelItem {
  id: string;
  itemTypeId?: string;
  itemName: string;
  unit: string;
  requestedQty: number;
  approvedQty: number | null;
  deliveredQty: number | null;
  notes: string | null;
}

interface FuelRequestDetail {
  id: string;
  requestNumber: string;
  jalaliDate: string;
  status: string;
  canEdit?: boolean;
  machineInfo: string | null;
  driverOrReceiverName: string | null;
  notes: string | null;
  rejectionReason: string | null;
  approvedJalaliDate: string | null;
  supervisorNotes: string | null;
  deliveredJalaliDate: string | null;
  warehouseNotes: string | null;
  receiverSignatureDataUrl: string | null;
  recipient: { id: string; name: string; type: string; code: string | null };
  requester: { id: string; fullName: string };
  approvedBy: { id: string; fullName: string } | null;
  deliveredBy: { id: string; fullName: string } | null;
  items: FuelItem[];
  auditLogs?: Array<{
    id: string;
    action: string;
    details: string;
    jalaliDateTime: string;
    user: { fullName: string };
  }>;
}

export default function FuelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [reqData, setReqData] = useState<FuelRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Supervisor inputs
  const [approvedQtys, setApprovedQtys] = useState<Record<string, string>>({});
  const [supervisorNotes, setSupervisorNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [showReject, setShowReject] = useState(false);

  // Warehouse delivery inputs
  const [deliveredQtys, setDeliveredQtys] = useState<Record<string, string>>({});
  const [driverName, setDriverName] = useState("");
  const [machineInfo, setMachineInfo] = useState("");
  const [warehouseNotes, setWarehouseNotes] = useState("");
  const [receiverSig, setReceiverSig] = useState<string | null>(null);
  const [issueExitPermit, setIssueExitPermit] = useState(false);
  const [exitDriverOrCarrier, setExitDriverOrCarrier] = useState("");
  const [exitVehicleType, setExitVehicleType] = useState("");
  const [exitPlateNumber, setExitPlateNumber] = useState("");
  const [exitDestinationCompany, setExitDestinationCompany] = useState("");

  // Full Edit Modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [configRecipients, setConfigRecipients] = useState<
    Array<{ id: string; name: string; type: string }>
  >([]);
  const [configItemTypes, setConfigItemTypes] = useState<
    Array<{ id: string; name: string; unit: string }>
  >([]);
  const [editRecipientId, setEditRecipientId] = useState("");
  const [editMachineInfo, setEditMachineInfo] = useState("");
  const [editDriverName, setEditDriverName] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editItems, setEditItems] = useState<
    Array<{
      itemTypeId: string;
      itemName: string;
      unit: string;
      requestedQty: string;
      approvedQty: string;
      deliveredQty: string;
      notes: string;
    }>
  >([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, fuelRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch(`/api/fuel/${id}`),
      ]);
      if (meRes.ok) {
        const md = await meRes.json().catch(() => null);
        if (md?.user) setUser(md.user);
      }
      if (fuelRes.ok) {
        const fd = await fuelRes.json();
        const r: FuelRequestDetail = fd.request;
        setReqData(r);
        const appMap: Record<string, string> = {};
        const delMap: Record<string, string> = {};
        for (const it of r.items) {
          appMap[it.id] = String(it.approvedQty ?? it.requestedQty);
          delMap[it.id] = String(it.deliveredQty ?? it.approvedQty ?? it.requestedQty);
        }
        setApprovedQtys(appMap);
        setDeliveredQtys(delMap);
        setDriverName(r.driverOrReceiverName || "");
        setMachineInfo(r.machineInfo || "");
      } else {
        const fd = await fuelRes.json().catch(() => ({}));
        setError(fd.error || "سند یافت نشد");
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSupervisorAction(action: "APPROVE" | "REJECT") {
    if (!reqData) return;
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch(`/api/fuel/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          supervisorNotes,
          rejectionReason,
          items: reqData.items.map((it) => ({
            id: it.id,
            approvedQty: Number(approvedQtys[it.id] ?? it.requestedQty),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در ثبت عملیات");
      } else {
        setMsg(
          action === "APPROVE"
            ? "درخواست تایید شد و به انبار ارجاع گردید."
            : "درخواست رد شد."
        );
        setShowReject(false);
        await loadData();
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function handleWarehouseDeliver(e: React.FormEvent) {
    e.preventDefault();
    if (!reqData) return;
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch(`/api/fuel/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DELIVER",
          driverOrReceiverName: driverName,
          machineInfo,
          warehouseNotes,
          receiverSignatureDataUrl: receiverSig,
          issueExitPermit,
          exitDriverOrCarrier: issueExitPermit ? exitDriverOrCarrier.trim() || undefined : undefined,
          exitVehicleType: issueExitPermit ? exitVehicleType.trim() || undefined : undefined,
          exitPlateNumber: issueExitPermit ? exitPlateNumber.trim() || undefined : undefined,
          exitDestinationCompany: issueExitPermit ? exitDestinationCompany.trim() || undefined : undefined,
          items: reqData.items.map((it) => ({
            id: it.id,
            deliveredQty: Number(
              deliveredQtys[it.id] ?? it.approvedQty ?? it.requestedQty
            ),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در ثبت تحویل");
      } else {
        setMsg(
          data.exitPermit
            ? `تحویل نهایی ثبت و برگ خروج ${toPersianDigits(data.exitPermit.permitNumber)} به واحد حراست ارسال شد.`
            : "تحویل نهایی با موفقیت ثبت و در کاردکس سوخت اعمال شد."
        );
        setIssueExitPermit(false);
        await loadData();
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!reqData) return;
    if (!window.confirm(`آیا از حذف درخواست سوخت ${toPersianDigits(reqData.requestNumber)} مطمئن هستید؟`)) {
      return;
    }
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const res = await fetch(`/api/fuel/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "خطا در حذف درخواست سوخت");
      } else {
        router.push("/fuel");
      }
    } catch {
      setError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function openEditModal() {
    if (!reqData) return;
    setEditError("");
    setEditRecipientId(reqData.recipient.id);
    setEditMachineInfo(reqData.machineInfo || "");
    setEditDriverName(reqData.driverOrReceiverName || "");
    setEditNotes(reqData.notes || "");
    setEditItems(
      reqData.items.map((it) => ({
        itemTypeId: it.itemTypeId || "",
        itemName: it.itemName,
        unit: it.unit,
        requestedQty: String(it.requestedQty),
        approvedQty: it.approvedQty !== null ? String(it.approvedQty) : "",
        deliveredQty: it.deliveredQty !== null ? String(it.deliveredQty) : "",
        notes: it.notes || "",
      }))
    );
    setShowEditModal(true);

    if (configRecipients.length === 0 || configItemTypes.length === 0) {
      try {
        const res = await fetch("/api/admin/fuel-config?activeOnly=true");
        if (res.ok) {
          const cfg = await res.json().catch(() => null);
          setConfigRecipients(cfg?.recipients || []);
          setConfigItemTypes(cfg?.itemTypes || []);
        } else {
          setEditError("خطا در دریافت لیست تحویل‌گیرندگان و اقلام سوخت.");
        }
      } catch {
        setEditError("خطا در ارتباط با سرور برای دریافت تنظیمات سوخت.");
      }
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!reqData) return;
    setEditError("");
    setMsg("");
    setEditSaving(true);
    try {
      const res = await fetch(`/api/fuel/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "EDIT",
          recipientId: editRecipientId,
          machineInfo: editMachineInfo,
          driverOrReceiverName: editDriverName,
          notes: editNotes,
          items: editItems.map((it) => ({
            itemTypeId: it.itemTypeId || undefined,
            itemName: it.itemName,
            unit: it.unit,
            requestedQty: Number(it.requestedQty),
            approvedQty: it.approvedQty !== "" ? Number(it.approvedQty) : null,
            deliveredQty: it.deliveredQty !== "" ? Number(it.deliveredQty) : null,
            notes: it.notes || null,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error || "خطا در ویرایش درخواست");
      } else {
        setShowEditModal(false);
        setMsg("درخواست سوخت با موفقیت ویرایش شد.");
        await loadData();
      }
    } catch {
      setEditError("خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.");
    } finally {
      setEditSaving(false);
    }
  }

  const canEdit = Boolean(
    reqData &&
      (reqData.canEdit ??
        (user &&
          (["ADMIN", "SITE_SUPERVISOR"].includes(user.role) ||
            (reqData.status === "PENDING_SUPERVISOR" &&
              reqData.requester.id === user.id))))
  );

  const canDelete = Boolean(
    reqData &&
      user &&
      (["ADMIN", "SITE_SUPERVISOR"].includes(user.role) ||
        (reqData.status === "PENDING_SUPERVISOR" &&
          reqData.requester.id === user.id))
  );

  const canApprove =
    reqData?.status === "PENDING_SUPERVISOR" &&
    (user?.role === "SITE_SUPERVISOR" || user?.role === "ADMIN");

  const canDeliver =
    reqData?.status === "PENDING_WAREHOUSE" &&
    (user?.role === "WAREHOUSE_SUPERVISOR" ||
      user?.role === "SITE_SUPERVISOR" ||
      user?.role === "ADMIN");

  const steps = [
    { key: "REQUESTED", label: "ثبت درخواست", done: true },
    {
      key: "SUPERVISOR",
      label: "تایید سرپرست کارگاه",
      done: reqData?.status === "PENDING_WAREHOUSE" || reqData?.status === "DELIVERED",
    },
    {
      key: "DELIVERED",
      label: "تحویل انبار و ثبت کاردکس",
      done: reqData?.status === "DELIVERED",
    },
  ];

  return (
    <AppShell title="جزئیات حواله سوخت و روان‌کارها">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Link
            href="/fuel"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-sky-700"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به لیست سوخت و کاردکس
          </Link>
          {reqData && (
            <div className="flex items-center gap-2 flex-wrap">
              {canEdit && (
                <button
                  type="button"
                  onClick={openEditModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  ویرایش کامل درخواست
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  حذف درخواست
                </button>
              )}
              <Link
                href={`/fuel/${reqData.id}/print`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-sm"
              >
                <Printer className="w-4 h-4" />
                نسخه چاپی حواله
              </Link>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
            {error}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            {msg}
          </div>
        )}

        {loading || !reqData ? (
          <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            {loading ? "در حال بارگذاری..." : "سند یافت نشد."}
          </div>
        ) : (
          <>
            {/* Header + Stepper */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                    <Fuel className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-black text-base text-slate-900">
                        حواله {toPersianDigits(reqData.requestNumber)}
                      </h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          FUEL_STATUS_COLORS[reqData.status] || "bg-slate-100"
                        }`}
                      >
                        {FUEL_STATUS_LABELS[reqData.status] || reqData.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      تاریخ ثبت: {formatJalaliPersian(reqData.jalaliDate)} • درخواست‌کننده:{" "}
                      <strong>{reqData.requester.fullName}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3-step Progress */}
              {reqData.status !== "REJECTED" ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  {steps.map((s, idx) => (
                    <div
                      key={s.key}
                      className={`px-3 py-2.5 rounded-xl border text-center text-[11px] sm:text-xs font-bold leading-snug ${
                        s.done
                          ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                          : "bg-slate-50 border-slate-200 text-slate-400"
                      }`}
                    >
                      {toPersianDigits(idx + 1)}. {s.label}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  <strong>علت رد توسط سرپرست کارگاه:</strong> {reqData.rejectionReason}
                </div>
              )}

              {/* Recipient & Machine info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="text-slate-500 text-[11px]">تحویل‌گیرنده / پیمانکار</div>
                  <div className="font-extrabold text-slate-900 mt-0.5">
                    {reqData.recipient.name} (
                    {RECIPIENT_TYPE_LABELS[reqData.recipient.type] || reqData.recipient.type})
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 text-[11px] flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5" />
                    کد دستگاه / پلاک
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {reqData.machineInfo || "—"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 text-[11px]">راننده / گیرنده حضوری</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {reqData.driverOrReceiverName || "—"}
                  </div>
                </div>
              </div>

              {reqData.notes && (
                <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
                  <strong>توضیحات درخواست‌کننده:</strong>{" "}
                  <span className="whitespace-pre-wrap">{reqData.notes}</span>
                </div>
              )}
              {reqData.supervisorNotes && (
                <div className="text-xs text-sky-950 bg-sky-50 border border-sky-200 p-3 rounded-xl">
                  <strong>
                    یادداشت سرپرست کارگاه
                    {reqData.approvedBy ? ` (${reqData.approvedBy.fullName})` : ""}:
                  </strong>{" "}
                  <span className="whitespace-pre-wrap">{reqData.supervisorNotes}</span>
                </div>
              )}
              {reqData.warehouseNotes && (
                <div className="text-xs text-emerald-950 bg-emerald-50 border border-emerald-200 p-3 rounded-xl">
                  <strong>یادداشت انبار:</strong>{" "}
                  <span className="whitespace-pre-wrap">{reqData.warehouseNotes}</span>
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3 font-extrabold">شرح قلم</th>
                    <th className="p-3 font-extrabold">واحد</th>
                    <th className="p-3 font-extrabold">مقدار درخواستی</th>
                    <th className="p-3 font-extrabold">تایید سرپرست</th>
                    <th className="p-3 font-extrabold">مقدار تحویلی انبار</th>
                    <th className="p-3 font-extrabold">توضیحات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reqData.items.map((it) => (
                    <tr key={it.id}>
                      <td className="p-3 font-bold text-slate-900">{it.itemName}</td>
                      <td className="p-3">{it.unit}</td>
                      <td className="p-3 font-bold">
                        {formatNumberFa(it.requestedQty)}
                      </td>
                      <td className="p-3 font-bold text-sky-700">
                        {it.approvedQty !== null ? formatNumberFa(it.approvedQty) : "—"}
                      </td>
                      <td className="p-3 font-extrabold text-emerald-700">
                        {it.deliveredQty !== null ? formatNumberFa(it.deliveredQty) : "—"}
                      </td>
                      <td className="p-3 text-slate-500">{it.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Supervisor Approval Box */}
            {canApprove && (
              <div className="bg-orange-50/70 rounded-3xl border border-orange-200 p-5 space-y-4 shadow-sm">
                <h3 className="font-extrabold text-sm text-orange-950">
                  اقدام سرپرست کارگاه — بررسی و تایید مقدار
                </h3>
                <div className="space-y-2">
                  {reqData.items.map((it) => (
                    <div
                      key={it.id}
                      className="bg-white p-3 rounded-xl border border-orange-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="text-xs font-bold text-slate-800">
                        {it.itemName} (درخواستی: {formatNumberFa(it.requestedQty)} {it.unit})
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-500">مقدار تاییدشده:</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          dir="ltr"
                          placeholder="۰"
                          value={approvedQtys[it.id] ?? ""}
                          onChange={(e) =>
                            setApprovedQtys((prev) => ({
                              ...prev,
                              [it.id]: e.target.value,
                            }))
                          }
                          className="w-28 px-3 py-1.5 text-xs rounded-lg border border-slate-300 font-bold text-center"
                        />
                        <span className="text-xs text-slate-500">{it.unit}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <input
                  type="text"
                  value={supervisorNotes}
                  onChange={(e) => setSupervisorNotes(e.target.value)}
                  placeholder="یادداشت سرپرست کارگاه (اختیاری)..."
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-orange-200 bg-white"
                />

                {showReject && (
                  <div className="space-y-2 p-3 rounded-xl bg-red-50 border border-red-200">
                    <textarea
                      rows={2}
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="دلیل رد درخواست را بنویسید..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-red-200 bg-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSupervisorAction("REJECT")}
                        className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
                      >
                        تایید نهایی رد درخواست
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReject(false)}
                        className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer"
                      >
                        انصراف
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSupervisorAction("APPROVE")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    تایید و ارجاع به انبار جهت تحویل
                  </button>
                  {!showReject && (
                    <button
                      type="button"
                      onClick={() => setShowReject(true)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-red-300 text-red-600 hover:bg-red-50 text-xs font-bold cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      رد درخواست
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Warehouse Delivery Box */}
            {canDeliver && (
              <form
                onSubmit={handleWarehouseDeliver}
                className="bg-sky-50/70 rounded-3xl border border-sky-200 p-5 space-y-4 shadow-sm"
              >
                <h3 className="font-extrabold text-sm text-sky-950 flex items-center gap-2">
                  <PackageCheck className="w-5 h-5 text-sky-600" />
                  تحویل نهایی توسط انبار و ثبت در کاردکس سوخت
                </h3>
                <p className="text-[11px] text-sky-800 bg-white/70 border border-sky-200 rounded-xl px-3 py-2">
                  تحویل کمتر از مقدار تاییدشده یا حداکثر تا <strong>۱۰٪ بیشتر</strong> مجاز است. به محض ثبت تحویل، پرونده مختومه شده و فقط عدد واقعی تحویلی در کاردکس ثبت می‌گردد.
                </p>

                <div className="space-y-2">
                  {reqData.items.map((it) => {
                    const baseQty = it.approvedQty ?? it.requestedQty;
                    const maxAllowed = Math.floor(baseQty * 1.1 * 10000) / 10000;
                    return (
                    <div
                      key={it.id}
                      className="bg-white p-3 rounded-xl border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="text-xs font-bold text-slate-800">
                        <div>
                          {it.itemName} (تایید سرپرست: {formatNumberFa(baseQty)} {it.unit})
                        </div>
                        <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                          حداکثر مجاز تحویل (تا ۱۰٪ بیشتر):{" "}
                          <strong>{formatNumberFa(maxAllowed)}</strong> {it.unit}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-500">مقدار واقعی تحویلی:</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={maxAllowed}
                          required
                          dir="ltr"
                          placeholder="۰"
                          value={deliveredQtys[it.id] ?? ""}
                          onChange={(e) =>
                            setDeliveredQtys((prev) => ({
                              ...prev,
                              [it.id]: e.target.value,
                            }))
                          }
                          className="w-28 px-3 py-1.5 text-xs rounded-lg border border-slate-300 font-bold text-center"
                        />
                        <span className="text-xs text-slate-500">{it.unit}</span>
                      </div>
                    </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      نام راننده / تحویل‌گیرنده حضوری
                    </label>
                    <input
                      type="text"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="نام فرد تحویل‌گیرنده در محل انبار"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-sky-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      کد دستگاه / پلاک
                    </label>
                    <input
                      type="text"
                      value={machineInfo}
                      onChange={(e) => setMachineInfo(e.target.value)}
                      placeholder="کد دستگاه یا پلاک"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-sky-200 bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    توضیحات انبار (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={warehouseNotes}
                    onChange={(e) => setWarehouseNotes(e.target.value)}
                    placeholder="شماره کنتور، شماره مخزن یا توضیحات..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-sky-200 bg-white"
                  />
                </div>

                <div className="bg-white p-4 rounded-2xl border border-sky-200">
                  <SignaturePad
                    value={receiverSig}
                    onChange={setReceiverSig}
                    label="امضای تحویل‌گیرنده / راننده روی صفحه (اختیاری)"
                    allowUpload={false}
                    height={140}
                  />
                </div>

                {/* Optional Exit Permit Toggle */}
                <div className="bg-white p-4 rounded-2xl border border-sky-200 space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={issueExitPermit}
                      onChange={(e) => setIssueExitPermit(e.target.checked)}
                      className="w-4 h-4 accent-sky-700 rounded"
                    />
                    <span className="text-xs font-extrabold text-slate-800">
                      صدور برگ خروج کالا از کارگاه (ارسال به واحد حراست)
                    </span>
                  </label>

                  {issueExitPermit && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          حامل / راننده (توسط)
                        </label>
                        <input
                          type="text"
                          value={exitDriverOrCarrier}
                          onChange={(e) => setExitDriverOrCarrier(e.target.value)}
                          placeholder={driverName || "نام راننده / حامل"}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          نوع خودرو
                        </label>
                        <input
                          type="text"
                          value={exitVehicleType}
                          onChange={(e) => setExitVehicleType(e.target.value)}
                          placeholder="مثلاً: تانکر، وانت، نیسان"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          شماره انتظامی (پلاک)
                        </label>
                        <input
                          type="text"
                          value={exitPlateNumber}
                          onChange={(e) => setExitPlateNumber(e.target.value)}
                          placeholder={machineInfo || "پلاک خودرو"}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          جهت (شرکت / پیمانکاری مقصد)
                        </label>
                        <input
                          type="text"
                          value={exitDestinationCompany}
                          onChange={(e) => setExitDestinationCompany(e.target.value)}
                          placeholder={reqData.recipient.name}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold shadow-lg cursor-pointer"
                >
                  <PackageCheck className="w-4 h-4" />
                  {busy ? "در حال ثبت..." : "ثبت تحویل نهایی و درج در کاردکس"}
                </button>
              </form>
            )}

            {/* Final Delivery Audit & Signature Preview */}
            {reqData.status === "DELIVERED" && (
              <div className="bg-emerald-50/70 rounded-3xl border border-emerald-200 p-5 space-y-3">
                <div className="font-extrabold text-sm text-emerald-950">
                  گزارش تایید و تحویل نهایی
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-xl border border-emerald-100">
                    <div className="text-slate-500">تایید سرپرست کارگاه</div>
                    <div className="font-bold mt-0.5">
                      {reqData.approvedBy?.fullName || "—"} (
                      {reqData.approvedJalaliDate
                        ? formatJalaliPersian(reqData.approvedJalaliDate)
                        : "—"}
                      )
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-emerald-100">
                    <div className="text-slate-500">تحویل‌دهنده انبار</div>
                    <div className="font-bold mt-0.5">
                      {reqData.deliveredBy?.fullName || "—"} (
                      {reqData.deliveredJalaliDate
                        ? formatJalaliPersian(reqData.deliveredJalaliDate)
                        : "—"}
                      )
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-emerald-100">
                    <div className="text-slate-500">امضای تحویل‌گیرنده</div>
                    {reqData.receiverSignatureDataUrl ? (
                      <img
                        src={reqData.receiverSignatureDataUrl}
                        alt="امضای تحویل‌گیرنده"
                        className="h-14 mt-1 object-contain"
                      />
                    ) : (
                      <div className="text-slate-400 mt-1">ثبت بدون امضای صفحه</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Full Audit Log */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-600" />
                تاریخچه کامل عملیات و کنترل نقاط (Audit Log)
              </h3>
              {reqData.auditLogs && reqData.auditLogs.length > 0 ? (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {reqData.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                    >
                      <div className="text-slate-800 leading-relaxed">{log.details}</div>
                      <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                        <span>{log.user?.fullName || "سیستم"}</span>
                        <span>{formatJalaliPersian(log.jalaliDateTime)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-2">
                  هنوز رویدادی در تاریخچه این حواله ثبت نشده است.
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Full Edit Modal */}
      {showEditModal && reqData && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش کامل حواله سوخت {toPersianDigits(reqData.requestNumber)}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    تحویل‌گیرنده / پیمانکار *
                  </label>
                  <select
                    value={editRecipientId}
                    onChange={(e) => setEditRecipientId(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    {configRecipients.length === 0 && (
                      <option value={reqData.recipient.id}>
                        {reqData.recipient.name}
                      </option>
                    )}
                    {configRecipients.map((rec) => (
                      <option key={rec.id} value={rec.id}>
                        {rec.name} ({RECIPIENT_TYPE_LABELS[rec.type] || rec.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    نام راننده / گیرنده حضوری
                  </label>
                  <input
                    type="text"
                    value={editDriverName}
                    onChange={(e) => setEditDriverName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    کد دستگاه / پلاک
                  </label>
                  <input
                    type="text"
                    value={editMachineInfo}
                    onChange={(e) => setEditMachineInfo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    توضیحات کلی
                  </label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">اقلام سوخت / روان‌کار *</span>
                  <button
                    type="button"
                    onClick={() => {
                      const first = configItemTypes[0];
                      setEditItems((prev) => [
                        ...prev,
                        {
                          itemTypeId: first?.id || "",
                          itemName: first?.name || "",
                          unit: first?.unit || "لیتر",
                          requestedQty: "100",
                          approvedQty:
                            reqData.status !== "PENDING_SUPERVISOR" ? "100" : "",
                          deliveredQty: reqData.status === "DELIVERED" ? "100" : "",
                          notes: "",
                        },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 text-sky-700 font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    افزودن قلم
                  </button>
                </div>

                {editItems.map((it, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                      <div className="sm:col-span-5">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5 sm:hidden">
                          نوع سوخت / روان‌کار
                        </label>
                        <select
                          value={it.itemTypeId}
                          onChange={(e) => {
                            const chosen = configItemTypes.find(
                              (t) => t.id === e.target.value
                            );
                            setEditItems((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      itemTypeId: e.target.value,
                                      itemName: chosen?.name || x.itemName,
                                      unit: chosen?.unit || x.unit,
                                    }
                                  : x
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                        >
                          {!configItemTypes.some((t) => t.id === it.itemTypeId) && (
                            <option value={it.itemTypeId}>{it.itemName}</option>
                          )}
                          {configItemTypes.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.unit})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5 sm:hidden">
                          مقدار درخواستی
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          required
                          dir="ltr"
                          title="مقدار درخواستی"
                          placeholder="مثلاً ۱۰۰"
                          value={it.requestedQty}
                          onChange={(e) =>
                            setEditItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, requestedQty: e.target.value } : x
                              )
                            )
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-bold"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5 sm:hidden">
                          واحد
                        </label>
                        <input
                          type="text"
                          value={it.unit}
                          onChange={(e) =>
                            setEditItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, unit: e.target.value } : x
                              )
                            )
                          }
                          placeholder="واحد"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center"
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end sm:justify-center">
                        <button
                          type="button"
                          disabled={editItems.length <= 1}
                          onClick={() =>
                            setEditItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer flex justify-center"
                          title="حذف ردیف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {reqData.status === "PENDING_SUPERVISOR" ? (
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          توضیح قلم
                        </label>
                        <input
                          type="text"
                          value={it.notes}
                          onChange={(e) =>
                            setEditItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, notes: e.target.value } : x
                              )
                            )
                          }
                          placeholder="توضیح اختیاری..."
                          className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            مقدار تایید سرپرست
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            dir="ltr"
                            placeholder="۰"
                            value={it.approvedQty}
                            onChange={(e) =>
                              setEditItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, approvedQty: e.target.value } : x
                                )
                              )
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-center font-bold"
                          />
                        </div>
                        {reqData.status === "DELIVERED" && (
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">
                              مقدار تحویلی انبار (کاردکس)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              dir="ltr"
                              placeholder="۰"
                              value={it.deliveredQty}
                              onChange={(e) =>
                                setEditItems((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, deliveredQty: e.target.value } : x
                                  )
                                )
                              }
                              className="w-full px-2 py-1 rounded-lg border border-emerald-300 bg-white text-center font-bold"
                            />
                          </div>
                        )}
                        <div className={reqData.status === "DELIVERED" ? "" : "col-span-1 sm:col-span-2"}>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            توضیح قلم
                          </label>
                          <input
                            type="text"
                            value={it.notes}
                            onChange={(e) =>
                              setEditItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, notes: e.target.value } : x
                                )
                              )
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold cursor-pointer"
                >
                  {editSaving ? "در حال ذخیره..." : "ذخیره تغییرات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
