// BLE-yhteys ELM327-adapteriin selaimen Web Bluetooth -rajapinnalla (iPhonessa Bluefy-selain).
"use strict";
{
const full=id=>"0000"+id+"-0000-1000-8000-00805f9b34fb";
// [palvelu, vastaukset, komennot]. Kaksi ensimmäistä ovat Vgate iCar Pro BLE 4.0:n.
const PROFILES=[
["e7810a71-73ae-499d-8c15-faa9aef0c3f2","bef8d6c9-9c21-4c9e-b632-bd58c1009f9f","bef8d6c9-9c21-4c9e-b632-bd58c1009f9f"],
[full("18f0"),full("2af0"),full("2af1")],
[full("fff0"),full("fff1"),full("fff2")],
[full("ffe0"),full("ffe1"),full("ffe1")],
["6e400001-b5a3-f393-e0a9-e50e24dcca9e","6e400003-b5a3-f393-e0a9-e50e24dcca9e","6e400002-b5a3-f393-e0a9-e50e24dcca9e"]];
const NAMES=["IOS-V","Ios-V","ios-v","V-LINK","vLinker","Vgate","iCar","OBD","ELM","VEEPEAK","Viecar"];
const limit=(promise,ms,what)=>{let timer;return Promise.race([promise,new Promise((_,no)=>{timer=setTimeout(()=>no(new Error(what+" kesti liian kauan")),ms)})]).finally(()=>clearTimeout(timer))};

class BleLink{
constructor(device,rx,tx){
this.device=device;this.tx=tx;this.rx=rx;this.open=true;
const decoder=new TextDecoder();
this.receive=e=>{if(this.onData)this.onData(decoder.decode(e.target.value))};
this.lost=()=>{this.open=false;if(this.onClose)this.onClose()};
rx.addEventListener("characteristicvaluechanged",this.receive);
device.addEventListener("gattserverdisconnected",this.lost);
}
get connected(){return this.open&&this.device.gatt.connected}
async write(text){
const bytes=new TextEncoder().encode(text),c=this.tx,p=c.properties||{};
for(let i=0;i<bytes.length;i+=20){  // BLE:n peruspaketti on 20 tavua
const part=bytes.slice(i,i+20);
if(p.writeWithoutResponse&&c.writeValueWithoutResponse)await c.writeValueWithoutResponse(part);
else if(p.write&&c.writeValueWithResponse)await c.writeValueWithResponse(part);
else await c.writeValue(part);
}
}
detach(){
this.open=false;
this.rx.removeEventListener("characteristicvaluechanged",this.receive);
this.device.removeEventListener("gattserverdisconnected",this.lost);
}
close(){this.detach();try{this.device.gatt.disconnect()}catch(e){}}
}

window.Ble={
supported:()=>!!(navigator.bluetooth&&navigator.bluetooth.requestDevice),
// Pitää kutsua suoraan napin painalluksesta.
choose(all){
const optionalServices=PROFILES.map(p=>p[0]);
return navigator.bluetooth.requestDevice(all?{acceptAllDevices:true,optionalServices}:{filters:NAMES.map(namePrefix=>({namePrefix})),optionalServices});
},
// Kokeilee tunnetut palvelut yksitellen ja valitsee sen, josta adapteri vastaa.
async connect(device,log){
const server=await limit(device.gatt.connect(),15000,"Yhdistäminen");
log("Yhdistetty laitteeseen "+(device.name||"nimetön"));
for(const [service,rxId,txId] of PROFILES){
let link;
try{
const s=await limit(server.getPrimaryService(service),8000,"Palvelun haku");
const rx=await limit(s.getCharacteristic(rxId),5000,"Ominaisuuden haku"),tx=rxId===txId?rx:await limit(s.getCharacteristic(txId),5000,"Ominaisuuden haku");
link=new BleLink(device,rx,tx);
await limit(rx.startNotifications(),5000,"Ilmoitusten tilaus");
log("Kokeillaan palvelua "+service.slice(0,8));
const elm=new OBD.Elm(link,log);
// Ensimmäinen komento voi mennä ohi, jos adapteri on juuri herännyt.
for(let i=0;i<2;i++){const r=await elm.command("ATI",2500);if(r.result==="ok"||r.result==="unknown")return link}
}catch(e){log("Palvelu "+service.slice(0,8)+": "+(e&&e.message||e))}
if(link)link.detach();
if(!device.gatt.connected)throw new Error("Adapteri katkaisi yhteyden");
}
try{device.gatt.disconnect()}catch(e){}
const error=new Error("Laite ei vastaa ELM327-komentoihin");error.wrongDevice=true;throw error;
}};
}
