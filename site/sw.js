/* Service worker: caches the app files so it opens offline. Same-origin GET requests only.
   The deploy workflow replaces __BUILD__ with the commit SHA, so every deploy gets a fresh cache. */
"use strict";
const VERSION = "__BUILD__";
const CACHE = "bhojan-" + VERSION;
const FILES = [
  "./", "./index.html", "./styles.css", "./logic.js", "./app.js", "./manifest.webmanifest", "./favicon.svg",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png",
  "./fonts/bricolage-grotesque-latin-wght-normal.woff2",
  "./fonts/dm-sans-latin-400-normal.woff2", "./fonts/dm-sans-latin-500-normal.woff2", "./fonts/dm-sans-latin-700-normal.woff2",
  "./fonts/dm-mono-latin-400-normal.woff2", "./fonts/dm-mono-latin-500-normal.woff2"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bhojan-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (req.mode === "navigate") return caches.match("./index.html");
      return fetch(req);
    })
  );
});
