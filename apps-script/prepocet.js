/**
 * Habit tracker – přepočet listů Denni a Tydny (fáze 5)
 * -----------------------------------------------------
 * Ze záznamů spočítá plnění návyků a celé listy Denni a Tydny přepíše (hodnoty, ne vzorce).
 * Výpočet dělá pravidla.js (soubor "pravidla" v editoru = kopie app/pravidla.js) → stejná čísla jako v appce.
 * Popis listů a pravidel: docs/navrh.md kap. 4.
 *
 * Kdy se přepočítá:
 *   - menu Habit tracker → Přepočítat Denni a Tydny (s výsledkem v okně),
 *   - každou noc (spouštěč zapnutý přes menu Habit tracker → Zapnout noční přepočet),
 *   - zaškrtnutím políčka „Přepočítat“ v listech Dashboard a Detail (fáze 6; spouštěč zapnutý přes
 *     menu Habit tracker → Zapnout políčko Přepočítat) – funguje i v mobilní aplikaci Sheets.
 *
 * Listy Denni a Tydny jsou výsledek výpočtu → ručně je neupravovat (příští přepočet změny přepíše).
 * Když list chybí, vytvoří se (s ochranou „jen varování“).
 */

var LIST_DENNI = 'Denni';
var LIST_TYDNY = 'Tydny';

/** Funkce, kterou spouští noční spouštěč, a hodina spuštění (časové pásmo tabulky). */
var NOCNI_FUNKCE = 'nocniPrepocet';
var NOCNI_HODINA = 3;

/**
 * Políčko „Přepočítat“ (fáze 6): v kterých listech, ve které buňce, kam psát stav.
 * Na zaškrtnutí reaguje funkce POLICKO_FUNKCE přes instalovaný spouštěč „při úpravě“.
 * (Ne jednoduchý onEdit(): ten smí běžet jen 30 s, instalovaný spouštěč až 6 min – rezerva pro velkou historii.)
 */
var POLICKO_FUNKCE = 'priUpravePolicka';
var POLICKO_LISTY = ['Dashboard', 'Detail'];
var POLICKO_BUNKA = 'D1';   // zaškrtávací políčko
var POLICKO_STAV = 'F1';    // sem se píše „Přepočítávám…“ / „Přepočteno …“ / „Chyba: …“

/** Kolik řádků zapsat do listu najednou (velké zápisy po částech jsou spolehlivější). */
var RADKU_NAJEDNOU = 5000;

/**
 * Sloupce listů: název (= klíč v řádku z pravidla.js) a formát čísla.
 *   datum → skutečné datum v tabulce (grafy, filtry), text "@" → Sheets z něj nic nevymýšlí,
 *   format '' → automatický (hodnoty jako 8000 i 7,5)
 */
var SLOUPCE_DENNI = [
  { nazev: 'datum',    format: 'yyyy-mm-dd', datum: true },
  { nazev: 'skupina',  format: '@' },
  { nazev: 'navyk_id', format: '@' },
  { nazev: 'hodnota',  format: '' },
  { nazev: 'splneno',  format: '0' },
  { nazev: 'plneni',   format: '0%' }
];
var SLOUPCE_TYDNY = [
  { nazev: 'tyden_od',        format: 'yyyy-mm-dd', datum: true },
  { nazev: 'tyden',           format: '@' },
  { nazev: 'skupina',         format: '@' },
  { nazev: 'navyk_id',        format: '@' },
  { nazev: 'dni_hodnocenych', format: '0' },
  { nazev: 'ocekavano',       format: '0.00' },
  { nazev: 'splneno',         format: '' },
  { nazev: 'procento',        format: '0%' }
];


// =====================================================================
// Spouštění
// =====================================================================

/** Menu: přepočítat a ukázat výsledek (i chyby v nastavení návyků). */
function prepocitejZMenu() {
  var ui = SpreadsheetApp.getUi();
  var v = prepocitej_();
  var zprava = 'Denni: ' + v.denni + ' řádků, Tydny: ' + v.tydny + ' řádků (' + v.sekund + ' s).\n' +
               'Počítáno k dnešku ' + v.dnes + ', verze pravidel ' + v.verze + '.';
  if (v.chyby.length > 0) {
    zprava += '\n\nChyby v nastavení návyků (tyto návyky se nehodnotí, opravit v listu Navyky):\n• ' +
              v.chyby.join('\n• ');
  }
  ui.alert('Přepočet hotový', zprava, ui.ButtonSet.OK);
}

/** Noční spouštěč: bez oken (nikdo se nedívá); chyba se zapíše do protokolu Apps Scriptu (Spuštění). */
function nocniPrepocet() {
  prepocitej_();
}

/**
 * Spouštěč „při úpravě“: Google ji zavolá po KAŽDÉ ruční změně v tabulce (e = co se změnilo).
 * Přepočítá jen po zaškrtnutí políčka POLICKO_BUNKA v listu Dashboard nebo Detail, jinak hned skončí.
 * Bez oken (v mobilní aplikaci se nezobrazí) → stav se píše do buňky POLICKO_STAV v obou listech.
 */
function priUpravePolicka(e) {
  var bunka = e && e.range;
  if (!bunka || bunka.getA1Notation() !== POLICKO_BUNKA) return;    // jiná buňka (nebo víc buněk)
  if (POLICKO_LISTY.indexOf(bunka.getSheet().getName()) < 0) return;   // jiný list
  if (bunka.getValue() !== true) return;                               // odškrtnutí nic nespouští

  var tabulka = bunka.getSheet().getParent();
  napisStavPolicka_(tabulka, 'Přepočítávám…');
  SpreadsheetApp.flush();   // ukázat stav hned, ne až po přepočtu
  try {
    var v = prepocitej_();
    var cas = Utilities.formatDate(new Date(), tabulka.getSpreadsheetTimeZone(), 'd. M. H:mm');
    napisStavPolicka_(tabulka, 'Přepočteno ' + cas + ' (' + v.sekund + ' s)' +
      (v.chyby.length > 0 ? ' – chyby v Navyky: ' + v.chyby.join('; ') : ''));
  } catch (chyba) {
    napisStavPolicka_(tabulka, 'Chyba: ' + chyba.message);
  } finally {
    bunka.setValue(false);  // políčko se samo odškrtne → připravené na příště
  }
}

/** Zapíše text stavu do buňky POLICKO_STAV ve všech listech s políčkem (které v tabulce jsou). */
function napisStavPolicka_(tabulka, text) {
  POLICKO_LISTY.forEach(function (nazev) {
    var list = tabulka.getSheetByName(nazev);
    if (list) list.getRange(POLICKO_STAV).setValue(text);
  });
}


// =====================================================================
// Výpočet a zápis
// =====================================================================

/**
 * Přečte Navyky a Zaznamy, spočítá řádky (pravidla.js) a přepíše listy Denni a Tydny.
 * Vrací souhrn { denni, tydny, sekund, dnes, verze, chyby }.
 */
function prepocitej_() {
  if (typeof Pravidla === 'undefined') {
    throw new Error('Chybí soubor "pravidla" (kopie app/pravidla.js) – vlož ho do editoru Apps Script.');
  }
  // Zámek dokumentu: dva přepočty naráz (menu + noc) by si listy přepisovaly.
  // (Zápisy z appky používají jiný zámek – přepočet je neblokuje.)
  var zamek = LockService.getDocumentLock();
  if (!zamek.tryLock(30000)) throw new Error('Přepočet už běží, zkus to za chvíli.');

  try {
    var start = Date.now();
    var tabulka = SpreadsheetApp.getActiveSpreadsheet();
    var casovePasmo = tabulka.getSpreadsheetTimeZone();
    var dnes = Utilities.formatDate(new Date(), casovePasmo, 'yyyy-MM-dd');

    // Stejná data, jaká dostává appka (listy.js)
    var navyky = nactiNavyky_(tabulka, casovePasmo);
    var zaznamy = nactiZaznamyOd_(tabulka, 0, '', casovePasmo).radky;

    var denni = Pravidla.denniRadky(navyky, zaznamy, dnes);
    var tydny = Pravidla.tydenniRadky(navyky, zaznamy, dnes);

    var cas = Utilities.formatDate(new Date(), casovePasmo, 'yyyy-MM-dd HH:mm');
    var popis = 'Generuje Apps Script (menu Habit tracker → Přepočítat, a každou noc). NEUPRAVOVAT – přepočet změny přepíše.\n' +
                'Poslední přepočet: ' + cas + ' (k dnešku ' + dnes + ', verze pravidel ' + Pravidla.VERZE + ').';
    zapisList_(tabulka, LIST_DENNI, SLOUPCE_DENNI, denni, popis);
    zapisList_(tabulka, LIST_TYDNY, SLOUPCE_TYDNY, tydny, popis);

    // Chyby v nastavení návyků (např. překlep ve sloupci dny) – návyk se pak nehodnotí
    var chyby = [];
    navyky.forEach(function (n) {
      var c = Pravidla.chybyNastaveni(n);
      if (c.length > 0) chyby.push(n.id + ': ' + c.join('; '));
    });

    return {
      denni: denni.length,
      tydny: tydny.length,
      sekund: Math.round((Date.now() - start) / 100) / 10,
      dnes: dnes,
      verze: Pravidla.VERZE,
      chyby: chyby
    };
  } finally {
    zamek.releaseLock();
  }
}


/**
 * Přepíše celý list: hlavička + řádky. Velikost listu se upraví na přesný počet řádků a sloupců
 * (prázdné buňky se taky počítají do limitu 10 mil. buněk na tabulku).
 *   sloupce = SLOUPCE_DENNI / SLOUPCE_TYDNY, radky = objekty z pravidla.js, popis = poznámka u A1
 */
function zapisList_(tabulka, nazev, sloupce, radky, popis) {
  var list = tabulka.getSheetByName(nazev);
  if (!list) {
    list = tabulka.insertSheet(nazev);
    list.setFrozenRows(1);
    list.protect()
      .setDescription(nazev + ' – generuje přepočet, ručně neupravovat')
      .setWarningOnly(true);
  }

  // 1) Velikost listu: přesně tolik sloupců a řádků, kolik je potřeba (min. 2 řádky kvůli ukotvené hlavičce)
  var potrebaRadku = Math.max(radky.length + 1, 2);
  var potrebaSloupcu = sloupce.length;
  list.clearContents();
  if (list.getMaxRows() < potrebaRadku) {
    list.insertRowsAfter(list.getMaxRows(), potrebaRadku - list.getMaxRows());
  } else if (list.getMaxRows() > potrebaRadku) {
    list.deleteRows(potrebaRadku + 1, list.getMaxRows() - potrebaRadku);
  }
  if (list.getMaxColumns() < potrebaSloupcu) {
    list.insertColumnsAfter(list.getMaxColumns(), potrebaSloupcu - list.getMaxColumns());
  } else if (list.getMaxColumns() > potrebaSloupcu) {
    list.deleteColumns(potrebaSloupcu + 1, list.getMaxColumns() - potrebaSloupcu);
  }

  // 2) Hlavička
  var hlavicka = list.getRange(1, 1, 1, potrebaSloupcu);
  hlavicka.setValues([sloupce.map(function (s) { return s.nazev; })]).setFontWeight('bold');
  list.getRange(1, 1).setNote(popis);

  // 3) Formáty sloupců – nastavit PŘED zápisem (text "@" jinak Sheets převede "2026-52" na datum)
  var pocetDat = potrebaRadku - 1;
  sloupce.forEach(function (s, i) {
    if (s.format) list.getRange(2, i + 1, pocetDat, 1).setNumberFormat(s.format);
  });

  // 4) Data po částech
  for (var od = 0; od < radky.length; od += RADKU_NAJEDNOU) {
    var cast = radky.slice(od, od + RADKU_NAJEDNOU).map(function (r) {
      return sloupce.map(function (s) {
        var hodnota = r[s.nazev];
        return (s.datum && hodnota !== '') ? naSeriove_(hodnota) : hodnota;
      });
    });
    list.getRange(od + 2, 1, cast.length, potrebaSloupcu).setValues(cast);
  }
  SpreadsheetApp.flush();
}


/**
 * Datum "RRRR-MM-DD" → pořadové číslo dne, jak ho ukládá tabulka (dny od 30. 12. 1899).
 * Zapsat číslo + formát data je spolehlivější než objekt Date (ten by se mohl posunout časovým pásmem).
 */
function naSeriove_(datum) {
  var c = String(datum).split('-').map(Number);
  return (Date.UTC(c[0], c[1] - 1, c[2]) - Date.UTC(1899, 11, 30)) / 86400000;
}


// =====================================================================
// Noční spouštěč (zapnout / vypnout z menu)
// =====================================================================

/** Zapne každodenní přepočet kolem 3:00 (časové pásmo tabulky). Dvojí zapnutí nevadí. */
function zapniNocniPrepocet() {
  smazSpoustece_(NOCNI_FUNKCE);
  ScriptApp.newTrigger(NOCNI_FUNKCE)
    .timeBased()
    .everyDays(1)
    .atHour(NOCNI_HODINA)
    .inTimezone(SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone())
    .create();
  SpreadsheetApp.getUi().alert('Noční přepočet zapnutý',
    'Listy Denni a Tydny se přepočítají každou noc mezi ' + NOCNI_HODINA + ':00 a ' + (NOCNI_HODINA + 1) + ':00.\n' +
    'Kontrola: editor Apps Script → Spouštěče (ikona budíku).', SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Vypne noční přepočet. */
function vypniNocniPrepocet() {
  var pocet = smazSpoustece_(NOCNI_FUNKCE);
  SpreadsheetApp.getUi().alert('Noční přepočet',
    pocet > 0 ? 'Vypnutý.' : 'Nebyl zapnutý.', SpreadsheetApp.getUi().ButtonSet.OK);
}


// =====================================================================
// Políčko „Přepočítat“ v listech Dashboard a Detail (zapnout / vypnout z menu)
// =====================================================================

/**
 * Zapne spouštěč „při úpravě“ pro políčko a do listů Dashboard a Detail vloží zaškrtávací políčko
 * (když tam už je, nevadí). Dvojí zapnutí nevadí.
 */
function zapniPolickoPrepocitat() {
  var tabulka = SpreadsheetApp.getActiveSpreadsheet();
  smazSpoustece_(POLICKO_FUNKCE);
  ScriptApp.newTrigger(POLICKO_FUNKCE).forSpreadsheet(tabulka).onEdit().create();

  var listy = [];
  POLICKO_LISTY.forEach(function (nazev) {
    var list = tabulka.getSheetByName(nazev);
    if (!list) return;
    list.getRange(POLICKO_BUNKA).insertCheckboxes().setValue(false);
    listy.push(nazev);
  });
  SpreadsheetApp.getUi().alert('Políčko Přepočítat zapnuté',
    'Zaškrtnutím políčka ' + POLICKO_BUNKA + ' v listu ' + (listy.join(' nebo ') || '(listy nenalezeny)') +
    ' se přepočítají listy Denni a Tydny. Stav se ukáže v buňce ' + POLICKO_STAV + '.\n' +
    'Kontrola: editor Apps Script → Spouštěče (ikona budíku) → ' + POLICKO_FUNKCE + ', „Při úpravě“.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Vypne spouštěč políčka (políčko v listech zůstane, jen nic nespustí). */
function vypniPolickoPrepocitat() {
  var pocet = smazSpoustece_(POLICKO_FUNKCE);
  SpreadsheetApp.getUi().alert('Políčko Přepočítat',
    pocet > 0 ? 'Vypnuté (zaškrtnutí teď nic nespustí).' : 'Nebylo zapnuté.', SpreadsheetApp.getUi().ButtonSet.OK);
}


/** Smaže všechny spouštěče dané funkce (název funkce jako text); vrací jejich počet. */
function smazSpoustece_(funkce) {
  var pocet = 0;
  ScriptApp.getProjectTriggers().forEach(function (s) {
    if (s.getHandlerFunction() === funkce) {
      ScriptApp.deleteTrigger(s);
      pocet++;
    }
  });
  return pocet;
}
