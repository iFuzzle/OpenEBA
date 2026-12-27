// Kleine Listen mit einem Zeitstempel je Eintrag: Sammlung, Markierungen, gesuchte Arten, Forschung.
// Beim Zusammenführen gewinnt der jüngste Eintrag. Entferntes bleibt mit leerem Wert stehen, sonst
// käme es vom nächsten Gerät zurück.
const Zustand = (() => {
  const eintraege = (name, s) => {
    Ablage.bereit(s);
    const r = Ablage.aktuell(s).blatt.reihen.get("zustand");
    return (r && r.abschnitte.get(name)) || new Map();
  };
  const lies = (name, s = Seite.server) =>
    Object.fromEntries([...eintraege(name, s).values()].filter((e) => e.f[0]).map((e) => [e.t, Ablage.dekodiere(e.f[0])]));

  const setze = (name, eintrag, wert, s = Seite.server) => {
    const alt = eintraege(name, s).get(String(eintrag)), text = Ablage.kodiere(wert);
    if (text === (alt ? alt.f[0] : "")) { return; }
    // Geht die Uhr nach, muss der neue Wert trotzdem gewinnen
    const zeit = Math.max(Zeit.jetzt(), alt ? Date.parse(alt.f[1]) + 1 || 0 : 0);
    const b = Blatt.neu(s, "", "neu");
    Blatt.setze(b, Katalog.reihe("zustand"), name, String(eintrag), [text, new Date(zeit).toISOString()]);
    Ablage.annehmen(s, b);
  };

  return { lies, setze };
})();
