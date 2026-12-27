import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { setSessionCookie, signSessionToken, verifyPassword } from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "نام کاربری الزامی است"),
  password: z.string().min(1, "رمز عبور الزامی است"),
  rememberMe: z.boolean().optional().default(true),
});

const MAX_FAILED = 15;
const WINDOW_MS = 15 * 60 * 1000;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip") || "unknown";
}

function isLimited(key: string): boolean {
  const now = Date.now();
  const rec = failedAttempts.get(key);
  if (!rec) return false;
  if (rec.resetAt <= now) {
    failedAttempts.delete(key);
    return false;
  }
  return rec.count >= MAX_FAILED;
}

function recordFailure(key: string) {
  const now = Date.now();
  if (failedAttempts.size > 5000) {
    for (const [k, v] of failedAttempts) {
      if (v.resetAt <= now) failedAttempts.delete(k);
    }
  }
  const rec = failedAttempts.get(key);
  if (!rec || rec.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "اطلاعات ورود نامعتبر است" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const username = parsed.data.username.toLowerCase();
    const ipKey = `ip:${ip}`;
    const userKey = `user:${username}|${ip}`;
    if (isLimited(ipKey) || isLimited(userKey)) {
      return NextResponse.json(
        { error: "تعداد تلاش‌های ناموفق زیاد است. لطفاً ۱۵ دقیقه دیگر دوباره تلاش کنید." },
        { status: 429, headers: { "Retry-After": String(WINDOW_MS / 1000) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: { department: true },
    });

    if (!user) {
      recordFailure(ipKey);
      recordFailure(userKey);
      return NextResponse.json(
        { error: "نام کاربری یا رمز عبور اشتباه است" },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "این حساب کاربری غیرفعال شده است. با مدیر سیستم تماس بگیرید." },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      recordFailure(ipKey);
      recordFailure(userKey);
      return NextResponse.json(
        { error: "نام کاربری یا رمز عبور اشتباه است" },
        { status: 401 }
      );
    }

    failedAttempts.delete(userKey);

    const proto = req.headers.get("x-forwarded-proto") || "";
    const isHttps = proto.includes("https") || req.url.startsWith("https://");

    const token = await signSessionToken(
      { userId: user.id, role: user.role },
      parsed.data.rememberMe
    );
    await setSessionCookie(token, {
      rememberMe: parsed.data.rememberMe,
      isHttps,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        role: user.role,
        departmentId: user.departmentId,
        department: user.department,
        signatureDataUrl: user.signatureDataUrl,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "خطای داخلی سرور" }, { status: 500 });
  }
}
