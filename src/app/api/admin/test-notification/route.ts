import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJalaliDateTime } from "@/lib/jalali";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const targetChatId = (body.chatId as string | undefined)?.trim() || user.messengerChatId;

    const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    if (!settings?.baleBotToken && !settings?.telegramBotToken && !settings?.webhookUrl) {
      return NextResponse.json(
        { error: "ابتدا توکن ربات بله، تلگرام یا آدرس وب‌هوک را ذخیره کنید." },
        { status: 400 }
      );
    }

    if ((settings.baleBotToken || settings.telegramBotToken) && !targetChatId) {
      return NextResponse.json(
        { error: "شناسه چت (Chat ID) برای ارسال پیام تست وارد نشده است." },
        { status: 400 }
      );
    }

    const now = toJalaliDateTime();
    const text = `✅ پیام آزمایشی سامانه انبارداری و سوخت\n🏢 ${settings.companyName}\n🕒 ${now}\nاتصال ربات با موفقیت برقرار است.`;
    const results: string[] = [];

    if (settings.baleBotToken && targetChatId) {
      try {
        const res = await fetch(
          `https://tapi.bale.ai/bot${settings.baleBotToken}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: targetChatId, text }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok !== false) {
          results.push("بله: ارسال موفق ✅");
        } else {
          results.push(`بله: خطا (${data.description || res.status})`);
        }
      } catch (e) {
        results.push(`بله: عدم اتصال (${(e as Error).message})`);
      }
    }

    if (settings.telegramBotToken && targetChatId) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: targetChatId, text }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok !== false) {
          results.push("تلگرام: ارسال موفق ✅");
        } else {
          results.push(`تلگرام: خطا (${data.description || res.status})`);
        }
      } catch (e) {
        results.push(`تلگرام: عدم اتصال (${(e as Error).message})`);
      }
    }

    if (settings.webhookUrl) {
      try {
        const res = await fetch(settings.webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "پیام تست سامانه",
            message: text,
            jalaliDateTime: now,
          }),
        });
        results.push(res.ok ? "وب‌هوک: ارسال موفق ✅" : `وب‌هوک: خطا (${res.status})`);
      } catch (e) {
        results.push(`وب‌هوک: عدم اتصال (${(e as Error).message})`);
      }
    }

    return NextResponse.json({ results, summary: results.join(" | ") });
  } catch (err) {
    console.error("Test notification error:", err);
    return NextResponse.json({ error: "خطا در ارسال پیام تست" }, { status: 500 });
  }
}
