// Letzte Datei des Helferskripts. Ausgeschaltet bleibt es beim Eintrag im Menü des Skript-Managers.
(() => {
  // Forum und Testserver gehören zu keinem Spielstand
  if (!Seite.server) return;
  Manager.menue("Einstellungen und Status", Dialog.oeffne);
  Zuruf.start();
  Durchlauf.start(Dialog.frischeAuf);
})();
