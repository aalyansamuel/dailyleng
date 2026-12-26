/* DailyLeng · servidor de avisos y sincronización (Cloudflare Workers, plan gratuito)
   · /clave   clave pública para suscribirse
   · /alta    enciende o cambia el aviso de un dispositivo   · /baja  lo apaga   · /hecho  hoy ya ha practicado
   · /s/<id>  progreso cifrado para enlazar dispositivos: el servidor no puede leerlo
   · /m       suma 1 a un contador anónimo                   · /recuento  los totales por día
   No guarda nombres, correos ni direcciones IP. */
const MIN=6e4,TANDA=20,NUNCA=9e15,MAX=9e5;
const te=new TextEncoder();
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const de64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const junta=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let i=0;for(const x of a){o.set(x,i);i+=x.length;}return o;};

let lista=false;
async function prepara(DB){if(lista)return;await DB.batch([
 DB.prepare('CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY,ep TEXT NOT NULL,p TEXT NOT NULL,a TEXT NOT NULL,h TEXT NOT NULL,z TEXT NOT NULL,r INTEGER DEFAULT 1,n INTEGER DEFAULT 0,hecho INTEGER DEFAULT 0,ign INTEGER DEFAULT 0,sig INTEGER NOT NULL,tipo TEXT DEFAULT \'p\')'),
 DB.prepare('CREATE INDEX IF NOT EXISTS subs_sig ON subs(sig)'),
 DB.prepare('CREATE TABLE IF NOT EXISTS sync(id TEXT PRIMARY KEY,v INTEGER NOT NULL,d BLOB NOT NULL,t INTEGER NOT NULL)'),
 DB.prepare('CREATE TABLE IF NOT EXISTS cuenta(d TEXT,e TEXT,n INTEGER,PRIMARY KEY(d,e))'),
 DB.prepare('CREATE TABLE IF NOT EXISTS clave(k TEXT PRIMARY KEY,v TEXT NOT NULL)')]);lista=true;}

/* ---------- Claves VAPID: se crean solas la primera vez ---------- */
let llaves=null;
async function claves(DB){if(llaves)return llaves;let f=await DB.prepare("SELECT v FROM clave WHERE k='vapid'").first();
 if(!f){const k=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),j=await crypto.subtle.exportKey('jwk',k.privateKey);await DB.prepare("INSERT OR IGNORE INTO clave(k,v) VALUES('vapid',?)").bind(JSON.stringify(j)).run();f=await DB.prepare("SELECT v FROM clave WHERE k='vapid'").first();}
 const j=JSON.parse(f.v),priv=await crypto.subtle.importKey('jwk',{kty:j.kty,crv:j.crv,x:j.x,y:j.y,d:j.d},{name:'ECDSA',namedCurve:'P-256'},false,['sign']);return llaves={priv,pub:b64(junta(new Uint8Array([4]),de64(j.x),de64(j.y)))};}
const vales=new Map();
async function vale(ep,L,sub){const aud=new URL(ep).origin,h=Math.floor(Date.now()/36e5),k=aud+h;if(vales.has(k))return vales.get(k);
 const x=b64(te.encode(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+b64(te.encode(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+12*3600,sub}))),f=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},L.priv,te.encode(x)),v=`vapid t=${x}.${b64(f)}, k=${L.pub}`;if(vales.size>50)vales.clear();vales.set(k,v);return v;}

/* ---------- Cifrado del mensaje (RFC 8291, aes128gcm) ---------- */
const P={name:'ECDH',namedCurve:'P-256'};
async function hkdf(salt,ikm,info,n){const k=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,n*8));}
export async function cifra(txt,p256dh,auth,fijo){const ua=de64(p256dh),par=fijo?fijo.par:await crypto.subtle.generateKey(P,true,['deriveBits']),as=new Uint8Array(await crypto.subtle.exportKey('raw',par.publicKey)),salt=fijo?fijo.salt:crypto.getRandomValues(new Uint8Array(16));
 const z=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:await crypto.subtle.importKey('raw',ua,P,false,[])},par.privateKey,256)),ikm=await hkdf(de64(auth),z,junta(te.encode('WebPush: info\0'),ua,as),32);
 const cek=await hkdf(salt,ikm,te.encode('Content-Encoding: aes128gcm\0'),16),iv=await hkdf(salt,ikm,te.encode('Content-Encoding: nonce\0'),12),k=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,junta(te.encode(txt),new Uint8Array([2]))));return junta(salt,new Uint8Array([0,0,16,0,65]),as,c);}

/* ---------- Horas locales ---------- */
function local(ts,z){const o={};for(const p of new Intl.DateTimeFormat('en-GB',{timeZone:z,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(ts)))o[p.type]=+p.value;return{d:Math.floor(Date.UTC(o.year,o.month-1,o.day)/864e5),m:o.hour*60+o.minute};}
const minutos=h=>+h.slice(0,2)*60+ +h.slice(3,5);
/* próximo instante en que en esa zona sean las h; dias: cuántos días saltar como mínimo. Cuadra los cambios de hora */
export function proxima(h,z,ahora,dias){const L=local(ahora,z),m=minutos(h),d=Math.max(dias||0,L.m<m?0:1);let t=Math.floor(ahora/MIN)*MIN+(d*1440+m-L.m)*MIN;const R=local(t,z);let x=(R.d-L.d-d)*1440+R.m-m;if(x)t-=x*MIN;return t;}
const NOCHE='21:30';

/* ---------- Envío ---------- */
async function tanda(env,ahora){const DB=env.DB;await prepara(DB);const L=await claves(DB),{results}=await DB.prepare('SELECT * FROM subs WHERE sig<=? ORDER BY sig LIMIT ?').bind(ahora,TANDA).all();
 await Promise.all(results.map(async s=>{const l=local(ahora,s.z);let sig=proxima(s.h,s.z,ahora,1),tipo='p',ign=s.ign;
  if(s.hecho!==l.d){if(s.ign>=5)sig=NUNCA;
   else{let r;try{r=await fetch(s.ep,{method:'POST',headers:{Authorization:await vale(s.ep,L,env.CONTACTO||'https://github.com'),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'14400',Urgency:'normal',Topic:'dailyleng'},body:await cifra(JSON.stringify({t:s.tipo}),s.p,s.a)});}catch(e){}
    if(r&&(r.status===404||r.status===410)){await DB.prepare('DELETE FROM subs WHERE id=?').bind(s.id).run();return;}
    if(!r||r.status===429||r.status>=500){await DB.prepare('UPDATE subs SET sig=? WHERE id=?').bind(ahora+15*MIN,s.id).run();return;}
    if(r.ok)ign++;
    if(s.tipo==='p'&&s.r&&s.n>=3&&l.m+90<=minutos(NOCHE)){sig=proxima(NOCHE,s.z,ahora,0);tipo='r';}}}
  await DB.prepare('UPDATE subs SET sig=?,tipo=?,ign=? WHERE id=?').bind(sig,tipo,ign,s.id).run();}));
 return results.length;}

/* ---------- Peticiones ---------- */
const hash=async s=>b64(await crypto.subtle.digest('SHA-256',te.encode(s))).slice(0,24);
const zona=z=>{try{new Intl.DateTimeFormat('en',{timeZone:z});return z;}catch(e){return 'Europe/Madrid';}};
async function atiende(q,env){const u=new URL(q.url),DB=env.DB,p=u.pathname,T=(t,c,h)=>new Response(t,{status:c||200,headers:h||{}});
 if(p==='/')return T('Servidor de DailyLeng en marcha. Copia esta dirección en avisos.json.',200,{'content-type':'text/plain; charset=utf-8'});
 await prepara(DB);const ahora=Date.now();
 if(p==='/clave')return T((await claves(DB)).pub,200,{'content-type':'text/plain'});
 const s=p.match(/^\/s\/([0-9a-f]{32})$/);
 if(s){if(q.method==='GET'){const f=await DB.prepare('SELECT v,d FROM sync WHERE id=?').bind(s[1]).first();return f?T(new Uint8Array(f.d),200,{'content-type':'application/octet-stream','x-v':String(f.v)}):T('',404);}
  if(q.method==='PUT'){const d=new Uint8Array(await q.arrayBuffer()),v=+q.headers.get('x-v')||0;if(d.length<14||d.length>MAX)return T('tamaño',413);
   const r=v?await DB.prepare('UPDATE sync SET v=v+1,d=?,t=? WHERE id=? AND v=?').bind(d,ahora,s[1],v).run():await DB.prepare('INSERT OR IGNORE INTO sync(id,v,d,t) VALUES(?,1,?,?)').bind(s[1],d,ahora).run();return r.meta.changes?T('ok'):T('cambió',409);}
  return T('',405);}
 if(p==='/recuento'){const {results}=await DB.prepare('SELECT d,e,n FROM cuenta ORDER BY d DESC,e LIMIT 400').all();return T(JSON.stringify(results),200,{'content-type':'application/json'});}
 if(q.method!=='POST')return T('',404);let b;try{b=JSON.parse((await q.text()).slice(0,4000));}catch(e){return T('',400);}
 if(p==='/m'){if(!['primera','vuelve','siete'].includes(b.e))return T('',400);await DB.prepare('INSERT INTO cuenta(d,e,n) VALUES(?,?,1) ON CONFLICT(d,e) DO UPDATE SET n=n+1').bind(new Date(ahora).toISOString().slice(0,10),b.e).run();return T('ok');}
 if(p==='/alta'){const x=b.s||{},k=x.keys||{};if(!/^https:\/\//.test(x.endpoint||'')&&!(env.PRUEBAS&&/^http:\/\/127\.0\.0\.1/.test(x.endpoint||''))||!k.p256dh||!k.auth||!/^\d\d:\d\d$/.test(b.h||''))return T('',400);
  const z=zona(b.z),hecho=+b.d||0,sig=proxima(b.h,z,ahora,hecho===local(ahora,z).d?1:0);
  await DB.prepare("INSERT INTO subs(id,ep,p,a,h,z,r,n,hecho,ign,sig,tipo) VALUES(?,?,?,?,?,?,?,?,?,0,?,'p') ON CONFLICT(id) DO UPDATE SET p=excluded.p,a=excluded.a,h=excluded.h,z=excluded.z,r=excluded.r,n=excluded.n,hecho=excluded.hecho,ign=0,sig=CASE WHEN subs.tipo='r' AND subs.sig<9e14 AND subs.hecho=excluded.hecho AND subs.h=excluded.h THEN subs.sig ELSE excluded.sig END,tipo=CASE WHEN subs.tipo='r' AND subs.sig<9e14 AND subs.hecho=excluded.hecho AND subs.h=excluded.h THEN 'r' ELSE 'p' END")
   .bind(await hash(x.endpoint),x.endpoint,k.p256dh,k.auth,b.h,z,b.r?1:0,Math.min(1e5,+b.n||0),hecho,sig).run();return T('ok');}
 if(p==='/baja'){await DB.prepare('DELETE FROM subs WHERE id=?').bind(await hash(String(b.e||''))).run();return T('ok');}
 if(p==='/hecho'){const id=await hash(String(b.e||'')),f=await DB.prepare('SELECT h,z FROM subs WHERE id=?').bind(id).first();if(!f)return T('',404);await DB.prepare("UPDATE subs SET hecho=?,n=?,ign=0,tipo='p',sig=? WHERE id=?").bind(+b.d||0,Math.min(1e5,+b.n||0),proxima(f.h,f.z,ahora,1),id).run();return T('ok');}
 return T('',404);}

export default{
 async fetch(q,env){const o=q.headers.get('origin')||'',ok=!env.ORIGEN||env.ORIGEN.split(/[\s,]+/).includes(o)||(env.PRUEBAS&&/^http:\/\/127\.0\.0\.1/.test(o)),c={'access-control-allow-origin':ok&&o?o:'null','access-control-allow-headers':'content-type,x-v','access-control-allow-methods':'GET,PUT,POST,OPTIONS','access-control-expose-headers':'x-v','access-control-max-age':'86400',vary:'origin'};
  if(q.method==='OPTIONS')return new Response(null,{status:204,headers:c});if(o&&!ok)return new Response('origen',{status:403,headers:c});
  let r;try{r=await atiende(q,env);}catch(e){console.error(e);r=new Response('error',{status:500});}for(const k in c)r.headers.set(k,c[k]);r.headers.set('cache-control','no-store');return r;},
 async scheduled(ev,env,ctx){ctx.waitUntil((async()=>{await tanda(env,Date.now());if(new Date().getUTCHours()===4&&new Date().getUTCMinutes()<5)await env.DB.prepare('DELETE FROM sync WHERE t<?').bind(Date.now()-400*864e5).run();})());}
};
export {tanda};
