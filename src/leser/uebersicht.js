// "Deine Formicarien": alle aufgestellten Kolonien.
const LeseUebersicht = (() => (doc) => {
  if (!doc || !Lesen.titel(doc, /^Deine Formicarien/)) { return null; }
  // Die letzte Kachel "neues Formicarium einrichten" hat weder Hunger noch Arbeiterinnen
  return Lesen.alle("div[id='shopitem']", doc)
    .filter((k) => Lesen.eins("span[id^='sugarhunger']", k) || Lesen.suche(Lesen.paare(k), /^(Arbeiterinnen|Larven)$/))
    .map((kasten) => {
      const k = Lesen.kolonie(kasten);
      const art = Lesen.suche(Lesen.paare(kasten), /^Art$/);
      if (art) { k.zellen.art = art.zelle; k.art = Lesen.text(art.zelle) || null; }
      if (!k.art) { k.fehlt.push("art"); }
      if (!k.id) {
        const a = Lesen.eins("a[href*='cat=9']", kasten);
        k.id = a && /^\d+$/.test(Lesen.parameter(Lesen.verweis(a), "id") || "") ? Lesen.parameter(Lesen.verweis(a), "id") : null;
        if (!k.id) { k.fehlt.push("id"); }
      }
      const rot = Lesen.eins("font[color='red']", kasten);
      k.warnung = Lesen.text(rot) || null;
      return k;
    });
})();
