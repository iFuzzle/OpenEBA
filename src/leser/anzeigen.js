// Kleinanzeigen: Ameisen oder Sonstiges, dazu das Formular zum Verkaufen.
const LeseAnzeigen = (() => {
  // "3,10 c" oder "1,20 €" -> Cent
  const stueck = (s) => {
    const w = Lesen.zahl(s);
    return w === null ? null : /€/.test(s) ? Math.round(w * 100) : /c/i.test(s) ? w : null;
  };
  const verkauf = (doc) => {
    const titel = Lesen.titel(doc, /verkaufen$/);
    const el = titel && titel.closest("[id='shopitem']");
    const form = el && Lesen.eins("form", el);
    if (!form) { return null; }
    const auswahl = Lesen.eins("select", el);
    // "Myrmecia pavida (1 K. 0 A.) in Reagenzglas", "Grashüpfer (159 vorhanden )", "Ausbruchschutz: PTFE (12 …"
    const posten = auswahl ? Dom.alle("option", auswahl).map((o) => ({ id: o.getAttribute("value"),
      name: Lesen.text(o).replace(/\s*\(.*$/, ""), el: o })) : [];
    return { el, form, auswahl, preis: Lesen.eins("input[name='price_cent']", el), menge: Lesen.eins("input[name='amount']", el), posten };
  };

  return (doc) => {
    const kopf = doc && Lesen.alle("b", doc).map((b) => /^Kleinanzeigen:\s*(Ameisen|Sonstiges)/.exec(Lesen.text(b))).find(Boolean);
    if (!kopf) { return null; }
    const a = { art: kopf[1].toLowerCase(), zeilen: [], tabelle: null, verkauf: verkauf(doc), fehlt: [] };
    a.tabelle = Lesen.listen(doc).find((t) => Lesen.mitKopf(t).spalte(/^Verkäufer/) >= 0) || null;
    if (!a.tabelle) {
      // Ohne Angebote kann die Tabelle fehlen; gibt es Kaufknöpfe, war sie nur nicht zu erkennen
      if (Lesen.eins("input[name='action'][value^='buy']", doc)) { a.zeilen = null; a.fehlt.push("zeilen"); }
      return a;
    }
    const t = Lesen.mitKopf(a.tabelle);
    const spalten = { name: /^(Art|Name)/, preis: /^Preis/, verkaeufer: /^Verkäufer/ };
    if (a.art === "ameisen") { Object.assign(spalten, { koeniginnen: /^K\./, arbeiterinnen: /^A\./, nest: /^Nest/ }); }
    else { Object.assign(spalten, { menge: /^Anzahl/, stueckpreis: /^pro Stück/ }); }
    for (const z of t.zeilen) {
      const r = { id: null, name: null, preis: null, verkaeufer: null, verkaeuferId: null, eigen: false, el: z.el, zellen: {}, fehlt: [] };
      for (const [feld, muster] of Object.entries(spalten)) {
        const zelle = z.zellen[t.spalte(muster)], s = Lesen.text(zelle);
        if (zelle) { r.zellen[feld] = zelle; }
        r[feld] = feld === "preis" ? Lesen.cent(s) : feld === "stueckpreis" ? stueck(s)
          : /^(koeniginnen|arbeiterinnen|menge)$/.test(feld) ? Lesen.zahl(s) : s || null;
        if (r[feld] === null) { r.fehlt.push(feld); }
      }
      if (!r.name && r.preis === null) { continue; } // Leerzeile
      const spieler = r.zellen.verkaeufer && Lesen.eins("a[href*='profil.php']", r.zellen.verkaeufer);
      r.verkaeuferId = Lesen.parameter(Lesen.verweis(spieler), "id");
      const nr = Lesen.eins("input[name='antid'], input[name='itemid']", z.el), was = Lesen.eins("input[name='action']", z.el);
      r.id = nr ? nr.getAttribute("value") : null;
      if (!r.id) { r.fehlt.push("id"); }
      r.eigen = !!was && /^remove/.test(was.getAttribute("value") || ""); // "Löschen" statt "Kaufen"
      a.zeilen.push(r);
    }
    return a;
  };
})();
