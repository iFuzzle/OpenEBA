// "Dein Lager": Ameisen, Futter, Zubehör, Formicarien und Nester, Möbel.
const LeseLager = (() => {
  const ABSCHNITTE = { "Ameisen": "ameisen", "Futter": "futter", "Zubehör": "zubehoer", "Formicarien und Nester": "nester", "Möbel": "moebel" };

  const ameisen = (tabelle) => {
    const t = Lesen.mitKopf(tabelle);
    const sp = [/^Name/, /^Königin/, /^Arbeiterin/, /^Nest/].map(t.spalte);
    const aus = [];
    for (const z of t.zeilen) {
      const [art, koeniginnen, arbeiterinnen, nest] = sp.map((i) => Lesen.text(z.zellen[i]));
      if (!art) { continue; }
      const e = { art, koeniginnen: Lesen.zahl(koeniginnen), arbeiterinnen: Lesen.zahl(arbeiterinnen), nest: nest || null, el: z.el };
      if (e.koeniginnen === null || e.arbeiterinnen === null) { return null; }
      aus.push(e);
    }
    return aus;
  };
  const mengen = (tabelle) => {
    const t = Lesen.mitKopf(tabelle);
    const spName = t.spalte(/^Name/), spMenge = t.spalte(/^(in Gramm|Anzahl|Menge)/);
    const aus = new Map();
    for (const z of t.zeilen) {
      const name = Lesen.text(z.zellen[spName]);
      if (!name) { continue; }
      const menge = Lesen.zahl(Lesen.text(z.zellen[spMenge]));
      if (menge === null) { return null; }
      if (aus.has(name)) { aus.get(name).menge += menge; } else { aus.set(name, { name, menge, el: z.el }); }
    }
    return Array.from(aus.values());
  };

  return (doc) => {
    if (!doc || !Lesen.titel(doc, /Dein Lager/)) { return null; }
    const l = { futter: [], zubehoer: [], nester: [], moebel: [], ameisen: [], tabellen: {}, fehlt: [] };
    // Die Überschrift ist ein <b> außerhalb der Tabellen, die nächste Tabelle gehört dazu. Über die
    // Reihenfolge im Dokument, weil der Browser <p> und <table> je nach Modus anders verschachtelt.
    let feld = null, unbekannt = false;
    for (const el of Lesen.alle("b, table.liste", doc)) {
      if (el.nodeName === "B") {
        if (!el.closest("table.liste")) { feld = ABSCHNITTE[Lesen.text(el).replace(/:$/, "")] || null; }
        continue;
      }
      if (el.parentElement.closest("table.liste") || Lesen.mitKopf(el).spalte(/^Name/) !== 0) { continue; }
      if (!feld) { unbekannt = true; continue; }
      l.tabellen[feld] = el;
      l[feld] = feld === "ameisen" ? ameisen(el) : mengen(el);
      if (!l[feld]) { l.fehlt.push(feld); }
      feld = null;
    }
    // Eine Lagertabelle unter unbekannter Überschrift: dann ist ein fehlender Abschnitt nicht sicher leer
    if (unbekannt) {
      for (const f of Object.values(ABSCHNITTE)) { if (!l.tabellen[f]) { l[f] = null; l.fehlt.push(f); } }
    }
    return l;
  };
})();
