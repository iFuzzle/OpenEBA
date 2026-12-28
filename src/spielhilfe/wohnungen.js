// Reiter "Wohnungen"
const HilfeWohnungen = (() => {
  const { el, zahl, euro } = Hilfe;
  const stand = { sort: "spiel" };
  const SORTIERUNG = { punkte: (w) => w.punkte, preis: (w) => w.preis, plaetze: (w) => w.plaetze, je: (w) => w.preis / w.plaetze };

  function zeige(ziel) {
    Dom.stil("myr-hilfe-wohnungen", `
.myr-wohnungen{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.myr-seite .myr-wohnbild{width:100%;height:110px;margin-bottom:6px}
.myr-plaetze{display:flex;flex-wrap:wrap;gap:2px;margin:4px 0}.myr-plaetze i{width:9px;height:9px;background:var(--m-akzent);border-radius:2px}`);
    const wert = SORTIERUNG[stand.sort], liste = Wohnungen.alle();
    if (wert) liste.sort((a, b) => wert(a) - wert(b) || a.nr - b.nr);
    ziel.append(
      Hilfe.filter(el("span", "", "Sortierung"), Hilfe.auswahl(stand, "sort", [["spiel", "Spielreihenfolge"], ["punkte", "benötigte Punkte"], ["preis", "Preis"], ["plaetze", "Regalplätze"], ["je", "€ je Regalplatz"]])),
      Hilfe.absatz("Spielreihenfolge: Start ist das Zimmer bei den Eltern, danach aufsteigend nach Regalplätzen und Preis (beides steigt gleichzeitig). "
        + "Die benötigten Punkte bestimmen nur, wann eine Wohnung freigeschaltet wird; danach wäre die Reihenfolge Dachboden vor Schuppen und Haus vor Hochhaus."),
      el("div", "myr-wohnungen", liste.map((w) => {
        const erste = !w.preis && !w.punkte;
        return Ui.karte(null, Hilfe.bild("/img/items/Wohnung_" + w.bild + ".jpg", w.name, "myr-hilfe-bild myr-wohnbild"), el("b", "", w.nr + ". " + w.name),
          el("div", "myr-plaetze", [...new Array(w.plaetze).keys()].map(() => el("i", ""))),
          Hilfe.werte([
            ["Regalplätze", el("b", "", String(w.plaetze))],
            ["Preis", erste ? "Standard" : euro(w.preis)],
            ["benötigte Punkte", erste ? "–" : zahl(w.punkte)],
            !erste && ["€ je Regalplatz", zahl(w.preis / w.plaetze, 2)]
          ]));
      })),
      Hilfe.liste(["Wer eine größere Wohnung gekauft hat, kann nicht in eine kleinere zurückziehen.", "Der Kaufpreis wird um den Preis der aktuellen Wohnung gekürzt."])
    );
  }
  return { zeige };
})();
