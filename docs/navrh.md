# Návrh: Habit tracker

> Stav: schváleno (2026-12-24)

## 1. Architektura

```
Android: PWA v Chrome (ikona na ploše)
  └─ IndexedDB: lokální kopie návyků + záznamů + fronta neodeslaných zápisů  ← offline
       ⇅ synchronizace při připojení (HTTPS)
Apps Script Web App (API nad tabulkou, chráněné tokenem)
       ⇅
Google Sheets: Nastaveni | Navyky | Zaznamy | Denni | Dashboard

Hosting kódu appky: GitHub Pages, veřejné repo (jen kód, žádná data ani token)
```

| Kde | Co se tam dělá |
|---|---|
| Appka | zápis (i zpětně), mini dashboard, funguje offline |
| Sheets – list `Nastaveni` | globální parametry (délka okna, poločas útlumu) |
| Sheets – list `Navyky` | správa návyků a skupin: přidat, ukončit, pravidla, váhy |
| Sheets – list `Zaznamy` | surová data; **ručně neupravovat** (zapisuje jen appka) |
| Sheets – list `Denni` | dopočtená tabulka den × návyk (generuje Apps Script) |
| Sheets – `Dashboard` | velký dashboard (vzorce, grafy) |

## 2. Datový model

### List `Navyky` (spravuješ ručně)
- 1 řádek = 1 návyk, žádné oddělovací řádky.
- Skupina = sloupec `skupina` (rozbalovací seznam).
- **Pořadí řádků = pořadí v appce.** Skupiny se zobrazí v pořadí, v jakém se poprvé objeví.

| Sloupec | Příklad | Význam |
|---|---|---|
| `id` | `beh` | krátký jedinečný kód, **nikdy neměnit** |
| `skupina` | Pohyb | název skupiny (každý návyk právě v jedné) |
| `nazev` | Běh | zobrazený název |
| `typ` | `stav` / `cislo` | stav = ano/ne, cislo = hodnota |
| `jednotka` | km | jen pro čísla |
| `agregace_den` | `posledni` / `soucet` / `max` / `min` / `prumer` | jak spojit víc zápisů za jeden den (čísla) |
| `splneno_kdyz` | `>=5` | kdy je den „splněný“ = dobrý (čísla; operátor `>=` `<=` `>` `<` + číslo; nezačínat `=`; u stavu = ano) |
| `pravidlo` | `pocet_dni` / `hodnota_okno` | typ vyhodnocení (rozšiřitelné) |
| `smer` | `min` / `max` | aspoň / nejvýš |
| `pocet` | 1 | X |
| `okno_dni` | 4 | N (klouzavé okno pravidla) |
| `nevyplneno_jako` | `nula` / `vynechat` | jak brát den bez záznamu (viz kap. 4) |
| `vaha` | 1 | váha návyku ve skóre skupiny |
| `platny_od` | 2027-01-01 | od kdy se návyk sleduje a hodnotí |
| `platny_do` | (prázdné) | vyplněno = návyk ukončen, v appce skrytý, historie zůstává |

Pravidla:
- `pocet_dni`: počet splněných dní v posledních N dnech porovnaný s X (`min`: ≥ X, `max`: ≤ X).
  - kartáček: min 1 za 1 den
  - běh: min 1 za 4 dny
  - bez alkoholu: `splneno_kdyz` `<=0`, min 5 dní za 7 dní (den bez záznamu = 0 = splněno)
- **Návyky se formulují pozitivně** (rozhodnuto 2026-12-25): „splněno“ vždy znamená dobrý den.
  Omezení se zapisuje obráceně (ne „Alkohol max 2 dny“, ale „Bez alkoholu min 5 dní“).
- `hodnota_okno`: součet hodnot za N dní porovnaný s X (např. max 10 jednotek za 7 dní).
- Další typy pravidel se doprogramují, až budou potřeba.

### List `Nastaveni`

| Parametr | Výchozí | Význam |
|---|---|---|
| `skore_okno` | 30 | kolik posledních dní vstupuje do skóre |
| `skore_polocas` | 7 | po kolika dnech klesne váha dne na polovinu |

### Nastavení tabulky
- Národní prostředí `cs_CZ` (desetinná čárka, `;` ve vzorcích), časové pásmo `Europe/Prague`.
- Datumy v `Navyky` jsou skutečná data (formát `yyyy-mm-dd`). V `Zaznamy` jsou `datum` a `zapsano` **text** (ISO), aby se den neposouval kvůli časovým pásmům.
- `Zaznamy` má ochranu „jen varování“ a červenou záložku.

### List `Zaznamy` (čistě přidávací: řádky se jen přidávají, nikdy nepřepisují ani nemažou)

| Sloupec | Význam |
|---|---|
| `id` | jedinečné ID záznamu (vygeneruje telefon) → synchronizace bez duplicit |
| `datum` | den, ke kterému záznam patří (může být v minulosti) |
| `navyk_id` | odkaz na `Navyky.id` |
| `hodnota` | stav: 1 = ano, 0 = ne; číslo: hodnota; u rušicího řádku prázdné |
| `zapsano` | časové razítko zápisu |
| `rusi_id` | prázdné = běžný záznam; vyplněné = tento řádek ruší záznam s tímto ID |

- Nevyplněno = pro daný den a návyk neexistuje platný (nezrušený) záznam.
- Oprava = nový záznam (u `posledni` vyhrává novější) nebo zrušení starého.
- Zrušení = nový řádek s `rusi_id` = ID rušeného záznamu (`datum` a `navyk_id` se kopírují pro přehlednost).
- Proč: díky čistému přidávání stačí appce stahovat jen nové řádky (viz kap. 3) a nikdy nehrozí kolize při přepisu.

### Objem dat (odhad, 10 let)
- 15–20 záznamů/den → 55–75 tis. řádků ≈ 0,45 mil. buněk; limit Google Sheets je 10 mil. buněk na tabulku.
- Dashboard nečte `Zaznamy` přímo, ale předpočítané listy (`Denni`, případně měsíční souhrny) → zůstane rychlý.
- Rezerva: archivace starých let do samostatného listu/souboru (dle odhadu nebude potřeba).

## 3. Synchronizace (přírůstková)
1. Zápis v appce → hned do IndexedDB + do fronty.
2. Když je síť: fronta → POST na Apps Script → ten přidá řádky s neznámým `id` (opakované odeslání nevadí).
3. Appka si pamatuje, kolik řádků `Zaznamy` už má, a stahuje **jen nové řádky** (+ vždy celý malý `Nastaveni` a `Navyky`).
4. Bez sítě appka normálně funguje, ukáže jen „neodesláno: N“.
5. Pojistka: v nastavení appky tlačítko „Stáhnout vše znovu“ (úplná resynchronizace).
6. Kontrola pozice: appka posílá i `id` posledního známého záznamu; nesedí-li (list ručně změněn), server vrátí vše od začátku.
- Přesný formát požadavků a odpovědí: `docs/api.md` (fáze 2, hotovo 2026-12-25).

## 4. Vyhodnocení (bez AI)

### Krok 1: splněno v daný den (s = 1 / 0)
- Pro každý návyk a den d: platí pravidlo pro okno končící dnem d? → s(d) = 1, jinak 0.
- `nevyplneno_jako`:
  - `nula`: den bez záznamu = „nic se nestalo“ (stav = ne, číslo = 0). Pro stavové návyky a součty (běh, kartáček…).
  - `vynechat`: den bez záznamu se do výpočtu nebere. Pro měření (`posledni`, `prumer`), kde chybějící hodnota ≠ 0.
- Dny mimo `platny_od`–`platny_do` se nehodnotí.

### Krok 2: skóre návyku (exponenciální útlum)
- Hodnotí se posledních `skore_okno` dní **před dneškem** (k = 1 je včerejšek, dnešek ještě není uzavřený).
- Váha dne: `w(k) = 0,5 ^ ((k − 1) / skore_polocas)`

```
Skóre návyku = Σ w(k) · s(k) / Σ w(k)      (přes hodnocené dny v okně)
```

- Poločas 7 dní: včerejšek 1,00; před týdnem 0,50; před 2 týdny 0,25; před 30 dny ≈ 0,06.
- Příklad: posledních 7 dní splněno, předtím nic → skóre ≈ 53 %.

### Krok 3: skóre skupiny (vážený průměr)

```
Skóre skupiny = Σ vaha · Skóre návyku / Σ vaha     (přes návyky skupiny hodnocené v okně)
```

### Další metrika
- Prosté **% plnění** za zvolené období (týden, měsíc, rok): podíl splněných dní bez útlumu, pro historické grafy.

### Kde se to počítá
- Logika v jednom JS souboru (`pravidla.js`), používá ho appka i Apps Script → stejné výsledky v obou dashboardech.
- Apps Script po synchronizaci (a přes menu „Přepočítat“) přegeneruje list `Denni` (den × návyk: hodnota, s).
- Dashboard v Sheets = běžné vzorce a grafy nad `Denni` → upravitelné bez AI.

## 5. Struktura složky

```
Habit tracker/
  CLAUDE.md
  docs/          návrh, návody
  app/           PWA (index.html, styles.css, api.js, db.js, data.js, app.js, sw.js, manifest.json, ikony/; fáze 5: pravidla.js)
  apps-script/   kód API pro Sheets
  nastroje/      pomocné skripty (generování ikon)
```

## 5a. Appka – fáze 3 (online, rozhodnuto 2026-12-25)
Návod ke spuštění a ovládání: `docs/navod-appka.md`.

| Téma | Rozhodnuto |
|---|---|
| Obrazovky | **Den** (◀ datum ▶ + Dnes, návyky po skupinách) a **Nastavení** (URL + token v `localStorage`, ověření) |
| Viditelnost návyku | jen když `platny_od` ≤ zvolený den ≤ `platny_do` (zpětný zápis do dnů, kdy platil, jde) |
| Denní hodnota | platné záznamy dne (bez rušicích a zrušených) → stav: nejnovější podle `zapsano`; číslo: `agregace_den` |
| Stav – zápis | jedno zaškrtávací tlačítko, cyklus: nevyplněno → ✓ (záznam 1) → ✗ (záznam 0, novější vyhrává) → nevyplněno (změna 2026-12-25, dříve Ano/Ne) |
| Stav – zrušení | krok ✗ → nevyplněno = zrušit **všechny** platné záznamy dne |
| Číslo | rozbalovací detail: záznamy dne s × (zrušení jednoho), pole + „Přidat“/„Uložit“ |
| Barva splnění | zelená/červená podle `splneno_kdyz` za 1 den (stav Ano = splněno); nevyplněno = bez barvy |
| Spouštění | lokální server Python `http.server` na `http://localhost:8000` (`spustit-appku.cmd`); `file://` zamítnuto |
| Zápis | okamžitě do paměti jako „čekající“ (zobrazí se hned), odesílání na pozadí: 1 požadavek naráz, pořadí zachováno, co přibude mezitím, jde v dalším kole; chyba → zůstává čekající, nový pokus při dalším zápisu / ↻ / návratu do appky; zavření stránky s čekajícími → dotaz prohlížeče (rozhodnuto 2026-12-25, dříve čekání na server po každém klepnutí) |
| Načítání | start + ↻ = vše (`od` 0, předtím odeslat čekající); návrat do appky = přírůstkově; potvrzené (`pridano`) se přesunou z čekajících do kopie listu, při nesouhlasu `celkem` přírůstkové načtení; čekající, které už server má (ztracená odpověď), se po načtení vyřadí |
| ID záznamu | `crypto.randomUUID()` (36 znaků, vyhovuje API) |
| Kód | obyčejné `<script>` (bez modulů): `api.js`, `data.js`, `app.js`; data jen v paměti → fáze 4: kopie listu i čekající do IndexedDB (`Data` v `data.js`), odesílání `odesliCekajici()` v `app.js` + spouštění po obnovení sítě |

## 5b. Appka – fáze 4 (offline + sync, rozhodnuto 2026-12-26)

| Téma | Rozhodnuto |
|---|---|
| Lokální data | IndexedDB (`db.js`): kopie listů (návyky, nastavení, záznamy, název tabulky) + čekající zápisy; přežijí zavření appky i restart telefonu |
| Start appky | hned vykreslit lokální data, zároveň přírůstkově stáhnout nové řádky (↻ se točí), po stažení překreslit; nic uloženého → stáhnout vše; ↻ = vždy stáhnout vše |
| Klepání během točení ↻ | bezpečné: zápis jde mezi čekající a odešle se po stažení |
| Zavření s neodeslanými | bez dotazu (čekající jsou uložené), dříve dotaz prohlížeče |
| Offline | chyba sítě (`chyba.sit` v `api.js`: bez spojení / 30 s bez odpovědi) ≠ chyba API; offline = štítek „offline“, „neodesláno: N“ bez červené, bez hlášek (u ↻ krátká zpráva); telefon hlásí „bez sítě“ (`navigator.onLine`) → appka ani nezkouší |
| Synchronizace (`synchronizuj()`) | odeslat čekající + přírůstkově dotáhnout; spouští ji návrat do appky, událost `online` a offline každých 60 s, dokud je appka na obrazovce (slabý signál / Wi-Fi bez internetu) |
| Změna adresy API s neodeslanými | dotaz: neodeslané patří k předchozí tabulce → zahodit, nebo nechat starou adresu (ochrana TEST × ostrá) |
| Nová verze appky | Service Worker ji stáhne na pozadí, použije se při dalším otevření |
| Service Worker (`sw.js`) | schránka `ht-<verze>` s 11 soubory appky (seznam `SOUBORY`, nový soubor appky = přidat); instalace stáhne vše (`cache: 'reload'`, mimo HTTP mezipaměť), hned převezme (`skipWaiting`), staré schránky smaže; chybějící soubor se doplní ze sítě |
| Verze | `VERZE = '__VERZE__'` v `sw.js`, workflow Pages ji při nasazení nahradí zkratkou commitu → každé nasazení = nová verze, nic ručně (rozhodl Claude 2026-12-26: ruční zvyšování se dá zapomenout) |
| Strategie | GitHub Pages: nejdřív schránka (offline, rychlé); `localhost`: nejdřív síť, schránka jen bez serveru (vývoj bez zastaralých souborů) |
| Zobrazení verze | Nastavení → „Verze appky v telefonu“ (název schránky) |
| Instalace | `manifest.json`: `short_name` „HT“ (pod ikonou), `name` „Habit tracker“ (dialog instalace), `display: standalone` (bez adresního řádku), na výšku, zelená `#2f6f4f` (lišta + úvodní obrazovka) |
| Ikony | bílá fajfka na zelené; `app/ikony/`: 192 a 512 px (zaoblený čtverec) + 512 px maskovací (Android ořízne do svého tvaru); generuje `nastroje/generuj-ikony.ps1` (System.Drawing, nic se neinstaluje) |

## 6. Fáze

| # | Fáze | Výsledek |
|---|---|---|
| 0 | Příprava | Git, GitHub účet, VS Code, testovací Sheet |
| 1 | Sheets | listy `Nastaveni`, `Navyky`, `Zaznamy` s testovacími daty |
| 2 | Apps Script API | čtení návyků/záznamů, zápis záznamů, token – **hotovo 2026-12-25** |
| 3 | Appka online | návyky po skupinách pro zvolený den, zápis, výběr data – **hotovo 2026-12-25** (kap. 5a) |
| 4 | Offline + sync | IndexedDB, fronta, Service Worker, instalace na plochu – **hotovo 2026-12-26** (kap. 5b) |
| 5 | Pravidla + skóre | `pravidla.js`, list `Denni` |
| 6 | Dashboard Sheets | obsah se upřesní |
| 7 | Mini dashboard v appce | obsah se upřesní |
| 8 | Ostrý provoz | ostrý Sheet, nový token, nasazení na telefon |

## 7. Rizika
- Kdo získá URL API + token, může data číst/zapisovat → dlouhý náhodný token, nikdy v kódu na GitHubu.
- Ruční zásah do `Zaznamy` může rozbít synchronizaci → list zamknout (ochrana listu).
- Změna `id` návyku odřízne jeho historii → `id` se nemění, mění se jen `nazev`.
- Překlep v názvu skupiny vytvoří novou skupinu → rozbalovací seznam (ověření dat).
- Google může změnit chování Apps Script web appek → nízké riziko, ale existuje.
