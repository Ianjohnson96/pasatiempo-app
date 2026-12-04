/* Service worker for Fix Me (registered with scope /admin/fix-me/).
 *
 * Only alerts: wake on a push, show it, open the job when tapped. No offline
 * caching on purpose — a stale job list is worse than none, and a report needs
 * signal to send anyway.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || "Fix Me";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag || "fix-me",
      // Replace rather than stack: five alerts about one job is noise.
      renotify: true,
      icon: "/fix-me-icon-192.png",
      badge: "/fix-me-icon-192.png",
      data: { url: data.url || "/admin/fix-me" },
      // Urgent stays on screen until someone deals with it.
      requireInteraction: !!data.urgent,
      vibrate: data.urgent ? [200, 100, 200, 100, 200] : [90, 60, 90],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/admin/fix-me";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.includes("/admin/fix-me") && "focus" in w) {
          w.navigate(target);
          return w.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
