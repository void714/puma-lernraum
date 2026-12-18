const cache='puma-shell-0110',assets=['./','./style.css?v=0110','./app.js?v=0110','./app.webmanifest','./icon.png','./pdf056.js','./pdfworker056.js']
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(!u.href.startsWith(self.registration.scope)||e.request.method!=='GET')return
 let path=u.pathname.slice(new URL(self.registration.scope).pathname.length)
 let target=path===''||path==='index.html'?'./':assets.find(a=>a.slice(2)===path+u.search)
 if(target)e.respondWith(fetch(e.request).catch(()=>caches.open(cache).then(c=>c.match(target))))
})
