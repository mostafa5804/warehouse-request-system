// Push-only Service Worker for Nasr Warehouse PWA
// Intentionally does NOT intercept or cache HTML/JS fetch requests so Next.js updates stay fresh.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {
    title: "سامانه انبار شرکت نمونه",
    body: "اعلان جدیدی برای شما ثبت شده است.",
    url: "/dashboard",
    tag: "nasr-notification",
    sound: true,
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const withSound = data.sound !== false;
  const options = {
    body: data.body,
    icon: data.icon || "/images/icon-192.png",
    badge: "/images/badge-96.png",
    dir: "rtl",
    lang: "fa",
    tag: data.tag || "nasr-notification",
    renotify: true,
    silent: !withSound,
    vibrate: withSound ? [200, 100, 200] : undefined,
    data: {
      url: data.url || "/dashboard",
    },
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || "/dashboard";
  let targetUrl = new URL("/dashboard", self.location.origin).href;
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.href;
    }
  } catch {
    // Keep same-origin fallback URL
  }

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        try {
          if (client.url && new URL(client.url).origin !== self.location.origin) {
            continue;
          }
          if ("focus" in client) {
            await client.focus();
          }
          if ("navigate" in client) {
            await client.navigate(targetUrl);
            return;
          }
          return;
        } catch {
          // Fall through to try next client or openWindow
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })()
  );
});
