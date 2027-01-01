/* AGOUR web edition — the interface contract used by the original Android WebView.
 * Deliberately does not request Web Push or claim alarms when Safari is closed.
 */
(()=>{
'use strict';
const base=new URL('./',location.href);
const cityUrl='https://geocoding-api.open-meteo.com/v1/';
const prayerUrl='https://api.aladhan.com/v1/';
const nativeFetch=window.fetch.bind(window);
const read=(k,fallback='')=>{try{return localStorage.getItem('agourWeb:'+k)??fallback}catch{return fallback}};
const write=(k,v)=>{try{localStorage.setItem('agourWeb:'+k,v);return true}catch{return false}};
const request=async(url,opt={})=>{
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
 try{return await nativeFetch(url,{...opt,signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'})}finally{clearTimeout(timer)}
};
window.agourFetch=async url=>{
 let route=String(url);
 if(route.startsWith('/pray/'))route=prayerUrl+route.slice(6);
 else if(route.startsWith('/city/'))route=cityUrl+route.slice(6);
 else if(route==='/coran.json')route=new URL('coran.json',base).href;
 else throw Error('Unsupported request');
 // The original Android bridge called the same public APIs.
 // Only the chosen city is submitted by the original timetable code.
 const response=await request(route);
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
};
let inbox=[];try{inbox=JSON.parse(read('inbox','[]'));if(!Array.isArray(inbox))inbox=[]}catch{}
const seen=new Set(inbox.map(x=>x.id));let plan=null,lastTick=Date.now();
function addInbox(id,title,category=180415,body='Rappel pendant l’utilisation d’AGOUR',at=Date.now()){
 if(seen.has(id))return;seen.add(id);
 inbox.unshift({id,title,body,category,time:at,read:false});inbox=inbox.slice(0,100);write('inbox',JSON.stringify(inbox));window.refreshInbox?.();
 if(!document.hidden){const box=document.getElementById('toast');if(box){box.textContent=title;box.hidden=false;setTimeout(()=>{if(box.textContent===title)box.hidden=true},5500)}}
}
function displayDate(ms,zone){const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));const a=Object.fromEntries(p.map(x=>[x.type,x.value]));return [a.year+'-'+a.month+'-'+a.day,+a.hour*60 + +a.minute]}
function tick(){
 if(!plan||document.hidden){lastTick=Date.now();return}
 const current=Date.now();if(current-lastTick>90000){lastTick=current;return}const [day,min]=displayDate(current,plan.zone);lastTick=current;
 const labels=['Fajr','Dhuhr','Asr','Maghrib','Icha','Lever du soleil','Coucher du soleil','Imsak'];
 const at=(d,m)=>{if(!Number.isFinite(m))return false;const next=new Date(Date.parse(d)+Math.floor(m/1440)*86400000).toISOString().slice(0,10);return next===day&&((m%1440)+1440)%1440===min};
 for(const [d,t] of plan.days){
  if(Array.isArray(plan.alerts))plan.alerts.forEach((offset,i)=>{if(Number.isFinite(offset)&&at(d,t[i]-offset))addInbox(d+':'+i+':'+(t[i]-offset)+':'+plan.city,'AGOUR · '+labels[i],0)});
  const r=plan.reading;if(r?.enabled&&r.done!==day){
   if(r.mode==='fixed'&&at(d,r.hour))addInbox(d+':lecture','AGOUR · Lecture du Coran');
   if(r.mode==='prayer')r.after?.forEach((enabled,i)=>{if(enabled&&at(d,t[i]+15))addInbox(d+':lecture:'+i,'AGOUR · Lecture du Coran')});
  }
 }
 for(const [d,m,title] of plan.extra||[])if(at(d,m))addInbox(d+':'+m+':'+title,title);

}
setInterval(tick,12000);document.addEventListener('visibilitychange',()=>{lastTick=Date.now();if(!document.hidden)window.resumeHilal?.()});
const uiState={},uiData={},packState={},packData={};
for(const l of ['es','de','tr','pt','kab']){const raw=read('ui:'+l);if(raw){uiData[l]=raw;uiState[l]='ready'}}
function parseCsv(s){const rows=[];let row=[],field='',q=false;for(let i=0;i<s.length;i++){const ch=s[i];if(i===0&&ch==='\ufeff')continue;if(ch==='"'){if(q&&s[i+1]==='"'){field+='"';i++}else if(q||!field)q=!q;else field+=ch}else if(ch===','&&!q){row.push(field);field=''}else if((ch==='\r'||ch==='\n')&&!q){if(ch==='\r'&&s[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field=''}else field+=ch}if(q)throw Error('CSV');if(field||row.length){row.push(field);rows.push(row)}return rows}
async function loadUi(l){
 if(!['es','de','tr','pt','kab'].includes(l)||uiState[l]==='downloading')return;uiState[l]='downloading';
 try{const [r,cat,core]=await Promise.all([request(new URL('languages/'+l+'.json',base)),request(new URL('ui-catalog.json',base)),request(new URL('i18n.json',base))]);if(!r.ok||!cat.ok||!core.ok)throw Error('HTTP');
 const raw=await r.text(),catalog=await cat.json(),keys=Object.keys(await core.json()),p=JSON.parse(raw);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==catalog[l]?.sha256||p.language!==l||p.version!==catalog[l].version||Object.keys(p.messages).length!==keys.length||keys.some(k=>typeof p.messages[k]!=='string'||/[<>]/.test(p.messages[k])||!p.messages[k].trim()))throw Error('integrity');
 uiData[l]=raw;write('ui:'+l,raw);uiState[l]='ready';
 }catch{uiState[l]='error'}
}
const dbPromise=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('Storage'));return}const req=indexedDB.open('agourWeb-packs',1);req.onupgradeneeded=()=>req.result.createObjectStore('packs');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});dbPromise.catch(()=>{});
async function storedPack(l){const db=await dbPromise;return new Promise((resolve,reject)=>{const r=db.transaction('packs').objectStore('packs').get(l);r.onsuccess=()=>resolve(r.result||'');r.onerror=()=>reject(r.error)})}
async function storePack(l,raw){const db=await dbPromise;return new Promise((resolve,reject)=>{const t=db.transaction('packs','readwrite');t.objectStore('packs').put(raw,l);t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
async function restorePacks(){try{const cat=await (await request(new URL('quran-catalog.json',base))).json();for(const l of Object.keys(cat)){const raw=await storedPack(l);if(raw){packData[l]=raw;packState[l]='ready'}}}catch{}}
restorePacks();
async function downloadPack(l){
 if(!/^[a-z]{2,3}$/.test(l)||packState[l]==='downloading')return;packState[l]='downloading';
 try{const catalog=await (await request(new URL('quran-catalog.json',base))).json(),allowed=catalog[l];if(!allowed)throw Error('Unsupported');
 const response=await request('https://quranenc.com/api/v1/translations/list/'+l+'/');if(!response.ok)throw Error('HTTP');const m=(await response.json()).translations.find(x=>x.key===allowed.key);if(!m||!/^https:\/\/quranenc\.com\/downloads\/csv\/[a-z_]+_v[0-9.]+-csv\.[0-9]+\.csv$/.test(m.csv_url)||!m.csv_url.startsWith('https://quranenc.com/downloads/csv/'+allowed.key+'_v')||!/^\d+(?:\.\d+)*$/.test(m.version))throw Error('Invalid catalog');
 const r=await request(m.csv_url);if(!r.ok)throw Error('HTTP');const text=await r.text();if(text.length>20*1024*1024)throw Error('Size');
 const rows=parseCsv(text).filter(v=>v.length>=5&&/^\d+$/.test(v[0])).map(v=>[+v[1],+v[2],v[3],v[4]]);
 const ref=(await window.agourFetch('/coran.json')).v;
 if(rows.length!==6236||rows.some((v,i)=>v[0]!==ref[i][0]||v[1]!==ref[i][1]||!v[2].trim()))throw Error('Verse alignment');
 const raw=JSON.stringify({key:allowed.key,language:l,direction:allowed.direction||'ltr',version:m.version,title:m.title,source:'QuranEnc.com',rows});await storePack(l,raw);packData[l]=raw;packState[l]='ready';
 }catch{packState[l]='error'}
}
let headingListener=null,qTimer=null,orientationSession=0;
function stopQibla(){orientationSession++;if(headingListener)window.removeEventListener('deviceorientation',headingListener);headingListener=null;clearTimeout(qTimer)}
function startQibla(){
 stopQibla();const session=orientationSession;
 const report=p=>window.agourQiblaSensor?.(JSON.stringify(p));
 const activate=()=>{if(session!==orientationSession)return;headingListener=e=>{
 // Safari's webkitCompassHeading (magnetic heading) and reported accuracy.
 // It cannot supply corrected true north, so never claim precise alignment.
 if(!Number.isFinite(e.webkitCompassHeading)||e.webkitCompassHeading<0)return;
 clearTimeout(qTimer);const flat=Math.abs(e.beta??90)<20&&Math.abs(e.gamma??90)<20;report({status:'heading',heading:e.webkitCompassHeading,flat,accuracy:1,uncertainty:e.webkitCompassAccuracy??-1});
 };window.addEventListener('deviceorientation',headingListener);qTimer=setTimeout(()=>report({status:'unavailable'}),4500)};
 const o=window.DeviceOrientationEvent;
 if(!o){report({status:'unavailable'});return}
 if(typeof o.requestPermission==='function')o.requestPermission().then(v=>v==='granted'?activate():report({status:'unavailable'})).catch(()=>report({status:'unavailable'}));else activate();
}
const urls=['https://tanzil.net/','https://quranenc.com/fr/browse/french_rashid','https://cfcm-officiel.fr/','https://mosquee-romans.fr/zakat-al-fitr-2/'];
const open=url=>window.open(url,'_blank','noopener,noreferrer');
window.Hilal={
 deviceLanguage:()=>navigator.language,setLanguage:()=>{},version:()=> '1.5.11 (Web)',
 uiPackStatus:l=>uiState[l]||'',uiPack:l=>uiData[l]||'',downloadUiPack:loadUi,
 packStatusFor:l=>packState[l]||'',quranPackFor:l=>packData[l]||'',downloadPackFor:downloadPack,
 source:i=>{if(urls[i])open(urls[i])},review:()=>open('https://frido4775.github.io/agour/#avis'),
 checkUpdates:async()=>{try{const registration=await navigator.serviceWorker?.getRegistration();if(registration)await registration.update()}catch{}location.reload()},
 inbox:()=>JSON.stringify(inbox),readInbox:id=>{inbox.forEach(x=>{if(id==='*'||x.id===id)x.read=true});write('inbox',JSON.stringify(inbox))},
 save:raw=>{try{plan=JSON.parse(raw);lastTick=Date.now()}catch{}return 'Rappels à l’écran uniquement'},
 allowed:()=>false,exact:()=>false,settings:()=>{},channelSettings:()=>{},
 test:()=>addInbox('test:'+Date.now(),'AGOUR · Test du rappel à l’écran',0,'Test local uniquement.'),
 startQibla,stopQibla
};
if('serviceWorker' in navigator&&window.isSecureContext)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{}));
})();
