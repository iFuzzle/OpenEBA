// Nester und Formicarien: Kapazität, Regalplätze und was eine Art höchstens braucht.
const Behausung = (() => {
  // Nest und Formicarium einer Zeile passen zusammen. Nester belegen keinen Regalplatz.
  const STUFEN = [
    // Nest                   Formicarium              Platz Nest  Platz Formi  Regalplätze des Formicariums
    ["Reagenzglas",          "Mini Arena",                    10,          30,  0.5],
    ["kleines Nest",         "kleines Formicarium",          100,         100,  1],
    ["mittleres Nest",       "mittleres Formicarium",        500,         500,  2],
    ["großes Nest",          "großes Formicarium",          2500,        2500,  3],
    ["mittleres Ytong Nest", "mittlere Anlage",            15000,       15000,  4],
    ["großes Ytong Nest",    "große Anlage",              100000,      100000,  6],
    ["riesiges Ytong Nest",  "riesige Anlage",            200000,      200000,  0] // braucht einen eigenen Platz in der Wohnung
  ];

  // Höchstens nötig für eine Kolonie mit einer Königin (fertig ausgerechnet, Regel siehe noetig), daneben die Angabe der Spielhilfe.
  // Steht beim Nest ein Formicarium, ist es ein Nestbecken: eigenes Formicarium neben dem Formicarium, 0 Regalplätze.
  const JE_ART = [
    // Art                       Nest                    Formicarium              Spielhilfe: Nest   Formicarium
    ["Camponotus herculeanus",    "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Camponotus ligniperda",     "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Formica fusca",             "großes Nest",          "großes Formicarium",    "großes Nest",     "großes Formi"],
    ["Formica sanguinea",         "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Lasius emarginatus",        "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Lasius flavus",             "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Lasius fuliginosus",        "riesiges Ytong Nest",  "riesige Anlage",        "riesiges Ytong",  "riesige Anlage"],
    ["Lasius niger",              "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Myrmica rubra",             "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Myrmica ruginodis",         "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Ponera coarctata",          "Reagenzglas",          "Mini Arena",            "Reagenzglas",     "Mini Arena"],
    ["Solenopsis fugax",          "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Temnothorax nylanderi",     "kleines Nest",         "kleines Formicarium",   "Haselnuss",       "Mini Arena"],
    ["Anochetus ghilianii",       "kleines Nest",         "kleines Formicarium",   "kleines Nest",    "kleines Formi"],
    ["Aphaenogaster senilis",     "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Camponotus cruentatus",     "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Camponotus lateralis",      "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Cataglyphis velox",         "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Crematogaster scutellaris", "großes Ytong Nest",    "große Anlage",          "mittleres Ytong", "große Anlage"],
    ["Lasius grandis",            "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Messor barbarus",           "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Messor structor",           "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Pheidole pallidula",        "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Plagiolepis pygmaea",       "großes Ytong Nest",    "große Anlage",          "mittleres Ytong", "mittlere Anlage"],
    ["Acromyrmex spec.",          "große Anlage",         "große Anlage",          "große Anlage",    "große Anlage"],
    ["Acromyrmex versicolor",     "große Anlage",         "große Anlage",          "große Anlage",    "große Anlage"],
    ["Camponotus sericeus",       "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Camponotus substitutus",    "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Messor alexandri",          "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Myrmecia chrysogaster",     "mittleres Nest",       "mittleres Formicarium", "mittleres Nest",  "mittleres Formi"],
    ["Myrmecia pavida",           "großes Nest",          "großes Formicarium",    "mittleres Nest",  "mittleres Formi"],
    ["Myrmecocystus mexicanus",   "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Pheidologeton diversus",    "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Polyrhachis dives",         "große Anlage",         "große Anlage",          "große Anlage",    "große Anlage"],
    ["Marsameise",                "mittleres Nest",       "mittleres Formicarium", "mittleres Nest",  "mittleres Formi"]
  ];

  const BELEGUNG = 0.98; // gerechnet wird mit 98 % der Höchstzahl an Arbeiterinnen (dann gibt man die Kolonie ab)
  const BREMSE = 75;     // ab dieser Belegung in % wächst die Kolonie langsamer

  // Das Spiel und die Spielhilfe schreiben "YTong", "Ytong" und Kurzformen
  const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ").replace(/formi$/, "formicarium").replace(/ytong$/, "ytong nest");
  // Stufe 0 bis 6 eines Nests oder Formicariums, sonst -1
  const stufe = (name) => STUFEN.findIndex((s) => norm(s[0]) === norm(name) || norm(s[1]) === norm(name));
  const istFormi = (name) => STUFEN.some((s) => norm(s[1]) === norm(name));
  // Kapazität nach Name, unbekannt = null
  function platz(name) { const s = STUFEN[stufe(name)]; return s ? s[istFormi(name) ? 3 : 2] : null; }

  let index = null;
  function zeile(name) {
    index = index || new Map(JE_ART.map(([art, nest, formi, tabNest, tabFormi]) => [art, { nest, formi, tabelle: { nest: tabNest, formi: tabFormi } }]));
    return index.get(name) || null;
  }

  // Was die Kolonie höchstens braucht: die kleinste Stufe, die bei 98 % der Höchstzahl höchstens voll ist. Im Nest zählt die Brut mit.
  // Nest und Formicarium bekommen dieselbe Stufe (das größere zieht das andere mit), ein Nestbecken ist unabhängig.
  // Eine Königin: Tabelle. Mehrere: dieselbe Regel mit der größeren Kolonie. Unbekannte Art oder zu groß für alles: null.
  function noetig(name, koeniginnen, speed) {
    const a = Arten.finde(name), z = a && zeile(a.name);
    if (!z) { return null; }
    let max = Arten.max(a.name, koeniginnen, speed);
    const zuwachsFehlt = max.arbeiterinnen == null;
    if (zuwachsFehlt) { max = Arten.max(a.name, 1, speed); }
    const mal = max.arbeiterinnen / a.arbeiterinnen, becken = istFormi(z.nest), sNest = becken ? 3 : 2;
    const bedarf = { nest: a.nest * mal * (1 + a.brut), formi: a.formi * mal };
    const kleinste = (spalte, wert) => STUFEN.findIndex((s) => s[spalte] >= wert * BELEGUNG - 1e-9);
    const allein = { nest: kleinste(sNest, bedarf.nest), formi: kleinste(3, bedarf.formi) };
    let n = stufe(z.nest), f = stufe(z.formi);
    if (mal !== 1) {
      if (allein.nest < 0 || allein.formi < 0) { return null; }
      n = becken ? allein.nest : Math.max(allein.nest, allein.formi);
      f = becken ? allein.formi : n;
    }
    // teil: Name, Bedarf, Platz, ab wie vielen Arbeiterinnen über 75 %, Belegung bei 98 %, Reichweite der nächstkleineren Stufe
    const teil = (i, spalte, wert) => {
      const je = wert / max.arbeiterinnen, bis = (p, anteil) => Math.floor(p * anteil / je + 1e-9), k = STUFEN[i - 1], p = STUFEN[i][spalte];
      return { name: STUFEN[i][spalte - 2], bedarf: wert, platz: p, jeArbeiterin: je, ab75: bis(p, BREMSE / 100), belegt: BELEGUNG * wert / p * 100,
               kleiner: k ? { name: k[spalte - 2], ab75: bis(k[spalte], BREMSE / 100), voll: bis(k[spalte], 1) } : null };
    };
    return { art: a.name, becken, haselnuss: z.tabelle.nest === "Haselnuss" ? "Mini Arena" : null, regal: STUFEN[f][4], tabelle: z.tabelle,
             nest: teil(n, sNest, bedarf.nest), formi: teil(f, 3, bedarf.formi), brut: a.brut,
             gezogen: becken ? null : allein.nest > allein.formi ? "formi" : allein.formi > allein.nest ? "nest" : null,
             arbeiterinnen: max.arbeiterinnen, koeniginnen: max.koeniginnen, polygyn: a.polygyn, zuwachsFehlt };
  }

  // Die Rechnung dazu als Satzteil für Tooltips
  const zahl = (n, d) => n.toLocaleString("de-DE", { maximumFractionDigits: d || 0 });
  function rechnung(g) {
    const ohne = g.nest.bedarf / (1 + g.brut);
    return zahl(ohne / g.arbeiterinnen, 4) + " Nest und " + zahl(g.formi.jeArbeiterin, 4) + " Formicarium je Arbeiterin × " + zahl(g.arbeiterinnen)
      + " = Nest " + zahl(ohne, 2) + ", mit Brut (+" + zahl(g.brut * 100) + " %, aus Messungen geschätzt) " + zahl(g.nest.bedarf, 2)
      + "; Formicarium " + zahl(g.formi.bedarf, 2) + " (ohne Brut); gewählt wird die kleinste Stufe, die bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 % belegt ist"
      + (g.gezogen === "formi" ? "; Formicarium zieht auf die Klasse des Nests nach" : "")
      + (g.gezogen === "nest" ? "; Nest wird auf die Klasse des Formicariums angehoben" : "")
      + (g.becken ? "; Nestbecken belegt keinen Regalplatz und ist vom Formicarium unabhängig" : "");
  }
  return { STUFEN, BREMSE, BELEGUNG, stufe, istFormi, platz, noetig, rechnung };
})();
