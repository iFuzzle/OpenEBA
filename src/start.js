// Letzte Datei: Alle Module und Anmeldungen stehen, jetzt läuft es los. Alles im selben Durchlauf, ohne Warten.
(() => {
  // Forum und Testserver gehören zu keinem Spielstand
  if (!Seite.server) return;
  const sicher = (wo, fn) => { try { fn(); } catch (err) { Meldung.fehler(wo, err); } };

  if (Seite.angemeldet && Zeit.geladen === null) Meldung.fehler("Serverzeit der Seite nicht lesbar", new Error("currenttime fehlt"));
  sicher("Myrmidon-Block im Menü", () => Block.start());
  sicher("Einstellungen", () => Einstellungen.start());
  sicher("Eigene Seiten", () => Rahmen.start());
  sicher("Start der Funktionen", () => Register.starte());

  // Das alte openEBA hinterlässt nur etwas auf der Seite, wenn dort eine seiner Funktionen läuft, und je nach Reihenfolge erst nach uns
  setTimeout(() => sicher("Suche nach dem alten openEBA", () => {
    if (Dom.eins("[id^='eba_'], [class^='eba_'], [class*=' eba_'], .ebash, html[data-eba-sync], html[data-eba-zucht]")) {
      Meldung.hinweis("Das alte openEBA läuft auf dieser Seite auch. Beide zusammen stören sich; bitte eines im Skript-Manager ausschalten.", { taeglich: true });
    }
  }), 3000);
})();
