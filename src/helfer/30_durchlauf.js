// Der Durchlauf: einmal je Tick alles holen, was der Tick noch nicht hat, dann abgleichen und Bericht erstatten.
//
// Was geholt werden muss, steht in keiner Liste, sondern folgt jedes Mal aus dem, was noch fehlt. Darum macht nach dem Neuladen
// die nächste Seite einfach weiter, und zwei Tabs holen nichts doppelt.
//   Merkzettel je Tick (LAUF): {nr, n: {Schritt: begonnene Versuche}, ab: nicht vor dieser Zeit, pannen, abrufe, fertig, ende,
//   ohneZucht, teil: angefangene Rangliste, neu: noch nicht abgeglichen, abgleichAb, abgemeldet, drin: in diesem Tick war eine Seite
//   angemeldet, text: letzter Fehler}
const Durchlauf = (() => {
  const AN = "myr:geraet:helfer_an", SPERRE = "myr:geraet:helfer_sperre", ABGEMELDET = "myr:geraet:helfer_abgemeldet";
  const LAUF = (s) => "myr:geraet:helfer_lauf:" + s, TICKS = (s) => "myr:geraet:helfer_ticks:" + s;
  const PULS = 15000;          // so oft wird nachgesehen, ob etwas zu tun ist
  const FREI = 60000;          // so lange gilt eine Sperre ohne Lebenszeichen, länger als ein Abruf dauern kann
  const VERSUCHE = 4, WARTEN = [1, 5, 10]; // je Schritt und Tick; Minuten nach der ersten, zweiten, jeder weiteren Panne
  const MONATE = 3;            // so lange bleiben Messungen auf dem Gerät
  const GEMERKT = 48;          // Ticks in der Übersicht des Dialogs
  const s = Seite.server, ICH = (LeseStatus(document) || {}).id, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const fehler = (art, text) => Object.assign(new Error(text), { art });
  const json = (k, sonst) => { try { return JSON.parse(Manager.lies(k, "")) || sonst; } catch { return sonst; } };
  const an = () => Manager.lies(AN, false) === true;

  const zettel = (nr) => {
    const z = json(LAUF(s), {});
    return z.nr === nr ? z : { nr, n: {}, ab: 0, pannen: 0, abrufe: 0, fertig: false, ende: false, teil: null, neu: !!z.neu, abgleichAb: 0, text: "" };
  };
  const sichere = (z) => Manager.setze(LAUF(s), JSON.stringify(z));
  // Auf dem Speedserver ist alles fünfmal so schnell
  const minuten = (n, tick) => n * 60000 * tick.minuten / 60;

  // ---------- Immer nur einer, über alle Tabs ----------
  const besitzer = () => { const [zeit, kennung] = String(Manager.lies(SPERRE, "")).split("|"); return { zeit: Number(zeit) || 0, kennung }; };
  let sperre = null; // Kennung, solange dieser Tab dran ist
  const halte = () => { if (besitzer().kennung !== sperre) throw fehler("abgeloest", "Ein anderer Tab hat übernommen."); Manager.setze(SPERRE, Math.round(Zeit.jetzt()) + "|" + sperre); };
  const gibFrei = () => { if (sperre && besitzer().kennung === sperre) Manager.loesche(SPERRE); sperre = null; };
  const nimm = async () => {
    // In beide Richtungen gemessen: Eine Zeit aus der Zukunft (verstellte Uhr) darf nicht dauerhaft sperren
    if (Math.abs(Zeit.jetzt() - besitzer().zeit) < FREI) return false;
    sperre = Math.random().toString(36).slice(2);
    Manager.setze(SPERRE, Math.round(Zeit.jetzt()) + "|" + sperre);
    await schlaf(150); // Skript-Manager gleichen den Speicher zwischen Tabs verzögert ab: Wer danach noch dasteht, ist dran
    if (besitzer().kennung !== sperre) { sperre = null; return false; }
    return true;
  };
  window.addEventListener("pagehide", gibFrei);

  // ---------- Die offene Seite ----------
  // Ein Abbild gleich beim Start, bevor andere Skripte sie umbauen. Hat das alte openEBA das schon getan, wird sie nicht gelesen.
  let offene = null;
  const bildeAb = () => {
    const umgebaut = Dom.eins("[id^='eba_'], [class^='eba_'], [class*=' eba_'], .ebash, html[data-eba-sync], html[data-eba-zucht]");
    if (Seite.angemeldet && Zeit.geladen !== null && !umgebaut) offene = document.cloneNode(true);
  };
  const konto = (nr) => (Reihen.lies("konto", { ab: nr, bis: nr })[0] || { werte: {} }).werte;
  const zeigt = (x, tick) => {
    if (!offene || !x.offen()) return false;
    const t = Zeit.tick(Zeit.geladen), ms = konto(tick.nr).tickdauer;
    return t.nr === tick.nr && t.fertig && (!ms || Zeit.geladen >= tick.beginn + ms + 3000);
  };

  // ---------- Die Schritte ----------
  const ranglisteOffen = (ab) => {
    const r = Seite.art === "statistik" && LeseRangliste(offene);
    return !!r && r.art === "gesamt" && r.zeilen.length > 0 && r.zeilen[0].rang === ab + 1;
  };
  // Seite für Seite. Ein Spieler, der dazwischen die Seite wechselt, stünde doppelt da und ein anderer fehlte: dann von vorn.
  const liesRangliste = (doc, z) => {
    const { ab, liste } = z.teil || { ab: 0, liste: [] }, r = LeseRangliste(doc);
    if (!r || r.art !== "gesamt" || !r.zeilen.length) throw new Error("Rangliste nicht erkannt");
    if (!r.lueckenlos || r.zeilen[0].rang !== ab + 1) throw new Error("Rangliste lückenhaft");
    const neu = liste.concat(r.zeilen.map(({ id, name, punkte }) => ({ id, name, punkte })));
    const weiter = r.seiten.map((x) => x.ab).filter((x) => x > ab).sort((x, y) => x - y)[0];
    if (weiter !== undefined && weiter !== neu.length) throw new Error("Seite der Rangliste unvollständig");
    if (new Set(neu.map((x) => x.id)).size !== neu.length) { z.teil = null; throw new Error("Rangliste hat sich beim Lesen verschoben"); }
    if (weiter === undefined) Spielweit.rangliste(z.nr, neu);
    z.teil = weiter === undefined ? null : { ab: weiter, liste: neu };
  };
  const hatteZucht = (nr) => Reihen.lies("zucht", { ab: nr, bis: nr }).length > 0;

  // gruppe: Name im Bericht. da(): steht im Speicher. dann(doc): lesen und speichern, wirft bei Unlesbarem
  const schritte = (tick, z) => {
    const { nr } = tick, werte = konto(nr), ab = z.teil ? z.teil.ab : 0;
    const da = (reihe, id) => Reihen.hat(reihe, nr, id);
    const x = (gruppe, titel, pfad, art, da, dann, mehr) => ({ id: gruppe, gruppe, titel, pfad, art, da, dann, offen: () => Seite.art === art, ...mehr });
    return [
      x("tickdauer", "Ticklänge", "/stats.php?s=serverstats", "statistik-server", () => werte.tickdauer != null || konto(nr).tickdauer != null, (doc) => {
        // Solange das Spiel rechnet, nennt es noch die Dauer des vorigen Ticks. Das ist der sicherste Hinweis, dass er fertig ist.
        const ms = Messen.leseTickdauer(doc), alter = Zeit.ausSeite(doc) - tick.beginn;
        if (ms === konto(nr - tick.minuten).tickdauer || ms > alter) {
          if (alter < minuten(10, tick)) throw fehler("rechnet", "Das Spiel rechnet noch an diesem Tick");
          throw new Error("Ticklänge ist noch die vom vorigen Tick");
        }
        Messen.tickdauer(doc, tick);
      }),
      x("kolonien", "Kolonien", "/ameisenzimmer.php?cat=1", "uebersicht", () => konto(nr).kolonien != null, (doc) => { Messen.kolonien(doc, tick); }),
      ...Reihen.lies("kolonie", { ab: nr, bis: nr }).map(({ id }) => x("detail", "Futter und Ausbruchschutz", "/ameisenzimmer.php?cat=9&id=" + id, "kolonie", () => da("detail", id), (doc) => {
        const k = LeseKolonie(doc);
        if (!k || k.id !== id) throw new Error("Einzelansicht nicht lesbar");
        Messen.detail(k, tick);
      }, { id: "detail:" + id, offen: () => Seite.art === "kolonie" && Seite.id === id })),
      x("lager", "Lager", "/ameisenzimmer.php?cat=2", "lager", () => Messen.hatLager(tick), (doc) => { Messen.lager(doc, tick); }),
      x("zucht", "Futtertierzucht", "/ameisenzimmer.php?cat=8", "zucht", () => !!z.ohneZucht || hatteZucht(nr), (doc) => {
        const boxen = LeseZucht(doc);
        // Ohne Überschrift ist nichts erforscht. Gab es im vorigen Tick noch Boxen, ist die Seite aber anders als erwartet.
        if (!boxen && hatteZucht(nr - tick.minuten)) throw new Error("Seite nicht erkannt");
        if (boxen && boxen.length) Messen.zucht(boxen, tick); else z.ohneZucht = true;
      }),
      x("preise", "Ankaufspreise", "/shop.php?cat=99", "ankauf", () => da("preise", null), (doc) => { Messen.preise(doc, tick); }),
      x("rangliste", "Rangliste", "/stats.php?s=userstats" + (ab ? "&startpos=" + ab : ""), "statistik", () => Spielweit.hatRangliste(nr), (doc) => liesRangliste(doc, z),
        { id: "rangliste:" + ab, offen: () => ranglisteOffen(ab) }),
      // Einmal am Tag. Klappt es nicht, reicht ein Versuch je Tick.
      x("profil", "Eigenes Profil", ICH && "/profil.php?id=" + ICH, "profil", () => Spielweit.hatProfil(nr), (doc) => {
        const p = LeseProfil(doc);
        if (!p || !p.eigen) throw new Error("eigenes Profil nicht erkannt");
        if (p.fehlt.some((f) => f === "forschungspunkte" || f.startsWith("geld."))) Messen.melde("Eigenes Profil aufzeichnen", "nicht lesbar: " + p.fehlt.join(", "));
        Spielweit.profil(nr, p);
      }, { versuche: 1, offen: () => { const p = Seite.art === "profil" && LeseProfil(offene); return !!p && p.eigen; } })
    ];
  };
  // Gruppen, die diesem Tick noch fehlen
  const fehlt = (tick, z) => {
    const { geld, punkte, kolonien } = konto(tick.nr), weg = new Set(schritte(tick, z).filter((x) => !x.da()).map((x) => x.gruppe));
    if (geld == null || punkte == null) weg.add("konto");
    if (kolonien == null) weg.add("detail"); // ohne vollständige Übersicht ist offen, welche Kolonien es gibt
    return [...weg];
  };
  // Verlauf für den Dialog, neueste zuerst: [Tick, was fehlt, Abrufe]
  const halteFest = (z, weg) => {
    const alt = json(TICKS(s), []).filter((t) => t[0] !== z.nr);
    Manager.setze(TICKS(s), JSON.stringify([[z.nr, weg.join(","), z.abrufe], ...alt].sort((a, b) => b[0] - a[0]).slice(0, GEMERKT)));
  };

  // ---------- Fertig-Signal für den Rundgang der Dauer-Instanz ----------
  // Er öffnet Seiten und wartet am <html> auf data-ebs-done oder data-ebs-error mit der Kennung der Seite
  const kennung = Seite.art === "ankauf" ? "shopprice" : Seite.art === "statistik" && /[?&]s=userstats(&|$)/.test(location.search) ? "top100" : null;
  const GRUPPE = { shopprice: "preise", top100: "rangliste" };
  const signal = (art) => document.documentElement.setAttribute("data-ebs-" + art, kennung);
  const pruefeSignal = (z) => {
    if (kennung && (kennung === "shopprice" ? Reihen.hat("preise", z.nr, null) : !!z.teil || Spielweit.hatRangliste(z.nr))) signal("done");
  };

  // ---------- Ein Gang durch alles, was fehlt ----------
  const hole = async (x, z) => {
    if (!x.pfad) throw new Error("eigene Nummer nicht lesbar");
    z.abrufe++;
    sichere(z);
    halte();
    const doc = await Abruf.seite(x.pfad), stand = Zeit.ausSeite(doc);
    if (stand === null) throw new Error("Serverzeit der Seite nicht lesbar");
    if (Zeit.tick(stand).nr !== z.nr) throw fehler("tick", "Der nächste Tick hat begonnen");
    if (Seite.bestimme(doc, x.pfad).art !== x.art) throw new Error("andere Seite als erwartet");
    return doc;
  };
  // Rückgabe: gibt es etwas zu berichten?
  const gang = async (tick, z) => {
    const versucht = new Set();
    let panne = false;
    const offenZuerst = (l) => [...l.slice(0, 1), ...l.slice(1).sort((a, b) => zeigt(b, tick) - zeigt(a, tick))];
    const naechster = () => offenZuerst(schritte(tick, z).filter((x) => !versucht.has(x.id) && (z.n[x.id] || 0) < (x.versuche || VERSUCHE) && !x.da()))[0];
    for (let x = naechster(); x; x = naechster()) {
      if (!an() || Zeit.tick().nr !== tick.nr) return true;
      versucht.add(x.id);
      // Vor dem Abruf gezählt: Bricht ihn das Neuladen jedes Mal ab, ist irgendwann Schluss
      z.n[x.id] = (z.n[x.id] || 0) + 1;
      try {
        const doc = zeigt(x, tick) ? offene : await hole(x, z), angefangen = z.teil;
        z.drin = true;
        await x.dann(doc);
        if (konto(tick.nr).geld == null) Messen.konto(doc, tick);
        if (!x.da() && !(x.gruppe === "rangliste" && z.teil && z.teil !== angefangen)) throw new Error("unvollständig");
        z.neu = true;
      } catch (err) {
        if (err.art === "abgeloest" || err.art === "tick") return err.art === "tick";
        z.text = x.titel + ": " + err.message;
        if (err.art === "rechnet") { z.n[x.id]--; z.ab = Zeit.jetzt() + minuten(1, tick); sichere(z); return false; }
        if (/^Anmeldeseite/.test(err.message)) { Manager.setze(ABGEMELDET, Math.round(Zeit.jetzt())); sichere(z); return true; }
        panne = true;
        // Antwortet das Spiel nicht, hilft nur Warten. Ist eine Seite unlesbar, kommen die übrigen trotzdem dran.
        if (["netz", "zeit"].includes(err.art) || /^Antwort \d/.test(err.message)) break;
        Meldung.fehler("Durchlauf: " + x.titel, err);
        if (GRUPPE[kennung] === x.gruppe) signal("error");
      }
      sichere(z);
      halteFest(z, fehlt(tick, z));
      pruefeSignal(z);
    }
    const weg = fehlt(tick, z);
    z.fertig = !weg.length;
    versucht.clear();
    z.ende = !naechster();
    if (panne) z.ab = Zeit.jetzt() + minuten(WARTEN[Math.min(z.pannen++, WARTEN.length - 1)], tick);
    if (z.fertig) z.text = "";
    sichere(z);
    halteFest(z, weg);
    return true;
  };

  // ---------- Abgleich ----------
  // Ergebnis wie Abgleich.starte, dazu art "aus" (nicht eingerichtet) und "spaeter" (Wartezeit nach einem Fehler)
  const gleicheAb = async (manuell) => {
    if (!Abgleich.zugang().geprueft) return { art: "aus", text: "Der Zugang ist nicht eingerichtet oder noch nicht getestet." };
    // starte() selbst achtet nicht auf die Pause. Nach einer abgelehnten Anmeldung weiter anzuklopfen, würde das Konto sperren.
    const pause = Abgleich.pause();
    if (pause === "angehalten") return { art: "fehler", text: "Der Abgleich ruht, bis „Verbindung testen“ klappt." };
    if (!manuell && pause) return { art: "spaeter", text: "Wartezeit nach einem Fehler." };
    const e = await Abgleich.starte({ server: s, manuell });
    if (e.art !== "ok" && e.art !== "teilweise") return e;
    // Der Helfer braucht nur die letzten Ticks. Ältere Monate liegen im Ordner; ohne Nachweis bleibt ein Blatt hier.
    if (e.art === "ok") Reihen.lagereAus(MONATE, Abgleich.nachweis(s));
    try { await Spielweit.gleicheAb(s); } catch (err) {
      if (!err.art) Meldung.fehler("Spielweite Daten hochladen", err);
      return { art: "fehler", text: "Spielweite Daten: " + (err.art ? err.message : "unerwarteter Fehler im Skript.") };
    }
    return e;
  };

  // ---------- Bericht an den Statusdienst ----------
  // Gemeldet wird nur, was stimmt. Bleibt etwas aus, veraltet sein letzter Tick, und das fällt auf.
  const berichte = (tick, z, abgleich) => {
    const weg = fehlt(tick, z), da = (gruppe) => !weg.includes(gruppe);
    return Dienst.melde({
      ...(z.drin ? { login_ok: 1 } : {}),
      ...(da("rangliste") ? { ebs_top100_last_tick: tick.nr } : {}), ...(da("preise") ? { ebs_shopprice_last_tick: tick.nr } : {}),
      ...(weg.length ? {} : { helfer_last_tick: tick.nr }), ...(abgleich === "ok" ? { helfer_sync_last_tick: tick.nr } : {}),
      helfer_fehlt: weg.length, helfer_fehlt_was: weg.join(",").slice(0, 64) || "nichts", helfer_abrufe: z.abrufe
    });
  };

  // ---------- Ablauf ----------
  let schlange = Promise.resolve(); // in diesem Tab eins nach dem anderen: Durchlauf, Abgleich auf Zuruf, Knöpfe
  const nacheinander = (fn) => { const lauf = schlange.then(fn); schlange = lauf.catch(() => {}); return lauf; };
  const abgemeldet = () => !Seite.angemeldet || Zeit.geladen <= Number(Manager.lies(ABGEMELDET, 0));
  // Bis zu einer neuen Seite nach dem Anmelden geht keine Anfrage mehr hinaus. Gemeldet wird einmal je Tick.
  const meldeAbgemeldet = async (nr) => {
    const z = zettel(nr);
    if (z.abgemeldet) return;
    sichere({ ...z, abgemeldet: true, text: "Beim Spiel abgemeldet" });
    if (!z.fertig) halteFest(z, ["abgemeldet"]);
    await Dienst.melde({ login_ok: 0, helfer_fehlt_was: "abgemeldet" });
  };

  // Nachsehen, was zu tun ist, und es tun. Rückgabe: Ergebnis als Satz, für den Knopf
  const einmal = async (manuell) => {
    const tick = Zeit.tick(), { nr } = tick;
    if (Seite.angemeldet && Zeit.geladen === null) { Meldung.fehler("Serverzeit der Seite nicht lesbar", new Error("currenttime fehlt")); return "Die Serverzeit ist nicht lesbar."; }
    let gelaufen = false;
    if (!abgemeldet()) {
      if (!tick.fertig) return "Das Spiel rechnet noch an diesem Tick. Danach geht es von selbst los.";
      const dran = (z) => manuell || (!z.fertig && !z.ende && Zeit.jetzt() >= z.ab), vorher = zettel(nr);
      pruefeSignal(vorher);
      if (dran(vorher)) {
        if (!(await nimm())) return "Ein anderer Tab ist gerade dran.";
        try {
          const z = zettel(nr); // frisch, der andere Tab kann inzwischen fertig geworden sein
          z.abgemeldet = false;
          if (manuell) Object.assign(z, { n: {}, ab: 0, ende: false });
          if (dran(z)) gelaufen = await gang(tick, z);
        } finally { gibFrei(); }
      }
    }
    if (abgemeldet()) await meldeAbgemeldet(nr);
    const z = zettel(nr);
    let art = null, hinweis = "";
    if (manuell || (z.neu && Zeit.jetzt() >= z.abgleichAb)) {
      const e = await gleicheAb(manuell), neu = zettel(nr);
      art = e.art;
      if (art !== "ok") hinweis = " Abgleich: " + e.text;
      // Hat ein anderer Tab schon den nächsten Tick begonnen, bleibt dessen Merkzettel stehen
      if (json(LAUF(s), {}).nr === nr) sichere({ ...neu, neu: art !== "ok" && neu.neu, abgleichAb: Zeit.jetzt() + (art === "ok" ? 0 : art === "besetzt" ? 30000 : minuten(10, tick)) });
    }
    if (abgemeldet()) return "Beim Spiel abgemeldet. Bitte anmelden, dann geht es von selbst weiter.";
    if (gelaufen || art === "ok") await berichte(tick, z, art);
    if (!manuell) return "";
    const weg = fehlt(tick, z);
    return (weg.length ? "Es fehlt noch: " + weg.map((g) => TITEL[g]).join(", ") + "." + (z.text ? " " + z.text + "." : "") : "Vollständig.") + hinweis;
  };
  const TITEL = { konto: "Geld und Punkte", tickdauer: "Ticklänge", kolonien: "Kolonien", detail: "Futter und Ausbruchschutz", lager: "Lager", zucht: "Futtertierzucht", preise: "Ankaufspreise", rangliste: "Rangliste", profil: "eigenes Profil", abgemeldet: "abgemeldet" };

  // Für den Dialog: die letzten Ticks, auch die ohne Durchlauf. fehlt = null heißt, der Helfer lief nicht.
  const verlauf = (anzahl) => {
    const { nr, minuten: takt } = Zeit.tick(), da = new Map(json(TICKS(s), []).map((t) => [t[0], t])), erster = Math.min(...da.keys());
    return [...new Array(anzahl).keys()].map((i) => nr - i * takt).filter((n) => n >= erster).map((n) => {
      const t = da.get(n);
      return { nr: n, fehlt: t ? t[1].split(",").filter(Boolean).map((g) => TITEL[g] || g) : null, abrufe: t ? t[2] : 0 };
    });
  };

  let nachher = () => {};
  const start = (fn) => {
    nachher = fn;
    if (an()) bildeAb();
    const puls = async () => {
      try { if (an()) await nacheinander(() => einmal(false)); } catch (err) { Meldung.fehler("Durchlauf", err); }
      try { nachher(); } catch (err) { Meldung.fehler("Anzeige des Helfers", err); }
      setTimeout(puls, PULS);
    };
    puls();
  };
  return {
    an, setzeAn: (wahr) => Manager.setze(AN, !!wahr), start, verlauf,
    jetzt: () => nacheinander(() => einmal(true)), gleicheAb: () => nacheinander(() => gleicheAb(true))
  };
})();
