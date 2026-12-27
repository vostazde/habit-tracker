# Návod: nasazení Apps Script API (testovací Sheet)

> Fáze 2. Popis API: `docs/api.md`. Kód: složka `apps-script/`.
> Vše dělej v Chrome pod **soukromým** Google účtem (ten, kterému patří „Habit tracker - TEST“).
> V závorce je anglický název, kdyby bylo rozhraní anglicky.
> **Pozor na víc účtů v jednom Chrome:** Apps Script se plete, když je v okně přihlášený soukromý
> i firemní účet (editor nebo autorizace se otevře pod špatným účtem, chyba „Nelze otevřít soubor“).
> Použij Chrome profil, kde je přihlášený **jen** soukromý účet, nebo anonymní okno (Ctrl+Shift+N) a přihlas se jen soukromým.
> Kód zkopíruješ nejsnáz z Poznámkového bloku: Průzkumník → `apps-script` → pravé tlačítko na souboru
> → Otevřít v programu → Poznámkový blok → Ctrl+A, Ctrl+C.

## Co se děje (stručně)
- **Apps Script** = JavaScript, který běží u Googlu a má přístup k tvé tabulce.
- Skript „připíchnutý“ k tabulce (Rozšíření → Apps Script) vidí jen tuhle tabulku.
- **Web app** = skript dostane vlastní internetovou adresu (URL). Appka na telefonu na ni posílá požadavky.
- „Spustit jako: Já“ → skript sahá do tabulky s tvými právy. „Přístup: Kdokoli“ → appka nemusí
  být přihlášená ke Googlu. Data proto chrání **token** (dlouhé tajné heslo), bez něj API nic nevrátí.

## Část 1: Vložit kód (cca 5 min)
1. Otevři tabulku **Habit tracker - TEST**.
2. Menu **Rozšíření → Apps Script** (Extensions → Apps Script). Otevře se editor v nové záložce.
3. Vlevo nahoře klikni na **Projekt bez názvu** (Untitled project) → přejmenuj na `Habit tracker API – TEST`.
4. V seznamu souborů vlevo je `Kód.gs` (Code.gs):
   - tři tečky u souboru → **Přejmenovat** (Rename) → `api` (přípona `.gs` se doplní sama)
   - smaž celý obsah a vlož obsah souboru `apps-script\api.js`
5. Vedle nadpisu **Soubory** klikni na **+** → **Skript** (Script) → název `listy` → vlož obsah `apps-script\listy.js`.
6. Znovu **+** → **Skript** → `menu` → vlož obsah `apps-script\menu.js`.
7. Od fáze 5 navíc (viz Část 6): `prepocet` ← `apps-script\prepocet.js` a `pravidla` ← **`app\pravidla.js`** (pozor, jiná složka).
8. **Ctrl+S** (uložit). Nahoře nesmí svítit červená chyba.
- `test-api.ps1` se do editoru **nekopíruje** (to je test pro PC).

## Část 2: Vytvořit token (cca 3 min)
1. Vrať se do záložky s tabulkou a stiskni **F5**. Po pár sekundách se v menu objeví **Habit tracker**.
2. **Habit tracker → Nový token API…**
3. Poprvé Google chce **autorizaci** (skript žádá o přístup k tabulce):
   - **Pokračovat** (Continue) → vyber **soukromý** účet
   - „Google tuto aplikaci neověřil“ → **Rozšířené** (Advanced) → **Přejít na Habit tracker API – TEST (nebezpečné)**
     - Proč „nebezpečné“: skript není schválený Googlem, protože není veřejný. Je to tvůj vlastní kód, takže OK.
   - **Povolit** (Allow)
4. Pokud se po autorizaci nic nestalo, klikni na **Habit tracker → Nový token API…** znovu.
5. **Ano** → okno s tokenem → klikni do pole, **Ctrl+C**.
6. Token pošli Claudovi do chatu (jen testovací token pro testovací tabulku, pro ostrou bude jiný).
- Token je uložený v editoru: **Nastavení projektu** (ozubené kolo) → **Vlastnosti skriptu** (Script Properties) → `API_TOKEN`.

## Část 3: Nasadit jako web app (cca 3 min)
1. V editoru Apps Script vpravo nahoře **Nasadit → Nové nasazení** (Deploy → New deployment).
2. U „Vyberte typ“ (Select type) ozubené kolo → **Webová aplikace** (Web app).
3. Vyplň:
   | Pole | Hodnota |
   |---|---|
   | Popis (Description) | `v1` |
   | Spustit jako (Execute as) | **Já** (Me, tvůj soukromý e-mail) |
   | Kdo má přístup (Who has access) | **Kdokoli** (Anyone) |
4. **Nasadit** (Deploy). Případně znovu autorizace jako v části 2.
5. Zkopíruj **URL webové aplikace** (končí `/exec`).
6. Kontrola: otevři URL v nové záložce → musí se ukázat `{"ok":true,"aplikace":"habit-tracker","verze":"1"}`.
7. URL pošli Claudovi do chatu.

## Část 4: Když se změní kód
- Vlož nový kód do souborů v editoru, **Ctrl+S**.
- **Nasadit → Spravovat nasazení** (Manage deployments) → tužka (upravit) → Verze: **Nová verze** (New version) → **Nasadit**.
- URL zůstává stejná. (Pozor: **Nové nasazení** by vytvořilo novou URL a appka by musela dostat novou.)
- Bez nové verze běží pořád starý kód, i když je v editoru uložený nový.

## Část 5: Testy na PC (bez AI)
1. Vytvoř soubor `%USERPROFILE%\.habit-tracker\test-api.json` (mimo složku projektu → nikdy neskončí na GitHubu):
   ```json
   { "url": "https://script.google.com/macros/s/…/exec", "token": "…" }
   ```
2. Spusť v PowerShellu ve složce projektu:
   ```powershell
   powershell -ExecutionPolicy Bypass -File ".\apps-script\test-api.ps1"
   ```
3. Zelené `OK` = prošlo, červené `CHYBA` = neprošlo (vypíše odpověď serveru).
- Každý běh přidá do `Zaznamy` 3 testovací řádky (`apitest-…`). Na ostrou tabulku skript nepustí (kontroluje „TEST“ v názvu).

## Část 6: Přepočet listů Denni a Tydny (fáze 5, cca 10 min)
Listy `Denni` (den × návyk) a `Tydny` (týdenní report v %) počítá Apps Script stejným výpočtem jako appka
(`app\pravidla.js`). Listy vzniknou samy při prvním přepočtu. Popis sloupců: `docs/navrh.md` kap. 4.

**A) Kód do editoru** (tabulka → Rozšíření → Apps Script)
| Soubor v editoru | Obsah z | Co |
|---|---|---|
| `api` | `apps-script\api.js` | nahradit celý obsah (ping vrací verzi pravidel) |
| `listy` | `apps-script\listy.js` | nahradit (jen upravený komentář) |
| `menu` | `apps-script\menu.js` | nahradit (nové položky menu) |
| `prepocet` | `apps-script\prepocet.js` | **nový**: + → Skript → `prepocet` |
| `pravidla` | **`app\pravidla.js`** | **nový**: + → Skript → `pravidla` |

Pak **Ctrl+S**. Nahoře nesmí svítit červená chyba.

**B) Nová verze API** (kvůli verzi pravidel v pingu): Nasadit → Spravovat nasazení → tužka → Verze: **Nová verze** → Nasadit
(viz Část 4; URL zůstává).

**C) První přepočet**
1. Tabulka → **F5** → menu **Habit tracker** má nové položky.
2. **Habit tracker → Přepočítat Denni a Tydny**. Na testovacích datech pár sekund.
3. Okno „Přepočet hotový“: počet řádků, čas, případně **chyby v nastavení návyků** (překlep v `dny` apod.).
4. V tabulce přibydou listy `Denni` a `Tydny` (ochrana „jen varování“, poznámka u A1 = čas posledního přepočtu).

**D) Noční přepočet**
1. **Habit tracker → Zapnout noční přepočet**.
2. Google chce **novou autorizaci** (skript nově spravuje spouštěče): stejný postup jako v Části 2, bod 3.
   Po autorizaci položku menu klikni znovu → okno „Noční přepočet zapnutý“.
3. Kontrola: editor Apps Script → vlevo **Spouštěče** (Triggers, ikona budíku) → `nocniPrepocet`, denně 3–4 h.
- Vypnutí: **Habit tracker → Vypnout noční přepočet**.
- Výsledky nočních běhů (i chyby): editor → **Spuštění** (Executions). Při chybě Google pošle e-mail.

**E) Kontrola verze (na PC)**: `test-api.ps1` (Část 5) porovná verzi pravidel v Apps Scriptu s `app\pravidla.js`.
`CHYBA verze pravidel` = změna `pravidla.js` se nezkopírovala do editoru, nebo chybí nová verze nasazení (krok B).

**Když se změní `app\pravidla.js`** (Claude zvýší `PRAVIDLA_VERZE`): zkopírovat do souboru `pravidla` → Ctrl+S →
nová verze nasazení → Přepočítat → `test-api.ps1`.

## Část 7: Políčko „Přepočítat“ v listech Dashboard a Detail (fáze 6, cca 5 min)
V buňce **D1** listů `Dashboard` a `Detail` je zaškrtávací políčko. Zaškrtnutí spustí přepočet `Denni` a `Tydny`
(i v mobilní aplikaci Sheets, kde menu Habit tracker není), políčko se samo odškrtne a v buňce **F1** se ukáže stav
(„Přepočítávám…“ → „Přepočteno 27. 12. 10:32 (4 s)“ nebo „Chyba: …“).

**A) Kód do editoru** (tabulka → Rozšíření → Apps Script)
| Soubor v editoru | Obsah z | Co |
|---|---|---|
| `prepocet` | `apps-script\prepocet.js` | nahradit celý obsah (nová funkce `priUpravePolicka`) |
| `menu` | `apps-script\menu.js` | nahradit (2 nové položky menu) |

Pak **Ctrl+S**. Nové nasazení API **není** potřeba (API se nemění).

**B) Zapnout** – **nutné**: samotný kód nestačí, bez tohoto kroku zaškrtnutí nic neudělá (políčko zůstane zaškrtnuté, F1 prázdné)
1. Tabulka → **F5** → **Habit tracker → Zapnout políčko Přepočítat (Dashboard, Detail)**.
2. Pokud Google chce autorizaci: stejný postup jako v Části 2, bod 3; pak položku menu klikni znovu.
3. Okno „Políčko Přepočítat zapnuté“. Kontrola: editor → **Spouštěče** → `priUpravePolicka`, „Při úpravě“
   (vedle `nocniPrepocet`).

**C) Vyzkoušet**: Dashboard → zaškrtnout D1 → v F1 „Přepočítávám…“, po pár sekundách „Přepočteno …“, políčko odškrtnuté.
Totéž v mobilní aplikaci Google Sheets.

- Vypnutí: **Habit tracker → Vypnout políčko Přepočítat** (políčko zůstane, nic nespustí).
- Proč spouštěč z menu a ne automaticky: jednoduchý spouštěč `onEdit` smí běžet jen 30 s, instalovaný až 6 min
  (rezerva pro roky historie). Spouštěč běží pod účtem, který ho zapnul.
- Spouštěč se zavolá po každé ruční úpravě tabulky, ale mimo D1 v těchto dvou listech hned skončí. Zápisy z appky
  (přes API) ho nespouštějí.

## Bezpečnost
- **URL + token = plný přístup k datům.** Nikam je nevkládej (GitHub, e-mail, sdílené dokumenty).
- Únik tokenu → **Habit tracker → Nový token API…** (starý okamžitě přestane platit).
- Ostrá tabulka (fáze 8) dostane vlastní kopii skriptu, vlastní nasazení a **nový** token.
  Kopie tabulky **nepřenese spouštěče** → v ostré tabulce znovu z menu: Zapnout noční přepočet + Zapnout políčko Přepočítat.
- Protokol běhů: editor Apps Script → **Spuštění** (Executions), tam jsou i nečekané chyby.
