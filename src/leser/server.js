// Serverstatistik (stats.php?s=serverstats), vor allem die Dauer des letzten Ticks.
const LeseServer = (() => (doc) => {
  if (!doc) { return null; }
  const titel = Lesen.alle("b", doc).find((b) => Lesen.text(b) === "Serverstatistiken")
    || Lesen.alle("td", doc).find((z) => /^Dauer des letzten Tick/.test(Lesen.text(z)));
  if (!titel) { return null; }
  // Nur diese eine Tabelle; im Fuß jeder Seite steht noch eine mit Zahlen
  const map = Lesen.paare(titel.closest("table") || doc);
  const tick = Lesen.suche(map, /^Dauer des letzten Tick/);
  const s = { tickDauer: null, werte: {}, fehlt: [] };
  // "34,658s". Ein einzelner Punkt wäre hier ein Dezimalpunkt, kein Tausenderpunkt.
  const m = tick && /^(\d+(?:[.,]\d+)?)\s*s$/.exec(Lesen.text(tick.zelle));
  if (m) { s.tickDauer = Math.round(parseFloat(m[1].replace(",", ".")) * 1000); } else { s.fehlt.push("tickDauer"); }
  for (const [name, zelle] of map) {
    const t = Lesen.text(zelle);
    if ((tick && name === tick.name) || Lesen.zahl(t) === null) { continue; }
    s.werte[name] = /€/.test(t) ? Lesen.cent(t) : Lesen.zahl(t);
  }
  return s;
})();
