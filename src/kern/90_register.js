// Alle Funktionen melden sich hier an. Menü, Abhängigkeiten und Start entstehen daraus.
const Register = (() => {
  const liste = [];
  const finde = (schluessel) => liste.find((f) => f.schluessel === schluessel);
  const name = (f) => { const oben = f.unter && finde(f.unter); return "„" + (oben ? oben.titel + ": " : "") + f.titel + "“"; };

  // Wirft nie: Eine falsche Anmeldung darf die übrigen nicht verhindern
  const funktion = (f) => {
    if (!f || !f.schluessel || !f.titel || (!f.start && !f.erneut)) { Meldung.fehler("Anmeldung einer Funktion", new Error("unvollständig: " + (f && f.schluessel))); return; }
    if (finde(f.schluessel)) { Meldung.fehler("Anmeldung einer Funktion", new Error("doppelt: " + f.schluessel)); return; }
    liste.push(f);
  };
  const alle = () => liste.slice();

  // Eingeschaltet, und alles Benötigte (auch über mehrere Stufen) ebenso
  const aktiv = (f, weg = []) => !!f && Option.an(f.schluessel) && (f.braucht || []).every((s) => weg.includes(s) || aktiv(finde(s), [...weg, f.schluessel]));
  const passt = (f) => { const seiten = [].concat(f.seiten === undefined ? "*" : f.seiten); return seiten.includes("*") || Seite.ist(...seiten); };

  // Ein Fehler wird gemeldet und bleibt bei seiner Funktion. Sie wird nicht abgeschaltet und läuft beim nächsten Mal wieder.
  const sicher = (f, was) => {
    const melde = (err) => Meldung.fehler(name(f), err);
    try {
      const r = f[was]();
      if (r && typeof r.then === "function") r.then(null, melde);
    } catch (err) { melde(err); }
  };

  let gestartet = false;
  const starte = () => {
    if (gestartet) return;
    gestartet = true;
    // sort() behält bei gleichem Rang die Reihenfolge der Anmeldung
    const dran = liste.filter((f) => passt(f) && aktiv(f)).sort((a, b) => (a.rang === undefined ? 50 : a.rang) - (b.rang === undefined ? 50 : b.rang));
    Beobachter.still(() => dran.forEach((f) => sicher(f, f.start ? "start" : "erneut")));
    dran.filter((f) => f.erneut).forEach((f) => Beobachter.bei(() => sicher(f, "erneut")));
  };

  return { funktion, alle, starte };
})();
