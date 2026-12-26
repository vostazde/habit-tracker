/**
 * Habit tracker – čtení a zápis listů
 * -----------------------------------
 * Sloupce se vždy hledají podle názvu v hlavičce (1. řádek), ne podle pozice.
 * → Sloupce v tabulce jde přeskládat nebo přidat nové, kód to nerozbije.
 */

var LIST_NAVYKY = 'Navyky';
var LIST_NASTAVENI = 'Nastaveni';
var LIST_ZAZNAMY = 'Zaznamy';

/** Sloupce listu Zaznamy, které API zná. */
var SLOUPCE_ZAZNAMY = ['id', 'datum', 'navyk_id', 'hodnota', 'zapsano', 'rusi_id'];

/** Sloupce Zaznamy, které se ukládají jako text (aby Sheets z data neudělal datum apod.). */
var TEXTOVE_SLOUPCE = ['id', 'datum', 'navyk_id', 'zapsano', 'rusi_id'];

/** Max. počet záznamů v jednom požadavku "zapis". */
var MAX_ZAZNAMU_V_DAVCE = 500;

/** Povolený tvar id: 1–64 znaků z písmen bez diakritiky, číslic, _ a - */
var VZOR_ID = /^[A-Za-z0-9_-]{1,64}$/;


// =====================================================================
// Akce "nacti"
// =====================================================================

/**
 * Vrátí celé Navyky a Nastaveni + záznamy od pozice "od".
 * pozadavek.od          = kolik záznamů už appka má (0 = všechno)
 * pozadavek.posledni_id = id posledního záznamu, který appka má (povinné, když od > 0)
 */
function akceNacti_(pozadavek) {
  var od = pozadavek.od === undefined ? 0 : pozadavek.od;
  if (typeof od !== 'number' || od < 0 || Math.floor(od) !== od) {
    throw apiChyba_('spatny_pozadavek', '"od" musí být celé číslo ≥ 0.');
  }
  if (od > 0 && typeof pozadavek.posledni_id !== 'string') {
    throw apiChyba_('spatny_pozadavek', 'Když je "od" > 0, je povinné "posledni_id".');
  }

  var tabulka = SpreadsheetApp.getActiveSpreadsheet();
  var casovePasmo = tabulka.getSpreadsheetTimeZone();

  var zaznamy = nactiZaznamyOd_(tabulka, od, pozadavek.posledni_id, casovePasmo);

  return {
    ok: true,
    tabulka: tabulka.getName(),   // pro kontrolu, že mluvíme se správnou tabulkou (TEST vs. ostrá)
    navyky: nactiNavyky_(tabulka, casovePasmo),
    nastaveni: nactiNastaveni_(tabulka),
    od: zaznamy.od,               // pokud se liší od požadovaného → appka nahradí celou kopii
    celkem: zaznamy.celkem,       // celkový počet záznamů v listu
    zaznamy: zaznamy.radky
  };
}


/** Všechny návyky jako pole objektů { id, skupina, nazev, … } ve stejném pořadí jako v listu. */
function nactiNavyky_(tabulka, casovePasmo) {
  var list = najdiList_(tabulka, LIST_NAVYKY);
  var data = list.getDataRange().getValues();
  var hlavicka = data[0];
  var sloupce = najdiSloupce_(hlavicka, ['id'], LIST_NAVYKY);

  var navyky = [];
  for (var r = 1; r < data.length; r++) {
    if (data[r][sloupce.id] === '') continue;   // prázdný řádek přeskočit
    navyky.push(radekNaObjekt_(hlavicka, data[r], casovePasmo));
  }
  return navyky;
}


/** Nastavení jako objekt { parametr: hodnota, … } (od fáze 5 bez parametrů → {}) */
function nactiNastaveni_(tabulka) {
  var list = najdiList_(tabulka, LIST_NASTAVENI);
  var data = list.getDataRange().getValues();
  var sloupce = najdiSloupce_(data[0], ['parametr', 'hodnota'], LIST_NASTAVENI);

  var nastaveni = {};
  for (var r = 1; r < data.length; r++) {
    var parametr = data[r][sloupce.parametr];
    if (parametr !== '') nastaveni[parametr] = data[r][sloupce.hodnota];
  }
  return nastaveni;
}


/**
 * Záznamy od pozice "od" (0 = od začátku).
 * Kontrola: záznam č. "od" musí mít id = posledniId. Nesedí (list se mezitím změnil)
 * → vrátí se všechno od začátku a od = 0.
 */
function nactiZaznamyOd_(tabulka, od, posledniId, casovePasmo) {
  var list = najdiList_(tabulka, LIST_ZAZNAMY);
  var posledniRadek = list.getLastRow();
  var celkem = Math.max(posledniRadek - 1, 0);   // bez hlavičky
  var hlavicka = list.getRange(1, 1, 1, list.getLastColumn()).getValues()[0];
  var sloupce = najdiSloupce_(hlavicka, SLOUPCE_ZAZNAMY, LIST_ZAZNAMY);

  if (od > 0) {
    // Záznam č. "od" je na řádku od + 1 (1. řádek je hlavička)
    var sedi = od <= celkem &&
      String(list.getRange(od + 1, sloupce.id + 1).getValue()) === posledniId;
    if (!sedi) od = 0;
  }

  var radky = [];
  var pocet = celkem - od;
  if (pocet > 0) {
    var data = list.getRange(od + 2, 1, pocet, hlavicka.length).getValues();
    for (var r = 0; r < data.length; r++) {
      var zaznam = {};
      SLOUPCE_ZAZNAMY.forEach(function (nazev) {
        zaznam[nazev] = prevedBunku_(data[r][sloupce[nazev]], casovePasmo);
      });
      radky.push(zaznam);
    }
  }
  return { od: od, celkem: celkem, radky: radky };
}


// =====================================================================
// Akce "zapis"
// =====================================================================

/**
 * Přidá záznamy na konec listu Zaznamy. Nic nepřepisuje ani nemaže.
 * - id, které už v listu je → přeskočit (opakované odeslání nevadí)
 * - chybný záznam → vrátit v "chyby", ostatní se zapíšou
 */
function akceZapis_(pozadavek) {
  var vstup = pozadavek.zaznamy;
  if (!Array.isArray(vstup)) {
    throw apiChyba_('spatny_pozadavek', '"zaznamy" musí být pole.');
  }
  if (vstup.length > MAX_ZAZNAMU_V_DAVCE) {
    throw apiChyba_('spatny_pozadavek', 'Max. ' + MAX_ZAZNAMU_V_DAVCE + ' záznamů v jednom požadavku.');
  }

  // Zámek: dva zápisy současně by mohly zapsat stejné id dvakrát → druhý počká
  var zamek = LockService.getScriptLock();
  if (!zamek.tryLock(30000)) {
    throw apiChyba_('zaneprazdneno', 'Právě probíhá jiný zápis, zkus to znovu.');
  }

  try {
    var tabulka = SpreadsheetApp.getActiveSpreadsheet();
    var casovePasmo = tabulka.getSpreadsheetTimeZone();
    var list = najdiList_(tabulka, LIST_ZAZNAMY);
    var hlavicka = list.getRange(1, 1, 1, list.getLastColumn()).getValues()[0];
    var sloupce = najdiSloupce_(hlavicka, SLOUPCE_ZAZNAMY, LIST_ZAZNAMY);

    var typyNavyku = nactiTypyNavyku_(tabulka);       // { beh: 'stav', kroky: 'cislo', … }
    var znameZaznamy = nactiZnameZaznamy_(list, sloupce); // { t0001: 'kartacek', … } (id → navyk_id)
    var zitra = Utilities.formatDate(new Date(Date.now() + 24 * 3600 * 1000), casovePasmo, 'yyyy-MM-dd');

    var pridano = [], preskoceno = [], chyby = [], noveRadky = [];

    vstup.forEach(function (z) {
      // Nejdřív id – bez platného id nejde nic dalšího ani nahlásit
      if (!z || typeof z !== 'object' || typeof z.id !== 'string' || !VZOR_ID.test(z.id)) {
        chyby.push({ id: z && z.id, chyba: 'chybí nebo neplatné id' });
        return;
      }
      if (znameZaznamy.hasOwnProperty(z.id)) {
        preskoceno.push(z.id);   // už zapsáno dřív (nebo dvakrát v této dávce)
        return;
      }
      var chyba = zkontrolujZaznam_(z, typyNavyku, znameZaznamy, zitra);
      if (chyba) {
        chyby.push({ id: z.id, chyba: chyba });
        return;
      }

      // Sestavit řádek přesně podle pořadí sloupců v hlavičce
      var radek = hlavicka.map(function () { return ''; });
      radek[sloupce.id] = z.id;
      radek[sloupce.datum] = z.datum;
      radek[sloupce.navyk_id] = z.navyk_id;
      radek[sloupce.hodnota] = jeRusici_(z) ? '' : z.hodnota;
      radek[sloupce.zapsano] = z.zapsano ? z.zapsano : new Date().toISOString();
      radek[sloupce.rusi_id] = jeRusici_(z) ? z.rusi_id : '';
      noveRadky.push(radek);

      znameZaznamy[z.id] = z.navyk_id;   // další záznam v dávce už o něm ví (duplicita, rušení)
      pridano.push(z.id);
    });

    if (noveRadky.length > 0) {
      var prvniRadek = list.getLastRow() + 1;
      // Textové sloupce nejdřív přepnout na formát "text", jinak by Sheets
      // z "2026-12-25" udělal datum (a to by se mohlo posunout časovým pásmem)
      TEXTOVE_SLOUPCE.forEach(function (nazev) {
        list.getRange(prvniRadek, sloupce[nazev] + 1, noveRadky.length, 1).setNumberFormat('@');
      });
      list.getRange(prvniRadek, 1, noveRadky.length, hlavicka.length).setValues(noveRadky);
      SpreadsheetApp.flush();   // zapsat hned, než se uvolní zámek
    }

    return {
      ok: true,
      pridano: pridano,
      preskoceno: preskoceno,
      chyby: chyby,
      celkem: list.getLastRow() - 1
    };
  } finally {
    zamek.releaseLock();
  }
}


/** Vrátí text chyby, nebo '' když je záznam v pořádku. */
function zkontrolujZaznam_(z, typyNavyku, znameZaznamy, zitra) {
  // datum: RRRR-MM-DD, skutečné datum, ne v budoucnosti (zítřek tolerujeme kvůli časovým pásmům)
  if (!jePlatneDatum_(z.datum)) return 'neplatné datum (čekám RRRR-MM-DD): ' + z.datum;
  if (z.datum > zitra) return 'datum je v budoucnosti: ' + z.datum;

  // navyk_id: musí existovat v Navyky (i ukončený – kvůli zpětným zápisům)
  if (typeof z.navyk_id !== 'string' || !typyNavyku.hasOwnProperty(z.navyk_id)) {
    return 'neznámý navyk_id: ' + z.navyk_id;
  }

  // zapsano: nepovinné; když je, musí to být čas ve formátu ISO
  if (z.zapsano !== undefined && z.zapsano !== '' &&
      (typeof z.zapsano !== 'string' || z.zapsano.length > 40 || isNaN(Date.parse(z.zapsano)))) {
    return 'neplatné zapsano (čekám ISO čas): ' + z.zapsano;
  }

  if (jeRusici_(z)) {
    // Rušicí řádek: musí odkazovat na existující záznam stejného návyku, hodnota prázdná
    if (typeof z.rusi_id !== 'string' || !znameZaznamy.hasOwnProperty(z.rusi_id)) {
      return 'rusi_id odkazuje na neexistující záznam: ' + z.rusi_id;
    }
    if (znameZaznamy[z.rusi_id] !== z.navyk_id) {
      return 'rusi_id patří k jinému návyku (' + znameZaznamy[z.rusi_id] + ')';
    }
    if (z.hodnota !== undefined && z.hodnota !== null && z.hodnota !== '') {
      return 'rušicí řádek nesmí mít hodnotu';
    }
    return '';
  }

  // Běžný záznam: hodnota podle typu návyku
  var typ = typyNavyku[z.navyk_id];
  if (typ === 'stav') {
    if (z.hodnota !== 0 && z.hodnota !== 1) return 'u typu stav musí být hodnota 0 nebo 1';
  } else {
    if (typeof z.hodnota !== 'number' || !isFinite(z.hodnota)) return 'hodnota musí být číslo';
  }
  return '';
}


/** Rušicí řádek = má vyplněné rusi_id. */
function jeRusici_(z) {
  return z.rusi_id !== undefined && z.rusi_id !== null && z.rusi_id !== '';
}


/** true, když je text platné datum RRRR-MM-DD (např. 2026-02-30 neprojde). */
function jePlatneDatum_(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  var casti = text.split('-').map(Number);
  var d = new Date(Date.UTC(casti[0], casti[1] - 1, casti[2]));
  return d.getUTCFullYear() === casti[0] && d.getUTCMonth() === casti[1] - 1 && d.getUTCDate() === casti[2];
}


/** { id_navyku: typ } pro všechny návyky (i ukončené). */
function nactiTypyNavyku_(tabulka) {
  var data = najdiList_(tabulka, LIST_NAVYKY).getDataRange().getValues();
  var sloupce = najdiSloupce_(data[0], ['id', 'typ'], LIST_NAVYKY);
  var typy = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][sloupce.id]);
    if (id !== '') typy[id] = data[r][sloupce.typ];
  }
  return typy;
}


/** { id_zaznamu: navyk_id } pro všechny záznamy v listu (čte jen 2 sloupce → rychlé). */
function nactiZnameZaznamy_(list, sloupce) {
  var znamo = {};
  var pocet = list.getLastRow() - 1;
  if (pocet <= 0) return znamo;
  var ids = list.getRange(2, sloupce.id + 1, pocet, 1).getValues();
  var navyky = list.getRange(2, sloupce.navyk_id + 1, pocet, 1).getValues();
  for (var r = 0; r < pocet; r++) {
    znamo[String(ids[r][0])] = String(navyky[r][0]);
  }
  return znamo;
}


// =====================================================================
// Pomocné funkce
// =====================================================================

/** Najde list podle názvu, jinak chyba. */
function najdiList_(tabulka, nazev) {
  var list = tabulka.getSheetByName(nazev);
  if (!list) throw new Error('V tabulce chybí list "' + nazev + '".');
  return list;
}


/**
 * Z hlavičky udělá { nazev_sloupce: index } (index od 0).
 * Když povinný sloupec chybí, vyhodí chybu (raději spadnout než zapsat do špatného sloupce).
 */
function najdiSloupce_(hlavicka, povinne, nazevListu) {
  var sloupce = {};
  hlavicka.forEach(function (nazev, index) {
    nazev = String(nazev).trim();
    if (nazev !== '') sloupce[nazev] = index;
  });
  povinne.forEach(function (nazev) {
    if (!sloupce.hasOwnProperty(nazev)) {
      throw new Error('V listu "' + nazevListu + '" chybí sloupec "' + nazev + '".');
    }
  });
  return sloupce;
}


/** Řádek tabulky → objekt podle hlavičky (sloupce bez názvu se vynechají). */
function radekNaObjekt_(hlavicka, radek, casovePasmo) {
  var objekt = {};
  hlavicka.forEach(function (nazev, index) {
    nazev = String(nazev).trim();
    if (nazev !== '') objekt[nazev] = prevedBunku_(radek[index], casovePasmo);
  });
  return objekt;
}


/** Datum z buňky → text RRRR-MM-DD (v časovém pásmu tabulky); ostatní beze změny. */
function prevedBunku_(hodnota, casovePasmo) {
  if (hodnota instanceof Date) return Utilities.formatDate(hodnota, casovePasmo, 'yyyy-MM-dd');
  return hodnota;
}
