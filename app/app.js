/**
 * Habit tracker – obrazovky a ovládání
 * -------------------------------------
 * Používá:  Api      (api.js)      – volání serveru
 *           Data     (data.js)     – data v paměti + stav návyku pro den (ukládá je přes db.js)
 *           Pravidla (pravidla.js) – výpočty: splnění, plnění v % (stejné jako v Apps Scriptu)
 *           Db       (db.js)       – trvalé úložiště v telefonu (IndexedDB)
 *           prehled.js             – obrazovky Přehled a Detail návyku (fáze 7)
 *
 * Princip: kdykoli se něco změní (jiný den, nový záznam, načtení), zavolá se
 * prekresli(), která právě zobrazenou obrazovku postaví znovu podle aktuálních dat.
 * Je to jednoduché a pro 10–30 návyků dost rychlé.
 */

// ----- Stav obrazovky -----
var stav = {
  obrazovka: 'den',   // zobrazená obrazovka: 'den' / 'prehled' / 'detail' / 'nastaveni'
  den: dnes(),        // zvolený den "RRRR-MM-DD" (obrazovka Den)
  rozbaleny: null,    // id číselného návyku s rozbaleným detailem (nebo null)
  pracuji: false,     // právě běží požadavek na server (odesílání / načítání) → další počká
  offline: !navigator.onLine,  // bez spojení se serverem (telefon bez sítě, nebo poslední pokus selhal)
  // Přehled a Detail návyku (fáze 7, prehled.js)
  pohled: 'tydny',    // seznam návyků v Přehledu: 'tydny' (% po týdnech) / 'dny' (✓/✗ po dnech)
  skupinaVGrafu: null,// skupina klepnutá v souhrnu → její čára v grafu (null = jen Celkem)
  naRadeDrive: [],    // id návyků, které byly v „Na řadě dnes“ od otevření Přehledu (zůstanou, i když je splníš)
  detailNavyk: null,  // id návyku na obrazovce Detail
  obdobi: 30          // období v Detailu: 30 / 90 / 365 dní
};

// Jak často zkoušet spojení znovu, když jsme offline, ale telefon tvrdí, že síť má
// (slabý signál, Wi-Fi bez internetu – tehdy prohlížeč žádnou událost „online“ nepošle)
var OPAKOVAT_OFFLINE_MS = 60000;

// Zkratka: najdi prvek stránky podle id
function $(id) { return document.getElementById(id); }


// =====================================================================
// Datum a formátování
// =====================================================================

/** Dnešní datum v místním čase jako "RRRR-MM-DD". */
function dnes() {
  return naText(new Date());
}

/** Date → "RRRR-MM-DD" (místní čas, ne UTC – jinak by se v noci posunul den). */
function naText(d) {
  var mesic = String(d.getMonth() + 1).padStart(2, '0');
  var den = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + mesic + '-' + den;
}

/** "RRRR-MM-DD" → Date (poledne místního času, bezpečné vůči přechodu na letní čas). */
function zTextu(text) {
  var c = text.split('-').map(Number);
  return new Date(c[0], c[1] - 1, c[2], 12);
}

/** Posune datum o daný počet dní (záporné = do minulosti). */
function posunDen(text, dny) {
  var d = zTextu(text);
  d.setDate(d.getDate() + dny);
  return naText(d);
}

/** "2026-12-25" → "čt 25. 12. 2026" */
function hezkeDatum(text) {
  var d = zTextu(text);
  var tyden = d.toLocaleDateString('cs-CZ', { weekday: 'short' });
  return tyden + ' ' + d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear();
}

/** Číslo česky: 8000 → "8 000", 7.5 → "7,5" */
function hezkeCislo(n) {
  return n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 });
}

/**
 * Čas zápisu → "18:05" (místní čas).
 * Zapsáno jiný den, než ke kterému záznam patří (zpětný zápis) → "25. 12. 18:05".
 */
function hezkyCas(iso, datumZaznamu) {
  var d = new Date(iso);
  if (isNaN(d)) return '';
  var cas = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  if (naText(d) === datumZaznamu) return cas;
  return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + cas;
}

/** Cíl ze sloupce splneno_kdyz hezky: ">=8000" → "≥ 8 000" */
function hezkyCil(text) {
  var shoda = /^(>=|<=|>|<)\s*(-?\d+(?:[.,]\d+)?)$/.exec(String(text).trim());
  if (!shoda) return String(text);
  var znak = { '>=': '≥', '<=': '≤', '>': '>', '<': '<' }[shoda[1]];
  return znak + ' ' + hezkeCislo(Number(shoda[2].replace(',', '.')));
}

/** Text z pole → číslo, nebo null. Bere desetinnou čárku i tečku, mezery ignoruje. */
function prectiCislo(text) {
  var upraveny = String(text).replace(/\s/g, '').replace(',', '.');
  if (upraveny === '') return null;
  var n = Number(upraveny);
  return isFinite(n) ? n : null;
}


// =====================================================================
// Pomocník pro tvorbu prvků stránky
// =====================================================================

/**
 * el('button', { className: 'x', onclick: fce }, 'Text')
 * → vytvoří <button class="x">Text</button> s obsluhou klepnutí.
 * Text se vkládá jako text (ne HTML) → název návyku nemůže rozbít stránku.
 */
function el(znacka, vlastnosti) {
  var prvek = document.createElement(znacka);
  Object.keys(vlastnosti || {}).forEach(function (klic) {
    prvek[klic] = vlastnosti[klic];
  });
  for (var i = 2; i < arguments.length; i++) {
    var dite = arguments[i];
    if (dite === null || dite === undefined) continue;
    prvek.append(dite);   // text i prvek
  }
  return prvek;
}


// =====================================================================
// Zprávy a indikace práce
// =====================================================================

var casovacZpravy = null;

/** Krátká zpráva dole na obrazovce. chyba = true → červená a déle vidět. */
function ukazZpravu(text, chyba) {
  var z = $('zprava');
  z.textContent = text;
  z.className = 'zprava' + (chyba ? ' chyba' : '');
  z.hidden = false;
  clearTimeout(casovacZpravy);
  casovacZpravy = setTimeout(function () { z.hidden = true; }, chyba ? 8000 : 2500);
}

function nastavPraci(ano) {
  stav.pracuji = ano;
  document.body.classList.toggle('pracuji', ano);
}

/** Přepne stav offline/online a překreslí hlavičku (štítek „offline“). */
function nastavOffline(ano) {
  if (stav.offline === ano) return;
  stav.offline = ano;
  vykresliHlavicku();
}


// =====================================================================
// Načtení dat ze serveru
// =====================================================================

/**
 * vse = true  → stáhnout všechno znovu (tlačítko ↻, první spuštění bez uložených dat)
 * vse = false → jen nové záznamy od posledního načtení (přírůstkově; start, návrat do appky)
 */
async function nactiData(vse) {
  var od = 0, posledniId = '';
  if (!vse) {
    var p = Data.pozice();
    od = p.od;
    posledniId = p.posledniId;
  }
  var odpoved = await Api.nacti(od, posledniId);
  nastavOffline(false);          // server odpověděl → spojení je
  Data.prijmiNacteni(odpoved);
  vykresliHlavicku();
}

/**
 * Načte data s indikací práce (točící se ↻) a chybovou zprávou (pro start a tlačítko ↻).
 * Nejdřív odešle čekající zápisy, ať je Sheet aktuální.
 * Klepat během načítání jde: zápis se hned uloží mezi čekající a odešle se po načtení.
 * Bez sítě: jen štítek „offline“ (u ↻ krátká zpráva), data se dotáhnou po připojení.
 */
async function nactiAZobraz(vse) {
  var zpravaOffline = 'Offline – data se stáhnou po připojení.';
  if (!navigator.onLine) {
    nastavOffline(true);
    if (vse) ukazZpravu(zpravaOffline);
    prekresli();
    return;
  }
  var odeslano = await odesliCekajici();
  if (odeslano === false) {        // odeslání selhalo kvůli síti → načítat nemá smysl
    if (vse) ukazZpravu(zpravaOffline);
    return;
  }
  if (stav.pracuji) {
    ukazZpravu('Právě probíhá komunikace se serverem, zkus to za chvíli.', true);
    return;
  }
  nastavPraci(true);
  try {
    await nactiData(vse);
    if (vse) ukazZpravu('Načteno: ' + Data.pocetZaznamu() + ' záznamů');
  } catch (chyba) {
    if (chyba.sit) {
      nastavOffline(true);
      if (vse) ukazZpravu(zpravaOffline);
    } else {
      ukazZpravu(chyba.message, true);
      if (chyba.kod === 'spatny_token') ukazNastaveni();
    }
  } finally {
    nastavPraci(false);
    vykresliHlavicku();
    prekresli();
  }
  // Kdyby se během načítání klepalo, odeslat i to
  odesliCekajici();
}


// =====================================================================
// Zápis záznamů
// =====================================================================

/**
 * Zápis z appky: záznamy se hned přidají mezi čekající a zobrazí,
 * na server se odešlou na pozadí. Díky tomu jde klepat rychle za sebou.
 */
function zapis(noveZaznamy) {
  Data.pridejCekajici(noveZaznamy);
  vykresliHlavicku();
  prekresli();
  odesliCekajici();
}

/**
 * Odešle čekající záznamy na server. Najednou běží vždy jen jedno odesílání
 * a záznamy jdou v pořadí, v jakém vznikly (rušicí záznam musí dorazit až po rušeném).
 * Co přibude během odesílání, pošle se v dalším kole smyčky.
 * Čekající jsou uložené v telefonu (IndexedDB) → nic se neztratí ani po zavření appky.
 * Vrací false, když odeslání selhalo kvůli síti (jinak true / nic).
 */
async function odesliCekajici() {
  if (stav.pracuji) return;                       // už se odesílá / načítá → vezme to to kolo
  if (Data.dejCekajici().length === 0) return;
  if (!navigator.onLine) {                        // telefon ví, že síť nemá → ani nezkoušet
    nastavOffline(true);
    return false;
  }
  var vysledek = true;
  nastavPraci(true);
  vykresliHlavicku();
  try {
    while (Data.dejCekajici().length > 0) {
      var davka = Data.dejCekajici().slice(0, 500);   // API bere max. 500 záznamů najednou
      var odpoved = await Api.zapis(davka);
      nastavOffline(false);                       // server odpověděl → spojení je
      Data.zpracujOdeslani(davka, odpoved);

      // Server má jiný počet řádků než naše kopie → zapisoval i někdo jiný (jiné zařízení),
      // nebo server záznam už měl. Přírůstkové načtení to srovná.
      if (odpoved.celkem !== Data.pocetZaznamu()) {
        await nactiData(false);
      }
      if (odpoved.chyby.length > 0) {
        var popis = odpoved.chyby.map(function (c) { return c.chyba; }).join('; ');
        ukazZpravu('Server odmítl: ' + popis, true);
      }
    }
  } catch (chyba) {
    // Záznamy zůstanou mezi čekajícími a odešlou se později (viz synchronizuj)
    if (chyba.sit) {
      nastavOffline(true);   // bez sítě je to normální stav → jen štítek „offline“, žádná červená zpráva
      vysledek = false;
    } else {
      ukazZpravu('Neodesláno (' + Data.dejCekajici().length + '): ' + chyba.message +
        ' Zkusím znovu při dalším zápisu nebo ↻.', true);
    }
  } finally {
    nastavPraci(false);
    vykresliHlavicku();
    prekresli();
  }
  return vysledek;
}

/**
 * Tichá synchronizace na pozadí: odeslat čekající a dotáhnout nové záznamy (přírůstkově).
 * Spouští se po návratu do appky, po obnovení sítě a (offline) pravidelně každou minutu.
 * Chyby se nehlásí – zkusí se příště; stav ukazuje štítek „offline“ a „neodesláno: N“.
 */
async function synchronizuj() {
  if (!Api.jeNastaveno()) return;
  if (!navigator.onLine) {
    nastavOffline(true);
    return;
  }
  if (!Data.maData()) {              // ještě nic staženo (první spuštění bez sítě) → stáhnout vše
    nactiAZobraz(true);
    return;
  }
  var odeslano = await odesliCekajici();
  if (odeslano === false || stav.pracuji) return;
  // (nastavPraci: načítání a odesílání nesmí běžet současně, jinak by se záznam do kopie dostal dvakrát)
  nastavPraci(true);
  try {
    await nactiData(false);
  } catch (chyba) {
    if (chyba.sit) nastavOffline(true);   // jiné chyby taky tiše – zkusí se příště
  } finally {
    nastavPraci(false);
    vykresliHlavicku();
    prekresli();
  }
  odesliCekajici();   // co se mezitím naklikalo
}

/**
 * Stavový návyk: klepnutí na zaškrtávací tlačítko. Stavy se točí dokola:
 *   nevyplněno → ✓ splněno (1) → ✗ nesplněno (0) → nevyplněno → …
 * den = ke kterému dni zápis patří (obrazovka Den: zvolený den, Přehled: dnešek).
 */
function klikStav(navyk, den) {
  var s = Data.stavNavyku(navyk, den, dnes());
  if (s.hodnota === null) {
    zapis([Data.novyZaznam(navyk.id, den, 1)]);
  } else if (s.hodnota === 1) {
    zapis([Data.novyZaznam(navyk.id, den, 0)]);
  } else {
    // Z ✗ zpět na nevyplněno = zrušit všechny platné záznamy dne
    zapis(s.zaznamy.map(Data.rusiciZaznam));
  }
}

/** Číselný návyk: uložit hodnotu z pole k danému dni. */
function pridejCislo(navyk, pole, den) {
  var hodnota = prectiCislo(pole.value);
  if (hodnota === null) {
    ukazZpravu('Zadej číslo (např. 7,5).', true);
    pole.focus();
    return;
  }
  pole.value = '';   // vyprázdnit, ať se hodnota po překreslení neobnoví (viz prekresli)
  zapis([Data.novyZaznam(navyk.id, den, hodnota)]);
}

/** Zrušit jeden konkrétní záznam (× v detailu číselného návyku). */
function zrusZaznam(zaznam) {
  zapis([Data.rusiciZaznam(zaznam)]);
}


// =====================================================================
// Vykreslení obrazovky „Den“
// =====================================================================

function vykresliHlavicku() {
  var nazev = Data.tabulka();
  var prvek = $('nazev-tabulky');
  prvek.textContent = nazev ? 'Tabulka: ' + nazev : '';
  // Testovací tabulka oranžově, ať je hned vidět, kam se zapisuje
  prvek.classList.toggle('test', /test/i.test(nazev));

  // Bez spojení se serverem
  $('stav-site').hidden = !stav.offline;

  // Kolik zápisů ještě nedorazilo na server.
  // Červeně jen online (něco je špatně); offline je čekání normální → nenápadně.
  var pocet = Data.dejCekajici().length;
  var cekani = $('stav-odesilani');
  cekani.hidden = pocet === 0;
  cekani.textContent = stav.pracuji ? 'odesílám ' + pocet + '…' : 'neodesláno: ' + pocet;
  cekani.classList.toggle('chyba', !stav.pracuji && !stav.offline);
}

/**
 * Překreslí právě zobrazenou obrazovku (po zápisu, načtení, odeslání…).
 * Rozepsané číslo v rozbaleném detailu si zapamatuje a vrátí: překreslení může přijít
 * kdykoli (dokončené odesílání na pozadí) a nesmí smazat, co právě píšeš.
 */
function prekresli() {
  var starePole = document.querySelector('.detail input');
  var rozepsano = starePole ? { navyk: starePole.dataset.navyk, text: starePole.value,
                                fokus: document.activeElement === starePole } : null;

  if (stav.obrazovka === 'den') vykresliDen();
  else if (stav.obrazovka === 'prehled') vykresliPrehled();   // prehled.js
  else if (stav.obrazovka === 'detail') vykresliDetail();     // prehled.js
  else return;                                                 // Nastavení se nepřekresluje

  // Vrátit rozepsané číslo (jen když je rozbalený pořád stejný návyk)
  var novePole = document.querySelector('.detail input');
  if (rozepsano && novePole && novePole.dataset.navyk === rozepsano.navyk) {
    novePole.value = rozepsano.text;
    if (rozepsano.fokus) novePole.focus();
  }
}

function vykresliDen() {
  var dnesni = dnes();

  // --- Výběr data ---
  $('text-datum').textContent = (stav.den === dnesni ? 'Dnes, ' : '') + hezkeDatum(stav.den);
  $('vstup-datum').value = stav.den;
  $('vstup-datum').max = dnesni;                  // do budoucnosti zapisovat nejde
  $('tl-den-vpred').disabled = stav.den >= dnesni;
  $('tl-dnes').disabled = stav.den === dnesni;

  // --- Seznam návyků ---
  var seznam = $('seznam-navyku');
  seznam.replaceChildren();   // smazat starý obsah

  if (!Data.maData()) {
    seznam.append(el('p', { className: 'prazdne' },
      !Api.jeNastaveno() ? 'Nejdřív zadej adresu API a token v Nastavení (⚙).'
      : stav.offline ? 'Offline – data se stáhnou po připojení.'
      : 'Načítám…'));
    return;
  }

  var skupiny = Data.skupinyProDen(stav.den);
  if (skupiny.length === 0) {
    seznam.append(el('p', { className: 'prazdne' }, 'V tento den neplatí žádný návyk.'));
    return;
  }

  skupiny.forEach(function (skupina) {
    var ul = el('ul', { className: 'navyky' });
    var proSkupinu = [];   // plnění návyků → plnění skupiny (vážený průměr podle "vaha")
    skupina.navyky.forEach(function (navyk) {
      var s = Data.stavNavyku(navyk, stav.den, dnesni);
      proSkupinu.push({ vaha: navyk.vaha, plneni: s.plneni });
      ul.append(radekNavyku(navyk, s, stav.den));
    });
    var plneniSkupiny = Pravidla.plneniSkupiny(proSkupinu);
    seznam.append(el('section', { className: 'skupina' },
      el('h2', {}, el('span', {}, skupina.nazev),
        el('span', { className: 'plneni', title: 'Aktuální plnění skupiny (vážený průměr návyků)' },
          textPlneni(plneniSkupiny))),
      ul));
  });
}

/**
 * Řádek návyku se zápisem k danému dni (obrazovka Den i „Na řadě dnes“ v Přehledu):
 * stav = zaškrtávací tlačítko, číslo = rozbalovací detail. s = Data.stavNavyku(navyk, den, dnes).
 */
function radekNavyku(navyk, s, den) {
  return navyk.typ === 'stav' ? radekStav(navyk, s, den) : radekCislo(navyk, s, den);
}

/** CSS třídy řádku: barva dne (zelená / červená / nic) + šedý neplánovaný den (dny_v_tydnu). */
function tridaRadku(s) {
  var trida = 'navyk';
  if (s.splneno === true) trida += ' splneno';
  if (s.splneno === false) trida += ' nesplneno';
  if (!s.planovany) trida += ' neplanovany';
  return trida;
}

/** Plnění 0–1 → "57 %"; nehodnoceno → "–". */
function textPlneni(plneni) {
  return plneni === null ? '–' : Math.round(plneni * 100) + ' %';
}

/**
 * Název návyku + aktuální plnění v % (malým písmem vedle názvu).
 * Chybné nastavení v Sheetu (např. překlep ve sloupci dny) → ⚠ s popisem chyby.
 */
function nazevSPlnenim(navyk, s) {
  var plneni = s.chyby.length > 0
    ? el('span', { className: 'plneni chyba', title: 'Chyba v nastavení (Sheet, list Navyky): ' + s.chyby.join('; ') }, '⚠')
    : el('span', { className: 'plneni', title: 'Aktuální plnění pravidla k tomuto dni' }, textPlneni(s.plneni));
  var poznamka = s.planovany ? null : el('span', { className: 'mimo-plan' }, 'mimo plán');
  return el('span', { className: 'nazev' }, navyk.nazev, plneni, poznamka);
}

/** Řádek stavového návyku: název + jedno zaškrtávací tlačítko (prázdné / ✓ / ✗). */
function radekStav(navyk, s, den) {

  // Podle denní hodnoty: znak v tlačítku, CSS třída (barva) a popis pro čtečky
  var vzhled = s.hodnota === 1 ? { znak: '✓', trida: ' ano', popis: 'splněno' }
             : s.hodnota === 0 ? { znak: '✗', trida: ' ne', popis: 'nesplněno' }
             :                   { znak: '', trida: '', popis: 'nevyplněno' };

  var tlacitko = el('button', {
    className: 'tl-zaskrt' + vzhled.trida,
    title: 'Klepnutím přepnout: nevyplněno → splněno → nesplněno',
    ariaLabel: navyk.nazev + ': ' + vzhled.popis,
    onclick: function () { klikStav(navyk, den); }
  }, vzhled.znak);

  return el('li', { className: tridaRadku(s) },
    el('div', { className: 'radek' },
      nazevSPlnenim(navyk, s),
      tlacitko));
}

/** Řádek číselného návyku: název + denní hodnota; klepnutím se rozbalí detail. */
function radekCislo(navyk, s, den) {
  var jednotka = navyk.jednotka ? ' ' + navyk.jednotka : '';
  var rozbaleno = stav.rozbaleny === navyk.id;

  var hlavni = el('button', {
    className: 'radek radek-cislo',
    onclick: function () {
      stav.rozbaleny = rozbaleno ? null : navyk.id;
      prekresli();
      if (!rozbaleno) {
        var pole = document.querySelector('.detail input');
        if (pole) pole.focus();
      }
    }
  },
    nazevSPlnenim(navyk, s),
    el('span', { className: 'hodnota' },
      s.hodnota === null ? '–' : hezkeCislo(s.hodnota) + jednotka),
    el('span', { className: 'sipka' }, rozbaleno ? '▴' : '▾'));

  var li = el('li', { className: tridaRadku(s) }, hlavni);
  if (rozbaleno) li.append(detailCislo(navyk, s, jednotka, den));
  return li;
}

/** Rozbalený detail: záznamy dne (s ×) + pole pro novou hodnotu k danému dni. */
function detailCislo(navyk, s, jednotka, den) {
  var detail = el('div', { className: 'detail' });

  // Záznamy dne
  if (s.zaznamy.length > 0) {
    var ul = el('ul', { className: 'zaznamy' });
    s.zaznamy.forEach(function (z) {
      ul.append(el('li', {},
        el('span', { className: 'cas' }, hezkyCas(z.zapsano, String(z.datum))),
        el('span', { className: 'hodnota' }, hezkeCislo(Number(z.hodnota)) + jednotka),
        el('button', {
          className: 'tl-zrusit', title: 'Zrušit záznam', ariaLabel: 'Zrušit záznam',
          onclick: function () { zrusZaznam(z); }
        }, '×')));
    });
    detail.append(ul);
  }

  // Jak se záznamy sčítají (ať je jasné, co udělá další zápis)
  var popisAgregace = {
    soucet: 'Hodnoty se za den sčítají.',
    posledni: 'Platí poslední zapsaná hodnota.',
    max: 'Platí nejvyšší hodnota dne.',
    min: 'Platí nejnižší hodnota dne.',
    prumer: 'Platí průměr hodnot dne.'
  }[navyk.agregace_den] || 'Platí poslední zapsaná hodnota.';
  var cil = navyk.splneno_kdyz ? ' Cíl: ' + hezkyCil(navyk.splneno_kdyz) + jednotka + '.' : '';
  detail.append(el('p', { className: 'napoveda' }, popisAgregace + cil));

  // Pole + tlačítko
  var pole = el('input', {
    type: 'text', inputMode: 'decimal', placeholder: 'hodnota' + jednotka,
    autocomplete: 'off',
    onkeydown: function (e) { if (e.key === 'Enter') pridejCislo(navyk, pole, den); }
  });
  pole.dataset.navyk = navyk.id;   // ke kterému návyku pole patří (kvůli obnově po překreslení)
  var text = navyk.agregace_den === 'soucet' ? 'Přidat' : 'Uložit';
  detail.append(el('div', { className: 'zadani' }, pole,
    el('button', { className: 'tl-hlavni', onclick: function () { pridejCislo(navyk, pole, den); } }, text)));

  return detail;
}


// =====================================================================
// Obrazovka „Nastavení“
// =====================================================================

/**
 * Přepne na obrazovku 'den' / 'prehled' / 'detail' / 'nastaveni' a vykreslí ji.
 * Záložky Den / Přehled jsou vidět jen na těch dvou obrazovkách.
 */
function ukazObrazovku(nazev) {
  if (nazev === 'prehled' && stav.obrazovka !== 'prehled' && stav.obrazovka !== 'detail') {
    stav.naRadeDrive = [];   // nový příchod do Přehledu → „Na řadě dnes“ začne znovu
  }
  if (nazev !== stav.obrazovka) stav.rozbaleny = null;
  stav.obrazovka = nazev;
  ['den', 'prehled', 'detail', 'nastaveni'].forEach(function (n) {
    $('obrazovka-' + n).hidden = n !== nazev;
  });
  $('zalozky').hidden = nazev !== 'den' && nazev !== 'prehled';
  $('tab-den').classList.toggle('aktivni', nazev === 'den');
  $('tab-prehled').classList.toggle('aktivni', nazev === 'prehled');
  window.scrollTo(0, 0);
  prekresli();
}

function ukazNastaveni() {
  var n = Api.nactiNastaveni();
  $('vstup-url').value = n.url;
  $('vstup-token').value = n.token;
  $('vysledek-nastaveni').textContent = '';
  ukazObrazovku('nastaveni');
  ukazVerzi();
}

/**
 * Verze appky uložená v telefonu = název schránky Service Workeru ("ht-8e42c28" → "8e42c28").
 * Po nasazení nové verze se tu objeví nová zkratka; appka ji použije při dalším otevření.
 */
async function ukazVerzi() {
  var text = 'není uložená (appka offline nepůjde)';
  try {
    var nazvy = window.caches ? await caches.keys() : [];
    var nazev = nazvy.filter(function (n) { return n.indexOf('ht-') === 0; }).pop();
    if (nazev) text = nazev === 'ht-__VERZE__' ? 'vývojová (PC)' : nazev.slice(3);
  } catch (chyba) { /* jen informativní */ }
  $('verze-appky').textContent = 'Verze appky v telefonu: ' + text;
}

function ukazDen() {
  ukazObrazovku('den');
}

/** Uložit adresu + token a hned ověřit: ping (adresa) → načtení dat (token). */
async function ulozNastaveni() {
  var url = $('vstup-url').value.trim();
  var token = $('vstup-token').value.trim();
  var vysledek = $('vysledek-nastaveni');

  if (!/^https:\/\//.test(url) || token === '') {
    vysledek.textContent = 'Vyplň adresu (začíná https://) i token.';
    return;
  }
  if (stav.pracuji) return;

  // Jiná adresa = jiná tabulka (např. TEST → ostrá). Neodeslané zápisy patří k té staré
  // a do nové se dostat nesmí → zahodit, nebo nic neměnit.
  var zmenaAdresy = url !== Api.nactiNastaveni().url;
  var pocetCekajicich = Data.dejCekajici().length;
  if (zmenaAdresy && pocetCekajicich > 0) {
    var zahodit = confirm('Neodeslané zápisy pro předchozí adresu API: ' + pocetCekajicich + '. ' +
      'Po změně adresy se zahodí (do nové tabulky se nepošlou). Pokračovat?');
    if (!zahodit) {
      vysledek.textContent = 'Nic nezměněno.';
      return;
    }
  }

  nastavPraci(true);
  vysledek.textContent = 'Ověřuji…';
  try {
    await Api.ping(url);                // 1) běží API na té adrese?
    if (zmenaAdresy) Data.zahodCekajici();
    Api.ulozNastaveni(url, token);
    await nactiData(true);              // 2) sedí token? (zároveň načte data)
    vysledek.textContent = '✓ Spojeno: ' + Data.tabulka() + ' (' +
      Data.pocetZaznamu() + ' záznamů).';
  } catch (chyba) {
    vysledek.textContent = '✗ ' + chyba.message;
  } finally {
    nastavPraci(false);
  }
}


// =====================================================================
// Start appky: napojení tlačítek
// =====================================================================

function zmenDen(novy) {
  if (!novy || novy > dnes()) return;
  stav.den = novy;
  stav.rozbaleny = null;
  prekresli();
}

$('tl-den-zpet').onclick = function () { zmenDen(posunDen(stav.den, -1)); };
$('tl-den-vpred').onclick = function () { zmenDen(posunDen(stav.den, 1)); };
$('tl-dnes').onclick = function () { zmenDen(dnes()); };
$('vstup-datum').onchange = function () { zmenDen(this.value); };

$('tl-obnovit').onclick = function () {
  if (stav.obrazovka === 'nastaveni') ukazDen();
  nactiAZobraz(true);
};
$('tl-nastaveni').onclick = ukazNastaveni;
$('tl-zpet').onclick = ukazDen;
$('tab-den').onclick = ukazDen;
$('tab-prehled').onclick = function () { ukazObrazovku('prehled'); };
$('tl-detail-zpet').onclick = function () { ukazObrazovku('prehled'); };
$('tl-ulozit-nastaveni').onclick = ulozNastaveni;

// Návrat do appky (přepnutí z jiné aplikace) → odeslat čekající a dotáhnout nové záznamy
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') synchronizuj();
});

// Telefon hlásí změnu sítě: síť je zpět → synchronizovat; síť zmizela → štítek „offline“
window.addEventListener('online', synchronizuj);
window.addEventListener('offline', function () { nastavOffline(true); });

// Pojistka pro slabý signál / Wi-Fi bez internetu: offline a appka na obrazovce → zkusit každou minutu
setInterval(function () {
  if (stav.offline && navigator.onLine && document.visibilityState === 'visible') synchronizuj();
}, OPAKOVAT_OFFLINE_MS);

// (Dotaz při zavření s neodeslanými zápisy už není potřeba – čekající jsou uložené v telefonu.)

// Když se nepovede uložit do telefonu, ukázat to (appka dál běží, jen data přežijí jen do zavření)
Data.nastavPriChybeUlozeni(function (chyba) { ukazZpravu(chyba.message, true); });

/**
 * Service Worker (sw.js) uloží soubory appky do telefonu → appka se otevře i bez sítě.
 * Prohlížeč ho při každém otevření appky zkontroluje a novou verzi stáhne sám (viz sw.js).
 */
function registrujServiceWorker() {
  if (!('serviceWorker' in navigator)) return;   // starý prohlížeč → appka jen online
  navigator.serviceWorker.register('sw.js').catch(function (chyba) {
    console.error('Service Worker se nepodařilo zaregistrovat:', chyba);
  });
  // Při prvním otevření se soubory ukládají až chvíli po startu → verzi v Nastavení pak obnovit
  navigator.serviceWorker.ready.then(function () {
    if (!$('obrazovka-nastaveni').hidden) ukazVerzi();
  });
}

/**
 * Spuštění appky:
 *  1) z telefonu (IndexedDB) načíst poslední kopii dat a hned ji ukázat,
 *  2) zároveň ze serveru stáhnout jen nové záznamy (↻ se točí), pak překreslit.
 * Bez uložených dat (první spuštění) se stáhne vše.
 */
async function start() {
  var mameKopii = false;
  try {
    mameKopii = await Data.obnovZUloziste();
  } catch (chyba) {
    ukazZpravu('Data v telefonu nejdou načíst (' + chyba.message + '), stahuji ze serveru.', true);
  }
  Db.pozadejOTrvalost().catch(function () { /* jen informativní */ });
  registrujServiceWorker();

  if (!Api.jeNastaveno()) {
    ukazNastaveni();
    return;
  }
  vykresliHlavicku();
  prekresli();
  nactiAZobraz(!mameKopii);
}

start();
