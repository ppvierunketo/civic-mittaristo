// ELM327-komennot, auton vastausten tulkinta ja mittausten kierrätys.
// Ei riipu selaimesta: samaa koodia ajavat sovellus, demo ja testit.
"use strict";
(root=>{
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clock=()=>performance.now();

// Sovellus vain lukee autoa. Muut komennot (esim. 04, koodien poisto) estetään tässä.
const ALLOWED=/^(AT(Z|I|RV|E0|L0|S0|H0|AT1|SP[0-9A-C])|01[0-9A-F]{2,3}|02[0-9A-F]{2}00|03|07|0A)$/;

// link: {connected, write(teksti) -> Promise, onData(teksti)}
class Elm{
constructor(link,log=()=>{}){
this.link=link;this.log=log;this.buffer="";this.wake=null;this.late=false;
link.onData=text=>{this.buffer+=text.replace(/\0/g,"").toUpperCase();if(this.wake)this.wake()};
link.onClose=()=>{if(this.wake)this.wake()};
}
async until(done,ms){
const end=clock()+ms;
while(!done()){
const left=end-clock();
if(left<=0)return false;
await new Promise(r=>{const timer=setTimeout(r,left);this.wake=()=>{clearTimeout(timer);r()}});
this.wake=null;
}
return true;
}
// Tulos: ok, nodata, bus, unknown, timeout tai lost
async command(text,ms=3000){
if(!ALLOWED.test(text))throw new Error("Estetty komento "+text);
const link=this.link,finish=(result,reply="")=>{this.log(text+" -> "+(reply.replace(/[\r\n]+/g," | ").trim()||"")+(result==="ok"?"":" ["+result+"]"));return{result,reply}};
if(!link.connected)return finish("lost");
// Aikakatkaisun jälkeen odotetaan hetki, ettei myöhästynyt vastaus sekoitu seuraavaan.
if(this.late)await this.until(()=>this.buffer.includes(">")||!link.connected,1000);
this.late=false;this.buffer="";
try{
await Promise.race([link.write(text+"\r"),sleep(ms).then(()=>{throw new Error("kirjoitus kesti liian kauan")})]);
}catch(e){return finish(link.connected?"timeout":"lost",String(e&&e.message||e))}
const got=await this.until(()=>this.buffer.includes(">")||!link.connected,ms);
if(!this.buffer.includes(">")){if(got)return finish("lost");this.late=true;return finish("timeout",this.buffer)}
const reply=this.buffer.slice(0,this.buffer.indexOf(">"));
return finish(/NO DATA/.test(reply)?"nodata":/UNABLE TO CONNECT|ERROR|STOPPED|BUS BUSY|BUFFER FULL/.test(reply)?"bus":reply.includes("?")?"unknown":"ok",reply);
}
}

const bytesOf=hex=>/^([0-9A-F]{2})+$/.test(hex)?hex.match(/../g).map(h=>parseInt(h,16)):null;
function parseMessages(reply,service){
const out=[];let multi=null;
const finish=()=>{if(multi&&multi.data.length>=multi.size)out.push(multi.data.slice(0,multi.size));multi=null};  // vajaata ei käytetä
for(const raw of reply.replace(/SEARCHING/g,"\r").split(/[\r\n]/)){
const line=raw.replace(/[ .]/g,"");
if(/^[0-9A-F]{3}$/.test(line)){finish();multi={size:parseInt(line,16),data:[]}}  // pituus aloittaa usean kehyksen viestin
else if(line[1]===":"){const b=bytesOf(line.slice(2));if(b&&multi)multi.data.push(...b)}
else{const b=bytesOf(line);if(b)out.push(b)}
}
finish();
return out.filter(m=>m[0]===service+0x40);
}
const hex2=n=>n.toString(16).toUpperCase().padStart(2,"0");
const dtc=(a,b)=>"PCBU"[a>>6]+(a>>4&3)+(a&15).toString(16).toUpperCase()+hex2(b);
// Palvelu 01, PID 01: vikavalo ja päästötestit (bensiinimoottori). Testi on [nimi, valmis].
function parseStatus(messages){
const all=messages.filter(m=>m[1]===1&&m.length>=6);
if(!all.length)return null;
const tests=new Map(),note=(name,has,open)=>{if(has)tests.set(name,tests.get(name)!==false&&!open)};
for(const[,,,b,c,d]of all){
["Sytytyskatkot","Polttoainejärjestelmä","Muut osat"].forEach((n,i)=>note(n,b>>i&1,b>>i+4&1));
if(!(b&8))["Katalysaattori","Katalysaattorin lämmitys","Polttoainehöyryt","Toisioilma","Hiukkassuodatin","Happitunnistimet","Happitunnistinten lämmitys","EGR tai venttiilien ajoitus"].forEach((n,i)=>note(n,c>>i&1,d>>i&1));
}
return{lamp:all.some(m=>m[2]&128),tests:[...tests]};
}
function parseDtcs(messages){
const codes=new Set();
for(const m of messages){
// CAN-autoissa palvelutunnusta seuraa koodien määrä, vanhemmissa koodit alkavat heti.
for(let i=(m.length-1)%2?2:1;i+1<m.length;i+=2){
if(!m[i]&&!m[i+1])continue;
codes.add(dtc(m[i],m[i+1]));
}
}
return[...codes];
}

// SAE J1979, palvelu 01: [PID, tavuja, kerroin, siirto, avain]
const PIDS=[[0x0C,2,.25,0,"rpm"],[0x0D,1,1,0,"speed"],[0x11,1,100/255,0,"throttle"],[0x10,2,.01,0,"maf"],[0x0B,1,1,0,"map"],[0x04,1,100/255,0,"load"],
[0x05,1,1,-40,"coolant"],[0x0F,1,1,-40,"intake"],[0x0E,1,.5,-64,"timing"],[0x06,1,100/128,-100,"stft"],[0x07,1,100/128,-100,"ltft"],[0x2F,1,100/255,0,"fuel"],
[0x42,2,.001,0,"volt"],[0x46,1,1,-40,"ambient"],[0x5C,1,1,-40,"oil"]].map(([pid,bytes,scale,offset,key])=>({pid,bytes,scale,offset,key}));
const decode=(p,bytes)=>bytes.slice(0,p.bytes).reduce((a,b)=>a*256+b,0)*p.scale+p.offset;
const ENGINE_LITERS=1.8,QUICK=["rpm","speed","throttle","maf","lph","l100"];

class Car{
constructor(elm){this.elm=elm;this.reset()}
reset(){this.data={};this.supported=new Set();this.suffix="";this.turn=0;this.failures=0;this.ring={mid:0,slow:0}}
set(key,value){this.data[key]={value,at:clock()}}
// Vanhentunutta lukemaa ei näytetä tuoreena. Hitaasti muuttuvat luetaan harvemmin, joten ne saavat olla vanhempia.
get(key){const d=this.data[key];return d&&clock()-d.at<=(QUICK.includes(key)?8000:30000)?d.value:null}
values(){const out={};for(const key in this.data){const v=this.get(key);if(v!=null)out[key]=v}return out}

async startProtocol(p){
if((await this.elm.command("ATSP"+p,2000)).result==="lost")return false;
// Ensimmäinen kysely käynnistää väylän ja voi kestää automaattihaussa yli 10 s.
const r=await this.elm.command("0100",20000);
return r.result==="ok"&&parseMessages(r.reply,1).length>0;
}
// ok, silent (auto ei vastaa) tai lost
async begin(){
this.reset();
const elm=this.elm;
await elm.command("ATZ",4000);
// Kaiku, rivinvaihdot, välilyönnit ja otsikot pois: vastaukset lyhenevät ja nopeutuvat.
for(const c of["ATE0","ATL0","ATS0","ATH0","ATAT1"]){const{result}=await elm.command(c,2000);if(result==="lost"||result==="timeout")return"lost"}
await elm.command("ATRV",2000);
if(!await this.startProtocol("6")&&!await this.startProtocol("0"))return(await elm.command("ATI",2000)).result==="ok"?"silent":"lost";
for(let base=0;base<0x80;base+=0x20){
if(base&&!this.supported.has(base))break;
const r=await elm.command("01"+base.toString(16).toUpperCase().padStart(2,"0"),5000);
if(r.result!=="ok")break;
// Useampi ohjainlaite voi vastata, joten tuetut mittaukset yhdistetään.
for(const m of parseMessages(r.reply,1)){
if(m.length<6||m[1]!==base)continue;
for(let bit=0;bit<32;bit++)if(m[2+(bit>>3)]&0x80>>bit%8)this.supported.add(base+bit+1);
}
}
// "010C1" lopettaa odotuksen ensimmäiseen vastaukseen. Osa kopioadaptereista ei tue tätä.
const r=await elm.command("01001",5000);
this.suffix=r.result==="ok"&&parseMessages(r.reply,1).length?"1":"";
const has=key=>this.supported.has(PIDS.find(p=>p.key===key).pid);
const keys=PIDS.map(p=>p.key).filter(has),mid=["throttle",has("maf")?"maf":"map"].filter(has);
this.plan={top:["rpm","speed"].filter(has),mid,slow:keys.filter(k=>!["rpm","speed",...mid].includes(k))};
if(!has("volt"))this.plan.slow.push("adapterVolt");  // adapterin oma mittaus, jos auto ei kerro jännitettä
return"ok";
}
// Kierros: kierrokset, nopeus, muu. Muissa vuorottelevat nopeat ja hitaat mittaukset.
next(){
const t=this.turn++,{top,mid,slow}=this.plan;
if(t%3<2&&top.length)return top[t%3%top.length];
const name=mid.length&&(t/3|0)%2?"mid":"slow",list=this.plan[name];
return list[this.ring[name]++%list.length];
}
async poll(){
const key=this.next();
if(!key)return this.supported.size?"ok":"silent";
if(key==="adapterVolt"){
const r=await this.elm.command("ATRV",2000),v=parseFloat(r.reply);
if(r.result==="ok"&&v>5&&v<20)this.set("volt",v);
return r.result==="lost"?"lost":"ok";  // ei todista, että auto vastaa, joten ei nollaa virhelaskuria
}
const p=PIDS.find(x=>x.key===key),r=await this.elm.command("01"+p.pid.toString(16).toUpperCase().padStart(2,"0")+this.suffix,3000);
if(r.result==="lost")return"lost";
const m=r.result==="ok"&&parseMessages(r.reply,1).find(x=>x.length>=2+p.bytes&&x[1]===p.pid);
if(m){
this.failures=0;
this.set(key,decode(p,m.slice(2)));
this.updateFuel();
return"ok";
}
return++this.failures<6?"ok":r.result==="timeout"?"lost":"silent";
}
updateFuel(){
const rpm=this.get("rpm"),map=this.get("map"),intake=this.get("intake"),speed=this.get("speed");
let air=this.get("maf");  // imuilma g/s
if(rpm==null)return;
// Arvio imusarjan paineesta, täytösaste 0,85: m = p * V * n / (2 * R * T)
if(air==null&&map!=null&&intake!=null)air=map*ENGINE_LITERS*.85*rpm/120*28.97/(8.314*(intake+273.15));
if(air==null)return;
const lph=rpm>0?air*3600/(14.7*745):0;  // bensiini: seossuhde 14,7 ja tiheys noin 745 g/l
this.set("lph",lph);
if(speed>=5)this.set("l100",lph/speed*100);else delete this.data.l100;
}
// Koodit tai null, jos luku ei onnistunut. Palvelut: 03 tallennetut, 07 odottavat, 0A pysyvät.
async readDtcs(service="03"){
const r=await this.elm.command(service,8000),m=parseMessages(r.reply,parseInt(service,16));
return r.result==="ok"&&m.length?parseDtcs(m):null;
}
// Kaikki vikatiedot. Pelkkää lukemista: mitään ei poisteta eikä nollata.
async readReport(){
const stored=await this.readDtcs();
if(!stored)return null;
const pending=await this.readDtcs("07"),permanent=await this.readDtcs("0A");
const s=await this.elm.command("0101",5000);
return{stored,pending,permanent,status:s.result==="ok"?parseStatus(parseMessages(s.reply,1)):null,freeze:stored.length?await this.readFreeze():null};
}
// Auton tila hetkellä, jolloin vika tallentui.
async readFreeze(){
const ask=async pid=>{const r=await this.elm.command("02"+hex2(pid)+"00",4000);return r.result==="ok"&&parseMessages(r.reply,2).find(m=>m[1]===pid&&m.length>3)};
const first=await ask(2);
if(!first||first.length<5||!first[3]&&!first[4])return null;
const values={};
for(const key of["rpm","speed","coolant","load","throttle","stft","ltft","intake"]){
const p=PIDS.find(x=>x.key===key),m=await ask(p.pid);
if(m&&m.length>=3+p.bytes)values[key]=decode(p,m.slice(3));
}
return{code:dtc(first[3],first[4]),values};
}
}

// Simuloitu auto: vastaa samoilla teksteillä kuin oikea adapteri.
class SimLink{
constructor(delay=25){this.connected=true;this.delay=delay;this.start=clock()}
close(){this.connected=false;if(this.onClose)this.onClose()}
async write(text){
const reply=this.respond(text.trim())+"\r\r>";
setTimeout(()=>{if(this.connected)this.onData(reply)},this.delay);
}
respond(c){
if(c==="ATZ"||c==="ATI")return"ELM327 v1.5";
if(c==="ATRV")return"14.1V";
if(c.startsWith("AT"))return"OK";
if(c==="03")return"430201330420";  // P0133 ja P0420
if(c==="07")return"47010171";  // P0171 odottaa vahvistusta
if(c==="0A")return"4A00";
if(c.startsWith("02"))return{"020200":"4202000133","020C00":"420C001F40","020D00":"420D0050","020500":"42050081","020400":"42040066"}[c]||"NO DATA";
const pid=parseInt(c.slice(2,4),16);
// 40 sekunnin ajo: paikallaan, kiihdytys, tasainen ajo, jarrutus. Ensimmäinen kierros rauhallisesti kylmällä moottorilla.
const s=(clock()-this.start)/1000,t=s%40,brisk=s>=40,up=t>=3&&t<14,cruise=t>=14&&t<27;
const speed=t<3?0:up?102*Math.sin((t-3)/11*1.571):cruise?102:t<35?102*(35-t)/8:0;
const shifts=up&&brisk?[46,86,120,150]:[22,42,62,88],gear=shifts.findIndex(v=>speed<v);
const rpm=Math.max(750+15*Math.sin(t*5),speed*[130,72,49,37,29][gear<0?4:gear]),throttle=up?(brisk?70:40):cruise?22:13;
const hex=(v,bytes=1)=>"41"+c.slice(2,4)+Math.max(0,Math.round(v)).toString(16).toUpperCase().padStart(bytes*2,"0");
switch(pid){
case 0x00:return"41009E3F8001";case 0x01:return"410182076504";case 0x20:return"412000020001";case 0x40:return"414044000000";
case 0x04:return hex(throttle*1.3*2.55);case 0x05:return hex(40+Math.min(89,48+s*.8));case 0x06:return hex(129+Math.sin(t*2));case 0x07:return hex(131);
case 0x0B:return hex(25+throttle);case 0x0C:return hex(rpm*4,2);case 0x0D:return hex(speed);case 0x0E:return hex((18+4*Math.sin(t)+64)*2);case 0x0F:return hex(61);
case 0x10:return hex(rpm/1000*(up?(brisk?17:13):cruise?4.6:2.6)*100,2);case 0x11:return hex(throttle*2.55);
case 0x2F:return hex(62*2.55);case 0x42:return hex(14100+100*Math.sin(t),2);case 0x46:return hex(44);
}
return"NO DATA";
}
}
root.OBD={Elm,Car,SimLink,parseMessages,parseDtcs,parseStatus,sleep};
})(typeof window==="undefined"?globalThis:window);
