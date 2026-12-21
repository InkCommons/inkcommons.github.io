const prefix = "inkcommons-generators-" + self.registration.scope + "#";
const key = prefix + "ad22abe44c14b07eb073e586a9646c42bcfd579efb7dcf1f377d81c6b753fd10";
const urls = ["./","index.html","style.css","worker.js","bindings.js","bindings_bg.wasm","api.js","display.js","app.js","STIXTwoMath-Regular.woff2","LICENSE","OFL.txt","THIRD_PARTY_NOTICES.txt"].map((file) => new URL(file, self.registration.scope).href);
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(key).then((cache) => cache.addAll(urls))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const old of await caches.keys())
        if (old.startsWith(prefix) && old !== key) await caches.delete(old);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  u.search = "";
  if (event.request.method === "GET" && urls.includes(u.href))
    event.respondWith(
      caches
        .open(key)
        .then(
          async (cache) => (await cache.match(u.href)) || fetch(event.request),
        ),
    );
});
