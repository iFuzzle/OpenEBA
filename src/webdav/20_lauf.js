// Abgleich der Blätter mit dem WebDAV-Ordner. Format und Ordneraufbau: refactor/SPEICHERFORMAT.md Abschnitt 10.
//
// Der Speicher im Browser ist die Wahrheit, der Ordner nur Austausch. Was hier beim Ändern erhalten bleiben muss:
//  1. Überschrieben wird nur bedingt: genau die Fassung, die eben gelesen und eingemischt wurde. Sonst neu lesen, mischen, noch einmal.
//  2. "heute" kommt zuletzt, und alte Zeilen verlassen es erst, wenn ihr Monatsblatt im Ordner steht. So liegt jede Zeile dort immer
//     in mindestens einer Datei, egal wo der Lauf abbricht.
//  3. Gemerkt wird ein Blatt erst, wenn der Ordner es bestätigt hat. Ein verlorener Merkzettel kostet nur einen Abruf, nie Daten.
const Abgleich = (() => {
  const ZUGANG = "myr:geraet:abgleich", PAUSE = "myr:geraet:abgleich_pause", SPERRE = "myr:geraet:abgleich_sperre";
  const MERK = (s) => "myr:geraet:abgleich_merk:" + s, STAND = (s) => "myr:geraet:abgleich_stand:" + s, TICK = (s) => "myr:geraet:abgleich_tick:" + s;
  const ANHALTEN = ["anmeldung", "verboten", "voll", "gross"]; // hilft nur der Nutzer; Nextcloud sperrt nach wiederholten Fehlanmeldungen
  const SPAETER = ["netz", "zeit", "server", "adresse", "alt"], WARTEN = [5, 15, 60]; // Minuten nach dem ersten, zweiten, jedem weiteren Fehlschlag
  const VERSUCHE = 4, ANLAEUFE = 10; // je Datei bei Konflikten; je Tick, wenn das Weiterklicken den Lauf immer wieder abbricht
  const FREI = Dav.ZEIT + 15000;     // so lange gilt eine Sperre ohne Lebenszeichen, länger als eine Anfrage dauern kann
  const { fehler } = Dav, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const json = (k) => { try { return JSON.parse(Manager.lies(k, "")) || {}; } catch { return {}; } };
  const merke = (k, wert) => Manager.setze(k, JSON.stringify(wert));

  // ---------- Zugang, nur auf diesem Gerät ----------
  // geprueft: Mit genau diesem Zugang hat schon etwas geklappt. Vorher läuft nichts von selbst: Der Skript-Manager fragt beim ersten
  // Zugriff nach, und diese Frage soll nicht im Hintergrund hängen.
  const zugang = () => ({ url: "", benutzer: "", passwort: "", futter: true, marken: false, geprueft: false, ...json(ZUGANG) });
  const setzeZugang = (neu) => {
    const alt = zugang(), z = { ...alt, ...neu };
    if (["url", "benutzer", "passwort"].some((k) => z[k] !== alt[k])) { z.geprueft = false; Manager.loesche(PAUSE); }
    merke(ZUGANG, z);
  };
  const vergissZugang = () => [ZUGANG, PAUSE, MERK("n"), MERK("s"), STAND("n"), STAND("s")].forEach((k) => Manager.loesche(k));
  // Zugang mit geprüfter Adresse, oder ein Fehler für den Nutzer
  const brauchbar = () => {
    const z = zugang(), a = Dav.adresse(z.url);
    if (a.fehler) throw fehler("eingabe", a.fehler);
    if (!z.benutzer) throw fehler("eingabe", "Bitte den Benutzer eintragen.");
    return { ...z, url: a.url };
  };

  // ---------- Immer nur einer, über alle Tabs und beide Server ----------
  const sperre = () => { const [zeit, kennung] = String(Manager.lies(SPERRE, "")).split("|"); return { zeit: Number(zeit) || 0, kennung }; };
  // In beide Richtungen gemessen: Eine Zeit aus der Zukunft (verstellte Uhr) darf nicht dauerhaft sperren
  const besetzt = () => Math.abs(Zeit.jetzt() - sperre().zeit) < FREI;
  const nimm = async () => {
    if (besetzt()) return null;
    const kennung = Math.random().toString(36).slice(2), setze = () => Manager.setze(SPERRE, Math.round(Zeit.jetzt()) + "|" + kennung);
    setze();
    await schlaf(150); // Skript-Manager gleichen den Speicher zwischen Tabs verzögert ab: Wer danach noch dasteht, ist dran
    const meine = () => sperre().kennung === kennung;
    if (!meine()) return null;
    return {
      meine,
      halte: () => { if (!meine()) throw fehler("abgeloest", "Ein anderer Tab hat den Abgleich übernommen."); setze(); },
      gibFrei: () => { if (meine()) Manager.loesche(SPERRE); }
    };
  };

  // Alte und neue Daten dürfen nicht in denselben Ordner
  const pruefeOrdner = (eintraege) => {
    if (!eintraege) throw fehler("adresse", "Den Ordner gibt es nicht. Bitte in der Cloud anlegen oder die Adresse prüfen.");
    if (eintraege.some((e) => !e.ordner && /^eba_.*\.tsv$/i.test(e.name))) {
      throw fehler("alt", "In diesem Ordner liegen Daten des alten openEBA. Bitte für Myrmidon einen neuen, leeren Ordner anlegen. Es wurde nichts geschrieben.");
    }
  };

  // ---------- Ein Lauf für einen Server ----------
  const lauf = async (s, z, dav, manuell, fortschritt) => {
    const ordner = z.url + "|" + z.benutzer, ohne = z.futter ? [] : ["detail"];
    // dateien: Pfad → [ETag, Prüfsumme des eigenen Stands, Skriptfassung, falls die Datei für sie zu neu war]
    // ordner: ETags von Ordnern, in denen beim letzten Mal alles stimmte
    let merk = json(MERK(s));
    if (merk.ort !== ordner) merk = { ort: ordner, dateien: {}, ordner: {} };
    // Einmal am Tag und auf Knopfdruck alles auflisten, statt sich auf Ordner-ETags zu verlassen
    const tag = Math.floor(Zeit.jetzt() / 86400000);
    if (merk.tag !== tag || manuell) Object.assign(merk, { ordner: {}, tag });
    const sichere = () => merke(MERK(s), merk);

    // ---- Was liegt im Ordner? fern: Pfad → ETag
    const fern = new Map(), da = new Set(), gesehen = {};
    const listeAuf = async (pfad, eintrag) => {
      if (!eintrag) return;
      da.add(pfad);
      // Bei Nextcloud ändert sich der ETag eines Ordners mit jeder Datei darin, auch in Unterordnern. Bei anderen ist das nicht sicher.
      const etag = eintrag.nextcloud ? eintrag.etag : "";
      if (etag) gesehen[pfad] = etag;
      if (etag && merk.ordner[pfad] === etag) {
        for (const p of Object.keys(merk.ordner)) if (p.startsWith(pfad)) gesehen[p] = merk.ordner[p];
        for (const p of Object.keys(merk.dateien)) if (p.startsWith(pfad)) { fern.set(p, merk.dateien[p][0]); da.add(p.slice(0, p.lastIndexOf("/") + 1)); }
        return;
      }
      for (const e of (await dav.liste(pfad)) || []) {
        const p = pfad + e.name;
        if (e.ordner) { if (pfad === s + "/" && /^\d{4}$/.test(e.name)) await listeAuf(p + "/", e); continue; }
        const x = Ablage.ausDatei(p); // null bei allem, was kein Blatt ist, auch bei beiseite gelegten
        if (x && x.server === s && Ablage.datei(s, x.blatt) === p) fern.set(p, e.etag);
      }
    };
    const wurzel = await dav.liste("");
    pruefeOrdner(wurzel);
    let eigene = Ablage.liste(s); // arbeitet auch ein, was auf dieser Seite gerade aufgezeichnet wurde
    await listeAuf(s + "/", wurzel.find((e) => e.ordner && e.name === s));
    for (const p of Object.keys(merk.dateien)) if (!fern.has(p)) delete merk.dateien[p];

    // ---- Eine Datei
    const gescheitert = new Map(); // Blatt → Fehler
    const pfadVon = (blatt) => Ablage.datei(s, blatt);
    const pruef = (blatt) => Ablage.pruef(s, blatt, { ohne });
    // Ordner und Gerät haben beide genau das, was sie beim letzten Abgleich hatten
    const stimmt = (blatt) => {
      const m = merk.dateien[pfadVon(blatt)];
      return !!m && !!m[0] && !m[2] && m[0] === fern.get(pfadVon(blatt)) && m[1] === pruef(blatt);
    };
    const notiere = (pfad, etag, summe, zuNeu) => {
      merk.dateien[pfad] = zuNeu ? [etag, summe, zuNeu] : [etag, summe];
      fern.set(pfad, etag);
      sichere();
    };
    const legeOrdner = async (pfad) => {
      for (let i = pfad.indexOf("/"); i >= 0; i = pfad.indexOf("/", i + 1)) {
        const o = pfad.slice(0, i + 1);
        if (!da.has(o)) { await dav.lege(o); da.add(o); }
      }
    };
    // Unlesbares nie überschreiben, sondern umbenennen. Vorher ein zweites Mal lesen: Es könnte nur eine gestörte Übertragung sein.
    const legeBeiseite = async (pfad, datei) => {
      const nochmal = await dav.hole(pfad);
      if (!nochmal || nochmal.text !== datei.text || nochmal.etag !== datei.etag) return;
      if (!datei.etag || /^\s*</.test(datei.text)) throw fehler("kaputt", "Statt der Datei kam etwas anderes, vielleicht eine Anmeldeseite.");
      const zeit = new Date(Zeit.jetzt()).toISOString().slice(0, 19).replace(/[-:]/g, "") + "-" + Math.random().toString(36).slice(2, 6);
      try { await dav.verschiebe(pfad, pfad.replace(/\.txt$/, ".kaputt-" + zeit + ".txt"), datei.etag); fern.delete(pfad); } catch (err) {
        if (err.art === "konflikt") return;
        throw ["verboten", "adresse"].includes(err.art) ? fehler("kaputt", "Die beschädigte Datei ließ sich nicht umbenennen.") : err;
      }
      Meldung.fehler("Eine Datei im Abgleich-Ordner war beschädigt. Sie wurde umbenannt und aus diesem Gerät neu angelegt", new Error("unlesbar: " + pfad));
    };

    // Zeilen, die nicht mehr nach "heute" gehören, deren Monatsblatt im Ordner sie aber noch nicht hat: Sie bleiben vorerst in "heute" stehen
    const behalteAltes = (ferntext, text) => {
      const alt = Blatt.neu(s, "", "heute"), ab = Ablage.grenze(), fertig = new Map();
      const imMonat = (blatt) => { if (!fertig.has(blatt)) fertig.set(blatt, stimmt(blatt)); return fertig.get(blatt); };
      for (const { def, abschnitte } of Blatt.lies(ferntext).reihen.values()) {
        if (def.art === "eintrag") continue;
        for (const [id, a] of abschnitte) for (const { t, f } of a.values()) {
          if (t < ab && !imMonat(Blatt.monatVon(t) + ":" + def.blatt)) Blatt.setze(alt, def, id, t, f);
        }
      }
      if (Blatt.leer(alt)) return text;
      Mischen.bereinige(alt, Mischen.regeln(Ablage.hole(s, "zustand").blatt));
      return Blatt.leer(alt) ? text : Mischen.blatt(text, Blatt.schreibe(alt));
    };

    const gleicheAb = async (blatt) => {
      const pfad = pfadVon(blatt);
      for (let versuch = 1; versuch <= VERSUCHE; versuch++) {
        const datei = versuch === 1 && !fern.has(pfad) ? null : await dav.hole(pfad);
        if (!datei) fern.delete(pfad);
        let r;
        try { r = Ablage.einmischen(s, blatt, datei ? datei.text : "", { ohne }); } catch (err) {
          if (err.art === "neuer" && datei) notiere(pfad, datei.etag, pruef(blatt), Manager.version);
          if (err.art !== "kaputt" || !datei) throw err;
          await legeBeiseite(pfad, datei);
          continue;
        }
        let { text } = r;
        if (blatt === "heute" && datei && datei.text) {
          await gleicheMonateAb(); // das Einmischen kann Zeilen in Monatsblätter umgelagert haben
          text = behalteAltes(datei.text, text);
        }
        if (text === "" || (datei && text === datei.text)) {
          if (datei) notiere(pfad, datei.etag, r.pruef);
          return;
        }
        if (datei && !datei.etag) throw fehler("ungesichert", "Der Server nennt keine Fassung (ETag) der Datei. Ohne sie könnten sich zwei Geräte überschreiben, darum wird nicht geschrieben.");
        try {
          await legeOrdner(pfad);
          notiere(pfad, await dav.schreibe(pfad, text, datei ? datei.etag : ""), r.pruef);
          return;
        } catch (err) {
          if (err.art !== "konflikt") throw err;
          await schlaf(300 * versuch + Math.random() * 700);
        }
      }
      throw fehler("konflikt", "Andere Geräte schreiben gerade gleichzeitig.");
    };
    // Ein Fehler, der nur diese Datei betrifft, hält die übrigen nicht auf
    const versuche = async (blatt) => {
      const m = merk.dateien[pfadVon(blatt)];
      try {
        if (m && m[0] && m[2] === Manager.version && m[0] === fern.get(pfadVon(blatt))) throw fehler("neuer", "Datei von einem neueren Skript");
        await gleicheAb(blatt);
      } catch (err) {
        if (!["konflikt", "neuer", "kaputt", "ungesichert"].includes(err.art)) throw err;
        gescheitert.set(blatt, err);
      }
    };
    const noetig = (blatt) => !gescheitert.has(blatt) && !stimmt(blatt) && (fern.has(pfadVon(blatt)) || pruef(blatt) !== "");

    const gleicheMonateAb = async () => {
      const ausgelagert = new Set(Ablage.ausgelagert(s));
      const monate = [...new Set([...Ablage.monate(s), ...[...fern.keys()].map((p) => Ablage.ausDatei(p).blatt).filter((n) => n.includes(":"))])].sort()
        .filter((n) => (z.futter || !n.endsWith(":detail")) && !(ausgelagert.has(n) && pruef(n) === "") && noetig(n));
      let fertig = 0;
      for (const n of monate) { await versuche(n); fortschritt(++fertig, monate.length); }
    };

    // ---- Reihenfolge: Vergessenes zuerst, damit es nicht zurückkommt; "heute" zuletzt
    if (noetig("zustand")) await versuche("zustand");
    const z0 = gescheitert.get("zustand");
    if (z0 && z0.art === "neuer") return gescheitert; // ohne zu wissen, was vergessen wurde, nichts weiter anfassen
    await gleicheMonateAb();
    if (z.marken && noetig("marken")) await versuche("marken");
    if (noetig("heute")) await versuche("heute");
    // Auch, was hier ausgelassen wurde (Futter, Markierungen), steht im Merkzettel. Sonst fehlte es, wenn der Ordner einmal nicht aufgelistet wird.
    for (const [p, etag] of fern) if (!merk.dateien[p]) merk.dateien[p] = [etag, "?"];
    if (!gescheitert.size) merk.ordner = gesehen;
    sichere();
    return gescheitert;
  };

  // ---------- Wartet dieses Gerät auf Messungen eines anderen? ----------
  // Zeichnet ein anderes Gerät auf, liegen seine Werte erst einige Minuten nach dem Tick im Ordner. Darum wird gemerkt, welche der letzten
  // Ticks erst durch einen Abgleich hierher kamen. Fehlt der laufende Tick, obwohl zwei der drei davor so ankamen, lohnt das Nachfassen.
  // Fällt das andere Gerät aus, gilt das nur noch für zwei Ticks, danach ist Ruhe.
  const QUELLEN = { kolonie: "rec_kolonien", konto: "rec_konto" }, RUECK = 3;
  // Reihe → Ticks mit Messung, vom laufenden bis RUECK davor
  const juengste = (s) => {
    const { nr, minuten } = Zeit.tick();
    return Object.fromEntries(Object.keys(QUELLEN).map((r) => [r, [...new Set(Reihen.lies(r, { ab: nr - RUECK * minuten }, s).map((x) => x.tick))]]));
  };
  const merkeFremde = (alt, davor, danach) => {
    const { nr, minuten } = Zeit.tick(), ab = nr - RUECK * minuten;
    return Object.fromEntries(Object.keys(QUELLEN).map((r) => [r, [...((alt || {})[r] || []).filter((t) => t >= ab), ...danach[r].filter((t) => !davor[r].includes(t))]]));
  };
  const wartet = (s) => {
    const { nr } = Zeit.tick(), { fremd = {} } = json(STAND(s));
    const moeglich = Object.keys(QUELLEN).filter((r) => !Option.an(QUELLEN[r]) && (fremd[r] || []).filter((t) => t < nr && t >= nr - RUECK * Zeit.tick().minuten).length >= 2);
    if (!moeglich.length) return false;
    const da = juengste(s);
    return moeglich.some((r) => !da[r].includes(nr));
  };

  // ---------- Drumherum: Sperre, Ergebnis, Meldungen ----------
  const TEXTE = {
    neuer: "Im Abgleich-Ordner liegen Daten eines neueren Myrmidon. Bitte das Skript aktualisieren",
    kaputt: "Eine beschädigte Datei im Abgleich-Ordner ließ sich nicht ersetzen", ungesichert: "Der Server für den Abgleich ist nicht geeignet"
  };
  let laufend = null; // {sperre, s}
  window.addEventListener("pagehide", () => {
    if (!laufend) return;
    laufend.sperre.gibFrei();
    const t = json(TICK(laufend.s));
    if (t.stand === "laeuft") merke(TICK(laufend.s), { ...t, stand: "abbruch" });
  });

  // Ergebnis: {art: "ok" | "teilweise" | "besetzt" | "fehler", text}, wird nie abgelehnt
  const starte = async ({ server: s = Seite.server, manuell = false, fortschritt = () => {} } = {}) => {
    let z, sp = null;
    if (Manager.veraltet()) return { art: "besetzt", text: "Diese Seite kam mit der Zurück-Taste und kennt den neuesten Stand nicht. Bitte neu laden." };
    try { z = brauchbar(); sp = await nimm(); } catch (err) { return { art: "fehler", text: err.message }; }
    if (!sp) return { art: "besetzt", text: "Es läuft schon ein Abgleich, vielleicht in einem anderen Tab." };
    const { nr } = Zeit.tick(), vorher = json(TICK(s)), anlauf = vorher.nr === nr ? (vorher.anlauf || 0) + 1 : 1;
    // Ein Nachfassen zählt extra und lässt den Tick auf „fertig“ stehen: Bricht es ab, wartet auch der nächste Versuch seine Zeit ab
    const folge = !manuell && vorher.nr === nr && vorher.stand === "fertig", nach = (vorher.nr === nr && vorher.nach || 0) + (folge ? 1 : 0);
    const tick = (stand) => merke(TICK(s), { nr, anlauf, stand: folge ? "fertig" : stand, nach, zeit: Zeit.jetzt() });
    laufend = { sperre: sp, s };
    tick("laeuft");
    const anzeige = Meldung.aufgabe("abgleich", "Abgleich", 1), dav = Dav.oeffne(z, sp.halte), alt = json(STAND(s));
    anzeige.start();
    let ergebnis = { art: "besetzt", text: "Ein anderer Tab hat den Abgleich übernommen." }, davor = null;
    try {
      davor = juengste(s);
      const gescheitert = await lauf(s, z, dav, manuell, fortschritt), arten = [...new Set([...gescheitert.values()].map((e) => e.art))];
      for (const [, err] of gescheitert) if (TEXTE[err.art]) Meldung.fehler(TEXTE[err.art], err);
      Manager.loesche(PAUSE);
      if (!z.geprueft) setzeZugang({ geprueft: true });
      ergebnis = !gescheitert.size ? { art: "ok", text: "ohne Fehler" } : { art: "teilweise", text: arten.map((a) => TEXTE[a] || gescheitert.get([...gescheitert.keys()].find((n) => gescheitert.get(n).art === a)).message.replace(/\.$/, "")).join(". ") + "." };
      tick("fertig");
    } catch (err) {
      if (!sp.meine()) return ergebnis; // auch beim Verlassen der Seite: Dann ist der Fehler nur die Folge davon
      const bekannt = ANHALTEN.includes(err.art) || SPAETER.includes(err.art);
      ergebnis = { art: "fehler", text: bekannt ? err.message : "Unerwarteter Fehler im Skript." };
      tick("fehler");
      const p = json(PAUSE), stufe = (p.stufe || 0) + 1;
      if (ANHALTEN.includes(err.art)) {
        merke(PAUSE, { angehalten: true });
        ergebnis.text += " Der Abgleich ruht, bis „Verbindung testen“ oder „Jetzt abgleichen“ klappt.";
      } else merke(PAUSE, { stufe, bis: Zeit.jetzt() + WARTEN[Math.min(stufe, WARTEN.length) - 1] * 60000 });
      // Ein einzelner Netzfehler ist keine Meldung wert, es wird ja noch einmal versucht. Nach dem dritten schon.
      if (!bekannt) Meldung.fehler("Abgleich mit dem eigenen Ordner", err);
      else if (!manuell && (!["netz", "zeit", "server"].includes(err.art) || stufe === 3)) Meldung.fehler("Abgleich: " + err.message.replace(/\.$/, ""), err);
    } finally {
      laufend = null;
      sp.gibFrei();
      anzeige.schritt(ergebnis.art !== "fehler");
      anzeige.ende();
    }
    const zeit = Zeit.jetzt(), fremd = davor ? merkeFremde(alt.fremd, davor, juengste(s)) : alt.fremd;
    merke(STAND(s), { fremd, zeit, art: ergebnis.art, text: ergebnis.text, gut: ergebnis.art === "ok" ? zeit : alt.gut || 0 });
    return { ...ergebnis, ...dav.zahlen };
  };

  // Liest nur, ändert nichts. Rückgabe wie starte()
  const teste = async () => {
    let sp = null;
    try {
      const z = brauchbar();
      sp = await nimm();
      if (!sp) return { art: "besetzt", text: "Gerade läuft ein Abgleich. Bitte gleich noch einmal versuchen." };
      const eintraege = await Dav.oeffne(z, sp.halte).liste("");
      pruefeOrdner(eintraege);
      setzeZugang({ geprueft: true });
      Manager.loesche(PAUSE);
      const server = [["n", "Normalserver"], ["s", "Speedserver"]].filter(([k]) => eintraege.some((e) => e.ordner && e.name === k)).map((x) => x[1]);
      return { art: "ok", text: "Verbindung steht. " + (server.length ? "Im Ordner liegen schon Daten: " + server.join(" und ") + "."
        : eintraege.length ? "Im Ordner liegt schon anderes. Myrmidon rührt es nicht an, besser ist aber ein eigener, leerer Ordner." : "Der Ordner ist noch leer, der erste Abgleich füllt ihn.") };
    } catch (err) {
      if (!err.art) Meldung.fehler("Verbindungstest", err);
      return { art: "fehler", text: err.art ? err.message : "Unerwarteter Fehler im Skript." };
    } finally { if (sp) sp.gibFrei(); }
  };

  // ---------- Von selbst: ein vollständiger Lauf je Tick, dazu das Nachfassen ----------
  const ABSTAND = 5 * 60000, nochmal = () => (Zeit.tick().minuten < 60 ? 2 : 6); // so oft wird je Tick höchstens nachgefasst
  // Der Lauf dieses Ticks ist fertig, aber es fehlt noch etwas, das ein anderes Gerät bringen dürfte
  const offen = (s) => {
    const t = json(TICK(s));
    return t.nr === Zeit.tick().nr && t.stand === "fertig" && (t.nach || 0) < nochmal() && pause() !== "angehalten" && zugang().geprueft && wartet(s);
  };
  // "angehalten": erst wieder nach einem gelungenen Test. "wartet": Wartezeit nach einem Fehler. Sonst "". starte() achtet nicht darauf.
  const pause = () => {
    const p = json(PAUSE), rest = (p.bis || 0) - Zeit.jetzt();
    // Eine Wartezeit über der längsten Stufe stammt von einer verstellten Uhr
    return p.angehalten ? "angehalten" : rest > 0 && rest <= 61 * 60000 ? "wartet" : "";
  };
  const faellig = (s) => {
    if (!zugang().geprueft || besetzt() || pause()) return false;
    const t = json(TICK(s));
    if (t.nr !== Zeit.tick().nr) return true;
    return t.stand === "fertig" ? Math.abs(Zeit.jetzt() - t.zeit) >= ABSTAND && offen(s) : t.anlauf < ANLAEUFE;
  };
  // Bleibt die Seite offen und sichtbar, fasst ein Wecker nach, aber nur in dem Tick, in dem sie geladen wurde
  let wecker = null, geladenIn = null;
  const stelleWecker = () => {
    clearTimeout(wecker);
    const s = Seite.server, dran = () => !document.hidden && Zeit.tick().nr === geladenIn && offen(s);
    if (!dran()) return;
    const wann = Math.max(json(TICK(s)).zeit + ABSTAND, json(PAUSE).bis || 0) - Zeit.jetzt();
    wecker = setTimeout(() => { if (dran()) vonSelbst().catch((err) => Meldung.fehler("Abgleich mit dem eigenen Ordner", err)); }, Math.max(60000, Math.min(wann, 60 * 60000)) + 1000);
  };
  const vonSelbst = async () => {
    if (!Seite.angemeldet || !Zeit.sicher()) return;
    if (geladenIn === null) {
      geladenIn = Zeit.tick().nr;
      document.addEventListener("visibilitychange", stelleWecker);
    }
    try { await einmal(Seite.server); } finally { stelleWecker(); }
  };
  const einmal = async (s) => {
    if (!faellig(s)) return;
    const { nr } = Zeit.tick(), imTick = () => Zeit.tick().nr === nr;
    while (!Zeit.tick().fertig) {
      await schlaf(Math.max(500, Zeit.tick().fertigAb - Zeit.jetzt()));
      if (!imTick()) return;
    }
    // Erst wenn zwei Sekunden lang nichts Neues aufgezeichnet wurde: Sonst käme, was gerade noch abgerufen wird, erst im nächsten Tick mit
    const eingang = () => Manager.alle().filter((k) => k.startsWith(Ablage.schluessel(s, "neu:"))).length;
    for (let i = 0, zuvor = -1; i < 20; i++) {
      const n = eingang();
      if (i && n === zuvor) break;
      zuvor = n;
      await schlaf(2000);
    }
    if (imTick() && faellig(s)) await starte({ server: s });
  };

  // Für „Zustand“ auf der Startseite der Einstellungen
  const zustand = (s = Seite.server) => {
    const z = zugang(), a = Dav.adresse(z.url), st = json(STAND(s)), p = json(PAUSE);
    if (a.fehler || !z.benutzer) return { text: "noch nicht eingerichtet", art: "warn" };
    const unsicher = a.unsicher ? " Achtung: http überträgt das Passwort unverschlüsselt." : "";
    if (!st.zeit) return { text: (z.geprueft ? "noch kein Abgleich" : "Verbindung noch nicht getestet") + "." + unsicher, art: "warn" };
    if (st.art === "ok" && !p.angehalten) return { text: "zuletzt " + Zeit.kurz(st.zeit) + ", ohne Fehler" + (z.geprueft ? "" : ". Zugang geändert, bitte die Verbindung testen") + (unsicher && "." + unsicher), art: z.geprueft && !unsicher ? "gut" : "warn" };
    return { text: Zeit.kurz(st.zeit) + ": " + st.text + (st.gut ? " Zuletzt ohne Fehler: " + Zeit.kurz(st.gut) + "." : "") + unsicher, art: st.art === "teilweise" ? "warn" : "schlecht" };
  };

  // Für Reihen.lagereAus: Prüfsumme eines Monatsblatts, wie es beim letzten Abgleich im Ordner lag
  const nachweis = (s = Seite.server) => {
    const { dateien = {} } = json(MERK(s));
    return (blatt) => { const m = dateien[Ablage.datei(s, blatt)]; return m && m[0] && !m[2] ? m[1] : ""; };
  };

  return { zugang, setzeZugang, vergissZugang, starte, teste, vonSelbst, pause, zustand, nachweis };
})();
