// Eigene Seiten (Einstellungen, Verlauf, Spielhilfe) an der Stelle des Inhalts von lexikon.php.
// Alles läuft über die Adresse hinter dem #: Jeder Reiter ist ein normaler Link, dadurch gehen Zurück, Vor und Lesezeichen von selbst.
const Rahmen = (() => {
  const PFAD = "/lexikon.php", seiten = new Map();
  let offen = null, bereit = false;

  const adresse = (name, ...teile) => PFAD + "#myrmidon:" + [name, ...teile].map(encodeURIComponent).join(":");
  const ausAdresse = () => {
    if (location.pathname !== PFAD || !location.hash.startsWith("#myrmidon:")) return null;
    try {
      const [name, ...teile] = location.hash.slice(10).split(":").map(decodeURIComponent);
      return { name, teile: teile.filter(Boolean) };
    } catch { return { name: "", teile: [] }; }
  };

  // Der Countdown des Spiels lädt am Ende eine Lexikonseite und würde die eigene Seite schließen. Er sucht sein Element
  // jede Sekunde neu über die id; ohne sie bricht seine Kette ab. Danach zählen wir selbst weiter.
  const uebernimmCountdown = () => {
    const el = document.getElementById("headercountdown");
    if (!el) return;
    const stand = LeseStatus(document), bis = stand && stand.aktionBis;
    el.id = "myr-countdown";
    if (!bis) return;
    const uhr = () => {
      const s = Math.max(0, Math.round((bis - Zeit.jetzt()) / 1000)), zwei = (n) => String(n).padStart(2, "0");
      const rest = s ? Math.floor(s / 3600) + ":" + zwei(Math.floor(s / 60) % 60) + ":" + zwei(s % 60) : "fertig";
      el.textContent = "Aktion: " + rest;
      document.title = s ? rest + " EatenByAnts" : "EatenByAnts";
      if (s) setTimeout(uhr, 1000);
    };
    uhr();
  };

  // Der Inhalt des Spiels wird nur beiseitegelegt: Zurück auf lexikon.php zeigt ihn ohne neuen Abruf wieder.
  const oeffne = () => {
    const menue = Dom.eins("#main td > table.shop");
    const zelle = (menue && menue.parentElement.nextElementSibling) || Dom.eins("#main");
    if (!zelle) { Meldung.fehler("Eigene Seite", new Error("kein Platz für den Inhalt gefunden")); return null; }
    const vorher = [...zelle.childNodes].filter((n) => !(n.classList && n.classList.contains("myr-block")));
    vorher.forEach((n) => n.remove());
    const teile = {
      vorher, name: null, quelle: null,
      titel: Dom.bau("h2", { class: "myr-titel" }), rechts: Dom.bau("div", { class: "myr-kopf-rechts" }),
      reiter: Dom.bau("nav", { class: "myr-reiter", "aria-label": "Reiter" }), inhalt: Dom.bau("div", { class: "myr-inhalt" })
    };
    teile.seite = Dom.bau("div", { class: "myr-seite" }, Dom.bau("div", { class: "myr-kopf" }, teile.titel, teile.rechts), teile.reiter, teile.inhalt);
    zelle.append(teile.seite);
    Stil.laden();
    uebernimmCountdown();
    return teile;
  };
  const schliesse = () => {
    if (!offen) return;
    offen.seite.replaceWith(...offen.vorher);
    offen = null;
    Block.setzeAktiv(null);
  };

  const listeVon = (seite) => (typeof seite.reiter === "function" ? seite.reiter() : seite.reiter) || [];
  const zeichneReiter = () => {
    if (!offen || !offen.quelle) return;
    const { name, aktiv, quelle } = offen, liste = listeVon(quelle);
    // Vorhandene Links behalten, damit der Fokus beim Wechsel stehen bleibt
    if (offen.reiter.childElementCount !== liste.length) offen.reiter.replaceChildren(...liste.map(() => Dom.bau("a", {}, Dom.bau("span", {}), Dom.bau("small", {}))));
    liste.forEach(([id, titel, klein], i) => {
      const a = offen.reiter.children[i];
      a.href = adresse(name, id);
      a.firstChild.textContent = titel;
      a.lastChild.textContent = klein || "";
      a.lastChild.hidden = !klein;
      if (id === aktiv) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  };

  const zeige = (frisch) => {
    const ziel = ausAdresse();
    if (!ziel) { schliesse(); return; }
    const neuOffen = !offen;
    offen = offen || oeffne();
    if (!offen) return;
    const seite = seiten.get(ziel.name);
    if (offen.name !== ziel.name || offen.quelle !== seite) {
      offen.name = ziel.name;
      offen.quelle = seite;
      offen.reiter.replaceChildren();
      offen.titel.textContent = "Myrmidon" + (seite ? ": " + seite.titel : "");
      offen.rechts.replaceChildren(...(seite && seite.kopf ? [seite.kopf()] : []));
      Block.setzeAktiv(ziel.name);
    }
    if (!seite) {
      offen.inhalt.replaceChildren(Ui.hinweis(Dom.bau("p", {}, "Diese Seite gibt es nicht, oder ihre Funktion ist ausgeschaltet. ",
        Dom.bau("a", { href: adresse("einstellungen") }, "Zu den Einstellungen")), "warn"));
      return;
    }
    const liste = listeVon(seite);
    const reiter = liste.some((r) => r[0] === ziel.teile[0]) ? ziel.teile[0] : liste.length ? liste[0][0] : null;
    offen.aktiv = reiter;
    zeichneReiter();
    offen.inhalt.replaceChildren();
    try { seite.zeige(offen.inhalt, { reiter, teile: ziel.teile, frisch }); } catch (err) {
      Meldung.fehler("Seite „" + seite.titel + "“", err);
      offen.inhalt.append(Ui.hinweis("Hier ist etwas schiefgegangen. Die anderen Reiter funktionieren weiter.", "schlecht"));
    }
    if (!frisch) return;
    // Am Handy füllen Kopf und Spielmenü den ersten Bildschirm. Sonst nur springen, wenn der Anfang der Seite nicht zu sehen ist.
    if ((neuOffen && Stil.handy()) || offen.seite.getBoundingClientRect().top < 0) offen.seite.scrollIntoView();
  };

  const anmelden = (seite) => {
    seiten.set(seite.name, seite);
    Block.link(seite.name, seite.titel, adresse(seite.name), seite.rang);
    const ziel = bereit && ausAdresse();
    if (ziel && ziel.name === seite.name) zeige(true);
  };

  const start = () => {
    if (bereit) return;
    bereit = true;
    window.addEventListener("hashchange", () => zeige(true));
    // Ein Klick auf den schon offenen Reiter ändert die Adresse nicht, soll ihn aber von vorn zeigen (zum Beispiel aus der Suche heraus)
    document.addEventListener("click", (ev) => {
      const a = ev.target.closest && ev.target.closest("a[href]");
      if (offen && a && a.href === location.href) { ev.preventDefault(); zeige(true); }
    });
    // Angemeldete Seiten sofort zeigen; der Hinweis "gibt es nicht" kommt erst, wenn alle Funktionen gestartet sind
    const ziel = ausAdresse();
    if (ziel && seiten.has(ziel.name)) zeige(true);
    else if (ziel) setTimeout(() => { if (!offen) zeige(true); }, 0);
  };

  return { anmelden, start, adresse, neu: () => { if (offen) zeige(false); }, reiter: zeichneReiter, offen: () => (offen ? offen.name : null) };
})();
