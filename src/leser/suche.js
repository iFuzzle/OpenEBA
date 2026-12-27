// Draußen: Suchorte (Ameisen, Futter) und die Ergebnisse der letzten Suchen.
const LeseSuche = (() => {
  const EINHEIT = { S: 3600000, M: 60000 };

  const ort = (a) => {
    const cat = Lesen.eins("input[name='cat']", a.form), nr = cat ? cat.getAttribute("value") : "";
    a.art = nr === "1" ? "ameisen" : nr === "2" ? "futter" : null;
    if (!a.art) { a.fehlt.push("art"); }
    // Eine laufende Suche heißt "Spanien: Sierra Morena für 8 Stunden"
    if (a.laeuft && a.name) { a.name = a.name.replace(/ für \d+ (Stunden?|Minuten?)$/, ""); }
    const wahl = Lesen.eins("select[name='dauer']", a.form);
    // Der angezeigte Text zählt, der Wert (Minuten) ist nur Ersatz
    a.dauern = wahl ? Dom.alle("option", wahl).map((el) => {
      const m = /\d+:\d{2}:\d{2}/.exec(el.textContent), min = parseInt(el.getAttribute("value"), 10);
      return { ms: m ? Zeit.leseDauer(m[0]) : Number.isFinite(min) ? min * 60000 : null, el };
    }) : [];
    return a;
  };

  // "Nach 12 Stunden in Spanien: Sierra Morena 2 Königinnen gefunden: Aphaenogaster senilis, Camponotus cruentatus"
  // "Nach 15 Minuten  97 Blätter gefunden: 97 Brombeerblätter"
  const ergebnis = (z, spZeit, spText) => {
    // Text wie in 35.16 (doppelte Leerzeichen bleiben), damit alte Aufzeichnungen dazu passen
    const text = Lesen.rohtext(z.zellen[spText]).trim().replace(/[\t\r\n]+/g, " ");
    const e = { zeit: Lesen.zeitpunkt(Lesen.text(z.zellen[spZeit])), text, dauer: null, ort: null, anzahl: null, was: null, funde: [], el: z.el, fehlt: [] };
    if (e.zeit === null) { e.fehlt.push("zeit"); }
    const m = /^Nach (\d+) (Stunde|Minute)n?(?: in (.+?))? (\d[\d.]*) (\S+) gefunden(?:: ?(.*))?$/.exec(Lesen.glatt(text));
    if (!m) { e.fehlt.push("ergebnis"); return e; }
    e.dauer = parseInt(m[1], 10) * EINHEIT[m[2][0]];
    e.ort = m[3] || null;
    e.anzahl = Lesen.zahl(m[4]);
    e.was = m[5];
    const funde = new Map();
    for (const teil of (m[6] || "").split(",").map((s) => s.trim()).filter(Boolean)) {
      const f = /^(\d[\d.]*) (\S.*)$/.exec(teil), name = f ? f[2] : teil;
      funde.set(name, (funde.get(name) || 0) + (f ? Lesen.zahl(f[1]) : 1));
    }
    e.funde = Array.from(funde, ([name, menge]) => ({ name, menge }));
    return e;
  };

  return (doc) => {
    if (!doc) { return null; }
    const s = { orte: [], ergebnisse: null, reagenzglaeser: null, fehlt: [] };
    s.orte = Lesen.auftraege(doc).filter((a) => /draussen\.php/.test(a.form.getAttribute("action") || "")).map(ort);
    if (s.orte.some((o) => o.art === "ameisen")) {
      const m = /Reagenzgläser im Lager:\s*([\d.]+)/.exec(Lesen.text(doc.body || doc));
      s.reagenzglaeser = m ? Lesen.zahl(m[1]) : null;
      if (s.reagenzglaeser === null) { s.fehlt.push("reagenzglaeser"); }
    }
    // Zwei Tabellen mit je einer Überschrift davor. Forschung und Arbeitsamt nennen die Suchen auch, aber
    // nicht als "Ergebnisse der …suche".
    let feld = null;
    for (const el of Lesen.alle("h3, table.liste", doc)) {
      if (el.nodeName === "H3") {
        const t = Lesen.text(el);
        feld = !/Ergebnis/i.test(t) ? null : /Futter(tier)?suche/i.test(t) ? "futter" : /(Königinnen|Ameisen)suche/i.test(t) ? "ameisen" : null;
        if (feld) { (s.ergebnisse = s.ergebnisse || { ameisen: null, futter: null })[feld] = []; }
        continue;
      }
      if (!feld || el.parentElement.closest("table.liste")) { continue; }
      const t = Lesen.mitKopf(el), spZeit = t.spalte(/^Datum/), spText = t.spalte(/^Ergebnis/);
      if (spZeit < 0 || spText < 0) { s.ergebnisse[feld] = null; s.fehlt.push(feld); }
      else { s.ergebnisse[feld] = t.zeilen.filter((z) => z.zellen.some((c) => Lesen.text(c))).map((z) => ergebnis(z, spZeit, spText)); }
      feld = null;
    }
    return s.orte.length || s.ergebnisse ? s : null;
  };
})();
