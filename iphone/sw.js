const CACHE='agour-iphone-1.5.11-pwa1';
const ASSETS=['./','./index.html','./web-bridge.js','./manifest.webmanifest','./logo.png','./icon-180.png','./icon-192.png','./icon-512.png','./amiri.ttf','./coran.json','./i18n.json','./ui-catalog.json','./quran-catalog.json',...['es','de','tr','pt','kab'].map(x=>'./languages/'+x+'.json')];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('agour-iphone-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(r.mode==='navigate'){event.respondWith(caches.open(CACHE).then(c=>c.match('./index.html')).then(v=>v||fetch(r)));return;}
 if(ASSETS.some(x=>new URL(x,self.registration.scope).href===u.href))event.respondWith(caches.open(CACHE).then(c=>c.match(r,{ignoreSearch:true})).then(v=>v||fetch(r)));
});
