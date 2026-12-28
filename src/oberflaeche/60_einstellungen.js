// Einstellungsseite. Reiter, Gruppen, Zeilen, Marken, Felder, Erklärungen und Suche entstehen aus dem Register;
// eine neue Funktion braucht hier keine Zeile. Fest sind nur Reihenfolge und Titel der Reiter und Gruppen.
const Einstellungen = (() => {
  const REITER = [
    ["ameisenzimmer", "Ameisenzimmer", ["Formicarien", "Lager", "Futtertierzucht"]],
    ["markt", "Markt", ["Ameisenshop", "Kleinanzeigen", "Selbst verkaufen"]],
    ["aktionen", "Aktionen", ["Ameisen und Futter suchen", "Jobs und Forschung", "Wenn die Aktion fertig ist"]],
    ["spieler", "Spieler", ["Nachrichten", "Profile und Statistik"]],
    ["daten", "Daten", ["Je Tick aufzeichnen", "Bei Gelegenheit aufzeichnen", "Ansehen", "Zwischen Geräten abgleichen"]],
    ["oberflaeche", "Oberfläche", ["Aussehen", "Formulare nach oben schieben", "Myrmidon-Block im Menü", "Spielhilfe"]]
  ];
  const GRUNDAUSSTATTUNG = ["max_punkte", "auswachsen", "hunger_genau", "job_info", "rec_kolonien", "rec_konto", "verlauf"];
  // Reihe → Option, die sie aufzeichnet. Die fünf Lagerreihen stehen in einer Zeile.
  const REIHEN = [["kolonie", "rec_kolonien"], ["detail", "rec_futter"], ["konto", "rec_konto"], ["lager", "rec_lager"],
    ["preise", "rec_preise"], ["zucht", "rec_zucht"], ["fuetterung", "rec_fuetterung"], ["funde", "rec_suche"]];
  const LIESMICH = "https://github.com/iFuzzle/OpenEBA#readme";
  const SERVER = { n: "Normalserver", s: "Speedserver" };

  const CSS = `
.myr-suchleiste{margin:0;flex:1;justify-content:flex-end}
.myr-suche{width:215px}
.myr-suchleiste small:empty{display:none}
.myr-option{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:2px 10px;padding:8px 9px;background:var(--m-flaeche);border:1px solid var(--m-linie);border-radius:5px;margin-bottom:5px;align-items:start}
.myr-option.myr-unter{margin-left:26px;background:var(--m-flaeche2)}
.myr-option.myr-unter2{margin-left:52px;background:var(--m-flaeche2)}
.myr-option.myr-ziel{border-color:var(--m-merk)}
.myr-option-titel{display:flex}
.myr-option-titel label{cursor:pointer;font-weight:bold}
.myr-option.myr-ruht label{color:var(--m-leise)}
.myr-seite .myr-option p{margin:1px 0 0;color:var(--m-leise);font-size:12px}
.myr-marken{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;max-width:230px}
.myr-marken:empty{display:none}
.myr-option-feld{grid-column:2/-1}
.myr-seite mark{background:var(--m-merk);color:#222}
@media (max-width: 959px){
 .myr-suchleiste{flex-wrap:nowrap}
 .myr-seite .myr-suche{order:-1;flex:1}
 .myr-option{grid-template-columns:44px minmax(0,1fr)}
 .myr-marken{grid-column:2;justify-content:flex-start;max-width:none}
 .myr-option.myr-unter,.myr-option.myr-unter2{margin-left:14px}
}`;

  // ---- Register auswerten ----

  const alle = () => Register.alle().filter((f) => f.reiter);
  const finde = (schluessel) => alle().find((f) => f.schluessel === schluessel);
  const nameVon = (schluessel) => (finde(schluessel) || { titel: schluessel }).titel;

  // Alles, was mit eingeschaltet (braucht) oder mit ausgeschaltet (wird gebraucht von) werden muss, ohne die Funktion selbst
  const kette = (schluessel, nachbarn, gesehen = new Set([schluessel])) => {
    for (const n of nachbarn(schluessel)) if (!gesehen.has(n)) { gesehen.add(n); kette(n, nachbarn, gesehen); }
    return [...gesehen].slice(1);
  };
  const gebraucht = (s) => (finde(s) || {}).braucht || [];
  const abhaengige = (s) => alle().filter((f) => (f.braucht || []).includes(s)).map((f) => f.schluessel);

  const schalte = (schluessel, an) => {
    const mit = kette(schluessel, an ? gebraucht : abhaengige).filter((s) => Option.an(s) !== an);
    Option.setze(schluessel, an);
    mit.forEach((s) => Option.setze(s, an));
    return mit;
  };

  // Unteroptionen direkt hinter ihre Hauptoption: [Funktion, Tiefe]
  const geordnet = (liste, unter, tiefe = 0) => liste
    .filter((f) => (tiefe ? f.unter === unter : !f.unter || !liste.some((x) => x.schluessel === f.unter)))
    .flatMap((f) => [[f, tiefe], ...geordnet(liste, f.schluessel, tiefe + 1)]);

  const reiterListe = () => {
    const fest = REITER.map((r) => r[0]);
    const weitere = [...new Set(alle().map((f) => f.reiter))].filter((r) => !fest.includes(r)).map((r) => [r, r, []]);
    return [...REITER, ...weitere];
  };
  const gruppen = (reiter) => {
    const liste = alle().filter((f) => f.reiter === reiter[0]);
    return [...new Set([...reiter[2], ...liste.map((f) => f.gruppe)])].map((g) => [g, liste.filter((f) => f.gruppe === g)]).filter((g) => g[1].length);
  };
  const reiterLinks = () => [["start", "Start"], ...reiterListe().map(([id, titel]) => {
    const liste = alle().filter((f) => f.reiter === id);
    return [id, titel, liste.length ? liste.filter((f) => Option.an(f.schluessel)).length + "/" + liste.length : ""];
  })];

  // ---- Zeilen ----

  let zeilen = new Map(), suche = null, treffer = null;

  const zeilenZu = (f) => {
    const id = "myr-opt-" + f.schluessel;
    const schalter = Ui.schalterKnopf(Option.an(f.schluessel), (an) => {
      const mit = schalte(f.schluessel, an);
      if (mit.length) Meldung.hinweis((an ? "Mit eingeschaltet: " : "Mit ausgeschaltet: ") + mit.map((s) => "„" + nameVon(s) + "“").join(", "));
      gleicheAn();
    });
    schalter.id = id;
    const titel = Dom.bau("div", { class: "myr-option-titel" }, Dom.bau("label", { for: id }, ...markiert(f.titel)));
    if (f.mehr) titel.append(Ui.frage(f.mehr));
    const text = Dom.bau("div", {}, titel);
    if (f.kurz) text.append(Dom.bau("p", {}, ...markiert(f.kurz)));
    const wort = suchwort();
    if (wort && f.mehr && !(f.titel + " " + (f.kurz || "")).toLowerCase().includes(wort) && f.mehr.toLowerCase().includes(wort)) {
      const i = Math.max(0, f.mehr.toLowerCase().indexOf(wort) - 40);
      text.append(Dom.bau("p", {}, "Erklärung: " + (i ? "…" : ""), ...markiert(f.mehr.slice(i, i + 110)), f.mehr.length > i + 110 ? "…" : ""));
    }
    const verweise = [...(f.hinweis || []), ...(f.braucht || []).filter((s) => s !== f.unter)].map((s) => {
      const z = finde(s);
      return z ? Ui.marke("braucht", "braucht „" + z.titel + "“", Rahmen.adresse("einstellungen", z.reiter, s)) : null;
    }).filter(Boolean);
    const marken = Dom.bau("div", { class: "myr-marken" }, ...(f.marken || []).map(([art, t]) => Ui.marke(art, t)), ...verweise);
    const zeile = Dom.bau("div", { class: "myr-option" }, schalter, text, marken);
    zeilen.set(f.schluessel, { f, zeile, schalter, feld: null });
    return zeile;
  };

  const baueFeld = (f) => {
    if (typeof f.feld === "function") return f.feld();
    return Ui.feld({ titel: f.feld, art: "zeilen", wert: Option.feld(f.schluessel), beim: (w) => Option.setzeFeld(f.schluessel, w) });
  };
  // Zeilen an den gespeicherten Stand angleichen, ohne sie neu zu bauen: Fokus und Rollstand bleiben
  const gleicheAn = () => {
    for (const z of zeilen.values()) {
      const an = Option.an(z.f.schluessel);
      z.schalter.checked = an;
      z.zeile.classList.toggle("myr-ruht", !an && gebraucht(z.f.schluessel).some((s) => !Option.an(s)));
      if (an && z.f.feld && !z.feld) {
        z.feld = Dom.bau("div", { class: "myr-option-feld" }, baueFeld(z.f));
        z.zeile.append(z.feld);
      }
      if (z.feld) z.feld.hidden = !an;
    }
    Rahmen.reiter();
  };

  // Nach einem Import stünden in offenen Feldern noch die alten Listen
  const felderNeu = () => {
    for (const z of zeilen.values()) if (z.feld) { Dom.weg(z.feld); z.feld = null; }
    gleicheAn();
  };

  // ---- Suche ----

  const suchwort = () => (suche ? suche.value.trim().toLowerCase() : "");
  const markiert = (text) => {
    const wort = suchwort(), i = wort ? text.toLowerCase().indexOf(wort) : -1;
    return i < 0 ? [text] : [text.slice(0, i), Dom.bau("mark", {}, text.slice(i, i + wort.length)), text.slice(i + wort.length)];
  };
  const zeigeSuche = (ziel) => {
    const wort = suchwort();
    let n = 0;
    for (const r of reiterListe()) for (const [g, liste] of gruppen(r)) {
      const passend = liste.filter((f) => [f.titel, f.kurz, f.mehr, g, typeof f.feld === "string" ? f.feld : "", ...(f.marken || []).map((m) => m[1])].join(" ").toLowerCase().includes(wort));
      if (!passend.length) continue;
      n += passend.length;
      ziel.append(Dom.bau("h3", { class: "myr-h" }, Dom.bau("a", { href: Rahmen.adresse("einstellungen", r[0]) }, r[1]), " › " + g), ...passend.map(zeilenZu));
    }
    if (!n) ziel.append(Dom.bau("p", {}, "Keine Option gefunden. Gesucht wird in Titeln, Kurztexten und Erklärungen."));
    treffer.textContent = n + " Treffer";
  };

  const kopf = () => {
    suche = Dom.bau("input", { type: "search", class: "myr-eingabe myr-suche", placeholder: "Option suchen …", "aria-label": "Option suchen", autocomplete: "off" });
    suche.addEventListener("input", () => Rahmen.neu());
    treffer = Dom.bau("small", { class: "myr-leise", role: "status" });
    return Dom.bau("div", { class: "myr-leiste myr-suchleiste" }, treffer, suche);
  };

  // ---- Reiter „Start“ ----

  const tagHeute = () => { const b = Zeit.berlin(Zeit.jetzt()), zwei = (n) => String(n).padStart(2, "0"); return b.j + "-" + zwei(b.m) + "-" + zwei(b.t); };
  const kilobyte = (zeichen) => (zeichen ? Format.ganz(Math.max(1, Math.round(zeichen / 1024))) + " kB" : "–");

  const uebersicht = () => {
    const tick = Zeit.tick();
    const umfang = Reihen.umfang();
    const zeilenDaten = REIHEN.flatMap(([reihe, schluessel]) => {
      const f = finde(schluessel);
      const teile = umfang.filter((u) => u.reihe === reihe || u.reihe.startsWith(reihe + "."));
      const messungen = Format.summe(teile, (u) => u.messungen), zeichen = Format.summe(teile, (u) => u.zeichen);
      const an = !!f && Option.an(schluessel);
      if (!f && !messungen) return [];
      const letzter = Math.max(0, ...teile.map((u) => u.letzter || 0));
      const jeTick = ["kolonie", "detail", "konto", "preise"].includes(reihe);
      return [[f ? f.titel : reihe,
        { zeige: an ? (letzter ? Zeit.kurz(letzter * 60000) : "noch nichts") : "aus" + (letzter ? " (" + Zeit.kurz(letzter * 60000) + ")" : ""),
          klasse: !an ? "myr-leise" : letzter && jeTick ? (letzter >= tick.nr - tick.minuten ? "myr-gut" : "myr-warn") : "" },
        messungen ? Format.ganz(messungen) : "–", kilobyte(zeichen)]];
    });
    const summe = Format.summe(umfang, (u) => u.zeichen);
    return [Ui.tabelle({ spalten: ["Reihe", "Letzter Stand", { titel: "Messungen", zahl: true }, { titel: "Größe", zahl: true }], zeilen: zeilenDaten }),
      Dom.bau("p", { class: "myr-leise" }, "Zusammen " + kilobyte(summe) + " auf dem " + SERVER[Seite.server] + ".")];
  };

  const zustaende = () => {
    const liste = Dom.bau("div", {});
    for (const f of alle().filter((x) => x.zustand && Option.an(x.schluessel))) {
      const wert = Dom.bau("span", {}, "…");
      liste.append(Dom.bau("p", {}, f.titel + ": ", wert));
      const zeige = ({ text, art }) => { wert.textContent = text; wert.className = art ? "myr-" + art : ""; };
      new Promise((ok) => ok(f.zustand())).then(zeige).catch((err) => { zeige({ text: "nicht lesbar", art: "warn" }); Meldung.fehler("Zustand von „" + f.titel + "“", err); });
    }
    const fehler = Meldung.liste();
    if (!fehler.length) liste.append(Dom.bau("p", {}, "Fehler in dieser Sitzung: ", Dom.bau("span", { class: "myr-gut" }, "keine")));
    else {
      liste.append(Dom.bau("p", {}, "Fehler in dieser Sitzung:"), Ui.tabelle({ spalten: ["Zeit", "Was", { titel: "Anzahl", zahl: true }],
        zeilen: fehler.map((x) => [Zeit.kurz(x.zeit), x.wo, x.anzahl]) }));
    }
    return liste;
  };

  const grundausstattung = (platz) => {
    const neu = GRUNDAUSSTATTUNG.filter((s) => finde(s) && !Option.an(s));
    const mit = [...new Set(neu.flatMap((s) => kette(s, gebraucht)))].filter((s) => !neu.includes(s) && !Option.an(s));
    if (!neu.length) { platz.replaceChildren(Ui.hinweis("Die Grundausstattung ist schon eingeschaltet.", "gut")); return; }
    const punkte = [...neu, ...mit].map((s) => {
      const f = finde(s);
      return Dom.bau("li", {}, Dom.bau("b", {}, f.titel), f.kurz ? " – " + f.kurz + " " : " ", ...(f.marken || []).map(([art, t]) => Ui.marke(art, t)));
    });
    platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, Dom.bau("p", {}, "Das wird eingeschaltet. Alles andere bleibt, wie es ist:"), Dom.bau("ul", {}, ...punkte)),
      ja: neu.length + mit.length === 1 ? "Einschalten" : "Diese " + (neu.length + mit.length) + " einschalten",
      beim: () => { neu.forEach((s) => schalte(s, true)); Rahmen.neu(); }
    }));
  };

  const zeigeStart = (ziel) => {
    const f = alle(), an = f.filter((x) => Option.an(x.schluessel)).length, platz = Dom.bau("div", {});
    ziel.append(
      Ui.hinweis(Dom.bau("div", {}, Dom.bau("p", {}, Dom.bau("b", {}, an + " von " + f.length + " Optionen sind an."),
        " Ab Werk ist alles aus. Änderungen gelten ab dem nächsten Seitenaufruf."),
      Dom.bau("p", {}, "Neu hier? Die Grundausstattung schaltet die nützlichsten Funktionen ein und zeigt vorher, welche."),
      Ui.knopf("Grundausstattung …", () => grundausstattung(platz), { art: an ? "" : "haupt" }))),
      platz,
      Dom.bau("h3", { class: "myr-h" }, "Aufzeichnung auf einen Blick"), ...uebersicht(),
      Dom.bau("h3", { class: "myr-h" }, "Zustand"), zustaende(),
      Dom.bau("p", { class: "myr-leise" }, "Myrmidon " + Manager.version + " · " + SERVER[Seite.server]));
  };

  // ---- Reiter „Daten“: Sichern, Umziehen, Löschen ----

  const ueberschrift = (text) => Dom.bau("h3", { class: "myr-h" }, text);
  const absatz = (...inhalt) => Dom.bau("p", {}, ...inhalt);

  const sichern = () => {
    const platz = Dom.bau("div", {}), nurHier = { an: false };
    const text = () => Sicherung.export(nurHier.an ? { server: Seite.server } : {});
    const melde = (inhalt, art) => platz.replaceChildren(Ui.hinweis(inhalt, art));
    const speichern = () => {
      const a = Dom.bau("a", { href: URL.createObjectURL(new Blob([text()], { type: "text/plain" })), download: "myrmidon_" + tagHeute() + ".txt" });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      melde("Die Datei liegt im Download-Ordner deines Browsers.", "gut");
    };
    // Über http:// gibt es keine Zwischenablage
    const kopieren = () => (navigator.clipboard ? navigator.clipboard.writeText(text()) : Promise.reject()).then(() => melde("Kopiert. Jetzt in eine Textdatei oder eine Notiz einfügen.", "gut"),
      () => melde("Der Browser erlaubt das Kopieren nicht. Bitte als Datei speichern.", "warn"));

    // Erst zeigen, was in der Datei steckt; eingelesen wird nur nach Bestätigung
    const pruefe = (inhalt) => {
      let v;
      try { v = Sicherung.vorschau(inhalt); } catch (err) { melde(err.message, "schlecht"); return; }
      platz.replaceChildren(Ui.nachfrage({
        inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Das steht in der Datei:")), Dom.bau("ul", {}, ...v.zeilen.map((z) => Dom.bau("li", {}, z))),
          absatz("Messungen kommen zu den vorhandenen dazu, nichts geht verloren. Einstellungen und Eingabefelder werden ersetzt.")),
        ja: "Importieren",
        beim: () => { try { melde(Sicherung.import(inhalt), "gut"); felderNeu(); } catch (err) { melde(err.message, "schlecht"); } }
      }));
    };
    const datei = Dom.bau("input", { type: "file", accept: ".txt,.json,text/plain", hidden: "" });
    datei.addEventListener("change", () => { if (datei.files[0]) datei.files[0].text().then(pruefe); datei.value = ""; });
    const einfuegen = Ui.feld({ titel: "Kopierten Export hier einfügen", art: "zeilen" });

    return [ueberschrift("Sichern und übertragen"),
      Ui.schalter("Nur " + SERVER[Seite.server] + " exportieren", false, (an) => { nurHier.an = an; }),
      Dom.bau("div", { class: "myr-leiste" }, Ui.knopf("Als Datei speichern", speichern), Ui.knopf("Kopieren", kopieren), Ui.knopf("Datei importieren …", () => datei.click()), datei),
      Ui.klappe("Export als Text einfügen", Dom.bau("div", {}, einfuegen, Ui.knopf("Prüfen", () => pruefe(einfuegen.querySelector("textarea").value)))),
      absatz("Daten aus dem alten openEBA: Der Weg steht in der ", Dom.bau("a", { href: LIESMICH, target: "_blank", rel: "noopener" }, "README"), "."),
      platz];
  };

  // Das Spiel vergibt beim Wiederaufstellen immer eine größere Nummer, und unter ihr kommen die nächsten Messungen an.
  // Darum bleibt immer die größere, egal in welcher Reihenfolge gewählt wird. Das entscheidet Kolonien.pruefe.
  const umziehen = () => {
    const liste = Reihen.kolonien(), platz = Dom.bau("div", {});
    const wahl = [["", "bitte wählen"], ...liste.map((k) => [String(k.id), (k.art || "unbekannte Art") + " · " + k.id])];
    const eine = Ui.feld({ titel: "Eine Nummer", art: "wahl", wahl }), andere = Ui.feld({ titel: "Andere Nummer", art: "wahl", wahl });
    const wert = (f) => f.querySelector("select").value;
    const pruefe = () => {
      if (!wert(eine) || !wert(andere)) { platz.replaceChildren(Ui.hinweis("Bitte beide Nummern wählen.", "warn")); return; }
      const p = Kolonien.pruefe(wert(eine), wert(andere));
      if (p.fehler.length) { platz.replaceChildren(Ui.hinweis(p.fehler.join(" "), "schlecht")); return; }
      platz.replaceChildren(Ui.nachfrage({
        inhalt: Dom.bau("div", {}, absatz(p.neu + " bleibt und bekommt den Verlauf von " + p.alt + " dazu. Danach gibt es " + p.alt + " nicht mehr. Das lässt sich nicht rückgängig machen."),
          ...p.hinweise.map((h) => absatz(h))),
        ja: p.hinweise.length ? "Trotzdem zusammenführen" : "Zusammenführen", art: "ernst",
        beim: () => { Kolonien.umziehen(p.alt, p.neu); Rahmen.neu(); Meldung.hinweis("Verlauf zusammengeführt."); }
      }));
    };
    return [ueberschrift("Kolonie umziehen"),
      absatz("Nach dem Einlagern und Wiederaufstellen hat eine Kolonie eine neue, größere Nummer. Wähle beide Nummern: Die größere bleibt, der Verlauf der kleineren kommt dazu."),
      Dom.bau("div", { class: "myr-leiste" }, eine, andere, Ui.knopf("Zusammenführen …", pruefe)), platz];
  };

  const loeschen = () => {
    const platz = Dom.bau("div", {});
    const frage = (server, text) => platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, absatz(text), absatz("Das lässt sich nicht rückgängig machen, außer mit einem Export von vorher."),
        ...(Option.an("abgleich") ? [absatz("Der Abgleich ist eingeschaltet: Was im gemeinsamen Ordner liegt, kommt beim nächsten Lauf zurück.")] : [])),
      ja: "Endgültig löschen", art: "ernst", beim: () => { Sicherung.loesche(server); location.reload(); }
    }));
    const hier = SERVER[Seite.server];
    return [ueberschrift("Löschen"),
      Dom.bau("div", { class: "myr-leiste" },
        Ui.knopf("Nur " + hier + " …", () => frage(Seite.server, "Gelöscht werden alle Aufzeichnungen vom " + hier + " auf diesem Gerät. Der andere Server, Einstellungen, Sammlung, Markierungen und andere Listen bleiben."), { art: "ernst" }),
        Ui.knopf("Alles …", () => frage(null, "Gelöscht werden die Aufzeichnungen beider Server und alle Einstellungen, Listen und Notizen auf diesem Gerät."), { art: "ernst" })),
      platz];
  };

  const zeigeDaten = (ziel) => ziel.append(...sichern(), ...umziehen(), ...loeschen());

  // ---- Seite ----

  const zeige = (ziel, { reiter, teile, frisch }) => {
    if (frisch && suche) suche.value = "";
    zeilen = new Map();
    treffer.textContent = "";
    if (suchwort()) zeigeSuche(ziel);
    else if (reiter === "start") zeigeStart(ziel);
    else {
      for (const [g, liste] of gruppen(reiterListe().find((r) => r[0] === reiter))) {
        ziel.append(Dom.bau("h3", { class: "myr-h" }, g), ...geordnet(liste).map(([f, tiefe]) => {
          const z = zeilenZu(f);
          if (tiefe) z.classList.add(tiefe > 1 ? "myr-unter2" : "myr-unter");
          return z;
        }));
      }
      if (reiter === "daten") zeigeDaten(ziel);
    }
    gleicheAn();
    // Verweis auf eine einzelne Option: …:einstellungen:daten:rec_futter
    const gemeint = frisch && zeilen.get(teile[1]);
    if (gemeint) {
      gemeint.zeile.classList.add("myr-ziel");
      requestAnimationFrame(() => { gemeint.zeile.scrollIntoView({ block: "center" }); gemeint.schalter.focus({ preventScroll: true }); });
    }
  };

  const start = () => {
    Dom.stil("myr-einstellungen", CSS);
    Rahmen.anmelden({ name: "einstellungen", titel: "Einstellungen", rang: 10, reiter: reiterLinks, kopf, zeige });
  };
  return { start };
})();
