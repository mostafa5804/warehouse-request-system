"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Building2,
  Database,
  Edit3,
  Fuel,
  Save,
  Send,
  Settings2,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RECIPIENT_TYPE_LABELS, ROLES, ROLE_LABELS } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";

interface Dept {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  _count?: { users: number; materialRequests: number };
}

interface AdminUser {
  id: string;
  fullName: string;
  username: string;
  role: string;
  departmentId: string | null;
  department: { name: string } | null;
  phone: string | null;
  messengerChatId: string | null;
  canRequestFuel?: boolean;
  canRequestAdvance?: boolean;
  canRequestNoInvoice?: boolean;
  canRequestDailyWage?: boolean;
  isActive: boolean;
}

interface FuelRecipientRow {
  id: string;
  name: string;
  type: string;
  code: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  _count?: { fuelRequests: number };
}

interface FuelItemTypeRow {
  id: string;
  name: string;
  unit: string;
  isActive: boolean;
  _count?: { fuelRequestItems: number };
}

interface SettingsModel {
  companyName: string;
  projectName: string;
  warehouseFormCode: string;
  purchaseFormCode: string;
  logoUrl: string;
  appIconUrl?: string;
  enableUnitSupervisor: boolean;
  enableSupportSupervisor: boolean;
  slaThresholdHours?: number;
  publicBaseUrl?: string | null;
  baleBotToken: string | null;
  telegramBotToken: string | null;
  webhookUrl: string | null;
}

export default function AdminPage() {
  const [tab, setTab] = useState<"users" | "departments" | "fuel" | "settings">("users");
  const [currentUserId, setCurrentUserId] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [fuelRecipients, setFuelRecipients] = useState<FuelRecipientRow[]>([]);
  const [fuelItems, setFuelItems] = useState<FuelItemTypeRow[]>([]);
  const [settings, setSettings] = useState<SettingsModel | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // New user form
  const [uFullName, setUFullName] = useState("");
  const [uUsername, setUUsername] = useState("");
  const [uPassword, setUPassword] = useState("");
  const [uRole, setURole] = useState("REQUESTER");
  const [uDeptId, setUDeptId] = useState("");
  const [uPhone, setUPhone] = useState("");
  const [uChatId, setUChatId] = useState("");
  const [uCanFuel, setUCanFuel] = useState(false);
  const [uCanAdvance, setUCanAdvance] = useState(false);
  const [uCanNoInvoice, setUCanNoInvoice] = useState(false);
  const [uCanDailyWage, setUCanDailyWage] = useState(false);

  // Fuel recipient & item forms
  const [recName, setRecName] = useState("");
  const [recType, setRecType] = useState<"CONTRACTOR" | "COMPANY" | "OTHER">("CONTRACTOR");
  const [recCode, setRecCode] = useState("");
  const [recPhone, setRecPhone] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemUnit, setItemUnit] = useState("لیتر");

  // Notification test
  const [testChatId, setTestChatId] = useState("");
  const [testingNotif, setTestingNotif] = useState(false);

  // Editing User Modal
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [editNewPass, setEditNewPass] = useState("");

  // New dept form
  const [dName, setDName] = useState("");
  const [dCode, setDCode] = useState("");

  // Editing Dept Modal
  const [editDept, setEditDept] = useState<Dept | null>(null);

  // Logo & App Icon files
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [appIconFile, setAppIconFile] = useState<File | null>(null);

  const loadAll = useCallback(async () => {
    const [uRes, dRes, sRes, fRes] = await Promise.all([
      fetch("/api/admin/users"),
      fetch("/api/admin/departments"),
      fetch("/api/admin/settings"),
      fetch("/api/admin/fuel-config"),
    ]);
    if (uRes.ok) {
      const ud = await uRes.json();
      setUsers(ud.users || []);
      if (ud.currentUserId) setCurrentUserId(ud.currentUserId);
    }
    if (dRes.ok) {
      const dd = await dRes.json();
      setDepartments(dd.departments || []);
      if (dd.departments?.length > 0 && !uDeptId) {
        setUDeptId(dd.departments[0].id);
      }
    }
    if (sRes.ok) {
      const sd = await sRes.json();
      setSettings(sd.settings);
    }
    if (fRes.ok) {
      const fd = await fRes.json();
      setFuelRecipients(fd.recipients || []);
      setFuelItems(fd.itemTypes || []);
    }
  }, [uDeptId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: uFullName,
        username: uUsername,
        password: uPassword,
        role: uRole,
        departmentId: uDeptId || null,
        phone: uPhone || null,
        messengerChatId: uChatId || null,
        canRequestFuel: uCanFuel,
        canRequestAdvance: uCanAdvance,
        canRequestNoInvoice: uCanNoInvoice,
        canRequestDailyWage: uCanDailyWage,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ایجاد کاربر");
    } else {
      setMsg(`کاربر «${data.user.fullName}» با موفقیت ایجاد شد.`);
      setUFullName("");
      setUUsername("");
      setUPassword("");
      setUPhone("");
      setUChatId("");
      setUCanFuel(false);
      setUCanAdvance(false);
      setUCanNoInvoice(false);
      setUCanDailyWage(false);
      await loadAll();
    }
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editUser.id,
        fullName: editUser.fullName,
        username: editUser.username,
        role: editUser.role,
        departmentId: editUser.departmentId || null,
        phone: editUser.phone || null,
        messengerChatId: editUser.messengerChatId || null,
        canRequestFuel: Boolean(editUser.canRequestFuel),
        canRequestAdvance: Boolean(editUser.canRequestAdvance),
        canRequestNoInvoice: Boolean(editUser.canRequestNoInvoice),
        canRequestDailyWage: Boolean(editUser.canRequestDailyWage),
        isActive: editUser.isActive,
        ...(editNewPass.trim() ? { newPassword: editNewPass.trim() } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ویرایش کاربر");
    } else {
      setMsg(`اطلاعات کاربر «${data.user.fullName}» ذخیره شد.`);
      setEditUser(null);
      setEditNewPass("");
      await loadAll();
    }
  }

  async function toggleUserActive(u: AdminUser) {
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, isActive: !u.isActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در تغییر وضعیت کاربر");
    } else {
      await loadAll();
    }
  }

  async function handleDeleteUser(u: AdminUser) {
    if (!window.confirm(`آیا از حذف کاربر «${u.fullName}» مطمئن هستید؟`)) return;
    setError("");
    setMsg("");
    const res = await fetch(`/api/admin/users?id=${u.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در حذف کاربر");
    } else {
      setMsg(`کاربر «${u.fullName}» حذف شد.`);
      await loadAll();
    }
  }

  async function handleCreateDept(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: dName, code: dCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ایجاد واحد");
    } else {
      setMsg(`واحد «${data.department.name}» ایجاد شد.`);
      setDName("");
      setDCode("");
      await loadAll();
    }
  }

  async function handleSaveEditDept(e: React.FormEvent) {
    e.preventDefault();
    if (!editDept) return;
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/departments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editDept.id,
        name: editDept.name,
        code: editDept.code,
        isActive: editDept.isActive,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ویرایش واحد");
    } else {
      setMsg(`واحد «${data.department.name}» ویرایش شد.`);
      setEditDept(null);
      await loadAll();
    }
  }

  async function handleDeleteDept(d: Dept) {
    if (!window.confirm(`آیا از حذف «${d.name}» مطمئن هستید؟`)) return;
    setError("");
    setMsg("");
    const res = await fetch(`/api/admin/departments?id=${d.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در حذف واحد");
    } else {
      setMsg(`واحد «${d.name}» حذف شد.`);
      await loadAll();
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setError("");
    setMsg("");

    const formData = new FormData();
    formData.set("companyName", settings.companyName);
    formData.set("projectName", settings.projectName);
    formData.set("warehouseFormCode", settings.warehouseFormCode);
    formData.set("purchaseFormCode", settings.purchaseFormCode);
    formData.set("enableUnitSupervisor", String(settings.enableUnitSupervisor));
    formData.set("enableSupportSupervisor", String(settings.enableSupportSupervisor));
    formData.set("slaThresholdHours", String(settings.slaThresholdHours || 24));
    formData.set("publicBaseUrl", settings.publicBaseUrl || "");
    formData.set("baleBotToken", settings.baleBotToken || "");
    formData.set("telegramBotToken", settings.telegramBotToken || "");
    formData.set("webhookUrl", settings.webhookUrl || "");
    if (logoFile) formData.set("logo", logoFile);
    if (appIconFile) formData.set("appIcon", appIconFile);

    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ذخیره تنظیمات");
    } else {
      setSettings(data.settings);
      setLogoFile(null);
      setAppIconFile(null);
      setMsg("تنظیمات سیستم با موفقیت ذخیره شد.");
    }
  }

  async function handleCreateRecipient(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/fuel-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "recipient",
        name: recName,
        type: recType,
        code: recCode || null,
        phone: recPhone || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ثبت پیمانکار/تحویل‌گیرنده");
    } else {
      setMsg(`تحویل‌گیرنده «${data.recipient.name}» ثبت شد.`);
      setRecName("");
      setRecCode("");
      setRecPhone("");
      await loadAll();
    }
  }

  async function handleToggleRecipient(r: FuelRecipientRow) {
    await fetch("/api/admin/fuel-config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity: "recipient", id: r.id, isActive: !r.isActive }),
    });
    await loadAll();
  }

  async function handleDeleteRecipient(r: FuelRecipientRow) {
    if (!window.confirm(`حذف «${r.name}»؟`)) return;
    setError("");
    const res = await fetch(`/api/admin/fuel-config?entity=recipient&id=${r.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "خطا در حذف");
    else await loadAll();
  }

  async function handleCreateFuelItem(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMsg("");
    const res = await fetch("/api/admin/fuel-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity: "itemType", name: itemName, unit: itemUnit }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطا در ثبت قلم سوخت/روغن");
    } else {
      setMsg(`قلم «${data.itemType.name}» اضافه شد.`);
      setItemName("");
      await loadAll();
    }
  }

  async function handleToggleFuelItem(it: FuelItemTypeRow) {
    await fetch("/api/admin/fuel-config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity: "itemType", id: it.id, isActive: !it.isActive }),
    });
    await loadAll();
  }

  async function handleDeleteFuelItem(it: FuelItemTypeRow) {
    if (!window.confirm(`حذف «${it.name}»؟`)) return;
    setError("");
    const res = await fetch(`/api/admin/fuel-config?entity=itemType&id=${it.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "خطا در حذف");
    else await loadAll();
  }

  async function handleTestNotification() {
    setError("");
    setMsg("");
    setTestingNotif(true);
    try {
      const res = await fetch("/api/admin/test-notification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: testChatId.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطا در تست نوتیفیکیشن");
      } else {
        setMsg(data.summary || "پیام تست ارسال شد.");
      }
    } finally {
      setTestingNotif(false);
    }
  }

  return (
    <AppShell title="پنل مدیریت سیستم، کاربران و واحدها">
      <div className="space-y-5">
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

        {/* Tabs */}
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit flex-wrap">
          <button
            onClick={() => setTab("users")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === "users" ? "bg-sky-700 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Users className="w-4 h-4" />
            کاربران و نقش‌ها
          </button>
          <button
            onClick={() => setTab("departments")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === "departments"
                ? "bg-sky-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Building2 className="w-4 h-4" />
            واحدهای سازمانی
          </button>
          <button
            onClick={() => setTab("fuel")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === "fuel"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Fuel className="w-4 h-4" />
            سوخت و پیمانکاران
          </button>
          <button
            onClick={() => setTab("settings")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === "settings"
                ? "bg-sky-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Settings2 className="w-4 h-4" />
            تنظیمات چرخه و اطلاع‌رسانی
          </button>
        </div>

        {/* Users Tab */}
        {tab === "users" && (
          <div className="space-y-5">
            <form
              onSubmit={handleCreateUser}
              className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4"
            >
              <h2 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-sky-700" />
                تعریف کاربر / نقش جدید (شامل مسئول بخش، انبار، خرید، امور مالی و...)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <input
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  placeholder="نام و نام خانوادگی *"
                  className="px-3 py-2 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={uUsername}
                  onChange={(e) => setUUsername(e.target.value)}
                  placeholder="نام کاربری انگلیسی *"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  placeholder="رمز عبور (حداقل ۴ کاراکتر) *"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <select
                  value={uDeptId}
                  onChange={(e) => setUDeptId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">بدون واحد</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  dir="ltr"
                  value={uPhone}
                  onChange={(e) => setUPhone(e.target.value)}
                  placeholder="شماره موبایل (اختیاری)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={uChatId}
                  onChange={(e) => setUChatId(e.target.value)}
                  placeholder="Chat ID بله/تلگرام (اختیاری)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
                >
                  ایجاد کاربر
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uCanFuel}
                    onChange={(e) => setUCanFuel(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  مجاز به ثبت درخواست سوخت و روان‌کارها
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uCanAdvance}
                    onChange={(e) => setUCanAdvance(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  مجاز به ثبت فرم مساعده (FM12)
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uCanNoInvoice}
                    onChange={(e) => setUCanNoInvoice(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  مجاز به ثبت خرید بدون فاکتور (FM15)
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uCanDailyWage}
                    onChange={(e) => setUCanDailyWage(e.target.checked)}
                    className="w-4 h-4 accent-amber-600"
                  />
                  مجاز به ثبت فرم کارگر روزمزد (FM16)
                </label>
              </div>
            </form>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="p-3">نام کامل</th>
                      <th className="p-3">نام کاربری</th>
                      <th className="p-3">نقش</th>
                      <th className="p-3">واحد</th>
                      <th className="p-3">وضعیت</th>
                      <th className="p-3">عملیات (ویرایش / وضعیت / حذف)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const isSelf = u.id === currentUserId;
                      return (
                        <tr key={u.id}>
                          <td className="p-3 font-bold text-slate-900">
                            {u.fullName}
                            {isSelf && (
                              <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                شما
                              </span>
                            )}
                            {u.canRequestFuel && (
                              <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                مجوز سوخت
                              </span>
                            )}
                            {u.canRequestAdvance && (
                              <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                مجوز مساعده (FM12)
                              </span>
                            )}
                            {u.canRequestNoInvoice && (
                              <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                                خرید بدون فاکتور (FM15)
                              </span>
                            )}
                            {u.canRequestDailyWage && (
                              <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                کارگر روزمزد (FM16)
                              </span>
                            )}
                          </td>
                          <td className="p-3 font-mono" dir="ltr">
                            {u.username}
                          </td>
                          <td className="p-3">{ROLE_LABELS[u.role] || u.role}</td>
                          <td className="p-3">{u.department?.name || "—"}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                u.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {u.isActive ? "فعال" : "غیرفعال"}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditUser({ ...u });
                                  setEditNewPass("");
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                ویرایش / رمز
                              </button>
                              {!isSelf && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => toggleUserActive(u)}
                                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                                  >
                                    {u.isActive ? "غیرفعال" : "فعال‌سازی"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 cursor-pointer"
                                    title="حذف کاربر"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Departments Tab */}
        {tab === "departments" && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreateDept}
              className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-3"
            >
              <input
                type="text"
                required
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                placeholder="نام واحد جدید (مثلاً: واحد برق و ابزار دقیق)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="text"
                required
                dir="ltr"
                value={dCode}
                onChange={(e) => setDCode(e.target.value)}
                placeholder="کد انگلیسی (مثلاً ELC)"
                className="sm:w-44 px-3 py-2 rounded-xl border border-slate-300 text-xs text-left"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold text-xs cursor-pointer"
              >
                افزودن واحد
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{d.name}</span>
                      {!d.isActive && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold">
                          غیرفعال
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      کد: <span dir="ltr">{d.code}</span> | کاربران:{" "}
                      {toPersianDigits(d._count?.users || 0)} | درخواست‌ها:{" "}
                      {toPersianDigits(d._count?.materialRequests || 0)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditDept({ ...d })}
                      className="p-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 cursor-pointer"
                      title="ویرایش واحد"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDept(d)}
                      className="p-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 cursor-pointer"
                      title="حذف واحد"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Fuel & Contractors Tab */}
        {tab === "fuel" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recipients / Contractors */}
            <div className="space-y-4">
              <form
                onSubmit={handleCreateRecipient}
                className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs"
              >
                <h2 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-600" />
                  تعریف تحویل‌گیرنده سوخت (پیمانکار / شرکتی)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    placeholder="نام پیمانکار یا واحد شرکتی *"
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <select
                    value={recType}
                    onChange={(e) =>
                      setRecType(e.target.value as "CONTRACTOR" | "COMPANY" | "OTHER")
                    }
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="CONTRACTOR">پیمانکار</option>
                    <option value="COMPANY">شرکتی (ماشین‌آلات شرکت)</option>
                    <option value="OTHER">سایر</option>
                  </select>
                  <input
                    type="text"
                    value={recCode}
                    onChange={(e) => setRecCode(e.target.value)}
                    placeholder="کد پیمانکار (اختیاری)"
                    className="px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={recPhone}
                    onChange={(e) => setRecPhone(e.target.value)}
                    placeholder="شماره تماس (اختیاری)"
                    className="px-3 py-2 rounded-xl border border-slate-300 text-left"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                  >
                    افزودن تحویل‌گیرنده
                  </button>
                </div>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100">
                {fuelRecipients.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    هنوز پیمانکار یا تحویل‌گیرنده‌ای تعریف نشده است.
                  </div>
                ) : (
                  fuelRecipients.map((r) => (
                    <div
                      key={r.id}
                      className="p-3.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          {r.name}
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                            {RECIPIENT_TYPE_LABELS[r.type] || r.type}
                          </span>
                          {!r.isActive && (
                            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                              غیرفعال
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          حواله‌ها: {toPersianDigits(r._count?.fuelRequests || 0)}
                          {r.code ? ` • کد: ${r.code}` : ""}
                          {r.phone ? ` • تماس: ${r.phone}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleRecipient(r)}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold cursor-pointer"
                        >
                          {r.isActive ? "غیرفعال" : "فعال"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRecipient(r)}
                          className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Fuel / Lubricant Item Types */}
            <div className="space-y-4">
              <form
                onSubmit={handleCreateFuelItem}
                className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs"
              >
                <h2 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Fuel className="w-4 h-4 text-amber-600" />
                  انواع سوخت، روغن و اقلام مصرفی مستقیم
                </h2>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="نام قلم (مثلاً گازوئیل، روغن ۱۵W۴۰، گریس)"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    required
                    value={itemUnit}
                    onChange={(e) => setItemUnit(e.target.value)}
                    placeholder="واحد (لیتر / کیلوگرم)"
                    className="sm:w-28 px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold cursor-pointer"
                  >
                    افزودن قلم
                  </button>
                </div>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100">
                {fuelItems.map((it) => (
                  <div
                    key={it.id}
                    className="p-3.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        {it.name}
                        <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px]">
                          واحد: {it.unit}
                        </span>
                        {!it.isActive && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                            غیرفعال
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        تعداد ثبت در حواله‌ها: {toPersianDigits(it._count?.fuelRequestItems || 0)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleFuelItem(it)}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold cursor-pointer"
                      >
                        {it.isActive ? "غیرفعال" : "فعال"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFuelItem(it)}
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Settings Tab */}
        {tab === "settings" && settings && (
          <form
            onSubmit={handleSaveSettings}
            className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-5 max-w-3xl"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">نام شرکت</label>
                <input
                  type="text"
                  value={settings.companyName}
                  onChange={(e) =>
                    setSettings({ ...settings, companyName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">عنوان پروژه</label>
                <input
                  type="text"
                  value={settings.projectName}
                  onChange={(e) =>
                    setSettings({ ...settings, projectName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  کد سند فرم درخواست کالا از انبار
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.warehouseFormCode}
                  onChange={(e) =>
                    setSettings({ ...settings, warehouseFormCode: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  کد سند فرم درخواست خرید
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.purchaseFormCode}
                  onChange={(e) =>
                    setSettings({ ...settings, purchaseFormCode: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  آستانه هشدار تاخیر SLA (ساعت)
                </label>
                <input
                  type="number"
                  min="1"
                  dir="ltr"
                  value={settings.slaThresholdHours ?? 24}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      slaThresholdHours: Number(e.target.value) || 24,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  آدرس پایه سرور برای QR Code
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.publicBaseUrl || ""}
                  onChange={(e) =>
                    setSettings({ ...settings, publicBaseUrl: e.target.value })
                  }
                  placeholder="https://warehouse.example.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center gap-3">
                  <img
                    src={settings.logoUrl || "/images/company-logo.svg"}
                    alt="لوگوی پروژه"
                    className="w-12 h-12 rounded-xl bg-white border border-slate-200 p-1 object-contain shrink-0"
                  />
                  <div>
                    <label className="block text-xs font-bold text-slate-800">
                      لوگوی شرکت / پروژه
                    </label>
                    <p className="text-[11px] text-slate-500">
                      نمایش در سربرگ فرم‌های چاپی و سایدبار
                    </p>
                  </div>
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                  className="text-xs w-full"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center gap-3">
                  <img
                    src={settings.appIconUrl || "/images/icon-192.png"}
                    alt="آیکون برنامه و نوتیفیکیشن"
                    className="w-12 h-12 rounded-xl bg-white border border-slate-200 p-1 object-contain shrink-0"
                  />
                  <div>
                    <label className="block text-xs font-bold text-slate-800">
                      آیکون برنامه و نوتیفیکیشن (PWA / Push)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      نمایش کنار اعلان گوشی و آیکون وب‌اپ (فرمت PNG پیشنهاد می‌شود)
                    </p>
                  </div>
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setAppIconFile(e.target.files?.[0] || null)}
                  className="text-xs w-full"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
              <div className="font-bold text-xs text-sky-950">
                مراحل اختیاری چرخه تایید (پیش از سرپرست کارگاه)
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableUnitSupervisor}
                  onChange={(e) =>
                    setSettings({ ...settings, enableUnitSupervisor: e.target.checked })
                  }
                  className="w-4 h-4 accent-sky-700"
                />
                فعال‌سازی مرحله تایید «سرپرست واحد»
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableSupportSupervisor}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      enableSupportSupervisor: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-sky-700"
                />
                فعال‌سازی مرحله تایید «سرپرست پشتیبانی»
              </label>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div className="font-bold text-slate-800">
                اتصال به پیام‌رسان‌ها و سرویس‌های اطلاع‌رسانی بیرونی (اختیاری)
              </div>
              <div>
                <label className="block text-slate-600 mb-1">توکن ربات بله (Bale Bot Token)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.baleBotToken || ""}
                  onChange={(e) =>
                    setSettings({ ...settings, baleBotToken: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-left"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  توکن ربات تلگرام (Telegram Bot Token)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.telegramBotToken || ""}
                  onChange={(e) =>
                    setSettings({ ...settings, telegramBotToken: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-left"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">آدرس وب‌هوک عمومی (Webhook URL)</label>
                <input
                  type="url"
                  dir="ltr"
                  value={settings.webhookUrl || ""}
                  onChange={(e) =>
                    setSettings({ ...settings, webhookUrl: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-left"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={testChatId}
                  onChange={(e) => setTestChatId(e.target.value)}
                  placeholder="Chat ID جهت تست (خالی = Chat ID خودتان)"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-left"
                />
                <button
                  type="button"
                  disabled={testingNotif}
                  onClick={handleTestNotification}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testingNotif ? "در حال ارسال..." : "ارسال پیام تست ربات"}
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-emerald-700" />
                  نسخه پشتیبان (بکاپ) فوری دیتابیس روی سیستم شخصی
                </div>
                <p className="text-emerald-800/80 mt-0.5">
                  بکاپ کامل و ایمن تمام درخواست‌ها، کاردکس سوخت و کاربران (فایل .db) را مستقیم دانلود کنید.
                </p>
              </div>
              <a
                href="/api/admin/backup"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold shrink-0 shadow-sm"
              >
                <Database className="w-4 h-4" />
                دانلود بکاپ دیتابیس
              </a>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold text-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              ذخیره تنظیمات
            </button>
          </form>
        )}
      </div>

      {/* Edit User Modal */}
      {editUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditUser}
            className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-3 text-xs animate-fade-up"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">
                ویرایش کاربر: {editUser.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">نام و نام خانوادگی</label>
                <input
                  type="text"
                  required
                  value={editUser.fullName}
                  onChange={(e) =>
                    setEditUser({ ...editUser, fullName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">نام کاربری</label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={editUser.username}
                  onChange={(e) =>
                    setEditUser({ ...editUser, username: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">نقش سازمانی</label>
                <select
                  disabled={editUser.id === currentUserId}
                  value={editUser.role}
                  onChange={(e) => setEditUser({ ...editUser, role: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white disabled:opacity-60"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">واحد سازمانی</label>
                <select
                  value={editUser.departmentId || ""}
                  onChange={(e) =>
                    setEditUser({ ...editUser, departmentId: e.target.value || null })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">بدون واحد</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">شماره موبایل</label>
                <input
                  type="text"
                  dir="ltr"
                  value={editUser.phone || ""}
                  onChange={(e) => setEditUser({ ...editUser, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Chat ID پیام‌رسان</label>
                <input
                  type="text"
                  dir="ltr"
                  value={editUser.messengerChatId || ""}
                  onChange={(e) =>
                    setEditUser({ ...editUser, messengerChatId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-600">
                دسترسی به فرم‌های اختیاری (پیش‌فرض فقط فرم درخواست کالا فعال است):
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editUser.canRequestFuel)}
                  onChange={(e) =>
                    setEditUser({ ...editUser, canRequestFuel: e.target.checked })
                  }
                  className="w-4 h-4 accent-emerald-600"
                />
                مجاز به ثبت درخواست سوخت و روان‌کارها
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editUser.canRequestAdvance)}
                  onChange={(e) =>
                    setEditUser({ ...editUser, canRequestAdvance: e.target.checked })
                  }
                  className="w-4 h-4 accent-sky-600"
                />
                مجاز به ثبت فرم دریافت مساعده (FM12)
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editUser.canRequestNoInvoice)}
                  onChange={(e) =>
                    setEditUser({ ...editUser, canRequestNoInvoice: e.target.checked })
                  }
                  className="w-4 h-4 accent-indigo-600"
                />
                مجاز به ثبت فرم خرید بدون فاکتور (FM15)
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editUser.canRequestDailyWage)}
                  onChange={(e) =>
                    setEditUser({ ...editUser, canRequestDailyWage: e.target.checked })
                  }
                  className="w-4 h-4 accent-amber-600"
                />
                مجاز به ثبت فرم کارگر روزمزد (FM16)
              </label>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                تغییر رمز عبور کاربر (در صورت عدم تغییر خالی بگذارید)
              </label>
              <input
                type="text"
                dir="ltr"
                value={editNewPass}
                onChange={(e) => setEditNewPass(e.target.value)}
                placeholder="رمز جدید (حداقل ۴ کاراکتر)"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
              >
                ذخیره تغییرات
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Department Modal */}
      {editDept && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditDept}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3 text-xs animate-fade-up"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900">ویرایش واحد سازمانی</h3>
              <button
                type="button"
                onClick={() => setEditDept(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">نام واحد</label>
              <input
                type="text"
                required
                value={editDept.name}
                onChange={(e) => setEditDept({ ...editDept, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">کد انگلیسی واحد</label>
              <input
                type="text"
                required
                dir="ltr"
                value={editDept.code}
                onChange={(e) => setEditDept({ ...editDept, code: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-left"
              />
            </div>
            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editDept.isActive}
                onChange={(e) =>
                  setEditDept({ ...editDept, isActive: e.target.checked })
                }
                className="w-4 h-4 accent-sky-700"
              />
              واحد فعال باشد
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDept(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
              >
                ذخیره تغییرات
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
