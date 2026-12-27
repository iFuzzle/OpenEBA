// Aufzeichnung: schreibt mit, was die offene Seite zeigt, und holt einmal je Tick, was sonst fehlen würde.
//
// Grundsatz: lieber keine Messung als eine falsche. Ein Wert gehört zu dem Tick, in dem der Server die Seite gebaut hat, nicht zu dem,
// der gerade läuft. War dieser Tick beim Bauen noch nicht berechnet, zeigt die Seite alte oder halbe Werte und wird nicht verwendet.
(() => {
  const GRUPPE = { reiter: "daten", gruppe: "Je Tick aufzeichnen" }, GELEGENHEIT = { reiter: "daten", gruppe: "Bei Gelegenheit aufzeichnen" };
  const FRUEH = 10; // vor allen Anzeigen: Die bauen Tabellen um

  const melde = (wo, text) => Meldung.fehler(wo, new Error(text));
  // Tick der offenen Seite, null wenn er unbekannt oder noch nicht fertig berechnet ist
  const seitentick = () => {
    const t = Zeit.geladen === null || !Seite.angemeldet ? null : Zeit.tick(Zeit.geladen);
    return t && t.fertig ? t : null;
  };
  // Nur die genannten Felder. Was bloß als ganze Prozentzahl lesbar war, gilt als unbekannt: Die erste Ablesung eines Ticks bleibt stehen,
  // eine gerundete würde die genaue einer späteren Seite aussperren. Eine Lücke darf die spätere Ablesung dagegen füllen.
  const werteVon = (e, felder) => Object.fromEntries(felder.map((f) => [f, (e.gerundet || []).includes(f) ? null : e[f]]));
  const meldeLuecken = (wo, liste, felder) => {
    const weg = new Set(liste.flatMap((e) => [...e.fehlt, ...(e.gerundet || []).map((f) => f + " (nur gerundet)")]).filter((f) => felder.includes(f.split(" ")[0])));
    if (weg.size) melde(wo, "nicht lesbar: " + [...weg].join(", "));
  };

  // Absicht (Füttern, + und − bei der Zucht) bis zur Antwort des Spiels merken. sessionStorage, weil die Seite dabei meist neu lädt.
  const HALTBAR = 120000;
  const merkzettel = (name) => ({
    lies() {
      try {
        const l = JSON.parse(sessionStorage.getItem(name) || "[]"), jetzt = Date.now();
        return Array.isArray(l) ? l.filter((x) => x && jetzt >= x.t && jetzt - x.t <= HALTBAR) : [];
      } catch { return []; }
    },
    setze(liste) { try { if (liste.length) sessionStorage.setItem(name, JSON.stringify(liste)); else sessionStorage.removeItem(name); } catch { /* ohne Speicher geht nur der Weg ohne Neuladen */ } }
  });
  // Beim Abschicken eines Formulars, vor den Skripten des Spiels. Die schicken teils selbst ab, dann kommt nur der Klick; sonst kommen
  // Klick und submit. fn(form, knopf) läuft je Abschicken einmal.
  const beimAbschicken = (fn) => {
    let klick = null;
    const horch = (ev) => {
      const ziel = ev.target, form = ziel && ziel.closest ? ziel.closest("form") : null;
      if (!form) return;
      if (ev.type === "click") {
        const knopf = ziel.closest("input[type='submit'],input[type='image'],button");
        if (!knopf || knopf.type === "button") return;
        klick = { form, um: Date.now() };
        lauf(form, knopf);
      } else if (klick && klick.form === form && Date.now() - klick.um < 1000) klick = null;
      else lauf(form, ev.submitter);
    };
    const lauf = (form, knopf) => { try { fn(form, knopf); } catch (err) { Meldung.fehler("Aufzeichnung beim Abschicken", err); } };
    document.addEventListener("click", horch, true);
    document.addEventListener("submit", horch, true);
  };
  const feldwert = (form, name) => { const e = Dom.eins("[name='" + name + "']", form); return e ? String(e.value).trim() : ""; };

  // ==================== Kolonien ====================
  const KOLONIE = ["art", "koeniginnen", "arbeiterinnen", "eier", "larven", "puppen", "punkte", "nest", "formi", "hungerZucker", "hungerProtein", "pilz", "koerner"];
  const nummernDerLinks = () => new Set(Dom.alle("#main a[href*='cat=9']").map((a) => Lesen.parameter(Lesen.verweis(a), "id")).filter(Boolean));

  // Veränderung je Stunde seit der letzten früheren Messung, als Tooltip am Wert
  const ENTWICKLUNG = ["arbeiterinnen", "eier", "larven", "puppen", "punkte"];
  const entwicklung = (k, tick) => {
    // Höchstens eine Woche zurück: Für eine eben aufgestellte Kolonie würde sonst bei jedem Öffnen der ganze Verlauf durchsucht
    const vor = Reihen.lies("kolonie", { id: k.id, ab: tick.nr - 7 * 1440, bis: tick.nr - 1 }).pop();
    if (!vor) return;
    const stunden = (tick.nr - vor.tick) / 60;
    for (const feld of ENTWICKLUNG) {
      if (k[feld] === null || vor.werte[feld] === null || !k.zellen[feld]) continue;
      const je = (k[feld] - vor.werte[feld]) / stunden;
      const text = (je < 0 ? "" : "+") + Format.dez(je, 1).replace(",0", "") + " je Stunde" + (tick.nr - vor.tick > tick.minuten ? " (Ø über " + Format.dez(stunden, 1).replace(",0", "") + " h)" : "");
      // Hinter den Punkten stehen oft Maximum und Zuwachs mit eigenen Tooltips; ein zweiter darum herum käme ihnen beim Antippen in die Quere
      if (feld === "punkte") k.zellen[feld].title = text; else Ui.tip(k.zellen[feld], text);
    }
  };

  Register.funktion({
    schluessel: "rec_kolonien", ...GRUPPE,
    titel: "Kolonien", kurz: "Arbeiterinnen, Brut, Punkte, Hunger; beim Öffnen der Übersicht",
    mehr: "Hält beim Öffnen der Formicarien-Übersicht einmal je Tick jede Kolonie fest: Königinnen, Arbeiterinnen, Brut, Punkte, Nest, Formicarium und Hunger. Daraus entstehen die Kurven im Verlauf und der Zuwachs. "
      + "In der Übersicht nennt der Tooltip an den Zahlen, wie viele es seit der letzten Messung je Stunde mehr oder weniger wurden. Kein zusätzlicher Abruf. Gleich nach dem Tickwechsel rechnet das Spiel noch, dann wird nichts festgehalten.",
    marken: [["daten", "ca. 35 B je Kolonie und Tick"]], seiten: ["uebersicht"], rang: FRUEH, alt: "eba_enable_formi_statistic",
    start() {
      const wo = "Kolonien aufzeichnen", liste = LeseUebersicht(document), tick = seitentick();
      if (!liste) { melde(wo, "Übersicht nicht erkannt"); return; }
      if (!tick) return;
      meldeLuecken(wo, liste, ["id", ...KOLONIE]);
      const lesbar = liste.filter((k) => k.id);
      if (lesbar.length) Reihen.schreibe("kolonie", lesbar.map((k) => ({ tick: tick.nr, id: k.id, werte: werteVon(k, KOLONIE) })));
      // An dieser Zahl hängt, welche Kolonien als ehemalig gelten. Darum gegen die Links der Seite geprüft: Eine übersehene Kachel
      // darf keine Kolonie verschwinden lassen.
      const gelesen = new Set(lesbar.map((k) => k.id)), links = nummernDerLinks();
      if (lesbar.length === liste.length && gelesen.size === liste.length && [...links].every((id) => gelesen.has(id))) {
        Reihen.schreibe("konto", { tick: tick.nr, werte: { kolonien: liste.length } });
      } else melde(wo, "Übersicht unvollständig: " + gelesen.size + " von " + Math.max(liste.length, links.size) + " Kolonien");
      lesbar.forEach((k) => entwicklung(k, tick));
    }
  });

  // ==================== Futter, Ausbruchschutz, Belegung ====================
  const DETAIL = ["futter", "schutzArt", "schutz", "belegungNest", "belegungFormi"];
  const schreibeDetail = (k, tick) => {
    // Kleine Kolonien leben ohne Nest, dann fehlt dessen Belegung zu Recht
    const ohneNest = !k.nest || /^kein/i.test(k.nest);
    meldeLuecken("Futter und Ausbruchschutz aufzeichnen", [ohneNest ? { ...k, fehlt: k.fehlt.filter((f) => f !== "belegungNest") } : k], DETAIL);
    const werte = werteVon(k, DETAIL);
    if (DETAIL.every((f) => werte[f] === null)) return false;
    if (werte.futter) werte.futter = werte.futter.map(({ name, gramm, zustand, posten }) => ({ name, gramm, zustand, posten }));
    Reihen.schreibe("detail", { tick: tick.nr, id: k.id, werte });
    return true;
  };

  Register.funktion({
    schluessel: "rec_futter", ...GRUPPE,
    titel: "Futter, Ausbruchschutz, Belegung", kurz: "aus der Detailansicht",
    mehr: "Hält je Tick und Kolonie fest, was im Formicarium liegt, wie gut der Ausbruchschutz ist und wie voll Nest und Formicarium sind. Diese Werte stehen nur in der Einzelansicht: Beim ersten Öffnen der Übersicht nach einem Tick holt Myrmidon sie im Hintergrund, eine Kolonie nach der anderen. "
      + "Hast du die Einzelansicht in diesem Tick schon geöffnet, entfällt der Abruf. Der Ausbruchschutz in der Übersicht kommt aus dieser Aufzeichnung.",
    unter: "rec_kolonien", braucht: ["rec_kolonien"],
    marken: [["abruf", "1 Abruf je Kolonie und Tick"], ["daten", "größter Anteil"]], seiten: ["uebersicht", "kolonie"], rang: FRUEH + 1, alt: "eba_enable_food_snapshot",
    start() {
      if (Seite.art === "kolonie") {
        const tick = seitentick(), k = tick && LeseKolonie(document);
        if (!tick) return;
        if (!k || !k.id) { melde("Futter und Ausbruchschutz aufzeichnen", "Einzelansicht nicht lesbar"); return; }
        if (!Reihen.hat("detail", tick.nr, k.id)) schreibeDetail(k, tick);
        return;
      }
      for (const { id, el } of LeseUebersicht(document) || []) {
        if (!id) continue;
        const link = Dom.alle("a[href*='cat=9']", el).map((a) => new URL(a.getAttribute("href"), location.href)).find((u) => u.origin === location.origin && u.searchParams.get("id") === id);
        Abruf.jeTick({
          id: "detail:" + id, titel: "Futter und Ausbruchschutz", pfad: link ? link.pathname + link.search : "/ameisenzimmer.php?cat=9&id=" + id,
          wenn: (tick) => !Reihen.hat("detail", tick.nr, id),
          dann(doc, tick) {
            const k = LeseKolonie(doc);
            if (!k || k.id !== id) throw new Error("Einzelansicht nicht lesbar");
            return schreibeDetail(k, tick);
          }
        });
      }
    },
    zustand() {
      const { nr } = Zeit.tick(), da = Reihen.kolonien().filter((k) => k.aktiv), n = da.filter((k) => Reihen.hat("detail", nr, k.id)).length;
      return { text: da.length ? n + " von " + da.length + " Kolonien in diesem Tick" : "noch keine Kolonie bekannt", art: da.length && n === da.length ? "gut" : "" };
    }
  });

  // ==================== Geld, Punkte, Ticklänge ====================
  Register.funktion({
    schluessel: "rec_konto", ...GRUPPE,
    titel: "Geld, Punkte, Ticklänge", kurz: "von jeder Seite",
    mehr: "Hält einmal je Tick fest, wie viel Geld und wie viele Punkte du hast (steht oben auf jeder Seite), und wie lange das Spiel für den Tick gerechnet hat. Die Ticklänge steht nur in der Serverstatistik und wird einmal je Tick geholt. "
      + "Sie hilft auch, das Ende der Berechnung genauer zu treffen.",
    marken: [["abruf", "1 Abruf je Tick"]], seiten: "*", rang: FRUEH, alt: "eba_enable_global_statistic",
    start() {
      const tick = seitentick(), stand = tick && LeseStatus(document);
      if (stand) {
        meldeLuecken("Geld und Punkte aufzeichnen", [stand], ["geld", "punkte"]);
        Reihen.schreibe("konto", { tick: tick.nr, werte: { geld: stand.geld, punkte: stand.punkte } });
      }
      // Vor dem Ende der Berechnung nennt die Statistik noch die Dauer des vorigen Ticks; jeTick wartet das ab
      Abruf.jeTick({
        id: "tickdauer", titel: "Ticklänge", pfad: "/stats.php?s=serverstats", offen: Seite.art === "statistik-server",
        wenn({ nr }) {
          // Vom Abgleich schon da: übernehmen statt noch einmal holen
          const da = Reihen.letzte("konto", null, 1)[0], ms = da && da.tick === nr ? da.werte.tickdauer : null;
          if (ms) Zeit.setzeTickdauer(ms);
          return !ms;
        },
        dann(doc, { nr }) {
          const s = LeseServer(doc);
          if (!s || s.tickDauer === null) throw new Error("Dauer des letzten Ticks nicht lesbar");
          Zeit.setzeTickdauer(s.tickDauer);
          Reihen.schreibe("konto", { tick: nr, werte: { tickdauer: s.tickDauer } });
        }
      });
    }
  });

  // ==================== Lager ====================
  const LAGER = ["futter", "zubehoer", "nester", "moebel", "ameisen"];
  const schreibeLager = (doc, { nr }) => {
    const l = LeseLager(doc);
    if (!l) throw new Error("Lager nicht erkannt");
    if (l.fehlt.length) melde("Lagerbestand aufzeichnen", "nicht lesbar: " + l.fehlt.join(", "));
    const da = LAGER.filter((a) => l[a]);
    for (const a of da) {
      let werte;
      if (a === "ameisen") {
        // Eine Art steht je Nest in einer eigenen Zeile
        const je = new Map();
        for (const { art, koeniginnen, arbeiterinnen } of l.ameisen) {
          const e = je.get(art) || { koeniginnen: 0, arbeiterinnen: 0 };
          je.set(art, { koeniginnen: e.koeniginnen + koeniginnen, arbeiterinnen: e.arbeiterinnen + arbeiterinnen });
        }
        werte = Object.fromEntries(je);
      } else werte = Object.fromEntries(l[a].map((p) => [p.name, p.menge]));
      Reihen.schreibe("lager." + a, { tick: nr, werte });
    }
    return da.length > 0;
  };

  Register.funktion({
    schluessel: "rec_lager", ...GRUPPE,
    titel: "Lagerbestand", kurz: "Futter, Zubehör, Behausungen, Möbel, Ameisen",
    mehr: "Hält einmal je Tick den ganzen Lagerbestand fest. Öffnest du das Lager selbst, wird die offene Seite gelesen, sonst kommt sie mit einem Abruf im Hintergrund. Das Inventar in der Seitenleiste nutzt denselben Abruf.",
    marken: [["abruf", "1 Abruf je Tick"]], seiten: "*", rang: FRUEH, alt: "eba_enable_stock_history",
    start() {
      Abruf.jeTick({
        id: "lager", titel: "Lager", pfad: "/ameisenzimmer.php?cat=2", offen: Seite.art === "lager",
        wenn: ({ nr }) => !LAGER.every((a) => Reihen.hat("lager." + a, nr, null)),
        dann: schreibeLager
      });
    }
  });

  // ==================== Ankaufspreise ====================
  let raum = "alles";
  const preisDiagramme = (a) => {
    const alt = Dom.eins(".myr-preise");
    const { seit, bis } = Verlauf.spanne(raum), messungen = new Map(a.preise.map((p) => [p.art, []]));
    for (const { tick, werte } of Reihen.lies("preise", { ab: Math.ceil(seit / 60000), bis: Math.floor(bis / 60000) })) {
      for (const [art, liste] of messungen) if (werte[art] != null) liste.push([tick * 60000, werte[art]]);
    }
    const kaesten = [...messungen].map(([art, punkte]) => {
      const werte = punkte.map((p) => p[1]), von = Math.min(...werte), hoch = Math.max(...werte);
      return Verlauf.diagramm({
        titel: art, hoehe: 170, daten: () => ({ reihen: [{ name: "", punkte }], text: Format.euro }),
        leer: punkte.length ? "Erst eine Messung: " + Format.euro(von) + " am " + Zeit.text(punkte[0][0]) + "." : "Im gewählten Zeitraum noch keine Messung.",
        unten: () => (punkte.length ? "min. " + Format.euro(von) + " · max. " + Format.euro(hoch) + " · Spanne: " + Format.euro(hoch - von) : null)
      });
    });
    const neu = Dom.bau("div", { class: "myr-seite myr-preise" }, Dom.bau("h3", { class: "myr-h" }, "Preisverlauf (eigene Messungen)"),
      Verlauf.zeitraum(raum, (r) => { raum = r; Beobachter.still(() => preisDiagramme(a)); }), Dom.bau("div", { class: "myr-preisraster" }, kaesten));
    if (alt) alt.replaceWith(neu); else a.tabelle.after(neu);
  };

  Register.funktion({
    schluessel: "rec_preise", ...GRUPPE,
    titel: "Ankaufspreise", kurz: "mit Diagrammen im Ankauf",
    mehr: "Hält fest, was der Ameisenshop für Königinnen bezahlt: bei jedem Abruf für „Ankaufspreise im Menü“ und immer, wenn du die Seite „Ankauf“ selbst öffnest. Eigene Abrufe gibt es nicht; ohne die Menüpreise wächst die Reihe also nur mit deinen Besuchen. "
      + "Unter der Kurstabelle erscheint je Art ein Diagramm mit Minimum, Maximum und Spanne.",
    hinweis: ["ankauf_menue"], seiten: ["ankauf"], rang: FRUEH, alt: "eba_enable_shop_price_history",
    start() {
      const a = LeseAnkauf(document), tick = seitentick();
      if (!a || !a.preise || !a.preise.length) { melde("Ankaufspreise aufzeichnen", "Kurstabelle nicht lesbar"); return; }
      if (a.fehlt.length) melde("Ankaufspreise aufzeichnen", "nicht lesbar: " + a.fehlt.join(", "));
      // Schreiben die Menüpreise im selben Tick auch, bleibt es bei einer Messung
      if (tick) Reihen.schreibe("preise", { tick: tick.nr, werte: Object.fromEntries(a.preise.map((p) => [p.art, p.cent])) });
      preisDiagramme(a);
    },
    erneut() {
      if (Dom.eins(".myr-preise")) return;
      const a = LeseAnkauf(document);
      if (a && a.preise && a.preise.length) preisDiagramme(a);
    },
    zustand: () => (Option.an("ankauf_menue") ? { text: "stündlich mit den Menüpreisen, sonst beim Öffnen der Seite „Ankauf“" } : { text: "nur beim Öffnen der Seite „Ankauf“, denn die Menüpreise sind aus", art: "warn" })
  });

  // ==================== Futtertierzucht ====================
  const ZUCHT = ["sorte", "menge", "status", "groesse", "platz", "lager"], WECHSEL = ["sorte", "menge", "status", "groesse"];
  const zuchtZettel = merkzettel("myr-zucht");
  const schreibeZucht = (boxen, tick) => {
    if (!boxen.length) return;
    meldeLuecken("Futtertierzucht aufzeichnen", boxen, ZUCHT);
    Reihen.schreibe("zucht", boxen.map((b) => ({ tick: tick.nr, id: b.box, werte: werteVon(b, ZUCHT) })));
  };
  // Je Tick und Box gibt es einen Stand, den ersten. Was sich danach im selben Tick ändert (+, −, Versorgen), wird ein Ereignis.
  const schreibeWechsel = (boxen, tick, absicht) => {
    const bisher = new Map();
    const merke = (box, w) => bisher.set(box, JSON.stringify(WECHSEL.map((f) => w[f])));
    for (const b of boxen) { const z = Reihen.letzte("zucht", b.box, 1)[0]; if (z && z.bis === tick.nr) merke(b.box, z.werte); }
    for (const { werte } of Reihen.lies("zucht.wechsel", { ab: tick.beginn })) merke(String(werte.box), werte);
    const neu = [];
    for (const b of boxen) {
      const w = werteVon(b, WECHSEL), aktion = absicht && absicht.box === b.box ? absicht.aktion : null;
      if (WECHSEL.some((f) => w[f] === null)) continue;
      const da = bisher.get(b.box), anders = da !== undefined && da !== JSON.stringify(WECHSEL.map((f) => w[f]));
      // Mit + oder − auch dann, wenn die Antwort die erste Ablesung im Tick ist: Der Stand kennt keine Aktion
      if (anders || (da === undefined && aktion)) neu.push({ zeit: Zeit.geladen, werte: { box: b.box, ...w, aktion } });
    }
    if (neu.length) Reihen.schreibe("zucht.wechsel", neu);
  };

  Register.funktion({
    schluessel: "rec_zucht", ...GRUPPE,
    titel: "Futtertierzucht", kurz: "Anzahl und Status je Box",
    mehr: "Hält je Tick und Zuchtbox fest: Futtertier, Behälter, Anzahl, Platzverbrauch, Status und den Vorrat im Lager. Öffnest du die Seite Futtertierzucht selbst, wird sie direkt gelesen; ändert sich im selben Tick etwas, etwa durch + oder −, kommt das dazu. "
      + "Sonst wird sie einmal je Tick im Hintergrund geholt, auch wenn gerade keine Zucht aufgestellt ist.",
    marken: [["abruf", "1 Abruf je Tick"]], seiten: "*", rang: FRUEH, alt: "eba_enable_zucht_log",
    start() {
      const hier = Seite.art === "zucht", tick = hier ? seitentick() : null;
      if (hier) {
        const absicht = zuchtZettel.lies()[0] || null;
        zuchtZettel.setze([]);
        beimAbschicken((form, knopf) => {
          const aktion = feldwert(form, "action"), kachel = form.closest("[id='shopitem']"), box = feldwert(form, "boxid") || (kachel ? feldwert(kachel, "boxid") : "");
          if (!aktion || !/^\d+$/.test(box)) return;
          const wort = aktion === "changeamount" && knopf ? { add: "plus", remove: "minus" }[knopf.name] : null, menge = feldwert(form, "amount").replace(/[\s:]+/g, "");
          // Versorgen und Zurück ins Lager sieht man an den Werten. Eine andere Aktion löscht eine liegengebliebene.
          zuchtZettel.setze(wort ? [{ box, aktion: menge ? wort + ":" + menge : wort, t: Date.now() }] : []);
        });
        const boxen = LeseZucht(document);
        if (!boxen) melde("Futtertierzucht aufzeichnen", "Seite nicht erkannt");
        if (boxen && tick) {
          schreibeWechsel(boxen, tick, absicht);
          schreibeZucht(boxen, tick);
          if (tick.nr === Zeit.tick().nr) Abruf.hakeAb("zucht");
          return;
        }
      }
      // Ohne Überschrift oder ohne Box ist nichts aufgestellt (oder die Zucht nicht erforscht). Das ist kein Fehlversuch.
      Abruf.jeTick({ id: "zucht", titel: "Futtertierzucht", pfad: "/ameisenzimmer.php?cat=8", dann: (doc, t) => { schreibeZucht(LeseZucht(doc) || [], t); } });
    }
  });

  // ==================== Fütterungen ====================
  const futterZettel = merkzettel("myr-fuetterung");
  const glatt = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();
  // "1g gemixtes Zuckerwasser gefüttert", irgendwo auf der Seite. Textstücke mit Leerzeichen verbunden, sonst klebt der Kasten davor an der Zahl.
  const bestaetigungen = () => {
    const texte = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), stuecke = [];
    while (texte.nextNode()) if (!/^(SCRIPT|STYLE)$/.test(texte.currentNode.parentNode.nodeName)) stuecke.push(texte.currentNode.nodeValue);
    return [...stuecke.join(" ").replace(/\s+/g, " ").matchAll(/(?:^|\s)(\d+(?:[.,]\d+)?)\s?g\s+([^|<>]{1,80}?)\s+gefüttert/g)]
      .map((m) => ({ sorte: m[2].trim(), gramm: Number(m[1].replace(",", ".")) }));
  };

  // Eine Fütterung gilt erst, wenn das Spiel sie bestätigt: mit einem neuen Posten der gewählten Sorte oder, auf der Antwortseite, mit
  // der Meldung. Ohne Neuladen kann die Meldung noch von der vorigen Fütterung stammen, dann zählt nur der Posten.
  // Die Gramm im Posten sind keine Hilfe: Bei großen Kolonien steht dort sofort weniger, bis hin zu 0.00.
  // offene: noch nicht bestätigte Eingaben {kolonie, sorte, menge, vorher: Postennummern oder null, t}, älteste zuerst.
  const pruefeFuetterung = (neuGeladen) => {
    const alle = futterZettel.lies();
    if (!alle.length || !Zeit.sicher()) return;
    const k = LeseKolonie(document);
    if (!k || !k.id || !k.futter) return; // das Spiel baut gerade um
    const offene = alle.filter((x) => x.kolonie === k.id), andere = alle.filter((x) => x.kolonie !== k.id);
    if (!offene.length) return;
    const nummern = k.futter.map((f) => f.posten).filter(Boolean), vorher = offene[0].vorher, zeilen = [];
    for (const f of vorher ? k.futter.filter((x) => x.posten && !vorher.includes(x.posten)).sort((x, y) => x.posten - y.posten) : []) {
      const i = offene.findIndex((x) => glatt(x.sorte) === glatt(f.name));
      if (i >= 0) zeilen.push({ sorte: f.name, gramm: offene.splice(i, 1)[0].menge, posten: f.posten });
    }
    if (neuGeladen) {
      const meldungen = bestaetigungen(), m = meldungen[meldungen.length - 1];
      if (m && !zeilen.length) zeilen.push({ ...m, posten: null });
      else if (m && zeilen.length === 1 && glatt(m.sorte) === glatt(zeilen[0].sorte)) zeilen[0].gramm = m.gramm;
    }
    const zeit = neuGeladen && Zeit.geladen !== null ? Zeit.geladen : Zeit.jetzt();
    if (zeilen.length) Reihen.schreibe("fuetterung", zeilen.map((w) => ({ zeit, werte: { kolonie: k.id, ...w } })));
    // Nach dem Neuladen ist alles entschieden. Sonst warten die übrigen Eingaben noch auf ihre Antwort.
    if (neuGeladen) futterZettel.setze(andere);
    else if (zeilen.length) futterZettel.setze([...andere, ...offene.map((x) => ({ ...x, vorher: nummern }))]);
  };

  Register.funktion({
    schluessel: "rec_fuetterung", ...GELEGENHEIT,
    titel: "Fütterungen", kurz: "was du selbst fütterst",
    mehr: "Schreibt jede Fütterung in der Einzelansicht mit: Zeit, Kolonie, Futter und Gramm, egal ob mit dem Knopf oder mit den Tasten z und p. Nur wenn das Spiel sie bestätigt hat; reicht der Vorrat nicht, wird nichts notiert. "
      + "Die Fütterungen stehen im Verlauf bei der Kolonie. Kein zusätzlicher Abruf.",
    seiten: ["kolonie"], rang: FRUEH, alt: "eba_enable_feed_log",
    start() {
      pruefeFuetterung(true);
      beimAbschicken((form) => {
        if (feldwert(form, "action") !== "addfood") return;
        const wahl = Dom.eins("select[name='foodid']", form), eintrag = wahl && wahl.selectedOptions[0], kolonie = feldwert(form, "id");
        if (!eintrag || !/^\d+$/.test(kolonie)) { melde("Fütterung aufzeichnen", "Formular nicht lesbar"); return; }
        const k = LeseKolonie(document);
        futterZettel.setze([...futterZettel.lies(), { kolonie, sorte: Dom.text(eintrag).replace(/\s*\(max[^)]*\)\s*$/, ""), menge: Number(feldwert(form, "amount").replace(",", ".")) || null,
          vorher: k && k.futter ? k.futter.map((f) => f.posten).filter(Boolean) : null, t: Date.now() }]);
      });
    },
    // Meist tauscht das Spiel nach dem Füttern nur den Kasten aus
    erneut() { pruefeFuetterung(false); }
  });

  // ==================== Suchergebnisse ====================
  Register.funktion({
    schluessel: "rec_suche", ...GELEGENHEIT,
    titel: "Suchergebnisse", kurz: "Futter- und Ameisensuchen",
    mehr: "Das Spiel zeigt nur die letzten zehn Ergebnisse jeder Suche. Öffnest du die Seite mit den Ergebnissen, werden sie dauerhaft gespeichert, jedes einmal und mit der Zeit aus der Liste. "
      + "Wer länger nicht nachsieht, verliert Ergebnisse. Ansehen lassen sie sich mit „Ältere Suchergebnisse zeigen“ und im Verlauf.",
    seiten: ["suche-ergebnis"], rang: FRUEH, alt: "eba_enable_search_statistic",
    start() {
      const wo = "Suchergebnisse aufzeichnen", s = LeseSuche(document);
      if (!s || !s.ergebnisse) { melde(wo, "keine Ergebnisliste gefunden"); return; }
      if (s.fehlt.length) melde(wo, "nicht lesbar: " + s.fehlt.join(", "));
      for (const suche of ["ameisen", "futter"]) {
        const liste = s.ergebnisse[suche] || [], lesbar = liste.filter((e) => e.zeit !== null && e.text);
        if (lesbar.length < liste.length) melde(wo, "Zeile ohne Zeit oder Text");
        if (lesbar.length) Reihen.schreibe("funde", lesbar.map((e) => ({ zeit: e.zeit, werte: { suche, text: e.text } })));
      }
    }
  });
})();
