// Suchorte für Ameisen und Futter (Draußen).
const Suchorte = (() => {
  // Woran man den Ort in der Überschrift des Spiels erkennt -> Fundort wie in der Tabelle der Arten.
  // Mars und Costa Rica heißen im Spiel beide "Südamerika: …", deshalb entscheidet der genauere Teil.
  const ORTE = [
    // Muster (Kleinschreibung)      Fundort
    [/mars/,                         "Südamerika: Mars-Plateau"],
    [/kaiserstuhl/,                  "Kaiserstuhl"],
    [/bulgarien|balkan/,             "Bulgarien"],
    [/frankreich|normandie/,         "Frankreich"],
    [/spanien|sierra/,               "Spanien"],
    [/orient|türkei|syrien/,         "Orient"],
    [/costa rica|corcovado/,         "Südamerika: Costa Rica"],
    [/süd-ost|indonesi/,             "Süd-Ost Asien"],
    [/arizona/,                      "Amerika: Arizona"],
    [/australien|down under/,        "Australien"],
    [/^stadt$/,                      "Stadt"],
    [/^wiese$/,                      "Wiese"],
    [/^wald$/,                       "Wald"]
  ];
  // Futtersuche: Name, Bild unter /img/tasks/, Dauer und Ertrag, Freischaltung, Verbesserung
  const FUTTER = [
    ["Futtertiere sammeln", "findfood.jpg",
      "Dauer 15, 30, 45 oder 60 Minuten. Längere Suchen geben weniger Ertrag pro Minute. Kosten 0 €. Liefert Futtertiere.",
      "Forschung Futtertiere, Stufe 2 (Futtertiersuche)", ""],
    ["Körner und Samen sammeln", "findfood_loewensamen.jpg",
      "Dauer 15, 30, 45 oder 60 Minuten. Längere Suchen geben weniger Ertrag pro Minute. Kosten 0 €. Liefert Körner und Samen.",
      "Forschung Futtertiere, Stufe 6 (Samensuche)",
      "nach 5000 gefundenen Samen und mit Futtertiere Stufe 10, Forschung Samensammeln, erhöht den Ertrag."],
    ["Blätter sammeln", "findfood_brombeere.jpg",
      "Dauer 15, 30, 45 oder 60 Minuten. Längere Suchen geben weniger Ertrag pro Minute. Kosten 0 €. Liefert Blätter für Blattschneiderameisen.",
      "Forschung Exotische Arten, Stufe 3 (Blättersammeln, mit Futtertiere Stufe 10)",
      "nach 2000 gefundenen Blättern, Exotische Arten Stufe 3 und Futtertiere Stufe 10, Forschung Blättersammeln (Werkzeug kaufen, dann drei Ertragsstufen), erhöht den Ertrag."]
  ];

  // Fundort zu einer Überschrift der Suchseite, unbekannt = null
  function finde(titel) {
    const t = String(titel).trim().toLowerCase(), o = ORTE.find(([muster]) => muster.test(t));
    return o ? o[1] : null;
  }
  // Arten eines Fundorts, nach Gruppe und Name sortiert (so steht die Tabelle der Arten schon, bis auf die Marsameise am Ende)
  const arten = (fundort) => Arten.alle().filter((a) => a.fundorte.includes(fundort));
  const futter = () => FUTTER.map(([name, bild, text, frei, besser]) => ({ name, bild, text, frei, besser }));
  return { finde, arten, futter };
})();
