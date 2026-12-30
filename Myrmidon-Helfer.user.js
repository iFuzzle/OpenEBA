// ==UserScript==
// @name           Myrmidon-Helfer
// @namespace      Myrmidon
// @description    Zeichnet für Myrmidon jeden Tick vollständig auf. Nur für eine dauerhaft laufende Browser-Instanz
// @version        0.1.0
// @match          *://eatenbyants.de/*
// @match          *://*.eatenbyants.de/*
// @exclude        *://forum.eatenbyants.de/*
// @noframes
// @grant          GM_getValue
// @grant          GM_setValue
// @grant          GM_listValues
// @grant          GM_deleteValue
// @grant          GM_xmlhttpRequest
// @grant          GM_registerMenuCommand
// @connect        status
// @connect        *
// ==/UserScript==

// Gebaut aus src/ mit bauen.js. Bitte nicht von Hand ändern.
(() => {
"use strict";
// kern/00_json.js
const JSON = ((echt) => {
  const text = (w) => {
    if (w === null || typeof w !== "object") return echt.stringify(w);
    const teile = [];
    if (Array.isArray(w)) { for (const x of w) teile.push(text(x) || "null"); return "[" + teile.join(",") + "]"; }
    for (const k of Object.keys(w)) { const t = text(w[k]); if (t !== undefined) teile.push(echt.stringify(k) + ":" + t); }
    return "{" + teile.join(",") + "}";
  };
  return { parse: (s) => echt.parse(s), stringify: (w) => ([].toJSON ? text(w) : echt.stringify(w)) };
})(globalThis.JSON);
// kern/10_manager.js
const Manager = (() => {
  const lies = (k, std) => { const v = GM_getValue(k, std); return v === undefined ? std : v; };
  const setze = (k, v) => GM_setValue(k, v);
  const loesche = (k) => GM_deleteValue(k);
  const alle = () => GM_listValues();
  let alt = false;
  window.addEventListener("pageshow", (ev) => { if (ev.persisted) alt = true; });
  const veraltet = () => alt;
  const kopfLeser = (roh) => (name) => {
    let wert = "";
    for (const zeile of String(roh || "").split(/\r?\n/)) {
      const i = zeile.indexOf(":");
      if (i > 0 && zeile.slice(0, i).trim().toLowerCase() === name.toLowerCase()) wert = zeile.slice(i + 1).trim();
    }
    return wert;
  };
  const anfrage = ({ methode = "GET", url, kopf, koerper, zeit = 20000, zeichen = "utf-8", fremd = false, umleitung }) => new Promise((ok, nein) => {
    const fehler = (art, text) => { clearTimeout(notbremse); nein(Object.assign(new Error(text), { art })); };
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
  const menue = (titel, fn) => { if (typeof GM_registerMenuCommand === "function") GM_registerMenuCommand(titel, fn); };
  const version = (typeof GM_info !== "undefined" && GM_info && GM_info.script && GM_info.script.version) || "unbekannt";
  return { lies, setze, loesche, alle, veraltet, anfrage, menue, version };
})();
// kern/20_dom.js
const Dom = (() => {
  const eins = (sel, w) => (w || document).querySelector(sel);
  const alle = (sel, w) => [...(w || document).querySelectorAll(sel)];
  const text = (el) => ((el && el.textContent) || "").replace(/\s+/g, " ").trim();
  const mitText = (sel, gesucht, w) => alle(sel, w).filter((el) => (typeof gesucht === "string" ? text(el).includes(gesucht) : text(el).search(gesucht) >= 0));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const gebaut = new WeakSet();
  const eigen = (knoten) => {
    for (let n = knoten; n; n = n.parentNode) {
      if (gebaut.has(n)) return true;
      if (n.nodeType === 1 && n.hasAttribute("data-myr-huelle")) return false;
    }
    return false;
  };
  const bau = (tag, attr, ...kinder) => {
    const el = document.createElement(tag), a = attr || {};
    for (const [k, v] of Object.entries(a)) {
      if (v == null || v === false || k === "value") continue;
      if (typeof v === "function" && k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kinder.flat(Infinity).filter((k) => k != null && k !== false && k !== true));
    if (a.value != null) { if ("value" in el) el.value = a.value; if (/^(option|input|button|li)$/i.test(tag)) el.setAttribute("value", a.value); }
    if (!el.hasAttribute("data-myr-huelle")) gebaut.add(el);
    return el;
  };
  const dokument = (html) => new DOMParser().parseFromString(String(html), "text/html");
  const stil = (id, css) => {
    const name = id.startsWith("myr-") ? id : "myr-" + id;
    let el = document.getElementById(name);
    if (!el) { el = bau("style", { id: name }); (document.head || document.documentElement).append(el); }
    if (el.textContent !== css) el.textContent = css;
    return el;
  };
  const auf = (el, typ, sel, fn) => {
    const horch = (ev) => {
      const start = ev.target && (ev.target.nodeType === 1 ? ev.target : ev.target.parentElement);
      const treffer = start && start.closest(sel);
      if (treffer && el.contains(treffer)) fn(ev, treffer);
    };
    el.addEventListener(typ, horch);
    return () => el.removeEventListener(typ, horch);
  };
  const weg = (knoten) => { if (knoten && knoten.parentNode) knoten.parentNode.removeChild(knoten); };
  return { eins, alle, mitText, text, esc, bau, weg, eigen, dokument, stil, auf };
})();
// kern/30_format.js
const Format = (() => {
  const zahl = (n) => typeof n === "number" && Number.isFinite(n);
  const dez = (n, stellen = 1) => {
    if (!zahl(n)) return "–";
    const [ganze, rest] = Math.abs(n).toFixed(stellen).split(".");
    const text = ganze.replace(/\B(?=(\d{3})+$)/g, ".") + (rest ? "," + rest : "");
    return (n < 0 && /[1-9]/.test(text) ? "-" : "") + text;
  };
  const ganz = (n) => (zahl(n) ? dez(Math.trunc(n), 0) : "–");
  const prozent = (x, stellen = 1) => {
    if (!zahl(x)) return "–";
    const f = 10 ** stellen, w = Math.floor(Math.abs(x) * f + 1e-6) / f;
    return (x < 0 && w ? "-" : "") + String(w).replace(".", ",");
  };
  const euro = (cent) => (zahl(cent) ? dez(cent / 100, 2) + " €" : "–");
  const leseZahl = (s) => {
    if (typeof s === "number") return zahl(s) ? s : null;
    const m = /^([+\-−]?)(\d[\d.,]*)\s*(?:%|€|EUR|k?g|c?m|s)?$/i.exec(String(s == null ? "" : s).replace(/\s+/g, " ").trim());
    if (!m) return null;
    let z = m[2];
    if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(z) && !/^0\.\d{3}/.test(z)) z = z.replace(/\./g, "").replace(",", ".");
    else if (!/^\d+\.\d+$/.test(z)) return null;
    return m[1] && m[1] !== "+" ? -Number(z) : Number(z);
  };
  const summe = (liste, wert = (x) => x) => { let s = 0; for (const x of liste) s += wert(x); return s; };
  const leseEuro = (s) => { const w = leseZahl(s); return w === null ? null : Math.round(w * 100); };
  return { ganz, dez, prozent, euro, summe, leseZahl, leseEuro };
})();
// kern/40_seite.js
const Seite = (() => {
  const serverVon = (host) => (/^speed\.eatenbyants\.de$/i.test(host) ? "s" : /^(www\.)?eatenbyants\.de$/i.test(host) ? "n" : null);
  const bestimme = (doc, adresse) => {
    const url = new URL(adresse, location.href), wert = (k) => url.searchParams.get(k) || "";
    const cat = /^\d+$/.test(wert("cat")) ? Number(wert("cat")) : null;
    let id = /^\d+$/.test(wert("id")) ? wert("id") : null;
    const titel = Dom.alle("h1,h2,h3", doc).map(Dom.text), hat = (re) => titel.some((t) => re.test(t));
    const feld = (name, w) => !!Dom.eins(`#main input[type="hidden"][name="${name}"][value="${w}"]`, doc);
    const da = (sel) => !!Dom.eins(sel, doc);
    const offenImMenue = (re) => Dom.alle("a > b", doc).some((b) => re.test(b.parentElement.getAttribute("href") || ""));
    const arten = {
      index: () => "start",
      profil: () => "profil",
      message: () => (hat(/: Posteingang$/) ? "posteingang" : hat(/^private Nachricht$/i) ? "nachricht" : "andere"),
      stats: () => (offenImMenue(/[?&]s=serverstats\b/) || wert("s") === "serverstats" || Dom.mitText("#main td", /^Dauer des letzten Tick/, doc).length ? "statistik-server" : "statistik"),
      lexikon: () => (cat === 4 || (cat === null && Dom.mitText("table.liste td", /^Futterart:/, doc).length) ? "lexikon-futter" : "lexikon"),
      shop: () => (cat === 99 || feld("action", "askshop") ? "ankauf" : "shop"),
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
  const istAngemeldet = (doc) => !!Dom.eins("#status a[href*='logout.php'], #status a[href*='profil.php?id=']", doc);
  const hier = bestimme(document, location.href);
  return {
    server: serverVon(location.hostname), ...hier, bestimme,
    ist: (...arten) => arten.includes(hier.art),
    angemeldet: istAngemeldet(document), istAngemeldet,
    get eigene() {
      const m = location.pathname === "/lexikon.php" && /^#myrmidon:(.+)$/.exec(location.hash);
      if (!m) return null;
      const [name, ...teile] = m[1].split(":").map((t) => { try { return decodeURIComponent(t); } catch { return t; } });
      return { name, teile: teile.filter(Boolean) };
    }
  };
})();
// kern/50_zeit.js
const Zeit = (() => {
  const MINUTE = 60000, STUNDE = 60 * MINUTE, TAG = 24 * STUNDE;
  const zwei = (n) => String(n).padStart(2, "0");
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric" });
  const gemerkt = new Map();
  const versatzUm = (ms) => {
    const stunde = Math.floor(ms / STUNDE);
    let v = gemerkt.get(stunde);
    if (v === undefined) {
      const p = {};
      for (const { type, value } of fmt.formatToParts(new Date(stunde * STUNDE))) p[type] = Number(value);
      v = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24) - stunde * STUNDE;
      if (gemerkt.size > 5000) gemerkt.clear();
      gemerkt.set(stunde, v);
    }
    return v;
  };
  const berlin = (ms) => {
    const d = new Date(ms + versatzUm(ms));
    return { j: d.getUTCFullYear(), m: d.getUTCMonth() + 1, t: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), s: d.getUTCSeconds(), wt: d.getUTCDay() };
  };
  const vonBerlin = ({ j, m, t, h = 0, min = 0, s = 0 }, nahe) => {
    const w = Date.UTC(j, m - 1, t, h, min, s);
    const moeglich = [w - versatzUm(w - 3 * STUNDE), w - versatzUm(w + 3 * STUNDE)];
    const echt = moeglich.filter((e) => e + versatzUm(e) === w);
    if (!echt.length) return moeglich[0];
    return nahe === undefined ? Math.min(...echt) : echt.sort((a, b) => Math.abs(a - nahe) - Math.abs(b - nahe))[0];
  };
  const tag = (ms) => { const b = berlin(ms); return Date.UTC(b.j, b.m - 1, b.t) / TAG; };
  const MONATE = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const ausSeite = (doc) => {
    for (const skript of Dom.alle("script", doc)) {
      const f = /\bcurrenttime\s*=\s*(['"])\s*([A-Za-z]+)\s+(\d{1,2})\s*,\s*(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*\1/.exec(skript.textContent);
      if (!f) continue;
      const z = { j: +f[4], m: MONATE.indexOf(f[2].toLowerCase()) + 1, t: +f[3], h: +f[5], min: +f[6], s: +f[7] };
      const probe = new Date(Date.UTC(z.j, z.m - 1, z.t));
      if (!z.m || probe.getUTCDate() !== z.t || z.h > 23 || z.min > 59 || z.s > 59) continue;
      return vonBerlin(z, Date.now());
    }
    return null;
  };
  const geladen = ausSeite(document);
  let versatz = geladen === null ? null : geladen - Date.now();
  const ausFusszeile = () => {
    const f = /(\d+):(\d+):(\d+)/.exec(Dom.text(document.getElementById("servertime")));
    if (!f) return null;
    const jetztPc = Date.now(), b = berlin(jetztPc);
    const daneben = ((+f[1] - b.h) * 3600 + (+f[2] - b.min) * 60 + (+f[3] - b.s)) * 1000;
    return jetztPc + ((daneben + TAG / 2) % TAG + TAG) % TAG - TAG / 2;
  };
  const lies = () => (versatz === null ? ausFusszeile() : Date.now() + versatz);
  const jetzt = () => { const z = lies(); return z === null ? Date.now() : z; };
  const sicher = () => lies() !== null;
  const stelle = (doc) => { const z = ausSeite(doc); if (z !== null) versatz = z - Date.now(); return z; };
  const SPIELRAUM = 20000, OHNE_MESSUNG = 60000;
  const minuten = Seite.server === "s" ? 12 : 60;
  const dauerSchluessel = "myr:geraet:tickdauer:" + Seite.server;
  const rechenzeit = (nr) => {
    const [seit, ms] = String(Manager.lies(dauerSchluessel, "")).split("|").map(Number);
    return ms > 0 && Math.abs(nr - seit) <= 3 * minuten ? ms : Math.max(ms || 0, OHNE_MESSUNG);
  };
  const tick = (ms = jetzt()) => {
    const beginn = Math.floor(ms / (minuten * MINUTE)) * minuten * MINUTE, nr = beginn / MINUTE;
    const fertigAb = beginn + rechenzeit(nr) + SPIELRAUM;
    return { nr, minuten, beginn, fertig: ms >= fertigAb, fertigAb };
  };
  const setzeTickdauer = (ms) => { if (ms > 0 && ms < minuten * MINUTE / 2) Manager.setze(dauerSchluessel, tick().nr + "|" + Math.round(ms)); };
  const gut = (ms) => typeof ms === "number" && Number.isFinite(ms);
  const uhr = (b) => zwei(b.h) + ":" + zwei(b.min);
  const text = (ms) => { if (!gut(ms)) return "–"; const b = berlin(ms); return zwei(b.t) + "." + zwei(b.m) + "." + b.j + " " + uhr(b); };
  const kurz = (ms) => {
    if (!gut(ms)) return "–";
    const b = berlin(ms), heute = jetzt(), wort = { "-1": "gestern", 0: "heute", 1: "morgen" }[tag(ms) - tag(heute)];
    return (wort || zwei(b.t) + "." + zwei(b.m) + "." + (b.j === berlin(heute).j ? "" : b.j)) + " " + uhr(b);
  };
  const leseDauer = (s) => { const f = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(String(s == null ? "" : s).trim()); return f ? ((+f[1] * 60 + +f[2]) * 60 + +f[3]) * 1000 : null; };
  const dauer = (ms) => {
    if (!gut(ms)) return "–";
    const s = Math.round(Math.abs(ms) / 1000);
    return (ms < 0 && s ? "-" : "") + Math.floor(s / 3600) + ":" + zwei(Math.floor(s / 60) % 60) + ":" + zwei(s % 60);
  };
  return { jetzt, sicher, geladen, ausSeite, stelle, tick, setzeTickdauer, berlin, vonBerlin, tag, text, kurz, leseDauer, dauer };
})();
// kern/60_option.js
const Option = (() => {
  const OPT = "myr:opt:", FELD = "myr:feld:";
  const an = (schluessel) => Manager.lies(OPT + schluessel, false) === true;
  const setze = (schluessel, wahr) => Manager.setze(OPT + schluessel, !!wahr);
  const feld = (schluessel) => String(Manager.lies(FELD + schluessel, ""));
  const setzeFeld = (schluessel, text) => Manager.setze(FELD + schluessel, String(text == null ? "" : text));
  const zeilen = (schluessel) => feld(schluessel).split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  return { an, setze, feld, setzeFeld, zeilen };
})();
// kern/65_meldung.js
const Meldung = (() => {
  const CSS = `#myr-meldung{position:fixed;right:8px;bottom:8px;z-index:99999;box-sizing:border-box;width:max-content;max-width:min(340px,calc(100vw - 16px));
max-height:50vh;overflow:auto;padding:8px 10px;background:var(--m-grund,#0e2415);color:var(--m-text,#e6f5ea);border:1px solid var(--m-linie,#2a6a3a);border-radius:6px;
font:13px/1.4 sans-serif;text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.4)}
#myr-meldung[hidden],#myr-meldung [hidden]{display:none}
#myr-meldung p,#myr-meldung ul{margin:0 0 4px;padding:0;list-style:none}
#myr-meldung .myr-m-kopf{color:var(--m-schlecht,#ff8a7a);font-weight:bold}
#myr-meldung .myr-m-aufgaben{margin:0;font-size:12px;color:var(--m-leise,#9cc9a8)}
#myr-meldung .myr-m-zu{float:right;margin:-4px -6px 0 8px;min-width:28px;min-height:28px;padding:0;border:0;background:none;color:inherit;font-size:18px;line-height:1;cursor:pointer}
#myr-meldung summary{cursor:pointer;color:var(--m-link,#8fe3a4)}
#myr-meldung textarea{box-sizing:border-box;width:300px;max-width:100%;height:110px;margin-top:4px;background:var(--m-tief,#0b1c11);color:inherit;border:1px solid var(--m-linie,#2a6a3a);font:11px/1.35 monospace}
@media (max-width:959px){#myr-meldung .myr-m-zu{min-width:40px;min-height:40px}#myr-meldung textarea{font-size:16px}}`;
  const fehlerListe = new Map();  // wo -> {anzahl, zeit, technisch, still}, nur diese Seite
  const hinweise = new Map();     // Text -> Uhr zum Ausblenden oder null
  const RUHE = "myr:geraet:ruhe", SITZUNG = "myr-fehler";
  const ruhig = () => {
    const [tag, ...stellen] = String(Manager.lies(RUHE, "")).split("\n");
    return Number(tag) === Zeit.tag(Zeit.jetzt()) ? stellen : [];
  };
  const beruhige = (stellen) => Manager.setze(RUHE, [Zeit.tag(Zeit.jetzt()), ...new Set([...ruhig(), ...stellen])].join("\n"));
  const sitzung = () => { try { return JSON.parse(sessionStorage.getItem(SITZUNG)) || []; } catch { return []; } };
  let gesamt = null;
  const merke = (wo) => {
    gesamt = gesamt || sitzung();
    let e = gesamt.find((x) => x.wo === wo);
    if (!e) { e = { wo, anzahl: 0, zeit: 0 }; gesamt.push(e); if (gesamt.length > 30) gesamt.shift(); }
    e.anzahl++; e.zeit = Zeit.jetzt();
  };
  const liste = () => (gesamt || sitzung()).map((x) => ({ ...x }));
  const ohneGeheimes = (s) => s.replace(/\/\/[^/@\s]+@/g, "//").replace(/([?&](?:id|antid|itemid)=)\d+/g, "$1…");
  const technisch = (err) => {
    const kopf = err && err.message ? (err.name || "Fehler") + ": " + err.message : String(err === undefined ? "ohne Angabe" : err);
    const spur = String((err && err.stack) || "").split("\n").filter((z) => z.trim() && !z.includes(err.message)).slice(0, 5).map((z) => z.trim().replace(/\(?\S*\/(?=[^/]*:\d+:\d+)/, "("));
    return ohneGeheimes([kopf, ...spur].join("\n  "));
  };
  const aufgaben = new Map();     // id -> {titel, stand: geplant | laeuft | ok | fehler, fertig, anzahl, fehler}
  let fertigUhr = null;
  const offen = (a) => a.stand === "geplant" || a.stand === "laeuft";
  const eineOffen = () => [...aufgaben.values()].some(offen);
  const aufgabenText = () => {
    const alle = [...aufgaben.values()], laeuft = alle.filter((a) => a.stand === "laeuft"), wartet = alle.filter((a) => a.stand === "geplant");
    if (!alle.length) return "";
    const kaputt = alle.filter((a) => a.stand === "fehler").length;
    if (!laeuft.length && !wartet.length) return "Myrmidon: fertig" + (kaputt ? " · " + kaputt + " Fehler" : "");
    return ["Myrmidon " + (alle.length - laeuft.length - wartet.length) + "/" + alle.length,
      laeuft.map((a) => a.titel + (a.anzahl > 1 ? " " + a.fertig + "/" + a.anzahl : " …")).join(", "),
      wartet.length ? "noch: " + wartet.map((a) => a.titel + (a.anzahl > 1 ? " " + (a.anzahl - a.fertig) : "")).join(", ") : ""].filter(Boolean).join(" · ");
  };
  let kasten = null, bestellt = false;
  const zeichneSpaeter = () => {
    if (bestellt) return;
    bestellt = true;
    queueMicrotask(() => { bestellt = false; try { zeichne(); } catch (err) { console.error("Myrmidon:", err); } });
  };
  const schliesse = () => {
    const sichtbar = [...fehlerListe].filter(([, f]) => !f.still);
    sichtbar.forEach(([, f]) => { f.still = true; });
    if (sichtbar.length) beruhige(sichtbar.map(([wo]) => wo));
    hinweise.forEach((uhr) => clearTimeout(uhr));
    hinweise.clear();
    zeichne();
  };
  const teil = (el, neu, bauen) => { if (el.myrStand !== neu) { el.myrStand = neu; el.replaceChildren(...(neu ? bauen() : [])); } };
  const zeichne = () => {
    const sichtbar = [...fehlerListe].filter(([, f]) => !f.still), arbeit = Option.an("abruf_hinweis") ? aufgabenText() : "";
    const leer = !sichtbar.length && !hinweise.size && !arbeit;
    if (!kasten) {
      if (leer || !document.body) return;
      Dom.stil("myr-meldung-stil", CSS);
      kasten = Dom.bau("div", { id: "myr-meldung" }, Dom.bau("button", { type: "button", class: "myr-m-zu", "aria-label": "Meldungen schließen", onclick: schliesse }, "×"),
        Dom.bau("div", { role: "status" }), Dom.bau("div", { role: "status" }), Dom.bau("p", { class: "myr-m-aufgaben" }));
    }
    if (!kasten.isConnected) document.body.append(kasten);
    const [zu, oben, mitte, unten] = kasten.children;
    zu.hidden = !sichtbar.length && !hinweise.size;
    teil(oben, [...hinweise.keys()].join("\n"), () => [...hinweise.keys()].map((text) => Dom.bau("p", {}, text)));
    teil(mitte, sichtbar.map(([wo, f]) => wo + f.anzahl).join("\n"), () => {
      const war = Dom.eins("details", mitte);
      const alles = "Myrmidon " + Manager.version + ", Server " + Seite.server + ", Seite " + Seite.art + "\n" + sichtbar.map(([wo, f]) => wo + " (" + f.anzahl + "×)\n  " + f.technisch).join("\n");
      return [Dom.bau("p", { class: "myr-m-kopf" }, "Das hat nicht geklappt:"),
        Dom.bau("ul", {}, sichtbar.map(([wo, f]) => Dom.bau("li", {}, wo + (f.anzahl > 1 ? " (" + f.anzahl + "×)" : "")))),
        Dom.bau("details", { open: !!(war && war.open) }, Dom.bau("summary", {}, "mehr"),
          Dom.bau("textarea", { readonly: true, "aria-label": "Technische Angaben", value: alles, onfocus: (ev) => ev.target.select() }))];
    });
    teil(unten, arbeit, () => [arbeit]);
    kasten.hidden = leer;
  };
  const fehler = (wo, err) => {
    try {
      merke(wo);
      let f = fehlerListe.get(wo);
      if (!f) {
        f = { anzahl: 0, technisch: technisch(err), still: ruhig().includes(wo) };
        fehlerListe.set(wo, f);
        console.warn("Myrmidon:", wo, err);
      }
      f.anzahl++;
      try { sessionStorage.setItem(SITZUNG, JSON.stringify(gesamt)); } catch { /* voll oder gesperrt: dann nur für diese Seite */ }
      if (!f.still) zeichneSpaeter();
    } catch (e) { console.error("Myrmidon:", e, err); }
  };
  const hinweis = (text, { taeglich = false } = {}) => {
    if (taeglich) { if (ruhig().includes(text)) return; beruhige([text]); }
    clearTimeout(hinweise.get(text));
    hinweise.set(text, taeglich ? null : setTimeout(() => { hinweise.delete(text); zeichneSpaeter(); }, 10000));
    zeichneSpaeter();
  };
  const aufgabe = (id, titel, anzahl = 1) => {
    if (!eineOffen()) aufgaben.clear();
    clearTimeout(fertigUhr);
    let a = aufgaben.get(id);
    if (a && offen(a)) a.anzahl += anzahl;
    else { a = { titel, stand: "geplant", fertig: 0, anzahl, fehler: 0 }; aufgaben.set(id, a); }
    const mit = (fn) => (ok) => { if (!offen(a)) return; fn(ok); zeichneSpaeter(); };
    const griff = {
      start: mit(() => { a.stand = "laeuft"; }),
      schritt: mit((ok) => { a.stand = "laeuft"; a.fertig++; if (ok === false) a.fehler++; }),
      ende: mit((ok) => {
        if (ok === false) a.fehler++;
        a.stand = a.fehler ? "fehler" : "ok";
        if (!eineOffen()) fertigUhr = setTimeout(() => { aufgaben.clear(); zeichneSpaeter(); }, 3000);
      })
    };
    zeichneSpaeter();
    return griff;
  };
  return { fehler, hinweis, aufgabe, liste };
})();
// kern/70_beobachter.js
const Beobachter = (() => {
  const SAMMELN = 50, HOECHSTENS = 5000;
  const rufe = new Set();
  let beobachter = null, uhr = null, pause = SAMMELN, zuletzt = -Infinity;
  const uhren = new Set(["servertime", "headercountdown", "myr-countdown"]);
  const sammleUhren = () => Dom.alle("script").forEach((s) => { for (const f of s.textContent.matchAll(/\btaskcounter\(\s*["']([\w-]+)["']/g)) uhren.add(f[1]); });
  const inUhr = (el) => { for (let e = el; e; e = e.parentElement) if (uhren.has(e.id)) return true; return false; };
  const belanglos = (r) => inUhr(r.target) || Dom.eigen(r.target) || (!r.removedNodes.length && [...r.addedNodes].every(Dom.eigen));
  const lauf = () => {
    uhr = null;
    rufe.forEach((fn) => { try { fn(); } catch (err) { Meldung.fehler("Anzeige nach einer Änderung der Seite", err); } });
    beobachter.takeRecords();
    zuletzt = Date.now();
  };
  const plane = (liste) => {
    if (uhr || liste.every(belanglos)) return;
    pause = Date.now() - zuletzt > 3 * pause + 500 ? SAMMELN : Math.min(2 * pause, HOECHSTENS);
    uhr = setTimeout(lauf, pause);
  };
  const bei = (fn) => {
    rufe.add(fn);
    if (!beobachter) {
      sammleUhren();
      beobachter = new MutationObserver(plane);
      beobachter.observe(document.body, { childList: true, subtree: true });
    }
    return () => rufe.delete(fn);
  };
  const still = (fn) => {
    if (!beobachter) return fn();
    plane(beobachter.takeRecords());
    try { return fn(); } finally { beobachter.takeRecords(); }
  };
  return { bei, still };
})();
// kern/80_abruf.js
const Abruf = (() => {
  const PAUSE = 300, ZEIT = 20000;
  const schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let schlange = Promise.resolve(), letzter = -Infinity;
  const reiheEin = (fn) => {
    const lauf = schlange.then(fn);
    schlange = lauf.catch(() => {});
    return lauf;
  };
  const hole = async (pfad) => {
    if (!/^\/(?!\/)/.test(pfad)) throw new Error("ungültiger Pfad " + pfad);
    await schlaf(Math.min(PAUSE, letzter + PAUSE - Date.now()));
    try {
      const r = await Manager.anfrage({ url: location.origin + pfad, zeit: ZEIT, zeichen: "windows-1252" });
      if (r.status !== 200) throw new Error("Antwort " + r.status);
      const doc = Dom.dokument(r.text);
      if (!Seite.istAngemeldet(doc)) throw new Error("Anmeldeseite statt Inhalt");
      return doc;
    } finally { letzter = Date.now(); }
  };
  const seite = (pfad) => reiheEin(async () => { const doc = await hole(pfad); Zeit.stelle(doc); return doc; });
  const VERSUCHE = 3, LAEUFT = ZEIT + 25000, RENNEN = 150;
  const schluessel = (id) => "myr:geraet:tick:" + Seite.server + ":" + id;
  const zettel = (id, nr) => {
    const [tick, versuche, zeit, stand, kennung] = String(Manager.lies(schluessel(id), "")).split("|");
    return Number(tick) === nr ? { versuche: Number(versuche) || 0, zeit: Number(zeit) || 0, stand, kennung } : { versuche: 0, zeit: 0, stand: "", kennung: "" };
  };
  const schreibe = (id, nr, versuche, stand, kennung = "") => Manager.setze(schluessel(id), [nr, versuche, Math.round(Zeit.jetzt()), stand, kennung].join("|"));
  const hindernis = (z, minuten) => {
    if (z.stand === "fertig") return "erledigt";
    if (z.versuche >= VERSUCHE) return "fehler";
    const warten = z.stand === "laeuft" ? LAEUFT : 0, pause = z.stand === "fehler" || z.versuche === VERSUCHE - 1 ? minuten * 10000 : 0;
    return Math.abs(Zeit.jetzt() - z.zeit) < Math.max(warten, pause) ? "spaeter" : null;
  };
  let laufend = null;
  window.addEventListener("pagehide", () => {
    if (!laufend) return;
    const { id, nr, kennung } = laufend, z = zettel(id, nr);
    if (z.kennung === kennung && z.stand === "laeuft") schreibe(id, nr, z.versuche, "abbruch");
  });
  const gruppen = new Map();
  const melde = (titel) => {
    const g = gruppen.get(titel) || { offen: 0 };
    g.offen++; g.griff = Meldung.aufgabe("tick:" + titel, titel, 1);
    gruppen.set(titel, g);
    return { start: () => g.griff.start(), fertig: (ok) => { g.griff.schritt(ok); if (--g.offen === 0) { gruppen.delete(titel); g.griff.ende(); } } };
  };
  const erledigt = (id) => zettel(id, Zeit.tick().nr).stand === "fertig";
  const hakeAb = (id) => schreibe(id, Zeit.tick().nr, 0, "fertig");
  const jeTick = async ({ id, titel, pfad, offen = false, wenn = () => true, dann }) => {
    try {
      if (!Seite.angemeldet) return "aus";
      if (!Zeit.sicher()) { Meldung.fehler("Serverzeit nicht lesbar", new Error("currenttime und #servertime fehlen")); return "fehler"; }
      const tick = Zeit.tick(), { nr } = tick;
      if (erledigt(id)) return "erledigt";
      if (!wenn(tick)) return "aus";
      const verarbeite = async (doc) => (await Beobachter.still(() => dann(doc, tick))) !== false;
      const stand = Zeit.geladen === null ? null : Zeit.tick(Zeit.geladen);
      if (offen && stand && stand.nr === nr && stand.fertig) {
        if (!(await verarbeite(document))) return "fehler";
        hakeAb(id);
        return "neu";
      }
      const vorab = hindernis(zettel(id, nr), tick.minuten);
      if (vorab) return vorab;
      const anzeige = melde(titel);
      let ergebnis = "fehler";
      try {
        while (!Zeit.tick().fertig && Zeit.tick().nr === nr) await schlaf(Math.max(500, Zeit.tick().fertigAb - Zeit.jetzt()));
        ergebnis = await reiheEin(() => versuche({ id, titel, pfad, wenn, tick, verarbeite, anzeige }));
      } finally { anzeige.fertig(ergebnis !== "fehler"); }
      return ergebnis;
    } catch (err) {
      Meldung.fehler("Hintergrundabruf „" + titel + "“", err);
      return "fehler";
    }
  };
  const versuche = async ({ id, titel, pfad, wenn, tick, verarbeite, anzeige }) => {
    const { nr } = tick, imTick = () => Zeit.tick().nr === nr;
    if (!imTick()) return "spaeter";
    if (!wenn(tick)) return "aus";
    const vorher = zettel(id, nr), weg = hindernis(vorher, tick.minuten);
    if (weg) return weg;
    const kennung = Math.random().toString(36).slice(2), nummer = vorher.versuche + 1;
    schreibe(id, nr, nummer, "laeuft", kennung);
    await schlaf(RENNEN);
    if (zettel(id, nr).kennung !== kennung) return "spaeter";
    anzeige.start();
    laufend = { id, nr, kennung };
    try {
      const doc = await hole(pfad), stand = Zeit.stelle(doc);
      if (zettel(id, nr).stand === "fertig") return "erledigt";
      const ihr = stand === null ? Zeit.tick() : Zeit.tick(stand);
      if (ihr.nr !== nr) { schreibe(id, nr, nummer, "fehler"); return "spaeter"; }
      const ok = await verarbeite(doc);
      schreibe(id, nr, nummer, ok ? "fertig" : "fehler");
      return ok ? "neu" : "fehler";
    } catch (err) {
      schreibe(id, nr, nummer, "fehler");
      const netz = err.art || /^(Antwort \d|Anmeldeseite)/.test(err.message);
      if (!netz || nummer >= VERSUCHE) Meldung.fehler("Hintergrundabruf „" + titel + "“", err);
      return "fehler";
    } finally { laufend = null; }
  };
  return { seite, jeTick, erledigt, hakeAb };
})();
// kern/90_register.js
const Register = (() => {
  const liste = [];
  const finde = (schluessel) => liste.find((f) => f.schluessel === schluessel);
  const name = (f) => { const oben = f.unter && finde(f.unter); return "„" + (oben ? oben.titel + ": " : "") + f.titel + "“"; };
  const funktion = (f) => {
    if (!f || !f.schluessel || !f.titel || (!f.start && !f.erneut)) { Meldung.fehler("Anmeldung einer Funktion", new Error("unvollständig: " + (f && f.schluessel))); return; }
    if (finde(f.schluessel)) { Meldung.fehler("Anmeldung einer Funktion", new Error("doppelt: " + f.schluessel)); return; }
    liste.push(f);
  };
  const alle = () => liste.slice();
  const aktiv = (f, weg = []) => !!f && Option.an(f.schluessel) && (f.braucht || []).every((s) => weg.includes(s) || aktiv(finde(s), [...weg, f.schluessel]));
  const passt = (f) => { const seiten = [].concat(f.seiten === undefined ? "*" : f.seiten); return seiten.includes("*") || Seite.ist(...seiten); };
  const sicher = (f, was) => {
    const melde = (err) => Meldung.fehler(name(f), err);
    try {
      const r = f[was]();
      if (r && typeof r.then === "function") r.then(null, melde);
    } catch (err) { melde(err); }
  };
  let gestartet = false;
  const starte = () => {
    if (gestartet) return;
    gestartet = true;
    const dran = liste.filter((f) => passt(f) && aktiv(f)).sort((a, b) => (a.rang === undefined ? 50 : a.rang) - (b.rang === undefined ? 50 : b.rang));
    Beobachter.still(() => dran.forEach((f) => sicher(f, f.start ? "start" : "erneut")));
    dran.filter((f) => f.erneut).forEach((f) => Beobachter.bei(() => sicher(f, "erneut")));
  };
  return { funktion, alle, starte };
})();
// spieldaten/abzeichen.js
const Abzeichen = (() => {
  const GELD = "money_gold.png money_silver.png money_bronze.png";
  const GRUPPEN = [
    ["Kolonien", "", [
      ["ausgewachsene <Art>-Kolonie", "award_star_gold_1.png", "Je Art einmal, dauerhaft; zählt in der Sammlung als erledigt."],
      ["Größenrekord", "award_star_gold_3.png award_star_silver_3.png award_star_bronze_3.png", "Größte aktuelle Kolonie einer Art (Platz 1–3)."]
    ], "Der Größenrekord richtet sich nach der aktuellen Größe und wandert zu anderen Spielern, wenn du die Kolonie einlagerst oder sie überholt wird (Wanderpokal)."],
    ["Top 3 der Statistik", "Gold, Silber und Bronze für Platz 1–3 unter Statistik → Top 3. Auch diese Abzeichen wandern.", [
      ["Pizzaboten", "Pizza_gold_icon.png Pizza_silber_icon.png Pizza_bronze_icon.png", ""],
      ["Kloputzer", "toliette_gold_icon.png toliette_silber_icon.png toliette_bronze_icon.png", ""],
      ["Regaleinräumer", "1_palette_gold_icon.png 2_palette_silber_icon.png 3_palette_bronze_icon.png", ""],
      ["Ameisensortierer (Museumsjob)", "1_mikroskop_gold_icon.png 2_mikroskop_silber_icon.png 3_mikroskop_bronze_icon.png", ""],
      ["Exkursionsleiter", "flasche_gold.png flasche_silver.png flasche_bronze.png", ""],
      ["fleißigste Arbeiter", GELD, ""],
      ["Verkäufer in den Kleinanzeigen", GELD, ""],
      ["Lieferanten vom Ameisenshop", GELD, ""],
      ["Ameisensammler", "ameisen_gold_icon.png ameisen_silber_icon.png ameisen_bronze_icon.png", ""],
      ["Futtertiersammler", "bug_gold.png bug_silver.png bug_bronze.png", ""],
      ["Blättersammler", "blatt_gold.png blatt_silver.png blatt_bronze.png", ""],
      ["Samensammler", "samen_gold.png samen_silver.png samen_bronze.png", ""]
    ], ""],
    ["ASW", "", [
      ["Platz 1–3 in der ASW-Statistik", "award_asw_gold.png award_asw_silver.png award_asw_bronze.png", ""],
      ["Platz 1–3 in der ASW-Statistik des letzten Monats", "award_aswmonhtly_gold.png award_aswmonhtly_silver.png award_aswmonhtly_bronze.png", ""]
    ], ""],
    ["Sonstige", "", [
      ["bei den Eltern ausgezogen", "house_schuppen.png house_silver.png house_bronze.png house_gold.png house_schloss.png", "Das Bild hängt von der Wohnung ab."],
      ["Gabelstaplerschein bestanden", "forklift.png", ""],
      ["Marsameise gefunden", "marsameise.png", "„als N. gefunden am <Datum>“."],
      ["Ostereiersuche", "osterei.png", "Platzierung bei den Events 2009–2013."],
      ["Speedserver-Medaillen", "speed1.png speed2.png speed3.png speed4.png", "Teilnahme an Speedserver-Events, Stufen 1–4."],
      ["Sponsor", "Sponsor_gold.png Sponsor_silver.png Sponsor_bronze.png", "Frühere finanzielle Unterstützung des Spiels."]
    ], ""],
    ["Profil-Symbole", "Keine Abzeichen, sondern Symbole im Profil hinter dem Spielernamen.", [
      ["gesperrter Spieler", "/icon_gesperrt.png", ""],
      ["Urlaubsmodus", "/icon_urlaub.png", "Die Kolonien entwickeln sich in dieser Zeit nicht weiter."]
    ], ""]
  ];
  const alle = () => GRUPPEN.map(([titel, vorher, liste, nachher]) => ({ titel, vorher, nachher,
    abzeichen: liste.map(([name, bilder, text]) => ({ name, text, bilder: bilder.split(" ").map((b) => "/img" + (b[0] === "/" ? b : "/awards/" + b)) })) }));
  return { alle };
})();
// spieldaten/arten.js
const Arten = (() => {
  const GRUPPEN = { 1: "Einheimisch", 2: "Südeuropäisch", 3: "Exotisch" };
  const TABELLE = [
    ["Camponotus herculeanus",    1,   5000,   10000,      0,      0,   4000,   4000, 0.36, null, 20, 35, 18,   null, "Zucker/Protein", "Wald, Kaiserstuhl, Bulgarien"],
    ["Camponotus ligniperda",     1,   4000,   10000,      0,      0,   4000,   4000, null, null, 20, 35, 18,  29.99, "Zucker/Protein", "Wald, Kaiserstuhl"],
    ["Formica fusca",             1,   1250,    5000,   2000,   3000,   1000,   1000,  0.2, null, 13, 20, 14,  19.99, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Formica sanguinea",         1,  10000,   10000,   2000,   2000,   3000,   3000, null, null, 14, 25, 15,   null, "Zucker/Protein", "Wald"],
    ["Lasius emarginatus",        1,  15000,   50000,      0,      0,   5000,   5500, null, null, 10, 16, 10,   null, "Zucker/Protein", "Wiese, Kaiserstuhl"],
    ["Lasius flavus",             1,  12000,  100000,      0,      0,  10000,   2000, 0.18, null, 11, 16, 12,   9.99, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Lasius fuliginosus",        1, 500000, 1000000,  50000,   null, 100000, 110000, null, null, 15, 20, 18,   null, "Zucker/Protein", "Stadt, Wiese, Wald"],
    ["Lasius niger",              1,   5000,   50000,      0,      0,   5000,   7500, 0.16, null, 10, 15,  8,      5, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl, Bulgarien"],
    ["Myrmica rubra",             1,   4000,   20000,   5000,  10000,   3000,   4000, 0.12, null, 12, 17, 13,  12.99, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Myrmica ruginodis",         1,  30000,  100000,  10000,  80000,  20000,  20000, null, null, 13, 18, 14,   null, "Zucker/Protein", "Wiese, Wald, Kaiserstuhl"],
    ["Ponera coarctata",          1,   2500,     125,      0,      0,   6.25,   12.5, null, null, 15, 17, 15,   null, "Zucker/Protein", "Stadt, Wiese, Wald, Kaiserstuhl"],
    ["Solenopsis fugax",          1, 125000,  250000,      0,      0,  17500,  25000, 0.15, null, 13, 18, 14,   null, "Zucker/Protein", "Stadt, Wiese, Kaiserstuhl"],
    ["Temnothorax nylanderi",     1,    250,     250,      0,      0,   12.5,     25, 0.24, null, 13, 18, 14,   null, "Zucker/Protein", "Wald"],
    ["Anochetus ghilianii",       2,  10000,     100,      0,      0,     12,     12, null, null, 13, 14, 13,   null, "Zucker/Protein", "Spanien"],
    ["Aphaenogaster senilis",     2,   5000,   10000,      0,      0,   3000,   3000, 0.49, null, 12, 25, 14,   null, "Zucker/Protein", "Bulgarien, Spanien"],
    ["Camponotus cruentatus",     2,  70000,  100000,      0,      0,  45000,  45000, 0.29, null, 12, 25, 14,   null, "Zucker/Protein", "Spanien"],
    ["Camponotus lateralis",      2,  75000,   10000,      0,      0,   3500,   3500, null, null, 11, 24, 13,   null, "Zucker/Protein", "Bulgarien, Frankreich, Spanien, Orient"],
    ["Cataglyphis velox",         2,  13000,   10000,   5000,   null,   4000,   6000, null, null, 14, 27, 18,   null, "Zucker/Protein", "Spanien, Orient"],
    ["Crematogaster scutellaris", 2,  35000,  100000,      0,      0,  10000,  20000, null, null, 12, 22, 15,  49.99, "Zucker/Protein", "Stadt, Bulgarien, Spanien"],
    ["Lasius grandis",            2,  80000,  100000,      0,      0,  10000,   9000, null, null, 10, 16, 10,   null, "Zucker/Protein", "Frankreich"],
    ["Messor barbarus",           2,  35000,  100000,      0,      0,  40000,  40000, null, null, 12, 20, 15,  39.99, "Körner/Protein", "Frankreich, Spanien"],
    ["Messor structor",           2,  45000,  100000,  10000,  75000,  35000,  35000, null, null, 12, 20, 15,   null, "Körner/Protein", "Kaiserstuhl, Bulgarien, Frankreich, Spanien"],
    ["Pheidole pallidula",        2,  50000,  250000,      0,      0,  25000,  50000, 0.25, null, 12, 19, 14,  59.99, "Zucker/Protein", "Bulgarien, Frankreich, Spanien, Orient"],
    ["Plagiolepis pygmaea",       2, 100000,  500000, 100000, 300000,  12500,  12500, null, 0.02, 12, 19, 14,   null, "Zucker/Protein", "Spanien, Orient"],
    ["Acromyrmex spec.",          3, 120000,  100000,      0,      0,  55000,  45000, 0.25,  0.4, 13, 25, 15, 249.99, "Zucker/Blätter", "Südamerika: Costa Rica"],
    ["Acromyrmex versicolor",     3, 150000,  100000,  20000,  80000,  55000,  45000, null,  0.4, 13, 25, 15,   null, "Zucker/Blätter", "Amerika: Arizona"],
    ["Camponotus sericeus",       3, 250000,   50000,      0,      0,  30000,  30000, null, null, 15, 30, 16,   null, "Zucker/Protein", "Süd-Ost Asien"],
    ["Camponotus substitutus",    3,  80000,   80000,      0,      0,  36000,  36000, null, null, 13, 25, 14, 119.99, "Zucker/Protein", "Südamerika: Costa Rica"],
    ["Messor alexandri",          3, 150000,  100000,      0,      0,  40000,  40000, 0.25, null, 12, 20, 15,   null, "Körner/Protein", "Orient"],
    ["Myrmecia chrysogaster",     3,  70000,    1000,      0,      0,    300,    400, null, null, 16, 26, 26,   null, "Zucker/Protein", "Australien"],
    ["Myrmecia pavida",           3,  50000,    1000,      0,      0,    400,    500, 0.34, null, 18, 28, 36,   null, "Zucker/Protein", "Australien"],
    ["Myrmecocystus mexicanus",   3, 168000,  120000,      0,      0,  36000,  60000, null, 0.25, 13, 25, 15,   null, "Zucker/Protein", "Amerika: Arizona"],
    ["Pheidologeton diversus",    3, 130000,  100000,  25000,  25000,  30000,  40000, null, null, 13, 25, 15,   null, "Zucker/Protein", "Süd-Ost Asien"],
    ["Polyrhachis dives",         3,  90000,  100000,  10000,  75000,  30000,  50000, null, 0.25, 13, 25, 15, 219.99, "Zucker/Protein", "Süd-Ost Asien"],
    ["Marsameise",                3,  50000,     500,      0,      0,    200,    200, null,  0.3, 12, 20, 15,   null, "Zucker/Protein", "Südamerika: Mars-Plateau"]
  ];
  const VERKAUF = [
    ["Camponotus ligniperda",      59, 396.5,     423, 6.34],
    ["Formica fusca",              50, 160.2,   170.3, 4.39],
    ["Lasius flavus",              75,   753,   800.5, 2.44],
    ["Lasius niger",               67,   486,   516.5, 1.47],
    ["Myrmica rubra",              83,   395,   420.5, 3.03],
    ["Crematogaster scutellaris",  85,  1290,    1370, 10.24],
    ["Messor barbarus",            76,  1280,    1370, 8.29],
    ["Pheidole pallidula",         70,  1540,    1640, 12.19],
    ["Acromyrmex spec.",          102,  null, 2572.22, 49.24],
    ["Camponotus substitutus",     89,  1950,    2080, 23.89],
    ["Polyrhachis dives",         108,  2200,    2200, 43.39]
  ];
  const VERSTECKT = ["Ponera coarctata", "Anochetus ghilianii", "Camponotus lateralis"];
  const BILDER = {
    "Camponotus herculeanus":    "1 2 shop",
    "Camponotus ligniperda":     "1 2 3 shop",
    "Formica fusca":             "1 2 3 5 6 7 8 9 10 11 shop",
    "Formica sanguinea":         "1 2 3 shop",
    "Lasius emarginatus":        "1 shop",
    "Lasius flavus":             "1 2 3 4 5 6 shop",
    "Lasius fuliginosus":        "1 3 4 5 6 shop",
    "Lasius niger":              "1 2 3 4 5 6 7 8 9 10 shop",
    "Myrmica rubra":             "1 2 3 4 shop",
    "Myrmica ruginodis":         "1 2 shop",
    "Ponera coarctata":          "1 shop",
    "Solenopsis fugax":          "shop",
    "Temnothorax nylanderi":     "items/item_haselnuss.jpg 2 3 4 5 shop",
    "Anochetus ghilianii":       "1 shop",
    "Aphaenogaster senilis":     "shop",
    "Camponotus cruentatus":     "1 2 3 4 shop",
    "Camponotus lateralis":      "1 2 3",
    "Cataglyphis velox":         "2 3 shop",
    "Crematogaster scutellaris": "1 2 3 4 5 shop",
    "Lasius grandis":            "1 shop",
    "Messor barbarus":           "1 2 3 shop",
    "Messor structor":           "1 2 3 4 5 shop",
    "Pheidole pallidula":        "1 2 shop",
    "Plagiolepis pygmaea":       "1 2 3 4 5 6 shop",
    "Acromyrmex spec.":          "3 4 5 shop",
    "Acromyrmex versicolor":     "1 shop",
    "Camponotus sericeus":       "1 2 3 4 5 shop",
    "Camponotus substitutus":    "1 2 3 4 5 shop",
    "Messor alexandri":          "1 2 3 4 5 6 7 8 9 10 shop",
    "Myrmecia chrysogaster":     "1 2 3 shop",
    "Myrmecia pavida":           "1 2 3 4 5 shop",
    "Myrmecocystus mexicanus":   "shop",
    "Pheidologeton diversus":    "1 2 shop",
    "Polyrhachis dives":         "1 2 3 4 5 6 7 8 9 10 shop",
    "Marsameise":                "shop"
  };
  const BRUT_OHNE_MESSUNG = 0.36;
  const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ");
  let liste = null, index = null;
  function alle() {
    if (liste) { return liste; }
    const verkauf = new Map(VERKAUF.map(([art, tage, von, bis, ankauf]) => [art, { tage, von, bis, ankauf }]));
    liste = TABELLE.map(([name, gruppe, punkte, arbeiterinnen, normal, speed, nest, formi, brutM, brutT, ei, larve, puppe, preis, futter, orte]) => ({
      name, gruppe, punkte, arbeiterinnen, nest, formi, preis, futter,
      polygyn: normal !== 0, zuwachs: { n: normal, s: speed },
      brut: Math.max(brutM ?? BRUT_OHNE_MESSUNG, brutT ?? 0), brutTabelle: brutT,
      dauer: [ei, larve, puppe], fundorte: orte.split(", "),
      versteckt: VERSTECKT.includes(name), verkauf: verkauf.get(name) || null
    }));
    index = new Map(liste.map((a) => [norm(a.name), a]));
    return liste;
  }
  function finde(name) { alle(); return index.get(norm(name)) || null; }
  function max(name, koeniginnen, speed) {
    const a = finde(name);
    if (!a) { return null; }
    const q = koeniginnen >= 1 && isFinite(koeniginnen) ? Math.floor(koeniginnen) : 1;
    const zuwachs = a.zuwachs[speed ? "s" : "n"];
    const arbeiterinnen = q === 1 ? a.arbeiterinnen : zuwachs == null ? null : a.arbeiterinnen + (q - 1) * zuwachs;
    return { arbeiterinnen, koeniginnen: q, zuwachs, polygyn: a.polygyn,
             punkte: arbeiterinnen == null ? null : Math.floor(arbeiterinnen * a.punkte / a.arbeiterinnen) };
  }
  const asw = (punkte) => Math.max(1, Math.floor(Math.sqrt(Math.sqrt(punkte) / 7 + punkte / 5000) * 10 - 6));
  function bilder(name) {
    return (BILDER[name] || "").split(" ").filter(Boolean).map((b, i) => ({
      pfad: "/img/" + (b.includes("/") ? b : "ants/" + name.replace(/\./g, "").replace(/ /g, "_") + (b === "shop" ? "_shop" : b) + ".jpg"),
      stufe: b === "shop" ? "Shop" : parseInt(b, 10) || i + 1
    }));
  }
  return { GRUPPEN, alle, finde, max, asw, bilder };
})();
// spieldaten/behausung.js
const Behausung = (() => {
  const STUFEN = [
    ["Reagenzglas",          "Mini Arena",                    10,          30,  0.5],
    ["kleines Nest",         "kleines Formicarium",          100,         100,  1],
    ["mittleres Nest",       "mittleres Formicarium",        500,         500,  2],
    ["großes Nest",          "großes Formicarium",          2500,        2500,  3],
    ["mittleres Ytong Nest", "mittlere Anlage",            15000,       15000,  4],
    ["großes Ytong Nest",    "große Anlage",              100000,      100000,  6],
    ["riesiges Ytong Nest",  "riesige Anlage",            200000,      200000,  0] // braucht einen eigenen Platz in der Wohnung
  ];
  const JE_ART = [
    ["Camponotus herculeanus",    "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Camponotus ligniperda",     "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Formica fusca",             "großes Nest",          "großes Formicarium",    "großes Nest",     "großes Formi"],
    ["Formica sanguinea",         "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Lasius emarginatus",        "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Lasius flavus",             "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Lasius fuliginosus",        "riesiges Ytong Nest",  "riesige Anlage",        "riesiges Ytong",  "riesige Anlage"],
    ["Lasius niger",              "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Myrmica rubra",             "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Myrmica ruginodis",         "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Ponera coarctata",          "Reagenzglas",          "Mini Arena",            "Reagenzglas",     "Mini Arena"],
    ["Solenopsis fugax",          "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Temnothorax nylanderi",     "kleines Nest",         "kleines Formicarium",   "Haselnuss",       "Mini Arena"],
    ["Anochetus ghilianii",       "kleines Nest",         "kleines Formicarium",   "kleines Nest",    "kleines Formi"],
    ["Aphaenogaster senilis",     "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Camponotus cruentatus",     "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Camponotus lateralis",      "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Cataglyphis velox",         "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Crematogaster scutellaris", "großes Ytong Nest",    "große Anlage",          "mittleres Ytong", "große Anlage"],
    ["Lasius grandis",            "mittleres Ytong Nest", "mittlere Anlage",       "mittleres Ytong", "mittlere Anlage"],
    ["Messor barbarus",           "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Messor structor",           "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Pheidole pallidula",        "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Plagiolepis pygmaea",       "großes Ytong Nest",    "große Anlage",          "mittleres Ytong", "mittlere Anlage"],
    ["Acromyrmex spec.",          "große Anlage",         "große Anlage",          "große Anlage",    "große Anlage"],
    ["Acromyrmex versicolor",     "große Anlage",         "große Anlage",          "große Anlage",    "große Anlage"],
    ["Camponotus sericeus",       "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Camponotus substitutus",    "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Messor alexandri",          "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Myrmecia chrysogaster",     "mittleres Nest",       "mittleres Formicarium", "mittleres Nest",  "mittleres Formi"],
    ["Myrmecia pavida",           "großes Nest",          "großes Formicarium",    "mittleres Nest",  "mittleres Formi"],
    ["Myrmecocystus mexicanus",   "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Pheidologeton diversus",    "großes Ytong Nest",    "große Anlage",          "großes Ytong",    "große Anlage"],
    ["Polyrhachis dives",         "große Anlage",         "große Anlage",          "große Anlage",    "große Anlage"],
    ["Marsameise",                "mittleres Nest",       "mittleres Formicarium", "mittleres Nest",  "mittleres Formi"]
  ];
  const BELEGUNG = 0.98; // gerechnet wird mit 98 % der Höchstzahl an Arbeiterinnen (dann gibt man die Kolonie ab)
  const BREMSE = 75;     // ab dieser Belegung in % wächst die Kolonie langsamer
  const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ").replace(/formi$/, "formicarium").replace(/ytong$/, "ytong nest");
  const stufe = (name) => STUFEN.findIndex((s) => norm(s[0]) === norm(name) || norm(s[1]) === norm(name));
  const istFormi = (name) => STUFEN.some((s) => norm(s[1]) === norm(name));
  function platz(name) { const s = STUFEN[stufe(name)]; return s ? s[istFormi(name) ? 3 : 2] : null; }
  let index = null;
  function zeile(name) {
    index = index || new Map(JE_ART.map(([art, nest, formi, tabNest, tabFormi]) => [art, { nest, formi, tabelle: { nest: tabNest, formi: tabFormi } }]));
    return index.get(name) || null;
  }
  function noetig(name, koeniginnen, speed) {
    const a = Arten.finde(name), z = a && zeile(a.name);
    if (!z) { return null; }
    let max = Arten.max(a.name, koeniginnen, speed);
    const zuwachsFehlt = max.arbeiterinnen == null;
    if (zuwachsFehlt) { max = Arten.max(a.name, 1, speed); }
    const mal = max.arbeiterinnen / a.arbeiterinnen, becken = istFormi(z.nest), sNest = becken ? 3 : 2;
    const bedarf = { nest: a.nest * mal * (1 + a.brut), formi: a.formi * mal };
    const kleinste = (spalte, wert) => STUFEN.findIndex((s) => s[spalte] >= wert * BELEGUNG - 1e-9);
    const allein = { nest: kleinste(sNest, bedarf.nest), formi: kleinste(3, bedarf.formi) };
    let n = stufe(z.nest), f = stufe(z.formi);
    if (mal !== 1) {
      if (allein.nest < 0 || allein.formi < 0) { return null; }
      n = becken ? allein.nest : Math.max(allein.nest, allein.formi);
      f = becken ? allein.formi : n;
    }
    const teil = (i, spalte, wert) => {
      const je = wert / max.arbeiterinnen, bis = (p, anteil) => Math.floor(p * anteil / je + 1e-9), k = STUFEN[i - 1], p = STUFEN[i][spalte];
      return { name: STUFEN[i][spalte - 2], bedarf: wert, platz: p, jeArbeiterin: je, ab75: bis(p, BREMSE / 100), belegt: BELEGUNG * wert / p * 100,
               kleiner: k ? { name: k[spalte - 2], ab75: bis(k[spalte], BREMSE / 100), voll: bis(k[spalte], 1) } : null };
    };
    return { art: a.name, becken, haselnuss: z.tabelle.nest === "Haselnuss" ? "Mini Arena" : null, regal: STUFEN[f][4], tabelle: z.tabelle,
             nest: teil(n, sNest, bedarf.nest), formi: teil(f, 3, bedarf.formi), brut: a.brut,
             gezogen: becken ? null : allein.nest > allein.formi ? "formi" : allein.formi > allein.nest ? "nest" : null,
             arbeiterinnen: max.arbeiterinnen, koeniginnen: max.koeniginnen, polygyn: a.polygyn, zuwachsFehlt };
  }
  const zahl = (n, d) => n.toLocaleString("de-DE", { maximumFractionDigits: d || 0 });
  function rechnung(g) {
    const ohne = g.nest.bedarf / (1 + g.brut);
    return zahl(ohne / g.arbeiterinnen, 4) + " Nest und " + zahl(g.formi.jeArbeiterin, 4) + " Formicarium je Arbeiterin × " + zahl(g.arbeiterinnen)
      + " = Nest " + zahl(ohne, 2) + ", mit Brut (+" + zahl(g.brut * 100) + " %, aus Messungen geschätzt) " + zahl(g.nest.bedarf, 2)
      + "; Formicarium " + zahl(g.formi.bedarf, 2) + " (ohne Brut); gewählt wird die kleinste Stufe, die bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 % belegt ist"
      + (g.gezogen === "formi" ? "; Formicarium zieht auf die Klasse des Nests nach" : "")
      + (g.gezogen === "nest" ? "; Nest wird auf die Klasse des Formicariums angehoben" : "")
      + (g.becken ? "; Nestbecken belegt keinen Regalplatz und ist vom Formicarium unabhängig" : "");
  }
  return { STUFEN, BREMSE, BELEGUNG, stufe, istFormi, platz, noetig, rechnung };
})();
// spieldaten/forschung.js
const Forschung = (() => {
  const TABELLE = [
    ["allg", "Allgemeines über Ameisen", "", "", [
      ["Erste Schritte",                      1, 0.5,    5, "", ""],
      ["Körperbau einer Ameise",              2,   1,   13, "", ""],
      ["Ameisen als Haustiere",               3,   2,   30, "", "Schaltet frei: Einheimische Ameisenarten"],
      ["verschiedene Haltungsmöglichkeiten",  4,   6,   60, "", "Schaltet frei: Ausbruchschutz"],
      ["Wachstum einer Ameisenkolonie",       6,  10,  120, "", "Schaltet frei: Futtertiere"],
      ["Organisation im Ameisenstaat (1/2)", 10,  15,  240, "", ""],
      ["Organisation im Ameisenstaat (2/2)", 16,  20,  600, "", "Schaltet frei: Forschungsbonus: Lerne von den Ameisen"],
      ["Aufbau und Systematik der Ameisen",  22,  25,  800, "", "Schaltet frei: Biologie der Ameisen und Ameisen finden und bestimmen"],
      ["Ameisen in Europa",                  27,  35, 1000, "", "Schaltet frei: südeuropäische Ameisenarten"],
      ["Ameisen im Rest der Welt (1/2)",     35,  45, 2000, "", ""],
      ["Ameisen im Rest der Welt (2/2)",     45,  60, 3995, "", "Schaltet frei: exotische Ameisenarten"],
    ]],
    ["ausb", "Ausbruchschutz", "Allgemeines über Ameisen Stufe 4", "Prozentwerte beziehen sich auf die Grundwerte der Ausbruchschutzmittel.", [
      ["Grundlagen des Ausbruchschutz",    3, 10,   60, "",                                    "AS hält 5% länger"],
      ["Talkum (1/2)",                     7, 15,  160, "",                                    "AS hält 9,75% länger"],
      ["Talkum (2/2)",                    10, 30,  300, "",                                    "AS hält 14,26% länger; Talkum"],
      ["Verbesserung des Ausbruchschutz", 13, 45,  520, "Kolonie mit min. 50 Arbeiterinnen",   "AS hält 18,55% länger"],
      ["PTFE (1/3)",                      16, 50,  700, "Kolonie mit min. 100 Arbeiterinnen",  "AS hält 22,62% länger"],
      ["PTFE (2/3)",                      19, 55,  955, "Kolonie mit min. 200 Arbeiterinnen",  "AS hält 26,49% länger"],
      ["PTFE (3/3)",                      22, 65, 1605, "Kolonie mit min. 400 Arbeiterinnen",  "AS hält 30,17% länger; PTFE"],
      ["Verbesserung des Ausbruchschutz", 25, 75, 1700, "Kolonie mit min. 800 Arbeiterinnen",  "AS hält 33,66% länger"],
      ["Verbesserung des Ausbruchschutz", 30, 85, 2100, "Kolonie mit min. 5000 Arbeiterinnen", "AS hält 36,98% länger"],
    ]],
    ["futt", "Futtertiere", "Allgemeines über Ameisen Stufe 5", "Prozentangaben beziehen sich auf die Grundwerte des Futters.", [
      ["Futtertiere Grundlagen",          2,   7,   80, "", "Futter hält 5% länger; Futter: Grashüpfer"],
      ["Futtertiere Abbrühen",            5,  15,  180, "", "Futter hält 9,75% länger; Futter: Maden; Aktion: Futtertiersuche (Futtertiere sammeln)"],
      ["Inhaltsstoffe der Futtertiere",   8,  24,  335, "", "Futter hält 14,26% länger; Futter: Regenwürmer"],
      ["Weiterbildung",                  15,  30,  650, "", "Futter hält 18,55% länger; Futter: Löwenzahnsamen"],
      ["Weiterbildung",                  30,  46, 1200, "", "Futter hält 22,62% länger; Futter: Baumwanzen"],
      ["Weiterbildung",                  50,  60, 1510, "", "Futter hält 26,49% länger; Futter: Honig; Aktion: Samensuche (Körner und Samen sammeln); Zuckerwasserherstellung (Biologie der Ameise Stufe 6)"],
      ["Weiterbildung",                  75,  90, 1705, "", "Futter hält 30,17% länger; Futter: Käferlarven"],
      ["Weiterbildung",                 100, 130, 1910, "", "Futter hält 33,66% länger; Futter: Heimchen"],
      ["Weiterbildung",                 150, 190, 2180, "", "Futter hält 36,98% länger; Futter: Waldschaben"],
      ["Weiterbildung",                 200, 250, 2510, "", "Futter hält 40,13% länger; Aktion: Futtertierzucht"],
    ]],
    ["einh", "Einheimische Ameisenarten", "Allgemeines über Ameisen Stufe 3", "", [
      ["Lasius flavus",             1,  1,   90, "", "Lasius flavus (im Shop)"],
      ["Formica fusca",             2,  3,  150, "", "Formica fusca (im Shop), Temnothorax nylanderi (nicht im Shop)"],
      ["Myrmica rubra",             3,  6,  300, "", "Myrmica rubra (im Shop)"],
      ["Camponotus ligniperda",     6, 10,  600, "", "Camponotus ligniperda (im Shop)"],
      ["Arten in freier Wildbahn", 10, 16, 1000, "", "Myrmica ruginodis (nicht im Shop)"],
      ["Arten in freier Wildbahn", 15, 20, 1400, "", "Camponotus herculeanus (nicht im Shop)"],
      ["Arten in freier Wildbahn", 30, 30, 1600, "", "Lasius emarginatus (nicht im Shop)"],
      ["Arten in freier Wildbahn", 40, 40, 1800, "", "Solenopsis fugax (nicht im Shop)"],
      ["Arten in freier Wildbahn", 45, 55, 2000, "", "Lasius fuliginosus (nicht im Shop), Messor structor (nicht im Shop)"],
      ["Arten in freier Wildbahn", 20, 30,  700, "", "Formica sanguinea (nicht im Shop)"],
    ]],
    ["sued", "Südeuropäische Ameisenarten", "Allgemeines über Ameisen Stufe 9 und einheimische Arten Stufe 2", "", [
      ["Messor barbarus",            3,  20,  160, "",                               "Messor barbarus (im Shop), Messor structor (nicht im Shop)"],
      ["Crematogaster scutellaris",  7,  30,  260, "",                               "Crematogaster scutellaris (im Shop)"],
      ["Pheidole pallidula",        15,  40,  400, "min. 40 einheimische Ameisen",   "Pheidole pallidula (im Shop)"],
      ["Arten in freier Wildbahn",  20,  50,  520, "min. 100 einheimische Ameisen",  "Aphaenogaster senilis (nicht im Shop); wird benötigt für Exotische Ameisenarten"],
      ["Arten in freier Wildbahn",  25,  60,  700, "min. 200 einheimische Ameisen",  "Camponotus cruentatus (nicht im Shop)"],
      ["Arten in freier Wildbahn",  30,  70,  900, "min. 500 einheimische Ameisen",  "Cataglyphis velox (nicht im Shop)"],
      ["Arten in freier Wildbahn",  35,  80, 1100, "min. 1000 einheimische Ameisen", "Plagiolepis pygmaea (nicht im Shop)"],
      ["Arten in freier Wildbahn",  40, 100, 1300, "min. 2500 einheimische Ameisen", "Lasius grandis (nicht im Shop)"],
      ["Arten in freier Wildbahn",  45, 120, 1550, "min. 5000 einheimische Ameisen", "noch keine weiteren Arten"],
    ]],
    ["exot", "Exotische Ameisenarten", "Allgemeines über Ameisen Stufe 11 und südeuropäische Ameisen Stufe 4", "", [
      ["Camponotus substitutus", 23,  40,  190, "",                            "Camponotus substitutus (im Shop)"],
      ["Exotische Ameisenarten", 27,  45,  260, "",                            "Polyrhachis dives (im Shop)"],
      ["Exotische Ameisenarten", 35,  50,  300, "40 südeuropäische Ameisen",   "Acromyrmex spec. (im Shop); Blättersammeln (mit Futtertiere Stufe 10)"],
      ["Exotische Ameisenarten", 50,  70,  520, "100 südeuropäische Ameisen",  "Messor alexandri (nicht im Shop), Myrmecia pavida (nicht im Shop)"],
      ["Exotische Ameisenarten", 55,  90,  600, "200 südeuropäische Ameisen",  "Pheidologeton diversus (nicht im Shop)"],
      ["Exotische Ameisenarten", 60, 100,  900, "500 südeuropäische Ameisen",  "Acromyrmex versicolor (nicht im Shop)"],
      ["Exotische Ameisenarten", 75, 110, 1300, "1000 südeuropäische Ameisen", "Myrmecocystus mexicanus (nicht im Shop)"],
      ["Exotische Ameisenarten", 80, 130, 1500, "2500 südeuropäische Ameisen", "Myrmecia chrysogaster (nicht im Shop)"],
      ["Exotische Ameisenarten", 95, 150, 1750, "5000 südeuropäische Ameisen", "Camponotus sericeus (nicht im Shop), Marsameise (erst mit Finden und Bestimmen Stufe 16 findbar)"],
    ]],
    ["bio", "Biologie der Ameisen", "Allgemeines über Ameisen Stufe 8", "", [
      ["Körperbau",               3, 20,  200, "",                         ""],
      ["Duftdrüsen",              6, 25,  295, "",                         ""],
      ["Systematik der Ameisen", 10, 35,  350, "Kolonie mit 125 Ameisen",  ""],
      ["",                       15, 50,  560, "Kolonie mit 250 Ameisen",  "Job (20h 50€ Betreuer bei studentischer Biologie Exkursion)"],
      ["",                       21, 60,  855, "Kolonie mit 500 Ameisen",  "Polygynie"],
      ["",                       27, 70,  940, "Kolonie mit 1000 Ameisen", "Zuckerwasser selbst herstellen (mit Futtertiere Stufe 6)"],
      ["",                       35, 90, 1115, "Kolonie mit 2000 Ameisen", "Ameisenwachstum"],
    ]],
    ["find", "Ameisen finden und bestimmen", "Allgemeines über Ameisen Stufe 8", "Die Stufen 4 bis 16 schalten neue Fundorte frei.", [
      ["Grundlagen des Ameisensammelns",   3,  10,   60, "einheimische Ameisen Stufe 3",   "Stadtsuche"],
      ["Ameisen im Wald",                  6,  15,  160, "einheimische Ameisen Stufe 4",   "Waldsuche"],
      ["Ameisen in der Wiese",            10,  22,  300, "",                               "Wiesensuche"],
      ["Wo sind die besten Chancen?",     14,  30,  520, "einheimische Ameisen Stufe 5",   "Süddeutschland: Kaiserstuhl; Job ( 3h 8€ Myrmekologe gesucht )"],
      ["Wo sind die besten Chancen?",     18,  43, 1000, "einheimische Ameisen Stufe 6",   "Bulgarien: Balkangebirge (südeuropäische Ameisen Stufe 3)"],
      ["Wo sind die besten Chancen?",     23,  55, 1200, "einheimische Ameisen Stufe 7",   "Frankreich: Normandie (wird mit südeuropäische Ameisen Stufe 3 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     28,  70, 1400, "einheimische Ameisen Stufe 8",   "Spanien: Sierra Morena (wird mit südeuropäische Ameisen Stufe 1 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     35,  85, 1600, "einheimische Ameisen Stufe 9",   "Orient: Südtürkei und Syrien (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     45,  95, 1800, "südeuropäische Ameisen Stufe 5", "Südamerika: Corcovado National Park, Costa Rica (wird mit exotische Ameisen Stufe 1 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     55, 110, 2000, "südeuropäische Ameisen Stufe 6", "Süd-Ost Asien: indonesischer Regenwald ( wird mit exotische Ameisen Stufe 2 freigeschaltet )"],
      ["Wo sind die besten Chancen?",     70, 125, 2200, "südeuropäische Ameisen Stufe 7", "Amerika: Wüstentrip durch Arizona (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],
      ["Wo sind die besten Chancen?",     90, 145, 2400, "südeuropäische Ameisen Stufe 8", "Australien: down under (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],
      ["Wo sind die besten Chancen?",    115, 165, 2600, "südeuropäische Ameisen Stufe 9", ""],
      ["Wo sind die besten Chancen?",    140, 185, 2800, "exotische Ameisen Stufe 6",      ""],
      ["Wo sind die besten Chancen?",    180, 205, 3000, "exotische Ameisen Stufe 7",      ""],
      ["Wo sind die besten Chancen?",    220, 225, 3200, "exotische Ameisen Stufe 8",      "Südamerika: Mars-Plateau in Brasilien (benötigt exotische Ameisen Stufe 9)"],
    ]],
    ["bonus", "Forschungsbonus: Lerne von den Ameisen", "Allgemeines über Ameisen Stufe 7", "", [
      ["Lerne von den Ameisen",   3,     5,   215, "", "Forschungen kosten 5% weniger"],
      ["Lerne von den Ameisen",   6,   9.5,   495, "", "Forschungen kosten 10% weniger"],
      ["Lerne von den Ameisen",   9,    18,   750, "", "Forschungen kosten 15% weniger"],
      ["Lerne von den Ameisen",  12,    34,   960, "", "Forschungen kosten 20% weniger"],
      ["Lerne von den Ameisen",  50,    48,  1255, "", "Forschungen kosten 25% weniger"],
      ["Lerne von den Ameisen", 100,  67.5,  2540, "", "Forschungen kosten 30% weniger"],
      ["Lerne von den Ameisen", 150,    84,  4500, "", "Forschungen kosten 35% weniger"],
      ["Lerne von den Ameisen", 200, 90.99,  8000, "", "Forschungen kosten 40% weniger"],
      ["Lerne von den Ameisen", 250,   102, 11000, "", "Forschungen kosten 45% weniger"],
      ["Lerne von den Ameisen", 300,   110, 16000, "", "Forschungen kosten 50% weniger"],
    ]],
    ["poly", "Polygynie", "Biologie der Ameisen Stufe 5", "", [
      ["Grundlagen der Polygynie",   3, 100,  960, "", ""],
      ["Adoption neuer Königinnen",  6,  30,  400, "", ""],
      ["Adoption neuer Königinnen", 10,  40,  500, "", ""],
      ["Adoption neuer Königinnen", 14,  50,  600, "", ""],
      ["Adoption neuer Königinnen", 18,  60, 1020, "", ""],
      ["Adoption neuer Königinnen", 23,  80, 2040, "", ""],
      ["Adoption neuer Königinnen", 28, 100, 3080, "", ""],
      ["Adoption neuer Königinnen", 35, 125, 4005, "", ""],
      ["Adoption neuer Königinnen", 45, 140, 5050, "", ""],
      ["Adoption neuer Königinnen", 55, 155, 5505, "", ""],
      ["Adoption neuer Königinnen", 55, 170, 6005, "", ""],
      ["Adoption neuer Königinnen", 55, 190, 6505, "", ""],
      ["Adoption neuer Königinnen", 55, 210, 7000, "", ""],
      ["Adoption neuer Königinnen", 55, 230, 7550, "", ""],
      ["Adoption neuer Königinnen", 55, 250, 8000, "", ""],
      ["Adoption neuer Königinnen", 55, 270, 8505, "", ""],
    ]],
    ["hand", "Handwerkliches Geschick", "1000 Gesamtpunkte", "", [
      ["Werkzeug kaufen",                20, 99.99,  45, "", ""],
      ["Wie bediene ich mein Werkzeug?", 35,    40, 480, "", "Formicarienbau Stufe 1 und Nestbau Stufe 1"],
    ]],
    ["form", "Formicarienbau", "Handwerkliches Geschick Stufe 2 und Biologie der Ameisen Stufe 3", "", [
      ["Miniformicarium bauen", 30, 30, 240, "", "Miniarena bauen (0:45:00 1€ bietet 30 Platz und braucht 0,5 Regalplätze)"],
      ["Schlauch-Technik",      40, 50, 340, "", "mittlere Anlage bauen (1:30:00 10€ 2 mittlere Formicarien; bietet 15.000 Platz und braucht 4 Regalplätze)"],
      ["Schlauch-Technik",      50, 80, 440, "", "große Anlage bauen (2:30:00 20€ 2 große Formicarien; bietet 100.000 Platz und braucht 6 Regalplätze)"],
    ]],
    ["nest", "Nestbau", "Handwerkliches Geschick Stufe 2 und Biologie der Ameisen Stufe 4", "", [
      ["YTong Nester bauen", 30, 25, 280, "", ""],
      ["YTong Nester bauen", 40, 45, 400, "", "mittleres YTong Nest bauen (3:00:00 30€; bietet 15.000 Platz)"],
      ["YTong Nester bauen", 50, 65, 600, "", "großes YTong Nest bauen (4:00:00 50€; bietet 100.000 Platz)"],
    ]],
    ["wachs", "Ameisenwachstum", "Biologie der Ameisen Stufe 7", "Je höher die Stufe, desto schneller entwickeln sich die Ameisen, pro Stufe 2 %.", [
      ["Wie werden die Kleinen schneller groß?",   3,  50,  300, "", ""],
      ["Wie werden die Kleinen schneller groß?",   6,  90,  400, "", ""],
      ["Wie werden die Kleinen schneller groß?",  10, 150,  500, "", ""],
      ["Wie werden die Kleinen schneller groß?",  14, 190,  600, "", ""],
      ["Wie werden die Kleinen schneller groß?",  18, 220, 1020, "", ""],
      ["Wie werden die Kleinen schneller groß?",  23, 250, 1340, "", ""],
      ["Wie werden die Kleinen schneller groß?",  28, 280, 1680, "", ""],
      ["Wie werden die Kleinen schneller groß?",  35, 315, 1905, "", ""],
      ["Wie werden die Kleinen schneller groß?",  45, 350, 2250, "", ""],
      ["Wie werden die Kleinen schneller groß?",  55, 400, 2505, "", ""],
      ["Wie werden die Kleinen schneller groß?",  70, 450, 2805, "", ""],
      ["Wie werden die Kleinen schneller groß?",  90, 500, 3105, "", ""],
      ["Wie werden die Kleinen schneller groß?", 110, 550, 3400, "", ""],
      ["Wie werden die Kleinen schneller groß?", 140, 600, 3700, "", ""],
      ["Wie werden die Kleinen schneller groß?", 180, 650, 4000, "", ""],
      ["Wie werden die Kleinen schneller groß?", 220, 700, 4605, "", ""],
    ]],
    ["jk", "Jobverbesserung: Kloputz-Ausrüstung", "200 Klos geputzt", "", [
      ["Pümpel", 5, 19.99, 15, "", "Klo Job bringt nun 4€ statt 3€ je Stunde und der Pizzajob bringt 25€ statt 20€ Euro je fünf Stunden"],
    ]],
    ["jv", "Jobverbesserung: Verhaltensforscher für Studie", "150-mal den Museumsjob gemacht und Allgemeines über Ameisen Stufe 11", "", [
      ["Lehrbücher kaufen",           50, 29.99,  30, "", ""],
      ["Lehrbücher auswendig lernen", 70,     0, 720, "", ""],
      ["Prüfung ablegen",             30,     0, 120, "", "Neuer Job: Verhaltensforscher für Studie gesucht (Dauer: 12:00:00 Verdienst: 30€)"],
    ]],
    ["jf", "Jobverbesserung: Online-Fahrschule", "75 Regale eingeräumt", "", [
      ["Gabelstaplerschein", 5, 20, 300, "", "Regale einräumen bringt nun 20 € pro 8 h"],
    ]],
    ["zucht", "Futtertierzucht", "Futtertiere Stufe 10", "", [
      ["Grundlagen der Futtertierzucht",  50, 100,  45, "2000 gefundene Futtertiere", ""],
      ["Wie züchte ich Mehlwürmer?",     100, 150, 145, "",                           ""],
      ["Wie züchte ich Heimchen?",       150, 230, 380, "",                           ""],
      ["Wie züchte ich Schaben?",        250, 300, 480, "",                           ""],
    ]],
    ["samen", "Samensammeln", "5000 gefundene Samen und Futtertiere Stufe 10", "Erhöht nur den Ertrag der Aktion „Körner und Samen sammeln“. Die Aktion selbst gibt es schon mit Futtertiere Stufe 6 (Aktion: Samensuche).", [
      ["Ertrag erhöhen", 100,  70, 120, "", ""],
      ["Ertrag erhöhen", 200, 140, 180, "", ""],
      ["Ertrag erhöhen", 300, 210, 240, "", ""],
      ["Ertrag erhöhen", 400, 280, 300, "", ""],
      ["Ertrag erhöhen", 500, 400, 400, "", ""],
    ]],
    ["blaetter", "Blättersammeln", "2000 gefundene Blätter, Exotische Ameisen Stufe 3 und Futtertiere Stufe 10", "", [
      ["Werkzeug kaufen", 100, 99.99,  40, "", ""],
      ["Ertrag erhöhen",  200,    50, 200, "", ""],
      ["Ertrag erhöhen",  300,   100, 300, "", ""],
      ["Ertrag erhöhen",  400,   200, 400, "", ""],
    ]],
    ["zucker", "Zuckerwasser selbst herstellen", "Futtertiere Stufe 6 und Biologie der Ameisen Stufe 6", "", [
      ["Mixer kaufen",     25, 49.99,  15, "", "Zuckerwasser: 0:01:00 (Speed 0:00:12)1 €--> 500 Gramm Zuckerwasser mit 0,6% Zersetzung"],
      ["Massenproduktion", 10,    10, 120, "", "Zuckerwasser Massenproduktion: 0:20:00 (Speed 0:04:00) 18€--> 10000 Gramm Zuckerwasser mit 0,6% Zersetzung"],
    ]],
    ["asw", "Ameisenschutzwarte (ASW)", "Job \"Ameisenschutzwarte sucht Freiwillige\" dreimal annehmen; erscheint nach einem Tick mit 5 % Wahrscheinlichkeit (Biologie der Ameisen Stufe 4)", "", [
      ["Aufnahme in die ASW", 100, 0, 120, "Ameisenschutzwarte sucht Freiwillige", "Mit der Mitgliedschaft in der ASW sind riesige Ytong-Nester und riesige Anlagen baubar."],
    ]]
  ];
  const ZIELE = [
    ["Gemixtes Zuckerwasser", [["allg", 8], ["futt", 6], ["bio", 6, "Kolonie mit 1000 Ameisen"], ["zucker", 2]]],
    ["Formicarien- und Nestbau (Voraussetzungen)", [["allg", 8], ["bio", 3, "Kolonie mit 125 Ameisen"], ["hand", 2, "1000 Gesamtpunkte"]]],
    ["Futtertierzucht (Voraussetzungen)", [["allg", 5], ["futt", 10, "2000 gefundene Futtertiere"]]],
    ["Marsameise", [["allg", 11], ["einh", 10, "Stufe 9 genügt als Voraussetzung; die Spielhilfe rechnet mit allen 10 Stufen"],
      ["sued", 9, "Kolonie mit 5000 einheimischen Ameisen"], ["exot", 9, "Kolonie mit 5000 südeuropäischen Ameisen"], ["find", 16]]]
  ];
  const BONUS_BASIS = 15777.95;
  let liste = null, index = null;
  function alle() {
    if (liste) { return liste; }
    liste = TABELLE.map(([id, name, braucht, hinweis, stufen]) => ({ id, name, braucht, hinweis,
      stufen: stufen.map(([bezeichnung, punkte, kosten, minuten, voraussetzung, bringt]) => ({ name: bezeichnung, punkte, kosten, minuten, braucht: voraussetzung, bringt })) }));
    index = new Map(liste.map((z) => [z.id, z]));
    return liste;
  }
  function zweig(id) { alle(); return index.get(id) || null; }
  function summe(ids, bis) {
    const s = { stufen: 0, punkte: 0, kosten: 0, minuten: 0 };
    [].concat(ids).forEach((id) => zweig(id).stufen.slice(0, bis).forEach((x) => {
      s.stufen++; s.punkte += x.punkte; s.kosten += x.kosten; s.minuten += x.minuten;
    }));
    return s;
  }
  function stufeMit(id, text) {
    const i = zweig(id).stufen.findIndex((s) => (s.bringt + ";").split(text).slice(1).some((rest) => !/^[\wäöüß]/i.test(rest)));
    return i < 0 ? null : i + 1;
  }
  function prozent(id, stufe) {
    if (stufe === 0) { return 0; }
    const s = zweig(id).stufen[stufe - 1], m = s && /([\d,]+) ?%/.exec(s.bringt);
    return m ? parseFloat(m[1].replace(",", ".")) : null;
  }
  function fuerArt(name) {
    if (name === "Marsameise") { return { zweig: "find", stufe: 16 }; }
    for (const id of ["einh", "sued", "exot"]) {
      const stufe = stufeMit(id, name.replace(/\.$/, ""));
      if (stufe) { return { zweig: id, stufe }; }
    }
    return null;
  }
  const ZWEIG_NAMEN = [
    ["Allgemeines über Ameisen", "allg"], ["einheimische (?:Arten|Ameisen)", "einh"], ["südeuropäische Ameisen", "sued"], ["exotische Ameisen", "exot"],
    ["Futtertiere", "futt"], ["Biologie der Ameisen", "bio"], ["Handwerkliches Geschick", "hand"]
  ].map(([text, id]) => [new RegExp(text + " Stufe (\\d+)", "i"), id]);
  const ZAEHLER = [
    [/Kolonie mit (?:min\. )?(\d+)/, "kolonie"],                       // Arbeiterinnen in einer Kolonie
    [/(\d+) einheimische Ameisen/, "kolonie-einh"], [/(\d+) südeuropäische Ameisen/, "kolonie-sued"],
    [/(\d+) Gesamtpunkte/, "punkte"], [/(\d+) Klos/, "klos"], [/(\d+) Regale/, "regale"], [/(\d+)-mal den Museumsjob/, "museum"],
    [/(\d+) gefundene Futtertiere/, "futtertiere"], [/(\d+) gefundene Samen/, "samen"], [/(\d+) gefundene Blätter/, "blaetter"],
    [/Ameisenschutzwarte sucht Freiwillige/, "asw-job"]                 // dreimal annehmen
  ];
  function bedingungen(id, stufe) {
    const z = zweig(id), text = (stufe === 1 ? z.braucht + "; " : "") + z.stufen[stufe - 1].braucht, liste = [];
    ZWEIG_NAMEN.forEach(([re, zid]) => { const m = re.exec(text); if (m) { liste.push({ zweig: zid, stufe: +m[1] }); } });
    ZAEHLER.forEach(([re, zaehler]) => { const m = re.exec(text); if (m) { liste.push({ zaehler, anzahl: m[1] ? +m[1] : 3 }); } });
    return liste;
  }
  function lage(id, stand, zaehler) {
    const stufe = stand[id];
    if (stufe == null) { return "unklar"; }
    if (stufe >= zweig(id).stufen.length) { return "fertig"; }
    const erfuellt = bedingungen(id, stufe + 1).map((b) => {
      const ist = b.zweig ? stand[b.zweig] : (zaehler || {})[b.zaehler];
      return ist == null ? null : ist >= (b.zweig ? b.stufe : b.anzahl);
    });
    return erfuellt.includes(false) ? "gesperrt" : erfuellt.includes(null) ? "unklar" : "moeglich";
  }
  const BILDER = {
    allg: "allgemeinwissen", einh: "ameisen_einheimisch", sued: "ameisen_suedeurop", exot: "ameisen_exotisch", blaetter: "blaetter", bonus: "forschungsbonus", find: "ameisenfinden",
    futt: "futter", zucht: "futtertierzucht", samen: "seeds", zucker: "sugarwater", hand: "werkzeug", poly: "polygyny", wachs: "wachstum", asw: "asw", jf: "gabelstapler"
  };
  return { ZIELE, BONUS_BASIS, BILDER, alle, zweig, summe, stufeMit, prozent, fuerArt, bedingungen, lage };
})();
// spieldaten/futter.js
const Futter = (() => {
  const TABELLE = [
    ["Mehlwürmer",            "Protein",       1.2,  0.3, 1.49, 50],
    ["Maden",                 "Protein",       1.1, null, 1.99, 50],
    ["Grashüpfer",            "Protein",      0.95, null, null, null],
    ["Regenwürmer",           "Protein",      0.85, null, null, null],
    ["Baumwanzen",            "Protein",      0.75, null, null, null],
    ["Käferlarven",           "Protein",      0.65, null, null, null],
    ["Heimchen",              "Protein",      1.75, 0.45, 5.99, 50],
    ["Waldschaben",           "Protein",       2.5,  0.6, 9.99, 50],
    ["Zuckerwasser",          "Zuckerhaltig",  0.7, null, 0.99, 50],
    ["gemixtes Zuckerwasser", "Zuckerhaltig",  0.6, null, null, null],
    ["Honig",                 "Zuckerhaltig",  0.3, null, 2.99, 200],
    ["Grassamen",             "Körner",        0.3, null, 5.99, 100],
    ["Löwenzahnsamen",        "Körner",        0.5, null, null, null],
    ["Brombeerblätter",       "Blätter",         2, null, null, null]
  ];
  const FREI = {
    "Mehlwürmer":            "von Beginn an (Shop)",
    "Zuckerwasser":          "von Beginn an (Shop)",
    "Grassamen":             "von Beginn an (Shop)",
    "gemixtes Zuckerwasser": "Zuckerwasser selbst herstellen, Stufe 1 (Mixer)",
    "Brombeerblätter":       "Blättersammeln"
  };
  function alle() {
    return TABELLE.map(([name, art, zersetzung, vermehrung, preis, gramm]) => {
      const stufe = FREI[name] ? null : Forschung.stufeMit("futt", "Futter: " + name);
      return { name, art, zersetzung, vermehrung, preis, gramm, zuechtbar: vermehrung != null,
               frei: FREI[name] || (stufe ? "Futtertiere, Stufe " + stufe : null), freiStufe: stufe || (/Beginn/.test(FREI[name]) ? 0 : null) };
    });
  }
  function finde(name) { const n = String(name).trim().toLowerCase(); return alle().find((f) => f.name.toLowerCase() === n) || null; }
  const rate = (grundwert, stufe) => grundwert * (1 - (Forschung.prozent("futt", stufe) || 0) / 100);
  const ticks = (r) => Math.ceil(Math.round(100 / r * 1e6) / 1e6);
  return { alle, finde, rate, ticks };
})();
// spieldaten/jobs.js
const Jobs = (() => {
  const TABELLE = [
    ["Kloputzer",                                      "Kloputzer",                                       "klo.jpg",                    1,  3, 301, "von Anfang an", "Nach 200 geputzten Klos kann man einen Pümpel kaufen."],
    ["Kloputzer",                                      "Kloputzer mit Pümpel",                            "klo2.jpg",                   1,  4, 301, "mit gekauftem Pümpel", ""],
    ["Pizzeria Omerta sucht Pizzaboten",               "Pizzeria Omerta sucht Pizzaboten",                "job_pizza.jpg",              5, 20, null, "von Anfang an", "Je 12* aktive Spieler pro Tick wird ein Pizzajob vergeben. Fährt jemand gerade Pizza aus, ist dieser Slot 4 Stunden lang blockiert."],
    ["Pizzeria Omerta sucht Pizzaboten",               "Pizzeria Omerta sucht Pizzaboten",                "job_pizza.jpg",              5, 25, null, "Forschung Pümpel (wie beim Kloputzer)", ""],
    ["Regale einräumen",                               "Aushilfskraft zum Regale einräumen gesucht",      "supermarkt.jpg",             8, 15, 302, "von Anfang an", ""],
    ["Regale einräumen",                               "Aushilfskraft zum Regale einräumen gesucht",      "supermarkt2.jpg",            8, 20, 302, "Forschung Gabelstaplerschein (Online-Fahrschule, frei nach 75 eingeräumten Regalen)", ""],
    ["Museum sucht versierten Myrmekologen",           "Museum sucht versierten Myrmekologen",            "job_museum.jpg",             3,  8, 305, "Forschung Ameisen finden und bestimmen, Stufe 4 („Wo sind die besten Chancen?“)", ""],
    ["Verhaltensforscher für Studie gesucht",          "Verhaltensforscher für Studie gesucht",           "job_verhaltensforscher.jpg", 12, 30, null, "150-mal den Museumsjob, Allgemeines über Ameisen Stufe 11, dann Forschung Verhaltensforscher für Studie (Lehrbücher kaufen, auswendig lernen, Prüfung ablegen)", ""],
    ["Werbeplakate kleben",                            "Werbeplakate kleben",                             "job_plakate.jpg",            10, 25, 315, "Je 40 Klicks auf die Werbebanner (Abstimmen für EBA) gibt es einen Job ‚Werbeplakate kleben‘. Plakatjobs lassen sich stapeln (laut Nutzer); wie viele sich ansammeln können, ist unbekannt.", ""],
    ["Betreuer bei studentischer Biologie-Exkursion",  "Betreuer bei studentischer Biologie Exkursion",   "job_exkursion.jpg",          20, 50, 304, "Forschung Biologie der Ameisen, Stufe 4", ""],
    ["Ameisenschutzwarte sucht Freiwillige",           "Ameisenschutzwarte sucht Freiwillige",            "job_asw.jpg",                6,  5, null, "Job \"Ameisenschutzwarte sucht Freiwillige\" dreimal annehmen; erscheint nach einem Tick mit 5 % Wahrscheinlichkeit (Biologie der Ameisen Stufe 4)", ""]
  ];
  const UNSICHER = "bei der genauen Anzahl unsicher, könnten auch 10 sein";
  const ASW = [
    ["riesige Anlage herstellen",      "tasks/action_MakeRiesenAnlage.jpg", 150,        "1 Regal", 350, 20, 708, "Baut ein Regal zu einem riesigen Formicarium um."],
    ["Riesen YTong Nest herstellen",   "items/item_riesenYTongNest.jpg",    100,        "",        480, 60, 709, "Baut mit dem eigenen Werkzeug ein Nest aus YTong."],
    ["Käferlarven abholen",            "items/food_kaeferlarve.jpg",          5,        "",          5,  0, 710, "Gibt eine Portion Käferlarven als Futter."]
  ];
  function alle() {
    const jobs = new Map();
    TABELLE.forEach(([job, name, bild, stunden, lohn, nr, frei, hinweis]) => {
      if (!jobs.has(job)) { jobs.set(job, { job, stufen: [] }); }
      jobs.get(job).stufen.push({ name, bild, stunden, lohn, stundenlohn: lohn / stunden, nr, frei, hinweis });
    });
    return [...jobs.values()];
  }
  const asw = () => ASW.map(([name, bild, punkte, dazu, minuten, kosten, nr, text]) => ({ name, bild, punkte, dazu, minuten, kosten, nr, text }));
  return { UNSICHER, alle, asw };
})();
// spieldaten/suchorte.js
const Suchorte = (() => {
  const ORTE = [
    [/mars/,                         "Südamerika: Mars-Plateau"],
    [/kaiserstuhl/,                  "Kaiserstuhl"],
    [/bulgarien|balkan/,             "Bulgarien"],
    [/frankreich|normandie/,         "Frankreich"],
    [/spanien|sierra/,               "Spanien"],
    [/orient|türkei|syrien/,         "Orient"],
    [/costa rica|corcovado/,         "Südamerika: Costa Rica"],
    [/süd-ost|indonesi/,             "Süd-Ost Asien"],
    [/arizona/,                      "Amerika: Arizona"],
    [/australien|down under/,        "Australien"],
    [/^stadt$/,                      "Stadt"],
    [/^wiese$/,                      "Wiese"],
    [/^wald$/,                       "Wald"]
  ];
  const FUTTER = [
    ["Futtertiere sammeln", "findfood.jpg",
      "Dauer 15, 30, 45 oder 60 Minuten. Längere Suchen geben weniger Ertrag pro Minute. Kosten 0 €. Liefert Futtertiere.",
      "Forschung Futtertiere, Stufe 2 (Futtertiersuche)", ""],
    ["Körner und Samen sammeln", "findfood_loewensamen.jpg",
      "Dauer 15, 30, 45 oder 60 Minuten. Längere Suchen geben weniger Ertrag pro Minute. Kosten 0 €. Liefert Körner und Samen.",
      "Forschung Futtertiere, Stufe 6 (Samensuche)",
      "nach 5000 gefundenen Samen und mit Futtertiere Stufe 10, Forschung Samensammeln, erhöht den Ertrag."],
    ["Blätter sammeln", "findfood_brombeere.jpg",
      "Dauer 15, 30, 45 oder 60 Minuten. Längere Suchen geben weniger Ertrag pro Minute. Kosten 0 €. Liefert Blätter für Blattschneiderameisen.",
      "Forschung Exotische Arten, Stufe 3 (Blättersammeln, mit Futtertiere Stufe 10)",
      "nach 2000 gefundenen Blättern, Exotische Arten Stufe 3 und Futtertiere Stufe 10, Forschung Blättersammeln (Werkzeug kaufen, dann drei Ertragsstufen), erhöht den Ertrag."]
  ];
  function finde(titel) {
    const t = String(titel).trim().toLowerCase(), o = ORTE.find(([muster]) => muster.test(t));
    return o ? o[1] : null;
  }
  const arten = (fundort) => Arten.alle().filter((a) => a.fundorte.includes(fundort));
  const futter = () => FUTTER.map(([name, bild, text, frei, besser]) => ({ name, bild, text, frei, besser }));
  return { finde, arten, futter };
})();
// spieldaten/wohnungen.js
const Wohnungen = (() => {
  const TABELLE = [
    ["Zimmer bei deinen Eltern",    2,     0,       0, "Eltern"],
    ["alter Schuppen",              3,   100,    2000, "Schuppen"],
    ["Dachboden bei Oma Gertrude",  4,   500,     500, "Dachboden"],
    ["Zimmerwohnung in Hochhaus",   6,  2000,   50000, "Hochhaus"],
    ["Haus",                        8,  5000,    5000, "Haus"],
    ["Schloss",                    12, 50000, 1000000, "Schloss"]
  ];
  const alle = () => TABELLE.map(([name, plaetze, preis, punkte, bild], i) => ({ nr: i + 1, name, plaetze, preis, punkte, bild }));
  return { alle };
})();
// spieldaten/zucht.js
const Zucht = (() => {
  const SPALTEN = [["Waldschaben", 800], ["Waldschaben", 400], ["Mehlwürmer", 800], ["Mehlwürmer", 400], ["Heimchen", 800], ["Heimchen", 400]];
  const TABELLE = [
    [ 1, 600, 600,  36, 300, 300,  18, 600, 600,  18, 300, 300,   9, 600, 600,  27, 289, 305, 13],
    [ 2, 565, 570,  69, 279, 292,  34, 578, 593,  35, 281, 303,  17, 571, 582,  52, 286, 291, 26],
    [ 3, 536, 539, 100, 268, 269,  50, 557, 591,  51, 273, 300,  25, 549, 575,  76, 275, 288, 38],
    [ 4, 518, 539, 129, 253, 273,  64, 553, 571,  68, 277, 286,  34, 531, 556,  99, 262, 283, 49],
    [ 5, 502, 511, 157, 247, 261,  78, 547, 553,  84, 274, 276,  42, 517, 540, 121, 253, 275, 60],
    [ 6, 478, 484, 183, 237, 253,  91, 531, 551,  99, 260, 281,  49, 501, 528, 142, 251, 264, 71],
    [ 7, 454, 481, 207, 225, 244, 103, 524, 537, 114, 263, 269,  57, 484, 511, 162, 242, 256, 81],
    [ 8, 443, 459, 230, 222, 230, 115, 506, 532, 128, 253, 267,  64, 483, 485, 182, 232, 253, 90],
    [ 9, 429, 437, 252, 215, 220, 126, 498, 522, 142, 250, 261,  71, 464, 477, 200, 231, 236, 100],
    [10, 408, 431, 272, 205, 214, 136, 495, 505, 156, 246, 253,  78, 446, 469, 217, 220, 239, 108],
    [11, 395, 414, 291, 194, 210, 145, 482, 497, 169, 237, 254,  84, 438, 452, 234, 221, 227, 117],
    [12, 382, 398, 309, 188, 205, 154, 478, 482, 182, 239, 241,  91, 427, 436, 250, 215, 219, 125],
    [13, 368, 389, 326, 184, 194, 163, 463, 481, 194, 232, 241,  97, 413, 430, 265, 203, 219, 132],
    [14, 356, 373, 342, 177, 186, 171, 453, 472, 206, 227, 236, 103, 398, 422, 279, 197, 215, 139],
    [15, 345, 360, 357, 169, 184, 178, 451, 453, 218, 226, 226, 109, 391, 411, 293, 192, 209, 146],
    [16, 334, 353, 371, 164, 179, 185, 438, 453, 229, 215, 231, 114, 379, 402, 306, 189, 202, 153],
    [17, 320, 343, 384, 161, 172, 192, 430, 444, 240, 215, 224, 120, 371, 388, 319, 183, 198, 159],
    [18, 316, 329, 397, 155, 168, 198, 417, 443, 250, 209, 221, 125, 364, 378, 331, 178, 193, 165],
    [19, 307, 315, 409, 150, 163, 204, 415, 428, 261, 203, 219, 130, 351, 373, 342, 176, 187, 171],
    [20, 300, 308, 420, 150, 155, 210, 408, 420, 271, 200, 215, 135, 343, 365, 353, 169, 186, 176],
    [21, 287, 304, 430, 143, 153, 215, 395, 420, 280, 198, 210, 140, 341, 350, 364, 172, 175, 182],
    [22, 280, 296, 440, 140, 148, 220, 393, 408, 290, 197, 203, 145, 332, 343, 374, 167, 171, 187],
    [23, 272, 289, 449, 134, 147, 224, 386, 401, 299, 189, 205, 149, 321, 340, 383, 158, 174, 191],
    [24, 268, 281, 458, 134, 140, 229, 379, 393, 308, 192, 196, 154, 313, 334, 392, 156, 167, 196]
  ];
  const SORTEN = ["Waldschaben", "Mehlwürmer", "Heimchen"];
  function optimum(sorte, groesse, stunden) {
    const s = SPALTEN.findIndex((x) => x[0] === sorte && x[1] === Number(groesse)), z = TABELLE[Math.round(stunden) - 1];
    return s < 0 || !z ? null : { von: z[1 + 3 * s], bis: z[2 + 3 * s], zuwachs: z[3 + 3 * s] };
  }
  return { SORTEN, optimum };
})();
// leser/ankauf.js
const LeseAnkauf = (() => {
  const preis = (z) => {
    const m = /^([\d.]+,\d{1,2})\s*€$/.exec(Lesen.text(z));
    return m ? Lesen.cent(m[1]) : null;
  };
  return (doc) => {
    if (!doc) { return null; }
    const zeilen = (t) => Lesen.zeilen(t).map((el) => ({ el, zellen: Lesen.zellen(el) })).filter((z) => z.zellen.length >= 2);
    const satz = Lesen.alle("b", doc).find((b) => /Kursen angekauft/.test(Lesen.text(b)));
    const tabelle = Lesen.listen(doc).find((t) => {
      const z = zeilen(t);
      if (!z.some((x) => preis(x.zellen[1]) !== null)) { return false; }
      return satz ? !!(satz.compareDocumentPosition(t) & 4) : z.every((x) => preis(x.zellen[1]) !== null);
    });
    if (!tabelle) { return satz ? { preise: null, tabelle: null, fehlt: ["preise"] } : null; }
    const a = { preise: [], tabelle, fehlt: [] };
    for (const z of zeilen(tabelle)) {
      const art = Lesen.text(z.zellen[0]), cent = preis(z.zellen[1]);
      if (art && cent !== null) { a.preise.push({ art, cent, el: z.el }); } else { a.fehlt.push("preis " + (art || "ohne Art")); }
    }
    return a;
  };
})();
// leser/anzeigen.js
const LeseAnzeigen = (() => {
  const stueck = (s) => {
    const w = Lesen.zahl(s);
    return w === null ? null : /€/.test(s) ? Math.round(w * 100) : /c/i.test(s) ? w : null;
  };
  const verkauf = (doc) => {
    const titel = Lesen.titel(doc, /verkaufen$/);
    const el = titel && titel.closest("[id='shopitem']");
    const form = el && Lesen.eins("form", el);
    if (!form) { return null; }
    const auswahl = Lesen.eins("select", el);
    const posten = auswahl ? Dom.alle("option", auswahl).map((o) => ({ id: o.getAttribute("value"),
      name: Lesen.text(o).replace(/\s*\(.*$/, ""), el: o })) : [];
    return { el, form, auswahl, preis: Lesen.eins("input[name='price_cent']", el), menge: Lesen.eins("input[name='amount']", el), posten };
  };
  return (doc) => {
    const kopf = doc && Lesen.alle("b", doc).map((b) => /^Kleinanzeigen:\s*(Ameisen|Sonstiges)/.exec(Lesen.text(b))).find(Boolean);
    if (!kopf) { return null; }
    const a = { art: kopf[1].toLowerCase(), zeilen: [], tabelle: null, verkauf: verkauf(doc), fehlt: [] };
    a.tabelle = Lesen.listen(doc).find((t) => Lesen.mitKopf(t).spalte(/^Verkäufer/) >= 0) || null;
    if (!a.tabelle) {
      if (Lesen.eins("input[name='action'][value^='buy']", doc)) { a.zeilen = null; a.fehlt.push("zeilen"); }
      return a;
    }
    const t = Lesen.mitKopf(a.tabelle);
    const spalten = { name: /^(Art|Name)/, preis: /^Preis/, verkaeufer: /^Verkäufer/ };
    if (a.art === "ameisen") { Object.assign(spalten, { koeniginnen: /^K\./, arbeiterinnen: /^A\./, nest: /^Nest/ }); }
    else { Object.assign(spalten, { menge: /^Anzahl/, stueckpreis: /^pro Stück/ }); }
    for (const z of t.zeilen) {
      const r = { id: null, name: null, preis: null, verkaeufer: null, verkaeuferId: null, eigen: false, el: z.el, zellen: {}, fehlt: [] };
      for (const [feld, muster] of Object.entries(spalten)) {
        const zelle = z.zellen[t.spalte(muster)], s = Lesen.text(zelle);
        if (zelle) { r.zellen[feld] = zelle; }
        r[feld] = feld === "preis" ? Lesen.cent(s) : feld === "stueckpreis" ? stueck(s)
          : /^(koeniginnen|arbeiterinnen|menge)$/.test(feld) ? Lesen.zahl(s) : s || null;
        if (r[feld] === null) { r.fehlt.push(feld); }
      }
      if (!r.name && r.preis === null) { continue; } // Leerzeile
      const spieler = r.zellen.verkaeufer && Lesen.eins("a[href*='profil.php']", r.zellen.verkaeufer);
      r.verkaeuferId = Lesen.parameter(Lesen.verweis(spieler), "id");
      const nr = Lesen.eins("input[name='antid'], input[name='itemid']", z.el), was = Lesen.eins("input[name='action']", z.el);
      r.id = nr ? nr.getAttribute("value") : null;
      if (!r.id) { r.fehlt.push("id"); }
      r.eigen = !!was && /^remove/.test(was.getAttribute("value") || ""); // "Löschen" statt "Kaufen"
      a.zeilen.push(r);
    }
    return a;
  };
})();
// leser/forschung.js
const LeseForschung = (() => (doc) => {
  if (!doc || !Lesen.titel(doc, /^Forschung$/)) { return null; }
  return Lesen.auftraege(doc).map((a) => {
    const m = /^(.*?)\s*\(Stufe\s+(\d+)\)/.exec(a.name || "");
    a.stufe = m ? parseInt(m[2], 10) : null;
    if (m) { a.name = m[1]; } else { a.fehlt.push("stufe"); }
    return a;
  });
})();
// leser/jobs.js
const LeseJobs = (() => (doc) => {
  if (!doc || Lesen.titel(doc, /^Forschung$/)) { return null; }
  const jobs = Lesen.auftraege(doc).filter((a) => !/draussen\.php/.test(a.form.getAttribute("action") || ""));
  return jobs.length || Lesen.titel(doc, /^(Arbeitsamt|Aktionen)/) ? jobs : null;
})();
// leser/kolonie.js
const LeseKolonie = (() => {
  const gramm = (s) => (/^\d+[.,]\d{1,2}$/.test(s) ? parseFloat(s.replace(",", ".")) : Lesen.zahl(s));
  const futter = (kasten) => {
    if (!kasten) { return null; }
    const tabelle = Lesen.listen(kasten).find((t) => Lesen.mitKopf(t).spalte(/^Gramm/) >= 0);
    if (!tabelle) { return /kein Futter/i.test(Lesen.text(kasten)) ? [] : null; }
    const t = Lesen.mitKopf(tabelle);
    const spName = t.spalte(/^Futter/), spGramm = t.spalte(/^Gramm/), spZustand = t.spalte(/^Zustand/);
    return t.zeilen.filter((z) => Lesen.text(z.zellen[spName])).map((z) => {
      const f = { name: Lesen.text(z.zellen[spName]), gramm: gramm(Lesen.text(z.zellen[spGramm])),
        zustand: Lesen.zahl(Lesen.text(z.zellen[spZustand])), posten: null, el: z.el, fehlt: [] };
      const weg = Lesen.eins("a[href*='action=deletefood']", z.el);
      const nr = Lesen.parameter(Lesen.verweis(weg), "foodid");
      f.posten = /^\d+$/.test(nr || "") ? nr : null;
      for (const feld of ["gramm", "zustand", "posten"]) { if (f[feld] === null) { f.fehlt.push(feld); } }
      return f;
    });
  };
  const bildArt = (kasten) => {
    const bild = kasten && Lesen.eins("img[src*='/ants/']", kasten);
    if (!bild) { return null; }
    const name = bild.getAttribute("src").split("?")[0].split("/").pop().replace(/\.\w+$/, "")
      .replace(/_shop$/i, "").replace(/\d+$/, "").replace(/_/g, " ").trim();
    return name || null;
  };
  return (doc) => {
    if (!doc) { return null; }
    const stats = Lesen.eins("[data-formi='stats']", doc), futterEl = Lesen.eins("[data-formi='food']", doc);
    const kopf = Lesen.titel(doc, /^Formicarium\s+(?!wechseln|einrichten)\S/);
    if (!stats && !futterEl) { return null; }
    const k = Lesen.kolonie(stats || futterEl);
    k.el = stats;
    k.futterEl = futterEl;
    k.art = kopf ? Lesen.text(kopf).replace(/^Formicarium\s+/, "") : null;
    if (!k.art) { k.fehlt.push("art"); }
    k.bildArt = bildArt(stats);
    if (!k.id) {
      const feld = futterEl && Lesen.eins("input[name='id']", futterEl);
      const lager = Lesen.eins("a[href*='loc=backtolager']", doc);
      const id = feld ? feld.getAttribute("value") : Lesen.parameter(Lesen.verweis(lager), "id");
      k.id = /^\d+$/.test(id || "") ? id : null;
      if (!k.id) { k.fehlt.push("id"); }
    }
    Lesen.setzeProzent(k, "belegungNest", Lesen.eins("span[id='spacenest']", doc), doc);
    Lesen.setzeProzent(k, "belegungFormi", Lesen.eins("span[id='spaceformi']", doc), doc);
    const balken = Lesen.eins("span[id='escape']", doc);
    const name = Lesen.alle("b", doc).map((b) => Lesen.text(b)).find((s) => /^Ausbruchschutz\b/.test(s));
    k.schutz = null;
    k.schutzArt = null;
    if (balken) {
      k.schutzArt = (name || "").replace(/^Ausbruchschutz:?\s*/, "") || null;
      if (!k.schutzArt) { k.fehlt.push("schutzArt"); }
      Lesen.setzeProzent(k, "schutz", balken, doc);
    } else if (name || Lesen.eins("input[name='action'][value='newescapeprotection']", doc)) {
      k.schutzArt = "keiner";
    } else { k.fehlt.push("schutzArt", "schutz"); }
    k.futter = futter(futterEl);
    if (k.futter === null) { k.fehlt.push("futter"); }
    return k;
  };
})();
// leser/lager.js
const LeseLager = (() => {
  const ABSCHNITTE = { "Ameisen": "ameisen", "Futter": "futter", "Zubehör": "zubehoer", "Formicarien und Nester": "nester", "Möbel": "moebel" };
  const ameisen = (tabelle) => {
    const t = Lesen.mitKopf(tabelle);
    const sp = [/^Name/, /^Königin/, /^Arbeiterin/, /^Nest/].map(t.spalte);
    const aus = [];
    for (const z of t.zeilen) {
      const [art, koeniginnen, arbeiterinnen, nest] = sp.map((i) => Lesen.text(z.zellen[i]));
      if (!art) { continue; }
      const e = { art, koeniginnen: Lesen.zahl(koeniginnen), arbeiterinnen: Lesen.zahl(arbeiterinnen), nest: nest || null, el: z.el };
      if (e.koeniginnen === null || e.arbeiterinnen === null) { return null; }
      aus.push(e);
    }
    return aus;
  };
  const mengen = (tabelle) => {
    const t = Lesen.mitKopf(tabelle);
    const spName = t.spalte(/^Name/), spMenge = t.spalte(/^(in Gramm|Anzahl|Menge)/);
    const aus = new Map();
    for (const z of t.zeilen) {
      const name = Lesen.text(z.zellen[spName]);
      if (!name) { continue; }
      const menge = Lesen.zahl(Lesen.text(z.zellen[spMenge]));
      if (menge === null) { return null; }
      if (aus.has(name)) { aus.get(name).menge += menge; } else { aus.set(name, { name, menge, el: z.el }); }
    }
    return [...aus.values()];
  };
  return (doc) => {
    if (!doc || !Lesen.titel(doc, /Dein Lager/)) { return null; }
    const l = { futter: [], zubehoer: [], nester: [], moebel: [], ameisen: [], tabellen: {}, fehlt: [] };
    let feld = null, unbekannt = false;
    for (const el of Lesen.alle("b, table.liste", doc)) {
      if (el.nodeName === "B") {
        if (!el.closest("table.liste")) { feld = ABSCHNITTE[Lesen.text(el).replace(/:$/, "")] || null; }
        continue;
      }
      if (el.parentElement.closest("table.liste") || Lesen.mitKopf(el).spalte(/^Name/) !== 0) { continue; }
      if (!feld) { unbekannt = true; continue; }
      l.tabellen[feld] = el;
      l[feld] = feld === "ameisen" ? ameisen(el) : mengen(el);
      if (!l[feld]) { l.fehlt.push(feld); }
      feld = null;
    }
    if (unbekannt) {
      for (const f of Object.values(ABSCHNITTE)) { if (!l.tabellen[f]) { l[f] = null; l.fehlt.push(f); } }
    }
    return l;
  };
})();
// leser/lesen.js
const Lesen = (() => {
  const TEXT = 3, ELEMENT = 1;
  const eigen = (el) => !el.hasAttribute("data-myr-huelle")
    && [...(el.classList || [])].some((k) => k.startsWith("myr-"));
  const inEigenem = (el) => {
    for (let e = el; e && e.nodeType === ELEMENT; e = e.parentNode) { if (eigen(e)) { return true; } }
    return false;
  };
  const alle = (sel, wurzel) => Dom.alle(sel, wurzel).filter((e) => !inEigenem(e));
  const eins = (sel, wurzel) => alle(sel, wurzel)[0] || null;
  const istTooltip = (el) => el.nodeName === "SPAN" && el.parentNode && el.parentNode.nodeName === "A"
    && el.parentNode.classList.contains("tooltip");
  const rohtext = (el, ohne) => {
    let aus = "";
    const lauf = (n) => {
      for (let k = n.firstChild; k; k = k.nextSibling) {
        if (k.nodeType === TEXT) { aus += k.nodeValue; continue; }
        if (k.nodeType !== ELEMENT) { continue; }
        if (k.nodeName === "BR") { aus += " "; continue; }
        if (/^(SCRIPT|STYLE|SELECT|TEXTAREA)$/.test(k.nodeName)) { continue; }
        if (eigen(k) || istTooltip(k) || (ohne && k.matches(ohne))) { continue; }
        lauf(k);
      }
    };
    if (el) { lauf(el); }
    return aus;
  };
  const glatt = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const text = (el, ohne) => glatt(rohtext(el, ohne));
  const zahl = (s) => {
    const m = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?=$|\s|%|€)/.exec(glatt(s));
    return m ? Format.leseZahl(m[0]) : null;
  };
  const cent = (s) => {
    const w = zahl(s);
    return w === null ? null : Math.round(w * 100);
  };
  const centNach = (beschriftung, s) => {
    const m = new RegExp(beschriftung + "\\s*(-?[\\d.]+(?:,\\d{1,2})?)").exec(s);
    return m ? cent(m[1]) : null;
  };
  const zeitpunkt = (s) => {
    const m = /(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s || "");
    if (!m) { return null; }
    const ms = Zeit.vonBerlin({ j: +m[3] + (m[3].length === 2 ? 2000 : 0), m: +m[2], t: +m[1], h: +(m[4] || 0), min: +(m[5] || 0), s: +(m[6] || 0) });
    return Number.isFinite(ms) ? ms : null;
  };
  const parameter = (adresse, name) => {
    const m = new RegExp("[?&]" + name + "=([^&#]*)").exec(adresse || "");
    return m ? m[1] : null;
  };
  const verweis = (el) => (el && el.getAttribute("href")) || "";
  const titel = (doc, muster) => alle("h3", doc).find((h) => muster.test(text(h))) || null;
  const listen = (wurzel) => alle("table.liste", wurzel)
    .filter((t) => !(t.parentElement && t.parentElement.closest("table.liste")));
  const zeilen = (tabelle) => alle("tr", tabelle).filter((tr) => tr.closest("table") === tabelle);
  const zellen = (tr) => [...tr.children].filter((z) => /^T[DH]$/.test(z.nodeName) && !eigen(z));
  const mitKopf = (tabelle) => {
    const tr = zeilen(tabelle);
    const kopf = tr.length ? zellen(tr[0]).map((z) => text(z)) : [];
    const spalte = (muster) => kopf.findIndex((k) => muster.test(k));
    return { kopf, spalte, zeilen: tr.slice(1).map((el) => ({ el, zellen: zellen(el) })) };
  };
  const paare = (wurzel) => {
    const map = new Map();
    for (const tr of alle("tr", wurzel)) {
      if (tr.querySelector("table")) { continue; }
      const z = zellen(tr);
      if (z.length < 2) { continue; }
      const name = text(z[0]).split(":")[0].trim();
      if (name && !map.has(name)) { map.set(name, z[1]); }
    }
    return map;
  };
  const suche = (map, muster) => {
    for (const [name, zelle] of map) { if (muster.test(name)) { return { name, zelle }; } }
    return null;
  };
  const prozent = (span, wurzel) => {
    if (!span) { return null; }
    const muster = new RegExp("\\$\\(\\s*['\"]" + span.id.replace(/[^\w-]/g, "\\$&") + "['\"]\\s*\\)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)");
    for (const bereich of [span.closest("td"), wurzel]) {
      if (!bereich) { continue; }
      for (const s of Dom.alle("script", bereich)) {
        const m = muster.exec(s.textContent);
        if (m) { return { wert: parseFloat(m[1]), gerundet: false }; }
      }
    }
    let sichtbar = null;
    for (let n = span.nextSibling; n && n.nodeName !== "BR" && sichtbar === null; n = n.nextSibling) {
      if (n.nodeType === ELEMENT && (n.nodeName === "SCRIPT" || eigen(n))) { continue; }
      const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*%/.exec(n.nodeType === TEXT ? n.nodeValue : rohtext(n));
      if (m) { sichtbar = m[1].replace(",", "."); }
    }
    if (sichtbar === null) { return null; }
    const zahlSichtbar = parseFloat(sichtbar);
    if (sichtbar.includes(".")) { return { wert: zahlSichtbar, gerundet: false }; }
    const bild = Dom.eins("img", span);
    const b = bild && /^\s*(-?\d+(?:[.,]\d+)?)\s*%/.exec(bild.getAttribute("title") || bild.getAttribute("alt") || "");
    const zahlBild = b ? parseFloat(b[1].replace(",", ".")) : null;
    if (zahlBild !== null && Math.abs(zahlBild - zahlSichtbar) <= 1) { return { wert: zahlBild, gerundet: false }; }
    return { wert: zahlSichtbar, gerundet: true };
  };
  const setzeProzent = (ziel, feld, span, wurzel) => {
    const p = prozent(span, wurzel);
    ziel[feld] = p ? p.wert : null;
    if (!p) { ziel.fehlt.push(feld); } else if (p.gerundet) { ziel.gerundet.push(feld); }
  };
  const ZAHLEN = [["koeniginnen", /^Königin(nen)?$/], ["arbeiterinnen", /^Arbeiterin(nen)?$/], ["eier", /^Eier$/],
    ["larven", /^Larven$/], ["puppen", /^Puppen$/], ["punkte", /^Punkte$/]];
  const kolonie = (kasten) => {
    const k = { id: null, art: null, koeniginnen: null, arbeiterinnen: null, eier: null, larven: null, puppen: null,
      punkte: null, nest: null, nestbecken: false, formi: null, hungerZucker: null, hungerProtein: null, pilz: null, koerner: null,
      warnung: null, el: kasten, zellen: {}, gerundet: [], fehlt: [] };
    const map = paare(kasten);
    for (const [feld, muster] of ZAHLEN) {
      const p = suche(map, muster);
      if (p) { k.zellen[feld] = p.zelle; k[feld] = zahl(text(p.zelle)); }
      if (k[feld] === null) { k.fehlt.push(feld); }
    }
    for (const [feld, muster] of [["nest", /^Nest(becken)?$/], ["formi", /^Formicarium$/]]) {
      const p = suche(map, muster);
      if (p) {
        k.zellen[feld] = p.zelle;
        k[feld] = text(p.zelle) || null;
        if (feld === "nest") { k.nestbecken = p.name === "Nestbecken"; }
      } else { k.fehlt.push(feld); }
    }
    const zucker = eins("span[id^='sugarhunger']", kasten), protein = eins("span[id^='proteinhunger']", kasten);
    const hZucker = suche(map, /^(Hunger \(Zucker|Körner)/), hProtein = suche(map, /^(Hunger \(Prot|Pilz)/);
    for (const [paar, balken, feld] of [
      [hZucker, zucker, hZucker && /^Körner/.test(hZucker.name) ? "koerner" : "hungerZucker"],
      [hProtein, protein, hProtein && /^Pilz/.test(hProtein.name) ? "pilz" : "hungerProtein"]]) {
      if (paar) { k.zellen[feld] = paar.zelle; }
      setzeProzent(k, feld, balken, kasten);
    }
    for (const s of [zucker, protein]) {
      const m = s && /^(?:sugar|protein)hunger(\d+)$/.exec(s.id);
      if (m && !k.id) { k.id = m[1]; }
    }
    return k;
  };
  const restSekunden = (wurzel, nurId) => {
    for (const s of Dom.alle("script", wurzel)) {
      const re = /taskcounter\(\s*(["'])([\w-]+)\1\s*,\s*(["'])((?:(?!\3)[^\\]|\\.)*)\3\s*,\s*(\d+)\s*[,)]/g;
      let m;
      while ((m = re.exec(s.textContent))) {
        if (!nurId || m[2] === nurId) { return { sekunden: parseInt(m[5], 10), vorspann: m[4] }; }
      }
    }
    return null;
  };
  const letzte = (muster, s) => { let m, aus = null; while ((m = muster.exec(s))) { aus = m[1]; } return aus; };
  const auftrag = (form, status) => {
    const kopf = eins("b", form), t = text(form);
    const nummer = eins("input[name='taketask'], input[name='takejob'], input[name^='cancel']", form);
    const knopf = eins("input[type='submit'], button", form);
    const rest = restSekunden(form);
    const laeuft = !!rest || !!(nummer && /^cancel/.test(nummer.name))
      || !!(knopf && /abbrechen/i.test(knopf.value || text(knopf)));
    const a = { name: text(kopf) || null, aufgabe: (nummer && nummer.getAttribute("value")) || null,
      dauer: null, kosten: centNach("Kosten:", t), lohn: centNach("Lohn:", t), laeuft, rest: null, bis: null,
      frei: !laeuft && !!knopf && !knopf.disabled, el: form.closest("[id='shopitem']") || form, form, titel: kopf, knopf, fehlt: [] };
    if (!a.name) { a.fehlt.push("name"); }
    if (laeuft) {
      const uhr = letzte(/(\d+:\d{2}:\d{2})/g, t);
      a.rest = rest ? rest.sekunden * 1000 : (uhr ? Zeit.leseDauer(uhr) : null);
      if (a.rest === null) { a.fehlt.push("rest"); }
      a.bis = status && status.aktionBis;
      if (!a.bis) { a.bis = status && status.serverzeit !== null && a.rest !== null ? status.serverzeit + a.rest : null; }
    } else {
      const uhr = letzte(/Dauer:\s*(\d+:\d{2}:\d{2})/g, t);
      a.dauer = uhr ? Zeit.leseDauer(uhr) : null;
      if (a.dauer === null && !eins("select[name='dauer']", form)) { a.fehlt.push("dauer"); }
    }
    if (a.kosten === null && a.lohn === null) { a.fehlt.push("kosten"); }
    return a;
  };
  const auftraege = (doc) => {
    const status = LeseStatus(doc);
    return alle("form", doc)
      .filter((f) => eins("input[name='taketask'], input[name='takejob'], input[name^='cancel'], [id='taskc']", f))
      .map((f) => auftrag(f, status));
  };
  const seiten = (doc) => alle("a[href*='startpos=']", doc).filter((a) => /^\d+$/.test(text(a)))
    .map((a) => ({ nr: parseInt(text(a), 10), ab: parseInt(parameter(verweis(a), "startpos"), 10) || 0, pfad: verweis(a) }));
  return { alle, eins, eigen, text, rohtext, glatt, zahl, cent, centNach, zeitpunkt, parameter, verweis, titel,
    listen, zeilen, zellen, mitKopf, paare, suche, prozent, setzeProzent, kolonie, restSekunden, auftraege, seiten };
})();
// leser/nachrichten.js
const LeseNachrichten = (() => (doc) => {
  const titel = doc && Lesen.titel(doc, /^Private Nachrichten ?:/i);
  if (!titel) { return null; }
  const n = { ordner: /ausgang/i.test(Lesen.text(titel)) ? "ausgang" : "eingang", zeilen: [], seiten: Lesen.seiten(doc), tabelle: null, fehlt: [] };
  n.tabelle = Lesen.listen(doc).find((t) => Lesen.mitKopf(t).spalte(/^Betreff/) >= 0) || null;
  if (!n.tabelle) {
    if (Lesen.eins("a[href*='action=readmessage']", doc)) { n.zeilen = null; n.fehlt.push("zeilen"); }
    return n;
  }
  const t = Lesen.mitKopf(n.tabelle), sp = { absender: t.spalte(/^(Absender|Empfänger)/), betreff: t.spalte(/^Betreff/), zeit: t.spalte(/^Zeit/) };
  for (const z of t.zeilen) {
    const link = Lesen.eins("a[href*='action=readmessage']", z.el);
    if (!link) { continue; } // letzte Zeile: Knopf "Löschen"
    const zellen = {};
    for (const [feld, i] of Object.entries(sp)) { if (z.zellen[i]) { zellen[feld] = z.zellen[i]; } }
    const spieler = zellen.absender && Lesen.eins("a[href*='profil.php']", zellen.absender);
    const r = { id: Lesen.parameter(Lesen.verweis(link), "id"), absender: Lesen.text(zellen.absender) || null,
      absenderId: Lesen.parameter(Lesen.verweis(spieler), "id"), betreff: Lesen.text(link), zeit: Lesen.zeitpunkt(Lesen.text(zellen.zeit)),
      neu: !!Lesen.eins("img[src*='email_new']", z.el), haken: Lesen.eins("input[type='checkbox']", z.el), el: z.el, zellen, fehlt: [] };
    for (const f of ["id", "absender", "zeit"]) { if (r[f] === null) { r.fehlt.push(f); } }
    n.zeilen.push(r);
  }
  return n;
})();
// leser/profil.js
const LeseProfil = (() => {
  const EINZELN = [["punkte", /^Punkte$/], ["rang", /^aktueller Rang$/], ["besterRang", /^bester Rang$/],
    ["ameisenpunkte", /^Ameisenpunkte$/], ["forschungspunkte", /^Forschungspunkte$/]];
  const ZAEHLER = [["ameisen", /^Ameisen gefangen/], ["futtertiere", /^Futtertiere/], ["samen", /^Samen/], ["blaetter", /^Blätter/],
    ["pizzen", /^Pizzen/], ["toiletten", /^Toiletten/], ["regale", /^Regale/], ["sortiert", /^Ameisen sortiert/],
    ["studenten", /^Studenten/], ["plakate", /^Plakate/]];
  const GELD = [["erarbeitet", /^Geld erarbeitet/], ["anzeigenVerkauft", /Kleinanzeigen verkauft/], ["anzeigenGekauft", /Kleinanzeigen gekauft/],
    ["shopVerkauft", /Ameisenshop verkauft/], ["shopGekauft", /Ameisenshop gekauft/]];
  const STUNDEN = [["ameisen", ZAEHLER[0][1]], ["futtertiere", ZAEHLER[1][1]], ["samen", ZAEHLER[2][1]], ["blaetter", ZAEHLER[3][1]], ["arbeit", GELD[0][1]]];
  return (doc) => {
    if (!doc) { return null; }
    const seit = Lesen.alle("td", doc).find((z) => Lesen.text(z) === "registriert seit:");
    if (!seit) { return null; }
    const p = { id: null, name: Lesen.text(Lesen.eins("h2", doc)) || null, eigen: false, punkte: null, rang: null, besterRang: null,
      ameisenpunkte: null, forschungspunkte: null, zaehler: {}, stunden: {}, geld: {}, abzeichen: [], ausgewachsen: [], kolonien: [], fehlt: [] };
    p.id = Lesen.parameter(Lesen.verweis(Lesen.eins("a[href*='action=sendmessage'][href*='id=']", doc)), "id");
    const status = LeseStatus(doc);
    p.eigen = !!(status && p.id && status.id === p.id);
    for (const f of ["id", "name"]) { if (!p[f]) { p.fehlt.push(f); } }
    const anker = Lesen.alle("td", doc).find((z) => Lesen.text(z) === "Forschungspunkte:");
    const map = anker ? Lesen.paare(anker.closest("table")) : new Map();
    const wert = (muster) => { const x = Lesen.suche(map, muster); return x ? Lesen.text(x.zelle) : null; };
    const lies = (ziel, liste, wandle, pflicht, vor) => {
      for (const [feld, muster] of liste) {
        const s = wert(muster);
        ziel[feld] = s === null ? null : wandle(s);
        if (ziel[feld] === null && (pflicht || s !== null)) { p.fehlt.push(vor + feld); }
      }
    };
    lies(p, EINZELN, Lesen.zahl, true, "");
    lies(p.zaehler, ZAEHLER, Lesen.zahl, false, "zaehler.");
    lies(p.geld, GELD, Lesen.cent, true, "geld.");
    for (const [feld, muster] of STUNDEN) {
      const m = /\((\d[\d.]*) h\)/.exec(wert(muster) || "");
      p.stunden[feld] = m ? Lesen.zahl(m[1]) : null;
    }
    for (const bild of Lesen.alle("img[src*='img/awards/']", doc)) {
      const tr = bild.closest("tr"), s = tr ? Lesen.text(tr) : "";
      if (!s) { continue; }
      p.abzeichen.push(s);
      const m = /^ausgewachsene (.+) Kolonie$/.exec(s);
      if (m) { p.ausgewachsen.push(m[1]); }
    }
    let drin = false;
    for (const el of Lesen.alle("h3, div[id='shopitem']", doc)) {
      if (el.nodeName === "H3") { drin = /^Formicarien von\b/.test(Lesen.text(el)); continue; }
      if (!drin) { continue; }
      const art = Lesen.text(Lesen.eins("b", el)), s = Lesen.text(el);
      if (!art) { continue; }
      const m = /^ in (.+?) und (.+?) (\d[\d.]*) Königin(?:nen)? und (\d[\d.]*) Arbeiterin/.exec(s.slice(art.length));
      p.kolonien.push({ art, nest: m ? m[1] : null, formi: m ? m[2] : null, koeniginnen: m ? Lesen.zahl(m[3]) : null, arbeiterinnen: m ? Lesen.zahl(m[4]) : null });
      if (!m && !p.fehlt.includes("kolonien")) { p.fehlt.push("kolonien"); }
    }
    return p;
  };
})();
// leser/rangliste.js
const LeseRangliste = (() => {
  const ART = { userstats: "gesamt", research: "forschung", ants: "ameisen" };
  return (doc) => {
    if (!doc) { return null; }
    let aus = null;
    for (const tabelle of Lesen.listen(doc)) {
      const zeilen = [], ids = new Set();
      let fehler = 0;
      for (const el of Lesen.zeilen(tabelle)) {
        const z = Lesen.zellen(el);
        const spieler = z.length === 3 && Lesen.eins("a[href*='profil.php']", z[1]);
        if (!spieler) { continue; }
        const r = { rang: Lesen.zahl(Lesen.text(z[0])), id: Lesen.parameter(Lesen.verweis(spieler), "id"), name: Lesen.text(spieler),
          punkte: Lesen.zahl(Lesen.text(z[2])), el };
        if (r.rang === null || r.punkte === null || !/^\d+$/.test(r.id || "") || ids.has(r.id)) { fehler++; continue; }
        ids.add(r.id);
        zeilen.push(r);
      }
      if (zeilen.length || fehler) { aus = { zeilen, tabelle, fehler }; break; }
    }
    if (!aus) { return null; }
    const aktiv = Lesen.alle("a[href*='stats.php?s=']", doc).find((a) => Lesen.eins("b", a));
    const s = Lesen.parameter(Lesen.verweis(aktiv), "s");
    return { art: ART[s] || s, zeilen: aus.zeilen, lueckenlos: !aus.fehler && aus.zeilen.every((z, i) => z.rang === aus.zeilen[0].rang + i),
      seiten: Lesen.seiten(doc), tabelle: aus.tabelle, fehlt: aus.fehler ? ["zeilen"] : [] };
  };
})();
// leser/server.js
const LeseServer = (() => (doc) => {
  if (!doc) { return null; }
  const titel = Lesen.alle("b", doc).find((b) => Lesen.text(b) === "Serverstatistiken")
    || Lesen.alle("td", doc).find((z) => /^Dauer des letzten Tick/.test(Lesen.text(z)));
  if (!titel) { return null; }
  const map = Lesen.paare(titel.closest("table") || doc);
  const tick = Lesen.suche(map, /^Dauer des letzten Tick/);
  const s = { tickDauer: null, werte: {}, fehlt: [] };
  const m = tick && /^(\d+(?:[.,]\d+)?)\s*s$/.exec(Lesen.text(tick.zelle));
  if (m) { s.tickDauer = Math.round(parseFloat(m[1].replace(",", ".")) * 1000); } else { s.fehlt.push("tickDauer"); }
  for (const [name, zelle] of map) {
    const t = Lesen.text(zelle);
    if ((tick && name === tick.name) || Lesen.zahl(t) === null) { continue; }
    s.werte[name] = /€/.test(t) ? Lesen.cent(t) : Lesen.zahl(t);
  }
  return s;
})();
// leser/status.js
const LeseStatus = (() => {
  return (doc) => {
    const kopf = doc && Dom.eins("[id='status']", doc);
    if (!kopf) { return null; }
    const t = Lesen.text(kopf, "#message, #error, #headercountdown");
    const profil = Lesen.eins("a[href*='profil.php?id=']", kopf);
    if (!profil && !/Geld:/.test(t)) { return null; } // abgemeldet
    const s = { geld: Lesen.centNach("Geld:", t), punkte: null, name: Lesen.text(profil) || null,
      id: profil ? Lesen.parameter(Lesen.verweis(profil), "id") : null, aktionBis: null, serverzeit: Zeit.ausSeite(doc),
      ungelesen: null, fehlt: [] };
    const p = /Punkte:\s*(-?[\d.]+)/.exec(t);
    s.punkte = p ? Lesen.zahl(p[1]) : null;
    if (Dom.eins("img[src*='email_new']", kopf)) { s.ungelesen = true; }
    else if (Dom.eins("img[src*='email_old']", kopf)) { s.ungelesen = false; }
    const zaehler = Lesen.restSekunden(kopf, "headercountdown");
    const feld = Dom.eins("[id='headercountdown']", kopf);
    const anzeige = (zaehler ? zaehler.vorspann : "") + " " + (feld ? feld.textContent : "");
    const bis = /bis\s+(\d.*)/.exec(anzeige);
    s.aktionBis = bis ? Lesen.zeitpunkt(bis[1]) : null;
    if (s.aktionBis === null && zaehler) { s.fehlt.push("aktionBis"); }
    for (const f of ["geld", "punkte", "name", "id", "serverzeit", "ungelesen"]) { if (s[f] === null) { s.fehlt.push(f); } }
    return s;
  };
})();
// leser/suche.js
const LeseSuche = (() => {
  const EINHEIT = { S: 3600000, M: 60000 };
  const ort = (a) => {
    const cat = Lesen.eins("input[name='cat']", a.form), nr = cat ? cat.getAttribute("value") : "";
    a.art = nr === "1" ? "ameisen" : nr === "2" ? "futter" : null;
    if (!a.art) { a.fehlt.push("art"); }
    if (a.laeuft && a.name) { a.name = a.name.replace(/ für \d+ (Stunden?|Minuten?)$/, ""); }
    const wahl = Lesen.eins("select[name='dauer']", a.form);
    a.dauern = wahl ? Dom.alle("option", wahl).map((el) => {
      const m = /\d+:\d{2}:\d{2}/.exec(el.textContent), min = parseInt(el.getAttribute("value"), 10);
      return { ms: m ? Zeit.leseDauer(m[0]) : Number.isFinite(min) ? min * 60000 : null, el };
    }) : [];
    return a;
  };
  const ergebnis = (z, spZeit, spText) => {
    const text = Lesen.rohtext(z.zellen[spText]).trim().replace(/[\t\r\n]+/g, " ");
    const e = { zeit: Lesen.zeitpunkt(Lesen.text(z.zellen[spZeit])), text, dauer: null, ort: null, anzahl: null, was: null, funde: [], el: z.el, fehlt: [] };
    if (e.zeit === null) { e.fehlt.push("zeit"); }
    const m = /^Nach (\d+) (Stunde|Minute)n?(?: in (.+?))? (\d[\d.]*) (\S+) gefunden(?:: ?(.*))?$/.exec(Lesen.glatt(text));
    if (!m) { e.fehlt.push("ergebnis"); return e; }
    e.dauer = parseInt(m[1], 10) * EINHEIT[m[2][0]];
    e.ort = m[3] || null;
    e.anzahl = Lesen.zahl(m[4]);
    e.was = m[5];
    const funde = new Map();
    for (const teil of (m[6] || "").split(",").map((s) => s.trim()).filter(Boolean)) {
      const f = /^(\d[\d.]*) (\S.*)$/.exec(teil), name = f ? f[2] : teil;
      funde.set(name, (funde.get(name) || 0) + (f ? Lesen.zahl(f[1]) : 1));
    }
    e.funde = [...funde].map(([name, menge]) => ({ name, menge }));
    return e;
  };
  return (doc) => {
    if (!doc) { return null; }
    const s = { orte: [], ergebnisse: null, reagenzglaeser: null, fehlt: [] };
    s.orte = Lesen.auftraege(doc).filter((a) => /draussen\.php/.test(a.form.getAttribute("action") || "")).map(ort);
    if (s.orte.some((o) => o.art === "ameisen")) {
      const m = /Reagenzgläser im Lager:\s*([\d.]+)/.exec(Lesen.text(doc.body || doc));
      s.reagenzglaeser = m ? Lesen.zahl(m[1]) : null;
      if (s.reagenzglaeser === null) { s.fehlt.push("reagenzglaeser"); }
    }
    let feld = null;
    for (const el of Lesen.alle("h3, table.liste", doc)) {
      if (el.nodeName === "H3") {
        const t = Lesen.text(el);
        feld = !/Ergebnis/i.test(t) ? null : /Futter(tier)?suche/i.test(t) ? "futter" : /(Königinnen|Ameisen)suche/i.test(t) ? "ameisen" : null;
        if (feld) { (s.ergebnisse = s.ergebnisse || { ameisen: null, futter: null })[feld] = []; }
        continue;
      }
      if (!feld || el.parentElement.closest("table.liste")) { continue; }
      const t = Lesen.mitKopf(el), spZeit = t.spalte(/^Datum/), spText = t.spalte(/^Ergebnis/);
      if (spZeit < 0 || spText < 0) { s.ergebnisse[feld] = null; s.fehlt.push(feld); }
      else { s.ergebnisse[feld] = t.zeilen.filter((z) => z.zellen.some((c) => Lesen.text(c))).map((z) => ergebnis(z, spZeit, spText)); }
      feld = null;
    }
    return s.orte.length || s.ergebnisse ? s : null;
  };
})();
// leser/uebersicht.js
const LeseUebersicht = (() => (doc) => {
  if (!doc || !Lesen.titel(doc, /^Deine Formicarien/)) { return null; }
  return Lesen.alle("div[id='shopitem']", doc)
    .filter((k) => Lesen.eins("span[id^='sugarhunger']", k) || Lesen.suche(Lesen.paare(k), /^(Arbeiterinnen|Larven)$/))
    .map((kasten) => {
      const k = Lesen.kolonie(kasten);
      const art = Lesen.suche(Lesen.paare(kasten), /^Art$/);
      if (art) { k.zellen.art = art.zelle; k.art = Lesen.text(art.zelle) || null; }
      if (!k.art) { k.fehlt.push("art"); }
      if (!k.id) {
        const a = Lesen.eins("a[href*='cat=9']", kasten);
        k.id = a && /^\d+$/.test(Lesen.parameter(Lesen.verweis(a), "id") || "") ? Lesen.parameter(Lesen.verweis(a), "id") : null;
        if (!k.id) { k.fehlt.push("id"); }
      }
      const rot = Lesen.eins("font[color='red']", kasten);
      k.warnung = Lesen.text(rot) || null;
      return k;
    });
})();
// leser/zucht.js
const LeseZucht = (() => (doc) => {
  if (!doc || !Lesen.titel(doc, /^Futtertierzucht/)) { return null; }
  const aus = [];
  for (const kasten of Lesen.alle("div[id='shopitem']", doc)) {
    const nr = Lesen.eins("input[name='boxid']", kasten), box = nr ? (nr.getAttribute("value") || "").trim() : "";
    if (!/^\d+$/.test(box)) { continue; } // "neue Futtertierzucht einrichten" ist keine Box
    const b = { box, sorte: null, behaelter: null, groesse: null, menge: null, platz: null, status: null, lager: null,
      el: kasten, zellen: {}, gerundet: [], fehlt: [] };
    const map = Lesen.paare(kasten);
    const zelle = (feld, muster) => {
      const p = Lesen.suche(map, muster);
      if (p) { b.zellen[feld] = p.zelle; }
      return p ? p.zelle : null;
    };
    const sorte = zelle("sorte", /^Art$/), name = sorte && Lesen.eins("b", sorte);
    b.sorte = Lesen.text(name || sorte).replace(/\s*\(auf Lager.*$/, "") || null;
    const lager = /auf Lager:\s*([\d.]+)/i.exec(Lesen.text(sorte));
    b.lager = lager ? Lesen.zahl(lager[1]) : null;
    b.behaelter = Lesen.text(zelle("behaelter", /^Behälter$/)) || null;
    b.groesse = /klein/i.test(b.behaelter || "") ? 400 : /groß/i.test(b.behaelter || "") ? 800 : null;
    b.menge = Lesen.zahl(Lesen.text(zelle("menge", /^Anzahl$/)));
    zelle("platz", /^Platzverbrauch$/);
    zelle("status", /^Status$/);
    Lesen.setzeProzent(b, "platz", Lesen.eins("[id='stats2" + box + "']", kasten), kasten);
    Lesen.setzeProzent(b, "status", Lesen.eins("[id='stats" + box + "']", kasten), kasten);
    for (const f of ["sorte", "behaelter", "groesse", "menge", "lager"]) { if (b[f] === null) { b.fehlt.push(f); } }
    aus.push(b);
  }
  return aus;
})();
// daten/10_katalog.js
const Katalog = (() => {
  const FASSUNG = 1;
  const SERVER = { n: "Normalserver", s: "Speedserver", b: "beide Server" };
  const TAKT = { n: 60, s: 12 }; // Ticklänge in Minuten
  const EINTRAG = "\x1e", TEIL = "\x1f";
  const reihe = (name, art, felder, mehr = {}) => {
    const liste = felder.split(" ").map((f) => {
      const p = f.lastIndexOf("/");
      return p < 0 ? { name: f, typ: "zahl" } : { name: f.slice(0, p), typ: f.slice(p + 1) };
    });
    const alle = liste.map((f, i) => i);
    return {
      name, felder: liste, blatt: name, je: "", bekannt: liste.length,
      gruppen: [alle], naeher: [null], ...mehr, art,
    };
  };
  const zahl = (s) => (s === null ? -1 : Number(s));
  const hoechsterPosten = (zelle) => {
    if (!zelle) { return 0; }
    return Math.max(...zelle.split(EINTRAG).map((e) => Number(e.split(TEIL)[2]) || 0));
  };
  const liste = [
    reihe("kolonie", "tick",
      "arbeiterinnen eier larven puppen punkte hungerZucker hungerProtein pilz koeniginnen nest/kuerzel formi/kuerzel art/kuerzel koerner",
      { je: "Kolonie", naeher: [(f) => [-(zahl(f[1]) + zahl(f[2]) + zahl(f[3])), zahl(f[7]) + zahl(f[12]) - zahl(f[5]) - zahl(f[6])]] }),
    reihe("detail", "tick", "futter/posten schutz belegungFormi belegungNest schutzArt/kuerzel",
      { je: "Kolonie", naeher: [(f) => [hoechsterPosten(f[0])]] }),
    reihe("konto", "tick", "geld punkte tickdauer kolonien",
      { gruppen: [[0], [1], [2], [3]], naeher: [null, (f) => [zahl(f[1])], null, null] }),
    reihe("preise", "tick", "cent/mengen", { direkt: true }),
    ...["futter", "zubehoer", "nester", "moebel"].map((n) =>
      reihe("lager." + n, "stand", "menge/mengen", { blatt: "lager", direkt: true })),
    reihe("lager.ameisen", "stand", "koeniginnen:arbeiterinnen/mengen", { blatt: "lager", direkt: true }),
    reihe("zucht", "stand", "menge status platz lager sorte/kuerzel groesse", { je: "Box" }),
    reihe("zucht.wechsel", "ereignis", "box menge status sorte/kuerzel groesse aktion/text", { blatt: "zucht" }),
    reihe("fuetterung", "ereignis", "kolonie sorte/kuerzel gramm posten", { kennfeld: 3 }),
    reihe("funde", "ereignis", "suche/kuerzel text/text"),
    reihe("zustand", "eintrag", "wert/text zeit/text"),
    reihe("option", "eintrag", "wert/text", { blatt: "einstellungen" }),
    reihe("feld", "eintrag", "wert/text", { blatt: "einstellungen" }),
    reihe("geraet", "eintrag", "wert/text", { blatt: "einstellungen" }), // nur vom Umwandler, siehe Sicherung
  ];
  const nach = new Map(liste.map((r, i) => [r.name, { ...r, rang: i }]));
  const MARKEN = ["gesucht", "markierung"];
  const blattVon = (name, id) => {
    if (name === "zustand") { return MARKEN.includes(id) ? "marken" : "zustand"; }
    const r = nach.get(name);
    return r ? r.blatt : name.split(".")[0];
  };
  const kennung = (r, t, f) =>
    r.kennfeld !== undefined && f[r.kennfeld] !== null
      ? "p" + f[r.kennfeld]
      : new Date(t * 1000).toISOString().slice(0, 19) + " " + f.map((x) => (x === null ? "?" : x)).join(" ");
  return {
    FASSUNG, SERVER, TAKT, EINTRAG, TEIL,
    reihe: (name) => nach.get(name), namen: () => [...nach.keys()], blattVon, kennung,
  };
})();
// daten/20_blatt.js
const Blatt = (() => {
  const { FASSUNG, SERVER, TAKT, EINTRAG, TEIL } = Katalog;
  const KENNWORT = "Ameisenblatt", SCHLUSS = "Sicherung";
  const TYPEN = { zahl: "", kuerzel: " (Kürzel)", mengen: " (Mengen)", posten: " (Posten)", text: " (Text)" };
  const ARTEN = { tick: "je Tick", stand: "Stand", ereignis: "Ereignis", eintrag: "Eintrag" };
  const ERKLAERUNG = [
    "# Messwerte aus dem Browserspiel eatenbyants.de. Felder trennt ein Tab, alle Zeiten sind UTC.",
    "# 21T19 = 21. des Monats aus Zeile 1, 19 Uhr. 21T10/21T15 = an jedem Tick von 10 bis 15 Uhr dieser Wert.",
    "# Leeres oder fehlendes Feld = wie in der Zeile darüber. ? = unbekannt. - = leer. Kürzel stehen unten.",
    "# Mengen: a120 = 120 von a, nur Änderungen zur Zeile darüber, a- = weg. a3:470 = zwei Werte, a:471 = nur der zweite neu.",
    "# Posten: einzelne Futterstücke mit Gramm:Zustand in Prozent; \"Posten\" nennt Kürzel, Sorte und Nummer im Spiel.",
  ];
  const fehler = (art, text) => Object.assign(new Error(text), { art });
  const kaputt = (text) => fehler("kaputt", text);
  const pruefsumme = (text, ende = text.length) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < ende; i++) { h = Math.imul(h ^ text.charCodeAt(i), 16777619); }
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  const ZWEI = [...new Array(100).keys()].map((i) => (i < 10 ? "0" : "") + i);
  const TAG = 86400;
  const monatVon = (t) => new Date(t * 1000).toISOString().slice(0, 7);
  const grenzen = (monat) => {
    const m = /^(\d{4})-(\d\d)$/.exec(monat);
    if (!m) { return [0, 0]; }
    return [Date.UTC(+m[1], +m[2] - 1, 1) / 1000, Date.UTC(+m[1], +m[2], 1) / 1000];
  };
  const zeitText = (t, [ab, bis]) => {
    const s = ((t % TAG) + TAG) % TAG, min = Math.floor(s / 60) % 60, sek = s % 60;
    const tag = t >= ab && t < bis
      ? ZWEI[Math.floor((t - ab) / TAG) + 1]
      : new Date(t * 1000).toISOString().slice(0, 10);
    return tag + "T" + ZWEI[Math.floor(s / 3600)] + (min || sek ? ":" + ZWEI[min] : "") + (sek ? ":" + ZWEI[sek] : "");
  };
  const ZEIT = /^(?:(\d{4}-\d\d)-)?([0-3]\d)T([0-2]\d)(?::([0-5]\d)(?::([0-5]\d))?)?$/;
  const zeitLesen = (s, ab) => {
    const m = ZEIT.exec(s);
    if (!m) { throw kaputt("Zeitangabe " + s); }
    const basis = m[1] ? grenzen(m[1])[0] : ab;
    if (!basis || m[2] === "00") { throw kaputt("Zeitangabe " + s); }
    return basis + (m[2] - 1) * TAG + m[3] * 3600 + (m[4] || 0) * 60 + (m[5] ? +m[5] : 0);
  };
  const ESC = { "\\": "\\\\", "\t": "\\t", "\n": "\\n", "\r": "" };
  const escText = (s) => {
    if (s === "") { return "-"; }
    if (s === "-" || s === "?" || s[0] === "[") { return "\\" + s.replace(/[\\\t\n\r]/g, (c) => ESC[c]); } // "[" beginnt einen Abschnitt
    return s.replace(/[\\\t\n\r]/g, (c) => ESC[c]);
  };
  const textLesen = (s) => {
    if (s === "-") { return ""; }
    return s.indexOf("\\") < 0 ? s : s.replace(/\\(.)/g, (x, c) => (c === "t" ? "\t" : c === "n" ? "\n" : c));
  };
  const kurz = (i) => {
    let s = "";
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) { s = String.fromCharCode(97 + ((i - 1) % 26)) + s; }
    return s;
  };
  const teileKuerzen = (neu, alt) => {
    if (alt === undefined || neu.indexOf(":") < 0) { return neu; }
    const n = neu.split(":"), a = alt.split(":");
    if (n.length !== a.length) { return neu; }
    const s = n.map((x, i) => (x === a[i] ? "" : x)).join(":").replace(/:+$/, "");
    return s;
  };
  const teileErgaenzen = (s, alt) => {
    if (alt === undefined) {
      if (s === "" || s.startsWith(":") || s.endsWith(":")) { throw kaputt("Menge ohne Vorgänger"); }
      return s;
    }
    const a = alt.split(":"), n = s.split(":");
    if (n.length > a.length) { throw kaputt("Menge " + s); }
    return a.map((x, i) => (n[i] ? n[i] : x)).join(":");
  };
  const zahlVor = (a, b) => (a === b ? 0 : a === "?" ? 1 : b === "?" ? -1 : a - b);
  const postenOrdnen = (liste) => liste.sort((x, y) =>
    zahlVor(x[2], y[2]) || zahlVor(x[3] || "?", y[3] || "?") || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0) || zahlVor(x[1], y[1]));
  const postenZelle = (liste) => postenOrdnen(liste).map((p) => p[0] + TEIL + p[1] + ":" + p[2] + TEIL + p[3]).join(EINTRAG);
  const postenListe = (zelle) => (zelle === "" ? [] : zelle.split(EINTRAG).map((e) => {
    const [sorte, wert, nummer] = e.split(TEIL), d = wert.indexOf(":");
    return [sorte, wert.slice(0, d), wert.slice(d + 1), nummer];
  }));
  const bauReihe = (def) => ({ def, abschnitte: new Map() });
  const neu = (server, monat, name) => ({ server, monat, name, reihen: new Map() });
  const ohneMonat = (b) => !b.monat || b.name === "heute" || b.name === "neu";
  const kennungVon = (b) => (ohneMonat(b) ? b.name : b.monat + ":" + b.name);
  const kopie = (b) => ({ ...b, reihen: new Map([...b.reihen].map(([n, r]) =>
    [n, { def: r.def, abschnitte: new Map([...r.abschnitte].map(([id, a]) => [id, new Map(a)])) }])) });
  const leer = (b) => ![...b.reihen.values()].some((r) => [...r.abschnitte.values()].some((a) => a.size));
  const defErweitern = (def, extra) => {
    if (!extra.length) { return def; }
    const felder = def.felder.concat(extra.slice().sort((a, b) => (a.name < b.name ? -1 : 1)));
    const neueGruppen = felder.slice(def.felder.length).map((f, i) => [def.felder.length + i]);
    return { ...def, felder, gruppen: def.gruppen.concat(neueGruppen), naeher: def.naeher.concat(neueGruppen.map(() => null)) };
  };
  const defUnbekannt = (name, art, je, felder) => ({
    name, art, je, felder, blatt: name.split(".")[0], bekannt: 0, rang: Infinity,
    gruppen: felder.map((f, i) => [i]), naeher: felder.map(() => null),
  });
  const setze = (b, def, id, t, f) => {
    let r = b.reihen.get(def.name);
    if (!r) { b.reihen.set(def.name, r = bauReihe(def)); }
    let a = r.abschnitte.get(id);
    if (!a) { r.abschnitte.set(id, a = new Map()); }
    a.set(def.art === "ereignis" ? Katalog.kennung(def, t, f) : t, { t, f });
  };
  const TYPNAME = new Map(Object.entries(TYPEN).filter(([, v]) => v).map(([k, v]) => [v.slice(2, -1), k]));
  const reihenzeile = (z) => {
    const art = /^(je Tick|Stand|Ereignis|Eintrag)(?: (?:und|je) (\S+))?$/.exec(z[2] || "");
    if (!z[1] || !art) { throw fehler("neuer", "Unbekannte Art einer Reihe: " + z[1] + " " + z[2]); }
    const felder = z.slice(3).map((s) => {
      const m = /^(\S+)(?: \((.+)\))?$/.exec(s), typ = m && (m[2] ? TYPNAME.get(m[2]) : "zahl");
      if (!typ) { throw fehler("neuer", "Unbekannte Spalte " + s); }
      return { name: m[1], typ };
    });
    const eigene = Katalog.reihe(z[1]);
    const artName = Object.keys(ARTEN).find((k) => ARTEN[k] === art[1]);
    if (!eigene) { return { def: defUnbekannt(z[1], artName, art[2] || "", felder), platz: felder.map((f, i) => i) }; }
    const def = defErweitern(eigene, felder.filter((f) => !eigene.felder.some((x) => x.name === f.name)));
    return { def, platz: felder.map((f) => def.felder.findIndex((x) => x.name === f.name)) };
  };
  const kopfPruefen = (zeile) => {
    const z = zeile.split("\t");
    if (z[0] !== KENNWORT) { throw kaputt("Kein Ameisenblatt"); }
    if (!/^[1-9]\d*$/.test(z[1] || "")) { throw kaputt("Fassung fehlt"); }
    if (Number(z[1]) > FASSUNG) { throw fehler("neuer", "Fassung " + z[1] + ", dieses Skript kennt " + FASSUNG); }
    const server = Object.keys(SERVER).find((k) => SERVER[k] === z[2]);
    if (!server || !z[4] || !/^(-|\d{4}-(0[1-9]|1[0-2]))$/.test(z[3])) { throw kaputt("Kopfzeile unvollständig"); }
    return neu(server, z[3] === "-" ? "" : z[3], z[4]);
  };
  const oeffne = (roh, schnell) => {
    if (typeof roh !== "string" || roh === "") { throw kaputt("leer"); }
    let text = roh.charCodeAt(0) === 0xfeff ? roh.slice(1) : roh;
    if (text.indexOf("\r") >= 0) { text = text.replace(/\r\n?/g, "\n"); }
    const nl = text.indexOf("\n");
    const b = kopfPruefen(nl < 0 ? text : text.slice(0, nl));
    const ende = text.lastIndexOf("\nEnde\t") + 1;
    const letzte = /^Ende\t(von Hand|[0-9a-f]{8})\n?$/.exec(text.slice(ende));
    if (!ende || !letzte) { throw kaputt("letzte Zeile fehlt"); }
    if (!schnell && letzte[1] !== "von Hand" && letzte[1] !== pruefsumme(text, ende)) { throw kaputt("Prüfsumme stimmt nicht"); }
    return { b, text, ende };
  };
  const kopfLesen = ({ b, text, ende }) => {
    let bis = text.indexOf("\n[");
    if (bis < 0) { bis = ende - 1; }
    const k = { reihen: new Map(), namen: new Map(), inhalt: [], ab: bis };
    for (const zeile of text.slice(0, bis).split("\n").slice(1)) {
      if (zeile === "" || zeile[0] === "#") { continue; }
      const z = zeile.split("\t");
      if (z[0] === "Kürzel" && z.length === 3) { k.namen.set(z[1], textLesen(z[2])); }
      else if (z[0] === "Reihe") { k.reihen.set(z[1], reihenzeile(z)); }
      else if (z[0] === "Inhalt") { k.inhalt.push(z); }
      else if (z[0] === "Tick") {
        if (Number(z[1]) !== TAKT[b.server]) { throw fehler("neuer", "Andere Ticklänge: " + z[1]); }
      } else { throw fehler("neuer", "Unbekannte Kopfzeile " + z[0]); }
    }
    return k;
  };
  const ZAHL = /^-?\d+(?:\.\d+)?$/;
  const KURZWERT = /^([a-z]+)(.*)$/;
  const mengenLesen = (zelle, stand, pruefe) => {
    if (zelle === "-") { stand.clear(); return; }
    for (const e of zelle.split(" ")) {
      const m = KURZWERT.exec(e);
      if (!m || !pruefe(m[1])) { throw kaputt("Menge " + e); }
      if (m[2] === "-") { if (!stand.delete(m[1])) { throw kaputt("Menge " + e); } continue; }
      if (!/^[\d.:?-]*$/.test(m[2])) { throw kaputt("Menge " + e); }
      stand.set(m[1], teileErgaenzen(m[2], stand.get(m[1])));
    }
  };
  const abschnittLesen = (b, k, r, rumpf) => {
    const { def, platz } = r, [ab] = grenzen(b.monat), takt = TAKT[b.server] * 60;
    const aus = new Map(), posten = new Map();
    const staende = def.felder.map(() => new Map());
    let vor = def.felder.map(() => null);
    const zelle = (typ, i, c) => {
      if (typ === "text") { return c === "?" ? null : textLesen(c); }
      if (c === "?") { staende[i].clear(); return null; }
      if (typ === "zahl") {
        if (!ZAHL.test(c)) { throw kaputt("Zahl " + c); }
        return c;
      }
      if (typ === "kuerzel") {
        if (c === "-") { return ""; }
        const n = k.namen.get(c);
        if (n === undefined) { throw kaputt("Kürzel " + c); }
        return n;
      }
      const stand = staende[i];
      if (typ === "mengen") {
        mengenLesen(c, stand, (x) => k.namen.has(x));
        return [...stand].map(([x, w]) => [k.namen.get(x), w]).sort((x, y) => (x[0] < y[0] ? -1 : 1)).map((x) => x.join(TEIL)).join(EINTRAG);
      }
      mengenLesen(c, stand, (x) => posten.has(x));
      return postenZelle([...stand].map(([x, w]) => {
        const d = w.indexOf(":");
        return [posten.get(x)[0], w.slice(0, d), w.slice(d + 1), posten.get(x)[1]];
      }));
    };
    for (const zeile of rumpf.split("\n")) {
      if (zeile === "") { continue; }
      const z = zeile.split("\t");
      if (z[0] === "Posten" && def.art === "tick") {
        const sorte = k.namen.get(z[2]);
        if (z.length !== 4 || sorte === undefined) { throw kaputt("Posten " + z[1]); }
        posten.set(z[1], [sorte, z[3] === "?" ? "" : z[3]]);
        continue;
      }
      if (z.length > platz.length + 1) { throw kaputt("zu viele Felder"); }
      const f = vor.slice();
      for (let i = 1; i < z.length; i++) {
        if (z[i] !== "") { const p = platz[i - 1]; f[p] = zelle(def.felder[p].typ, p, z[i]); }
      }
      vor = f;
      if (def.art === "eintrag") { const e = textLesen(z[0]); aus.set(e, { t: e, f }); continue; }
      const s = z[0].indexOf("/");
      const t = zeitLesen(s < 0 ? z[0] : z[0].slice(0, s), ab);
      if (def.art === "ereignis") { aus.set(Katalog.kennung(def, t, f), { t, f }); continue; }
      const bis = s < 0 ? t : zeitLesen(z[0].slice(s + 1), ab);
      if (bis < t || (bis - t) % takt || bis - t > 40 * TAG) { throw kaputt("Zeitraum " + z[0]); }
      for (let x = t; x <= bis; x += takt) { aus.set(x, { t: x, f }); }
    }
    return aus;
  };
  const abschnitte = (text, ab, ende) => {
    const aus = [];
    for (let p = text.indexOf("\n[", ab); p >= 0 && p < ende;) {
      const zu = text.indexOf("]\n", p), naechste = text.indexOf("\n[", p + 2);
      if (zu < 0) { throw kaputt("Abschnitt ohne Ende"); }
      const titel = text.slice(p + 2, zu), l = titel.indexOf(" ");
      aus.push({ reihe: l < 0 ? titel : titel.slice(0, l), id: l < 0 ? "" : titel.slice(l + 1), ab: zu + 2, bis: naechste < 0 ? ende : naechste + 1 });
      p = naechste;
    }
    return aus;
  };
  const lies = (roh, nur) => {
    const o = oeffne(roh), k = kopfLesen(o);
    for (const a of abschnitte(o.text, k.ab, o.ende)) {
      if (nur && (a.reihe !== nur.reihe || (nur.id !== undefined && a.id !== nur.id))) { continue; }
      const r = k.reihen.get(a.reihe);
      if (!r) { throw kaputt("Abschnitt ohne Reihe: " + a.reihe); }
      let ziel = o.b.reihen.get(a.reihe);
      if (!ziel) { o.b.reihen.set(a.reihe, ziel = bauReihe(r.def)); }
      if (ziel.abschnitte.has(a.id)) { throw kaputt("Abschnitt doppelt: " + a.reihe + " " + a.id); }
      ziel.abschnitte.set(a.id, abschnittLesen(o.b, k, r, o.text.slice(a.ab, a.bis)));
    }
    return o.b;
  };
  const inhalt = (roh) => {
    const o = oeffne(roh, true), [ab] = grenzen(o.b.monat), k = kopfLesen(o), zeichen = new Map();
    if (k.inhalt.length === 1) { zeichen.set(k.inhalt[0][1], o.text.length); }
    else { for (const a of abschnitte(o.text, k.ab, o.ende)) { zeichen.set(a.reihe, (zeichen.get(a.reihe) || 0) + a.bis - a.ab); } }
    return k.inhalt.map((z) => ({
      reihe: z[1], messungen: Number(z[2]), zeichen: zeichen.get(z[1]) || 0,
      von: z[3] ? zeitLesen(z[3], ab) : null, bis: z[4] ? zeitLesen(z[4], ab) : null,
    }));
  };
  const spannen = (roh, reihe) => {
    const o = oeffne(roh, true), k = kopfLesen(o), r = k.reihen.get(reihe), aus = new Map(), [ab] = grenzen(o.b.monat);
    if (!r) { return aus; }
    for (const a of abschnitte(o.text, k.ab, o.ende)) {
      if (a.reihe !== reihe) { continue; }
      const rumpf = o.text.slice(a.ab, a.bis - 1), nl = rumpf.indexOf("\n");
      const erste = [...abschnittLesen(o.b, k, r, nl < 0 ? rumpf : rumpf.slice(0, nl)).values()][0];
      const zeit = rumpf.slice(rumpf.lastIndexOf("\n") + 1).split("\t")[0];
      aus.set(a.id, { von: erste.t, bis: zeitLesen(zeit.slice(zeit.indexOf("/") + 1), ab), erste: erste.f, def: r.def });
    }
    return aus;
  };
  const idVor = (a, b) => (/^\d+$/.test(a) && /^\d+$/.test(b) ? a - b : a < b ? -1 : a > b ? 1 : 0);
  const textVor = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const gleich = (a, b) => {
    if (a === b) { return true; }
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return false; } }
    return a.length === b.length;
  };
  const sortiert = (def, abschnitt) => {
    const l = [...abschnitt];
    if (def.art === "eintrag") { l.sort((x, y) => textVor(x[0], y[0])); }
    else if (def.art === "ereignis") { l.sort((x, y) => x[1].t - y[1].t || textVor(x[0], y[0])); }
    else { l.sort((x, y) => x[0] - y[0]); }
    return l.map((x) => x[1]);
  };
  const postenSchreiber = (kuerzel) => {
    const tabelle = [], nachNummer = new Map();
    let stand = new Map(); // Index → [wert, sorte, gramm, zustand]
    const anlegen = (sorte, nummer) => { tabelle.push([sorte, nummer]); return tabelle.length - 1; };
    const zeile = (zelle) => {
      const naechster = new Map(), offen = [];
      for (const p of postenListe(zelle)) {
        const wert = p[1] + ":" + p[2], eintrag = [wert, p[0], p[1], p[2]];
        if (!p[3]) { offen.push(eintrag); continue; }
        const schl = p[3] + " " + p[0];
        let i = nachNummer.get(schl);
        if (i === undefined || naechster.has(i)) { i = anlegen(p[0], p[3]); nachNummer.set(schl, i); }
        naechster.set(i, eintrag);
      }
      const frei = [...stand].filter(([i]) => !tabelle[i][1]);
      for (const e of offen) {
        let best = -1, guete = Infinity;
        frei.forEach(([, a], n) => {
          if (!a || a[1] !== e[1] || +a[2] < +e[2] || +a[3] < +e[3]) { return; }
          const g = (+a[3] - +e[3]) + (a[2] === e[2] ? 0 : 5);
          if (g < guete) { guete = g; best = n; }
        });
        const i = best < 0 ? anlegen(e[1], "") : frei[best][0];
        if (best >= 0) { frei[best] = [i, null]; }
        naechster.set(i, e);
      }
      const aus = [];
      for (const i of stand.keys()) { if (!naechster.has(i)) { aus.push([i, "-"]); } }
      for (const [i, e] of naechster) {
        const alt = stand.get(i);
        if (!alt || alt[0] !== e[0]) { aus.push([i, teileKuerzen(e[0], alt && alt[0])]); }
      }
      stand = naechster;
      return naechster.size ? aus.sort((x, y) => x[0] - y[0]).map(([i, w]) => kurz(i) + w).join(" ") : "-";
    };
    return {
      zeile, leeren: () => { stand = new Map(); },
      kopf: () => tabelle.map(([sorte, nummer], i) => "Posten\t" + kurz(i) + "\t" + kuerzel.get(sorte) + "\t" + (nummer || "?") + "\n").join(""),
    };
  };
  const mengenSchreiber = (kuerzel) => {
    let stand = new Map();
    return {
      leeren: () => { stand = new Map(); },
      zeile: (zelle) => {
        const naechster = new Map(zelle === "" ? [] : zelle.split(EINTRAG).map((e) => e.split(TEIL)));
        const aus = [];
        for (const n of stand.keys()) { if (!naechster.has(n)) { aus.push([n, "-"]); } }
        for (const [n, w] of naechster) { if (stand.get(n) !== w) { aus.push([n, teileKuerzen(w, stand.get(n))]); } }
        stand = naechster;
        return naechster.size ? aus.sort((x, y) => textVor(x[0], y[0])).map(([n, w]) => kuerzel.get(n) + w).join(" ") : "-";
      },
    };
  };
  const abschnittSchreiben = (def, zeilen, spanne, takt, kuerzel) => {
    const schreiber = def.felder.map((f) =>
      (f.typ === "posten" ? postenSchreiber(kuerzel) : f.typ === "mengen" ? mengenSchreiber(kuerzel) : null));
    let vor = def.felder.map(() => null);
    const aus = [];
    for (let i = 0; i < zeilen.length; i++) {
      const { t, f } = zeilen[i];
      let zeit;
      if (def.art === "eintrag") { zeit = escText(t); }
      else {
        zeit = zeitText(t, spanne);
        if (def.art !== "ereignis") {
          let bis = t;
          while (i + 1 < zeilen.length && zeilen[i + 1].t === bis + takt && gleich(zeilen[i + 1].f, f)) { bis += takt; i++; }
          if (bis > t) { zeit += "/" + zeitText(bis, spanne); }
        }
      }
      let zeile = zeit, leer = 0;
      for (let j = 0; j < f.length; j++) {
        const c = f[j];
        if (c === vor[j]) { leer++; continue; }
        let s;
        if (c === null) { s = "?"; if (schreiber[j]) { schreiber[j].leeren(); } }
        else if (schreiber[j]) { s = schreiber[j].zeile(c); }
        else if (def.felder[j].typ === "kuerzel") { s = c === "" ? "-" : kuerzel.get(c); }
        else { s = def.felder[j].typ === "text" ? escText(c) : c; }
        zeile += "\t".repeat(leer + 1) + s;
        leer = 0;
      }
      vor = f;
      aus.push(zeile);
    }
    const p = def.felder.findIndex((f) => f.typ === "posten");
    return (p < 0 ? "" : schreiber[p].kopf()) + aus.join("\n") + "\n";
  };
  const schreibe = (b, knapp) => {
    const reihen = [...b.reihen.values()].filter((r) => [...r.abschnitte.values()].some((a) => a.size))
      .sort((x, y) => (x.def.rang === y.def.rang ? textVor(x.def.name, y.def.name) : x.def.rang - y.def.rang));
    const namen = new Set(), inhalte = [];
    let juengste = -Infinity;
    for (const r of reihen) {
      let n = 0, von = Infinity, bis = -Infinity;
      const spalten = r.def.felder.map((f, i) => [f.typ, i]).filter(([typ]) => typ === "kuerzel" || typ === "mengen" || typ === "posten");
      for (const a of r.abschnitte.values()) {
        const zuletzt = [];
        for (const { t, f } of a.values()) {
          n++;
          if (t < von) { von = t; }
          if (t > bis) { bis = t; }
          for (const [typ, i] of spalten) {
            const c = f[i];
            if (c === null || c === "" || c === zuletzt[i]) { continue; }
            zuletzt[i] = c;
            if (typ === "kuerzel") { namen.add(c); }
            else { for (const e of c.split(EINTRAG)) { namen.add(e.slice(0, e.indexOf(TEIL))); } }
          }
        }
      }
      const zeitlich = r.def.art !== "eintrag";
      if (zeitlich && bis > juengste) { juengste = bis; }
      inhalte.push([r, n, zeitlich ? [von, bis] : null]);
    }
    const monat = b.name === "heute" || b.name === "neu" ? (juengste > 0 ? monatVon(juengste) : "") : b.monat;
    const spanne = grenzen(monat), takt = (TAKT[b.server] || 0) * 60;
    const kuerzel = new Map([...namen].sort(textVor).map((n, i) => [n, kurz(i)]));
    const aus = [[KENNWORT, FASSUNG, SERVER[b.server], monat || "-", b.name].join("\t")];
    if (!knapp) { aus.push(...ERKLAERUNG); }
    if (takt) { aus.push("Tick\t" + TAKT[b.server]); }
    for (const [r] of inhalte) {
      const d = r.def, je = d.je ? (d.art === "tick" ? " und " : " je ") + d.je : "";
      aus.push(["Reihe", d.name, ARTEN[d.art] + je, ...d.felder.map((f) => f.name + TYPEN[f.typ])].join("\t"));
    }
    for (const [r, n, z] of inhalte) { aus.push(["Inhalt", r.def.name, n, ...(z ? z.map((t) => zeitText(t, spanne)) : [])].join("\t")); }
    for (const [n, k] of kuerzel) { aus.push("Kürzel\t" + k + "\t" + escText(n)); }
    let text = aus.join("\n") + "\n";
    for (const [r] of inhalte) {
      for (const id of [...r.abschnitte.keys()].sort(idVor)) {
        const a = r.abschnitte.get(id);
        if (!a.size) { continue; }
        text += "[" + r.def.name + (id ? " " + id : "") + "]\n" + abschnittSchreiben(r.def, sortiert(r.def, a), spanne, takt, kuerzel);
      }
    }
    return text + "Ende\t" + pruefsumme(text) + "\n";
  };
  const buendeln = (texte) => texte.join("") + [SCHLUSS, "vollständig", texte.length].join("\t") + "\n";
  const entbuendeln = (roh) => {
    const text = (roh.charCodeAt(0) === 0xfeff ? roh.slice(1) : roh).replace(/\r\n?/g, "\n");
    const ende = new RegExp("\\n" + SCHLUSS + "\\tvollständig\\t(\\d+)\\n?$").exec(text);
    const rumpf = ende ? text.slice(0, ende.index + 1) : text;
    const texte = rumpf.split(new RegExp("^(?=" + KENNWORT + "\\t)", "m")).filter((x) => x.trim() !== "");
    return { texte, vollstaendig: !!ende && Number(ende[1]) === texte.length };
  };
  return {
    lies, schreibe, neu, setze, kopie, leer, inhalt, spannen, kennung: kennungVon, pruefsumme, fehler, kaputt,
    monatVon, grenzen, zeitText, gleich, defErweitern, sortiert, idVor, textVor, postenZelle, postenListe, buendeln, entbuendeln,
  };
})();
// daten/30_mischen.js
const Mischen = (() => {
  const vergleiche = (def, g, x, y) => {
    const felder = def.gruppen[g];
    const bekannt = (f) => felder.filter((i) => f[i] !== null).length;
    const d = bekannt(y) - bekannt(x);
    if (d) { return d; }
    if (def.naeher[g]) {
      const a = def.naeher[g](x), b = def.naeher[g](y);
      for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return a[i] - b[i]; } }
    }
    for (const i of felder) {
      if (x[i] === y[i]) { continue; }
      if (x[i] === null) { return 1; }
      if (y[i] === null) { return -1; }
      return x[i] < y[i] ? -1 : 1;
    }
    return 0;
  };
  const verbinde = (def, x, y) => {
    if (Blatt.gleich(x, y)) { return x; }
    if (def.art === "eintrag") {
      const z = def.felder.findIndex((f) => f.name === "zeit"), zx = (z >= 0 && x[z]) || "", zy = (z >= 0 && y[z]) || "";
      if (zx !== zy) { return zx > zy ? x : y; }
      const tx = x.join("\n"), ty = y.join("\n");
      return tx >= ty ? x : y;
    }
    let aus = x;
    def.gruppen.forEach((felder, g) => {
      if (vergleiche(def, g, x, y) <= 0) { return; }
      if (aus === x) { aus = x.slice(); }
      for (const i of felder) { aus[i] = y[i]; }
    });
    return aus;
  };
  const angleichen = (def, r) => {
    if (r.def === def) { return r; }
    const platz = def.felder.map((f) => r.def.felder.findIndex((x) => x.name === f.name));
    const abschnitte = new Map();
    for (const [id, a] of r.abschnitte) {
      const n = new Map();
      for (const { t, f } of a.values()) {
        const neu = platz.map((p) => (p < 0 ? null : f[p]));
        n.set(def.art === "ereignis" ? Katalog.kennung(def, t, neu) : t, { t, f: neu });
      }
      abschnitte.set(id, n);
    }
    return { def, abschnitte };
  };
  const gemeinsam = (a, b) => {
    if (a === b) { return a; }
    const fehlt = b.felder.filter((f) => !a.felder.some((x) => x.name === f.name));
    if (!fehlt.length) { return a; }
    const eigene = Katalog.reihe(a.name);
    const extra = (d) => (eigene ? d.felder.slice(eigene.felder.length) : d.felder);
    if (eigene) { return Blatt.defErweitern(eigene, extra(a).concat(fehlt)); }
    if (b.felder.length === a.felder.length + fehlt.length) { return b; }
    const felder = extra(a).concat(fehlt).sort((x, y) => (x.name < y.name ? -1 : 1));
    return { ...a, felder, gruppen: felder.map((f, i) => [i]), naeher: felder.map(() => null) };
  };
  const frueher = (def, x, y) => def.art === "ereignis" && x.t < y.t;
  const hinein = (ziel, quelle) => {
    let n = 0;
    for (const [name, rq] of quelle.reihen) {
      let rz = ziel.reihen.get(name);
      if (!rz) { ziel.reihen.set(name, rz = { def: rq.def, abschnitte: new Map() }); }
      const def = gemeinsam(rz.def, rq.def), q = angleichen(def, rq);
      if (rz.def !== def) { rz = angleichen(def, rz); ziel.reihen.set(name, rz); }
      for (const [id, a] of q.abschnitte) {
        let az = rz.abschnitte.get(id);
        if (!az) { rz.abschnitte.set(id, az = new Map()); }
        for (const [k, zeile] of a) {
          const alt = az.get(k);
          if (!alt) { az.set(k, zeile); n++; continue; }
          const f = verbinde(def, alt.f, zeile.f);
          const t = frueher(def, zeile, alt) ? zeile.t : alt.t;
          if (f !== alt.f || t !== alt.t) { az.set(k, { t, f }); n++; }
        }
      }
    }
    return n;
  };
  const enthaelt = (ziel, quelle) => {
    for (const [name, rq] of quelle.reihen) {
      const rz = ziel.reihen.get(name);
      const def = rz && gemeinsam(rz.def, rq.def), q = rz && angleichen(def, rq), z = rz && angleichen(def, rz);
      for (const [id, a] of (q || rq).abschnitte) {
        const az = z && z.abschnitte.get(id);
        for (const [k, zeile] of a) {
          const alt = az && az.get(k);
          if (!alt || frueher(def, zeile, alt) || verbinde(def, alt.f, zeile.f) !== alt.f) { return false; }
        }
      }
    }
    return true;
  };
  const sekunden = (wert) => { const t = Date.parse(wert); return Number.isNaN(t) ? -Infinity : t / 1000; };
  const loeschKennung = (reihe, id, schluessel) =>
    [reihe, id || "-", typeof schluessel === "number" ? new Date(schluessel * 1000).toISOString().slice(0, 16) : schluessel].join(" ");
  const regeln = (zustand) => {
    const lies = (name) => {
      const r = zustand && zustand.reihen.get("zustand"), a = r && r.abschnitte.get(name);
      return a ? [...a.values()].filter((z) => z.f[0]).map((z) => [z.t, z.f[0]]) : [];
    };
    const vergessen = new Map(lies("vergessen").map(([id, w]) => [id, sekunden(w)]));
    const umgezogen = new Map(lies("umgezogen")), geloescht = new Set(lies("geloescht").map((x) => x[0]));
    const kennung = Blatt.pruefsumme(JSON.stringify([[...vergessen], [...umgezogen], [...geloescht]].map((l) => l.sort())));
    const leer = !vergessen.size && !umgezogen.size && !geloescht.size;
    const nummer = (id) => { for (let n = 0; umgezogen.has(id) && n < 50; n++) { id = umgezogen.get(id); } return id; };
    const pruefe = (def, id, schluessel, t) => {
      if (def.art === "eintrag") { return id; }
      if (vergessen.has("alles") && t <= vergessen.get("alles")) { return null; }
      for (let n = 0; ; n++) {
        if (geloescht.size && geloescht.has(loeschKennung(def.name, id, schluessel))) { return null; }
        if (def.je !== "Kolonie") { return id; }
        if (vergessen.has(id) && t <= vergessen.get(id)) { return null; }
        if (!umgezogen.has(id) || n >= 50) { return id; }
        id = umgezogen.get(id);
      }
    };
    return { kennung, leer, nummer, pruefe, vergessen };
  };
  const bereinige = (b, r) => {
    if (r.leer) { return 0; }
    let n = 0;
    for (const [name, { def, abschnitte }] of [...b.reihen]) {
      if (def.art === "eintrag") { continue; }
      const spalte = def.art === "ereignis" ? def.felder.findIndex((f) => f.name === "kolonie") : -1;
      const bleibt = Blatt.neu(b.server, b.monat, b.name), umgeschrieben = [];
      let anders = 0;
      for (const [id, a] of abschnitte) {
        const um = Blatt.neu(b.server, b.monat, b.name);
        for (const [k, z] of a) {
          let ziel = r.pruefe(def, id, k, z.t), f = z.f;
          if (ziel !== null && spalte >= 0 && f[spalte] !== null) { // Ereignisse nennen die Kolonie als Feld
            const kolonie = r.pruefe({ name, art: "tick", je: "Kolonie" }, f[spalte], k, z.t);
            if (kolonie === null) { ziel = null; }
            else if (kolonie !== f[spalte]) { f = f.slice(); f[spalte] = kolonie; }
          }
          if (ziel === id && f === z.f) { Blatt.setze(bleibt, def, id, z.t, f); continue; }
          anders++;
          if (ziel !== null) { Blatt.setze(um, def, ziel, z.t, f); }
        }
        umgeschrieben.push(um);
      }
      if (!anders) { continue; }
      n += anders;
      umgeschrieben.forEach((um) => hinein(bleibt, um));
      if (bleibt.reihen.size) { b.reihen.set(name, bleibt.reihen.get(name)); } else { b.reihen.delete(name); }
    }
    return n;
  };
  const blatt = (a, b) => {
    if (!a && !b) { return ""; }
    if (!a || !b) { return Blatt.schreibe(Blatt.lies(a || b)); }
    const x = Blatt.lies(a), y = Blatt.lies(b);
    if (x.server !== y.server || Blatt.kennung(x) !== Blatt.kennung(y)) { throw Blatt.kaputt("Verschiedene Blätter"); }
    hinein(x, y);
    return Blatt.schreibe(x);
  };
  return { blatt, hinein, enthaelt, verbinde, vergleiche, regeln, bereinige, loeschKennung };
})();
// daten/40_ablage.js
const Ablage = (() => {
  const NEU = "neu:", KAPUTT = "kaputt:";
  const EINGANG_ALTER = 60000;     // so lange bleibt ein Blatt mindestens im Eingang
  const PFLEGE_ALLE = 5 * 60000;   // für Tabs, die lange offen bleiben (Helferskript)
  const schluessel = (s, name) => "myr:" + s + ":" + name;
  const amGeraet = (s, name) => "myr:geraet:" + s + ":" + name;
  const kodiere = (w) => (w === null || w === undefined ? "" : typeof w === "string" && w[0] !== "=" ? w : "=" + JSON.stringify(w));
  const dekodiere = (s) => {
    if (!s || s[0] !== "=") { return s; }
    try { return JSON.parse(s.slice(1)); } catch (err) { return s; }
  };
  const gelesen = new Map(); // Speicherschlüssel → {text, blatt, art}; gilt, solange der Text gleich ist
  const melde = (name, err) => Meldung.fehler(
    err.art === "neuer"
      ? "Gespeicherte Daten („" + name + "“) stammen von einem neueren Skript. Bitte Myrmidon aktualisieren"
      : "Gespeicherte Daten („" + name + "“) sind beschädigt. Alles andere läuft weiter", err);
  const zerlege = (k, text, pruefe, name) => {
    const alt = gelesen.get(k);
    if (alt && alt.text === text) { return alt; }
    const e = { text, blatt: null, art: "leer" };
    if (text !== "") {
      try {
        const b = Blatt.lies(text);
        if (!pruefe(b)) { throw Blatt.kaputt("Falscher Server oder Name: " + b.server + " " + Blatt.kennung(b)); }
        e.blatt = b;
        e.art = "ok";
      } catch (err) {
        if (!err.art) { throw err; }
        e.art = err.art;
        melde(name, err);
      }
    }
    gelesen.set(k, e);
    return e;
  };
  const hole = (s, name) => {
    const k = schluessel(s, name);
    return zerlege(k, Manager.lies(k, ""), (b) => b.server === s && Blatt.kennung(b) === name, name);
  };
  const namen = (s) => {
    const vorn = schluessel(s, "");
    return Manager.alle().filter((k) => k.startsWith(vorn)).map((k) => k.slice(vorn.length));
  };
  const monate = (s) => namen(s).filter((n) => /^\d{4}-\d\d:/.test(n)).sort();
  const eingang = (s) => namen(s).filter((n) => n.startsWith(NEU)).sort().map((name) => {
    const k = schluessel(s, name), text = Manager.lies(k, "");
    return { ...zerlege(k, text, (b) => b.server === s, name), name, zeit: parseInt(name.slice(NEU.length), 36) };
  }).filter((e) => e.text !== "");
  const grenze = () => (Math.floor(Zeit.jetzt() / 86400000) - 1) * 86400;
  const stand = new Map();
  const aktuell = (s) => {
    const ein = eingang(s), teile = [...ein, hole(s, "heute"), hole(s, "zustand"), hole(s, "marken")];
    const alt = stand.get(s);
    if (alt && alt.teile.length === teile.length && alt.teile.every((e, i) => e.text === teile[i].text)) { return alt; }
    const blatt = Blatt.neu(s, "", "heute");
    for (const e of teile) { if (e.blatt) { Mischen.hinein(blatt, e.blatt); } }
    const regeln = Mischen.regeln(blatt);
    Mischen.bereinige(blatt, regeln);
    const neu = { teile, blatt, regeln };
    stand.set(s, neu);
    return neu;
  };
  const beiseite = (s, name, text) => {
    const k = schluessel(s, KAPUTT + name + ":" + Zeit.jetzt());
    Manager.setze(k, text);
    if (Manager.lies(k, "") !== text) { throw new Error("Beschädigtes Blatt „" + name + "“ ließ sich nicht sichern"); }
  };
  const lege = (s, name, blatt, alt) => {
    const k = schluessel(s, name);
    if (alt.art === "kaputt") { beiseite(s, name, alt.text); }
    if (Blatt.leer(blatt)) {
      if (alt.text !== "") { Manager.loesche(k); }
      gelesen.delete(k);
      return;
    }
    const text = Blatt.schreibe({ ...blatt, server: s });
    if (text !== alt.text) { Manager.setze(k, text); }
    gelesen.set(k, { text, blatt, art: "ok" });
  };
  let laufnummer = 0;
  const seitPflege = new Map(); // Server → [Zeit der letzten Pflege, seither geschriebene Blätter]
  const annehmen = (s, inhalt) => {
    const text = typeof inhalt === "string" ? inhalt : Blatt.schreibe(inhalt, true);
    const zufall = Math.random().toString(36).slice(2, 8);
    Manager.setze(schluessel(s, NEU + Zeit.jetzt().toString(36) + "-" + zufall + (laufnummer++).toString(36)), text);
    const p = seitPflege.get(s);
    if (p) { p[1]++; }
  };
  const leeresBlatt = (s, name) => {
    const p = name.indexOf(":");
    return p < 0 ? Blatt.neu(s, "", name) : Blatt.neu(s, name.slice(0, p), name.slice(p + 1));
  };
  const verteile = (blatt, ab, aus = new Map()) => {
    const s = blatt.server;
    let monat = "", von = 0, bis = 0;
    for (const { def, abschnitte } of blatt.reihen.values()) {
      if (def.blatt === "einstellungen") { continue; }
      for (const [id, a] of abschnitte) {
        for (const { t, f } of a.values()) {
          let name;
          if (def.art === "eintrag") { name = Katalog.blattVon(def.name, id); }
          else if (t >= ab) { name = "heute"; }
          else {
            if (t < von || t >= bis) { monat = Blatt.monatVon(t); [von, bis] = Blatt.grenzen(monat); }
            name = monat + ":" + def.blatt;
          }
          let ziel = aus.get(name);
          if (!ziel) { aus.set(name, ziel = leeresBlatt(s, name)); }
          Blatt.setze(ziel, def, id, t, f);
        }
      }
    }
    return aus;
  };
  const ZUSTAENDE = ["zustand", "marken"];
  const pflege = (s, fremd) => {
    seitPflege.set(s, [Zeit.jetzt(), 0]);
    if (Manager.veraltet()) { return; }
    const ein = eingang(s), heute = hole(s, "heute"), ab = grenze();
    for (const e of ein) {
      if (e.art === "kaputt") { beiseite(s, e.name, e.text); Manager.loesche(schluessel(s, e.name)); }
    }
    const lesbar = ein.filter((e) => e.blatt);
    const teile = new Map(), stehtSchon = new Map(); // Blattname → was dorthin gehört; ob es beim Lesen schon dort stand
    let regeln = null, regelnNeu = false;
    const dazu = (name, blatt) => {
      const da = teile.get(name);
      if (da) { Mischen.hinein(da, blatt); } else { teile.set(name, Blatt.kopie(blatt)); }
    };
    const einarbeiten = (name) => {
      const alt = hole(s, name), teil = teile.get(name);
      if (alt.art === "neuer") { stehtSchon.set(name, false); return; }
      const da = Blatt.leer(teil) || (!!alt.blatt && Mischen.enthaelt(alt.blatt, teil));
      stehtSchon.set(name, da);
      if (da && !regelnNeu) { return; }
      const blatt = alt.blatt ? Blatt.kopie(alt.blatt) : leeresBlatt(s, name);
      const neu = Mischen.hinein(blatt, teil), weg = regelnNeu ? Mischen.bereinige(blatt, regeln) : 0;
      if (neu || weg) { lege(s, name, blatt, alt); }
    };
    const verteilt = lesbar.map((e) => verteile(e.blatt, ab));
    for (const v of verteilt) { for (const n of ZUSTAENDE) { if (v.has(n)) { dazu(n, v.get(n)); } } }
    if (fremd && ZUSTAENDE.includes(fremd.name)) { dazu(fremd.name, fremd.blatt); }
    for (const n of ZUSTAENDE) { if (teile.has(n)) { einarbeiten(n); } }
    regeln = Mischen.regeln(hole(s, "zustand").blatt);
    const merker = amGeraet(s, "bereinigt");
    regelnNeu = Manager.lies(merker, Mischen.regeln(null).kennung) !== regeln.kennung;
    const messungen = (blatt) => {
      const b = Blatt.kopie(blatt);
      Mischen.bereinige(b, regeln);
      const v = verteile(b, ab);
      ZUSTAENDE.forEach((n) => v.delete(n));
      return v;
    };
    const jeEingang = lesbar.map((e) => messungen(e.blatt));
    const ausHeute = heute.blatt ? messungen(heute.blatt) : new Map();
    for (const v of [...jeEingang, ausHeute]) { for (const [n, b] of v) { dazu(n, b); } }
    if (fremd && !ZUSTAENDE.includes(fremd.name)) {
      const b = Blatt.kopie(fremd.blatt);
      Mischen.bereinige(b, regeln);
      if (fremd.name === "heute") { for (const [n, x] of verteile(b, ab)) { dazu(n, x); } } else { dazu(fremd.name, b); }
    }
    if (regelnNeu) { for (const n of monate(s)) { if (!teile.has(n)) { teile.set(n, leeresBlatt(s, n)); } } }
    for (const n of [...teile.keys()].sort()) { if (n !== "heute" && !ZUSTAENDE.includes(n)) { einarbeiten(n); } }
    if (heute.art !== "neuer") {
      const neu = teile.get("heute") || leeresBlatt(s, "heute");
      for (const [n, b] of ausHeute) { if (n !== "heute" && !stehtSchon.get(n)) { Mischen.hinein(neu, b); } }
      if (heute.text !== "" || !Blatt.leer(neu)) { lege(s, "heute", neu, heute); }
    }
    if (regelnNeu) { Manager.setze(merker, regeln.kennung); }
    lesbar.forEach((e, i) => {
      if (Zeit.jetzt() - e.zeit < EINGANG_ALTER) { return; }
      const angekommen = ZUSTAENDE.every((n) => !verteilt[i].has(n) || stehtSchon.get(n))
        && [...jeEingang[i]].every(([n, b]) => (n === "heute" ? !!heute.blatt && Mischen.enthaelt(heute.blatt, b) : stehtSchon.get(n)));
      if (angekommen) { const k = schluessel(s, e.name); Manager.loesche(k); gelesen.delete(k); }
    });
  };
  const bereit = (s) => {
    const p = seitPflege.get(s);
    if (!p || p[1] > 20 || (p[1] && Zeit.jetzt() - p[0] > PFLEGE_ALLE)) { pflege(s); }
  };
  const PFAD = /^([ns])\/(?:(heute|zustand|marken)|\d{4}\/(\d{4}-\d\d)-((?!.*\.kaputt-)[\w.-]+))\.txt$/;
  const datei = (s, name) => {
    const p = name.indexOf(":");
    return s + "/" + (p < 0 ? name : name.slice(0, 4) + "/" + name.slice(0, p) + "-" + name.slice(p + 1)) + ".txt";
  };
  const ausDatei = (pfad) => {
    const m = PFAD.exec(pfad);
    return m ? { server: m[1], blatt: m[2] || m[3] + ":" + m[4] } : null;
  };
  const nurAktuelles = (b, s, nimm) => {
    const aus = Blatt.neu(s, "", "heute"), ab = grenze();
    if (!b) { return aus; }
    for (const { def, abschnitte } of b.reihen.values()) {
      if (!nimm(def.name)) { continue; }
      for (const [id, a] of abschnitte) { for (const { t, f } of a.values()) { if (t >= ab) { Blatt.setze(aus, def, id, t, f); } } }
    }
    return aus;
  };
  const summeVon = (text) => { const m = /\nEnde\t([0-9a-f]{8})\n?$/.exec(text.slice(-20)); return m ? m[1] : text ? Blatt.pruefsumme(text) : ""; };
  const pruef = (s, name, { ohne = [] } = {}) => {
    if (name !== "heute") { return summeVon(Manager.lies(schluessel(s, name), "")); }
    const b = nurAktuelles(hole(s, "heute").blatt, s, (n) => !ohne.includes(n));
    return Blatt.leer(b) ? "" : summeVon(Blatt.schreibe(b));
  };
  const einmischen = (s, name, fern, { ohne = [] } = {}) => {
    let fremd = null;
    if (fern) {
      fremd = Blatt.lies(fern);
      if (fremd.server !== s || Blatt.kennung(fremd) !== name) { throw Blatt.kaputt("Falsche Datei: " + fremd.server + " " + Blatt.kennung(fremd)); }
    }
    if (hole(s, name).art === "neuer") { throw Blatt.fehler("neuer", "Blatt „" + name + "“ stammt von einem neueren Skript"); }
    const vorher = Manager.lies(schluessel(s, name), "");
    pflege(s, fremd && { name, blatt: fremd });
    let blatt = hole(s, name).blatt || leeresBlatt(s, name);
    if (name === "heute") {
      blatt = nurAktuelles(blatt, s, (n) => !ohne.includes(n));
      if (fremd && ohne.length) { Mischen.hinein(blatt, nurAktuelles(fremd, s, (n) => ohne.includes(n))); }
    }
    return {
      text: Blatt.leer(blatt) ? "" : Blatt.schreibe({ ...blatt, server: s }),
      pruef: pruef(s, name, { ohne }), geaendert: vorher !== Manager.lies(schluessel(s, name), ""),
    };
  };
  const liste = (s) => {
    const p = seitPflege.get(s);
    if (!p || p[1]) { pflege(s); }
    const da = new Set(namen(s));
    return [...monate(s), ...["zustand", "marken", "heute"].filter((n) => da.has(n))];
  };
  const ausgelagert = (s) => { try { return JSON.parse(Manager.lies(amGeraet(s, "ausgelagert"), "[]")); } catch (err) { return []; } };
  const lagereAus = (s, anzahl, nachweis) => {
    if (!(anzahl >= 1)) { return []; }
    pflege(s);
    const jetzt = new Date(Zeit.jetzt()), ab = new Date(Date.UTC(jetzt.getUTCFullYear(), jetzt.getUTCMonth() - anzahl, 1)).toISOString().slice(0, 7);
    const unterwegs = new Set();
    for (const e of [...eingang(s), hole(s, "heute")]) {
      if (e.blatt) { for (const n of verteile(e.blatt, grenze()).keys()) { unterwegs.add(n); } }
    }
    const weg = [];
    for (const name of monate(s)) {
      if (name.slice(0, 7) >= ab || unterwegs.has(name) || hole(s, name).art !== "ok") { continue; }
      const fern = nachweis(name);
      if (!fern || fern !== pruef(s, name)) { continue; }
      Manager.setze(amGeraet(s, "ausgelagert"), JSON.stringify([...new Set([...ausgelagert(s), name])].sort()));
      Manager.loesche(schluessel(s, name));
      gelesen.delete(schluessel(s, name));
      weg.push(name);
    }
    return weg;
  };
  const kaputte = (s) => namen(s).filter((n) => n.startsWith(KAPUTT)).map((n) => {
    const p = n.lastIndexOf(":"), k = schluessel(s, n);
    return { schluessel: k, blatt: n.slice(KAPUTT.length, p), zeit: Number(n.slice(p + 1)), zeichen: Manager.lies(k, "").length };
  });
  const leere = (s) => {
    try { pflege(s); } catch (err) { console.warn("Myrmidon: vor dem Löschen", err); }
    const bleibt = ZUSTAENDE.map((n) => schluessel(s, n));
    for (const k of Manager.alle()) {
      if (bleibt.includes(k)) { continue; }
      if (k.startsWith(schluessel(s, "")) || k.startsWith(amGeraet(s, "")) || (k.startsWith("myr:geraet:") && /[_:]/.test(k.slice(-2, -1)) && k.endsWith(s))) { Manager.loesche(k); }
    }
    gelesen.clear();
    stand.delete(s);
    seitPflege.delete(s);
  };
  return {
    kodiere, dekodiere, schluessel, hole, melde, monate, aktuell, grenze, annehmen, pflege, bereit,
    datei, ausDatei, einmischen, pruef, liste, lagereAus, ausgelagert, kaputte, leere,
  };
})();
// daten/50_reihen.js
const Reihen = (() => {
  const { EINTRAG, TEIL } = Katalog;
  const defVon = (name) => {
    const d = Katalog.reihe(name);
    if (!d || d.art === "eintrag") { throw new Error("Unbekannte Reihe " + name); }
    return d;
  };
  const zahlText = (x) => {
    if (x === null || x === undefined || x === "" || !Number.isFinite(Number(x))) { return null; }
    return String(Math.round(Number(x) * 1e4) / 1e4 || 0); // || 0 macht aus -0 eine 0
  };
  const zahlWert = (s) => (s === null || s === "?" || s === "" ? null : Number(s));
  const mengenZelle = (feld, werte) => {
    const teile = feld.name.split(":");
    return Object.keys(werte).sort(Blatt.textVor).map((n) => n + TEIL + (teile.length > 1
      ? teile.map((x) => zahlText(werte[n][x]) || "?").join(":")
      : zahlText(werte[n]) || "?")).join(EINTRAG);
  };
  const mengenWerte = (feld, zelle) => {
    const teile = feld.name.split(":"), aus = {};
    for (const e of zelle === "" ? [] : zelle.split(EINTRAG)) {
      const [n, w] = e.split(TEIL);
      if (teile.length === 1) { aus[n] = zahlWert(w); continue; }
      const z = w.split(":");
      aus[n] = Object.fromEntries(teile.map((x, i) => [x, zahlWert(z[i])]));
    }
    return aus;
  };
  const zelle = (feld, w) => {
    if (w === null || w === undefined) { return null; }
    if (feld.typ === "zahl") { return zahlText(w); }
    if (feld.typ === "mengen") { return mengenZelle(feld, w); }
    if (feld.typ === "posten") { return Blatt.postenZelle(w.map((p) => [p.name, zahlText(p.gramm) || "?", zahlText(p.zustand) || "?", p.posten ? String(p.posten) : ""])); }
    return String(w);
  };
  const wert = (feld, c) => {
    if (c === null) { return null; }
    if (feld.typ === "zahl") { return Number(c); }
    if (feld.typ === "mengen") { return mengenWerte(feld, c); }
    if (feld.typ === "posten") { return Blatt.postenListe(c).map(([name, gramm, zustand, posten]) => ({ name, gramm: zahlWert(gramm), zustand: zahlWert(zustand), posten: posten || null })); }
    return c;
  };
  const zellen = (def, werte) => (def.direkt ? [zelle(def.felder[0], werte)] : def.felder.map((f) => zelle(f, werte[f.name])));
  const werteAus = (def, f) => (def.direkt ? wert(def.felder[0], f[0]) : Object.fromEntries(def.felder.map((x, i) => [x.name, wert(x, f[i])])));
  const teile = new Map(); // Speicherschlüssel + Abschnitt → {text, ergebnis}; ein Monat wird je Seite nur einmal zerlegt
  const ausMonat = (s, name, was, hole, leer) => {
    const k = Ablage.schluessel(s, name), text = Manager.lies(k, ""), alt = teile.get(k + was);
    if (alt && alt.text === text) { return alt.ergebnis; }
    let ergebnis = leer;
    if (text) { try { ergebnis = hole(text); } catch (err) { if (!err.art) { throw err; } Ablage.melde(name, err); } }
    teile.set(k + was, { text, ergebnis });
    return ergebnis;
  };
  const monatsteil = (s, name, def, id) => ausMonat(s, name, " " + def.name + " " + (id === undefined ? "*" : id),
    (text) => Blatt.lies(text, { reihe: def.name, id }), null);
  const monateVon = (s, def) => Ablage.monate(s).filter((n) => n.slice(8) === def.blatt);
  const sammle = (s, def, id, von, bis) => {
    const aus = Blatt.neu(s, "", "heute");
    for (const name of monateVon(s, def)) {
      const [a, b] = Blatt.grenzen(name.slice(0, 7));
      if (b <= von || a > bis) { continue; }
      const m = monatsteil(s, name, def, id);
      if (m) { Mischen.hinein(aus, m); }
    }
    const r = Ablage.aktuell(s).blatt.reihen.get(def.name);
    if (r) {
      const abschnitte = id === undefined ? r.abschnitte : new Map(r.abschnitte.has(id) ? [[id, r.abschnitte.get(id)]] : []);
      Mischen.hinein(aus, { reihen: new Map([[def.name, { def: r.def, abschnitte }]]) });
    }
    return aus.reihen.get(def.name) || { def, abschnitte: new Map() };
  };
  const alsText = (id) => (id === null || id === undefined ? undefined : String(id));
  const ausgabe = (def, id, zeilen, takt) => {
    if (def.art === "ereignis") { return zeilen.map(({ t, f }) => ({ zeit: t * 1000, werte: werteAus(def, f) })); }
    const aus = [];
    let vor = null;
    for (const { t, f } of zeilen) {
      const tick = Math.floor(t / 60);
      if (def.art === "stand" && vor && tick === vor.bis + takt && Blatt.gleich(vor.f, f)) { vor.bis = tick; continue; }
      vor = { tick, bis: tick, f };
      aus.push(vor);
    }
    return aus.map((z) => ({ tick: z.tick, ...(def.art === "stand" ? { bis: z.bis } : {}), id: id === "" ? null : id, werte: werteAus(def, z.f) }));
  };
  const nummer = (s, def, id) => (id !== undefined && def.je === "Kolonie" ? Ablage.aktuell(s).regeln.nummer(id) : id);
  const lies = (reihe, { id, ab, bis } = {}, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), nr = nummer(s, def, alsText(id)), je = def.art === "ereignis" ? 1 / 1000 : 60;
    const von = ab === undefined || ab === null ? -Infinity : ab * je, ende = bis === undefined || bis === null ? Infinity : bis * je;
    const r = sammle(s, def, nr, von, ende);
    return [...r.abschnitte].sort((x, y) => Blatt.idVor(x[0], y[0])).flatMap(([i, a]) =>
      ausgabe(r.def, i, Blatt.sortiert(r.def, a).filter((z) => z.t >= von && z.t <= ende), Katalog.TAKT[s]));
  };
  const letzte = (reihe, id, n = 1, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), nr = nummer(s, def, alsText(id)) || "", takt = Katalog.TAKT[s];
    const genug = def.art === "stand" ? n + 1 : n;
    const monate = monateVon(s, def).reverse();
    let von = Infinity, liste = [];
    for (let i = 0; i <= monate.length; i++) {
      const r = sammle(s, def, nr, von, Infinity), a = r.abschnitte.get(nr);
      liste = a ? ausgabe(r.def, nr, Blatt.sortiert(r.def, a), takt) : [];
      if (liste.length >= genug || i === monate.length) { break; }
      von = Blatt.grenzen(monate[i].slice(0, 7))[0];
    }
    return liste.slice(-n).reverse();
  };
  const zeile = (s, def, id, t) => {
    const suche = (b) => {
      const r = b && b.reihen.get(def.name), a = r && r.abschnitte.get(id);
      return (a && a.get(t)) || null;
    };
    const da = suche(Ablage.aktuell(s).blatt);
    if (da || t >= Ablage.grenze()) { return da; }
    const name = Blatt.monatVon(t) + ":" + def.blatt;
    return suche(monatsteil(s, name, def, id));
  };
  const hat = (reihe, tick, id, feld, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), t = tick * 60, { regeln } = Ablage.aktuell(s), nr = nummer(s, def, alsText(id)) || "";
    if (regeln.pruefe(def, alsText(id) || "", t, t) === null) { return true; }
    const z = zeile(s, def, nr, t);
    if (!z || !feld) { return !!z; }
    const i = def.felder.findIndex((f) => f.name === feld);
    if (i < 0) { throw new Error("Unbekanntes Feld " + reihe + "." + feld); }
    return z.f[i] !== null;
  };
  const schreibe = (reihe, eintraege, s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon(reihe), neu = Blatt.neu(s, "", "neu"), { regeln } = Ablage.aktuell(s), takt = Katalog.TAKT[s];
    let n = 0;
    for (const e of Array.isArray(eintraege) ? eintraege : [eintraege]) {
      let f = zellen(def, e.werte);
      if (f.every((c) => c === null)) { continue; }
      if (def.art === "ereignis") {
        const t = Math.floor(e.zeit / 1000), k = Katalog.kennung(def, t, f);
        if (!(t > 0)) { throw new Error("Ereignis ohne Zeit in " + reihe); }
        if (regeln.pruefe(def, "", k, t) === null || ereignisDa(s, def, t, k)) { continue; }
        Blatt.setze(neu, def, "", t, f);
        n++;
        continue;
      }
      if (!Number.isInteger(e.tick) || e.tick <= 0 || e.tick % takt) { throw new Error("Kein gültiger Tick in " + reihe + ": " + e.tick); }
      if (!!def.je === (e.id === null || e.id === undefined)) { throw new Error("Nummer fehlt oder ist zu viel in " + reihe); }
      const t = e.tick * 60, id = nummer(s, def, alsText(e.id)) || "";
      if (regeln.pruefe(def, id, t, t) === null) { continue; }
      const alt = zeile(s, def, id, t);
      if (alt) { // die erste Ablesung bleibt; nur Gruppen, die jetzt vollständiger sind, kommen dazu
        const bekannt = (g, z) => g.filter((i) => z[i] !== null).length;
        const besser = def.gruppen.filter((g) => bekannt(g, f) > bekannt(g, alt.f)).flat();
        if (!besser.length) { continue; }
        f = f.map((c, i) => (besser.includes(i) ? c : null));
      }
      Blatt.setze(neu, def, id, t, f);
      n++;
    }
    if (n) { Ablage.annehmen(s, neu); }
    return n;
  };
  const ereignisDa = (s, def, t, k) => {
    const in_ = (b) => { const r = b && b.reihen.get(def.name), a = r && r.abschnitte.get(""); return !!a && a.has(k); };
    return in_(Ablage.aktuell(s).blatt) || (t < Ablage.grenze() && in_(monatsteil(s, Blatt.monatVon(t) + ":" + def.blatt, def, "")));
  };
  const loesche = (liste, s = Seite.server) => {
    for (const { reihe, tick, id, zeit, werte } of liste) {
      const def = defVon(reihe), nr = nummer(s, def, alsText(id)) || "";
      const schluessel = def.art === "ereignis" ? Katalog.kennung(def, Math.floor(zeit / 1000), zellen(def, werte)) : tick * 60;
      Zustand.setze("geloescht", Mischen.loeschKennung(reihe, nr, schluessel), "ja", s);
    }
    Ablage.pflege(s);
  };
  const letzteUebersicht = (s) => {
    const suche = (konto, kolonie) => {
      const a = konto && konto.abschnitte.get("");
      if (!a) { return null; }
      const feld = konto.def.felder.findIndex((f) => f.name === "kolonien");
      for (const { t, f } of Blatt.sortiert(konto.def, a).reverse()) {
        if (f[feld] === null) { continue; }
        let da = 0;
        if (kolonie) { for (const k of kolonie.abschnitte.values()) { if (k.has(t)) { da++; } } }
        if (da >= Number(f[feld])) { return t; }
      }
      return null;
    };
    const { reihen } = Ablage.aktuell(s).blatt;
    const t = suche(reihen.get("konto"), reihen.get("kolonie"));
    if (t !== null) { return t; }
    const monat = monateVon(s, defVon("konto")).pop(); // länger als zwei Tage nicht gespielt
    if (!monat) { return null; }
    const [ab, bis] = Blatt.grenzen(monat.slice(0, 7));
    return suche(sammle(s, defVon("konto"), undefined, ab, bis - 1), sammle(s, defVon("kolonie"), undefined, ab, bis - 1));
  };
  const kolonien = (s = Seite.server) => {
    Ablage.bereit(s);
    const def = defVon("kolonie"), aus = new Map(), ia = def.felder.findIndex((f) => f.name === "art");
    const dazu = (id, von, bis, art) => {
      const k = aus.get(id) || { id, art: null, von, bis };
      aus.set(id, { id, art: art || k.art, von: Math.min(k.von, von), bis: Math.max(k.bis, bis) });
    };
    const artIn = (a) => { for (const { f } of a.values()) { if (f[ia]) { return f[ia]; } } return null; };
    for (const name of monateVon(s, def)) {
      for (const [id, x] of ausMonat(s, name, " spannen", (text) => Blatt.spannen(text, "kolonie"), new Map())) {
        let art = x.erste[ia];
        if (!art) { const m = monatsteil(s, name, def, id); art = m ? artIn(m.reihen.get("kolonie").abschnitte.get(id)) : null; }
        dazu(id, x.von, x.bis, art);
      }
    }
    const r = Ablage.aktuell(s).blatt.reihen.get("kolonie");
    if (r) { for (const [id, a] of r.abschnitte) { const t = [...a.keys()]; dazu(id, Math.min(...t), Math.max(...t), artIn(a)); } }
    const voll = letzteUebersicht(s);
    return [...aus.values()].sort((a, b) => Blatt.idVor(a.id, b.id))
      .map((k) => ({ id: k.id, art: k.art, aktiv: voll === null || k.bis >= voll, von: k.von / 60, bis: k.bis / 60 }));
  };
  const umfang = (s = Seite.server) => {
    Ablage.bereit(s);
    const aus = new Map();
    for (const name of [...Ablage.monate(s), "heute"]) {
      for (const i of ausMonat(s, name, " inhalt", Blatt.inhalt, [])) {
        const u = aus.get(i.reihe) || { reihe: i.reihe, messungen: 0, zeichen: 0, letzter: null };
        u.messungen += i.messungen;
        u.zeichen += i.zeichen;
        if (i.bis !== null) { u.letzter = Math.max(u.letzter || 0, Math.floor(i.bis / 60)); }
        aus.set(i.reihe, u);
      }
    }
    return [...aus.values()];
  };
  return {
    schreibe, lies, letzte, hat, loesche, kolonien, umfang,
    kaputte: (s = Seite.server) => Ablage.kaputte(s),
    kaputtText: (schluessel) => Manager.lies(schluessel, ""),
    lagereAus: (monate, nachweis, s = Seite.server) => Ablage.lagereAus(s, monate, nachweis),
    ausgelagert: (s = Seite.server) => Ablage.ausgelagert(s),
  };
})();
// daten/60_zustand.js
const Zustand = (() => {
  const eintraege = (name, s) => {
    Ablage.bereit(s);
    const r = Ablage.aktuell(s).blatt.reihen.get("zustand");
    return (r && r.abschnitte.get(name)) || new Map();
  };
  const lies = (name, s = Seite.server) =>
    Object.fromEntries([...eintraege(name, s).values()].filter((e) => e.f[0]).map((e) => [e.t, Ablage.dekodiere(e.f[0])]));
  const setze = (name, eintrag, wert, s = Seite.server) => {
    const alt = eintraege(name, s).get(String(eintrag)), text = Ablage.kodiere(wert);
    if (text === (alt ? alt.f[0] : "")) { return; }
    const zeit = Math.max(Zeit.jetzt(), alt ? Date.parse(alt.f[1]) + 1 || 0 : 0);
    const b = Blatt.neu(s, "", "neu");
    Blatt.setze(b, Katalog.reihe("zustand"), name, String(eintrag), [text, new Date(zeit).toISOString()]);
    Ablage.annehmen(s, b);
  };
  return { lies, setze };
})();
// daten/70_kolonien.js
const Kolonien = (() => {
  const pruefe = (a, b, s = Seite.server) => {
    const [alt, neu] = [String(a).trim(), String(b).trim()].sort(Blatt.idVor), aus = { alt, neu, fehler: [], hinweise: [] };
    if (!/^\d+$/.test(alt) || !/^\d+$/.test(neu)) { aus.fehler.push("Bitte zwei Nummern angeben."); return aus; }
    if (alt === neu) { aus.fehler.push("Das ist zweimal dieselbe Nummer."); return aus; }
    const vor = Reihen.lies("kolonie", { id: alt }, s), nach = Reihen.lies("kolonie", { id: neu }, s);
    if (!vor.length) { aus.fehler.push("Zur Nummer " + alt + " gibt es keinen Verlauf."); }
    if (!nach.length) { aus.fehler.push("Zur Nummer " + neu + " gibt es keinen Verlauf."); }
    if (aus.fehler.length) { return aus; }
    const artVon = (l) => { const z = l.find((x) => x.werte.art); return z ? z.werte.art : null; };
    if (artVon(vor) && artVon(nach) && artVon(vor) !== artVon(nach)) {
      aus.fehler.push("Verschiedene Arten: " + artVon(vor) + " und " + artVon(nach) + ". Das ist nicht dieselbe Kolonie.");
      return aus;
    }
    const letzte = vor[vor.length - 1], erste = nach[0];
    for (const [feld, name] of [["arbeiterinnen", "Arbeiterinnen"], ["koeniginnen", "Königinnen"]]) {
      const x = letzte.werte[feld], y = erste.werte[feld];
      if (x !== null && y !== null && x !== y) { aus.hinweise.push("Die Zahl der " + name + " passt nicht zusammen: zuletzt " + Format.ganz(x) + ", danach " + Format.ganz(y) + "."); }
    }
    const ticks = new Set(vor.map((z) => z.tick)), doppelt = nach.filter((z) => ticks.has(z.tick)).length;
    if (doppelt) {
      aus.hinweise.push(doppelt === 1
        ? "In einem Tick gibt es Messungen unter beiden Nummern. Es bleibt die mit mehr Brut, also die von vor dem Einlagern."
        : "In " + Format.ganz(doppelt) + " Ticks gibt es Messungen unter beiden Nummern. Je Tick bleibt eine davon, die andere geht verloren. Vielleicht sind es zwei verschiedene Kolonien.");
    }
    return aus;
  };
  const umziehen = (a, b, s = Seite.server) => {
    const p = pruefe(a, b, s);
    if (p.fehler.length) { throw new Error(p.fehler.join(" ")); }
    const marken = Zustand.lies("markierung", s);
    if (marken[p.alt]) {
      if (!marken[p.neu]) { Zustand.setze("markierung", p.neu, marken[p.alt], s); }
      Zustand.setze("markierung", p.alt, null, s);
    }
    Zustand.setze("umgezogen", p.alt, p.neu, s);
    Ablage.pflege(s);
    return p;
  };
  const vergiss = (id, s = Seite.server) => {
    Zustand.setze("vergessen", String(id), new Date(Zeit.jetzt()).toISOString(), s);
    Zustand.setze("markierung", String(id), null, s);
    Ablage.pflege(s);
  };
  return { pruefe, umziehen, vergiss };
})();
// daten/75_messen.js
const Messen = (() => {
  const melde = (wo, text) => Meldung.fehler(wo, new Error(text));
  const werteVon = (e, felder) => Object.fromEntries(felder.map((f) => [f, (e.gerundet || []).includes(f) ? null : e[f]]));
  const meldeLuecken = (wo, liste, felder) => {
    const weg = new Set(liste.flatMap((e) => [...e.fehlt, ...(e.gerundet || []).map((f) => f + " (nur gerundet)")]).filter((f) => felder.includes(f.split(" ")[0])));
    if (weg.size) melde(wo, "nicht lesbar: " + [...weg].join(", "));
  };
  const KOLONIE = ["art", "koeniginnen", "arbeiterinnen", "eier", "larven", "puppen", "punkte", "nest", "formi", "hungerZucker", "hungerProtein", "pilz", "koerner"];
  const kolonien = (doc, tick) => {
    const wo = "Kolonien aufzeichnen", liste = LeseUebersicht(doc);
    if (!liste) { melde(wo, "Übersicht nicht erkannt"); return []; }
    if (!tick) return [];
    meldeLuecken(wo, liste, ["id", ...KOLONIE]);
    const lesbar = liste.filter((k) => k.id);
    if (lesbar.length) Reihen.schreibe("kolonie", lesbar.map((k) => ({ tick: tick.nr, id: k.id, werte: werteVon(k, KOLONIE) })));
    const gelesen = new Set(lesbar.map((k) => k.id));
    const links = new Set(Dom.alle("#main a[href*='cat=9']", doc).map((a) => Lesen.parameter(Lesen.verweis(a), "id")).filter(Boolean));
    if (lesbar.length === liste.length && gelesen.size === liste.length && [...links].every((id) => gelesen.has(id))) {
      Reihen.schreibe("konto", { tick: tick.nr, werte: { kolonien: liste.length } });
    } else melde(wo, "Übersicht unvollständig: " + gelesen.size + " von " + Math.max(liste.length, links.size) + " Kolonien");
    return lesbar;
  };
  const DETAIL = ["futter", "schutzArt", "schutz", "belegungNest", "belegungFormi"];
  const detail = (k, tick) => {
    const ohneNest = !k.nest || /^kein/i.test(k.nest);
    meldeLuecken("Futter und Ausbruchschutz aufzeichnen", [ohneNest ? { ...k, fehlt: k.fehlt.filter((f) => f !== "belegungNest") } : k], DETAIL);
    const werte = werteVon(k, DETAIL);
    if (DETAIL.every((f) => werte[f] === null)) return false;
    if (werte.futter) werte.futter = werte.futter.map(({ name, gramm, zustand, posten }) => ({ name, gramm, zustand, posten }));
    Reihen.schreibe("detail", { tick: tick.nr, id: k.id, werte });
    return true;
  };
  const konto = (doc, tick) => {
    const stand = LeseStatus(doc);
    if (!stand) return;
    meldeLuecken("Geld und Punkte aufzeichnen", [stand], ["geld", "punkte"]);
    Reihen.schreibe("konto", { tick: tick.nr, werte: { geld: stand.geld, punkte: stand.punkte } });
  };
  const leseTickdauer = (doc) => {
    const s = LeseServer(doc);
    if (!s || s.tickDauer === null) throw new Error("Dauer des letzten Ticks nicht lesbar");
    return s.tickDauer;
  };
  const tickdauer = (doc, tick) => {
    const ms = leseTickdauer(doc);
    Zeit.setzeTickdauer(ms);
    Reihen.schreibe("konto", { tick: tick.nr, werte: { tickdauer: ms } });
  };
  const LAGER = ["futter", "zubehoer", "nester", "moebel", "ameisen"];
  const lager = (doc, tick) => {
    const l = LeseLager(doc);
    if (!l) throw new Error("Lager nicht erkannt");
    if (l.fehlt.length) melde("Lagerbestand aufzeichnen", "nicht lesbar: " + l.fehlt.join(", "));
    const da = LAGER.filter((a) => l[a]);
    for (const a of da) {
      let werte;
      if (a === "ameisen") {
        const je = new Map();
        for (const { art, koeniginnen, arbeiterinnen } of l.ameisen) {
          const e = je.get(art) || { koeniginnen: 0, arbeiterinnen: 0 };
          je.set(art, { koeniginnen: e.koeniginnen + koeniginnen, arbeiterinnen: e.arbeiterinnen + arbeiterinnen });
        }
        werte = Object.fromEntries(je);
      } else werte = Object.fromEntries(l[a].map((p) => [p.name, p.menge]));
      Reihen.schreibe("lager." + a, { tick: tick.nr, werte });
    }
    return da.length > 0;
  };
  const hatLager = ({ nr }) => LAGER.every((a) => Reihen.hat("lager." + a, nr, null));
  const preise = (doc, tick) => {
    const a = LeseAnkauf(doc);
    if (!a || !a.preise || !a.preise.length) { melde("Ankaufspreise aufzeichnen", "Kurstabelle nicht lesbar"); return null; }
    if (a.fehlt.length) melde("Ankaufspreise aufzeichnen", "nicht lesbar: " + a.fehlt.join(", "));
    if (tick) Reihen.schreibe("preise", { tick: tick.nr, werte: Object.fromEntries(a.preise.map((p) => [p.art, p.cent])) });
    return a;
  };
  const ZUCHT = ["sorte", "menge", "status", "groesse", "platz", "lager"];
  const zucht = (boxen, tick) => {
    if (!boxen.length) return;
    meldeLuecken("Futtertierzucht aufzeichnen", boxen, ZUCHT);
    Reihen.schreibe("zucht", boxen.map((b) => ({ tick: tick.nr, id: b.box, werte: werteVon(b, ZUCHT) })));
  };
  return { melde, werteVon, kolonien, detail, konto, leseTickdauer, tickdauer, lager, hatLager, preise, zucht };
})();
// daten/80_sicherung.js
const Sicherung = (() => {
  const NAME = { n: "Normalserver", s: "Speedserver" };
  const OPT = "myr:opt:", FELD = "myr:feld:", GERAET = "myr:geraet:";
  const eigenes = (schluessel) => !/^abgleich/.test(schluessel); // Zugang zum WebDAV-Ordner bleibt auf dem Gerät
  const VOM_UMWANDLER = ["sammlung_text"]; // einzige Gerätewerte, die eine Datei setzen darf
  const einstellungen = () => {
    const b = Blatt.neu("b", "", "einstellungen");
    for (const k of Manager.alle()) {
      const [reihe, vorn] = k.startsWith(OPT) ? ["option", OPT] : k.startsWith(FELD) ? ["feld", FELD] : ["", ""];
      const name = k.slice(vorn.length);
      if (!reihe || !eigenes(name)) { continue; }
      const w = Manager.lies(k, "");
      Blatt.setze(b, Katalog.reihe(reihe), "", name, [reihe === "option" ? (w === true ? "an" : "aus") : String(w)]);
    }
    return b;
  };
  const exportiere = ({ server } = {}) => {
    const texte = [];
    for (const s of server ? [server] : ["n", "s"]) {
      Ablage.pflege(s); // danach steckt der Eingang in den Blättern, auch der von anderen Tabs
      for (const name of Ablage.liste(s)) {
        const e = Ablage.hole(s, name);
        if (e.art === "ok" || e.art === "neuer") { texte.push(e.text); }
      }
    }
    const e = einstellungen();
    if (!Blatt.leer(e)) { texte.push(Blatt.schreibe(e)); }
    return Blatt.buendeln(texte);
  };
  const pruefe = (roh) => {
    const text = String(roh || "").trim();
    if (!text) { throw new Error("Die Datei ist leer."); }
    if (/^\{/.test(text) && /"openEBA-history"/.test(text.slice(0, 2000))) {
      throw new Error("Das ist eine Datei aus dem alten openEBA. Bitte erst mit dem Umwandler umwandeln und dann dessen Ergebnis importieren.");
    }
    if (!/^\uFEFF?Ameisenblatt\t/.test(text)) { throw new Error("Das ist keine Sicherung von Myrmidon."); }
    const { texte, vollstaendig } = Blatt.entbuendeln(text), blaetter = [], kaputt = [];
    for (const t of texte) {
      try { blaetter.push(Blatt.lies(t)); } catch (err) {
        if (err.art === "neuer") { throw new Error("Die Datei stammt von einem neueren Myrmidon. Bitte erst das Skript aktualisieren. Es wurde nichts importiert."); }
        if (!err.art) { throw err; }
        const z = t.slice(0, t.indexOf("\n")).split("\t");
        kaputt.push([z[2], z[3] === "-" ? "" : z[3], z[4]].filter(Boolean).join(" ") || "unbekannt");
      }
    }
    if (!blaetter.length) { throw new Error("In der Datei ist kein Blatt lesbar. Es wurde nichts importiert."); }
    return { blaetter, vollstaendig, kaputt };
  };
  const anzahl = (n, eins, viele) => Format.ganz(n) + " " + (n === 1 ? eins : viele);
  const warnungen = ({ vollstaendig, kaputt }) => [
    ...(vollstaendig ? [] : ["Achtung: Die Datei ist unvollständig, das Ende fehlt."]),
    ...(kaputt.length ? ["Nicht lesbar und ausgelassen: " + kaputt.join(", ")] : []),
  ];
  const vorschau = (text) => {
    const p = pruefe(text), zeilen = [];
    for (const s of ["n", "s"]) {
      const kolonien = new Set(), listen = new Set();
      let n = 0, von = Infinity, bis = -Infinity;
      for (const b of p.blaetter) {
        if (b.server !== s) { continue; }
        for (const { def, abschnitte } of b.reihen.values()) {
          for (const [id, a] of abschnitte) {
            if (def.name === "kolonie") { kolonien.add(id); }
            if (def.art === "eintrag") { listen.add(id); continue; }
            for (const { t } of a.values()) { n++; if (t < von && def.art !== "ereignis") { von = t; } if (t > bis) { bis = t; } }
          }
        }
      }
      if (!n && !listen.size) { continue; }
      zeilen.push(NAME[s] + ": " + [
        anzahl(kolonien.size, "Kolonie", "Kolonien"),
        anzahl(n, "Messung", "Messungen") + (von < Infinity ? " vom " + Zeit.text(von * 1000).slice(0, 10) + " bis " + Zeit.text(bis * 1000).slice(0, 10) : ""),
        ...(listen.size ? [anzahl(listen.size, "Liste", "Listen") + " (zum Beispiel Sammlung oder Markierungen)"] : []),
      ].join(", "));
    }
    for (const b of p.blaetter) {
      if (b.name !== "einstellungen") { continue; }
      const wie = (r) => { const x = b.reihen.get(r); return x ? [...x.abschnitte.get("").values()] : []; };
      const an = wie("option").filter((e) => e.f[0] === "an").length;
      zeilen.push("Einstellungen: " + anzahl(an, "Option an", "Optionen an") + ", " + anzahl(wie("option").length - an, "aus", "aus") + ", " + anzahl(wie("feld").length, "Textfeld", "Textfelder"));
    }
    return { zeilen: [...zeilen, ...warnungen(p)] };
  };
  const zaehle = (s) => Format.summe(Reihen.umfang(s), (u) => (u.reihe === "zustand" ? 0 : u.messungen));
  const importiere = (text) => {
    const p = pruefe(text), server = [...new Set(p.blaetter.map((b) => b.server))].filter((s) => NAME[s]);
    let neu = 0, optionen = 0;
    for (const s of server) {
      Ablage.pflege(s);
      const vorher = zaehle(s);
      for (const b of p.blaetter) { if (b.server === s) { Ablage.annehmen(s, b); } }
      Ablage.pflege(s);
      neu += zaehle(s) - vorher;
    }
    for (const b of p.blaetter) {
      if (b.name !== "einstellungen") { continue; }
      for (const [reihe, { abschnitte }] of b.reihen) {
        for (const { t, f } of (abschnitte.get("") || new Map()).values()) {
          if (reihe === "option" && eigenes(t)) { Manager.setze(OPT + t, f[0] === "an"); optionen++; }
          if (reihe === "feld" && eigenes(t)) { Manager.setze(FELD + t, f[0] || ""); optionen++; }
          if (reihe === "geraet" && VOM_UMWANDLER.includes(t)) { Manager.setze(GERAET + t, f[0] || ""); }
        }
      }
    }
    return ["Importiert: " + (neu > 0 ? anzahl(neu, "neue Messung", "neue Messungen") : "keine neuen Messungen, alles war schon da")
      + (optionen ? ", " + anzahl(optionen, "Einstellung", "Einstellungen") : "") + ".", ...warnungen(p)].join(" ");
  };
  const loesche = (server) => {
    if (server) { Ablage.leere(server); return; }
    ["n", "s"].forEach(Ablage.leere);
    for (const k of Manager.alle()) { if (k.startsWith("myr:")) { Manager.loesche(k); } }
  };
  return { export: exportiere, vorschau, import: importiere, loesche };
})();
// webdav/10_dav.js
const Dav = (() => {
  const ZEIT = 45000;
  const fehler = (art, text) => Object.assign(new Error(text), { art });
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
  const etagVon = (roh) => { const e = String(roh || "").trim().replace(/^W\//i, "").replace(/^"(.*)"$/, "$1").replace(/-(gzip|br|zstd)$/, ""); return e ? '"' + e + '"' : ""; };
  const base64 = (text) => btoa([...new TextEncoder().encode(text)].map((b) => String.fromCharCode(b)).join(""));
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
    const oben = Math.min(...alle.map((e) => e.tiefe));
    return alle.filter((e) => e.tiefe > oben);
  };
  const oeffne = ({ url, benutzer, passwort }, vorher = () => {}) => {
    const zahlen = { anfragen: 0, gesendet: 0, empfangen: 0 };
    const frage = async (methode, pfad, kopf, koerper) => {
      vorher();
      zahlen.anfragen++; zahlen.gesendet += koerper ? koerper.length : 0;
      let r;
      try {
        r = await Manager.anfrage({
          methode, url: url + pfad, koerper, zeit: ZEIT, fremd: true,
          umleitung: "manual",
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
    const liste = async (pfad) => {
      const r = await frage("PROPFIND", pfad, { Depth: "1", "Content-Type": "application/xml; charset=utf-8" },
        '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:oc="http:/' + '/owncloud.org/ns"><d:prop><d:resourcetype/><d:getetag/><oc:fileid/></d:prop></d:propfind>');
      if (r.status === 404) return null;
      const eintraege = r.status === 207 ? liesListe(r.text) : null;
      if (eintraege) return eintraege;
      throw gut(r) || r.status === 405 ? fehler("adresse", "Unter dieser Adresse antwortet kein WebDAV-Ordner. Bitte die Adresse prüfen.") : ablehnung(r.status);
    };
    const hole = async (pfad) => {
      const r = await frage("GET", pfad);
      if (r.status === 404) return null;
      if (r.status !== 200) throw ablehnung(r.status);
      return r;
    };
    const schreibe = async (pfad, text, etag) => {
      const r = await frage("PUT", pfad, { "Content-Type": "text/plain; charset=utf-8", ...(etag ? { "If-Match": etag } : { "If-None-Match": "*" }) }, text);
      if (!gut(r)) throw ablehnung(r.status);
      return r.etag;
    };
    const lege = async (pfad) => {
      const r = await frage("MKCOL", pfad);
      if (!gut(r) && r.status !== 405) throw ablehnung(r.status);
    };
    const verschiebe = async (von, nach, etag) => {
      const r = await frage("MOVE", von, { Destination: url + nach, Overwrite: "F", "If-Match": etag });
      if (!gut(r)) throw ablehnung(r.status);
    };
    return { zahlen, liste, hole, schreibe, lege, verschiebe };
  };
  return { adresse, oeffne, fehler, ZEIT };
})();
// webdav/20_lauf.js
const Abgleich = (() => {
  const ZUGANG = "myr:geraet:abgleich", PAUSE = "myr:geraet:abgleich_pause", SPERRE = "myr:geraet:abgleich_sperre";
  const MERK = (s) => "myr:geraet:abgleich_merk:" + s, STAND = (s) => "myr:geraet:abgleich_stand:" + s, TICK = (s) => "myr:geraet:abgleich_tick:" + s;
  const ANHALTEN = ["anmeldung", "verboten", "voll", "gross"]; // hilft nur der Nutzer; Nextcloud sperrt nach wiederholten Fehlanmeldungen
  const SPAETER = ["netz", "zeit", "server", "adresse", "alt"], WARTEN = [5, 15, 60]; // Minuten nach dem ersten, zweiten, jedem weiteren Fehlschlag
  const VERSUCHE = 4, ANLAEUFE = 10; // je Datei bei Konflikten; je Tick, wenn das Weiterklicken den Lauf immer wieder abbricht
  const FREI = Dav.ZEIT + 15000;     // so lange gilt eine Sperre ohne Lebenszeichen, länger als eine Anfrage dauern kann
  const { fehler } = Dav, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const json = (k) => { try { return JSON.parse(Manager.lies(k, "")) || {}; } catch { return {}; } };
  const merke = (k, wert) => Manager.setze(k, JSON.stringify(wert));
  const zugang = () => ({ url: "", benutzer: "", passwort: "", futter: true, marken: false, geprueft: false, ...json(ZUGANG) });
  const setzeZugang = (neu) => {
    const alt = zugang(), z = { ...alt, ...neu };
    if (["url", "benutzer", "passwort"].some((k) => z[k] !== alt[k])) { z.geprueft = false; Manager.loesche(PAUSE); }
    merke(ZUGANG, z);
  };
  const vergissZugang = () => [ZUGANG, PAUSE, MERK("n"), MERK("s"), STAND("n"), STAND("s")].forEach((k) => Manager.loesche(k));
  const brauchbar = () => {
    const z = zugang(), a = Dav.adresse(z.url);
    if (a.fehler) throw fehler("eingabe", a.fehler);
    if (!z.benutzer) throw fehler("eingabe", "Bitte den Benutzer eintragen.");
    return { ...z, url: a.url };
  };
  const sperre = () => { const [zeit, kennung] = String(Manager.lies(SPERRE, "")).split("|"); return { zeit: Number(zeit) || 0, kennung }; };
  const besetzt = () => Math.abs(Zeit.jetzt() - sperre().zeit) < FREI;
  const nimm = async () => {
    if (besetzt()) return null;
    const kennung = Math.random().toString(36).slice(2), setze = () => Manager.setze(SPERRE, Math.round(Zeit.jetzt()) + "|" + kennung);
    setze();
    await schlaf(150); // Skript-Manager gleichen den Speicher zwischen Tabs verzögert ab: Wer danach noch dasteht, ist dran
    const meine = () => sperre().kennung === kennung;
    if (!meine()) return null;
    return {
      meine,
      halte: () => { if (!meine()) throw fehler("abgeloest", "Ein anderer Tab hat den Abgleich übernommen."); setze(); },
      gibFrei: () => { if (meine()) Manager.loesche(SPERRE); }
    };
  };
  const pruefeOrdner = (eintraege) => {
    if (!eintraege) throw fehler("adresse", "Den Ordner gibt es nicht. Bitte in der Cloud anlegen oder die Adresse prüfen.");
    if (eintraege.some((e) => !e.ordner && /^eba_.*\.tsv$/i.test(e.name))) {
      throw fehler("alt", "In diesem Ordner liegen Daten des alten openEBA. Bitte für Myrmidon einen neuen, leeren Ordner anlegen. Es wurde nichts geschrieben.");
    }
  };
  const lauf = async (s, z, dav, manuell, fortschritt) => {
    const ordner = z.url + "|" + z.benutzer, ohne = z.futter ? [] : ["detail"];
    let merk = json(MERK(s));
    if (merk.ort !== ordner) merk = { ort: ordner, dateien: {}, ordner: {} };
    const tag = Math.floor(Zeit.jetzt() / 86400000);
    if (merk.tag !== tag || manuell) Object.assign(merk, { ordner: {}, tag });
    const sichere = () => merke(MERK(s), merk);
    const fern = new Map(), da = new Set(), gesehen = {};
    const listeAuf = async (pfad, eintrag) => {
      if (!eintrag) return;
      da.add(pfad);
      const etag = eintrag.nextcloud ? eintrag.etag : "";
      if (etag) gesehen[pfad] = etag;
      if (etag && merk.ordner[pfad] === etag) {
        for (const p of Object.keys(merk.ordner)) if (p.startsWith(pfad)) gesehen[p] = merk.ordner[p];
        for (const p of Object.keys(merk.dateien)) if (p.startsWith(pfad)) { fern.set(p, merk.dateien[p][0]); da.add(p.slice(0, p.lastIndexOf("/") + 1)); }
        return;
      }
      for (const e of (await dav.liste(pfad)) || []) {
        const p = pfad + e.name;
        if (e.ordner) { if (pfad === s + "/" && /^\d{4}$/.test(e.name)) await listeAuf(p + "/", e); continue; }
        const x = Ablage.ausDatei(p); // null bei allem, was kein Blatt ist, auch bei beiseite gelegten
        if (x && x.server === s && Ablage.datei(s, x.blatt) === p) fern.set(p, e.etag);
      }
    };
    const wurzel = await dav.liste("");
    pruefeOrdner(wurzel);
    let eigene = Ablage.liste(s); // arbeitet auch ein, was auf dieser Seite gerade aufgezeichnet wurde
    await listeAuf(s + "/", wurzel.find((e) => e.ordner && e.name === s));
    for (const p of Object.keys(merk.dateien)) if (!fern.has(p)) delete merk.dateien[p];
    const gescheitert = new Map(); // Blatt → Fehler
    const pfadVon = (blatt) => Ablage.datei(s, blatt);
    const pruef = (blatt) => Ablage.pruef(s, blatt, { ohne });
    const stimmt = (blatt) => {
      const m = merk.dateien[pfadVon(blatt)];
      return !!m && !!m[0] && !m[2] && m[0] === fern.get(pfadVon(blatt)) && m[1] === pruef(blatt);
    };
    const notiere = (pfad, etag, summe, zuNeu) => {
      merk.dateien[pfad] = zuNeu ? [etag, summe, zuNeu] : [etag, summe];
      fern.set(pfad, etag);
      sichere();
    };
    const legeOrdner = async (pfad) => {
      for (let i = pfad.indexOf("/"); i >= 0; i = pfad.indexOf("/", i + 1)) {
        const o = pfad.slice(0, i + 1);
        if (!da.has(o)) { await dav.lege(o); da.add(o); }
      }
    };
    const legeBeiseite = async (pfad, datei) => {
      const nochmal = await dav.hole(pfad);
      if (!nochmal || nochmal.text !== datei.text || nochmal.etag !== datei.etag) return;
      if (!datei.etag || /^\s*</.test(datei.text)) throw fehler("kaputt", "Statt der Datei kam etwas anderes, vielleicht eine Anmeldeseite.");
      const zeit = new Date(Zeit.jetzt()).toISOString().slice(0, 19).replace(/[-:]/g, "") + "-" + Math.random().toString(36).slice(2, 6);
      try { await dav.verschiebe(pfad, pfad.replace(/\.txt$/, ".kaputt-" + zeit + ".txt"), datei.etag); fern.delete(pfad); } catch (err) {
        if (err.art === "konflikt") return;
        throw ["verboten", "adresse"].includes(err.art) ? fehler("kaputt", "Die beschädigte Datei ließ sich nicht umbenennen.") : err;
      }
      Meldung.fehler("Eine Datei im Abgleich-Ordner war beschädigt. Sie wurde umbenannt und aus diesem Gerät neu angelegt", new Error("unlesbar: " + pfad));
    };
    const behalteAltes = (ferntext, text) => {
      const alt = Blatt.neu(s, "", "heute"), ab = Ablage.grenze(), fertig = new Map();
      const imMonat = (blatt) => { if (!fertig.has(blatt)) fertig.set(blatt, stimmt(blatt)); return fertig.get(blatt); };
      for (const { def, abschnitte } of Blatt.lies(ferntext).reihen.values()) {
        if (def.art === "eintrag") continue;
        for (const [id, a] of abschnitte) for (const { t, f } of a.values()) {
          if (t < ab && !imMonat(Blatt.monatVon(t) + ":" + def.blatt)) Blatt.setze(alt, def, id, t, f);
        }
      }
      if (Blatt.leer(alt)) return text;
      Mischen.bereinige(alt, Mischen.regeln(Ablage.hole(s, "zustand").blatt));
      return Blatt.leer(alt) ? text : Mischen.blatt(text, Blatt.schreibe(alt));
    };
    const gleicheAb = async (blatt) => {
      const pfad = pfadVon(blatt);
      for (let versuch = 1; versuch <= VERSUCHE; versuch++) {
        const datei = versuch === 1 && !fern.has(pfad) ? null : await dav.hole(pfad);
        if (!datei) fern.delete(pfad);
        let r;
        try { r = Ablage.einmischen(s, blatt, datei ? datei.text : "", { ohne }); } catch (err) {
          if (err.art === "neuer" && datei) notiere(pfad, datei.etag, pruef(blatt), Manager.version);
          if (err.art !== "kaputt" || !datei) throw err;
          await legeBeiseite(pfad, datei);
          continue;
        }
        let { text } = r;
        if (blatt === "heute" && datei && datei.text) {
          await gleicheMonateAb(); // das Einmischen kann Zeilen in Monatsblätter umgelagert haben
          text = behalteAltes(datei.text, text);
        }
        if (text === "" || (datei && text === datei.text)) {
          if (datei) notiere(pfad, datei.etag, r.pruef);
          return;
        }
        if (datei && !datei.etag) throw fehler("ungesichert", "Der Server nennt keine Fassung (ETag) der Datei. Ohne sie könnten sich zwei Geräte überschreiben, darum wird nicht geschrieben.");
        try {
          await legeOrdner(pfad);
          notiere(pfad, await dav.schreibe(pfad, text, datei ? datei.etag : ""), r.pruef);
          return;
        } catch (err) {
          if (err.art !== "konflikt") throw err;
          await schlaf(300 * versuch + Math.random() * 700);
        }
      }
      throw fehler("konflikt", "Andere Geräte schreiben gerade gleichzeitig.");
    };
    const versuche = async (blatt) => {
      const m = merk.dateien[pfadVon(blatt)];
      try {
        if (m && m[0] && m[2] === Manager.version && m[0] === fern.get(pfadVon(blatt))) throw fehler("neuer", "Datei von einem neueren Skript");
        await gleicheAb(blatt);
      } catch (err) {
        if (!["konflikt", "neuer", "kaputt", "ungesichert"].includes(err.art)) throw err;
        gescheitert.set(blatt, err);
      }
    };
    const noetig = (blatt) => !gescheitert.has(blatt) && !stimmt(blatt) && (fern.has(pfadVon(blatt)) || pruef(blatt) !== "");
    const gleicheMonateAb = async () => {
      const ausgelagert = new Set(Ablage.ausgelagert(s));
      const monate = [...new Set([...Ablage.monate(s), ...[...fern.keys()].map((p) => Ablage.ausDatei(p).blatt).filter((n) => n.includes(":"))])].sort()
        .filter((n) => (z.futter || !n.endsWith(":detail")) && !(ausgelagert.has(n) && pruef(n) === "") && noetig(n));
      let fertig = 0;
      for (const n of monate) { await versuche(n); fortschritt(++fertig, monate.length); }
    };
    if (noetig("zustand")) await versuche("zustand");
    const z0 = gescheitert.get("zustand");
    if (z0 && z0.art === "neuer") return gescheitert; // ohne zu wissen, was vergessen wurde, nichts weiter anfassen
    await gleicheMonateAb();
    if (z.marken && noetig("marken")) await versuche("marken");
    if (noetig("heute")) await versuche("heute");
    for (const [p, etag] of fern) if (!merk.dateien[p]) merk.dateien[p] = [etag, "?"];
    if (!gescheitert.size) merk.ordner = gesehen;
    sichere();
    return gescheitert;
  };
  const QUELLEN = { kolonie: "rec_kolonien", konto: "rec_konto" }, RUECK = 3;
  const juengste = (s) => {
    const { nr, minuten } = Zeit.tick();
    return Object.fromEntries(Object.keys(QUELLEN).map((r) => [r, [...new Set(Reihen.lies(r, { ab: nr - RUECK * minuten }, s).map((x) => x.tick))]]));
  };
  const merkeFremde = (alt, davor, danach) => {
    const { nr, minuten } = Zeit.tick(), ab = nr - RUECK * minuten;
    return Object.fromEntries(Object.keys(QUELLEN).map((r) => [r, [...((alt || {})[r] || []).filter((t) => t >= ab), ...danach[r].filter((t) => !davor[r].includes(t))]]));
  };
  const wartet = (s) => {
    const { nr } = Zeit.tick(), { fremd = {} } = json(STAND(s));
    const moeglich = Object.keys(QUELLEN).filter((r) => !Option.an(QUELLEN[r]) && (fremd[r] || []).filter((t) => t < nr && t >= nr - RUECK * Zeit.tick().minuten).length >= 2);
    if (!moeglich.length) return false;
    const da = juengste(s);
    return moeglich.some((r) => !da[r].includes(nr));
  };
  const TEXTE = {
    neuer: "Im Abgleich-Ordner liegen Daten eines neueren Myrmidon. Bitte das Skript aktualisieren",
    kaputt: "Eine beschädigte Datei im Abgleich-Ordner ließ sich nicht ersetzen", ungesichert: "Der Server für den Abgleich ist nicht geeignet"
  };
  let laufend = null; // {sperre, s}
  window.addEventListener("pagehide", () => {
    if (!laufend) return;
    laufend.sperre.gibFrei();
    const t = json(TICK(laufend.s));
    if (t.stand === "laeuft") merke(TICK(laufend.s), { ...t, stand: "abbruch" });
  });
  const starte = async ({ server: s = Seite.server, manuell = false, fortschritt = () => {} } = {}) => {
    let z, sp = null;
    if (Manager.veraltet()) return { art: "besetzt", text: "Diese Seite kam mit der Zurück-Taste und kennt den neuesten Stand nicht. Bitte neu laden." };
    try { z = brauchbar(); sp = await nimm(); } catch (err) { return { art: "fehler", text: err.message }; }
    if (!sp) return { art: "besetzt", text: "Es läuft schon ein Abgleich, vielleicht in einem anderen Tab." };
    const { nr } = Zeit.tick(), vorher = json(TICK(s)), anlauf = vorher.nr === nr ? (vorher.anlauf || 0) + 1 : 1;
    const folge = !manuell && vorher.nr === nr && vorher.stand === "fertig", nach = (vorher.nr === nr && vorher.nach || 0) + (folge ? 1 : 0);
    const tick = (stand) => merke(TICK(s), { nr, anlauf, stand: folge ? "fertig" : stand, nach, zeit: Zeit.jetzt() });
    laufend = { sperre: sp, s };
    tick("laeuft");
    const anzeige = Meldung.aufgabe("abgleich", "Abgleich", 1), dav = Dav.oeffne(z, sp.halte), alt = json(STAND(s));
    anzeige.start();
    let ergebnis = { art: "besetzt", text: "Ein anderer Tab hat den Abgleich übernommen." }, davor = null;
    try {
      davor = juengste(s);
      const gescheitert = await lauf(s, z, dav, manuell, fortschritt), arten = [...new Set([...gescheitert.values()].map((e) => e.art))];
      for (const [, err] of gescheitert) if (TEXTE[err.art]) Meldung.fehler(TEXTE[err.art], err);
      Manager.loesche(PAUSE);
      if (!z.geprueft) setzeZugang({ geprueft: true });
      ergebnis = !gescheitert.size ? { art: "ok", text: "ohne Fehler" } : { art: "teilweise", text: arten.map((a) => TEXTE[a] || gescheitert.get([...gescheitert.keys()].find((n) => gescheitert.get(n).art === a)).message.replace(/\.$/, "")).join(". ") + "." };
      tick("fertig");
    } catch (err) {
      if (!sp.meine()) return ergebnis; // auch beim Verlassen der Seite: Dann ist der Fehler nur die Folge davon
      const bekannt = ANHALTEN.includes(err.art) || SPAETER.includes(err.art);
      ergebnis = { art: "fehler", text: bekannt ? err.message : "Unerwarteter Fehler im Skript." };
      tick("fehler");
      const p = json(PAUSE), stufe = (p.stufe || 0) + 1;
      if (ANHALTEN.includes(err.art)) {
        merke(PAUSE, { angehalten: true });
        ergebnis.text += " Der Abgleich ruht, bis „Verbindung testen“ oder „Jetzt abgleichen“ klappt.";
      } else merke(PAUSE, { stufe, bis: Zeit.jetzt() + WARTEN[Math.min(stufe, WARTEN.length) - 1] * 60000 });
      if (!bekannt) Meldung.fehler("Abgleich mit dem eigenen Ordner", err);
      else if (!manuell && (!["netz", "zeit", "server"].includes(err.art) || stufe === 3)) Meldung.fehler("Abgleich: " + err.message.replace(/\.$/, ""), err);
    } finally {
      laufend = null;
      sp.gibFrei();
      anzeige.schritt(ergebnis.art !== "fehler");
      anzeige.ende();
    }
    const zeit = Zeit.jetzt(), fremd = davor ? merkeFremde(alt.fremd, davor, juengste(s)) : alt.fremd;
    merke(STAND(s), { fremd, zeit, art: ergebnis.art, text: ergebnis.text, gut: ergebnis.art === "ok" ? zeit : alt.gut || 0 });
    return { ...ergebnis, ...dav.zahlen };
  };
  const teste = async () => {
    let sp = null;
    try {
      const z = brauchbar();
      sp = await nimm();
      if (!sp) return { art: "besetzt", text: "Gerade läuft ein Abgleich. Bitte gleich noch einmal versuchen." };
      const eintraege = await Dav.oeffne(z, sp.halte).liste("");
      pruefeOrdner(eintraege);
      setzeZugang({ geprueft: true });
      Manager.loesche(PAUSE);
      const server = [["n", "Normalserver"], ["s", "Speedserver"]].filter(([k]) => eintraege.some((e) => e.ordner && e.name === k)).map((x) => x[1]);
      return { art: "ok", text: "Verbindung steht. " + (server.length ? "Im Ordner liegen schon Daten: " + server.join(" und ") + "."
        : eintraege.length ? "Im Ordner liegt schon anderes. Myrmidon rührt es nicht an, besser ist aber ein eigener, leerer Ordner." : "Der Ordner ist noch leer, der erste Abgleich füllt ihn.") };
    } catch (err) {
      if (!err.art) Meldung.fehler("Verbindungstest", err);
      return { art: "fehler", text: err.art ? err.message : "Unerwarteter Fehler im Skript." };
    } finally { if (sp) sp.gibFrei(); }
  };
  const ABSTAND = 5 * 60000, nochmal = () => (Zeit.tick().minuten < 60 ? 2 : 6); // so oft wird je Tick höchstens nachgefasst
  const offen = (s) => {
    const t = json(TICK(s));
    return t.nr === Zeit.tick().nr && t.stand === "fertig" && (t.nach || 0) < nochmal() && pause() !== "angehalten" && zugang().geprueft && wartet(s);
  };
  const pause = () => {
    const p = json(PAUSE), rest = (p.bis || 0) - Zeit.jetzt();
    return p.angehalten ? "angehalten" : rest > 0 && rest <= 61 * 60000 ? "wartet" : "";
  };
  const faellig = (s) => {
    if (!zugang().geprueft || besetzt() || pause()) return false;
    const t = json(TICK(s));
    if (t.nr !== Zeit.tick().nr) return true;
    return t.stand === "fertig" ? Math.abs(Zeit.jetzt() - t.zeit) >= ABSTAND && offen(s) : t.anlauf < ANLAEUFE;
  };
  let wecker = null, geladenIn = null;
  const stelleWecker = () => {
    clearTimeout(wecker);
    const s = Seite.server, dran = () => !document.hidden && Zeit.tick().nr === geladenIn && offen(s);
    if (!dran()) return;
    const wann = Math.max(json(TICK(s)).zeit + ABSTAND, json(PAUSE).bis || 0) - Zeit.jetzt();
    wecker = setTimeout(() => { if (dran()) vonSelbst().catch((err) => Meldung.fehler("Abgleich mit dem eigenen Ordner", err)); }, Math.max(60000, Math.min(wann, 60 * 60000)) + 1000);
  };
  const vonSelbst = async () => {
    if (!Seite.angemeldet || !Zeit.sicher()) return;
    if (geladenIn === null) {
      geladenIn = Zeit.tick().nr;
      document.addEventListener("visibilitychange", stelleWecker);
    }
    try { await einmal(Seite.server); } finally { stelleWecker(); }
  };
  const einmal = async (s) => {
    if (!faellig(s)) return;
    const { nr } = Zeit.tick(), imTick = () => Zeit.tick().nr === nr;
    while (!Zeit.tick().fertig) {
      await schlaf(Math.max(500, Zeit.tick().fertigAb - Zeit.jetzt()));
      if (!imTick()) return;
    }
    const eingang = () => Manager.alle().filter((k) => k.startsWith(Ablage.schluessel(s, "neu:"))).length;
    for (let i = 0, zuvor = -1; i < 20; i++) {
      const n = eingang();
      if (i && n === zuvor) break;
      zuvor = n;
      await schlaf(2000);
    }
    if (imTick() && faellig(s)) await starte({ server: s });
  };
  const zustand = (s = Seite.server) => {
    const z = zugang(), a = Dav.adresse(z.url), st = json(STAND(s)), p = json(PAUSE);
    if (a.fehler || !z.benutzer) return { text: "noch nicht eingerichtet", art: "warn" };
    const unsicher = a.unsicher ? " Achtung: http überträgt das Passwort unverschlüsselt." : "";
    if (!st.zeit) return { text: (z.geprueft ? "noch kein Abgleich" : "Verbindung noch nicht getestet") + "." + unsicher, art: "warn" };
    if (st.art === "ok" && !p.angehalten) return { text: "zuletzt " + Zeit.kurz(st.zeit) + ", ohne Fehler" + (z.geprueft ? "" : ". Zugang geändert, bitte die Verbindung testen") + (unsicher && "." + unsicher), art: z.geprueft && !unsicher ? "gut" : "warn" };
    return { text: Zeit.kurz(st.zeit) + ": " + st.text + (st.gut ? " Zuletzt ohne Fehler: " + Zeit.kurz(st.gut) + "." : "") + unsicher, art: st.art === "teilweise" ? "warn" : "schlecht" };
  };
  const nachweis = (s = Seite.server) => {
    const { dateien = {} } = json(MERK(s));
    return (blatt) => { const m = dateien[Ablage.datei(s, blatt)]; return m && m[0] && !m[2] ? m[1] : ""; };
  };
  return { zugang, setzeZugang, vergissZugang, starte, teste, vonSelbst, pause, zustand, nachweis };
})();
// webdav/abgleich.js
(() => {
  const feld = () => {
    const z = Abgleich.zugang(), warnung = Ui.hinweis("Achtung: http:// überträgt Benutzer und Passwort unverschlüsselt. Besser eine Adresse mit https verwenden.", "schlecht");
    const warne = () => { warnung.hidden = !/^\s*http:/i.test(Abgleich.zugang().url); };
    const url = Ui.feld({ titel: "Ordner-URL", wert: z.url, hilfe: "Beispiele unter „Einrichten“", beim: (w) => { Abgleich.setzeZugang({ url: w.trim() }); warne(); } });
    url.style.width = Dom.eins("input", url).style.width = "100%";
    const benutzer = Ui.feld({ titel: "Benutzer", wert: z.benutzer, hilfe: "oder Freigabe-Token", beim: (w) => Abgleich.setzeZugang({ benutzer: w.trim() }) });
    let bisher = z.passwort;
    const passwort = Ui.feld({ titel: "Passwort", art: "passwort", beim: (w) => Abgleich.setzeZugang({ passwort: w || bisher }) }), eingabe = Dom.eins("input", passwort);
    eingabe.setAttribute("autocomplete", "new-password");
    const leere = () => { bisher = Abgleich.zugang().passwort; eingabe.value = ""; eingabe.placeholder = bisher ? "gespeichert, leer lassen" : ""; };
    eingabe.addEventListener("change", leere);
    leere();
    const antwort = Dom.bau("p", { role: "status" }), stand = Dom.bau("p", { class: "myr-leise" });
    const sage = (text, art) => { antwort.textContent = text; antwort.className = art ? "myr-" + art : ""; };
    const zeigeStand = () => { stand.textContent = "Stand: " + Abgleich.zustand().text; };
    const FARBE = { ok: "gut", teilweise: "warn", besetzt: "warn", fehler: "schlecht" };
    const mitKnopf = (text, anfang, fn, wahl) => {
      const k = Ui.knopf(text, async () => {
        knoepfe.forEach((x) => { x.disabled = true; });
        sage(anfang);
        try { const e = await fn(); sage(e.text, FARBE[e.art]); } finally { knoepfe.forEach((x) => { x.disabled = false; }); zeigeStand(); }
      }, wahl);
      return k;
    };
    const kilobyte = (n) => Format.ganz(Math.ceil(n / 1000)) + " kB";
    const testen = mitKnopf("Verbindung testen", "Teste …", Abgleich.teste);
    const abgleichen = mitKnopf("Jetzt abgleichen", "Gleiche ab …", async () => {
      const e = await Abgleich.starte({ manuell: true, fortschritt: (n, von) => sage("Gleiche ab … Monatsblatt " + n + " von " + von) });
      return e.art === "ok" ? { ...e, text: "Fertig: " + e.anfragen + " Anfragen, " + kilobyte(e.empfangen) + " geholt, " + kilobyte(e.gesendet) + " hochgeladen." } : e;
    }, { art: "haupt" });
    const platz = Dom.bau("div", {});
    const loeschen = Ui.knopf("Zugangsdaten löschen", () => platz.replaceChildren(Ui.nachfrage({
      inhalt: "Ordner-URL, Benutzer und Passwort auf diesem Gerät löschen? Die aufgezeichneten Daten bleiben hier und im Ordner erhalten.", ja: "Löschen", art: "ernst",
      beim: () => {
        Abgleich.vergissZugang();
        [url, benutzer].forEach((f) => { Dom.eins("input", f).value = ""; });
        leere(); warne(); zeigeStand();
        sage("Zugangsdaten gelöscht.");
      }
    })));
    const knoepfe = [testen, abgleichen, loeschen];
    const einrichten = Ui.klappe("Einrichten", Dom.bau("div", {},
      Dom.bau("p", {}, "Am besten in der Nextcloud einen neuen, leeren Ordner „Myrmidon“ anlegen und ihn per Link freigeben, mit Passwort und der Erlaubnis zum Hochladen und Bearbeiten. "
        + "Mit diesem Zugang kommt man nur an diesen einen Ordner. Benutzer ist dann der letzte Teil des Links, die Ordner-URL lautet:"),
      Dom.bau("p", {}, Dom.bau("code", {}, "https://<Server>/public.php/webdav/")),
      Dom.bau("p", {}, "Oder ein eigener Nutzer mit App-Passwort:"),
      Dom.bau("p", {}, Dom.bau("code", {}, "https://<Server>/remote.php/dav/files/<Nutzer>/Myrmidon/")),
      Dom.bau("p", {}, "Nicht den Ordner des alten openEBA verwenden. Beim ersten Test fragt der Skript-Manager, ob Myrmidon den Server erreichen darf.")), { offen: !z.url });
    warne(); zeigeStand();
    return Dom.bau("div", {}, einrichten, url, benutzer, passwort, warnung,
      Ui.schalter("Futter mit abgleichen", z.futter, (an) => Abgleich.setzeZugang({ futter: an }), { kurz: "größter Teil der Daten" }),
      Ui.schalter("Markierungen mit abgleichen", z.marken, (an) => Abgleich.setzeZugang({ marken: an }), { kurz: "Kolonien und gesuchte Arten" }),
      Dom.bau("div", { class: "myr-leiste" }, knoepfe), platz, antwort, stand,
      Dom.bau("p", { class: "myr-leise" }, "Die Zugangsdaten bleiben auf diesem Gerät, stehen aber unverschlüsselt im Speicher des Skript-Managers. In die Sicherung kommen sie nie."));
  };
  Register.funktion({
    schluessel: "abgleich", titel: "WebDAV / Nextcloud", kurz: "einmal je Tick, bei Bedarf öfter",
    mehr: "Myrmidon legt seine Aufzeichnungen in einen eigenen WebDAV-Ordner und mischt sie mit denen deiner anderen Geräte. Dabei geht auf keinem Gerät etwas verloren, auch wenn zwei gleichzeitig schreiben. "
      + "Abgeglichen wird immer der Server, auf dem du gerade spielst. Von selbst läuft der Abgleich erst, wenn auf diesem Gerät einmal „Verbindung testen“ oder „Jetzt abgleichen“ geklappt hat. "
      + "Zeichnet ein anderes Gerät für dich auf und fehlen seine Werte aus dem laufenden Tick noch, schaut Myrmidon alle fünf Minuten nach, höchstens sechsmal je Tick (Speedserver zweimal). "
      + "Optionen, Eingabefelder, Notizen und Zugangsdaten werden nie übertragen.",
    reiter: "daten", gruppe: "Zwischen Geräten abgleichen",
    feld, zustand: () => Abgleich.zustand(), seiten: "*", rang: 95, alt: "eba_enable_webdav_sync",
    start: () => { Abgleich.vonSelbst().catch((err) => Meldung.fehler("Abgleich mit dem eigenen Ordner", err)); }
  });
})();
// helfer/10_spielweit.js
const Spielweit = (() => {
  const TAG = (s) => "myr:geraet:helfer_tag:" + s + ":", MERK = (s) => "myr:geraet:helfer_merk:" + s, KAPUTT = "myr:geraet:helfer_kaputt:";
  const VERSUCHE = 4;
  const { fehler } = Dav, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const reihe = (name, felder) => ({ name, art: "tick", je: "", blatt: "spielweit", bekannt: 0, rang: Infinity, felder, gruppen: felder.map((f, i) => [i]), naeher: felder.map(() => null) });
  const GELD = ["erarbeitet", "anzeigenVerkauft", "anzeigenGekauft", "shopVerkauft", "shopGekauft"];
  const RANGLISTE = reihe("rangliste", [{ name: "punkte", typ: "mengen" }]);
  const PROFIL = reihe("profil", ["forschungspunkte", ...GELD].map((name) => ({ name, typ: "zahl" })));
  const tagVon = (nr) => new Date(nr * 60000).toISOString().slice(0, 10);
  const leeres = (s, tag) => Blatt.neu(s, tag.slice(0, 7), "spielweit-" + tag.slice(8));
  const lies = (s, tag) => {
    const k = TAG(s) + tag, text = Manager.lies(k, "");
    if (!text) return leeres(s, tag);
    try { return Blatt.lies(text); } catch (err) {
      if (err.art !== "kaputt") throw err;
      Manager.setze(KAPUTT + s + ":" + tag + ":" + Zeit.jetzt(), text);
      Meldung.fehler("Spielweite Daten eines Tages waren auf dem Gerät beschädigt und wurden beiseite gelegt", err);
      Manager.loesche(k);
      return leeres(s, tag);
    }
  };
  const zeile = (blatt, def, nr) => { const r = blatt.reihen.get(def.name), a = r && r.abschnitte.get(""); return a ? (nr === undefined ? a.size > 0 : a.has(nr * 60)) : false; };
  const setze = (def, nr, zellen, s) => {
    const tag = tagVon(nr), b = lies(s, tag);
    if (zeile(b, def, nr)) return;
    Blatt.setze(b, def, "", nr * 60, zellen);
    Manager.setze(TAG(s) + tag, Blatt.schreibe(b));
  };
  const rangliste = (nr, liste, s = Seite.server) => setze(RANGLISTE, nr,
    [liste.map((x) => [x.id + " " + x.name, x.punkte]).sort((x, y) => Blatt.textVor(x[0], y[0])).map((x) => x.join(Katalog.TEIL)).join(Katalog.EINTRAG)], s);
  const profil = (nr, p, s = Seite.server) => setze(PROFIL, nr, [p.forschungspunkte, ...GELD.map((f) => p.geld[f])].map((w) => (w === null ? null : String(w))), s);
  const hatRangliste = (nr, s = Seite.server) => zeile(lies(s, tagVon(nr)), RANGLISTE, nr);
  const hatProfil = (nr, s = Seite.server) => zeile(lies(s, tagVon(nr)), PROFIL);
  const tage = (s) => Manager.alle().filter((k) => k.startsWith(TAG(s))).map((k) => k.slice(TAG(s).length)).sort();
  const merkzettel = (s) => { try { return { tage: {}, ...JSON.parse(Manager.lies(MERK(s), "")) }; } catch { return { tage: {} }; } };
  const stand = (s, tag) => Manager.lies(TAG(s) + tag, "");
  const offen = (s = Seite.server) => { const m = merkzettel(s).tage; return tage(s).filter((t) => m[t] !== Blatt.pruefsumme(stand(s, t))); };
  const lade = async (s, tag, dav, bestaetigt) => {
    const ordner = ["helfer/", "helfer/" + s + "/", "helfer/" + s + "/" + tag.slice(0, 4) + "/"], pfad = ordner[2] + tag + ".txt";
    let verdacht = null;
    for (let versuch = 1; versuch <= VERSUCHE; versuch++) {
      const datei = await dav.hole(pfad);
      lies(s, tag); // legt einen beschädigten eigenen Stand beiseite, bevor gemischt wird
      let text = stand(s, tag);
      if (datei) {
        try { Blatt.lies(datei.text); } catch (err) {
          if (err.art !== "kaputt" || !datei.etag || /^\s*</.test(datei.text)) throw err;
          if (verdacht === datei.text) {
            await dav.verschiebe(pfad, pfad.replace(/\.txt$/, ".kaputt-" + new Date(Zeit.jetzt()).toISOString().slice(0, 19).replace(/[-:]/g, "") + ".txt"), datei.etag);
            Meldung.fehler("Eine Datei mit spielweiten Daten war beschädigt. Sie wurde umbenannt und neu angelegt", err);
          }
          verdacht = datei.text;
          continue;
        }
        text = Mischen.blatt(text, datei.text);
        Manager.setze(TAG(s) + tag, text);
        if (text === datei.text) { bestaetigt(text); return; }
        if (!datei.etag) throw fehler("ungesichert", "Der Server nennt keine Fassung (ETag) der Datei. Ohne sie wird nicht geschrieben.");
      } else if (!text) return;
      else for (const o of ordner) await dav.lege(o);
      try { await dav.schreibe(pfad, text, datei ? datei.etag : ""); bestaetigt(text); return; } catch (err) {
        if (err.art !== "konflikt") throw err;
        await schlaf(300 * versuch + Math.random() * 700);
      }
    }
    throw fehler("konflikt", "Die Datei mit den spielweiten Daten ändert sich gerade.");
  };
  const gleicheAb = async (s = Seite.server) => {
    const z = Abgleich.zugang(), a = Dav.adresse(z.url);
    if (a.fehler) throw fehler("eingabe", a.fehler);
    const ort = a.url + "|" + z.benutzer, dav = Dav.oeffne({ ...z, url: a.url });
    let merk = merkzettel(s);
    const sichere = () => Manager.setze(MERK(s), JSON.stringify(merk));
    if (merk.ort !== ort) { merk = { ort, tage: {} }; sichere(); }
    for (const tag of offen(s)) await lade(s, tag, dav, (text) => { merk.tage[tag] = Blatt.pruefsumme(text); sichere(); });
    const heute = tagVon(Zeit.jetzt() / 60000), noch = offen(s);
    for (const tag of tage(s)) if (tag < heute && !noch.includes(tag)) { Manager.loesche(TAG(s) + tag); delete merk.tage[tag]; }
    sichere();
  };
  const vergissZugang = () => ["n", "s"].forEach((s) => Manager.loesche(MERK(s)));
  return { rangliste, profil, hatRangliste, hatProfil, gleicheAb, offen, vergissZugang };
})();
// helfer/20_dienst.js
const Dienst = (() => {
  const TOKEN = "myr:geraet:helfer_token", STAND = "myr:geraet:helfer_dienst", ADRESSE = "http://status:8080/m";
  const eingerichtet = () => Manager.lies(TOKEN, "") !== "";
  const setzeToken = (t) => (t ? Manager.setze(TOKEN, t) : Manager.loesche(TOKEN));
  const melde = async (werte) => {
    if (!eingerichtet()) return;
    let text = "angekommen";
    try {
      const r = await Manager.anfrage({ methode: "POST", url: ADRESSE, zeit: 5000, fremd: true, umleitung: "manual", koerper: JSON.stringify({ metrics: werte }),
        kopf: { "Content-Type": "application/json", Authorization: "Bearer " + Manager.lies(TOKEN, "") } });
      if (r.status < 200 || r.status >= 300) text = "abgelehnt (HTTP " + r.status + ")";
    } catch { text = "nicht erreichbar"; }
    Manager.setze(STAND, Math.round(Zeit.jetzt()) + "|" + text);
  };
  const zustand = () => {
    const [zeit, text] = String(Manager.lies(STAND, "")).split("|");
    return !eingerichtet() ? "kein Token, es wird nichts gemeldet" : text ? "letzte Meldung " + Zeit.kurz(Number(zeit)) + " " + text : "noch keine Meldung";
  };
  return { melde, zustand, setzeToken, eingerichtet };
})();
// helfer/30_durchlauf.js
const Durchlauf = (() => {
  const AN = "myr:geraet:helfer_an", SPERRE = "myr:geraet:helfer_sperre", ABGEMELDET = "myr:geraet:helfer_abgemeldet";
  const LAUF = (s) => "myr:geraet:helfer_lauf:" + s, TICKS = (s) => "myr:geraet:helfer_ticks:" + s;
  const PULS = 15000;          // so oft wird nachgesehen, ob etwas zu tun ist
  const FREI = 60000;          // so lange gilt eine Sperre ohne Lebenszeichen, länger als ein Abruf dauern kann
  const VERSUCHE = 4, WARTEN = [1, 5, 10]; // je Schritt und Tick; Minuten nach der ersten, zweiten, jeder weiteren Panne
  const MONATE = 3;            // so lange bleiben Messungen auf dem Gerät
  const GEMERKT = 48;          // Ticks in der Übersicht des Dialogs
  const s = Seite.server, ICH = (LeseStatus(document) || {}).id, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const fehler = (art, text) => Object.assign(new Error(text), { art });
  const json = (k, sonst) => { try { return JSON.parse(Manager.lies(k, "")) || sonst; } catch { return sonst; } };
  const an = () => Manager.lies(AN, false) === true;
  const zettel = (nr) => {
    const z = json(LAUF(s), {});
    return z.nr === nr ? z : { nr, n: {}, ab: 0, pannen: 0, abrufe: 0, fertig: false, ende: false, teil: null, neu: !!z.neu, abgleichAb: 0, text: "" };
  };
  const sichere = (z) => Manager.setze(LAUF(s), JSON.stringify(z));
  const minuten = (n, tick) => n * 60000 * tick.minuten / 60;
  const besitzer = () => { const [zeit, kennung] = String(Manager.lies(SPERRE, "")).split("|"); return { zeit: Number(zeit) || 0, kennung }; };
  let sperre = null; // Kennung, solange dieser Tab dran ist
  const halte = () => { if (besitzer().kennung !== sperre) throw fehler("abgeloest", "Ein anderer Tab hat übernommen."); Manager.setze(SPERRE, Math.round(Zeit.jetzt()) + "|" + sperre); };
  const gibFrei = () => { if (sperre && besitzer().kennung === sperre) Manager.loesche(SPERRE); sperre = null; };
  const nimm = async () => {
    if (Math.abs(Zeit.jetzt() - besitzer().zeit) < FREI) return false;
    sperre = Math.random().toString(36).slice(2);
    Manager.setze(SPERRE, Math.round(Zeit.jetzt()) + "|" + sperre);
    await schlaf(150); // Skript-Manager gleichen den Speicher zwischen Tabs verzögert ab: Wer danach noch dasteht, ist dran
    if (besitzer().kennung !== sperre) { sperre = null; return false; }
    return true;
  };
  window.addEventListener("pagehide", gibFrei);
  let offene = null;
  const bildeAb = () => {
    const umgebaut = Dom.eins("[id^='eba_'], [class^='eba_'], [class*=' eba_'], .ebash, html[data-eba-sync], html[data-eba-zucht]");
    if (Seite.angemeldet && Zeit.geladen !== null && !umgebaut) offene = document.cloneNode(true);
  };
  const konto = (nr) => (Reihen.lies("konto", { ab: nr, bis: nr })[0] || { werte: {} }).werte;
  const zeigt = (x, tick) => {
    if (!offene || !x.offen()) return false;
    const t = Zeit.tick(Zeit.geladen), ms = konto(tick.nr).tickdauer;
    return t.nr === tick.nr && t.fertig && (!ms || Zeit.geladen >= tick.beginn + ms + 3000);
  };
  const ranglisteOffen = (ab) => {
    const r = Seite.art === "statistik" && LeseRangliste(offene);
    return !!r && r.art === "gesamt" && r.zeilen.length > 0 && r.zeilen[0].rang === ab + 1;
  };
  const liesRangliste = (doc, z) => {
    const { ab, liste } = z.teil || { ab: 0, liste: [] }, r = LeseRangliste(doc);
    if (!r || r.art !== "gesamt" || !r.zeilen.length) throw new Error("Rangliste nicht erkannt");
    if (!r.lueckenlos || r.zeilen[0].rang !== ab + 1) throw new Error("Rangliste lückenhaft");
    const neu = liste.concat(r.zeilen.map(({ id, name, punkte }) => ({ id, name, punkte })));
    const weiter = r.seiten.map((x) => x.ab).filter((x) => x > ab).sort((x, y) => x - y)[0];
    if (weiter !== undefined && weiter !== neu.length) throw new Error("Seite der Rangliste unvollständig");
    if (new Set(neu.map((x) => x.id)).size !== neu.length) { z.teil = null; throw new Error("Rangliste hat sich beim Lesen verschoben"); }
    if (weiter === undefined) Spielweit.rangliste(z.nr, neu);
    z.teil = weiter === undefined ? null : { ab: weiter, liste: neu };
  };
  const hatteZucht = (nr) => Reihen.lies("zucht", { ab: nr, bis: nr }).length > 0;
  const schritte = (tick, z) => {
    const { nr } = tick, werte = konto(nr), ab = z.teil ? z.teil.ab : 0;
    const da = (reihe, id) => Reihen.hat(reihe, nr, id);
    const x = (gruppe, titel, pfad, art, da, dann, mehr) => ({ id: gruppe, gruppe, titel, pfad, art, da, dann, offen: () => Seite.art === art, ...mehr });
    return [
      x("tickdauer", "Ticklänge", "/stats.php?s=serverstats", "statistik-server", () => werte.tickdauer != null || konto(nr).tickdauer != null, (doc) => {
        const ms = Messen.leseTickdauer(doc), alter = Zeit.ausSeite(doc) - tick.beginn;
        if (ms === konto(nr - tick.minuten).tickdauer || ms > alter) {
          if (alter < minuten(10, tick)) throw fehler("rechnet", "Das Spiel rechnet noch an diesem Tick");
          throw new Error("Ticklänge ist noch die vom vorigen Tick");
        }
        Messen.tickdauer(doc, tick);
      }),
      x("kolonien", "Kolonien", "/ameisenzimmer.php?cat=1", "uebersicht", () => konto(nr).kolonien != null, (doc) => { Messen.kolonien(doc, tick); }),
      ...Reihen.lies("kolonie", { ab: nr, bis: nr }).map(({ id }) => x("detail", "Futter und Ausbruchschutz", "/ameisenzimmer.php?cat=9&id=" + id, "kolonie", () => da("detail", id), (doc) => {
        const k = LeseKolonie(doc);
        if (!k || k.id !== id) throw new Error("Einzelansicht nicht lesbar");
        Messen.detail(k, tick);
      }, { id: "detail:" + id, offen: () => Seite.art === "kolonie" && Seite.id === id })),
      x("lager", "Lager", "/ameisenzimmer.php?cat=2", "lager", () => Messen.hatLager(tick), (doc) => { Messen.lager(doc, tick); }),
      x("zucht", "Futtertierzucht", "/ameisenzimmer.php?cat=8", "zucht", () => !!z.ohneZucht || hatteZucht(nr), (doc) => {
        const boxen = LeseZucht(doc);
        if (!boxen && hatteZucht(nr - tick.minuten)) throw new Error("Seite nicht erkannt");
        if (boxen && boxen.length) Messen.zucht(boxen, tick); else z.ohneZucht = true;
      }),
      x("preise", "Ankaufspreise", "/shop.php?cat=99", "ankauf", () => da("preise", null), (doc) => { Messen.preise(doc, tick); }),
      x("rangliste", "Rangliste", "/stats.php?s=userstats" + (ab ? "&startpos=" + ab : ""), "statistik", () => Spielweit.hatRangliste(nr), (doc) => liesRangliste(doc, z),
        { id: "rangliste:" + ab, offen: () => ranglisteOffen(ab) }),
      x("profil", "Eigenes Profil", ICH && "/profil.php?id=" + ICH, "profil", () => Spielweit.hatProfil(nr), (doc) => {
        const p = LeseProfil(doc);
        if (!p || !p.eigen) throw new Error("eigenes Profil nicht erkannt");
        if (p.fehlt.some((f) => f === "forschungspunkte" || f.startsWith("geld."))) Messen.melde("Eigenes Profil aufzeichnen", "nicht lesbar: " + p.fehlt.join(", "));
        Spielweit.profil(nr, p);
      }, { versuche: 1, offen: () => { const p = Seite.art === "profil" && LeseProfil(offene); return !!p && p.eigen; } })
    ];
  };
  const fehlt = (tick, z) => {
    const { geld, punkte, kolonien } = konto(tick.nr), weg = new Set(schritte(tick, z).filter((x) => !x.da()).map((x) => x.gruppe));
    if (geld == null || punkte == null) weg.add("konto");
    if (kolonien == null) weg.add("detail"); // ohne vollständige Übersicht ist offen, welche Kolonien es gibt
    return [...weg];
  };
  const halteFest = (z, weg) => {
    const alt = json(TICKS(s), []).filter((t) => t[0] !== z.nr);
    Manager.setze(TICKS(s), JSON.stringify([[z.nr, weg.join(","), z.abrufe], ...alt].sort((a, b) => b[0] - a[0]).slice(0, GEMERKT)));
  };
  const kennung = Seite.art === "ankauf" ? "shopprice" : Seite.art === "statistik" && /[?&]s=userstats(&|$)/.test(location.search) ? "top100" : null;
  const GRUPPE = { shopprice: "preise", top100: "rangliste" };
  const signal = (art) => document.documentElement.setAttribute("data-ebs-" + art, kennung);
  const pruefeSignal = (z) => {
    if (kennung && (kennung === "shopprice" ? Reihen.hat("preise", z.nr, null) : !!z.teil || Spielweit.hatRangliste(z.nr))) signal("done");
  };
  const hole = async (x, z) => {
    if (!x.pfad) throw new Error("eigene Nummer nicht lesbar");
    z.abrufe++;
    sichere(z);
    halte();
    const doc = await Abruf.seite(x.pfad), stand = Zeit.ausSeite(doc);
    if (stand === null) throw new Error("Serverzeit der Seite nicht lesbar");
    if (Zeit.tick(stand).nr !== z.nr) throw fehler("tick", "Der nächste Tick hat begonnen");
    if (Seite.bestimme(doc, x.pfad).art !== x.art) throw new Error("andere Seite als erwartet");
    return doc;
  };
  const gang = async (tick, z) => {
    const versucht = new Set();
    let panne = false;
    const offenZuerst = (l) => [...l.slice(0, 1), ...l.slice(1).sort((a, b) => zeigt(b, tick) - zeigt(a, tick))];
    const naechster = () => offenZuerst(schritte(tick, z).filter((x) => !versucht.has(x.id) && (z.n[x.id] || 0) < (x.versuche || VERSUCHE) && !x.da()))[0];
    for (let x = naechster(); x; x = naechster()) {
      if (!an() || Zeit.tick().nr !== tick.nr) return true;
      versucht.add(x.id);
      z.n[x.id] = (z.n[x.id] || 0) + 1;
      try {
        const doc = zeigt(x, tick) ? offene : await hole(x, z), angefangen = z.teil;
        z.drin = true;
        await x.dann(doc);
        if (konto(tick.nr).geld == null) Messen.konto(doc, tick);
        if (!x.da() && !(x.gruppe === "rangliste" && z.teil && z.teil !== angefangen)) throw new Error("unvollständig");
        z.neu = true;
      } catch (err) {
        if (err.art === "abgeloest" || err.art === "tick") return err.art === "tick";
        z.text = x.titel + ": " + err.message;
        if (err.art === "rechnet") { z.n[x.id]--; z.ab = Zeit.jetzt() + minuten(1, tick); sichere(z); return false; }
        if (/^Anmeldeseite/.test(err.message)) { Manager.setze(ABGEMELDET, Math.round(Zeit.jetzt())); sichere(z); return true; }
        panne = true;
        if (["netz", "zeit"].includes(err.art) || /^Antwort \d/.test(err.message)) break;
        Meldung.fehler("Durchlauf: " + x.titel, err);
        if (GRUPPE[kennung] === x.gruppe) signal("error");
      }
      sichere(z);
      halteFest(z, fehlt(tick, z));
      pruefeSignal(z);
    }
    const weg = fehlt(tick, z);
    z.fertig = !weg.length;
    versucht.clear();
    z.ende = !naechster();
    if (panne) z.ab = Zeit.jetzt() + minuten(WARTEN[Math.min(z.pannen++, WARTEN.length - 1)], tick);
    if (z.fertig) z.text = "";
    sichere(z);
    halteFest(z, weg);
    return true;
  };
  const gleicheAb = async (manuell) => {
    if (!Abgleich.zugang().geprueft) return { art: "aus", text: "Der Zugang ist nicht eingerichtet oder noch nicht getestet." };
    const pause = Abgleich.pause();
    if (pause === "angehalten") return { art: "fehler", text: "Der Abgleich ruht, bis „Verbindung testen“ klappt." };
    if (!manuell && pause) return { art: "spaeter", text: "Wartezeit nach einem Fehler." };
    const e = await Abgleich.starte({ server: s, manuell });
    if (e.art !== "ok" && e.art !== "teilweise") return e;
    if (e.art === "ok") Reihen.lagereAus(MONATE, Abgleich.nachweis(s));
    try { await Spielweit.gleicheAb(s); } catch (err) {
      if (!err.art) Meldung.fehler("Spielweite Daten hochladen", err);
      return { art: "fehler", text: "Spielweite Daten: " + (err.art ? err.message : "unerwarteter Fehler im Skript.") };
    }
    return e;
  };
  const berichte = (tick, z, abgleich) => {
    const weg = fehlt(tick, z), da = (gruppe) => !weg.includes(gruppe);
    return Dienst.melde({
      ...(z.drin ? { login_ok: 1 } : {}),
      ...(da("rangliste") ? { ebs_top100_last_tick: tick.nr } : {}), ...(da("preise") ? { ebs_shopprice_last_tick: tick.nr } : {}),
      ...(weg.length ? {} : { helfer_last_tick: tick.nr }), ...(abgleich === "ok" ? { helfer_sync_last_tick: tick.nr } : {}),
      helfer_fehlt: weg.length, helfer_fehlt_was: weg.join(",").slice(0, 64) || "nichts", helfer_abrufe: z.abrufe
    });
  };
  let schlange = Promise.resolve(); // in diesem Tab eins nach dem anderen: Durchlauf, Abgleich auf Zuruf, Knöpfe
  const nacheinander = (fn) => { const lauf = schlange.then(fn); schlange = lauf.catch(() => {}); return lauf; };
  const abgemeldet = () => !Seite.angemeldet || Zeit.geladen <= Number(Manager.lies(ABGEMELDET, 0));
  const meldeAbgemeldet = async (nr) => {
    const z = zettel(nr);
    if (z.abgemeldet) return;
    sichere({ ...z, abgemeldet: true, text: "Beim Spiel abgemeldet" });
    if (!z.fertig) halteFest(z, ["abgemeldet"]);
    await Dienst.melde({ login_ok: 0, helfer_fehlt_was: "abgemeldet" });
  };
  const einmal = async (manuell) => {
    const tick = Zeit.tick(), { nr } = tick;
    if (Seite.angemeldet && Zeit.geladen === null) { Meldung.fehler("Serverzeit der Seite nicht lesbar", new Error("currenttime fehlt")); return "Die Serverzeit ist nicht lesbar."; }
    let gelaufen = false;
    if (!abgemeldet()) {
      if (!tick.fertig) return "Das Spiel rechnet noch an diesem Tick. Danach geht es von selbst los.";
      const dran = (z) => manuell || (!z.fertig && !z.ende && Zeit.jetzt() >= z.ab), vorher = zettel(nr);
      pruefeSignal(vorher);
      if (dran(vorher)) {
        if (!(await nimm())) return "Ein anderer Tab ist gerade dran.";
        try {
          const z = zettel(nr); // frisch, der andere Tab kann inzwischen fertig geworden sein
          z.abgemeldet = false;
          if (manuell) Object.assign(z, { n: {}, ab: 0, ende: false });
          if (dran(z)) gelaufen = await gang(tick, z);
        } finally { gibFrei(); }
      }
    }
    if (abgemeldet()) await meldeAbgemeldet(nr);
    const z = zettel(nr);
    let art = null, hinweis = "";
    if (manuell || (z.neu && Zeit.jetzt() >= z.abgleichAb)) {
      const e = await gleicheAb(manuell), neu = zettel(nr);
      art = e.art;
      if (art !== "ok") hinweis = " Abgleich: " + e.text;
      if (json(LAUF(s), {}).nr === nr) sichere({ ...neu, neu: art !== "ok" && neu.neu, abgleichAb: Zeit.jetzt() + (art === "ok" ? 0 : art === "besetzt" ? 30000 : minuten(10, tick)) });
    }
    if (abgemeldet()) return "Beim Spiel abgemeldet. Bitte anmelden, dann geht es von selbst weiter.";
    if (gelaufen || art === "ok") await berichte(tick, z, art);
    if (!manuell) return "";
    const weg = fehlt(tick, z);
    return (weg.length ? "Es fehlt noch: " + weg.map((g) => TITEL[g]).join(", ") + "." + (z.text ? " " + z.text + "." : "") : "Vollständig.") + hinweis;
  };
  const TITEL = { konto: "Geld und Punkte", tickdauer: "Ticklänge", kolonien: "Kolonien", detail: "Futter und Ausbruchschutz", lager: "Lager", zucht: "Futtertierzucht", preise: "Ankaufspreise", rangliste: "Rangliste", profil: "eigenes Profil", abgemeldet: "abgemeldet" };
  const verlauf = (anzahl) => {
    const { nr, minuten: takt } = Zeit.tick(), da = new Map(json(TICKS(s), []).map((t) => [t[0], t])), erster = Math.min(...da.keys());
    return [...new Array(anzahl).keys()].map((i) => nr - i * takt).filter((n) => n >= erster).map((n) => {
      const t = da.get(n);
      return { nr: n, fehlt: t ? t[1].split(",").filter(Boolean).map((g) => TITEL[g] || g) : null, abrufe: t ? t[2] : 0 };
    });
  };
  let nachher = () => {};
  const start = (fn) => {
    nachher = fn;
    if (an()) bildeAb();
    const puls = async () => {
      try { if (an()) await nacheinander(() => einmal(false)); } catch (err) { Meldung.fehler("Durchlauf", err); }
      try { nachher(); } catch (err) { Meldung.fehler("Anzeige des Helfers", err); }
      setTimeout(puls, PULS);
    };
    puls();
  };
  return {
    an, setzeAn: (wahr) => Manager.setze(AN, !!wahr), start, verlauf,
    jetzt: () => nacheinander(() => einmal(true)), gleicheAb: () => nacheinander(() => gleicheAb(true))
  };
})();
// helfer/40_zuruf.js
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
// helfer/50_dialog.js
const Dialog = (() => {
  const CSS = `#myr-helfer,#myr-plakette{box-sizing:border-box;position:fixed;z-index:99998;background:#0e2415;color:#e6f5ea;border:1px solid #2a6a3a;font:14px/1.45 sans-serif;text-align:left}
#myr-helfer{inset:16px 0 auto;margin:0 auto;width:min(560px,calc(100vw - 16px));max-height:calc(100vh - 32px);overflow:auto;padding:12px 16px;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,.5)}
#myr-plakette{left:8px;bottom:8px;padding:3px 8px;border-radius:6px;font-size:12px;cursor:pointer}
#myr-plakette.myr-warn,#myr-helfer .myr-warn{color:#ffd37a}
#myr-helfer h2{margin:0 0 8px;font-size:17px;color:inherit}
#myr-helfer h3{margin:12px 0 4px;font-size:14px;color:#9cc9a8}
#myr-helfer p{margin:6px 0}
#myr-helfer label{display:block;margin:6px 0}
#myr-helfer input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;padding:5px;background:#0b1c11;color:inherit;border:1px solid #4d9a60;border-radius:4px;font:inherit}
#myr-helfer button{margin:4px 6px 4px 0;padding:5px 10px;background:#1c4a29;color:inherit;border:1px solid #4d9a60;border-radius:4px;font:inherit;cursor:pointer}
#myr-helfer button:disabled{opacity:.5}
#myr-helfer ul{margin:0;padding:0;list-style:none;font-size:13px}`;
  let kasten = null, plakette = null, zeichne = () => {};
  const zeile = (t) => Zeit.kurz(t.nr * 60000) + ": " + (!t.fehlt ? "kein Durchlauf" : (t.fehlt.length ? "fehlt: " + t.fehlt.join(", ") : "vollständig") + " (" + t.abrufe + " Abrufe)");
  const gut = (t) => !!t.fehlt && !t.fehlt.length;
  const zeigePlakette = () => {
    if (!Durchlauf.an()) { Dom.weg(plakette); plakette = null; return; }
    const [jetzt, davor] = Durchlauf.verlauf(2), t = jetzt && jetzt.fehlt ? jetzt : davor;
    if (!plakette) {
      Dom.stil("myr-helfer-stil", CSS);
      plakette = Dom.bau("button", { type: "button", id: "myr-plakette", onclick: oeffne });
    }
    if (!plakette.isConnected) document.body.append(plakette);
    plakette.textContent = "Helfer · " + (t ? zeile(t) : "noch kein Durchlauf");
    plakette.className = t && gut(t) ? "" : "myr-warn";
  };
  const schliesse = () => { Dom.weg(kasten); kasten = null; zeichne = () => {}; };
  const oeffne = () => {
    schliesse();
    Dom.stil("myr-helfer-stil", CSS);
    const z = Abgleich.zugang();
    const feld = (titel, attr, beim) => { const e = Dom.bau("input", { autocomplete: "off", ...attr }); e.addEventListener("change", () => beim(e)); return [Dom.bau("label", {}, titel, e), e]; };
    const geheim = (titel, da, setze) => {
      const [label, e] = feld(titel, { type: "password", autocomplete: "new-password" }, () => { if (e.value) setze(e.value); leere(); });
      const leere = () => { e.value = ""; e.placeholder = da() ? "gespeichert, leer lassen" : ""; };
      leere();
      return [label, leere];
    };
    const [adresse, eAdresse] = feld("Ordner-URL (derselbe Ordner wie in Myrmidon)", { type: "text", value: z.url }, (e) => Abgleich.setzeZugang({ url: e.value.trim() }));
    const [benutzer, eBenutzer] = feld("Benutzer oder Freigabe-Token", { type: "text", value: z.benutzer }, (e) => Abgleich.setzeZugang({ benutzer: e.value.trim() }));
    const [passwort, leerePasswort] = geheim("Passwort", () => Abgleich.zugang().passwort, (w) => Abgleich.setzeZugang({ passwort: w }));
    const [token, leereToken] = geheim("Token des Statusdienstes (freiwillig)", Dienst.eingerichtet, (w) => Dienst.setzeToken(w.trim()));
    const antwort = Dom.bau("p", { role: "status" }), stand = Dom.bau("div", {});
    const knopf = (text, fn) => Dom.bau("button", { type: "button", onclick: fn }, text);
    const arbeit = (text, anfang, fn) => {
      const k = knopf(text, async () => {
        k.disabled = true;
        antwort.textContent = anfang;
        try { antwort.textContent = await fn(); } catch (err) { Meldung.fehler(text, err); antwort.textContent = "Unerwarteter Fehler im Skript."; } finally { k.disabled = false; zeichne(); zeigePlakette(); }
      });
      return k;
    };
    const schalter = Dom.bau("input", { type: "checkbox", checked: Durchlauf.an() });
    schalter.addEventListener("change", () => { Durchlauf.setzeAn(schalter.checked); zeichne(); zeigePlakette(); });
    zeichne = () => {
      const offen = Spielweit.offen().length, fehler = Meldung.liste();
      stand.replaceChildren(Dom.bau("h3", {}, "Letzte Durchläufe"),
        Dom.bau("ul", {}, Durchlauf.verlauf(12).map((t) => Dom.bau("li", { class: gut(t) ? null : "myr-warn" }, zeile(t)))),
        Dom.bau("p", {}, "Abgleich: " + Abgleich.zustand().text), Dom.bau("p", {}, "Spielweite Daten: " + (offen ? offen + (offen === 1 ? " Tag" : " Tage") + " noch nicht vollständig hochgeladen" : "alles hochgeladen")),
        Dom.bau("p", {}, "Statusdienst: " + Dienst.zustand()),
        fehler.length ? Dom.bau("p", { class: "myr-warn" }, "Fehler dieser Sitzung: " + fehler.map((f) => f.wo + (f.anzahl > 1 ? " (" + f.anzahl + "×)" : "")).join("; ")) : "");
    };
    kasten = Dom.bau("div", { id: "myr-helfer", role: "dialog", "aria-label": "Myrmidon-Helfer" }, Dom.bau("h2", {}, "Myrmidon-Helfer " + Manager.version),
      Dom.bau("label", {}, schalter, " Eingeschaltet"),
      Dom.bau("p", {}, "Holt jeden Tick im Hintergrund alles, was Myrmidon aufzeichnet, dazu die Rangliste, und gleicht es ab. Nur auf einer dauerhaft laufenden Instanz einschalten, nicht auf PC und Handy."),
      adresse, benutzer, passwort, token,
      arbeit("Verbindung testen", "Teste …", async () => (await Abgleich.teste()).text + (/^\s*http:/i.test(Abgleich.zugang().url) ? " Achtung: http:// überträgt das Passwort unverschlüsselt." : "")),
      arbeit("Jetzt durchlaufen", "Läuft …", () => (Durchlauf.an() ? Durchlauf.jetzt() : "Bitte zuerst einschalten.")),
      knopf("Zugangsdaten löschen", () => {
        Abgleich.vergissZugang(); Spielweit.vergissZugang(); Dienst.setzeToken("");
        eAdresse.value = eBenutzer.value = "";
        leerePasswort(); leereToken(); zeichne();
        antwort.textContent = "Zugangsdaten gelöscht.";
      }),
      knopf("Schließen", schliesse), antwort, stand);
    zeichne();
    document.body.append(kasten);
  };
  const frischeAuf = () => { zeigePlakette(); zeichne(); };
  return { oeffne, frischeAuf };
})();
// helfer/start.js
(() => {
  if (!Seite.server) return;
  Manager.menue("Einstellungen und Status", Dialog.oeffne);
  Zuruf.start();
  Durchlauf.start(Dialog.frischeAuf);
})();
})();
