// Anmeldung der Spielhilfe und der Haltbarkeit im Futter-Lexikon.
(() => {
  const REITER = [
    ["ameisen", "Ameisen", () => HilfeAmeisen], ["vergleich", "Vergleich", () => HilfeVergleich], ["wohnungen", "Wohnungen", () => HilfeWohnungen], ["baum", "Forschungsbaum", () => HilfeBaum],
    ["ziele", "Ziele & Bonus", () => HilfeZiele], ["jobs", "Jobs", () => HilfeJobs], ["asw", "ASW", () => HilfeAsw], ["futter", "Futter", () => HilfeFutter],
    ["sammlung", "Sammlung", () => HilfeSammlung], ["abzeichen", "Abzeichen", () => HilfeAbzeichen], ["info", "Info", () => HilfeInfo]
  ];

  Register.funktion({
    schluessel: "spielhilfe",
    titel: "Spielhilfe", kurz: "Arten, Wohnungen, Forschung, Jobs (Community-Daten)",
    mehr: "Eigene Seite mit Ameisen-Steckbriefen, Artenvergleich, Wohnungen, Forschungsbaum, Forschungszielen und -bonus, Jobs, ASW-Aktionen, Futter, Sammlung und Abzeichen. "
      + "Die Daten stammen hauptsächlich aus der Community-Spielhilfe, erweitert um Daten aus dem Lexikon, und sind nicht vom Spielbetreiber. Die Bilder kommen vom Spiel und laden erst beim Anzeigen.",
    reiter: "oberflaeche", gruppe: "Spielhilfe", seiten: "*", alt: "eba_enable_spielhilfe",
    start() {
      Rahmen.anmelden({
        name: "spielhilfe", titel: "Spielhilfe", rang: 30,
        reiter: () => REITER.map(([id, titel]) => (id === "sammlung" ? [id, titel, HilfeSammlung.kurz()] : [id, titel])),
        kopf() {
          const schalter = Ui.schalterKnopf(Hilfe.speed(), Hilfe.setzeSpeed);
          return Dom.bau("label", { class: "myr-hilfe-rechts" }, schalter, "Speedserver-Werte");
        },
        zeige(ziel, { reiter }) {
          Hilfe.stil();
          ziel.append(Dom.bau("p", { class: "myr-klein" }, "Community-Daten, nicht vom Spielbetreiber, ohne Gewähr. Quellen unter ", Dom.bau("a", { href: Rahmen.adresse("spielhilfe", "info") }, "Info"), "."));
          REITER.find((r) => r[0] === reiter)[2]().zeige(ziel);
          ziel.append(Dom.bau("p", { class: "myr-fuss" }, "Danke an Martin für EBA!"));
        }
      });
    }
  });

  // ---- Haltbarkeit: Zeit, bis die Frische von allein 0 % erreicht. Je Tick geht die Zersetzungsrate ab.
  const TICK = { n: 60, s: 12 }, SERVER = { n: "Normalserver", s: "Speedserver" };
  const zeitText = (ticks, minuten) => {
    const m = ticks * minuten;
    return [[Math.floor(m / 1440), " T"], [Math.floor(m % 1440 / 60), " h"], [m % 60, " min"]].filter((t) => t[0]).map((t) => t.join("")).join(" ");
  };
  const zahl = (n) => String(Number(n.toFixed(4))).replace(".", ",");

  Register.funktion({
    schluessel: "lexikon_haltbarkeit",
    titel: "Haltbarkeit im Futter-Lexikon", kurz: "",
    mehr: "Zeigt im Lexikon bei jedem Futter unter der Zersetzungsrate, wie lange es hält, bis die Frische von allein 0 % erreicht. Ist deine Stufe der Forschung „Futtertiere“ bekannt, ist sie eingerechnet und der Grundwert steht im Tooltip. "
      + "Der Tooltip zeigt auch die Rechnung und den Wert des anderen Servers.",
    reiter: "oberflaeche", gruppe: "Spielhilfe", seiten: ["lexikon-futter"], alt: "eba_enable_lexikon_food_life",
    start() {
      const forschung = Hilfe.forschungsstand(), stufe = (forschung && forschung.stufe("futt")) || 0, hier = Seite.server, dort = hier === "s" ? "n" : "s";
      Dom.alle("table.liste").forEach((tabelle) => {
        if (tabelle.querySelector(".myr-haltbarkeit")) return;
        const zeile = Dom.alle("tr", tabelle).find((tr) => /^Zersetzungsrate/.test(Dom.text(tr)));
        if (!zeile) return;
        const grund = parseFloat(Dom.text(zeile.lastElementChild).replace(",", "."));
        if (!(grund > 0)) { Meldung.fehler("Haltbarkeit im Lexikon", new Error("Zersetzungsrate nicht lesbar: " + Dom.text(zeile))); return; }
        const rechne = (rate) => { const t = Futter.ticks(rate); return { t, text: zeitText(t, TICK[hier]), rechnung: "100 % / " + zahl(rate) + " % je Tick = " + t + " Ticks zu " + TICK[hier] + " min" }; };
        const g = rechne(grund), e = stufe ? rechne(Futter.rate(grund, stufe)) : g;
        const wert = Dom.bau("td", { class: "liste", style: "text-align:right" }, Dom.bau("span", {}, e.text));
        const neu = Dom.bau("tr", { class: "myr-haltbarkeit" }, Dom.bau("td", { class: "liste" }, "Haltbarkeit: "), wert);
        Ui.tip(wert.firstChild, [
          stufe ? "Mit deiner Forschung Futtertiere Stufe " + stufe + ":" : "", e.rechnung + " (" + SERVER[hier] + ")",
          stufe ? "Grundwert ohne Forschung: " + g.text + "\n" + g.rechnung : "", SERVER[dort] + ": " + zeitText(e.t, TICK[dort])
        ].filter(Boolean).join("\n"));
        zeile.after(neu);
        // Das Spiel färbt mehrere Zeilen hintereinander gleich; mit der neuen Zeile einmal sauber abwechseln
        Dom.alle("tr", tabelle).forEach((tr, i) => { tr.classList.remove("color1", "color2"); tr.classList.add(i % 2 ? "color2" : "color1"); });
      });
    }
  });
})();
