// Ameisenshop (Ankaufspreise) und Kleinanzeigen.
(() => {
  // Merker an Elementen des Spiels sind data-Attribute: Eine Klasse myr-… würde sie für die Leser zu eigenen Elementen machen.
  const stil = () => {
    Stil.laden();
    Dom.stil("myr-markt", `
#main tr[data-myr-weg]{display:none!important}
#main tr[data-myr-linie]>td{border-top:1px solid var(--m-akzent);padding-top:2px}
.myr-mehr{white-space:nowrap}
#main .myr-mehr button{appearance:none;display:inline;width:auto;min-width:0;min-height:0;margin:0;padding:0;border:0;background:none;box-shadow:none;color:var(--m-link);font:inherit;text-decoration:underline;cursor:pointer;position:relative}
#main .myr-mehr button::before{content:"";position:absolute;inset:-10px -4px}
#main .myr-mehr button:focus-visible,.myr-kurse:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
tr[data-myr-kurs="hoch"]>td{color:var(--m-merk)}
tr[data-myr-kurs="sehrhoch"]>td{color:var(--m-schlecht)}
tr[data-myr-kurs="hoechst"]>td{color:#fff;background:#8b0000;font-weight:bold}
.myr-kurse table{border-collapse:collapse;background:var(--m-grund);color:#fff}
.myr-kurse td{padding:3px 4px;text-align:left}
.myr-kurse td+td{text-align:right;white-space:nowrap}
.myr-kurse caption{caption-side:bottom;padding:3px 4px;text-align:left;color:var(--m-leise);background:var(--m-grund)}
.myr-block .myr-kurse table{width:100%;background:none}
.myr-block .myr-kurse caption{background:none}
#menu .myr-kurse{position:absolute;z-index:100;margin-top:1px;border:1px solid var(--m-akzent);font:13px/1.3 Verdana,Arial,sans-serif;white-space:nowrap;cursor:zoom-in;transform:scale(.15);transform-origin:left top}
#menu .myr-kurse:hover,#menu .myr-kurse:focus{transform:none;cursor:default}
#menu a[data-myr-kurse]{width:122px;text-align:right}
#main .myr-minmax{padding-left:12px;vertical-align:top;line-height:1.5;text-align:left;font-size:.85em;white-space:nowrap;color:var(--m-leise)}
#main .myr-minmax-kopf th{font-size:.85em;font-weight:normal;text-align:left;color:var(--m-leise)}
#main .myr-minmax-kopf th+th{text-align:right}
#main .myr-minmax-kopf th+th+th{padding-left:12px;text-align:left}
#main .myr-minmax [data-myr-tipp]{text-decoration:underline dotted;text-underline-offset:3px}
@media (max-width:959px){#main .myr-minmax,#main .myr-minmax-kopf th+th+th{padding-left:6px;white-space:normal}}
`);
  };

  // ==================== Ameisenshop ====================

  // Anteil am Höchstpreis, in ganzen Cent gerechnet: 6,34 € bei der Grenze 6,34 € muss genau 100 % sein
  const faerbe = (zeile, art, cent) => {
    const a = Arten.finde(art), grenze = a && a.verkauf ? Math.round(a.verkauf.ankauf * 100) : 0, anteil = grenze ? cent * 100 / grenze : 0;
    const stufe = anteil >= 100 ? "hoechst" : anteil >= 98 ? "sehrhoch" : anteil >= 95 ? "hoch" : "";
    if (!stufe) {
      if (zeile.hasAttribute("data-myr-kurs")) { zeile.removeAttribute("data-myr-kurs"); zeile.removeAttribute("title"); }
      return;
    }
    zeile.setAttribute("data-myr-kurs", stufe);
    zeile.title = Format.dez(anteil, 1).replace(",0", "") + " % des Höchstpreises";
  };

  // Letzter bekannter Stand für die Anzeige auf jeder Seite: {tick, preise: [[Art, Cent], …]}. Nur auf diesem Gerät, je Server.
  const MERKER = "myr:geraet:ankauf_" + Seite.server;
  const gemerkt = () => {
    try { const g = JSON.parse(Manager.lies(MERKER, "")); return g && Number.isInteger(g.tick) && Array.isArray(g.preise) ? g : null; } catch { return null; }
  };

  let gezeigt = { was: "", el: null };
  const zeigeKurse = () => {
    const stand = gemerkt();
    if (!stand) return;
    // Am Handy ist das Hauptmenü ein Raster aus Knöpfen ohne Platz daneben, dort stehen die Preise im Myrmidon-Block
    const handy = Stil.handy(), alt = stand.tick !== Zeit.tick().nr, was = JSON.stringify([handy, alt, stand]);
    if (gezeigt.was === was && gezeigt.el.isConnected) return;
    const zeilen = stand.preise.map(([art, cent], i) => {
      const tr = Dom.bau("tr", { class: i % 2 ? "color1" : "color2" }, Dom.bau("td", null, art), Dom.bau("td", null, Format.euro(cent)));
      if (Option.an("ankauf_farben")) faerbe(tr, art, cent);
      return tr;
    });
    const el = Dom.bau("div", { class: "myr-kurse" }, Dom.bau("table", null, alt ? Dom.bau("caption", null, "Stand: " + Zeit.kurz(stand.tick * 60000)) : null, Dom.bau("tbody", null, zeilen)));
    Dom.alle("#menu .myr-kurse").forEach((e) => e.remove());
    const link = Dom.alle("#menu a").find((a) => /(^|\/)shop\.php$/.test(a.getAttribute("href") || ""));
    if (link) link.toggleAttribute("data-myr-kurse", !handy);
    if (handy) Block.zusatz("ankauf", "Ankaufspreise", el, { rang: 60 });
    else {
      Block.zusatz("ankauf", "", null);
      if (!link) { Meldung.fehler("Ankaufspreise im Menü", new Error("Eintrag Ameisenshop nicht gefunden")); return; }
      el.tabIndex = 0;
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", "Ankaufspreise");
      link.before(el);
    }
    gezeigt = { was, el };
  };

  const merkeKurse = (doc, tick) => {
    const a = LeseAnkauf(doc);
    if (!a || !a.preise || !a.preise.length) throw new Error("Kurstabelle nicht lesbar");
    if (a.fehlt.length) Meldung.fehler("Ankaufspreise lesen", new Error("nicht lesbar: " + a.fehlt.join(", ")));
    Manager.setze(MERKER, JSON.stringify({ tick: tick.nr, preise: a.preise.map((p) => [p.art, p.cent]) }));
    // Ob aufgezeichnet wird, entscheidet allein die Option der Aufzeichnung. Hier, weil es keinen zweiten Abruf dafür gibt.
    if (Option.an("rec_preise")) Reihen.schreibe("preise", { tick: tick.nr, werte: Object.fromEntries(a.preise.map((p) => [p.art, p.cent])) });
  };

  Register.funktion({
    schluessel: "ankauf_menue",
    titel: "Ankaufspreise im Menü", kurz: "neben dem Eintrag Ameisenshop",
    mehr: "Zeigt auf jeder Seite, was der Ameisenshop gerade für Königinnen bezahlt. Am PC steht die Liste verkleinert links neben dem Menüeintrag „Ameisenshop“ und wird groß, sobald du mit der Maus darauf zeigst. "
      + "Am Handy steht sie zum Aufklappen im Myrmidon-Block. Die Preise werden höchstens einmal je Stunde geholt; sind sie älter, steht der Stand dabei.",
    reiter: "markt", gruppe: "Ameisenshop", marken: [["abruf", "1 Abruf je Stunde"]], seiten: "*", alt: "eba_enable_always_show_shop_prices",
    start() {
      stil();
      zeigeKurse();
      window.addEventListener("resize", zeigeKurse);
      const stunde = (nr) => Math.floor(nr / 60);
      // Auch auf dem Speedserver nur stündlich, obwohl dort alle 12 Minuten ein Tick ist
      Abruf.jeTick({
        id: "ankauf", titel: "Ankaufspreise", pfad: "/shop.php?cat=99", offen: Seite.art === "ankauf",
        wenn: (tick) => { const g = gemerkt(); return !g || stunde(g.tick) !== stunde(tick.nr); },
        dann: merkeKurse
      }).then((ergebnis) => { if (ergebnis === "neu") Beobachter.still(zeigeKurse); });
    },
    erneut: zeigeKurse
  });

  Register.funktion({
    schluessel: "ankauf_farben",
    titel: "Preise färben", kurz: "ab 95, 98 und 100 % des Höchstpreises",
    mehr: "Färbt die Ankaufspreise im Menü und auf der Seite „Ankauf“: ab 95 % des Höchstpreises gelb, ab 98 % hellrot, beim Höchstpreis weiß auf dunkelrot.",
    reiter: "markt", gruppe: "Ameisenshop", unter: "ankauf_menue", seiten: ["ankauf"], rang: 55, alt: "eba_enable_highlight_shop_prices",
    // Die Liste im Menü färbt zeigeKurse() selbst
    erneut() {
      stil();
      const a = LeseAnkauf(document);
      if (!a || !a.preise) { Meldung.fehler("Preise färben", new Error("Kurstabelle nicht lesbar")); return; }
      a.preise.forEach((p) => faerbe(p.el, p.art, p.cent));
    }
  });

  Register.funktion({
    schluessel: "ankauf_minmax",
    titel: "Gemessenes Min./Max. im Ankauf", kurz: "eigene Spalte in der Kurstabelle",
    mehr: "Neben jedem Preis auf der Seite „Ankauf“ steht der niedrigste und der höchste Preis, den du selbst gemessen hast, zum Beispiel „1,72 €/2,44 €“, ohne Messung „unbekannt“. Der Tooltip nennt Anzahl und erste Messung. "
      + "Neue Messungen kommen nur dazu, solange die Ankaufspreise aufgezeichnet werden.",
    reiter: "markt", gruppe: "Ameisenshop", hinweis: ["rec_preise"], seiten: ["ankauf"], rang: 60, alt: "eba_enable_shop_price_minmax",
    erneut() {
      const a = LeseAnkauf(document);
      if (!a || !a.preise) { Meldung.fehler("Gemessenes Min./Max. im Ankauf", new Error("Kurstabelle nicht lesbar")); return; }
      if (!a.preise.length || Dom.eins(".myr-minmax", a.tabelle)) return;
      stil();
      const messungen = new Map();
      for (const { tick, werte } of Reihen.lies("preise")) {
        for (const [art, cent] of Object.entries(werte)) {
          if (cent === null) continue;
          const m = messungen.get(art);
          if (!m) messungen.set(art, { von: cent, bis: cent, n: 1, erste: tick });
          else { m.von = Math.min(m.von, cent); m.bis = Math.max(m.bis, cent); m.n++; }
        }
      }
      a.preise.forEach(({ art, el }) => {
        const m = messungen.get(art);
        el.append(Dom.bau("td", { class: "myr-minmax" }, m
          ? Ui.tip(Dom.bau("span", null, Format.euro(m.von) + "/" + Format.euro(m.bis)), m.n + (m.n === 1 ? " Messung" : " Messungen") + ", erste Messung am " + Zeit.text(m.erste * 60000))
          : "unbekannt"));
      });
      a.tabelle.rows[0].before(Dom.bau("tr", { class: "myr-minmax-kopf" }, ["Art", "Preis", "gem. min/max"].map((t) => Dom.bau("th", { scope: "col" }, t))));
    }
  });

  // ==================== Kleinanzeigen: Tabelle ====================

  const SEITEN = ["anzeigen-ameisen", "anzeigen-sonstiges"];

  // Einmal gelesen für alle Funktionen, bis das Spiel die Tabelle austauscht. "fertig" merkt, welche Funktion hier schon war.
  let offen = null;
  const angebote = () => {
    const t = offen && offen.tabelle;
    if (t && t.isConnected && t.rows.length === offen.anzahl && offen.zeilen.every((z) => z.el.isConnected)) return offen;
    const a = LeseAnzeigen(document);
    if (!a) { Meldung.fehler("Kleinanzeigen lesen", new Error("Überschrift nicht gefunden")); return null; }
    const luecken = [...a.fehlt, ...new Set((a.zeilen || []).flatMap((z) => z.fehlt))];
    if (luecken.length) Meldung.fehler("Kleinanzeigen lesen", new Error("nicht lesbar: " + luecken.join(", ")));
    if (!a.tabelle) return null;
    stil();
    // Reste eines früheren Laufs in einer halb ausgetauschten Tabelle
    Dom.alle(".myr-mehr", a.tabelle).forEach((e) => e.remove());
    a.zeilen.forEach((z) => z.el.removeAttribute("data-myr-weg"));
    offen = { ...a, anzahl: a.tabelle.rows.length, fertig: new Set(), linien: false };
    return offen;
  };
  const einmal = (name, fn) => () => {
    const a = angebote();
    if (!a || a.fertig.has(name)) return;
    a.fertig.add(name);
    fn(a);
    if (a.linien) zeichneLinien(a);
  };
  // Reihenfolge wie auf der Seite; andere Funktionen stellen Zeilen um
  const sichtbar = (a) => {
    const je = new Map(a.zeilen.map((z) => [z.el, z]));
    return [...a.tabelle.rows].map((tr) => je.get(tr)).filter((z) => z && !z.el.hasAttribute("data-myr-weg"));
  };
  const zellentext = (z, feld) => Lesen.text(z.zellen[feld]);

  const zeichneLinien = (a) => {
    let vorher = null;
    sichtbar(a).forEach((z) => {
      const name = zellentext(z, "name");
      z.el.toggleAttribute("data-myr-linie", name !== vorher);
      vorher = name;
    });
  };

  // Zeilen, die in allen genannten Zellen gleich sind: Die erste bleibt stehen, die übrigen verschwinden hinter einem Knopf bei ihr
  const fasseZusammen = (a, { grund, felder, knopf, hilfe, setze, beimZeigen }) => {
    const gruppen = new Map();
    for (const z of sichtbar(a)) {
      if (felder.some((f) => !z.zellen[f])) continue;
      const k = JSON.stringify(felder.map((f) => zellentext(z, f)));
      if (gruppen.has(k)) gruppen.get(k).push(z); else gruppen.set(k, [z]);
    }
    for (const [erste, ...rest] of gruppen.values()) {
      if (!rest.length) continue;
      rest.forEach((z) => z.el.setAttribute("data-myr-weg", grund));
      const [vor, text, nach] = knopf(rest.length);
      const zeige = () => {
        marke.remove();
        rest.forEach((z) => z.el.removeAttribute("data-myr-weg"));
        if (beimZeigen) beimZeigen(erste, rest);
        if (a.linien) zeichneLinien(a);
      };
      const marke = Dom.bau("span", { class: "myr-mehr" }, vor, Dom.bau("button", { type: "button", title: hilfe, onclick: () => Beobachter.still(zeige) }, text), nach + " ");
      setze(erste.zellen.verkaeufer, marke);
    }
  };

  Register.funktion({
    schluessel: "anzeigen_filter",
    titel: "Angebote ausblenden", kurz: "nach Ware oder Anbieter",
    mehr: "Blendet in den Kleinanzeigen jede Zeile aus, deren Ware oder Anbieter einen der Suchbegriffe enthält. Groß- und Kleinschreibung zählt. „Lasius“ blendet alle Lasius-Arten aus, aber auch die Angebote eines Spielers, "
      + "in dessen Namen „Lasius“ vorkommt. Für Nachrichten gibt es eine eigene Liste.",
    reiter: "markt", gruppe: "Kleinanzeigen", feld: "Suchbegriffe, einer pro Zeile", seiten: SEITEN, rang: 61, alt: "eba_enable_shop_filter",
    erneut: einmal("filter", (a) => {
      const begriffe = Option.zeilen("anzeigen_filter");
      a.zeilen.forEach((z) => {
        const text = zellentext(z, "name") + ";" + zellentext(z, "verkaeufer");
        if (begriffe.some((b) => text.includes(b))) z.el.setAttribute("data-myr-weg", "filter");
      });
    })
  });

  Register.funktion({
    schluessel: "anzeigen_gleiche",
    titel: "Gleiche Angebote zusammenfassen", kurz: "(3x) vor dem Verkäufer",
    mehr: "Völlig gleiche Angebote eines Verkäufers werden zu einer Zeile. Davor steht, wie viele es sind, zum Beispiel „(3x)“. Ein Klick darauf zeigt sie wieder einzeln.",
    reiter: "markt", gruppe: "Kleinanzeigen", seiten: SEITEN, rang: 64, alt: "eba_enable_shop_sumMultipleShopLines",
    erneut: einmal("gleiche", (a) => fasseZusammen(a, {
      grund: "gleiche", hilfe: "Einzeln zeigen", knopf: (n) => ["(", n + 1 + "x", ")"],
      felder: a.art === "ameisen" ? ["name", "koeniginnen", "arbeiterinnen", "nest", "preis", "verkaeufer"] : ["name", "menge", "preis", "stueckpreis", "verkaeufer"],
      setze: (zelle, marke) => zelle.prepend(marke),
      // Bei anderer Sortierung können fremde Angebote dazwischenstehen
      beimZeigen: (erste, rest) => erste.el.after(...rest.map((z) => z.el))
    }))
  });

  Register.funktion({
    schluessel: "anzeigen_erstes",
    titel: "nur das erste je Verkäufer", kurz: "auch bei anderem Preis, nach Sortierung",
    mehr: "Bietet ein Verkäufer dieselbe Ware in derselben Menge zu verschiedenen Preisen an, bleibt nur das erste Angebot stehen. Davor steht, wie viele weitere es gibt, zum Beispiel „[+4]“. Ein Klick darauf zeigt sie wieder. "
      + "Achtung: Das erste Angebot richtet sich nach der Sortierung und ist nicht unbedingt das billigste.",
    reiter: "markt", gruppe: "Kleinanzeigen", unter: "anzeigen_gleiche", seiten: SEITEN, rang: 65, alt: "eba_enable_shop_filterAdditionalShopLines",
    erneut: einmal("erstes", (a) => fasseZusammen(a, {
      grund: "erstes", hilfe: "Weitere Angebote zeigen", knopf: (n) => ["[", "+" + n, "]"],
      felder: a.art === "ameisen" ? ["name", "koeniginnen", "arbeiterinnen", "nest", "verkaeufer"] : ["name", "menge", "verkaeufer"],
      setze: (zelle, marke) => { const vorn = Dom.eins(":scope > .myr-mehr", zelle); if (vorn) vorn.after(marke); else zelle.prepend(marke); }
    }))
  });

  Register.funktion({
    schluessel: "anzeigen_linien",
    titel: "Trennlinien zwischen Waren", kurz: "",
    mehr: "Eine Linie über der ersten Zeile jeder Ware macht die Tabelle übersichtlicher.",
    reiter: "markt", gruppe: "Kleinanzeigen", seiten: SEITEN, rang: 67, alt: "eba_enable_shop_separator",
    erneut: einmal("linien", (a) => { a.linien = true; })
  });

  // ==================== Kleinanzeigen: selbst verkaufen ====================

  // Jedes Mal frisch: Andere Funktionen bauen die Auswahlliste um
  const formular = () => { const a = LeseAnzeigen(document); return a && a.verkauf; };
  const gewaehlt = (v) => { const o = v.auswahl && v.auswahl.selectedOptions[0], p = o && v.posten.find((x) => x.el === o); return (p && p.name) || null; };
  // Meldet einmal je Formular an und läuft sofort für die vorgewählte Ware. Am Kasten statt an der Liste, die ausgetauscht werden kann.
  const beiAuswahl = (fn, zusatz) => {
    const da = new WeakSet();
    return () => {
      const v = formular();
      if (!v || da.has(v.el)) return;
      da.add(v.el);
      Dom.auf(v.el, "change", "select", () => Beobachter.still(fn));
      if (zusatz) zusatz(v.el);
      fn();
    };
  };

  // Alles andere unter „Sonstiges“ ist Futter, auch Besonderes wie Ostereier
  const ZUBEHOER = /Arena|Formicarium|Anlage|Reagenzglas|Nest|Ausbruchschutz|Zuchtbeh|Kommode/;

  Register.funktion({
    schluessel: "verkauf_kategorie",
    titel: "Auswahlliste nach Kategorie", kurz: "",
    mehr: "Ist in den Kleinanzeigen eine Unterkategorie gewählt, zum Beispiel „exotische“, enthält auch die Auswahlliste zum Verkaufen nur exotische Arten. Ebenso bei Futter und Zubehör. Die Unterkategorie bleibt nach dem Kaufen und Verkaufen erhalten.",
    reiter: "markt", gruppe: "Selbst verkaufen", seiten: SEITEN, rang: 60, alt: "eba_enable_shop_filter_by_category",
    erneut() {
      const nr = Number(new URLSearchParams(location.search).get("subcat")), ameisen = Seite.art === "anzeigen-ameisen";
      if (!(ameisen ? [1, 2, 3] : [1, 2]).includes(nr)) return;
      // Nach dem Absenden nennt die Adresse die Kategorie sonst nicht mehr
      Dom.alle("#main form").forEach((f) => {
        const ziel = new URL(f.getAttribute("action") || "", location.href);
        if (ziel.pathname !== "/internet.php" || ziel.searchParams.get("subcat") === String(nr)) return;
        ziel.searchParams.set("subcat", nr);
        f.setAttribute("action", ziel.pathname + ziel.search);
      });
      const v = formular();
      if (!v) return;
      v.posten.forEach(({ name, el }) => {
        const art = ameisen ? Arten.finde(name) : null;
        // Eine unbekannte Art bleibt stehen, sonst ließe sie sich hier nicht verkaufen
        if (ameisen && !art) { Meldung.fehler("Auswahlliste nach Kategorie", new Error("unbekannte Art: " + name)); return; }
        if ((ameisen ? art.gruppe : ZUBEHOER.test(name) ? 2 : 1) !== nr) el.remove();
      });
    }
  });

  Register.funktion({
    schluessel: "verkauf_oben",
    titel: "Gewählte Ware nach oben", kurz: "",
    mehr: "Wählst du beim Verkaufen eine Ware aus, rücken alle Angebote dieser Ware an den Anfang der Tabelle. So siehst du sofort, was andere verlangen.",
    reiter: "markt", gruppe: "Selbst verkaufen", seiten: SEITEN, rang: 63, alt: "eba_enable_shop_move_selection",
    erneut: beiAuswahl(() => {
      const a = angebote(), v = formular(), ware = v && gewaehlt(v);
      if (!a || !ware || !a.zeilen.length) return;
      const je = new Map(a.zeilen.map((z) => [z.el, z.name])), zeilen = [...a.tabelle.rows].filter((tr) => je.has(tr));
      zeilen[0].before(...zeilen.filter((tr) => je.get(tr) === ware));
      if (a.linien) zeichneLinien(a);
    })
  });

  // Gemerkt wird das Angebot als Ganzes: Menge und Gesamtpreis in Cent. Eine andere Menge rechnet den Preis um. Ameisen haben keine Menge.
  const vorgabe = (ware) => {
    const g = Zustand.lies("verkaufspreis")[ware] || {};
    return g.preis > 0 ? { menge: g.menge > 0 ? g.menge : 1, preis: g.preis } : { menge: 1, preis: 100 };
  };
  // Ohne Tausenderpunkt, das Feld ist zum Absenden
  const preistext = (cent) => (cent / 100).toFixed(2).replace(".", ",");
  const rechnePreis = (v, g) => {
    const menge = v.menge ? Format.leseZahl(v.menge.value) : g.menge;
    if (v.preis && menge > 0) v.preis.value = preistext(g.preis * menge / g.menge);
  };

  Register.funktion({
    schluessel: "verkauf_merken",
    titel: "Preise und Mengen merken", kurz: "für das nächste eigene Angebot",
    mehr: "Beim Verkaufen werden Menge und Preis je Ware gemerkt und beim nächsten Mal wieder eingetragen. Änderst du die Menge, wird der Preis passend umgerechnet. Ohne gemerkten Preis steht dort 1,00 € je Stück.",
    reiter: "markt", gruppe: "Selbst verkaufen", seiten: SEITEN, rang: 66, alt: "eba_enable_shop_remember_prices",
    erneut: beiAuswahl(() => {
      const v = formular(), ware = v && gewaehlt(v);
      if (!ware) return;
      const g = vorgabe(ware);
      if (v.menge) v.menge.value = g.menge;
      rechnePreis(v, g);
    }, (el) => {
      Dom.auf(el, "input", "input[name='amount']", () => { const v = formular(), ware = v && gewaehlt(v); if (ware) rechnePreis(v, vorgabe(ware)); });
      Dom.auf(el, "submit", "form", () => {
        const v = formular(), ware = v && gewaehlt(v), preis = v && v.preis ? Format.leseEuro(v.preis.value) : null, menge = v && v.menge ? Format.leseZahl(v.menge.value) : null;
        // Vertippt: Das Spiel weist es selbst zurück
        if (ware && preis > 0 && (!v.menge || menge > 0)) Zustand.setze("verkaufspreis", ware, { menge, preis });
      });
    })
  });

  Register.funktion({
    schluessel: "anzeigen_form_oben",
    titel: "Kleinanzeigen", kurz: "Verkaufsformular über die Tabelle",
    mehr: "In den Kleinanzeigen steht das Formular zum Verkaufen über der Tabelle mit den Angeboten statt darunter.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: SEITEN, rang: 62, alt: "eba_enable_shop_move_form",
    erneut: einmal("form", (a) => {
      if (!a.verkauf) return;
      a.tabelle.before(a.verkauf.el);
      a.verkauf.el.style.marginBottom = "7px";
    })
  });
})();
