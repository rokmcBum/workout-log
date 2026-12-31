const C='gym-v24', FILES=['./','index.html','app.js','config.js','cloud.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','apple-touch-icon.png','sbl-180.png','logos/gym80.png','logos/gym80-dark.png','logos/hammer.png','logos/technogym.png','logos/nautilus.png','logos/panatta.png','logos/arsenal.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
// 인터넷이 되면 새 버전을 쓰고, 안 되거나 사이트가 멈춰 있으면 저장해 둔 화면을 쓴다
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  const saved=()=>caches.match(e.request,{ignoreSearch:true});
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(async r=>{
    if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy));return r}
    return (await saved())||r})
    .catch(saved))});

// 친구가 보낸 메시지 알림
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(err){}
  e.waitUntil(Promise.all([self.registration.showNotification(d.title||'SBL',{body:d.body||'새 메시지',icon:'icon-180.png',data:{from:d.from}}),
    clients.matchAll({type:'window'}).then(all=>all.forEach(c=>c.postMessage({type:'message'})))]))});
self.addEventListener('notificationclick',e=>{e.notification.close();const from=e.notification.data?.from;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(all=>{
    if(all[0]){all[0].postMessage({type:'open',from});return all[0].focus()}
    return clients.openWindow(from?'./?chat='+encodeURIComponent(from):'./')}))});
