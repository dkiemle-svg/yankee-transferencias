// Service worker mínimo: permite instalar na tela inicial e abre a página rápido.
// Nunca guarda chamadas ao banco — batida sem internet não é registrada.
const CACHE = 'yankee-ponto-v1'
self.addEventListener('install', (e) => { self.skipWaiting() })
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return
  // rede primeiro (sempre a versão nova); cache só se estiver sem internet
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r
  }).catch(() => caches.match(e.request)))
})
