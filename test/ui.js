// Selaintesti: node test/ui.js sovellus.html [kuvakansio]. Bluetooth korvataan simuloidulla adapterilla.
const {chromium}=require(process.env.PLAYWRIGHT||"playwright"),assert=require("assert"),path=require("path");
const url="file://"+path.resolve(process.argv[2]),shots=process.argv[3];
const fake=()=>{
const T=window.__t={cancel:false,dead:[],chosen:[],connects:0,car:true};
class C extends EventTarget{constructor(d,props){super();this.d=d;this.properties=props}
async startNotifications(){return this}
async writeValueWithResponse(b){return this.put(b)}
async writeValueWithoutResponse(b){return this.put(b)}
async put(b){if(!this.d.gatt.connected)throw new Error("GATT Server is disconnected");if(this.mute)return;
const text=new TextDecoder().decode(b).trim();T.sim=T.sim||new OBD.SimLink(0);
let r=!T.car&&!text.startsWith("AT")?"UNABLE TO CONNECT":T.sim.respond(text);r+="\r\r>";
setTimeout(()=>{for(let i=0;i<r.length;i+=20){this.rx.value=new DataView(new TextEncoder().encode(r.slice(i,i+20)).buffer);this.rx.dispatchEvent(new Event("characteristicvaluechanged"))}},15)}}
const device=new EventTarget();device.name="IOS-Vlink";T.device=device;
device.gatt={connected:false,async connect(){T.connects++;this.connected=true;return{async getPrimaryService(id){
if(T.dead.includes(id.slice(0,8)))throw new DOMException("No Services","NotFoundError");
if(id.startsWith("e7810a71")){const c=new C(device,{write:true,writeWithoutResponse:true,notify:true});c.rx=c;c.mute=T.muteFirst;return{getCharacteristic:async()=>c}}
if(id.startsWith("000018f0")){const rx=new C(device,{notify:true}),tx=new C(device,{write:true});tx.rx=rx;return{getCharacteristic:async u=>u.startsWith("00002af0")?rx:tx}}
throw new DOMException("No Services","NotFoundError")}}},
disconnect(){if(this.connected){this.connected=false;device.dispatchEvent(new Event("gattserverdisconnected"))}}};
Object.defineProperty(navigator,"bluetooth",{configurable:true,value:{async requestDevice(o){T.chosen.push(o);if(!navigator.userActivation.isActive)throw new Error("ei painallusta");if(T.cancel)throw new DOMException("cancelled","NotFoundError");return device}}});
};
(async()=>{
const b=await chromium.launch(),size={width:390,height:844},errors=[];
const open=async(mock,setup)=>{const c=await b.newContext({viewport:size,hasTouch:true,isMobile:true,deviceScaleFactor:2});const p=await c.newPage();p.setDefaultTimeout(10000);p.on("pageerror",e=>errors.push(e.message));if(mock)await p.addInitScript(fake);if(setup)await p.addInitScript(setup);await p.goto(url);return p};
const shot=(p,n)=>shots&&p.screenshot({path:shots+"/"+n+".png"});
const status=(p,s,ms=9000)=>p.waitForFunction(s=>App.state.status===s,s,{timeout:ms});
const tasks={
async demo(){  // ei Bluetoothia: ohje ja demo
const p=await open(false);await p.evaluate(()=>0);
assert.equal(await p.evaluate(()=>App.state.status),"unsupported");await p.waitForTimeout(400);
assert(await p.isVisible("#xBluefy"));await shot(p,"1-ei-bluetoothia");
await p.click("#demo");await status(p,"running");await p.waitForTimeout(6000);await shot(p,"2-demo");
await p.setViewportSize({width:844,height:390});await p.waitForTimeout(500);await shot(p,"3-demo-vaaka");
await p.setViewportSize(size);await p.click("#tabs >> text=Viat");await p.click("#read");await p.waitForSelector("text=P0420");await shot(p,"4-viat");
await p.click("#stop");await p.waitForTimeout(400);assert.equal(await p.evaluate(()=>App.state.status),"unsupported");
},
async normal(){  // valinta, yhteys, katkeaminen, paluu, katkaisu
const p=await open(true);await p.waitForTimeout(400);await shot(p,"5-alku");
await p.evaluate(()=>{__t.cancel=true});await p.click("#search");await p.waitForSelector("#xError:visible");await shot(p,"6-peruttu");
await p.evaluate(()=>{__t.cancel=false});await p.click("#search");await status(p,"running");
await p.waitForFunction(()=>App.state.values.rpm>0&&App.state.values.coolant>0);
assert(await p.evaluate(()=>__t.chosen[1].optionalServices.length===5&&__t.chosen[1].filters[0].namePrefix==="IOS-V"));
await p.evaluate(()=>__t.device.gatt.disconnect());await status(p,"lost");await shot(p,"7-katkesi");await status(p,"running");
assert.equal(await p.evaluate(()=>__t.connects),2);
await p.click("#tabs >> text=Viat");await p.click("#xOpen2");assert((await p.inputValue("#xText")).includes("0100 ->"));await shot(p,"8-loki");await p.click("#xClose");
await p.click("#xCut");await status(p,"idle");await p.waitForTimeout(1500);assert.equal(await p.evaluate(()=>App.state.status+__t.device.gatt.connected),"idlefalse");
},
async second(){  // ensimmäinen palvelu ei vastaa: siirrytään 18F0:aan; virta pois ja päälle
const p=await open(true,()=>{__t.muteFirst=true;__t.car=false});
await p.click("#search");await status(p,"silent",12000);await p.waitForTimeout(300);await shot(p,"9-auto-ei-vastaa");
await p.evaluate(()=>{__t.car=true});await status(p,"running");
},
async wrong(){  // väärä laite
const p=await open(true,()=>{__t.dead=["e7810a71","000018f0"]});
await p.waitForSelector("#xAll:visible");await p.click("#xAll");await p.waitForFunction(()=>App.state.error.includes("toinen laite"));
assert(await p.evaluate(()=>__t.chosen[0].acceptAllDevices));assert.equal(await p.evaluate(()=>App.state.status),"idle");
}};
const names=Object.keys(tasks),results=await Promise.allSettled(names.map(n=>tasks[n]()));
results.forEach((r,i)=>console.log(names[i],r.status==="fulfilled"?"ok":"VIRHE "+(r.reason.stack||r.reason).split("\n").slice(0,8).join("\n")));
console.log("Sivun virheet:",errors);await b.close();process.exit(errors.length||results.some(r=>r.status!=="fulfilled")?1:0);
})();
