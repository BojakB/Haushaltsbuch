const root=self.registration.scope
const prefix='haushalt-'+root
const cacheName=prefix+'40'
const paths=['./','logo.png','icon-180.png','icon-192.png','icon-512.png','app.webmanifest','backup.js','manage.js','statements.js','pdf/pdf.min.js','pdf/pdf.worker.min.js']
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName)
 await cache.addAll(paths.map(p=>new Request(new URL(p,root),{cache:'reload'})))
})()))
self.addEventListener('message',e=>{if(e.data==='update')self.skipWaiting()})
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 u.search=''
 if(e.request.method!=='GET'||!paths.some(p=>new URL(p,root).href===u.href))return
 e.respondWith(caches.open(cacheName).then(async c=>await c.match(u.href)||fetch(e.request)))
})
