// Der Skript-Manager (Tampermonkey, Violentmonkey, ...). Einzige Stelle mit GM_*: Ändert sich dort etwas, ist es nur diese Datei.
const Manager = (() => {
  const lies = (k, std) => { const v = GM_getValue(k, std); return v === undefined ? std : v; };
  const setze = (k, v) => GM_setValue(k, v);
  const loesche = (k) => GM_deleteValue(k);
  const alle = () => GM_listValues();

  // Holt der Browser mit der Zurück-Taste eine eingefrorene Seite wieder hervor, hat sie von den Änderungen der anderen nichts mitbekommen
  let alt = false;
  window.addEventListener("pageshow", (ev) => { if (ev.persisted) alt = true; });
  const veraltet = () => alt;

  // Kopfzeilen kommen als ein Text. Groß- und Kleinschreibung ist egal, das letzte Vorkommen gewinnt (Proxys hängen hinten an).
  const kopfLeser = (roh) => (name) => {
    let wert = "";
    for (const zeile of String(roh || "").split(/\r?\n/)) {
      const i = zeile.indexOf(":");
      if (i > 0 && zeile.slice(0, i).trim().toLowerCase() === name.toLowerCase()) wert = zeile.slice(i + 1).trim();
    }
    return wert;
  };

  // Jede Antwort des Servers erfüllt das Versprechen, auch 404 oder 412; abgelehnt wird nur, wenn keine Antwort kam.
  // zeichen: Zeichensatz der Antwort. fremd: ohne Cookies und Zwischenspeicher, für den eigenen Datenordner. Sonst entscheidet
  // Nextcloud womöglich über eine Browsersitzung statt über die Zugangsdaten.
  // umleitung: "manual" folgt keiner Weiterleitung, damit Zugangsdaten nie auf einem anderen Rechner landen.
  // GM_xmlhttpRequest statt fetch(): Nextcloud setzt für WebDAV keine CORS-Header.
  const anfrage = ({ methode = "GET", url, kopf, koerper, zeit = 20000, zeichen = "utf-8", fremd = false, umleitung }) => new Promise((ok, nein) => {
    const fehler = (art, text) => { clearTimeout(notbremse); nein(Object.assign(new Error(text), { art })); };
    // Manche Skript-Manager melden sich nach einem Neustart ihres Hintergrunddienstes nie zurück, und in Chrome gilt timeout
    // laut Tampermonkey nicht, sobald anonymous oder redirect gesetzt ist
    const notbremse = setTimeout(() => fehler("zeit", "keine Antwort vom Skript-Manager"), zeit + 5000);
    try {
      GM_xmlhttpRequest({
        method: methode, url, headers: kopf || {}, data: koerper, timeout: zeit,
        overrideMimeType: "text/plain; charset=" + zeichen,
        ...(fremd ? { anonymous: true, nocache: true } : {}),
        ...(umleitung ? { redirect: umleitung } : {}),
        onload: (r) => { clearTimeout(notbremse); ok({ status: r.status, text: r.responseText || "", kopf: kopfLeser(r.responseHeaders) }); },
        onerror: () => fehler("netz", "Netzfehler"),
        ontimeout: () => fehler("zeit", "Zeitüberschreitung nach " + Math.round(zeit / 1000) + " s"),
        onabort: () => fehler("netz", "Abruf abgebrochen")
      });
    } catch (err) { fehler("netz", "Abruf nicht möglich: " + err.message); }
  });

  // Eintrag im Menü des Skript-Managers. Nur das Helferskript hat das Recht dazu, in Myrmidon geschieht nichts.
  const menue = (titel, fn) => { if (typeof GM_registerMenuCommand === "function") GM_registerMenuCommand(titel, fn); };

  const version = (typeof GM_info !== "undefined" && GM_info && GM_info.script && GM_info.script.version) || "unbekannt";

  return { lies, setze, loesche, alle, veraltet, anfrage, menue, version };
})();
