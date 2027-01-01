/**
 * JKK — sw.js
 * Menyimpan berkas tampilan supaya aplikasi terbuka seketika. Data keuangan dan panggilan ke server tidak pernah disimpan di sini.
 * Naikkan VERSI setiap kali berkas tampilan berubah.
 */
const VERSI = 'jkk-1.3.0';
const V = '?v=1.3.0';
const INTI = ['./', 'manifest.json', 'js/config.js', 'ikon/ikon-192.png', 'vendor/ikon.woff2?v=1.3.0', 'vendor/inter-400.woff2', 'vendor/inter-500.woff2', 'vendor/inter-600.woff2', 'vendor/inter-700.woff2']
  .concat(['js/tema.js', 'js/logika.js', 'js/data.js', 'js/app.js', 'css/style.css', 'vendor/bootstrap.min.css', 'vendor/bootstrap.min.js', 'vendor/ikon.css'].map(f => f + V));

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSI).then(c => c.addAll(INTI.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('jkk-') && n !== VERSI).map(n => caches.delete(n)))).then(() => self.clients.claim())); });

/** Coba jaringan sebentar, lalu pakai simpanan bila lambat atau terputus. Dipakai untuk halaman dan setelan. */
async function jaringanDulu(req, kunci) {
  const c = await caches.open(VERSI), ada = await c.match(kunci);
  const ambil = fetch(req).then(r => { if (r.ok) c.put(kunci, r.clone()); return r; });
  if (!ada) return ambil;
  return Promise.race([ambil.catch(() => ada), new Promise(r => setTimeout(() => r(ada), 1500))]);
}
/** Pakai simpanan seketika. Berkas js/ dan css/ diperbarui di latar, jadi perubahan terlihat pada pembukaan berikutnya. */
async function simpananDulu(e, req, perbarui) {
  const c = await caches.open(VERSI), ada = await c.match(req);
  const ambil = () => fetch(req, ada ? { cache: 'no-cache' } : {}).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
  if (!ada) return ambil();
  if (perbarui) e.waitUntil(ambil().catch(() => {}));
  return ada;
}
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;            // panggilan ke Apps Script lewat langsung
  if (req.mode === 'navigate') return e.respondWith(jaringanDulu(req, './'));
  if (url.pathname.endsWith('/js/config.js')) return e.respondWith(jaringanDulu(req, 'js/config.js'));
  if (!/\/(js|css|vendor|ikon)\/[^/]+$|\/manifest\.json$/.test(url.pathname)) return;   // selain berkas tampilan, tidak disentuh
  e.respondWith(simpananDulu(e, req, /\/(js|css)\//.test(url.pathname)));
});
