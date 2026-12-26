/**
 * Habit tracker – data appky a výpočty pro jeden den
 * ---------------------------------------------------
 * Data jsou v paměti (s nimi se počítá) a každá změna se navíc uloží do IndexedDB (db.js).
 * Při startu se paměť naplní z IndexedDB → appka hned ukáže data, i bez sítě.
 * Výpočty (denní hodnota, splnění, plnění v %) dělá pravidla.js – stejný soubor používá Apps Script.
 *
 * Pojmy:
 *   návyk   = 1 řádek listu Navyky   { id, skupina, nazev, typ, jednotka, agregace_den, splneno_kdyz, … }
 *   záznam  = 1 řádek listu Zaznamy  { id, datum, navyk_id, hodnota, zapsano, rusi_id }
 *   rušicí záznam = záznam s vyplněným rusi_id; ruší záznam s tímto id
 *   datum   = vždy text "RRRR-MM-DD" (texty jde porovnávat přímo: "2026-12-01" < "2026-12-25")
 */

var Data = (function () {

  // ----- Stav: kopie dat ze Sheetu -----
  var navyky = [];       // pořadí jako v listu Navyky
  var nastaveni = {};
  var zaznamy = [];      // pořadí jako v listu Zaznamy (index 0 = 2. řádek listu)
  var tabulka = '';      // název tabulky (TEST / ostrá)

  // Čekající = zapsané v appce, ale server je ještě nepotvrdil (odesílají se na pozadí).
  // Drží se zvlášť, aby "zaznamy" zůstaly přesnou kopií listu (kvůli přírůstkovému načítání).
  // Pro zobrazení se počítají obě skupiny dohromady → klepnutí se projeví hned.
  var cekajici = [];

  // Mezivýsledky – počítají se znovu jen po změně záznamů (viz zneplatniVypocty):
  var zrusenaId = null;      // množina id zrušených záznamů
  var hodnoty = null;        // denní hodnoty všech návyků { beh: { "2026-12-05": 1, … }, … }

  /** Záznamy se změnily → mezivýsledky spočítat znovu, až budou potřeba. */
  function zneplatniVypocty() {
    zrusenaId = null;
    hodnoty = null;
  }


  // =====================================================================
  // Uložení do telefonu (IndexedDB přes db.js)
  // =====================================================================

  // Verze tvaru uložené kopie. Kdyby se v budoucnu tvar změnil, zvýší se
  // a stará kopie se ignoruje (appka si stáhne vše znovu).
  var FORMAT_KOPIE = 1;

  // Co udělat, když se uložení nepovede (app.js sem dá zobrazení zprávy)
  var priChybeUlozeni = function (chyba) { console.error(chyba); };

  /**
   * Uloží do IndexedDB čekající a (sKopii = true) i kopii listů.
   * Kopie může být velká (tisíce záznamů), proto jen když se opravdu změnila;
   * čekající jsou malé a ukládají se po každém klepnutí.
   * Nečeká se na dokončení (trvá milisekundy) – appka mezitím normálně běží.
   */
  function uloz(sKopii) {
    var hodnoty = { cekajici: cekajici };
    if (sKopii) {
      hodnoty.kopie = { format: FORMAT_KOPIE, tabulka: tabulka, navyky: navyky,
                        nastaveni: nastaveni, zaznamy: zaznamy };
    }
    Db.uloz(hodnoty).catch(function (chyba) {
      priChybeUlozeni(new Error('Nepodařilo se uložit data v telefonu: ' + chyba.message));
    });
  }

  /**
   * Při startu: naplní paměť z IndexedDB. Vrací true, když byla uložená kopie listů.
   * Když IndexedDB nefunguje, vyhodí chybu – appka pak běží jen s pamětí (jako ve fázi 3).
   */
  async function obnovZUloziste() {
    var kopie = await Db.nacti('kopie');
    var ulozeneCekajici = await Db.nacti('cekajici');
    if (Array.isArray(ulozeneCekajici)) cekajici = ulozeneCekajici;
    if (kopie && kopie.format === FORMAT_KOPIE) {
      tabulka = kopie.tabulka || '';
      navyky = kopie.navyky || [];
      nastaveni = kopie.nastaveni || {};
      zaznamy = kopie.zaznamy || [];
    }
    zneplatniVypocty();
    return navyky.length > 0;
  }

  /** Zahodí čekající (při přepnutí na jinou tabulku patří k té staré). */
  function zahodCekajici() {
    cekajici = [];
    zneplatniVypocty();
    uloz(false);
  }


  // =====================================================================
  // Příjem dat z API
  // =====================================================================

  /**
   * Zpracuje odpověď akce "nacti".
   * od = 0 → server poslal všechno → naši kopii nahradíme.
   * od > 0 → server poslal jen nové řádky → přidáme je na konec.
   */
  function prijmiNacteni(odpoved) {
    navyky = odpoved.navyky || [];
    nastaveni = odpoved.nastaveni || {};
    tabulka = odpoved.tabulka || '';
    if (odpoved.od === 0) {
      zaznamy = odpoved.zaznamy.slice();
    } else {
      zaznamy = zaznamy.concat(odpoved.zaznamy);
    }
    // Čekající, které už server má (odpověď na zápis se ztratila), z čekajících vyřadit,
    // jinak by se zobrazily dvakrát
    if (cekajici.length > 0) {
      var naServeru = new Set(odpoved.zaznamy.map(function (z) { return String(z.id); }));
      cekajici = cekajici.filter(function (z) { return !naServeru.has(z.id); });
    }
    zneplatniVypocty();
    uloz(true);
  }

  /** Nové záznamy z appky → mezi čekající (hned se započítají do zobrazení i uloží). */
  function pridejCekajici(noveZaznamy) {
    cekajici = cekajici.concat(noveZaznamy);
    zneplatniVypocty();
    uloz(false);
  }

  /** Kopie seznamu čekajících (v pořadí, v jakém vznikly = v jakém se musí odeslat). */
  function dejCekajici() {
    return cekajici.slice();
  }

  /**
   * Zpracuje odpověď serveru na odeslání "odeslane" (akce "zapis"):
   * - vyřízené (pridano, preskoceno i chyby) vyřadit z čekajících,
   * - potvrzené (pridano) přidat do kopie listu, ve stejném pořadí, v jakém je server zapsal.
   * Přeskočené už na serveru byly (např. odpověď se minule ztratila) → dorazí přírůstkovým načtením.
   */
  function zpracujOdeslani(odeslane, odpoved) {
    var vyrizene = new Set(odpoved.pridano.concat(odpoved.preskoceno));
    odpoved.chyby.forEach(function (c) { vyrizene.add(c.id); });
    var pridano = new Set(odpoved.pridano);

    zaznamy = zaznamy.concat(odeslane.filter(function (z) { return pridano.has(z.id); }));
    cekajici = cekajici.filter(function (z) { return !vyrizene.has(z.id); });
    zneplatniVypocty();
    uloz(true);
  }

  /** Záznamy ze Sheetu + čekající = vše, co má appka zobrazit. */
  function vsechnyZaznamy() {
    return cekajici.length === 0 ? zaznamy : zaznamy.concat(cekajici);
  }

  /** Údaje pro přírůstkové načtení: kolik záznamů máme a id posledního. */
  function pozice() {
    var posledni = zaznamy[zaznamy.length - 1];
    return { od: zaznamy.length, posledniId: posledni ? String(posledni.id) : '' };
  }


  // =====================================================================
  // Návyky pro zvolený den
  // =====================================================================

  /**
   * Návyky platné v daný den (platny_od ≤ den ≤ platny_do), rozdělené do skupin:
   * [ { nazev: 'Pohyb', navyky: [ … ] }, … ]
   * Skupiny jsou v pořadí, v jakém se poprvé objeví v listu Navyky.
   * Ukončený návyk se tak skryje, ale do dnů, kdy platil, jde zapisovat zpětně.
   */
  function skupinyProDen(datum) {
    var skupiny = [];
    var podleNazvu = {};
    navyky.forEach(function (navyk) {
      if (!Pravidla.platiVDen(navyk, datum)) return;
      var nazev = String(navyk.skupina || 'Ostatní');
      if (!podleNazvu[nazev]) {
        podleNazvu[nazev] = { nazev: nazev, navyky: [] };
        skupiny.push(podleNazvu[nazev]);
      }
      podleNazvu[nazev].navyky.push(navyk);
    });
    return skupiny;
  }

  function najdiNavyk(id) {
    for (var i = 0; i < navyky.length; i++) {
      if (navyky[i].id === id) return navyky[i];
    }
    return null;
  }


  // =====================================================================
  // Denní stav návyku
  // =====================================================================

  /** Je záznam rušicí (má vyplněné rusi_id)? */
  function jeRusici(z) {
    return z.rusi_id !== undefined && z.rusi_id !== null && String(z.rusi_id) !== '';
  }

  /** Množina (Set) id všech zrušených záznamů. */
  function dejZrusenaId() {
    if (zrusenaId === null) {
      zrusenaId = new Set();
      vsechnyZaznamy().forEach(function (z) {
        if (jeRusici(z)) zrusenaId.add(String(z.rusi_id));
      });
    }
    return zrusenaId;
  }

  /**
   * Platné záznamy návyku v daný den = bez rušicích a bez zrušených.
   * Seřazené od nejstaršího po nejnovější (podle času zápisu "zapsano").
   */
  function platneZaznamy(navykId, datum) {
    var zrusena = dejZrusenaId();
    var vysledek = vsechnyZaznamy().filter(function (z) {
      return z.navyk_id === navykId &&
             String(z.datum) === datum &&
             !jeRusici(z) &&
             !zrusena.has(String(z.id));
    });
    // Časy ISO ("2026-12-25T18:00:00Z") jde řadit jako text
    vysledek.sort(function (a, b) {
      return String(a.zapsano) < String(b.zapsano) ? -1 : String(a.zapsano) > String(b.zapsano) ? 1 : 0;
    });
    return vysledek;
  }

  /** Denní hodnoty všech návyků (pravidla.js); počítají se znovu jen po změně záznamů. */
  function dejHodnoty() {
    if (hodnoty === null) hodnoty = Pravidla.denniHodnoty(navyky, vsechnyZaznamy());
    return hodnoty;
  }

  /**
   * Barva dne (proužek a pozadí řádku): true = zelená, false = červená, null = bez barvy.
   * Podle toho, co je zapsané (jako ve fázi 3) – nevyplněný den je bez barvy.
   * Navíc (fáze 5):
   *  - dnešek jen pomáhá: dnes jen zelená, červená až od zítřka,
   *  - neplánovaný den (pravidlo dny_v_tydnu) bez barvy – řádek je šedý.
   */
  function barvaDne(navyk, hodnota, datum, dnes) {
    if (!Pravidla.jePlanovanyDen(navyk, datum)) return null;
    var splneno = Pravidla.jeSplneno(navyk, hodnota);
    if (datum === dnes && splneno === false) return null;
    return splneno;
  }

  /**
   * Vše, co appka potřebuje k zobrazení jednoho návyku v daný den:
   *   zaznamy   – platné záznamy dne (pro detail čísla a rušení)
   *   hodnota   – denní hodnota, null = nevyplněno
   *   splneno   – barva dne (viz barvaDne)
   *   planovany – false = neplánovaný den u dny_v_tydnu (šedý řádek)
   *   plneni    – aktuální plnění k tomuto dni 0–1, null = nehodnoceno
   *   chyby     – chyby v nastavení návyku (prázdné = v pořádku)
   * dnes = dnešní datum (kvůli pravidlu „dnešek jen pomáhá“).
   */
  function stavNavyku(navyk, datum, dnes) {
    var platne = platneZaznamy(navyk.id, datum);
    var hodnota = Pravidla.denniHodnota(navyk, platne);
    var hodnotyNavyku = dejHodnoty()[String(navyk.id)] || {};
    return {
      zaznamy: platne,
      hodnota: hodnota,
      splneno: barvaDne(navyk, hodnota, datum, dnes),
      planovany: Pravidla.jePlanovanyDen(navyk, datum),
      plneni: Pravidla.plneni(navyk, hodnotyNavyku, datum, dnes),
      chyby: Pravidla.chybyNastaveni(navyk)
    };
  }


  // =====================================================================
  // Nové záznamy (zatím jen sestavení, odeslání řeší app.js)
  // =====================================================================

  /**
   * Jedinečné id záznamu. crypto.randomUUID() vyrobí např. "3f2b…-…" (36 znaků),
   * pravděpodobnost shody dvou id je prakticky nulová → bez domlouvání se serverem.
   */
  function noveId() {
    return crypto.randomUUID();
  }

  /** Nový běžný záznam (hodnota: stav 0/1, číslo). */
  function novyZaznam(navykId, datum, hodnota) {
    return {
      id: noveId(),
      datum: datum,
      navyk_id: navykId,
      hodnota: hodnota,
      zapsano: new Date().toISOString(),
      rusi_id: ''
    };
  }

  /** Nový rušicí záznam: ruší záznam "zruseny" (datum a návyk se kopírují pro přehlednost). */
  function rusiciZaznam(zruseny) {
    return {
      id: noveId(),
      datum: String(zruseny.datum),
      navyk_id: zruseny.navyk_id,
      hodnota: '',
      zapsano: new Date().toISOString(),
      rusi_id: String(zruseny.id)
    };
  }


  return {
    obnovZUloziste: obnovZUloziste,
    zahodCekajici: zahodCekajici,
    nastavPriChybeUlozeni: function (fce) { priChybeUlozeni = fce; },
    prijmiNacteni: prijmiNacteni,
    pridejCekajici: pridejCekajici,
    dejCekajici: dejCekajici,
    zpracujOdeslani: zpracujOdeslani,
    pozice: pozice,
    skupinyProDen: skupinyProDen,
    najdiNavyk: najdiNavyk,
    stavNavyku: stavNavyku,
    novyZaznam: novyZaznam,
    rusiciZaznam: rusiciZaznam,
    pocetZaznamu: function () { return zaznamy.length; },
    tabulka: function () { return tabulka; },
    maData: function () { return navyky.length > 0; }
  };
})();
