// Ajojen tallennus puhelimeen (IndexedDB), käyrät ja CSV-vienti. Rivi sekunnissa.
"use strict";
{
const SAVE_EVERY=10,CHUNK=120,END_AFTER=180;  // riviä, riviä, sekuntia moottorin sammumisesta
let db=null;
const memory={drives:new Map(),rows:new Map()};  // jos selain ei salli tietokantaa
const ready=new Promise(done=>{
try{
const q=indexedDB.open("civic-drives",1);
q.onupgradeneeded=()=>{q.result.createObjectStore("drives",{keyPath:"id"});q.result.createObjectStore("rows",{keyPath:"key"})};
q.onsuccess=()=>{db=q.result;done()};q.onerror=q.onblocked=()=>done();
}catch(e){done()}
});
const ask=async(store,mode,work)=>{
await ready;
if(!db)return null;
return new Promise((ok,no)=>{const t=db.transaction(store,mode),q=work(t.objectStore(store));t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)});
};
const rowKey=(id,n)=>id+"/"+String(n).padStart(5,"0"),range=id=>IDBKeyRange.bound(id+"/",id+"0",false,true);
const store={
async put(name,value){await ready;if(!db){memory[name].set(value.id||value.key,structuredClone(value));return}await ask(name,"readwrite",s=>s.put(value))},
async drives(){await ready;return(db?await ask("drives","readonly",s=>s.getAll()):[...memory.drives.values()]).sort((a,b)=>b.start-a.start)},
async rows(id){await ready;const parts=db?await ask("rows","readonly",s=>s.getAll(range(id))):[...memory.rows.values()].filter(r=>r.key.startsWith(id+"/"));return parts.flatMap(p=>p.rows)},
async remove(id){await ready;if(!db){memory.drives.delete(id);for(const k of memory.rows.keys())if(k.startsWith(id+"/"))memory.rows.delete(k);return}
await ask("rows","readwrite",s=>s.delete(range(id)));await ask("drives","readwrite",s=>s.delete(id))}
};

// --- Tallennin ---
let auto=true,rec=null,muted=false,engineAt=0,lastAt=0,failed=false,changed=()=>{};
try{auto=localStorage.getItem("civic-auto-record")!=="0"}catch(e){}
function start(){
const now=Date.now();
rec={meta:{id:String(now),start:now,demo:App.state.demo,s:0,km:0,l:0,max:0},part:[],n:0,rows:0};
engineAt=now;lastAt=0;failed=false;changed();
}
async function flush(r=rec){
if(!r||!r.rows)return;
try{await store.put("rows",{key:rowKey(r.meta.id,r.n),rows:r.part.slice()});await store.put("drives",{...r.meta})}
catch(e){failed=true}
}
async function finish(){
const r=rec;rec=null;
if(!r)return;
if(r.rows<5)await store.remove(r.meta.id).catch(()=>{});else await flush(r);
changed();
}
function sample(){
const s=App.state,v=s.values,now=Date.now(),on=s.status==="running";
if(!on||v.rpm===0)muted=false;  // käsin lopetettu tallennus ei ala itsestään ennen seuraavaa käynnistystä
if(rec&&on&&rec.meta.demo!==s.demo||rec&&rec.meta.demo&&!on)finish();
if(!rec&&auto&&!muted&&on&&!s.demo&&v.rpm>400)start();
if(!rec)return;
if(v.rpm>0)engineAt=now;
if(now-engineAt>END_AFTER*1000){finish();return}
if(!on||!Object.keys(v).length)return;
const m=rec.meta,dt=lastAt?Math.min(5,(now-lastAt)/1000):0;  // tauko sivun ollessa piilossa ei kasvata matkaa
lastAt=now;
m.s+=dt;m.km+=(v.speed||0)*dt/3600;m.l+=(v.lph||0)*dt/3600;m.max=Math.max(m.max,v.speed||0);
if(rec.part.length>=CHUNK){rec.part=[];rec.n++}
rec.part.push([Math.round((now-m.start)/1000),...METRICS.map(x=>v[x[0]]==null?null:Math.round(v[x[0]]*100)/100)]);
rec.rows++;
if(rec.rows%SAVE_EVERY===0||rec.part.length===CHUNK)flush();
}
document.addEventListener("visibilitychange",()=>{if(document.hidden)flush()});
addEventListener("pagehide",()=>{flush()});

// Suomalainen Excel ja Numbers avaavat puolipisteet ja desimaalipilkut suoraan.
const plain=t=>t.replace(/\u00ad/g,"");
function csv(meta,rows){
const head=["Aika","Sekunnit",...METRICS.map(m=>plain(m[1])+" ("+m[2]+")")];
const time=sec=>{const d=new Date(meta.start+sec*1000),p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+" "+p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds())};
return[head.join(";"),...rows.map(r=>[time(r[0]),...r.map(v=>v==null?"":String(v).replace(".",","))].join(";"))].join("\r\n");
}
window.Drives={store,csv,start,finish};

addEventListener("DOMContentLoaded",()=>{
const make=(tag,text,parent,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;if(parent)parent.append(e);return e};
const num=(v,d)=>v.toLocaleString("fi-FI",{minimumFractionDigits:d,maximumFractionDigits:d});
const length=s=>{const m=Math.floor(s/60);return m<1?Math.round(s)+" s":m<60?m+" min":Math.floor(m/60)+" h "+m%60+" min"};
const day=t=>new Date(t).toLocaleString("fi-FI",{weekday:"short",day:"numeric",month:"numeric",year:"numeric",hour:"2-digit",minute:"2-digit"});
const average=m=>m.km>=.3?num(m.l/m.km*100,1)+" l/100 km":"–";
const view=document.getElementById("trip");
make("h2","Ajot",view);
const status=make("p","",view),row=make("div","",view,"row"),toggle=make("button","",row),autoButton=make("button","",row);
toggle.id="xRecord";autoButton.id="xAuto";
const list=make("ul","",view);list.id="xDrives";list.style.marginTop="12px";
toggle.onclick=()=>{if(rec){muted=true;finish()}else{start();sample()}};
autoButton.onclick=()=>{auto=!auto;try{localStorage.setItem("civic-auto-record",auto?"1":"0")}catch(e){}labels()};
function labels(){
toggle.textContent=rec?"Lopeta tallennus":"Tallenna ajo";toggle.className=rec?"main":"";
autoButton.textContent="Automaattinen: "+(auto?"päällä":"pois");autoButton.setAttribute("aria-pressed",auto);
status.textContent=failed?"Tallennus ei onnistu. Puhelimen muisti voi olla täynnä.":rec?"Tallennetaan: "+length(rec.meta.s)+", "+num(rec.meta.km,1)+" km.":auto?"Tallennus alkaa itsestään, kun moottori käy. Ajot pysyvät tässä puhelimessa.":"Ajot pysyvät tässä puhelimessa.";
}
async function refresh(){
labels();
let all=[];try{all=await store.drives()}catch(e){failed=true;labels()}
list.replaceChildren(...all.filter(m=>!rec||m.id!==rec.meta.id).map(m=>{
const li=make("li",""),b=make("button","",li,"drive");
make("span",day(m.start)+(m.demo?" · demo":""),b);make("small",num(m.km,1)+" km · "+length(m.s)+" · "+average(m),b);
b.onclick=()=>openDrive(m);return li;
}));
}
changed=refresh;

// --- Yhden ajon ikkuna ---
const dialog=make("dialog","",document.body);dialog.id="xDrive";
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
async function openDrive(m){
let rows=[];try{rows=await store.rows(m.id)}catch(e){}
dialog.replaceChildren();
make("h2",day(m.start),dialog);
const facts=make("div","",dialog,"facts");
for(const[name,value]of[["Pituus",num(m.km,1)+" km"],["Aika",length(m.s)],["Huippu",num(m.max,0)+" km/h"],["Kulutus",average(m)]]){const c=make("div","",facts);make("small",name,c);make("b",value,c)}
let picker=null;
const have=METRICS.map((x,i)=>[x,i+1]).filter(([,i])=>rows.some(r=>r[i]!=null));
if(have.length){
const caption=make("p","",dialog),chart=make("div","",dialog,"chart"),choices=make("div","","","pick two");picker=choices;
const draw=([metric,i],button)=>{
for(const b of choices.children)b.setAttribute("aria-pressed",b===button);
const points=rows.filter(r=>r[i]!=null),values=points.map(r=>r[i]),low=values.reduce((a,b)=>Math.min(a,b)),high=values.reduce((a,b)=>Math.max(a,b)),end=rows[rows.length-1][0]||1,span=high-low||1,step=Math.ceil(points.length/400);
caption.textContent=plain(metric[1])+": "+num(low,metric[3])+" … "+num(high,metric[3])+" "+metric[2];
chart.innerHTML='<svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img"><polyline/></svg>';
chart.firstChild.setAttribute("aria-label",caption.textContent);
chart.querySelector("polyline").setAttribute("points",points.filter((_,n)=>n%step===0).map(r=>(r[0]/end*100).toFixed(2)+","+(38-(r[i]-low)/span*36).toFixed(2)).join(" "));
};
for(const h of have){const b=make("button",h[0][1],choices);b.onclick=()=>draw(h,b)}
draw(have[0],choices.firstChild);
}
make("h3","Vie taulukkona (CSV)",dialog);
const text=csv(m,rows),d=new Date(m.start),p=n=>String(n).padStart(2,"0"),name="ajo-"+d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"-"+p(d.getHours())+p(d.getMinutes())+".csv";
const tools=make("div","",dialog,"row"),share=make("button","Jaa tai tallenna",tools,"main"),copy=make("button","Kopioi",tools),note=make("p","",dialog);
note.setAttribute("role","status");
share.onclick=async()=>{
const file=new File(["\ufeff"+text],name,{type:"text/csv"});
try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file]});return}}catch(e){if(e.name==="AbortError")return}
const a=make("a","",document.body);a.href=URL.createObjectURL(file);a.download=name;a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
note.textContent="Jos tiedosto ei lataudu, käytä Kopioi-nappia.";
};
copy.onclick=async()=>{
try{await navigator.clipboard.writeText(text);note.textContent="Kopioitu. Liitä teksti taulukkoon tai viestiin."}
catch(e){const box=make("textarea","");box.readOnly=true;box.value=text;note.replaceChildren("Valitse ja kopioi teksti itse.",box);box.focus();box.select()}
};
if(picker){make("h3","Käyrän mittaus",dialog);dialog.append(picker)}
const gone=make("button","Poista ajo",dialog,"danger");let sure=false;
gone.onclick=async()=>{if(!sure){sure=true;gone.textContent="Paina uudelleen, niin ajo poistetaan";return}await store.remove(m.id).catch(()=>{});dialog.close();refresh()};
const close=make("button","Sulje",dialog);close.id="xDriveClose";close.onclick=()=>dialog.close();
dialog.showModal();dialog.scrollTop=0;
}
refresh();
setInterval(()=>{sample();labels()},1000);
});
}
