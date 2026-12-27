import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { toJalaliDateTime } from "@/lib/jalali";
import { sendNotifications } from "@/lib/notifications";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip") || "unknown";
}

function checkAndIncrementLimit(key: string): boolean {
  const now = Date.now();
  if (attempts.size > 5000) {
    for (const [k, v] of attempts) {
      if (v.resetAt <= now) attempts.delete(k);
    }
  }
  const rec = attempts.get(key);
  if (!rec || rec.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  if (rec.count >= MAX_ATTEMPTS) return true;
  rec.count += 1;
  return false;
}

function safeEqualSecret(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a, "utf8").digest();
  const hb = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(ha, hb);
}

const forgotSchema = z.object({
  mode: z.enum(["ADMIN_RECOVERY", "USER_REQUEST"]),
  username: z.string().trim().min(1, "نام کاربری الزامی است"),
  recoveryCode: z.string().trim().optional(),
  newPassword: z.string().optional(),
  phoneOrNote: z.string().trim().max(200).optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    if (checkAndIncrementLimit(`forgot:${ip}`)) {
      return NextResponse.json(
        { error: "تعداد درخواست‌های بازیابی رمز زیاد است. لطفاً ۱۵ دقیقه دیگر دوباره تلاش کنید." },
        { status: 429, headers: { "Retry-After": String(WINDOW_MS / 1000) } }
      );
    }

    const body = await req.json();
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات نامعتبر است" },
        { status: 400 }
      );
    }

    const { mode, username, recoveryCode, newPassword, phoneOrNote } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
    });

    if (mode === "ADMIN_RECOVERY") {
      const envCode = process.env.ADMIN_RECOVERY_CODE;
      if (process.env.NODE_ENV === "production" && !envCode) {
        return NextResponse.json(
          { error: "بازیابی اضطراری مدیر در محیط عملیاتی غیرفعال است." },
          { status: 503 }
        );
      }
      const masterCode = envCode || "NASR-ADMIN-1405";
      if (!recoveryCode || !safeEqualSecret(recoveryCode, masterCode)) {
        return NextResponse.json(
          { error: "کد بازیابی مدیریت اشتباه است" },
          { status: 403 }
        );
      }
      if (!user || user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "حساب مدیر با این نام کاربری یافت نشد" },
          { status: 404 }
        );
      }
      if (!newPassword || newPassword.length < 4) {
        return NextResponse.json(
          { error: "رمز عبور جدید باید حداقل ۴ کاراکتر باشد" },
          { status: 400 }
        );
      }

      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: {
            passwordHash: await hashPassword(newPassword),
            isActive: true,
          },
        }),
        prisma.auditLog.create({
          data: {
            entityType: "SYSTEM",
            entityId: user.id,
            userId: user.id,
            action: "ADMIN_PASSWORD_RECOVERY",
            details: `بازنشانی رمز عبور مدیر «${user.username}» از طریق کد بازیابی (IP: ${ip})`,
            jalaliDateTime: toJalaliDateTime(),
          },
        }),
      ]);

      return NextResponse.json({
        message: "رمز عبور مدیر با موفقیت بازنشانی و حساب فعال شد. اکنون وارد شوید.",
      });
    }

    // USER_REQUEST mode: notify active ADMINs and SITE_SUPERVISORs to reset this user's password
    if (user) {
      await sendNotifications({
        roles: ["ADMIN", "SITE_SUPERVISOR"],
        title: `درخواست بازیابی رمز عبور (${user.username})`,
        message: `کاربر «${user.fullName}» (${user.username}) درخواست بازنشانی رمز عبور ثبت کرد.${
          phoneOrNote ? ` توضیح: ${phoneOrNote}` : ""
        }`,
        link: "/admin",
      });
    }

    return NextResponse.json({
      message:
        "درخواست بازیابی رمز شما برای مدیر سیستم ارسال شد. پس از بازنشانی توسط مدیر می‌توانید وارد شوید.",
    });
  } catch (err) {
    console.error("Forgot password error:", err);
    return NextResponse.json({ error: "خطا در پردازش درخواست" }, { status: 500 });
  }
}
