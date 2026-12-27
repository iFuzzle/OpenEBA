// Reiter "Vergleich": alle Arten in einer Tabelle, mit Verkaufsrechnung für Arten, die es im Shop gibt.
const HilfeVergleich = (() => {
  const { zahl, euro } = Hilfe;
  const stand = { zeige: "alle", gruppe: 0, sort: "euroTag", auf: false };
  // Schlüssel, Titel, Tooltip, erster Klick aufsteigend, Nachkommastellen (sonst eigene Anzeige in ANZEIGE)
  const SPALTEN = [
    ["name",       "Art",               "", true],
    ["tage",       "Tage",              "Auswachszeit bei höchster Stufe Ameisenwachstum; nur für Shopameisen bekannt", true, 0],
    ["punkte",     "Punkte",            "Maximalpunkte bei einer Königin", false, 0],
    ["kolonie",    "Kolonie",           "Maximale Arbeiterinnen bei einer Königin", false, 0],
    ["je",         "Pt/A",              "Punkte je Arbeiterin = Punkte / Kolonie", false, 2],
    ["asw",        "ASW-Pt",            "Punkte für die Ameisenschutzwarte", false, 0],
    ["regal",      "Regalplätze",       "Regalplätze der Formicarien, die die Art bei voller Kolonie braucht; ein Nestbecken belegt keine. Rechnung im Tooltip der Zeile, * = siehe unter der Tabelle", true],
    ["formi",      "min. Formi",        "Mindest-Formicarium; sortiert nach Kapazität", true],
    ["verkauf",    "Verkauf (€)",       "Erlös einer ausgewachsenen Kolonie im Shop; nur für Shopameisen bekannt", false],
    ["ankauf",     "Ankauf max./Ameise", "Höchster Ankaufspreis je Ameise; nur für Shopameisen bekannt", false],
    ["punkteTag",  "Pkt/Tag",           "Punkte / Tage; nur wo Tage bekannt sind", false],
    ["punktePlatz", "Pkt/Tag/Platz",    "Punkte / Tage / Regalplatz; nur wo Tage bekannt sind", false, 1],
    ["euroTag",    "€/Tag",             "Verkauf (Höchstwert) / Tage; nur für Shopameisen", false],
    ["euroPlatz",  "€/Tag/Platz",       "Verkauf (Höchstwert) / Tage / Regalplatz; nur für Shopameisen", false, 2],
    ["aswTag",     "ASW/Tag",           "ASW-Punkte / Tage; nur wo Tage bekannt sind", false, 2],
    ["aswPlatz",   "ASW/Tag/Platz",     "ASW-Punkte / Tage / Regalplatz; nur wo Tage bekannt sind", false, 2],
    ["aswEuro",    "ASW je € Kauf",     "ASW-Punkte / Shop-Kaufpreis der Art; nur für Arten mit Shop-Preis", false, 2]
  ];

  function rechne(a) {
    const g = Behausung.noetig(a.name, 1, Hilfe.speed()), v = a.verkauf || {}, asw = Arten.asw(a.punkte), jeTag = (x) => (v.tage && x != null ? x / v.tage : null), jePlatz = (x) => (g && x != null ? x / g.regal : null);
    const punkteTag = jeTag(a.punkte), euroTag = jeTag(v.bis), aswTag = jeTag(asw);
    return { a, g, name: a.name, tage: v.tage, punkte: a.punkte, kolonie: a.arbeiterinnen, je: a.punkte / a.arbeiterinnen, asw, regal: g && g.regal, formi: Behausung.platz(g.tabelle.formi), verkauf: v.bis, ankauf: v.ankauf,
      punkteTag, punktePlatz: jePlatz(punkteTag), euroTag, euroPlatz: jePlatz(euroTag), aswTag, aswPlatz: jePlatz(aswTag), aswEuro: a.preis ? asw / a.preis : null };
  }

  function zeige(ziel) {
    // Vorab nach Name: Bei gleichen Werten bleibt diese Reihenfolge stehen
    const alle = Arten.alle().map(rechne).sort((a, b) => (a.name < b.name ? -1 : 1)), shop = alle.filter((z) => z.a.verkauf).length;
    const zeilen = alle.filter((z) => (stand.zeige === "alle" || (stand.zeige === "shop") === !!z.a.verkauf) && (!stand.gruppe || z.a.gruppe === stand.gruppe));
    // Die besten drei, nur innerhalb der gezeigten Arten
    const beste = (id) => zeilen.filter((z) => z[id] != null).sort((a, b) => b[id] - a[id]).slice(0, 3);
    const gold = beste("euroTag"), gruen = beste("punkteTag");
    const ANZEIGE = {
      name: (z) => [Hilfe.el("i", "", z.name), z.a.versteckt && Hilfe.el("small", "", " (versteckt)")],
      regal: (z) => (z.g ? { inhalt: [zahl(z.regal, 1), Hilfe.abweichung(z.g) && " *"], tip: Hilfe.behausungTip(z.g) } : "–"),
      formi: (z) => z.g.tabelle.formi,
      verkauf: (z) => (z.verkauf == null ? "–" : (z.a.verkauf.von == null ? "??" : zahl(z.a.verkauf.von, 2)) + " – " + zahl(z.verkauf, 2)),
      ankauf: (z) => euro(z.ankauf),
      punkteTag: (z) => ({ inhalt: zahl(z.punkteTag, 1), klasse: gruen.includes(z) ? "myr-gruen" : "" }),
      euroTag: (z) => ({ inhalt: [zahl(z.euroTag, 2), gold.includes(z) && Hilfe.el("small", "", " #" + (gold.indexOf(z) + 1))], klasse: gold.includes(z) ? "myr-gold" : "" })
    };
    const abweichend = zeilen.map((z) => [z, z.g && Hilfe.abweichung(z.g)]).filter(([, text]) => text);
    ziel.append(
      Hilfe.filter(Hilfe.auswahl(stand, "zeige", [["alle", "Alle (" + alle.length + ")"], ["shop", "im Shop kaufbar (" + shop + ")"], ["ohne", "nicht im Shop (" + (alle.length - shop) + ")"]])),
      Hilfe.filter(Hilfe.auswahl(stand, "gruppe", [[0, "alle Kategorien"], [1, Arten.GRUPPEN[1]], [2, Arten.GRUPPEN[2]], [3, Arten.GRUPPEN[3]]])),
      Hilfe.absatz(Hilfe.POLYGYNIE),
      Ui.klappe("Was die Spalten bedeuten", Hilfe.liste([
        "**Im Shop kaufbar:** Die Art wird im Shop angeboten; auch diese Arten lassen sich in der Natur finden. Fundorte stehen im Reiter Ameisen.",
        "**Tage** (Auswachszeit bei höchster Stufe _Ameisenwachstum_), **Verkauf** und **Ankauf** sind nur für Shopameisen bekannt, sonst steht „–“; ebenso in allen Spalten, die davon abhängen. **ASW je € Kauf** gibt es nur für Arten mit Shop-Kaufpreis.",
        "**Regalplätze:** Platzbedarf je Arbeiterin × max. Arbeiterinnen, abgebildet auf das kleinste Nest bzw. Formicarium, das bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 % belegt ist. Nest und Formicarium haben dieselbe Klasse (das größere zieht das andere mit), nur Formicarien belegen Regalplätze.",
        "Ein **Nestbecken** (Acromyrmex, Polyrhachis dives) ist ein eigenes Formicarium neben dem Formicarium, unabhängig von dessen Größe, und belegt keine Regalplätze.",
        "Mit der **riesigen Anlage** (ASW-Aktion, 150 ASW-Punkte + 1 Regal) wären es 0 Regalplätze. Sie fasst jede Art, braucht aber einen eigenen Platz in der Wohnung.",
        "**Gold** = Top 3 nach €/Tag, **grün** = Top 3 nach Pkt/Tag, jeweils innerhalb der gezeigten Arten.",
        "Spalte anklicken = sortieren, nochmal klicken = umkehren (Art: nach Kategorie gruppiert)."
      ])),
      Hilfe.tabelle({ stand, zeilen, gruppe: (z) => z.a.gruppe, gruppenTitel: (g) => Arten.GRUPPEN[g],
        spalten: SPALTEN.map(([id, titel, tip, auf, stellen]) => ({ id, titel, tip, auf, zahl: id !== "name" && id !== "formi", wert: (z) => z[id], zeige: ANZEIGE[id] || ((z) => zahl(z[id], stellen)) })) }),
      Hilfe.el("p", "myr-klein", zeilen.length + " von " + alle.length + " Arten"),
      ...(abweichend.length ? [Hilfe.el("p", "myr-klein", "* „min. Formi“ und Rechnung unterscheiden sich:"), Hilfe.liste(abweichend.map(([z, text]) => [Hilfe.el("i", "", z.name), ": " + text]))] : []),
      Hilfe.absatz("Für _Acromyrmex spec._ ist der Mindestpreis unbekannt.")
    );
  }
  return { zeige };
})();
