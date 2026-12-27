// Welche Seite des Spiels ist offen? Wird einmal beim Start bestimmt.
const Seite = (() => {
  // Andere Adressen (Forum, Testserver) gehören zu keinem Spielstand: null, start.js tut dort nichts.
  // Verankert geprüft: Der Speicher ist für alle Unteradressen derselbe, ein Irrtum würde Daten vermischen.
  const serverVon = (host) => (/^speed\.eatenbyants\.de$/i.test(host) ? "s" : /^(www\.)?eatenbyants\.de$/i.test(host) ? "n" : null);

  // Der Inhalt zählt mehr als die Adresse: Nach jedem abgeschickten Formular steht dort weder cat noch id, nach dem Füttern zum
  // Beispiel nur /ameisenzimmer.php, gezeigt wird aber die Kolonie. Die Adresse entscheidet nur, wenn der Inhalt nichts verrät.
  const bestimme = (doc, adresse) => {
    const url = new URL(adresse, location.href), wert = (k) => url.searchParams.get(k) || "";
    const cat = /^\d+$/.test(wert("cat")) ? Number(wert("cat")) : null;
    let id = /^\d+$/.test(wert("id")) ? wert("id") : null;
    const titel = Dom.alle("h1,h2,h3", doc).map(Dom.text), hat = (re) => titel.some((t) => re.test(t));
    const feld = (name, w) => !!Dom.eins(`#main input[type="hidden"][name="${name}"][value="${w}"]`, doc);
    const da = (sel) => !!Dom.eins(sel, doc);
    // Das linke Menü hebt den offenen Eintrag nur in der Statistik hervor
    const offenImMenue = (re) => Dom.alle("a > b", doc).some((b) => re.test(b.parentElement.getAttribute("href") || ""));

    const arten = {
      index: () => "start",
      profil: () => "profil",
      message: () => (hat(/: Posteingang$/) ? "posteingang" : hat(/^private Nachricht$/i) ? "nachricht" : "andere"),
      stats: () => (offenImMenue(/[?&]s=serverstats\b/) || wert("s") === "serverstats" || Dom.mitText("#main td", /^Dauer des letzten Tick/, doc).length ? "statistik-server" : "statistik"),
      lexikon: () => (cat === 4 || (cat === null && Dom.mitText("table.liste td", /^Futterart:/, doc).length) ? "lexikon-futter" : "lexikon"),
      shop: () => (cat === 99 || feld("action", "askshop") ? "ankauf" : "shop"),
      // Ohne cat zeigt das Spiel die Ergebnisse, nach dem Ende einer Aktion leitet es auf "?cat=&id=" weiter
      draussen: () => (hat(/Ergebnisse der (Ameisen|Königinnen|Futter(tier)?)suche/i) ? "suche-ergebnis" : feld("cat", 1) ? "suche-ameisen" : feld("cat", 2) ? "suche-futter"
        : { 1: "suche-ameisen", 2: "suche-futter" }[cat] || "suche-ergebnis"),
      internet() {
        if (hat(/^Forschung$/)) return "forschung";
        if (hat(/^Arbeitsamt$/)) return "arbeitsamt";
        const markt = Dom.mitText("#main b", /^Kleinanzeigen: /, doc)[0], welche = markt ? Dom.text(markt) : cat === 2 ? wert("action") : "";
        if (/Ameisen$|^showants$/.test(welche)) return "anzeigen-ameisen";
        if (/Sonstiges$|^showitems$/.test(welche)) return "anzeigen-sonstiges";
        return { 1: "forschung", 3: "arbeitsamt" }[cat] || "internet";
      },
      ameisenzimmer() {
        if (hat(/^Deine Formicarien/)) return "uebersicht";
        if (hat(/^Dein Lager/)) return "lager";
        if (da("div[data-formi]") || titel.some((t) => /^Formicarium \S/.test(t) && !/wechseln|einrichten/.test(t))) return "kolonie";
        if (hat(/^Futtertierzucht/)) return "zucht";
        return { 1: "uebersicht", 2: "lager", 8: "zucht" }[cat] || (cat === 9 && id ? "kolonie" : "ameisenzimmer");
      }
    };
    const datei = /^\/(?:(\w+)\.php)?$/.exec(url.pathname);
    const art = !datei ? "andere" : (arten[datei[1] || "index"] || (() => "andere"))();
    if (art === "kolonie" && !(cat === 9 && id)) {
      const nr = Dom.eins("div[data-formi='food'] input[name='id'], input[name='formicariumid']", doc);
      id = nr && /^\d+$/.test(nr.value) ? nr.value : null;
    }
    return { art, cat, id };
  };

  // Abgemeldet fehlt der Kopf mit dem eigenen Namen und dem Abmelden-Link
  const istAngemeldet = (doc) => !!Dom.eins("#status a[href*='logout.php'], #status a[href*='profil.php?id=']", doc);

  const hier = bestimme(document, location.href);
  return {
    server: serverVon(location.hostname), ...hier, bestimme,
    ist: (...arten) => arten.includes(hier.art),
    angemeldet: istAngemeldet(document), istAngemeldet,
    // Eigene Seiten wechseln ohne Neuladen, darum jedes Mal frisch aus der Adresse
    get eigene() {
      const m = location.pathname === "/lexikon.php" && /^#myrmidon:(.+)$/.exec(location.hash);
      if (!m) return null;
      const [name, ...teile] = m[1].split(":").map((t) => { try { return decodeURIComponent(t); } catch { return t; } });
      return { name, teile: teile.filter(Boolean) };
    }
  };
})();
