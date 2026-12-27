// Ameisenarten: Werte je Art, Verkauf, Bilder.
// Vorrang bei Widersprüchen: Lexikon im Spiel, dann die Community-Spielhilfe. null = unbekannt.
const Arten = (() => {
  const GRUPPEN = { 1: "Einheimisch", 2: "Südeuropäisch", 3: "Exotisch" };

  // Gr       1 einheimisch, 2 südeuropäisch, 3 exotisch
  // Punkte, Arbeiter   ausgewachsene Kolonie mit einer Königin
  // +Normal, +Speed    zusätzliche Arbeiterinnen je weiterer Königin; 0 = monogyn (weitere Königinnen ändern nichts)
  // Nest, Formi        Platzbedarf dieser Kolonie ohne Brut
  // Brut m   Brut je Arbeiterin, aus eigenen Messreihen geschätzt (oberer Wert)
  // Brut t   Brut je Arbeiterin laut Spielhilfe; es gilt der größere der beiden Werte
  // Ei, La, Pu         Entwicklungsdauer in Stunden (Normalserver; Speedserver ein Fünftel)
  // Preis    Kaufpreis im Ameisenshop in Euro
  const TABELLE = [
    // Art                       Gr  Punkte Arbeiter  +Normal  +Speed    Nest   Formi Brut m Brut t Ei  La  Pu   Preis  Futter            Fundorte
    ["Camponotus herculeanus",    1,   5000,   10000,      0,      0,   4000,   4000, 0.36, null, 20, 35, 18,   null, "Zucker/Protein", "Wald, Kaiserstuhl, Bulgarien"],
    ["Camponotus ligniperda",     1,   4000,   10000,      0,      0,   4000,   4000, null, null, 20, 35, 18,  29.99, "Zucker/Protein", "Wald, Kaiserstuhl"],
    ["Formica fusca",             1,   1250,    5000,   2000,   3000,   1000,   1000,  0.2, null, 13, 20, 14,  19.99, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Formica sanguinea",         1,  10000,   10000,   2000,   2000,   3000,   3000, null, null, 14, 25, 15,   null, "Zucker/Protein", "Wald"],
    ["Lasius emarginatus",        1,  15000,   50000,      0,      0,   5000,   5500, null, null, 10, 16, 10,   null, "Zucker/Protein", "Wiese, Kaiserstuhl"],
    ["Lasius flavus",             1,  12000,  100000,      0,      0,  10000,   2000, 0.18, null, 11, 16, 12,   9.99, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Lasius fuliginosus",        1, 500000, 1000000,  50000,   null, 100000, 110000, null, null, 15, 20, 18,   null, "Zucker/Protein", "Stadt, Wiese, Wald"],
    ["Lasius niger",              1,   5000,   50000,      0,      0,   5000,   7500, 0.16, null, 10, 15,  8,      5, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl, Bulgarien"],
    ["Myrmica rubra",             1,   4000,   20000,   5000,  10000,   3000,   4000, 0.12, null, 12, 17, 13,  12.99, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Myrmica ruginodis",         1,  30000,  100000,  10000,  80000,  20000,  20000, null, null, 13, 18, 14,   null, "Zucker/Protein", "Wiese, Wald, Kaiserstuhl"],
    ["Ponera coarctata",          1,   2500,     125,      0,      0,   6.25,   12.5, null, null, 15, 17, 15,   null, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Solenopsis fugax",          1, 125000,  250000,      0,      0,  17500,  25000, 0.15, null, 13, 18, 14,   null, "Zucker/Protein", "Stadt, Wiese, Kaiserstuhl"],
    ["Temnothorax nylanderi",     1,    250,     250,      0,      0,   12.5,     25, 0.24, null, 13, 18, 14,   null, "Zucker/Protein", "Wald"],
    ["Anochetus ghilianii",       2,  10000,     100,      0,      0,     12,     12, null, null, 13, 14, 13,   null, "Zucker/Protein", "Spanien"],
    ["Aphaenogaster senilis",     2,   5000,   10000,      0,      0,   3000,   3000, 0.49, null, 12, 25, 14,   null, "Zucker/Protein", "Bulgarien, Spanien"],
    ["Camponotus cruentatus",     2,  70000,  100000,      0,      0,  45000,  45000, 0.29, null, 12, 25, 14,   null, "Zucker/Protein", "Spanien"],
    ["Camponotus lateralis",      2,  75000,   10000,      0,      0,   3500,   3500, null, null, 11, 24, 13,   null, "Zucker/Protein", "Bulgarien, Frankreich, Spanien, Orient"],
    ["Cataglyphis velox",         2,  13000,   10000,   5000,   null,   4000,   6000, null, null, 14, 27, 18,   null, "Zucker/Protein", "Spanien, Orient"],
    ["Crematogaster scutellaris", 2,  35000,  100000,      0,      0,  10000,  20000, null, null, 12, 22, 15,  49.99, "Zucker/Protein", "Stadt, Bulgarien, Spanien"],
    ["Lasius grandis",            2,  80000,  100000,      0,      0,  10000,   9000, null, null, 10, 16, 10,   null, "Zucker/Protein", "Frankreich"],
    ["Messor barbarus",           2,  35000,  100000,      0,      0,  40000,  40000, null, null, 12, 20, 15,  39.99, "Körner/Protein", "Frankreich, Spanien"],
    ["Messor structor",           2,  45000,  100000,  10000,  75000,  35000,  35000, null, null, 12, 20, 15,   null, "Körner/Protein", "Kaiserstuhl, Bulgarien, Frankreich, Spanien"],
    ["Pheidole pallidula",        2,  50000,  250000,      0,      0,  25000,  50000, 0.25, null, 12, 19, 14,  59.99, "Zucker/Protein", "Bulgarien, Frankreich, Spanien, Orient"],
    ["Plagiolepis pygmaea",       2, 100000,  500000, 100000, 300000,  12500,  12500, null, 0.02, 12, 19, 14,   null, "Zucker/Protein", "Spanien, Orient"],
    ["Acromyrmex spec.",          3, 120000,  100000,      0,      0,  55000,  45000, 0.25,  0.4, 13, 25, 15, 249.99, "Zucker/Blätter", "Südamerika: Costa Rica"],
    ["Acromyrmex versicolor",     3, 150000,  100000,  20000,  80000,  55000,  45000, null,  0.4, 13, 25, 15,   null, "Zucker/Blätter", "Amerika: Arizona"],
    ["Camponotus sericeus",       3, 250000,   50000,      0,      0,  30000,  30000, null, null, 15, 30, 16,   null, "Zucker/Protein", "Süd-Ost Asien"],
    ["Camponotus substitutus",    3,  80000,   80000,      0,      0,  36000,  36000, null, null, 13, 25, 14, 119.99, "Zucker/Protein", "Südamerika: Costa Rica"],
    ["Messor alexandri",          3, 150000,  100000,      0,      0,  40000,  40000, 0.25, null, 12, 20, 15,   null, "Körner/Protein", "Orient"],
    ["Myrmecia chrysogaster",     3,  70000,    1000,      0,      0,    300,    400, null, null, 16, 26, 26,   null, "Zucker/Protein", "Australien"],
    ["Myrmecia pavida",           3,  50000,    1000,      0,      0,    400,    500, 0.34, null, 18, 28, 36,   null, "Zucker/Protein", "Australien"],
    ["Myrmecocystus mexicanus",   3, 168000,  120000,      0,      0,  36000,  60000, null, 0.25, 13, 25, 15,   null, "Zucker/Protein", "Amerika: Arizona"],
    ["Pheidologeton diversus",    3, 130000,  100000,  25000,  25000,  30000,  40000, null, null, 13, 25, 15,   null, "Zucker/Protein", "Süd-Ost Asien"],
    ["Polyrhachis dives",         3,  90000,  100000,  10000,  75000,  30000,  50000, null, 0.25, 13, 25, 15, 219.99, "Zucker/Protein", "Süd-Ost Asien"],
    ["Marsameise",                3,  50000,     500,      0,      0,    200,    200, null,  0.3, 12, 20, 15,   null, "Zucker/Protein", "Südamerika: Mars-Plateau"]
  ];

  // Nur diese Arten kauft der Ameisenshop an.
  // Tage     Auswachszeit bei höchster Stufe Ameisenwachstum
  // Erlös    für eine ausgewachsene Kolonie in Euro, von und bis (gleich = nur ungefähr bekannt)
  // Ankauf   höchster Ankaufspreis je Ameise in Euro
  const VERKAUF = [
    // Art                       Tage   von     bis   Ankauf
    ["Camponotus ligniperda",      59, 396.5,     423, 6.34],
    ["Formica fusca",              50, 160.2,   170.3, 4.39],
    ["Lasius flavus",              75,   753,   800.5, 2.44],
    ["Lasius niger",               67,   486,   516.5, 1.47],
    ["Myrmica rubra",              83,   395,   420.5, 3.03],
    ["Crematogaster scutellaris",  85,  1290,    1370, 10.24],
    ["Messor barbarus",            76,  1280,    1370, 8.29],
    ["Pheidole pallidula",         70,  1540,    1640, 12.19],
    ["Acromyrmex spec.",          102,  null, 2572.22, 49.24],
    ["Camponotus substitutus",     89,  1950,    2080, 23.89],
    ["Polyrhachis dives",         108,  2200,    2200, 43.39]
  ];

  // Stehen erst im Lexikon, nachdem man sie gefunden hat.
  const VERSTECKT = ["Ponera coarctata", "Anochetus ghilianii", "Camponotus lateralis"];

  // Bestätigte Bilder unter /img/ants/: Zahl = <Art><Zahl>.jpg (steigt mit der Koloniegröße), shop = <Art>_shop.jpg.
  // Das letzte ist das Hauptbild. Lücken sind echt. Ein Pfad mit / gilt ab /img/.
  const BILDER = {
    "Camponotus herculeanus":    "1 2 shop",
    "Camponotus ligniperda":     "1 2 3 shop",
    "Formica fusca":             "1 2 3 5 6 7 8 9 10 11 shop",
    "Formica sanguinea":         "1 2 3 shop",
    "Lasius emarginatus":        "1 shop",
    "Lasius flavus":             "1 2 3 4 5 6 shop",
    "Lasius fuliginosus":        "1 3 4 5 6 shop",
    "Lasius niger":              "1 2 3 4 5 6 7 8 9 10 shop",
    "Myrmica rubra":             "1 2 3 4 shop",
    "Myrmica ruginodis":         "1 2 shop",
    "Ponera coarctata":          "1 shop",
    "Solenopsis fugax":          "shop",
    "Temnothorax nylanderi":     "items/item_haselnuss.jpg 2 3 4 5 shop",
    "Anochetus ghilianii":       "1 shop",
    "Aphaenogaster senilis":     "shop",
    "Camponotus cruentatus":     "1 2 3 4 shop",
    "Camponotus lateralis":      "1 2 3",
    "Cataglyphis velox":         "2 3 shop",
    "Crematogaster scutellaris": "1 2 3 4 5 shop",
    "Lasius grandis":            "1 shop",
    "Messor barbarus":           "1 2 3 shop",
    "Messor structor":           "1 2 3 4 5 shop",
    "Pheidole pallidula":        "1 2 shop",
    "Plagiolepis pygmaea":       "1 2 3 4 5 6 shop",
    "Acromyrmex spec.":          "3 4 5 shop",
    "Acromyrmex versicolor":     "1 shop",
    "Camponotus sericeus":       "1 2 3 4 5 shop",
    "Camponotus substitutus":    "1 2 3 4 5 shop",
    "Messor alexandri":          "1 2 3 4 5 6 7 8 9 10 shop",
    "Myrmecia chrysogaster":     "1 2 3 shop",
    "Myrmecia pavida":           "1 2 3 4 5 shop",
    "Myrmecocystus mexicanus":   "shop",
    "Pheidologeton diversus":    "1 2 shop",
    "Polyrhachis dives":         "1 2 3 4 5 6 7 8 9 10 shop",
    "Marsameise":                "shop"
  };

  // Arten ohne Messung: oberer Wert der gemessenen Arten
  const BRUT_OHNE_MESSUNG = 0.36;

  const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ");
  let liste = null, index = null;

  function alle() {
    if (liste) { return liste; }
    const verkauf = new Map(VERKAUF.map(([art, tage, von, bis, ankauf]) => [art, { tage, von, bis, ankauf }]));
    liste = TABELLE.map(([name, gruppe, punkte, arbeiterinnen, normal, speed, nest, formi, brutM, brutT, ei, larve, puppe, preis, futter, orte]) => ({
      name, gruppe, punkte, arbeiterinnen, nest, formi, preis, futter,
      polygyn: normal !== 0, zuwachs: { n: normal, s: speed },
      brut: Math.max(brutM ?? BRUT_OHNE_MESSUNG, brutT ?? 0), brutTabelle: brutT,
      dauer: [ei, larve, puppe], fundorte: orte.split(", "),
      versteckt: VERSTECKT.includes(name), verkauf: verkauf.get(name) || null
    }));
    index = new Map(liste.map((a) => [norm(a.name), a]));
    return liste;
  }
  // Groß- und Kleinschreibung und doppelte Leerzeichen sind egal; unbekannte Art = null
  function finde(name) { alle(); return index.get(norm(name)) || null; }

  // Höchstwerte einer Kolonie. Arbeiterinnen = Grundwert + (Königinnen - 1) * Zuwachs, ohne Obergrenze.
  // Das Spiel rundet Punkte ab. arbeiterinnen und punkte sind null, wenn der Zuwachs unbekannt ist.
  function max(name, koeniginnen, speed) {
    const a = finde(name);
    if (!a) { return null; }
    const q = koeniginnen >= 1 && isFinite(koeniginnen) ? Math.floor(koeniginnen) : 1;
    const zuwachs = a.zuwachs[speed ? "s" : "n"];
    const arbeiterinnen = q === 1 ? a.arbeiterinnen : zuwachs == null ? null : a.arbeiterinnen + (q - 1) * zuwachs;
    return { arbeiterinnen, koeniginnen: q, zuwachs, polygyn: a.polygyn,
             punkte: arbeiterinnen == null ? null : Math.floor(arbeiterinnen * a.punkte / a.arbeiterinnen) };
  }

  // ASW-Punkte beim Auswildern einer Kolonie mit so vielen Punkten; an 84 Kolonien geprüft
  const asw = (punkte) => Math.max(1, Math.floor(Math.sqrt(Math.sqrt(punkte) / 7 + punkte / 5000) * 10 - 6));

  // Bilder einer Art als [{ pfad, stufe }], stufe = Zahl im Dateinamen oder "Shop"; das letzte ist das Hauptbild
  function bilder(name) {
    return (BILDER[name] || "").split(" ").filter(Boolean).map((b, i) => ({
      pfad: "/img/" + (b.includes("/") ? b : "ants/" + name.replace(/\./g, "").replace(/ /g, "_") + (b === "shop" ? "_shop" : b) + ".jpg"),
      stufe: b === "shop" ? "Shop" : parseInt(b, 10) || i + 1
    }));
  }
  return { GRUPPEN, alle, finde, max, asw, bilder };
})();
