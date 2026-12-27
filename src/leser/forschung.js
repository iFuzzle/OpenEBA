// Forschungsseite. Sie listet nur, was gerade erforscht werden kann, und zwar mit der nächsten Stufe.
// Eine laufende Forschung bleibt mit der Stufe stehen, die gerade erforscht wird, zeigt statt der Dauer die
// Restzeit und lässt sich abbrechen (Angabe von Chris; gelesen wird sie wie eine laufende Ameisensuche).
const LeseForschung = (() => (doc) => {
  if (!doc || !Lesen.titel(doc, /^Forschung$/)) { return null; }
  return Lesen.auftraege(doc).map((a) => {
    const m = /^(.*?)\s*\(Stufe\s+(\d+)\)/.exec(a.name || "");
    a.stufe = m ? parseInt(m[2], 10) : null;
    if (m) { a.name = m[1]; } else { a.fehlt.push("stufe"); }
    return a;
  });
})();
