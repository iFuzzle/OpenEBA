// Forschungsbaum: alle Zweige mit Stufen, Kosten, Dauer und Voraussetzungen, dazu die Forschungsziele.
const Forschung = (() => {
  // Je Zweig: Kennung, Name, Voraussetzung, Hinweis, Stufen.
  // Je Stufe: Bezeichnung, Punkte, Kosten in Euro (ohne Forschungsbonus), Dauer in Minuten (Normalserver; Speedserver ein Fünftel),
  //           Voraussetzung, was sie bringt.
  // Aus den Voraussetzungen liest bedingungen() die Zahlen. Neue Formulierungen dort nachtragen, der Test meldet sie.
  const TABELLE = [
    ["allg", "Allgemeines über Ameisen", "", "", [
      ["Erste Schritte",                      1, 0.5,    5, "", ""],
      ["Körperbau einer Ameise",              2,   1,   13, "", ""],
      ["Ameisen als Haustiere",               3,   2,   30, "", "Schaltet frei: Einheimische Ameisenarten"],
      ["verschiedene Haltungsmöglichkeiten",  4,   6,   60, "", "Schaltet frei: Ausbruchschutz"],
      ["Wachstum einer Ameisenkolonie",       6,  10,  120, "", "Schaltet frei: Futtertiere"],
      ["Organisation im Ameisenstaat (1/2)", 10,  15,  240, "", ""],
      ["Organisation im Ameisenstaat (2/2)", 16,  20,  600, "", "Schaltet frei: Forschungsbonus: Lerne von den Ameisen"],
      ["Aufbau und Systematik der Ameisen",  22,  25,  800, "", "Schaltet frei: Biologie der Ameisen und Ameisen finden und bestimmen"],
      ["Ameisen in Europa",                  27,  35, 1000, "", "Schaltet frei: südeuropäische Ameisenarten"],
      ["Ameisen im Rest der Welt (1/2)",     35,  45, 2000, "", ""],
      ["Ameisen im Rest der Welt (2/2)",     45,  60, 3995, "", "Schaltet frei: exotische Ameisenarten"],
    ]],
    ["ausb", "Ausbruchschutz", "Allgemeines über Ameisen Stufe 4", "Prozentwerte beziehen sich auf die Grundwerte der Ausbruchschutzmittel.", [
      ["Grundlagen des Ausbruchschutz",    3, 10,   60, "",                                    "AS hält 5% länger"],
      ["Talkum (1/2)",                     7, 15,  160, "",                                    "AS hält 9,75% länger"],
      ["Talkum (2/2)",                    10, 30,  300, "",                                    "AS hält 14,26% länger; Talkum"],
      ["Verbesserung des Ausbruchschutz", 13, 45,  520, "Kolonie mit min. 50 Arbeiterinnen",   "AS hält 18,55% länger"],
      ["PTFE (1/3)",                      16, 50,  700, "Kolonie mit min. 100 Arbeiterinnen",  "AS hält 22,62% länger"],
      ["PTFE (2/3)",                      19, 55,  955, "Kolonie mit min. 200 Arbeiterinnen",  "AS hält 26,49% länger"],
      ["PTFE (3/3)",                      22, 65, 1605, "Kolonie mit min. 400 Arbeiterinnen",  "AS hält 30,17% länger; PTFE"],
      ["Verbesserung des Ausbruchschutz", 25, 75, 1700, "Kolonie mit min. 800 Arbeiterinnen",  "AS hält 33,66% länger"],
      ["Verbesserung des Ausbruchschutz", 30, 85, 2100, "Kolonie mit min. 5000 Arbeiterinnen", "AS hält 36,98% länger"],
    ]],
    ["futt", "Futtertiere", "Allgemeines über Ameisen Stufe 5", "Prozentangaben beziehen sich auf die Grundwerte des Futters.", [
      ["Futtertiere Grundlagen",          2,   7,   80, "", "Futter hält 5% länger; Futter: Grashüpfer"],
      ["Futtertiere Abbrühen",            5,  15,  180, "", "Futter hält 9,75% länger; Futter: Maden; Aktion: Futtertiersuche (Futtertiere sammeln)"],
      ["Inhaltsstoffe der Futtertiere",   8,  24,  335, "", "Futter hält 14,26% länger; Futter: Regenwürmer"],
      ["Weiterbildung",                  15,  30,  650, "", "Futter hält 18,55% länger; Futter: Löwenzahnsamen"],
      ["Weiterbildung",                  30,  46, 1200, "", "Futter hält 22,62% länger; Futter: Baumwanzen"],
      ["Weiterbildung",                  50,  60, 1510, "", "Futter hält 26,49% länger; Futter: Honig; Aktion: Samensuche (Körner und Samen sammeln); Zuckerwasserherstellung (Biologie der Ameise Stufe 6)"],
      ["Weiterbildung",                  75,  90, 1705, "", "Futter hält 30,17% länger; Futter: Käferlarven"],
      ["Weiterbildung",                 100, 130, 1910, "", "Futter hält 33,66% länger; Futter: Heimchen"],
      ["Weiterbildung",                 150, 190, 2180, "", "Futter hält 36,98% länger; Futter: Waldschaben"],
      ["Weiterbildung",                 200, 250, 2510, "", "Futter hält 40,13% länger; Aktion: Futtertierzucht"],
    ]],
    ["einh", "Einheimische Ameisenarten", "Allgemeines über Ameisen Stufe 3", "", [
      ["Lasius flavus",             1,  1,   90, "", "Lasius flavus (im Shop)"],
      ["Formica fusca",             2,  3,  150, "", "Formica fusca (im Shop), Temnothorax nylanderi (nicht im Shop)"],
      ["Myrmica rubra",             3,  6,  300, "", "Myrmica rubra (im Shop)"],
      ["Camponotus ligniperda",     6, 10,  600, "", "Camponotus ligniperda (im Shop)"],
      ["Arten in freier Wildbahn", 10, 16, 1000, "", "Myrmica ruginodis (nicht im Shop)"],
      ["Arten in freier Wildbahn", 15, 20, 1400, "", "Camponotus herculeanus (nicht im Shop)"],
      ["Arten in freier Wildbahn", 30, 30, 1600, "", "Lasius emarginatus (nicht im Shop)"],
      ["Arten in freier Wildbahn", 40, 40, 1800, "", "Solenopsis fugax (nicht im Shop)"],
      ["Arten in freier Wildbahn", 45, 55, 2000, "", "Lasius fuliginosus (nicht im Shop), Messor structor (nicht im Shop)"],
      ["Arten in freier Wildbahn", 20, 30,  700, "", "Formica sanguinea (nicht im Shop)"],
    ]],
    ["sued", "Südeuropäische Ameisenarten", "Allgemeines über Ameisen Stufe 9 und einheimische Arten Stufe 2", "", [
      ["Messor barbarus",            3,  20,  160, "",                               "Messor barbarus (im Shop), Messor structor (nicht im Shop)"],
      ["Crematogaster scutellaris",  7,  30,  260, "",                               "Crematogaster scutellaris (im Shop)"],
      ["Pheidole pallidula",        15,  40,  400, "min. 40 einheimische Ameisen",   "Pheidole pallidula (im Shop)"],
      ["Arten in freier Wildbahn",  20,  50,  520, "min. 100 einheimische Ameisen",  "Aphaenogaster senilis (nicht im Shop); wird benötigt für Exotische Ameisenarten"],
      ["Arten in freier Wildbahn",  25,  60,  700, "min. 200 einheimische Ameisen",  "Camponotus cruentatus (nicht im Shop)"],
      ["Arten in freier Wildbahn",  30,  70,  900, "min. 500 einheimische Ameisen",  "Cataglyphis velox (nicht im Shop)"],
      ["Arten in freier Wildbahn",  35,  80, 1100, "min. 1000 einheimische Ameisen", "Plagiolepis pygmaea (nicht im Shop)"],
      ["Arten in freier Wildbahn",  40, 100, 1300, "min. 2500 einheimische Ameisen", "Lasius grandis (nicht im Shop)"],
      ["Arten in freier Wildbahn",  45, 120, 1550, "min. 5000 einheimische Ameisen", "noch keine weiteren Arten"],
    ]],
    ["exot", "Exotische Ameisenarten", "Allgemeines über Ameisen Stufe 11 und südeuropäische Ameisen Stufe 4", "", [
      ["Camponotus substitutus", 23,  40,  190, "",                            "Camponotus substitutus (im Shop)"],
      ["Exotische Ameisenarten", 27,  45,  260, "",                            "Polyrhachis dives (im Shop)"],
      ["Exotische Ameisenarten", 35,  50,  300, "40 südeuropäische Ameisen",   "Acromyrmex spec. (im Shop); Blättersammeln (mit Futtertiere Stufe 10)"],
      ["Exotische Ameisenarten", 50,  70,  520, "100 südeuropäische Ameisen",  "Messor alexandri (nicht im Shop), Myrmecia pavida (nicht im Shop)"],
      ["Exotische Ameisenarten", 55,  90,  600, "200 südeuropäische Ameisen",  "Pheidologeton diversus (nicht im Shop)"],
      ["Exotische Ameisenarten", 60, 100,  900, "500 südeuropäische Ameisen",  "Acromyrmex versicolor (nicht im Shop)"],
      ["Exotische Ameisenarten", 75, 110, 1300, "1000 südeuropäische Ameisen", "Myrmecocystus mexicanus (nicht im Shop)"],
      ["Exotische Ameisenarten", 80, 130, 1500, "2500 südeuropäische Ameisen", "Myrmecia chrysogaster (nicht im Shop)"],
      ["Exotische Ameisenarten", 95, 150, 1750, "5000 südeuropäische Ameisen", "Camponotus sericeus (nicht im Shop), Marsameise (erst mit Finden und Bestimmen Stufe 16 findbar)"],
    ]],
    ["bio", "Biologie der Ameisen", "Allgemeines über Ameisen Stufe 8", "", [
      ["Körperbau",               3, 20,  200, "",                         ""],
      ["Duftdrüsen",              6, 25,  295, "",                         ""],
      ["Systematik der Ameisen", 10, 35,  350, "Kolonie mit 125 Ameisen",  ""],
      ["",                       15, 50,  560, "Kolonie mit 250 Ameisen",  "Job (20h 50€ Betreuer bei studentischer Biologie Exkursion)"],
      ["",                       21, 60,  855, "Kolonie mit 500 Ameisen",  "Polygynie"],
      ["",                       27, 70,  940, "Kolonie mit 1000 Ameisen", "Zuckerwasser selbst herstellen (mit Futtertiere Stufe 6)"],
      ["",                       35, 90, 1115, "Kolonie mit 2000 Ameisen", "Ameisenwachstum"],
    ]],
    ["find", "Ameisen finden und bestimmen", "Allgemeines über Ameisen Stufe 8", "Die Stufen 4 bis 16 schalten neue Fundorte frei.", [
      ["Grundlagen des Ameisensammelns",   3,  10,   60, "einheimische Ameisen Stufe 3",   "Stadtsuche"],
      ["Ameisen im Wald",                  6,  15,  160, "einheimische Ameisen Stufe 4",   "Waldsuche"],
      ["Ameisen in der Wiese",            10,  22,  300, "",                               "Wiesensuche"],
      ["Wo sind die besten Chancen?",     14,  30,  520, "einheimische Ameisen Stufe 5",   "Süddeutschland: Kaiserstuhl; Job ( 3h 8€ Myrmekologe gesucht )"],
      ["Wo sind die besten Chancen?",     18,  43, 1000, "einheimische Ameisen Stufe 6",   "Bulgarien: Balkangebirge (südeuropäische Ameisen Stufe 3)"],
      ["Wo sind die besten Chancen?",     23,  55, 1200, "einheimische Ameisen Stufe 7",   "Frankreich: Normandie (wird mit südeuropäische Ameisen Stufe 3 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     28,  70, 1400, "einheimische Ameisen Stufe 8",   "Spanien: Sierra Morena (wird mit südeuropäische Ameisen Stufe 1 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     35,  85, 1600, "einheimische Ameisen Stufe 9",   "Orient: Südtürkei und Syrien (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     45,  95, 1800, "südeuropäische Ameisen Stufe 5", "Südamerika: Corcovado National Park, Costa Rica (wird mit exotische Ameisen Stufe 1 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     55, 110, 2000, "südeuropäische Ameisen Stufe 6", "Süd-Ost Asien: indonesischer Regenwald ( wird mit exotische Ameisen Stufe 2 freigeschaltet )"],
      ["Wo sind die besten Chancen?",     70, 125, 2200, "südeuropäische Ameisen Stufe 7", "Amerika: Wüstentrip durch Arizona (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     90, 145, 2400, "südeuropäische Ameisen Stufe 8", "Australien: down under (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],
      ["Wo sind die besten Chancen?",    115, 165, 2600, "südeuropäische Ameisen Stufe 9", ""],
      ["Wo sind die besten Chancen?",    140, 185, 2800, "exotische Ameisen Stufe 6",      ""],
      ["Wo sind die besten Chancen?",    180, 205, 3000, "exotische Ameisen Stufe 7",      ""],
      ["Wo sind die besten Chancen?",    220, 225, 3200, "exotische Ameisen Stufe 8",      "Südamerika: Mars-Plateau in Brasilien (benötigt exotische Ameisen Stufe 9)"],
    ]],
    ["bonus", "Forschungsbonus: Lerne von den Ameisen", "Allgemeines über Ameisen Stufe 7", "", [
      ["Lerne von den Ameisen",   3,     5,   215, "", "Forschungen kosten 5% weniger"],
      ["Lerne von den Ameisen",   6,   9.5,   495, "", "Forschungen kosten 10% weniger"],
      ["Lerne von den Ameisen",   9,    18,   750, "", "Forschungen kosten 15% weniger"],
      ["Lerne von den Ameisen",  12,    34,   960, "", "Forschungen kosten 20% weniger"],
      ["Lerne von den Ameisen",  50,    48,  1255, "", "Forschungen kosten 25% weniger"],
      ["Lerne von den Ameisen", 100,  67.5,  2540, "", "Forschungen kosten 30% weniger"],
      ["Lerne von den Ameisen", 150,    84,  4500, "", "Forschungen kosten 35% weniger"],
      ["Lerne von den Ameisen", 200, 90.99,  8000, "", "Forschungen kosten 40% weniger"],
      ["Lerne von den Ameisen", 250,   102, 11000, "", "Forschungen kosten 45% weniger"],
      ["Lerne von den Ameisen", 300,   110, 16000, "", "Forschungen kosten 50% weniger"],
    ]],
    ["poly", "Polygynie", "Biologie der Ameisen Stufe 5", "", [
      ["Grundlagen der Polygynie",   3, 100,  960, "", ""],
      ["Adoption neuer Königinnen",  6,  30,  400, "", ""],
      ["Adoption neuer Königinnen", 10,  40,  500, "", ""],
      ["Adoption neuer Königinnen", 14,  50,  600, "", ""],
      ["Adoption neuer Königinnen", 18,  60, 1020, "", ""],
      ["Adoption neuer Königinnen", 23,  80, 2040, "", ""],
      ["Adoption neuer Königinnen", 28, 100, 3080, "", ""],
      ["Adoption neuer Königinnen", 35, 125, 4005, "", ""],
      ["Adoption neuer Königinnen", 45, 140, 5050, "", ""],
      ["Adoption neuer Königinnen", 55, 155, 5505, "", ""],
      ["Adoption neuer Königinnen", 55, 170, 6005, "", ""],
      ["Adoption neuer Königinnen", 55, 190, 6505, "", ""],
      ["Adoption neuer Königinnen", 55, 210, 7000, "", ""],
      ["Adoption neuer Königinnen", 55, 230, 7550, "", ""],
      ["Adoption neuer Königinnen", 55, 250, 8000, "", ""],
      ["Adoption neuer Königinnen", 55, 270, 8505, "", ""],
    ]],
    ["hand", "Handwerkliches Geschick", "1000 Gesamtpunkte", "", [
      ["Werkzeug kaufen",                20, 99.99,  45, "", ""],
      ["Wie bediene ich mein Werkzeug?", 35,    40, 480, "", "Formicarienbau Stufe 1 und Nestbau Stufe 1"],
    ]],
    ["form", "Formicarienbau", "Handwerkliches Geschick Stufe 2 und Biologie der Ameisen Stufe 3", "", [
      ["Miniformicarium bauen", 30, 30, 240, "", "Miniarena bauen (0:45:00 1€ bietet 30 Platz und braucht 0,5 Regalplätze)"],
      ["Schlauch-Technik",      40, 50, 340, "", "mittlere Anlage bauen (1:30:00 10€ 2 mittlere Formicarien; bietet 15.000 Platz und braucht 4 Regalplätze)"],
      ["Schlauch-Technik",      50, 80, 440, "", "große Anlage bauen (2:30:00 20€ 2 große Formicarien; bietet 100.000 Platz und braucht 6 Regalplätze)"],
    ]],
    ["nest", "Nestbau", "Handwerkliches Geschick Stufe 2 und Biologie der Ameisen Stufe 4", "", [
      ["YTong Nester bauen", 30, 25, 280, "", ""],
      ["YTong Nester bauen", 40, 45, 400, "", "mittleres YTong Nest bauen (3:00:00 30€; bietet 15.000 Platz)"],
      ["YTong Nester bauen", 50, 65, 600, "", "großes YTong Nest bauen (4:00:00 50€; bietet 100.000 Platz)"],
    ]],
    ["wachs", "Ameisenwachstum", "Biologie der Ameisen Stufe 7", "Je höher die Stufe, desto schneller entwickeln sich die Ameisen, pro Stufe 2 %.", [
      ["Wie werden die Kleinen schneller groß?",   3,  50,  300, "", ""],
      ["Wie werden die Kleinen schneller groß?",   6,  90,  400, "", ""],
      ["Wie werden die Kleinen schneller groß?",  10, 150,  500, "", ""],
      ["Wie werden die Kleinen schneller groß?",  14, 190,  600, "", ""],
      ["Wie werden die Kleinen schneller groß?",  18, 220, 1020, "", ""],
      ["Wie werden die Kleinen schneller groß?",  23, 250, 1340, "", ""],
      ["Wie werden die Kleinen schneller groß?",  28, 280, 1680, "", ""],
      ["Wie werden die Kleinen schneller groß?",  35, 315, 1905, "", ""],
      ["Wie werden die Kleinen schneller groß?",  45, 350, 2250, "", ""],
      ["Wie werden die Kleinen schneller groß?",  55, 400, 2505, "", ""],
      ["Wie werden die Kleinen schneller groß?",  70, 450, 2805, "", ""],
      ["Wie werden die Kleinen schneller groß?",  90, 500, 3105, "", ""],
      ["Wie werden die Kleinen schneller groß?", 110, 550, 3400, "", ""],
      ["Wie werden die Kleinen schneller groß?", 140, 600, 3700, "", ""],
      ["Wie werden die Kleinen schneller groß?", 180, 650, 4000, "", ""],
      ["Wie werden die Kleinen schneller groß?", 220, 700, 4605, "", ""],
    ]],
    ["jk", "Jobverbesserung: Kloputz-Ausrüstung", "200 Klos geputzt", "", [
      ["Pümpel", 5, 19.99, 15, "", "Klo Job bringt nun 4€ statt 3€ je Stunde und der Pizzajob bringt 25€ statt 20€ Euro je fünf Stunden"],
    ]],
    ["jv", "Jobverbesserung: Verhaltensforscher für Studie", "150-mal den Museumsjob gemacht und Allgemeines über Ameisen Stufe 11", "", [
      ["Lehrbücher kaufen",           50, 29.99,  30, "", ""],
      ["Lehrbücher auswendig lernen", 70,     0, 720, "", ""],
      ["Prüfung ablegen",             30,     0, 120, "", "Neuer Job: Verhaltensforscher für Studie gesucht (Dauer: 12:00:00 Verdienst: 30€)"],
    ]],
    ["jf", "Jobverbesserung: Online-Fahrschule", "75 Regale eingeräumt", "", [
      ["Gabelstaplerschein", 5, 20, 300, "", "Regale einräumen bringt nun 20 € pro 8 h"],
    ]],
    ["zucht", "Futtertierzucht", "Futtertiere Stufe 10", "", [
      ["Grundlagen der Futtertierzucht",  50, 100,  45, "2000 gefundene Futtertiere", ""],
      ["Wie züchte ich Mehlwürmer?",     100, 150, 145, "",                           ""],
      ["Wie züchte ich Heimchen?",       150, 230, 380, "",                           ""],
      ["Wie züchte ich Schaben?",        250, 300, 480, "",                           ""],
    ]],
    ["samen", "Samensammeln", "5000 gefundene Samen und Futtertiere Stufe 10", "Erhöht nur den Ertrag der Aktion „Körner und Samen sammeln“. Die Aktion selbst gibt es schon mit Futtertiere Stufe 6 (Aktion: Samensuche).", [
      ["Ertrag erhöhen", 100,  70, 120, "", ""],
      ["Ertrag erhöhen", 200, 140, 180, "", ""],
      ["Ertrag erhöhen", 300, 210, 240, "", ""],
      ["Ertrag erhöhen", 400, 280, 300, "", ""],
      ["Ertrag erhöhen", 500, 400, 400, "", ""],
    ]],
    ["blaetter", "Blättersammeln", "2000 gefundene Blätter, Exotische Ameisen Stufe 3 und Futtertiere Stufe 10", "", [
      ["Werkzeug kaufen", 100, 99.99,  40, "", ""],
      ["Ertrag erhöhen",  200,    50, 200, "", ""],
      ["Ertrag erhöhen",  300,   100, 300, "", ""],
      ["Ertrag erhöhen",  400,   200, 400, "", ""],
    ]],
    ["zucker", "Zuckerwasser selbst herstellen", "Futtertiere Stufe 6 und Biologie der Ameisen Stufe 6", "", [
      ["Mixer kaufen",     25, 49.99,  15, "", "Zuckerwasser: 0:01:00 (Speed 0:00:12)1 €--> 500 Gramm Zuckerwasser mit 0,6% Zersetzung"],
      ["Massenproduktion", 10,    10, 120, "", "Zuckerwasser Massenproduktion: 0:20:00 (Speed 0:04:00) 18€--> 10000 Gramm Zuckerwasser mit 0,6% Zersetzung"],
    ]],
    ["asw", "Ameisenschutzwarte (ASW)", "Job \"Ameisenschutzwarte sucht Freiwillige\" dreimal annehmen; erscheint nach einem Tick mit 5 % Wahrscheinlichkeit (Biologie der Ameisen Stufe 4)", "", [
      ["Aufnahme in die ASW", 100, 0, 120, "Ameisenschutzwarte sucht Freiwillige", "Mit der Mitgliedschaft in der ASW sind riesige Ytong-Nester und riesige Anlagen baubar."],
    ]]
  ];

  // Was man für ein Ziel erforschen muss: [Zweig, bis Stufe, zusätzliche Voraussetzung]
  const ZIELE = [
    ["Gemixtes Zuckerwasser", [["allg", 8], ["futt", 6], ["bio", 6, "Kolonie mit 1000 Ameisen"], ["zucker", 2]]],
    ["Formicarien- und Nestbau (Voraussetzungen)", [["allg", 8], ["bio", 3, "Kolonie mit 125 Ameisen"], ["hand", 2, "1000 Gesamtpunkte"]]],
    ["Futtertierzucht (Voraussetzungen)", [["allg", 5], ["futt", 10, "2000 gefundene Futtertiere"]]],
    ["Marsameise", [["allg", 11], ["einh", 10, "Stufe 9 genügt als Voraussetzung; die Spielhilfe rechnet mit allen 10 Stufen"],
      ["sued", 9, "Kolonie mit 5000 einheimischen Ameisen"], ["exot", 9, "Kolonie mit 5000 südeuropäischen Ameisen"], ["find", 16]]]
  ];
  // Forschungskosten in Euro, die der Bonus höchstens senken kann (wenn "Ameisen finden und bestimmen" Stufe 7 hat)
  const BONUS_BASIS = 15777.95;

  let liste = null, index = null;
  function alle() {
    if (liste) { return liste; }
    liste = TABELLE.map(([id, name, braucht, hinweis, stufen]) => ({ id, name, braucht, hinweis,
      stufen: stufen.map(([bezeichnung, punkte, kosten, minuten, voraussetzung, bringt]) => ({ name: bezeichnung, punkte, kosten, minuten, braucht: voraussetzung, bringt })) }));
    index = new Map(liste.map((z) => [z.id, z]));
    return liste;
  }
  function zweig(id) { alle(); return index.get(id) || null; }

  // Summe der Stufen 1 bis "bis" (ohne Angabe: alle) eines oder mehrerer Zweige
  function summe(ids, bis) {
    const s = { stufen: 0, punkte: 0, kosten: 0, minuten: 0 };
    [].concat(ids).forEach((id) => zweig(id).stufen.slice(0, bis).forEach((x) => {
      s.stufen++; s.punkte += x.punkte; s.kosten += x.kosten; s.minuten += x.minuten;
    }));
    return s;
  }
  // Nummer der ersten Stufe, bei der "text" in der Wirkung steht, sonst null. Danach darf kein Wort weitergehen.
  function stufeMit(id, text) {
    const i = zweig(id).stufen.findIndex((s) => (s.bringt + ";").split(text).slice(1).some((rest) => !/^[\wäöüß]/i.test(rest)));
    return i < 0 ? null : i + 1;
  }
  // Prozentwert aus der Wirkung einer Stufe ("Futter hält 9,75% länger" -> 9.75), Stufe 0 -> 0, unbekannt -> null
  function prozent(id, stufe) {
    if (stufe === 0) { return 0; }
    const s = zweig(id).stufen[stufe - 1], m = s && /([\d,]+) ?%/.exec(s.bringt);
    return m ? parseFloat(m[1].replace(",", ".")) : null;
  }

  // Welche Stufe schaltet eine Ameisenart frei: { zweig, stufe } oder null
  function fuerArt(name) {
    if (name === "Marsameise") { return { zweig: "find", stufe: 16 }; }
    for (const id of ["einh", "sued", "exot"]) {
      const stufe = stufeMit(id, name.replace(/\.$/, ""));
      if (stufe) { return { zweig: id, stufe }; }
    }
    return null;
  }

  // So heißen die Zweige in den Voraussetzungen, danach folgt immer "Stufe n"
  const ZWEIG_NAMEN = [
    ["Allgemeines über Ameisen", "allg"], ["einheimische (?:Arten|Ameisen)", "einh"], ["südeuropäische Ameisen", "sued"], ["exotische Ameisen", "exot"],
    ["Futtertiere", "futt"], ["Biologie der Ameisen", "bio"], ["Handwerkliches Geschick", "hand"]
  ].map(([text, id]) => [new RegExp(text + " Stufe (\\d+)", "i"), id]);
  // Zählbares: Muster -> Name des Zählers
  const ZAEHLER = [
    [/Kolonie mit (?:min\. )?(\d+)/, "kolonie"],                       // Arbeiterinnen in einer Kolonie
    [/(\d+) einheimische Ameisen/, "kolonie-einh"], [/(\d+) südeuropäische Ameisen/, "kolonie-sued"],
    [/(\d+) Gesamtpunkte/, "punkte"], [/(\d+) Klos/, "klos"], [/(\d+) Regale/, "regale"], [/(\d+)-mal den Museumsjob/, "museum"],
    [/(\d+) gefundene Futtertiere/, "futtertiere"], [/(\d+) gefundene Samen/, "samen"], [/(\d+) gefundene Blätter/, "blaetter"],
    [/Ameisenschutzwarte sucht Freiwillige/, "asw-job"]                 // dreimal annehmen
  ];
  // Voraussetzungen einer Stufe als [{ zweig, stufe }] und [{ zaehler, anzahl }]; Stufe 1 enthält die des Zweigs
  function bedingungen(id, stufe) {
    const z = zweig(id), text = (stufe === 1 ? z.braucht + "; " : "") + z.stufen[stufe - 1].braucht, liste = [];
    ZWEIG_NAMEN.forEach(([re, zid]) => { const m = re.exec(text); if (m) { liste.push({ zweig: zid, stufe: +m[1] }); } });
    ZAEHLER.forEach(([re, zaehler]) => { const m = re.exec(text); if (m) { liste.push({ zaehler, anzahl: m[1] ? +m[1] : 3 }); } });
    return liste;
  }
  // Lage eines Zweigs. "stand" = { Kennung: erforschte Stufen }, "zaehler" = { Name: Anzahl } soweit bekannt.
  // fertig = alles erforscht, moeglich = nächste Stufe geht, gesperrt = etwas fehlt nachweislich, unklar = nicht entscheidbar
  function lage(id, stand, zaehler) {
    const stufe = stand[id];
    if (stufe == null) { return "unklar"; }
    if (stufe >= zweig(id).stufen.length) { return "fertig"; }
    const erfuellt = bedingungen(id, stufe + 1).map((b) => {
      const ist = b.zweig ? stand[b.zweig] : (zaehler || {})[b.zaehler];
      return ist == null ? null : ist >= (b.zweig ? b.stufe : b.anzahl);
    });
    return erfuellt.includes(false) ? "gesperrt" : erfuellt.includes(null) ? "unklar" : "moeglich";
  }
  // Bilder der Zweige im Spiel: /img/tasks/research_….jpg. Für die übrigen ist keines bekannt
  const BILDER = {
    allg: "allgemeinwissen", einh: "ameisen_einheimisch", sued: "ameisen_suedeurop", exot: "ameisen_exotisch", blaetter: "blaetter", bonus: "forschungsbonus", find: "ameisenfinden",
    futt: "futter", zucht: "futtertierzucht", samen: "seeds", zucker: "sugarwater", hand: "werkzeug", poly: "polygyny", wachs: "wachstum", asw: "asw", jf: "gabelstapler"
  };
  return { ZIELE, BONUS_BASIS, BILDER, alle, zweig, summe, stufeMit, prozent, fuerArt, bedingungen, lage };
})();
