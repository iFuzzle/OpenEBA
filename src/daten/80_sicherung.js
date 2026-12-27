// Export, Import und Löschen auf diesem Gerät. Die Datei besteht aus denselben Blättern wie der
// Speicher, dazu eines mit den Einstellungen. Zugangsdaten kommen nie hinein und nie heraus.
const Sicherung = (() => {
  const NAME = { n: "Normalserver", s: "Speedserver" };
  const OPT = "myr:opt:", FELD = "myr:feld:", GERAET = "myr:geraet:";
  const eigenes = (schluessel) => !/^abgleich/.test(schluessel); // Zugang zum WebDAV-Ordner bleibt auf dem Gerät
  const VOM_UMWANDLER = ["sammlung_text"]; // einzige Gerätewerte, die eine Datei setzen darf

  // ---------- Export ----------
  const einstellungen = () => {
    const b = Blatt.neu("b", "", "einstellungen");
    for (const k of Manager.alle()) {
      const [reihe, vorn] = k.startsWith(OPT) ? ["option", OPT] : k.startsWith(FELD) ? ["feld", FELD] : ["", ""];
      const name = k.slice(vorn.length);
      if (!reihe || !eigenes(name)) { continue; }
      const w = Manager.lies(k, "");
      Blatt.setze(b, Katalog.reihe(reihe), "", name, [reihe === "option" ? (w === true ? "an" : "aus") : String(w)]);
    }
    return b;
  };
  const exportiere = ({ server } = {}) => {
    const texte = [];
    for (const s of server ? [server] : ["n", "s"]) {
      Ablage.pflege(s); // danach steckt der Eingang in den Blättern, auch der von anderen Tabs
      for (const name of Ablage.liste(s)) {
        const e = Ablage.hole(s, name);
        if (e.art === "ok" || e.art === "neuer") { texte.push(e.text); }
      }
    }
    const e = einstellungen();
    if (!Blatt.leer(e)) { texte.push(Blatt.schreibe(e)); }
    return Blatt.buendeln(texte);
  };

  // ---------- Import ----------
  const pruefe = (roh) => {
    const text = String(roh || "").trim();
    if (!text) { throw new Error("Die Datei ist leer."); }
    if (/^\{/.test(text) && /"openEBA-history"/.test(text.slice(0, 2000))) {
      throw new Error("Das ist eine Datei aus dem alten openEBA. Bitte erst mit dem Umwandler umwandeln und dann dessen Ergebnis importieren.");
    }
    if (!/^\uFEFF?Ameisenblatt\t/.test(text)) { throw new Error("Das ist keine Sicherung von Myrmidon."); }
    const { texte, vollstaendig } = Blatt.entbuendeln(text), blaetter = [], kaputt = [];
    for (const t of texte) {
      try { blaetter.push(Blatt.lies(t)); } catch (err) {
        if (err.art === "neuer") { throw new Error("Die Datei stammt von einem neueren Myrmidon. Bitte erst das Skript aktualisieren. Es wurde nichts importiert."); }
        if (!err.art) { throw err; }
        const z = t.slice(0, t.indexOf("\n")).split("\t");
        kaputt.push([z[2], z[3] === "-" ? "" : z[3], z[4]].filter(Boolean).join(" ") || "unbekannt");
      }
    }
    if (!blaetter.length) { throw new Error("In der Datei ist kein Blatt lesbar. Es wurde nichts importiert."); }
    return { blaetter, vollstaendig, kaputt };
  };
  const anzahl = (n, eins, viele) => Format.ganz(n) + " " + (n === 1 ? eins : viele);

  const warnungen = ({ vollstaendig, kaputt }) => [
    ...(vollstaendig ? [] : ["Achtung: Die Datei ist unvollständig, das Ende fehlt."]),
    ...(kaputt.length ? ["Nicht lesbar und ausgelassen: " + kaputt.join(", ")] : []),
  ];
  const vorschau = (text) => {
    const p = pruefe(text), zeilen = [];
    for (const s of ["n", "s"]) {
      const kolonien = new Set(), listen = new Set();
      let n = 0, von = Infinity, bis = -Infinity;
      for (const b of p.blaetter) {
        if (b.server !== s) { continue; }
        for (const { def, abschnitte } of b.reihen.values()) {
          for (const [id, a] of abschnitte) {
            if (def.name === "kolonie") { kolonien.add(id); }
            if (def.art === "eintrag") { listen.add(id); continue; }
            for (const { t } of a.values()) { n++; if (t < von && def.art !== "ereignis") { von = t; } if (t > bis) { bis = t; } }
          }
        }
      }
      if (!n && !listen.size) { continue; }
      zeilen.push(NAME[s] + ": " + [
        anzahl(kolonien.size, "Kolonie", "Kolonien"),
        anzahl(n, "Messung", "Messungen") + (von < Infinity ? " vom " + Zeit.text(von * 1000).slice(0, 10) + " bis " + Zeit.text(bis * 1000).slice(0, 10) : ""),
        ...(listen.size ? [anzahl(listen.size, "Liste", "Listen") + " (zum Beispiel Sammlung oder Markierungen)"] : []),
      ].join(", "));
    }
    for (const b of p.blaetter) {
      if (b.name !== "einstellungen") { continue; }
      const wie = (r) => { const x = b.reihen.get(r); return x ? [...x.abschnitte.get("").values()] : []; };
      const an = wie("option").filter((e) => e.f[0] === "an").length;
      zeilen.push("Einstellungen: " + anzahl(an, "Option an", "Optionen an") + ", " + anzahl(wie("option").length - an, "aus", "aus") + ", " + anzahl(wie("feld").length, "Textfeld", "Textfelder"));
    }
    return { zeilen: [...zeilen, ...warnungen(p)] };
  };

  const zaehle = (s) => Reihen.umfang(s).reduce((n, u) => n + (u.reihe === "zustand" ? 0 : u.messungen), 0);
  const importiere = (text) => {
    const p = pruefe(text), server = [...new Set(p.blaetter.map((b) => b.server))].filter((s) => NAME[s]);
    let neu = 0, optionen = 0;
    for (const s of server) {
      Ablage.pflege(s);
      const vorher = zaehle(s);
      for (const b of p.blaetter) { if (b.server === s) { Ablage.annehmen(s, b); } }
      Ablage.pflege(s);
      neu += zaehle(s) - vorher;
    }
    for (const b of p.blaetter) {
      if (b.name !== "einstellungen") { continue; }
      for (const [reihe, { abschnitte }] of b.reihen) {
        for (const { t, f } of (abschnitte.get("") || new Map()).values()) {
          if (reihe === "option" && eigenes(t)) { Manager.setze(OPT + t, f[0] === "an"); optionen++; }
          if (reihe === "feld" && eigenes(t)) { Manager.setze(FELD + t, f[0] || ""); optionen++; }
          if (reihe === "geraet" && VOM_UMWANDLER.includes(t)) { Manager.setze(GERAET + t, f[0] || ""); }
        }
      }
    }
    return ["Importiert: " + (neu > 0 ? anzahl(neu, "neue Messung", "neue Messungen") : "keine neuen Messungen, alles war schon da")
      + (optionen ? ", " + anzahl(optionen, "Einstellung", "Einstellungen") : "") + ".", ...warnungen(p)].join(" ");
  };

  // Nur dieses Gerät. null = beide Server samt Einstellungen und Zugangsdaten
  const loesche = (server) => {
    if (server) { Ablage.leere(server); return; }
    ["n", "s"].forEach(Ablage.leere);
    for (const k of Manager.alle()) { if (k.startsWith("myr:")) { Manager.loesche(k); } }
  };

  return { export: exportiere, vorschau, import: importiere, loesche };
})();
