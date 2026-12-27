// Futtersorten: Werte aus dem Lexikon.
const Futter = (() => {
  // Zersetzung  Frische in %, die je Tick verloren geht (Grundwert ohne Forschung)
  // Vermehrung  nur bei Arten, die man züchten kann; die Einheit nennt das Spiel nicht
  // Preis, Gramm   Packung im Ameisenshop; null = nicht im Shop
  const TABELLE = [
    // Sorte                   Art      Zersetzung Vermehrung Preis Gramm
    ["Mehlwürmer",            "Protein",       1.2,  0.3, 1.49, 50],
    ["Maden",                 "Protein",       1.1, null, 1.99, 50],
    ["Grashüpfer",            "Protein",      0.95, null, null, null],
    ["Regenwürmer",           "Protein",      0.85, null, null, null],
    ["Baumwanzen",            "Protein",      0.75, null, null, null],
    ["Käferlarven",           "Protein",      0.65, null, null, null],
    ["Heimchen",              "Protein",      1.75, 0.45, 5.99, 50],
    ["Waldschaben",           "Protein",       2.5,  0.6, 9.99, 50],
    ["Zuckerwasser",          "Zuckerhaltig",  0.7, null, 0.99, 50],
    ["gemixtes Zuckerwasser", "Zuckerhaltig",  0.6, null, null, null],
    ["Honig",                 "Zuckerhaltig",  0.3, null, 2.99, 200],
    ["Grassamen",             "Körner",        0.3, null, 5.99, 100],
    ["Löwenzahnsamen",        "Körner",        0.5, null, null, null],
    ["Brombeerblätter",       "Blätter",         2, null, null, null]
  ];
  // Freischaltung, soweit sie nicht im Forschungszweig Futtertiere steht
  const FREI = {
    "Mehlwürmer":            "von Beginn an (Shop)",
    "Zuckerwasser":          "von Beginn an (Shop)",
    "Grassamen":             "von Beginn an (Shop)",
    "gemixtes Zuckerwasser": "Zuckerwasser selbst herstellen, Stufe 1 (Mixer)",
    "Brombeerblätter":       "Blättersammeln"
  };

  function alle() {
    return TABELLE.map(([name, art, zersetzung, vermehrung, preis, gramm]) => {
      const stufe = FREI[name] ? null : Forschung.stufeMit("futt", "Futter: " + name);
      return { name, art, zersetzung, vermehrung, preis, gramm, zuechtbar: vermehrung != null,
               frei: FREI[name] || (stufe ? "Futtertiere, Stufe " + stufe : null), freiStufe: stufe || (/Beginn/.test(FREI[name]) ? 0 : null) };
    });
  }
  function finde(name) { const n = String(name).trim().toLowerCase(); return alle().find((f) => f.name.toLowerCase() === n) || null; }

  // Zersetzung mit erforschter Stufe des Zweigs Futtertiere. "x % länger haltbar" heißt im Spiel: Zersetzung * (1 - x);
  // auf Stufe 10 an sechs Sorten gemessen.
  const rate = (grundwert, stufe) => grundwert * (1 - (Forschung.prozent("futt", stufe) || 0) / 100);
  // Ticks, bis die Frische von allein 0 % erreicht
  const ticks = (r) => Math.ceil(Math.round(100 / r * 1e6) / 1e6);
  return { alle, finde, rate, ticks };
})();
