'use strict'
const version='0141'
const cache='puma-shell-'+version
const assets=['./',...['style.css','approvals.js','sources.js','imports.js','calendar.js','materials.js','app.js'].map(x=>'./'+x+'?v='+version),'./app.webmanifest','./icon.png','./pdf056.js','./pdfworker056.js']
const absolute=path=>new URL(path,self.registration.scope).href
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const shell=await caches.open(cache)
 const responses=await Promise.all(assets.map(async path=>{
  const r=await fetch(absolute(path),{cache:'reload'})
  if(!r.ok||r.redirected)throw Error('Unvollständige App')
  return r
 }))
 const html=await responses[0].clone().text()
 if(!assets.filter(x=>x.includes('?')).every(x=>html.includes('"'+x.slice(2)+'"')))throw Error('Versionskonflikt')
 await Promise.all(assets.map((path,i)=>shell.put(absolute(path),responses[i])))
 // Keep the running app and any unsaved inputs intact until all tabs close.
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(/^puma-shell-\d+$/.test(key)&&key!==cache)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return
 const relative=url.pathname.slice(new URL(self.registration.scope).pathname.length)
 const path=!relative||relative==='index.html'?'./':'./'+relative+url.search
 if(assets.includes(path))event.respondWith((async()=>{
  const shell=await caches.open(cache)
  return await shell.match(absolute(path))||fetch(event.request)
 })())
})
