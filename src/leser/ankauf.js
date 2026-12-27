// Ankaufspreise des Ameisenshops (shop.php?cat=99).
const LeseAnkauf = (() => {
  const preis = (z) => {
    const m = /^([\d.]+,\d{1,2})\s*€$/.exec(Lesen.text(z));
    return m ? Lesen.cent(m[1]) : null;
  };
  return (doc) => {
    if (!doc) { return null; }
    const zeilen = (t) => Lesen.zeilen(t).map((el) => ({ el, zellen: Lesen.zellen(el) })).filter((z) => z.zellen.length >= 2);
    const satz = Lesen.alle("b", doc).find((b) => /Kursen angekauft/.test(Lesen.text(b)));
    // Mit dem einleitenden Satz ist es die Tabelle dahinter, sonst nur eine, in der jede Zeile ein Preis ist
    const tabelle = Lesen.listen(doc).find((t) => {
      const z = zeilen(t);
      if (!z.some((x) => preis(x.zellen[1]) !== null)) { return false; }
      return satz ? !!(satz.compareDocumentPosition(t) & 4) : z.every((x) => preis(x.zellen[1]) !== null);
    });
    if (!tabelle) { return satz ? { preise: null, tabelle: null, fehlt: ["preise"] } : null; }
    const a = { preise: [], tabelle, fehlt: [] };
    for (const z of zeilen(tabelle)) {
      const art = Lesen.text(z.zellen[0]), cent = preis(z.zellen[1]);
      if (art && cent !== null) { a.preise.push({ art, cent, el: z.el }); } else { a.fehlt.push("preis " + (art || "ohne Art")); }
    }
    return a;
  };
})();
