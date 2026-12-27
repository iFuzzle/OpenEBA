// Merkt sich, wie weit jeder Forschungszweig ist. Gelesen wird nur, was ohnehin offen ist: Forschungsseite und eigenes Profil.
//
// Die Forschungsseite listet nur, was gerade erforscht werden kann, mit der nächsten Stufe. Für alles andere gilt: Entweder ist der
// Zweig fertig, oder für die nächste Stufe fehlt eine Voraussetzung. Daraus bleibt je Zweig eine Menge möglicher Stufen übrig;
// nur wenn es genau eine ist, wird sie gespeichert. Die Summe der Forschungspunkte wird dafür nicht benutzt.
(() => {
  // ---- Gedächtnis dieses Geräts: der letzte Besuch der Forschungsseite und was zum Schließen nötig ist
  //   zeit, aktion (Ende der Aktion, die gerade lief), gesamtpunkte, voll (alles auf der Seite erkannt), stand {Zweig: erforschte Stufen} der gelisteten Zweige
  //   laeuft {id, stufe, bis}, gezaehlt {Zweig: Stufe} seit dem Besuch fertig geworden, mindestens {Zweig: Stufe}
  //   ablesungen [{zeit, aktion, zaehler, kolonien}] aus dem Profil
  const SCHLUESSEL = "myr:geraet:forschung:" + Seite.server;
  const lade = () => {
    const leer = { zeit: null, aktion: null, gesamtpunkte: null, voll: false, stand: {}, laeuft: null, gezaehlt: {}, mindestens: {}, ablesungen: [] };
    try { return { ...leer, ...JSON.parse(Manager.lies(SCHLUESSEL, "{}")) }; } catch { return leer; }
  };
  const sichere = (g) => Manager.setze(SCHLUESSEL, JSON.stringify(g));

  // ---- Welcher Zweig steht da? "Polygynie: Adoption neuer Königinnen", "Blätter sammeln: Ertrag erhöhen"
  // Bilder aus /img/tasks/research_….jpg, falls der Name von der Community-Tabelle abweicht
  const BILD = { allgemeinwissen: "allg", ameisen_einheimisch: "einh", ameisen_suedeurop: "sued", ameisen_exotisch: "exot", blaetter: "blaetter", forschungsbonus: "bonus", ameisenfinden: "find",
    futter: "futt", futtertierzucht: "zucht", seeds: "samen", sugarwater: "zucker", werkzeug: "hand", polygyny: "poly", wachstum: "wachs" };
  const glatt = (s) => String(s || "").replace(/\(.*?\)/g, "").toLowerCase().replace(/[^a-zäöüß0-9]/g, "");
  const zweigVon = (a) => {
    const name = glatt(a.name), zweige = Forschung.alle();
    const vorn = zweige.filter((z) => name.startsWith(glatt(z.name))).sort((x, y) => glatt(y.name).length - glatt(x.name).length)[0];
    // "Jobverbesserung: Kloputz-Ausrüstung" könnte auch nur mit dem hinteren Teil dastehen
    const hinten = zweige.filter((z) => z.name.includes(": ") && name.includes(glatt(z.name.split(": ")[1])));
    const bild = /research_(\w+)\.\w+$/.exec((Dom.eins("img", a.el) || { getAttribute: () => "" }).getAttribute("src") || "");
    const nachBild = (bild && BILD[bild[1]]) || null, nachName = vorn ? vorn.id : hinten.length === 1 ? hinten[0].id : null;
    if (nachName && nachBild && nachName !== nachBild) return null;
    const z = Forschung.zweig(nachName || nachBild);
    return z && a.stufe >= 1 && a.stufe <= z.stufen.length ? z.id : null;
  };

  // ---- Schließen
  // Ist eine zählbare Voraussetzung beim Besuch der Forschungsseite sicher erfüllt (ja) oder sicher nicht (nein)?
  const zaehlerLage = (g) => ({ zaehler, anzahl }) => {
    if (zaehler === "punkte") return { ja: g.gesamtpunkte !== null && g.gesamtpunkte >= anzahl, nein: false };
    if (zaehler.startsWith("kolonie")) {
      // Große Kolonien können verkauft werden. Sicher ist nur, was im selben Tick oder davor und danach so groß war. Und eine
      // zu kleine Kolonie sagt nichts über Stufen, die früher einmal erforscht wurden.
      const nah = Zeit.tick().minuten * 60000, gross = g.ablesungen.filter((a) => (a.kolonien[zaehler] || 0) >= anzahl);
      return { ja: gross.some((a) => Math.abs(a.zeit - g.zeit) <= nah) || (gross.some((a) => a.zeit <= g.zeit) && gross.some((a) => a.zeit >= g.zeit)), nein: false };
    }
    // Diese Zähler steigen nur, und nur am Ende einer Aktion: vorher erreicht heißt erreicht, hinterher nicht erreicht heißt nicht
    // erreicht. Lief bei beiden Besuchen dieselbe Aktion, war der Stand derselbe, dann gilt beides.
    const bekannt = g.ablesungen.filter((a) => typeof a.zaehler[zaehler] === "number"), gleich = (a) => Boolean(g.aktion) && a.aktion === g.aktion;
    return { ja: bekannt.some((a) => (a.zeit <= g.zeit || gleich(a)) && a.zaehler[zaehler] >= anzahl), nein: bekannt.some((a) => (a.zeit >= g.zeit || gleich(a)) && a.zaehler[zaehler] < anzahl) };
  };
  // {Zweig: [mögliche Stufen]} oder null, wenn sich die Angaben widersprechen
  const moegliche = (g, fertig) => {
    const zweige = Forschung.alle(), zaehler = zaehlerLage(g), m = {};
    const bedingungen = new Map(zweige.map((z) => [z.id, z.stufen.map((s, i) => Forschung.bedingungen(z.id, i + 1))]));
    for (const { id, stufen } of zweige) {
      const alle = Array.from({ length: stufen.length + 1 }, (x, i) => i);
      m[id] = id in g.stand ? [g.stand[id]] : fertig.has(id) ? [stufen.length] : alle.filter((n) => n >= (g.mindestens[id] || 0));
    }
    const sicher = (b) => (b.zweig ? Math.min(...m[b.zweig]) >= b.stufe : zaehler(b).ja);
    const nie = (b) => (b.zweig ? Math.max(...m[b.zweig]) < b.stufe : zaehler(b).nein);
    const kuerze = (id, passt) => { const vorher = m[id].length; m[id] = m[id].filter(passt); return m[id].length < vorher; };
    for (let weiter = true; weiter;) {
      weiter = false;
      for (const { id, stufen } of zweige) {
        const gelistet = id in g.stand, je = bedingungen.get(id);
        // Bis zu dieser Stufe müssen alle Voraussetzungen erfüllt gewesen sein, bei gelisteten auch für die nächste
        const bis = (n) => je.slice(0, n + (gelistet ? 1 : 0)).flat();
        if (kuerze(id, (n) => !bis(n).some(nie) && (gelistet || n === stufen.length || !je[n].every(sicher)))) weiter = true;
        if (!m[id].length) return null;
        for (const b of bis(Math.min(...m[id])).filter((x) => x.zweig)) if (kuerze(b.zweig, (n) => n >= b.stufe)) weiter = true;
        if (zweige.some((z) => !m[z.id].length)) return null;
      }
    }
    return m;
  };

  const schreibe = (g) => {
    if (g.zeit === null) return; // Forschungsseite noch nie gesehen
    const jetzt = Zustand.lies("forschung"), stufeJetzt = (id) => parseInt(jetzt[id], 10);
    // Einmal fertig bleibt fertig, auch wenn es ein anderes Gerät wusste
    const fertig = new Set(Forschung.alle().filter((z) => !(z.id in g.stand) && stufeJetzt(z.id) >= z.stufen.length).map((z) => z.id));
    const m = g.voll ? moegliche(g, fertig) : null;
    if (g.voll && !m) Meldung.fehler("Forschungsstufen passen nicht zusammen", new Error(JSON.stringify(g)));
    for (const { id, stufen } of Forschung.alle()) {
      // Was seit dem Besuch fertig wurde, kann andere Zweige öffnen; dann gilt "gesperrt" nicht mehr sicher
      const offen = (n) => n < stufen.length && Forschung.bedingungen(id, n + 1).some((b) => b.zweig in g.gezaehlt);
      const gesperrt = (n) => n + (n >= stufen.length || offen(n) ? "" : " gesperrt");
      let wert = jetzt[id] === undefined ? null : jetzt[id];
      if (id in g.gezaehlt) wert = String(g.gezaehlt[id]);
      else if (id in g.stand) wert = g.stand[id] + " moeglich";
      else if (!m) { if (/ gesperrt$/.test(wert || "")) wert = gesperrt(stufeJetzt(id)); } // nichts Neues bekannt
      else wert = m[id].length === 1 ? gesperrt(m[id][0]) : null;
      Zustand.setze("forschung", id, wert);
    }
  };

  // ---- Lesen
  const leseSeite = (g) => {
    const liste = LeseForschung(document);
    if (!liste) { Meldung.fehler("Forschung nicht lesbar", new Error("keine Forschungsseite")); return; }
    const stand = {}, unbekannt = [];
    let laeuft = null;
    for (const a of liste) {
      const id = zweigVon(a);
      if (!id || id in stand) { unbekannt.push(a.name + " (" + a.stufe + ")"); continue; }
      stand[id] = a.stufe - 1;
      if (!a.laeuft) continue;
      if (a.bis) laeuft = { id, stufe: a.stufe, bis: a.bis };
      else Meldung.fehler("Endzeit der laufenden Forschung", new Error("nicht lesbar: " + a.name));
    }
    // Steht eine Stufe da, die der Leser nicht als Angebot erkannt hat, darf aus dem Fehlen nichts geschlossen werden
    const ueberschriften = Dom.mitText("#main b", /\(Stufe\s+\d+\)/).length;
    if (unbekannt.length || ueberschriften !== liste.length) Meldung.fehler("Forschung nicht erkannt", new Error(unbekannt.join(", ") || ueberschriften + " Überschriften, " + liste.length + " gelesen"));
    // Fertig geworden und jetzt nicht gelistet: Die Stufe ist sicher da, nach einem Abbruch stünde sie noch zur Wahl
    for (const [id, stufe] of Object.entries(g.gezaehlt)) g.mindestens[id] = Math.max(stufe, g.mindestens[id] || 0);
    Object.assign(g.mindestens, stand);
    const status = LeseStatus(document);
    Object.assign(g, { zeit: Zeit.geladen, aktion: status ? status.aktionBis : null, gesamtpunkte: status ? status.punkte : null, voll: !unbekannt.length && ueberschriften === liste.length, stand, laeuft, gezaehlt: {} });
    kuerzeAblesungen(g);
    schreibe(g);
    sichere(g);
  };

  // Gebraucht werden nur die letzte Ablesung vor dem Besuch der Forschungsseite, die erste danach und die neueste
  const kuerzeAblesungen = (g) => {
    const a = g.ablesungen.sort((x, y) => x.zeit - y.zeit), t = g.zeit === null ? Infinity : g.zeit;
    g.ablesungen = [...new Set([a.filter((x) => x.zeit <= t).pop(), a.find((x) => x.zeit >= t), a[a.length - 1]])].filter(Boolean);
  };
  const leseProfil = (g) => {
    const p = LeseProfil(document);
    if (!p) { Meldung.fehler("Profil nicht lesbar", new Error("keine Profilseite")); return; }
    if (!p.eigen) return;
    const kaputt = p.fehlt.filter((f) => /^(zaehler\.|kolonien)/.test(f));
    if (kaputt.length) Meldung.fehler("Zähler im eigenen Profil", new Error(kaputt.join(", ")));
    const z = p.zaehler, gruppe = (k) => { const a = Arten.finde(k.art); return a ? a.gruppe : null; };
    const groesste = (passt) => Math.max(0, ...p.kolonien.filter(passt).map((k) => k.arbeiterinnen || 0));
    const status = LeseStatus(document);
    g.ablesungen.push({
      zeit: Zeit.geladen, aktion: status ? status.aktionBis : null,
      zaehler: { klos: z.toiletten, regale: z.regale, museum: z.sortiert, futtertiere: z.futtertiere, samen: z.samen, blaetter: z.blaetter },
      kolonien: { kolonie: groesste(() => true), "kolonie-einh": groesste((k) => gruppe(k) === 1), "kolonie-sued": groesste((k) => gruppe(k) === 2) }
    });
    kuerzeAblesungen(g);
    schreibe(g);
    sichere(g);
  };

  // Läuft eine gemerkte Forschung noch, ist sie fertig, oder wurde sie abgebrochen? Es läuft immer nur eine Aktion, ihr Ende steht im Kopf.
  const pruefeLaufende = (g) => {
    const { id, stufe, bis } = g.laeuft;
    if (Zeit.geladen >= bis) { g.gezaehlt[id] = stufe; g.laeuft = null; schreibe(g); sichere(g); return; }
    const status = LeseStatus(document);
    if (!status || status.fehlt.includes("aktionBis")) return;
    if (status.aktionBis === null || Math.abs(status.aktionBis - bis) > 60000) { g.laeuft = null; sichere(g); }
  };

  Register.funktion({
    schluessel: "forschung_merken",
    titel: "Forschungsstufen merken", kurz: "für Forschungsbaum und Haltbarkeit in der Spielhilfe",
    mehr: "Liest mit, wenn du die Forschungsseite oder dein eigenes Profil öffnest, und merkt sich je Server, wie weit jeder Zweig erforscht ist. Der Forschungsbaum zeigt dann „fertig“, „möglich“ und „gesperrt“, "
      + "und die Haltbarkeit im Futter-Lexikon rechnet mit deiner Stufe. Läuft eine Forschung, zählt nach ihrem Ende die neue Stufe. Was sich nicht eindeutig sagen lässt, bleibt „unklar“; "
      + "oft hilft es, Forschungsseite und eigenes Profil zu öffnen, während dieselbe Aktion läuft. Es wird nichts zusätzlich abgerufen.",
    reiter: "aktionen", gruppe: "Jobs und Forschung", marken: [["daten", "speichert"]],
    seiten: "*", rang: 20, // vor forschung_stufe
    start() {
      if (!Seite.angemeldet || Zeit.geladen === null) return; // die fehlende Uhr meldet schon der Start
      const g = lade();
      if (g.laeuft) pruefeLaufende(g);
      if (Seite.art === "forschung") leseSeite(g);
      else if (Seite.art === "profil") leseProfil(g);
    }
  });
})();
