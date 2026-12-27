// Gemeinsames aller Reiter der Spielhilfe: Schreibweisen, Bilder, Filterleisten, sortierbare Tabellen und der Stil.
// Was man einstellt (Filter, Sortierung, offene Karten), merkt sich jeder Reiter in "stand", bis die Seite neu geladen wird.
const Hilfe = (() => {
  const CSS = `
.myr-chip{appearance:none;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-linie);border-radius:12px;padding:3px 10px;margin:0;font:inherit;font-size:12px;cursor:pointer}
.myr-chip:hover{border-color:var(--m-akzent)}
.myr-chip[aria-pressed=true]{background:var(--m-akzent);color:var(--m-auf-akzent);border-color:var(--m-akzent)}
.myr-filter{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:0 0 9px}
.myr-filter>span{color:var(--m-leise);font-size:12px;margin-right:2px}
.myr-klein{font-size:12px;color:var(--m-leise)}
.myr-seite p.myr-klein{margin:4px 0 8px}
:where(.myr-seite) small{font-size:11px;color:var(--m-leise)}
.myr-liste{margin:4px 0 8px;padding:0 0 0 18px;list-style:disc}
.myr-liste li{margin:3px 0}
.myr-hilfe-tag{display:inline-block;font-size:11px;line-height:1.5;border-radius:3px;padding:0 5px;margin:2px 3px 0 0;background:#2a6a3a;color:#fff;white-space:nowrap}
.myr-hilfe-tag.myr-g1{background:#2e7d4a}.myr-hilfe-tag.myr-g2{background:#7d621a}.myr-hilfe-tag.myr-g3{background:#8a3a3a}
.myr-hilfe-tag.myr-poly{background:#5a3a8a}.myr-hilfe-tag.myr-mono{background:#33556b}.myr-hilfe-tag.myr-shop{background:#2f6fa8}
.myr-hilfe-tag.myr-versteckt{background:#c9a800;color:#222}
.myr-seite .myr-hilfe-bild{flex:none;display:inline-flex;align-items:center;justify-content:center;width:72px;height:72px;object-fit:cover;border-radius:6px;border:1px solid var(--m-akzent);background:var(--m-tief);
  color:var(--m-akzent);font-size:22px;font-weight:bold}
.myr-hilfe-bild.myr-ersatz{border-style:dashed}
.myr-hilfe-kopf{display:flex;gap:9px;align-items:center;margin-bottom:6px}
.myr-hilfe-kopf>div{flex:1;min-width:0}
.myr-bildkarte .myr-hilfe-kopf{align-items:flex-start;margin:0}
.myr-seite .myr-karte .myr-tabelle td,.myr-seite .myr-karte .myr-tabelle th{padding:4px 5px}
.myr-balken{height:5px;background:var(--m-tief);border-radius:3px;margin-top:6px;overflow:hidden}
.myr-balken>span{display:block;height:100%;background:var(--m-akzent)}
.myr-seite table.myr-werte{width:100%;border-collapse:collapse;border:0;margin:0;background:none;font-size:13px}
.myr-seite .myr-werte th,.myr-seite .myr-werte td{padding:2px 3px;border:0;border-bottom:1px solid #1d4a2a;background:none;color:var(--m-text);text-align:left;vertical-align:top;font-weight:normal}
.myr-seite .myr-werte th{color:var(--m-leise);width:44%}
.myr-seite .myr-tabelle tbody tr.myr-gruppe td{background:var(--m-linie);font-weight:bold}
.myr-seite .myr-tabelle tbody tr.myr-summe td{background:#1c5a2d;font-weight:bold}
.myr-seite .myr-tabelle tbody tr td.myr-gold{background:#6b5200;color:var(--m-merk);font-weight:bold}
.myr-seite .myr-tabelle tbody tr td.myr-gruen{background:#1c6a35;color:#b6f5c6;font-weight:bold}
.myr-seite .myr-tabelle tbody tr.myr-verlust td{background:#4a1d17}
.myr-fest th:first-child,.myr-fest td:first-child{position:sticky;left:0;z-index:1}
.myr-fuss{margin:16px 0 0;text-align:center;font-size:12px;color:var(--m-leise)}
.myr-hilfe-rechts{display:inline-flex;gap:7px;align-items:center;cursor:pointer}
@media (max-width: 959px){.myr-chip{min-height:40px;border-radius:20px;padding:6px 13px;font-size:13px}.myr-werte{font-size:14px}}
`;

  // ---- Schreibweisen
  const UNBEKANNT = "unbekannt";
  let speedWerte = null; // Schalter oben rechts; ohne eigene Wahl gilt der Server, auf dem man ist
  const speed = () => speedWerte ?? Seite.server === "s";
  // höchstens "stellen" Nachkommastellen, ohne überflüssige Nullen; nichts da = Strich
  const zahl = (n, stellen = 0) => (n == null || Number.isNaN(n) ? "–" : Number(n.toFixed(stellen)).toLocaleString("de-DE", { maximumFractionDigits: stellen }));
  const euro = (n) => (n == null ? "–" : zahl(n, 2) + "\u00a0€");
  // Minuten (Normalserver) als "1 T 5:30 h"; der Speedserver braucht ein Fünftel
  const dauer = (minuten, sp = speed()) => {
    const s = Math.round(minuten * (sp ? 12 : 60)), zwei = (n) => String(n).padStart(2, "0"), tage = Math.floor(s / 86400);
    return (tage ? tage + "\u00a0T " : "") + Math.floor(s % 86400 / 3600) + ":" + zwei(Math.floor(s % 3600 / 60)) + (s % 60 ? ":" + zwei(s % 60) : "") + "\u00a0h";
  };

  // ---- Elemente. Kinder dürfen fehlen (null, false) oder Listen sein.
  const el = (tag, klasse, ...kinder) => Dom.bau(tag, klasse ? { class: klasse } : {}, ...kinder.flat(2).filter((k) => k != null && k !== false && k !== ""));
  // Fester Text mit **fett** und _kursiv_
  const satz = (text) => text.split(/(\*\*[^*]+\*\*|_[^_]+_)/).filter(Boolean).map((t) =>
    t.startsWith("**") ? el("b", "", t.slice(2, -2)) : /^_.+_$/.test(t) ? el("i", "", t.slice(1, -1)) : t);
  const absatz = (text) => el("p", "myr-klein", satz(text));
  const liste = (punkte) => el("ul", "myr-liste", punkte.map((p) => el("li", "", typeof p === "string" ? satz(p) : p)));
  const titel = (text, ...dazu) => el("h3", "myr-h", text, dazu);
  const tag = (text, art) => el("span", "myr-hilfe-tag" + (art ? " myr-" + art : ""), text);
  const karten = (...k) => el("div", "myr-karten", k);
  // Beschriftung und Wert, Zeilen dürfen fehlen
  const werte = (zeilen) => el("table", "myr-werte", el("tbody", "", zeilen.filter(Boolean).map(([name, ...wert]) => el("tr", "", el("th", "", name), el("td", "", wert)))));

  // Fehlt das Bild auf dem Server, steht sein Anfangsbuchstabe da
  const bild = (pfad, name, klasse = "myr-hilfe-bild") => {
    const b = Dom.bau("img", { class: klasse, src: pfad, alt: name, loading: "lazy" });
    b.addEventListener("error", () => b.replaceWith(el("span", klasse + " myr-ersatz", name.charAt(0).toUpperCase())));
    return b;
  };
  const bildkarte = (pfad, name, ...inhalt) => {
    const k = Ui.karte(null, el("div", "myr-hilfe-kopf", [].concat(pfad).map((p) => bild(p, name)), el("div", "", inhalt)));
    k.classList.add("myr-bildkarte");
    k.dataset.myrName = name;
    return k;
  };

  // ---- Filter. wahl: [[Wert, Text], …]; gewählt wird in stand[feld], danach zeichnet der Reiter sich neu.
  const chip = (text, an, fn) => {
    const k = Dom.bau("button", { type: "button", class: "myr-chip", "aria-pressed": String(!!an) }, text);
    k.addEventListener("click", fn);
    return k;
  };
  const auswahl = (stand, feld, wahl) => wahl.map(([wert, text]) => chip(text, stand[feld] === wert, () => { stand[feld] = wert; neu(text); }));
  const umschalter = (stand, feld, text) => chip(text, stand[feld], () => { stand[feld] = !stand[feld]; neu(text); });
  const filter = (...teile) => el("div", "myr-filter", teile);
  // Neu zeichnen und den Fokus auf dem Knopf mit derselben Beschriftung lassen
  const neu = (text) => {
    Rahmen.neu();
    const k = text && Dom.alle(".myr-inhalt button").find((b) => Dom.text(b) === text);
    if (k) k.focus({ preventScroll: true });
  };

  // ---- Tabelle, deren Sortierung in stand.sort und stand.auf steht.
  // spalten: { id, titel, tip, auf (erster Klick aufsteigend), zahl, wert(zeile), zeige(zeile) → Inhalt oder { inhalt, klasse, tip } }
  // gruppe(zeile): bei Sortierung nach der ersten Spalte stehen die Gruppen zusammen
  const tabelle = ({ stand, spalten, zeilen, gruppe, gruppenTitel }) => {
    const sp = spalten.find((s) => s.id === stand.sort), r = stand.auf ? 1 : -1, gruppiert = gruppe && sp === spalten[0];
    const nach = (a, b) => {
      const x = sp.wert(a), y = sp.wert(b);
      if (x == null || y == null) return (x == null) - (y == null); // Unbekanntes immer unten
      return r * (typeof x === "string" ? x.localeCompare(y, "de") : x - y);
    };
    const sortiert = sp ? [...zeilen].sort((a, b) => (gruppiert ? r * (gruppe(a) - gruppe(b)) : 0) || nach(a, b)) : zeilen;
    const kopf = spalten.map((s) => {
      const k = Dom.bau("button", { type: "button", class: "myr-sortierer" }, s.titel), th = el("th", s.zahl ? "myr-zahl" : "", k);
      th.scope = "col";
      if (s === sp) th.setAttribute("aria-sort", stand.auf ? "ascending" : "descending");
      k.addEventListener("click", () => { stand.auf = s === sp ? !stand.auf : !!s.auf; stand.sort = s.id; neu(s.titel); });
      if (s.tip) Ui.tip(k, s.tip);
      return th;
    });
    let davor = null;
    const koerper = sortiert.flatMap((z) => {
      const tr = el("tr", "", spalten.map((s) => {
        let c = s.zeige(z);
        if (!c || c instanceof Node || Array.isArray(c) || typeof c !== "object") c = { inhalt: c };
        const td = el("td", [s.zahl ? "myr-zahl" : "", c.klasse || ""].join(" ").trim(), c.inhalt);
        return c.tip ? Ui.tip(td, c.tip) : td;
      }));
      if (!gruppiert || gruppe(z) === davor) return [tr];
      davor = gruppe(z);
      const td = el("td", "", gruppenTitel(davor));
      td.colSpan = spalten.length;
      return [el("tr", "myr-gruppe", td), tr];
    });
    // Beim Neuzeichnen nach einem Klick soll die Tabelle seitlich stehen bleiben, wo sie war
    const rolle = el("div", "myr-rolle myr-fest", el("table", "myr-tabelle", el("thead", "", el("tr", "", kopf)), el("tbody", "", koerper)));
    rolle.addEventListener("scroll", () => { stand.links = rolle.scrollLeft; });
    queueMicrotask(() => { rolle.scrollLeft = stand.links || 0; });
    return rolle;
  };

  // ---- Behausung einer Art in Worten (Reiter Ameisen und Vergleich)
  const plaetze = (n) => zahl(n, 1) + (n === 1 ? " Regalplatz" : " Regalplätze");
  function behausungTip(g) {
    const wort = g.becken ? "Nestbecken" : "Nest";
    const kleiner = (was, k) => k && "Nächstkleineres " + was + ": " + k.name + " reicht bis " + zahl(k.ab75) + " Arbeiterinnen (75 %) bzw. " + zahl(k.voll) + " (100 %).";
    const eng = (was, t) => t.belegt > Behausung.BREMSE && "Hinweis: Über 75 % Belegung ab ca. " + zahl(t.ab75) + " Arbeiterinnen (" + was + "), laut Spiel wächst die Kolonie dann langsamer.";
    return [
      wort + " " + g.nest.name + ", Formicarium " + g.formi.name + ".",
      "Rechnung: " + Behausung.rechnung(g) + ".",
      kleiner(wort, g.nest.kleiner), kleiner("Formicarium", g.formi.kleiner),
      g.becken && g.nest.kleiner && "Als Nestbecken wäre " + g.nest.kleiner.name + " bei ca. " + zahl(g.nest.kleiner.voll) + " Arbeiterinnen (" + Math.round(g.nest.kleiner.voll / g.arbeiterinnen * 100) + " % der Höchstzahl) voll.",
      "Regalplätze " + zahl(g.regal, 1) + (g.becken ? " (nur das Formicarium; das Nestbecken belegt keine Regalplätze)." : "; Nester belegen keinen Regalplatz."),
      g.formi.bedarf <= Behausung.platz("riesige Anlage") && "Mit riesiger Anlage (ASW-Aktion: 150 ASW-Punkte + 1 Regal) 0 Regalplätze; sie braucht einen eigenen Platz in der Wohnung (Bedarf " + zahl(g.formi.bedarf, 2) + " ≤ 200.000: passt).",
      eng(wort, g.nest), eng("Formicarium", g.formi),
      g.haselnuss && "Sonderfall Haselnuss: Wird die Art selten in einer Haselnuss gefunden (verbraucht dann kein Reagenzglas), wächst sie in der Mini Arena aus, weil die Haselnuss mehr Platz bietet als das Reagenzglas: 0,5 Regalplätze."
    ].filter(Boolean).join("\n");
  }
  // Wo die Angabe "Max. Nest / Max. Formi" der Spielhilfe und die Rechnung auseinandergehen, sonst null
  function abweichung(g) {
    if (g.haselnuss) return "Max. Nest und Formi gelten für den seltenen Fund in einer Haselnuss (" + g.haselnuss + ", 0,5 Regalplätze); normal braucht die Art " + g.nest.name + " und " + g.formi.name + ".";
    const nest = Behausung.stufe(g.tabelle.nest) !== Behausung.stufe(g.nest.name), formi = Behausung.stufe(g.tabelle.formi) !== Behausung.stufe(g.formi.name);
    return !nest && !formi ? null : "Die Rechnung ergibt "
      + [nest && g.nest.name + " statt " + g.tabelle.nest + " (Bedarf mit Brut " + zahl(g.nest.bedarf, 2) + ", bei 98 % der Höchstzahl zu " + zahl(g.nest.belegt) + " % belegt)", formi && g.formi.name + " statt " + g.tabelle.formi].filter(Boolean).join(" und ") + ".";
  }
  const POLYGYNIE = "**Polygynie:** Die meisten Angaben beziehen sich auf eine Königin; bei polygynen Arten bringt jede Königin denselben Zuwachs an Arbeiterinnen.";

  // ---- Forschungsstufen aus dem Zustand "forschung": "7" oder mit bekannter Lage "7 moeglich". Nichts bekannt = null.
  function forschungsstand() {
    const roh = Object.entries(Zustand.lies("forschung") || {}), stand = {}, lage = {};
    roh.forEach(([id, wert]) => {
      const m = /^(\d+)(?: (moeglich|gesperrt))?$/.exec(wert);
      if (m && Forschung.zweig(id)) { stand[id] = +m[1]; lage[id] = m[2]; }
    });
    if (!Object.keys(stand).length) return null;
    return { stufe: (id) => stand[id] ?? null,
      lage: (id) => (stand[id] >= Forschung.zweig(id).stufen.length ? "fertig" : lage[id] || Forschung.lage(id, stand)) };
  }

  const setzeSpeed = (an) => { speedWerte = an; Rahmen.neu(); };
  const stil = () => Dom.stil("myr-spielhilfe", CSS);
  return { UNBEKANNT, POLYGYNIE, speed, setzeSpeed, zahl, euro, dauer, el, satz, absatz, liste, titel, tag, karten, werte, bild, bildkarte, chip, auswahl, umschalter, filter, neu, tabelle,
    plaetze, behausungTip, abweichung, forschungsstand, stil };
})();
