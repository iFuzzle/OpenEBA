// Blätter im Speicher des Browsers: Eingang, "heute", Monate, Zustände.
//
// Mehrere Tabs schreiben ohne Sperre in denselben Speicher. Damit dabei nichts verloren geht,
// gelten zwei Regeln (Begründung in refactor/SPEICHERFORMAT.md, Abschnitt 5):
//  1. Gelesen wird immer in der Richtung, in der die Daten wandern: Eingang, heute, Monat. Wer ein
//     Blatt schreibt, mischt alles hinein, was er davor gelesen hat.
//  2. Entfernt wird etwas erst, wenn es an der nächsten Stelle schon gelesen wurde.
// Wer hier etwas ändert, muss diese Reihenfolge erhalten.
const Ablage = (() => {
  const NEU = "neu:", KAPUTT = "kaputt:";
  const EINGANG_ALTER = 60000;     // so lange bleibt ein Blatt mindestens im Eingang
  const PFLEGE_ALLE = 5 * 60000;   // für Tabs, die lange offen bleiben (Helferskript)
  const schluessel = (s, name) => "myr:" + s + ":" + name;
  const amGeraet = (s, name) => "myr:geraet:" + s + ":" + name;

  // ---------- Werte in Einträgen: Text bleibt Text, alles andere steht als JSON hinter "=" ----------
  const kodiere = (w) => (w === null || w === undefined ? "" : typeof w === "string" && w[0] !== "=" ? w : "=" + JSON.stringify(w));
  const dekodiere = (s) => {
    if (!s || s[0] !== "=") { return s; }
    try { return JSON.parse(s.slice(1)); } catch (err) { return s; }
  };

  // ---------- Lesen ----------
  const gelesen = new Map(); // Speicherschlüssel → {text, blatt, art}; gilt, solange der Text gleich ist
  const melde = (name, err) => Meldung.fehler(
    err.art === "neuer"
      ? "Gespeicherte Daten („" + name + "“) stammen von einem neueren Skript. Bitte Myrmidon aktualisieren"
      : "Gespeicherte Daten („" + name + "“) sind beschädigt. Alles andere läuft weiter", err);

  const zerlege = (k, text, pruefe, name) => {
    const alt = gelesen.get(k);
    if (alt && alt.text === text) { return alt; }
    const e = { text, blatt: null, art: "leer" };
    if (text !== "") {
      try {
        const b = Blatt.lies(text);
        if (!pruefe(b)) { throw Blatt.kaputt("Falscher Server oder Name: " + b.server + " " + Blatt.kennung(b)); }
        e.blatt = b;
        e.art = "ok";
      } catch (err) {
        if (!err.art) { throw err; }
        e.art = err.art;
        melde(name, err);
      }
    }
    gelesen.set(k, e);
    return e;
  };
  const hole = (s, name) => {
    const k = schluessel(s, name);
    return zerlege(k, Manager.lies(k, ""), (b) => b.server === s && Blatt.kennung(b) === name, name);
  };
  const namen = (s) => {
    const vorn = schluessel(s, "");
    return Manager.alle().filter((k) => k.startsWith(vorn)).map((k) => k.slice(vorn.length));
  };
  const monate = (s) => namen(s).filter((n) => /^\d{4}-\d\d:/.test(n)).sort();
  const eingang = (s) => namen(s).filter((n) => n.startsWith(NEU)).sort().map((name) => {
    const k = schluessel(s, name), text = Manager.lies(k, "");
    return { ...zerlege(k, text, (b) => b.server === s, name), name, zeit: parseInt(name.slice(NEU.length), 36) };
  }).filter((e) => e.text !== "");

  // Ab hier gehört ein Tick nach "heute": gestern 0 Uhr UTC, in Sekunden
  const grenze = () => (Math.floor(Zeit.jetzt() / 86400000) - 1) * 86400;

  // Eingang und "heute" zusammen, dazu die Regeln für Vergessenes und Umgezogenes
  const stand = new Map();
  const aktuell = (s) => {
    const ein = eingang(s), teile = [...ein, hole(s, "heute"), hole(s, "zustand"), hole(s, "marken")];
    const alt = stand.get(s);
    if (alt && alt.teile.length === teile.length && alt.teile.every((e, i) => e.text === teile[i].text)) { return alt; }
    const blatt = Blatt.neu(s, "", "heute");
    for (const e of teile) { if (e.blatt) { Mischen.hinein(blatt, e.blatt); } }
    const regeln = Mischen.regeln(blatt);
    Mischen.bereinige(blatt, regeln);
    const neu = { teile, blatt, regeln };
    stand.set(s, neu);
    return neu;
  };

  // ---------- Schreiben ----------
  // Ein unlesbares Blatt wird nie überschrieben, sondern vorher unverändert weggelegt
  const beiseite = (s, name, text) => {
    const k = schluessel(s, KAPUTT + name + ":" + Zeit.jetzt());
    Manager.setze(k, text);
    if (Manager.lies(k, "") !== text) { throw new Error("Beschädigtes Blatt „" + name + "“ ließ sich nicht sichern"); }
  };
  const lege = (s, name, blatt, alt) => {
    const k = schluessel(s, name);
    if (alt.art === "kaputt") { beiseite(s, name, alt.text); }
    if (Blatt.leer(blatt)) {
      if (alt.text !== "") { Manager.loesche(k); }
      gelesen.delete(k);
      return;
    }
    const text = Blatt.schreibe({ ...blatt, server: s });
    if (text !== alt.text) { Manager.setze(k, text); }
    gelesen.set(k, { text, blatt, art: "ok" });
  };

  let laufnummer = 0;
  const seitPflege = new Map(); // Server → [Zeit der letzten Pflege, seither geschriebene Blätter]
  // Blatt oder fertigen Text in den Eingang legen. Jedes Mal ein neuer Schlüssel: So kann kein Tab
  // einem anderen etwas überschreiben.
  const annehmen = (s, inhalt) => {
    const text = typeof inhalt === "string" ? inhalt : Blatt.schreibe(inhalt, true);
    const zufall = Math.random().toString(36).slice(2, 8);
    Manager.setze(schluessel(s, NEU + Zeit.jetzt().toString(36) + "-" + zufall + (laufnummer++).toString(36)), text);
    const p = seitPflege.get(s);
    if (p) { p[1]++; }
  };

  const leeresBlatt = (s, name) => {
    const p = name.indexOf(":");
    return p < 0 ? Blatt.neu(s, "", name) : Blatt.neu(s, name.slice(0, p), name.slice(p + 1));
  };
  // Datensätze auf ihre Blätter verteilen: Map Blattname → Blatt
  const verteile = (blatt, ab, aus = new Map()) => {
    const s = blatt.server;
    let monat = "", von = 0, bis = 0;
    for (const { def, abschnitte } of blatt.reihen.values()) {
      if (def.blatt === "einstellungen") { continue; }
      for (const [id, a] of abschnitte) {
        for (const { t, f } of a.values()) {
          let name;
          if (def.art === "eintrag") { name = Katalog.blattVon(def.name, id); }
          else if (t >= ab) { name = "heute"; }
          else {
            if (t < von || t >= bis) { monat = Blatt.monatVon(t); [von, bis] = Blatt.grenzen(monat); }
            name = monat + ":" + def.blatt;
          }
          let ziel = aus.get(name);
          if (!ziel) { aus.set(name, ziel = leeresBlatt(s, name)); }
          Blatt.setze(ziel, def, id, t, f);
        }
      }
    }
    return aus;
  };

  const ZUSTAENDE = ["zustand", "marken"];
  // Eingang einarbeiten und Altes aus "heute" in die Monate umlagern. fremd = {name, blatt} aus dem
  // WebDAV-Ordner, wird gleich mit eingemischt. Die Reihenfolge der Schritte ist wesentlich, siehe oben.
  const pflege = (s, fremd) => {
    seitPflege.set(s, [Zeit.jetzt(), 0]);
    // Mit der Zurück-Taste geholt: Der Speicherstand dieser Seite kann alt sein. Neues landet weiter im Eingang, einarbeiten soll es die
    // nächste Seite.
    if (Manager.veraltet()) { return; }
    const ein = eingang(s), heute = hole(s, "heute"), ab = grenze();
    for (const e of ein) {
      if (e.art === "kaputt") { beiseite(s, e.name, e.text); Manager.loesche(schluessel(s, e.name)); }
    }
    const lesbar = ein.filter((e) => e.blatt);
    const teile = new Map(), stehtSchon = new Map(); // Blattname → was dorthin gehört; ob es beim Lesen schon dort stand
    let regeln = null, regelnNeu = false;
    const dazu = (name, blatt) => {
      const da = teile.get(name);
      if (da) { Mischen.hinein(da, blatt); } else { teile.set(name, Blatt.kopie(blatt)); }
    };
    const einarbeiten = (name) => {
      const alt = hole(s, name), teil = teile.get(name);
      if (alt.art === "neuer") { stehtSchon.set(name, false); return; }
      const da = Blatt.leer(teil) || (!!alt.blatt && Mischen.enthaelt(alt.blatt, teil));
      stehtSchon.set(name, da);
      if (da && !regelnNeu) { return; }
      const blatt = alt.blatt ? Blatt.kopie(alt.blatt) : leeresBlatt(s, name);
      const neu = Mischen.hinein(blatt, teil), weg = regelnNeu ? Mischen.bereinige(blatt, regeln) : 0;
      if (neu || weg) { lege(s, name, blatt, alt); }
    };

    // 1. Zustände zuerst, sie bestimmen, was von den Messungen noch gilt
    const verteilt = lesbar.map((e) => verteile(e.blatt, ab));
    for (const v of verteilt) { for (const n of ZUSTAENDE) { if (v.has(n)) { dazu(n, v.get(n)); } } }
    if (fremd && ZUSTAENDE.includes(fremd.name)) { dazu(fremd.name, fremd.blatt); }
    for (const n of ZUSTAENDE) { if (teile.has(n)) { einarbeiten(n); } }
    regeln = Mischen.regeln(hole(s, "zustand").blatt);
    const merker = amGeraet(s, "bereinigt");
    regelnNeu = Manager.lies(merker, Mischen.regeln(null).kennung) !== regeln.kennung;

    // 2. Messungen: Eingang, Fremdes und Altes aus "heute" gehören in ihre Blätter
    const messungen = (blatt) => {
      const b = Blatt.kopie(blatt);
      Mischen.bereinige(b, regeln);
      const v = verteile(b, ab);
      ZUSTAENDE.forEach((n) => v.delete(n));
      return v;
    };
    const jeEingang = lesbar.map((e) => messungen(e.blatt));
    const ausHeute = heute.blatt ? messungen(heute.blatt) : new Map();
    for (const v of [...jeEingang, ausHeute]) { for (const [n, b] of v) { dazu(n, b); } }
    if (fremd && !ZUSTAENDE.includes(fremd.name)) {
      const b = Blatt.kopie(fremd.blatt);
      Mischen.bereinige(b, regeln);
      // Ein fremdes Monatsblatt bleibt beisammen, auch wenn es schon Zeilen von gestern enthält
      if (fremd.name === "heute") { for (const [n, x] of verteile(b, ab)) { dazu(n, x); } } else { dazu(fremd.name, b); }
    }
    if (regelnNeu) { for (const n of monate(s)) { if (!teile.has(n)) { teile.set(n, leeresBlatt(s, n)); } } }
    for (const n of [...teile.keys()].sort()) { if (n !== "heute" && !ZUSTAENDE.includes(n)) { einarbeiten(n); } }

    // 3. "heute" neu: Aktuelles, dazu Altes, das beim Lesen eben noch nicht im Monatsblatt stand
    if (heute.art !== "neuer") {
      const neu = teile.get("heute") || leeresBlatt(s, "heute");
      for (const [n, b] of ausHeute) { if (n !== "heute" && !stehtSchon.get(n)) { Mischen.hinein(neu, b); } }
      if (heute.text !== "" || !Blatt.leer(neu)) { lege(s, "heute", neu, heute); }
    }
    if (regelnNeu) { Manager.setze(merker, regeln.kennung); }

    // 4. Eingang leeren: nur, was beim Lesen oben schon überall angekommen war
    lesbar.forEach((e, i) => {
      if (Zeit.jetzt() - e.zeit < EINGANG_ALTER) { return; }
      const angekommen = ZUSTAENDE.every((n) => !verteilt[i].has(n) || stehtSchon.get(n))
        && [...jeEingang[i]].every(([n, b]) => (n === "heute" ? !!heute.blatt && Mischen.enthaelt(heute.blatt, b) : stehtSchon.get(n)));
      if (angekommen) { const k = schluessel(s, e.name); Manager.loesche(k); gelesen.delete(k); }
    });
  };
  // Beim ersten Zugriff einer Seite, danach nur noch, wenn sich etwas angesammelt hat
  const bereit = (s) => {
    const p = seitPflege.get(s);
    if (!p || p[1] > 20 || (p[1] && Zeit.jetzt() - p[0] > PFLEGE_ALLE)) { pflege(s); }
  };

  // ---------- Für den Abgleich ----------
  const PFAD = /^([ns])\/(?:(heute|zustand|marken)|\d{4}\/(\d{4}-\d\d)-((?!.*\.kaputt-)[\w.-]+))\.txt$/;
  const datei = (s, name) => {
    const p = name.indexOf(":");
    return s + "/" + (p < 0 ? name : name.slice(0, 4) + "/" + name.slice(0, p) + "-" + name.slice(p + 1)) + ".txt";
  };
  const ausDatei = (pfad) => {
    const m = PFAD.exec(pfad);
    return m ? { server: m[1], blatt: m[2] || m[3] + ":" + m[4] } : null;
  };

  // Was von "heute" in den Ordner gehört: nichts, was schon in die Monatsblätter gehört
  const nurAktuelles = (b, s, nimm) => {
    const aus = Blatt.neu(s, "", "heute"), ab = grenze();
    if (!b) { return aus; }
    for (const { def, abschnitte } of b.reihen.values()) {
      if (!nimm(def.name)) { continue; }
      for (const [id, a] of abschnitte) { for (const { t, f } of a.values()) { if (t >= ab) { Blatt.setze(aus, def, id, t, f); } } }
    }
    return aus;
  };
  const summeVon = (text) => { const m = /\nEnde\t([0-9a-f]{8})\n?$/.exec(text.slice(-20)); return m ? m[1] : text ? Blatt.pruefsumme(text) : ""; };
  const pruef = (s, name, { ohne = [] } = {}) => {
    if (name !== "heute") { return summeVon(Manager.lies(schluessel(s, name), "")); }
    const b = nurAktuelles(hole(s, "heute").blatt, s, (n) => !ohne.includes(n));
    return Blatt.leer(b) ? "" : summeVon(Blatt.schreibe(b));
  };
  // Text aus dem Ordner (leer = Datei fehlt) mit dem eigenen Stand mischen und ablegen.
  // text = was in den Ordner gehört. Wirft bei kaputten und neueren Dateien (err.art), ohne etwas zu ändern.
  const einmischen = (s, name, fern, { ohne = [] } = {}) => {
    let fremd = null;
    if (fern) {
      fremd = Blatt.lies(fern);
      if (fremd.server !== s || Blatt.kennung(fremd) !== name) { throw Blatt.kaputt("Falsche Datei: " + fremd.server + " " + Blatt.kennung(fremd)); }
    }
    if (hole(s, name).art === "neuer") { throw Blatt.fehler("neuer", "Blatt „" + name + "“ stammt von einem neueren Skript"); }
    const vorher = Manager.lies(schluessel(s, name), "");
    pflege(s, fremd && { name, blatt: fremd });
    let blatt = hole(s, name).blatt || leeresBlatt(s, name);
    if (name === "heute") {
      blatt = nurAktuelles(blatt, s, (n) => !ohne.includes(n));
      // Was andere Geräte von einer hier ausgelassenen Reihe hochgeladen haben, bleibt im Ordner stehen
      if (fremd && ohne.length) { Mischen.hinein(blatt, nurAktuelles(fremd, s, (n) => ohne.includes(n))); }
    }
    return {
      text: Blatt.leer(blatt) ? "" : Blatt.schreibe({ ...blatt, server: s }),
      pruef: pruef(s, name, { ohne }), geaendert: vorher !== Manager.lies(schluessel(s, name), ""),
    };
  };
  // Damit beginnt jeder Lauf: Was auf dieser Seite schon aufgezeichnet wurde, soll gleich mit hinauf
  const liste = (s) => {
    const p = seitPflege.get(s);
    if (!p || p[1]) { pflege(s); }
    const da = new Set(namen(s));
    return [...monate(s), ...["zustand", "marken", "heute"].filter((n) => da.has(n))];
  };

  // ---------- Aufbewahrung ----------
  const ausgelagert = (s) => { try { return JSON.parse(Manager.lies(amGeraet(s, "ausgelagert"), "[]")); } catch (err) { return []; } };
  const lagereAus = (s, anzahl, nachweis) => {
    if (!(anzahl >= 1)) { return []; }
    pflege(s);
    const jetzt = new Date(Zeit.jetzt()), ab = new Date(Date.UTC(jetzt.getUTCFullYear(), jetzt.getUTCMonth() - anzahl, 1)).toISOString().slice(0, 7);
    // Was noch unterwegs in ein Monatsblatt ist, hält dieses Blatt auf dem Gerät
    const unterwegs = new Set();
    for (const e of [...eingang(s), hole(s, "heute")]) {
      if (e.blatt) { for (const n of verteile(e.blatt, grenze()).keys()) { unterwegs.add(n); } }
    }
    const weg = [];
    for (const name of monate(s)) {
      if (name.slice(0, 7) >= ab || unterwegs.has(name) || hole(s, name).art !== "ok") { continue; }
      const fern = nachweis(name);
      if (!fern || fern !== pruef(s, name)) { continue; }
      Manager.setze(amGeraet(s, "ausgelagert"), JSON.stringify([...new Set([...ausgelagert(s), name])].sort()));
      Manager.loesche(schluessel(s, name));
      gelesen.delete(schluessel(s, name));
      weg.push(name);
    }
    return weg;
  };

  const kaputte = (s) => namen(s).filter((n) => n.startsWith(KAPUTT)).map((n) => {
    const p = n.lastIndexOf(":"), k = schluessel(s, n);
    return { schluessel: k, blatt: n.slice(KAPUTT.length, p), zeit: Number(n.slice(p + 1)), zeichen: Manager.lies(k, "").length };
  });
  // Alle Messungen eines Servers von diesem Gerät nehmen. Was der Nutzer selbst angelegt hat (Sammlung, Markierungen, gesuchte Arten,
  // Verkaufspreise), bleibt. Gerätewerte eines Servers beginnen mit myr:geraet:n: oder enden auf :n oder _n
  const leere = (s) => {
    // Sonst verschwände mit dem Eingang auch, was dort noch an Zuständen liegt. Ist der Speicher voll, muss das Löschen trotzdem gehen.
    try { pflege(s); } catch (err) { console.warn("Myrmidon: vor dem Löschen", err); }
    const bleibt = ZUSTAENDE.map((n) => schluessel(s, n));
    for (const k of Manager.alle()) {
      if (bleibt.includes(k)) { continue; }
      if (k.startsWith(schluessel(s, "")) || k.startsWith(amGeraet(s, "")) || (k.startsWith("myr:geraet:") && /[_:]/.test(k.slice(-2, -1)) && k.endsWith(s))) { Manager.loesche(k); }
    }
    gelesen.clear();
    stand.delete(s);
    seitPflege.delete(s);
  };

  return {
    kodiere, dekodiere, schluessel, hole, melde, monate, aktuell, grenze, annehmen, pflege, bereit,
    datei, ausDatei, einmischen, pruef, liste, lagereAus, ausgelagert, kaputte, leere,
  };
})();
