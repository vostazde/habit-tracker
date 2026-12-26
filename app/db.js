/**
 * Habit tracker – trvalé úložiště v telefonu (IndexedDB)
 * -------------------------------------------------------
 * IndexedDB = databáze zabudovaná v prohlížeči. Na rozdíl od localStorage unese i velká data
 * (desítky tisíc záznamů) a nezdržuje stránku. Data zůstanou i po zavření appky a restartu
 * telefonu – smažou se jen při „Vymazat data webu“ v Chrome.
 *
 * Používáme ji jako jednoduchý „šuplík s nálepkami“: klíč (text) → hodnota (cokoli).
 *   'kopie'    → kopie listů ze Sheetu { format, tabulka, navyky, nastaveni, zaznamy }
 *   'cekajici' → pole zápisů, které ještě nedorazily na server
 *
 * IndexedDB má staré „událostní“ rozhraní (onsuccess, onerror…). Tady ho balíme do Promise,
 * aby šlo ve zbytku appky psát jednoduše:   var x = await Db.nacti('kopie');
 */

var Db = (function () {

  var NAZEV_DB = 'habit-tracker';   // název databáze (každá adresa webu má vlastní)
  var VERZE_DB = 1;                 // zvýšit, kdyby se měnila struktura skladů
  var SKLAD = 'data';               // jediný „sklad“ (tabulka) klíč → hodnota

  var otevrena = null;              // Promise s otevřenou databází (otevírá se jen jednou)


  /** Otevře databázi (při prvním použití ji založí). */
  function otevri() {
    if (otevrena) return otevrena;
    otevrena = new Promise(function (hotovo, chyba) {
      if (!window.indexedDB) {
        chyba(new Error('Prohlížeč nepodporuje IndexedDB.'));
        return;
      }
      var pozadavek = indexedDB.open(NAZEV_DB, VERZE_DB);

      // Databáze ještě neexistuje (nebo má starší verzi) → založit sklad
      pozadavek.onupgradeneeded = function () {
        var db = pozadavek.result;
        if (!db.objectStoreNames.contains(SKLAD)) db.createObjectStore(SKLAD);
      };
      pozadavek.onsuccess = function () { hotovo(pozadavek.result); };
      pozadavek.onerror = function () { chyba(pozadavek.error); };
    });
    // Když otevření selže, příště to zkusit znovu
    otevrena.catch(function () { otevrena = null; });
    return otevrena;
  }


  /** Přečte hodnotu podle klíče (undefined = nic uloženo). */
  async function nacti(klic) {
    var db = await otevri();
    return new Promise(function (hotovo, chyba) {
      var pozadavek = db.transaction(SKLAD, 'readonly').objectStore(SKLAD).get(klic);
      pozadavek.onsuccess = function () { hotovo(pozadavek.result); };
      pozadavek.onerror = function () { chyba(pozadavek.error); };
    });
  }


  /**
   * Uloží několik hodnot najednou, např. { kopie: …, cekajici: … }.
   * Vše proběhne v jedné „transakci“ = buď se uloží všechno, nebo nic
   * (kopie a čekající tak nikdy nebudou navzájem nesouhlasit).
   * Ukládání jdou v pořadí, v jakém byla zavolána – novější nepřepíše starší omylem.
   */
  async function uloz(hodnoty) {
    var db = await otevri();
    return new Promise(function (hotovo, chyba) {
      var transakce = db.transaction(SKLAD, 'readwrite');
      var sklad = transakce.objectStore(SKLAD);
      Object.keys(hodnoty).forEach(function (klic) {
        sklad.put(hodnoty[klic], klic);
      });
      transakce.oncomplete = function () { hotovo(); };
      transakce.onerror = function () { chyba(transakce.error); };
      transakce.onabort = function () { chyba(transakce.error || new Error('Uložení přerušeno.')); };
    });
  }


  /**
   * Požádá prohlížeč, aby data appky nemazal sám při nedostatku místa.
   * U nainstalované appky (ikona na ploše) to Chrome obvykle povolí.
   * Výsledek jen informativní – appka funguje i bez toho.
   */
  async function pozadejOTrvalost() {
    if (!navigator.storage || !navigator.storage.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return navigator.storage.persist();
  }


  return {
    nacti: nacti,
    uloz: uloz,
    pozadejOTrvalost: pozadejOTrvalost
  };
})();
