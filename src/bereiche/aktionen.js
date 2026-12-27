// Draußen suchen, Jobs, Forschung und das Ende der laufenden Aktion.
(() => {
  const stil = () => {
    Stil.laden();
    Dom.stil("myr-aktionen", `
.myr-arten{font-size:.85em;margin:0 0 .6em}
.myr-arten>div{margin-left:1.2em}
.myr-gesucht{font-weight:bold;background:#1f3d1f;color:#ffe680;padding:0 3px;border-radius:3px}
.myr-altefunde{margin:8px 0;text-align:left}
.myr-altefunde>p{margin:6px 0}
.myr-altefunde .myr-leiste{justify-content:center}
#main .myr-altefunde button{appearance:none;width:auto;min-height:0;margin:0;padding:4px 0;border:0;background:none;box-shadow:none;color:var(--m-link);font:inherit;text-decoration:underline;cursor:pointer}
#main .myr-altefunde button:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
.myr-artenwahl{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,14em),1fr));gap:2px 10px}
.myr-artenwahl label{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
@media (max-width:959px){#main .myr-altefunde button{min-height:40px;padding:8px 4px}.myr-artenwahl label{min-height:40px}}
`);
  };
  const VERSTECKT = "versteckte Art. Diese Art wird im Lexikon erst angezeigt, nachdem man sie gefunden hat.";
  const stern = () => Ui.tip(Dom.bau("span", {}, "*"), VERSTECKT);
  const SUCHEN = { reiter: "aktionen", gruppe: "Ameisen und Futter suchen" }, JOBS = { reiter: "aktionen", gruppe: "Jobs und Forschung" }, ENDE = { reiter: "aktionen", gruppe: "Wenn die Aktion fertig ist" };

  // Letzter Text direkt im Formular, der so beginnt. Die Beschreibung darüber darf dieselben Wörter enthalten.
  const textIn = (form, muster) => [...form.childNodes].filter((n) => n.nodeType === 3 && muster.test(n.nodeValue)).pop() || null;

  // ==================== Findbare Arten je Suchort ====================
  Register.funktion({
    schluessel: "suche_arten", ...SUCHEN,
    titel: "Findbare Arten je Suchort", kurz: "Community-Daten",
    mehr: "Zeigt unter „Ameisen suchen“ bei jedem Suchort zwischen Beschreibung und Dauer, welche Arten man dort finden kann, getrennt nach Arten, die es auch im Shop gibt, und den übrigen. "
      + "Die Zuordnung stammt aus der Community-Spielhilfe, ist nicht vom Spielbetreiber und kann unvollständig sein.",
    seiten: ["suche-ameisen"], alt: "eba_enable_search_species",
    erneut() {
      const suche = LeseSuche(document);
      if (!suche) { Meldung.fehler("Suchorte nicht lesbar", new Error("keine Suchseite")); return; }
      stil();
      for (const ort of suche.orte.filter((o) => o.art === "ameisen" && !Dom.eins(".myr-arten", o.form))) {
        const fundort = Suchorte.finde(ort.name), arten = fundort ? Suchorte.arten(fundort) : [];
        // Bei der laufenden Suche steht statt der Auswahl der Countdown
        const vor = textIn(ort.form, /^\s*Dauer/) || Dom.eins("[id='taskc'],[id='myr-taskc']", ort.form);
        if (!arten.length || !vor) { Meldung.fehler("Findbare Arten bei einem Suchort", new Error((arten.length ? "Dauer nicht gefunden: " : "Suchort unbekannt: ") + ort.name)); continue; }
        const zeile = (titel, liste) => (liste.length ? Dom.bau("div", {}, Dom.bau("b", {}, titel), " ",
          liste.map((a, i) => [i ? ", " : "", a.name, a.versteckt ? stern() : ""])) : null);
        vor.before(Dom.bau("div", { class: "myr-arten", title: "Quelle: Community-Spielhilfe, nicht vom Spielbetreiber" }, Dom.bau("b", {}, "Findbare Arten:"),
          zeile("auch im Shop:", arten.filter((a) => a.verkauf)), zeile("nicht im Shop:", arten.filter((a) => !a.verkauf))));
      }
    }
  });

  // ==================== Gesuchte Arten ====================
  // Ganze Namen, der längste zuerst
  const gesuchtMuster = () => {
    const namen = Object.keys(Zustand.lies("gesucht")).sort((a, b) => b.length - a.length);
    return namen.length ? new RegExp("(?<![\\p{L}\\p{N}_])(?:" + namen.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\p{L}\\p{N}_])", "gu") : null;
  };
  const hebeHervor = (el, muster) => {
    const lauf = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), texte = [];
    while (lauf.nextNode()) if (!lauf.currentNode.parentElement.closest(".myr-gesucht")) texte.push(lauf.currentNode);
    for (const t of texte) {
      const treffer = [...t.nodeValue.matchAll(muster)];
      // Von hinten, dann stimmen die Stellen davor weiter
      for (const m of treffer.reverse()) {
        const name = t.splitText(m.index);
        name.splitText(m[0].length);
        const huelle = Dom.bau("span", { class: "myr-gesucht", "data-myr-huelle": true });
        name.replaceWith(huelle);
        huelle.append(name);
      }
    }
  };
  const gesuchtFeld = () => {
    stil();
    const gewaehlt = new Set(Object.keys(Zustand.lies("gesucht"))), alle = Arten.alle();
    const zahl = Dom.bau("span", {}), zaehle = () => { zahl.textContent = " (" + gewaehlt.size + " gewählt)"; };
    const kasten = (name, versteckt) => {
      const e = Dom.bau("input", { type: "checkbox" });
      e.checked = gewaehlt.has(name);
      e.addEventListener("change", () => {
        if (e.checked) gewaehlt.add(name); else gewaehlt.delete(name);
        Zustand.setze("gesucht", name, e.checked ? "ja" : null);
        zaehle();
      });
      return Dom.bau("span", {}, Dom.bau("label", {}, e, name), versteckt ? stern() : "");
    };
    const gruppe = (titel, liste) => (liste.length ? [Dom.bau("p", {}, Dom.bau("b", {}, titel + " (" + liste.length + ")")),
      Dom.bau("div", { class: "myr-artenwahl" }, liste.sort((a, b) => a.name.localeCompare(b.name, "de")).map((a) => kasten(a.name, a.versteckt)))] : []);
    zaehle();
    return Ui.klappe(Dom.bau("span", {}, "Arten auswählen", zahl), Dom.bau("div", {},
      Dom.bau("p", { class: "myr-leise" }, "Auswahl für den " + (Seite.server === "s" ? "Speedserver" : "Normalserver") + ", je Server getrennt."),
      [[1, "einheimisch"], [2, "südeuropäisch"], [3, "exotisch"]].map(([nr, titel]) => gruppe(titel, alle.filter((a) => a.gruppe === nr))),
      // Sonst ließe sich ein Name, den die Tabelle nicht kennt, nie wieder abwählen
      gruppe("ohne Kategorie", [...gewaehlt].filter((n) => !Arten.finde(n)).map((name) => ({ name })))));
  };

  // "suche-ergebnis" heißt auch die Seite der Ameisenschutzwarte (cat=4), dort gibt es keine Ergebnisse
  const ergebnisse = () => {
    if (Seite.cat !== null && Seite.cat !== 3) return null;
    const s = LeseSuche(document);
    if (s && s.ergebnisse) return s;
    Meldung.fehler("Suchergebnisse nicht lesbar", new Error("keine Ergebnistabelle erkannt"));
    return null;
  };
  const gesuchte = () => {
    const muster = gesuchtMuster();
    if (!muster) return;
    const s = ergebnisse();
    if (!s) return;
    stil();
    (s.ergebnisse.ameisen || []).forEach((e) => hebeHervor(e.el, muster));
    Dom.alle(".myr-altefunde[data-suche='ameisen'] td").forEach((td) => hebeHervor(td, muster));
  };
  Register.funktion({
    schluessel: "suche_gesucht", ...SUCHEN,
    titel: "Gesuchte Arten hervorheben", kurz: "im Suchergebnis",
    mehr: "Im Ergebnis der Ameisensuche stehen die Namen der gewählten Arten fett auf dunklem Grund. Das gilt auch für die älteren gespeicherten Ergebnisse, die Futtersuche ist nicht betroffen. "
      + "Die Auswahl gilt je Server getrennt.",
    feld: gesuchtFeld,
    seiten: ["suche-ergebnis"], rang: 60, alt: "eba_enable_search_wanted", // nach suche_alte
    erneut: gesuchte
  });

  // ==================== Ältere Suchergebnisse ====================
  const JE_SEITE = 50, ansicht = { ameisen: { offen: false, seite: 0 }, futter: { offen: false, seite: 0 } };
  // Wie in der Tabelle des Spiels: "24.12.26 10:02"
  const datum = (ms) => Zeit.text(ms).replace(/\.\d\d(\d\d) /, ".$1 ");

  // Summen nur aus Texten, die sicher lesbar sind
  const summe = (art, texte) => {
    const teile = [Format.ganz(texte.length) + (texte.length === 1 ? " Suche" : " Suchen") + " gespeichert"];
    if (art === "ameisen") {
      const n = texte.map((t) => /(\d[\d.]*)\s+Königin(?:nen)?\s+gefunden/i.exec(t)).map((m) => (m ? Format.leseZahl(m[1]) : null));
      if (!n.includes(null)) { const k = n.reduce((a, b) => a + b, 0); teile.push(Format.ganz(k) + (k === 1 ? " Königin" : " Königinnen") + " gefunden"); }
    } else {
      const je = new Map();
      for (const t of texte) {
        const m = /gefunden:\s*(.+)$/i.exec(t), posten = m ? m[1].split(",").map((x) => /^(\d[\d.]*)\s+(\S.*)$/.exec(x.trim())) : [];
        if (!posten.includes(null)) posten.forEach((p) => je.set(p[2], (je.get(p[2]) || 0) + Format.leseZahl(p[1])));
      }
      if (je.size) teile.push([...je].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([n, x]) => n + ": " + Format.ganz(x)).join(", "));
    }
    return teile.join(" · ");
  };

  const zeigeAlte = (art, liste, tabelle) => {
    const sichtbar = new Set(liste.map((e) => e.zeit + "|" + e.text));
    const alle = Reihen.lies("funde").filter((f) => f.werte.suche === art), alte = alle.filter((f) => !sichtbar.has(f.zeit + "|" + f.werte.text)).reverse();
    const stand = ansicht[art], da = Dom.eins(".myr-altefunde[data-suche='" + art + "']");
    const was = JSON.stringify([alte.length, alle.length, alte[0] || null, stand]);
    if (da && da.myrStand === was && da.previousElementSibling === tabelle) return;
    if (da) da.remove();
    if (!alte.length) return;
    const neu = () => { zeigeAlte(art, liste, tabelle); if (Option.an("suche_gesucht")) gesuchte(); };
    const knopf = (text, fn) => Dom.bau("button", { type: "button", onclick: () => { fn(); neu(); } }, text);
    const kasten = Dom.bau("div", { class: "myr-altefunde", "data-suche": art },
      knopf(stand.offen ? "Ältere Ergebnisse ausblenden" : alte.length === 1 ? "Weiteres älteres Ergebnis anzeigen" : "Weitere " + Format.ganz(alte.length) + " ältere Ergebnisse anzeigen", () => { stand.offen = !stand.offen; }));
    if (stand.offen) {
      const seiten = Math.ceil(alte.length / JE_SEITE);
      stand.seite = Math.min(stand.seite, seiten - 1);
      const zeile = (klasse, ...zellen) => Dom.bau("tr", { class: klasse }, zellen.map((z, i) => Dom.bau("td", { class: "liste", style: i ? null : "text-align:left;white-space:nowrap" }, z)));
      kasten.append(Dom.bau("p", {}, summe(art, alle.map((f) => f.werte.text))),
        Dom.bau("div", { class: "myr-rolle" }, Dom.bau("table", { class: "liste", style: "margin:0 auto" }, zeile("liste", "Datum", "Ergebnis"),
          alte.slice(stand.seite * JE_SEITE, (stand.seite + 1) * JE_SEITE).map((f, i) => zeile(i % 2 ? "color2" : "color1", datum(f.zeit), f.werte.text)))));
      if (seiten > 1) {
        kasten.append(Dom.bau("div", { class: "myr-leiste" }, stand.seite > 0 ? knopf("« neuere", () => { stand.seite--; }) : null,
          " Seite " + (stand.seite + 1) + " von " + seiten + " ", stand.seite < seiten - 1 ? knopf("ältere »", () => { stand.seite++; }) : null));
      }
    }
    kasten.myrStand = was;
    tabelle.after(kasten);
  };
  Register.funktion({
    schluessel: "suche_alte", ...SUCHEN,
    titel: "Ältere Suchergebnisse zeigen", kurz: "unter den letzten 10 des Spiels",
    mehr: "Das Spiel zeigt nur die letzten zehn Ergebnisse jeder Suche. Darunter lassen sich hier die älteren gespeicherten aufklappen, neueste oben, mit kurzen Summen. "
      + "Gespeichert wird beim Öffnen dieser Seite, die Liste wächst also nur, wenn man sie regelmäßig aufruft.",
    marken: [["daten", "speichert"]],
    seiten: ["suche-ergebnis"], alt: "eba_enable_search_history_view",
    erneut() {
      const s = ergebnisse();
      if (!s) return;
      stil();
      if (s.fehlt.length) Meldung.fehler("Suchergebnisse nicht lesbar", new Error(s.fehlt.join(", ")));
      for (const art of ["ameisen", "futter"]) {
        const liste = s.ergebnisse[art];
        if (!liste || !liste.length) continue; // noch nie gesucht
        const lesbar = liste.filter((e) => e.zeit !== null && e.text);
        if (lesbar.length < liste.length) Meldung.fehler("Zeile im Suchergebnis nicht lesbar", new Error(art));
        Reihen.schreibe("funde", lesbar.map((e) => ({ zeit: e.zeit, werte: { suche: art, text: e.text } })));
        zeigeAlte(art, lesbar, liste[0].el.closest("table"));
      }
    }
  });

  // ==================== Stundenlohn und Endzeit ====================
  const TAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  const uhrzeit = (ms) => Zeit.text(ms).slice(-5);
  const endet = (ms) => Dom.bau("span", { class: "myr-ende" }, " [Endet " + TAGE[Zeit.berlin(ms).wt] + ", " + uhrzeit(ms) + "]");
  // Wie im Spiel abgeschnitten, nicht gerundet
  const stundenlohn = (cent, ms) => Dom.bau("span", { class: "myr-lohn" }, " [Stundenlohn " + Format.euro(Math.floor(cent * 3600000 / ms + 1e-6)) + "] ");
  // Bei laufenden Jobs nennt das Spiel nur noch die Restzeit; die ganze Dauer steht in der Tabelle der Jobs
  const jobDauer = (name) => {
    const n = String(name || "").toLowerCase();
    const job = Jobs.alle().find((j) => n.includes(j.job.toLowerCase()) || j.stufen.some((s) => n.includes(s.name.toLowerCase())));
    return n && job ? job.stufen[0].stunden * 3600000 / (Seite.server === "s" ? 5 : 1) : null;
  };

  const ergaenzeAngebot = (a, ab) => {
    const dauer = textIn(a.form, /^\s*Dauer:\s*\d/), lohn = a.lohn === null ? null : textIn(a.form, /^\s*Lohn:/);
    if (!dauer || (a.lohn !== null && !lohn)) { Meldung.fehler("Endzeit bei einem Angebot", new Error("Dauer oder Lohn nicht gefunden: " + a.name)); return; }
    dauer.after(endet(ab + a.dauer));
    if (lohn && a.dauer > 0) lohn.after(stundenlohn(a.lohn, a.dauer));
  };
  const ergaenzeLaufende = (a) => {
    const uhr = Dom.eins("[id='taskc'],[id='myr-taskc']", a.form);
    if (!uhr || !a.bis) { Meldung.fehler("Endzeit der laufenden Aktion", new Error((uhr ? "Restzeit" : "Countdown") + " nicht gefunden: " + a.name)); return; }
    // Der Countdown ist ein Block. Damit die Endzeit daneben passt und der Lohn darunter bleibt: einreihen, Umbruch nach dem Skript.
    uhr.style.display = "inline";
    const ende = endet(a.bis);
    uhr.after(ende);
    let letztes = ende;
    for (let n = ende.nextElementSibling; n && n.nodeName === "SCRIPT"; n = n.nextElementSibling) letztes = n;
    letztes.after(Dom.bau("br", { class: "myr-ende" }));
    const lohn = a.lohn === null ? null : textIn(a.form, /Lohn:/), ganz = lohn && jobDauer(a.name);
    if (ganz) lohn.after(stundenlohn(a.lohn, ganz));
  };

  let takt = null;
  const suchzeiten = (orte) => {
    const jetzt = Zeit.jetzt(); // nicht ab dem Ende der laufenden Aktion: Einreihen gibt es nicht
    for (const { ms, el } of orte.flatMap((o) => o.dauern)) {
      if (ms === null) continue;
      const ende = jetzt + ms, tage = Zeit.tag(ende) - Zeit.tag(jetzt);
      const text = " → " + (["heute", "morgen", "übermorgen"][tage] || TAGE[Zeit.berlin(ende).wt].slice(0, 2)) + " " + uhrzeit(ende);
      const da = Dom.eins(".myr-ende", el);
      if (!da) el.append(Dom.bau("span", { class: "myr-ende" }, text));
      else if (da.textContent !== text) da.textContent = text;
    }
  };
  Register.funktion({
    schluessel: "job_info", ...JOBS,
    titel: "Stundenlohn und Endzeit", kurz: "bei Jobs, Forschung und Suchen",
    mehr: "Zeigt bei Jobs und Forschungen, wann sie enden würden, wenn man sie gleich nach der laufenden Aktion beginnt, und bei Jobs den Stundenlohn. Bei den Suchen steht die Endzeit in der Auswahl der Dauer. "
      + "Auch die laufende Aktion im Internet bekommt ihre Endzeit, ein laufender Job dazu den Stundenlohn, sofern seine Dauer bekannt ist.",
    seiten: ["internet", "arbeitsamt", "forschung", "suche-ameisen", "suche-futter", "suche-ergebnis"], alt: "eba_enable_process_jobs",
    erneut() {
      const suche = LeseSuche(document), orte = suche ? suche.orte : [];
      const status = LeseStatus(document), ab = (status && status.aktionBis) || Zeit.jetzt();
      const internet = Seite.ist("internet", "arbeitsamt", "forschung");
      for (const a of [...(LeseForschung(document) || LeseJobs(document) || []), ...orte]) {
        if (Dom.eins(".myr-ende", a.form)) continue;
        if (a.laeuft) { if (internet) ergaenzeLaufende(a); }
        else if (a.dauer !== null) ergaenzeAngebot(a, ab);
        else if (a.fehlt.includes("dauer")) Meldung.fehler("Endzeit bei einem Angebot", new Error("Dauer nicht lesbar: " + a.name));
      }
      suchzeiten(orte);
      if (orte.some((o) => o.dauern.length) && !takt) takt = setInterval(() => { const s = LeseSuche(document); if (s) suchzeiten(s.orte); }, 60000);
    }
  });

  // ==================== Tatsächlich erforschte Stufe ====================
  // Die Zahl des Spiels bleibt versteckt stehen. So lesen alle anderen weiter die angebotene Stufe.
  Register.funktion({
    schluessel: "forschung_stufe", ...JOBS,
    titel: "Tatsächlich erforschte Stufe", kurz: "angezeigte Stufe um 1 verringern",
    mehr: "Das Spiel nennt auf der Forschungsseite die Stufe, die man als nächste erforschen kann. Mit dieser Option steht dort die Stufe, die man schon hat.",
    seiten: ["forschung"], alt: "eba_enable_research_level",
    erneut() {
      const liste = LeseForschung(document);
      if (!liste) { Meldung.fehler("Forschung nicht lesbar", new Error("keine Forschungsseite")); return; }
      for (const a of liste) {
        if (a.titel && Dom.eins(".myr-stufe", a.titel)) continue;
        const text = a.titel && a.stufe !== null && [...a.titel.childNodes].find((n) => n.nodeType === 3 && /\(Stufe\s+\d+\)/.test(n.nodeValue));
        if (!text) { Meldung.fehler("Stufe einer Forschung nicht lesbar", new Error(String(a.name))); continue; }
        const teile = /^(.*?\(Stufe\s+)(\d+)/s.exec(text.nodeValue), zahl = text.splitText(teile[1].length);
        zahl.splitText(teile[2].length);
        const huelle = Dom.bau("span", { "data-myr-huelle": true, hidden: true });
        zahl.replaceWith(huelle);
        huelle.append(zahl);
        huelle.after(Dom.bau("span", { class: "myr-stufe" }, String(a.stufe - 1)));
      }
    }
  });

  // ==================== Ende der Aktion ====================
  // Ton. Browser geben ihn erst nach einer Berührung der Seite frei; bis dahin bleibt es still, ohne Meldung.
  const Ton = (() => {
    const MERKER = "myr:geraet:ton:" + Seite.server, RENNEN = 150;
    let geraet = null, spielt = false;
    const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const laeuft = () => !!geraet && geraet.state === "running";
    // Wartet kurz: Bei gesperrtem Ton meldet sich resume() nie
    const wecke = async () => {
      const Bauart = window.AudioContext || window.webkitAudioContext;
      if (!Bauart) return false;
      geraet = geraet || new Bauart();
      if (!laeuft()) await Promise.race([geraet.resume(), warte(400)]);
      return laeuft();
    };
    // Ein laufendes Tongerät hält manche Rechner wach
    const ruhe = () => { if (!spielt && laeuft()) geraet.suspend().catch(() => {}); };

    const EREIGNISSE = ["pointerup", "touchend", "keydown"];
    const freischalten = () => {
      const beruehrt = async () => {
        try {
          if (!(await wecke())) return;
          EREIGNISSE.forEach((e) => document.removeEventListener(e, beruehrt, true));
          ruhe();
        } catch { /* nächste Berührung */ }
      };
      EREIGNISSE.forEach((e) => document.addEventListener(e, beruehrt, true));
    };

    // Nur ein Tab piept: Jeder trägt sich ein, nach kurzem Warten zählt der Eintrag, der stehen blieb
    const meiner = async (bis) => {
      const ich = Math.random().toString(36).slice(2), lies = () => String(Manager.lies(MERKER, "")).split("|");
      if (Number(lies()[0]) === bis) return false;
      Manager.setze(MERKER, bis + "|" + ich);
      await warte(RENNEN);
      return lies()[1] === ich;
    };
    const spiele = () => new Promise((ok) => {
      const ab = geraet.currentTime + 0.02;
      [[880, 0], [1320, 0.22]].forEach(([hoehe, nach]) => {
        const ton = geraet.createOscillator(), laut = geraet.createGain(), t = ab + nach;
        ton.frequency.value = hoehe;
        // Weich ein- und ausblenden, sonst knackt es
        laut.gain.setValueAtTime(0, t);
        laut.gain.linearRampToValueAtTime(0.25, t + 0.02);
        laut.gain.setValueAtTime(0.25, t + 0.12);
        laut.gain.linearRampToValueAtTime(0, t + 0.2);
        ton.connect(laut).connect(geraet.destination);
        ton.start(t);
        ton.stop(t + 0.21);
        if (nach) ton.onended = ok;
      });
      setTimeout(ok, 900);
    });
    // Ist der Ton hier gesperrt, trägt sich dieser Tab nicht ein; ein anderer darf dann piepen
    const piepe = async (bis) => {
      try {
        if (!(await wecke()) || !(await meiner(bis))) return;
        spielt = true;
        await spiele();
      } catch (err) { console.warn("Myrmidon: Ton", err); } finally { spielt = false; }
      ruhe();
    };
    return { freischalten, piepe };
  })();

  // Einzige Stelle, die den Countdown des Spiels ersetzt. taskcounter() sucht sein Element jede Sekunde über die id; ohne sie
  // bricht die Kette ab, und mit ihr das Neuladen. Das Ziel des Neuladens steht als Text in derselben Funktion.
  // Ausnahme: Auf einer eigenen Seite hat das schon der Rahmen getan. Dort wird nur gewartet und gepiept.
  let gestartet = false;
  const aktionsende = () => {
    if (gestartet) return;
    gestartet = true;
    const bleib = Option.an("bleib_da"), ton = Option.an("ton");
    if (ton) Ton.freischalten();
    const status = LeseStatus(document), bis = status && status.aktionBis;
    if (!bis) { if (status && status.fehlt.includes("aktionBis")) Meldung.fehler("Ende der laufenden Aktion", new Error("Endzeit im Kopf nicht lesbar")); return; }
    if (!Zeit.sicher()) return; // meldet schon der Start; mit einer falschen Uhr lüde die Seite womöglich immer wieder neu

    let uhren = [], ziel = null;
    if (!document.getElementById("myr-countdown")) {
      const skripte = Dom.alle("script").map((s) => s.textContent);
      const rumpf = skripte.map((s) => /function taskcounter\b[\s\S]*/.exec(s)).find(Boolean), m = rumpf && /location\.href\s*=\s*(["'])(\/(?!\/)[^"']*)\1/.exec(rumpf[0]);
      ziel = m ? m[2] : null; // die Nachrichtenseiten lädt das Spiel nicht neu
      if (!bleib && !ziel && (!rumpf || /location/.test(rumpf[0]))) { Meldung.fehler("Ton am Ende der Aktion", new Error("Ziel des Neuladens nicht gefunden")); return; }
      // Neben dem Countdown im Kopf gibt es einen zweiten bei der laufenden Aktion selbst, auch er lädt neu
      const ids = new Set(skripte.flatMap((s) => [...s.matchAll(/\btaskcounter\(\s*["']([\w-]+)["']/g)].map((x) => x[1])));
      uhren = [...ids].map((id) => document.getElementById(id)).filter(Boolean);
      uhren.forEach((el) => { el.id = el.id === "headercountdown" ? "myr-countdown" : "myr-" + el.id; });
    }
    // Vor der Zeit steht die Beschriftung mit dem Tooltip des Spiels, sie bleibt
    const zeige = (text) => uhren.forEach((el) => {
      const n = el.lastChild;
      if (n && n.nodeType === 3) n.nodeValue = n.nodeValue.replace(/(\d+:\d{2}:\d{2}|fertig)?\s*$/, text);
      else el.append(text);
    });
    const fertig = async () => {
      if (ton) await Ton.piepe(bis);
      if (!bleib && ziel && !Rahmen.offen()) location.href = ziel;
    };
    const uhr = () => {
      const s = Math.round((bis - Zeit.jetzt()) / 1000), vorbei = s < 0;
      if (uhren.length) {
        zeige(vorbei ? "fertig" : Zeit.dauer(s * 1000));
        document.title = vorbei ? "EatenByAnts" : Zeit.dauer(s * 1000) + " EatenByAnts";
      }
      if (vorbei) fertig(); else setTimeout(uhr, 1000);
    };
    uhr();
  };
  // Zuletzt: Eigene Seiten, die beim Start aufgehen, übernehmen den Countdown vorher selbst
  Register.funktion({
    schluessel: "bleib_da", ...ENDE,
    titel: "Kein automatisches Neuladen", kurz: "",
    mehr: "Wenn ein Job, eine Forschung oder eine Suche fertig ist, lädt das Spiel die Seite neu. Mit dieser Option bleibt sie stehen, wie sie ist, und im Kopf steht „fertig“.",
    seiten: "*", rang: 90, alt: "eba_disable_reload", start: aktionsende
  });
  Register.funktion({
    schluessel: "ton", ...ENDE,
    titel: "Ton abspielen", kurz: "",
    mehr: "Zwei kurze Töne, wenn die laufende Aktion fertig ist. Dafür muss das Spiel in einem Tab offen sein, bei mehreren Tabs piept nur einer. "
      + "Browser erlauben Ton erst, wenn man die Seite einmal angeklickt, angetippt oder eine Taste gedrückt hat.",
    seiten: "*", rang: 90, alt: "eba_enable_sound_on_job_end", start: aktionsende
  });
})();
