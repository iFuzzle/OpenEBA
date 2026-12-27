// Kolonien vergessen und umziehen. Beides sind Einträge im Zustand, die auf allen Geräten gelten;
// das Umschreiben der Blätter erledigt Mischen.bereinige.
const Kolonien = (() => {
  // Beim Einlagern und Wiederaufstellen vergibt das Spiel eine neue, höhere Nummer. Erhalten bleibt
  // darum immer die größere: Unter ihr kommen die nächsten Messungen an.
  const pruefe = (a, b, s = Seite.server) => {
    const [alt, neu] = [String(a).trim(), String(b).trim()].sort(Blatt.idVor), aus = { alt, neu, fehler: [], hinweise: [] };
    if (!/^\d+$/.test(alt) || !/^\d+$/.test(neu)) { aus.fehler.push("Bitte zwei Nummern angeben."); return aus; }
    if (alt === neu) { aus.fehler.push("Das ist zweimal dieselbe Nummer."); return aus; }
    const vor = Reihen.lies("kolonie", { id: alt }, s), nach = Reihen.lies("kolonie", { id: neu }, s);
    if (!vor.length) { aus.fehler.push("Zur Nummer " + alt + " gibt es keinen Verlauf."); }
    if (!nach.length) { aus.fehler.push("Zur Nummer " + neu + " gibt es keinen Verlauf."); }
    if (aus.fehler.length) { return aus; }
    const artVon = (l) => { const z = l.find((x) => x.werte.art); return z ? z.werte.art : null; };
    if (artVon(vor) && artVon(nach) && artVon(vor) !== artVon(nach)) {
      aus.fehler.push("Verschiedene Arten: " + artVon(vor) + " und " + artVon(nach) + ". Das ist nicht dieselbe Kolonie.");
      return aus;
    }
    const letzte = vor[vor.length - 1], erste = nach[0];
    for (const [feld, name] of [["arbeiterinnen", "Arbeiterinnen"], ["koeniginnen", "Königinnen"]]) {
      const x = letzte.werte[feld], y = erste.werte[feld];
      if (x !== null && y !== null && x !== y) { aus.hinweise.push("Die Zahl der " + name + " passt nicht zusammen: zuletzt " + Format.ganz(x) + ", danach " + Format.ganz(y) + "."); }
    }
    const ticks = new Set(vor.map((z) => z.tick)), doppelt = nach.filter((z) => ticks.has(z.tick)).length;
    if (doppelt) {
      aus.hinweise.push(doppelt === 1
        ? "In einem Tick gibt es Messungen unter beiden Nummern. Es bleibt die mit mehr Brut, also die von vor dem Einlagern."
        : "In " + Format.ganz(doppelt) + " Ticks gibt es Messungen unter beiden Nummern. Je Tick bleibt eine davon, die andere geht verloren. Vielleicht sind es zwei verschiedene Kolonien.");
    }
    return aus;
  };

  const umziehen = (a, b, s = Seite.server) => {
    const p = pruefe(a, b, s);
    if (p.fehler.length) { throw new Error(p.fehler.join(" ")); }
    const marken = Zustand.lies("markierung", s);
    if (marken[p.alt]) {
      if (!marken[p.neu]) { Zustand.setze("markierung", p.neu, marken[p.alt], s); }
      Zustand.setze("markierung", p.alt, null, s);
    }
    Zustand.setze("umgezogen", p.alt, p.neu, s);
    Ablage.pflege(s);
    return p;
  };

  const vergiss = (id, s = Seite.server) => {
    Zustand.setze("vergessen", String(id), new Date(Zeit.jetzt()).toISOString(), s);
    Zustand.setze("markierung", String(id), null, s);
    Ablage.pflege(s);
  };

  return { pruefe, umziehen, vergiss };
})();
