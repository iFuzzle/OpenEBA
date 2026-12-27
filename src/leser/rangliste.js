// Ranglisten der Statistik: Rang | Spieler | Punkte, 100 je Seite, ohne Kopfzeile.
const LeseRangliste = (() => {
  const ART = { userstats: "gesamt", research: "forschung", ants: "ameisen" };
  return (doc) => {
    if (!doc) { return null; }
    let aus = null;
    for (const tabelle of Lesen.listen(doc)) {
      const zeilen = [], ids = new Set();
      let fehler = 0;
      for (const el of Lesen.zeilen(tabelle)) {
        const z = Lesen.zellen(el);
        const spieler = z.length === 3 && Lesen.eins("a[href*='profil.php']", z[1]);
        if (!spieler) { continue; }
        const r = { rang: Lesen.zahl(Lesen.text(z[0])), id: Lesen.parameter(Lesen.verweis(spieler), "id"), name: Lesen.text(spieler),
          punkte: Lesen.zahl(Lesen.text(z[2])), el };
        // Eine abgeschnittene oder doppelte Zeile auslassen, aber melden
        if (r.rang === null || r.punkte === null || !/^\d+$/.test(r.id || "") || ids.has(r.id)) { fehler++; continue; }
        ids.add(r.id);
        zeilen.push(r);
      }
      if (zeilen.length || fehler) { aus = { zeilen, tabelle, fehler }; break; }
    }
    if (!aus) { return null; }
    // Die offene Rangliste ist im Menü fett
    const aktiv = Lesen.alle("a[href*='stats.php?s=']", doc).find((a) => Lesen.eins("b", a));
    const s = Lesen.parameter(Lesen.verweis(aktiv), "s");
    return { art: ART[s] || s, zeilen: aus.zeilen, lueckenlos: !aus.fehler && aus.zeilen.every((z, i) => z.rang === aus.zeilen[0].rang + i),
      seiten: Lesen.seiten(doc), tabelle: aus.tabelle, fehlt: aus.fehler ? ["zeilen"] : [] };
  };
})();
