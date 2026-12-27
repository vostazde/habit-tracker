/**
 * Habit tracker – menu v tabulce
 * ------------------------------
 * onOpen() spustí Google automaticky při otevření tabulky a přidá menu „Habit tracker“.
 * Přepočet a noční spouštěč: prepocet.js.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Habit tracker')
    .addItem('Přepočítat Denni a Tydny', 'prepocitejZMenu')
    .addSeparator()
    .addItem('Zapnout noční přepočet', 'zapniNocniPrepocet')
    .addItem('Vypnout noční přepočet', 'vypniNocniPrepocet')
    .addSeparator()
    .addItem('Zapnout políčko Přepočítat (Dashboard, Detail)', 'zapniPolickoPrepocitat')
    .addItem('Vypnout políčko Přepočítat', 'vypniPolickoPrepocitat')
    .addSeparator()
    .addItem('Nový token API…', 'novyToken')
    .addToUi();
}


/**
 * Vygeneruje nový token, uloží ho do Script Properties a ukáže ho ke zkopírování.
 * Starý token tím přestane platit → appku je pak potřeba nastavit novým tokenem.
 */
function novyToken() {
  var ui = SpreadsheetApp.getUi();
  var potvrzeni = ui.alert(
    'Nový token API',
    'Vytvořit nový token? Dosavadní token přestane platit a appku bude potřeba nastavit znovu.',
    ui.ButtonSet.YES_NO);
  if (potvrzeni !== ui.Button.YES) return;

  // 2× náhodné UUID bez pomlček = 64 znaků (0–9, a–f), cca 244 bitů náhody → nejde uhodnout
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty(TOKEN_VLASTNOST, token);

  var html = HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif">Token je uložený. Zkopíruj si ho (klikni do pole, Ctrl+C). ' +
    'Najdeš ho i v editoru Apps Script: Nastavení projektu → Vlastnosti skriptu → API_TOKEN.</p>' +
    '<textarea readonly rows="3" style="width:100%;font-family:monospace" onclick="this.select()">' +
    token + '</textarea>')
    .setWidth(460)
    .setHeight(170);
  ui.showModalDialog(html, 'Nový token API');
}
