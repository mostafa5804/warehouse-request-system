import { prisma } from "./prisma";
import { toJalaliDateTime } from "./jalali";
import { sendWebPushToUsers } from "./webpush";

interface NotifyOptions {
  userIds?: string[];
  roles?: string[];
  departmentId?: string;
  excludeUserId?: string;
  title: string;
  message: string;
  link?: string;
}

const EXTERNAL_TIMEOUT_MS = 8000;

async function postJson(url: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendNotifications(opts: NotifyOptions) {
  const targetUserMap = new Map<string, { id: string; messengerChatId: string | null }>();

  if (opts.userIds && opts.userIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: opts.userIds }, isActive: true },
      select: { id: true, messengerChatId: true },
    });
    for (const u of users) targetUserMap.set(u.id, u);
  }

  if (opts.roles && opts.roles.length > 0) {
    const users = await prisma.user.findMany({
      where: {
        role: { in: opts.roles },
        isActive: true,
        ...(opts.departmentId ? { departmentId: opts.departmentId } : {}),
      },
      select: { id: true, messengerChatId: true },
    });
    for (const u of users) targetUserMap.set(u.id, u);
  }

  if (opts.excludeUserId) {
    targetUserMap.delete(opts.excludeUserId);
  }

  if (targetUserMap.size === 0) return;

  const settings = await prisma.systemSetting.findUnique({ where: { id: "default" } });
  const jalaliDateTime = toJalaliDateTime();

  const targets = Array.from(targetUserMap.values());

  const hasBale = Boolean(settings?.baleBotToken);
  const hasTelegram = Boolean(settings?.telegramBotToken);
  const hasWebhook = Boolean(settings?.webhookUrl);

  // Per-recipient eligibility: messengers need a chat id, webhook applies to everyone.
  const isEligible = (u: { messengerChatId: string | null }) =>
    hasWebhook || ((hasBale || hasTelegram) && Boolean(u.messengerChatId));

  const created = await Promise.all(
    targets.map(async (u) => {
      const eligible = isEligible(u);
      const n = await prisma.notification.create({
        data: {
          userId: u.id,
          title: opts.title,
          message: opts.message,
          link: opts.link ?? null,
          externalStatus: eligible ? "PENDING" : "SKIPPED",
          jalaliDateTime,
        },
        select: { id: true },
      });
      return { user: u, notificationId: n.id, eligible };
    })
  );

  // Fire-and-forget PWA Web Push dispatch (same format as Bale)
  sendWebPushToUsers(
    targets.map((u) => u.id),
    {
      title: `📢 ${opts.title}`,
      body: `${opts.message}\n🕒 ${jalaliDateTime}`,
      url: opts.link || "/dashboard",
      tag: `nasr-${Date.now()}`,
    }
  ).catch(() => {});

  // Fire-and-forget external dispatch so it never slows down API responses
  if (settings && created.some((c) => c.eligible)) {
    const fullText = `📢 ${opts.title}\n${opts.message}\n🕒 ${jalaliDateTime}`;

    const webhookPromise: Promise<boolean> | null = settings.webhookUrl
      ? postJson(settings.webhookUrl, {
          title: opts.title,
          message: opts.message,
          link: opts.link,
          jalaliDateTime,
          recipientUserIds: targets.map((t) => t.id),
        })
      : null;

    const dispatch = async () => {
      await Promise.all(
        created
          .filter((c) => c.eligible)
          .map(async (c) => {
            const sends: Promise<boolean>[] = [];
            const chatId = c.user.messengerChatId;
            if (settings.baleBotToken && chatId) {
              sends.push(
                postJson(
                  `https://tapi.bale.ai/bot${settings.baleBotToken}/sendMessage`,
                  { chat_id: chatId, text: fullText }
                )
              );
            }
            if (settings.telegramBotToken && chatId) {
              sends.push(
                postJson(
                  `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`,
                  { chat_id: chatId, text: fullText }
                )
              );
            }
            if (webhookPromise) sends.push(webhookPromise);

            const results = await Promise.all(sends);
            const ok = results.some(Boolean);
            await prisma.notification
              .update({
                where: { id: c.notificationId },
                data: { externalStatus: ok ? "SENT" : "FAILED" },
              })
              .catch(() => {});
          })
      );
    };

    dispatch().catch(() => {});
  }
}
