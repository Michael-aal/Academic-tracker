const CACHE_NAME = "study-tracer-v1";
const APP_SHELL = [
  "./", "./index.html", "./landing-study-tracer.css", "./landing.js",
  "./assets/hero-study-tracer.jpg", "./assets/tracking-progress.jpg", "./assets/focused-study.jpg",
  "./login.html", "./register.html", "./auth.css", "./auth.js",
  "./dashboard.html", "./dashboard-auth.js",
  "./notifications.html", "./notifications.css", "./notifications.js",
  "./site-design-system.css", "./styles.css", "./ui-polish.css", "./focus.css",
  "./app.js", "./global-theme.js", "./global-navigation.css", "./global-navigation.js", "./tool-video-background.css", "./tool-video-background.js",
  "./vibrant-refresh.css", "./study-track-dark-overhaul.css",
  "./manifest.webmanifest", "./assets/icon.svg", "./pwa-install.js", "./pwa-install.css",
  "./english-studio.html", "./english-studio.css", "./english-studio.js",
  "./level-up.html", "./level-up.css", "./level-up.js",
  "./quiz.html", "./quiz-page.css", "./quiz-page.js",
  "./notes.html", "./notes-workspace.css", "./notes-workspace.js",
  "./notes-summary.html", "./notes-summary.js", "./universal-notes.css", "./universal-notes.js",
  "./exam-simulator.html", "./exam-simulator.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request, { cache: "no-cache" })
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === "navigate") {
          const appShell = await caches.match("./index.html");
          if (appShell) return appShell;
        }
        return new Response("You are offline and this resource is not cached.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientsList) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(new URL("./study-plan.html", self.location.origin).href);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(new URL("./study-plan.html", self.location.origin).href);
  })());
});
