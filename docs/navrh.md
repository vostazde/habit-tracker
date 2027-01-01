# Návrh: Habit tracker

> Stav: schváleno (2026-12-24)

## 1. Architektura

```
Android: PWA v Chrome (ikona na ploše)
  └─ IndexedDB: lokální kopie návyků + záznamů + fronta neodeslaných zápisů  ← offline
       ⇅ synchronizace při připojení (HTTPS)
Apps Script Web App (API nad tabulkou, chráněné tokenem)
       ⇅
Google Sheets: Nastaveni | Navyky | Zaznamy | Denni | Tydny | Dashboard

Hosting kódu appky: GitHub Pages, veřejné repo (jen kód, žádná data ani token)
```

| Kde | Co se tam dělá |
|---|---|
| Appka | zápis (i zpětně), mini dashboard, funguje offline |
| Sheets – list `Nastaveni` | globální parametry (od 2026-12-26 žádné; list zůstává pro budoucí) |
| Sheets – list `Navyky` | správa návyků a skupin: přidat, ukončit, pravidla, váhy |
| Sheets – list `Zaznamy` | surová data; **ručně neupravovat** (zapisuje jen appka) |
| Sheets – list `Denni` | dopočtená tabulka den × návyk (generuje Apps Script) |
| Sheets – list `Tydny` | týdenní reporty v % (týden × návyk, generuje Apps Script) |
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
| `pravidlo` | `pocet_dni` / `hodnota_okno` / `dny_v_tydnu` | typ vyhodnocení (rozšiřitelné) |
| `pocet` | 1 | X (vždy „aspoň X“; sloupec `smer` zrušen 2026-12-26) |
| `okno_dni` | 4 | N (klouzavé okno pravidla) |
| `dny` | `út,čt,ne` | jen `dny_v_tydnu`: plánované dny v týdnu (fáze 5) |
| `nevyplneno_jako` | `nula` / `vynechat` | jak brát den bez záznamu (viz kap. 4) |
| `vaha` | 1 | váha návyku v průměru skupiny |
| `platny_od` | 2027-01-01 | od kdy se návyk sleduje a hodnotí |
| `platny_do` | (prázdné) | vyplněno = návyk ukončen, v appce skrytý, historie zůstává |

Pravidla:
- `pocet_dni`: aspoň X splněných dní za posledních N dní.
  - kartáček: 1 za 1 den
  - běh: 1 za 4 dny
  - bez alkoholu: `splneno_kdyz` `<=0`, 5 dní za 7 dní (den bez záznamu = 0 = splněno)
- **Návyky se formulují pozitivně** (rozhodnuto 2026-12-25): „splněno“ vždy znamená dobrý den.
  Omezení se zapisuje obráceně (ne „Alkohol max 2 dny“, ale „Bez alkoholu min 5 dní“).
- `hodnota_okno`: aspoň X jako součet hodnot za N dní (např. voda 10 l za 7 dní).
- Jak se z pravidla počítají procenta: kap. 4.
- `dny_v_tydnu` (rozhodnuto 2026-12-26): návyk se má splnit v každý plánovaný den (`dny`, např. út, čt, ne).
  - Plánovaný den: splněn podle `splneno_kdyz` (u stavu = ano); nevyplněný den podle `nevyplneno_jako`
    (`nula` = nesplněno, `vynechat` = nehodnoceno).
  - Ostatní dny se **nehodnotí** (nekazí ani nezvedají procenta); splnění v jiný den plánovaný den **nenahradí**
    (volnější „3× týdně“ = `pocet_dni` 3 za 7).
  - `pocet`, `okno_dni` se nepoužijí. Funguje pro stav i čísla.
  - Appka: v neplánované dny je návyk vidět **šedě** a jde do něj zapsat.
  - `dny`: zkratky `po út st čt pá so ne` (velikost písmen a diakritika nevadí, oddělit čárkou nebo mezerou).
  - Změna `dny` přepočítá i minulost → při změně plánu raději návyk ukončit (`platny_do`) a založit nový.
- Další typy pravidel se doprogramují, až budou potřeba.

### List `Nastaveni`
- Zatím bez parametrů: `skore_okno` a `skore_polocas` zrušeny se skóre s útlumem (2026-12-26),
  z testovacího Sheetu se odeberou ve fázi 5. List zůstává (API ho čte) pro budoucí parametry.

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
- Dashboard nečte `Zaznamy` přímo, ale předpočítané listy (`Denni`, `Tydny`) → zůstane rychlý.
- `Tydny`: 20 návyků × 52 týdnů × 10 let ≈ 10 tis. řádků.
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

> Přepracováno 2026-12-26: hodnocení v **procentech** místo OK/NOK; skóre s exponenciálním útlumem zrušeno.

Dva výstupy: **aktuální plnění** (jak na tom jsem teď) a **týdenní report** (jak dopadl týden Po–Ne).
Všechna procenta mají **strop 100 %** (přeplnění nevyrovná jiný týden ani jiný návyk ve skupině).

### Krok 1: den (✓ / ✗ / nevyplněno)
- Denní hodnota z platných záznamů (`agregace_den`), den splněn podle `splneno_kdyz` (u stavu = ano).
- Den zůstává ✓/✗, **bez procent** (ani u čísel: kroky 6000 z 8000 = ✗, ne 75 %).
- `nevyplneno_jako`:
  - `nula`: den bez záznamu = „nic se nestalo“ (stav = ne, číslo = 0). Pro stavové návyky a součty (běh, kartáček…).
  - `vynechat`: den bez záznamu se do výpočtu nebere. Pro měření (`posledni`, `prumer`), kde chybějící hodnota ≠ 0.
- Dny mimo `platny_od`–`platny_do` se nehodnotí.

### Krok 2: aktuální plnění návyku (p, 0–100 %)
Plnění pravidla v okně posledních N dní končícím daným dnem:

| Pravidlo | `nula` | `vynechat` |
|---|---|---|
| `pocet_dni` | p = splněné dny / X | p = (splněné / zapsané dny) / (X / N) |
| `hodnota_okno` | p = součet / X | p = (součet / zapsané dny) / (X / N) |
| `dny_v_tydnu` | okno 7 dní: p = splněné plánované dny / plánované dny | totéž, nezapsané plánované dny se nepočítají |

- Příklady: kroky 4 dny z potřebných 5 → 80 %; voda 8 l z 10 → 80 %; spánek 2 dobré ze 4 zapsaných, potřeba 5 ze 7 → 70 %.
- Žádný hodnocený den v okně (vše nezapsané u `vynechat`, mimo platnost) → **nehodnoceno** (prázdné, ne 0 %).
- Začátek návyku (rozhodnuto 2026-12-26): dokud okno nezačíná až v době platnosti (`platny_od`), je **nehodnoceno**
  (běh 1 za 4 dny od 25. 12. → hodnotí se od 28. 12.; okno 1 den → hned). Týdenní report to neřeší, počítá jen dny platnosti.

### Krok 3: aktuální plnění skupiny

```
Plnění skupiny = Σ vaha · p / Σ vaha     (přes hodnocené návyky skupiny)
```

### Krok 4: týdenní report (týden Po–Ne)
Splněno / očekáváno za dny týdne, kdy návyk platil (strop 100 %):

| Pravidlo | očekáváno | splněno |
|---|---|---|
| `pocet_dni` | X · (hodnocené dny / N) | splněné dny |
| `hodnota_okno` | X · (hodnocené dny / N) | součet hodnot |
| `dny_v_tydnu` | počet hodnocených plánovaných dní | splněné plánované dny |

- Hodnocené dny: v platnosti návyku; u `vynechat` jen zapsané; v běžícím týdnu jen uplynulé.
- Příklad: běh 1 za 4 dny, celý týden → očekáváno 7/4 = 1,75; uběhl 1× → 57 %; 2× → 100 %.
- Report počítá jen dny daného týdne (okna nepřesahují do předchozího týdne).
- Skupina a celkem: vážený průměr přes `vaha` – počítá dashboard vzorcem z řádků návyků.

### List `Tydny` (generuje Apps Script, rozhodnuto 2026-12-26: varianta A – přepočítávaný)
- 1 řádek = týden × návyk; hodnoty, ne vzorce; celý list se přegeneruje (menu „Přepočítat“ + v noci).
- Zpětně dopsaný záznam se v reportu projeví; změna pravidla přepočítá i staré týdny
  (→ změna plánu = ukončit návyk a založit nový).

| tyden_od | tyden | skupina | navyk_id | dni_hodnocenych | ocekavano | splneno | procento |
|---|---|---|---|---|---|---|---|
| 2026-12-21 | 2026-52 | Pohyb | beh | 7 | 1,75 | 1 | 57 % |

### List `Denni` (generuje Apps Script, rozhodnuto 2026-12-26: dlouhý tvar)
- 1 řádek = den × návyk (jen dny platnosti návyku); hodnoty, ne vzorce; přepočet jako `Tydny` (menu + v noci).
- Pro denní grafy a kalendáře v dashboardu (kroky za den, spánek, vývoj %).

| datum | skupina | navyk_id | hodnota | splneno | plneni |
|---|---|---|---|---|---|
| 2026-12-21 | Pohyb | kroky | 9120 | 1 | 80 % |

- `hodnota`: denní hodnota (stav 1/0), nevyplněno = prázdné; `splneno`: 1 / 0 / prázdné (nehodnocený den);
  `plneni`: aktuální plnění k tomu dni, nehodnoceno = prázdné. Dnešek podle pravidla „dnešek jen pomáhá“.
- Objem: 20 návyků × 365 × 10 let ≈ 73 tis. řádků ≈ 0,4 mil. buněk.

### Dnešek (rozhodnuto 2026-12-26: „dnešek jen pomáhá“)
- Den ještě neskončil → nesmí ráno trestat, ale splnění se má projevit hned.
- Barva dneška: jen u splněného (zelená); nesplněné / ✗ bez barvy (ikona ✗ zůstává), červená až od zítřka.
- Aktuální plnění dnes = **vyšší** z: okno končící včera / okno končící dnes.
- Běžící týden v reportu = **vyšší** z: report do včerejška / report včetně dneška.
- Příklad: běh 1 za 4 dny, poslední před 5 dny → ráno 0 %, po ✓ hned 100 %
  (poslední před 4 dny → ráno pořád 100 %: okno do včerejška ho ještě obsahuje).

### Zobrazení v appce (rozhodnuto 2026-12-26: varianta A)
- Barva tlačítka / řádku = **den** ✓/✗ (jako ve fázi 3), vedle názvu návyku **aktuální plnění v %**,
  v záhlaví skupiny plnění skupiny v %; nehodnoceno = „–“.
- Procenta se počítají **k zobrazenému dni** (okno končí tím dnem) → při listování do minulosti stav k tomu dni.
- Barva dne podle **zapsané hodnoty** (jako ve fázi 3): nevyplněný den je bez barvy i u `nula`
  (pro výpočet % se u `nula` bere jako nesplněný; sloupec `splneno` v `Denni` ho má jako 0).
  Neplánovaný den (`dny_v_tydnu`): šedý řádek + „mimo plán“, bez barvy. Chyba nastavení → ⚠ místo %.
- Implementace (krok C, 2026-12-26): `data.js` → `stavNavyku(navyk, den, dnes)` vrací i `plneni`, `planovany`, `chyby`;
  denní hodnoty všech návyků se počítají jednou a drží v paměti do další změny záznamů.

### Kde se to počítá
- Logika v jednom JS souboru (`pravidla.js`), používá ho appka i Apps Script → stejné výsledky v appce i v Sheets.
  - Jen funkce (bez obrazovky, sítě a modulů) → běží v prohlížeči i v Apps Scriptu.
  - Do Apps Scriptu se **kopíruje ručně** jako ostatní kód API (rozhodnuto 2026-12-26, nic se neinstaluje).
  - Pojistka: konstanta `PRAVIDLA_VERZE` (zvýšit při každé změně); API ji vrací a `test-api.ps1` ji porovná
    se souborem v repu → nezkopírovaná změna se pozná. Později lze přejít na `clasp`.
- Apps Script přegeneruje listy `Denni` a `Tydny` (menu „Přepočítat“ + v noci).
- Implementace (krok D, 2026-12-26), návod `docs/navod-apps-script.md` Část 6:
  | Co | Jak |
  |---|---|
  | Soubory v editoru | `prepocet` (← `apps-script/prepocet.js`), `pravidla` (← `app/pravidla.js`) |
  | Menu „Habit tracker“ | Přepočítat Denni a Tydny · Zapnout / Vypnout noční přepočet · Zapnout / Vypnout políčko Přepočítat (fáze 6) · Nový token API… |
  | Přepočet | čte Navyky + Zaznamy přes `listy.js` (stejná data jako appka) → `Pravidla.denniRadky` / `tydenniRadky` → celý list přepíše |
  | Zápis | list přesně na velikost dat (limit buněk tabulky), formáty před zápisem (`tyden` jako text, datum jako pořadové číslo + formát `yyyy-mm-dd`, % formát `0%`), po 5000 řádcích |
  | Nový list | vznikne sám; ukotvená hlavička, ochrana „jen varování“, poznámka u A1 = čas a verze posledního přepočtu |
  | Souběh | zámek dokumentu (menu × noc); zápisy z appky mají jiný zámek → přepočet je neblokuje |
  | Noc | časový spouštěč `nocniPrepocet` denně 3–4 h (pásmo tabulky); chyba → protokol Spuštění + e-mail od Googlu |
  | Chyby nastavení | `Pravidla.chybyNastaveni` → vypíše okno po přepočtu z menu |
  | Verze | ping (GET i POST) vrací `pravidla_verze`; `test-api.ps1` ji porovná s `app/pravidla.js` |
- Dashboard v Sheets = běžné vzorce a grafy nad `Denni` a `Tydny` → upravitelné bez AI.

## 4c. Dashboard v Sheets – fáze 6 (rozhodnuto 2026-12-26)

| Téma | Rozhodnuto |
|---|---|
| Listy | 2: **`Dashboard`** (přehled) + **`Detail`** (jeden návyk vybraný rozbalovacím seznamem) |
| `Dashboard` | souhrn: aktuální plnění celkem + po skupinách, tento × minulý týden · tabulka návyky × posledních N týdnů v % s barevnou škálou · graf trendu % skupin / celkem po týdnech |
| `Detail` | výběr návyku (+ období) · denní graf čísel (kroky, spánek…) + klouzavý průměr · kalendář ✓/✗ za rok |
| Série (streak) | zatím ne (vzorcem složité; případně později do `pravidla.js`) |
| Zdroj | jen listy `Denni`, `Tydny`, `Navyky` (ne `Zaznamy`); stav k poslednímu přepočtu (menu / noc), ne živě |
| Vzorce | jen nad **celými sloupci** (`Denni!A:F`, `FILTER`/`QUERY`): přepočet nastavuje list přesně na velikost dat a maže řádky → pevný rozsah `A2:F500` by se zkrátil a už neroztáhl |
| Upravitelnost | běžné vzorce, podmíněné formátování a grafy Sheets, bez skriptu → upravitelné bez AI |
| Testovací data | vymyšlená historie od 2025-12-01 (`nastroje/generuj-historii.ps1`, přes API, id `hist-…`), `platny_od` testovacích návyků posunut na 2025-12-01 (kromě `silovy_trenink`, `plavani` – zůstávají jako test pozdějšího začátku) |
| Přenos do ostrého Sheetu (fáze 8) | doporučeno: ostrý = kopie celé testovací tabulky (kopírování jednotlivých listů mezi tabulkami může rozbít odkazy, neověřeno) |

### Implementace (2026-12-26/27, testovací Sheet)
Vzorce v české syntaxi (`;`), postavené přes API; vše jde upravit ručně. Návod ke čtení a úpravám: `docs/navod-dashboard.md`.
Hlídání limitů: `Dashboard!F15` ukáže ⚠ při víc než 25 návycích / 8 skupinách.
Políčko **Přepočítat** (2026-12-27, rozhodl Zdenda: políčko místo kresby, aby šlo i v mobilu): D1 v obou listech,
stav v F1; reaguje `priUpravePolicka` v `prepocet.js` přes instalovaný spouštěč „při úpravě“ (zapíná menu,
limit 6 min místo 30 s u jednoduchého `onEdit`) → návod `navod-apps-script.md` Část 7.
Varování „není zapnuté“ (2026-12-27, `Dashboard!B3`, `Detail!B2`): vzorec podle příznaků – D1 zaškrtnuté a F1 ≠
„Přepočítávám…“ (spouštěč políčka nereaguje); poslední den dat < dnes a je po 5:00 (noční přepočet neproběhl).
Vzorec spouštěče zjistit neumí (vlastní funkce nesmí číst spouštěče, stav uložený skriptem by v kopii tabulky lhal)
→ hlídají se následky, funguje i po zkopírování tabulky (fáze 8).

**List `Dashboard`**
| Oblast | Obsah |
|---|---|
| C2, E2 | poslední den v `Denni` (`=MAX(Denni!A:A)`), začátek jeho týdne (Po) |
| B5:F14 Souhrn | Celkem + skupiny: Teď / Tento týden / Minulý týden / Změna v p. b.; čte řádky 45–53 (Teď = sloupec D, týdny = P a O) |
| A18 | seznam návyků (`FILTER` z `Navyky`: platí v zobrazených týdnech); sloupec A (id) je skrytý; max. **25** návyků (víc → chyba #REF, přidat řádky) |
| B–D 18:42 | skupina, název (ukončené šedě „(do d. m.)“), Teď = `plneni` z `Denni` k C2 |
| E17:P17 | 12 týdnů (P = běžící týden); E18:P42 = `procento` z `Tydny` |
| B46 | skupiny (`UNIQUE` ze seznamu návyků), max. **8**; D45:P53 = vážený průměr (`vaha` z `Navyky`) |
| R4:AA56 | pomocná tabulka pro graf: 52 týdnů × Celkem + skupiny |
| Graf trendu | čárový, R4:X56 (Celkem tlustá černá + 5 skupin); **nová skupina → v grafu přidat řadu** (Upravit graf → Řady) |
| Barvy | podmíněné formátování: 0 % červená → 70 % žlutá → 100 % zelená; změna ▲ zeleně / ▼ červeně |

**List `Detail`**
| Oblast | Obsah |
|---|---|
| C3 | návyk – rozbalovací seznam z `Navyky!C2:C200` (**názvy návyků musí být jedinečné**) |
| F3 | období: 30 / 90 / 365 dní / vše (vždy jen v době platnosti návyku) |
| B4 | popis pravidla, platnost, období |
| B7:F8 | Teď, tento / minulý týden, splněné dny v období (z hodnocených), průměr za den (čísla; `nula` = nezapsaný den 0, `vynechat` = jen zapsané) |
| Graf 1 (řádek 11) | denní hodnota (sloupce), průměr za 7 dní, cíl za den (čárkovaně): čísla `pocet_dni` = hodnota ze `splneno_kdyz`, `hodnota_okno` a stav = `pocet / okno_dni` (u stavu: 1 = splněno, průměr = podíl splněných dní), `dny_v_tydnu` = plánované dny / 7 |
| Graf 2 (řádek 27) | plnění po týdnech |
| H42:BH49 | kalendář 53 týdnů × Po–Ne: ✓ zelená, ✗ červená (zapsaná hodnota nesplňuje), šedá = nevyplněno / nehodnoceno, prázdné = mimo platnost |
| BK–BN | pomocná data grafu 1 (od začátku období); BP–BQ týdny; BS–BX řádky `Denni` vybraného návyku; BZ–CA parametry |
| Velikost | list má 4000 řádků (období „vše“ ≈ 10 let) |

- Stav dashboardu = poslední přepočet (Teď počítá dnešek pravidlem „dnešek jen pomáhá“ k času přepočtu).
- Ověřeno: ruční přepočet váženého průměru (Pohyb a Celkem za týden 21. 12., Pohyb Teď) = vzorce; řádky `Denni`/`Tydny`
  pochází z `pravidla.js` (shoda s appkou ověřena ve fázi 5).

## 5. Struktura složky

```
Habit tracker/
  CLAUDE.md
  docs/          návrh, návody
  app/           PWA (index.html, styles.css, api.js, db.js, data.js, app.js, prehled.js, sw.js, manifest.json, ikony/, pravidla.js)
  apps-script/   kód API pro Sheets
  testy/         testy v prohlížeči (spustit-testy.cmd → localhost:8010): pravidla.html (pravidla.js),
                 prepocet.html (prepocet.js v simulaci Apps Scriptu)
  nastroje/      pomocné skripty (generování ikon, vymyšlená historie do testovacího Sheetu)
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
| Service Worker (`sw.js`) | schránka `ht-<verze>` se soubory appky (fáze 5: 12 vč. `pravidla.js`; fáze 7: 13 vč. `prehled.js`) (seznam `SOUBORY`, nový soubor appky = přidat); instalace stáhne vše (`cache: 'reload'`, mimo HTTP mezipaměť), hned převezme (`skipWaiting`), staré schránky smaže; chybějící soubor se doplní ze sítě |
| Verze | `VERZE = '__VERZE__'` v `sw.js`, workflow Pages ji při nasazení nahradí zkratkou commitu → každé nasazení = nová verze, nic ručně (rozhodl Claude 2026-12-26: ruční zvyšování se dá zapomenout) |
| Strategie | GitHub Pages: nejdřív schránka (offline, rychlé); `localhost`: nejdřív síť, schránka jen bez serveru (vývoj bez zastaralých souborů) |
| Zobrazení verze | Nastavení → „Verze appky v telefonu“ (název schránky) |
| Instalace | `manifest.json`: `short_name` „HT“ (pod ikonou), `name` „Habit tracker“ (dialog instalace), `display: standalone` (bez adresního řádku), na výšku, zelená `#2f6f4f` (lišta + úvodní obrazovka) |
| Ikony | bílá fajfka na zelené; `app/ikony/`: 192 a 512 px (zaoblený čtverec) + 512 px maskovací (Android ořízne do svého tvaru); generuje `nastroje/generuj-ikony.ps1` (System.Drawing, nic se neinstaluje) |

## 5c. Appka – fáze 7: obrazovka Přehled (rozhodnuto 2026-12-31 / 2027-01-01)

| Téma | Rozhodnuto |
|---|---|
| Forma | nová obrazovka **Přehled** (záložky Den / Přehled pod hlavičkou) + obrazovka **Detail návyku** |
| Zdroj | lokální data appky (kopie listů + čekající) přes `pravidla.js` → živě, i offline; vždy **k dnešku** (ne k dni zvolenému na obrazovce Den) |
| P3 Na řadě dnes | nahoře; návyky dnes platné a plánované, dnes nesplněné, kterým dnešní splnění zvedne aktuální plnění; napřed ty, kterým bez dneška % klesne („hrozí“), pak podle zisku; `hodnota_okno` a součet s cílem `>=` ukážou „chybí …“; **zápis přímo v Přehledu** (stejné tlačítko ✓ / rozbalovací pole jako na obrazovce Den, rozhodl Zdenda, D3); splněný návyk v seznamu zůstane do odchodu z Přehledu (jde vrátit) |
| P1 Souhrn | Celkem + skupiny: Teď / Tento týden / Minulý týden / Změna v p. b.; Celkem = vážený průměr všech návyků podle `vaha` (jako skupiny); klepnutí na skupinu → její čára v grafu P5 |
| P5 Graf | 12 týdnů, Celkem (tlustá čára) + klepnutá skupina (D2); vlastní SVG bez knihovny |
| P2 / P4 | jeden seznam návyků s přepínačem **Týdny %** (8 týdnů, barevná škála 0 % červená → 70 % žlutá → 100 % zelená) / **Dny ✓✗** (28 dní) (D1); ukončené návyky šedě, dokud spadají do zobrazených týdnů |
| P7 Detail návyku | klepnutí na návyk v P2/P4; jako list `Detail` v Sheets (D4): pravidlo, Teď, tento / minulý týden, splněné dny v období, průměr za den; graf denních hodnot + průměr 7 dní + cíl za den; graf týdnů v %; kalendář ✓/✗ (svisle Po–Ne × týdny, klepnutí na den → obrazovka Den); období 30 / 90 / 365 dní |
| P6 Série | ne |
| Výpočty | nová funkce `Pravidla.naRade` (P3) → `PRAVIDLA_VERZE` 2 + ruční kopie do Apps Scriptu (Sheets ji nepoužívá, ale soubor má být stejný; hlídá `test-api.ps1`); ostatní bloky skládá `data.js` z existujících funkcí `pravidla.js` |

### Implementace (2027-01-01)
| Kde | Co |
|---|---|
| `pravidla.js` (verze 2) | `naRade(navyk, hodnoty, dnes)` → null / `{ hrozi, plneniBez, plneniS, chybi }`: `pocet_dni` / `dny_v_tydnu` = plnění okna s dneškem „co kdyby splnil“ (`hodnotaProSplneni`) > bez něj; `hodnota_okno` = chybí do cíle okna > 0 (dnešek se počítá i u `vynechat`); `hrozi` = bez dneška < okno do včerejška; `rozeberCil` (sdílený rozbor `splneno_kdyz`). Testy `testy/pravidla.html` **104** (+23) |
| `data.js` | `prehled(dnes, 12)`: týdny, řádky návyků (Teď + plnění týdnů), skupiny a Celkem (vážený průměr `vaha`), seřazené Na řadě; `dnyNavyku(od, do)` barva dne jako obrazovka Den; `detailNavyku(dnes, obdobi)`: ukazatele, dny s průměrem 7 dní, týdny, cíl za den (jako list `Detail`: `hodnota_okno` a stav `pocet_dni` = pocet/okno, číslo = mez `splneno_kdyz`, stav `dny_v_tydnu` = plánované dny/7); počítá z denních hodnot v paměti (vykreslení 4–12 ms při 2 700 záznamech) |
| `prehled.js` (nový) | vykreslení Přehledu a Detailu, grafy SVG (`grafCar`, `grafSloupcu`), barevná škála `barvaPlneni` |
| `app.js` | `prekresli()` = překreslí zobrazenou obrazovku (dříve jen `vykresliDen`), `ukazObrazovku()`; řádky a zápis s parametrem `den` (`radekNavyku`, `klikStav`, `pridejCislo`) → stejný kód pro obrazovku Den i Na řadě |
| `sw.js` | `prehled.js` v `SOUBORY` (13 souborů) |
| Skupiny v seznamu | v pořadí prvního výskytu v `Navyky`, pod skupinou všechny její návyky (jako obrazovka Den) |

## 6. Fáze

| # | Fáze | Výsledek |
|---|---|---|
| 0 | Příprava | Git, GitHub účet, VS Code, testovací Sheet |
| 1 | Sheets | listy `Nastaveni`, `Navyky`, `Zaznamy` s testovacími daty |
| 2 | Apps Script API | čtení návyků/záznamů, zápis záznamů, token – **hotovo 2026-12-25** |
| 3 | Appka online | návyky po skupinách pro zvolený den, zápis, výběr data – **hotovo 2026-12-25** (kap. 5a) |
| 4 | Offline + sync | IndexedDB, fronta, Service Worker, instalace na plochu – **hotovo 2026-12-26** (kap. 5b) |
| 5 | Pravidla + plnění v % | `pravidla.js`, listy `Denni` a `Tydny` – **hotovo 2026-12-26** (kap. 4) |
| 6 | Dashboard Sheets | listy `Dashboard` + `Detail` – **hotovo 2026-12-27** (kap. 4c) |
| 7 | Mini dashboard v appce | obrazovky Přehled + Detail návyku (kap. 5c) – rozpracováno 2027-01-01 |
| 8 | Ostrý provoz | ostrý Sheet, nový token, nasazení na telefon |

## 7. Rizika
- Kdo získá URL API + token, může data číst/zapisovat → dlouhý náhodný token, nikdy v kódu na GitHubu.
- Ruční zásah do `Zaznamy` může rozbít synchronizaci → list zamknout (ochrana listu).
- Změna `id` návyku odřízne jeho historii → `id` se nemění, mění se jen `nazev`.
- Překlep v názvu skupiny vytvoří novou skupinu → rozbalovací seznam (ověření dat).
- Google může změnit chování Apps Script web appek → nízké riziko, ale existuje.
