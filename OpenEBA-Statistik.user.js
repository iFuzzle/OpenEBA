// ==UserScript==
// @name           openEBA-Statistik
// @namespace      openEBA
// @description    Sammelt spielweite Statistikdaten von EatenByAnts (Top 100, Ankaufspreise) und gleicht sie per WebDAV ab
// @version        0.1
// @match          https://www.eatenbyants.de/*
// @grant          GM_getValue
// @grant          GM_setValue
// @grant          GM_xmlhttpRequest
// @grant          GM_registerMenuCommand
// @connect        status
// ==/UserScript==

// openEBA-Statistik: eigenes, von openEBA unabhängiges Skript für einen dauerhaft
// laufenden Browser. Beschreibung, Datenformate und offene Punkte: STATISTIK.md.
//
// Grundsätze
// - Rein passiv: wertet jede geöffnete Seite aus (Rundgang des eba-browser-Helferskripts
//   oder von Hand). Kein eigener Abruf an den Spielserver. Fertig-Signal für den Rundgang:
//   Attribut data-ebs-done bzw. data-ebs-error am <html>-Element (siehe ebsSignal).
// - Eigener Speicher (GM-Schlüssel ebs_*) und eigene WebDAV-Dateien (ebs_*.tsv),
//   damit openEBA (eba_*) nie berührt wird.
// - Zeitbasis wie openEBA: Tick-Beginn in Minuten seit Epoch, Serveruhr aus dem
//   Inline-Skript des Spiels (currenttime), Normal 60 min, Speed 12 min.
// - Keine Cookies, Sitzungskennungen oder Zugangsdaten in Logs, Fehlern oder Daten.

var EBS_FORMAT = "ebs1";
// Eine Lesung in den ersten Sekunden nach dem Tick zeigt evtl. noch den alten Stand
// (openEBA: Tickdauer + 3 s, Rückfall 30 s); sie zählt dann für den Tick davor.
// Die Tickdauer selbst liest dieses Skript nicht (GM-Speicher ist je Skript getrennt).
var EBS_SETTLE_MS = 33000;
var EBS_MIN_TOP_ROWS = 10;      // weniger Zeilen gelten als unvollständige Seite
var EBS_DAV_MAX_TRIES = 3;      // GET/PUT-Runden je Datei und Lauf (bei 412 neu holen und mischen)
var EBS_DAV_TIMEOUT = 30000;
var EBS_MAX_ERRORS = 20;

// ---------------------------------------------------------------------------
// Server und Zeit (minimal aus openEBA übernommen)
// ---------------------------------------------------------------------------
function ebsHostAllowed(h) {
  return /^(www\.|speed\.)?eatenbyants\.de$/i.test(h === undefined ? location.hostname : h);
}
var EBS_HOST_OK = ebsHostAllowed();
function ebsIsSpeed() { return /^speed\./i.test(location.hostname); }
// wie openEBA: srvKey() "" bzw. "speed_", Dateiname ebaSrvFileName() normal/speed
function ebsSrvKey() { return ebsIsSpeed() ? "speed_" : ""; }
function ebsSrvName() { return ebsSrvKey() ? ebsSrvKey().replace(/_$/, "") : "normal"; }
function ebsTickMinutes() { return ebsIsSpeed() ? 12 : 60; }

var ebsTzCache = {}, ebsTzFmt = null;
// Versatz Berlin gegen UTC in ms zu einer Epoch (Umstellungen liegen auf vollen UTC-Stunden)
function ebsBerlinOff(t) {
  if (typeof t !== "number" || isNaN(t)) { return null; }
  var hk = Math.floor(t / 3600000);
  if (ebsTzCache.hasOwnProperty(hk)) { return ebsTzCache[hk]; }
  var off = null;
  try {
    if (!ebsTzFmt) {
      ebsTzFmt = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", hour12: false, year: "numeric",
        month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    }
    var h0 = hk * 3600000, p = {}, parts = ebsTzFmt.formatToParts(new Date(h0));
    for (var i = 0; i < parts.length; i++) { p[parts[i].type] = parseInt(parts[i].value, 10); }
    off = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - h0;
    if (isNaN(off) || Math.abs(off) > 86400000) { off = null; }
  } catch (err) { off = null; }
  ebsTzCache[hk] = off;
  return off;
}
function ebsBerlinParts(ms) {
  var o = ebsBerlinOff(ms), d;
  if (o === null) {
    d = new Date(ms);
    return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds() };
  }
  d = new Date(ms + o);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}
function ebsBerlinToEpoch(y, mo, d, h, mi, s) {
  var w = Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0);
  var oA = ebsBerlinOff(w - 10800000), oB = ebsBerlinOff(w + 10800000);
  if (oA === null || oB === null) { return new Date(y, mo - 1, d, h || 0, mi || 0, s || 0).getTime(); }
  var eA = w - oA, eB = w - oB;
  var okA = ebsBerlinOff(eA) === oA, okB = ebsBerlinOff(eB) === oB;
  if (okA && okB) { return Math.min(eA, eB); }
  if (okA) { return eA; }
  if (okB) { return eB; }
  return eA;
}
var EBS_MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
// Serveruhr-Versatz aus dem Inline-Skript des Spiels (currenttime = 'Month DD, YYYY HH:MM:SS', Berliner Wanduhr)
function ebsReadServerOffset() {
  var scripts = document.getElementsByTagName("script");
  var re = /\bcurrenttime\s*=\s*(['"])\s*([A-Za-z]+)\s+(\d{1,2})\s*,\s*(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*\1/;
  for (var i = 0; i < scripts.length; i++) {
    var m = re.exec(scripts[i].text || scripts[i].textContent || "");
    if (!m) { continue; }
    var mon = EBS_MONTHS.indexOf(m[2].toLowerCase());
    var y = parseInt(m[4], 10), day = parseInt(m[3], 10);
    var h = parseInt(m[5], 10), mi = parseInt(m[6], 10), sec = parseInt(m[7], 10);
    if (mon < 0 || day < 1 || day > 31 || h > 23 || mi > 59 || sec > 59) { continue; }
    var chk = new Date(Date.UTC(y, mon, day));
    if (chk.getUTCMonth() !== mon || chk.getUTCDate() !== day) { continue; }
    return ebsBerlinToEpoch(y, mon + 1, day, h, mi, sec) - Date.now();
  }
  return null;
}
var EBS_SERVER_OFFSET = ebsReadServerOffset();
function ebsServerNow() { return Date.now() + (EBS_SERVER_OFFSET === null ? 0 : EBS_SERVER_OFFSET); }

// Tick-Beginn (Minuten seit Epoch), dem eine Lesung jetzt zugerechnet wird
function ebsCaptureTick() {
  var tickMs = ebsTickMinutes() * 60000, now = ebsServerNow();
  var start = Math.floor(now / tickMs) * tickMs;
  if (now - start < EBS_SETTLE_MS) { start -= tickMs; }
  return start / 60000;
}
// Tick, in dem wir gerade sind (für "höchstens ein PUT je Datei und Tick")
function ebsWallTick() { return Math.floor(ebsServerNow() / (ebsTickMinutes() * 60000)) * ebsTickMinutes(); }
function ebsFmtTime(min) {
  var b = ebsBerlinParts(min * 60000), p = function(n) { return (n < 10 ? "0" : "") + n; };
  return p(b.d) + "." + p(b.mo) + "." + b.y + " " + p(b.h) + ":" + p(b.mi);
}

// ---------------------------------------------------------------------------
// Speicher (GM) und Status
// ---------------------------------------------------------------------------
function ebsKey(name) { return "ebs_" + name + "_" + ebsSrvName(); }   // = Dateiname ohne .tsv
function ebsGet(k, d) { try { var v = GM_getValue(k, d); return v === undefined ? d : v; } catch (e) { return d; } }
function ebsSet(k, v) { GM_setValue(k, v); }

function ebsStatusGet() {
  var s = null;
  try { s = JSON.parse(ebsGet("ebs_status_" + ebsSrvName(), "") || "null"); } catch (e) { s = null; }
  return (s && typeof s === "object") ? s : { errors: [] };
}
function ebsStatusSet(s) { ebsSet("ebs_status_" + ebsSrvName(), JSON.stringify(s)); }
// Fehlertexte enthalten nur feste Wörter, Dateinamen und Statuscodes
function ebsLogError(what) {
  var s = ebsStatusGet();
  s.errors = (s.errors || []);
  s.errors.push({ ms: Date.now(), msg: String(what).substr(0, 200) });
  if (s.errors.length > EBS_MAX_ERRORS) { s.errors = s.errors.slice(-EBS_MAX_ERRORS); }
  ebsStatusSet(s);
}

// ---------------------------------------------------------------------------
// Reihen als Text: Kopfzeile "ebs1<TAB>name<TAB>einheit<TAB>ticklaenge", dann je Tick eine
// Zeile "<tickMin><TAB>daten". Zeilen sind nach Tick sortiert, ein Tick höchstens einmal.
// ---------------------------------------------------------------------------
function ebsHead(name, unit) { return EBS_FORMAT + "\t" + name + "\t" + unit + "\t" + ebsTickMinutes(); }

function ebsSplitSeries(text) {
  var out = { head: "", rows: {} };
  if (typeof text !== "string" || !text) { return out; }
  var ls = text.replace(/\r/g, "").split("\n");
  for (var i = 0; i < ls.length; i++) {
    var l = ls[i];
    if (!l) { continue; }
    if (l.indexOf(EBS_FORMAT + "\t") === 0) { if (!out.head) { out.head = l; } continue; }
    var t = /^(\d{1,12})\t/.exec(l);
    if (!t) { continue; }                     // unlesbare Zeile: verwerfen
    var tk = parseInt(t[1], 10), old = out.rows[tk];
    // gleicher Tick: längere Zeile gewinnt, bei Gleichstand die größere (deterministisch)
    if (old === undefined || l.length > old.length || (l.length === old.length && l > old)) { out.rows[tk] = l; }
  }
  return out;
}
function ebsJoinSeries(sp) {
  var ticks = Object.keys(sp.rows).map(Number).sort(function(a, b) { return a - b; });
  var ls = [sp.head];
  for (var i = 0; i < ticks.length; i++) { ls.push(sp.rows[ticks[i]]); }
  return ls.join("\n") + "\n";
}
// Vereinigung nach Tick (idempotent, kommutativ); Kopfzeile: die kleinere
function ebsMergeSeries(a, b) {
  var x = ebsSplitSeries(a), y = ebsSplitSeries(b);
  var head = !x.head ? y.head : (!y.head ? x.head : (x.head < y.head ? x.head : y.head));
  var rows = {}, k;
  for (k in y.rows) { rows[k] = y.rows[k]; }
  for (k in x.rows) {
    var o = rows[k], l = x.rows[k];
    if (o === undefined || l.length > o.length || (l.length === o.length && l > o)) { rows[k] = l; }
  }
  return ebsJoinSeries({ head: head, rows: rows });
}
function ebsSeriesHasTick(text, tick) { return ebsSplitSeries(text).rows.hasOwnProperty(tick); }
function ebsSeriesLastTick(text) {
  var ks = Object.keys(ebsSplitSeries(text).rows).map(Number);
  return ks.length ? Math.max.apply(null, ks) : null;
}
// Zeile für den Tick anhängen, falls noch keine da ist. true, wenn geschrieben wurde.
function ebsSeriesAdd(key, name, unit, tick, data) {
  var saved = ebsGet(key, "");
  if (ebsSeriesHasTick(saved, tick)) { return false; }
  var sp = ebsSplitSeries(saved);
  if (!sp.head) { sp.head = ebsHead(name, unit); }
  sp.rows[tick] = tick + "\t" + data;
  ebsSet(key, ebsJoinSeries(sp));
  return true;
}

// ---------------------------------------------------------------------------
// Spielerliste: "ebs1<TAB>spieler<TAB>id,name,erster,letzter", je Zeile
// "<id><TAB><name><TAB><ersterTick><TAB><letzterTick>". letzterTick leer = aktueller Name.
// Wechselt der Name, wird die alte Zeile mit dem Tick der ersten Beobachtung des neuen
// Namens geschlossen und eine neue geöffnet. Je Tick ändert sich nichts, solange alle Namen gleich sind.
// ---------------------------------------------------------------------------
function ebsPlayersParse(text) {
  var out = [];
  if (typeof text !== "string") { return out; }
  var ls = text.replace(/\r/g, "").split("\n");
  for (var i = 0; i < ls.length; i++) {
    var f = ls[i].split("\t");
    if (f.length !== 4 || !/^\d+$/.test(f[0]) || !/^\d+$/.test(f[2]) || !(f[3] === "" || /^\d+$/.test(f[3]))) { continue; }
    out.push({ id: f[0], name: f[1], first: parseInt(f[2], 10), last: f[3] === "" ? "" : parseInt(f[3], 10) });
  }
  return out;
}
function ebsPlayersJoin(list) {
  list.sort(function(a, b) { return (parseInt(a.id, 10) - parseInt(b.id, 10)) || (a.first - b.first) || (a.name < b.name ? -1 : (a.name > b.name ? 1 : 0)); });
  var ls = [EBS_FORMAT + "\tspieler\tid,name,erster,letzter\t" + ebsTickMinutes()];
  for (var i = 0; i < list.length; i++) { ls.push(list[i].id + "\t" + list[i].name + "\t" + list[i].first + "\t" + list[i].last); }
  return ls.join("\n") + "\n";
}
// Nur ein Gerät: bei gleichem (id,name) gilt der lokale Stand für "letzter", "erster" ist das Minimum
function ebsMergePlayers(local, remote) {
  var map = {}, i, a;
  a = ebsPlayersParse(remote);
  for (i = 0; i < a.length; i++) { map[a[i].id + "\t" + a[i].name] = a[i]; }
  a = ebsPlayersParse(local);
  for (i = 0; i < a.length; i++) {
    var k = a[i].id + "\t" + a[i].name, o = map[k];
    map[k] = o ? { id: a[i].id, name: a[i].name, first: Math.min(o.first, a[i].first), last: a[i].last } : a[i];
  }
  return ebsPlayersJoin(Object.keys(map).map(function(k) { return map[k]; }));
}
// true, wenn sich die Liste geändert hat
function ebsPlayersUpdate(rows, tick) {
  var key = ebsKey("spieler", "");
  var list = ebsPlayersParse(ebsGet(key, "")), changed = false;
  for (var r = 0; r < rows.length; r++) {
    var id = rows[r].id, name = rows[r].name, cur = null, same = null, i;
    for (i = 0; i < list.length; i++) {
      if (list[i].id !== id) { continue; }
      if (list[i].name === name) { same = list[i]; }
    }
    if (same && same.last === "") { continue; }         // Name unverändert
    for (i = 0; i < list.length; i++) {                 // anderen offenen Namen schließen
      if (list[i].id === id && list[i].last === "" && list[i] !== same) { list[i].last = tick; }
    }
    if (same) { same.last = ""; } else { list.push({ id: id, name: name, first: tick, last: "" }); }
    changed = true;
  }
  if (changed || !ebsGet(key, "")) { ebsSet(key, ebsPlayersJoin(list)); }
  return changed;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------
function ebsRootDoc(docOrHtml) {
  try {
    if (typeof docOrHtml === "string") { return new DOMParser().parseFromString(docOrHtml, "text/html"); }
    return docOrHtml || null;
  } catch (e) { return null; }
}
function ebsText(el) { return (el.textContent || "").replace(/[\s ]+/g, " ").replace(/^ | $/g, ""); }
function ebsTables(root) {  // table.liste ohne verschachtelte
  var out = [], all = root.querySelectorAll ? root.querySelectorAll("table.liste") : [];
  for (var i = 0; i < all.length; i++) {
    var p = all[i].parentNode, nested = false;
    while (p && p.nodeType === 1) { if (p.tagName === "TABLE" && /\bliste\b/.test(p.className || "")) { nested = true; break; } p = p.parentNode; }
    if (!nested) { out.push(all[i]); }
  }
  return out;
}

// Gesamtpunktzahl (stats.php?s=userstats): Zeilen "Rang | <a href=profil.php?id=ID>Name</a> | Punkte".
// Rückgabe {rows:[{rank,id,name,points}]} oder null (keine Tabelle, Rangfolge nicht 1..n lückenlos,
// doppelte IDs oder weniger als EBS_MIN_TOP_ROWS Zeilen). Unvollständige Zeilen (abgeschnittener
// Quelltext) werden übersprungen.
function ebsParseTop100(docOrHtml) {
  var root = ebsRootDoc(docOrHtml);
  if (!root) { return null; }
  var tables = ebsTables(root);
  for (var t = 0; t < tables.length; t++) {
    var trs = tables[t].querySelectorAll("tr"), rows = [], seen = {}, bad = false;
    for (var i = 0; i < trs.length; i++) {
      var tds = [], c = trs[i].firstElementChild;
      while (c) { if (c.tagName === "TD") { tds.push(c); } c = c.nextElementSibling; }
      if (tds.length < 3) { continue; }
      var a = tds[1].querySelector("a[href*='profil.php']");
      var idm = a ? /[?&]id=(\d+)/.exec(a.getAttribute("href") || "") : null;
      var rk = /^\d+$/.test(ebsText(tds[0])) ? parseInt(ebsText(tds[0]), 10) : null;
      var pt = ebsText(tds[2]).replace(/^(\d{1,3}(?:\.\d{3})+)$/, function(s) { return s.replace(/\./g, ""); });
      var name = a ? ebsText(a) : "";
      if (!idm || rk === null || !/^\d+$/.test(pt) || !name) { continue; }
      if (seen[idm[1]]) { bad = true; break; }
      seen[idm[1]] = true;
      rows.push({ rank: rk, id: idm[1], name: name, points: pt });
    }
    if (bad || rows.length < EBS_MIN_TOP_ROWS) { continue; }
    var ok = true;
    for (var j = 0; j < rows.length; j++) { if (rows[j].rank !== j + 1) { ok = false; break; } }
    if (ok) { return { rows: rows }; }
  }
  return null;
}
function ebsTop100Data(rows) { return rows.map(function(r) { return r.id + ":" + r.points; }).join(","); }
// Rückweg für Tests und Auswertung: "id:punkte,..." -> [{rank,id,points}]
function ebsTop100Decode(data) {
  return String(data).split(",").map(function(p, i) { var f = p.split(":"); return { rank: i + 1, id: f[0], points: f[1] }; });
}

// Ankaufspreise (shop.php?cat=99): Parser wie ebaParseShopPrices in openEBA 35.4, ohne jQuery.
function ebsStockName(n) { return ("" + n).replace(/[\t\r\n=]/g, "-"); }
function ebsParseDeNumber(v) {
  v = v.replace(/^\s+|\s+$/g, "");
  if (!/^[-+]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(v)) { return null; }
  return parseFloat(v.replace(/\./g, "").replace(",", "."));
}
function ebsParseShopPrices(docOrHtml) {
  var root = ebsRootDoc(docOrHtml);
  if (!root) { return null; }
  var tables = ebsTables(root);
  if (root.nodeType === 1 && root.tagName === "TABLE" && /\bliste\b/.test(root.className || "")) { tables.unshift(root); }
  for (var t = 0; t < tables.length; t++) {
    var order = [], prices = {}, bad = false, trs = tables[t].querySelectorAll("tr");
    for (var i = 0; i < trs.length; i++) {
      var tds = [], c = trs[i].firstElementChild;
      while (c) { if (c.tagName === "TD") { tds.push(c); } c = c.nextElementSibling; }
      if (tds.length < 2) { continue; }
      var name = ebsText(tds[0]);
      var m = /^([\d.]+,\d{1,2})\s*€$/.exec(ebsText(tds[1]));
      var v = m ? ebsParseDeNumber(m[1]) : null;
      if (!name || v === null) { bad = true; continue; }
      name = ebsStockName(name);
      if (!prices.hasOwnProperty(name)) { order.push(name); }
      prices[name] = Math.round(v * 100);
    }
    if (order.length && !bad) { return { order: order, prices: prices }; }
  }
  return null;
}
function ebsShopData(parsed) {
  return parsed.order.slice().sort().map(function(n) { return n + "=" + parsed.prices[n]; }).join("\t");
}

// ---------------------------------------------------------------------------
// Erfassen
// ---------------------------------------------------------------------------
// true, wenn eine neue Zeile geschrieben wurde
function ebsRecordTop100(parsed, tick) {
  if (!parsed || !parsed.rows || !parsed.rows.length) { return false; }
  var wrote = ebsSeriesAdd(ebsKey("top100"), "top100", "id:punkte", tick, ebsTop100Data(parsed.rows));
  if (wrote) {
    ebsPlayersUpdate(parsed.rows, tick);
    var s = ebsStatusGet(); s.top100Tick = tick; ebsStatusSet(s);
  }
  return wrote;
}
function ebsRecordShop(parsed, tick) {
  if (!parsed) { return false; }
  var wrote = ebsSeriesAdd(ebsKey("shoppreise"), "shoppreise", "cent", tick, ebsShopData(parsed));
  if (wrote) { var s = ebsStatusGet(); s.shopTick = tick; ebsStatusSet(s); }
  return wrote;
}

// Module für weitere Seiten. Schnittstelle:
//   id, label           Anzeige im Status
//   page                Seitenkennung für das Fertig-Signal (data-ebs-done / data-ebs-error)
//   matchPage(loc)      gehört die aktuelle Seite dazu?
//   parse(doc)          Seiteninhalt -> Datenobjekt oder null (nichts erfinden)
//   record(data, tick)  speichern, true wenn neu geschrieben
//   keys()              GM-Schlüssel/Dateinamen (ohne .tsv), die abgeglichen werden
//   implemented         false = nur Platzhalter
var EBS_MODULES = [
  {
    id: "top100", page: "top100", label: "Top 100 Gesamtpunkte", implemented: true,
    matchPage: function(loc) { return /\/stats\.php$/.test(loc.pathname) && /(^|[?&])s=userstats(&|$)/.test(loc.search); },
    parse: ebsParseTop100, record: ebsRecordTop100,
    keys: function() { return [ebsKey("top100"), ebsKey("spieler")]; }
  },
  {
    id: "shoppreise", page: "shopprice", label: "Ankaufspreise", implemented: true,
    matchPage: function(loc) { return /\/shop\.php$/.test(loc.pathname) && /(^|[?&])cat=99(&|$)/.test(loc.search); },
    parse: ebsParseShopPrices, record: ebsRecordShop,
    keys: function() { return [ebsKey("shoppreise")]; }
  },
  {
    // TODO: Quelltext der Kleinanzeigen-Seiten fehlt noch. Erst wenn er vorliegt: matchPage (URL),
    // parse (Angebote anderer Spieler: Anbieter, Gegenstand, Menge, Preis, ...), record (Datenformat
    // festlegen, Schlüssel ebs_kleinanzeigen_<srv>) und keys(). Bis dahin erfasst das Modul nichts.
    id: "kleinanzeigen", page: "kleinanzeigen", label: "Kleinanzeigen", implemented: false,
    matchPage: function() { return false; },
    parse: function() { return null; },
    record: function() { return false; },
    keys: function() { return []; }
  }
];

// Fertig-Signal für den Rundgang (eba-browser): erst nach dem Speichern im GM-Speicher setzen.
// data-ebs-done="<seitenkennung>" bei Erfolg (auch wenn der Tick schon erfasst war),
// data-ebs-error="<seitenkennung>" bei Parserfehler. Der WebDAV-Abgleich läuft danach weiter.
function ebsSignal(kind, page) {
  try { document.documentElement.setAttribute("data-ebs-" + kind, page); } catch (e) { /* egal */ }
}

// Seite passiv erfassen. Rückgabe: Liste der Modul-IDs, die neu geschrieben haben.
function ebsCapturePage() {
  var wrote = [];
  for (var i = 0; i < EBS_MODULES.length; i++) {
    var m = EBS_MODULES[i];
    if (!m.implemented || !m.matchPage(location)) { continue; }
    var data = null;
    try { data = m.parse(document); } catch (e) { data = null; }
    if (!data) { ebsLogError(m.id + ": Seite nicht lesbar"); ebsSignal("error", m.page); continue; }
    var tick = ebsCaptureTick();
    if (m.record(data, tick)) { wrote.push(m.id); }
    ebsReport("ebs_" + m.page + "_last_tick", tick);
    ebsSignal("done", m.page);
  }
  return wrote;
}

// Kennzahl an den Status-Sidecar des eba-browser (POST /m, Bearer-Token). Das Token steht nur im
// GM-Speicher dieses Browserprofils (ebs_status_token), nie im Skript. Ohne Token: nichts senden.
// Schlüssel ^[a-z0-9_.-]{1,40}$, Wert Zahl oder kurzer String.
var EBS_STATUS_URL = "http://status:8080/m";
function ebsReport(key, value) {
  var tok = ebsGet("ebs_status_token", "");
  if (!tok || !/^[a-z0-9_.-]{1,40}$/.test(key)) { return false; }
  try {
    GM_xmlhttpRequest({ method: "POST", url: EBS_STATUS_URL, timeout: 5000,
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
      data: JSON.stringify({ key: key, value: value }) });
    return true;
  } catch (e) { return false; }
}

// ---------------------------------------------------------------------------
// WebDAV (Nextcloud-Ordner wie openEBA, eigene Zugangsdaten ebs_dav_*, Dateien ebs_*.tsv)
// ---------------------------------------------------------------------------
function ebsDavConf() {
  var url = String(ebsGet("ebs_dav_url", "")).replace(/^\s+|\s+$/g, "");
  if (url && url.charAt(url.length - 1) !== "/") { url += "/"; }
  return { url: url, user: ebsGet("ebs_dav_user", ""), pass: ebsGet("ebs_dav_pass", "") };
}
function ebsDavConfigured() { var c = ebsDavConf(); return /^https?:\/\/[^\/]+/i.test(c.url) && c.user !== ""; }
function ebsDavAuth(user, pass) { return "Basic " + btoa(unescape(encodeURIComponent(user + ":" + pass))); }
function ebsHdr(raw, name) {
  var re = new RegExp("^" + name + ":[ \\t]*(.*?)[ \\t]*$", "gim"), m, e = "";
  while ((m = re.exec(raw || "")) !== null) { e = m[1]; }
  return e;
}
// ETag wie in openEBA: OC-ETag bevorzugt, ohne W/, Anführungszeichen und -gzip, wieder in Anführungszeichen
function ebsEtag(raw) {
  var e = ebsHdr(raw, "oc-etag") || ebsHdr(raw, "etag");
  e = e.replace(/^\s+|\s+$/g, "").replace(/^W\//i, "").replace(/^"(.*)"$/, "$1").replace(/-gzip$/, "");
  return e === "" ? "" : '"' + e + '"';
}
function ebsDavRequest(method, url, headers, body, cb) {
  var c = ebsDavConf();
  var h = { "Authorization": ebsDavAuth(c.user, c.pass), "Accept-Encoding": "identity", "Cache-Control": "no-cache", "Pragma": "no-cache" };
  for (var k in headers) { if (headers.hasOwnProperty(k)) { h[k] = headers[k]; } }
  if (method === "PUT") { h["Content-Type"] = "text/plain; charset=utf-8"; }
  var called = false, done = function(r) { if (!called) { called = true; cb(r); } };
  try {
    GM_xmlhttpRequest({
      method: method, url: url, headers: h, data: body, anonymous: true, nocache: true, timeout: EBS_DAV_TIMEOUT,
      overrideMimeType: "text/plain; charset=utf-8",
      onload: function(r) { done({ status: r.status, body: r.responseText || "", etag: ebsEtag(r.responseHeaders) }); },
      onerror: function() { done({ status: 0, body: "", etag: "" }); },
      ontimeout: function() { done({ status: 0, body: "", etag: "" }); }
    });
  } catch (e) { done({ status: 0, body: "", etag: "" }); }
}
function ebsHash(s) { var h = 5381; for (var i = 0; i < s.length; i++) { h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; } return s.length + ":" + h; }
function ebsMergeFor(key, local, remote) {
  return /^ebs_spieler_/.test(key) ? ebsMergePlayers(local, remote) : ebsMergeSeries(local, remote);
}

// Eine Datei abgleichen: GET, mischen, bei Änderung PUT mit If-Match (bzw. If-None-Match: *).
// Bei 412 neu holen, neu mischen, erneut PUT (höchstens EBS_DAV_MAX_TRIES Runden).
// Höchstens ein erfolgreicher PUT je Datei und Tick; unveränderte Dateien werden übersprungen.
// cb(null | "Fehlertext")
function ebsSyncKey(key, cb, attempt) {
  attempt = attempt || 0;
  var local = ebsGet(key, "");
  if (!local) { return cb(null); }
  var wall = ebsWallTick();
  if (attempt === 0 && ebsGet("ebs_dav_sig_" + key, "") === ebsHash(local)) { return cb(null); }  // nichts Neues
  if (ebsGet("ebs_dav_tick_" + key, 0) === wall) { return cb(null); }                              // in diesem Tick schon geschrieben
  var url = ebsDavConf().url + key + ".tsv";
  ebsDavRequest("GET", url, {}, undefined, function(g) {
    if (g.status !== 200 && g.status !== 404) {
      return cb("GET " + key + ".tsv: HTTP " + g.status + (g.status === 401 || g.status === 403 ? " (Anmeldung abgelehnt)" : ""));
    }
    var remote = g.status === 200 ? g.body.replace(/\r/g, "") : null;
    if (remote !== null && /^\s*<(!doctype|html)/i.test(remote)) { return cb("GET " + key + ".tsv: HTML statt Daten"); }
    var merged = ebsMergeFor(key, local, remote === null ? "" : remote);
    if (merged !== local) { ebsSet(key, merged); }
    if (remote !== null && merged === remote) { ebsSet("ebs_dav_sig_" + key, ebsHash(merged)); return cb(null); }
    var ph = remote === null ? { "If-None-Match": "*" } : (g.etag ? { "If-Match": g.etag } : {});
    ebsDavRequest("PUT", url, ph, merged, function(p) {
      if (p.status >= 200 && p.status < 300) {
        ebsSet("ebs_dav_sig_" + key, ebsHash(merged));
        ebsSet("ebs_dav_tick_" + key, wall);
        return cb(null);
      }
      if (p.status === 412 && attempt + 1 < EBS_DAV_MAX_TRIES) { return ebsSyncKey(key, cb, attempt + 1); }
      if (p.status === 412) { return cb("PUT " + key + ".tsv: 412 (Datei ändert sich zugleich), neuer Versuch später"); }
      if ((p.status === 404 || p.status === 409) && remote === null) { return cb("PUT " + key + ".tsv: Zielordner fehlt (HTTP " + p.status + ")"); }
      return cb("PUT " + key + ".tsv: HTTP " + p.status);
    });
  });
}
// Alle Dateien nacheinander; bei Anmeldefehler abbrechen. cb(anzahlFehler | -1 wenn nicht konfiguriert)
function ebsSyncAll(cb) {
  cb = cb || function() {};
  if (!ebsDavConfigured()) { return cb(-1); }
  var keys = [];
  EBS_MODULES.forEach(function(m) { m.keys().forEach(function(k) { if (keys.indexOf(k) < 0) { keys.push(k); } }); });
  var errs = [], i = 0;
  var next = function() {
    if (i >= keys.length) {
      var s = ebsStatusGet(); s.syncMs = Date.now(); s.syncOk = errs.length === 0; s.syncErr = errs.length ? errs[0] : ""; ebsStatusSet(s);
      return cb(errs.length);
    }
    ebsSyncKey(keys[i++], function(err) {
      if (err) { errs.push(err); ebsLogError(err); if (/Anmeldung abgelehnt/.test(err)) { i = keys.length; } }
      next();
    });
  };
  next();
}

// ---------------------------------------------------------------------------
// Statusüberblick und Einstellungsdialog
// ---------------------------------------------------------------------------
function ebsSeriesInfo(key) {
  var t = ebsGet(key, ""), sp = ebsSplitSeries(t), n = Object.keys(sp.rows).length, last = ebsSeriesLastTick(t);
  return n ? ("letzter Tick " + ebsFmtTime(last) + " (" + last + "), " + n + " Ticks") : "noch nichts erfasst";
}
function ebsStatusLines() {
  var s = ebsStatusGet(), L = [];
  L.push("Server: " + (ebsIsSpeed() ? "Speedserver" : "Normalserver") + ", Tick " + ebsTickMinutes() + " min");
  L.push("Top 100: " + ebsSeriesInfo(ebsKey("top100")));
  L.push("Spieler: " + ebsPlayersParse(ebsGet(ebsKey("spieler"), "")).length + " Einträge");
  L.push("Ankaufspreise: " + ebsSeriesInfo(ebsKey("shoppreise")));
  L.push("Kleinanzeigen: nicht implementiert (Quelltext fehlt)");
  L.push("Status-Sidecar: " + (ebsGet("ebs_status_token", "") ? "Token gesetzt" : "kein Token (keine Meldung)"));
  if (!ebsDavConfigured()) { L.push("WebDAV: nicht eingerichtet"); }
  else if (!s.syncMs) { L.push("WebDAV: eingerichtet, noch kein Abgleich"); }
  else { L.push("WebDAV: letzter Abgleich " + ebsFmtTime(Math.floor(s.syncMs / 60000)) + ", " + (s.syncOk ? "ok" : "Fehler: " + (s.syncErr || "")) ); }
  var e = (s.errors || []).slice(-5);
  if (e.length) { L.push("Letzte Fehler:"); e.forEach(function(x) { L.push("  " + ebsFmtTime(Math.floor(x.ms / 60000)) + " " + x.msg); }); }
  else { L.push("Fehler: keine"); }
  return L;
}

function ebsEl(tag, props, text) {
  var el = document.createElement(tag), k;
  for (k in (props || {})) { if (props.hasOwnProperty(k)) { el.setAttribute(k, props[k]); } }
  if (text !== undefined) { el.textContent = text; }
  return el;
}
function ebsCloseDialog() { var d = document.getElementById("ebs_dialog"); if (d && d.parentNode) { d.parentNode.removeChild(d); } }
function ebsOpenDialog() {
  ebsCloseDialog();
  var c = ebsDavConf();
  var wrap = ebsEl("div", { id: "ebs_dialog", style: "position:fixed;left:0;top:0;width:100%;height:100%;background:rgba(0,0,0,.45);z-index:2147483000;overflow:auto" });
  var box = ebsEl("div", { style: "background:#fff;color:#000;max-width:560px;margin:30px auto;padding:14px 18px;border:2px solid #3aab54;font:13px sans-serif;text-align:left" });
  box.appendChild(ebsEl("h3", { style: "margin:0 0 8px" }, "openEBA-Statistik " + ebsScriptVersion()));
  var field = function(label, id, type, val, ph) {
    var p = ebsEl("p", { style: "margin:6px 0" });
    p.appendChild(ebsEl("label", { "for": id, style: "display:block" }, label));
    var i = ebsEl("input", { id: id, type: type, style: "width:100%;box-sizing:border-box", autocomplete: "off" });
    if (val) { i.value = val; }
    if (ph) { i.setAttribute("placeholder", ph); }
    p.appendChild(i); box.appendChild(p);
  };
  field("WebDAV-Ordner (URL, mit Nextcloud-Ordner)", "ebs_f_url", "text", c.url);
  field("Benutzer", "ebs_f_user", "text", c.user);
  field("App-Passwort", "ebs_f_pass", "password", "", c.pass ? "(gespeichert, leer lassen zum Behalten)" : "");
  field("Status-Token (optional, Sidecar des eba-browser)", "ebs_f_token", "password", "", ebsGet("ebs_status_token", "") ? "(gespeichert, leer lassen zum Behalten)" : "");
  var p2 = ebsEl("p", { style: "margin:6px 0" });
  var cb2 = ebsEl("input", { id: "ebs_f_clear", type: "checkbox" });
  p2.appendChild(cb2); p2.appendChild(ebsEl("label", { "for": "ebs_f_clear" }, " Zugangsdaten (WebDAV, Token) beim Speichern löschen"));
  box.appendChild(p2);
  var pre = ebsEl("pre", { id: "ebs_status", style: "background:#f3f3f3;padding:6px;white-space:pre-wrap;margin:8px 0" }, ebsStatusLines().join("\n"));
  box.appendChild(pre);
  var btns = ebsEl("p", { style: "margin:6px 0" });
  var bSave = ebsEl("button", { id: "ebs_b_save", type: "button" }, "Speichern");
  var bSync = ebsEl("button", { id: "ebs_b_sync", type: "button", style: "margin-left:6px" }, "Jetzt abgleichen");
  var bClose = ebsEl("button", { id: "ebs_b_close", type: "button", style: "margin-left:6px" }, "Schließen");
  var refresh = function() { pre.textContent = ebsStatusLines().join("\n"); };
  bSave.onclick = function() { ebsSaveDialog(); refresh(); };
  bSync.onclick = function() { ebsSaveDialog(); pre.textContent = "Abgleich läuft ..."; ebsSyncAll(function() { refresh(); }); };
  bClose.onclick = ebsCloseDialog;
  btns.appendChild(bSave); btns.appendChild(bSync); btns.appendChild(bClose);
  box.appendChild(btns);
  wrap.appendChild(box); document.body.appendChild(wrap);
}
function ebsSaveDialog() {
  var g = function(id) { return document.getElementById(id); };
  if (g("ebs_f_clear").checked) {
    ebsSet("ebs_dav_url", ""); ebsSet("ebs_dav_user", ""); ebsSet("ebs_dav_pass", ""); ebsSet("ebs_status_token", "");
    g("ebs_f_clear").checked = false; g("ebs_f_url").value = ""; g("ebs_f_user").value = "";
  } else {
    ebsSet("ebs_dav_url", g("ebs_f_url").value.replace(/^\s+|\s+$/g, ""));
    ebsSet("ebs_dav_user", g("ebs_f_user").value);
    if (g("ebs_f_pass").value !== "") { ebsSet("ebs_dav_pass", g("ebs_f_pass").value); g("ebs_f_pass").value = ""; }
  }
  if (g("ebs_f_token").value !== "") { ebsSet("ebs_status_token", g("ebs_f_token").value); g("ebs_f_token").value = ""; }
}
function ebsScriptVersion() {
  try { if (typeof GM_info !== "undefined" && GM_info && GM_info.script && GM_info.script.version) { return String(GM_info.script.version); } } catch (e) { /* egal */ }
  return "0.1";
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
function ebsInit() {
  try { GM_registerMenuCommand("openEBA-Statistik: Einstellungen und Status", ebsOpenDialog); } catch (e) { /* ohne Menü weiterlaufen */ }
  ebsCapturePage();
  ebsSyncAll();   // asynchron, nach dem Fertig-Signal
}
if (EBS_HOST_OK) { ebsInit(); }
