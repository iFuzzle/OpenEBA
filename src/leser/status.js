// Kopf jeder Spielseite (div#status): Name, Geld, Punkte, laufende Aktion.
const LeseStatus = (() => {
  return (doc) => {
    const kopf = doc && Dom.eins("[id='status']", doc);
    if (!kopf) { return null; }
    // Meldungen können in den Kopf verschoben sein, auch dort stehen Beträge
    const t = Lesen.text(kopf, "#message, #error, #headercountdown");
    const profil = Lesen.eins("a[href*='profil.php?id=']", kopf);
    if (!profil && !/Geld:/.test(t)) { return null; } // abgemeldet
    const s = { geld: Lesen.centNach("Geld:", t), punkte: null, name: Lesen.text(profil) || null,
      id: profil ? Lesen.parameter(Lesen.verweis(profil), "id") : null, aktionBis: null, serverzeit: Zeit.ausSeite(doc),
      ungelesen: null, fehlt: [] };
    const p = /Punkte:\s*(-?[\d.]+)/.exec(t);
    s.punkte = p ? Lesen.zahl(p[1]) : null;
    if (Dom.eins("img[src*='email_new']", kopf)) { s.ungelesen = true; }
    else if (Dom.eins("img[src*='email_old']", kopf)) { s.ungelesen = false; }

    // "Aktion: bis 25.12.2026 15:03:54" setzt erst ein Skript ein; der Text steht schon in dessen Aufruf
    const zaehler = Lesen.restSekunden(kopf, "headercountdown");
    const feld = Dom.eins("[id='headercountdown']", kopf);
    const anzeige = (zaehler ? zaehler.vorspann : "") + " " + (feld ? feld.textContent : "");
    const bis = /bis\s+(\d.*)/.exec(anzeige);
    s.aktionBis = bis ? Lesen.zeitpunkt(bis[1]) : null;
    if (s.aktionBis === null && zaehler) { s.fehlt.push("aktionBis"); }
    for (const f of ["geld", "punkte", "name", "id", "serverzeit", "ungelesen"]) { if (s[f] === null) { s.fehlt.push(f); } }
    return s;
  };
})();
