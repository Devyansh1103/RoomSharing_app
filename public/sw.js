/*
 * Service worker for browser push notifications (Phase 11). Registered only when the person turns
 * push on in Settings. It does exactly two things:
 *   - shows a pushed notification (generic title and text, no names or message content);
 *   - on click, focuses or opens this site at the notification's path — only a same-site path
 *     ("/notifications/<id>"), never another origin, so a payload can't send anyone elsewhere.
 * It caches nothing and handles no fetches.
 */

const SAFE_PATH = /^\/[A-Za-z0-9\-._~/?=&%#]*$/;

function safePath(value) {
  if (typeof value !== "string" || value.length > 300) return "/notifications";
  if (!value.startsWith("/") || value.startsWith("//") || !SAFE_PATH.test(value)) {
    return "/notifications";
  }
  if (
    value
      .split(/[?#]/)[0]
      .split("/")
      .some((part) => part === ".." || part === ".")
  ) {
    return "/notifications";
  }
  return value;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title.slice(0, 120) : "New notification";
  const body = typeof data.body === "string" ? data.body.slice(0, 240) : "";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: typeof data.tag === "string" ? data.tag.slice(0, 64) : undefined,
      icon: "/icon.svg",
      badge: "/icon.svg",
      data: { url: safePath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    safePath(event.notification.data && event.notification.data.url),
    self.location.origin,
  );
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target.href);
          return;
        }
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
