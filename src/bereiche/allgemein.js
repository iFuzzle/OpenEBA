// Auswahllisten, Schnee, eigene Links, Notizblock und die Anzeige der Hintergrundabrufe.
(() => {
  // ==================== Auswahllisten ====================

  const MERKER = "myr:geraet:auswahl:" + Seite.server;
  const gemerkt = () => { try { const g = JSON.parse(Manager.lies(MERKER, "{}")); return g && typeof g === "object" ? g : {}; } catch { return {}; } };

  const texte = new WeakMap();  // Eintrag -> Text des Spiels, ohne angehängte Anzahl
  const textVon = (o) => (texte.has(o) ? texte.get(o) : o.text);
  const listen = () => Dom.alle("select.dropdown").filter((s) => !s.multiple && !s.closest(".myr-block,.myr-seite"));
  const platz = (s, i) => s.name + "_" + i;

  // Die Zahlen in den Einträgen ändern sich ständig („Honig (max 256g)“). Darum zählt erst der ganze Text, dann der Text ohne
  // Zahlen, dann der Name vor der Klammer. Passt nichts, bleibt die Vorauswahl des Spiels.
  const finde = (eintraege, text) => {
    for (const kern of [(t) => t, (t) => t.replace(/\d[\d.,]*/g, "#"), (t) => t.replace(/\s*\(.*$/, "")]) {
      const treffer = eintraege.find((o) => kern(textVon(o)) === kern(text));
      if (treffer) return treffer;
    }
    return null;
  };

  const vergleiche = new Intl.Collator("de").compare;
  const sortiere = (s, i) => {
    const alle = [...s.options];
    // Alles schon bekannt: Die Liste ist fertig, und was der Nutzer inzwischen gewählt hat, bleibt
    if (!alle.length || alle.every((o) => texte.has(o)) || Dom.eins("optgroup", s)) return;
    const gruppen = new Map();
    for (const o of alle) {
      const t = textVon(o);
      if (gruppen.has(t)) gruppen.get(t).push(o); else gruppen.set(t, [o]);
    }
    const gewaehlt = s.selectedOptions[0], text = gemerkt()[platz(s, i)];
    const vorgabe = gewaehlt ? gruppen.get(textVon(gewaehlt))[0] : null;
    const sortiert = [...gruppen].sort((a, b) => vergleiche(a[0], b[0])).map(([t, [erster, ...rest]]) => {
      texte.set(erster, t);
      if (rest.length) erster.textContent = t + " (" + (rest.length + 1) + "x)";
      return erster;
    });
    s.replaceChildren(...sortiert);
    const wahl = (typeof text === "string" && finde(sortiert, text)) || vorgabe;
    if (wahl) wahl.selected = true;
  };

  Register.funktion({
    schluessel: "listen_sortieren",
    titel: "Auswahllisten sortieren und zusammenfassen", kurz: "",
    mehr: "Die Auswahllisten des Spiels, zum Beispiel beim Füttern und Verkaufen, stehen nach dem Alphabet. Gleiche Einträge werden zu einer Zeile mit der Anzahl dahinter, zum Beispiel „(3x)“. Deine letzte Auswahl ist beim nächsten Mal wieder eingestellt.",
    reiter: "oberflaeche", gruppe: "Aussehen", seiten: "*", alt: "eba_sort_filter_options",
    // Nach dem Filtern nach Kategorie (60), vor allem, was sich nach der gewählten Ware richtet (63)
    rang: 60.5,
    start() {
      Dom.auf(document, "change", "select.dropdown", (ev, s) => {
        const i = listen().indexOf(s), o = s.selectedOptions[0];
        if (i >= 0 && o) Manager.setze(MERKER, JSON.stringify({ ...gemerkt(), [platz(s, i)]: textVon(o) }));
      });
      this.erneut();
    },
    erneut() { listen().forEach(sortiere); }
  });

  // ==================== Schnee ====================

  // Nur CSS: Bewegt wird allein transform/translate, das kostet kein neues Layout, und in einem verdeckten Tab steht es von selbst still.
  // Jede Flocke ist so hoch wie die Fläche, darum sind 100 % genau einmal hinunter.
  const SCHNEE = `
#header{position:relative}
.myr-schnee{position:absolute;left:22px;top:20px;width:590px;height:140px;overflow:hidden;pointer-events:none;z-index:99}
.myr-schnee i{position:absolute;top:0;height:100%;line-height:1;font-style:normal;animation:myr-faellt var(--dauer) linear var(--ab) infinite,myr-weht var(--wehen) ease-in-out var(--ab) infinite alternate}
@keyframes myr-faellt{from{transform:translateY(-22px)}to{transform:translateY(100%)}}
@keyframes myr-weht{from{translate:calc(-1*var(--weit)) 0}to{translate:var(--weit) 0}}
@media (max-width:959px){.myr-schnee{left:6px;right:6px;top:6px;width:auto;height:auto;aspect-ratio:619/174}}
@media (min-width:600px) and (max-width:959px){.myr-schnee{aspect-ratio:5/1}}
@media (prefers-reduced-motion:reduce){.myr-schnee i{animation:none;transform:translateY(var(--hoehe))}}
@media print{.myr-schnee{display:none}}
`;
  Register.funktion({
    schluessel: "schnee",
    titel: "Schnee", kurz: "",
    mehr: "Im Kopf der Seite schneit es. Wer im Betriebssystem „weniger Bewegung“ eingestellt hat, sieht ruhende Flocken.",
    reiter: "oberflaeche", gruppe: "Aussehen", seiten: "*", alt: "eba_snow",
    erneut() {
      const kopf = Dom.eins("#header");
      if (!kopf) { Meldung.fehler("Schnee", new Error("Kopf der Seite nicht gefunden")); return; }
      if (Dom.eins(".myr-schnee", kopf)) return;
      Dom.stil("myr-schnee", SCHNEE);
      const FARBEN = ["#aaaacc", "#ddddff", "#ccccdd", "#f3f3f3", "#f0ffff"], SCHRIFT = ["Arial Black", "Arial Narrow", "Times", "Comic Sans MS"];
      const zufall = (von, bis) => von + Math.random() * (bis - von), eins = (liste) => liste[Math.floor(Math.random() * liste.length)];
      kopf.append(Dom.bau("div", { class: "myr-schnee", "aria-hidden": "true" }, [...new Array(30).keys()].map(() => {
        const groesse = Math.round(zufall(10, 22));
        return Dom.bau("i", { style: `left:${zufall(0, 97).toFixed(1)}%;font-size:${groesse}px;font-family:${eins(SCHRIFT)};color:${eins(FARBEN)};--weit:${groesse}px;--hoehe:${zufall(0, 88).toFixed(0)}%;`
          + `--dauer:${zufall(4, 8).toFixed(1)}s;--wehen:${(groesse * 0.16).toFixed(1)}s;--ab:-${zufall(0, 8).toFixed(1)}s` }, "*");
      })));
    }
  });

  // ==================== Zusätze am Myrmidon-Block ====================

  // "Text;Link". Nur http und https; alles ohne eigene Adresse ist ein Pfad im Spiel. Geprüft wird die fertig gelesene Adresse,
  // denn der Browser übergeht zum Beispiel einen Zeilenumbruch mitten in "javascript:".
  const lies = (zeile) => {
    const i = zeile.indexOf(";"), text = (i < 0 ? zeile : zeile.slice(0, i)).trim(), ziel = i < 0 ? "" : zeile.slice(i + 1).trim();
    let url = null;
    try { url = ziel ? new URL(ziel, location.origin + "/") : null; } catch { /* keine Adresse */ }
    return { text: text || ziel, href: url && /^https?:$/.test(url.protocol) ? url.href : null };
  };

  Register.funktion({
    schluessel: "links",
    titel: "Eigene Links", kurz: "",
    mehr: "Hängt eigene Links an den Myrmidon-Block. Jede Zeile besteht aus Text und Link, getrennt durch ein Semikolon, zum Beispiel „Mein Lager;/ameisenzimmer.php?cat=2“. Erlaubt sind Adressen mit http oder https und Seiten im Spiel.",
    reiter: "oberflaeche", gruppe: "Myrmidon-Block im Menü", feld: "Text;Link, einer pro Zeile", seiten: "*", alt: "eba_enableBookmarks",
    start() {
      const zeilen = Option.zeilen("links").map(lies);
      if (!zeilen.length) return;
      Block.zusatz("links", "Eigene Links", Dom.bau("div", { class: "myr-block-links" }, zeilen.map(({ text, href }) => (href
        ? Dom.bau("a", { href }, text)
        : Dom.bau("div", { class: "myr-leise", title: "Erwartet wird Text;Link mit http, https oder einer Seite im Spiel" }, text + " (Link ungültig)")))), { offen: true, rang: 20 });
    }
  });

  Register.funktion({
    schluessel: "notiz",
    titel: "Notizblock", kurz: "nur auf diesem Gerät",
    mehr: "Ein Textfeld zum Aufklappen im Myrmidon-Block, auf jeder Seite dasselbe. Der Text wird beim Tippen gespeichert und bleibt auf diesem Gerät.",
    reiter: "oberflaeche", gruppe: "Myrmidon-Block im Menü", seiten: "*", alt: "eba_enable_note",
    start() {
      Stil.laden();
      Dom.stil("myr-notiz", ".myr-block textarea.myr-notiz{height:400px}@media (max-width:959px){.myr-block textarea.myr-notiz{height:150px}}");
      const feld = Dom.bau("textarea", { class: "myr-eingabe myr-notiz", "aria-label": "Notizen", value: Option.feld("notiz") });
      // Geschrieben wird nur nach einer Eingabe hier. Sonst überschriebe ein alter Tab, was in einem anderen dazukam.
      let uhr = null;
      const sichere = () => { if (uhr === null) return; clearTimeout(uhr); uhr = null; Option.setzeFeld("notiz", feld.value); };
      feld.addEventListener("input", () => { clearTimeout(uhr); uhr = setTimeout(sichere, 400); });
      feld.addEventListener("blur", sichere);
      window.addEventListener("pagehide", sichere);
      feld.addEventListener("focus", () => { const stand = Option.feld("notiz"); if (uhr === null && feld.value !== stand) feld.value = stand; });
      Block.zusatz("notiz", "Notizblock", feld, { rang: 80 });
    }
  });

  // ==================== Hintergrundabrufe ====================

  Register.funktion({
    schluessel: "abruf_hinweis",
    titel: "Hinweis bei Hintergrund-Abrufen", kurz: "kleine Plakette unten rechts",
    mehr: "Solange Myrmidon im Hintergrund Seiten abruft oder abgleicht, steht unten rechts, was gerade läuft und was noch kommt, zum Beispiel „Myrmidon 1/4 · Futter 3/12 · noch: Zucht, Ankaufspreise“. "
      + "Danach steht dort kurz „fertig“, bei Fehlern mit deren Anzahl.",
    reiter: "daten", gruppe: "Ansehen", seiten: "*", alt: "eba_enable_bg_indicator",
    // Die Plakette zeichnet Meldung selbst und fragt dabei diese Option ab. Hier bleibt nur die Anmeldung.
    start() {}
  });
})();
