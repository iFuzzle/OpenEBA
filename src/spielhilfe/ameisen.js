// Reiter "Ameisen": Steckbriefe aller Arten mit Filter, Sortierung und Rechner für mehrere Königinnen.
const HilfeAmeisen = (() => {
  const { el, zahl, tag } = Hilfe;
  const stand = { gruppe: 0, shop: false, poly: false, versteckt: false, suche: "", sort: "name", auf: null, offen: new Map() }; // offen: Art → Königinnen im Rechner
  const SORTIERUNG = [
    // Schlüssel, Text, Wert, zuerst aufsteigend
    ["name", "Name", null, true],
    ["punkte", "Maximalpunkte", (a) => a.punkte],
    ["groesse", "Koloniegröße", (a) => a.arbeiterinnen],
    ["je", "Punkte je Arbeiterin", (a) => a.punkte / a.arbeiterinnen],
    ["asw", "ASW-Punkte", (a) => Arten.asw(a.punkte)],
    ["platz", "Platzbedarf je Arbeiterin", (a) => a.nest / a.arbeiterinnen, true]
  ];
  const sortierung = () => SORTIERUNG.find((s) => s[0] === stand.sort);
  const aufsteigend = () => stand.auf ?? !!sortierung()[3];

  const preis = (v) => {
    if (!v || (v.von == null && v.bis == null)) return v ? Hilfe.UNBEKANNT : "–";
    if (v.von === v.bis) return "ca. " + Hilfe.euro(v.von);
    return (v.von == null ? Hilfe.UNBEKANNT : zahl(v.von, 2)) + " – " + Hilfe.euro(v.bis);
  };

  function rechner(a) {
    const aus = el("span", ""), feld = Dom.bau("input", { type: "number", min: 1, max: 99, class: "myr-eingabe myr-koeniginnen", "aria-label": "Königinnen" });
    feld.value = stand.offen.get(a.name);
    const rechne = () => {
      const q = parseInt(feld.value, 10) || 1, m = Arten.max(a.name, q, Hilfe.speed());
      stand.offen.set(a.name, q);
      aus.replaceChildren(...(m.punkte == null ? ["Zuwachs unbekannt"] : ["→ ", el("b", "", zahl(m.arbeiterinnen)), " Arbeiterinnen, ", el("b", "", zahl(m.punkte)), " Punkte, Nest min. "
        + zahl(m.arbeiterinnen * a.nest / a.arbeiterinnen) + ", Formicarium min. " + zahl(m.arbeiterinnen * a.formi / a.arbeiterinnen)]));
    };
    feld.addEventListener("input", rechne);
    rechne();
    return el("div", "myr-rechner", el("label", "", "Königinnen: ", feld), " ", aus);
  }

  function details(a, g) {
    const teil = Hilfe.speed() ? 5 : 1, z = a.zuwachs[Hilfe.speed() ? "s" : "n"], [ei, larve, puppe] = a.dauer, frei = Forschung.fuerArt(a.name), hinweis = g && Hilfe.abweichung(g);
    const je = (n) => [zahl(n, 2) + " ", el("small", "", "(" + zahl(n / a.arbeiterinnen, 4) + " je Arbeiterin)")];
    return [Hilfe.werte([
      ["Polygyn", !a.polygyn ? "nein" : z == null ? "ja, Zuwachs unbekannt" : "ja, " + zahl(z) + " Arbeiterinnen je weitere Königin"],
      ["Punkte / Arbeiterin", zahl(a.punkte / a.arbeiterinnen, 3)],
      ["Fundorte", a.fundorte.join(", ") || "–"],
      ["Platzbedarf Nest", je(a.nest)],
      ["Platzbedarf Formicarium", je(a.formi)],
      a.brutTabelle != null && ["Brut (nur im Nest)", zahl(a.brutTabelle, 3) + " Platz je Arbeiterin"],
      hinweis && ["Hinweis zu Nest und Formi", hinweis],
      ["Futter", a.futter],
      a.name === "Marsameise" && ["Hinweis", "Eine reine Spiel-Art, inspiriert von ", el("i", "", "Martialis heureka"), " (2008 beschriebene augenlose Ameise; „wie vom Mars“)."],
      ["Entwicklung", ei == null ? "–" : ["Ei " + zahl(ei / teil, 1) + " h · Larve " + zahl(larve / teil, 1) + " h · Puppe " + zahl(puppe / teil, 1) + " h ", el("small", "", "(Σ " + zahl((ei + larve + puppe) / teil, 1) + " h)")]],
      ["Shop-Preis", Hilfe.euro(a.preis)],
      ["Freischaltung", frei ? Forschung.zweig(frei.zweig).name + ", Stufe " + frei.stufe : "–"]
    ]), a.polygyn && rechner(a), galerie(a)];
  }
  function galerie(a) {
    const bilder = Arten.bilder(a.name).map((b) => {
      const text = b.stufe === "Shop" ? "Shop" : "Stufe " + b.stufe, i = Dom.bau("img", { src: b.pfad, alt: text, loading: "lazy" });
      i.addEventListener("error", () => Dom.weg(i));
      return Ui.tip(i, text);
    });
    return bilder.length ? el("div", "myr-galerie", el("b", "", "Bilder je Wachstumsstufe"), el("div", "", bilder)) : null;
  }

  function karte(a, meiste) {
    const offen = stand.offen.has(a.name), g = Behausung.noetig(a.name, 1, Hilfe.speed()), k = el("div", "myr-karte myr-art"), bilder = Arten.bilder(a.name);
    const balken = el("div", "myr-balken", Dom.bau("span", { style: "width:" + Math.max(3, Math.round(100 * Math.sqrt(a.punkte / meiste))) + "%" }));
    const kopf = el("div", "myr-hilfe-kopf", Hilfe.bild(bilder.length ? bilder[bilder.length - 1].pfad : "", a.name), el("div", "", el("b", "", el("i", "", a.name)),
      el("div", "", tag(Arten.GRUPPEN[a.gruppe], "g" + a.gruppe), tag(a.polygyn ? "poly" : "mono", a.polygyn ? "poly" : "mono"), a.verkauf && tag("im Shop", "shop"), a.versteckt && tag("versteckt", "versteckt")),
      Ui.tip(balken, "Anteil an der höchsten Maximalpunktzahl (Wurzelskala)")));
    const mehr = Dom.bau("button", { type: "button", class: "myr-mehr", "aria-expanded": String(offen) }, offen ? "▲ weniger" : "▼ Details");
    const platz = g && Ui.tip(el("b", "", Hilfe.plaetze(g.regal) + (g.becken ? " (Nestbecken: 0)" : "")), Hilfe.behausungTip(g));
    k.dataset.myrName = a.name;
    k.append(kopf, Hilfe.werte([
      ["Max. Punkte", el("b", "", zahl(a.punkte))],
      ["Max. Kolonie", zahl(a.arbeiterinnen) + " Arbeiterinnen"],
      ["ASW-Punkte", zahl(Arten.asw(a.punkte))],
      ["Verkaufspreis", preis(a.verkauf)],
      ["Max. Nest", g.tabelle.nest, g.haselnuss && [" ", Hilfe.bild("/img/items/item_haselnuss.jpg", "Haselnuss", "myr-mini")]],
      ["Max. Formi", g.tabelle.formi],
      ["Platzbedarf", platz]
    ]), mehr, ...(offen ? details(a, g).filter(Boolean) : []));
    mehr.addEventListener("click", () => {
      if (offen) stand.offen.delete(a.name); else stand.offen.set(a.name, 2);
      const frisch = karte(a, meiste);
      k.replaceWith(frisch);
      frisch.querySelector(".myr-mehr").focus({ preventScroll: true });
    });
    // Auch der Kopf klappt auf; für die Tastatur gibt es den Knopf. Der Balken hat einen eigenen Tooltip.
    kopf.addEventListener("click", (ev) => { if (!balken.contains(ev.target)) mehr.click(); });
    return k;
  }

  function fuelle(ziel) {
    const q = stand.suche.trim().toLowerCase(), alle = Arten.alle(), [, , wert] = sortierung(), r = aufsteigend() ? 1 : -1;
    const meiste = Math.max(...alle.map((a) => a.punkte)), name = (a, b) => (a.name < b.name ? -1 : 1);
    const arten = alle.filter((a) => (!stand.gruppe || a.gruppe === stand.gruppe) && (!stand.shop || a.verkauf) && (!stand.poly || a.polygyn) && (!stand.versteckt || a.versteckt)
      && (!q || (a.name + " " + a.fundorte.join(", ")).toLowerCase().includes(q)))
      .sort((a, b) => (wert ? r * (wert(a) - wert(b)) || name(a, b) : r * name(a, b)));
    ziel.replaceChildren(arten.length ? Hilfe.karten(arten.map((a) => karte(a, meiste))) : el("p", "", "Keine Art entspricht dem Filter."),
      el("p", "myr-klein", arten.length + " von " + alle.length + " Arten"));
  }

  function zeige(ziel) {
    Dom.stil("myr-hilfe-ameisen", `
.myr-steckbriefe .myr-karten{align-items:start}.myr-art .myr-hilfe-kopf{cursor:pointer}.myr-mini{height:30px;vertical-align:middle;border-radius:3px}
.myr-seite button.myr-mehr{appearance:none;display:block;width:100%;background:none;border:0;padding:6px 0 2px;margin:0;color:var(--m-link);font:inherit;font-size:12px;cursor:pointer}
.myr-seite button.myr-mehr:hover{color:#fff}
.myr-rechner{margin-top:7px;padding:6px 8px;background:var(--m-tief);border-radius:4px}.myr-seite input.myr-koeniginnen{width:64px}
.myr-galerie{margin-top:8px}.myr-galerie>div{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.myr-galerie img{height:60px;border-radius:3px;border:1px solid var(--m-linie)}
.myr-suchfeld{width:170px}
@media (max-width: 959px){.myr-seite button.myr-mehr{min-height:40px}}`);
    const liste = el("div", "myr-steckbriefe"), suche = Dom.bau("input", { type: "search", class: "myr-eingabe myr-suchfeld", placeholder: "Art oder Fundort", "aria-label": "Art oder Fundort" });
    suche.value = stand.suche;
    suche.addEventListener("input", () => { stand.suche = suche.value; fuelle(liste); });
    const wahl = Dom.bau("select", { class: "myr-eingabe", "aria-label": "Sortierung" }, ...SORTIERUNG.map(([w, t]) => Dom.bau("option", { value: w }, t)));
    wahl.value = stand.sort;
    wahl.addEventListener("change", () => { stand.sort = wahl.value; stand.auf = null; Rahmen.neu(); });
    ziel.append(
      Hilfe.filter(Hilfe.auswahl(stand, "gruppe", [[0, "Alle"], [1, Arten.GRUPPEN[1]], [2, Arten.GRUPPEN[2]], [3, Arten.GRUPPEN[3]]]),
        Hilfe.umschalter(stand, "shop", "im Shop"), Hilfe.umschalter(stand, "poly", "polygyn"), Hilfe.umschalter(stand, "versteckt", "versteckt")),
      Hilfe.filter(suche, el("span", "", "Sortierung"), wahl, Ui.tip(Hilfe.chip(aufsteigend() ? "▲ aufsteigend" : "▼ absteigend", false, () => { stand.auf = !aufsteigend(); Hilfe.neu(stand.auf ? "▲ aufsteigend" : "▼ absteigend"); }), "Sortierrichtung umkehren")),
      Hilfe.absatz(Hilfe.POLYGYNIE), liste);
    fuelle(liste);
  }
  return { zeige };
})();
