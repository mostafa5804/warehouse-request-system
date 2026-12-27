import * as webpush from "web-push";
import { prisma } from "./prisma";

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedVapid: VapidKeys | null = null;

let vapidPromise: Promise<VapidKeys> | null = null;

export async function getOrCreateVapidKeys(): Promise<VapidKeys> {
  if (cachedVapid) return cachedVapid;
  if (!vapidPromise) {
    vapidPromise = initVapidKeys().catch((err) => {
      vapidPromise = null;
      throw err;
    });
  }
  return vapidPromise;
}

async function initVapidKeys(): Promise<VapidKeys> {
  if (cachedVapid) return cachedVapid;

  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cachedVapid = {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    };
    return cachedVapid;
  }

  let settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  if (!settings) {
    settings = await prisma.systemSetting.create({ data: { id: "default" } });
  }

  if (settings.vapidPublicKey && settings.vapidPrivateKey) {
    cachedVapid = {
      publicKey: settings.vapidPublicKey,
      privateKey: settings.vapidPrivateKey,
    };
    return cachedVapid;
  }

  const generated = webpush.generateVAPIDKeys();
  // Only write keys if none exist yet (guards against concurrent processes overwriting)
  const res = await prisma.systemSetting.updateMany({
    where: { id: "default", vapidPublicKey: null, vapidPrivateKey: null },
    data: {
      vapidPublicKey: generated.publicKey,
      vapidPrivateKey: generated.privateKey,
    },
  });
  if (res.count === 0) {
    const existing = await prisma.systemSetting.findUnique({ where: { id: "default" } });
    if (existing?.vapidPublicKey && existing?.vapidPrivateKey) {
      cachedVapid = {
        publicKey: existing.vapidPublicKey,
        privateKey: existing.vapidPrivateKey,
      };
      return cachedVapid;
    }
  }

  cachedVapid = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
  };
  return cachedVapid;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export async function sendWebPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  if (userIds.length === 0) return { sent: 0, failed: 0 };

  const keys = await getOrCreateVapidKeys();
  const settings = await prisma.systemSetting.findUnique({
    where: { id: "default" },
    select: { appIconUrl: true },
  });
  const iconUrl = settings?.appIconUrl || "/images/icon-192.png";
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@warehouse.example.com";
  webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);

  const users = await prisma.user.findMany({
    where: {
      id: { in: userIds },
      isActive: true,
      pushEnabled: true,
    },
    select: {
      id: true,
      pushSoundEnabled: true,
      pushSubscriptions: {
        select: { id: true, endpoint: true, p256dh: true, auth: true },
      },
    },
  });

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  const tasks: Promise<void>[] = [];
  for (const u of users) {
    for (const sub of u.pushSubscriptions) {
      const bodyStr = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url || "/dashboard",
        tag: payload.tag || `nasr-${Date.now()}`,
        icon: iconUrl,
        sound: u.pushSoundEnabled,
      });

      tasks.push(
        webpush
          .sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            bodyStr,
            { timeout: 8000, TTL: 86400, urgency: "high" }
          )
          .then(() => {
            sent++;
          })
          .catch((err: { statusCode?: number }) => {
            failed++;
            if (err?.statusCode === 404 || err?.statusCode === 410) {
              expiredIds.push(sub.id);
            }
          })
      );
    }
  }

  await Promise.allSettled(tasks);

  if (expiredIds.length > 0) {
    await prisma.pushSubscription
      .deleteMany({ where: { id: { in: expiredIds } } })
      .catch(() => {});
  }

  return { sent, failed };
}
