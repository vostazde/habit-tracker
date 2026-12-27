/**
 * Simulace Apps Scriptu pro test přepočtu (apps-script/prepocet.js + listy.js + app/pravidla.js).
 * --------------------------------------------------------------------------------------------
 * Apps Script běží jen u Googlu. Tady místo něj podstrčíme „náhradní“ SpreadsheetApp, Utilities
 * a LockService (tzv. mock): tabulka je jen pole v paměti. Tím se ověří, že prepocet.js:
 *   - čte Navyky a Zaznamy přes listy.js,
 *   - zapíše do Denni a Tydny přesně řádky z pravidla.js (data převede na pořadová čísla),
 *   - upraví velikost listu (zmenšení i zvětšení), nastaví formáty, hlavičku, poznámku, ochranu.
 * Nemůže ověřit chování skutečného Googlu (formáty, spouštěče, oprávnění) → to až v testovacím Sheetu.
 * Data jsou vymyšlená.
 */

// ---------------------------------------------------------------------
// Mock: list a tabulka v paměti
// ---------------------------------------------------------------------
function MockList(nazev, data) {
  this.nazev = nazev;
  this.data = data || [[]];          // 2D pole hodnot (řádky × sloupce)
  this.maxRadku = Math.max(this.data.length, 1000);
  this.maxSloupcu = Math.max(this.data[0].length, 26);
  this.formaty = {};                 // "sloupec" → formát (zjednodušeně za celý sloupec)
  this.poznamky = {};
  this.ukotveno = 0;
  this.ochrana = null;
}
MockList.prototype.bunka = function (r, s) { return (this.data[r - 1] || [])[s - 1]; };
MockList.prototype.getLastRow = function () {
  for (var r = this.data.length; r >= 1; r--) {
    if (this.data[r - 1].some(function (h) { return h !== '' && h !== undefined; })) return r;
  }
  return 0;
};
MockList.prototype.getLastColumn = function () { return this.data[0].length; };
MockList.prototype.getMaxRows = function () { return this.maxRadku; };
MockList.prototype.getMaxColumns = function () { return this.maxSloupcu; };
MockList.prototype.getDataRange = function () { return this.getRange(1, 1, this.getLastRow(), this.getLastColumn()); };
MockList.prototype.clearContents = function () { this.data = [[]]; };
MockList.prototype.insertRowsAfter = function (po, kolik) { this.maxRadku += kolik; };
MockList.prototype.deleteRows = function (od, kolik) {
  if (od + kolik - 1 > this.maxRadku) throw new Error('deleteRows mimo list');
  this.maxRadku -= kolik;
};
MockList.prototype.insertColumnsAfter = function (po, kolik) { this.maxSloupcu += kolik; };
MockList.prototype.deleteColumns = function (od, kolik) {
  if (od + kolik - 1 > this.maxSloupcu) throw new Error('deleteColumns mimo list');
  this.maxSloupcu -= kolik;
};
MockList.prototype.setFrozenRows = function (n) { this.ukotveno = n; };
MockList.prototype.protect = function () {
  var list = this;
  list.ochrana = {};
  return {
    setDescription: function (t) { list.ochrana.popis = t; return this; },
    setWarningOnly: function (b) { list.ochrana.jenVarovani = b; return this; }
  };
};
MockList.prototype.getName = function () { return this.nazev; };
MockList.prototype.getParent = function () { return this.tabulka; };
MockList.prototype.getRange = function (r, s, pocetR, pocetS) {
  var list = this;
  if (typeof r === 'string') {          // zápis „D1“ → řádek 1, sloupec 4 (jen jedna buňka, A–Z)
    var a1 = r;
    s = a1.charCodeAt(0) - 64;
    r = Number(a1.slice(1));
  }
  pocetR = pocetR || 1; pocetS = pocetS || 1;
  if (r + pocetR - 1 > list.maxRadku || s + pocetS - 1 > list.maxSloupcu) {
    throw new Error('Rozsah mimo list ' + list.nazev + ': ř. ' + r + '+' + pocetR + ', sl. ' + s + '+' + pocetS);
  }
  return {
    getValues: function () {
      var v = [];
      for (var i = 0; i < pocetR; i++) {
        var radek = [];
        for (var j = 0; j < pocetS; j++) {
          var h = list.bunka(r + i, s + j);
          radek.push(h === undefined ? '' : h);
        }
        v.push(radek);
      }
      return v;
    },
    getValue: function () { var h = list.bunka(r, s); return h === undefined ? '' : h; },
    setValues: function (hodnoty) {
      if (hodnoty.length !== pocetR || hodnoty[0].length !== pocetS) throw new Error('setValues: nesedí rozměr');
      for (var i = 0; i < pocetR; i++) {
        while (list.data.length < r + i) list.data.push([]);
        for (var j = 0; j < pocetS; j++) list.data[r + i - 1][s + j - 1] = hodnoty[i][j];
      }
      return this;
    },
    setValue: function (h) { this.setValues([[h]]); return this; },
    getA1Notation: function () {
      var a1 = String.fromCharCode(64 + s) + r;
      return (pocetR > 1 || pocetS > 1) ? a1 + ':' + String.fromCharCode(64 + s + pocetS - 1) + (r + pocetR - 1) : a1;
    },
    getSheet: function () { return list; },
    insertCheckboxes: function () { list.policka = (list.policka || []).concat(this.getA1Notation()); return this; },
    setNumberFormat: function (f) { for (var j = 0; j < pocetS; j++) list.formaty[s + j] = f; return this; },
    setFontWeight: function () { return this; },
    setNote: function (t) { list.poznamky[r + ':' + s] = t; return this; }
  };
};

function MockTabulka(listy) {
  this.listy = listy;
  for (var n in listy) listy[n].tabulka = this;
}
MockTabulka.prototype.getName = function () { return 'Mock - TEST'; };
MockTabulka.prototype.getSpreadsheetTimeZone = function () { return 'Europe/Prague'; };
MockTabulka.prototype.getSheetByName = function (n) { return this.listy[n] || null; };
MockTabulka.prototype.insertSheet = function (n) {
  this.listy[n] = new MockList(n);
  this.listy[n].tabulka = this;
  return this.listy[n];
};

// Služby Apps Scriptu, které prepocet.js / listy.js používají
var MOCK_TABULKA;
var mockOkna = [];          // titulky oken ui.alert (místo zobrazení)
var SpreadsheetApp = {
  getActiveSpreadsheet: function () { return MOCK_TABULKA; },
  flush: function () {},
  getUi: function () {
    return { alert: function (titulek) { mockOkna.push(titulek); }, ButtonSet: { OK: 'OK' } };
  }
};
// Spouštěče: seznam { funkce, druh } v paměti
var mockSpoustece = [];
var ScriptApp = {
  getProjectTriggers: function () {
    return mockSpoustece.map(function (sp) { return { getHandlerFunction: function () { return sp.funkce; }, sp: sp }; });
  },
  deleteTrigger: function (t) { mockSpoustece.splice(mockSpoustece.indexOf(t.sp), 1); },
  newTrigger: function (funkce) {
    return { forSpreadsheet: function () {
      return { onEdit: function () {
        return { create: function () { mockSpoustece.push({ funkce: funkce, druh: 'onEdit' }); } };
      } };
    } };
  }
};
var Utilities = {
  // Zjednodušené: jen formáty, které kód používá; časové pásmo = pásmo prohlížeče (stačí pro test)
  formatDate: function (d, pasmo, format) {
    function dv(n) { return (n < 10 ? '0' : '') + n; }
    var t = d.getFullYear() + '-' + dv(d.getMonth() + 1) + '-' + dv(d.getDate());
    if (format === 'yyyy-MM-dd') return t;
    return t + ' ' + dv(d.getHours()) + ':' + dv(d.getMinutes());
  }
};
var zamekDrzen = false;
var LockService = {
  getDocumentLock: function () {
    return {
      tryLock: function () { if (zamekDrzen) return false; zamekDrzen = true; return true; },
      releaseLock: function () { zamekDrzen = false; }
    };
  }
};

// ---------------------------------------------------------------------
// Testovací data (vymyšlená)
// ---------------------------------------------------------------------
var HLAVICKA_NAVYKY = ['id', 'skupina', 'nazev', 'typ', 'jednotka', 'agregace_den', 'splneno_kdyz', 'pravidlo',
                       'pocet', 'okno_dni', 'dny', 'nevyplneno_jako', 'vaha', 'platny_od', 'platny_do'];
function mockData() {
  return {
    Navyky: new MockList('Navyky', [
      HLAVICKA_NAVYKY,
      // Sheets vrací datum jako objekt Date → listy.js ho převede na text
      ['beh', 'Pohyb', 'Běh', 'stav', '', '', '', 'pocet_dni', 1, 4, '', 'nula', 2, new Date(2026, 11, 1), ''],
      ['plavani', 'Pohyb', 'Plavání', 'stav', '', '', '', 'dny_v_tydnu', '', '', 'út,čt,ne', 'nula', 1, new Date(2026, 11, 1), ''],
      ['kroky', 'Pohyb', 'Kroky', 'cislo', 'ks', 'soucet', '>=8000', 'pocet_dni', 5, 7, '', 'nula', 1, new Date(2026, 11, 1), ''],
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],   // prázdný řádek se přeskočí
      ['spatny', 'Test', 'Překlep', 'stav', '', '', '', 'dny_v_tydnu', '', '', 'út,xx', 'nula', 1, new Date(2026, 11, 1), '']
    ]),
    Zaznamy: new MockList('Zaznamy', [
      ['id', 'datum', 'navyk_id', 'hodnota', 'zapsano', 'rusi_id'],
      ['z1', '2026-12-01', 'beh', 1, '2026-12-01T18:00:00Z', ''],
      ['z2', '2026-12-03', 'plavani', 1, '2026-12-03T18:00:00Z', ''],
      ['z3', '2026-12-03', 'kroky', 5000, '2026-12-03T12:00:00Z', ''],
      ['z4', '2026-12-03', 'kroky', 4000, '2026-12-03T20:00:00Z', ''],
      ['z5', '2026-12-06', 'beh', 1, '2026-12-06T18:00:00Z', ''],
      ['z6', '2026-12-06', 'beh', '', '2026-12-06T19:00:00Z', 'z5']   // zrušení z5
    ])
  };
}

// ---------------------------------------------------------------------
// Mini testovací rámec (stejný styl jako pravidla-testy.js)
// ---------------------------------------------------------------------
var vysledky = [];
function test(nazev, skutecne, ocekavane) {
  var ok = JSON.stringify(skutecne) === JSON.stringify(ocekavane);
  vysledky.push({ nazev: nazev, ok: ok, skutecne: skutecne, ocekavane: ocekavane });
}
function bezpecne(nazev, fn) {
  try { fn(); } catch (e) { vysledky.push({ nazev: nazev + ' – výjimka', ok: false, skutecne: String(e), ocekavane: '' }); }
}

// ---------------------------------------------------------------------
// Testy
// ---------------------------------------------------------------------
var DNES = Utilities.formatDate(new Date(), '', 'yyyy-MM-dd');

bezpecne('Přepočet', function () {
  var listy = mockData();
  MOCK_TABULKA = new MockTabulka(listy);
  var v = prepocitej_();

  // Očekávané řádky spočítá přímo pravidla.js ze stejných dat (prepocet.js je jen má zapsat)
  var navyky = nactiNavyky_(MOCK_TABULKA, 'Europe/Prague');
  var zaznamy = nactiZaznamyOd_(MOCK_TABULKA, 0, '', 'Europe/Prague').radky;
  var denni = Pravidla.denniRadky(navyky, zaznamy, DNES);
  var tydny = Pravidla.tydenniRadky(navyky, zaznamy, DNES);

  test('načteny 4 návyky (prázdný řádek přeskočen)', navyky.map(function (n) { return n.id; }), ['beh', 'plavani', 'kroky', 'spatny']);
  test('platny_od z Date → text', navyky[0].platny_od, '2026-12-01');
  test('souhrn: počet řádků Denni', v.denni, denni.length);
  test('souhrn: počet řádků Tydny', v.tydny, tydny.length);
  test('souhrn: dnes a verze', [v.dnes, v.verze], [DNES, Pravidla.VERZE]);
  test('souhrn: chyba nastavení u „spatny“', v.chyby, ['spatny: dny: neznámé zkratky xx']);
  test('zámek uvolněn', zamekDrzen, false);

  var D = listy.Denni, T = listy.Tydny;
  test('Denni hlavička', D.data[0], ['datum', 'skupina', 'navyk_id', 'hodnota', 'splneno', 'plneni']);
  test('Tydny hlavička', T.data[0],
       ['tyden_od', 'tyden', 'skupina', 'navyk_id', 'dni_hodnocenych', 'ocekavano', 'splneno', 'procento']);
  test('Denni: řádků v listu = data + hlavička', [D.data.length, D.getMaxRows()], [denni.length + 1, denni.length + 1]);
  test('Denni: sloupců v listu', D.getMaxColumns(), 6);
  test('Tydny: řádků v listu', T.getMaxRows(), tydny.length + 1);
  test('2026-12-01 → pořadové číslo 46357', naSeriove_('2026-12-01'), 46357);
  test('1. datový řádek Denni = 1. řádek pravidel (datum jako číslo)', D.data[1],
       [naSeriove_(denni[0].datum), denni[0].skupina, denni[0].navyk_id, denni[0].hodnota, denni[0].splneno, denni[0].plneni]);

  // Celý obsah: převést číslo zpět na datum a porovnat se všemi řádky pravidel
  function zpetNaDatum(n) { return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10); }
  var vse = D.data.slice(1).map(function (r) {
    return { datum: zpetNaDatum(r[0]), skupina: r[1], navyk_id: r[2], hodnota: r[3], splneno: r[4], plneni: r[5] };
  });
  test('Denni: celý obsah = pravidla.js', JSON.stringify(vse) === JSON.stringify(denni), true);
  var vseT = T.data.slice(1).map(function (r) {
    return { tyden_od: zpetNaDatum(r[0]), tyden: r[1], skupina: r[2], navyk_id: r[3], dni_hodnocenych: r[4],
             ocekavano: r[5], splneno: r[6], procento: r[7] };
  });
  test('Tydny: celý obsah = pravidla.js', JSON.stringify(vseT) === JSON.stringify(tydny), true);

  test('kroky 3. 12.: součet 9000, splněno 1', D.data.filter(function (r) {
    return r[2] === 'kroky' && r[0] === naSeriove_('2026-12-03');
  }).map(function (r) { return [r[3], r[4]]; }), [[9000, 1]]);
  test('běh 6. 12. zrušen → hodnota prázdná, nesplněno (nula)', D.data.filter(function (r) {
    return r[2] === 'beh' && r[0] === naSeriove_('2026-12-06');
  }).map(function (r) { return [r[3], r[4]]; }), [['', 0]]);

  test('formáty Denni', D.formaty, { 1: 'yyyy-mm-dd', 2: '@', 3: '@', 5: '0', 6: '0%' });
  test('formáty Tydny', T.formaty, { 1: 'yyyy-mm-dd', 2: '@', 3: '@', 4: '@', 5: '0', 6: '0.00', 8: '0%' });
  test('poznámka u A1 obsahuje NEUPRAVOVAT', /NEUPRAVOVAT/.test(D.poznamky['1:1']), true);
  test('nový list: ukotvená hlavička + ochrana jen varováním', [D.ukotveno, D.ochrana.jenVarovani], [1, true]);

  // Druhý přepočet s méně záznamy → list se zmenší, nic staré nezůstane
  listy.Zaznamy.data = listy.Zaznamy.data.slice(0, 2);
  listy.Navyky.data = listy.Navyky.data.slice(0, 2);    // jen beh
  prepocitej_();
  var denni2 = Pravidla.denniRadky(nactiNavyky_(MOCK_TABULKA, ''), nactiZaznamyOd_(MOCK_TABULKA, 0, '', '').radky, DNES);
  test('opakovaný přepočet: list zmenšen na nová data', [D.data.length, D.getMaxRows()], [denni2.length + 1, denni2.length + 1]);
  test('opakovaný přepočet: jen beh', D.data.slice(1).every(function (r) { return r[2] === 'beh'; }), true);
});

bezpecne('Prázdná data', function () {
  var listy = mockData();
  listy.Zaznamy.data = listy.Zaznamy.data.slice(0, 1);
  listy.Navyky.data = listy.Navyky.data.slice(0, 1);
  MOCK_TABULKA = new MockTabulka(listy);
  var v = prepocitej_();
  test('bez návyků: 0 řádků, list má hlavičku + 1 prázdný řádek', [v.denni, listy.Denni.getMaxRows()], [0, 2]);
});

bezpecne('Zámek', function () {
  MOCK_TABULKA = new MockTabulka(mockData());
  zamekDrzen = true;   // jako by zrovna běžel jiný přepočet
  var chyba = '';
  try { prepocitej_(); } catch (e) { chyba = e.message; }
  zamekDrzen = false;
  test('běžící přepočet → chyba „už běží“', /už běží/.test(chyba), true);
});

// Políčko „Přepočítat“ (fáze 6): tabulka s listy Dashboard a Detail
function tabulkaSPolickem() {
  var listy = mockData();
  listy.Dashboard = new MockList('Dashboard', [['', 'Habit tracker – přehled', '', false, 'Přepočítat', '']]);
  listy.Detail = new MockList('Detail', [['', 'Detail návyku', '', false, 'Přepočítat', '']]);
  MOCK_TABULKA = new MockTabulka(listy);
  return listy;
}
// Jako by uživatel změnil buňku: zapíše hodnotu a zavolá spouštěč s událostí e
function upravBunku(list, a1, hodnota) {
  var rozsah = list.getRange(a1);
  rozsah.setValue(hodnota);
  priUpravePolicka({ range: rozsah, value: String(hodnota) });
}

bezpecne('Políčko Přepočítat', function () {
  var listy = tabulkaSPolickem();
  upravBunku(listy.Dashboard, 'D1', true);
  test('zaškrtnutí v Dashboard → list Denni vznikl', !!listy.Denni, true);
  test('políčko se samo odškrtlo', listy.Dashboard.getRange('D1').getValue(), false);
  test('stav v Dashboard i Detail = Přepočteno…', [
    /^Přepočteno .* s\) – chyby v Navyky: spatny/.test(listy.Dashboard.getRange('F1').getValue()),
    listy.Detail.getRange('F1').getValue() === listy.Dashboard.getRange('F1').getValue()], [true, true]);
  test('zámek uvolněn', zamekDrzen, false);

  listy = tabulkaSPolickem();
  upravBunku(listy.Detail, 'D1', true);
  test('zaškrtnutí v Detail → přepočet', !!listy.Denni, true);

  listy = tabulkaSPolickem();
  upravBunku(listy.Dashboard, 'D1', false);
  upravBunku(listy.Dashboard, 'E1', true);
  upravBunku(listy.Navyky, 'D1', true);
  test('odškrtnutí / jiná buňka / jiný list → nic', [!!listy.Denni, listy.Dashboard.getRange('F1').getValue()], [false, '']);
  priUpravePolicka({ range: listy.Dashboard.getRange(1, 4, 2, 1) });
  test('úprava víc buněk naráz (D1:D2) → nic', !!listy.Denni, false);
  priUpravePolicka(undefined);
  test('spuštění bez události (ručně z editoru) → nic, bez chyby', !!listy.Denni, false);

  listy = tabulkaSPolickem();
  zamekDrzen = true;   // jako by běžel jiný přepočet
  upravBunku(listy.Dashboard, 'D1', true);
  zamekDrzen = false;
  test('běžící přepočet → stav „Chyba: … už běží“, políčko odškrtnuté',
       [/^Chyba: .*už běží/.test(listy.Detail.getRange('F1').getValue()), listy.Dashboard.getRange('D1').getValue()], [true, false]);
});

bezpecne('Políčko Přepočítat – zapnutí z menu', function () {
  var listy = tabulkaSPolickem();
  mockSpoustece = [{ funkce: 'nocniPrepocet', druh: 'cas' }];
  mockOkna = [];
  zapniPolickoPrepocitat();
  zapniPolickoPrepocitat();   // podruhé nesmí vzniknout druhý spouštěč
  test('spouštěče: noční zůstal + 1× při úpravě', mockSpoustece.map(function (s) { return s.funkce + '/' + s.druh; }),
       ['nocniPrepocet/cas', 'priUpravePolicka/onEdit']);
  test('políčko vloženo do D1 v obou listech', [listy.Dashboard.policka, listy.Detail.policka], [['D1', 'D1'], ['D1', 'D1']]);
  test('okno s potvrzením', mockOkna[0], 'Políčko Přepočítat zapnuté');
  vypniPolickoPrepocitat();
  test('vypnutí: zůstal jen noční', mockSpoustece.map(function (s) { return s.funkce; }), ['nocniPrepocet']);
});

bezpecne('Ping', function () {
  var p = ping_();
  test('ping vrací verzi pravidel', p.pravidla_verze, Pravidla.VERZE);
});

// ---------------------------------------------------------------------
// Výpis
// ---------------------------------------------------------------------
(function () {
  var prosly = vysledky.filter(function (v) { return v.ok; }).length;
  var souhrn = document.getElementById('souhrn');
  souhrn.textContent = prosly + ' / ' + vysledky.length + ' OK';
  souhrn.className = prosly === vysledky.length ? 'ok' : 'chyba';
  var html = '<table><tr><th>Test</th><th>Výsledek</th><th>Skutečnost</th><th>Očekáváno</th></tr>';
  vysledky.forEach(function (v) {
    html += '<tr class="' + (v.ok ? '' : 'chyba') + '"><td>' + v.nazev + '</td><td>' + (v.ok ? 'OK' : 'CHYBA') +
            '</td><td>' + JSON.stringify(v.skutecne) + '</td><td>' + JSON.stringify(v.ocekavane) + '</td></tr>';
  });
  document.getElementById('vysledky').innerHTML = html + '</table>';
  window.vysledkyTestu = { prosly: prosly, celkem: vysledky.length,
    chyby: vysledky.filter(function (v) { return !v.ok; }) };
})();
