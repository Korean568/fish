/* 앱 버전: 인터넷이 되면 늘 최신 게임을 받고, 안 되면 저장해 둔 게임을 켠다 */
const NAME = 'fish-app-1', PAGE = './', FILES = [PAGE, 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
// 같은 주소(github.io)를 쓰는 다른 게임의 저장소는 건드리지 않게 fish-app- 만 정리
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fish-app-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), home = new URL(PAGE, self.registration.scope);
  if (r.method !== 'GET' || u.origin !== home.origin) return;
  const page = r.mode === 'navigate' && (u.pathname === home.pathname || u.pathname === home.pathname + 'index.html');
  const key = page ? home.href : FILES.slice(1).map(f => new URL(f, home).href).find(h => h === u.origin + u.pathname);
  if (!key) return;
  const net = fetch(key, { cache: 'no-cache' }).then(async a => { if (a.ok) { const b = a.clone(); await caches.open(NAME).then(c => c.put(key, b)).catch(() => {}); } return a; });
  const old = () => caches.open(NAME).then(c => c.match(key));
  // 인터넷이 너무 느리면(8초) 저장해 둔 것을 먼저 보여 준다
  const slow = new Promise(ok => setTimeout(ok, 8000)).then(old).then(a => a || net);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(Promise.race([net, slow]).then(async a => a.ok ? a : (await old()) || a).catch(async () => (await old()) || Response.error()));
});
