#!/usr/bin/env python3
"""Kokoaa sovelluksen yhdeksi tiedostoksi: python3 build.py src/nakyma.html index.html"""
import pathlib, re, sys
here = pathlib.Path(__file__).parent / "src"
page = pathlib.Path(sys.argv[1]).read_text()
if 'R"HTML(' in page: page = page.split('R"HTML(')[1].split(')HTML"')[0]
VIEWS = {
 "idle": ["Ei yhteyttä adapteriin", "Yhdistä autoon", "Kytke adapteri auton OBD-liittimeen ja virta päälle. Paina sitten Hae adapteri ja valitse listasta IOS-Vlink. Adapteria ei pariteta iPhonen asetuksissa."],
 "unsupported": ["Bluetooth ei ole käytettävissä", "Avaa sivu Bluefy-selaimessa", "Tämä selain tai esikatselu ei pääse Bluetoothiin. Autoa luetaan iPhonella ilmaisessa Bluefy-selaimessa. Demo toimii tässäkin."],
 "connecting": ["Yhdistetään adapteriin", "Yhdistetään adapteriin", "Tämä kestää yleensä alle puoli minuuttia. Jos yhteyttä ei synny, sulje muut OBD-sovellukset ja irrota adapteri hetkeksi."],
 "silent": ["Auto ei vastaa", "Adapteri löytyi, mutta auto ei vastaa", "Kytke virta päälle tai käynnistä moottori. Yritys toistuu itsestään."],
 "lost": ["Yhteys katkesi", "Yhteys adapteriin katkesi", "Yhdistetään uudelleen. Pidä puhelin auton lähellä ja sivu näkyvissä."],
}
import json
def views(m):
    return m.group(0) + "\n" + "".join(f"{k}:{json.dumps(v, ensure_ascii=False)},\n" for k, v in VIEWS.items())
# Näkymän omat tekstit samoilla avaimilla poistetaan, jotta nämä jäävät voimaan.
start = page.index("const VIEWS={"); end = page.index("};", start)
block = page[start:end]
for key in VIEWS: block = re.sub(rf"(?m)^{key}:\[.*?\],?\s*$\n?", "", block)
page = page[:start] + re.sub(r"const VIEWS=\{", views, block, count=1).rstrip().rstrip(",") + page[end:]
def swap(old, new):
    global page
    assert page.count(old) == 1, old
    page = page.replace(old, new)
swap('show("demo",', 'show("demo",s.status==="unsupported"||')
swap('show("forget",', 'show("forget",false&&')  # tilalla extras.js:n Lopeta yhdistäminen
swap('},12000)', '},1500)')  # demo alkaa nyt heti
swap("<title>Civic-mittaristo</title>", """<title>Civic-mittaristo</title>
<meta name="claude:search" content="Auton OBD2-mittaristo puhelimelle. Lukee ELM327-yhteensopivaa BLE-adapteria suoraan Bluefy-selaimessa ja toimii muualla demona simuloidulla autolla. Muokattavat mittarit, arvokäyrät, matka, kiihdytys ja vikakoodit. Car dashboard, OBD gauges, trouble codes.">""")
code = "\n".join((here / f).read_text() for f in ["obd.js", "bluetooth.js", "app.js", "drives.js", "faults.js", "extras.js"])
assert "</script" not in code
page = page.replace("</style>", (here / "extras.css").read_text() + "</style>", 1)
page = page.replace("<script>", "<script>\n" + code + "</script>\n<script>", 1)
pathlib.Path(sys.argv[2]).write_text(page)
