// Istunto: valinta, yhteys, uudelleenyritykset ja tila, jonka näkymä piirtää.
"use strict";
{
const {Elm,Car,SimLink,sleep}=OBD;
const state={status:Ble.supported()?"idle":"unsupported",demo:false,adapter:"",values:{},found:[],dtcStatus:"none",dtcs:[],report:null,error:""};
const home=state.status,lines=[];
let session=null,wantDtcs=false;
const log=text=>{lines.push(new Date().toLocaleTimeString("fi-FI")+" "+text);if(lines.length>400)lines.splice(100,1)};  // alku säilyy, koska vika näkyy usein siinä

// Näyttö pysyy päällä, kun mittaristo on käytössä (jos selain tukee sitä).
let screen=null;
const dim=on=>{try{navigator.bluetooth.setScreenDimEnabled(on)}catch(e){}};  // vain Bluefyssä
async function keepAwake(){
if(!session||document.hidden)return;
dim(false);
if(screen&&!screen.released||!navigator.wakeLock)return;
try{screen=await navigator.wakeLock.request("screen")}catch(e){}
}
document.addEventListener("visibilitychange",keepAwake);

function clear(status){
state.status=status;state.values={};
if(state.dtcStatus==="reading")state.dtcStatus="failed";
}
function stop(error=""){
const old=session;session=null;
if(old&&old.link)old.link.close();else if(old&&old.device)try{old.device.gatt.disconnect()}catch(e){}
dim(true);
if(screen){screen.release().catch(()=>{});screen=null}
clear(home);
Object.assign(state,{demo:false,dtcStatus:"none",dtcs:[],report:null,error});
}
// Lukee autoa, kunnes yhteys katkeaa tai käyttäjä lopettaa.
async function read(mine){
const car=new Car(new Elm(mine.link,log)),live=()=>session===mine;
while(live()){
let result=await car.begin();
if(result==="ok"&&live()){state.status="running";mine.seen=true}
while(result==="ok"&&live()){
if(wantDtcs){
wantDtcs=false;
const report=await car.readReport();
if(!live())return;
state.report=report;state.dtcs=report?report.stored:[];state.dtcStatus=report?"done":"failed";
}
result=await car.poll();
if(!live())return;
state.values=car.values();
}
if(!live()||result==="lost")return;
clear("silent");
await sleep(3000);
}
}
async function run(mine,open){
session=mine;keepAwake();
for(let tries=0;session===mine;){
try{
mine.link=null;
const link=await open();
if(session!==mine){link.close();return}
mine.link=link;
await read(mine);
if(state.status==="running"||state.status==="silent")tries=0;
if(mine.link)mine.link.close();
}catch(e){
log("Virhe: "+(e&&e.message||e));
if(session===mine&&e&&e.wrongDevice){stop("Valittu laite ei vastaa kuten OBD2-adapteri. Valitse toinen laite.");return}
}
if(session!==mine)return;
clear(mine.seen?"lost":"connecting");
await sleep(Math.min(8000,1000*2**tries++));
}
}
window.App={
state,log:()=>lines.join("\n"),stop:()=>stop(),
async connect(all){
state.error="";
let device;
try{device=await Ble.choose(all)}
catch(e){
log("Valinta: "+(e&&e.name)+" "+(e&&e.message));
// Peruutus ja "ei löytynyt" näyttävät samalta, joten ohje sopii molempiin.
state.error="Adapteria ei valittu. Jos sitä ei näkynyt, tarkista virta ja Bluetooth tai näytä kaikki laitteet.";
return;
}
state.adapter=device.name||"adapteri";clear("connecting");
run({device},()=>Ble.connect(device,log));
},
demo(){
state.demo=true;state.error="";clear("connecting");
run({},async()=>new SimLink());
},
readFaults(){if(state.status==="running"){state.dtcStatus="reading";wantDtcs=true}}
};
}
