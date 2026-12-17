/* HAMZZA LAW service worker: يستقبل إشعارات Web Push ويعرضها، ويفتح الصفحة الصح عند الضغط. */
/* ── العمل بدون إنترنت ── */
const OFFLINE_CACHE = 'hamzza-offline-v3';
const OFFLINE_URL = '/offline';

/* نسخة احتياطية جوّه الـSW نفسه، فصفحة الأوفلاين بتظهر حتى لو الكاش اتفضّى */
const FALLBACK_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>مفيش اتصال — HAMZZA LAW</title>
<style>body{font-family:'Segoe UI',Tahoma,sans-serif;background:#F7F4EC;color:#12233B;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;text-align:center}
.box{max-width:420px;padding:24px}h1{font-size:26px;margin:0 0 8px}p{color:#7C8797;font-size:14px;line-height:1.8}
a{display:inline-block;margin-top:14px;background:#0B1F3A;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:700;font-size:13px}</style>
</head><body><div class="box"><h1>مفيش اتصال بالإنترنت</h1>
<p>الصفحة دي محتاجة نت. لما الاتصال يرجع، حدّث الصفحة وهتلاقي كل حاجة زي ما هي.</p>
<a href="/">جرّب تاني</a></div></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll([new Request(OFFLINE_URL, { cache: 'reload' }), new Request('/icon.svg', { cache: 'reload' })]))
      .catch(() => undefined),
  );
  self.skipWaiting();
});
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hamzza-offline') && k !== OFFLINE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

/* الشبكة الأول؛ ولو مفيش اتصال نرجّع صفحة «مفيش اتصال». طلبات الـAPI مش بتتخزن. */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          // no-store عشان كاش المتصفح ما يرجّعش صفحة قديمة بدل «مفيش اتصال»
          return await fetch(req.url, { cache: 'no-store', credentials: 'include' });
        } catch {
          const cached = await caches.match(OFFLINE_URL, { ignoreSearch: true });
          if (cached) return cached;
          return new Response(FALLBACK_HTML, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
        }
      })(),
    );
    return;
  }
  if (url.pathname.startsWith('/_next/static') || url.pathname.startsWith('/fonts') || url.pathname.startsWith('/pdfjs')) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(OFFLINE_CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
          return res;
        });
      }),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'تنبيه', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'HAMZZA LAW';
  const options = {
    body: data.body || '',
    icon: '/icon.svg',
    badge: '/icon.svg',
    dir: 'rtl',
    lang: 'ar',
    data: { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.indexOf(url) !== -1 && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
