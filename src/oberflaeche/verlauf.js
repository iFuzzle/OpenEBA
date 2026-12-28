// Verlauf: eigene Seite mit Diagrammen und Tabellen, Links dorthin bei jeder Kolonie, kleine Kurven bei Geld und Punkten.
//
// Ein Jahr Aufzeichnung sind rund 9 MB. Darum wird immer nur der gewählte Zeitraum gelesen, und jedes Diagramm liest und zeichnet erst,
// wenn es in Sichtweite kommt.
const Verlauf = (() => {
  const TAG = 86400000, MINUTE = 60000;
  const LUECKE = 2 * TAG; // länger nichts gemessen (eingelagert, Pause): Die Linie wird unterbrochen
  const RAEUME = [["24h", "24 Stunden", TAG], ["7d", "7 Tage", 7 * TAG], ["30d", "30 Tage", 30 * TAG], ["alles", "Alles", 0]];
  const GRUEN = "#3cac56", ORANGE = "#e8963c", GELB = "#f2d14b", BLAU = "#5bc0eb", LILA = "#c77dff";
  // Für Sorten im Lager: mehr Linien als das Diagramm eigene Farben hat
  const PALETTE = [GRUEN, ORANGE, BLAU, GELB, LILA, "#ff6b6b", "#a5d6a7", "#ffb74d", "#90a4ae", "#f06292", "#80deea", "#d4e157"];

  const CSS = `
.myr-kasten{margin:0 0 18px;min-width:0}
.myr-kasten>.myr-platz{min-height:var(--m-hoehe)}
.myr-kasten p.myr-kennzahl{margin:-4px 0 4px;font-size:12px;color:var(--m-leise)}
.myr-preisraster{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px}
.myr-seite.myr-preise{margin:14px 0;min-height:0}
.myr-seite button.myr-knopf[aria-pressed=true]{background:var(--m-akzent);color:var(--m-auf-akzent);font-weight:bold}
.myr-messungen .myr-tabelle td{white-space:nowrap}
.myr-messungen .myr-tabelle td.myr-umbruch{white-space:normal;min-width:340px}
.myr-seite button.myr-knopf.myr-weg{padding:3px 8px}
.myr-verlauf-link{display:block;margin:4px 0 0;text-align:center}
#status a.myr-kurve{color:inherit;text-decoration:none;cursor:pointer}
#status a.myr-kurve:hover,#status a.myr-kurve:focus-visible{text-decoration:underline dotted;text-underline-offset:3px}
.myr-kurvenfenster{position:absolute;z-index:9999;box-sizing:border-box;width:270px;padding:7px 9px;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-akzent);border-radius:5px;
  font:11px/1.45 Verdana,Arial,sans-serif;text-align:left;box-shadow:0 3px 14px rgba(0,0,0,.55);pointer-events:none}
.myr-kurvenfenster b{display:block;margin:0 0 3px;font-size:12px}
@media (max-width:959px){.myr-preisraster{grid-template-columns:minmax(0,1fr)}.myr-verlauf-link a{display:inline-block;padding:8px 14px}}`;
  const stil = () => { Stil.laden(); Dom.stil("myr-verlauf", CSS); };

  // ==================== Bausteine, auch für die Preisdiagramme im Ankauf ====================

  // Zeitraum in ms. ende: letzte Messung einer ehemaligen Kolonie, sonst jetzt
  const spanne = (raum, ende) => {
    const dauer = (RAEUME.find((r) => r[0] === raum) || RAEUME[1])[2], bis = ende || Zeit.jetzt();
    return { seit: dauer ? bis - dauer : 0, bis };
  };
  const zeitraum = (raum, beim) => {
    stil();
    return Dom.bau("div", { class: "myr-leiste", role: "group", "aria-label": "Zeitraum" }, RAEUME.map(([id, titel]) => {
      const k = Ui.knopf(titel, () => { if (id !== raum) beim(id); });
      k.setAttribute("aria-pressed", String(id === raum));
      return k;
    }));
  };

  const wennSichtbar = (el, fn) => {
    const sicher = () => { try { fn(); } catch (err) { Meldung.fehler("Diagramm im Verlauf", err); el.textContent = "Dieses Diagramm lässt sich gerade nicht zeichnen."; } };
    if (!window.IntersectionObserver) { sicher(); return; }
    const waechter = new IntersectionObserver((liste) => { if (liste.some((x) => x.isIntersecting)) { waechter.disconnect(); sicher(); } }, { rootMargin: "250px" });
    waechter.observe(el);
  };

  // Ein Kasten mit Überschrift und Diagramm. daten() läuft erst, wenn er in Sicht kommt, und liefert, was Diagramm.linien braucht.
  // Optional: kennzahlen (Min, Max, zuletzt der ersten Reihe), leer (Text ohne Daten), unten(daten) → Text darunter
  const diagramm = ({ titel, daten, hoehe = 220, kennzahlen, leer, unten }) => {
    stil();
    const platz = Dom.bau("div", { class: "myr-platz", style: "--m-hoehe:" + hoehe + "px" });
    const kasten = Dom.bau("section", { class: "myr-kasten" }, Dom.bau("h3", { class: "myr-h" }, titel), platz);
    // Erst nach dem Einsetzen in die Seite, vorher hat er keine Breite
    queueMicrotask(() => wennSichtbar(platz, () => {
      const o = daten(), reihen = o.reihen.map((r) => ({ ...r, punkte: r.punkte.filter((p) => p[1] != null) }));
      const da = Diagramm.linien(platz, { titel, hoehe, luecke: LUECKE, ...o, reihen });
      platz.style.minHeight = "0";
      if (!da) platz.append(Dom.bau("p", { class: "myr-leise" }, leer || "Im gewählten Zeitraum gibt es noch keine (ausreichenden) Messungen."));
      const zeile = (text) => { if (text) kasten.append(Dom.bau("p", { class: "myr-kennzahl" }, text)); };
      if (da && kennzahlen) {
        const p = reihen[0].punkte, text = (w) => (o.text || Format.ganz)(w);
        let von = Infinity, bis = -Infinity;
        for (const [, w] of p) { von = Math.min(von, w); bis = Math.max(bis, w); }
        if (p.length) zeile("Min " + text(von) + " · Max " + text(bis) + " · Zuletzt " + text(p[p.length - 1][1]) + " (" + Format.ganz(p.length) + " Messungen)");
      }
      if (unten) zeile(unten(o));
    }));
    return kasten;
  };

  // ==================== Daten für die Diagramme ====================
  const takt = () => Zeit.tick().minuten;
  const inTicks = ({ seit, bis }) => ({ ab: Math.ceil(seit / MINUTE), bis: Math.floor(bis / MINUTE) });
  const punkteVon = (zeilen, feld) => zeilen.map((z) => [z.tick * MINUTE, z.werte[feld]]);
  const eins = (w) => (Math.abs(w) >= 1000 ? Format.ganz(Math.round(w)) : Format.dez(w, 1));
  const prozent = (w) => Format.prozent(w, 1);
  // Die Achse des Diagramms zeigt nur, was text() liefert: Einheit deshalb dort
  const mit = (text, einheit) => (w) => text(w) + " " + einheit;

  // Zuwachs je Tick. Liegen Ticks ohne Messung dazwischen, ist es der Durchschnitt; die Zahl der Ticks steht als dritter Wert dabei.
  const jeTick = (zeilen) => {
    const da = zeilen.filter((z) => z.werte.punkte !== null), t = takt();
    return da.slice(1).map((z, i) => { const n = Math.max(1, Math.round((z.tick - da[i].tick) / t)); return [z.tick * MINUTE, (z.werte.punkte - da[i].werte.punkte) / n, n]; });
  };
  // Über Monate wären das tausende Zacken: dann eine Messung je Tag, der Zuwachs ist also der Durchschnitt eines Tages
  const VIELE = 500;
  const jeTagEine = (zeilen) => (zeilen.length <= VIELE ? zeilen : zeilen.filter((z, i) => !i || Math.floor(z.tick / 1440) !== Math.floor(zeilen[i - 1].tick / 1440)));
  const zuwachs = (zeilen) => ({ ...zuwachsReihe(jeTick(jeTagEine(zeilen.filter((z) => z.werte.punkte !== null)))), ...(zeilen.length > VIELE ? { marke: () => false } : {}) });
  const zuwachsReihe = (punkte) => ({ name: "", punkte, farbe: ORANGE, marke: (p) => p[2] > 1, text: (w, p) => (w > 0 ? "+" : "") + eins(w) + (p && p[2] > 1 ? " (Ø über " + Format.ganz(p[2]) + " Ticks)" : "") });

  // Stand-Reihen kommen als Abschnitte {tick, bis}: Anfang und Ende genügen für die Linie. wertVon(werte) → Zahl oder null
  const ausStand = (abschnitte, wertVon) => abschnitte.flatMap(({ tick, bis, werte }) => {
    const w = wertVon(werte);
    return bis > tick ? [[tick * MINUTE, w], [bis * MINUTE, w]] : [[tick * MINUTE, w]];
  });
  const hat = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ==================== Zustand der Seite, bis zum Neuladen ====================
  let raum = "7d";
  const offen = new Set(); // aufgeklappte Bereiche
  const waehle = (r) => { raum = r; Rahmen.neu(); };
  // Inhalt erst beim Aufklappen. fuelle(ziel) darf mehrmals laufen.
  const klappe = (id, titel, fuelle) => {
    const ziel = Dom.bau("div", {});
    const neu = () => { ziel.replaceChildren(); fuelle(ziel, neu); };
    let gefuellt = false;
    const beim = (auf) => { if (auf) offen.add(id); else offen.delete(id); if (auf && !gefuellt) { gefuellt = true; neu(); } };
    const k = Ui.klappe(titel, ziel, { offen: offen.has(id), beim });
    if (offen.has(id)) beim(true);
    return k;
  };
  const weg = (beschriftung, fn) => {
    const k = Ui.knopf("✕", fn, { art: "ernst" });
    k.classList.add("myr-weg");
    k.setAttribute("aria-label", beschriftung);
    k.title = beschriftung;
    return k;
  };
  const ENDGUELTIG = "Das lässt sich nicht rückgängig machen. Mit eingeschaltetem Abgleich gilt es auch auf deinen anderen Geräten.";
  const absatz = (...t) => Dom.bau("p", {}, ...t);
  const optionLink = (schluessel, text) => Dom.bau("a", { href: Rahmen.adresse("einstellungen", "daten", schluessel) }, text);

  // ==================== Überblick ====================
  const LAGER = [["futter", "Futter"], ["zubehoer", "Zubehör"], ["nester", "Nester und Formicarien"], ["moebel", "Möbel"], ["ameisen", "Ameisen"]];
  const listeText = (werte, text) => Object.keys(werte).sort((a, b) => a.localeCompare(b, "de")).map((n) => n + ": " + text(werte[n])).join(", ") || "leer";
  const menge = (n) => (n === null ? "?" : Format.dez(n, 2).replace(/,00$/, ""));
  const kontoText = ({ geld, punkte, tickdauer }) => [geld !== null && Format.euro(geld), punkte !== null && Format.ganz(punkte) + " Punkte", tickdauer !== null && "Tick " + eins(tickdauer / 1000) + " s"].filter(Boolean).join(" · ");
  const MESSREIHEN = [
    { id: "konto", titel: "Geld, Punkte, Ticklänge", reihe: "konto", text: kontoText },
    { id: "ameisen", titel: "Ameisensuchen", reihe: "funde", suche: "ameisen", text: (w) => w.text },
    { id: "futter", titel: "Futtersuchen", reihe: "funde", suche: "futter", text: (w) => w.text },
    ...LAGER.map(([a, titel]) => ({ id: "lager." + a, titel: "Lager: " + titel, reihe: "lager." + a, stand: true,
      text: (w) => listeText(w, a === "ameisen" ? (x) => menge(x.koeniginnen) + " Kön. / " + menge(x.arbeiterinnen) + " Arb." : menge) })),
    { id: "preise", titel: "Ankaufspreise", reihe: "preise", text: (w) => listeText(w, Format.euro) }
  ];
  let messreihe = "konto", messzeilen = 30, alleReihen = true;

  // Die n neuesten Zeilen {ms, tick, werte}. Ein gleichbleibender Lagerstand steht für jeden Tick einzeln da, denn gelöscht wird je Tick.
  const neueste = (m, n) => {
    if (m.suche) return Reihen.lies("funde").filter((z) => z.werte.suche === m.suche).slice(-n).reverse().map((z) => ({ ms: z.zeit, werte: z.werte }));
    const aus = [];
    for (const z of Reihen.letzte(m.reihe, null, n)) {
      for (let t = m.stand ? z.bis : z.tick; t >= z.tick && aus.length < n; t -= takt()) aus.push({ ms: t * MINUTE, tick: t, werte: z.werte });
    }
    return aus;
  };
  // Alle Reihen mit einer Messung in genau diesem Tick: [{reihe, id}]
  const reihenUm = (tick) => ["konto", "preise", ...LAGER.map((l) => "lager." + l[0]), "zucht", "kolonie", "detail"]
    .flatMap((reihe) => Reihen.lies(reihe, { ab: tick, bis: tick }).map(({ id }) => ({ reihe, id })));
  const loescheZeile = (m, z) => {
    if (m.suche) Reihen.loesche("funde", { zeit: z.ms, werte: z.werte });
    else (alleReihen ? reihenUm(z.tick) : [{ reihe: m.reihe, id: null }]).forEach(({ reihe, id }) => Reihen.loesche(reihe, { tick: z.tick, id }));
  };

  const messungen = (ziel, neu) => {
    const m = MESSREIHEN.find((x) => x.id === messreihe), zeilen = neueste(m, messzeilen + 1), mehr = zeilen.length > messzeilen;
    const platz = Dom.bau("div", {});
    const frage = (z) => {
      const reihen = !m.suche && alleReihen ? reihenUm(z.tick) : [], n = new Set(reihen.filter((r) => r.reihe === "kolonie").map((r) => r.id)).size;
      platz.replaceChildren(Ui.nachfrage({
        inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Diese Zeile löschen?")), absatz(m.titel + ", " + Zeit.text(z.ms) + ": " + m.text(z.werte)),
          reihen.length > 1 ? absatz("Gelöscht wird alles, was in diesem Tick gemessen wurde: " + Format.ganz(reihen.length) + " Einträge" + (n ? ", darunter " + Format.ganz(n) + (n === 1 ? " Kolonie" : " Kolonien") : "") + ".") : null, absatz(ENDGUELTIG)),
        ja: "Löschen", art: "ernst", beim() { loescheZeile(m, z); Rahmen.neu(); }
      }));
    };
    ziel.append(Dom.bau("div", { class: "myr-messungen" },
      Ui.feld({ titel: "Reihe", art: "wahl", wert: messreihe, wahl: MESSREIHEN.map((x) => [x.id, x.titel]), beim(w) { messreihe = w; messzeilen = 30; neu(); } }),
      m.suche ? null : Ui.schalter("Beim Löschen alle Reihen dieses Zeitpunkts löschen", alleReihen, (an) => { alleReihen = an; }, { kurz: "Geld, Punkte, Ticklänge, Lager, Preise, Zucht und Kolonien. Ein falscher Aufruf betrifft meist alle." }),
      platz,
      zeilen.length ? Ui.tabelle({ spalten: ["Zeitpunkt", m.suche ? "Ergebnis" : "Wert", ""],
        zeilen: zeilen.slice(0, messzeilen).map((z) => [Zeit.text(z.ms), { zeige: m.text(z.werte), klasse: "myr-umbruch" }, weg("Zeile von " + Zeit.text(z.ms) + " löschen", () => frage(z))]) }) : absatz("Keine Messungen."),
      mehr ? Ui.knopf("Weitere anzeigen", () => { messzeilen += 100; neu(); }) : null));
  };

  const ueberblick = (ziel) => {
    const { seit, bis } = spanne(raum);
    let konto = null;
    const zeilen = () => konto || (konto = Reihen.lies("konto", inTicks({ seit, bis })));
    const ohne = Option.an("rec_konto") ? null : "Im gewählten Zeitraum gibt es keine Messungen. Zum Mitschreiben „Geld, Punkte, Ticklänge“ einschalten.";
    ziel.append(zeitraum(raum, waehle),
      Option.an("rec_konto") ? "" : absatz("Neue Werte kommen nur dazu, wenn ", optionLink("rec_konto", "Geld, Punkte, Ticklänge"), " aufgezeichnet wird, hier oder auf einem abgeglichenen Gerät."),
      diagramm({ titel: "Geld", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(zeilen(), "geld") }], text: Format.euro }) }),
      diagramm({ titel: "Punkte", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(zeilen(), "punkte"), farbe: BLAU }] }) }),
      diagramm({ titel: "Punkte je Tick", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [zuwachs(zeilen())], text: eins, null0: true }) }),
      diagramm({ titel: "Ticklänge", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [{ name: "", punkte: zeilen().map((z) => [z.tick * MINUTE, z.werte.tickdauer === null ? null : z.werte.tickdauer / 1000]), farbe: LILA }], text: mit(eins, "s") }) }),
      klappe("messungen", "Einzelne Messungen ansehen und löschen", messungen));
  };

  // ==================== Kolonien ====================
  const nameVon = (k) => k.art || "unbekannte Art";
  const vergissKnopf = (k, platz, danach) => Ui.knopf("Vergessen", () => {
    platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Diese ehemalige Kolonie vergessen?")), absatz(nameVon(k) + ", Nummer " + k.id + ", gemessen von " + Zeit.text(k.von * MINUTE) + " bis " + Zeit.text(k.bis * MINUTE) + "."),
        absatz("Verlauf, Futterdaten und Markierung werden gelöscht. " + ENDGUELTIG)),
      ja: "Vergessen", art: "ernst", beim() { Kolonien.vergiss(k.id); danach(); }
    }));
  }, { art: "ernst" });

  const kolonienListe = (ziel) => {
    const alle = Reihen.kolonien();
    if (!alle.length) {
      ziel.append(absatz("Noch keine Kolonie aufgezeichnet. Dafür muss ", optionLink("rec_kolonien", "Kolonien"), " eingeschaltet sein; danach einmal die Formicarien-Übersicht öffnen."));
      return;
    }
    // Nur der letzte Tick jeder Kolonie, sonst läse eine längst eingelagerte alle Monate dazwischen
    const zeile = (k, ...mehr) => {
      const z = Reihen.lies("kolonie", { id: k.id, ab: k.bis, bis: k.bis })[0], w = z ? z.werte : { arbeiterinnen: null, punkte: null };
      return [{ wert: nameVon(k), zeige: Dom.bau("a", { href: Rahmen.adresse("verlauf", "kolonie", k.id) }, nameVon(k)) }, Number(k.id),
        ...["arbeiterinnen", "punkte"].map((f) => ({ wert: w[f], zeige: Format.ganz(w[f]) })), { wert: k.bis, zeige: Zeit.kurz(k.bis * MINUTE) }, ...mehr];
    };
    const spalten = ["Kolonie", { titel: "Nummer", zahl: true }, { titel: "Arbeiterinnen", zahl: true }, { titel: "Punkte", zahl: true }, "Zuletzt gemessen"];
    const nachName = (a, b) => nameVon(a).localeCompare(nameVon(b), "de") || a.id - b.id;
    const aktive = alle.filter((k) => k.aktiv).sort(nachName), ehemalige = alle.filter((k) => !k.aktiv).sort((a, b) => b.bis - a.bis);
    ziel.append(Dom.bau("h3", { class: "myr-h" }, "Kolonien (" + aktive.length + ")"),
      aktive.length ? Ui.tabelle({ spalten, sortierbar: true, zeilen: aktive.map((k) => zeile(k)) }) : absatz("Zurzeit ist keine Kolonie aufgestellt."));
    if (ehemalige.length) {
      ziel.append(klappe("ehemalige", "Ehemalige Kolonien (" + ehemalige.length + ")", (z) => {
        const platz = Dom.bau("div", {});
        z.append(absatz("Eingelagert, verkauft oder ausgewildert. Wer eine Kolonie wieder aufstellt, bekommt vom Spiel eine neue Nummer; beide Verläufe lassen sich in den ",
          Dom.bau("a", { href: Rahmen.adresse("einstellungen") }, "Einstellungen"), " zusammenführen."), platz,
          Ui.tabelle({ spalten: [...spalten, ""], sortierbar: true, zeilen: ehemalige.map((k) => zeile(k, { wert: null, zeige: vergissKnopf(k, platz, () => Rahmen.neu()) })) }));
      }));
    }
  };

  // ---- Tabelle und CSV
  const futterText = (f) => (f === null ? "" : f.length ? f.map((p) => p.name + " " + (p.gramm === null ? "?" : Format.dez(p.gramm, 2)) + "g " + (p.zustand === null ? "?" : prozent(p.zustand)) + "%").join(" | ") : "leer");
  const schutzText = (d) => (d.schutzArt === "keiner" ? "keiner" : [d.schutzArt, d.schutz === null ? null : String(d.schutz).replace(".", ",")].filter(Boolean).join(" "));
  const komma = (w) => (w === null || w === undefined ? "" : String(w).replace(".", ","));
  const LEER = { futter: null, schutzArt: null, schutz: null, belegungNest: null, belegungFormi: null };
  // [Kopf, Wert(Kolonie, Detail), Zahl?, nur wenn vorhanden?]
  const SPALTEN = [
    ["Kön.", (w) => komma(w.koeniginnen), true], ["Arb.", (w) => komma(w.arbeiterinnen), true], ["Eier", (w) => komma(w.eier), true], ["Larven", (w) => komma(w.larven), true],
    ["Puppen", (w) => komma(w.puppen), true], ["Punkte", (w) => komma(w.punkte), true], ["Nest", (w) => w.nest || ""], ["Formicarium", (w) => w.formi || ""],
    ["Zucker (%)", (w) => komma(w.hungerZucker), true, "hungerZucker"], ["Körnervorrat (%)", (w) => komma(w.koerner), true, "koerner"],
    ["Protein (%)", (w) => komma(w.hungerProtein), true, "hungerProtein"], ["Pilz (%)", (w) => komma(w.pilz), true, "pilz"],
    ["Futter", (w, d) => futterText(d.futter)], ["Ausbruchschutz", (w, d) => schutzText(d)], ["Formi-Bel. (%)", (w, d) => komma(d.belegungFormi), true], ["Nest-Bel. (%)", (w, d) => komma(d.belegungNest), true]
  ];
  // Bei Pilzzüchtern und Körnersammlern bedeutet ein Balken etwas anderes; nur die passenden Spalten zeigen
  const spaltenFuer = (zeilen) => SPALTEN.filter((s) => !s[3] || zeilen.some((z) => z.werte[s[3]] != null));

  const ladeCsv = (k) => {
    const zeilen = Reihen.lies("kolonie", { id: k.id }), detail = new Map(Reihen.lies("detail", { id: k.id }).map((d) => [d.tick, d.werte])), spalten = spaltenFuer(zeilen);
    const zelle = (v) => (/[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
    const text = [["Zeit (h)", "Uhrzeit", ...spalten.map((s) => s[0])],
      ...zeilen.map((z) => [komma(Math.round((z.tick - zeilen[0].tick) / 0.6) / 100), Zeit.text(z.tick * MINUTE), ...spalten.map((s) => s[1](z.werte, detail.get(z.tick) || LEER))])]
      .map((z) => z.map(zelle).join(";")).join("\r\n");
    const b = Zeit.berlin(Zeit.jetzt()), zwei = (n) => String(n).padStart(2, "0");
    // Das Zeichen am Anfang sagt Excel, dass Umlaute als UTF-8 kommen
    const adresse = URL.createObjectURL(new Blob(["\uFEFF" + text + "\r\n"], { type: "text/csv;charset=utf-8" }));
    const a = Dom.bau("a", { href: adresse, download: "Myrmidon_" + nameVon(k).replace(/[^\wäöüÄÖÜß-]+/g, "_") + "_" + k.id + "_" + b.j + "-" + zwei(b.m) + "-" + zwei(b.t) + ".csv" });
    document.body.append(a);
    a.click();
    setTimeout(() => { Dom.weg(a); URL.revokeObjectURL(adresse); }, 1000);
  };

  let koloniezeilen = 60;
  const kolonieTabelle = (k) => (ziel, neu) => {
    const alle = Reihen.letzte("kolonie", k.id, koloniezeilen + 1), zeilen = alle.slice(0, koloniezeilen), platz = Dom.bau("div", {});
    if (!zeilen.length) { ziel.append(absatz("Keine Messungen.")); return; }
    const detail = new Map(Reihen.lies("detail", { id: k.id, ab: zeilen[zeilen.length - 1].tick, bis: zeilen[0].tick }).map((d) => [d.tick, d.werte])), spalten = spaltenFuer(zeilen);
    const frage = (z) => platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Diese Zeile löschen?")), absatz(nameVon(k) + ", " + Zeit.text(z.tick * MINUTE) + ": " + Format.ganz(z.werte.arbeiterinnen) + " Arbeiterinnen, " + Format.ganz(z.werte.punkte) + " Punkte"),
        absatz("Futter, Ausbruchschutz und Belegung dieses Zeitpunkts verschwinden mit. " + ENDGUELTIG)),
      ja: "Löschen", art: "ernst", beim() { Reihen.loesche("kolonie", { tick: z.tick, id: k.id }); Reihen.loesche("detail", { tick: z.tick, id: k.id }); Rahmen.neu(); }
    }));
    ziel.append(platz, Dom.bau("div", { class: "myr-messungen" }, Ui.tabelle({
      spalten: ["Zeitpunkt", "", ...spalten.map((s) => ({ titel: s[0], zahl: s[2] }))],
      zeilen: zeilen.map((z) => [Zeit.text(z.tick * MINUTE), weg("Zeile von " + Zeit.text(z.tick * MINUTE) + " löschen", () => frage(z)),
        ...spalten.map((s) => { const t = s[1](z.werte, detail.get(z.tick) || LEER) || "–"; return s[0] === "Futter" && t.length > 30 ? { zeige: t, klasse: "myr-umbruch" } : t; })])
    })), alle.length > koloniezeilen ? Ui.knopf("Weitere anzeigen", () => { koloniezeilen += 200; neu(); }) : "");
  };
  const fuetterungen = (k) => (ziel) => {
    const alle = Reihen.lies("fuetterung").filter((z) => String(z.werte.kolonie) === k.id), zeilen = alle.slice(-30).reverse();
    if (!zeilen.length) { ziel.append(absatz("Keine Fütterung aufgezeichnet.")); return; }
    ziel.append(absatz("Neueste zuerst, " + zeilen.length + " von " + Format.ganz(alle.length) + "."),
      Ui.tabelle({ spalten: ["Zeit", "Futter", { titel: "Gramm", zahl: true }, { titel: "Posten", zahl: true }], zeilen: zeilen.map(({ zeit, werte }) => [Zeit.text(zeit), werte.sorte || "–", menge(werte.gramm), werte.posten === null ? "–" : String(werte.posten)]) }));
  };

  // Wie viel bis zum Höchststand fehlt und seit wann nichts mehr dazukam
  const zuwachsText = (k, zeilen, punkte) => {
    const aus = [], letzte = zeilen.filter((z) => z.werte.punkte !== null).pop(), mitKoenigin = zeilen.filter((z) => z.werte.koeniginnen !== null).pop();
    const max = letzte && k.art ? Arten.max(k.art, mitKoenigin ? mitKoenigin.werte.koeniginnen : 1, Seite.server === "s") : null;
    if (max && max.punkte !== null) {
      const rest = max.punkte - letzte.werte.punkte;
      aus.push(rest > 0 ? "Bis zum Maximum von " + Format.ganz(max.punkte) + " Punkten fehlen " + Format.ganz(Math.ceil(rest)) + "." : "Das Maximum von " + Format.ganz(max.punkte) + " Punkten ist erreicht.");
    }
    let still = 0, i = punkte.length - 1;
    for (; i >= 0 && punkte[i][1] <= 0; i--) still += punkte[i][2];
    if (still >= 2) {
      const stunden = still * takt() / 60;
      aus.push((i < 0 ? "Im ganzen Zeitraum" : "Seit " + Format.dez(stunden, stunden < 10 && stunden % 1 ? 1 : 0) + " h") + " ohne Zuwachs (" + Format.ganz(still) + " Ticks).");
    }
    return aus.join(" ");
  };

  const kolonie = (ziel, id) => {
    const alle = Reihen.kolonien(), k = alle.find((x) => x.id === id);
    if (!k) {
      ziel.append(Ui.hinweis("Zur Kolonie " + id + " gibt es keinen Verlauf.", "warn"));
      kolonienListe(ziel);
      return;
    }
    const wahl = [...alle].sort((a, b) => b.aktiv - a.aktiv || nameVon(a).localeCompare(nameVon(b), "de") || a.id - b.id);
    const zeitspanne = spanne(raum, k.aktiv ? null : k.bis * MINUTE), ticks = inTicks(zeitspanne);
    let zeilen = null, details = null;
    const lies = () => zeilen || (zeilen = Reihen.lies("kolonie", { id, ...ticks }));
    const liesDetail = () => details || (details = Reihen.lies("detail", { id, ...ticks }));
    const letzte = Reihen.lies("kolonie", { id, ab: k.bis, bis: k.bis })[0], w = letzte ? letzte.werte : {}, platz = Dom.bau("div", {});
    const brut = (z) => (z.werte.eier === null || z.werte.larven === null || z.werte.puppen === null ? null : z.werte.eier + z.werte.larven + z.werte.puppen);
    // Was der erste und der zweite Balken bedeuten, hängt an der Art: Körnersammler haben einen Vorrat statt Hunger, Pilzzüchter einen Pilz
    const koerner = w.koerner != null, pilz = w.pilz != null;
    const hunger = [!koerner && { name: "Zucker", feld: "hungerZucker", farbe: GRUEN }, !pilz && { name: "Protein", feld: "hungerProtein", farbe: ORANGE }].filter(Boolean);
    const vorrat = (titel, feld, farbe) => diagramm({ titel: titel + " (100 % ist gut)", hoehe: 180, kennzahlen: true, daten: () => ({ reihen: [{ name: "", farbe, punkte: punkteVon(lies(), feld) }], text: mit(prozent, "%"), von: 0, bisWert: 100 }) });

    ziel.append(
      Ui.feld({ titel: "Kolonie", art: "wahl", wert: id, wahl: wahl.map((x) => [x.id, nameVon(x) + " (" + x.id + ")" + (x.aktiv ? "" : ", ehemalig")]), beim(neu) { location.href = Rahmen.adresse("verlauf", "kolonie", neu); } }),
      Dom.bau("h3", { class: "myr-h" }, nameVon(k) + " (Nummer " + id + ")"),
      absatz(Format.ganz(w.arbeiterinnen) + " Arbeiterinnen · " + Format.ganz(w.punkte) + " Punkte · zuletzt gemessen " + Zeit.kurz(k.bis * MINUTE)),
      k.aktiv ? "" : absatz(Ui.marke("warn", "ehemalig"), " Der Zeitraum endet mit der letzten Messung."),
      zeitraum(raum, waehle), platz,
      diagramm({ titel: "Arbeiterinnen", kennzahlen: true, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(lies(), "arbeiterinnen") }] }) }),
      diagramm({ titel: "Punkte", kennzahlen: true, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(lies(), "punkte"), farbe: BLAU }] }) }),
      diagramm({ titel: "Punktezuwachs je Tick", kennzahlen: true, daten() { const reihe = zuwachs(lies()); return { reihen: [reihe], text: eins, null0: true, ...nullDabei(reihe.punkte) }; }, unten: () => zuwachsText(k, lies(), jeTick(lies())) }),
      diagramm({ titel: "Brut", daten: () => ({ reihen: [["Eier", "eier", GELB], ["Larven", "larven", BLAU], ["Puppen", "puppen", LILA]].map(([name, feld, farbe]) => ({ name, farbe, punkte: punkteVon(lies(), feld) }))
        .concat({ name: "Gesamt", farbe: GRUEN, punkte: lies().map((z) => [z.tick * MINUTE, brut(z)]) }) }) }),
      hunger.length ? diagramm({ titel: hunger.length > 1 ? "Hunger" : "Hunger auf " + hunger[0].name, hoehe: 180, daten: () => ({ reihen: hunger.map(({ name, feld, farbe }) => ({ name, farbe, punkte: punkteVon(lies(), feld) })), text: mit(prozent, "%") }) }) : "",
      koerner ? vorrat("Körnervorrat", "koerner", GELB) : "",
      pilz ? vorrat("Pilz", "pilz", LILA) : "",
      diagramm({ titel: "Ausbruchschutz", hoehe: 180, kennzahlen: true, leer: "Im gewählten Zeitraum noch keine Werte. Sie kommen aus der Aufzeichnung „Futter, Ausbruchschutz, Belegung“.",
        daten: () => ({ text: mit(prozent, "%"), von: 0, bisWert: 100, reihen: [{ name: "", farbe: BLAU, punkte: liesDetail().map((z) => [z.tick * MINUTE, z.werte.schutz, z.werte.schutzArt]),
          text: (wert, p) => prozent(wert) + " %" + (p && p[2] ? " " + p[2] : "") }] }) }),
      klappe("tabelle", "Einzelne Messungen ansehen und löschen", kolonieTabelle(k)),
      klappe("fuetterungen", "Fütterungen", fuetterungen(k)),
      Dom.bau("div", { class: "myr-leiste" }, Ui.knopf("Als Tabelle speichern (CSV)", () => { try { ladeCsv(k); } catch (err) { Meldung.fehler("Verlauf als CSV", err); } }),
        k.aktiv ? null : vergissKnopf(k, platz, () => { location.href = Rahmen.adresse("verlauf", "kolonie"); })));
  };
  const nullDabei = (punkte) => { let von = 0, bis = 0; for (const [, w] of punkte) { von = Math.min(von, w); bis = Math.max(bis, w); } return von < bis ? { von, bisWert: bis } : {}; };

  // ==================== Lager ====================
  // Was die Tabelle der Sorten nicht kennt, wird nach dem Namen einsortiert, sonst als Protein: Neue Sorten waren bisher Futtertiere
  const artNachName = (n) => (/(körner|samen)$/i.test(n) ? "Körner" : /blätter$/i.test(n) ? "Blätter" : "Protein");
  const GRUPPEN = [["Zuckerhaltig", "Zucker", GELB], ["Protein", "Protein", ORANGE], ["Körner", "Körner", LILA], ["Blätter", "Blätter", GRUEN]];
  const gewicht = (hoechstens) => (hoechstens >= 5000 ? { text: (g) => Format.dez(g / 1000, g >= 100000 ? 0 : 1) + " kg" } : { text: mit(Format.ganz, "g") });
  const hoechster = (reihen) => { let m = 0; for (const r of reihen) for (const p of r.punkte) m = Math.max(m, p[1] || 0); return m; };

  const lager = (ziel) => {
    const ticks = inTicks(spanne(raum));
    let futter = null, zubehoer = null, gruppen = null;
    const liesFutter = () => futter || (futter = Reihen.lies("lager.futter", ticks)), liesZubehoer = () => zubehoer || (zubehoer = Reihen.lies("lager.zubehoer", ticks));
    const namen = (abschnitte) => [...new Set(abschnitte.flatMap((z) => Object.keys(z.werte)))];
    const gruppeVon = (name) => {
      if (!gruppen) { const arten = new Set(GRUPPEN.map((g) => g[0])); gruppen = new Map(namen(liesFutter()).map((n) => { const f = Futter.finde(n); return [n, f && arten.has(f.art) ? f.art : artNachName(n)]; })); }
      return gruppen.get(name);
    };
    // Eine Linie je Name, größter Bestand zuerst. Was in einem Stand nicht vorkommt, war nicht da.
    const jeName = (abschnitte, liste) => liste.map((name) => ({ name, punkte: ausStand(abschnitte, (w) => (hat(w, name) ? w[name] : 0)) }))
      .map((r) => ({ ...r, max: hoechster([r]) })).filter((r) => r.max > 0).sort((a, b) => b.max - a.max).map((r, i) => ({ ...r, farbe: PALETTE[i % PALETTE.length] }));
    const summe = (w, gruppe) => { let s = 0; for (const n of Object.keys(w)) if (gruppeVon(n) === gruppe) { if (w[n] === null) return null; s += w[n]; } return s; };
    const leer = "Im gewählten Zeitraum kein Bestand.";
    if (!Reihen.letzte("lager.futter", null, 1).length && !Reihen.letzte("lager.zubehoer", null, 1).length) {
      ziel.append(absatz("Noch kein Lagerbestand aufgezeichnet. Dafür muss ", optionLink("rec_lager", "Lagerbestand"), " eingeschaltet sein."));
      return;
    }
    ziel.append(zeitraum(raum, waehle),
      diagramm({ titel: "Futtervorrat nach Art", leer, daten() {
        const reihen = GRUPPEN.map(([art, name, farbe]) => ({ name, farbe, punkte: ausStand(liesFutter(), (w) => summe(w, art)) }));
        return { reihen, von: 0, ...gewicht(hoechster(reihen)) };
      }, unten() {
        const z = liesFutter()[liesFutter().length - 1];
        return z ? "Zuletzt: " + GRUPPEN.map(([art, name]) => { const g = summe(z.werte, art); return name + " " + (g === null ? "–" : Format.dez(g / 1000, 1) + " kg"); }).join(" · ") : null;
      } }),
      ...GRUPPEN.map(([art, name]) => diagramm({ titel: name + " nach Sorte", leer, daten() {
        const reihen = jeName(liesFutter(), namen(liesFutter()).filter((n) => gruppeVon(n) === art));
        return { reihen, von: 0, ...gewicht(hoechster(reihen)) };
      } })),
      diagramm({ titel: "Zubehör (Stück)", leer, daten: () => ({ reihen: jeName(liesZubehoer(), namen(liesZubehoer())), von: 0 }) }));
  };

  // ==================== Außerhalb der eigenen Seite ====================
  // Geld und Punkte im Seitenkopf werden Links zum Verlauf. Mit Maus oder Tastatur erscheint dabei eine kleine Kurve.
  let fenster = null;
  const zu = () => { if (fenster) { Dom.weg(fenster); fenster = null; } };
  const kleineKurve = (link, feld, titel, text) => {
    zu();
    const liesSeit = (ab) => punkteVon(Reihen.lies("konto", ab ? { ab: Math.ceil(ab / MINUTE) } : {}), feld).filter((p) => p[1] !== null);
    let punkte = liesSeit(Zeit.jetzt() - 7 * TAG);
    if (punkte.length < 2) punkte = liesSeit(0);
    const bild = Dom.bau("div", {});
    fenster = Dom.bau("div", { class: "myr-kurvenfenster" }, Dom.bau("b", {}, titel), bild);
    document.body.append(fenster);
    if (Diagramm.linien(bild, { reihen: [{ name: "", punkte }], klein: true, hoehe: 80, text, titel, luecke: LUECKE })) {
      const werte = punkte.map((p) => p[1]);
      let von = Infinity, bis = -Infinity;
      for (const w of werte) { von = Math.min(von, w); bis = Math.max(bis, w); }
      fenster.append(Dom.bau("div", {}, "Min " + text(von) + " · Max " + text(bis)), Dom.bau("div", {}, "Zuletzt " + text(werte[werte.length - 1])),
        Dom.bau("div", { class: "myr-leise" }, Zeit.text(punkte[0][0]) + " bis " + Zeit.text(punkte[punkte.length - 1][0])), Dom.bau("div", { class: "myr-leise" }, "Klick: Verlauf"));
    } else bild.append("Noch zu wenige Messungen. Einschalten unter Daten: „Geld, Punkte, Ticklänge“.");
    const r = link.getBoundingClientRect(), b = fenster.getBoundingClientRect();
    fenster.style.left = Math.max(4, Math.min(r.left, document.documentElement.clientWidth - b.width - 4)) + window.scrollX + "px";
    fenster.style.top = r.bottom + 4 + window.scrollY + "px";
  };
  const kopf = () => {
    const status = document.getElementById("status");
    if (!status || !Seite.angemeldet || Dom.eins(".myr-kurve", status)) return;
    const texte = document.createTreeWalker(status, NodeFilter.SHOW_TEXT), da = [];
    while (texte.nextNode()) da.push(texte.currentNode);
    for (const [muster, feld, titel, text] of [[/^\s*Geld:/, "geld", "Geld", Format.euro], [/^\s*Punkte:/, "punkte", "Punkte", Format.ganz]]) {
      const n = da.find((x) => muster.test(x.nodeValue) && !x.parentElement.closest("#message,#error,#headercountdown,script,a"));
      if (!n) { Meldung.fehler("Kurven bei Geld und Punkten", new Error(titel + " im Seitenkopf nicht gefunden")); continue; }
      const link = Dom.bau("a", { class: "myr-kurve", "data-myr-huelle": true, href: Rahmen.adresse("verlauf") });
      n.replaceWith(link);
      link.append(n);
      const zeige = () => { try { kleineKurve(link, feld, titel, text); } catch (err) { zu(); Meldung.fehler("Kurven bei Geld und Punkten", err); } };
      link.addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") zeige(); });
      link.addEventListener("pointerleave", zu);
      link.addEventListener("focus", () => { if (link.matches(":focus-visible")) zeige(); });
      link.addEventListener("blur", zu);
      link.addEventListener("click", zu);
    }
  };
  // Link zum Verlauf bei jeder Kolonie, in der Übersicht und in der Einzelansicht
  const links = () => {
    const einzeln = Seite.art === "kolonie" ? LeseKolonie(document) : null;
    for (const k of einzeln ? [einzeln] : Seite.art === "uebersicht" ? LeseUebersicht(document) || [] : []) {
      if (!k.id || !k.el || Dom.eins(".myr-verlauf-link", k.el)) continue;
      const anschauen = Dom.mitText("a", /^Formicarium anschauen$/, k.el)[0], tabelle = k.zellen.punkte && k.zellen.punkte.closest("table"), anker = anschauen || tabelle;
      if (!anker) { Meldung.fehler("Link zum Verlauf einer Kolonie", new Error("kein Platz gefunden")); continue; }
      anker.after(Dom.bau("div", { class: "myr-verlauf-link" }, Dom.bau("a", { href: Rahmen.adresse("verlauf", "kolonie", k.id) }, "Verlauf")));
    }
  };

  Register.funktion({
    schluessel: "verlauf",
    titel: "Verlauf mit Diagrammen", kurz: "Kurven bei Geld und Punkten, Seite „Verlauf“",
    mehr: "Eigene Seite mit Diagrammen aus den aufgezeichneten Werten: Geld, Punkte und Ticklänge, jede Kolonie mit Arbeiterinnen, Punkten, Brut, Hunger und Ausbruchschutz, dazu der Futtervorrat. Einzelne falsche Messungen lassen sich dort löschen und ehemalige Kolonien vergessen. "
      + "Bei jeder Kolonie steht ein Link „Verlauf“. Fährst du oben auf der Seite mit der Maus über Geld oder Punkte, erscheint eine kleine Kurve der letzten sieben Tage; ein Klick öffnet den Verlauf.",
    reiter: "daten", gruppe: "Ansehen", hinweis: ["rec_kolonien", "rec_konto"], seiten: "*", rang: 60, alt: "eba_enable_history_charts",
    start() {
      stil();
      Rahmen.anmelden({
        name: "verlauf", titel: "Verlauf", rang: 20,
        reiter: [["ueberblick", "Überblick"], ["kolonie", "Kolonien"], ["lager", "Lager"]],
        zeige(ziel, { reiter, teile, frisch }) {
          if (frisch) { messzeilen = 30; koloniezeilen = 60; }
          if (reiter === "lager") lager(ziel);
          else if (reiter !== "kolonie") ueberblick(ziel);
          else if (teile[1]) kolonie(ziel, teile[1]);
          else kolonienListe(ziel);
        }
      });
      kopf();
      links();
    },
    erneut() { kopf(); links(); }
  });

  return { zeitraum, spanne, diagramm };
})();
