// Reiter "Forschungsbaum": Zeichnung aller Zweige, darunter die Stufen je Zweig.
// Ist bekannt, was schon erforscht ist (Zustand "forschung"), stehen Stand und Lage an jeder Karte.
const HilfeBaum = (() => {
  const { el, zahl, euro, dauer } = Hilfe;
  const offen = new Set(); // aufgeklappte Zweige
  const GRUPPEN = { arten: ["Ameisenarten & Suchen", "#4fa8d8"], futter: ["Futter & Sammeln", "#E8963C"], bio: ["Biologie & Wachstum", "#d9c34a"], hand: ["Handwerk", "#b08adf"], jobs: ["Jobs & ASW", "#d96a8a"], stamm: ["Stamm", "#3CAC56"] };

  // Zeile 0 hängt an der Leiste unter der Wurzel. Eingerückt (1) = links daneben läuft der Ast vom Vorgänger.
  // Ohne bekanntes Bild steht der Anfangsbuchstabe da.
  const KARTEN = [
    // Kennung    Name (| = Umbruch)                   Bild /img/tasks/research_….jpg  Gruppe    Spalte Zeile eingerückt
    ["allg",     "Allgemeines|über Ameisen",           "allgemeinwissen",              "stamm",  0, -1, 0],
    ["einh",     "Einheimische|Arten",                 "ameisen_einheimisch",          "arten",  0,  0, 0],
    ["sued",     "Südeuropäische|Arten",               "ameisen_suedeurop",            "arten",  0,  1, 1],
    ["exot",     "Exotische|Arten",                    "ameisen_exotisch",             "arten",  0,  2, 1],
    ["blaetter", "Blätter-|sammeln",                   "blaetter",                     "futter", 0,  3, 1],
    ["ausb",     "Ausbruchschutz",                     "",                             "futter", 1,  0, 1],
    ["bonus",    "Forschungs-|bonus",                  "forschungsbonus",              "bio",    1,  1, 1],
    ["find",     "Ameisen finden|und bestimmen",       "ameisenfinden",                "arten",  1,  2, 1],
    ["jobs",     "Jobver-|besserungen",                "gabelstapler",                 "jobs",   1,  3, 1],
    ["futt",     "Futtertiere",                        "futter",                       "futter", 2,  0, 0],
    ["zucht",    "Futtertier-|zucht",                  "futtertierzucht",              "futter", 2,  1, 1],
    ["samen",    "Samen-|sammeln",                     "seeds",                        "futter", 2,  2, 1],
    ["zucker",   "Zuckerwasser|selbst|herstellen",     "sugarwater",                   "futter", 2,  3, 1],
    ["hand",     "Handwerkliches|Geschick",            "werkzeug",                     "hand",   2,  4, 1],
    ["bio",      "Biologie der|Ameisen",               "",                             "bio",    3,  0, 0],
    ["poly",     "Polygynie",                          "polygyny",                     "bio",    3,  1, 1],
    ["wachs",    "Ameisen-|wachstum",                  "wachstum",                     "bio",    3,  2, 1],
    ["form",     "Formicarien-|bau",                   "",                             "hand",   3,  3, 1],
    ["nest",     "Nestbau",                            "",                             "hand",   3,  4, 1],
    ["asw",      "Ameisen-|schutzwarte",               "asw",                          "jobs",   3,  5, 1]
  ];
  // Drei kleine Zweige teilen sich eine Karte
  const ZWEIGE = { jobs: ["jk", "jv", "jf"] };
  // Linien: von, nach, nötige Stufe. "seite" = zweite Voraussetzung, kommt von der Seite; "dazu" = nur zusätzlich, gestrichelt
  const LINIEN = [
    ["allg", "einh", 3], ["allg", "ausb", 4], ["allg", "futt", 5], ["allg", "bonus", 7], ["allg", "bio", 8], ["allg", "find", 8], ["allg", "jobs", 11],
    ["einh", "sued", 2], ["sued", "exot", 4], ["exot", "blaetter", 3],
    ["futt", "zucht", 10], ["futt", "samen", 10], ["futt", "zucker", 6], ["bio", "zucker", 6, "seite dazu"],
    ["bio", "poly", 5], ["bio", "wachs", 7], ["bio", "form", 3], ["bio", "nest", 4], ["bio", "asw", 4], ["hand", "form", 2, "seite"], ["hand", "nest", 2, "seite"]
  ];
  // Ohne Vorgänger, aber mit Bedingung
  const BEDINGUNG = { hand: "1000 Pkt." };
  const DAZU = {
    asw: "Aktionen der ASW (riesige Anlage, Riesen YTong Nest, Käferlarven) stehen im Reiter ASW.",
    samen: "Erhöht nur den Ertrag; Körner und Samen sammeln kann man schon mit Futtertiere Stufe 6."
  };
  const LAGE = { fertig: ["✓ fertig", "gut"], moeglich: ["▸ möglich", "merk"], gesperrt: ["✕ gesperrt", "schlecht"], unklar: ["? unklar", "leise"] };

  // Mehrere Zweige auf einer Karte: fertig erst, wenn alle es sind; möglich, sobald einer es ist
  function lageVon(forschung, zweige) {
    const l = zweige.map(forschung.lage);
    return l.every((x) => x === "fertig") ? "fertig" : ["moeglich", "unklar"].find((x) => l.includes(x)) || "gesperrt";
  }
  function standVon(forschung, zweige) {
    const s = zweige.map(forschung.stufe);
    return s.includes(null) ? null : s.reduce((a, b) => a + b, 0);
  }

  const BREIT = 138, RUECK = 14, RAND = 4;
  const svg = (name, attr, ...kinder) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attr).forEach(([k, v]) => e.setAttribute(k, v));
    e.append(...kinder);
    return e;
  };

  function zeichnung(forschung) {
    const HOCH = forschung ? 78 : 66, ZEILE = HOCH + 24, LEISTE = HOCH + 14, OBEN = LEISTE + 24; // mit Stand eine Zeile mehr je Karte
    // Links jeder Spalte; vor der letzten ist Platz für die Leitungen vom Handwerk
    const spalten = [RAND, 0, 0, 0], platz = new Map();
    for (let s = 1; s < 4; s++) spalten[s] = spalten[s - 1] + BREIT + RUECK * (KARTEN.some((k) => k[4] === s - 1 && k[6]) ? 1 : 0) + (s === 3 ? 46 : 10);
    KARTEN.forEach(([id, , , gruppe, spalte, zeile, rueck]) => platz.set(id, { x: spalten[spalte] + rueck * RUECK, y: zeile < 0 ? 3 : OBEN + zeile * ZEILE, spalte, rueck, farbe: GRUPPEN[gruppe][1] }));
    const breite = spalten[3] + BREIT + RUECK + RAND, hoehe = OBEN + Math.max(...KARTEN.map((k) => k[5])) * ZEILE + HOCH + 6;
    const wurzel = platz.get("allg"), abzweige = LINIEN.filter((l) => l[0] === "allg").map((l) => platz.get(l[1])).map((p) => (p.rueck ? p.x - 7 : p.x + 20));
    const links = Math.min(...abzweige), rechts = Math.max(...abzweige), mitte = (links + rechts) / 2;
    wurzel.x = mitte - BREIT / 2;

    const linien = [svg("path", { d: `M${mitte} ${wurzel.y + HOCH}V${LEISTE}M${links} ${LEISTE}H${rechts}`, class: "myr-linie", stroke: GRUPPEN.stamm[1] })], plaketten = [];
    const linie = (d, farbe, dazu) => linien.push(svg("path", { d, class: "myr-linie" + (dazu ? " myr-dazu" : ""), stroke: farbe }));
    const plakette = (x, y, text, farbe, tip, dazu) => {
      const w = Math.max(32, Math.round(text.length * 5.2 + 9));
      plaketten.push(Ui.tip(svg("g", { class: "myr-plakette" + (dazu ? " myr-dazu" : "") }, svg("rect", { x: x - w / 2, y: y - 7.5, width: w, height: 15, rx: 7.5, stroke: farbe }), svg("text", { x, y: y + 3.4, "text-anchor": "middle" }, text)), tip));
    };
    LINIEN.forEach(([von, nach, stufe, art = ""]) => {
      const p = platz.get(von), k = platz.get(nach), dazu = art.includes("dazu"), oben = k.y - 8, mp = p.y + HOCH / 2, mk = k.y + HOCH / 2;
      let x = k.x + 20, y = oben;
      if (art.includes("seite") && p.x < k.x) {
        // von der linken Nachbarspalte durch die Lücke nach rechts
        y = mk === mp ? mp : k.y + HOCH - 14; x = k.x - 22;
        linie(`M${p.x + BREIT} ${mp}H${spalten[k.spalte] - 30}V${y}H${k.x}`, k.farbe, dazu);
      } else if (art.includes("seite")) {
        // von rechts oben, links neben der Spalte nach unten
        y = mk; x = k.x + BREIT + 22;
        linie(`M${p.x} ${mp}H${p.x - 12}V${y}H${k.x + BREIT + 4}`, k.farbe, dazu);
      } else if (von === "allg") linie(k.rueck ? `M${k.x - 7} ${LEISTE}V${oben}H${k.x + 6}` : `M${x} ${LEISTE}V${oben}`, k.farbe);
      else linie(k.x === p.x ? `M${x} ${p.y + HOCH}V${oben}` : `M${p.x + 9} ${p.y + HOCH}V${oben}H${k.x + 6}`, k.farbe);
      plakette(x, y, "St. " + stufe, k.farbe, "Voraussetzung: " + Forschung.zweig(von).name + ", Stufe " + stufe + (dazu ? " (zusätzlich)" : ""), dazu);
    });
    Object.entries(BEDINGUNG).forEach(([id, text]) => { const p = platz.get(id); plakette(p.x + 32, p.y - 8, text, p.farbe, "Voraussetzung: " + Forschung.zweig(id).braucht); });

    const karten = KARTEN.map(([id, name, bild]) => {
      const p = platz.get(id), zweige = ZWEIGE[id] || [id], s = Forschung.summe(zweige), zeilen = name.split("|"), braucht = Forschung.zweig(zweige[0]).braucht;
      const lage = forschung && lageVon(forschung, zweige), stand = forschung && standVon(forschung, zweige);
      const g = svg("g", { class: "myr-knoten" + (lage ? " myr-" + lage : ""), transform: `translate(${p.x} ${p.y})`, "data-myr-zweig": id },
        svg("rect", { width: BREIT, height: HOCH, rx: 6, stroke: p.farbe, class: "myr-flaeche" }),
        svg("rect", { x: 5, y: 5, width: 34, height: 34, rx: 4, class: "myr-leer" }), svg("text", { x: 22, y: 29, "text-anchor": "middle", class: "myr-buchstabe" }, name.charAt(0)),
        ...zeilen.map((t, i) => svg("text", { x: 46, y: 15 + i * 11.5, class: "myr-name" }, t)),
        svg("text", { x: 6, y: 49 }, s.stufen + " St. · " + zahl(s.kosten, 1) + " €"), svg("text", { x: 6, y: 60 }, dauer(s.minuten)));
      if (bild) {
        const b = svg("image", { href: "/img/tasks/research_" + bild + ".jpg", x: 5, y: 5, width: 34, height: 34, preserveAspectRatio: "xMidYMid slice" });
        b.addEventListener("error", () => b.remove());
        g.append(b);
      }
      if (lage) g.append(svg("text", { x: 6, y: 72, class: "myr-lage" }, LAGE[lage][0] + (stand != null && lage !== "fertig" ? " " + stand + "/" + s.stufen : "")));
      return Ui.tip(g, [name.replace(/-\|(?=[a-zäöü])/g, "").replace(/\|/g, " "), s.stufen + " Stufen, " + zahl(s.punkte) + " Punkte, " + zahl(s.kosten, 2) + " €, " + dauer(s.minuten),
        lage && "Stand: " + LAGE[lage][0].slice(2) + (stand == null ? "" : ", " + stand + " von " + s.stufen + " Stufen erforscht"), braucht && "Voraussetzung: " + braucht, DAZU[id]].filter(Boolean).join("\n"));
    });
    return el("div", "myr-rolle", svg("svg", { viewBox: `0 0 ${breite} ${hoehe}`, class: "myr-baum", role: "group", "aria-label": "Forschungsbaum" }, ...linien, ...karten, ...plaketten));
  }

  // Alle Stufen eines Zweigs; auch der Reiter Jobs benutzt das
  function stufen(z, stand) {
    const s = Forschung.summe(z.id), zelle = (inhalt, art) => el("td", art || "myr-zahl", inhalt);
    return el("div", "myr-rolle", el("table", "myr-tabelle", el("thead", "", el("tr", "", ["St.", "Bezeichnung", "Pkt", "Kosten", "Dauer", "Voraussetzung / Sonstiges"].map((k, i) => el("th", i === 1 || i === 5 ? "" : "myr-zahl", k)))),
      el("tbody", "", z.stufen.map((x, i) => el("tr", "", zelle([stand > i && el("span", "myr-gut", "✓ "), String(i + 1)]), zelle(x.name || "–", "myr-text"), zelle(zahl(x.punkte)), zelle(euro(x.kosten)), zelle(dauer(x.minuten)),
        zelle([x.braucht && el("b", "", x.braucht), x.braucht && x.bringt && "; ", x.bringt], "myr-text"))),
        el("tr", "myr-summe", zelle(""), zelle("Gesamt", "myr-text"), zelle(zahl(s.punkte)), zelle(euro(s.kosten)), zelle(dauer(s.minuten)), zelle("")))));
  }
  function klappe(z, forschung) {
    const s = Forschung.summe(z.id), lage = forschung && forschung.lage(z.id), stand = forschung && forschung.stufe(z.id), ort = el("div", "");
    const fuelle = () => { if (!ort.childElementCount) ort.append(stufen(z, stand)); };
    const kopf = el("span", "", el("b", "", z.name), " ", el("small", "", s.stufen + " St. · " + euro(s.kosten) + " · " + dauer(s.minuten)),
      lage && [" ", el("small", "myr-" + LAGE[lage][1], LAGE[lage][0] + (stand == null || lage === "fertig" ? "" : ", " + stand + " von " + s.stufen))]);
    if (offen.has(z.id)) fuelle();
    return Ui.klappe(kopf, el("div", "", z.braucht && el("p", "myr-klein", "Voraussetzung: " + z.braucht), z.hinweis && el("p", "myr-klein", z.hinweis), ort),
      { offen: offen.has(z.id), beim: (auf) => { if (auf) { offen.add(z.id); fuelle(); } else offen.delete(z.id); } });
  }

  function zeige(ziel) {
    // Mindestbreite hier und nicht am Element: Das Spiel setzt min-width in style-Attributen auf dem Handy auf 0
    Dom.stil("myr-hilfe-baum", `
.myr-seite svg.myr-baum{display:block;width:100%;min-width:570px;height:auto;box-sizing:border-box;background:var(--m-tief);border:1px solid var(--m-linie);border-radius:6px}
.myr-baum text{fill:var(--m-leise);font:8.8px Verdana,Arial,sans-serif}
.myr-baum text.myr-name{fill:#fff;font-size:10.5px;font-weight:bold}
.myr-baum text.myr-buchstabe{fill:var(--m-akzent);font-size:20px;font-weight:bold}
.myr-baum .myr-leer{fill:var(--m-tief);stroke:var(--m-akzent);stroke-dasharray:3 2}
.myr-baum .myr-flaeche{fill:var(--m-flaeche);stroke-width:1.6}
.myr-linie{fill:none;stroke-width:1.5;opacity:.75}.myr-linie.myr-dazu{stroke-dasharray:4 3}
.myr-plakette rect{fill:var(--m-tief);stroke-width:1.3}.myr-plakette.myr-dazu rect{stroke-dasharray:3 2}.myr-plakette text{fill:var(--m-text);font-size:9.5px}
.myr-baum text.myr-lage{font-size:9px;font-weight:bold}
.myr-knoten.myr-fertig .myr-flaeche{fill:#1c5a2d}.myr-knoten.myr-fertig .myr-lage{fill:var(--m-gut)}
.myr-knoten.myr-moeglich .myr-flaeche{fill:#4a3d08}.myr-knoten.myr-moeglich .myr-lage{fill:var(--m-merk)}
.myr-knoten.myr-gesperrt .myr-flaeche{fill:#3b1c18}.myr-knoten.myr-gesperrt .myr-lage{fill:var(--m-schlecht)}
.myr-farben{display:flex;flex-wrap:wrap;gap:4px 13px;font-size:12px;margin:0 0 6px}.myr-farben i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}`);
    const forschung = Hilfe.forschungsstand(), alle = Forschung.alle(), s = Forschung.summe(alle.map((z) => z.id));
    ziel.append(
      Hilfe.absatz("Die Plakette am Ende jeder Linie nennt die benötigte Stufe des Vorgängers. Eine zweite Linie von der Seite ist eine weitere Voraussetzung, gestrichelt = nur zusätzlich; weitere Voraussetzungen stehen im Tooltip der Karte. "
        + "Auf jeder Karte: Stufen · Gesamtkosten, darunter die Gesamtdauer (" + (Hilfe.speed() ? "Speedserver" : "Normalserver") + "). Ein Buchstabe statt Bild: Bild nicht bekannt."),
      el("div", "myr-farben", Object.values(GRUPPEN).map(([name, farbe]) => el("span", "", Dom.bau("i", { style: "background:" + farbe }), name))),
      forschung ? el("div", "myr-farben", "Dein Stand:", Object.values(LAGE).map(([text, art]) => el("span", "myr-" + art, text))) : "",
      zeichnung(forschung),
      el("p", "myr-klein", Hilfe.satz("Alles erforscht: **" + zahl(s.punkte) + "** Punkte, **" + euro(s.kosten) + "**, **" + dauer(s.minuten) + "** (" + s.stufen + " Stufen).")),
      Hilfe.titel("Stufen je Zweig"), ...alle.map((z) => klappe(z, forschung))
    );
  }
  return { zeige, stufen, LINIEN };
})();
