/**
 * Habit tracker – API (Apps Script web app)
 * ------------------------------------------
 * Vstupní bod: Google zavolá doGet() nebo doPost(), když někdo otevře adresu web appky.
 * Popis API (akce, formát, chyby): docs/api.md
 *
 * Soubory projektu:
 *   api.js    – příjem požadavku, kontrola tokenu, rozcestník akcí (tento soubor)
 *   listy.js     – čtení a zápis listů Navyky, Nastaveni, Zaznamy
 *   menu.js      – menu „Habit tracker“ v tabulce (přepočet, noční přepočet, nový token)
 *   prepocet.js  – přepočet listů Denni a Tydny (fáze 5)
 *   pravidla     – kopie app/pravidla.js (výpočty plnění, stejné jako v appce)
 */

var VERZE_API = '1';

/**
 * Odpověď na ping: běží API? + verze pravidel (pravidla.js).
 * test-api.ps1 porovná pravidla_verze se souborem app/pravidla.js → pozná nezkopírovanou změnu.
 */
function ping_() {
  return {
    ok: true,
    aplikace: 'habit-tracker',
    verze: VERZE_API,
    pravidla_verze: typeof Pravidla === 'undefined' ? null : Pravidla.VERZE
  };
}

/** Název vlastnosti ve Script Properties, kde je uložený token. */
var TOKEN_VLASTNOST = 'API_TOKEN';


/**
 * GET = jen „ping“: ověří, že API běží. Nevrací žádná data, token není potřeba.
 * Dá se vyzkoušet prostým otevřením adresy web appky v prohlížeči.
 */
function doGet(e) {
  return odpoved_(ping_());
}


/**
 * POST = všechny ostatní akce. Tělo požadavku je JSON, např.:
 *   { "token": "…", "akce": "nacti", "od": 0 }
 * Odpověď je vždy JSON s polem "ok" (true/false).
 */
function doPost(e) {
  var vysledek;
  try {
    vysledek = zpracujPozadavek_(e);
  } catch (chyba) {
    if (chyba.kod) {
      // Očekávaná chyba, kterou jsme sami vyhodili přes apiChyba_()
      vysledek = { ok: false, chyba: chyba.kod, zprava: chyba.message };
    } else {
      // Nečekaná chyba (překlep v kódu, chybí sloupec…) → zapíše se i do protokolu Apps Scriptu
      console.error(chyba);
      vysledek = { ok: false, chyba: 'chyba_serveru', zprava: String(chyba) };
    }
  }
  return odpoved_(vysledek);
}


/** Přečte JSON z požadavku, ověří token a podle "akce" zavolá správnou funkci. */
function zpracujPozadavek_(e) {
  // 1) Rozbalit JSON z těla požadavku
  var pozadavek;
  try {
    pozadavek = JSON.parse(e.postData.contents);
  } catch (chyba) {
    throw apiChyba_('spatny_pozadavek', 'Tělo požadavku není platný JSON.');
  }
  if (!pozadavek || typeof pozadavek !== 'object') {
    throw apiChyba_('spatny_pozadavek', 'Tělo požadavku musí být JSON objekt.');
  }

  // 2) Ping funguje i bez tokenu (nic neprozradí)
  if (pozadavek.akce === 'ping') {
    return ping_();
  }

  // 3) Všechno ostatní jen se správným tokenem
  overToken_(pozadavek.token);

  // 4) Rozcestník akcí
  if (pozadavek.akce === 'nacti') {
    return akceNacti_(pozadavek);
  }
  if (pozadavek.akce === 'zapis') {
    return akceZapis_(pozadavek);
  }
  throw apiChyba_('spatny_pozadavek', 'Neznámá akce: ' + pozadavek.akce);
}


/**
 * Porovná token z požadavku s tokenem uloženým ve Script Properties.
 * Když token na serveru není nastavený, API odmítne všechno (bezpečnější výchozí stav).
 */
function overToken_(token) {
  var ulozeny = PropertiesService.getScriptProperties().getProperty(TOKEN_VLASTNOST);
  if (!ulozeny) {
    throw apiChyba_('token_nenastaven',
      'Na serveru není nastavený token. V tabulce: menu Habit tracker → Nový token API.');
  }
  // Záměrně stejná zpráva pro chybějící i špatný token (útočníkovi nic neprozradí)
  if (typeof token !== 'string' || token !== ulozeny) {
    throw apiChyba_('spatny_token', 'Chybí nebo nesedí token.');
  }
}


/** Vytvoří chybu s kódem, kterou doPost() převede na odpověď { ok: false, chyba: kod }. */
function apiChyba_(kod, zprava) {
  var chyba = new Error(zprava);
  chyba.kod = kod;
  return chyba;
}


/** Převede JS objekt na JSON odpověď web appky. */
function odpoved_(objekt) {
  return ContentService
    .createTextOutput(JSON.stringify(objekt))
    .setMimeType(ContentService.MimeType.JSON);
}
