// Posteingang und Postausgang.
const LeseNachrichten = (() => (doc) => {
  const titel = doc && Lesen.titel(doc, /^Private Nachrichten ?:/i);
  if (!titel) { return null; }
  const n = { ordner: /ausgang/i.test(Lesen.text(titel)) ? "ausgang" : "eingang", zeilen: [], seiten: Lesen.seiten(doc), tabelle: null, fehlt: [] };
  n.tabelle = Lesen.listen(doc).find((t) => Lesen.mitKopf(t).spalte(/^Betreff/) >= 0) || null;
  if (!n.tabelle) {
    if (Lesen.eins("a[href*='action=readmessage']", doc)) { n.zeilen = null; n.fehlt.push("zeilen"); }
    return n;
  }
  const t = Lesen.mitKopf(n.tabelle), sp = { absender: t.spalte(/^(Absender|Empfänger)/), betreff: t.spalte(/^Betreff/), zeit: t.spalte(/^Zeit/) };
  for (const z of t.zeilen) {
    const link = Lesen.eins("a[href*='action=readmessage']", z.el);
    if (!link) { continue; } // letzte Zeile: Knopf "Löschen"
    const zellen = {};
    for (const [feld, i] of Object.entries(sp)) { if (z.zellen[i]) { zellen[feld] = z.zellen[i]; } }
    const spieler = zellen.absender && Lesen.eins("a[href*='profil.php']", zellen.absender);
    const r = { id: Lesen.parameter(Lesen.verweis(link), "id"), absender: Lesen.text(zellen.absender) || null,
      absenderId: Lesen.parameter(Lesen.verweis(spieler), "id"), betreff: Lesen.text(link), zeit: Lesen.zeitpunkt(Lesen.text(zellen.zeit)),
      neu: !!Lesen.eins("img[src*='email_new']", z.el), haken: Lesen.eins("input[type='checkbox']", z.el), el: z.el, zellen, fehlt: [] };
    for (const f of ["id", "absender", "zeit"]) { if (r[f] === null) { r.fehlt.push(f); } }
    n.zeilen.push(r);
  }
  return n;
})();
