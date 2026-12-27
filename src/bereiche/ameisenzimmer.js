// Ameisenzimmer: Anzeigen in der Übersicht aller Kolonien und in der Einzelansicht einer Kolonie.
(() => {
  const SPEED = Seite.server === "s", SERVER = SPEED ? "Speedserver" : "Normalserver";
  const { ganz, prozent } = Format;

  // Die Anzeigen laufen nach jeder Änderung der Seite wieder; derselbe Fehler zählt trotzdem nur einmal je Seite
  const gemeldet = new Set();
  const melde = (wo, was) => { if (!gemeldet.has(wo + was)) { gemeldet.add(wo + was); Meldung.fehler(wo, new Error(was)); } };
  const lesbar = (k, wo, ...felder) => {
    const weg = felder.filter((f) => k.fehlt.includes(f));
    if (weg.length) melde(wo, "nicht lesbar: " + weg.join(", "));
    return !weg.length;
  };

  // Alle Kolonien der offenen Seite, in der Einzelansicht eine. Die Funktionen laufen direkt hintereinander, darum einmal lesen für alle.
  let gelesen = null;
  const kolonien = () => {
    if (gelesen) return gelesen;
    if (Seite.art === "uebersicht") gelesen = LeseUebersicht(document);
    else { const k = LeseKolonie(document); gelesen = k && [k]; }
    if (!gelesen) { melde("Kolonien im Ameisenzimmer", "Seite nicht erkannt"); gelesen = []; }
    queueMicrotask(() => { gelesen = null; });
    return gelesen;
  };
  // Die beiden Balken heißen je nach Art anders: "Hunger (Zucker)" oder bei Körnersammlern "Körnervorrat", "Hunger (Proteine)" oder "Pilzstatus".
  // Die Kennung des Balkens ist immer gleich.
  const balkenVon = (k, name) => Dom.eins("span[id^='" + name + "']", k.el);
  // Der Bildname hilft nur in der Einzelansicht, falls die Überschrift nichts hergibt. "Acromyrmex_spec5.jpg" hat keinen Punkt.
  const artVon = (k) => Arten.finde(k.art) || (k.bildArt && (Arten.finde(k.bildArt) || Arten.finde(k.bildArt + "."))) || null;

  // Eigenes Element nur neu bauen, wenn sich etwas geändert hat: So verdoppelt sich nichts, und ein offener Tooltip bleibt stehen
  const erneuere = (alt, stand, bau, setze) => {
    const s = JSON.stringify(stand);
    if (alt && alt.dataset.myrStand === s) return;
    const neu = bau();
    neu.dataset.myrStand = s;
    if (alt) alt.replaceWith(neu); else setze(neu);
  };

  const stil = () => Dom.stil("myr-ameisenzimmer", `
.myr-punkte>span,.myr-schutz td{white-space:nowrap}
.myr-anlauf{color:#8fb8d0}.myr-fertig{color:#fff;font-weight:bold}
.myr-schutz td{vertical-align:middle}
.myr-schutz .myr-alt{opacity:.6;font-style:italic}
.myr-noetig{font-size:.85em;margin-top:.4em;color:var(--m-leise)}
.myr-noetig .myr-zeichen{font-weight:bold}
.myr-noetig .myr-rechnung{text-decoration:underline dotted;text-underline-offset:2px}
.myr-oben{margin-bottom:7px}
button.myr-stern{appearance:none;position:relative;display:inline-block;min-width:1.5em;margin:0 0 0 4px;padding:0 3px;border:0;background:none;color:#8a9a8e;font:inherit;font-weight:normal;line-height:1.2;cursor:pointer;text-align:center}
button.myr-stern::before{content:"\\2606"}
button.myr-stern[data-myr-marke=stern]::before{content:"\\2605";color:var(--m-merk)}
button.myr-stern[data-myr-marke=ausruf]::before{content:"!";color:var(--m-schlecht);font-weight:bold}
button.myr-stern[data-myr-marke=haken]::before{content:"\\2713";color:#b0b8b2}
button.myr-stern:focus-visible{outline:2px solid var(--m-merk)}
.myr-name[data-myr-marke]{border-radius:3px;padding:0 4px}
.myr-name[data-myr-marke=stern]{background:rgba(240,196,70,.22)}
.myr-name[data-myr-marke=ausruf]{background:rgba(240,90,70,.26)}
.myr-name[data-myr-marke=haken]{background:rgba(140,140,140,.14);color:#9aa39c}
@media (max-width:959px){button.myr-stern{min-width:2em}button.myr-stern::after{content:"";position:absolute;inset:-11px -4px}}`);

  // ---- Hinter den Punkten: Maximum, Zuwachs, Auswachszustand -----------------
  // Zuwachs an Punkten im letzten Tick aus den aufgezeichneten Zeilen, bei Lücken der Durchschnitt je Tick
  const zuwachs = (k) => {
    if (!k.id) return null;
    const zeilen = Reihen.letzte("kolonie", k.id, 3).filter((z) => z.werte.punkte != null).reverse().map((z) => ({ tick: z.tick, punkte: z.werte.punkte }));
    if (!zeilen.length) return null;
    // Zeigt die Seite schon einen neueren fertigen Tick als die Aufzeichnung, zählt sie als jüngste Zeile
    const seite = Zeit.geladen === null ? null : Zeit.tick(Zeit.geladen);
    if (seite && seite.fertig && zeilen[zeilen.length - 1].tick < seite.nr) zeilen.push({ tick: seite.nr, punkte: k.punkte });
    if (zeilen.length < 2) return null;
    const [a, b] = zeilen.slice(-2), ticks = Math.max(1, Math.round((b.tick - a.tick) / Zeit.tick().minuten));
    const je = (b.punkte - a.punkte) / ticks, n = Math.round(Math.abs(je)), wann = Zeit.kurz(b.tick * 60000);
    return {
      klasse: !n ? "myr-leise" : je > 0 ? "myr-gut" : "myr-warn",
      text: (!n ? "±0" : (je > 0 ? "+" : "−") + n) + (ticks > 1 ? "⌀" : ""),
      tip: ticks > 1 ? "Punkte je Tick, Durchschnitt über " + ticks + " Ticks (bis " + wann + ")" : "Punkte im letzten Tick (" + wann + ")"
    };
  };

  const unbekannt = (art) => "Wie viel jede weitere Königin bei " + art.name + " auf dem " + SERVER + " bringt, ist nicht bekannt.";

  const maximum = (k, art, max) => {
    const tip = [];
    if (max.punkte === null) tip.push(unbekannt(art));
    else {
      tip.push("max. " + ganz(max.punkte) + " Punkte bei " + ganz(max.arbeiterinnen) + " Arbeiterinnen");
      if (!art.polygyn) tip.push("monogyn: von der Königinnenzahl unabhängig");
      else if (max.zuwachs == null) tip.push("1 Königin, polygyn. " + unbekannt(art));
      else if (max.koeniginnen > 1) tip.push(max.koeniginnen + " Königinnen, polygyn, " + SERVER + ": " + ganz(art.arbeiterinnen) + " + " + (max.koeniginnen - 1) + " × " + ganz(max.zuwachs));
      else tip.push("1 Königin, polygyn, " + SERVER + ": je weitere Königin + " + ganz(max.zuwachs) + " Arbeiterinnen");
    }
    if (art.polygyn && !k.koeniginnen) tip.push("keine Königin, gerechnet mit 1");
    const zuletzt = [];
    if (max.punkte !== null) zuletzt.push("aktuell " + prozent(k.punkte / max.punkte * 100) + " %");
    zuletzt.push(Format.dez(art.punkte / art.arbeiterinnen, 3).replace(/,?0+$/, "") + " Punkte je Arbeiterin");
    tip.push(zuletzt.join(" · "));
    return { klasse: "myr-leise", text: "/ " + (max.punkte === null ? "?" : max.punkte), tip: tip.join("\n") };
  };

  // Hauptwachstum laut Spielhilfe etwa von 24 bis 94 % der Koloniegröße
  const phase = (p) => (p === null ? { name: null, klasse: "myr-leise" }
    : p >= 100 - 1e-9 ? { name: "ausgewachsen", klasse: "myr-fertig" }
    : p >= 94 ? { name: "Endphase, fast ausgewachsen (ab 94 %)", klasse: "myr-merk" }
    : p >= 24 ? { name: "Hauptwachstumsphase (ca. 24–94 %)", klasse: "myr-gut" }
    : { name: "Anlaufphase (unter 24 %)", klasse: "myr-anlauf" });

  // Gemessen: Im Formicarium zählen nur die Arbeiterinnen, im Nest zählt die Brut mit. Die genaue Formel des Spiels ist nicht bekannt,
  // darum gilt in der Einzelansicht die Belegung, die das Spiel nennt; in der Übersicht wird sie aus Arbeiterinnen und Brut geschätzt.
  const ausgewachsen = (k, art, max) => {
    const anteil = max.arbeiterinnen === null ? null : k.arbeiterinnen / max.arbeiterinnen * 100;
    const nestWort = k.nestbecken ? "Nestbecken" : "Nest", einzeln = Seite.art === "kolonie";
    const jeNest = art.nest / art.arbeiterinnen, jeFormi = art.formi / art.arbeiterinnen;
    const passt = (platz, je) => (platz === null || !(je > 0) ? null : { voll: Math.floor(platz / je + 1e-9), ab75: Math.floor(platz * Behausung.BREMSE / 100 / je + 1e-9) });
    const platzNest = k.nest ? Behausung.platz(k.nest) : null;
    const nest = passt(platzNest, jeNest * (1 + art.brut)), formi = passt(k.formi ? Behausung.platz(k.formi) : null, jeFormi);

    const tip = [max.arbeiterinnen === null ? unbekannt(art)
      : ganz(k.arbeiterinnen) + " von max. " + ganz(max.arbeiterinnen) + " Arbeiterinnen" + (art.polygyn && max.koeniginnen > 1 ? " (" + max.koeniginnen + " Königinnen, polygyn)" : "")];
    const zeile = (wort, name, p, zusatz) => {
      if (!p) return;
      tip.push(wort + " (" + name + "): voll bei ca. " + ganz(p.voll) + " Arbeiterinnen (75 % bei ca. " + ganz(p.ab75) + ")"
        + (einzeln ? "" : ", aktuell ca. " + prozent(k.arbeiterinnen / p.voll * 100) + " % (" + zusatz + ")")
        + (max.arbeiterinnen !== null && p.voll >= max.arbeiterinnen ? ", reicht für das Maximum" : ""));
    };
    zeile(nestWort, k.nest, nest, "Brut mit geschätztem Anteil");
    zeile("Formicarium", k.formi, formi, "nur Arbeiterinnen");
    const ph = phase(anteil);
    if (ph.name) tip.push("Phase: " + ph.name);
    if (max.arbeiterinnen !== null) {
      const eng = [[nestWort, nest], ["Formicarium", formi]].filter(([, p]) => p && p.voll < max.arbeiterinnen).sort((a, b) => a[1].voll - b[1].voll)[0];
      if (eng) tip.push("Zuerst voll: " + eng[0] + ". Ausgewachsen gemessen daran: " + prozent(k.arbeiterinnen / eng[1].voll * 100) + " %");
    }
    const belegt = [[nestWort, k.belegungNest], ["Formicarium", k.belegungFormi]].filter(([, w]) => w != null);
    if (belegt.length) tip.push("Belegung laut Spiel: " + belegt.map(([wort, w]) => wort + " " + prozent(w) + " %").join(", "));
    else tip.push("Das Spiel zählt im Nest die Brut mit, im Formicarium nur die Arbeiterinnen. Die Nestgrenzen sind mit einem aus Messungen geschätzten Brutanteil gerechnet. Die genaue Belegung steht in der Einzelansicht.");
    const teile = [{ klasse: ph.klasse, text: "(" + (anteil === null ? "?" : prozent(anteil) + " %") + ")", tip: tip.join("\n") }];

    // Über 75 % Belegung im Nest wächst die Kolonie langsamer
    const warne = (text) => teile.push({ klasse: "myr-warn", text: "⚠", tip: text + " Über 75 % Belegung bremst das Wachstum. Ein größeres Nest nutzen." });
    if (einzeln) {
      if (k.belegungNest > Behausung.BREMSE) warne(nestWort + " ist laut Spiel zu " + prozent(k.belegungNest) + " % belegt.");
    } else if (platzNest !== null) {
      const brut = [k.eier, k.larven, k.puppen], bekannt = brut.every((n) => n !== null);
      const voll = (k.arbeiterinnen + (bekannt ? brut[0] + brut[1] + brut[2] : k.arbeiterinnen * art.brut)) * jeNest / platzNest * 100;
      if (voll > Behausung.BREMSE) warne(nestWort + ": Arbeiterinnen und Brut belegen schätzungsweise " + prozent(voll) + " %.");
    }
    return teile;
  };

  // Beide Optionen teilen sich die Zelle; so stimmt die Reihenfolge immer: "12340 / 50000 +37 (24,6 %)"
  const punkte = () => {
    const mitMax = Option.an("max_punkte"), mitAnteil = Option.an("auswachsen"), wo = "Punkte einer Kolonie";
    stil();
    for (const k of kolonien()) {
      if (!lesbar(k, wo, "punkte", "arbeiterinnen")) continue;
      const art = artVon(k), teile = [];
      if (!art) { if (k.art) melde("Höchstwerte einer Ameisenart", "Art nicht in der Tabelle: " + k.art); else lesbar(k, wo, "art"); }
      // Ohne Königinnenzahl wäre das Maximum bei polygynen Arten geraten
      else if (!art.polygyn || lesbar(k, wo, "koeniginnen")) {
        const max = Arten.max(art.name, k.koeniginnen, SPEED), plus = zuwachs(k);
        if (mitAnteil) lesbar(k, "Nest oder Formicarium einer Kolonie", "nest", "formi", "belegungNest", "belegungFormi");
        if (mitMax) teile.push(maximum(k, art, max));
        if (plus) teile.push(plus);
        if (mitAnteil) teile.push(...ausgewachsen(k, art, max));
      }
      const alt = Dom.eins(".myr-punkte", k.zellen.punkte);
      if (!teile.length) { if (alt) alt.remove(); continue; }
      erneuere(alt, teile, () => Dom.bau("span", { class: "myr-punkte" }, teile.map((t) => [" ", Ui.tip(Dom.bau("span", { class: t.klasse }, t.text), t.tip)])),
        (neu) => (Dom.eins(":scope > center", k.zellen.punkte) || k.zellen.punkte).append(neu));
    }
  };

  Register.funktion({
    schluessel: "max_punkte",
    titel: "Maximale Punkte und Zuwachs", kurz: "12340 / 50000 +37 hinter den Punkten jeder Kolonie",
    mehr: "Hinter den Punkten jeder Kolonie steht, wie viele sie höchstens erreichen kann, dahinter der Zuwachs im letzten Tick (grün, bei Verlust orange mit −, ohne Änderung ±0). Der Zuwachs kommt aus der Aufzeichnung „Kolonien“. "
      + "Liegen zwischen den beiden jüngsten Aufzeichnungen mehrere Ticks, ist es der Durchschnitt je Tick mit ⌀. Ohne Aufzeichnung erscheint kein Zuwachs. Bei polygynen Arten zählt jede weitere Königin mit, auf dem Speedserver mit anderen Werten. "
      + "Ist der Wert je Königin nicht bekannt, steht ab zwei Königinnen ein ?. Der Tooltip zeigt die Rechnung.",
    reiter: "ameisenzimmer", gruppe: "Formicarien",
    seiten: ["uebersicht", "kolonie"], alt: "eba_enable_max_points",
    erneut: punkte
  });

  Register.funktion({
    schluessel: "auswachsen",
    titel: "Auswachszustand in Prozent", kurz: "(99,9 %) mit Wachstumsphase und Warnung bei vollem Nest",
    mehr: "Hinter den Punkten steht in Klammern, wie weit die Kolonie ausgewachsen ist: Arbeiterinnen geteilt durch die Höchstzahl der Art, abgeschnitten statt gerundet. Die Farbe zeigt die Phase: unter 24 % Anlaufphase (blau), 24 bis 94 % Hauptwachstumsphase (grün), "
      + "ab 94 % Endphase (gelb), 100 % ausgewachsen (weiß, fett). Ein ⚠ heißt: Das Nest ist zu mehr als 75 % belegt, das bremst das Wachstum. In der Einzelansicht zählt dafür die Belegung des Spiels, in der Übersicht eine Schätzung aus Arbeiterinnen und Brut. "
      + "Der Tooltip zeigt, ob Nest oder Formicarium zuerst voll ist.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", unter: "max_punkte",
    seiten: ["uebersicht", "kolonie"], alt: "eba_enable_growth_percent",
    // Ist das Maximum auch an, zeichnet es beides
    erneut() { if (!Option.an("max_punkte")) punkte(); }
  });

  // ---- Ausbruchschutz in der Übersicht ----------------------------------------
  // Das Spiel zeigt ihn dort nicht. Der Wert kommt aus der Aufzeichnung "Futter, Ausbruchschutz, Belegung", die je Kolonie einen Abruf
  // braucht. Solange der für den aktuellen Tick noch aussteht, wird alle paar Sekunden nachgesehen, ob er da ist.
  const NACHSEHEN = 3000, GEDULD = 5 * 60000;
  let uhr = null, seit = null, aufgegeben = false;
  const holtJemand = () => !aufgegeben && Option.an("rec_futter") && Option.an("rec_kolonien");

  const schutzInhalt = (z, nr, wartet, mitBalken) => {
    const w = z && z.werte, sand = wartet && [" ", Dom.bau("span", { title: "wird aktualisiert …" }, "⏳")];
    if (!w || (w.schutzArt !== "keiner" && w.schutz == null)) {
      return [Ui.tip(Dom.bau("span", {}, "–"), wartet ? "wird aktualisiert …" : z ? "zuletzt nicht lesbar" : "Noch kein Wert aufgezeichnet. Dafür muss „Futter, Ausbruchschutz, Belegung“ an sein (Einstellungen, Reiter Daten)."), sand];
    }
    const alt = z.tick < nr, stand = "Stand: " + Zeit.kurz(z.tick * 60000) + (alt ? " (älter als der aktuelle Tick)" : "");
    if (w.schutzArt === "keiner") return [Ui.tip(Dom.bau("span", { class: alt && "myr-alt" }, "keiner"), stand), sand];
    const v = Math.max(0, Math.min(100, w.schutz)), farbe = v < 10 ? "myr-schlecht" : v < 20 ? "myr-warn" : "";
    // Bilder und Maße wie bei den Balken des Spiels; back1 ist voll, back4 fast leer
    const balken = mitBalken && [Dom.bau("img", { src: "/img/percentbar/percentImage.png", alt: "",
      style: "width:100px;height:9px;background-image:url(/img/percentbar/percentImage_back" + (v < 25 ? 4 : v < 50 ? 3 : v < 75 ? 2 : 1) + ".png);background-position:" + (v - 120) + "px 50%" }), " "];
    const text = Dom.bau("span", { class: (farbe + (alt ? " myr-alt" : "")).trim() || null }, prozent(w.schutz) + " %");
    return [balken, Ui.tip(text, (w.schutzArt ? w.schutzArt + "\n" : "") + stand), sand];
  };

  const schutz = () => {
    stil();
    const { nr } = Zeit.tick(), offen = [], mitBalken = Option.an("schutz_balken");
    for (const k of kolonien()) {
      const balken = balkenVon(k, "proteinhunger"), tr = balken && balken.closest("tr");
      if (!k.id || !tr) { melde("Ausbruchschutz in der Übersicht", "Kolonie ohne Nummer oder ohne Hungerzeile"); continue; }
      const wartet = holtJemand() && !Reihen.hat("detail", nr, k.id), z = Reihen.letzte("detail", k.id, 1)[0];
      if (wartet) offen.push(k.id);
      erneuere(Dom.eins(".myr-schutz", k.el), [nr, wartet, z && [z.tick, z.werte.schutzArt, z.werte.schutz]],
        () => Dom.bau("tr", { class: "myr-schutz" }, Dom.bau("td", {}, "Ausbruchschutz: "), Dom.bau("td", {}, schutzInhalt(z, nr, wartet, mitBalken))), (neu) => tr.after(neu));
    }
    if (offen.length && !uhr) uhr = setTimeout(() => nachsehen(offen, nr), NACHSEHEN);
  };
  const nachsehen = (offen, nr) => {
    uhr = null;
    try {
      const tick = Zeit.tick(), neu = offen.some((id) => Reihen.hat("detail", nr, id));
      if (neu || seit === null || !tick.fertig) seit = Zeit.jetzt();
      // Ein neuer Tick wird erst beim nächsten Seitenaufruf geholt; kommt lange nichts, ist der Abruf gescheitert
      if (tick.nr !== nr || Zeit.jetzt() - seit > GEDULD) aufgegeben = true;
      if (neu || aufgegeben) Beobachter.still(schutz);
      else uhr = setTimeout(() => nachsehen(offen, nr), NACHSEHEN);
    } catch (err) { Meldung.fehler("Ausbruchschutz in der Übersicht", err); }
  };

  Register.funktion({
    schluessel: "schutz_uebersicht",
    titel: "Ausbruchschutz in der Übersicht", kurz: "Prozentwert aus dem letzten Tick",
    mehr: "Unter dem Hunger jeder Kolonie steht der Ausbruchschutz; die Art, zum Beispiel PTFE, nennt der Tooltip. Das Spiel zeigt ihn in der Übersicht nicht, der Wert kommt aus der Aufzeichnung „Futter, Ausbruchschutz, Belegung“. "
      + "Ist er älter als der aktuelle Tick, erscheint er blasser und kursiv. Wird gerade ein neuer geholt, steht ⏳ dahinter, danach frischt sich die Zeile von selbst auf. Unter 20 % orange, unter 10 % rot.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", hinweis: ["rec_futter"],
    seiten: ["uebersicht"], alt: "eba_enable_overview_escape",
    erneut: schutz
  });

  Register.funktion({
    schluessel: "schutz_balken",
    titel: "mit Balken", kurz: "Balken vor dem Wert",
    mehr: "Zeigt vor dem Prozentwert des Ausbruchschutzes einen Balken wie beim Hunger.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", unter: "schutz_uebersicht", braucht: ["schutz_uebersicht"],
    seiten: ["uebersicht"], alt: "eba_enable_overview_escape_bar",
    start() {} // den Balken zeichnet schutz_uebersicht
  });

  // ---- Hunger mit Nachkommastelle ---------------------------------------------
  // Sichtbar ist nur die ganze Zahl, der genaue Wert steht im Skript des Balkens. Der Spieltext bleibt versteckt stehen.
  const hunger = () => {
    for (const k of kolonien()) {
      for (const [name, feld] of [["sugarhunger", k.zellen.koerner ? "koerner" : "hungerZucker"], ["proteinhunger", k.zellen.pilz ? "pilz" : "hungerProtein"]]) {
        const balken = balkenVon(k, name), zelle = balken && balken.closest("td");
        if (!lesbar(k, "Hunger bei einer Kolonie", feld) || !zelle || k[feld] === null) continue;
        let huelle = Dom.eins(".myr-gerundet", zelle), genau = Dom.eins(".myr-genau", zelle);
        // Nach dem Füttern lädt das Spiel den Kasten neu. Kennt es dann nur die ganze Zahl, bleibt sie stehen.
        if (k.gerundet.includes(feld)) { if (genau) { genau.remove(); huelle.hidden = false; } continue; }
        const text = String(k[feld]).replace(".", ",") + "%";
        if (genau && genau.textContent.trim() === text) continue;
        if (!huelle) {
          let n = balken.nextSibling;
          while (n && !(n.nodeType === 3 && /^\s*-?\d+(?:[.,]\d+)?\s*%/.test(n.nodeValue))) n = n.nextSibling;
          if (!n) { melde("Hunger bei einer Kolonie", "Prozentzahl neben dem Balken fehlt"); continue; }
          huelle = Dom.bau("span", { class: "myr-gerundet", "data-myr-huelle": true });
          n.replaceWith(huelle);
          huelle.append(n);
        }
        huelle.hidden = true;
        if (genau) genau.textContent = "\u00a0" + text;
        else huelle.after(Dom.bau("span", { class: "myr-genau" }, "\u00a0" + text));
      }
    }
  };
  Register.funktion({
    schluessel: "hunger_genau",
    titel: "Hunger mit Nachkommastelle", kurz: "genauer Wert statt gerundeter Prozente",
    mehr: "Zeigt in der Übersicht und in der Einzelansicht den genauen Hunger (oder Pilzstatus und Körnervorrat), zum Beispiel 2,3% statt 2%. Das Spiel liefert den Wert mit, zeigt aber nur die ganze Zahl.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["uebersicht", "kolonie"], alt: "eba_enable_copy_percentages",
    erneut: hunger
  });

  // ---- Höchstens nötige Behausung ---------------------------------------------
  const noetigZeile = (k, art, g, istNest) => {
    const teil = istNest ? g.nest : g.formi, was = istNest ? (g.becken ? "Nestbecken" : "Nest") : "Formicarium";
    const jetzt = istNest ? k.nest : k.formi, haselnuss = /haselnuss/i;
    const note = !art.polygyn ? "" : g.zuwachsFehlt || !k.koeniginnen ? " (für 1 Königin)" : g.koeniginnen === 1 ? " (bei 1 Königin)" : "";
    let zusatz = istNest && g.becken ? " (als Nestbecken)" : "", ziel = teil.name;
    // Selten steckt die Königin in einer Haselnuss statt im Reagenzglas; darin wächst die Art in einem kleineren Formicarium aus
    if (g.haselnuss) {
      zusatz += istNest ? " (oder Haselnuss)" : " (mit Haselnuss: " + g.haselnuss + ")";
      if (!istNest && haselnuss.test(k.nest || "")) ziel = g.haselnuss;
    } else if (istNest && !g.becken && Behausung.stufe(g.tabelle.nest) > Behausung.stufe(g.nest.name)) zusatz += " (empfohlen: " + g.tabelle.nest + ")";

    const platz = jetzt ? Behausung.platz(jetzt) : null, platzZiel = Behausung.platz(ziel);
    const belegt = platz ? Behausung.BELEGUNG * teil.bedarf / platz * 100 : null;
    const gerechnet = ganz(Math.round(g.arbeiterinnen)) + " max. Arbeiterinnen" + (note || " bei " + g.koeniginnen + " Königinnen");
    const dein = "Dein " + was + " (" + jetzt + ")";
    let zeichen = null;
    if (istNest && g.haselnuss && haselnuss.test(jetzt || "")) zeichen = null;
    else if (art.polygyn && k.koeniginnen > 1) zeichen = ["?", "myr-leise", "Bei mehreren Königinnen hängt der Bedarf von ihrer Zahl ab. Vermutlich nötig: " + teil.name + " (gerechnet mit " + gerechnet + ")."];
    else if (platz !== null && platz < platzZiel) {
      const warum = belegt > 100 ? " und reicht dann nicht mehr"
        : g.gezogen === (istNest ? "nest" : "formi") ? " (das größere " + (istNest ? "Formicarium braucht ein passendes Nest" : "Nest braucht ein passendes Formicarium") + ")" : "";
      zeichen = ["↑", "myr-warn", dein + " wäre bei 98 % der Höchstzahl zu " + prozent(belegt) + " % belegt" + warum + ". Empfohlen: " + ziel + "."];
    } else if (platz !== null && platz > platzZiel) {
      zeichen = ["⚠", "myr-merk", dein + " ist größer als nötig (bei 98 % der Höchstzahl zu " + prozent(belegt) + " % belegt)" + (istNest ? "." : " und belegt unnötig Regalplätze.")];
    } else if (platz !== null && belegt > Behausung.BREMSE) {
      zeichen = ["75 %", "myr-leise", dein + " passt, ist bei 98 % der Höchstzahl aber zu " + prozent(belegt) + " % belegt. Über 75 % Belegung ab ca. "
        + ganz(Math.floor(platz * Behausung.BREMSE / 100 / teil.jeArbeiterin + 1e-9)) + " Arbeiterinnen: Laut Spiel wächst die Kolonie dann langsamer."];
    }
    const kl = teil.kleiner, rechnung = [
      was + " " + teil.name + ": " + Behausung.rechnung(g) + ".",
      art.polygyn && "Polygyn: gerechnet mit " + gerechnet + ".",
      platz !== null && "Aktuell: " + jetzt + " (Platz " + ganz(platz) + ", Bedarf " + ganz(Math.round(teil.bedarf)) + (istNest ? " mit Brut" : "") + ", bei 98 % der Höchstzahl " + prozent(belegt) + " % belegt).",
      kl && "Nächstkleinere Stufe: " + kl.name + " reicht bis " + ganz(kl.ab75) + " Arbeiterinnen (75 %) bzw. " + ganz(kl.voll) + " (100 %).",
      teil.belegt > Behausung.BREMSE && was + " " + teil.name + " ist ab ca. " + ganz(teil.ab75) + " Arbeiterinnen über 75 % belegt, laut Spiel wächst die Kolonie dann langsamer."
    ].filter(Boolean).join("\n");
    return { text: "höchstens nötig: " + teil.name + zusatz + note, zeichen, rechnung };
  };

  const behausung = () => {
    const formulare = Dom.alle("form").map((form) => ({ form, was: (Dom.eins("input[name='action']", form) || {}).value })).filter((f) => f.was === "changenest" || f.was === "changeformi");
    const k = kolonien()[0], wo = "Höchstens nötige Behausung";
    if (!formulare.length || !k) return;
    const art = artVon(k);
    if (!art) { melde("Höchstwerte einer Ameisenart", "Art nicht in der Tabelle: " + k.art); return; }
    if (art.polygyn && !lesbar(k, wo, "koeniginnen")) return;
    lesbar(k, wo, "nest", "formi");
    const g = Behausung.noetig(art.name, k.koeniginnen, SPEED);
    if (!g) return; // zu groß für jede Behausung
    stil();
    for (const { form, was } of formulare) {
      const z = noetigZeile(k, art, g, was === "changenest"), danach = form.nextElementSibling;
      erneuere(danach && danach.matches(".myr-noetig") ? danach : null, z, () => Dom.bau("div", { class: "myr-noetig" }, z.text,
        z.zeichen && [" ", Ui.tip(Dom.bau("span", { class: "myr-zeichen " + z.zeichen[1] }, z.zeichen[0]), z.zeichen[2])],
        " ", Ui.tip(Dom.bau("span", { class: "myr-rechnung" }, "Rechnung"), z.rechnung)), (neu) => form.after(neu));
    }
  };
  Register.funktion({
    schluessel: "behausung_noetig",
    titel: "Höchstens nötige Behausung", kurz: "zeigt bei „wechseln“, welches Nest und Formicarium reicht",
    mehr: "Steht in der Einzelansicht unter „Formicarium wechseln“ und „Nest wechseln“: die kleinste Behausung, die bei 98 % der Höchstzahl an Arbeiterinnen höchstens voll ist, beim Nest mit geschätzter Brut, bei polygynen Arten mit der jetzigen Königinnenzahl. "
      + "Das Zeichen dahinter: ↑ = deine ist kleiner als empfohlen, ⚠ = größer als nötig, 75 % = passt, wird aber zu mehr als 75 % belegt und bremst dann das Wachstum, ? = hängt bei mehreren Königinnen von ihrer Zahl ab. Ohne Zeichen passt sie genau. „Rechnung“ zeigt, wie der Wert entsteht.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["kolonie"], alt: "eba_enable_max_habitat",
    erneut: behausung
  });

  // ---- Kolonien markieren -------------------------------------------------------
  const DANACH = { "": "stern", stern: "ausruf", ausruf: "haken", haken: "" };
  const MARKE = { "": "nicht markiert", stern: "Stern", ausruf: "Ausrufezeichen", haken: "Haken" };
  const markeVon = (alle, id) => (alle[id] in MARKE ? alle[id] : "");

  // Hülle um den Artnamen: in der Übersicht der fette Name, in der Einzelansicht der Teil der Überschrift hinter "Formicarium"
  const namensHuelle = (k) => {
    const einzeln = Seite.art === "kolonie";
    const ort = einzeln ? Dom.alle("h3").find((h) => /^Formicarium\s+(?!wechseln|einrichten)\S/.test(Dom.text(h))) : k.zellen.art && (Dom.eins("b", k.zellen.art) || k.zellen.art);
    if (!ort) return null;
    const da = Dom.eins(".myr-name", ort);
    if (da) return da;
    const huelle = Dom.bau("span", { class: "myr-name", "data-myr-huelle": true });
    if (!einzeln) { huelle.append(...ort.childNodes); ort.append(huelle); return huelle; }
    let n = [...ort.childNodes].find((x) => x.nodeType === 3 && /^\s*Formicarium\s+\S/.test(x.nodeValue));
    if (!n) return null;
    n = n.splitText(/^\s*Formicarium\s+/.exec(n.nodeValue)[0].length);
    n.replaceWith(huelle);
    huelle.append(n);
    return huelle;
  };
  const markieren = () => {
    stil();
    const alle = Zustand.lies("markierung");
    for (const k of kolonien()) {
      const huelle = k.id && namensHuelle(k);
      if (!huelle) { melde("Markierung einer Kolonie", "Name oder Nummer nicht lesbar"); continue; }
      const { id } = k, marke = markeVon(alle, id);
      let knopf = Dom.eins(".myr-stern", huelle.closest("td,h3"));
      if (!knopf) {
        // Das Zeichen kommt aus dem Stil: So bleibt der Text der Überschrift, wie er ist
        knopf = Dom.bau("button", { type: "button", class: "myr-stern", onclick() {
          try { Zustand.setze("markierung", id, DANACH[markeVon(Zustand.lies("markierung"), id)] || null); markieren(); } catch (err) { Meldung.fehler("Markierung einer Kolonie", err); }
        } });
        (huelle.closest("b") || huelle).after(knopf);
      }
      for (const el of [huelle, knopf]) { if (marke) el.dataset.myrMarke = marke; else delete el.dataset.myrMarke; }
      knopf.title = "Markierung wechseln (jetzt: " + MARKE[marke] + ")";
      knopf.setAttribute("aria-label", knopf.title);
    }
  };
  Register.funktion({
    schluessel: "kolonie_marke",
    titel: "Kolonien markieren", kurz: "Stern, Ausrufezeichen oder Haken neben dem Namen",
    mehr: "Neben dem Artnamen jeder Kolonie erscheint ein kleines Zeichen, in der Übersicht und in der Einzelansicht. Ein Klick wechselt reihum: leer, Stern (Name gelb hinterlegt), Ausrufezeichen (rot), Haken (grau). "
      + "Die Markierungen gelten je Server, stehen in der Sicherung und lassen sich mit anderen Geräten abgleichen. Beim Vergessen einer Kolonie verschwindet ihre Markierung, beim Zusammenführen geht sie auf die neue Nummer über.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["uebersicht", "kolonie"], alt: "eba_enable_formi_mark",
    erneut: markieren
  });

  // ---- Tastatur -------------------------------------------------------------------
  // Das Spiel zeigt zwei Formulare: Süßes (bei Körnersammlern Körner) und Proteine (bei Pilzzüchtern Blätter). Hat man von einem nichts
  // im Lager, fehlt es vermutlich; darum entscheidet die Sorte, nicht der Platz.
  const ERSTES = ["Zuckerhaltig", "Körner"];
  const fuettere = (erstes) => {
    const k = kolonien()[0], wo = "Füttern mit der Taste";
    if (!k || !k.futterEl) return;
    const formulare = Dom.alle("form", k.futterEl).filter((f) => Dom.eins("input[name='action'][value='addfood']", f));
    const mitArt = formulare.map((form) => ({ form, sorte: Dom.alle("select[name='foodid'] option", form).map((o) => Futter.finde(Dom.text(o).replace(/\s*\(.*$/, ""))).find(Boolean) }));
    const treffer = mitArt.find((f) => f.sorte && ERSTES.includes(f.sorte.art) === erstes);
    if (!treffer) { if (mitArt.some((f) => !f.sorte)) melde(wo, "Futtersorte nicht bekannt"); return; }
    const knopf = Dom.eins("input[type='submit'], button", treffer.form);
    // Klicken statt absenden: Nur dann merken das Spiel und die Aufzeichnung der Fütterungen etwas davon
    if (knopf) knopf.click(); else melde(wo, "Knopf zum Füttern nicht gefunden");
  };
  // Bei der ersten und der letzten Kolonie fehlt einer der beiden Links
  const blaettere = (muster) => { const a = Dom.mitText("a", muster)[0]; if (a) a.click(); };
  const vor = () => blaettere(/^nächstes Formicarium/), zurueck = () => blaettere(/^voriges Formicarium/);
  const TASTEN = new Map([["n", vor], ["e", vor], ["v", zurueck], ["q", zurueck], ["z", () => fuettere(true)], ["p", () => fuettere(false)]]);
  Register.funktion({
    schluessel: "kolonie_tasten",
    titel: "Tastatur", kurz: "v / n blättert zwischen Formicarien, z / p füttert",
    mehr: "In der Einzelansicht: v oder q zum vorigen, n oder e zum nächsten Formicarium. z füttert Zucker (oder Körner), p Proteine (oder Blätter), so wie es im Formular gerade eingestellt ist. In Eingabefeldern und Auswahllisten wirken die Tasten nicht.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["kolonie"], alt: "eba_enable_key_navi",
    start() {
      document.addEventListener("keydown", (ev) => {
        const tut = TASTEN.get(ev.key), ziel = ev.target;
        // Gehaltene Tasten zählen nur einmal, sonst würde mehrfach gefüttert
        if (!tut || ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
        if (ziel && ziel.closest && ziel.closest("input:not([type=submit]):not([type=button]):not([type=checkbox]),textarea,select,[contenteditable]")) return;
        try { tut(); } catch (err) { Meldung.fehler("Tastatur in der Einzelansicht", err); }
      });
    }
  });

  // ---- Formulare nach oben ----------------------------------------------------------
  Register.funktion({
    schluessel: "fuettern_oben",
    titel: "Füttern", kurz: "über die Futtertabelle",
    mehr: "Schiebt in der Einzelansicht einer Kolonie das Formular zum Füttern über die Tabelle mit dem vorhandenen Futter.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: ["kolonie"], alt: "eba_enable_formi_move_form",
    erneut() {
      const k = kolonien()[0];
      if (!k || !lesbar(k, "Futter einer Kolonie", "futter") || !k.futter.length) return;
      const tabelle = k.futter[0].el.closest("table");
      for (let n = tabelle.nextElementSibling; n; n = n.nextElementSibling) if (n.matches("form")) { tabelle.parentElement.append(tabelle); return; }
    }
  });

  Register.funktion({
    schluessel: "formi_oben",
    titel: "Formicarium einrichten", kurz: "",
    mehr: "Schiebt den Kasten „neues Formicarium einrichten“ in der Übersicht nach ganz oben. Er erscheint nur, wenn noch Platz frei ist.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: ["uebersicht"], alt: "eba_enable_form_move_form",
    erneut() {
      const kaesten = Dom.alle("div[id='shopitem']"), neu = kaesten.find((k) => Dom.text(k) === "neues Formicarium einrichten");
      if (!neu || neu === kaesten[0]) return;
      stil();
      const huelle = Dom.bau("div", { class: "myr-oben", "data-myr-huelle": true });
      kaesten[0].before(huelle);
      huelle.append(neu);
    }
  });
})();
