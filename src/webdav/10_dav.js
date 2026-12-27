// Anfragen an den eigenen WebDAV-Ordner (Nextcloud und andere). Kennt weder Blätter noch Ablauf.
//
// Die Zugangsdaten stehen nur in der Kopfzeile Authorization. Kein Fehlertext hier nennt Adresse, Benutzer oder Passwort,
// denn Fehlertexte landen in Meldungen und in der Konsole.
//
// Jeder Fehler trägt err.art, danach entscheidet der Ablauf:
//   anmeldung, verboten, voll, gross   Abgleich anhalten, bis der Nutzer etwas geändert hat
//   netz, zeit, server, adresse        später noch einmal
//   konflikt                           ein anderes Gerät war schneller: neu lesen, mischen, noch einmal
const Dav = (() => {
  const ZEIT = 45000;
  const fehler = (art, text) => Object.assign(new Error(text), { art });

  // Prüft und vereinheitlicht die eingegebene Adresse: {url, unsicher} oder {fehler}
  const adresse = (roh) => {
    const text = String(roh || "").trim();
    if (!text) return { fehler: "Bitte die Adresse des Ordners eintragen." };
    let u = null;
    try { u = new URL(text); } catch { /* unten */ }
    if (!u || !/^https?:$/.test(u.protocol) || !u.hostname) return { fehler: "Die Adresse muss mit https:// beginnen." };
    if (u.username || u.password) return { fehler: "Bitte Benutzer und Passwort nicht in die Adresse schreiben, sondern in die Felder darunter." };
    if (u.search || u.hash || /^(\/index\.php)?\/(apps\/files|s)\//.test(u.pathname)) return { fehler: "Das ist die Adresse einer Webseite. Gebraucht wird die WebDAV-Adresse des Ordners, siehe Beispiele." };
    if (/(^|\.)eatenbyants\.de$/i.test(u.hostname)) return { fehler: "Das ist die Adresse des Spiels, nicht die deines Ordners." };
    return { url: u.origin + u.pathname.replace(/\/*$/, "/"), unsicher: u.protocol === "http:" };
  };

  // Proxys verändern den ETag beim Komprimieren (nginx: W/"…", Apache: "…-gzip"), der Server vergleicht aber mit dem ursprünglichen.
  // Nextcloud schickt den unveränderten zusätzlich als OC-ETag.
  const etagVon = (roh) => { const e = String(roh || "").trim().replace(/^W\//i, "").replace(/^"(.*)"$/, "$1").replace(/-(gzip|br|zstd)$/, ""); return e ? '"' + e + '"' : ""; };

  const base64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(""));

  // Antwort, mit der niemand gerechnet hat, als Fehler mit Text für Spieler
  const ablehnung = (status) => {
    const nr = " (HTTP " + status + ")";
    if (status === 401) return fehler("anmeldung", "Anmeldung abgelehnt" + nr + ": Benutzer oder Passwort falsch.");
    if (status === 403) return fehler("verboten", "Zugriff verweigert" + nr + ": Der Zugang darf in diesem Ordner nicht lesen oder schreiben.");
    if (status === 507) return fehler("voll", "Der Speicherplatz auf dem Server ist voll" + nr + ".");
    if (status === 413) return fehler("gross", "Eine Datei ist dem Server zu groß" + nr + ". Meist begrenzt ein Proxy davor die Größe beim Hochladen.");
    if (status === 412 || status === 423) return fehler("konflikt", "Ein anderes Gerät schreibt gerade dieselbe Datei" + nr + ".");
    if (status === 0 || (status >= 300 && status < 400)) return fehler("adresse", "Die Adresse leitet auf eine andere weiter. Bitte die endgültige Adresse des Ordners eintragen.");
    if (status === 429 || status >= 500) return fehler("server", "Der Server ist gerade nicht bereit" + nr + ".");
    return fehler("adresse", "Unerwartete Antwort des Servers" + nr + ". Stimmt die Adresse des Ordners?");
  };

  // Antwort auf PROPFIND: [{name, ordner, etag, nextcloud}] ohne den Ordner selbst, oder null, wenn es keine ist
  const liesListe = (xml) => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (!doc.documentElement || doc.documentElement.localName !== "multistatus") return null;
    const text = (el, name) => { const e = el.getElementsByTagNameNS("*", name)[0]; return e ? e.textContent.trim() : ""; };
    const alle = [...doc.getElementsByTagNameNS("*", "response")].map((r) => {
      const teile = text(r, "href").replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "").split("/").filter(Boolean);
      let name = teile[teile.length - 1] || "";
      try { name = decodeURIComponent(name); } catch { /* dann bleibt er, wie er ist, und passt auf keinen unserer Namen */ }
      return { tiefe: teile.length, name, ordner: r.getElementsByTagNameNS("*", "collection").length > 0, etag: etagVon(text(r, "getetag")), nextcloud: text(r, "fileid") !== "" };
    });
    // Der Ordner selbst steht mit in der Liste. Sein Pfad kann hinter einem Proxy anders heißen als der angefragte, er ist aber immer der kürzeste.
    const oben = Math.min(...alle.map((e) => e.tiefe));
    return alle.filter((e) => e.tiefe > oben);
  };

  // Verbindung zu einem Ordner. vorher() läuft vor jeder Anfrage und darf mit einem Fehler abbrechen. Pfade sind relativ zum Ordner.
  const oeffne = ({ url, benutzer, passwort }, vorher = () => {}) => {
    const zahlen = { anfragen: 0, gesendet: 0, empfangen: 0 };
    const frage = async (methode, pfad, kopf, koerper) => {
      vorher();
      zahlen.anfragen++; zahlen.gesendet += koerper ? koerper.length : 0;
      let r;
      try {
        r = await Manager.anfrage({
          methode, url: url + pfad, koerper, zeit: ZEIT, fremd: true,
          // Nie mit Zugangsdaten auf einen anderen Rechner weiterleiten lassen
          umleitung: "manual",
          // identity: Komprimiert käme ein veränderter ETag an, siehe etagVon
          kopf: { Authorization: "Basic " + base64(benutzer + ":" + passwort), "Accept-Encoding": "identity", "Cache-Control": "no-cache", Pragma: "no-cache", ...kopf }
        });
      } catch (err) {
        throw err.art === "zeit" ? fehler("zeit", "Der Server antwortet nicht.")
          : fehler("netz", "Keine Verbindung: kein Netz, falsche Adresse, oder der Skript-Manager darf diesen Server nicht erreichen.");
      }
      zahlen.empfangen += r.text.length;
      return { status: r.status, text: r.text, etag: etagVon(r.kopf("oc-etag") || r.kopf("etag")) };
    };
    const gut = (r) => r.status >= 200 && r.status < 300;

    // Inhalt eines Ordners, null = gibt es nicht. fileid nennt nur Nextcloud (und ownCloud), daran erkennt es liesListe. Der Namensraum
    // sieht aus wie eine Adresse, wird aber nie aufgerufen; geteilt, weil im fertigen Skript keine fremde Adresse stehen soll.
    const liste = async (pfad) => {
      const r = await frage("PROPFIND", pfad, { Depth: "1", "Content-Type": "application/xml; charset=utf-8" },
        '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:oc="http:/' + '/owncloud.org/ns"><d:prop><d:resourcetype/><d:getetag/><oc:fileid/></d:prop></d:propfind>');
      if (r.status === 404) return null;
      const eintraege = r.status === 207 ? liesListe(r.text) : null;
      if (eintraege) return eintraege;
      throw gut(r) || r.status === 405 ? fehler("adresse", "Unter dieser Adresse antwortet kein WebDAV-Ordner. Bitte die Adresse prüfen.") : ablehnung(r.status);
    };
    // {text, etag}, null = gibt es nicht
    const hole = async (pfad) => {
      const r = await frage("GET", pfad);
      if (r.status === 404) return null;
      if (r.status !== 200) throw ablehnung(r.status);
      return r;
    };
    // Überschreibt nur genau die Fassung etag; ohne etag darf es die Datei noch nicht geben. Rückgabe: neuer ETag, "" = nicht genannt
    const schreibe = async (pfad, text, etag) => {
      const r = await frage("PUT", pfad, { "Content-Type": "text/plain; charset=utf-8", ...(etag ? { "If-Match": etag } : { "If-None-Match": "*" }) }, text);
      if (!gut(r)) throw ablehnung(r.status);
      return r.etag;
    };
    // 405 = gibt es schon, zum Beispiel vom anderen Gerät
    const lege = async (pfad) => {
      const r = await frage("MKCOL", pfad);
      if (!gut(r) && r.status !== 405) throw ablehnung(r.status);
    };
    // Der Server verschiebt selbst, so bleibt auch ein kaputter Inhalt Byte für Byte erhalten
    const verschiebe = async (von, nach, etag) => {
      const r = await frage("MOVE", von, { Destination: url + nach, Overwrite: "F", "If-Match": etag });
      if (!gut(r)) throw ablehnung(r.status);
    };
    return { zahlen, liste, hole, schreibe, lege, verschiebe };
  };

  return { adresse, oeffne, fehler, ZEIT };
})();
