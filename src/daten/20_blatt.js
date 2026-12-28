// Ein Blatt lesen und schreiben. Reiner Text hinein, Datensätze heraus und umgekehrt; kennt
// weder Speicher noch Seite. Aufbau: refactor/SPEICHERFORMAT.md, Abschnitt 2.
//
// Im Arbeitsspeicher ist jeder Datensatz vollständig: {t, f}. t = Zeit in Sekunden seit 1970,
// f = Zellen als Text (null = unbekannt). Die Kurzform "wie darüber" gibt es nur im Text.
// Zellen werden nie verändert, nur ersetzt; gleiche Zeilen teilen sich dasselbe Feld f.
const Blatt = (() => {
  const { FASSUNG, SERVER, TAKT, EINTRAG, TEIL } = Katalog;
  const KENNWORT = "Ameisenblatt", SCHLUSS = "Sicherung";
  const TYPEN = { zahl: "", kuerzel: " (Kürzel)", mengen: " (Mengen)", posten: " (Posten)", text: " (Text)" };
  const ARTEN = { tick: "je Tick", stand: "Stand", ereignis: "Ereignis", eintrag: "Eintrag" };
  const ERKLAERUNG = [
    "# Messwerte aus dem Browserspiel eatenbyants.de. Felder trennt ein Tab, alle Zeiten sind UTC.",
    "# 21T19 = 21. des Monats aus Zeile 1, 19 Uhr. 21T10/21T15 = an jedem Tick von 10 bis 15 Uhr dieser Wert.",
    "# Leeres oder fehlendes Feld = wie in der Zeile darüber. ? = unbekannt. - = leer. Kürzel stehen unten.",
    "# Mengen: a120 = 120 von a, nur Änderungen zur Zeile darüber, a- = weg. a3:470 = zwei Werte, a:471 = nur der zweite neu.",
    "# Posten: einzelne Futterstücke mit Gramm:Zustand in Prozent; \"Posten\" nennt Kürzel, Sorte und Nummer im Spiel.",
  ];

  // art "neuer" = von einem neueren Skript, nicht anfassen. art "kaputt" = unlesbar.
  const fehler = (art, text) => Object.assign(new Error(text), { art });
  const kaputt = (text) => fehler("kaputt", text);

  const pruefsumme = (text, ende = text.length) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < ende; i++) { h = Math.imul(h ^ text.charCodeAt(i), 16777619); }
    return (h >>> 0).toString(16).padStart(8, "0");
  };

  // ---------- Zeiten ----------
  const ZWEI = [...new Array(100).keys()].map((i) => (i < 10 ? "0" : "") + i);
  const TAG = 86400;
  const monatVon = (t) => new Date(t * 1000).toISOString().slice(0, 7);
  const grenzen = (monat) => {
    const m = /^(\d{4})-(\d\d)$/.exec(monat);
    if (!m) { return [0, 0]; }
    return [Date.UTC(+m[1], +m[2] - 1, 1) / 1000, Date.UTC(+m[1], +m[2], 1) / 1000];
  };
  const zeitText = (t, [ab, bis]) => {
    const s = ((t % TAG) + TAG) % TAG, min = Math.floor(s / 60) % 60, sek = s % 60;
    const tag = t >= ab && t < bis
      ? ZWEI[Math.floor((t - ab) / TAG) + 1]
      : new Date(t * 1000).toISOString().slice(0, 10);
    return tag + "T" + ZWEI[Math.floor(s / 3600)] + (min || sek ? ":" + ZWEI[min] : "") + (sek ? ":" + ZWEI[sek] : "");
  };
  const ZEIT = /^(?:(\d{4}-\d\d)-)?([0-3]\d)T([0-2]\d)(?::([0-5]\d)(?::([0-5]\d))?)?$/;
  const zeitLesen = (s, ab) => {
    const m = ZEIT.exec(s);
    if (!m) { throw kaputt("Zeitangabe " + s); }
    const basis = m[1] ? grenzen(m[1])[0] : ab;
    if (!basis || m[2] === "00") { throw kaputt("Zeitangabe " + s); }
    return basis + (m[2] - 1) * TAG + m[3] * 3600 + (m[4] || 0) * 60 + (m[5] ? +m[5] : 0);
  };

  // ---------- Texte und Kürzel ----------
  const ESC = { "\\": "\\\\", "\t": "\\t", "\n": "\\n", "\r": "" };
  const escText = (s) => {
    if (s === "") { return "-"; }
    if (s === "-" || s === "?" || s[0] === "[") { return "\\" + s.replace(/[\\\t\n\r]/g, (c) => ESC[c]); } // "[" beginnt einen Abschnitt
    return s.replace(/[\\\t\n\r]/g, (c) => ESC[c]);
  };
  const textLesen = (s) => {
    if (s === "-") { return ""; }
    return s.indexOf("\\") < 0 ? s : s.replace(/\\(.)/g, (x, c) => (c === "t" ? "\t" : c === "n" ? "\n" : c));
  };
  // 0 → a, 25 → z, 26 → aa
  const kurz = (i) => {
    let s = "";
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) { s = String.fromCharCode(97 + ((i - 1) % 26)) + s; }
    return s;
  };

  // Wert "9.2:68" gegenüber "9.2:69" verkürzt schreiben und zurück
  const teileKuerzen = (neu, alt) => {
    if (alt === undefined || neu.indexOf(":") < 0) { return neu; }
    const n = neu.split(":"), a = alt.split(":");
    if (n.length !== a.length) { return neu; }
    const s = n.map((x, i) => (x === a[i] ? "" : x)).join(":").replace(/:+$/, "");
    // "3:0" → "3:" sähe wie unverändert aus, das kann hier nicht vorkommen: gleiche Teile sind leer
    return s;
  };
  const teileErgaenzen = (s, alt) => {
    if (alt === undefined) {
      if (s === "" || s.startsWith(":") || s.endsWith(":")) { throw kaputt("Menge ohne Vorgänger"); }
      return s;
    }
    const a = alt.split(":"), n = s.split(":");
    if (n.length > a.length) { throw kaputt("Menge " + s); }
    return a.map((x, i) => (n[i] ? n[i] : x)).join(":");
  };

  // ---------- Posten ----------
  const zahlVor = (a, b) => (a === b ? 0 : a === "?" ? 1 : b === "?" ? -1 : a - b);
  // Reihenfolge wie im Spiel (ältestes Futter zuerst); bei gleichem Zustand legt die Nummer sie fest
  const postenOrdnen = (liste) => liste.sort((x, y) =>
    zahlVor(x[2], y[2]) || zahlVor(x[3] || "?", y[3] || "?") || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0) || zahlVor(x[1], y[1]));
  // [[sorte, gramm, zustand, nummer]] ↔ Zelle
  const postenZelle = (liste) => postenOrdnen(liste).map((p) => p[0] + TEIL + p[1] + ":" + p[2] + TEIL + p[3]).join(EINTRAG);
  const postenListe = (zelle) => (zelle === "" ? [] : zelle.split(EINTRAG).map((e) => {
    const [sorte, wert, nummer] = e.split(TEIL), d = wert.indexOf(":");
    return [sorte, wert.slice(0, d), wert.slice(d + 1), nummer];
  }));

  // ---------- Reihen ----------
  const bauReihe = (def) => ({ def, abschnitte: new Map() });
  const neu = (server, monat, name) => ({ server, monat, name, reihen: new Map() });
  // "heute" und Blätter im Eingang nennen in Zeile 1 nur den Monat, auf den sich ihre Zeiten beziehen
  const ohneMonat = (b) => !b.monat || b.name === "heute" || b.name === "neu";
  const kennungVon = (b) => (ohneMonat(b) ? b.name : b.monat + ":" + b.name);
  // Eigene Listen, dieselben Datensätze. Zum Ändern, ohne das Vorbild anzufassen
  const kopie = (b) => ({ ...b, reihen: new Map([...b.reihen].map(([n, r]) =>
    [n, { def: r.def, abschnitte: new Map([...r.abschnitte].map(([id, a]) => [id, new Map(a)])) }])) });
  const leer = (b) => ![...b.reihen.values()].some((r) => [...r.abschnitte.values()].some((a) => a.size));

  // Felder eines fremden Blatts: erst die bekannten in fester Reihenfolge, dann unbekannte alphabetisch
  const defErweitern = (def, extra) => {
    if (!extra.length) { return def; }
    const felder = def.felder.concat(extra.slice().sort((a, b) => (a.name < b.name ? -1 : 1)));
    const neueGruppen = felder.slice(def.felder.length).map((f, i) => [def.felder.length + i]);
    return { ...def, felder, gruppen: def.gruppen.concat(neueGruppen), naeher: def.naeher.concat(neueGruppen.map(() => null)) };
  };
  const defUnbekannt = (name, art, je, felder) => ({
    name, art, je, felder, blatt: name.split(".")[0], bekannt: 0, rang: Infinity,
    gruppen: felder.map((f, i) => [i]), naeher: felder.map(() => null),
  });

  // Datensatz ablegen (überschreibt; gemischt wird in Mischen)
  const setze = (b, def, id, t, f) => {
    let r = b.reihen.get(def.name);
    if (!r) { b.reihen.set(def.name, r = bauReihe(def)); }
    let a = r.abschnitte.get(id);
    if (!a) { r.abschnitte.set(id, a = new Map()); }
    a.set(def.art === "ereignis" ? Katalog.kennung(def, t, f) : t, { t, f });
  };

  // ---------- Lesen ----------
  const TYPNAME = new Map(Object.entries(TYPEN).filter(([, v]) => v).map(([k, v]) => [v.slice(2, -1), k]));
  const reihenzeile = (z) => {
    const art = /^(je Tick|Stand|Ereignis|Eintrag)(?: (?:und|je) (\S+))?$/.exec(z[2] || "");
    if (!z[1] || !art) { throw fehler("neuer", "Unbekannte Art einer Reihe: " + z[1] + " " + z[2]); }
    const felder = z.slice(3).map((s) => {
      const m = /^(\S+)(?: \((.+)\))?$/.exec(s), typ = m && (m[2] ? TYPNAME.get(m[2]) : "zahl");
      if (!typ) { throw fehler("neuer", "Unbekannte Spalte " + s); }
      return { name: m[1], typ };
    });
    const eigene = Katalog.reihe(z[1]);
    const artName = Object.keys(ARTEN).find((k) => ARTEN[k] === art[1]);
    if (!eigene) { return { def: defUnbekannt(z[1], artName, art[2] || "", felder), platz: felder.map((f, i) => i) }; }
    const def = defErweitern(eigene, felder.filter((f) => !eigene.felder.some((x) => x.name === f.name)));
    return { def, platz: felder.map((f) => def.felder.findIndex((x) => x.name === f.name)) };
  };

  const kopfPruefen = (zeile) => {
    const z = zeile.split("\t");
    if (z[0] !== KENNWORT) { throw kaputt("Kein Ameisenblatt"); }
    if (!/^[1-9]\d*$/.test(z[1] || "")) { throw kaputt("Fassung fehlt"); }
    if (Number(z[1]) > FASSUNG) { throw fehler("neuer", "Fassung " + z[1] + ", dieses Skript kennt " + FASSUNG); }
    const server = Object.keys(SERVER).find((k) => SERVER[k] === z[2]);
    if (!server || !z[4] || !/^(-|\d{4}-(0[1-9]|1[0-2]))$/.test(z[3])) { throw kaputt("Kopfzeile unvollständig"); }
    return neu(server, z[3] === "-" ? "" : z[3], z[4]);
  };

  // Prüft Kennwort, Fassung und Prüfsumme. Rückgabe: Blatt ohne Datensätze, dazu Text und Ende.
  // schnell = ohne Prüfsumme, nur für Übersichten
  const oeffne = (roh, schnell) => {
    if (typeof roh !== "string" || roh === "") { throw kaputt("leer"); }
    let text = roh.charCodeAt(0) === 0xfeff ? roh.slice(1) : roh;
    if (text.indexOf("\r") >= 0) { text = text.replace(/\r\n?/g, "\n"); }
    const nl = text.indexOf("\n");
    // Die Fassung zählt vor allem anderen: Wie ein neueres Blatt aufhört, weiß dieses Skript nicht.
    const b = kopfPruefen(nl < 0 ? text : text.slice(0, nl));
    const ende = text.lastIndexOf("\nEnde\t") + 1;
    const letzte = /^Ende\t(von Hand|[0-9a-f]{8})\n?$/.exec(text.slice(ende));
    if (!ende || !letzte) { throw kaputt("letzte Zeile fehlt"); }
    if (!schnell && letzte[1] !== "von Hand" && letzte[1] !== pruefsumme(text, ende)) { throw kaputt("Prüfsumme stimmt nicht"); }
    return { b, text, ende };
  };

  // Kopf bis zum ersten Abschnitt
  const kopfLesen = ({ b, text, ende }) => {
    let bis = text.indexOf("\n[");
    if (bis < 0) { bis = ende - 1; }
    const k = { reihen: new Map(), namen: new Map(), inhalt: [], ab: bis };
    for (const zeile of text.slice(0, bis).split("\n").slice(1)) {
      if (zeile === "" || zeile[0] === "#") { continue; }
      const z = zeile.split("\t");
      if (z[0] === "Kürzel" && z.length === 3) { k.namen.set(z[1], textLesen(z[2])); }
      else if (z[0] === "Reihe") { k.reihen.set(z[1], reihenzeile(z)); }
      else if (z[0] === "Inhalt") { k.inhalt.push(z); }
      else if (z[0] === "Tick") {
        if (Number(z[1]) !== TAKT[b.server]) { throw fehler("neuer", "Andere Ticklänge: " + z[1]); }
      } else { throw fehler("neuer", "Unbekannte Kopfzeile " + z[0]); }
    }
    return k;
  };

  const ZAHL = /^-?\d+(?:\.\d+)?$/;
  const KURZWERT = /^([a-z]+)(.*)$/;

  // Mengen- und Postenzelle: Stand der Zeile darüber fortschreiben
  const mengenLesen = (zelle, stand, pruefe) => {
    if (zelle === "-") { stand.clear(); return; }
    for (const e of zelle.split(" ")) {
      const m = KURZWERT.exec(e);
      if (!m || !pruefe(m[1])) { throw kaputt("Menge " + e); }
      if (m[2] === "-") { if (!stand.delete(m[1])) { throw kaputt("Menge " + e); } continue; }
      if (!/^[\d.:?-]*$/.test(m[2])) { throw kaputt("Menge " + e); }
      stand.set(m[1], teileErgaenzen(m[2], stand.get(m[1])));
    }
  };

  const abschnittLesen = (b, k, r, rumpf) => {
    const { def, platz } = r, [ab] = grenzen(b.monat), takt = TAKT[b.server] * 60;
    const aus = new Map(), posten = new Map();
    const staende = def.felder.map(() => new Map());
    let vor = def.felder.map(() => null);
    const zelle = (typ, i, c) => {
      if (typ === "text") { return c === "?" ? null : textLesen(c); }
      if (c === "?") { staende[i].clear(); return null; }
      if (typ === "zahl") {
        if (!ZAHL.test(c)) { throw kaputt("Zahl " + c); }
        return c;
      }
      if (typ === "kuerzel") {
        if (c === "-") { return ""; }
        const n = k.namen.get(c);
        if (n === undefined) { throw kaputt("Kürzel " + c); }
        return n;
      }
      const stand = staende[i];
      if (typ === "mengen") {
        mengenLesen(c, stand, (x) => k.namen.has(x));
        return [...stand].map(([x, w]) => [k.namen.get(x), w]).sort((x, y) => (x[0] < y[0] ? -1 : 1)).map((x) => x.join(TEIL)).join(EINTRAG);
      }
      mengenLesen(c, stand, (x) => posten.has(x));
      return postenZelle([...stand].map(([x, w]) => {
        const d = w.indexOf(":");
        return [posten.get(x)[0], w.slice(0, d), w.slice(d + 1), posten.get(x)[1]];
      }));
    };
    for (const zeile of rumpf.split("\n")) {
      if (zeile === "") { continue; }
      const z = zeile.split("\t");
      if (z[0] === "Posten" && def.art === "tick") {
        const sorte = k.namen.get(z[2]);
        if (z.length !== 4 || sorte === undefined) { throw kaputt("Posten " + z[1]); }
        posten.set(z[1], [sorte, z[3] === "?" ? "" : z[3]]);
        continue;
      }
      if (z.length > platz.length + 1) { throw kaputt("zu viele Felder"); }
      const f = vor.slice();
      for (let i = 1; i < z.length; i++) {
        if (z[i] !== "") { const p = platz[i - 1]; f[p] = zelle(def.felder[p].typ, p, z[i]); }
      }
      vor = f;
      if (def.art === "eintrag") { const e = textLesen(z[0]); aus.set(e, { t: e, f }); continue; }
      const s = z[0].indexOf("/");
      const t = zeitLesen(s < 0 ? z[0] : z[0].slice(0, s), ab);
      if (def.art === "ereignis") { aus.set(Katalog.kennung(def, t, f), { t, f }); continue; }
      const bis = s < 0 ? t : zeitLesen(z[0].slice(s + 1), ab);
      if (bis < t || (bis - t) % takt || bis - t > 40 * TAG) { throw kaputt("Zeitraum " + z[0]); }
      for (let x = t; x <= bis; x += takt) { aus.set(x, { t: x, f }); }
    }
    return aus;
  };

  // Abschnitte finden, ohne sie zu zerlegen: [{reihe, id, ab, bis}]
  const abschnitte = (text, ab, ende) => {
    const aus = [];
    for (let p = text.indexOf("\n[", ab); p >= 0 && p < ende;) {
      const zu = text.indexOf("]\n", p), naechste = text.indexOf("\n[", p + 2);
      if (zu < 0) { throw kaputt("Abschnitt ohne Ende"); }
      const titel = text.slice(p + 2, zu), l = titel.indexOf(" ");
      aus.push({ reihe: l < 0 ? titel : titel.slice(0, l), id: l < 0 ? "" : titel.slice(l + 1), ab: zu + 2, bis: naechste < 0 ? ende : naechste + 1 });
      p = naechste;
    }
    return aus;
  };

  // nur = {reihe, id}: nur diesen Abschnitt zerlegen, der Rest wird übersprungen
  const lies = (roh, nur) => {
    const o = oeffne(roh), k = kopfLesen(o);
    for (const a of abschnitte(o.text, k.ab, o.ende)) {
      if (nur && (a.reihe !== nur.reihe || (nur.id !== undefined && a.id !== nur.id))) { continue; }
      const r = k.reihen.get(a.reihe);
      if (!r) { throw kaputt("Abschnitt ohne Reihe: " + a.reihe); }
      let ziel = o.b.reihen.get(a.reihe);
      if (!ziel) { o.b.reihen.set(a.reihe, ziel = bauReihe(r.def)); }
      if (ziel.abschnitte.has(a.id)) { throw kaputt("Abschnitt doppelt: " + a.reihe + " " + a.id); }
      ziel.abschnitte.set(a.id, abschnittLesen(o.b, k, r, o.text.slice(a.ab, a.bis)));
    }
    return o.b;
  };

  // Schnelle Übersicht ohne Zerlegen: [{reihe, messungen, zeichen, von, bis}] (Zeiten in Sekunden)
  const inhalt = (roh) => {
    const o = oeffne(roh, true), [ab] = grenzen(o.b.monat), k = kopfLesen(o), zeichen = new Map();
    if (k.inhalt.length === 1) { zeichen.set(k.inhalt[0][1], o.text.length); }
    else { for (const a of abschnitte(o.text, k.ab, o.ende)) { zeichen.set(a.reihe, (zeichen.get(a.reihe) || 0) + a.bis - a.ab); } }
    return k.inhalt.map((z) => ({
      reihe: z[1], messungen: Number(z[2]), zeichen: zeichen.get(z[1]) || 0,
      von: z[3] ? zeitLesen(z[3], ab) : null, bis: z[4] ? zeitLesen(z[4], ab) : null,
    }));
  };
  // Je Abschnitt einer Reihe nur die erste und letzte Zeile: Map id → {von, bis, erste: Zellen}
  const spannen = (roh, reihe) => {
    const o = oeffne(roh, true), k = kopfLesen(o), r = k.reihen.get(reihe), aus = new Map(), [ab] = grenzen(o.b.monat);
    if (!r) { return aus; }
    for (const a of abschnitte(o.text, k.ab, o.ende)) {
      if (a.reihe !== reihe) { continue; }
      const rumpf = o.text.slice(a.ab, a.bis - 1), nl = rumpf.indexOf("\n");
      const erste = [...abschnittLesen(o.b, k, r, nl < 0 ? rumpf : rumpf.slice(0, nl)).values()][0];
      const zeit = rumpf.slice(rumpf.lastIndexOf("\n") + 1).split("\t")[0];
      aus.set(a.id, { von: erste.t, bis: zeitLesen(zeit.slice(zeit.indexOf("/") + 1), ab), erste: erste.f, def: r.def });
    }
    return aus;
  };

  // ---------- Schreiben ----------
  const idVor = (a, b) => (/^\d+$/.test(a) && /^\d+$/.test(b) ? a - b : a < b ? -1 : a > b ? 1 : 0);
  const textVor = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const gleich = (a, b) => {
    if (a === b) { return true; }
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return false; } }
    return a.length === b.length;
  };
  const sortiert = (def, abschnitt) => {
    const l = [...abschnitt];
    if (def.art === "eintrag") { l.sort((x, y) => textVor(x[0], y[0])); }
    else if (def.art === "ereignis") { l.sort((x, y) => x[1].t - y[1].t || textVor(x[0], y[0])); }
    else { l.sort((x, y) => x[0] - y[0]); }
    return l.map((x) => x[1]);
  };

  // Posten Kürzel geben. Mit Nummer ist die Zuordnung klar. Ältere Zeilen haben keine; dort gilt als
  // derselbe Posten, was die gleiche Sorte hat und seit der Zeile darüber nicht schwerer oder frischer
  // geworden ist. Eine falsche Zuordnung ändert keinen Wert, sie macht die Zeile nur länger.
  const postenSchreiber = (kuerzel) => {
    const tabelle = [], nachNummer = new Map();
    let stand = new Map(); // Index → [wert, sorte, gramm, zustand]
    const anlegen = (sorte, nummer) => { tabelle.push([sorte, nummer]); return tabelle.length - 1; };
    const zeile = (zelle) => {
      const naechster = new Map(), offen = [];
      for (const p of postenListe(zelle)) {
        const wert = p[1] + ":" + p[2], eintrag = [wert, p[0], p[1], p[2]];
        if (!p[3]) { offen.push(eintrag); continue; }
        const schl = p[3] + " " + p[0];
        let i = nachNummer.get(schl);
        if (i === undefined || naechster.has(i)) { i = anlegen(p[0], p[3]); nachNummer.set(schl, i); }
        naechster.set(i, eintrag);
      }
      const frei = [...stand].filter(([i]) => !tabelle[i][1]);
      for (const e of offen) {
        let best = -1, guete = Infinity;
        frei.forEach(([, a], n) => {
          if (!a || a[1] !== e[1] || +a[2] < +e[2] || +a[3] < +e[3]) { return; }
          const g = (+a[3] - +e[3]) + (a[2] === e[2] ? 0 : 5);
          if (g < guete) { guete = g; best = n; }
        });
        const i = best < 0 ? anlegen(e[1], "") : frei[best][0];
        if (best >= 0) { frei[best] = [i, null]; }
        naechster.set(i, e);
      }
      const aus = [];
      for (const i of stand.keys()) { if (!naechster.has(i)) { aus.push([i, "-"]); } }
      for (const [i, e] of naechster) {
        const alt = stand.get(i);
        if (!alt || alt[0] !== e[0]) { aus.push([i, teileKuerzen(e[0], alt && alt[0])]); }
      }
      stand = naechster;
      return naechster.size ? aus.sort((x, y) => x[0] - y[0]).map(([i, w]) => kurz(i) + w).join(" ") : "-";
    };
    return {
      zeile, leeren: () => { stand = new Map(); },
      kopf: () => tabelle.map(([sorte, nummer], i) => "Posten\t" + kurz(i) + "\t" + kuerzel.get(sorte) + "\t" + (nummer || "?") + "\n").join(""),
    };
  };
  const mengenSchreiber = (kuerzel) => {
    let stand = new Map();
    return {
      leeren: () => { stand = new Map(); },
      zeile: (zelle) => {
        const naechster = new Map(zelle === "" ? [] : zelle.split(EINTRAG).map((e) => e.split(TEIL)));
        const aus = [];
        for (const n of stand.keys()) { if (!naechster.has(n)) { aus.push([n, "-"]); } }
        for (const [n, w] of naechster) { if (stand.get(n) !== w) { aus.push([n, teileKuerzen(w, stand.get(n))]); } }
        stand = naechster;
        return naechster.size ? aus.sort((x, y) => textVor(x[0], y[0])).map(([n, w]) => kuerzel.get(n) + w).join(" ") : "-";
      },
    };
  };

  const abschnittSchreiben = (def, zeilen, spanne, takt, kuerzel) => {
    const schreiber = def.felder.map((f) =>
      (f.typ === "posten" ? postenSchreiber(kuerzel) : f.typ === "mengen" ? mengenSchreiber(kuerzel) : null));
    let vor = def.felder.map(() => null);
    const aus = [];
    for (let i = 0; i < zeilen.length; i++) {
      const { t, f } = zeilen[i];
      let zeit;
      if (def.art === "eintrag") { zeit = escText(t); }
      else {
        zeit = zeitText(t, spanne);
        if (def.art !== "ereignis") {
          let bis = t;
          while (i + 1 < zeilen.length && zeilen[i + 1].t === bis + takt && gleich(zeilen[i + 1].f, f)) { bis += takt; i++; }
          if (bis > t) { zeit += "/" + zeitText(bis, spanne); }
        }
      }
      let zeile = zeit, leer = 0;
      for (let j = 0; j < f.length; j++) {
        const c = f[j];
        if (c === vor[j]) { leer++; continue; }
        let s;
        if (c === null) { s = "?"; if (schreiber[j]) { schreiber[j].leeren(); } }
        else if (schreiber[j]) { s = schreiber[j].zeile(c); }
        else if (def.felder[j].typ === "kuerzel") { s = c === "" ? "-" : kuerzel.get(c); }
        else { s = def.felder[j].typ === "text" ? escText(c) : c; }
        zeile += "\t".repeat(leer + 1) + s;
        leer = 0;
      }
      vor = f;
      aus.push(zeile);
    }
    const p = def.felder.findIndex((f) => f.typ === "posten");
    return (p < 0 ? "" : schreiber[p].kopf()) + aus.join("\n") + "\n";
  };

  // Kanonischer Text: hängt nur vom Inhalt ab, nicht davon, wie er zusammenkam.
  // knapp = ohne Erklärung, für die kurzlebigen Blätter im Eingang
  const schreibe = (b, knapp) => {
    const reihen = [...b.reihen.values()].filter((r) => [...r.abschnitte.values()].some((a) => a.size))
      .sort((x, y) => (x.def.rang === y.def.rang ? textVor(x.def.name, y.def.name) : x.def.rang - y.def.rang));
    const namen = new Set(), inhalte = [];
    let juengste = -Infinity;
    for (const r of reihen) {
      let n = 0, von = Infinity, bis = -Infinity;
      const spalten = r.def.felder.map((f, i) => [f.typ, i]).filter(([typ]) => typ === "kuerzel" || typ === "mengen" || typ === "posten");
      for (const a of r.abschnitte.values()) {
        const zuletzt = [];
        for (const { t, f } of a.values()) {
          n++;
          if (t < von) { von = t; }
          if (t > bis) { bis = t; }
          for (const [typ, i] of spalten) {
            const c = f[i];
            if (c === null || c === "" || c === zuletzt[i]) { continue; }
            zuletzt[i] = c;
            if (typ === "kuerzel") { namen.add(c); }
            else { for (const e of c.split(EINTRAG)) { namen.add(e.slice(0, e.indexOf(TEIL))); } }
          }
        }
      }
      const zeitlich = r.def.art !== "eintrag";
      if (zeitlich && bis > juengste) { juengste = bis; }
      inhalte.push([r, n, zeitlich ? [von, bis] : null]);
    }
    const monat = b.name === "heute" || b.name === "neu" ? (juengste > 0 ? monatVon(juengste) : "") : b.monat;
    const spanne = grenzen(monat), takt = (TAKT[b.server] || 0) * 60;
    const kuerzel = new Map([...namen].sort(textVor).map((n, i) => [n, kurz(i)]));
    const aus = [[KENNWORT, FASSUNG, SERVER[b.server], monat || "-", b.name].join("\t")];
    if (!knapp) { aus.push(...ERKLAERUNG); }
    if (takt) { aus.push("Tick\t" + TAKT[b.server]); }
    // Unbekannte Felder nur, wenn sie auch benutzt sind: Der Text darf nicht davon abhängen, wer ihn schreibt.
    for (const [r] of inhalte) {
      const d = r.def, je = d.je ? (d.art === "tick" ? " und " : " je ") + d.je : "";
      aus.push(["Reihe", d.name, ARTEN[d.art] + je, ...d.felder.map((f) => f.name + TYPEN[f.typ])].join("\t"));
    }
    for (const [r, n, z] of inhalte) { aus.push(["Inhalt", r.def.name, n, ...(z ? z.map((t) => zeitText(t, spanne)) : [])].join("\t")); }
    for (const [n, k] of kuerzel) { aus.push("Kürzel\t" + k + "\t" + escText(n)); }
    let text = aus.join("\n") + "\n";
    for (const [r] of inhalte) {
      for (const id of [...r.abschnitte.keys()].sort(idVor)) {
        const a = r.abschnitte.get(id);
        if (!a.size) { continue; }
        text += "[" + r.def.name + (id ? " " + id : "") + "]\n" + abschnittSchreiben(r.def, sortiert(r.def, a), spanne, takt, kuerzel);
      }
    }
    return text + "Ende\t" + pruefsumme(text) + "\n";
  };

  // ---------- Mehrere Blätter in einer Datei (Export) ----------
  const buendeln = (texte) => texte.join("") + [SCHLUSS, "vollständig", texte.length].join("\t") + "\n";
  const entbuendeln = (roh) => {
    const text = (roh.charCodeAt(0) === 0xfeff ? roh.slice(1) : roh).replace(/\r\n?/g, "\n");
    const ende = new RegExp("\\n" + SCHLUSS + "\\tvollständig\\t(\\d+)\\n?$").exec(text);
    const rumpf = ende ? text.slice(0, ende.index + 1) : text;
    const texte = rumpf.split(new RegExp("^(?=" + KENNWORT + "\\t)", "m")).filter((x) => x.trim() !== "");
    return { texte, vollstaendig: !!ende && Number(ende[1]) === texte.length };
  };

  return {
    lies, schreibe, neu, setze, kopie, leer, inhalt, spannen, kennung: kennungVon, pruefsumme, fehler, kaputt,
    monatVon, grenzen, zeitText, gleich, defErweitern, sortiert, idVor, textVor, postenZelle, postenListe, buendeln, entbuendeln,
  };
})();
