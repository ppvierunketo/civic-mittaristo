// Liittää istunnon näkymään: vastaa näkymän /api-pyyntöihin ja lisää yhteyteen liittyvät napit.
"use strict";
{
const ROUTES={"/api/search":()=>App.connect(),"/api/dtcs":()=>App.readFaults(),"/api/forget":()=>App.stop(),
"/api/demo":body=>new URLSearchParams(body||"").get("on")==="1"?App.demo():App.stop()};
const real=window.fetch.bind(window);
window.fetch=(path,options)=>{
if(path==="/api/state")return Promise.resolve(new Response(JSON.stringify(App.state)));
if(!ROUTES[path])return real(path,options);
ROUTES[path](options&&options.body);  // suoraan painalluksesta, koska laitevalinta vaatii sen
return Promise.resolve(new Response(null,{status:204}));
};
addEventListener("DOMContentLoaded",()=>{
const $=id=>document.getElementById(id);
const add=(parent,tag,id,text,click)=>{const e=document.createElement(tag);e.id=id;e.textContent=text;if(click)e.onclick=click;parent.append(e);return e};
const error=add($("setup"),"p","xError","");error.setAttribute("role","alert");$("help").after(error);
const row=$("setup").querySelector(".row");
const bluefy=add(row,"a","xBluefy","Hae Bluefy App Storesta");bluefy.href="https://apps.apple.com/app/id1492822055";bluefy.target="_blank";bluefy.rel="noopener";
const all=add(row,"button","xAll","Näytä kaikki laitteet",()=>App.connect(true));
const quit=add(row,"button","xQuit","Lopeta yhdistäminen",()=>App.stop());
const openLog=()=>{$("xText").value=App.log()||"Loki on vielä tyhjä.";$("xCopy").textContent="Kopioi";$("xLog").showModal()};
const setupLog=add(row,"button","xOpen1","Yhteysloki",openLog);
const box=add($("faults"),"div","xLink","");
add(box,"h2","xTitle","Yhteys");const name=add(box,"p","xName","");
const tools=add(box,"div","xTools","");tools.className="row";
const cut=add(tools,"button","xCut","Katkaise yhteys",()=>App.stop());add(tools,"button","xOpen2","Yhteysloki",openLog);
const dialog=add(document.body,"dialog","xLog","");
add(dialog,"h2","xHead","Yhteysloki");add(dialog,"p","xInfo","Jos yhteys ei toimi, kopioi loki ja liitä se viestiin Claudelle.");
const text=add(dialog,"textarea","xText","");text.readOnly=true;text.setAttribute("aria-label","Yhteysloki");
const end=add(dialog,"div","xEnd","");end.className="row";
add(end,"button","xCopy","Kopioi",async e=>{
try{await navigator.clipboard.writeText(text.value);e.target.textContent="Kopioitu"}catch(err){text.focus();text.select();e.target.textContent="Teksti valittu, kopioi käsin"}
});
add(end,"button","xClose","Sulje",()=>dialog.close());
const show=(e,on)=>{e.hidden=!on};
const update=()=>{
const s=App.state;
error.textContent=s.error;show(error,!!s.error);
show(bluefy,s.status==="unsupported"&&window.top===window);show(all,s.status==="idle");
show(quit,s.status==="lost"||s.status==="silent"||s.status==="connecting");show(setupLog,!!App.log());
show(cut,!s.demo);name.textContent=s.demo?"Demo, simuloitu auto":s.adapter;
};
update();setInterval(update,200);
});
}
