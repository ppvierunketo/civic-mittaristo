// Vikakoodien lisätiedot: vikavalo, odottavat ja pysyvät koodit, tilannekuva ja päästötestit.
"use strict";
addEventListener("DOMContentLoaded",()=>{
const make=(tag,text,parent)=>{const e=document.createElement(tag);e.textContent=text;if(parent)parent.append(e);return e};
const box=make("div","",document.getElementById("faults"));
let drawn=null;
const list=(title,help,codes)=>{
make("h2",title,box);
if(codes===null){make("p","Auto ei kerro näitä.",box);return}
if(!codes.length){make("p","Ei koodeja.",box);return}
make("p",help,box);
const ul=make("ul","",box);
for(const c of codes){const li=make("li",c,ul);make("br","",li);make("small",CODES[c]||"Tälle koodille ei ole selitystä.",li)}
};
setInterval(()=>{
const r=App.state.report;
if(r===drawn)return;
drawn=r;box.replaceChildren();
if(!r)return;
if(r.freeze){
make("h2","Tilanne vian tallentuessa",box);make("p","Koodi "+r.freeze.code,box);
const facts=make("div","",box);facts.className="facts pair";
for(const key in r.freeze.values){
const[,name,unit,digits]=METRICS.find(m=>m[0]===key),cell=make("div","",facts);
make("small",name,cell);make("b",r.freeze.values[key].toLocaleString("fi-FI",{maximumFractionDigits:digits})+" "+unit,cell);
}
}
list("Odottavat koodit","Vika on havaittu, mutta auto ei ole vielä vahvistanut sitä.",r.pending);
list("Pysyvät koodit","Nämä poistuvat vasta, kun auto on itse todennut korjauksen.",r.permanent);
make("h2","Päästötestit",box);
if(!r.status){make("p","Auto ei kerro testien tilaa.",box);return}
const open=r.status.tests.filter(t=>!t[1]).length;
make("p",(r.status.lamp?"Vikavalo palaa. ":"Vikavalo ei pala. ")+(open?open+" testiä on kesken. Ne valmistuvat tavallisessa ajossa.":"Kaikki testit ovat valmiit."),box);
const ul=make("ul","",box);ul.className="tests";
for(const[name,ok]of r.status.tests){const li=make("li",name,ul);make("b",ok?"Valmis":"Kesken",li)}
},200);
});
