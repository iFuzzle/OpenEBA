// Profilseite eines Spielers. Der Freitext darf alles Mögliche enthalten und wird nicht ausgewertet.
const LeseProfil = (() => {
  const EINZELN = [["punkte", /^Punkte$/], ["rang", /^aktueller Rang$/], ["besterRang", /^bester Rang$/],
    ["ameisenpunkte", /^Ameisenpunkte$/], ["forschungspunkte", /^Forschungspunkte$/]];
  const ZAEHLER = [["ameisen", /^Ameisen gefangen/], ["futtertiere", /^Futtertiere/], ["samen", /^Samen/], ["blaetter", /^Blätter/],
    ["pizzen", /^Pizzen/], ["toiletten", /^Toiletten/], ["regale", /^Regale/], ["sortiert", /^Ameisen sortiert/],
    ["studenten", /^Studenten/], ["plakate", /^Plakate/]];
  const GELD = [["erarbeitet", /^Geld erarbeitet/], ["anzeigenVerkauft", /Kleinanzeigen verkauft/], ["anzeigenGekauft", /Kleinanzeigen gekauft/],
    ["shopVerkauft", /Ameisenshop verkauft/], ["shopGekauft", /Ameisenshop gekauft/]];
  const STUNDEN = [["ameisen", ZAEHLER[0][1]], ["futtertiere", ZAEHLER[1][1]], ["samen", ZAEHLER[2][1]], ["blaetter", ZAEHLER[3][1]], ["arbeit", GELD[0][1]]];

  return (doc) => {
    if (!doc) { return null; }
    const seit = Lesen.alle("td", doc).find((z) => Lesen.text(z) === "registriert seit:");
    if (!seit) { return null; }
    const p = { id: null, name: Lesen.text(Lesen.eins("h2", doc)) || null, eigen: false, punkte: null, rang: null, besterRang: null,
      ameisenpunkte: null, forschungspunkte: null, zaehler: {}, stunden: {}, geld: {}, abzeichen: [], ausgewachsen: [], kolonien: [], fehlt: [] };
    p.id = Lesen.parameter(Lesen.verweis(Lesen.eins("a[href*='action=sendmessage'][href*='id=']", doc)), "id");
    const status = LeseStatus(doc);
    p.eigen = !!(status && p.id && status.id === p.id);
    for (const f of ["id", "name"]) { if (!p[f]) { p.fehlt.push(f); } }

    const anker = Lesen.alle("td", doc).find((z) => Lesen.text(z) === "Forschungspunkte:");
    const map = anker ? Lesen.paare(anker.closest("table")) : new Map();
    const wert = (muster) => { const x = Lesen.suche(map, muster); return x ? Lesen.text(x.zelle) : null; };
    // Punkte und Geld hat jeder; bei den Zählern ist offen, ob das Spiel eine Zeile mit 0 überhaupt zeigt.
    // Eine fehlende Zeile gilt dort darum nicht als Lesefehler, eine unlesbare schon.
    const lies = (ziel, liste, wandle, pflicht, vor) => {
      for (const [feld, muster] of liste) {
        const s = wert(muster);
        ziel[feld] = s === null ? null : wandle(s);
        if (ziel[feld] === null && (pflicht || s !== null)) { p.fehlt.push(vor + feld); }
      }
    };
    lies(p, EINZELN, Lesen.zahl, true, "");
    lies(p.zaehler, ZAEHLER, Lesen.zahl, false, "zaehler.");
    lies(p.geld, GELD, Lesen.cent, true, "geld.");
    for (const [feld, muster] of STUNDEN) {
      const m = /\((\d[\d.]*) h\)/.exec(wert(muster) || "");
      p.stunden[feld] = m ? Lesen.zahl(m[1]) : null;
    }

    for (const bild of Lesen.alle("img[src*='img/awards/']", doc)) {
      const tr = bild.closest("tr"), s = tr ? Lesen.text(tr) : "";
      if (!s) { continue; }
      p.abzeichen.push(s);
      const m = /^ausgewachsene (.+) Kolonie$/.exec(s);
      if (m) { p.ausgewachsen.push(m[1]); }
    }
    let drin = false;
    for (const el of Lesen.alle("h3, div[id='shopitem']", doc)) {
      if (el.nodeName === "H3") { drin = /^Formicarien von\b/.test(Lesen.text(el)); continue; }
      if (!drin) { continue; }
      const art = Lesen.text(Lesen.eins("b", el)), s = Lesen.text(el);
      if (!art) { continue; }
      const m = /^ in (.+?) und (.+?) (\d[\d.]*) Königin(?:nen)? und (\d[\d.]*) Arbeiterin/.exec(s.slice(art.length));
      p.kolonien.push({ art, nest: m ? m[1] : null, formi: m ? m[2] : null, koeniginnen: m ? Lesen.zahl(m[3]) : null, arbeiterinnen: m ? Lesen.zahl(m[4]) : null });
      if (!m && !p.fehlt.includes("kolonien")) { p.fehlt.push("kolonien"); }
    }
    return p;
  };
})();
