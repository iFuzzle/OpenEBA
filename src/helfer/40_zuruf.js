// Abgleich auf Zuruf, unverändert die Schnittstelle des alten openEBA: Das Skript der Dauer-Instanz löst um hh:04 am document
// "openeba:sync" aus und wartet auf data-eba-sync = ok | fehler | aus (laeuft und busy sind Zwischenstände) oder auf das Ereignis
// "openeba:sync-done" mit demselben Text als detail. Das erste Endergebnis zählt.
const Zuruf = (() => {
  const GEDULD = 4 * 60000; // der Rufer wartet fünf Minuten
  const wurzel = document.documentElement, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let laeuft = false, meins = null; // was zuletzt von hier in data-eba-sync stand

  const antworte = (stand) => {
    meins = stand;
    wurzel.setAttribute("data-eba-sync", stand);
    if (stand === "laeuft") return;
    wurzel.setAttribute("data-eba-sync-ms", String(Math.round(Zeit.jetzt())));
    document.dispatchEvent(new CustomEvent("openeba:sync-done", { detail: stand }));
  };

  const ruf = async () => {
    if (!Durchlauf.an()) return;
    if (laeuft) { antworte("busy"); return; }
    if (wurzel.getAttribute("data-eba-sync") === meins) wurzel.removeAttribute("data-eba-sync");
    // Das alte openEBA antwortet noch während des Ereignisses. Steht danach etwas da, gehört der Zuruf ihm: Sonst gälte das Ergebnis
    // dessen, der zuerst fertig ist, auch für den anderen. Der Helfer gleicht ohnehin nach jedem Durchlauf ab.
    laeuft = true;
    try {
      await schlaf(0);
      if (wurzel.hasAttribute("data-eba-sync")) return;
      antworte("laeuft");
      const bis = Date.now() + GEDULD;
      let e = await Durchlauf.gleicheAb();
      while (e.art === "besetzt" && Date.now() < bis) { await schlaf(5000); e = await Durchlauf.gleicheAb(); }
      antworte({ ok: "ok", aus: "aus", besetzt: "busy" }[e.art] || "fehler");
    } catch (err) {
      Meldung.fehler("Abgleich auf Zuruf", err);
      antworte("fehler");
    } finally { laeuft = false; }
  };
  return { start: () => document.addEventListener("openeba:sync", ruf) };
})();
