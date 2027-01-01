/**
 * Testy pro app/pravidla.js – vymyšlená data, očekávané výsledky spočítané ručně.
 * Kalendář prosinec 2026: 1. 12. = úterý, 7. 12. = pondělí, 26. 12. = sobota.
 *
 * Každý test: test('popis', skutečný výsledek, očekávaný výsledek).
 * Čísla se porovnávají s tolerancí (0,1 + 0,2 není přesně 0,3), ostatní přes JSON.
 */

var vysledkyTestu = [];      // { skupina, popis, ok, skutecnost, ocekavano }
var aktualniSkupina = '';

function skupina(nazev) { aktualniSkupina = nazev; }

function stejne(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  return JSON.stringify(a) === JSON.stringify(b);
}

function test(popis, skutecnost, ocekavano) {
  vysledkyTestu.push({ skupina: aktualniSkupina, popis: popis, ok: stejne(skutecnost, ocekavano),
                       skutecnost: skutecnost, ocekavano: ocekavano });
}

/** Test, který nesmí spadnout: chyba v kódu se zapíše jako neúspěšný test. */
function bezpecne(popis, fce) {
  try { fce(); } catch (e) { test(popis + ' – SPADLO: ' + e.message, 'chyba', 'bez chyby'); }
}

// Pomocník: záznam. Čas zápisu roste s pořadím → pozdější záznam = novější.
var poradi = 0;
function z(navykId, datum, hodnota) {
  poradi++;
  return { id: 't' + poradi, datum: datum, navyk_id: navykId, hodnota: hodnota,
           zapsano: datum + 'T12:00:' + (poradi < 10 ? '0' : '') + (poradi % 60) + 'Z', rusi_id: '' };
}
function zrus(zaznam) {
  poradi++;
  return { id: 't' + poradi, datum: zaznam.datum, navyk_id: zaznam.navyk_id, hodnota: '',
           zapsano: zaznam.datum + 'T13:00:00Z', rusi_id: zaznam.id };
}

var DALEKO = '2027-06-30';   // "dnes" daleko v budoucnu → pravidlo o dnešku se neuplatní

var P = Pravidla;


// =====================================================================
// Vymyšlené návyky a záznamy
// =====================================================================

var NAVYKY = {
  beh:     { id: 'beh', skupina: 'Pohyb', typ: 'stav', pravidlo: 'pocet_dni', pocet: 1, okno_dni: 4,
             nevyplneno_jako: 'nula', vaha: 2, platny_od: '2026-12-01' },
  kroky:   { id: 'kroky', skupina: 'Pohyb', typ: 'cislo', agregace_den: 'soucet', splneno_kdyz: '>=8000',
             pravidlo: 'pocet_dni', pocet: 5, okno_dni: 7, nevyplneno_jako: 'nula', vaha: 1, platny_od: '2026-12-01' },
  spanek:  { id: 'spanek', skupina: 'Zdraví', typ: 'cislo', agregace_den: 'posledni', splneno_kdyz: '>=7',
             pravidlo: 'pocet_dni', pocet: 5, okno_dni: 7, nevyplneno_jako: 'vynechat', vaha: 1, platny_od: '2026-12-01' },
  voda:    { id: 'voda', skupina: 'Zdraví', typ: 'cislo', agregace_den: 'soucet', splneno_kdyz: '',
             pravidlo: 'hodnota_okno', pocet: 10, okno_dni: 7, nevyplneno_jako: 'nula', vaha: '0,5', platny_od: '2026-12-01' },
  alkohol: { id: 'alkohol', skupina: 'Zdraví', typ: 'cislo', agregace_den: 'soucet', splneno_kdyz: '<=0',
             pravidlo: 'pocet_dni', pocet: 5, okno_dni: 7, nevyplneno_jako: 'nula', vaha: 1, platny_od: '2026-12-01' },
  plavani: { id: 'plavani', skupina: 'Pohyb', typ: 'stav', pravidlo: 'dny_v_tydnu', dny: 'út,čt,ne',
             nevyplneno_jako: 'nula', vaha: 1, platny_od: '2026-12-01' }
};

var zrusenyKroky = z('kroky', '2026-12-03', 5000);
var prepsanySpanek = z('spanek', '2026-12-03', 6);

var ZAZNAMY = [
  // Běh: 5. 12., 10. 12., 15. 12., 18. 12.
  z('beh', '2026-12-05', 1), z('beh', '2026-12-10', 1), z('beh', '2026-12-15', 1), z('beh', '2026-12-18', 1),
  // Kroky (součet za den, cíl ≥ 8000): splněno 1., 2., 5., 6. → 4 dny ze 7
  z('kroky', '2026-12-01', 9000), z('kroky', '2026-12-02', 8500), z('kroky', '2026-12-03', 3000),
  zrusenyKroky, zrus(zrusenyKroky),                       // 5000 zapsáno a zrušeno → 3. 12. zůstane 3000
  z('kroky', '2026-12-05', 8000), z('kroky', '2026-12-06', 6000), z('kroky', '2026-12-06', 4000),
  z('kroky', '2026-12-07', 2000),
  // Spánek (vynechat): 1.–7. jen 4 zapsané noci, všechny ≥ 7; 8.–14. 2 dobré ze 4 zapsaných
  z('spanek', '2026-12-01', 7.5), prepsanySpanek, z('spanek', '2026-12-03', 8),   // 3. 12.: novější 8 přebije 6
  z('spanek', '2026-12-05', 7), z('spanek', '2026-12-07', 7.2),
  z('spanek', '2026-12-08', 7.5), z('spanek', '2026-12-10', 6), z('spanek', '2026-12-12', 8), z('spanek', '2026-12-14', 5.5),
  // Voda (součet za okno, cíl 10 l za 7 dní): 2 + 1,5 + 1,5 + 3 = 8 l
  z('voda', '2026-12-01', 2), z('voda', '2026-12-03', 1.5), z('voda', '2026-12-03', 1.5), z('voda', '2026-12-06', 3),
  // Bez alkoholu: 2 sklenky 4. 12., jinak nic (= 0 = splněno)
  z('alkohol', '2026-12-04', 2),
  // Plavání út, čt, ne: út 1. 12. ✓, st 2. 12. ✓ (neplánovaný), čt 3. 12. nic, ne 6. 12. ✓
  z('plavani', '2026-12-01', 1), z('plavani', '2026-12-02', 1), z('plavani', '2026-12-06', 1)
];

var navykyPole = Object.keys(NAVYKY).map(function (k) { return NAVYKY[k]; });
var H = P.denniHodnoty(navykyPole, ZAZNAMY);   // denní hodnoty všech návyků


// =====================================================================
// Testy
// =====================================================================

bezpecne('Datumy', function () {
  skupina('Datumy');
  test('posunDatum 31. 12. + 1', P.posunDatum('2026-12-31', 1), '2027-01-01');
  test('posunDatum 1. 3. 2026 − 1', P.posunDatum('2026-03-01', -1), '2026-02-28');
  test('posunDatum 1. 3. 2028 − 1 (přestupný rok)', P.posunDatum('2028-03-01', -1), '2028-02-29');
  test('denVTydnu 26. 12. 2026 = sobota (5)', P.denVTydnu('2026-12-26'), 5);
  test('denVTydnu 1. 12. 2026 = úterý (1)', P.denVTydnu('2026-12-01'), 1);
  test('denVTydnu 27. 12. 2026 = neděle (6)', P.denVTydnu('2026-12-27'), 6);
  test('pondeli k sobotě 26. 12.', P.pondeli('2026-12-26'), '2026-12-21');
  test('pondeli k pondělí 21. 12.', P.pondeli('2026-12-21'), '2026-12-21');
  test('pondeli k neděli 3. 1. 2027', P.pondeli('2027-01-03'), '2026-12-28');
  test('cisloTydne 21. 12. 2026', P.cisloTydne('2026-12-21'), '2026-52');
  test('cisloTydne 1. 1. 2027 (patří ještě do 2026)', P.cisloTydne('2027-01-01'), '2026-53');
  test('cisloTydne 4. 1. 2027', P.cisloTydne('2027-01-04'), '2027-01');
  test('cisloTydne 29. 12. 2025 (patří už do 2026)', P.cisloTydne('2025-12-29'), '2026-01');
  test('rozeberDny "út,čt,ne"', P.rozeberDny('út,čt,ne').dny, [1, 3, 6]);
  test('rozeberDny "Ut Ct NE" (bez diakritiky, velká písmena)', P.rozeberDny('Ut Ct NE').dny, [1, 3, 6]);
  test('rozeberDny "po;xx" – neznámá zkratka', P.rozeberDny('po;xx'), { dny: [0], nezname: ['xx'] });
});

bezpecne('Denní hodnota', function () {
  skupina('Denní hodnota a splnění dne');
  test('kroky 6. 12.: součet 6000 + 4000', H.kroky['2026-12-06'], 10000);
  test('kroky 3. 12.: zrušený záznam 5000 se nepočítá', H.kroky['2026-12-03'], 3000);
  test('spánek 3. 12.: posledni → novější 8 přebije 6', H.spanek['2026-12-03'], 8);
  test('voda 3. 12.: 1,5 + 1,5', H.voda['2026-12-03'], 3);
  test('kroky 4. 12.: nevyplněno (chybí v hodnotách)', H.kroky.hasOwnProperty('2026-12-04'), false);
  test('jeSplneno kroky 8000 ≥ 8000', P.jeSplneno(NAVYKY.kroky, 8000), true);
  test('jeSplneno "> 7,5" a 7,5', P.jeSplneno({ typ: 'cislo', splneno_kdyz: '> 7,5' }, 7.5), false);
  test('hodnoceniDne kroky 4. 12. (nula → 0 kroků)', P.hodnoceniDne(NAVYKY.kroky, H.kroky, '2026-12-04'), false);
  test('hodnoceniDne bez alkoholu 5. 12. (nula → 0 → splněno)', P.hodnoceniDne(NAVYKY.alkohol, H.alkohol, '2026-12-05'), true);
  test('hodnoceniDne spánek 2. 12. (vynechat → nehodnoceno)', P.hodnoceniDne(NAVYKY.spanek, H.spanek, '2026-12-02'), null);
  test('hodnoceniDne voda (bez splneno_kdyz → nedá se říct)', P.hodnoceniDne(NAVYKY.voda, H.voda, '2026-12-03'), null);
  test('hodnoceniDne kroky 30. 11. (před platny_od)', P.hodnoceniDne(NAVYKY.kroky, H.kroky, '2026-11-30'), null);
  test('plavání út 1. 12. ✓', P.hodnoceniDne(NAVYKY.plavani, H.plavani, '2026-12-01'), true);
  test('plavání st 2. 12. – neplánovaný den se nehodnotí', P.hodnoceniDne(NAVYKY.plavani, H.plavani, '2026-12-02'), null);
  test('plavání čt 3. 12. – nic → nesplněno', P.hodnoceniDne(NAVYKY.plavani, H.plavani, '2026-12-03'), false);
});

bezpecne('Plnění pocet_dni', function () {
  skupina('Aktuální plnění – pocet_dni (nula)');
  test('běh 3. 12.: okno 30. 11.–3. 12. začíná před platny_od → nehodnoceno', P.plneni(NAVYKY.beh, H.beh, '2026-12-03', DALEKO), null);
  test('běh 4. 12.: okno 1.–4. 12., žádný běh → 0 %', P.plneni(NAVYKY.beh, H.beh, '2026-12-04', DALEKO), 0);
  test('běh 5. 12.: běh 5. 12. → 100 %', P.plneni(NAVYKY.beh, H.beh, '2026-12-05', DALEKO), 1);
  test('běh 8. 12.: okno 5.–8. 12. → 100 %', P.plneni(NAVYKY.beh, H.beh, '2026-12-08', DALEKO), 1);
  test('běh 9. 12.: okno 6.–9. 12. → 0 %', P.plneni(NAVYKY.beh, H.beh, '2026-12-09', DALEKO), 0);
  test('kroky 7. 12.: 4 splněné dny z potřebných 5 → 80 %', P.plneni(NAVYKY.kroky, H.kroky, '2026-12-07', DALEKO), 0.8);
  test('kroky 6. 12.: okno začíná 30. 11. → nehodnoceno', P.plneni(NAVYKY.kroky, H.kroky, '2026-12-06', DALEKO), null);
  test('bez alkoholu 7. 12.: 6 splněných dní z 5 → strop 100 %', P.plneni(NAVYKY.alkohol, H.alkohol, '2026-12-07', DALEKO), 1);

  skupina('Aktuální plnění – pocet_dni (vynechat)');
  test('spánek 7. 12.: 4 zapsané noci, všechny dobré → 4/4 vs 5/7 → strop 100 %', P.plneni(NAVYKY.spanek, H.spanek, '2026-12-07', DALEKO), 1);
  test('spánek 14. 12.: 2 dobré ze 4 zapsaných → (2/4)/(5/7) = 70 %', P.plneni(NAVYKY.spanek, H.spanek, '2026-12-14', DALEKO), 0.7);
  test('spánek 22. 12.: týden nic zapsáno → nehodnoceno', P.plneni(NAVYKY.spanek, H.spanek, '2026-12-22', DALEKO), null);
});

bezpecne('Plnění hodnota_okno a dny_v_tydnu', function () {
  skupina('Aktuální plnění – hodnota_okno a dny_v_tydnu');
  test('voda 7. 12.: 8 l z 10 l → 80 %', P.plneni(NAVYKY.voda, H.voda, '2026-12-07', DALEKO), 0.8);
  test('plavání 1. 12.: hodnotí se hned (bez čekání na celé okno) → 100 %', P.plneni(NAVYKY.plavani, H.plavani, '2026-12-01', DALEKO), 1);
  test('plavání 6. 12.: út ✓, čt ✗, ne ✓ → 2/3', P.plneni(NAVYKY.plavani, H.plavani, '2026-12-06', DALEKO), 2 / 3);
  test('plavání 30. 11.: před platny_od → nehodnoceno', P.plneni(NAVYKY.plavani, H.plavani, '2026-11-30', DALEKO), null);
});

bezpecne('Dnešek', function () {
  skupina('Dnešek jen pomáhá');
  var behD = { id: 'beh_d', typ: 'stav', pravidlo: 'pocet_dni', pocet: 1, okno_dni: 4,
               nevyplneno_jako: 'nula', platny_od: '2026-11-01' };
  test('běh naposled před 5 dny (4. 12.), dnes 9. 12., ještě neběžel → 0 %',
       P.plneni(behD, { '2026-12-04': 1 }, '2026-12-09', '2026-12-09'), 0);
  test('… a dnes uběhl → hned 100 %',
       P.plneni(behD, { '2026-12-04': 1, '2026-12-09': 1 }, '2026-12-09', '2026-12-09'), 1);
  test('běh naposled před 4 dny (5. 12.), dnes 9. 12. → platí okno do včerejška = 100 %',
       P.plneni(behD, { '2026-12-05': 1 }, '2026-12-09', '2026-12-09'), 1);
  test('… stejná data, 9. 12. už není dnešek → 0 %',
       P.plneni(behD, { '2026-12-05': 1 }, '2026-12-09', DALEKO), 0);
  test('barva dneška: kroky 7. 12. jen 2000, dnes 7. 12. → bez barvy',
       P.splnenoDne(NAVYKY.kroky, H.kroky, '2026-12-07', '2026-12-07'), null);
  test('barva: kroky 7. 12. jen 2000, dnes 8. 12. → nesplněno',
       P.splnenoDne(NAVYKY.kroky, H.kroky, '2026-12-07', '2026-12-08'), false);
  test('barva dneška: splněný dnešek je zelený',
       P.splnenoDne(NAVYKY.kroky, H.kroky, '2026-12-05', '2026-12-05'), true);

  skupina('Dnešek v běžícím týdnu');
  test('pondělí 7. 12. ráno, nic → týden nehodnocen',
       P.tyden(behD, {}, '2026-12-07', '2026-12-07').plneni, null);
  test('pondělí 7. 12., dnes uběhl → 1 / (1 × 1/4) → 100 %',
       P.tyden(behD, { '2026-12-07': 1 }, '2026-12-07', '2026-12-07').plneni, 1);
  test('středa 9. 12., běh v úterý → do včerejška 2 dny, dnešek nepomůže → dni_hodnocenych 2',
       P.tyden(behD, { '2026-12-08': 1 }, '2026-12-07', '2026-12-09').dni_hodnocenych, 2);
  test('budoucí týden → nic hodnoceno',
       P.tyden(behD, {}, '2026-12-14', '2026-12-09'), { dni_hodnocenych: 0, ocekavano: 0, splneno: 0, plneni: null });
});

bezpecne('Týdenní report', function () {
  skupina('Týdenní report (R1: splněno / očekáváno)');
  test('běh, týden 7.–13. 12.: 1 běh / očekáváno 7 × 1/4 = 1,75 → 57,1 %',
       P.tyden(NAVYKY.beh, H.beh, '2026-12-07', DALEKO),
       { dni_hodnocenych: 7, ocekavano: 1.75, splneno: 1, plneni: 1 / 1.75 });
  test('běh, týden 14.–20. 12.: 2 běhy / 1,75 → strop 100 %',
       P.tyden(NAVYKY.beh, H.beh, '2026-12-14', DALEKO).plneni, 1);
  test('běh, týden 30. 11.–6. 12.: platí až od út 1. 12. → 6 dní, očekáváno 1,5, 1 běh → 66,7 %',
       P.tyden(NAVYKY.beh, H.beh, '2026-11-30', DALEKO),
       { dni_hodnocenych: 6, ocekavano: 1.5, splneno: 1, plneni: 1 / 1.5 });
  var spanekTyden = P.tyden(NAVYKY.spanek, H.spanek, '2026-12-07', DALEKO);
  test('spánek, týden 7.–13. 12.: zapsané 4 noci, 3 dobré, očekáváno 4 × 5/7 → strop 100 %',
       [spanekTyden.dni_hodnocenych, spanekTyden.splneno, spanekTyden.plneni], [4, 3, 1]);
  test('spánek, týden 7.–13. 12.: očekáváno 4 × 5/7 = 2,857', spanekTyden.ocekavano, 20 / 7);
  test('voda, týden 30. 11.–6. 12.: 8 l / (6 dní × 10/7) = 93,3 %',
       P.tyden(NAVYKY.voda, H.voda, '2026-11-30', DALEKO).plneni, 8 / (60 / 7));
  test('plavání, týden 30. 11.–6. 12.: 2 ze 3 plánovaných dní',
       P.tyden(NAVYKY.plavani, H.plavani, '2026-11-30', DALEKO),
       { dni_hodnocenych: 3, ocekavano: 3, splneno: 2, plneni: 2 / 3 });
});

bezpecne('Skupina', function () {
  skupina('Plnění skupiny (vážený průměr)');
  test('váhy 2 × 50 % + 1 × 100 % + nehodnocený → 2/3',
       P.plneniSkupiny([{ vaha: 2, plneni: 0.5 }, { vaha: 1, plneni: 1 }, { vaha: 1, plneni: null }]), 2 / 3);
  test('váha "0,5" (text z tabulky) a prázdná váha = 1 → 0,5 / 1,5',
       P.plneniSkupiny([{ vaha: '0,5', plneni: 1 }, { vaha: '', plneni: 0 }]), 1 / 3);
  test('váha 0 se nepočítá', P.plneniSkupiny([{ vaha: 0, plneni: 0 }, { vaha: 1, plneni: 1 }]), 1);
  test('nic hodnoceno → nehodnoceno', P.plneniSkupiny([{ vaha: 1, plneni: null }]), null);
});

bezpecne('Na řadě dnes', function () {
  skupina('Na řadě dnes (fáze 7)');
  var r;
  r = P.naRade(NAVYKY.beh, H.beh, '2026-12-09');
  test('běh 9. 12.: naposled 5. 12. (okno 4) → bez dneška 0 %, se splněním 100 %, hrozí',
       r, { hrozi: true, plneniBez: 0, plneniS: 1, chybi: null });
  test('běh 8. 12.: 5. 12. je pořád v okně → není na řadě', P.naRade(NAVYKY.beh, H.beh, '2026-12-08'), null);
  test('běh 10. 12.: dnes už uběhl → není na řadě', P.naRade(NAVYKY.beh, H.beh, '2026-12-10'), null);

  r = P.naRade(NAVYKY.kroky, H.kroky, '2026-12-07');
  test('kroky 7. 12.: 4 z 5 dní → bez dneška 80 %', r.plneniBez, 0.8);
  test('kroky 7. 12.: se splněním 100 %', r.plneniS, 1);
  test('kroky 7. 12.: včerejší okno začíná před platny_od → nehrozí', r.hrozi, false);
  test('kroky 7. 12.: zapsáno 2000, cíl ≥ 8000 → chybí 6000', r.chybi, 6000);

  test('bez alkoholu 10. 12.: nezapsaný den = 0 = splněno → není na řadě',
       P.naRade(NAVYKY.alkohol, H.alkohol, '2026-12-10'), null);

  test('plavání st 2. 12.: neplánovaný den → není na řadě', P.naRade(NAVYKY.plavani, H.plavani, '2026-12-02'), null);
  test('plavání čt 3. 12.: út ✓, dnes nic → bez dneška 50 %, se splněním 100 %, hrozí',
       P.naRade(NAVYKY.plavani, H.plavani, '2026-12-03'), { hrozi: true, plneniBez: 0.5, plneniS: 1, chybi: null });

  r = P.naRade(NAVYKY.voda, H.voda, '2026-12-07');
  test('voda 7. 12.: 8 l z 10 l → bez dneška 80 %', r.plneniBez, 0.8);
  test('voda 7. 12.: chybí 2 l', r.chybi, 2);
  test('voda 7. 12.: nehrozí (včerejší okno před platny_od), se splněním 100 %', [r.hrozi, r.plneniS], [false, 1]);
  test('voda: cíl okna splněný → není na řadě',
       P.naRade(NAVYKY.voda, { '2026-12-01': 6, '2026-12-05': 5 }, '2026-12-07'), null);

  r = P.naRade(NAVYKY.spanek, H.spanek, '2026-12-14');
  test('spánek 14. 12.: zapsáno 5,5 (✗) → bez dneška 70 %', r.plneniBez, 0.7);
  test('spánek 14. 12.: se splněním 3 dobré ze 4 → strop 100 %, hrozí (včera 100 %), chybí se neukazuje',
       [r.plneniS, r.hrozi, r.chybi], [1, true, null]);

  var behUkonceny = Object.assign({}, NAVYKY.beh, { platny_do: '2026-12-08' });
  test('ukončený návyk → není na řadě', P.naRade(behUkonceny, H.beh, '2026-12-09'), null);
  test('chybné nastavení → není na řadě',
       P.naRade({ typ: 'stav', pravidlo: 'pocet_dni', okno_dni: 4 }, {}, '2026-12-09'), null);
  test('běh 3. 12.: okno ještě není celé v platnosti → není na řadě', P.naRade(NAVYKY.beh, H.beh, '2026-12-03'), null);

  test('hodnotaProSplneni: stav → 1', P.hodnotaProSplneni(NAVYKY.beh), 1);
  test('hodnotaProSplneni: "> 7,5" → 8,5', P.hodnotaProSplneni({ typ: 'cislo', splneno_kdyz: '> 7,5' }), 8.5);
  test('hodnotaProSplneni: "<=0" → 0', P.hodnotaProSplneni(NAVYKY.alkohol), 0);
  test('hodnotaProSplneni: bez cíle → null', P.hodnotaProSplneni(NAVYKY.voda), null);
});

bezpecne('Řádky Denni a Tydny', function () {
  skupina('Řádky pro listy Denni a Tydny');
  var kratky = { id: 'kratky', skupina: 'Test', typ: 'stav', pravidlo: 'pocet_dni', pocet: 1, okno_dni: 1,
                 nevyplneno_jako: 'nula', vaha: 1, platny_od: '2026-12-01', platny_do: '2026-12-05' };
  var novy = { id: 'novy', skupina: 'Test', typ: 'stav', pravidlo: 'pocet_dni', pocet: 1, okno_dni: 1,
               nevyplneno_jako: 'nula', vaha: 1, platny_od: '2026-12-24' };
  var zaznamy = [z('kratky', '2026-12-02', 1)];
  var denni = P.denniRadky([kratky, novy], zaznamy, '2026-12-26');
  test('Denni: ukončený návyk 1.–5. 12. (5) + nový 24.–26. 12. (3) = 8 řádků', denni.length, 8);
  test('Denni: 1. 12. nevyplněno → hodnota prázdná, nesplněno, 0 %', denni[0],
       { datum: '2026-12-01', skupina: 'Test', navyk_id: 'kratky', hodnota: '', splneno: 0, plneni: 0 });
  test('Denni: 2. 12. ✓', denni[1],
       { datum: '2026-12-02', skupina: 'Test', navyk_id: 'kratky', hodnota: 1, splneno: 1, plneni: 1 });
  test('Denni: dnešek 26. 12. nesplněný → splneno prázdné (dnešek jen pomáhá)', denni[7].splneno, '');
  var tydny = P.tydenniRadky([kratky], zaznamy, '2026-12-26');
  test('Tydny: ukončený návyk → 1 týden', tydny.length, 1);
  test('Tydny: týden 30. 11. (2026-49), 5 dní, očekáváno 5, splněno 1 → 20 %', tydny[0],
       { tyden_od: '2026-11-30', tyden: '2026-49', skupina: 'Test', navyk_id: 'kratky',
         dni_hodnocenych: 5, ocekavano: 5, splneno: 1, procento: 0.2 });
  var vsechny = P.tydenniRadky(navykyPole, ZAZNAMY, '2026-12-26');
  test('Tydny: 6 návyků × 4 týdny (30. 11.–26. 12.) = 24 řádků', vsechny.length, 24);
});

bezpecne('Kontrola nastavení', function () {
  skupina('Kontrola nastavení návyku');
  test('běh je v pořádku', P.chybyNastaveni(NAVYKY.beh), []);
  test('plavání je v pořádku', P.chybyNastaveni(NAVYKY.plavani), []);
  test('pocet_dni bez pocet a okno_dni → 2 chyby',
       P.chybyNastaveni({ typ: 'stav', pravidlo: 'pocet_dni' }).length, 2);
  test('dny_v_tydnu s překlepem "út,xx"',
       P.chybyNastaveni({ typ: 'stav', pravidlo: 'dny_v_tydnu', dny: 'út,xx' }), ['dny: neznámé zkratky xx']);
  test('neznámé pravidlo', P.chybyNastaveni({ typ: 'stav', pravidlo: 'tyden' }), ['neznámé pravidlo: tyden']);
  test('chybné nastavení se nehodnotí',
       P.plneni({ typ: 'stav', pravidlo: 'pocet_dni', okno_dni: 4 }, {}, '2026-12-09', DALEKO), null);
});


// =====================================================================
// Zobrazení výsledků
// =====================================================================

(function zobraz() {
  var ok = vysledkyTestu.filter(function (v) { return v.ok; }).length;
  var celkem = vysledkyTestu.length;
  var souhrn = document.getElementById('souhrn');
  souhrn.textContent = (ok === celkem ? '✓ Vše OK: ' : '✗ Chyby: ') + ok + ' / ' + celkem +
                       ' (verze pravidel ' + Pravidla.VERZE + ')';
  souhrn.className = ok === celkem ? 'ok' : 'chyba';

  var html = '';
  var posledni = null;
  vysledkyTestu.forEach(function (v) {
    if (v.skupina !== posledni) {
      if (posledni !== null) html += '</table>';
      html += '<h2>' + v.skupina + '</h2><table><tr><th></th><th>Test</th><th>Výsledek</th><th>Očekáváno</th></tr>';
      posledni = v.skupina;
    }
    html += '<tr class="' + (v.ok ? '' : 'chyba') + '"><td>' + (v.ok ? '✓' : '✗') + '</td><td>' + v.popis +
            '</td><td>' + JSON.stringify(v.skutecnost) + '</td><td>' + JSON.stringify(v.ocekavano) + '</td></tr>';
  });
  html += '</table>';
  document.getElementById('vysledky').innerHTML = html;
})();
