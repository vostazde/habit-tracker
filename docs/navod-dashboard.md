# Návod: dashboard v Sheets (listy Dashboard a Detail)

> Fáze 6. Technický popis (co je v které buňce): `docs/navrh.md` kap. 4c.

## Odkud čísla jsou
```
Zaznamy (zápisy z appky)
   └─ Apps Script „Přepočítat“ (menu nebo každou noc 3–4 h) ──► Denni (den × návyk) + Tydny (týden × návyk)
                                                                   └─ vzorce ──► Dashboard, Detail
```
- Dashboard **nepočítá z `Zaznamy`**, jen čte hotové listy `Denni` a `Tydny`.
- Proto ukazuje **stav k poslednímu přepočtu**. Čerstvý stav (třeba po zápisu v appce): zaškrtni políčko
  **◄ Přepočítat** (buňka D1 v `Dashboard` i `Detail`, jde i v mobilu) nebo menu **Habit tracker → Přepočítat Denni a Tydny**.
  Stav přepočtu se ukáže v buňce F1. Zapnutí políčka: `navod-apps-script.md` Část 7.
- **Červené ⚠ pod nadpisem** (Dashboard řádek 3, Detail řádek 2) – vzorec hlídá dva příznaky, že něco není zapnuté:
  | Varování | Kdy se ukáže | Co udělat |
  |---|---|---|
  | Políčko Přepočítat nereaguje | políčko D1 zůstalo zaškrtnuté a nic se nepřepočítává (spouštěč políčka nejspíš není zapnutý) | menu Habit tracker → Zapnout políčko Přepočítat, pak políčko odškrtni a zaškrtni znovu |
  | Data nejsou z dneška | po 5:00 je poslední den v datech starší než dnešek (noční přepočet neproběhl) | menu Habit tracker → Zapnout noční přepočet; hned pomůže zaškrtnout Přepočítat |
  - Vzorec nevidí do Apps Scriptu, pozná jen následky. Proto: hned po zaškrtnutí může varování na okamžik bliknout,
    než se přepočet rozběhne (pak zmizí), a výpadek nočního přepočtu se ukáže až další den ráno.
- Kdy byl poslední přepočet: poznámka u buňky A1 v listu `Denni` (najeď myší).
- „Teď“ počítá dnešek pravidlem „dnešek jen pomáhá“ (ráno nic nekazí, splnění zvedne %).

## List Dashboard – jak číst
| Část | Co znamená |
|---|---|
| **Data k** | poslední den v datech (= den přepočtu); **týden od** = pondělí běžícího týdne |
| **Souhrn** | Celkem a skupiny: **Teď** = aktuální plnění pravidel, **Tento / Minulý týden** = týdenní report Po–Ne, **Změna** = rozdíl v procentních bodech (▲ lepší, ▼ horší) |
| **Návyky × týdny** | každý návyk, Teď + posledních 12 týdnů (vpravo běžící týden); ukončené návyky šedě „(do d. m.)“ |
| **Skupiny × týdny** | totéž za skupiny a celkem (vážený průměr podle sloupce `vaha` v `Navyky`) |
| **Graf trendu** | plnění skupin a celku (tlustá černá) po týdnech za poslední rok |
| Barvy | 0 % červená → 70 % žlutá → 100 % zelená; prázdné = nehodnoceno (návyk ještě/už neplatil, nic k hodnocení) |

Běžící týden je neúplný: počítá jen dny, které už uběhly (+ dnešek, když pomůže).

## List Detail – jak číst
1. **C3 Návyk**: vyber z rozbalovacího seznamu (zelené pole).
2. **F3 Období**: 30 / 90 / 365 dní / vše – platí pro ukazatele a oba grafy (ne pro kalendář).

| Část | Co znamená |
|---|---|
| Řádek 4 | skupina, pravidlo, platnost návyku, zobrazené období |
| **Teď / Tento týden / Minulý týden** | stejná čísla jako v Dashboardu |
| **Splněné dny v období** | splněné / hodnocené dny (nehodnocené = mimo plán, nezapsaný spánek…) |
| **Průměr za den** | jen u číselných návyků; u `nula` se nezapsaný den počítá jako 0, u `vynechat` jen zapsané dny |
| **Graf 1** | sloupce = denní hodnota, zelená čára = průměr posledních 7 dní, červená čárkovaná = cíl za den |
| **Graf 2** | plnění po týdnech |
| **Kalendář** | posledních 53 týdnů, sloupec = týden (nahoře číslo měsíce), řádek = den Po–Ne |

Graf 1 u návyků typu ✓/✗: sloupec 1 = splněno, průměr = podíl splněných dní za 7 dní (0,43 = 3 ze 7),
cíl = `pocet / okno_dni` (cvičení 3 za 7 → 0,43). U `dny_v_tydnu` cíl = počet plánovaných dní / 7.

Kalendář: **✓ zelená** splněno · **✗ červená** zapsaná hodnota nesplňuje · **šedá** nevyplněno nebo nehodnoceno
(mimo plán) · **prázdné** mimo platnost návyku nebo budoucnost.

## Co můžeš bez obav měnit
| Chceš | Jak |
|---|---|
| Nový návyk / ukončit návyk | jen v listu `Navyky` (jako dosud) → Přepočítat; v Dashboardu i v seznamu Detailu se objeví sám |
| Nová **skupina** | v `Navyky` → Přepočítat; v tabulkách se objeví sama, **do grafu trendu ji přidej ručně**: klik na graf → ⋮ → Upravit graf → Nastavení → Řady → Přidat řadu → vybrat další sloupec pomocné tabulky (`Dashboard!Y4:Y56`, pak `Z`, `AA`) |
| Barvy nebo hranici 70 % | Formát → Podmíněné formátování → pravidlo „Barevná škála“ |
| Další volbu období (např. „180 dní“) | buňka F3 v Detailu → Data → Ověření dat → přidat položku; musí začínat číslem a mezerou („180 dní“), vzorec si číslo přečte sám |
| Délku klouzavého průměru (7 dní) | Detail, buňka **BM2**: ve vzorci obě `d-7` přepsat (např. `d-14`) + přejmenovat hlavičku BM1 |
| Velikost a umístění grafu | táhnout myší |

## Na co pozor
- **Nepiš do šedých / pomocných oblastí** (Dashboard sloupce R–AA, skrytý sloupec A; Detail sloupce BK–CA) –
  počítají grafy a ukazatele. Pomocná tabulka Dashboardu jde skrýt (pravé tlačítko na sloupce R–AA → Skrýt), graf dál funguje.
- **Do `Denni` a `Tydny` nic nepiš** – přepočet je celé přepíše.
- **Názvy návyků musí být jedinečné** (Detail hledá návyk podle názvu).
- Limity: v tabulce Dashboardu max. **25 návyků** a **8 skupin**. Víc → u nadpisu „Návyky × týdny“ se objeví
  červené ⚠ a přebývající řádky chybí. Návyky: vložit řádky nad řádek 43 a do nových řádků zkopírovat vzorce B–P
  z řádku nad nimi. Skupiny: větší úprava (tabulka skupin, Souhrn i pomocná tabulka grafu, která vychází z čísel řádků)
  → raději skupiny sloučit, nebo úpravu udělat se mnou.
- Počet týdnů v tabulce (12) je pevný: víc týdnů = vložit sloupce před sloupec P, zkopírovat do nich vzorce
  a upravit číslo `16` ve vzorci řádku 17 (`=$E$2-7*(16-COLUMN())`) na číslo sloupce běžícího týdne.
- Vzorce používají **celé sloupce** (`Denni!A:A`), ne rozsahy typu `A2:A500`: přepočet mění počet řádků
  listů `Denni`/`Tydny` a pevný rozsah by se zkrátil. Při úpravách to dodržuj.

## Použité funkce (pro učení)
| Funkce | K čemu tu je |
|---|---|
| `FILTER(rozsah; podmínka; …)` | vybere řádky, které splňují podmínky (seznam návyků, řádky `Denni` jednoho návyku) |
| `XLOOKUP(co; kde; vrátit)` | jako SVYHLEDAT, ale libovolným směrem; `XLOOKUP(1; (A=x)*(B=y); C)` = hledání podle dvou podmínek |
| `UNIQUE` | seznam skupin bez opakování |
| `LET(název; hodnota; …; výsledek)` | pojmenuje mezivýsledek, aby se vzorec nepsal dvakrát |
| `ARRAYFORMULA` | spočítá vzorec pro celý sloupec najednou |
| `SEQUENCE(n; 1; start; krok)` | řada dat (dny období, týdny) |
| `MAP(seznam; LAMBDA(d; …))` | spočítá vzorec pro každý prvek seznamu (klouzavý průměr pro každý den) |
| `SUMPRODUCT(váhy; hodnoty)/SUM(váhy)` | vážený průměr skupiny |
| `COUNTIFS`, `SUMIFS`, `AVERAGEIFS` | počty, součty a průměry s podmínkami (jako v Excelu) |

## Přenos do ostré tabulky (fáze 8)
Doporučení: ostrá tabulka = **kopie celé testovací** (Soubor → Vytvořit kopii) → smazat testovací data v `Zaznamy`,
upravit `Navyky` → nový skript a token (viz `navod-apps-script.md`). Dashboard se zkopíruje i s grafy.
Spouštěče se nekopírují → v ostré tabulce znovu zapnout z menu noční přepočet i políčko Přepočítat.
Kopírovat jen jednotlivé listy do jiné tabulky se nedoporučuje (odkazy na jiné listy se můžou rozbít – neověřeno).
