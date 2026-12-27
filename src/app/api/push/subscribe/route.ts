import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateVapidKeys } from "@/lib/webpush";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const [keys, dbUser, subscriptionCount] = await Promise.all([
    getOrCreateVapidKeys(),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { pushEnabled: true, pushSoundEnabled: true },
    }),
    prisma.pushSubscription.count({ where: { userId: user.id } }),
  ]);

  return NextResponse.json({
    publicKey: keys.publicKey,
    pushEnabled: dbUser?.pushEnabled ?? true,
    pushSoundEnabled: dbUser?.pushSoundEnabled ?? true,
    subscriptionCount,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const endpoint = String(body?.endpoint || "").trim();
    const p256dh = String(body?.keys?.p256dh || "").trim();
    const auth = String(body?.keys?.auth || "").trim();

    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { error: "اطلاعات اشتراک نوتیفیکیشن ناقص است" },
        { status: 400 }
      );
    }

    const userAgent = req.headers.get("user-agent")?.slice(0, 250) || null;

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      update: { userId: user.id, p256dh, auth, userAgent },
      create: { userId: user.id, endpoint, p256dh, auth, userAgent },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { pushEnabled: true },
    });

    const subscriptionCount = await prisma.pushSubscription.count({
      where: { userId: user.id },
    });

    return NextResponse.json({ ok: true, subscriptionCount });
  } catch (err) {
    console.error("Push subscribe error:", err);
    return NextResponse.json(
      { error: "خطا در ثبت اشتراک نوتیفیکیشن" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const data: { pushEnabled?: boolean; pushSoundEnabled?: boolean } = {};
  if (typeof body.pushEnabled === "boolean") {
    data.pushEnabled = body.pushEnabled;
  }
  if (typeof body.pushSoundEnabled === "boolean") {
    data.pushSoundEnabled = body.pushSoundEnabled;
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
    select: { pushEnabled: true, pushSoundEnabled: true },
  });

  return NextResponse.json({
    ok: true,
    pushEnabled: updated.pushEnabled,
    pushSoundEnabled: updated.pushSoundEnabled,
  });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const endpoint = String(body?.endpoint || "").trim();

  if (endpoint) {
    await prisma.pushSubscription.deleteMany({
      where: { userId: user.id, endpoint },
    });
  } else {
    await prisma.pushSubscription.deleteMany({
      where: { userId: user.id },
    });
  }

  const subscriptionCount = await prisma.pushSubscription.count({
    where: { userId: user.id },
  });

  return NextResponse.json({ ok: true, subscriptionCount });
}
