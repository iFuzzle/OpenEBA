// Macht aus einer gelesenen Spielseite Messungen. Einzige Stelle dafür: Die Aufzeichnung reicht die offene Seite oder ihre Abrufe
// herein, das Helferskript seinen Durchlauf. doc ist die Seite, tick der fertige Tick, zu dem sie gehört; das prüft der Aufrufer.
//
// Grundsatz: lieber keine Messung als eine falsche. Unlesbares fehlt in der Reihe und wird gemeldet.
const Messen = (() => {
  const melde = (wo, text) => Meldung.fehler(wo, new Error(text));
  // Nur die genannten Felder. Was bloß als ganze Prozentzahl lesbar war, gilt als unbekannt: Die erste Ablesung eines Ticks bleibt stehen,
  // eine gerundete würde die genaue einer späteren Seite aussperren. Eine Lücke darf die spätere Ablesung dagegen füllen.
  const werteVon = (e, felder) => Object.fromEntries(felder.map((f) => [f, (e.gerundet || []).includes(f) ? null : e[f]]));
  const meldeLuecken = (wo, liste, felder) => {
    const weg = new Set(liste.flatMap((e) => [...e.fehlt, ...(e.gerundet || []).map((f) => f + " (nur gerundet)")]).filter((f) => felder.includes(f.split(" ")[0])));
    if (weg.size) melde(wo, "nicht lesbar: " + [...weg].join(", "));
  };

  // ---- Übersicht. Rückgabe: die gespeicherten Kolonien
  const KOLONIE = ["art", "koeniginnen", "arbeiterinnen", "eier", "larven", "puppen", "punkte", "nest", "formi", "hungerZucker", "hungerProtein", "pilz", "koerner"];
  const kolonien = (doc, tick) => {
    const wo = "Kolonien aufzeichnen", liste = LeseUebersicht(doc);
    if (!liste) { melde(wo, "Übersicht nicht erkannt"); return []; }
    if (!tick) return [];
    meldeLuecken(wo, liste, ["id", ...KOLONIE]);
    const lesbar = liste.filter((k) => k.id);
    if (lesbar.length) Reihen.schreibe("kolonie", lesbar.map((k) => ({ tick: tick.nr, id: k.id, werte: werteVon(k, KOLONIE) })));
    // An dieser Zahl hängt, welche Kolonien als ehemalig gelten. Darum gegen die Links der Seite geprüft: Eine übersehene Kachel
    // darf keine Kolonie verschwinden lassen.
    const gelesen = new Set(lesbar.map((k) => k.id));
    const links = new Set(Dom.alle("#main a[href*='cat=9']", doc).map((a) => Lesen.parameter(Lesen.verweis(a), "id")).filter(Boolean));
    if (lesbar.length === liste.length && gelesen.size === liste.length && [...links].every((id) => gelesen.has(id))) {
      Reihen.schreibe("konto", { tick: tick.nr, werte: { kolonien: liste.length } });
    } else melde(wo, "Übersicht unvollständig: " + gelesen.size + " von " + Math.max(liste.length, links.size) + " Kolonien");
    return lesbar;
  };

  // ---- Einzelansicht, schon gelesen mit LeseKolonie. false: nichts davon lesbar
  const DETAIL = ["futter", "schutzArt", "schutz", "belegungNest", "belegungFormi"];
  const detail = (k, tick) => {
    // Kleine Kolonien leben ohne Nest, dann fehlt dessen Belegung zu Recht
    const ohneNest = !k.nest || /^kein/i.test(k.nest);
    meldeLuecken("Futter und Ausbruchschutz aufzeichnen", [ohneNest ? { ...k, fehlt: k.fehlt.filter((f) => f !== "belegungNest") } : k], DETAIL);
    const werte = werteVon(k, DETAIL);
    if (DETAIL.every((f) => werte[f] === null)) return false;
    if (werte.futter) werte.futter = werte.futter.map(({ name, gramm, zustand, posten }) => ({ name, gramm, zustand, posten }));
    Reihen.schreibe("detail", { tick: tick.nr, id: k.id, werte });
    return true;
  };

  // ---- Geld und Punkte aus dem Kopf jeder Seite
  const konto = (doc, tick) => {
    const stand = LeseStatus(doc);
    if (!stand) return;
    meldeLuecken("Geld und Punkte aufzeichnen", [stand], ["geld", "punkte"]);
    Reihen.schreibe("konto", { tick: tick.nr, werte: { geld: stand.geld, punkte: stand.punkte } });
  };
  const leseTickdauer = (doc) => {
    const s = LeseServer(doc);
    if (!s || s.tickDauer === null) throw new Error("Dauer des letzten Ticks nicht lesbar");
    return s.tickDauer;
  };
  const tickdauer = (doc, tick) => {
    const ms = leseTickdauer(doc);
    Zeit.setzeTickdauer(ms);
    Reihen.schreibe("konto", { tick: tick.nr, werte: { tickdauer: ms } });
  };

  // ---- Lager. false: kein Abschnitt lesbar
  const LAGER = ["futter", "zubehoer", "nester", "moebel", "ameisen"];
  const lager = (doc, tick) => {
    const l = LeseLager(doc);
    if (!l) throw new Error("Lager nicht erkannt");
    if (l.fehlt.length) melde("Lagerbestand aufzeichnen", "nicht lesbar: " + l.fehlt.join(", "));
    const da = LAGER.filter((a) => l[a]);
    for (const a of da) {
      let werte;
      if (a === "ameisen") {
        // Eine Art steht je Nest in einer eigenen Zeile
        const je = new Map();
        for (const { art, koeniginnen, arbeiterinnen } of l.ameisen) {
          const e = je.get(art) || { koeniginnen: 0, arbeiterinnen: 0 };
          je.set(art, { koeniginnen: e.koeniginnen + koeniginnen, arbeiterinnen: e.arbeiterinnen + arbeiterinnen });
        }
        werte = Object.fromEntries(je);
      } else werte = Object.fromEntries(l[a].map((p) => [p.name, p.menge]));
      Reihen.schreibe("lager." + a, { tick: tick.nr, werte });
    }
    return da.length > 0;
  };
  const hatLager = ({ nr }) => LAGER.every((a) => Reihen.hat("lager." + a, nr, null));

  // ---- Ankaufspreise. Rückgabe: das Gelesene oder null
  const preise = (doc, tick) => {
    const a = LeseAnkauf(doc);
    if (!a || !a.preise || !a.preise.length) { melde("Ankaufspreise aufzeichnen", "Kurstabelle nicht lesbar"); return null; }
    if (a.fehlt.length) melde("Ankaufspreise aufzeichnen", "nicht lesbar: " + a.fehlt.join(", "));
    // Schreiben die Menüpreise im selben Tick auch, bleibt es bei einer Messung
    if (tick) Reihen.schreibe("preise", { tick: tick.nr, werte: Object.fromEntries(a.preise.map((p) => [p.art, p.cent])) });
    return a;
  };

  // ---- Futtertierzucht, schon gelesen mit LeseZucht
  const ZUCHT = ["sorte", "menge", "status", "groesse", "platz", "lager"];
  const zucht = (boxen, tick) => {
    if (!boxen.length) return;
    meldeLuecken("Futtertierzucht aufzeichnen", boxen, ZUCHT);
    Reihen.schreibe("zucht", boxen.map((b) => ({ tick: tick.nr, id: b.box, werte: werteVon(b, ZUCHT) })));
  };

  return { melde, werteVon, kolonien, detail, konto, leseTickdauer, tickdauer, lager, hatLager, preise, zucht };
})();
