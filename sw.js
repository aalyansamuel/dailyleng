/* DailyLeng v29 · hace que la app se abra al instante y funcione sin conexión.
   Abre siempre con lo guardado y busca novedades por detrás; cuando las hay, la app muestra «Hay una versión nueva». */
const V='dailyleng-v29',VOZ='dailyleng-voz';
const FILES=['./','index.html','manifest.webmanifest','icon-32.png','icon-180.png','icon-192.png','icon-512.png','icon-maskable-512.png','voz/motor.js']
 .concat(['fr','ru','en','de','it','pt'].map(l=>'data/'+l+'.js'));

self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(u=>new Request(u,{cache:'reload'})))));});

/* borra solo versiones viejas de DailyLeng: ni el reconocedor de voz ya descargado ni lo que guarden otras apps del mismo dominio */
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('dailyleng-')&&k!==V&&k!==VOZ).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});

self.addEventListener('message',e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting();});

/* si index.html ha cambiado en el servidor aunque sw.js siga igual, lo guarda y avisa */
async function revisar(){
 try{
  await new Promise(r=>setTimeout(r,3000));
  const g=self.registration;if(g.installing||g.waiting)return;
  const c=await caches.open(V),a=await c.match('index.html'),n=await fetch('index.html',{cache:'no-cache'});if(!a||!n.ok)return;
  const t=await n.clone().text();if(!t.includes('<title>DailyLeng')||t===await a.text()||g.installing||g.waiting)return;
  await c.put('index.html',n);
  for(const w of await self.clients.matchAll({type:'window'}))w.postMessage({type:'NUEVA'});
 }catch(x){}
}

self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 /* el reconocedor de voz (15,6 MB) lo guarda la propia app la primera vez que abres Pronunciación */
 if(r.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('/voz/modelo.wasm'))return;
 if(r.mode==='navigate'){
  e.respondWith(caches.open(V).then(c=>c.match('index.html')).then(m=>{if(!m)return fetch(r);e.waitUntil(revisar());return m;}));
  return;
 }
 e.respondWith(caches.open(V).then(c=>c.match(r,{ignoreSearch:true}).then(m=>m||fetch(r).then(s=>{if(s.ok&&s.type==='basic')c.put(r,s.clone());return s;}))));
});
