/* Each installation atomically caches one version of the application shell. */
const version='uf-web-a1ed6d314dae039a';
const prefix='unifuture:'+self.registration.scope+':';
const cacheName=prefix+version;
const files=['index.html','web.html','web-import.js','academy-style.css','academy-stock.css','academy-open-update.js','academy-decisions.js','academy-stock.js','academy-register.js','academy-motion.js','web-app.js','atlas.html','mark.svg','app.webmanifest','icon-192.png','icon-512.png','os.css','data.js','factors.js','sector-series.js','os-core.js','os-app.js','os-report.js','os-diagnosis.js','os-calls.js','os-forecast.js','os-data.js','os-finance.js','os-planning.js','os-sectors.js','guide/index.html','guide/README.md','guide/INVENTORY.md','guide/MODELS.md','guide/ACCEPTANCE.md','guide/RELEASE.md','app.js','orbit.js','orbit.css','explorer.js','explorer.css','base.css'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(files.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return;
  const url=new URL(event.request.url),name=decodeURI(url.pathname.slice(new URL(self.registration.scope).pathname.length))||'index.html';
  if(url.searchParams.has('trial')||!files.includes(name))return;
  if (event.request.mode==='navigate' && ['index.html','web.html'].includes(name)) {
    event.respondWith((async()=>{
      try {const response=await fetch(event.request, {cache:'no-cache'});if(response.ok)return response;} catch {}
      return (await caches.open(cacheName)).match(new URL(name,self.registration.scope));
    })());
    return;
  }
  event.respondWith((async()=>{const cache=await caches.open(cacheName);return (await cache.match(new URL(name,self.registration.scope)))||fetch(event.request);})());
});
