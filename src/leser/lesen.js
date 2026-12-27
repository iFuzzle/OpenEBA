// Gemeinsame Hilfen der Leser. Nur für src/leser/; Lesen.text darf jeder benutzen.
//
// Die Module legen beim Laden nur Funktionen an und rufen sich erst später auf. Die Reihenfolge
// der Dateien in leser/ ist deshalb egal.
const Lesen = (() => {
  const TEXT = 3, ELEMENT = 1;

  // Von Myrmidon ergänzt? Hüllen um Spieltext (data-myr-huelle) zählen als Spieltext.
  const eigen = (el) => !el.hasAttribute("data-myr-huelle")
    && Array.prototype.some.call(el.classList || [], (k) => k.startsWith("myr-"));
  const inEigenem = (el) => {
    for (let e = el; e && e.nodeType === ELEMENT; e = e.parentNode) { if (eigen(e)) { return true; } }
    return false;
  };
  const alle = (sel, wurzel) => Dom.alle(sel, wurzel).filter((e) => !inEigenem(e));
  const eins = (sel, wurzel) => alle(sel, wurzel)[0] || null;

  // Tooltips des Spiels: <a class="tooltip">Beschriftung<span>langer Text</span></a>
  const istTooltip = (el) => el.nodeName === "SPAN" && el.parentNode && el.parentNode.nodeName === "A"
    && el.parentNode.classList.contains("tooltip");

  const rohtext = (el, ohne) => {
    let aus = "";
    const lauf = (n) => {
      for (let k = n.firstChild; k; k = k.nextSibling) {
        if (k.nodeType === TEXT) { aus += k.nodeValue; continue; }
        if (k.nodeType !== ELEMENT) { continue; }
        if (k.nodeName === "BR") { aus += " "; continue; }
        if (/^(SCRIPT|STYLE|SELECT|TEXTAREA)$/.test(k.nodeName)) { continue; }
        if (eigen(k) || istTooltip(k) || (ohne && k.matches(ohne))) { continue; }
        lauf(k);
      }
    };
    if (el) { lauf(el); }
    return aus;
  };
  // \s enthält in JavaScript auch das geschützte Leerzeichen
  const glatt = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  // Sichtbarer Spieltext ohne Tooltips, Auswahllisten, Skripte und eigene Elemente.
  const text = (el, ohne) => glatt(rohtext(el, ohne));

  // Zahl am Anfang des Textes ("88621", "88.621", "40 (328 h)"). Klebt etwas Unerwartetes daran, null.
  const zahl = (s) => {
    const m = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?=$|\s|%|€)/.exec(glatt(s));
    return m ? Format.leseZahl(m[0]) : null;
  };
  // Geld in Cent, auch mitten im Text hinter einer Beschriftung
  const cent = (s) => {
    const w = zahl(s);
    return w === null ? null : Math.round(w * 100);
  };
  const centNach = (beschriftung, s) => {
    const m = new RegExp(beschriftung + "\\s*(-?[\\d.]+(?:,\\d{1,2})?)").exec(s);
    return m ? cent(m[1]) : null;
  };

  // "25.12.2026 15:03:54", "24.12.26 10:02", "13.02.2009": Berliner Wanduhr -> ms
  const zeitpunkt = (s) => {
    const m = /(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s || "");
    if (!m) { return null; }
    const ms = Zeit.vonBerlin({ j: +m[3] + (m[3].length === 2 ? 2000 : 0), m: +m[2], t: +m[1], h: +(m[4] || 0), min: +(m[5] || 0), s: +(m[6] || 0) });
    return Number.isFinite(ms) ? ms : null;
  };

  const parameter = (adresse, name) => {
    const m = new RegExp("[?&]" + name + "=([^&#]*)").exec(adresse || "");
    return m ? m[1] : null;
  };
  const verweis = (el) => (el && el.getAttribute("href")) || "";

  const titel = (doc, muster) => alle("h3", doc).find((h) => muster.test(text(h))) || null;

  // ---- Tabellen ------------------------------------------------------------
  const listen = (wurzel) => alle("table.liste", wurzel)
    .filter((t) => !(t.parentElement && t.parentElement.closest("table.liste")));
  const zeilen = (tabelle) => alle("tr", tabelle).filter((tr) => tr.closest("table") === tabelle);
  const zellen = (tr) => Array.from(tr.children).filter((z) => /^T[DH]$/.test(z.nodeName) && !eigen(z));
  // Tabelle mit Kopfzeile: finde(muster) liefert zu einer Zeile die Zelle der so beschrifteten Spalte.
  const mitKopf = (tabelle) => {
    const tr = zeilen(tabelle);
    const kopf = tr.length ? zellen(tr[0]).map((z) => text(z)) : [];
    const spalte = (muster) => kopf.findIndex((k) => muster.test(k));
    return { kopf, spalte, zeilen: tr.slice(1).map((el) => ({ el, zellen: zellen(el) })) };
  };
  // Zeilen "Beschriftung: | Wert" -> {Beschriftung: Zelle}. Unabhängig von der Reihenfolge und davon,
  // ob Übersicht oder Einzelansicht. Zeilen um eine weitere Tabelle herum zählen nicht.
  const paare = (wurzel) => {
    const map = new Map();
    for (const tr of alle("tr", wurzel)) {
      if (tr.querySelector("table")) { continue; }
      const z = zellen(tr);
      if (z.length < 2) { continue; }
      const name = text(z[0]).split(":")[0].trim();
      if (name && !map.has(name)) { map.set(name, z[1]); }
    }
    return map;
  };
  const suche = (map, muster) => {
    for (const [name, zelle] of map) { if (muster.test(name)) { return { name, zelle }; } }
    return null;
  };

  // ---- Prozentbalken -------------------------------------------------------
  // Der genaue Wert steht im Skript hinter dem Balken: jsProgressBar($('sugarhunger123'), 2.3, {…
  // Sichtbar ist nur die ganze Zahl. Fehlt das Skript (nachgeladener Teil, gespeicherte Seite), trägt das
  // schon gezeichnete Balkenbild den Wert im title. Während der Balken noch wächst, steht dort aber ein
  // Zwischenwert; er zählt deshalb nur, wenn er zur sichtbaren Zahl passt.
  // Beim Nest liegt der Skriptwert bis zu 1 über der sichtbaren Zahl (14 und 13 %). Es gilt der Skriptwert.
  const prozent = (span, wurzel) => {
    if (!span) { return null; }
    const muster = new RegExp("\\$\\(\\s*['\"]" + span.id.replace(/[^\w-]/g, "\\$&") + "['\"]\\s*\\)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)");
    for (const bereich of [span.closest("td"), wurzel]) {
      if (!bereich) { continue; }
      for (const s of Dom.alle("script", bereich)) {
        const m = muster.exec(s.textContent);
        if (m) { return { wert: parseFloat(m[1]), gerundet: false }; }
      }
    }
    let sichtbar = null;
    for (let n = span.nextSibling; n && n.nodeName !== "BR" && sichtbar === null; n = n.nextSibling) {
      if (n.nodeType === ELEMENT && (n.nodeName === "SCRIPT" || eigen(n))) { continue; }
      const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*%/.exec(n.nodeType === TEXT ? n.nodeValue : rohtext(n));
      if (m) { sichtbar = m[1].replace(",", "."); }
    }
    if (sichtbar === null) { return null; }
    const zahlSichtbar = parseFloat(sichtbar);
    if (sichtbar.includes(".")) { return { wert: zahlSichtbar, gerundet: false }; }
    const bild = Dom.eins("img", span);
    const b = bild && /^\s*(-?\d+(?:[.,]\d+)?)\s*%/.exec(bild.getAttribute("title") || bild.getAttribute("alt") || "");
    const zahlBild = b ? parseFloat(b[1].replace(",", ".")) : null;
    if (zahlBild !== null && Math.abs(zahlBild - zahlSichtbar) <= 1) { return { wert: zahlBild, gerundet: false }; }
    return { wert: zahlSichtbar, gerundet: true };
  };
  // Prozentwert in ein Ergebnis eintragen, samt fehlt und gerundet
  const setzeProzent = (ziel, feld, span, wurzel) => {
    const p = prozent(span, wurzel);
    ziel[feld] = p ? p.wert : null;
    if (!p) { ziel.fehlt.push(feld); } else if (p.gerundet) { ziel.gerundet.push(feld); }
  };

  // ---- Kolonie (Übersicht und Einzelansicht) -------------------------------
  const ZAHLEN = [["koeniginnen", /^Königin(nen)?$/], ["arbeiterinnen", /^Arbeiterin(nen)?$/], ["eier", /^Eier$/],
    ["larven", /^Larven$/], ["puppen", /^Puppen$/], ["punkte", /^Punkte$/]];
  const kolonie = (kasten) => {
    const k = { id: null, art: null, koeniginnen: null, arbeiterinnen: null, eier: null, larven: null, puppen: null,
      punkte: null, nest: null, nestbecken: false, formi: null, hungerZucker: null, hungerProtein: null, pilz: null, koerner: null,
      warnung: null, el: kasten, zellen: {}, gerundet: [], fehlt: [] };
    const map = paare(kasten);
    for (const [feld, muster] of ZAHLEN) {
      const p = suche(map, muster);
      if (p) { k.zellen[feld] = p.zelle; k[feld] = zahl(text(p.zelle)); }
      if (k[feld] === null) { k.fehlt.push(feld); }
    }
    // Pilzzüchter haben statt des Nests ein Nestbecken, darin steckt ein Formicarium
    for (const [feld, muster] of [["nest", /^Nest(becken)?$/], ["formi", /^Formicarium$/]]) {
      const p = suche(map, muster);
      if (p) {
        k.zellen[feld] = p.zelle;
        k[feld] = text(p.zelle) || null;
        if (feld === "nest") { k.nestbecken = p.name === "Nestbecken"; }
      } else { k.fehlt.push(feld); }
    }
    const zucker = eins("span[id^='sugarhunger']", kasten), protein = eins("span[id^='proteinhunger']", kasten);
    const hZucker = suche(map, /^(Hunger \(Zucker|Körner)/), hProtein = suche(map, /^(Hunger \(Prot|Pilz)/);
    // Dieselben Balken heißen bei Körnersammlern "Körnervorrat" und bei Pilzzüchtern "Pilzstatus" und bedeuten dort das Gegenteil (100 % ist gut)
    for (const [paar, balken, feld] of [
      [hZucker, zucker, hZucker && /^Körner/.test(hZucker.name) ? "koerner" : "hungerZucker"],
      [hProtein, protein, hProtein && /^Pilz/.test(hProtein.name) ? "pilz" : "hungerProtein"]]) {
      if (paar) { k.zellen[feld] = paar.zelle; }
      setzeProzent(k, feld, balken, kasten);
    }
    for (const s of [zucker, protein]) {
      const m = s && /^(?:sugar|protein)hunger(\d+)$/.exec(s.id);
      if (m && !k.id) { k.id = m[1]; }
    }
    return k;
  };

  // ---- Aufträge: Forschung, Arbeitsamt, Suchen -----------------------------
  // Restsekunden aus taskcounter("taskc","Dauer: ",28204); sie gelten ab dem Seitenaufruf
  const restSekunden = (wurzel, nurId) => {
    for (const s of Dom.alle("script", wurzel)) {
      const re = /taskcounter\(\s*(["'])([\w-]+)\1\s*,\s*(["'])((?:(?!\3)[^\\]|\\.)*)\3\s*,\s*(\d+)\s*[,)]/g;
      let m;
      while ((m = re.exec(s.textContent))) {
        if (!nurId || m[2] === nurId) { return { sekunden: parseInt(m[5], 10), vorspann: m[4] }; }
      }
    }
    return null;
  };
  const letzte = (muster, s) => { let m, aus = null; while ((m = muster.exec(s))) { aus = m[1]; } return aus; };
  const auftrag = (form, status) => {
    const kopf = eins("b", form), t = text(form);
    const nummer = eins("input[name='taketask'], input[name='takejob'], input[name^='cancel']", form);
    const knopf = eins("input[type='submit'], button", form);
    const rest = restSekunden(form);
    const laeuft = !!rest || !!(nummer && /^cancel/.test(nummer.name))
      || !!(knopf && /abbrechen/i.test(knopf.value || text(knopf)));
    const a = { name: text(kopf) || null, aufgabe: (nummer && nummer.getAttribute("value")) || null,
      dauer: null, kosten: centNach("Kosten:", t), lohn: centNach("Lohn:", t), laeuft, rest: null, bis: null,
      frei: !laeuft && !!knopf && !knopf.disabled, el: form.closest("[id='shopitem']") || form, form, titel: kopf, knopf, fehlt: [] };
    if (!a.name) { a.fehlt.push("name"); }
    if (laeuft) {
      // Ohne Skript zählt die angezeigte Restzeit, egal wie das Spiel sie beschriftet
      const uhr = letzte(/(\d+:\d{2}:\d{2})/g, t);
      a.rest = rest ? rest.sekunden * 1000 : (uhr ? Zeit.leseDauer(uhr) : null);
      if (a.rest === null) { a.fehlt.push("rest"); }
      a.bis = status && status.aktionBis;
      if (!a.bis) { a.bis = status && status.serverzeit !== null && a.rest !== null ? status.serverzeit + a.rest : null; }
    } else {
      const uhr = letzte(/Dauer:\s*(\d+:\d{2}:\d{2})/g, t);
      a.dauer = uhr ? Zeit.leseDauer(uhr) : null;
      if (a.dauer === null && !eins("select[name='dauer']", form)) { a.fehlt.push("dauer"); }
    }
    if (a.kosten === null && a.lohn === null) { a.fehlt.push("kosten"); }
    return a;
  };
  const auftraege = (doc) => {
    const status = LeseStatus(doc);
    return alle("form", doc)
      .filter((f) => eins("input[name='taketask'], input[name='takejob'], input[name^='cancel'], [id='taskc']", f))
      .map((f) => auftrag(f, status));
  };

  // Seitenleiste "Seite: 1 2 3" unter langen Listen
  const seiten = (doc) => alle("a[href*='startpos=']", doc).filter((a) => /^\d+$/.test(text(a)))
    .map((a) => ({ nr: parseInt(text(a), 10), ab: parseInt(parameter(verweis(a), "startpos"), 10) || 0, pfad: verweis(a) }));

  return { alle, eins, eigen, text, rohtext, glatt, zahl, cent, centNach, zeitpunkt, parameter, verweis, titel,
    listen, zeilen, zellen, mitKopf, paare, suche, prozent, setzeProzent, kolonie, restSekunden, auftraege, seiten };
})();
