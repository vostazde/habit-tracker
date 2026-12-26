/**
 * Habit tracker – komunikace s API (Apps Script web app)
 * -------------------------------------------------------
 * Popis API: docs/api.md
 *
 * Adresa API a token se NIKDY nepíšou do kódu. Zadávají se v nastavení appky
 * a ukládají se do localStorage = malé úložiště prohlížeče, jen v tomto zařízení.
 */

var Api = (function () {

  // Klíče, pod kterými jsou hodnoty uložené v localStorage
  var KLIC_URL = 'ht_url';
  var KLIC_TOKEN = 'ht_token';

  // Jak dlouho čekat na odpověď, než to vzdáme (Apps Script bývá pomalý, 1–5 s)
  var CASOVY_LIMIT_MS = 30000;


  /** Uložená adresa a token: { url, token } (prázdné texty, když nejsou zadané). */
  function nactiNastaveni() {
    return {
      url: localStorage.getItem(KLIC_URL) || '',
      token: localStorage.getItem(KLIC_TOKEN) || ''
    };
  }

  function ulozNastaveni(url, token) {
    localStorage.setItem(KLIC_URL, url);
    localStorage.setItem(KLIC_TOKEN, token);
  }

  function jeNastaveno() {
    var n = nactiNastaveni();
    return n.url !== '' && n.token !== '';
  }


  /**
   * Chyba sítě (není spojení / server neodpověděl včas) – odliší se od chyb API (špatný token…)
   * značkou chyba.sit = true. Appka pak jen ukáže „offline“ a zkusí to později, bez červené hlášky.
   */
  function chybaSite(puvodni) {
    var chyba = new Error(puvodni.name === 'AbortError'
      ? 'API neodpovědělo do 30 s.'
      : 'Nepodařilo se spojit s API (síť nebo špatná adresa).');
    chyba.sit = true;
    return chyba;
  }

  /**
   * Pošle jeden požadavek na API a vrátí odpověď (objekt).
   * Když se něco pokazí (síť, špatný token…), vyhodí chybu s českou zprávou.
   *
   * Proč Content-Type: text/plain? U "application/json" by se prohlížeč nejdřív
   * zeptal serveru, jestli smí (tzv. CORS preflight) – a to Apps Script neumí.
   * Obsah je ale pořád JSON, server si ho přečte sám.
   */
  async function posli(url, telo) {
    var prerusit = new AbortController();
    var casovac = setTimeout(function () { prerusit.abort(); }, CASOVY_LIMIT_MS);

    var http, odpoved;
    try {
      // 1) odeslat a počkat na odpověď – selže, když není síť (nebo vyprší čas)
      http = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(telo),
        signal: prerusit.signal
      });
    } catch (chyba) {
      clearTimeout(casovac);
      throw chybaSite(chyba);
    }
    try {
      // 2) přečíst JSON – selže, když server poslal něco jiného (např. chybovou stránku)
      odpoved = await http.json();
    } catch (chyba) {
      if (chyba.name === 'AbortError') throw chybaSite(chyba);
      throw new Error('API vrátilo nečitelnou odpověď (HTTP ' + http.status + ').');
    } finally {
      clearTimeout(casovac);
    }

    // Apps Script vrací vždy HTTP 200 → úspěch se pozná podle "ok"
    if (!odpoved || odpoved.ok !== true) {
      var zprava = (odpoved && odpoved.zprava) || 'Neznámá chyba API.';
      var chyba = new Error(zprava);
      chyba.kod = odpoved && odpoved.chyba;   // např. "spatny_token"
      throw chyba;
    }
    return odpoved;
  }


  /** Pošle požadavek s uloženou adresou a tokenem. */
  async function posliSTokenem(telo) {
    var n = nactiNastaveni();
    if (!n.url || !n.token) throw new Error('Chybí adresa API nebo token (Nastavení).');
    telo.token = n.token;
    return posli(n.url, telo);
  }


  /** ping: běží API na této adrese? (token není potřeba) */
  function ping(url) {
    return posli(url, { akce: 'ping' });
  }

  /**
   * nacti: návyky + nastavení + záznamy od pozice "od".
   * od = kolik záznamů už máme (0 = všechno), posledniId = id posledního z nich.
   */
  function nacti(od, posledniId) {
    var telo = { akce: 'nacti', od: od };
    if (od > 0) telo.posledni_id = posledniId;
    return posliSTokenem(telo);
  }

  /** zapis: pošle pole záznamů; server přidá ty, které ještě nezná. */
  function zapis(zaznamy) {
    return posliSTokenem({ akce: 'zapis', zaznamy: zaznamy });
  }


  // Co je vidět zvenku (ostatní funkce jsou „soukromé“ uvnitř)
  return {
    nactiNastaveni: nactiNastaveni,
    ulozNastaveni: ulozNastaveni,
    jeNastaveno: jeNastaveno,
    ping: ping,
    nacti: nacti,
    zapis: zapis
  };
})();
