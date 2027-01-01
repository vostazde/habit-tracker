/**
 * Habit tracker – pravidla a plnění v % (fáze 5)
 * -----------------------------------------------
 * Čistý výpočet: nesahá na obrazovku, síť ani tabulku. Dostane návyky a záznamy, vrátí výsledky.
 * Proto stejný soubor běží:
 *   - v appce (prohlížeč, i offline),
 *   - v Apps Scriptu (zkopírovaný ručně do editoru) – generuje listy Denni a Tydny.
 * Pravidla výpočtu: docs/navrh.md kap. 4.
 *
 * !!! Po každé změně tohoto souboru zvýšit PRAVIDLA_VERZE a soubor znovu zkopírovat do Apps Scriptu.
 *     test-api.ps1 porovná verzi v Apps Scriptu s tímto souborem.
 *
 * Pojmy:
 *   návyk   = 1 řádek listu Navyky (objekt podle hlavičky: id, skupina, typ, pravidlo, pocet, okno_dni, dny, …)
 *   záznam  = 1 řádek listu Zaznamy { id, datum, navyk_id, hodnota, zapsano, rusi_id }
 *   datum   = vždy text "RRRR-MM-DD"
 *   hodnoty = denní hodnoty jednoho návyku { "2026-12-01": 8500, "2026-12-02": 1, … } (nevyplněný den chybí)
 *   plnění  = číslo 0–1 (0 % – 100 %), nebo null = nehodnoceno
 *
 * Všechno je uvnitř objektu Pravidla, aby se názvy nepletly s ostatním kódem
 * (v Apps Scriptu sdílejí všechny soubory jeden společný prostor názvů).
 */

var Pravidla = (function () {

  /** Verze výpočtu – zvýšit při každé změně souboru (viz výše). */
  var PRAVIDLA_VERZE = 2;   // 2 = fáze 7: naRade (blok „Na řadě dnes“ v appce)

  /** Zkratky dnů v týdnu (bez diakritiky) → číslo dne: pondělí = 0 … neděle = 6. */
  var DNY_V_TYDNU = { po: 0, ut: 1, st: 2, ct: 3, pa: 4, so: 5, ne: 6 };


  // =====================================================================
  // Pomocné funkce: čísla a datumy
  // =====================================================================

  /** Číslo z buňky: 8000, "8000", "0,5" → číslo; prázdné nebo nesmysl → NaN. */
  function cislo(hodnota) {
    if (typeof hodnota === 'number') return hodnota;
    var text = String(hodnota === undefined || hodnota === null ? '' : hodnota).trim().replace(',', '.');
    return text === '' ? NaN : Number(text);
  }

  /** Text "RRRR-MM-DD" → čas v ms (počítá se v UTC, aby nevadil přechod na letní čas). */
  function naCas(datum) {
    var c = String(datum).split('-');
    return Date.UTC(Number(c[0]), Number(c[1]) - 1, Number(c[2]));
  }

  /** Čas v ms → text "RRRR-MM-DD". */
  function naDatum(cas) {
    return new Date(cas).toISOString().slice(0, 10);
  }

  /** Posune datum o "dni" dní (záporné = do minulosti). posunDatum("2026-12-31", 1) → "2027-01-01" */
  function posunDatum(datum, dni) {
    return naDatum(naCas(datum) + dni * 86400000);
  }

  /** Den v týdnu: pondělí = 0 … neděle = 6. */
  function denVTydnu(datum) {
    return (new Date(naCas(datum)).getUTCDay() + 6) % 7;
  }

  /** Pondělí týdne, do kterého datum patří. */
  function pondeli(datum) {
    return posunDatum(datum, -denVTydnu(datum));
  }

  /**
   * Číslo týdne podle ISO (jako v kalendáři): "RRRR-TT", např. "2026-52".
   * Týden patří do roku, ve kterém leží jeho čtvrtek (proto 2027-01-01 je týden "2026-53").
   */
  function cisloTydne(datum) {
    var ctvrtek = posunDatum(pondeli(datum), 3);
    var rok = Number(ctvrtek.slice(0, 4));
    var tyden = Math.floor((naCas(ctvrtek) - naCas(rok + '-01-01')) / (7 * 86400000)) + 1;
    return rok + '-' + (tyden < 10 ? '0' : '') + tyden;
  }

  /**
   * Text ze sloupce "dny" → seznam čísel dnů. "út,čt,ne" → [1, 3, 6]
   * Velikost písmen ani diakritika nevadí, oddělovat jde čárkou, středníkem nebo mezerou.
   * Vrací { dny: [...], nezname: [...] } – neznámé zkratky (překlepy) zvlášť pro kontrolu.
   */
  function rozeberDny(text) {
    var vysledek = { dny: [], nezname: [] };
    var bezDiakritiky = String(text || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');   // "čt" → "ct"
    bezDiakritiky.split(/[\s,;]+/).forEach(function (kus) {
      if (kus === '') return;
      if (DNY_V_TYDNU.hasOwnProperty(kus)) {
        if (vysledek.dny.indexOf(DNY_V_TYDNU[kus]) < 0) vysledek.dny.push(DNY_V_TYDNU[kus]);
      } else {
        vysledek.nezname.push(kus);
      }
    });
    vysledek.dny.sort();
    return vysledek;
  }


  // =====================================================================
  // Krok 1a: denní hodnota ze záznamů
  // =====================================================================

  /** Je záznam rušicí (má vyplněné rusi_id)? */
  function jeRusici(z) {
    return z.rusi_id !== undefined && z.rusi_id !== null && String(z.rusi_id) !== '';
  }

  /**
   * Hodnota návyku za den z platných záznamů toho dne, nebo null = nevyplněno.
   * platne = záznamy seřazené od nejstaršího (podle "zapsano").
   *   stav:  platí nejnovější záznam (1 = ano, 0 = ne)
   *   cislo: podle agregace_den (posledni / soucet / max / min / prumer)
   */
  function denniHodnota(navyk, platne) {
    if (platne.length === 0) return null;
    var hodnoty = platne.map(function (z) { return cislo(z.hodnota); });
    var posledni = hodnoty[hodnoty.length - 1];

    if (navyk.typ === 'stav') return posledni;

    switch (navyk.agregace_den) {
      case 'soucet': return hodnoty.reduce(function (a, b) { return a + b; }, 0);
      case 'max':    return Math.max.apply(null, hodnoty);
      case 'min':    return Math.min.apply(null, hodnoty);
      case 'prumer': return hodnoty.reduce(function (a, b) { return a + b; }, 0) / hodnoty.length;
      default:       return posledni;   // 'posledni' i neznámá hodnota
    }
  }

  /**
   * Ze všech záznamů spočítá denní hodnoty všech návyků najednou (jeden průchod = rychlé):
   * { beh: { "2026-12-05": 1, … }, kroky: { … }, … }
   * Rušicí a zrušené záznamy se vynechají.
   */
  function denniHodnoty(navyky, zaznamy) {
    // 1. id všech zrušených záznamů
    var zrusena = {};
    zaznamy.forEach(function (z) {
      if (jeRusici(z)) zrusena[String(z.rusi_id)] = true;
    });

    // 2. platné záznamy roztřídit podle návyku a dne
    var podleDne = {};   // { navyk_id: { datum: [záznamy] } }
    zaznamy.forEach(function (z) {
      if (jeRusici(z) || zrusena[String(z.id)]) return;
      var navykId = String(z.navyk_id);
      var datum = String(z.datum);
      if (!podleDne[navykId]) podleDne[navykId] = {};
      if (!podleDne[navykId][datum]) podleDne[navykId][datum] = [];
      podleDne[navykId][datum].push(z);
    });

    // 3. pro každý návyk a den jedna hodnota
    var vysledek = {};
    navyky.forEach(function (navyk) {
      var hodnoty = {};
      var dny = podleDne[String(navyk.id)] || {};
      Object.keys(dny).forEach(function (datum) {
        var platne = dny[datum].slice().sort(function (a, b) {
          // časy ISO ("2026-12-25T18:00:00Z") jde řadit jako text
          return String(a.zapsano) < String(b.zapsano) ? -1 : String(a.zapsano) > String(b.zapsano) ? 1 : 0;
        });
        hodnoty[datum] = denniHodnota(navyk, platne);
      });
      vysledek[String(navyk.id)] = hodnoty;
    });
    return vysledek;
  }


  // =====================================================================
  // Krok 1b: je den splněný?
  // =====================================================================

  /**
   * Je hodnota dne splněná? true / false, nebo null = nedá se říct
   * (nevyplněno, nebo číselný návyk bez splneno_kdyz, např. Voda).
   */
  function jeSplneno(navyk, hodnota) {
    if (hodnota === null || hodnota === undefined) return null;
    if (navyk.typ === 'stav') return hodnota === 1;

    var cil = rozeberCil(navyk);
    if (!cil) return null;
    switch (cil.znak) {
      case '>=': return hodnota >= cil.mez;
      case '<=': return hodnota <= cil.mez;
      case '>':  return hodnota > cil.mez;
      case '<':  return hodnota < cil.mez;
    }
    return null;
  }

  /**
   * Sloupec splneno_kdyz rozebraný na znak a mez: ">=8000" → { znak: '>=', mez: 8000 },
   * "> 7,5" → { znak: '>', mez: 7.5 }; prázdné nebo nesmysl → null.
   */
  function rozeberCil(navyk) {
    var shoda = /^(>=|<=|>|<)\s*(-?\d+(?:[.,]\d+)?)$/.exec(String(navyk.splneno_kdyz || '').trim());
    if (!shoda) return null;
    return { znak: shoda[1], mez: Number(shoda[2].replace(',', '.')) };
  }

  /**
   * Nějaká hodnota, se kterou je den splněný (pro výpočet „co kdyby dnes splnil“):
   * stav → 1; ">=8000" → 8000; "<=0" → 0; "> 7,5" → 8,5; nedá se určit → null.
   */
  function hodnotaProSplneni(navyk) {
    if (navyk.typ === 'stav') return 1;
    var cil = rozeberCil(navyk);
    if (!cil) return null;
    return { '>=': cil.mez, '<=': cil.mez, '>': cil.mez + 1, '<': cil.mez - 1 }[cil.znak];
  }

  /** Platí návyk v daný den? platny_od ≤ den ≤ platny_do (prázdné = bez omezení). */
  function platiVDen(navyk, datum) {
    var od = String(navyk.platny_od || '');
    var doDne = String(navyk.platny_do || '');
    if (od !== '' && datum < od) return false;
    if (doDne !== '' && datum > doDne) return false;
    return true;
  }

  /** Je den u pravidla dny_v_tydnu plánovaný? (U ostatních pravidel je plánovaný každý den.) */
  function jePlanovanyDen(navyk, datum) {
    if (navyk.pravidlo !== 'dny_v_tydnu') return true;
    return rozeberDny(navyk.dny).dny.indexOf(denVTydnu(datum)) >= 0;
  }

  /** Bere se nevyplněný den jako "nic se nestalo" (nula)? Jinak se vynechá. */
  function nevyplnenoJakoNula(navyk) {
    return navyk.nevyplneno_jako !== 'vynechat';
  }

  /**
   * Hodnocení dne: true = splněno, false = nesplněno, null = nehodnoceno
   * (mimo platnost, neplánovaný den, nevyplněno u "vynechat", nedá se říct).
   * Nevyplněný den u "nula": stav = ne, číslo = 0 (např. Bez alkoholu "<=0" → splněno).
   */
  function hodnoceniDne(navyk, hodnoty, datum) {
    if (!platiVDen(navyk, datum) || !jePlanovanyDen(navyk, datum)) return null;
    var hodnota = hodnoty.hasOwnProperty(datum) ? hodnoty[datum] : null;
    if (hodnota === null) {
      if (!nevyplnenoJakoNula(navyk)) return null;
      hodnota = 0;
    }
    return jeSplneno(navyk, hodnota);
  }

  /**
   * Hodnocení dne pro zobrazení (barva v appce, sloupec splneno v Denni).
   * Dnešek jen pomáhá: dnes se ukáže jen splněno, nesplněno až od zítřka.
   */
  function splnenoDne(navyk, hodnoty, datum, dnes) {
    var vysledek = hodnoceniDne(navyk, hodnoty, datum);
    if (datum === dnes && vysledek === false) return null;
    return vysledek;
  }


  // =====================================================================
  // Krok 2: plnění pravidla (aktuální plnění i týdenní report)
  // =====================================================================
  //
  // Společný princip pro všechna pravidla – každý den přispěje:
  //   hodnocen = jestli se den počítá (1 / 0),
  //   prinos   = kolik "splnil" (pocet_dni a dny_v_tydnu: 1 za splněný den; hodnota_okno: hodnota dne).
  // Pro skupinu dní (okno nebo týden):
  //   očekáváno = tempo × hodnocené dny     (tempo = X / N; u dny_v_tydnu 1 za plánovaný den)
  //   plnění    = min(1, splněno / očekáváno)
  // Když jsou hodnocené všechny dny okna, vyjde přesně "splněné dny / X" (kroky 4 z 5 → 80 %).

  /** Tempo pravidla = kolik je potřeba splnit za 1 hodnocený den, nebo null (chybné nastavení). */
  function tempo(navyk) {
    if (navyk.pravidlo === 'dny_v_tydnu') return 1;
    var x = cislo(navyk.pocet);
    var n = cislo(navyk.okno_dni);
    if (!(x > 0) || !(n >= 1)) return null;
    return x / n;
  }

  /** Délka okna aktuálního plnění ve dnech (dny_v_tydnu: 7), nebo null (chybné nastavení). */
  function delkaOkna(navyk) {
    if (navyk.pravidlo === 'dny_v_tydnu') return 7;
    var n = cislo(navyk.okno_dni);
    return n >= 1 ? Math.floor(n) : null;
  }

  /** Příspěvek jednoho dne: { hodnocen: 0/1, prinos: číslo }. */
  function prispevekDne(navyk, hodnoty, datum) {
    if (navyk.pravidlo === 'hodnota_okno') {
      if (!platiVDen(navyk, datum)) return { hodnocen: 0, prinos: 0 };
      var hodnota = hodnoty.hasOwnProperty(datum) ? hodnoty[datum] : null;
      if (hodnota === null) {
        if (!nevyplnenoJakoNula(navyk)) return { hodnocen: 0, prinos: 0 };
        hodnota = 0;
      }
      return { hodnocen: 1, prinos: hodnota };
    }
    // pocet_dni a dny_v_tydnu: počítají se splněné dny
    var splneno = hodnoceniDne(navyk, hodnoty, datum);
    if (splneno === null) return { hodnocen: 0, prinos: 0 };
    return { hodnocen: 1, prinos: splneno ? 1 : 0 };
  }

  /**
   * Souhrn za dny od "prvni" do "posledni" (včetně):
   * { dni_hodnocenych, ocekavano, splneno, plneni (0–1 nebo null) }
   */
  function souhrn(navyk, hodnoty, prvni, posledni) {
    var t = tempo(navyk);
    var hodnocenych = 0, splneno = 0;
    for (var d = prvni; d <= posledni; d = posunDatum(d, 1)) {
      var p = prispevekDne(navyk, hodnoty, d);
      hodnocenych += p.hodnocen;
      splneno += p.prinos;
    }
    var ocekavano = t === null ? null : t * hodnocenych;
    var plneni = (ocekavano === null || hodnocenych === 0) ? null : Math.min(1, splneno / ocekavano);
    return { dni_hodnocenych: hodnocenych, ocekavano: ocekavano, splneno: splneno, plneni: plneni };
  }

  /**
   * Plnění v okně končícím dnem "datum" (bez pravidla o dnešku).
   * Začátek návyku: dokud celé okno neleží v době platnosti → null (nehodnoceno).
   * U dny_v_tydnu se na celé okno nečeká – hodnotí se od prvního plánovaného dne.
   */
  function plneniOkna(navyk, hodnoty, datum) {
    if (!platiVDen(navyk, datum)) return null;
    var n = delkaOkna(navyk);
    if (n === null || tempo(navyk) === null) return null;
    var zacatek = posunDatum(datum, -(n - 1));
    var od = String(navyk.platny_od || '');
    if (navyk.pravidlo !== 'dny_v_tydnu' && od !== '' && zacatek < od) return null;
    return souhrn(navyk, hodnoty, zacatek, datum).plneni;
  }

  /**
   * Pomůže dnešek? Varianta "s dneškem" se použije, jen když je vyšší
   * (nehodnoceno = nic, takže pomůže jakékoli kladné číslo).
   */
  function pomuze(sDneskem, bezDneska) {
    if (sDneskem === null) return false;
    if (bezDneska === null) return sDneskem > 0;
    return sDneskem > bezDneska;
  }

  /**
   * Aktuální plnění návyku k danému dni: 0–1, nebo null = nehodnoceno.
   * Dnešek jen pomáhá: dnes = vyšší z (okno končící včera, okno končící dnes).
   */
  function plneni(navyk, hodnoty, datum, dnes) {
    var sDneskem = plneniOkna(navyk, hodnoty, datum);
    if (datum !== dnes) return sDneskem;
    var doVcera = plneniOkna(navyk, hodnoty, posunDatum(datum, -1));
    return pomuze(sDneskem, doVcera) ? sDneskem : doVcera;
  }

  /**
   * Plnění skupiny = vážený průměr plnění návyků (váha ze sloupce vaha).
   * polozky = [ { vaha: 2, plneni: 0.5 }, … ]; nehodnocené návyky se vynechají.
   */
  function plneniSkupiny(polozky) {
    var soucet = 0, vahy = 0;
    polozky.forEach(function (p) {
      var vaha = cislo(p.vaha);
      if (isNaN(vaha)) vaha = 1;   // prázdná váha = 1
      if (p.plneni === null || p.plneni === undefined || !(vaha > 0)) return;
      soucet += vaha * p.plneni;
      vahy += vaha;
    });
    return vahy === 0 ? null : soucet / vahy;
  }

  /**
   * Týdenní report návyku (týden Po–Ne začínající "tydenOd"):
   * { dni_hodnocenych, ocekavano, splneno, plneni }
   * Běžící týden se počítá do dneška; dnešek jen pomáhá (vyšší z "do včerejška" / "včetně dneška").
   * Budoucí týden → nic hodnoceno.
   */
  function tyden(navyk, hodnoty, tydenOd, dnes) {
    var nedele = posunDatum(tydenOd, 6);
    if (dnes < tydenOd) return souhrn(navyk, hodnoty, tydenOd, posunDatum(tydenOd, -1));  // prázdný
    if (dnes > nedele) return souhrn(navyk, hodnoty, tydenOd, nedele);
    var sDneskem = souhrn(navyk, hodnoty, tydenOd, dnes);
    var doVcera = souhrn(navyk, hodnoty, tydenOd, posunDatum(dnes, -1));
    return pomuze(sDneskem.plneni, doVcera.plneni) ? sDneskem : doVcera;
  }


  // =====================================================================
  // Na řadě dnes (fáze 7 – blok v Přehledu appky; Apps Script to nepoužívá)
  // =====================================================================

  /** Kopie denních hodnot, ve které má den "datum" hodnotu "hodnota" (originál se nemění). */
  function sHodnotou(hodnoty, datum, hodnota) {
    var kopie = {};
    Object.keys(hodnoty).forEach(function (d) { kopie[d] = hodnoty[d]; });
    kopie[datum] = hodnota;
    return kopie;
  }

  /**
   * Pomůže dnešní splnění aktuálnímu plnění návyku?
   * Vrací null = není na řadě (dnes už splněno, neplatí, neplánovaný den, nepomůže, chyba nastavení),
   * jinak { hrozi, plneniBez, plneniS, chybi }:
   *   plneniBez – plnění okna končícího dnes, když se dnes už nic nepřidá
   *   plneniS   – plnění okna končícího dnes, když se dnes splní
   *   hrozi     – true = bez dnešního splnění plnění klesne proti včerejšku
   *               (z okna dnes vypadne splněný den, např. běh naposled před 4 dny při okně 4)
   *   chybi     – kolik ještě chybí: hodnota_okno → do cíle okna; číslo se součtem za den a cílem ">=" → do cíle dne;
   *               jinak null
   * Příklad: běh 1 za 4 dny, naposled před 4 dny → { hrozi: true, plneniBez: 0, plneniS: 1, chybi: null }.
   */
  function naRade(navyk, hodnoty, dnes) {
    if (!platiVDen(navyk, dnes) || !jePlanovanyDen(navyk, dnes)) return null;
    if (chybyNastaveni(navyk).length > 0) return null;

    var dnesni = hodnoty.hasOwnProperty(dnes) ? hodnoty[dnes] : null;
    var plneniBez = plneniOkna(navyk, hodnoty, dnes);
    var plneniS, chybi = null;

    if (navyk.pravidlo === 'hodnota_okno') {
      // Kolik chybí v okně do cíle: dnešek se počítá vždy (i u "vynechat" – dnes se zapsat dá)
      var h = sHodnotou(hodnoty, dnes, dnesni === null ? 0 : dnesni);
      if (plneniOkna(navyk, h, dnes) === null) return null;           // okno ještě není celé v platnosti
      var s = souhrn(navyk, h, posunDatum(dnes, -(delkaOkna(navyk) - 1)), dnes);
      chybi = s.ocekavano - s.splneno;
      if (!(chybi > 1e-9)) return null;                                // cíl okna už je splněný
      plneniS = 1;
    } else {
      // pocet_dni a dny_v_tydnu: dnes splněno → není co řešit
      if (hodnoceniDne(navyk, hodnoty, dnes) === true) return null;
      var hodnotaSplneni = hodnotaProSplneni(navyk);
      if (hodnotaSplneni === null) return null;
      plneniS = plneniOkna(navyk, sHodnotou(hodnoty, dnes, hodnotaSplneni), dnes);
      if (plneniS === null || (plneniBez !== null && plneniS <= plneniBez)) return null;
      var cil = rozeberCil(navyk);
      if (navyk.typ !== 'stav' && navyk.agregace_den === 'soucet' && cil && cil.znak === '>=') {
        chybi = cil.mez - (dnesni === null ? 0 : dnesni);
      }
    }

    var vcera = plneniOkna(navyk, hodnoty, posunDatum(dnes, -1));
    return {
      hrozi: plneniBez !== null && vcera !== null && plneniBez < vcera,
      plneniBez: plneniBez,
      plneniS: plneniS,
      chybi: chybi
    };
  }


  // =====================================================================
  // Řádky pro listy Denni a Tydny (generuje Apps Script)
  // =====================================================================

  /** První a poslední den, za který má smysl návyk vypisovat, nebo null (není co). */
  function rozsahNavyku(navyk, hodnoty, dnes) {
    var od = String(navyk.platny_od || '');
    if (od === '') {
      // bez platny_od: od prvního záznamu
      var dny = Object.keys(hodnoty).sort();
      if (dny.length === 0) return null;
      od = dny[0];
    }
    var doDne = String(navyk.platny_do || '');
    if (doDne === '' || doDne > dnes) doDne = dnes;
    return od <= doDne ? { od: od, do: doDne } : null;
  }

  /** Prázdné místo null (do tabulky se zapíše prázdná buňka). */
  function neboPrazdne(hodnota) {
    return hodnota === null || hodnota === undefined ? '' : hodnota;
  }

  /**
   * Řádky listu Denni: 1 řádek = den × návyk (jen dny platnosti, do dneška).
   * [ { datum, skupina, navyk_id, hodnota, splneno, plneni }, … ]
   * hodnota: denní hodnota (stav 1/0); splneno: 1 / 0; plneni: 0–1; nevyplněno / nehodnoceno = ''.
   */
  function denniRadky(navyky, zaznamy, dnes) {
    var vsechnyHodnoty = denniHodnoty(navyky, zaznamy);
    var radky = [];
    navyky.forEach(function (navyk) {
      var hodnoty = vsechnyHodnoty[String(navyk.id)];
      var rozsah = rozsahNavyku(navyk, hodnoty, dnes);
      if (!rozsah) return;
      for (var d = rozsah.od; d <= rozsah.do; d = posunDatum(d, 1)) {
        var splneno = splnenoDne(navyk, hodnoty, d, dnes);
        radky.push({
          datum: d,
          skupina: String(navyk.skupina || ''),
          navyk_id: String(navyk.id),
          hodnota: neboPrazdne(hodnoty.hasOwnProperty(d) ? hodnoty[d] : null),
          splneno: splneno === null ? '' : (splneno ? 1 : 0),
          plneni: neboPrazdne(plneni(navyk, hodnoty, d, dnes))
        });
      }
    });
    return radky;
  }

  /**
   * Řádky listu Tydny: 1 řádek = týden × návyk (týdny, ve kterých návyk platil, do dneška).
   * [ { tyden_od, tyden, skupina, navyk_id, dni_hodnocenych, ocekavano, splneno, procento }, … ]
   * procento: 0–1, nehodnoceno = ''.
   */
  function tydenniRadky(navyky, zaznamy, dnes) {
    var vsechnyHodnoty = denniHodnoty(navyky, zaznamy);
    var radky = [];
    navyky.forEach(function (navyk) {
      var hodnoty = vsechnyHodnoty[String(navyk.id)];
      var rozsah = rozsahNavyku(navyk, hodnoty, dnes);
      if (!rozsah) return;
      for (var t = pondeli(rozsah.od); t <= rozsah.do; t = posunDatum(t, 7)) {
        var s = tyden(navyk, hodnoty, t, dnes);
        radky.push({
          tyden_od: t,
          tyden: cisloTydne(t),
          skupina: String(navyk.skupina || ''),
          navyk_id: String(navyk.id),
          dni_hodnocenych: s.dni_hodnocenych,
          ocekavano: neboPrazdne(s.ocekavano),
          splneno: s.splneno,
          procento: neboPrazdne(s.plneni)
        });
      }
    });
    return radky;
  }


  // =====================================================================
  // Kontrola nastavení návyku (pro hlášení v Sheets i v appce)
  // =====================================================================

  /** Seznam chyb v nastavení návyku (prázdný = v pořádku). Návyk s chybou se nehodnotí. */
  function chybyNastaveni(navyk) {
    var chyby = [];
    var pravidlo = String(navyk.pravidlo || '');
    if (pravidlo === 'pocet_dni' || pravidlo === 'hodnota_okno') {
      if (!(cislo(navyk.pocet) > 0)) chyby.push('pocet musí být číslo > 0');
      if (!(cislo(navyk.okno_dni) >= 1)) chyby.push('okno_dni musí být číslo ≥ 1');
      if (pravidlo === 'pocet_dni' && navyk.typ !== 'stav' && String(navyk.splneno_kdyz || '').trim() === '') {
        chyby.push('pocet_dni u čísla potřebuje splneno_kdyz');
      }
    } else if (pravidlo === 'dny_v_tydnu') {
      var dny = rozeberDny(navyk.dny);
      if (dny.dny.length === 0) chyby.push('dny: chybí plánované dny (např. út,čt,ne)');
      if (dny.nezname.length > 0) chyby.push('dny: neznámé zkratky ' + dny.nezname.join(', '));
      if (navyk.typ !== 'stav' && String(navyk.splneno_kdyz || '').trim() === '') {
        chyby.push('dny_v_tydnu u čísla potřebuje splneno_kdyz');
      }
    } else {
      chyby.push('neznámé pravidlo: ' + (pravidlo || '(prázdné)'));
    }
    return chyby;
  }


  return {
    VERZE: PRAVIDLA_VERZE,
    // datumy
    posunDatum: posunDatum,
    denVTydnu: denVTydnu,
    pondeli: pondeli,
    cisloTydne: cisloTydne,
    rozeberDny: rozeberDny,
    // den
    denniHodnota: denniHodnota,
    denniHodnoty: denniHodnoty,
    jeSplneno: jeSplneno,
    platiVDen: platiVDen,
    jePlanovanyDen: jePlanovanyDen,
    hodnoceniDne: hodnoceniDne,
    splnenoDne: splnenoDne,
    // plnění
    plneni: plneni,
    plneniSkupiny: plneniSkupiny,
    tyden: tyden,
    // Přehled v appce (fáze 7)
    naRade: naRade,
    hodnotaProSplneni: hodnotaProSplneni,
    rozeberCil: rozeberCil,
    // listy Denni a Tydny
    denniRadky: denniRadky,
    tydenniRadky: tydenniRadky,
    // kontrola
    chybyNastaveni: chybyNastaveni
  };
})();
