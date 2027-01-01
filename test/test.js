// Aja: node test/test.js
require("../src/obd.js");
const assert=require("assert"),{Elm,Car,SimLink,parseMessages,parseDtcs}=OBD;
const near=(a,b,e=.05)=>assert(Math.abs(a-b)<e,a+" ei ole "+b);
// Adapteri, jonka vastaukset testi päättää. Vastaus tulee 20 tavun paloina kuten BLE:ssä.
const script=answer=>{const l={connected:true,sent:[],async write(t){t=t.trim();l.sent.push(t);const a=answer(t);if(a!=null)setTimeout(()=>{for(let i=0;i<a.length;i+=20)l.onData(a.slice(i,i+20))},0)}};return l};
const at=c=>c==="ATRV"?"12.4V\r\r>":"OK\r\r>";
(async()=>{
assert.equal(parseMessages("410C1AF8\r\r",1)[0][2],0x1A);
assert.equal(parseMessages("SEARCHING...\r41 00 BE 3E A8 13\r",1).length,1);
assert.equal(parseMessages("SEARCHING...4100BE3EA813\r",1).length,1);
assert.equal(parseMessages("010C\r410C1AF8\r",1).length,1);
assert.equal(parseMessages("4100BE3EA813\r410098188001\r",1).length,2);
assert.equal(parseMessages("NO DATA\r",1).length,0);
const d=r=>parseDtcs(parseMessages(r,3)).join();
assert.equal(d("430201330420\r"),"P0133,P0420");assert.equal(d("4300\r"),"");
assert.equal(d("00A\r0:430401330420\r1:4123C15500000000\r"),"P0133,P0420,C0123,U0155");
assert.equal(d("00A\r0:430401330420\r"),"");assert.equal(d("43013300000000\r"),"P0133");

// Koko ketju simuloidulla autolla
let car=new Car(new Elm(new SimLink(1)));
assert.equal(await car.begin(),"ok");
for(let i=0;i<150;i++)assert.equal(await car.poll(),"ok");
const v=car.values();
for(const k of["rpm","speed","throttle","maf","load","coolant","intake","timing","stft","ltft","fuel","volt","ambient","lph"])assert(v[k]!=null,k+" puuttuu");
near(v.volt,14.1,.2);near(v.fuel,62,.5);near(v.ambient,4);
const report=await car.readReport();
assert.deepEqual([report.stored,report.pending,report.permanent],[["P0133","P0420"],["P0171"],[]]);
assert(report.status.lamp);assert.deepEqual(report.status.tests.filter(t=>!t[1]),[["Polttoainehöyryt",false]]);assert.equal(report.status.tests.length,7);
assert.equal(report.freeze.code,"P0133");near(report.freeze.values.rpm,2000);near(report.freeze.values.speed,80);near(report.freeze.values.coolant,89);near(report.freeze.values.load,40);
// Kaksi ohjainlaitetta: kesken, jos jommassakummassa on kesken
assert.deepEqual(OBD.parseStatus(parseMessages("410100010000\r410100110000\r",1)),{lamp:false,tests:[["Sytytyskatkot",false]]});

// Tunnetut arvot: 1726 r/min, 50 km/h, MAF 10 g/s -> 3,29 l/h -> 6,57 l/100 km
const fixed=c=>c.startsWith("AT")?at(c):({"0100":"410000190000\r\r>","010C":"410C1AF8\r\r>","010D":"410D32\r\r>","0110":"411003E8\r\r>"}[c]||"?\r\r>");
let link=script(fixed);car=new Car(new Elm(link));
assert.equal(await car.begin(),"ok");
for(let i=0;i<12;i++)assert.equal(await car.poll(),"ok");
near(car.get("rpm"),1726);near(car.get("speed"),50);near(car.get("lph"),3.29);near(car.get("l100"),6.57);near(car.get("volt"),12.4);
assert(link.sent.every(c=>/^(AT|01)/.test(c)));
for(const c of["04","14FFFFFF","2F0100","0401","0201"])await assert.rejects(()=>car.elm.command(c));await assert.rejects(()=>car.elm.command("ATPP0CSV23"));

// Protokolla 6 ei vastaa: automaattihaku
let auto=false;
car=new Car(new Elm(script(c=>{if(c==="ATSP0")auto=true;return c.startsWith("AT")?at(c):auto?"410000180000\r\r>":"CAN ERROR\r\r>"})));
assert.equal(await car.begin(),"ok");assert(auto);

// Virta pois, sammutus kesken ajon, yhteyden katkeaminen
car=new Car(new Elm(script(c=>c.startsWith("AT")?at(c):"UNABLE TO CONNECT\r\r>")));
assert.equal(await car.begin(),"silent");
let on=true;link=script(c=>on||c.startsWith("AT")?fixed(c):"NO DATA\r\r>");car=new Car(new Elm(link));
await car.begin();on=false;
let r="ok";for(let i=0;i<20&&r==="ok";i++)r=await car.poll();
assert.equal(r,"silent");
link.connected=false;assert.equal(await car.poll(),"lost");
// Katkeaminen kesken odotuksen herättää heti
link=script(()=>null);let elm=new Elm(link),t=Date.now();
setTimeout(()=>{link.connected=false;link.onClose()},20);
assert.equal((await elm.command("010C",3000)).result,"lost");assert(Date.now()-t<500);
// Myöhästynyt vastaus ei sekoitu seuraavaan
link=script(c=>c==="010D"?"410D32\r\r>":null);elm=new Elm(link);
assert.equal((await elm.command("010C",50)).result,"timeout");
setTimeout(()=>link.onData("410C1AF8\r\r>"),30);
assert.match((await elm.command("010D",500)).reply,/^410D32/);
console.log("Kaikki testit läpi");process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
