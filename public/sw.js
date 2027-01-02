/*
 * Lets the app open with no internet.
 *
 * It keeps the app's one page and the files that page is made of, and nothing else.
 * Published sites are served from this same address, and so is everything under /api:
 * those are never kept and never answered from here, or somebody would be shown an old
 * copy of a page that had been changed, locked or taken down.
 */
const KEPT = "sitebuilder-app-v1";
/** How long a bad connection gets before the kept page is shown instead. */
const PATIENCE = 4000;

const FILE = /\/_next\/static\/[^"'\\\s)<>]+/g;

/** Keep the page, once everything it asks for is kept as well. Half of one is no use. */
async function keep(response) {
  const html = await response.text();
  const cache = await caches.open(KEPT);
  const files = new Set((html.match(FILE) || []).map((path) => new URL(path, self.location.origin).href));
  const missing = [];
  for (const file of files) if (!(await cache.match(file))) missing.push(file);
  await cache.addAll(missing);
  // A stylesheet has the fonts in it, by an address next to its own.
  for (const file of [...files].filter((f) => new URL(f).pathname.endsWith(".css"))) {
    const css = await (await cache.match(file)).text();
    for (const [, path] of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      const font = new URL(path, file);
      if (font.origin !== self.location.origin || !font.pathname.startsWith("/_next/static/")) continue;
      files.add(font.href);
      if (!(await cache.match(font.href))) await cache.add(font.href);
    }
  }
  await cache.put("/", new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }));
  // The last version's files have different names, and nothing asks for them now.
  for (const request of await cache.keys()) {
    if (new URL(request.url).pathname !== "/" && !files.has(request.url)) await cache.delete(request);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    fetch("/", { cache: "no-store" }).then((response) => {
      if (!response.ok || response.redirected) throw new Error("No page to keep");
      return keep(response);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("sitebuilder-app-") && name !== KEPT) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

/** The newest page when it can be had, or the one that was kept. */
async function openApp(event) {
  const kept = await caches.match("/", { cacheName: KEPT });
  const fresh = fetch(event.request).then((response) => {
    if (response.ok && !response.redirected) {
      event.waitUntil(keep(response.clone()).catch(() => {}));
    }
    return response;
  });
  if (!kept) return fresh;
  const waited = new Promise((done) => setTimeout(() => done(kept), PATIENCE));
  const answer = fresh.catch(() => kept);
  event.waitUntil(answer);
  return Promise.race([answer, waited]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(openApp(event));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // Their names change whenever they do, so a kept one is never out of date.
    event.respondWith(caches.match(request, { cacheName: KEPT }).then((kept) => kept || fetch(request)));
  }
});
