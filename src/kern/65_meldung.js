// Kasten unten rechts: Fehler, Hinweise und (nur mit der Option abruf_hinweis) laufende Hintergrundaufgaben.
// Er darf nie selbst etwas stören: Jede Darstellung ist abgesichert, der Kasten liegt über nichts als seiner eigenen Fläche.
const Meldung = (() => {
  const CSS = `#myr-meldung{position:fixed;right:8px;bottom:8px;z-index:99999;box-sizing:border-box;width:max-content;max-width:min(340px,calc(100vw - 16px));
max-height:50vh;overflow:auto;padding:8px 10px;background:var(--m-grund,#0e2415);color:var(--m-text,#e6f5ea);border:1px solid var(--m-linie,#2a6a3a);border-radius:6px;
font:13px/1.4 sans-serif;text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.4)}
#myr-meldung[hidden],#myr-meldung [hidden]{display:none}
#myr-meldung p,#myr-meldung ul{margin:0 0 4px;padding:0;list-style:none}
#myr-meldung .myr-m-kopf{color:var(--m-schlecht,#ff8a7a);font-weight:bold}
#myr-meldung .myr-m-aufgaben{margin:0;font-size:12px;color:var(--m-leise,#9cc9a8)}
#myr-meldung .myr-m-zu{float:right;margin:-4px -6px 0 8px;min-width:28px;min-height:28px;padding:0;border:0;background:none;color:inherit;font-size:18px;line-height:1;cursor:pointer}
#myr-meldung summary{cursor:pointer;color:var(--m-link,#8fe3a4)}
#myr-meldung textarea{box-sizing:border-box;width:300px;max-width:100%;height:110px;margin-top:4px;background:var(--m-tief,#0b1c11);color:inherit;border:1px solid var(--m-linie,#2a6a3a);font:11px/1.35 monospace}
@media (max-width:959px){#myr-meldung .myr-m-zu{min-width:40px;min-height:40px}#myr-meldung textarea{font-size:16px}}`;

  // ---- Zustand
  const fehlerListe = new Map();  // wo -> {anzahl, zeit, technisch, still}, nur diese Seite
  const hinweise = new Map();     // Text -> Uhr zum Ausblenden oder null
  const RUHE = "myr:geraet:ruhe", SITZUNG = "myr-fehler";

  // Weggeklickte Stellen bleiben bis zum nächsten Tag ruhig. Erste Zeile: Tag, danach je Zeile eine Stelle.
  const ruhig = () => {
    const [tag, ...stellen] = String(Manager.lies(RUHE, "")).split("\n");
    return Number(tag) === Zeit.tag(Zeit.jetzt()) ? stellen : [];
  };
  const beruhige = (stellen) => Manager.setze(RUHE, [Zeit.tag(Zeit.jetzt()), ...new Set([...ruhig(), ...stellen])].join("\n"));

  // Fehler dieser Sitzung über Seitenwechsel hinweg, sonst stünde in den Einstellungen nie einer
  const sitzung = () => { try { return JSON.parse(sessionStorage.getItem(SITZUNG)) || []; } catch { return []; } };
  let gesamt = null;
  const merke = (wo) => {
    gesamt = gesamt || sitzung();
    let e = gesamt.find((x) => x.wo === wo);
    if (!e) { e = { wo, anzahl: 0, zeit: 0 }; gesamt.push(e); if (gesamt.length > 30) gesamt.shift(); }
    e.anzahl++; e.zeit = Zeit.jetzt();
  };
  const liste = () => (gesamt || sitzung()).map((x) => ({ ...x }));

  // ---- Technisches zum Kopieren. Ohne Nummern aus der Adresse und ohne Zugangsdaten, damit man es weitergeben kann.
  const ohneGeheimes = (s) => s.replace(/\/\/[^/@\s]+@/g, "//").replace(/([?&](?:id|antid|itemid)=)\d+/g, "$1…");
  const technisch = (err) => {
    const kopf = err && err.message ? (err.name || "Fehler") + ": " + err.message : String(err === undefined ? "ohne Angabe" : err);
    const spur = String((err && err.stack) || "").split("\n").filter((z) => z.trim() && !z.includes(err.message)).slice(0, 5).map((z) => z.trim().replace(/\(?\S*\/(?=[^/]*:\d+:\d+)/, "("));
    return ohneGeheimes([kopf, ...spur].join("\n  "));
  };

  // ---- Aufgaben
  const aufgaben = new Map();     // id -> {titel, stand: geplant | laeuft | ok | fehler, fertig, anzahl, fehler}
  let fertigUhr = null;
  const offen = (a) => a.stand === "geplant" || a.stand === "laeuft";
  const eineOffen = () => [...aufgaben.values()].some(offen);
  const aufgabenText = () => {
    const alle = [...aufgaben.values()], laeuft = alle.filter((a) => a.stand === "laeuft"), wartet = alle.filter((a) => a.stand === "geplant");
    if (!alle.length) return "";
    const kaputt = alle.filter((a) => a.stand === "fehler").length;
    if (!laeuft.length && !wartet.length) return "Myrmidon: fertig" + (kaputt ? " · " + kaputt + " Fehler" : "");
    return ["Myrmidon " + (alle.length - laeuft.length - wartet.length) + "/" + alle.length,
      laeuft.map((a) => a.titel + (a.anzahl > 1 ? " " + a.fertig + "/" + a.anzahl : " …")).join(", "),
      wartet.length ? "noch: " + wartet.map((a) => a.titel + (a.anzahl > 1 ? " " + (a.anzahl - a.fertig) : "")).join(", ") : ""].filter(Boolean).join(" · ");
  };

  // ---- Anzeige. Viele Meldungen auf einmal ergeben eine einzige Darstellung.
  let kasten = null, bestellt = false;
  const zeichneSpaeter = () => {
    if (bestellt) return;
    bestellt = true;
    queueMicrotask(() => { bestellt = false; try { zeichne(); } catch (err) { console.error("Myrmidon:", err); } });
  };
  const schliesse = () => {
    const sichtbar = [...fehlerListe].filter(([, f]) => !f.still);
    sichtbar.forEach(([, f]) => { f.still = true; });
    if (sichtbar.length) beruhige(sichtbar.map(([wo]) => wo));
    hinweise.forEach((uhr) => clearTimeout(uhr));
    hinweise.clear();
    zeichne();
  };
  // Jeder Teil wird nur neu gebaut, wenn er sich ändert: Der Fortschritt der Abrufe soll niemandem die Markierung in „mehr“ wegnehmen
  const teil = (el, neu, bauen) => { if (el.myrStand !== neu) { el.myrStand = neu; el.replaceChildren(...(neu ? bauen() : [])); } };
  const zeichne = () => {
    const sichtbar = [...fehlerListe].filter(([, f]) => !f.still), arbeit = Option.an("abruf_hinweis") ? aufgabenText() : "";
    const leer = !sichtbar.length && !hinweise.size && !arbeit;
    if (!kasten) {
      if (leer || !document.body) return;
      Dom.stil("myr-meldung-stil", CSS);
      kasten = Dom.bau("div", { id: "myr-meldung" }, Dom.bau("button", { type: "button", class: "myr-m-zu", "aria-label": "Meldungen schließen", onclick: schliesse }, "×"),
        Dom.bau("div", { role: "status" }), Dom.bau("div", { role: "status" }), Dom.bau("p", { class: "myr-m-aufgaben" }));
    }
    if (!kasten.isConnected) document.body.append(kasten);
    const [zu, oben, mitte, unten] = kasten.children;
    zu.hidden = !sichtbar.length && !hinweise.size;
    teil(oben, [...hinweise.keys()].join("\n"), () => [...hinweise.keys()].map((text) => Dom.bau("p", {}, text)));
    teil(mitte, sichtbar.map(([wo, f]) => wo + f.anzahl).join("\n"), () => {
      const war = Dom.eins("details", mitte);
      const alles = "Myrmidon " + Manager.version + ", Server " + Seite.server + ", Seite " + Seite.art + "\n" + sichtbar.map(([wo, f]) => wo + " (" + f.anzahl + "×)\n  " + f.technisch).join("\n");
      return [Dom.bau("p", { class: "myr-m-kopf" }, "Das hat nicht geklappt:"),
        Dom.bau("ul", {}, sichtbar.map(([wo, f]) => Dom.bau("li", {}, wo + (f.anzahl > 1 ? " (" + f.anzahl + "×)" : "")))),
        Dom.bau("details", { open: !!(war && war.open) }, Dom.bau("summary", {}, "mehr"),
          Dom.bau("textarea", { readonly: true, "aria-label": "Technische Angaben", value: alles, onfocus: (ev) => ev.target.select() }))];
    });
    teil(unten, arbeit, () => [arbeit]);
    kasten.hidden = leer;
  };

  // wo: die Stelle in Worten für Spieler, ohne Namen und Nummern. Sie ist zugleich der Schlüssel: gleiche Stelle, eine Zeile.
  const fehler = (wo, err) => {
    try {
      merke(wo);
      let f = fehlerListe.get(wo);
      if (!f) {
        f = { anzahl: 0, technisch: technisch(err), still: ruhig().includes(wo) };
        fehlerListe.set(wo, f);
        console.warn("Myrmidon:", wo, err);
      }
      f.anzahl++;
      try { sessionStorage.setItem(SITZUNG, JSON.stringify(gesamt)); } catch { /* voll oder gesperrt: dann nur für diese Seite */ }
      if (!f.still) zeichneSpaeter();
    } catch (e) { console.error("Myrmidon:", e, err); }
  };

  // Verschwindet nach zehn Sekunden. Mit {taeglich: true} bleibt er stehen und kommt höchstens einmal am Tag.
  const hinweis = (text, { taeglich = false } = {}) => {
    if (taeglich) { if (ruhig().includes(text)) return; beruhige([text]); }
    clearTimeout(hinweise.get(text));
    hinweise.set(text, taeglich ? null : setTimeout(() => { hinweise.delete(text); zeichneSpaeter(); }, 10000));
    zeichneSpaeter();
  };

  // Läuft die Aufgabe schon, kommt nur die Anzahl dazu. Nach dem Ende aller Aufgaben steht drei Sekunden "fertig" da.
  const aufgabe = (id, titel, anzahl = 1) => {
    if (!eineOffen()) aufgaben.clear();
    clearTimeout(fertigUhr);
    let a = aufgaben.get(id);
    if (a && offen(a)) a.anzahl += anzahl;
    else { a = { titel, stand: "geplant", fertig: 0, anzahl, fehler: 0 }; aufgaben.set(id, a); }
    const mit = (fn) => (ok) => { if (!offen(a)) return; fn(ok); zeichneSpaeter(); };
    const griff = {
      start: mit(() => { a.stand = "laeuft"; }),
      schritt: mit((ok) => { a.stand = "laeuft"; a.fertig++; if (ok === false) a.fehler++; }),
      ende: mit((ok) => {
        if (ok === false) a.fehler++;
        a.stand = a.fehler ? "fehler" : "ok";
        if (!eineOffen()) fertigUhr = setTimeout(() => { aufgaben.clear(); zeichneSpaeter(); }, 3000);
      })
    };
    zeichneSpaeter();
    return griff;
  };

  return { fehler, hinweis, aufgabe, liste };
})();
