// Nachrichten, Spielerprofile und Statistik.
(() => {
  const stil = () => {
    Stil.laden();
    Dom.stil("myr-spieler", `
#main tr[data-myr-weg]{display:none!important}
.myr-weitere{white-space:nowrap}
#main .myr-weitere button{appearance:none;display:inline;width:auto;min-width:0;min-height:0;margin:0;padding:0;border:0;background:none;box-shadow:none;color:var(--m-link);font:inherit;text-decoration:underline;cursor:pointer;position:relative}
#main .myr-weitere button::before{content:"";position:absolute;inset:-10px -8px}
#main .myr-weitere button:focus-visible,#main .myr-markieren:focus-visible,.myr-blaettern a:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
#main .myr-markieren{margin:4px 0}
.myr-blaettern{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:.4em 1.5em}
.myr-blaettern h2{margin:.3em 0}
.myr-blaettern a{font-size:1.15em;white-space:nowrap;padding:.4em 0}
@media (max-width:959px){#main .myr-markieren{min-height:40px;max-width:9em;white-space:normal}.myr-blaettern a{padding:.7em .3em}}
`);
  };

  // ==================== Nachrichten ====================

  // Einmal gelesen für alle Funktionen, bis das Spiel die Tabelle austauscht. "fertig" merkt, welche Funktion hier schon war,
  // "gruppen" die noch zusammengefassten Nachrichten: {erste, rest}.
  let post = null;
  const postfach = () => {
    const t = post && post.tabelle;
    if (t && t.isConnected && t.rows.length === post.anzahl && post.zeilen.every((z) => z.el.isConnected)) return post;
    const n = LeseNachrichten(document);
    // Der Postausgang hat keine eigene Seitenart. Andere Seiten ohne Nachrichtenliste sind darum kein Fehler.
    if (!n) { if (Seite.art === "posteingang") Meldung.fehler("Nachrichten lesen", new Error("Überschrift nicht gefunden")); return null; }
    const luecken = [...n.fehlt, ...new Set((n.zeilen || []).flatMap((z) => z.fehlt))];
    if (luecken.length) Meldung.fehler("Nachrichten lesen", new Error("nicht lesbar: " + luecken.join(", ")));
    if (!n.tabelle || !n.zeilen) return null;
    stil();
    // Reste eines früheren Laufs in einer halb ausgetauschten Tabelle
    Dom.alle(".myr-weitere", n.tabelle).forEach((e) => e.remove());
    n.zeilen.forEach((z) => z.el.removeAttribute("data-myr-weg"));
    post = { ...n, anzahl: n.tabelle.rows.length, fertig: new Set(), gruppen: [] };
    return post;
  };
  const einmal = (name, fn) => () => {
    const p = postfach();
    if (!p || p.fertig.has(name)) return;
    p.fertig.add(name);
    fn(p);
  };

  // Gelöscht wird, was angehakt ist, auch in versteckten Zeilen. Deren Haken folgen darum immer dem sichtbaren.
  const gleicheHaken = () => {
    if (post) post.gruppen.forEach(({ erste, rest }) => rest.forEach((z) => { if (z.haken) z.haken.checked = erste.haken.checked; }));
  };

  Register.funktion({
    schluessel: "nachrichten_gleiche",
    titel: "Gleichartige Nachrichten zusammenfassen", kurz: "gleicher Absender und Betreff",
    mehr: "Nachrichten desselben Spielers mit demselben Betreff werden zu einer Zeile; „Re:“ am Anfang zählt nicht mit. Dahinter steht, wie viele weitere es sind, zum Beispiel „(+3)“. Ein Klick darauf zeigt sie wieder einzeln. "
      + "Achtung: Solange sie zusammengefasst sind, gilt der Haken zum Löschen für alle zusammen.",
    reiter: "spieler", gruppe: "Nachrichten", seiten: ["posteingang", "andere"], rang: 51, alt: "eba_enable_sum_multiple_messages",
    start() {
      // Beim Absenden noch einmal: Der Browser stellt nach dem Neuladen alte Haken wieder her, auch in Zeilen, die inzwischen versteckt sind
      document.addEventListener("change", gleicheHaken);
      document.addEventListener("submit", gleicheHaken, true);
      this.erneut();
    },
    erneut: einmal("gleiche", (p) => {
      const je = new Map();
      for (const z of p.zeilen) {
        if (z.id === null || z.absender === null || !z.zellen.betreff) continue;
        // Mit Nummer des Absenders und mit der Angabe, ob es einen Haken gibt: Nur was wirklich gleich ist, darf gemeinsam gelöscht werden
        const k = JSON.stringify([z.absender, z.absenderId, z.betreff.replace(/^Re: /, ""), !!z.haken]);
        if (je.has(k)) je.get(k).push(z); else je.set(k, [z]);
      }
      for (const [erste, ...rest] of je.values()) {
        if (!rest.length) continue;
        const gruppe = { erste, rest };
        const zeige = () => {
          p.gruppen = p.gruppen.filter((g) => g !== gruppe);
          marke.remove();
          rest.forEach((z) => z.el.removeAttribute("data-myr-weg"));
        };
        const marke = Dom.bau("span", { class: "myr-weitere" }, " (", Dom.bau("button", { type: "button", title: "Einzeln zeigen", onclick: () => Beobachter.still(zeige) }, "+" + rest.length), ")");
        erste.zellen.betreff.append(marke);
        rest.forEach((z) => z.el.setAttribute("data-myr-weg", "gleiche"));
        if (erste.haken) p.gruppen.push(gruppe);
      }
      gleicheHaken();
    })
  });

  Register.funktion({
    schluessel: "nachrichten_filter",
    titel: "Absender ausblenden", kurz: "",
    mehr: "Blendet jede Nachricht aus, deren Absender einen der Suchbegriffe enthält. Groß- und Kleinschreibung zählt. Der Begriff „Anna“ blendet Nachrichten von Anna aus, aber auch die von Annabell. "
      + "Ausgeblendete Nachrichten bleiben im Spiel erhalten und werden nie mit gelöscht. Für Kleinanzeigen gibt es eine eigene Liste.",
    reiter: "spieler", gruppe: "Nachrichten", feld: "Absender, einer pro Zeile (eigene Liste)", seiten: ["posteingang", "andere"], rang: 50, alt: "eba_enable_message_filter",
    erneut: einmal("filter", (p) => {
      const begriffe = Option.zeilen("nachrichten_filter").map((b) => b.replace(/\s+/g, " "));
      const weg = p.zeilen.filter((z) => z.absender !== null && begriffe.some((b) => z.absender.includes(b)));
      // Ganz aus der Seite nehmen, nicht nur verstecken: „Alle auswählen“ des Spiels hakt auch unsichtbare Zeilen an, und Löschen ist endgültig
      weg.forEach((z) => z.el.remove());
      p.zeilen = p.zeilen.filter((z) => !weg.includes(z));
      p.anzahl = p.tabelle.rows.length;
    })
  });

  Register.funktion({
    schluessel: "nachrichten_anzeigen",
    titel: "Kleinanzeigen-Nachrichten markieren", kurz: "",
    mehr: "Über dem Knopf „Löschen“ im Posteingang steht zusätzlich „Kleinanzeigen markieren“. Er setzt den Haken bei allen Nachrichten vom „Kleinanzeigen Markt“. Gelöscht wird erst, wenn du selbst auf „Löschen“ klickst.",
    reiter: "spieler", gruppe: "Nachrichten", seiten: ["posteingang"], rang: 52, alt: "eba_enable_mark_shop_messages",
    erneut() {
      const p = postfach();
      if (!p || !p.zeilen.length || Dom.eins(".myr-markieren", p.tabelle.parentNode)) return;
      const loeschen = Dom.alle("input[type='submit']", p.tabelle.closest("form") || p.tabelle).pop();
      if (!loeschen) { Meldung.fehler("Kleinanzeigen-Nachrichten markieren", new Error("Knopf Löschen nicht gefunden")); return; }
      const markiere = () => {
        // Der Absender des Spiels hat kein Profil. So trifft es nie einen Spieler, der ähnlich heißt oder das Wort im Betreff hat.
        post.zeilen.forEach((z) => { if (z.haken && z.absender === "Kleinanzeigen Markt" && z.absenderId === null) z.haken.checked = true; });
        gleicheHaken();
      };
      loeschen.before(Dom.bau("input", { type: "button", class: "myr-markieren", value: "Kleinanzeigen markieren", onclick: markiere }), Dom.bau("br", { class: "myr-umbruch" }));
    }
  });

  // ==================== Profile ====================

  // Nur die Nummer aus der Adresse. Auch eine Nummer ohne Spieler hat Nachbarn.
  const nummer = () => (Seite.art === "profil" && Seite.id ? Number(Seite.id) : null);
  const profil = (nr) => "/profil.php?id=" + nr;

  Register.funktion({
    schluessel: "profil_blaettern",
    titel: "Zur vorherigen / nächsten ID blättern", kurz: "Links neben dem Namen",
    mehr: "Auf Spielerprofilen stehen links und rechts neben dem Namen die Links „vorherige ID“ und „nächste ID“. Es wird nichts im Hintergrund geladen.",
    reiter: "spieler", gruppe: "Profile und Statistik", seiten: ["profil"], alt: "eba_enable_profile_nav",
    erneut() {
      const nr = nummer(), name = Dom.eins("#text h2");
      if (nr === null || Dom.eins(".myr-blaettern")) return;
      if (!name) { if (LeseProfil(document)) Meldung.fehler("Blättern im Profil", new Error("Name nicht gefunden")); return; }
      stil();
      const tasten = Option.an("profil_tasten"), huelle = Dom.bau("div", { class: "myr-blaettern", "data-myr-huelle": true });
      name.before(huelle);
      huelle.append(nr > 1 ? Dom.bau("a", { class: "myr-vorige", href: profil(nr - 1) }, "← " + (tasten ? "(Q) " : "") + "vorherige ID") : "", name,
        Dom.bau("a", { class: "myr-naechste", href: profil(nr + 1) }, "nächste ID " + (tasten ? "(E) " : "") + "→"));
    }
  });

  Register.funktion({
    schluessel: "profil_tasten",
    titel: "auch mit Q / E", kurz: "",
    mehr: "Auf Spielerprofilen führt Q zur vorherigen und E zur nächsten ID. In Eingabefeldern und zusammen mit Strg, Alt oder Meta wirken die Tasten nicht. Geht auch ohne die Links.",
    reiter: "spieler", gruppe: "Profile und Statistik", unter: "profil_blaettern", seiten: ["profil"], alt: "eba_enable_profile_hotkeys",
    start() {
      const nr = nummer();
      if (nr === null) return;
      document.addEventListener("keydown", (ev) => {
        const taste = String(ev.key).toLowerCase(), schritt = taste === "q" ? -1 : taste === "e" ? 1 : 0, ziel = ev.target;
        if (!schritt || ev.repeat || ev.isComposing || ev.ctrlKey || ev.altKey || ev.metaKey || nr + schritt < 1) return;
        if (ziel && ziel.closest && ziel.closest("input,textarea,select,[contenteditable]:not([contenteditable='false'])")) return;
        location.href = profil(nr + schritt);
      });
    }
  });

  // ==================== Statistik ====================

  // Punkte je Stunde aus den letzten beiden Stunden, in denen man eine Seite offen hatte: [[Stunde, Punkte], [Stunde, Punkte]]
  const MERKER = "myr:geraet:stundenpunkte:" + Seite.server;
  const gemerkt = () => {
    try { const g = JSON.parse(Manager.lies(MERKER, "[]")); return Array.isArray(g) ? g.filter((x) => Array.isArray(x) && x.every(Number.isFinite)) : []; } catch { return []; }
  };
  const mitVorzeichen = (n, text) => (n > 0 ? "+" : n < 0 ? "−" : "") + text(Math.abs(n));
  const jeStunde = (punkte) => {
    let g = gemerkt();
    const stunde = Math.floor(Zeit.jetzt() / 3600000);
    if (Zeit.sicher() && (!g.length || stunde > g[g.length - 1][0])) {
      g = [...g, [stunde, punkte]].slice(-2);
      Manager.setze(MERKER, JSON.stringify(g));
    }
    const bild = Dom.eins("#status img:not([src*='email_'])");
    if (!bild) return; // nicht jeder hat ein Bild
    Ui.tip(bild, g.length < 2 ? "Punkte je Stunde: noch unbekannt" : mitVorzeichen((g[1][1] - g[0][1]) / (g[1][0] - g[0][0]), (n) => Format.dez(n, 1)) + " Punkte je Stunde");
  };

  // Der Spieltext bleibt versteckt stehen, daneben steht dieselbe Zahl mit Punkten
  const tausender = () => {
    for (const zelle of Dom.alle("#main table.liste td")) {
      let n = zelle;
      while (n.childNodes.length === 1 && n.firstChild.nodeType === 1 && !n.firstChild.matches("a,[class*='myr-']")) n = n.firstChild;
      // Ein Link ist ein Spielername, auch wenn er nur aus Ziffern besteht
      if (n.childNodes.length !== 1 || n.firstChild.nodeType !== 3 || !/^\d{4,}$/.test(n.textContent.trim())) continue;
      const roh = n.firstChild, huelle = Dom.bau("span", { "data-myr-huelle": true, hidden: true });
      roh.replaceWith(huelle);
      huelle.append(roh);
      huelle.after(Dom.bau("span", { class: "myr-tausend" }, Format.ganz(Number(roh.nodeValue))));
    }
  };
  const abstaende = (eigene) => {
    const liste = LeseRangliste(document);
    if (!liste || liste.art !== "gesamt") return;
    if (liste.fehlt.length) Meldung.fehler("Rangliste lesen", new Error("nicht lesbar: " + liste.fehlt.join(", ")));
    for (const z of liste.zeilen) {
      const zahl = Dom.eins(".myr-tausend", z.el.lastElementChild);
      if (zahl && !zahl.hasAttribute("data-myr-tipp")) Ui.tip(zahl, "Abstand zu deinen Punkten: " + mitVorzeichen(z.punkte - eigene, Format.ganz));
    }
  };

  Register.funktion({
    schluessel: "statistik_lesbar",
    titel: "Statistik lesbarer", kurz: "1.000er-Punkte, Abstand zu den eigenen Punkten",
    mehr: "Große Zahlen in der Statistik bekommen Tausenderpunkte. In der Rangliste nach Gesamtpunkten zeigt der Tooltip an jeder Punktzahl den Abstand zu deinen eigenen Punkten. "
      + "Der Tooltip an deinem Bild oben rechts zeigt auf jeder Seite, wie viele Punkte je Stunde du zuletzt bekommen hast.",
    reiter: "spieler", gruppe: "Profile und Statistik", seiten: "*", alt: "eba_enable_stat_beautify",
    start() {
      const kopf = Seite.angemeldet ? LeseStatus(document) : null;
      if (kopf && kopf.punkte !== null) jeStunde(kopf.punkte);
      this.erneut();
    },
    erneut() {
      if (!Seite.ist("statistik", "statistik-server")) return;
      tausender();
      const kopf = Seite.angemeldet ? LeseStatus(document) : null;
      if (!kopf) return;
      if (kopf.punkte === null) Meldung.fehler("Eigene Punkte im Kopf der Seite", new Error("Punkte nicht gefunden"));
      else abstaende(kopf.punkte);
    }
  });
})();
