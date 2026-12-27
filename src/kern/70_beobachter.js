// Ein Beobachter für alle: Das Spiel baut nach Aktionen Teile der Seite ohne Neuladen neu auf (Füttern), eigene Anzeigen sind dann weg.
const Beobachter = (() => {
  const SAMMELN = 50, HOECHSTENS = 5000;
  const rufe = new Set();
  let beobachter = null, uhr = null, pause = SAMMELN, zuletzt = -Infinity;

  // Uhr und Countdown ersetzen ihren Text jede Sekunde. Welche Elemente das sind, steht in den Aufrufen auf der Seite.
  const uhren = new Set(["servertime", "headercountdown", "myr-countdown"]);
  const sammleUhren = () => Dom.alle("script").forEach((s) => { for (const f of s.textContent.matchAll(/\btaskcounter\(\s*["']([\w-]+)["']/g)) uhren.add(f[1]); });
  const inUhr = (el) => { for (let e = el; e; e = e.parentElement) if (uhren.has(e.id)) return true; return false; };

  // Entfernt das Spiel ein eigenes Element, zählt das; der Block im Menü setzt sich daraufhin wieder ein.
  const belanglos = (r) => inUhr(r.target) || Dom.eigen(r.target) || (!r.removedNodes.length && [...r.addedNodes].every(Dom.eigen));

  const lauf = () => {
    uhr = null;
    rufe.forEach((fn) => { try { fn(); } catch (err) { Meldung.fehler("Anzeige nach einer Änderung der Seite", err); } });
    // Was die Aufrufe selbst geändert haben, darf keinen neuen Lauf auslösen
    beobachter.takeRecords();
    zuletzt = Date.now();
  };
  // Ändert ein Aufruf die Seite erst später (nach einem Abruf), rutscht das hier durch und könnte sich endlos anstoßen.
  // Folgen die Läufe dicht aufeinander, wird die Pause darum jedes Mal doppelt so lang.
  const plane = (liste) => {
    if (uhr || liste.every(belanglos)) return;
    pause = Date.now() - zuletzt > 3 * pause + 500 ? SAMMELN : Math.min(2 * pause, HOECHSTENS);
    uhr = setTimeout(lauf, pause);
  };

  // Rückgabe meldet wieder ab
  const bei = (fn) => {
    rufe.add(fn);
    if (!beobachter) {
      sammleUhren();
      beobachter = new MutationObserver(plane);
      beobachter.observe(document.body, { childList: true, subtree: true });
    }
    return () => rufe.delete(fn);
  };
  // Eigene Änderungen außerhalb von bei(): fn läuft sofort, der Beobachter sieht nichts davon
  const still = (fn) => {
    if (!beobachter) return fn();
    plane(beobachter.takeRecords());
    try { return fn(); } finally { beobachter.takeRecords(); }
  };
  return { bei, still };
})();
