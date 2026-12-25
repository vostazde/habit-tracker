# Návod: spuštění appky na PC (fáze 3)

> Platí, dokud appka není na GitHub Pages. Appka zatím běží jen na tomto PC a jen online.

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

- Klepnutí se projeví hned; na server se zápisy posílají na pozadí, postupně a ve správném pořadí.
  V hlavičce je mezitím „odesílám N…“; když se odeslat nepovede, červené „neodesláno: N“
  → zkusí se znovu při dalším zápisu, při ↻ nebo návratu do appky.
- Neodeslané zápisy jsou zatím jen v paměti: zavření stránky s nimi prohlížeč nejdřív odsouhlasí
  (jinak by se ztratily). Trvalé uložení offline = fáze 4.
- Barva: zelená = den splněný, červená = nesplněný (podle `splneno_kdyz`, stav ✓ = splněno);
  bez barvy = nevyplněno nebo návyk bez cíle (např. Voda). Jen za 1 den – klouzavé okno a skóre jsou fáze 5.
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
| Změna kódu se neprojeví | Ctrl+F5 (načíst bez mezipaměti) |

## Struktura kódu (`app/`)
| Soubor | Co dělá |
|---|---|
| `index.html` | kostra stránky (hlavička, obrazovky Den a Nastavení) |
| `styles.css` | vzhled; barvy v proměnných nahoře, tmavý režim telefonu |
| `api.js` | volání API (`ping` / `nacti` / `zapis`), uložení adresy a tokenu |
| `data.js` | data v paměti + výpočet denního stavu (rušení, agregace, splnění) |
| `app.js` | vykreslení obrazovek, klepání, zápis |
