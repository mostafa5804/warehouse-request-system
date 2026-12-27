import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedImage } from "@/lib/uploads";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  return NextResponse.json({ settings });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    const data: Record<string, unknown> = {};

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const logoFile = formData.get("logo");
      if (logoFile && logoFile instanceof File && logoFile.size > 0) {
        data.logoUrl = await saveUploadedImage(logoFile, "logos");
      }
      const appIconFile = formData.get("appIcon");
      if (appIconFile && appIconFile instanceof File && appIconFile.size > 0) {
        data.appIconUrl = await saveUploadedImage(appIconFile, "logos");
      }
      const fields = [
        "companyName",
        "projectName",
        "warehouseFormCode",
        "purchaseFormCode",
        "publicBaseUrl",
        "baleBotToken",
        "telegramBotToken",
        "webhookUrl",
      ];
      for (const f of fields) {
        const v = formData.get(f);
        if (typeof v === "string") data[f] = v.trim() || null;
      }
      if (formData.has("slaThresholdHours")) {
        const num = Number(formData.get("slaThresholdHours"));
        if (num > 0) data.slaThresholdHours = num;
      }
      if (formData.has("enableUnitSupervisor")) {
        data.enableUnitSupervisor = formData.get("enableUnitSupervisor") === "true";
      }
      if (formData.has("enableSupportSupervisor")) {
        data.enableSupportSupervisor = formData.get("enableSupportSupervisor") === "true";
      }
    } else {
      const body = await req.json();
      if (typeof body.companyName === "string") data.companyName = body.companyName.trim();
      if (typeof body.projectName === "string") data.projectName = body.projectName.trim();
      if (typeof body.warehouseFormCode === "string")
        data.warehouseFormCode = body.warehouseFormCode.trim();
      if (typeof body.purchaseFormCode === "string")
        data.purchaseFormCode = body.purchaseFormCode.trim();
      if (typeof body.enableUnitSupervisor === "boolean")
        data.enableUnitSupervisor = body.enableUnitSupervisor;
      if (typeof body.enableSupportSupervisor === "boolean")
        data.enableSupportSupervisor = body.enableSupportSupervisor;
      if (body.slaThresholdHours !== undefined) {
        const num = Number(body.slaThresholdHours);
        if (Number.isFinite(num) && num > 0) {
          data.slaThresholdHours = Math.round(num);
        }
      }
      if (body.publicBaseUrl !== undefined) {
        data.publicBaseUrl =
          typeof body.publicBaseUrl === "string" ? body.publicBaseUrl.trim() || null : null;
      }
      if (body.baleBotToken !== undefined)
        data.baleBotToken = body.baleBotToken?.trim() || null;
      if (body.telegramBotToken !== undefined)
        data.telegramBotToken = body.telegramBotToken?.trim() || null;
      if (body.webhookUrl !== undefined) data.webhookUrl = body.webhookUrl?.trim() || null;
    }

    const updated = await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: data,
      create: {
        id: "default",
        ...(data as Record<string, string | number | boolean | null>),
      },
    });

    return NextResponse.json({ settings: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در ذخیره تنظیمات";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
