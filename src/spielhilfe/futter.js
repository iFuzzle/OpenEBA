// Reiter "Futter": Futtersorten, Futtersuche und Relikte früherer Events.
const HilfeFutter = (() => {
  const { el, zahl, euro, tag } = Hilfe;
  const stand = { art: "", shop: "alle", zucht: false, sort: null, auf: true };
  const FARBE = { "Protein": "#d96a8a", "Zuckerhaltig": "#E8963C", "Körner": "#d9c34a", "Blätter": "#3CAC56" };
  const kurz = (art) => (art === "Zuckerhaltig" ? "Zucker" : art);
  const fest = (n, stellen) => n.toFixed(stellen).replace(".", ",");

  function zeige(ziel) {
    Dom.stil("myr-hilfe-futter", `.myr-punkt{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}.myr-futterart{white-space:nowrap}.myr-jegramm small{display:block}.myr-seite .myr-futterliste table.myr-tabelle :is(th,td){padding-left:4px;padding-right:4px}.myr-futterliste .myr-sortierer{letter-spacing:-.2px}.myr-seite .myr-zersetzung{display:inline-block;width:28px;margin:0 5px 0 0;vertical-align:middle}`);
    const forschung = Hilfe.forschungsstand(), stufe = (forschung && forschung.stufe("futt")) || 0;
    const alle = Futter.alle().map((f) => ({ ...f, eigen: Futter.rate(f.zersetzung, stufe), jeGramm: f.preis != null && f.gramm ? f.preis / f.gramm : null }));
    const groesste = Math.max(...alle.map((f) => f.zersetzung));
    const zeilen = alle.filter((f) => (!stand.art || f.art === stand.art) && (stand.shop === "alle" || (stand.shop === "shop") === (f.preis != null)) && (!stand.zucht || f.zuechtbar));
    const farbig = (f, klasse, stil = "") => Dom.bau("span", { class: klasse, style: stil + "background:" + (FARBE[f.art] || "#888") });
    ziel.append(
      Hilfe.filter(el("span", "", "Futterart"), Hilfe.auswahl(stand, "art", [["", "alle Arten"], ["Zuckerhaltig", "Zucker"], ["Protein", "Protein"], ["Körner", "Körner"], ["Blätter", "Blätter"]])),
      Hilfe.filter(Hilfe.auswahl(stand, "shop", [["alle", "alle"], ["shop", "im Shop"], ["ohne", "nicht im Shop"]]),
        Ui.tip(Hilfe.umschalter(stand, "zucht", "züchtbar"), "Futtertiere, die man mit der Forschung Futtertierzucht selbst züchten kann")),
      Hilfe.absatz("Die Zersetzungsrate je Tick bestimmt, wie schnell Futter verdirbt." + (stufe ? " Sie ist mit deiner Forschung _Futtertiere_ Stufe " + stufe + " gerechnet, der Grundwert steht im Tooltip." : "") + " Spalte anklicken = sortieren, nochmal klicken = umkehren."),
      el("div", "myr-futterliste", Hilfe.tabelle({ stand, zeilen, spalten: [
        { id: "name", titel: "Futter", auf: true, wert: (f) => f.name, zeige: (f) => [f.name + " ", f.preis != null && tag("Shop", "shop"), " ", f.zuechtbar && tag("züchtbar")] },
        { id: "art", titel: "Art", auf: true, wert: (f) => f.art, zeige: (f) => ({ inhalt: [farbig(f, "myr-punkt"), kurz(f.art)], klasse: "myr-futterart" }) },
        { id: "zersetzung", titel: "Zersetzung", tip: "Zersetzungsrate je Tick; kleiner = hält länger", auf: true, zahl: true, wert: (f) => f.zersetzung, zeige: (f) => ({
          inhalt: [el("span", "myr-balken myr-zersetzung", farbig(f, "", "width:" + Math.round(100 * f.eigen / groesste) + "%;")), zahl(f.eigen, 2) + "\u00a0%"],
          tip: stufe ? "Grundwert " + zahl(f.zersetzung, 2) + " %" : null }) },
        { id: "vermehrung", titel: "Vermehrung", zahl: true, wert: (f) => f.vermehrung, zeige: (f) => zahl(f.vermehrung, 2) },
        { id: "gramm", titel: "Packung", tip: "Packungsgröße im Shop in Gramm", zahl: true, wert: (f) => f.gramm, zeige: (f) => (f.preis != null ? f.gramm + "\u00a0g" : "–") },
        { id: "preis", titel: "Preis", tip: "Shop-Preis je Packung", auf: true, zahl: true, wert: (f) => f.preis, zeige: (f) => euro(f.preis) },
        { id: "jeGramm", titel: "Preis pro g", tip: "Shop-Preis / Gramm (in Klammern je kg)", auf: true, zahl: true, wert: (f) => f.jeGramm,
          zeige: (f) => (f.jeGramm == null ? "–" : { inhalt: [fest(f.jeGramm, 4) + "\u00a0€ ", el("small", "", "(" + fest(f.jeGramm * 1000, 2) + "\u00a0€/kg)")], klasse: "myr-jegramm" }) },
        { id: "frei", titel: "Freischaltung", auf: true, wert: (f) => f.freiStufe, zeige: (f) => f.frei || "–" }
      ] })),
      el("p", "myr-klein", zeilen.length + " von " + alle.length + " Futtersorten"),
      Hilfe.titel("Futtersuche (Draußen → Futter suchen)"),
      Hilfe.karten(Suchorte.futter().map((s) => Hilfe.bildkarte("/img/tasks/" + s.bild, s.name, el("b", "", s.name), el("div", "myr-klein", s.text),
        el("div", "myr-klein", el("b", "", "Freischaltung: "), s.frei), s.besser && el("div", "myr-klein", el("b", "", "Verbesserung: "), s.besser)))),
      Hilfe.titel("Relikte und frühere Events"),
      Hilfe.karten(Hilfe.bildkarte(["/img/items/food_osterei.jpg", "/img/awards/osterei.png"], "Osterei", el("b", "", "Osterei"), " ", tag("Relikt"), el("div", "myr-klein", "Futterart Protein. Waren während der Oster-Events 2009, 2010, 2011, 2012 und 2013 sammelbar und sind nicht mehr im Spiel erhältlich (außer über Verkauf). "
        + "Zersetzungsrate: die geringste aller Protein-Futter, genauer Wert unbekannt."))),
      Hilfe.liste(["Oster-Events 2009–2013 (Ostereiersuche, Osterei als Futter)", "Weihnachtsaktion mit Job als Weihnachtsmann (Jahr und Details unbekannt; siehe Reiter Jobs)"]),
      Hilfe.absatz("Ob die Events wiederkommen, ist offen.")
    );
  }
  return { zeige };
})();
