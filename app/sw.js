/**
 * Habit tracker – Service Worker (appka se otevře i bez sítě)
 * ------------------------------------------------------------
 * Service Worker = skript, který prohlížeč spouští „vedle“ stránky. Stojí mezi appkou a sítí:
 * když appka chce soubor (index.html, app.js…), zeptá se nejdřív jeho.
 * My si při instalaci uložíme všechny soubory appky do „cache“ (schránky v telefonu)
 * a podáváme je odtud → appka se otevře i v letadlovém režimu.
 *
 * Co NEŘEŠÍ: data a zápisy. Ty jdou na API (Google) a ukládají se v IndexedDB (db.js).
 * Požadavky na API sem jen „projdou“ beze změny.
 *
 * Nová verze appky (rozhodnuto: použije se při dalším otevření):
 *  - Při nasazení na GitHub Pages workflow nahradí zástupný text v proměnné VERZE zkratkou commitu
 *    (.github/workflows/pages.yml) → soubor sw.js se změní.
 *  - Prohlížeč při otevření appky zkontroluje sw.js; když se liší, nainstaluje nový
 *    Service Worker na pozadí: stáhne všechny soubory do nové cache a starou smaže.
 *  - Běžící appka jede dál se starými soubory (má je už načtené),
 *    při dalším otevření se načte nová verze.
 */

var VERZE = '__VERZE__';            // doplní se při nasazení; na PC zůstane takto
var CACHE = 'ht-' + VERZE;          // název schránky, např. "ht-8e42c28"

// Soubory appky (cesty relativně k sw.js → fungují na localhost i na /habit-tracker/).
// Nový soubor appky = přidat sem, jinak offline chybí.
var SOUBORY = [
  './',
  'index.html',
  'styles.css',
  'api.js',
  'db.js',
  'pravidla.js',
  'data.js',
  'prehled.js',
  'app.js',
  'manifest.json',
  'ikony/ikona-192.png',
  'ikony/ikona-512.png',
  'ikony/ikona-maskovaci-512.png'
];

// Vývoj na PC (http://localhost:8000): soubory brát vždy ze serveru (změny kódu se projeví hned),
// ze schránky jen když server neběží. Online (GitHub Pages): vždy ze schránky = rychlé a offline.
var VYVOJ = self.location.hostname === 'localhost';


// ----- Instalace: stáhnout všechny soubory do nové schránky -----
self.addEventListener('install', function (udalost) {
  udalost.waitUntil(
    caches.open(CACHE)
      .then(function (schranka) {
        // cache: 'reload' = stáhnout opravdu ze serveru, ne z běžné mezipaměti prohlížeče
        // (GitHub Pages ji drží až 10 min → jinak by se mohla uložit stará verze)
        return schranka.addAll(SOUBORY.map(function (s) { return new Request(s, { cache: 'reload' }); }));
      })
      // Nečekat, až se všechna okna appky zavřou – nový Service Worker převezme hned.
      // Bezpečné: běžící appka má soubory načtené, nové se použijí při dalším otevření.
      .then(function () { return self.skipWaiting(); })
  );
});


// ----- Aktivace: smazat schránky starých verzí -----
self.addEventListener('activate', function (udalost) {
  udalost.waitUntil(
    caches.keys()
      .then(function (nazvy) {
        return Promise.all(nazvy
          .filter(function (n) { return n.indexOf('ht-') === 0 && n !== CACHE; })
          .map(function (n) { return caches.delete(n); }));
      })
      // Převzít i appku otevřenou poprvé (jinak by offline fungovala až po dalším otevření)
      .then(function () { return self.clients.claim(); })
  );
});


// ----- Každý požadavek appky na soubor -----
self.addEventListener('fetch', function (udalost) {
  var pozadavek = udalost.request;
  // API (jiná adresa, POST) a cokoli cizího: neřešit, nechat projít na síť
  if (pozadavek.method !== 'GET' || new URL(pozadavek.url).origin !== self.location.origin) return;

  udalost.respondWith(VYVOJ ? nejdrivSit(pozadavek) : nejdrivSchranka(pozadavek));
});

/**
 * Ze schránky; co v ní není (nemělo by nastat – např. schránka smazaná ručně), ze sítě
 * a rovnou uložit → schránka se sama doplní.
 */
function nejdrivSchranka(pozadavek) {
  // ignoreSearch: „index.html?x=1“ je pořád index.html
  return caches.match(pozadavek, { ignoreSearch: true }).then(function (ulozeno) {
    return ulozeno || zeSiteAUlozit(pozadavek);
  });
}

/** Ze sítě (a rovnou uložit do schránky); bez sítě ze schránky. */
function nejdrivSit(pozadavek) {
  return zeSiteAUlozit(pozadavek)
    .catch(function () {
      return caches.match(pozadavek, { ignoreSearch: true }).then(function (ulozeno) {
        return ulozeno || Promise.reject(new Error('Soubor není ve schránce: ' + pozadavek.url));
      });
    });
}

/** Stáhne soubor ze sítě a uloží kopii do schránky (jen úspěšné odpovědi). */
function zeSiteAUlozit(pozadavek) {
  return fetch(pozadavek).then(function (odpoved) {
    if (odpoved.ok) {
      var kopie = odpoved.clone();   // odpověď jde přečíst jen jednou → kopie do schránky
      caches.open(CACHE).then(function (schranka) { schranka.put(pozadavek, kopie); });
    }
    return odpoved;
  });
}
