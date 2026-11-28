// Prototype shell cache, never cache API requests, tokens or role-specific data.
const CACHE='simon-shell-v1';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.add('/')).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('simon-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{const r=event.request;const u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin)return;
 if(r.mode==='navigate'){event.respondWith(fetch(r).then(res=>{if(res.ok&&u.pathname==='/'){const copy=res.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put('/',copy)))}return res}).catch(()=>caches.match('/').then(res=>res||Response.error())));return}
 if(u.pathname.startsWith('/_next/static/'))event.respondWith(caches.match(r).then(cached=>cached||fetch(r).then(res=>{if(res.ok){const copy=res.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(r,copy)))}return res})));});
