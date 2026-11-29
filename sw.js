// 离线用：把程序本身存在手机里。先用存着的，后台再取新的（改了程序，下次打开生效）。
// 数据不经过这里（数据在 IndexedDB，见 db.js）。
const V = 'qj-shell-2'
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'db.js', 'sync.js', 'errors.js', 'config.js', 'auth-ms.js', 'backend-local.js', 'backend-onedrive.js', 'backend-github.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png']
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('qj-shell-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.endsWith('.ttf')) return
  e.respondWith(caches.open(V).then(async c => {
    const key = u.search.includes('code=') ? new Request(u.origin + u.pathname) : e.request
    const hit = await c.match(key, { ignoreSearch: true })
    const net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r }).catch(() => hit)
    return hit || net
  }))
})
