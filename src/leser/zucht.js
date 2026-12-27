// Futtertierzucht (ameisenzimmer.php?cat=8): je Zuchtbox eine Kachel.
const LeseZucht = (() => (doc) => {
  if (!doc || !Lesen.titel(doc, /^Futtertierzucht/)) { return null; }
  const aus = [];
  for (const kasten of Lesen.alle("div[id='shopitem']", doc)) {
    const nr = Lesen.eins("input[name='boxid']", kasten), box = nr ? (nr.getAttribute("value") || "").trim() : "";
    if (!/^\d+$/.test(box)) { continue; } // "neue Futtertierzucht einrichten" ist keine Box
    const b = { box, sorte: null, behaelter: null, groesse: null, menge: null, platz: null, status: null, lager: null,
      el: kasten, zellen: {}, gerundet: [], fehlt: [] };
    const map = Lesen.paare(kasten);
    const zelle = (feld, muster) => {
      const p = Lesen.suche(map, muster);
      if (p) { b.zellen[feld] = p.zelle; }
      return p ? p.zelle : null;
    };
    // "<b>Mehlwürmer</b> (auf Lager: 1234)"
    const sorte = zelle("sorte", /^Art$/), name = sorte && Lesen.eins("b", sorte);
    b.sorte = Lesen.text(name || sorte).replace(/\s*\(auf Lager.*$/, "") || null;
    const lager = /auf Lager:\s*([\d.]+)/i.exec(Lesen.text(sorte));
    b.lager = lager ? Lesen.zahl(lager[1]) : null;
    b.behaelter = Lesen.text(zelle("behaelter", /^Behälter$/)) || null;
    // Der große Behälter fasst 800 Tiere, der kleine 400
    b.groesse = /klein/i.test(b.behaelter || "") ? 400 : /groß/i.test(b.behaelter || "") ? 800 : null;
    // Die Anzahl steht als Text vor dem Eingabefeld: "587     [1] [+] [-]"
    b.menge = Lesen.zahl(Lesen.text(zelle("menge", /^Anzahl$/)));
    zelle("platz", /^Platzverbrauch$/);
    zelle("status", /^Status$/);
    // Zwei Balken mit fast gleichem Namen: "stats2" + Nummer ist der Platz, "stats" + Nummer der Status
    Lesen.setzeProzent(b, "platz", Lesen.eins("[id='stats2" + box + "']", kasten), kasten);
    Lesen.setzeProzent(b, "status", Lesen.eins("[id='stats" + box + "']", kasten), kasten);
    for (const f of ["sorte", "behaelter", "groesse", "menge", "lager"]) { if (b[f] === null) { b.fehlt.push(f); } }
    aus.push(b);
  }
  return aus;
})();
