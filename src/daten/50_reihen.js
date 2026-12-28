// Messreihen schreiben und lesen. Rechnet zwischen den Werten der Leser (Zahlen, Listen) und den
// Zellen der Blätter um. Zeiten nach außen: Ticknummern (Minuten seit 1970), bei Ereignissen ms.
const Reihen = (() => {
  const { EINTRAG, TEIL } = Katalog;
  const defVon = (name) => {
    const d = Katalog.reihe(name);
    if (!d || d.art === "eintrag") { throw new Error("Unbekannte Reihe " + name); }
    return d;
  };

  // ---------- Werte und Zellen ----------
  const zahlText = (x) => {
    if (x === null || x === undefined || x === "" || !Number.isFinite(Number(x))) { return null; }
    return String(Math.round(Number(x) * 1e4) / 1e4 || 0); // || 0 macht aus -0 eine 0
  };
  const zahlWert = (s) => (s === null || s === "?" || s === "" ? null : Number(s));
  // "koeniginnen:arbeiterinnen" → zwei Zahlen je Name, "cent" → eine
  const mengenZelle = (feld, werte) => {
    const teile = feld.name.split(":");
    return Object.keys(werte).sort(Blatt.textVor).map((n) => n + TEIL + (teile.length > 1
      ? teile.map((x) => zahlText(werte[n][x]) || "?").join(":")
      : zahlText(werte[n]) || "?")).join(EINTRAG);
  };
  const mengenWerte = (feld, zelle) => {
    const teile = feld.name.split(":"), aus = {};
    for (const e of zelle === "" ? [] : zelle.split(EINTRAG)) {
      const [n, w] = e.split(TEIL);
      if (teile.length === 1) { aus[n] = zahlWert(w); continue; }
      const z = w.split(":");
      aus[n] = Object.fromEntries(teile.map((x, i) => [x, zahlWert(z[i])]));
    }
    return aus;
  };
  const zelle = (feld, w) => {
    if (w === null || w === undefined) { return null; }
    if (feld.typ === "zahl") { return zahlText(w); }
    if (feld.typ === "mengen") { return mengenZelle(feld, w); }
    if (feld.typ === "posten") { return Blatt.postenZelle(w.map((p) => [p.name, zahlText(p.gramm) || "?", zahlText(p.zustand) || "?", p.posten ? String(p.posten) : ""])); }
    return String(w);
  };
  const wert = (feld, c) => {
    if (c === null) { return null; }
    if (feld.typ === "zahl") { return Number(c); }
    if (feld.typ === "mengen") { return mengenWerte(feld, c); }
    if (feld.typ === "posten") { return Blatt.postenListe(c).map(([name, gramm, zustand, posten]) => ({ name, gramm: zahlWert(gramm), zustand: zahlWert(zustand), posten: posten || null })); }
    return c;
  };
  const zellen = (def, werte) => (def.direkt ? [zelle(def.felder[0], werte)] : def.felder.map((f) => zelle(f, werte[f.name])));
  const werteAus = (def, f) => (def.direkt ? wert(def.felder[0], f[0]) : Object.fromEntries(def.felder.map((x, i) => [x.name, wert(x, f[i])])));

  // ---------- Blätter ----------
  const teile = new Map(); // Speicherschlüssel + Abschnitt → {text, ergebnis}; ein Monat wird je Seite nur einmal zerlegt
  const ausMonat = (s, name, was, hole, leer) => {
    const k = Ablage.schluessel(s, name), text = Manager.lies(k, ""), alt = teile.get(k + was);
    if (alt && alt.text === text) { return alt.ergebnis; }
    let ergebnis = leer;
    if (text) { try { ergebnis = hole(text); } catch (err) { if (!err.art) { throw err; } Ablage.melde(name, err); } }
    teile.set(k + was, { text, ergebnis });
    return ergebnis;
  };
  const monatsteil = (s, name, def, id) => ausMonat(s, name, " " + def.name + " " + (id === undefined ? "*" : id),
    (text) => Blatt.lies(text, { reihe: def.name, id }), null);
  const monateVon = (s, def) => Ablage.monate(s).filter((n) => n.slice(8) === def.blatt);

  // Datensätze einer Reihe aus "heute" und den Monaten [von, bis] in Sekunden: Map id → Map Schlüssel → Zeile
  const sammle = (s, def, id, von, bis) => {
    const aus = Blatt.neu(s, "", "heute");
    for (const name of monateVon(s, def)) {
      const [a, b] = Blatt.grenzen(name.slice(0, 7));
      if (b <= von || a > bis) { continue; }
      const m = monatsteil(s, name, def, id);
      if (m) { Mischen.hinein(aus, m); }
    }
    const r = Ablage.aktuell(s).blatt.reihen.get(def.name);
    if (r) {
      const abschnitte = id === undefined ? r.abschnitte : new Map(r.abschnitte.has(id) ? [[id, r.abschnitte.get(id)]] : []);
      Mischen.hinein(aus, { reihen: new Map([[def.name, { def: r.def, abschnitte }]]) });
    }
    return aus.reihen.get(def.name) || { def, abschnitte: new Map() };
  };

  // ---------- Lesen ----------
  const alsText = (id) => (id === null || id === undefined ? undefined : String(id));
  const ausgabe = (def, id, zeilen, takt) => {
    if (def.art === "ereignis") { return zeilen.map(({ t, f }) => ({ zeit: t * 1000, werte: werteAus(def, f) })); }
    const aus = [];
    let vor = null;
    for (const { t, f } of zeilen) {
      const tick = Math.floor(t / 60);
      if (def.art === "stand" && vor && tick === vor.bis + takt && Blatt.gleich(vor.f, f)) { vor.bis = tick; continue; }
      vor = { tick, bis: tick, f };
      aus.push(vor);
    }
    return aus.map((z) => ({ tick: z.tick, ...(def.art === "stand" ? { bis: z.bis } : {}), id: id === "" ? null : id, werte: werteAus(def, z.f) }));
  };
  const nummer = (s, def, id) => (id !== undefined && def.je === "Kolonie" ? Ablage.aktuell(s).regeln.nummer(id) : id);

  const lies = (reihe, { id, ab, bis } = {}, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), nr = nummer(s, def, alsText(id)), je = def.art === "ereignis" ? 1 / 1000 : 60;
    const von = ab === undefined || ab === null ? -Infinity : ab * je, ende = bis === undefined || bis === null ? Infinity : bis * je;
    const r = sammle(s, def, nr, von, ende);
    return [...r.abschnitte].sort((x, y) => Blatt.idVor(x[0], y[0])).flatMap(([i, a]) =>
      ausgabe(r.def, i, Blatt.sortiert(r.def, a).filter((z) => z.t >= von && z.t <= ende), Katalog.TAKT[s]));
  };

  // Neueste zuerst. Reicht "heute" nicht, kommen die Monate dazu, der jüngste zuerst.
  const letzte = (reihe, id, n = 1, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), nr = nummer(s, def, alsText(id)) || "", takt = Katalog.TAKT[s];
    // Beim Stand steht der Beginn eines Abschnitts erst fest, wenn der davor bekannt ist
    const genug = def.art === "stand" ? n + 1 : n;
    const monate = monateVon(s, def).reverse();
    let von = Infinity, liste = [];
    for (let i = 0; i <= monate.length; i++) {
      const r = sammle(s, def, nr, von, Infinity), a = r.abschnitte.get(nr);
      liste = a ? ausgabe(r.def, nr, Blatt.sortiert(r.def, a), takt) : [];
      if (liste.length >= genug || i === monate.length) { break; }
      von = Blatt.grenzen(monate[i].slice(0, 7))[0];
    }
    return liste.slice(-n).reverse();
  };

  const zeile = (s, def, id, t) => {
    const suche = (b) => {
      const r = b && b.reihen.get(def.name), a = r && r.abschnitte.get(id);
      return (a && a.get(t)) || null;
    };
    const da = suche(Ablage.aktuell(s).blatt);
    if (da || t >= Ablage.grenze()) { return da; }
    const name = Blatt.monatVon(t) + ":" + def.blatt;
    return suche(monatsteil(s, name, def, id));
  };
  const hat = (reihe, tick, id, feld, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), t = tick * 60, { regeln } = Ablage.aktuell(s), nr = nummer(s, def, alsText(id)) || "";
    if (regeln.pruefe(def, alsText(id) || "", t, t) === null) { return true; }
    const z = zeile(s, def, nr, t);
    if (!z || !feld) { return !!z; }
    const i = def.felder.findIndex((f) => f.name === feld);
    if (i < 0) { throw new Error("Unbekanntes Feld " + reihe + "." + feld); }
    return z.f[i] !== null;
  };

  // ---------- Schreiben ----------
  const schreibe = (reihe, eintraege, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), neu = Blatt.neu(s, "", "neu"), { regeln } = Ablage.aktuell(s), takt = Katalog.TAKT[s];
    let n = 0;
    for (const e of Array.isArray(eintraege) ? eintraege : [eintraege]) {
      let f = zellen(def, e.werte);
      if (f.every((c) => c === null)) { continue; }
      if (def.art === "ereignis") {
        const t = Math.floor(e.zeit / 1000), k = Katalog.kennung(def, t, f);
        if (!(t > 0)) { throw new Error("Ereignis ohne Zeit in " + reihe); }
        if (regeln.pruefe(def, "", k, t) === null || ereignisDa(s, def, t, k)) { continue; }
        Blatt.setze(neu, def, "", t, f);
        n++;
        continue;
      }
      if (!Number.isInteger(e.tick) || e.tick <= 0 || e.tick % takt) { throw new Error("Kein gültiger Tick in " + reihe + ": " + e.tick); }
      if (!!def.je === (e.id === null || e.id === undefined)) { throw new Error("Nummer fehlt oder ist zu viel in " + reihe); }
      const t = e.tick * 60, id = nummer(s, def, alsText(e.id)) || "";
      if (regeln.pruefe(def, id, t, t) === null) { continue; }
      const alt = zeile(s, def, id, t);
      if (alt) { // die erste Ablesung bleibt; nur Gruppen, die jetzt vollständiger sind, kommen dazu
        const bekannt = (g, z) => g.filter((i) => z[i] !== null).length;
        const besser = def.gruppen.filter((g) => bekannt(g, f) > bekannt(g, alt.f)).flat();
        if (!besser.length) { continue; }
        f = f.map((c, i) => (besser.includes(i) ? c : null));
      }
      Blatt.setze(neu, def, id, t, f);
      n++;
    }
    if (n) { Ablage.annehmen(s, neu); }
    return n;
  };
  const ereignisDa = (s, def, t, k) => {
    const in_ = (b) => { const r = b && b.reihen.get(def.name), a = r && r.abschnitte.get(""); return !!a && a.has(k); };
    return in_(Ablage.aktuell(s).blatt) || (t < Ablage.grenze() && in_(monatsteil(s, Blatt.monatVon(t) + ":" + def.blatt, def, "")));
  };
  // Liste aus Messungen {reihe, tick, id} und Ereignissen {reihe, zeit, werte}, so wie lies() sie geliefert hat. Alles auf einmal, denn
  // jede neue Löschregel lässt pflege() sämtliche Monate prüfen.
  const loesche = (liste, s = Seite.server) => {
    for (const { reihe, tick, id, zeit, werte } of liste) {
      const def = defVon(reihe), nr = nummer(s, def, alsText(id)) || "";
      const schluessel = def.art === "ereignis" ? Katalog.kennung(def, Math.floor(zeit / 1000), zellen(def, werte)) : tick * 60;
      Zustand.setze("geloescht", Mischen.loeschKennung(reihe, nr, schluessel), "ja", s);
    }
    Ablage.pflege(s);
  };

  // ---------- Übersichten ----------
  // Tick der jüngsten Übersicht, die nachweislich vollständig ist: So viele Kolonien wie angekündigt sind auch da.
  const letzteUebersicht = (s) => {
    const suche = (konto, kolonie) => {
      const a = konto && konto.abschnitte.get("");
      if (!a) { return null; }
      const feld = konto.def.felder.findIndex((f) => f.name === "kolonien");
      for (const { t, f } of Blatt.sortiert(konto.def, a).reverse()) {
        if (f[feld] === null) { continue; }
        let da = 0;
        if (kolonie) { for (const k of kolonie.abschnitte.values()) { if (k.has(t)) { da++; } } }
        if (da >= Number(f[feld])) { return t; }
      }
      return null;
    };
    const { reihen } = Ablage.aktuell(s).blatt;
    const t = suche(reihen.get("konto"), reihen.get("kolonie"));
    if (t !== null) { return t; }
    const monat = monateVon(s, defVon("konto")).pop(); // länger als zwei Tage nicht gespielt
    if (!monat) { return null; }
    const [ab, bis] = Blatt.grenzen(monat.slice(0, 7));
    return suche(sammle(s, defVon("konto"), undefined, ab, bis - 1), sammle(s, defVon("kolonie"), undefined, ab, bis - 1));
  };

  const kolonien = (s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon("kolonie"), aus = new Map(), ia = def.felder.findIndex((f) => f.name === "art");
    const dazu = (id, von, bis, art) => {
      const k = aus.get(id) || { id, art: null, von, bis };
      aus.set(id, { id, art: art || k.art, von: Math.min(k.von, von), bis: Math.max(k.bis, bis) });
    };
    const artIn = (a) => { for (const { f } of a.values()) { if (f[ia]) { return f[ia]; } } return null; };
    for (const name of monateVon(s, def)) {
      for (const [id, x] of ausMonat(s, name, " spannen", (text) => Blatt.spannen(text, "kolonie"), new Map())) {
        let art = x.erste[ia];
        if (!art) { const m = monatsteil(s, name, def, id); art = m ? artIn(m.reihen.get("kolonie").abschnitte.get(id)) : null; }
        dazu(id, x.von, x.bis, art);
      }
    }
    const r = Ablage.aktuell(s).blatt.reihen.get("kolonie");
    if (r) { for (const [id, a] of r.abschnitte) { const t = [...a.keys()]; dazu(id, Math.min(...t), Math.max(...t), artIn(a)); } }
    const voll = letzteUebersicht(s);
    return [...aus.values()].sort((a, b) => Blatt.idVor(a.id, b.id))
      .map((k) => ({ id: k.id, art: k.art, aktiv: voll === null || k.bis >= voll, von: k.von / 60, bis: k.bis / 60 }));
  };

  const umfang = (s = Seite.server) => {
    Ablage.bereit(s);
    const aus = new Map();
    for (const name of [...Ablage.monate(s), "heute"]) {
      for (const i of ausMonat(s, name, " inhalt", Blatt.inhalt, [])) {
        const u = aus.get(i.reihe) || { reihe: i.reihe, messungen: 0, zeichen: 0, letzter: null };
        u.messungen += i.messungen;
        u.zeichen += i.zeichen;
        if (i.bis !== null) { u.letzter = Math.max(u.letzter || 0, Math.floor(i.bis / 60)); }
        aus.set(i.reihe, u);
      }
    }
    // Was seit dem Öffnen der Seite dazukam, liegt noch im Eingang und zählt ab dem nächsten Aufruf mit
    return [...aus.values()];
  };

  return {
    schreibe, lies, letzte, hat, loesche, kolonien, umfang,
    kaputte: (s = Seite.server) => Ablage.kaputte(s),
    kaputtText: (schluessel) => Manager.lies(schluessel, ""),
    lagereAus: (monate, nachweis, s = Seite.server) => Ablage.lagereAus(s, monate, nachweis),
    ausgelagert: (s = Seite.server) => Ablage.ausgelagert(s),
  };
})();
