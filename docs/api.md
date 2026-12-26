# API: Apps Script web app (fáze 2)

> Stav: schváleno 2026-12-25. Kód: `apps-script/`, nasazení: `docs/navod-apps-script.md`

## Princip
- Jedna adresa (URL web appky). Co se má udělat, říká pole `akce` v požadavku.
- Požadavky i odpovědi jsou **JSON** (textový formát `{ "klic": hodnota }`, který umí číst JS i člověk).
- Apps Script neumí vracet HTTP chybové kódy (vždy 200) → appka pozná úspěch podle `"ok": true/false`.
- Apps Script neumí číst HTTP hlavičky → token nejde poslat „bokem“ v hlavičce, musí být v URL nebo v těle požadavku.

## Akce

| Akce | Co dělá | Vstup | Výstup |
|---|---|---|---|
| `ping` | test, že API běží (bez tokenu, žádná data) | – | `ok`, `verze`, `pravidla_verze` (verze `pravidla.js` v Apps Scriptu, `null` = soubor chybí; od fáze 5) |
| `nacti` | celé `Navyky` + `Nastaveni` + nové řádky `Zaznamy` | `od`, `posledni_id` | `navyky`, `nastaveni`, `zaznamy`, `od`, `celkem` |
| `zapis` | přidá záznamy s ještě neznámým `id` | `zaznamy` (pole) | `pridano`, `preskoceno`, `chyby`, `celkem` |

### `nacti` – přírůstkové čtení
```json
{ "token": "…", "akce": "nacti", "od": 256, "posledni_id": "t0256" }
```
- `od` = kolik záznamů už appka má (0 = všechno). Server vrátí řádky od pozice `od` dál.
- `posledni_id` = `id` posledního záznamu, který appka má → kontrola, že se list mezitím nezměnil
  (někdo ručně smazal/přesunul řádek). Nesedí → server vrátí **vše od začátku** a v odpovědi `od: 0`
  → appka svou kopii zahodí a nahradí.
- Odpověď:
```json
{ "ok": true, "od": 256, "celkem": 258,
  "navyky": [ { "id": "beh", "skupina": "Pohyb", "nazev": "Běh", "typ": "stav", "vaha": 2,
                "platny_od": "2026-11-14", "platny_do": "", … } ],
  "nastaveni": { },      ← parametry z listu Nastaveni (od fáze 5 žádné)
  "zaznamy": [ { "id": "t0257", "datum": "2026-12-21", "navyk_id": "beh", "hodnota": "",
                 "zapsano": "2026-12-21T23:40:00Z", "rusi_id": "t0256" }, … ] }
```

### `zapis` – idempotentní zápis
```json
{ "token": "…", "akce": "zapis",
  "zaznamy": [ { "id": "…", "datum": "2026-12-25", "navyk_id": "beh", "hodnota": 1,
                 "zapsano": "2026-12-25T18:00:00Z", "rusi_id": "" } ] }
```
- `id` už v listu je → **přeskočit** (opakované odeslání nevadí, žádná duplicita).
- Nic se nepřepisuje ani nemaže, jen přidává na konec. Rušení = nový řádek s `rusi_id`.
- Zámek (`LockService`): dva souběžné zápisy se nepomíchají.
- Kontroly každého záznamu:
  - `id`: 1–64 znaků `A–Z a–z 0–9 _ -`
  - `datum`: `RRRR-MM-DD`, skutečné datum, ne v budoucnosti (tolerance 1 den kvůli časovým pásmům)
  - `navyk_id`: existuje v `Navyky` (i ukončený – kvůli zpětným zápisům)
  - `hodnota`: `stav` → 0/1, `cislo` → číslo; u rušicího řádku prázdná
  - `rusi_id`: musí existovat (v listu nebo dříve ve stejné dávce)
  - `zapsano`: čas zápisu z telefonu (ISO); chybí → doplní server
- Max 500 záznamů v jedné dávce.
- Odpověď:
```json
{ "ok": true, "pridano": ["a1"], "preskoceno": ["a0"],
  "chyby": [ { "id": "a2", "chyba": "neznámý navyk_id: behh" } ], "celkem": 259 }
```

## Chyby (celý požadavek)
```json
{ "ok": false, "chyba": "spatny_token", "zprava": "Chybí nebo nesedí token." }
```

| `chyba` | Kdy |
|---|---|
| `spatny_token` | token chybí nebo nesedí (záměrně se neříká, co z toho) |
| `token_nenastaven` | na serveru chybí token ve Script Properties → API odmítne vše |
| `spatny_pozadavek` | nečitelný JSON, neznámá akce, chybějící/špatný parametr |
| `zaneprazdneno` | zámek se nepodařilo získat do 30 s (jiný zápis běží) → zkusit znovu |
| `chyba_serveru` | nečekaná chyba (např. chybí sloupec v hlavičce) + popis |

## Token
- Dlouhý náhodný řetězec, uložený jen ve **Script Properties** (nastavení projektu Apps Script), nikdy v kódu.
- Chybí-li token v nastavení, API nefunguje vůbec (bezpečnější než „bez tokenu = volný přístup“).

- Vzniká přes menu v tabulce **Habit tracker → Nový token API…** (vygeneruje, uloží, ukáže ke zkopírování).
  Funguje bez AI, i pro ostrou tabulku; únik tokenu = vytvořit nový.

## Rozhodnutí (2026-12-25)
| Volba | Rozhodnuto | Zamítnuto |
|---|---|---|
| Předání tokenu | všechny akce přes **POST**, token v těle JSON (nikdy v URL) | čtení přes GET s tokenem v URL (historie, logy) |
| Počet akcí | **2 akce** `zapis` + `nacti` (appka volá postupně) | 1 akce `sync` (rychlejší, složitější) |
| Chybný záznam v dávce | **po záznamech**: dobré se zapíšou, chybné se vrátí v `chyby` | odmítnout celou dávku |
| Vznik tokenu | **menu v tabulce** | ručně do Script Properties |

## Technické poznámky pro appku (fáze 3+)
- POST posílat s `Content-Type: text/plain` → prohlížeč nedělá CORS „preflight“ (Apps Script ho neumí).
- Apps Script odpoví přesměrováním (302) na `script.googleusercontent.com`; `fetch` ho následuje sám.
- `nacti` vrací i `tabulka` (název tabulky) → kontrola, že appka mluví se správnou tabulkou.
