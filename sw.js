const C='gym-v13', FILES=['./','index.html','app.js','config.js','cloud.js','manifest.webmanifest','icon-180.png','icon-512.png','apple-touch-icon.png','sbl-180.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
// 인터넷이 되면 새 버전을 쓰고, 안 되거나 사이트가 멈춰 있으면 저장해 둔 화면을 쓴다
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;
  const saved=()=>caches.match(e.request,{ignoreSearch:true});
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(async r=>{
    if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy));return r}
    return (await saved())||r})
    .catch(saved))});
