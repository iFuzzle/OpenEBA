// Reiter "Jobs"
const HilfeJobs = (() => {
  const { el, euro, dauer } = Hilfe;

  function karte(job, s, i) {
    const speed = Hilfe.speed(), [vor, nach] = s.hinweis.split("*");
    return Hilfe.bildkarte("/img/tasks/" + s.bild, s.name, el("b", "", s.name), job.stufen.length > 1 && el("small", "", " (Lohnstufe " + (i + 1) + " von " + job.stufen.length + ")"),
      Hilfe.werte([
        // Kürzer als eine Stunde liest sich in Minuten besser
        ["Dauer", s.stunden === 1 && speed ? "12\u00a0min" : speed ? dauer(s.stunden * 60) : s.stunden + "\u00a0h"],
        ["Lohn", euro(s.lohn)],
        ["Stundenlohn", el("b", "", euro(s.stundenlohn)), " je " + (speed ? "Spielstunde" : "Stunde")]
      ]),
      el("div", "myr-klein", el("b", "", i ? "Verbesserung (nur Lohn): " : "Freischaltung: "), s.frei),
      s.hinweis && el("div", "myr-klein", vor, nach && [Ui.tip(el("span", "myr-merk", "*"), Jobs.UNSICHER), nach]));
  }

  function zeige(ziel) {
    const speed = Hilfe.speed(), u = Hilfe.UNBEKANNT;
    ziel.append(
      Hilfe.absatz("Angaben aus der Spielerschaft und aus dem Arbeitsamt; die Liste ist nicht zwingend vollständig."),
      Hilfe.absatz("**Prinzip:** Die Joblänge unterscheidet die Jobs, das Gehalt die Stufen je Länge. Ein Job hat also eine feste Länge; Verbesserungen (z. B. Pümpel, Gabelstaplerschein) erhöhen nur den Lohn. "
        + "Auf dem Speedserver entspricht 1 h = 12 min (Faktor 1/5), der Lohn bleibt gleich. " + (speed ? "Die Dauern hier sind umgerechnet, der Stundenlohn gilt je Spielstunde = 12 min." : "Die Dauern hier gelten für den Normalserver.")),
      Hilfe.karten(Jobs.alle().flatMap((j) => j.stufen.map((s, i) => karte(j, s, i))),
        Hilfe.bildkarte("/img/tasks/job_weihnachtsmann.jpg", "Weihnachtsmann", el("b", "", "Weihnachtsmann"), " ", Hilfe.tag("nicht mehr im Spiel"),
          Hilfe.werte([["Dauer", u], ["Lohn", u], ["Stundenlohn", u]]),
          el("div", "myr-klein", el("b", "", "Freischaltung: "), "Man brauchte ein frisches Weihnachtsmann-Kostüm aus dem Adventskalender, damit der Job angezeigt wurde. Gab es nur während der früheren Weihnachtsaktion."))),
      Hilfe.titel("Jobverbesserungen (Forschung)"),
      ...["jk", "jv", "jf"].flatMap((id) => {
        const z = Forschung.zweig(id);
        return [el("p", "myr-klein", el("b", "", z.name.replace("Jobverbesserung: ", "")), " – Voraussetzung: " + z.braucht), HilfeBaum.stufen(z)];
      })
    );
  }
  return { zeige };
})();
