// Reiter "Abzeichen"
const HilfeAbzeichen = (() => {
  const { el } = Hilfe;
  function zeige(ziel) {
    Dom.stil("myr-hilfe-abzeichen", `.myr-abzeichen{list-style:none;margin:0;padding:0}.myr-abzeichen li{margin:4px 0}.myr-seite .myr-abzeichenbild{width:16px;height:16px;margin-right:3px;vertical-align:middle;border:0;border-radius:0;background:none;font-size:11px}`);
    ziel.append(Hilfe.absatz("Abzeichen und Symbole im Spielerprofil."), Hilfe.karten(Abzeichen.alle().map((g) => Ui.karte(g.titel,
      g.vorher ? el("p", "myr-klein", g.vorher) : "",
      el("ul", "myr-abzeichen", g.abzeichen.map((a) => el("li", "", a.bilder.map((b) => Hilfe.bild(b, a.name, "myr-hilfe-bild myr-abzeichenbild")), " ", el("b", "", a.name), a.text && el("span", "myr-klein", " " + a.text)))),
      g.nachher ? el("p", "myr-klein", g.nachher) : ""))));
  }
  return { zeige };
})();
