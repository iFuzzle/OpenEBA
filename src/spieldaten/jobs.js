// Jobs im Arbeitsamt und Aktionen der Ameisenschutzwarte.
const Jobs = (() => {
  // Ein Job hat eine feste Länge; Verbesserungen erhöhen nur den Lohn (zweite Zeile gleichen Namens in "Job").
  // Stunden gelten für den Normalserver (Speedserver ein Fünftel), Lohn in Euro für den ganzen Job. Nr = taketask im Formular, null = unbekannt.
  // "*" in der Freischaltung bekommt den Tooltip aus UNSICHER.
  const TABELLE = [
    // Job (Familie)                                     Bezeichnung                                        Bild                         Std Lohn  Nr   Freischaltung, Hinweis
    ["Kloputzer",                                      "Kloputzer",                                       "klo.jpg",                    1,  3, 301, "von Anfang an", "Nach 200 geputzten Klos kann man einen Pümpel kaufen."],
    ["Kloputzer",                                      "Kloputzer mit Pümpel",                            "klo2.jpg",                   1,  4, 301, "mit gekauftem Pümpel", ""],
    ["Pizzeria Omerta sucht Pizzaboten",               "Pizzeria Omerta sucht Pizzaboten",                "job_pizza.jpg",              5, 20, null, "von Anfang an", "Je 12* aktive Spieler pro Tick wird ein Pizzajob vergeben. Fährt jemand gerade Pizza aus, ist dieser Slot 4 Stunden lang blockiert."],
    ["Pizzeria Omerta sucht Pizzaboten",               "Pizzeria Omerta sucht Pizzaboten",                "job_pizza.jpg",              5, 25, null, "Forschung Pümpel (wie beim Kloputzer)", ""],
    ["Regale einräumen",                               "Aushilfskraft zum Regale einräumen gesucht",      "supermarkt.jpg",             8, 15, 302, "von Anfang an", ""],
    ["Regale einräumen",                               "Aushilfskraft zum Regale einräumen gesucht",      "supermarkt2.jpg",            8, 20, 302, "Forschung Gabelstaplerschein (Online-Fahrschule, frei nach 75 eingeräumten Regalen)", ""],
    ["Museum sucht versierten Myrmekologen",           "Museum sucht versierten Myrmekologen",            "job_museum.jpg",             3,  8, 305, "Forschung Ameisen finden und bestimmen, Stufe 4 („Wo sind die besten Chancen?“)", ""],
    ["Verhaltensforscher für Studie gesucht",          "Verhaltensforscher für Studie gesucht",           "job_verhaltensforscher.jpg", 12, 30, null, "150-mal den Museumsjob, Allgemeines über Ameisen Stufe 11, dann Forschung Verhaltensforscher für Studie (Lehrbücher kaufen, auswendig lernen, Prüfung ablegen)", ""],
    ["Werbeplakate kleben",                            "Werbeplakate kleben",                             "job_plakate.jpg",            10, 25, 315, "Je 40 Klicks auf die Werbebanner (Abstimmen für EBA) gibt es einen Job ‚Werbeplakate kleben‘. Plakatjobs lassen sich stapeln (laut Nutzer); wie viele sich ansammeln können, ist unbekannt.", ""],
    ["Betreuer bei studentischer Biologie-Exkursion",  "Betreuer bei studentischer Biologie Exkursion",   "job_exkursion.jpg",          20, 50, 304, "Forschung Biologie der Ameisen, Stufe 4", ""],
    ["Ameisenschutzwarte sucht Freiwillige",           "Ameisenschutzwarte sucht Freiwillige",            "job_asw.jpg",                6,  5, null, "Job \"Ameisenschutzwarte sucht Freiwillige\" dreimal annehmen; erscheint nach einem Tick mit 5 % Wahrscheinlichkeit (Biologie der Ameisen Stufe 4)", ""]
  ];
  const UNSICHER = "bei der genauen Anzahl unsicher, könnten auch 10 sein";

  // Draußen > Ameisenschutzwarte > Aktionen. Dauer in Minuten (Normalserver), Nr = taketask im Formular.
  const ASW = [
    // Aktion                          Bild                                 ASW-Punkte  dazu      Min  Euro  Nr   Beschreibung
    ["riesige Anlage herstellen",      "tasks/action_MakeRiesenAnlage.jpg", 150,        "1 Regal", 350, 20, 708, "Baut ein Regal zu einem riesigen Formicarium um."],
    ["Riesen YTong Nest herstellen",   "items/item_riesenYTongNest.jpg",    100,        "",        480, 60, 709, "Baut mit dem eigenen Werkzeug ein Nest aus YTong."],
    ["Käferlarven abholen",            "items/food_kaeferlarve.jpg",          5,        "",          5,  0, 710, "Gibt eine Portion Käferlarven als Futter."]
  ];

  // [{ job, stufen: [{ name, bild, stunden, lohn, stundenlohn, nr, frei, hinweis }] }]
  function alle() {
    const jobs = new Map();
    TABELLE.forEach(([job, name, bild, stunden, lohn, nr, frei, hinweis]) => {
      if (!jobs.has(job)) { jobs.set(job, { job, stufen: [] }); }
      jobs.get(job).stufen.push({ name, bild, stunden, lohn, stundenlohn: lohn / stunden, nr, frei, hinweis });
    });
    return [...jobs.values()];
  }
  const asw = () => ASW.map(([name, bild, punkte, dazu, minuten, kosten, nr, text]) => ({ name, bild, punkte, dazu, minuten, kosten, nr, text }));
  return { UNSICHER, alle, asw };
})();
