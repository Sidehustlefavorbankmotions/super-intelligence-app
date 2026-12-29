const V='si-v6',SHELL=['./','./index.html','./option2.html','./signals-bots.html','./signals-bots-illustrations.svg','./signals-bots-ai-art.webp','./synthesis.html','./crypto.html','./legal.html','./whitepaper.html','./manifest.webmanifest','./icon-192.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.indexOf('/api/')===0)return;
 e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{const cp=r.clone();caches.open(V).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(m=>m||caches.match('./index.html'))))});

self.addEventListener('push',e=>{e.waitUntil(fetch('/api/x?a=pushmsg',{cache:'no-store'}).then(r=>r.json()).catch(()=>({})).then(m=>self.registration.showNotification(m.title||'Super Intelligence',{body:m.body||'There is a new update on the platform.',icon:'/icon-192.png',badge:'/icon-192.png',data:{url:m.url||'/'}})))});
self.addEventListener('notificationclick',e=>{e.notification.close();let u='/';try{const x=new URL((e.notification.data||{}).url||'/',location.origin);if(x.origin===location.origin||x.protocol==='https:')u=x.href}catch(_){}e.waitUntil(clients.openWindow(u))});
