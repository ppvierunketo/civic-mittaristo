# Civic-mittaristo

Auton OBD2-mittaristo iPhonelle. Lukee BLE-ELM327-adapteria (Vgate iCar Pro Bluetooth 4.0) suoraan verkkosivulta. Sovellus vain lukee autoa: se ei poista vikakoodeja eikä muuta asetuksia.

Mukana ovat muokattava mittarinäkymä, ajojen tallennus ja CSV-vienti, punainen yötila, vikakoodit lisätietoineen ja päästötestien tila. Ominaisuuksiin on otettu ideoita [Torque Deckistä](https://github.com/weellio/torquedeck); koodi on omaa.

**Tila:** testattu simuloidulla adapterilla selaimessa. Ei vielä testattu oikealla adapterilla, iPhonella eikä autossa.

## Käyttö

1. Asenna iPhoneen [Bluefy](https://apps.apple.com/app/id1492822055). Safari ei tue Bluetoothia verkkosivuilla.
2. Kytke adapteri auton OBD-liittimeen ja virta päälle. Älä parita adapteria iPhonen asetuksissa.
3. Avaa Bluefyssä https://ppvierunketo.github.io/civic-mittaristo/, paina **Hae adapteri** ja valitse **IOS-Vlink**.

- Sivun avaaminen tarvitsee nettiyhteyden, mittaaminen ei.
- Adapteri palvelee yhtä sovellusta kerrallaan. Sulje muut OBD-sovellukset.
- Jos yhteys ei toimi, kopioi **Yhteysloki**.
- Kulutus on arvio ilmamassasta. Aseta puhelin telineeseen äläkä käytä sivua ajaessa.

## Kehitys

`index.html` kootaan, älä muokkaa sitä suoraan:

    python3 build.py src/nakyma.html index.html
    node test/test.js
    node test/ui.js index.html      # vaatii Playwrightin

| Tiedosto | Tehtävä |
|---|---|
| `src/nakyma.html` | Mittarit ja ulkoasun muokkaus |
| `src/obd.js` | ELM327-komennot, mittaukset, simuloitu auto |
| `src/bluetooth.js` | BLE-yhteys adapteriin |
| `src/app.js` | Istunto ja uudelleenyritykset |
| `src/drives.js` | Ajojen tallennus, käyrät ja CSV-vienti |
| `src/faults.js` | Vikakoodien lisätiedot ja päästötestit |
| `src/extras.js` | Yhteyteen liittyvät napit ja loki |
