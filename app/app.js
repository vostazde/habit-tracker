/**
 * Habit tracker – obrazovky a ovládání
 * -------------------------------------
 * Používá:  Api  (api.js)  – volání serveru
 *           Data (data.js) – data v paměti + výpočty denního stavu
 *
 * Princip: kdykoli se něco změní (jiný den, nový záznam, načtení), zavolá se
 * vykresliDen(), která celý seznam návyků postaví znovu podle aktuálních dat.
 * Je to jednoduché a pro 10–30 návyků dost rychlé.
 */

// ----- Stav obrazovky -----
var stav = {
  den: dnes(),        // zvolený den "RRRR-MM-DD"
  rozbaleny: null,    // id číselného návyku s rozbaleným detailem (nebo null)
  pracuji: false      // právě běží požadavek na server (odesílání / načítání) → další počká
};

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


// =====================================================================
// Načtení dat ze serveru
// =====================================================================

/**
 * vse = true  → stáhnout všechno znovu (start appky, tlačítko ↻)
 * vse = false → jen nové záznamy od posledního načtení (přírůstkově)
 */
async function nactiData(vse) {
  var od = 0, posledniId = '';
  if (!vse) {
    var p = Data.pozice();
    od = p.od;
    posledniId = p.posledniId;
  }
  var odpoved = await Api.nacti(od, posledniId);
  Data.prijmiNacteni(odpoved);
  vykresliHlavicku();
}

/**
 * Načte data s indikací práce a chybovou zprávou (pro start a tlačítko ↻).
 * Nejdřív odešle čekající zápisy, ať je Sheet aktuální.
 */
async function nactiAZobraz(vse) {
  await odesliCekajici();
  if (stav.pracuji) {
    ukazZpravu('Právě probíhá komunikace se serverem, zkus to za chvíli.', true);
    return;
  }
  nastavPraci(true);
  try {
    await nactiData(vse);
    if (vse) ukazZpravu('Načteno: ' + Data.pocetZaznamu() + ' záznamů');
  } catch (chyba) {
    ukazZpravu(chyba.message, true);
    if (chyba.kod === 'spatny_token') ukazNastaveni();
  } finally {
    nastavPraci(false);
    vykresliHlavicku();
    vykresliDen();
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
  vykresliDen();
  odesliCekajici();
}

/**
 * Odešle čekající záznamy na server. Najednou běží vždy jen jedno odesílání
 * a záznamy jdou v pořadí, v jakém vznikly (rušicí záznam musí dorazit až po rušeném).
 * Co přibude během odesílání, pošle se v dalším kole smyčky.
 * Fáze 4: totéž, jen čekající budou v IndexedDB a odesílání se spustí i po obnovení sítě.
 */
async function odesliCekajici() {
  if (stav.pracuji) return;                       // už se odesílá / načítá → vezme to to kolo
  if (Data.dejCekajici().length === 0) return;
  nastavPraci(true);
  vykresliHlavicku();
  try {
    while (Data.dejCekajici().length > 0) {
      var davka = Data.dejCekajici().slice(0, 500);   // API bere max. 500 záznamů najednou
      var odpoved = await Api.zapis(davka);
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
    // Záznamy zůstanou mezi čekajícími a odešlou se při dalším zápisu nebo ↻
    ukazZpravu('Neodesláno (' + Data.dejCekajici().length + '): ' + chyba.message +
      ' Zkusím znovu při dalším zápisu nebo ↻.', true);
  } finally {
    nastavPraci(false);
    vykresliHlavicku();
    vykresliDen();
  }
}

/**
 * Stavový návyk: klepnutí na zaškrtávací tlačítko. Stavy se točí dokola:
 *   nevyplněno → ✓ splněno (1) → ✗ nesplněno (0) → nevyplněno → …
 */
function klikStav(navyk) {
  var s = Data.stavNavyku(navyk, stav.den);
  if (s.hodnota === null) {
    zapis([Data.novyZaznam(navyk.id, stav.den, 1)]);
  } else if (s.hodnota === 1) {
    zapis([Data.novyZaznam(navyk.id, stav.den, 0)]);
  } else {
    // Z ✗ zpět na nevyplněno = zrušit všechny platné záznamy dne
    zapis(s.zaznamy.map(Data.rusiciZaznam));
  }
}

/** Číselný návyk: uložit hodnotu z pole. */
function pridejCislo(navyk, pole) {
  var hodnota = prectiCislo(pole.value);
  if (hodnota === null) {
    ukazZpravu('Zadej číslo (např. 7,5).', true);
    pole.focus();
    return;
  }
  pole.value = '';   // vyprázdnit, ať se hodnota po překreslení neobnoví (viz vykresliDen)
  zapis([Data.novyZaznam(navyk.id, stav.den, hodnota)]);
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

  // Kolik zápisů ještě nedorazilo na server
  var pocet = Data.dejCekajici().length;
  var cekani = $('stav-odesilani');
  cekani.hidden = pocet === 0;
  cekani.textContent = stav.pracuji ? 'odesílám ' + pocet + '…' : 'neodesláno: ' + pocet;
  cekani.classList.toggle('chyba', !stav.pracuji);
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
  // Rozepsané číslo v rozbaleném detailu si zapamatovat: překreslení může přijít
  // kdykoli (dokončené odesílání na pozadí) a nesmí smazat, co právě píšeš.
  var starePole = document.querySelector('.detail input');
  var rozepsano = starePole ? { navyk: starePole.dataset.navyk, text: starePole.value,
                                fokus: document.activeElement === starePole } : null;

  var seznam = $('seznam-navyku');
  seznam.replaceChildren();   // smazat starý obsah

  if (!Data.maData()) {
    seznam.append(el('p', { className: 'prazdne' },
      Api.jeNastaveno() ? 'Načítám…' : 'Nejdřív zadej adresu API a token v Nastavení (⚙).'));
    return;
  }

  var skupiny = Data.skupinyProDen(stav.den);
  if (skupiny.length === 0) {
    seznam.append(el('p', { className: 'prazdne' }, 'V tento den neplatí žádný návyk.'));
    return;
  }

  skupiny.forEach(function (skupina) {
    var ul = el('ul', { className: 'navyky' });
    skupina.navyky.forEach(function (navyk) {
      ul.append(navyk.typ === 'stav' ? radekStav(navyk) : radekCislo(navyk));
    });
    seznam.append(el('section', { className: 'skupina' },
      el('h2', {}, skupina.nazev), ul));
  });

  // Vrátit rozepsané číslo (jen když je rozbalený pořád stejný návyk)
  var novePole = document.querySelector('.detail input');
  if (rozepsano && novePole && novePole.dataset.navyk === rozepsano.navyk) {
    novePole.value = rozepsano.text;
    if (rozepsano.fokus) novePole.focus();
  }
}

/** CSS třída podle splnění: zelená / červená / nic. */
function tridaSplneni(splneno) {
  if (splneno === true) return ' splneno';
  if (splneno === false) return ' nesplneno';
  return '';
}

/** Řádek stavového návyku: název + jedno zaškrtávací tlačítko (prázdné / ✓ / ✗). */
function radekStav(navyk) {
  var s = Data.stavNavyku(navyk, stav.den);

  // Podle denní hodnoty: znak v tlačítku, CSS třída (barva) a popis pro čtečky
  var vzhled = s.hodnota === 1 ? { znak: '✓', trida: ' ano', popis: 'splněno' }
             : s.hodnota === 0 ? { znak: '✗', trida: ' ne', popis: 'nesplněno' }
             :                   { znak: '', trida: '', popis: 'nevyplněno' };

  var tlacitko = el('button', {
    className: 'tl-zaskrt' + vzhled.trida,
    title: 'Klepnutím přepnout: nevyplněno → splněno → nesplněno',
    ariaLabel: navyk.nazev + ': ' + vzhled.popis,
    onclick: function () { klikStav(navyk); }
  }, vzhled.znak);

  return el('li', { className: 'navyk' + tridaSplneni(s.splneno) },
    el('div', { className: 'radek' },
      el('span', { className: 'nazev' }, navyk.nazev),
      tlacitko));
}

/** Řádek číselného návyku: název + denní hodnota; klepnutím se rozbalí detail. */
function radekCislo(navyk) {
  var s = Data.stavNavyku(navyk, stav.den);
  var jednotka = navyk.jednotka ? ' ' + navyk.jednotka : '';
  var rozbaleno = stav.rozbaleny === navyk.id;

  var hlavni = el('button', {
    className: 'radek radek-cislo',
    onclick: function () {
      stav.rozbaleny = rozbaleno ? null : navyk.id;
      vykresliDen();
      if (!rozbaleno) {
        var pole = document.querySelector('.detail input');
        if (pole) pole.focus();
      }
    }
  },
    el('span', { className: 'nazev' }, navyk.nazev),
    el('span', { className: 'hodnota' },
      s.hodnota === null ? '–' : hezkeCislo(s.hodnota) + jednotka),
    el('span', { className: 'sipka' }, rozbaleno ? '▴' : '▾'));

  var li = el('li', { className: 'navyk' + tridaSplneni(s.splneno) }, hlavni);
  if (rozbaleno) li.append(detailCislo(navyk, s, jednotka));
  return li;
}

/** Rozbalený detail: záznamy dne (s ×) + pole pro novou hodnotu. */
function detailCislo(navyk, s, jednotka) {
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
    onkeydown: function (e) { if (e.key === 'Enter') pridejCislo(navyk, pole); }
  });
  pole.dataset.navyk = navyk.id;   // ke kterému návyku pole patří (kvůli obnově po překreslení)
  var text = navyk.agregace_den === 'soucet' ? 'Přidat' : 'Uložit';
  detail.append(el('div', { className: 'zadani' }, pole,
    el('button', { className: 'tl-hlavni', onclick: function () { pridejCislo(navyk, pole); } }, text)));

  return detail;
}


// =====================================================================
// Obrazovka „Nastavení“
// =====================================================================

function ukazNastaveni() {
  var n = Api.nactiNastaveni();
  $('vstup-url').value = n.url;
  $('vstup-token').value = n.token;
  $('vysledek-nastaveni').textContent = '';
  $('obrazovka-den').hidden = true;
  $('obrazovka-nastaveni').hidden = false;
}

function ukazDen() {
  $('obrazovka-nastaveni').hidden = true;
  $('obrazovka-den').hidden = false;
  vykresliDen();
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
  nastavPraci(true);
  vysledek.textContent = 'Ověřuji…';
  try {
    await Api.ping(url);                // 1) běží API na té adrese?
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
  vykresliDen();
}

$('tl-den-zpet').onclick = function () { zmenDen(posunDen(stav.den, -1)); };
$('tl-den-vpred').onclick = function () { zmenDen(posunDen(stav.den, 1)); };
$('tl-dnes').onclick = function () { zmenDen(dnes()); };
$('vstup-datum').onchange = function () { zmenDen(this.value); };

$('tl-obnovit').onclick = function () { ukazDen(); nactiAZobraz(true); };
$('tl-nastaveni').onclick = ukazNastaveni;
$('tl-zpet').onclick = ukazDen;
$('tl-ulozit-nastaveni').onclick = ulozNastaveni;

// Návrat do appky (přepnutí z jiné aplikace) → odeslat čekající a dotáhnout nové záznamy
// (nastavPraci: načítání a odesílání nesmí běžet současně, jinak by se záznam do kopie dostal dvakrát)
document.addEventListener('visibilitychange', async function () {
  if (document.visibilityState !== 'visible' || !Data.maData()) return;
  await odesliCekajici();
  if (stav.pracuji) return;
  nastavPraci(true);
  try {
    await nactiData(false);
  } catch (chyba) {
    // bez sítě nevadí, zkusí se příště
  } finally {
    nastavPraci(false);
    vykresliHlavicku();
    vykresliDen();
  }
  odesliCekajici();   // co se mezitím naklikalo
});

// Zavření / obnovení stránky s neodeslanými zápisy → prohlížeč se zeptá, jestli opravdu odejít
// (fáze 3 drží čekající jen v paměti; fáze 4 je uloží do IndexedDB)
window.addEventListener('beforeunload', function (e) {
  if (Data.dejCekajici().length > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// První spuštění
if (Api.jeNastaveno()) {
  vykresliDen();
  nactiAZobraz(true);
} else {
  ukazNastaveni();
}
