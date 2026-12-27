// Einzelansicht einer Kolonie (ameisenzimmer.php?cat=9&id=…), auch als Antwort auf das Füttern: dann steht
// weder cat noch id in der Adresse, die Nummer kommt deshalb immer aus dem Inhalt.
const LeseKolonie = (() => {
  // Gramm schreibt das Spiel hier mit Punkt und zwei Stellen ("300.42"), anders als überall sonst
  const gramm = (s) => (/^\d+[.,]\d{1,2}$/.test(s) ? parseFloat(s.replace(",", ".")) : Lesen.zahl(s));

  const futter = (kasten) => {
    if (!kasten) { return null; }
    const tabelle = Lesen.listen(kasten).find((t) => Lesen.mitKopf(t).spalte(/^Gramm/) >= 0);
    if (!tabelle) { return /kein Futter/i.test(Lesen.text(kasten)) ? [] : null; }
    const t = Lesen.mitKopf(tabelle);
    const spName = t.spalte(/^Futter/), spGramm = t.spalte(/^Gramm/), spZustand = t.spalte(/^Zustand/);
    return t.zeilen.filter((z) => Lesen.text(z.zellen[spName])).map((z) => {
      const f = { name: Lesen.text(z.zellen[spName]), gramm: gramm(Lesen.text(z.zellen[spGramm])),
        zustand: Lesen.zahl(Lesen.text(z.zellen[spZustand])), posten: null, el: z.el, fehlt: [] };
      // Nummer des einzelnen Postens. "foodid" im Formular zum Füttern ist dagegen die Sorte.
      const weg = Lesen.eins("a[href*='action=deletefood']", z.el);
      const nr = Lesen.parameter(Lesen.verweis(weg), "foodid");
      f.posten = /^\d+$/.test(nr || "") ? nr : null;
      for (const feld of ["gramm", "zustand", "posten"]) { if (f[feld] === null) { f.fehlt.push(feld); } }
      return f;
    });
  };

  // Lasius_niger9.jpg, Acromyrmex_spec5.jpg, Pheidole_pallidula_shop.jpg. Manche Arten wechseln das Bild je
  // Entwicklungsstufe, darum nur Ersatz für die Überschrift.
  const bildArt = (kasten) => {
    const bild = kasten && Lesen.eins("img[src*='/ants/']", kasten);
    if (!bild) { return null; }
    const name = bild.getAttribute("src").split("?")[0].split("/").pop().replace(/\.\w+$/, "")
      .replace(/_shop$/i, "").replace(/\d+$/, "").replace(/_/g, " ").trim();
    return name || null;
  };

  return (doc) => {
    if (!doc) { return null; }
    const stats = Lesen.eins("[data-formi='stats']", doc), futterEl = Lesen.eins("[data-formi='food']", doc);
    const kopf = Lesen.titel(doc, /^Formicarium\s+(?!wechseln|einrichten)\S/);
    if (!stats && !futterEl) { return null; }
    const k = Lesen.kolonie(stats || futterEl);
    k.el = stats;
    k.futterEl = futterEl;
    k.art = kopf ? Lesen.text(kopf).replace(/^Formicarium\s+/, "") : null;
    if (!k.art) { k.fehlt.push("art"); }
    k.bildArt = bildArt(stats);
    if (!k.id) {
      const feld = futterEl && Lesen.eins("input[name='id']", futterEl);
      const lager = Lesen.eins("a[href*='loc=backtolager']", doc);
      const id = feld ? feld.getAttribute("value") : Lesen.parameter(Lesen.verweis(lager), "id");
      k.id = /^\d+$/.test(id || "") ? id : null;
      if (!k.id) { k.fehlt.push("id"); }
    }
    Lesen.setzeProzent(k, "belegungNest", Lesen.eins("span[id='spacenest']", doc), doc);
    Lesen.setzeProzent(k, "belegungFormi", Lesen.eins("span[id='spaceformi']", doc), doc);

    // "Ausbruchschutz: PTFE" mit Balken. Kasten da, aber kein Balken: kein Schutz aufgetragen.
    const balken = Lesen.eins("span[id='escape']", doc);
    const name = Lesen.alle("b", doc).map((b) => Lesen.text(b)).find((s) => /^Ausbruchschutz\b/.test(s));
    k.schutz = null;
    k.schutzArt = null;
    if (balken) {
      k.schutzArt = (name || "").replace(/^Ausbruchschutz:?\s*/, "") || null;
      if (!k.schutzArt) { k.fehlt.push("schutzArt"); }
      Lesen.setzeProzent(k, "schutz", balken, doc);
    } else if (name || Lesen.eins("input[name='action'][value='newescapeprotection']", doc)) {
      k.schutzArt = "keiner";
    } else { k.fehlt.push("schutzArt", "schutz"); }

    k.futter = futter(futterEl);
    if (k.futter === null) { k.fehlt.push("futter"); }
    return k;
  };
})();
