/* DailyLeng v30 · abre al instante, funciona sin conexión y enseña los avisos.
   Abre siempre con lo guardado y busca novedades por detrás; cuando las hay, la app muestra «Hay una versión nueva». */
const V='dailyleng-v30',VOZ='dailyleng-voz',L=['fr','ru','en','de','it','pt'];
const BASE=['./','index.html','manifest.webmanifest'].concat(L.map(l=>'data/'+l+'.js'));
const RESTO=['icon-32.png','icon-180.png','icon-192.png','icon-512.png','icon-maskable-512.png','icon-aviso.png','data/guia.js','voz/motor.js'].concat(L.map(l=>'data/ej-'+l+'.js'));
const nuevo=u=>new Request(u,{cache:'reload'});

/* lo imprescindible tiene que estar entero; el resto, si falta un archivo, no impide instalar */
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(async c=>{await c.addAll(BASE.map(nuevo));await Promise.allSettled(RESTO.map(u=>c.add(nuevo(u))));}));});

/* borra solo versiones viejas de DailyLeng: ni el reconocedor de voz ya descargado ni lo que guarden otras apps del mismo dominio */
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('dailyleng-')&&k!==V&&k!==VOZ).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});

self.addEventListener('message',e=>{const d=e.data||{};if(d.type==='SKIP_WAITING')self.skipWaiting();else if(d.type==='PREGUNTA')e.waitUntil(avisa('p',true,d.prueba));});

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
 /* el reconocedor de voz (15,6 MB) lo guarda la propia app; avisos.json se lee siempre de la red */
 if(r.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('/voz/modelo.wasm')||u.pathname.endsWith('/avisos.json'))return;
 if(r.mode==='navigate'){
  if(!u.pathname.startsWith(new URL(self.registration.scope).pathname)||/\/servidor\//.test(u.pathname))return;
  e.respondWith(caches.open(V).then(c=>c.match('index.html')).then(m=>{if(!m)return fetch(r);e.waitUntil(revisar());return m;}));
  return;
 }
 e.respondWith(caches.open(V).then(c=>c.match(r,{ignoreSearch:true}).then(m=>m||fetch(r).then(s=>{if(s.ok&&s.type==='basic')c.put(r,s.clone());return s;}))));
});

/* ---------- Avisos que ya son una pregunta ----------
   La app deja preparadas las próximas preguntas en este dispositivo; aquí solo se enseñan. */
const db=()=>new Promise((si,no)=>{const r=indexedDB.open('dailyleng',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>si(r.result);r.onerror=()=>no(r.error);});
const lee=async k=>{const d=await db();return new Promise((si,no)=>{const r=d.transaction('kv').objectStore('kv').get(k);r.onsuccess=()=>{d.close();si(r.result);};r.onerror=()=>no(r.error);});};
const pon=async(k,v)=>{const d=await db();return new Promise((si,no)=>{const t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=()=>{d.close();si();};t.onerror=()=>no(t.error);});};
const hoy=()=>{const d=new Date();return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5);};
const hora=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};

/* tipo: 'p' la pregunta del día · 'r' la racha está en juego. obliga: viene de un push y hay que enseñar algo siempre */
async function avisa(tipo,obliga,prueba){
 let v=null;try{v=await lee('av');}catch(x){}v=v||{};const h=hoy();
 if(!obliga&&(!v.on||v.hecho===h||v.ult===h||(v.ign||0)>=5||hora()<(v.h||'20:00')))return;
 const c=v.cola||[],q=c.length?c[0]:null,n=v.n||0;
 if(!prueba){if(c.length)v.cola=c.slice(1);v.ult=h;v.ign=(v.ign||0)+1;try{await pon('av',v);}catch(x){}}
 const o={icon:'icon-192.png',badge:'icon-aviso.png',lang:'es',tag:'dl-dia',renotify:true,data:{p:''}};let t='Tu pregunta de hoy te espera';
 if(q){t=q.q;const ok=Math.random()<.5?0:1,op=ok?[q.f,q.r]:[q.r,q.f];o.data={p:q.l+'~'+q.k,l:q.l,k:q.k,r:q.c||q.r,ok:'a'+ok};if((self.Notification&&Notification.maxActions||0)>=2)o.actions=op.map((x,i)=>({action:'a'+i,title:x}));}
 o.body=v.hecho===h?'Hoy ya lo tienes hecho. Una más, si te apetece.':tipo==='r'&&n?`Tu racha de ${n} días acaba esta noche. Con esta respuesta ya van una de cinco.`:n>1?`Llevas ${n} días. Toca para responder.`:'Toca para responder.';
 await self.registration.showNotification(t,o);
}
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{};}catch(x){}e.waitUntil(avisa(d.t||'p',true));});
self.addEventListener('periodicsync',e=>{if(e.tag==='pregunta')e.waitUntil(avisa('p',false));});

async function toca(d,a){d=d||{};
 try{const v=await lee('av');if(v){v.ign=0;await pon('av',v);}}catch(x){}
 const W=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 /* respuesta desde el propio aviso: se apunta y se dice si era esa */
 if(/^a\d$/.test(a)&&d.k){const ok=a===d.ok;try{const R=await lee('resp')||[];R.push({l:d.l,k:d.k,ok});await pon('resp',R);}catch(x){}W.forEach(w=>w.postMessage({type:'RESP'}));
  await self.registration.showNotification(ok?'Correcto: '+d.r:'Era «'+d.r+'»',{body:'Ya va una de cinco. Toca para seguir.',icon:'icon-192.png',badge:'icon-aviso.png',lang:'es',tag:'dl-dia',data:{p:''}});return;}
 for(const w of W)if(w.url.startsWith(self.registration.scope)){try{await w.focus();}catch(x){}w.postMessage({type:'ABRE',p:d.p});return;}
 await self.clients.openWindow(self.registration.scope+(d.p?'?p='+encodeURIComponent(d.p):'?ir=hoy'));
}
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(toca(e.notification.data,e.action));});
/* el navegador ha renovado la suscripción: la app la vuelve a dar de alta al abrirse */
self.addEventListener('pushsubscriptionchange',()=>{});
