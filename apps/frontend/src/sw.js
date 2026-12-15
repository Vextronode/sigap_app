import { precacheAndRoute } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { CacheFirst, NetworkFirst } from "workbox-strategies";
import { RangeRequestsPlugin } from "workbox-range-requests";

precacheAndRoute(self.__WB_MANIFEST);

// Respons yang disajikan dari cache diberi header `x-sigap-cached-at` (waktu server
// membuat respons) agar aplikasi bisa menandainya sebagai data belum diperbarui.
const markCachedPlugin = {
  cachedResponseWillBeUsed: async ({ cachedResponse }) => {
    const servedAt = cachedResponse && cachedResponse.headers.get("date");
    if (!servedAt) return cachedResponse;
    const headers = new Headers(cachedResponse.headers);
    headers.set("x-sigap-cached-at", servedAt);
    return new Response(cachedResponse.body, {
      status: cachedResponse.status,
      statusText: cachedResponse.statusText,
      headers,
    });
  },
};

// Cache API dashboard (cuaca/gempa/tsunami/alert) biar data terakhir tetap
// bisa dibuka offline.
registerRoute(
  ({ url }) => url.pathname.startsWith("/api/public/"),
  new NetworkFirst({
    cacheName: "sigap-dashboard-cache",
    networkTimeoutSeconds: 5,
    plugins: [markCachedPlugin],
  })
);

// Peta dasar self-host. Manifest selalu dicek ke server dulu agar versi baru terdeteksi.
// File .pmtiles disimpan utuh oleh cacheBasemapForOffline() (components/map/basemap.ts);
// permintaan potongan (Range) dari protomaps-leaflet dilayani dari salinan utuh itu,
// sehingga peta tetap tampil saat offline.
const BASEMAP_CACHE = "sigap-basemap";
registerRoute(
  ({ url }) => url.pathname === "/maps/manifest.json",
  new NetworkFirst({ cacheName: BASEMAP_CACHE, networkTimeoutSeconds: 5 })
);
// Jangan simpan respons yang bukan file PMTiles, mis. index.html dari fallback SPA saat file
// peta tidak ada di server; tanpa ini peta di perangkat rusak sampai versi peta berikutnya.
const pmtilesOnlyPlugin = {
  cacheWillUpdate: async ({ response }) => {
    if (!response || response.status !== 200) return null;
    if ((response.headers.get("content-type") || "").includes("text/html")) return null;
    const head = new Uint8Array(await response.clone().arrayBuffer(), 0, 7);
    return new TextDecoder().decode(head) === "PMTiles" ? response : null;
  },
};
registerRoute(
  ({ url }) => url.pathname.startsWith("/maps/") && url.pathname.endsWith(".pmtiles"),
  new CacheFirst({
    cacheName: BASEMAP_CACHE,
    plugins: [pmtilesOnlyPlugin, new RangeRequestsPlugin()],
  })
);

self.addEventListener("push", (event) => {
  if (!event.data) return;

  const payload = event.data.json();

  // Pastikan URL image dan icon berupa absolute URL agar Android Notification Manager
  // dapat mengunduh gambar shakemap secara langsung tanpa terputus.
  let imageUrl = payload.image;
  if (imageUrl && !imageUrl.startsWith("http://") && !imageUrl.startsWith("https://")) {
    try {
      imageUrl = new URL(imageUrl, self.location.origin).href;
    } catch {
      // fallback
    }
  }

  let iconUrl = payload.icon || "/assets/icons/icon-192.png";
  if (iconUrl && !iconUrl.startsWith("http://") && !iconUrl.startsWith("https://")) {
    try {
      iconUrl = new URL(iconUrl, self.location.origin).href;
    } catch {
      // fallback
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: iconUrl,
      // `image` TIDAK didukung Web Push di iOS Safari — di sana notifikasi
      // tetap tampil, cuma tanpa gambar shakemap. Ini fallback yang aman,
      // bukan bug.
      image: imageUrl,
      badge: iconUrl,
      data: { url: payload.url || "/" },
      // tag konsisten per topik notifikasi → notif baru menggantikan yang lama
      // di tray (tidak menumpuk). renotify: true wajib ada bersama tag supaya
      // saat level naik (YELLOW→ORANGE→RED), getar+bunyi tetap ulang meskipun
      // tag-nya sama — tanpa renotify, update senyap saja.
      // Simulasi membawa penanda sendiri agar tidak menggantikan peringatan sungguhan.
      tag: payload.tag || "sigap-alert",
      renotify: true,
      // Notifikasi tidak hilang otomatis sampai warga tap/dismiss manual.
      // Nilai true/false dikontrol backend per level (lihat notification.service.ts).
      requireInteraction: payload.requireInteraction ?? false,
      // Pola getar per level: YELLOW [200ms], ORANGE [200,100,200], RED [300,100,300,100,300].
      // Array kosong = tidak getar (fallback aman jika field tidak ada di payload lama).
      vibrate: payload.vibrate ?? [],
    })
  );
});

// Layanan push dapat mengganti subscription (rotasi/kedaluwarsa). Subscription baru
// didaftarkan ke server agar notifikasi tetap sampai; yang lama dihapus server saat
// pengiriman berikutnya dibalas 404/410.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const subscription =
        event.newSubscription ||
        (event.oldSubscription && event.oldSubscription.options
          ? await self.registration.pushManager.subscribe(event.oldSubscription.options)
          : null);
      if (!subscription) return;
      await fetch(`${API_BASE_URL}/public/notifications/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // SEC-13: Validasi URL tujuan klik notifikasi agar hanya relative path resmi aplikasi (mencegah Open Redirect)
  const rawUrl = (event.notification.data && event.notification.data.url) || "/";
  const isSafe = typeof rawUrl === "string" && rawUrl.startsWith("/") && !rawUrl.startsWith("//");
  const targetUrl = isSafe ? rawUrl : "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(targetUrl) && "focus" in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});

self.skipWaiting();
self.addEventListener("activate", () => self.clients.claim());
