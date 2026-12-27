// Reiter "ASW" (Ameisenschutzwarte)
const HilfeAsw = (() => {
  const { el, euro, dauer } = Hilfe;
  function zeige(ziel) {
    const speed = Hilfe.speed();
    ziel.append(
      Hilfe.absatz("Die **Ameisenschutzwarte (ASW)** findest du unter _Draußen → Ameisenschutzwarte_ mit den Unterseiten _Statistik_, _Kolonie auswildern_, _ehemalige Kolonien_ und _Aktionen_. Die Mitgliedschaft schaltet die Forschung _Ameisenschutzwarte (ASW)_ frei (siehe Forschungsbaum)."),
      Hilfe.absatz("**ASW-Punkte** erhältst du, indem du Kolonien auswilderst; für nicht einheimische Arten fällt dabei eine Gebühr an. Wie viele Punkte welche Art bringt, steht in den Reitern Ameisen und Vergleich. "
        + "**Formel:** ASW-Punkte = ⌊√(√P / 7 + P / 5000) × 10 − 6⌋ (abgerundet, mindestens 1), dabei ist P die Punktzahl der Kolonie."),
      Hilfe.titel("Aktionen (Draußen → Ameisenschutzwarte → Aktionen)"),
      Hilfe.absatz("Beim Herstellen werden die **ASW-Punkte verbraucht**. Auf dem Speedserver dauert alles ein Fünftel, die Kosten bleiben gleich."),
      Hilfe.karten(Jobs.asw().map((a) => Hilfe.bildkarte("/img/" + a.bild, a.name, el("b", "", a.name), el("div", "myr-klein", a.text), Hilfe.werte([
        ["Verbraucht", el("b", "", a.punkte + "\u00a0ASW-Punkte"), a.dazu && " (+ " + a.dazu + ")"],
        ["Dauer", dauer(a.minuten), speed && el("small", "", " (Normalserver " + dauer(a.minuten, false) + ")")],
        ["Kosten", euro(a.kosten)]
      ]))))
    );
  }
  return { zeige };
})();
