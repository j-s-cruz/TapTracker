// TapTracker's service worker (ADR 0009). It only shows reminder notifications and opens the page
// they're about. It caches nothing and handles no requests, so the app never works offline from
// old copies and can't show one person's pages to another.

const FALLBACK = {
  title: "TapTracker",
  body: "Some items may be running low. Tap to check.",
  url: "/running-low",
};

/** Only paths on this site, never another site. */
function samePath(value) {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//")
    ? value
    : FALLBACK.url;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  // iOS requires a notification for every push, so always show one.
  const title = typeof data.title === "string" ? data.title : FALLBACK.title;
  const body = typeof data.body === "string" ? data.body : FALLBACK.body;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      tag: "taptracker-reminder",
      data: { url: samePath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(
    samePath(event.notification.data?.url),
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
