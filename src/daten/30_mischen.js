// Blätter zusammenführen. Das Ergebnis hängt nur davon ab, WAS zusammenkommt, nie von Reihenfolge
// oder Wiederholung. Sonst schreiben sich zwei Geräte beim Abgleich endlos gegenseitig um.
// Regeln: refactor/SPEICHERFORMAT.md, Abschnitte 4 und 6.
const Mischen = (() => {
  // Rangfolge zweier Fassungen einer Feldgruppe, < 0 = x geht vor. Vollständige Ordnung auf dem Inhalt.
  const vergleiche = (def, g, x, y) => {
    const felder = def.gruppen[g];
    const bekannt = (f) => felder.filter((i) => f[i] !== null).length;
    const d = bekannt(y) - bekannt(x);
    if (d) { return d; }
    if (def.naeher[g]) {
      const a = def.naeher[g](x), b = def.naeher[g](y);
      for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return a[i] - b[i]; } }
    }
    for (const i of felder) {
      if (x[i] === y[i]) { continue; }
      if (x[i] === null) { return 1; }
      if (y[i] === null) { return -1; }
      return x[i] < y[i] ? -1 : 1;
    }
    return 0;
  };

  // Zwei Fassungen desselben Datensatzes. Gibt x selbst zurück, wenn y nichts beiträgt.
  const verbinde = (def, x, y) => {
    if (Blatt.gleich(x, y)) { return x; }
    if (def.art === "eintrag") {
      const z = def.felder.findIndex((f) => f.name === "zeit"), zx = (z >= 0 && x[z]) || "", zy = (z >= 0 && y[z]) || "";
      if (zx !== zy) { return zx > zy ? x : y; }
      const tx = x.join("\n"), ty = y.join("\n");
      return tx >= ty ? x : y;
    }
    let aus = x;
    def.gruppen.forEach((felder, g) => {
      if (vergleiche(def, g, x, y) <= 0) { return; }
      if (aus === x) { aus = x.slice(); }
      for (const i of felder) { aus[i] = y[i]; }
    });
    return aus;
  };

  // Hat eine Seite Felder, die dieses Skript nicht kennt, bekommen beide dieselben Spalten.
  const angleichen = (def, r) => {
    if (r.def === def) { return r; }
    const platz = def.felder.map((f) => r.def.felder.findIndex((x) => x.name === f.name));
    const abschnitte = new Map();
    for (const [id, a] of r.abschnitte) {
      const n = new Map();
      for (const { t, f } of a.values()) {
        const neu = platz.map((p) => (p < 0 ? null : f[p]));
        n.set(def.art === "ereignis" ? Katalog.kennung(def, t, neu) : t, { t, f: neu });
      }
      abschnitte.set(id, n);
    }
    return { def, abschnitte };
  };
  const gemeinsam = (a, b) => {
    if (a === b) { return a; }
    const fehlt = b.felder.filter((f) => !a.felder.some((x) => x.name === f.name));
    if (!fehlt.length) { return a; }
    const eigene = Katalog.reihe(a.name);
    const extra = (d) => (eigene ? d.felder.slice(eigene.felder.length) : d.felder);
    if (eigene) { return Blatt.defErweitern(eigene, extra(a).concat(fehlt)); }
    // Unbekannte Reihe: die Spaltenfolge des vollständigeren Blatts, sonst alphabetisch
    if (b.felder.length === a.felder.length + fehlt.length) { return b; }
    const felder = extra(a).concat(fehlt).sort((x, y) => (x.name < y.name ? -1 : 1));
    return { ...a, felder, gruppen: felder.map((f, i) => [i]), naeher: felder.map(() => null) };
  };

  // Nur bei Ereignissen: Bei Einträgen ist t der Name, bei Messungen ohnehin gleich
  const frueher = (def, x, y) => def.art === "ereignis" && x.t < y.t;

  // quelle in ziel einmischen (ziel wird verändert). Rückgabe: Zahl neuer oder geänderter Datensätze
  const hinein = (ziel, quelle) => {
    let n = 0;
    for (const [name, rq] of quelle.reihen) {
      let rz = ziel.reihen.get(name);
      if (!rz) { ziel.reihen.set(name, rz = { def: rq.def, abschnitte: new Map() }); }
      const def = gemeinsam(rz.def, rq.def), q = angleichen(def, rq);
      if (rz.def !== def) { rz = angleichen(def, rz); ziel.reihen.set(name, rz); }
      for (const [id, a] of q.abschnitte) {
        let az = rz.abschnitte.get(id);
        if (!az) { rz.abschnitte.set(id, az = new Map()); }
        for (const [k, zeile] of a) {
          const alt = az.get(k);
          if (!alt) { az.set(k, zeile); n++; continue; }
          const f = verbinde(def, alt.f, zeile.f);
          // Dieselbe Fütterung, zweimal mit etwas anderer Zeit notiert: Die frühere gilt, sonst schrieben zwei Geräte abwechselnd ihre
          const t = frueher(def, zeile, alt) ? zeile.t : alt.t;
          if (f !== alt.f || t !== alt.t) { az.set(k, { t, f }); n++; }
        }
      }
    }
    return n;
  };

  // Steht alles aus quelle schon in ziel (oder etwas, das vorgeht)?
  const enthaelt = (ziel, quelle) => {
    for (const [name, rq] of quelle.reihen) {
      const rz = ziel.reihen.get(name);
      const def = rz && gemeinsam(rz.def, rq.def), q = rz && angleichen(def, rq), z = rz && angleichen(def, rz);
      for (const [id, a] of (q || rq).abschnitte) {
        const az = z && z.abschnitte.get(id);
        for (const [k, zeile] of a) {
          const alt = az && az.get(k);
          if (!alt || frueher(def, zeile, alt) || verbinde(def, alt.f, zeile.f) !== alt.f) { return false; }
        }
      }
    }
    return true;
  };

  // ---------- Vergessen, umgezogen, gelöscht ----------
  const sekunden = (wert) => { const t = Date.parse(wert); return Number.isNaN(t) ? -Infinity : t / 1000; };
  const loeschKennung = (reihe, id, schluessel) =>
    [reihe, id || "-", typeof schluessel === "number" ? new Date(schluessel * 1000).toISOString().slice(0, 16) : schluessel].join(" ");

  // Regeln aus dem Blatt "zustand" (oder keinem)
  const regeln = (zustand) => {
    const lies = (name) => {
      const r = zustand && zustand.reihen.get("zustand"), a = r && r.abschnitte.get(name);
      return a ? [...a.values()].filter((z) => z.f[0]).map((z) => [z.t, z.f[0]]) : [];
    };
    const vergessen = new Map(lies("vergessen").map(([id, w]) => [id, sekunden(w)]));
    const umgezogen = new Map(lies("umgezogen")), geloescht = new Set(lies("geloescht").map((x) => x[0]));
    const kennung = Blatt.pruefsumme(JSON.stringify([[...vergessen], [...umgezogen], [...geloescht]].map((l) => l.sort())));
    const leer = !vergessen.size && !umgezogen.size && !geloescht.size;
    // Aktuelle Nummer einer Kolonie; die Grenze schützt vor einem Kreis aus widersprüchlichen Umzügen
    const nummer = (id) => { for (let n = 0; umgezogen.has(id) && n < 50; n++) { id = umgezogen.get(id); } return id; };
    // null = der Datensatz entfällt, sonst die Nummer, unter der er gilt
    const pruefe = (def, id, schluessel, t) => {
      if (def.art === "eintrag") { return id; }
      if (vergessen.has("alles") && t <= vergessen.get("alles")) { return null; }
      for (let n = 0; ; n++) {
        if (geloescht.size && geloescht.has(loeschKennung(def.name, id, schluessel))) { return null; }
        if (def.je !== "Kolonie") { return id; }
        if (vergessen.has(id) && t <= vergessen.get(id)) { return null; }
        if (!umgezogen.has(id) || n >= 50) { return id; }
        id = umgezogen.get(id);
      }
    };
    return { kennung, leer, nummer, pruefe, vergessen };
  };

  // Regeln auf ein Blatt anwenden (wird verändert). Rückgabe: Zahl betroffener Datensätze
  const bereinige = (b, r) => {
    if (r.leer) { return 0; }
    let n = 0;
    for (const [name, { def, abschnitte }] of [...b.reihen]) {
      if (def.art === "eintrag") { continue; }
      const spalte = def.art === "ereignis" ? def.felder.findIndex((f) => f.name === "kolonie") : -1;
      const bleibt = Blatt.neu(b.server, b.monat, b.name), umgeschrieben = [];
      let anders = 0;
      for (const [id, a] of abschnitte) {
        const um = Blatt.neu(b.server, b.monat, b.name);
        for (const [k, z] of a) {
          let ziel = r.pruefe(def, id, k, z.t), f = z.f;
          if (ziel !== null && spalte >= 0 && f[spalte] !== null) { // Ereignisse nennen die Kolonie als Feld
            const kolonie = r.pruefe({ name, art: "tick", je: "Kolonie" }, f[spalte], k, z.t);
            if (kolonie === null) { ziel = null; }
            else if (kolonie !== f[spalte]) { f = f.slice(); f[spalte] = kolonie; }
          }
          if (ziel === id && f === z.f) { Blatt.setze(bleibt, def, id, z.t, f); continue; }
          anders++;
          if (ziel !== null) { Blatt.setze(um, def, ziel, z.t, f); }
        }
        umgeschrieben.push(um);
      }
      if (!anders) { continue; }
      n += anders;
      umgeschrieben.forEach((um) => hinein(bleibt, um));
      if (bleibt.reihen.size) { b.reihen.set(name, bleibt.reihen.get(name)); } else { b.reihen.delete(name); }
    }
    return n;
  };

  // Zwei Blätter als Text mischen. "" steht für ein fehlendes Blatt. Wirft bei kaputten und neueren
  // Blättern (err.art), dann bleibt alles, wie es ist.
  const blatt = (a, b) => {
    if (!a && !b) { return ""; }
    if (!a || !b) { return Blatt.schreibe(Blatt.lies(a || b)); }
    const x = Blatt.lies(a), y = Blatt.lies(b);
    if (x.server !== y.server || Blatt.kennung(x) !== Blatt.kennung(y)) { throw Blatt.kaputt("Verschiedene Blätter"); }
    hinein(x, y);
    return Blatt.schreibe(x);
  };

  return { blatt, hinein, enthaelt, verbinde, vergleiche, regeln, bereinige, loeschKennung };
})();
