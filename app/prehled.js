/**
 * Habit tracker – obrazovky Přehled a Detail návyku (fáze 7)
 * ----------------------------------------------------------
 * Tady je jen vykreslování. Čísla počítá data.js (Data.prehled, Data.dnyNavyku, Data.detailNavyku)
 * pomocí pravidla.js – stejné výpočty jako listy Denni / Tydny v Sheets.
 * Vše je vždy k dnešku (ne k dni zvolenému na obrazovce Den). Návrh: docs/navrh.md kap. 5c.
 *
 * Používá pomocníky z app.js: $, el, stav, dnes, zTextu, textPlneni, hezkeCislo, hezkyCil,
 * radekNavyku, prekresli, ukazObrazovku.
 * Grafy jsou obyčejné SVG (vektorový obrázek) skládané z čar, obdélníků a textů – bez knihovny.
 */

var PREHLED_TYDNU_GRAF = 12;     // graf trendu: posledních 12 týdnů
var PREHLED_TYDNU_SEZNAM = 8;    // seznam návyků „Týdny %“: posledních 8 týdnů (víc se na šířku telefonu nevejde)
var PREHLED_DNU = 28;            // seznam návyků „Dny ✓✗“: posledních 28 dní
var DETAIL_OBDOBI = [30, 90, 365];


// =====================================================================
// Pomocníci: texty a barvy
// =====================================================================

/**
 * Plnění 0–1 → barva pozadí jako podmíněné formátování v Sheets:
 * 0 % červená → 70 % žlutá → 100 % zelená; nehodnoceno → žádná.
 */
function barvaPlneni(p) {
  if (p === null || p === undefined) return '';
  var cervena = [230, 124, 115], zluta = [255, 214, 102], zelena = [87, 187, 138];
  var od, kam, podil;
  if (p <= 0.7) { od = cervena; kam = zluta; podil = p / 0.7; }
  else          { od = zluta; kam = zelena; podil = (p - 0.7) / 0.3; }
  var rgb = od.map(function (slozka, i) { return Math.round(slozka + (kam[i] - slozka) * podil); });
  return 'rgb(' + rgb.join(',') + ')';
}

/** "2026-12-21" → "21.12." */
function kratkeDatum(text) {
  var c = text.split('-');
  return Number(c[2]) + '.' + Number(c[1]) + '.';
}

/** "2026-12-21" → "21. 12. 2026" */
function celeDatum(text) {
  var c = text.split('-');
  return Number(c[2]) + '. ' + Number(c[1]) + '. ' + c[0];
}

/** Plnění bez mezery před % (do úzkých buněk): 0,57 → "57", nehodnoceno → "" */
function kratkePlneni(p) {
  return p === null || p === undefined ? '' : String(Math.round(p * 100));
}

/** 1 den, 2–4 dny, 5 a víc dní */
function sklonujDny(n) {
  return n === 1 ? '1 den' : (n >= 2 && n <= 4 ? n + ' dny' : n + ' dní');
}

/** Popis pravidla návyku lidsky: „aspoň 1× za 4 dny“, „≥ 8 000 kroků, aspoň 5× za 7 dní“… */
function popisPravidla(navyk) {
  var jednotka = navyk.jednotka ? ' ' + navyk.jednotka : '';
  var cil = navyk.typ !== 'stav' && navyk.splneno_kdyz ? hezkyCil(navyk.splneno_kdyz) + jednotka + ', ' : '';
  var text;
  if (navyk.pravidlo === 'pocet_dni') {
    text = cil + 'aspoň ' + navyk.pocet + '× za ' + sklonujDny(Number(navyk.okno_dni));
  } else if (navyk.pravidlo === 'hodnota_okno') {
    text = 'aspoň ' + hezkeCislo(Number(String(navyk.pocet).replace(',', '.'))) + jednotka +
           ' za ' + sklonujDny(Number(navyk.okno_dni)) + ' (součet)';
  } else if (navyk.pravidlo === 'dny_v_tydnu') {
    text = cil + 'v ' + String(navyk.dny || '').replace(/\s*[,;]\s*/g, ', ');
  } else {
    text = String(navyk.pravidlo || '?');
  }
  if (navyk.nevyplneno_jako === 'vynechat') text += ' · nezapsané dny se nepočítají';
  return text;
}

/** Změna v procentních bodech: ▲ 5 / ▼ 3 / = 0 / – (nehodnoceno) */
function prvekZmeny(nyni, predtim) {
  if (nyni === null || predtim === null) return el('span', { className: 'zmena' }, '–');
  var body = Math.round(nyni * 100) - Math.round(predtim * 100);
  if (body > 0) return el('span', { className: 'zmena lepsi' }, '▲ ' + body);
  if (body < 0) return el('span', { className: 'zmena horsi' }, '▼ ' + (-body));
  return el('span', { className: 'zmena' }, '= 0');
}

/** Buňka s procentem podbarvená škálou (souhrn, tabulka týdnů). */
function bunkaPlneni(p, text) {
  var bunka = el('span', { className: 'bunka-plneni' }, text);
  bunka.style.background = barvaPlneni(p);
  return bunka;
}

/** Čtvereček dne (proužek ✓/✗ a kalendář): zelená / červená / šedá / světlá (mimo plán) / prázdný. */
function tridaDne(den) {
  if (!den || !den.plati) return 'den-ctverec neplati';
  if (den.barva === true) return 'den-ctverec ano';
  if (den.barva === false) return 'den-ctverec ne';
  return den.planovany ? 'den-ctverec nic' : 'den-ctverec mimo';
}

/** Skupina přepínacích tlačítek (segment): moznosti = [{ hodnota, text }]. */
function prepinac(moznosti, aktualni, priVyberu) {
  var obal = el('div', { className: 'prepinac' });
  moznosti.forEach(function (m) {
    obal.append(el('button', {
      className: m.hodnota === aktualni ? 'aktivni' : '',
      onclick: function () { priVyberu(m.hodnota); }
    }, m.text));
  });
  return obal;
}


// =====================================================================
// Grafy (SVG)
// =====================================================================

var SVG_NS = 'http://www.w3.org/2000/svg';

/** Prvek SVG: svg('line', { x1: 0, … }, 'text'). */
function svg(znacka, atributy, text) {
  var prvek = document.createElementNS(SVG_NS, znacka);
  Object.keys(atributy || {}).forEach(function (klic) { prvek.setAttribute(klic, atributy[klic]); });
  if (text !== undefined) prvek.textContent = text;
  return prvek;
}

/** „Hezká“ horní mez osy: 7 340 → 10 000, 8,2 → 10, 1,3 → 2 (1 / 2 / 5 × 10ⁿ). */
function hezkeMaximum(hodnota) {
  if (!(hodnota > 0)) return 1;
  var rad = Math.pow(10, Math.floor(Math.log10(hodnota)));
  var nasobky = [1, 2, 5, 10];
  for (var i = 0; i < nasobky.length; i++) {
    if (hodnota <= nasobky[i] * rad) return nasobky[i] * rad;
  }
  return 10 * rad;
}

/**
 * Rozměry grafu: viewBox 340 × vyska, vlevo místo na popisky osy y, dole na popisky osy x.
 * Graf se roztáhne na šířku obrazovky (CSS width 100 %), poměr stran zůstane.
 */
function rozmeryGrafu(vyska) {
  return { sirka: 340, vyska: vyska, vlevo: 38, vpravo: 16, nahore: 8, dole: 18 };
}

/**
 * Čárový graf plnění 0–100 % (trend po týdnech).
 * popisky – text pod každým bodem osy x (ukáže se každý druhý, od posledního)
 * rady    – [{ hodnoty: [0–1 nebo null], trida: 'celkem' / 'skupina' }]; null = díra v čáře
 */
function grafCar(popisky, rady) {
  var r = rozmeryGrafu(150);
  var plochaX = r.sirka - r.vlevo - r.vpravo, plochaY = r.vyska - r.nahore - r.dole;
  var g = svg('svg', { viewBox: '0 0 ' + r.sirka + ' ' + r.vyska, class: 'graf' });
  function x(i) { return r.vlevo + (popisky.length < 2 ? plochaX / 2 : i * plochaX / (popisky.length - 1)); }
  function y(p) { return r.nahore + plochaY * (1 - p); }

  // Mřížka 0 / 50 / 100 % a čárkovaně 70 % (od 70 % začíná zelená)
  [0, 0.5, 1].forEach(function (p) {
    g.append(svg('line', { x1: r.vlevo, x2: r.sirka - r.vpravo, y1: y(p), y2: y(p), class: 'mrizka' }));
    g.append(svg('text', { x: r.vlevo - 4, y: y(p) + 4, class: 'osa', 'text-anchor': 'end' }, Math.round(p * 100) + ' %'));
  });
  g.append(svg('line', { x1: r.vlevo, x2: r.sirka - r.vpravo, y1: y(0.7), y2: y(0.7), class: 'mrizka hranice' }));
  popisky.forEach(function (text, i) {
    if ((popisky.length - 1 - i) % 2 !== 0) return;
    g.append(svg('text', { x: x(i), y: r.vyska - 4, class: 'osa', 'text-anchor': 'middle' }, text));
  });

  // Čáry: null přeruší čáru (týden, kdy nic nebylo hodnoceno)
  rady.forEach(function (rada) {
    var cesta = '', navazat = false, body = [];
    rada.hodnoty.forEach(function (p, i) {
      if (p === null) { navazat = false; return; }
      cesta += (navazat ? ' L ' : ' M ') + x(i).toFixed(1) + ' ' + y(p).toFixed(1);
      navazat = true;
      body.push(svg('circle', { cx: x(i), cy: y(p), r: 2.5, class: 'bod ' + rada.trida }));
    });
    if (cesta) g.append(svg('path', { d: cesta, class: 'cara ' + rada.trida }));
    body.forEach(function (b) { g.append(b); });
  });
  return g;
}

/**
 * Sloupcový graf (detail návyku).
 *   hodnoty  – výška sloupců [číslo nebo null]
 *   barvy    – CSS třída nebo barva každého sloupce (volitelné): { trida: [...] } nebo { barva: [...] }
 *   cara     – volitelně čára přes sloupce (průměr 7 dní) [číslo nebo null]
 *   cil      – volitelně vodorovná čárkovaná čára (cíl za den)
 *   maximum  – horní mez osy y (jinak podle dat)
 *   format   – funkce číslo → text popisku osy y
 *   popisky  – [{ index, text }] pod osou x
 */
function grafSloupcu(n) {
  var r = rozmeryGrafu(140);
  var plochaX = r.sirka - r.vlevo - r.vpravo, plochaY = r.vyska - r.nahore - r.dole;
  var g = svg('svg', { viewBox: '0 0 ' + r.sirka + ' ' + r.vyska, class: 'graf' });

  var nejvic = 0;
  n.hodnoty.concat(n.cara || [], [n.cil]).forEach(function (v) { if (v !== null && v !== undefined && v > nejvic) nejvic = v; });
  var maximum = n.maximum || hezkeMaximum(nejvic);
  function y(v) { return r.nahore + plochaY * (1 - Math.min(v, maximum) / maximum); }
  var krok = plochaX / Math.max(1, n.hodnoty.length);
  function x(i) { return r.vlevo + i * krok; }

  [0, 0.5, 1].forEach(function (podil) {
    g.append(svg('line', { x1: r.vlevo, x2: r.sirka - r.vpravo, y1: y(maximum * podil), y2: y(maximum * podil), class: 'mrizka' }));
    g.append(svg('text', { x: r.vlevo - 4, y: y(maximum * podil) + 4, class: 'osa', 'text-anchor': 'end' }, n.format(maximum * podil)));
  });
  (n.popisky || []).forEach(function (p) {
    g.append(svg('text', { x: x(p.index) + krok / 2, y: r.vyska - 4, class: 'osa', 'text-anchor': 'middle' }, p.text));
  });

  // Sloupce: mezera mezi nimi jen když jsou dost široké
  var mezera = krok > 4 ? Math.min(2, krok * 0.2) : 0;
  n.hodnoty.forEach(function (v, i) {
    if (v === null || v === undefined || v <= 0) return;
    var sloupec = svg('rect', { x: x(i) + mezera / 2, y: y(v), width: Math.max(0.5, krok - mezera),
                                height: r.nahore + plochaY - y(v), class: 'sloupec' });
    if (n.tridy && n.tridy[i]) sloupec.setAttribute('class', 'sloupec ' + n.tridy[i]);
    if (n.barvy && n.barvy[i]) sloupec.style.fill = n.barvy[i];
    g.append(sloupec);
  });

  if (n.cara) {
    var cesta = '', navazat = false;
    n.cara.forEach(function (v, i) {
      if (v === null) { navazat = false; return; }
      cesta += (navazat ? ' L ' : ' M ') + (x(i) + krok / 2).toFixed(1) + ' ' + y(v).toFixed(1);
      navazat = true;
    });
    if (cesta) g.append(svg('path', { d: cesta, class: 'cara prumer' }));
  }
  if (n.cil !== null && n.cil !== undefined) {
    g.append(svg('line', { x1: r.vlevo, x2: r.sirka - r.vpravo, y1: y(n.cil), y2: y(n.cil), class: 'cara cil' }));
  }
  return g;
}


// =====================================================================
// Obrazovka „Přehled“
// =====================================================================

function vykresliPrehled() {
  var obsah = $('prehled');
  obsah.replaceChildren();
  if (!Data.maData()) {
    obsah.append(el('p', { className: 'prazdne' },
      stav.offline ? 'Offline – data se stáhnou po připojení.' : 'Zatím nejsou data (Nastavení ⚙ / ↻).'));
    return;
  }
  var dnesni = dnes();
  var p = Data.prehled(dnesni, PREHLED_TYDNU_GRAF);
  obsah.append(
    blokNaRade(p, dnesni),
    blokSouhrn(p),
    blokGraf(p),
    blokNavyky(p, dnesni));
}

/** Nadpis bloku s volitelnou poznámkou vpravo. */
function nadpisBloku(text, poznamka) {
  return el('h2', {}, el('span', {}, text), poznamka ? el('span', { className: 'poznamka' }, poznamka) : null);
}

/**
 * P3 Na řadě dnes: návyky, kterým dnešní splnění zvedne %. Zapisuje se přímo tady
 * (stejné řádky jako na obrazovce Den, zápis vždy k dnešku).
 * Návyk, který v seznamu jednou byl, zůstane až do odchodu z Přehledu, i když ho splníš
 * → vidíš, že se to povedlo, a jde to vrátit. Pořadí se mezitím nemění (řádky neuskakují).
 */
function blokNaRade(p, dnesni) {
  var podleId = {};
  p.naRade.forEach(function (r) {
    podleId[r.navyk.id] = r;
    if (stav.naRadeDrive.indexOf(r.navyk.id) < 0) stav.naRadeDrive.push(r.navyk.id);
  });

  var ul = el('ul', { className: 'navyky' });
  stav.naRadeDrive.forEach(function (id) {
    var navyk = Data.najdiNavyk(id);
    if (!navyk || !Pravidla.platiVDen(navyk, dnesni)) return;
    var s = Data.stavNavyku(navyk, dnesni, dnesni);
    var li = radekNavyku(navyk, s, dnesni);
    var r = podleId[id];
    if (r) {
      var texty = [];
      if (r.chybi !== null) {
        texty.push('chybí ' + hezkeCislo(Math.round(r.chybi * 100) / 100) + (navyk.jednotka ? ' ' + navyk.jednotka : ''));
      }
      texty.push('→ ' + textPlneni(r.plneniS));
      var info = el('span', { className: 'na-rade-info' + (r.hrozi ? ' hrozi' : '') },
        (r.hrozi ? 'bez dneška klesne · ' : '') + texty.join(' · '));
      li.querySelector('.nazev').append(info);
    }
    ul.append(li);
  });

  var blok = el('section', { className: 'blok' }, nadpisBloku('Na řadě dnes'));
  if (ul.children.length === 0) {
    blok.append(el('p', { className: 'napoveda' }, 'Nic – dnešek nemá co zlepšit ✓'));
  } else {
    blok.append(ul);
  }
  return blok;
}

/** P1 Souhrn: Celkem + skupiny; klepnutí na skupinu → její čára v grafu. */
function blokSouhrn(p) {
  var posledni = PREHLED_TYDNU_GRAF - 1;   // index běžícího týdne
  var tabulka = el('div', { className: 'souhrn' },
    el('div', { className: 'radek-souhrnu zahlavi' },
      el('span', {}, ''), el('span', {}, 'Teď'), el('span', {}, 'Tento t.'),
      el('span', {}, 'Minulý t.'), el('span', {}, 'Změna')));

  function radek(nazev, data, skupina) {
    var trida = 'radek-souhrnu' + (skupina === null ? ' celkem' : '') +
                (skupina !== null && stav.skupinaVGrafu === skupina ? ' vybrany' : '');
    var tlacitko = el('button', {
      className: trida,
      title: skupina === null ? '' : 'Klepnutím ukázat / skrýt skupinu v grafu',
      onclick: function () {
        if (skupina === null) return;
        stav.skupinaVGrafu = stav.skupinaVGrafu === skupina ? null : skupina;
        prekresli();
      }
    },
      el('span', { className: 'nazev-souhrnu' }, nazev),
      bunkaPlneni(data.ted, textPlneni(data.ted)),
      bunkaPlneni(data.tydny[posledni], textPlneni(data.tydny[posledni])),
      bunkaPlneni(data.tydny[posledni - 1], textPlneni(data.tydny[posledni - 1])),
      prvekZmeny(data.tydny[posledni], data.tydny[posledni - 1]));
    tabulka.append(tlacitko);
  }
  radek('Celkem', p.celkem, null);
  p.skupiny.forEach(function (s) { radek(s.nazev, s, s.nazev); });

  return el('section', { className: 'blok' }, nadpisBloku('Souhrn', 'změna = tento − minulý týden'), tabulka);
}

/** P5 Graf trendu: Celkem + klepnutá skupina, 12 týdnů. */
function blokGraf(p) {
  var rady = [{ hodnoty: p.celkem.tydny, trida: 'celkem' }];
  var legenda = [el('span', { className: 'legenda celkem' }, 'Celkem')];
  var skupina = p.skupiny.filter(function (s) { return s.nazev === stav.skupinaVGrafu; })[0];
  if (skupina) {
    rady.push({ hodnoty: skupina.tydny, trida: 'skupina' });
    legenda.push(el('span', { className: 'legenda skupina' }, skupina.nazev));
  } else {
    legenda.push(el('span', { className: 'napoveda' }, 'skupinu přidáš klepnutím v souhrnu'));
  }
  var graf = grafCar(p.tydny.map(kratkeDatum), rady);
  var legendy = el('div', { className: 'legendy' });
  legenda.forEach(function (prvek) { legendy.append(prvek); });
  return el('section', { className: 'blok' },
    nadpisBloku('Trend po týdnech', PREHLED_TYDNU_GRAF + ' týdnů'),
    el('div', { className: 'karta-grafu' }, graf, legendy));
}

/** P2 + P4: seznam návyků s přepínačem Týdny % / Dny ✓✗; klepnutí na návyk → detail. */
function blokNavyky(p, dnesni) {
  var blok = el('section', { className: 'blok' },
    nadpisBloku('Návyky'),
    prepinac([{ hodnota: 'tydny', text: 'Týdny %' }, { hodnota: 'dny', text: 'Dny ✓✗' }], stav.pohled,
      function (hodnota) { stav.pohled = hodnota; prekresli(); }));

  var tydny = p.tydny.slice(-PREHLED_TYDNU_SEZNAM);
  var odDne = Pravidla.posunDatum(dnesni, -(PREHLED_DNU - 1));
  var prvniTyden = PREHLED_TYDNU_GRAF - PREHLED_TYDNU_SEZNAM;   // index prvního zobrazeného týdne

  // Záhlaví sloupců
  if (stav.pohled === 'tydny') {
    var zahlavi = el('div', { className: 'radek-tydnu zahlavi' }, el('span', { className: 'nazev-navyku' }, 'týden od'));
    tydny.forEach(function (t) { zahlavi.append(el('span', { className: 'bunka-zahlavi' }, kratkeDatum(t))); });
    blok.append(zahlavi);
  } else {
    blok.append(el('p', { className: 'napoveda' }, 'Posledních ' + PREHLED_DNU + ' dní, vpravo dnes. ' +
      'Zelená ✓, červená ✗, šedá nezapsáno, světlá mimo plán.'));
  }

  // Po skupinách jako na obrazovce Den: skupina v pořadí prvního výskytu v listu Navyky, pod ní všechny její návyky
  var poSkupinach = [];
  p.skupiny.forEach(function (s) {
    p.navyky.forEach(function (r) { if (r.skupina === s.nazev) poSkupinach.push(r); });
  });

  var posledniSkupina = null;
  poSkupinach.forEach(function (r) {
    if (r.skupina !== posledniSkupina) {
      blok.append(el('h3', { className: 'skupina-nadpis' }, r.skupina));
      posledniSkupina = r.skupina;
    }
    var ukonceny = r.navyk.platny_do && String(r.navyk.platny_do) < dnesni;
    var nazev = el('span', { className: 'nazev-navyku' + (ukonceny ? ' ukonceny' : '') },
      r.navyk.nazev + (ukonceny ? ' (do ' + kratkeDatum(String(r.navyk.platny_do)) + ')' : ''));
    if (r.chyby.length > 0) nazev.append(el('span', { className: 'plneni chyba', title: r.chyby.join('; ') }, ' ⚠'));

    var radek;
    if (stav.pohled === 'tydny') {
      radek = el('button', { className: 'radek-tydnu' }, nazev);
      r.tydny.slice(prvniTyden).forEach(function (plneni) {
        radek.append(bunkaPlneni(plneni, kratkePlneni(plneni)));
      });
    } else {
      var prouzek = el('span', { className: 'prouzek' });
      Data.dnyNavyku(r.navyk, odDne, dnesni, dnesni).forEach(function (den) {
        var ctverec = el('span', { className: tridaDne(den) });
        if (Pravidla.denVTydnu(den.datum) === 0) ctverec.classList.add('pondeli');   // mezera mezi týdny
        prouzek.append(ctverec);
      });
      radek = el('button', { className: 'radek-dnu' }, nazev, prouzek);
    }
    radek.title = 'Detail návyku';
    radek.onclick = function () {
      stav.detailNavyk = r.navyk.id;
      ukazObrazovku('detail');
    };
    blok.append(radek);
  });
  return blok;
}


// =====================================================================
// Obrazovka „Detail návyku“
// =====================================================================

function vykresliDetail() {
  var obsah = $('detail-navyku');
  obsah.replaceChildren();
  var navyk = Data.najdiNavyk(stav.detailNavyk);
  if (!navyk) {                      // návyk mezitím zmizel ze Sheetu
    $('detail-nazev').textContent = '';
    obsah.append(el('p', { className: 'prazdne' }, 'Návyk nenalezen.'));
    return;
  }
  var dnesni = dnes();
  var d = Data.detailNavyku(navyk, dnesni, stav.obdobi);
  var jednotka = navyk.jednotka ? ' ' + navyk.jednotka : '';
  var jeCislo = navyk.typ !== 'stav';

  $('detail-nazev').textContent = navyk.nazev;
  var platnost = (navyk.platny_od ? 'od ' + celeDatum(String(navyk.platny_od)) : '') +
                 (navyk.platny_do ? ' do ' + celeDatum(String(navyk.platny_do)) : '');
  obsah.append(el('p', { className: 'napoveda' },
    String(navyk.skupina || '') + ' · ' + popisPravidla(navyk) + (platnost ? ' · ' + platnost : '')));

  obsah.append(prepinac(DETAIL_OBDOBI.map(function (n) { return { hodnota: n, text: n + ' dní' }; }), stav.obdobi,
    function (hodnota) { stav.obdobi = hodnota; prekresli(); }));

  // --- Ukazatele ---
  function ukazatel(popis, hodnota, p) {
    var h = el('span', { className: 'ukazatel-hodnota' }, hodnota);
    if (p !== undefined) h.style.background = barvaPlneni(p);
    return el('div', { className: 'ukazatel' }, h, el('span', { className: 'ukazatel-popis' }, popis));
  }
  var ukazatele = el('div', { className: 'ukazatele' },
    ukazatel('Teď', textPlneni(d.ted), d.ted),
    ukazatel('Tento týden', textPlneni(d.tentoTyden), d.tentoTyden),
    ukazatel('Minulý týden', textPlneni(d.minulyTyden), d.minulyTyden),
    ukazatel('Splněno dní', d.splnenoDni + ' z ' + d.hodnocenoDni));
  if (jeCislo) {
    ukazatele.append(ukazatel('Průměr za den', d.prumer === null ? '–' : hezkeCislo(Math.round(d.prumer * 10) / 10) + jednotka));
  }
  obsah.append(ukazatele);

  if (d.dny.length === 0) {
    obsah.append(el('p', { className: 'prazdne' }, 'V tomto období návyk neplatil.'));
    return;
  }

  // --- Graf denních hodnot + průměr 7 dní + cíl ---
  var popiskyDni = [0, Math.floor((d.dny.length - 1) / 2), d.dny.length - 1]
    .filter(function (i, poradi, pole) { return pole.indexOf(i) === poradi; })
    .map(function (i) { return { index: i, text: kratkeDatum(d.dny[i].datum) }; });
  obsah.append(el('section', { className: 'blok-detail' },
    el('h3', {}, jeCislo ? 'Hodnota za den' : 'Splněno za den'),
    el('div', { className: 'karta-grafu' },
      grafSloupcu({
        hodnoty: d.dny.map(function (den) { return den.hodnota; }),
        tridy: d.dny.map(function (den) { return den.barva === true ? 'ano' : den.barva === false ? 'ne' : ''; }),
        cara: d.dny.map(function (den) { return den.prumer7; }),
        cil: d.cil,
        maximum: jeCislo ? null : 1,
        format: function (v) { return jeCislo ? hezkeCislo(v) : Math.round(v * 100) + ' %'; },
        popisky: popiskyDni
      }),
      el('div', { className: 'legendy' },
        el('span', { className: 'legenda prumer' }, jeCislo ? 'průměr 7 dní' : 'podíl splněných za 7 dní'),
        d.cil !== null ? el('span', { className: 'legenda cil' },
          'cíl za den ' + hezkeCislo(Math.round(d.cil * 100) / 100) + (jeCislo ? jednotka : '')) : null))));

  // --- Graf týdnů ---
  var krokPopisku = Math.max(1, Math.ceil(d.tydny.length / 5));
  obsah.append(el('section', { className: 'blok-detail' },
    el('h3', {}, 'Plnění po týdnech'),
    el('div', { className: 'karta-grafu' },
      grafSloupcu({
        hodnoty: d.tydny.map(function (t) { return t.plneni; }),
        barvy: d.tydny.map(function (t) { return barvaPlneni(t.plneni); }),
        maximum: 1,
        format: function (v) { return Math.round(v * 100) + ' %'; },
        popisky: d.tydny.map(function (t, i) { return { index: i, text: kratkeDatum(t.od) }; })
          .filter(function (p, i) { return (d.tydny.length - 1 - i) % krokPopisku === 0; })
      }))));

  obsah.append(kalendar(d, dnesni));
}

/**
 * Kalendář ✓/✗: řádek = týden (nejnovější nahoře), sloupce Po–Ne.
 * Klepnutí na den → obrazovka Den s tím dnem (oprava zápisu).
 */
function kalendar(d, dnesni) {
  var podleData = {};
  d.dny.forEach(function (den) { podleData[den.datum] = den; });

  var mrizka = el('div', { className: 'kalendar' }, el('span', {}, ''));
  ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'].forEach(function (n) {
    mrizka.append(el('span', { className: 'kalendar-zahlavi' }, n));
  });
  for (var t = Pravidla.pondeli(d.do); t >= Pravidla.pondeli(d.od); t = Pravidla.posunDatum(t, -7)) {
    mrizka.append(el('span', { className: 'kalendar-tyden' }, kratkeDatum(t)));
    for (var i = 0; i < 7; i++) {
      var datum = Pravidla.posunDatum(t, i);
      var den = podleData[datum];
      if (!den) {
        mrizka.append(el('span', { className: 'den-ctverec neplati' }));
        continue;
      }
      mrizka.append(el('button', {
        className: tridaDne(den) + (datum === dnesni ? ' dnes' : ''),
        title: celeDatum(datum) + (den.hodnota !== null ? ': ' + hezkeCislo(den.hodnota) : ''),
        ariaLabel: celeDatum(datum),
        onclick: (function (vybrany) {
          return function () { stav.den = vybrany; ukazObrazovku('den'); };
        })(datum)
      }));
    }
  }
  return el('section', { className: 'blok-detail' },
    el('h3', {}, 'Kalendář'),
    el('p', { className: 'napoveda' }, 'Zelená ✓, červená ✗, šedá nezapsáno, světlá mimo plán. Klepnutím na den ho otevřeš k úpravě.'),
    mrizka);
}
