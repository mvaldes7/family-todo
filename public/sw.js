// Family To-Do service worker: Web Push only (no offline caching).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// Only same-origin paths are ever opened from a notification.
const safePath = (u) => {
  if (typeof u !== "string" || !u) return "/";
  try {
    const url = new URL(u, self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search : "/";
  } catch { return "/"; }
};

self.addEventListener("push", (e) => {
  // Declarative Web Push (Safari / iOS 18.4+): the browser already shows the notification and opens its
  // `navigate` URL on tap. Leave it alone; replacing it would bring back the notificationclick path that
  // iOS Home Screen apps ignore.
  if (e.notification) return;
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  // Task alerts send the declarative shape ({ web_push: 8030, notification: {...} }); other pushes are flat.
  const n = d && typeof d.notification === "object" && d.notification ? d.notification : d;
  const url = safePath(n.navigate || d.url);
  const opts = { body: n.body || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url } };
  if (typeof n.tag === "string") opts.tag = n.tag;
  e.waitUntil(self.registration.showNotification(n.title || "Family To-Do", opts));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(safePath(e.notification.data && e.notification.data.url), self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if ("focus" in c) { await c.focus(); if ("navigate" in c) await c.navigate(url); return; }
    }
    await self.clients.openWindow(url);
  })());
});
