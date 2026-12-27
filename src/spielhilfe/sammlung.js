// Reiter "Sammlung": Arten abhaken (open → ready → active → done), Vorschläge aus den eigenen Daten, Text fürs Spielerprofil.
// Gespeichert wird im Zustand "sammlung" (Art → offen, bereit, aktiv, fertig), getrennt nach Server. Ohne Eintrag gilt "open".
const HilfeSammlung = (() => {
  const { el, tag } = Hilfe;
  const STATI = ["open", "ready", "active", "done"], GESPEICHERT = ["offen", "bereit", "aktiv", "fertig"];
  const HEISST = { open: "noch nichts", ready: "Ameise im Lager", active: "Kolonie aufgestellt", done: "Kolonie ausgewachsen" };
  const TAG = 86400000;
  const stand = { ohneFertig: false, meldung: "", vorschau: null, text: "", optionen: false };

  const status = () => { const z = Zustand.lies("sammlung"); return (art) => STATI[Math.max(0, GESPEICHERT.indexOf(z[art]))]; };
  const setze = (art, st) => Zustand.setze("sammlung", art, GESPEICHERT[STATI.indexOf(st)]);
  const hoeher = (a, b) => STATI.indexOf(a) > STATI.indexOf(b);

  // ---- Was aus den Daten folgt: Art → [Status, Grund]. Der höchste Schritt gewinnt; gesetzt wird hier nichts.
  function sammler() {
    const map = new Map();
    return { map, merke: (name, st, grund) => {
      const a = Arten.finde(name || "");
      if (a && (!map.has(a.name) || hoeher(st, map.get(a.name)[0]))) map.set(a.name, [st, grund]);
    } };
  }
  const ausProfil = (s, profil) => {
    profil.kolonien.forEach((art) => s.merke(art, "active", "Formicarium laut Profil"));
    profil.ausgewachsen.forEach((art) => s.merke(art, "done", "Abzeichen"));
  };
  const profilSchluessel = () => "myr:geraet:profil_" + Seite.server;
  const gemerktesProfil = () => { try { return JSON.parse(Manager.lies(profilSchluessel(), "")) || null; } catch { return null; } };

  // Arten im Lager laut letzter Aufzeichnung, mit dem Zeitpunkt, bis zu dem sie galt
  function lagerArten() {
    const letzte = Reihen.letzte("lager.ameisen", null, 1)[0];
    return letzte ? { zeit: (letzte.bis ?? letzte.tick) * 60000, arten: Object.keys(letzte.werte) } : { zeit: 0, arten: [] };
  }
  // Aufgestellte Kolonien mit dem letzten bekannten Stand; ehemalige kennzeichnet "aktiv: false", ohne Angabe zählt sie
  const kolonien = () => Reihen.kolonien().filter((k) => k.aktiv !== false).map((k) => { const l = Reihen.letzte("kolonie", k.id, 1)[0]; return { art: k.art, ...(l ? l.werte : {}) }; });

  function vorschlaege() {
    const s = sammler(), p = gemerktesProfil();
    lagerArten().arten.forEach((art) => s.merke(art, "ready", "im Lager"));
    // Abzeichen bleiben, Kolonien können seitdem verkauft sein
    if (p) ausProfil(s, { ausgewachsen: p.ausgewachsen, kolonien: Zeit.jetzt() - p.zeit <= TAG ? p.kolonien : [] });
    kolonien().forEach((k) => {
      s.merke(k.art, "active", "Kolonie aktiv");
      const m = k.arbeiterinnen != null && Arten.max(k.art, k.koeniginnen, Seite.server === "s");
      if (m && m.arbeiterinnen && k.arbeiterinnen >= m.arbeiterinnen) s.merke(k.art, "done", "ausgewachsen");
    });
    return s.map;
  }

  // Nur auf Knopfdruck: eigenes Profil holen und das Lager, falls der letzte Stand älter als zwei Ticks ist
  async function einlesen() {
    const kopf = LeseStatus(document), gemerkt = gemerktesProfil(), id = (kopf && kopf.id) || (gemerkt && gemerkt.id);
    if (!id) throw new Error("Eigene Spieler-ID nicht gefunden (Link zum Profil im Seitenkopf).");
    const lager = lagerArten(), frisch = Zeit.jetzt() - lager.zeit <= 2 * Zeit.tick().minuten * 60000;
    const aufgabe = Meldung.aufgabe("sammlung", "Sammlung", frisch ? 1 : 2);
    aufgabe.start();
    let hinweis = "";
    try {
      const p = LeseProfil(await Abruf.seite("/profil.php?id=" + id));
      if (!p) throw new Error("Das eigene Profil konnte nicht gelesen werden (nicht angemeldet oder keine Verbindung).");
      const profil = { zeit: Zeit.jetzt(), id, ausgewachsen: p.ausgewachsen, kolonien: p.kolonien.map((k) => k.art) };
      Manager.setze(profilSchluessel(), JSON.stringify(profil));
      aufgabe.schritt(true);
      let arten = lager.arten;
      if (!frisch) {
        const l = LeseLager(await Abruf.seite("/ameisenzimmer.php?cat=2").catch(() => null));
        if (l && l.ameisen) arten = l.ameisen.filter((a) => a.koeniginnen + a.arbeiterinnen > 0).map((a) => a.art);
        else hinweis = "Lager nicht abrufbar, letzter bekannter Stand verwendet.";
        aufgabe.schritt(!hinweis);
      }
      const s = sammler(), jetzt = status();
      arten.forEach((art) => s.merke(art, "ready", "im Lager"));
      ausProfil(s, profil);
      aufgabe.ende(true);
      return { hinweis, neu: [...s.map].filter(([art, [st]]) => hoeher(st, jetzt(art))) };
    } catch (err) {
      aufgabe.ende(false);
      throw err;
    }
  }

  // ---- Text fürs Spielerprofil. Die Einstellungen gelten nur auf diesem Gerät.
  const OPTIONEN = "myr:geraet:sammlung_text";
  const VORGABE = {
    fmt: { open: { b: false, i: false }, ready: { b: true, i: false }, active: { b: true, i: false }, done: { b: false, i: false } },
    shop: { mode: "st", st: { open: true, ready: true, active: true, done: false } },
    hid: { mode: "on", st: { open: true, ready: true, active: true, done: true } },
    disc: true, date: false
  };
  // Gespeichertes über die Vorgabe legen; was nicht denselben Typ hat, zählt nicht
  const ueber = (vorgabe, neu) => Object.fromEntries(Object.entries(vorgabe).map(([k, v]) => {
    const n = neu && neu[k];
    return [k, typeof v === "object" ? ueber(v, n) : k === "mode" ? (["on", "off", "st"].includes(n) ? n : v) : typeof n === typeof v ? n : v];
  }));
  function optionen() { let roh = null; try { roh = JSON.parse(Manager.lies(OPTIONEN, "")); } catch { /* nie gespeichert */ } return ueber(VORGABE, roh); }
  const zeigt = (o, was, st) => o[was].mode === "on" || (o[was].mode === "st" && o[was].st[st]);
  function nurBei(o, was) {
    const an = STATI.filter((st) => o[was].st[st]);
    return o[was].mode !== "st" || an.length === 4 ? "" : " (nur bei " + (an.length === 3 ? "nicht " + STATI.find((st) => !o[was].st[st]) : an.join(", ")) + ")";
  }

  // Die Profilschrift ist proportional, und das Spiel fasst normale Leerzeichen zusammen. Deshalb wird die Lücke hinter dem Namen
  // pixelgenau mit breiten (U+2002) und schmalen Leerzeichen (U+2009, U+200A) gefüllt; gemessen wird mit der Schrift des Spiels.
  const LUECKEN = ["\u2002", "\u2009", "\u200a"], ZIFFERNBREIT = "\u2007";
  function messer() {
    const c = document.createElement("canvas").getContext("2d");
    if (!c || !c.measureText) return null;
    const s = getComputedStyle(Dom.eins("#text") || document.body);
    c.font = [s.fontStyle, s.fontWeight, s.fontSize, s.fontFamily].join(" ");
    return (t) => c.measureText(t).width;
  }
  const luecke = (px, breite) => LUECKEN.map((z, i) => {
    const w = breite(z);
    if (!(w > 0)) return "";
    const n = Math.max(0, i === LUECKEN.length - 1 ? Math.round(px / w) : Math.floor(px / w));
    px -= n * w;
    return z.repeat(n);
  }).join("");

  function profiltext() {
    const o = optionen(), st = status(), arten = Arten.alle(), breite = messer(), laenge = breite || ((t) => t.length), max = Math.max(...arten.map((a) => laenge(a.name)));
    const zeile = (a) => {
      const s = st(a.name), f = o.fmt[s], rest = max - laenge(a.name);
      let t = f.i ? "[i]" + s + "[/i]" : s;
      if (f.b) t = "[b]" + t + "[/b]";
      return a.name + (breite ? luecke(rest, breite) : ZIFFERNBREIT.repeat(rest)) + " | " + t + (a.versteckt && zeigt(o, "hid", s) ? " [i]HIDDEN[/i]" : "") + (a.verkauf && zeigt(o, "shop", s) ? " [i]Shop[/i]" : "");
    };
    const aus = [1, 2, 3].flatMap((g) => ["== " + Arten.GRUPPEN[g] + "e Arten ==", ...arten.filter((a) => a.gruppe === g).map(zeile), ""]);
    aus.push("[center][b]open[/b] --[i](Ameise im Lager)[/i]--> [b]ready[/b] --[i](Kolonie aufgestellt)[/i]--> [b]active[/b] --[i](Kolonie ausgewachsen)[/i]--> [b]done[/b][/center]");
    const dazu = [["hid", "Hidden: Muss selbst gefangen werden"], ["shop", "Shop: Kann im Shop gekauft werden"]].filter(([was]) => o.disc && STATI.some((s) => zeigt(o, was, s))).map(([was, t]) => t + nurBei(o, was));
    if (dazu.length) aus.push("", ...dazu);
    if (o.date) aus.push("", "[center]Stand vom " + new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) + "[/center]");
    return aus.join("\n");
  }

  // ---- Anzeige
  const statusKnopf = (art, st) => {
    const k = Dom.bau("button", { type: "button", class: "myr-status myr-" + st, "aria-label": art + ": " + st }, (st === "done" ? "✓ " : "") + st);
    k.addEventListener("click", () => {
      setze(art, STATI[(STATI.indexOf(st) + 1) % 4]);
      zeichneNeu(art);
    });
    return Ui.tip(k, HEISST[st] + "\nKlick: nächster Status");
  };
  // Der Reiter zeigt "done"-Zahl und Vorschläge, deshalb ganz neu zeichnen; der Fokus bleibt bei der Art
  function zeichneNeu(art) {
    Rahmen.neu();
    const k = art && Dom.alle(".myr-sammlung [data-myr-name]").find((z) => z.dataset.myrName === art);
    if (k) k.querySelector("button").focus({ preventScroll: true });
  }

  function vorschau() {
    if (!stand.vorschau) return null;
    const liste = stand.vorschau, n = liste.length + " Änderung" + (liste.length === 1 ? "" : "en");
    if (!liste.length) return Ui.hinweis("Keine Änderungen: Der Stand ist schon aktuell.");
    const fertig = (meldung) => { stand.vorschau = null; stand.meldung = meldung; Rahmen.neu(); };
    return Ui.hinweis(el("div", "", el("b", "", n + " übernehmen?"), Hilfe.liste(liste.map(([art, [st, grund]]) => [art + " → ", el("b", "", st), el("small", "", " (" + grund + ")")])),
      el("p", "myr-klein", "Höhere Stati, die du selbst gesetzt hast, werden nie herabgestuft."),
      el("div", "myr-leiste", Ui.knopf("Übernehmen", () => { liste.forEach(([art, [st]]) => setze(art, st)); fertig(n + " übernommen."); }, { art: "haupt" }), Ui.knopf("Verwerfen", () => fertig("")))), "merk");
  }

  function optionenFeld() {
    const o = optionen(), sichern = () => { Manager.setze(OPTIONEN, JSON.stringify(o)); Rahmen.neu(); };
    const haken = (ziel, feld, text, aus) => {
      const h = Dom.bau("input", { type: "checkbox" });
      h.checked = ziel[feld]; h.disabled = !!aus;
      h.addEventListener("change", () => { ziel[feld] = h.checked; sichern(); });
      return el("label", "myr-haken", h, " " + text);
    };
    return el("div", "", el("p", "", el("b", "", "Markierung des Zustands"), Ui.frage("[b] = fett, [i] = kursiv; beide zusammen sind möglich.")),
      Hilfe.werte(STATI.map((st) => [st, haken(o.fmt[st], "b", "[b]"), haken(o.fmt[st], "i", "[i]")])),
      [["shop", "Shop anzeigen"], ["hid", "Hidden anzeigen"]].map(([was, titel]) => el("div", "",
        Ui.feld({ titel, art: "wahl", wert: o[was].mode, wahl: [["on", "immer an"], ["off", "immer aus"], ["st", "je Zustand"]], beim: (w) => { o[was].mode = w; sichern(); } }),
        STATI.map((st) => haken(o[was].st, st, st, o[was].mode !== "st")))),
      el("div", "", haken(o, "disc", "Erklärzeilen zu Shop/Hidden unter dem Text")), el("div", "", haken(o, "date", "Zeile „Stand vom <Datum>“ unten")),
      Ui.knopf("Optionen zurücksetzen", () => { Manager.setze(OPTIONEN, JSON.stringify(VORGABE)); Rahmen.neu(); }));
  }

  function zeige(ziel) {
    Dom.stil("myr-hilfe-sammlung", `
.myr-arten{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:3px 10px}
.myr-arten>div{display:flex;align-items:center;flex-wrap:wrap;gap:2px 7px;padding:2px 0}
.myr-status{appearance:none;display:inline-block;min-width:66px;border-radius:10px;border:1px solid var(--m-rand);padding:2px 8px;margin:0;font:12px/1.4 Verdana,Arial,sans-serif;text-align:center;background:var(--m-tief);color:var(--m-leise)}
button.myr-status{cursor:pointer}span.myr-status{min-width:0;padding:0 7px}
.myr-status.myr-ready{background:#6b5200;color:var(--m-merk);border-color:#c9a800}.myr-status.myr-active{background:#1c6a35;color:#b6f5c6;border-color:var(--m-akzent)}
.myr-status.myr-done{background:var(--m-akzent);color:var(--m-auf-akzent);border-color:var(--m-akzent);font-weight:bold}
.myr-vorschlag{appearance:none;background:none;border:1px dashed #c9a800;border-radius:10px;color:var(--m-merk);padding:1px 8px;margin:0;font:11px/1.4 Verdana,Arial,sans-serif;cursor:pointer}
.myr-haken{display:inline-flex;align-items:center;gap:3px;margin:2px 12px 2px 0;cursor:pointer}.myr-gross{font-size:15px;color:#fff}
@media (max-width: 959px){button.myr-status,.myr-vorschlag{min-height:40px;border-radius:20px;min-width:80px}.myr-haken{min-height:40px}.myr-haken input{width:20px;height:20px}}`);
    const st = status(), arten = Arten.alle(), vor = vorschlaege(), o = optionen(), zaehle = (s) => arten.filter((a) => st(a.name) === s).length, fertig = zaehle("done");
    const muster = (s) => el("span", "myr-status myr-" + s, (s === "done" ? "✓ " : "") + s);
    const lesen = Ui.knopf("Alle Stati einlesen", async () => {
      lesen.disabled = true;
      stand.vorschau = null; meldung.textContent = "Lese Profil und Lager …";
      try { const r = await einlesen(); stand.vorschau = r.neu; stand.meldung = r.hinweis; } catch (err) { stand.meldung = err.message; }
      if (ziel.isConnected && ziel.contains(meldung)) Rahmen.neu();
    });
    const meldung = Dom.bau("span", { class: "myr-klein", role: "status" }, stand.meldung);
    const kasten = Ui.karte(null, el("div", "", el("b", "myr-gross", fertig + " / " + arten.length + " done"), " · " + zaehle("active") + " active · " + zaehle("ready") + " ready · " + zaehle("open") + " open"),
      el("div", "myr-balken", Dom.bau("span", { style: "width:" + Math.round(100 * fertig / arten.length) + "%" })),
      el("p", "myr-klein", muster("open"), " –(Ameise im Lager)→ ", muster("ready"), " –(Kolonie aufgestellt)→ ", muster("active"), " –(Kolonie ausgewachsen)→ ", muster("done")),
      Hilfe.absatz("Klick auf den Status schaltet weiter; gestrichelte Vorschläge aus Lager, Kolonien und Statistik werden erst mit einem Klick übernommen. Gespeichert wird getrennt für den " + (Seite.server === "s" ? "Speedserver" : "Normalserver") + "."),
      el("div", "myr-leiste", Hilfe.umschalter(stand, "ohneFertig", "done ausblenden"), lesen, meldung), vorschau() || "");
    const gruppen = [1, 2, 3].flatMap((g) => {
      const liste = arten.filter((a) => a.gruppe === g);
      return [Hilfe.titel(Arten.GRUPPEN[g], el("small", "", " (" + liste.filter((a) => st(a.name) === "done").length + " / " + liste.length + ")")),
        el("div", "myr-arten", liste.filter((a) => !stand.ohneFertig || st(a.name) !== "done").map((a) => {
          const s = st(a.name), v = vor.get(a.name), zeile = el("div", "", statusKnopf(a.name, s), el("span", s === "done" ? "myr-leise" : "", a.name),
            a.versteckt && Ui.tip(tag("versteckt", "versteckt"), "Diese Art steht im Lexikon erst, nachdem man sie gefunden hat."), a.verkauf && zeigt(o, "shop", s) && tag("Shop", "shop"));
          if (v && hoeher(v[0], s)) {
            const k = Dom.bau("button", { type: "button", class: "myr-vorschlag" }, "→ " + v[0] + " (" + v[1] + ")");
            k.addEventListener("click", () => { setze(a.name, v[0]); zeichneNeu(a.name); });
            zeile.append(Ui.tip(k, "Vorschlag übernehmen: " + HEISST[v[0]]));
          }
          zeile.dataset.myrName = a.name;
          return zeile;
        }))];
    });
    const feld = Dom.bau("textarea", { class: "myr-eingabe", rows: 10, readonly: "", placeholder: "Hier erscheint der Text", "aria-label": "Text für das Spielerprofil" });
    feld.value = stand.text;
    feld.addEventListener("click", () => feld.select());
    ziel.append(el("div", "myr-sammlung", kasten, gruppen, Hilfe.titel("Fürs Spielerprofil ausgeben"), Ui.karte(null,
      Hilfe.absatz("Text mit BBCode für das Profil (erlaubt sind dort nur [b], [i] und [center]); eine Zeile je Art. Ausrichtung für die Spielschrift berechnet; in anderen Schriften leicht versetzt."),
      feld, Ui.klappe("Optionen", optionenFeld(), { offen: stand.optionen, beim: (auf) => { stand.optionen = auf; } }),
      Ui.knopf("Als Text ausgeben (BBCode)", () => { stand.text = feld.value = profiltext(); feld.select(); }, { art: "haupt" }))));
  }
  const kurz = () => { const st = status(), a = Arten.alle(); return a.filter((x) => st(x.name) === "done").length + "/" + a.length; };
  return { zeige, kurz };
})();
