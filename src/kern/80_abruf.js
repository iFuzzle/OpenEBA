// Hintergrundabrufe von Spielseiten: immer nur einer zur Zeit, mit Pause dazwischen.
const Abruf = (() => {
  const PAUSE = 300, ZEIT = 20000;
  const schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // ---- Warteschlange dieser Seite
  let schlange = Promise.resolve(), letzter = -Infinity;
  const reiheEin = (fn) => {
    const lauf = schlange.then(fn);
    schlange = lauf.catch(() => {});
    return lauf;
  };
  const hole = async (pfad) => {
    // Nur eigene Pfade: "//fremd.de" wäre schon eine andere Adresse
    if (!/^\/(?!\/)/.test(pfad)) throw new Error("ungültiger Pfad " + pfad);
    await schlaf(Math.min(PAUSE, letzter + PAUSE - Date.now()));
    try {
      // Das Spiel liefert windows-1252
      const r = await Manager.anfrage({ url: location.origin + pfad, zeit: ZEIT, zeichen: "windows-1252" });
      if (r.status !== 200) throw new Error("Antwort " + r.status);
      const doc = Dom.dokument(r.text);
      // Abgemeldet kommt mit Status 200 die Anmeldeseite
      if (!Seite.istAngemeldet(doc)) throw new Error("Anmeldeseite statt Inhalt");
      return doc;
    } finally { letzter = Date.now(); }
  };
  const seite = (pfad) => reiheEin(async () => { const doc = await hole(pfad); Zeit.stelle(doc); return doc; });

  // ---- Einmal je Tick, über alle Tabs
  // Merkzettel je Aufgabe und Server: "<Tick>|<Versuche>|<Serverzeit>|<Stand>|<Kennung>", Stand = laeuft, fertig, fehler oder abbruch.
  // Ein Tab, der abstürzt, hinterlässt "laeuft"; das gilt nur so lange, wie ein Abruf höchstens dauern kann.
  const VERSUCHE = 3, LAEUFT = ZEIT + 25000, RENNEN = 150;
  const schluessel = (id) => "myr:geraet:tick:" + Seite.server + ":" + id;
  const zettel = (id, nr) => {
    const [tick, versuche, zeit, stand, kennung] = String(Manager.lies(schluessel(id), "")).split("|");
    return Number(tick) === nr ? { versuche: Number(versuche) || 0, zeit: Number(zeit) || 0, stand, kennung } : { versuche: 0, zeit: 0, stand: "", kennung: "" };
  };
  const schreibe = (id, nr, versuche, stand, kennung = "") => Manager.setze(schluessel(id), [nr, versuche, Math.round(Zeit.jetzt()), stand, kennung].join("|"));

  // Nach einem Fehler, und vor dem letzten Versuch immer, vergeht ein Sechstel des Ticks (10 Minuten). Bricht nur das Weiterklicken
  // den ersten Abruf ab, geht es auf der nächsten Seite gleich weiter.
  const hindernis = (z, minuten) => {
    if (z.stand === "fertig") return "erledigt";
    if (z.versuche >= VERSUCHE) return "fehler";
    const warten = z.stand === "laeuft" ? LAEUFT : 0, pause = z.stand === "fehler" || z.versuche === VERSUCHE - 1 ? minuten * 10000 : 0;
    // In beide Richtungen gemessen: Eine Zeit aus der Zukunft (verstellte Uhr) darf nicht dauerhaft sperren
    return Math.abs(Zeit.jetzt() - z.zeit) < Math.max(warten, pause) ? "spaeter" : null;
  };

  // Läuft gerade ein Abruf, wenn die Seite verlassen wird, ist er verloren
  let laufend = null;
  window.addEventListener("pagehide", () => {
    if (!laufend) return;
    const { id, nr, kennung } = laufend, z = zettel(id, nr);
    if (z.kennung === kennung && z.stand === "laeuft") schreibe(id, nr, z.versuche, "abbruch");
  });

  // Mehrere Aufgaben mit gleichem Titel (Futter je Kolonie) stehen als eine mit "3/12" in der Anzeige
  const gruppen = new Map();
  const melde = (titel) => {
    const g = gruppen.get(titel) || { offen: 0 };
    g.offen++; g.griff = Meldung.aufgabe("tick:" + titel, titel, 1);
    gruppen.set(titel, g);
    return { start: () => g.griff.start(), fertig: (ok) => { g.griff.schritt(ok); if (--g.offen === 0) { gruppen.delete(titel); g.griff.ende(); } } };
  };

  const erledigt = (id) => zettel(id, Zeit.tick().nr).stand === "fertig";
  const hakeAb = (id) => schreibe(id, Zeit.tick().nr, 0, "fertig");

  // Höchstens ein Erfolg je Tick und Server. Ergebnis (wird nie abgelehnt):
  //   neu       gelesen und verarbeitet
  //   erledigt  war in diesem Tick schon
  //   aus       wenn() sagt nein, oder abgemeldet
  //   spaeter   ein anderer Tab ist dran, oder Pause nach einem Fehlversuch, oder der Tick ging vorbei
  //   fehler    fehlgeschlagen; nach drei Versuchen Ruhe bis zum nächsten Tick
  const jeTick = async ({ id, titel, pfad, offen = false, wenn = () => true, dann }) => {
    try {
      if (!Seite.angemeldet) return "aus";
      if (!Zeit.sicher()) { Meldung.fehler("Serverzeit nicht lesbar", new Error("currenttime und #servertime fehlen")); return "fehler"; }
      const tick = Zeit.tick(), { nr } = tick;
      if (erledigt(id)) return "erledigt";
      if (!wenn(tick)) return "aus";
      const verarbeite = async (doc) => (await Beobachter.still(() => dann(doc, tick))) !== false;

      // Die gesuchte Seite ist gerade offen und zeigt schon den fertigen Tick: kein Abruf nötig.
      // Ohne Warten bis hierher, damit sie gelesen wird, bevor andere Funktionen sie umbauen.
      const stand = Zeit.geladen === null ? null : Zeit.tick(Zeit.geladen);
      if (offen && stand && stand.nr === nr && stand.fertig) {
        if (!(await verarbeite(document))) return "fehler";
        hakeAb(id);
        return "neu";
      }

      const vorab = hindernis(zettel(id, nr), tick.minuten);
      if (vorab) return vorab;
      // Schon vor dem Warten anmelden: Die Anzeige soll sagen, was noch kommt, auch solange das Spiel den Tick rechnet
      const anzeige = melde(titel);
      let ergebnis = "fehler";
      try {
        while (!Zeit.tick().fertig && Zeit.tick().nr === nr) await schlaf(Math.max(500, Zeit.tick().fertigAb - Zeit.jetzt()));
        ergebnis = await reiheEin(() => versuche({ id, titel, pfad, wenn, tick, verarbeite, anzeige }));
      } finally { anzeige.fertig(ergebnis !== "fehler"); }
      return ergebnis;
    } catch (err) {
      Meldung.fehler("Hintergrundabruf „" + titel + "“", err);
      return "fehler";
    }
  };

  const versuche = async ({ id, titel, pfad, wenn, tick, verarbeite, anzeige }) => {
    const { nr } = tick, imTick = () => Zeit.tick().nr === nr;
    if (!imTick()) return "spaeter";
    if (!wenn(tick)) return "aus";
    const vorher = zettel(id, nr), weg = hindernis(vorher, tick.minuten);
    if (weg) return weg;
    // Erst eintragen, dann kurz warten und nachsehen: Schreiben zwei Tabs zugleich, sehen beide den zuletzt geschriebenen.
    // Ohne die Wartezeit sähe jeder nur seinen eigenen Eintrag, denn Skript-Manager gleichen den Speicher zwischen Tabs verzögert ab.
    const kennung = Math.random().toString(36).slice(2), nummer = vorher.versuche + 1;
    schreibe(id, nr, nummer, "laeuft", kennung);
    await schlaf(RENNEN);
    if (zettel(id, nr).kennung !== kennung) return "spaeter";
    anzeige.start();
    laufend = { id, nr, kennung };
    try {
      const doc = await hole(pfad), stand = Zeit.stelle(doc);
      if (zettel(id, nr).stand === "fertig") return "erledigt";
      // Die geholte Seite sagt selbst, wann sie gebaut wurde. Gehört sie zu einem anderen Tick, wäre der Wert falsch einsortiert.
      const ihr = stand === null ? Zeit.tick() : Zeit.tick(stand);
      if (ihr.nr !== nr) { schreibe(id, nr, nummer, "fehler"); return "spaeter"; }
      const ok = await verarbeite(doc);
      schreibe(id, nr, nummer, ok ? "fertig" : "fehler");
      return ok ? "neu" : "fehler";
    } catch (err) {
      schreibe(id, nr, nummer, "fehler");
      // Ein einzelner Netzfehler ist keine Meldung wert, solange es noch einmal versucht wird. Ein Fehler beim Lesen schon.
      const netz = err.art || /^(Antwort \d|Anmeldeseite)/.test(err.message);
      if (!netz || nummer >= VERSUCHE) Meldung.fehler("Hintergrundabruf „" + titel + "“", err);
      return "fehler";
    } finally { laufend = null; }
  };

  return { seite, jeTick, erledigt, hakeAb };
})();
