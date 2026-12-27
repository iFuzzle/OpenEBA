// Wohnungen in der Reihenfolge des Spiels.
const Wohnungen = (() => {
  // Bild = /img/items/Wohnung_<Bild>.jpg; 0 Euro und 0 Punkte = Startwohnung
  const TABELLE = [
    // Wohnung                Regalplätze  Euro  benötigte Punkte  Bild
    ["Zimmer bei deinen Eltern",    2,     0,       0, "Eltern"],
    ["alter Schuppen",              3,   100,    2000, "Schuppen"],
    ["Dachboden bei Oma Gertrude",  4,   500,     500, "Dachboden"],
    ["Zimmerwohnung in Hochhaus",   6,  2000,   50000, "Hochhaus"],
    ["Haus",                        8,  5000,    5000, "Haus"],
    ["Schloss",                    12, 50000, 1000000, "Schloss"]
  ];
  const alle = () => TABELLE.map(([name, plaetze, preis, punkte, bild], i) => ({ nr: i + 1, name, plaetze, preis, punkte, bild }));
  return { alle };
})();
