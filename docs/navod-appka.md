# Návod: appka – spuštění na PC a ovládání

> Online verze: https://vostazde.github.io/habit-tracker/ (nasazuje se sama po pushi změn v `app/`).
> Lokální spuštění na PC slouží k vývoji a testům.

## Proč lokální server (a ne dvojklik na `index.html`)
- Stránka otevřená ze souboru (`file://…`) nemá v prohlížeči plná práva:
  nefunguje generování ID záznamů (`crypto.randomUUID`) a později ani offline režim (Service Worker).
- Adresa `http://localhost:…` se počítá jako bezpečná → funguje vše. Volání API odtud ověřeno (CORS OK).
- Server = Python (už nainstalovaný, nic dalšího se neinstaluje). Jen podává soubory ze složky `app\`, nic neukládá.

## Spuštění
1. V Průzkumníku ve složce projektu dvojklik na **`spustit-appku.cmd`**.
2. Otevře se černé okno (server) a za 2 s prohlížeč s adresou **http://localhost:8000**.
3. Černé okno nech otevřené. Zavřením appku vypneš.

Ručně (stejné jako soubor `.cmd`), v PowerShellu ve složce projektu:
```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory app
```
- `8000` = port (číslo „dveří“ na PC); `--bind 127.0.0.1` = server je vidět jen z tohoto PC, ne ze sítě.

## První spuštění: nastavení
1. Appka sama otevře **Nastavení** (nebo ⚙ vpravo nahoře).
2. **Adresa API**: Apps Script → Nasadit → Spravovat nasazení → URL web appky (končí `/exec`).
3. **Token**: z tabulky (menu Habit tracker → Nový token API…) – pro testy ten uložený u tebe.
4. **Uložit a ověřit** → má se ukázat „✓ Spojeno: Habit tracker - TEST (N záznamů)“.
- Uloží se jen v tomto prohlížeči (`localStorage`) a jen pro adresu `http://localhost:8000`.
  Jiný prohlížeč, jiný port nebo `127.0.0.1` místo `localhost` = zadat znovu.
- V hlavičce je vždy název tabulky; testovací je **oranžově**.

## Ovládání
| Co | Jak |
|---|---|
| Jiný den | ◀ ▶, klepnutí na datum = kalendář, „Dnes“. Budoucnost nejde. |
| Stav | zaškrtávací tlačítko, klepnutí přepíná dokola: prázdné → zelená ✓ (splněno) → červený ✗ (nesplněno) → prázdné (zruší záznamy dne) |
| Číslo | klepnout na řádek → rozbalí se: záznamy dne, pole, „Přidat“ (součet) / „Uložit“ (ostatní); Enter funguje |
| Zrušit číslo | v rozbaleném detailu × u záznamu |
| Načíst znovu | ↻ vpravo nahoře (stáhne vše ze Sheetu) |

- Start appky: hned ukáže data uložená v prohlížeči a zároveň stáhne ze Sheetu jen nové řádky.
  Dokud se ↻ točí, appka komunikuje se serverem; po dokončení se obrazovka překreslí.
  Klepat během točení jde – zápis se uloží a odešle po dokončení.
- Klepnutí se projeví hned; na server se zápisy posílají na pozadí, postupně a ve správném pořadí.
  V hlavičce je mezitím „odesílám N…“; když se odeslat nepovede, červené „neodesláno: N“
  → zkusí se znovu při dalším zápisu, při ↻, návratu do appky nebo dalším spuštění.
- Bez sítě: v hlavičce štítek „offline“, „neodesláno: N“ nenápadně (ne červeně), žádné chybové hlášky.
  Po obnovení sítě se zápisy odešlou a data dotáhnou samy. Při slabém signálu (telefon síť hlásí,
  ale server nedostupný) to appka zkouší každou minutu, dokud je na obrazovce.
- Červené „neodesláno: N“ / červená zpráva = server odpověděl chybou (např. token) → nutno řešit.
- Data i neodeslané zápisy jsou uložené v prohlížeči (IndexedDB), přežijí zavření appky.
  Smaže je jen „Vymazat data webu“ v Chrome – neodeslané zápisy by se tím ztratily.
- `localhost:8000` a online verze (`vostazde.github.io`) mají každá vlastní uložená data i token.

## Obrazovka Přehled (fáze 7)
Záložka **Přehled** pod hlavičkou. Vše je **k dnešku** (ne ke dni zvolenému na obrazovce Den) a počítá se z dat
v telefonu → funguje i offline a zahrnuje i neodeslané zápisy. Sheets (`Dashboard`) ukazuje stav k poslednímu přepočtu,
takže se čísla mohou lišit o zápisy od přepočtu.

| Blok | Co ukazuje / co jde |
|---|---|
| **Na řadě dnes** | návyky, kterým by dnešní splnění zvedlo % (dnes nesplněné, platné, u `dny_v_tydnu` jen plánovaný den). Červeně „bez dneška klesne“ = dnes vypadne splněný den z okna; „chybí …“ = kolik zbývá do cíle (součet za okno nebo za den); „→ X %“ = plnění po splnění. **Zapisuje se přímo tady** (✓ / rozbalení čísla), vždy k dnešku. Splněný návyk zůstane v seznamu, dokud Přehled neopustíš (jde vrátit). Bez alkoholu se neukazuje (nezapsaný den už je splněný). |
| **Souhrn** | Celkem + skupiny: Teď, tento / minulý týden (Po–Ne), změna v procentních bodech (▲ ▼). Klepnutí na skupinu → její čára v grafu (znovu klepnout = skrýt). |
| **Trend po týdnech** | 12 týdnů, tlustá čára Celkem + vybraná skupina; čárkovaně 70 %. |
| **Návyky** | přepínač **Týdny %** (8 týdnů, vpravo běžící; barva 0 % červená → 70 % žlutá → 100 % zelená) / **Dny ✓✗** (28 dní, vpravo dnes; zelená ✓, červená ✗, šedá nezapsáno, světlá mimo plán). Ukončené návyky šedě „(do d. m.)“. Klepnutí na návyk → **Detail**. |

**Detail návyku** (◀ = zpět na Přehled): popis pravidla, období 30 / 90 / 365 dní, ukazatele (Teď, tento / minulý týden,
splněné dny z hodnocených, u čísel průměr za den), graf hodnot za den + průměr 7 dní + čárkovaně cíl za den,
graf plnění po týdnech, kalendář ✓/✗ (nejnovější týden nahoře). **Klepnutí na den v kalendáři** otevře obrazovku Den
s tím dnem (oprava zápisu). Stejná pravidla výpočtu jako list `Detail` v Sheets.

## Instalace na plochu (Android, Chrome)
1. V Chrome otevřít https://vostazde.github.io/habit-tracker/ (a zadat adresu API + token, pokud tam ještě nejsou).
2. Menu ⋮ → **Přidat na plochu** / **Nainstalovat aplikaci** (případně nabídne Chrome sám) → Instalovat.
3. Na ploše ikona **HT** (bílá fajfka na zelené). Otevře se v samostatném okně bez adresního řádku.
- Data i token jsou stejné jako v záložce Chrome (stejná adresa = stejné úložiště).
- Odinstalace: podržet ikonu → Odinstalovat. Data v Chrome zůstanou, dokud se nevymažou data webu.
- Ikony se generují skriptem (změna barvy/tvaru → upravit a spustit, pak commit + push):
  ```powershell
  powershell -ExecutionPolicy Bypass -File nastroje\generuj-ikony.ps1
  ```

## Offline otevření a nové verze (Service Worker, `sw.js`)
- Při prvním otevření se soubory appky uloží do prohlížeče → příště se appka otevře i bez sítě.
- **Online verze:** soubory se berou vždy z uložené kopie (rychlé, offline).
  Po nasazení nové verze: 1. otevření appky ji na pozadí stáhne (běží ještě stará),
  **2. otevření** už je nová. Na Androidu „zavřít“ = odsunout appku z přehledu spuštěných aplikací.
- Číslo verze: ⚙ Nastavení → dole „Verze appky v telefonu“ = zkratka commitu (doplní ji GitHub při nasazení).
  Na PC (`localhost`) je tam „vývojová (PC)“.
- **Na PC (`localhost`):** soubory se berou vždy ze serveru (změny kódu se projeví hned);
  z uložené kopie jen když server neběží → offline test = zavřít černé okno a obnovit stránku.
- Změna adresy API v Nastavení s neodeslanými zápisy → dotaz; zápisy se zahodí (patří k předchozí tabulce).
- Barva řádku = **den**: zelená = splněný, červená = nesplněný (podle `splneno_kdyz`, stav ✓ = splněno);
  bez barvy = nevyplněno nebo návyk bez cíle (např. Voda).
  **Dnešek jen pomáhá:** dnes jen zelená, nesplněný dnešek (např. kroky ráno, i ✗) bez barvy, červeně až od zítřka.
- **% vedle názvu** = aktuální plnění pravidla k zobrazenému dni (okno končí tím dnem; listováním do minulosti
  vidíš stav k tomu dni). Dnes se počítá vyšší z „do včerejška“ / „včetně dneška“ → ✓ hned přidá, ráno nic neubere.
  „–“ = nehodnoceno (nový návyk, dokud neuplyne celé okno; u `vynechat` nic zapsáno). Výpočet: `pravidla.js`,
  pravidla viz `docs/navrh.md` kap. 4.
- **% u skupiny** (vpravo v záhlaví) = vážený průměr návyků skupiny (`vaha`), nehodnocené se nepočítají.
- **⚠ místo %** = chyba v nastavení návyku v Sheetu (např. překlep ve sloupci `dny`); podržením/najetím se ukáže popis.
- **Šedý řádek „mimo plán“** = pravidlo `dny_v_tydnu` a den není v plánu; zapsat jde, nehodnotí se.
- Zobrazí se jen návyky platné ve zvolený den (`platny_od` ≤ den ≤ `platny_do`).
- Zrušení nic nemaže: do `Zaznamy` přibude řádek s `rusi_id` (historie zůstává).

## Na mobilu v PC (zkouška vzhledu)
- Chrome: F12 → ikona telefonu/tabletu (Ctrl+Shift+M) → vybrat např. Pixel.
- Na skutečném telefonu až po zveřejnění na GitHub Pages (fáze 0 / 4).

## Když něco nejde
| Příznak | Příčina / řešení |
|---|---|
| „Nepodařilo se spojit s API“ | není internet, nebo špatná adresa (musí končit `/exec`) |
| „Chybí nebo nesedí token.“ | token v Nastavení neodpovídá tokenu v tabulce |
| Prohlížeč „Nelze se připojit k localhost“ | neběží server (černé okno zavřené) → znovu `spustit-appku.cmd` |
| Okno `.cmd` hned zmizí / „port je obsazen“ | server už běží v jiném okně (nebo ho drží Claude) → použij ten |
| Změna kódu se neprojeví (PC) | Ctrl+F5 (načíst bez mezipaměti) |
| Nová verze se v telefonu neprojeví | appku zavřít a otevřít 2× (viz výše); kontrola: verze v Nastavení = poslední commit |
| Appka se offline neotevře | ještě nebyla otevřená online (soubory nejsou uložené), nebo vymazaná data webu |
| Verze v Nastavení „není uložená“ v prohlížeči Clauda | vestavěný prohlížeč Clauda Service Worker nezaregistruje (github.io, od 2026-12-26 i `localhost`); v Chrome v mobilu funguje (ověřeno 2026-12-26) |

## Struktura kódu (`app/`)
| Soubor | Co dělá |
|---|---|
| `index.html` | kostra stránky (hlavička, záložky, obrazovky Den, Přehled, Detail návyku, Nastavení) |
| `styles.css` | vzhled; barvy v proměnných nahoře, tmavý režim telefonu |
| `api.js` | volání API (`ping` / `nacti` / `zapis`), uložení adresy a tokenu |
| `db.js` | trvalé úložiště v prohlížeči (IndexedDB): klíč → hodnota (`kopie`, `cekajici`) |
| `pravidla.js` | výpočty: denní hodnota, splnění dne, plnění v %, týdenní report; stejný soubor se kopíruje do Apps Scriptu (po změně zvýšit `PRAVIDLA_VERZE`); testy `testy/pravidla.html` a `testy/prepocet.html` (`testy\spustit-testy.cmd`) |
| `sw.js` | Service Worker: uložení souborů appky (offline otevření), nové verze; `VERZE` doplní workflow; nový soubor appky přidat do `SOUBORY` |
| `manifest.json` | popis pro instalaci na plochu: název „HT“, ikony, barvy, samostatné okno |
| `ikony/` | ikony appky (generuje `nastroje/generuj-ikony.ps1`) |
| `data.js` | data v paměti (ukládá je přes `db.js`) + výpočet denního stavu (rušení, agregace, splnění) + čísla pro Přehled a Detail (`prehled`, `dnyNavyku`, `detailNavyku`) |
| `prehled.js` | vykreslení obrazovek Přehled a Detail návyku, grafy (SVG bez knihovny) |
| `app.js` | obrazovky Den a Nastavení, přepínání obrazovek (`ukazObrazovku`), klepání, zápis, synchronizace |
