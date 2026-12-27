// „Aufgestellt seit“: Zeile bei jeder Kolonie mit dem ersten Tick, in dem sie aufgezeichnet wurde.
// Die Datei ist auch das Beispiel in ANLEITUNG.md.
(() => {
  const TAG = 86400000, MINUTE = 60000;

  // {text, tip} oder null, wenn sich nichts sagen lässt. beginn: erster Tick aller Aufzeichnungen, letzter: jüngster
  const angabe = (kolonie, beginn, letzter, tick) => {
    if (!kolonie || kolonie.von === tick.nr) {
      // Ohne laufende Aufzeichnung stünde bei jeder neuen Kolonie dauerhaft „dieser Tick“
      const laeuft = Option.an("rec_kolonien") || tick.nr - letzter <= 3 * tick.minuten;
      return laeuft ? { text: "dieser Tick", tip: "In diesem Tick zum ersten Mal aufgezeichnet." } : null;
    }
    const ms = kolonie.von * MINUTE, tage = Math.floor((Zeit.jetzt() - ms) / TAG), wann = Zeit.kurz(ms);
    // Bei älteren Kolonien genügt der Tag; die Uhrzeit steht im Tooltip
    const seit = "seit " + (tage < 2 ? wann : wann.replace(/ \d\d:\d\d$/, "")) + (tage < 2 ? "" : " (" + Format.ganz(tage) + " Tage)");
    return kolonie.von === beginn
      ? { text: "mindestens " + seit, tip: "Stand schon hier, als die Aufzeichnung begann: " + Zeit.text(ms) + "." }
      : { text: seit, tip: "Zum ersten Mal aufgezeichnet: " + Zeit.text(ms) + "." };
  };

  Register.funktion({
    schluessel: "aufgestellt_seit",
    titel: "Aufgestellt seit", kurz: "erster aufgezeichneter Tick jeder Kolonie",
    mehr: "In der Übersicht und in der Einzelansicht steht bei jeder Kolonie, seit wann sie aufgestellt ist. Das Spiel verrät das nicht, darum zählt der erste Tick mit Aufzeichnung. Kolonien, die beim Beginn der Aufzeichnung schon da waren, "
      + "sind älter; bei ihnen steht „mindestens seit“. Nach dem Wiederaufstellen hat eine Kolonie eine neue Nummer und beginnt von vorn, außer du ziehst ihren alten Verlauf um (Einstellungen, Daten).",
    reiter: "ameisenzimmer", gruppe: "Formicarien", hinweis: ["rec_kolonien"], seiten: ["uebersicht", "kolonie"],
    erneut() {
      const einzeln = Seite.art === "kolonie" ? LeseKolonie(document) : null, hier = einzeln ? [einzeln] : LeseUebersicht(document) || [];
      const alle = Reihen.kolonien(), tick = Zeit.tick();
      const beginn = Math.min(...alle.map((k) => k.von)), letzter = Math.max(...alle.map((k) => k.bis));
      for (const k of hier) {
        if (Dom.eins(".myr-aufgestellt", k.el)) continue;
        const zeile = k.zellen.formi && k.zellen.formi.closest("tr");
        if (!k.id || !zeile) { Meldung.fehler("Aufgestellt seit", new Error("Kolonie ohne Nummer oder ohne Zeile „Formicarium“")); continue; }
        const a = angabe(alle.find((x) => x.id === k.id), beginn, letzter, tick);
        if (a) zeile.after(Dom.bau("tr", { class: "myr-aufgestellt" }, Dom.bau("td", {}, "Aufgestellt: "), Dom.bau("td", {}, Ui.tip(Dom.bau("span", {}, a.text), a.tip))));
      }
    }
  });
})();
