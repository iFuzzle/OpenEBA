// Lager: Tabellen ordnen und zusammenfassen, dazu das Inventar im Myrmidon-Block.
(() => {
  const hat = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const gemeldet = new Set();
  const melde = (wo, was) => { if (!gemeldet.has(wo + was)) { gemeldet.add(wo + was); Meldung.fehler(wo, new Error(was)); } };

  const lager = () => { const l = LeseLager(document); if (!l) melde("Lager", "Seite nicht erkannt"); return l; };
  const zeilenVon = (tabelle) => Dom.alle("tr", tabelle).slice(1);
  // Nur umsetzen, was nicht schon stimmt. Die Zeilen bleiben die des Spiels, darum liest auch die Aufzeichnung weiter alles.
  const ordne = (zeilen, sortiert) => {
    if (sortiert.some((z, i) => z !== zeilen[i])) sortiert[0].parentNode.append(...sortiert);
    sortiert.filter((z) => z.style.display !== "none").forEach((z, i) => { z.classList.toggle("color1", i % 2 === 0); z.classList.toggle("color2", i % 2 === 1); });
  };
  const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  Register.funktion({
    schluessel: "lager_ameisen",
    titel: "Ameisen im Lager zusammenfassen", kurz: "",
    mehr: "Gleiche Kolonien im Lager (Art, Königinnen, Arbeiterinnen und Nest) stehen nur einmal da, mit einer Spalte „Anzahl“, sortiert nach Art und Größe.",
    reiter: "ameisenzimmer", gruppe: "Lager", seiten: ["lager"], alt: "eba_enable_stock_filter",
    erneut() {
      const l = lager(), tabelle = l && l.tabellen.ameisen;
      if (!tabelle) return;
      if (!l.ameisen) { melde("Ameisen im Lager", "Zahl nicht lesbar"); return; }
      if (!l.ameisen.length) return;
      Dom.stil("myr-lager", "table.liste td.myr-anzahl{text-align:center}"
        // Am Handy passt die fünfte Spalte sonst nicht mehr ins Bild
        + "@media (max-width:959px){table.liste:has(.myr-anzahl) td{padding-left:2px;padding-right:2px;font-size:11.5px;white-space:normal}}");
      const zeilen = zeilenVon(tabelle), kopf = Dom.eins("tr", tabelle);
      const sortiert = [...l.ameisen].sort((a, b) => text(a.art, b.art) || a.koeniginnen - b.koeniginnen || a.arbeiterinnen - b.arbeiterinnen || text(a.nest || "", b.nest || ""));
      const gleich = (a, b) => a.art === b.art && a.koeniginnen === b.koeniginnen && a.arbeiterinnen === b.arbeiterinnen && a.nest === b.nest;
      if (!Dom.eins(".myr-anzahl", kopf)) {
        kopf.append(Dom.bau("td", { class: "liste myr-anzahl" }, Dom.bau("b", {}, "Anzahl")));
        kopf.cells[0].style.minWidth = ""; // sonst wird die Tabelle mit der neuen Spalte zu breit
      }
      for (let i = 0, n; i < sortiert.length; i = n) {
        for (n = i + 1; n < sortiert.length && gleich(sortiert[i], sortiert[n]);) n++;
        sortiert.slice(i, n).forEach(({ el }, j) => {
          let zelle = Dom.eins(".myr-anzahl", el);
          if (!zelle) { zelle = Dom.bau("td", { class: "liste myr-anzahl" }); el.append(zelle); }
          zelle.textContent = j ? "" : String(n - i);
          el.style.display = j ? "none" : "";
        });
      }
      const dabei = sortiert.map((a) => a.el);
      ordne(zeilen, [...dabei, ...zeilen.filter((z) => !dabei.includes(z))]);
    }
  });

  Register.funktion({
    schluessel: "lager_groesse",
    titel: "Nester und Formicarien nach Größe ordnen", kurz: "statt alphabetisch",
    mehr: "Erst die Formicarien, dann die Nester, jeweils von klein nach groß. Was Myrmidon nicht kennt, steht am Ende.",
    reiter: "ameisenzimmer", gruppe: "Lager", seiten: ["lager"], alt: "eba_enable_stock_sort",
    erneut() {
      const l = lager(), tabelle = l && l.tabellen.nester;
      if (!tabelle) return;
      const zeilen = zeilenVon(tabelle);
      const rang = (z) => { const name = Lesen.text(z.cells[0]), s = Behausung.stufe(name); return s < 0 ? 100 : s + (Behausung.istFormi(name) ? 0 : 10); };
      if (zeilen.length) ordne(zeilen, [...zeilen].sort((a, b) => rang(a) - rang(b)));
    }
  });

  // ---- Inventar ------------------------------------------------------------------------
  // Ein Abruf je Tick reicht für Inventar und Aufzeichnung: Ist "Lagerbestand" an, kommt der Stand aus deren Reihen,
  // sonst holt ihn das Inventar selbst und merkt ihn sich nur auf diesem Gerät.
  const ABSCHNITTE = ["futter", "zubehoer", "nester", "moebel"], MERKER = "myr:geraet:inventar:" + Seite.server;
  const NACHSEHEN = 3000, GEDULD = 2 * 60000;

  // {futter: {Name: Menge}, …, ameisen: {Art: {koeniginnen, arbeiterinnen}}}, nicht lesbare Abschnitte null
  const ausSeite = (l) => {
    const s = {};
    for (const a of ABSCHNITTE) s[a] = l[a] && Object.fromEntries(l[a].map((p) => [p.name, p.menge]));
    s.ameisen = l.ameisen && {};
    for (const { art, koeniginnen, arbeiterinnen } of l.ameisen || []) {
      const e = hat(s.ameisen, art) ? s.ameisen[art] : (s.ameisen[art] = { koeniginnen: 0, arbeiterinnen: 0 });
      e.koeniginnen += koeniginnen; e.arbeiterinnen += arbeiterinnen;
    }
    return s;
  };
  const ausReihen = () => {
    const stand = {};
    let bis = -Infinity;
    for (const a of [...ABSCHNITTE, "ameisen"]) {
      const z = Reihen.letzte("lager." + a, null, 1)[0];
      stand[a] = z ? z.werte : null;
      if (z) bis = Math.max(bis, z.bis);
    }
    return bis > -Infinity ? { stand, bis } : null;
  };
  const gemerkt = () => { try { const s = JSON.parse(Manager.lies(MERKER, "null")); return s && typeof s === "object" ? s : null; } catch { return null; } };

  const zahl = (n) => (Number.isInteger(n) ? Format.ganz(n) : Format.dez(n, 2));
  // Zuerst der genaue Name, sonst alle Namen, die den Begriff enthalten
  const suche = (liste, begriff) => {
    if (hat(liste, begriff)) return [liste[begriff]];
    const klein = begriff.toLowerCase();
    return klein ? Object.keys(liste).filter((n) => n.toLowerCase().includes(klein)).map((n) => liste[n]) : [];
  };
  const wert = (stand, zeile) => {
    if (zeile.startsWith("@")) {
      if (!stand.ameisen) return "–";
      const treffer = suche(stand.ameisen, zeile.slice(1).trim()), summe = (feld) => zahl(treffer.reduce((s, a) => s + a[feld], 0));
      return summe("koeniginnen") + "/" + summe("arbeiterinnen");
    }
    const da = ABSCHNITTE.map((a) => stand[a] || null), genau = da.filter((a) => a && hat(a, zeile));
    if (genau.length) return zahl(genau.reduce((s, a) => s + a[zeile], 0));
    // Fehlt ein Abschnitt, wäre die Summe vielleicht zu klein
    return da.includes(null) ? "–" : zahl(da.flatMap((a) => suche(a, zeile)).reduce((s, n) => s + n, 0));
  };
  const zeige = (stand) => {
    const zeilen = Option.feld("inventar").trim().split(/\r?\n/).map((z) => z.trim());
    Dom.stil("myr-inventar", `
.myr-inventar{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin:0}
.myr-inventar dt{min-width:0}.myr-inventar dd{margin:0;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.myr-inventar hr{grid-column:1/-1;width:100%;margin:2px 0;border:0;border-top:1px solid var(--m-linie)}
.myr-zusatz a.myr-inventar-wahl{color:var(--m-link)}`);
    Block.zusatz("inventar", "Inventar", zeilen.join("")
      ? Dom.bau("dl", { class: "myr-inventar" }, zeilen.map((z) => (z ? [Dom.bau("dt", {}, z.replace(/^@\s*/, "")), Dom.bau("dd", {}, stand ? wert(stand, z) : "–")] : Dom.bau("hr"))))
      : Dom.bau("a", { class: "myr-inventar-wahl", href: Rahmen.adresse("einstellungen", "ameisenzimmer", "inventar") }, "Begriffe festlegen"), { rang: 20, offen: !Stil.handy() });
  };

  Register.funktion({
    schluessel: "inventar",
    titel: "Inventar in der Seitenleiste", kurz: "ausgewählte Bestände im Myrmidon-Block",
    mehr: "Zeigt ausgewählte Bestände aus dem Lager im Myrmidon-Block. Ein Begriff zählt zuerst als genauer Name, sonst als Teil des Namens mit der Summe aller Treffer (Nest = alle Nester). Ameisen mit @, zum Beispiel @Lasius niger; gezeigt werden Königinnen/Arbeiterinnen. "
      + "Eine leere Zeile trennt. Der Bestand wird höchstens einmal je Tick geholt; ist auch die Aufzeichnung „Lagerbestand“ an, teilen sich beide diesen Abruf.",
    reiter: "ameisenzimmer", gruppe: "Lager", marken: [["abruf", "1 Abruf je Tick"]],
    feld: "Begriffe, einer pro Zeile (Ameisen mit @Art)", seiten: "*", alt: "eba_enable_show_inventory",
    start() {
      const tick = Zeit.tick();
      if (Option.an("rec_lager")) {
        // Die Aufzeichnung meldet sich nicht, wenn sie fertig ist. Darum eine Weile nachsehen, ob der aktuelle Tick da ist.
        const ende = Math.max(Zeit.jetzt(), tick.fertigAb) + GEDULD;
        const lauf = () => {
          const r = ausReihen();
          Beobachter.still(() => zeige(r ? r.stand : gemerkt()));
          if (Seite.angemeldet && !(r && r.bis >= tick.nr) && Zeit.tick().nr === tick.nr && Zeit.jetzt() < ende) {
            setTimeout(() => { try { lauf(); } catch (err) { Meldung.fehler("Inventar", err); } }, NACHSEHEN);
          }
        };
        lauf();
        return;
      }
      // Läuft der Tick noch, zeigt die offene Lagerseite trotzdem schon ihren Stand; gemerkt wird er erst danach
      const offen = Seite.art === "lager" && !tick.fertig ? LeseLager(document) : null;
      zeige(offen ? ausSeite(offen) : gemerkt());
      Abruf.jeTick({
        id: "inventar", titel: "Lager", pfad: "/ameisenzimmer.php?cat=2", offen: Seite.art === "lager",
        dann(doc) {
          const l = LeseLager(doc);
          if (!l) return false;
          if (l.fehlt.length) melde("Lager", "nicht lesbar: " + l.fehlt.join(", "));
          const stand = ausSeite(l);
          Manager.setze(MERKER, JSON.stringify(stand));
          zeige(stand);
        }
      });
    }
  });
})();
