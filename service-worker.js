const CACHE_NAME = 'si-joki-handal-pwa-fast-start-v5';
const APP_SHELL = [
  './',
  './manifest.webmanifest',
  './icons/app-icon-192.png',
  './icons/app-icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache aset inti. Jika salah satu aset opsional gagal, proses instalasi SW tetap berjalan.
    await Promise.all(APP_SHELL.map(async (url) => {
      try {
        const response = await fetch(url, { cache: 'reload' });
        if (response.ok) await cache.put(url, response);
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Database besar disimpan setelah unduhan pertama agar pembukaan berikutnya
  // dari ikon aplikasi dapat memakai cache tanpa mengunduh ulang seluruh data.
  if (url.pathname.includes('/data/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    })());
    return;
  }

  if (url.pathname.endsWith('/questions.json')) {
    const networkUpdate = caches.open(CACHE_NAME).then((cache) =>
      fetch(request).then((response) => {
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      })
    );
    // Daftarkan pembaruan saat event fetch masih aktif.
    event.waitUntil(networkUpdate.catch(() => {}));
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      return cached || networkUpdate;
    })());
    return;
  }

  // Halaman: utamakan jaringan agar data dan fitur website tetap terbaru.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('./', response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Aset inti yang sudah tersimpan dapat dipakai dari cache.
  if (APP_SHELL.some((path) => url.pathname.endsWith(path.replace('./', '/')))) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      return fetch(request);
    })());
  }
});
