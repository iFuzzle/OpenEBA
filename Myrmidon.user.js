// ==UserScript==
// @name           Myrmidon
// @namespace      Myrmidon
// @description    Erweiterungen für das Browserspiel EatenByAnts
// @version        1.9.0
// @match          *://eatenbyants.de/*
// @match          *://*.eatenbyants.de/*
// @exclude        *://forum.eatenbyants.de/*
// @grant          GM_getValue
// @grant          GM_setValue
// @grant          GM_listValues
// @grant          GM_deleteValue
// @grant          GM_xmlhttpRequest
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
// oberflaeche/10_stil.js
const Stil = (() => {
  const HANDY = "(max-width: 959px)";
  const CSS = `
:root{--m-grund:#0e2415;--m-tief:#0b1c11;--m-flaeche:#14391f;--m-flaeche2:#103018;--m-linie:#2a6a3a;--m-rand:#5b9b6d;
  --m-akzent:#3cac56;--m-auf-akzent:#06200d;--m-text:#e6f5ea;--m-leise:#9cc9a8;--m-link:#8fe3a4;
  --m-gut:#8fe3a4;--m-warn:#e8963c;--m-schlecht:#ff8a7a;--m-merk:#ffd75e}
.myr-gut{color:var(--m-gut)}.myr-warn{color:var(--m-warn)}.myr-schlecht{color:var(--m-schlecht)}.myr-merk{color:var(--m-merk)}.myr-leise{color:var(--m-leise)}
.myr-seite,.myr-seite *,.myr-block,.myr-block *,.myr-tipp{box-sizing:border-box}

.myr-seite{color-scheme:dark;width:0;min-width:100%;min-height:420px;background:var(--m-grund);color:var(--m-text);border:1px solid var(--m-akzent);
  border-radius:6px;padding:12px 14px 16px;font:13px/1.45 Verdana,Arial,sans-serif;text-align:left;overflow-wrap:break-word;scroll-margin-top:6px}
.myr-seite p{margin:0 0 8px}
.myr-seite a{color:var(--m-link);text-decoration:underline;text-underline-offset:2px}
.myr-seite a:hover{color:#fff}
.myr-seite :focus-visible,.myr-block :focus-visible,[data-myr-tipp]:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
.myr-seite [hidden],.myr-block [hidden]{display:none}
.myr-kopf{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;min-height:32px}
.myr-seite h2.myr-titel{font-size:18px;line-height:1.3;margin:0;padding:0;color:#fff;font-weight:bold}
.myr-kopf-rechts{margin-left:auto;display:flex;align-items:center;gap:8px}
.myr-seite h3.myr-h{font-size:14px;line-height:1.4;margin:18px 0 7px;padding:0 0 3px;color:var(--m-link);border-bottom:1px solid var(--m-linie);font-weight:bold}
.myr-seite h3.myr-h:first-child{margin-top:4px}
.myr-seite h3.myr-h a{font-size:inherit;font-weight:inherit;color:inherit}
.myr-reiter{display:flex;flex-wrap:wrap;gap:2px;margin:10px 0 12px;border-bottom:2px solid var(--m-akzent)}
.myr-reiter:empty{margin:4px 0 8px}
.myr-seite .myr-reiter a{display:flex;align-items:center;gap:5px;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-linie);border-bottom:0;
  border-radius:5px 5px 0 0;padding:6px 7px;font-size:12px;text-decoration:none}
.myr-seite .myr-reiter a:hover{background:var(--m-linie)}
.myr-seite .myr-reiter a[aria-current]{background:var(--m-akzent);color:var(--m-auf-akzent)}
.myr-reiter small{font-size:11px;color:var(--m-leise);font-variant-numeric:tabular-nums}
.myr-reiter a[aria-current] small{color:inherit}

.myr-seite button.myr-knopf{appearance:none;display:inline-block;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-akzent);border-radius:4px;
  padding:6px 12px;margin:0;font:inherit;line-height:1.4;cursor:pointer;text-align:center}
.myr-seite button.myr-knopf:hover{background:var(--m-linie)}
.myr-seite button.myr-knopf.myr-haupt{background:var(--m-akzent);color:var(--m-auf-akzent);font-weight:bold}
.myr-seite button.myr-knopf.myr-haupt:hover{background:#55c26e}
.myr-seite button.myr-knopf.myr-ernst{border-color:var(--m-schlecht);color:var(--m-schlecht)}
.myr-seite button.myr-knopf.myr-ernst:hover{background:#4a1d17;color:#fff}
.myr-seite button.myr-knopf:disabled{border-color:var(--m-linie);color:var(--m-leise);background:none;cursor:default;font-weight:normal}
.myr-leiste{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
.myr-leiste:has(.myr-feld){align-items:flex-end}
.myr-leiste .myr-feld{margin:0}

.myr-marke{display:inline-block;font-size:11px;line-height:1.5;border-radius:3px;padding:0 5px;border:1px solid var(--m-linie);color:var(--m-leise)}
.myr-marke.myr-abruf,.myr-marke.myr-warn{border-color:var(--m-warn);color:var(--m-warn)}
.myr-marke.myr-daten{border-color:var(--m-merk);color:var(--m-merk)}
.myr-marke.myr-gut{border-color:var(--m-gut);color:var(--m-gut)}
.myr-marke.myr-schlecht{border-color:var(--m-schlecht);color:var(--m-schlecht)}
.myr-seite a.myr-marke{color:var(--m-link);border-color:var(--m-rand);text-decoration:none}
.myr-seite a.myr-marke:hover{background:var(--m-linie);color:#fff}

.myr-karten{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:8px;margin:0 0 10px}
.myr-karte{background:var(--m-flaeche);border:1px solid var(--m-linie);border-radius:6px;padding:9px 10px;min-width:0}
.myr-karte>:last-child{margin-bottom:0}
.myr-karte>h4{font-size:13px;margin:0 0 5px;color:#fff;font-weight:bold}
.myr-hinweis{background:var(--m-flaeche);border:1px solid var(--m-linie);border-left:4px solid var(--m-akzent);border-radius:4px;padding:8px 10px;margin:0 0 10px;color:var(--m-text)}
.myr-hinweis.myr-warn{border-left-color:var(--m-warn)}.myr-hinweis.myr-schlecht{border-left-color:var(--m-schlecht)}
.myr-hinweis.myr-merk{border-left-color:var(--m-merk)}
.myr-hinweis>:last-child{margin-bottom:0}
.myr-hinweis ul{margin:4px 0 8px;padding:0 0 0 18px;list-style:disc}

.myr-rolle{overflow-x:auto;margin:0 0 10px}
.myr-seite table.myr-tabelle{width:100%;border-collapse:collapse;border:0;font-size:12px;line-height:1.4;background:none}
.myr-seite .myr-tabelle th,.myr-seite .myr-tabelle td{border:1px solid #1d4a2a;padding:4px 7px;text-align:left;vertical-align:middle;font-weight:normal}
.myr-seite .myr-tabelle th{background:#1c5a2d;color:#fff;font-weight:bold}
.myr-seite .myr-tabelle td{background:var(--m-flaeche)}
.myr-seite .myr-tabelle tbody tr:nth-child(even) td{background:var(--m-flaeche2)}
.myr-seite .myr-tabelle .myr-zahl{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.myr-tabelle button.myr-sortierer{appearance:none;background:none;border:0;padding:0;margin:0;color:inherit;font:inherit;font-weight:bold;cursor:pointer;text-align:inherit}
.myr-tabelle button.myr-sortierer::after{content:"\\2195";display:inline-block;width:1em;margin-left:3px;opacity:.55;text-align:center}
.myr-tabelle th[aria-sort=ascending] .myr-sortierer::after{content:"\\2191";opacity:1}
.myr-tabelle th[aria-sort=descending] .myr-sortierer::after{content:"\\2193";opacity:1}

.myr-feld{display:block;margin:6px 0 8px}
.myr-feld>span{display:block;color:var(--m-leise);font-size:12px;margin-bottom:2px}
.myr-seite .myr-eingabe,.myr-block textarea.myr-eingabe{background:var(--m-tief);color:var(--m-text);border:1px solid var(--m-rand);border-radius:3px;padding:5px 7px;
  margin:0;font:13px/1.4 Verdana,Arial,sans-serif;max-width:100%}
.myr-seite textarea.myr-eingabe,.myr-block textarea.myr-eingabe{display:block;width:100%;min-height:74px;resize:vertical}
.myr-seite .myr-eingabe::placeholder{color:var(--m-leise);opacity:1}
.myr-seite input.myr-schalter{appearance:none;flex:none;width:36px;height:20px;border-radius:10px;background:var(--m-tief);border:1px solid var(--m-rand);position:relative;
  margin:0;padding:0;cursor:pointer;vertical-align:middle}
input.myr-schalter::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:var(--m-leise);transition:transform .12s ease-out}
.myr-seite input.myr-schalter:checked{background:var(--m-akzent);border-color:var(--m-akzent)}
input.myr-schalter:checked::after{transform:translateX(16px);background:var(--m-auf-akzent)}
.myr-schalterzeile{display:flex;gap:9px;align-items:flex-start;margin:6px 0;cursor:pointer}
.myr-schalterzeile small{display:block;font-size:12px;color:var(--m-leise)}

.myr-klappe{margin:0 0 8px}
.myr-klappe>summary{cursor:pointer;color:var(--m-link);padding:3px 0}
.myr-klappe>summary:hover{color:#fff}

.myr-seite button.myr-frage{appearance:none;display:inline-block;width:18px;height:18px;padding:0;margin:0 0 0 6px;border:1px solid var(--m-rand);border-radius:50%;background:none;
  color:var(--m-link);font:bold 11px/16px Verdana,Arial,sans-serif;text-align:center;cursor:help;flex:none;vertical-align:1px;position:relative}
.myr-seite button.myr-frage::before{content:"";position:absolute;inset:-6px}
.myr-seite button.myr-frage:hover{background:var(--m-linie);color:#fff}
[data-myr-tipp]{cursor:help}
.myr-tipp{position:fixed;left:0;top:0;z-index:100000;width:max-content;max-width:min(340px,calc(100vw - 16px));max-height:min(60vh,420px);overflow-y:auto;background:var(--m-tief);color:var(--m-text);
  border:1px solid var(--m-akzent);border-radius:5px;padding:7px 10px;font:12px/1.45 Verdana,Arial,sans-serif;text-align:left;white-space:pre-line;overflow-wrap:break-word;
  box-shadow:0 3px 14px rgba(0,0,0,.55)}
.myr-tipp[hidden]{display:none}

.myr-diagramm{position:relative;margin:0 0 10px}
.myr-diagramm svg{display:block;width:100%;background:var(--m-tief);border:1px solid var(--m-linie);border-radius:4px;touch-action:pan-y}
.myr-diagramm svg:focus:not(:focus-visible){outline:none}
.myr-diagramm.myr-klein svg{border:0;border-radius:3px}
.myr-diagramm text{fill:var(--m-leise);font:11px Verdana,Arial,sans-serif}
.myr-legende{display:flex;flex-wrap:wrap;gap:2px 14px;margin:0 0 5px;font-size:12px}
.myr-legende i,.myr-ablesung i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.myr-ablesung{position:absolute;left:0;top:0;z-index:5;pointer-events:none;background:var(--m-grund);color:var(--m-text);border:1px solid var(--m-akzent);border-radius:4px;
  padding:4px 8px;font:12px/1.45 Verdana,Arial,sans-serif;white-space:nowrap}
.myr-ablesung[hidden]{display:none}
.myr-ablesung span{color:var(--m-leise)}

.myr-block{border:1px solid #3aab54;margin:8px 0 0;padding:0 0 6px;color:#fff;font:12px/1.4 Verdana,Arial,sans-serif;text-align:left;width:var(--m-breite,178px)}
.myr-block-titel{padding:10px;text-align:center;font-weight:bold;border-bottom:1px solid var(--m-linie);margin-bottom:4px}
.myr-block-links a,.myr-block-links a:visited{display:block;padding:6px 8px;color:#fff;text-decoration:none}
.myr-block-links a:hover{text-decoration:underline}
.myr-block-links a[aria-current]{font-weight:bold;color:#b8f0c4}
.myr-zusatz{border-top:1px solid var(--m-linie);margin:4px 0 0;padding:0 8px;overflow-wrap:break-word}
.myr-zusatz>summary{cursor:pointer;padding:7px 0;color:#fff}
.myr-zusatz>summary:hover{text-decoration:underline}
.myr-zusatz>div{padding:0 0 8px}
.myr-block.myr-quer{display:flex;flex-wrap:wrap;align-items:center;gap:0 6px;width:auto;margin:0 14px;padding:0 8px}
.myr-quer .myr-block-titel{padding:6px 8px 6px 2px;margin:0;border:0}
.myr-quer .myr-block-links{display:flex;flex-wrap:wrap}
.myr-quer .myr-zusatz{border-top:0;margin:0}
.myr-quer .myr-zusatz[open]{flex-basis:100%;order:1}

@media ${HANDY}{
 .myr-seite{padding:10px 9px 14px;border-radius:8px;font-size:14px}
 .myr-kopf-rechts{margin-left:0;flex:1 1 100%}
 .myr-seite .myr-reiter a{min-height:40px;padding:6px 10px;font-size:14px}
 .myr-seite button.myr-knopf{min-height:42px;padding:8px 14px}
 .myr-seite .myr-eingabe,.myr-block textarea.myr-eingabe{font-size:16px;min-height:42px}
 input.myr-schalter::before{content:"";position:absolute;inset:-8px}
 .myr-seite input.myr-schalter{width:44px;height:26px;border-radius:13px}
 input.myr-schalter::after{width:20px;height:20px}
 input.myr-schalter:checked::after{transform:translateX(18px)}
 .myr-schalterzeile{min-height:40px;align-items:center}
 .myr-seite button.myr-frage{width:22px;height:22px;line-height:20px;font-size:12px}
 .myr-seite button.myr-frage::before{inset:-10px}
 .myr-seite a.myr-marke{padding:11px 10px;font-size:12px}
 .myr-klappe>summary{padding:10px 0}
 .myr-tabelle button.myr-sortierer{min-height:40px}
 .myr-block,.myr-block.myr-quer{display:block;width:auto;border:0;border-bottom:1px solid #2e6a32;margin:0 0 10px;padding:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px}
 .myr-block .myr-block-titel{padding:2px 4px 4px;margin:0;border:0;text-align:left;font-size:14px;font-family:Verdana,Arial,sans-serif}
 .myr-block .myr-block-links{display:block}
 .myr-block-links a,.myr-block-links a:visited{display:inline-block;margin:3px 5px 3px 2px;padding:10px 12px;border:1px solid #2e6a32;border-radius:20px;background:rgba(0,0,0,.25)}
 .myr-block .myr-zusatz{border:1px solid #2e6a32;border-radius:8px;margin:5px 2px 0;padding:0 11px}
 .myr-zusatz>summary{padding:11px 0}
}
@media (prefers-reduced-motion:reduce){input.myr-schalter::after{transition:none}}
`;
  const laden = () => Dom.stil("myr-stil", CSS);
  const handy = () => window.matchMedia(HANDY).matches;
  return { laden, handy };
})();
// oberflaeche/20_ui.js
const Ui = (() => {
  const klasse = (grund, art) => grund + (art ? " myr-" + art : "");
  const knopf = (text, fn, { art, aus } = {}) => {
    const k = Dom.bau("button", { type: "button", class: klasse("myr-knopf", art) }, text);
    k.disabled = !!aus;
    k.addEventListener("click", fn);
    return k;
  };
  const schalterKnopf = (an, fn) => {
    const e = Dom.bau("input", { type: "checkbox", role: "switch", class: "myr-schalter" });
    e.checked = !!an;
    e.addEventListener("change", () => fn(e.checked));
    return e;
  };
  const schalter = (titel, an, fn, { kurz } = {}) => {
    const text = Dom.bau("span", {}, titel);
    if (kurz) text.append(Dom.bau("small", {}, kurz));
    return Dom.bau("label", { class: "myr-schalterzeile" }, schalterKnopf(an, fn), text);
  };
  const marke = (art, text, href) => {
    const attr = { class: klasse("myr-marke", art) };
    if (href) attr.href = href;
    return Dom.bau(href ? "a" : "span", attr, text);
  };
  const karte = (titel, ...inhalt) => {
    const k = Dom.bau("div", { class: "myr-karte" });
    if (titel != null) k.append(Dom.bau("h4", {}, titel));
    k.append(...inhalt);
    return k;
  };
  const hinweis = (inhalt, art) => Dom.bau("div", { class: klasse("myr-hinweis", art) }, inhalt);
  const klappe = (titel, inhalt, { offen, beim } = {}) => {
    const d = Dom.bau("details", { class: "myr-klappe" }, Dom.bau("summary", {}, titel), inhalt);
    d.open = !!offen;
    if (beim) d.addEventListener("toggle", () => beim(d.open));
    return d;
  };
  const feld = ({ titel, art = "text", wert, hilfe, wahl, beim }) => {
    let e;
    if (art === "zeilen") e = Dom.bau("textarea", { rows: 4, spellcheck: "false" });
    else if (art === "wahl") e = Dom.bau("select", {}, ...wahl.map(([w, t]) => Dom.bau("option", { value: w }, t)));
    else e = Dom.bau("input", { type: art === "passwort" ? "password" : "text", autocomplete: "off", ...(art === "zahl" ? { inputmode: "decimal", size: 8 } : {}) });
    e.classList.add("myr-eingabe");
    if (wert != null) e.value = wert;
    if (beim) e.addEventListener(art === "wahl" ? "change" : "input", () => beim(e.value));
    const zeile = Dom.bau("label", { class: "myr-feld" }, Dom.bau("span", {}, titel), e);
    if (hilfe) zeile.append(Dom.bau("span", {}, hilfe));
    return zeile;
  };
  const nachfrage = ({ inhalt, ja, art = "haupt", beim, nein = "Abbrechen" }) => {
    const vorher = document.activeElement;
    const weg = () => {
      Dom.weg(kasten);
      if (vorher && vorher.isConnected) vorher.focus();
    };
    const zurueck = knopf(nein, weg);
    const kasten = hinweis(inhalt, art === "ernst" ? "schlecht" : "merk");
    kasten.setAttribute("role", "group");
    kasten.append(Dom.bau("div", { class: "myr-leiste" }, knopf(ja, () => { weg(); beim(); }, { art }), zurueck));
    kasten.addEventListener("keydown", (ev) => { if (ev.key === "Escape") weg(); });
    queueMicrotask(() => {
      if (!kasten.isConnected) return;
      kasten.querySelector(art === "ernst" ? "button:last-child" : "button").focus();
      kasten.scrollIntoView({ block: "nearest" });
    });
    return kasten;
  };
  const zelle = (z) => (z !== null && typeof z === "object" && !(z instanceof Node) ? z : { wert: z, zeige: z });
  const tabelle = ({ spalten, zeilen, sortierbar }) => {
    const sp = spalten.map((s) => (typeof s === "string" ? { titel: s } : s));
    const koerper = Dom.bau("tbody", {});
    const zeichne = (liste) => koerper.replaceChildren(...liste.map((zeile) => Dom.bau("tr", {}, ...zeile.map((roh, i) => {
      const z = zelle(roh), inhalt = "zeige" in z ? z.zeige : z.wert;
      return Dom.bau("td", { class: [sp[i].zahl ? "myr-zahl" : "", z.klasse || ""].join(" ").trim() }, inhalt == null ? "–" : inhalt instanceof Node ? inhalt : String(inhalt));
    }))));
    const koepfe = sp.map((s, i) => {
      const th = Dom.bau("th", { scope: "col", class: s.zahl ? "myr-zahl" : "" });
      if (!sortierbar) th.append(s.titel);
      else {
        const k = Dom.bau("button", { type: "button", class: "myr-sortierer" }, s.titel);
        k.addEventListener("click", () => {
          const war = th.getAttribute("aria-sort"), auf = war ? war === "descending" : !s.zahl;
          koepfe.forEach((x) => x.removeAttribute("aria-sort"));
          th.setAttribute("aria-sort", auf ? "ascending" : "descending");
          zeichne([...zeilen].sort((a, b) => vergleich(zelle(a[i]).wert, zelle(b[i]).wert, auf ? 1 : -1)));
        });
        th.append(k);
      }
      if (s.tip) th.append(frage(s.tip));
      return th;
    });
    zeichne(zeilen);
    return Dom.bau("div", { class: "myr-rolle" }, Dom.bau("table", { class: "myr-tabelle" }, Dom.bau("thead", {}, Dom.bau("tr", {}, ...koepfe)), koerper));
  };
  const vergleich = (a, b, richtung) => {
    if (a == null || b == null) return (a == null) - (b == null);
    return richtung * (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "de", { numeric: true }));
  };
  let kasten = null, traeger = null, gleichWeg = 0;
  const texte = new WeakMap();
  const tippWeg = () => {
    clearTimeout(gleichWeg);
    if (!traeger) return;
    traeger.removeAttribute("aria-describedby");
    traeger = null;
    kasten.hidden = true;
  };
  const tippBald = () => { clearTimeout(gleichWeg); gleichWeg = setTimeout(tippWeg, 120); };
  const tippAuf = (el) => {
    clearTimeout(gleichWeg);
    if (traeger === el) return;
    if (!kasten) {
      kasten = Dom.bau("div", { id: "myr-tipp", class: "myr-tipp", role: "tooltip" });
      kasten.addEventListener("pointerenter", () => clearTimeout(gleichWeg));
      kasten.addEventListener("pointerleave", tippBald);
      document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") tippWeg(); });
      document.addEventListener("pointerdown", (ev) => {
        if (traeger && !traeger.contains(ev.target) && !kasten.contains(ev.target)) tippWeg();
      }, true);
      window.addEventListener("scroll", (ev) => { if (ev.target !== kasten) tippWeg(); }, true);
    }
    tippWeg();
    if (!kasten.isConnected) document.body.append(kasten);
    traeger = el;
    kasten.textContent = texte.get(el);
    kasten.hidden = false;
    el.setAttribute("aria-describedby", "myr-tipp");
    const r = el.getBoundingClientRect(), k = kasten.getBoundingClientRect();
    const breite = document.documentElement.clientWidth, hoehe = window.innerHeight;
    const unten = r.bottom + 6 + k.height <= hoehe - 8 || r.top < k.height + 14;
    kasten.style.left = Math.max(8, Math.min(r.left, breite - k.width - 8)) + "px";
    kasten.style.top = Math.max(8, unten ? Math.min(r.bottom + 6, hoehe - k.height - 8) : r.top - k.height - 6) + "px";
  };
  const tip = (el, text) => {
    const neu = !texte.has(el);
    texte.set(el, text);
    if (!neu) return el;
    Stil.laden();
    const bedienbar = el.matches("a[href],button,input,select,textarea,summary,[tabindex]");
    if (!bedienbar) el.tabIndex = 0;
    if (!bedienbar) el.setAttribute("data-myr-tipp", "");
    let warOffen = false;
    el.addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") tippAuf(el); });
    el.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") tippBald(); });
    el.addEventListener("pointerdown", (ev) => { warOffen = traeger === el && ev.pointerType !== "mouse"; });
    el.addEventListener("focus", () => { if (el.matches(":focus-visible")) tippAuf(el); });
    el.addEventListener("blur", tippWeg);
    el.addEventListener("click", () => { if (warOffen) tippWeg(); else tippAuf(el); warOffen = false; });
    return el;
  };
  const frage = (text) => tip(Dom.bau("button", { type: "button", class: "myr-frage", "aria-label": "Erklärung" }, "?"), text);
  return { knopf, schalter, schalterKnopf, marke, karte, tabelle, tip, frage, klappe, feld, hinweis, nachfrage };
})();
// oberflaeche/30_diagramm.js
const Diagramm = (() => {
  const FARBEN = ["#3cac56", "#c77dff", "#f2d14b", "#5bc0eb", "#e8963c"];
  const STUNDE = 3600000, TAG = 24 * STUNDE;
  const svg = (tag, attr, text) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attr) e.setAttribute(k, attr[k]);
    if (text != null) e.textContent = text;
    return e;
  };
  const skala = (min, max, n) => {
    if (!(max > min)) { const rand = Math.abs(min) * 0.05 || 1; min -= rand; max += rand; }
    const roh = (max - min) / n, groesse = 10 ** Math.floor(Math.log10(roh)), f = roh / groesse;
    const schritt = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * groesse;
    return [Math.floor(min / schritt) * schritt, Math.ceil(max / schritt) * schritt, schritt];
  };
  const zwei = (n) => String(n).padStart(2, "0");
  const tagText = (b) => zwei(b.t) + "." + zwei(b.m) + ".";
  const zeitstriche = (ab, bis, platz) => {
    const grob = (bis - ab) / Math.max(1, platz), b = Zeit.berlin(ab), liste = [];
    const nimm = (ms, text) => { if (ms >= ab && ms <= bis) liste.push([ms, text]); return ms <= bis; };
    if (grob > 20 * TAG) {
      const schritt = [1, 2, 3, 6, 12].find((x) => x * 30 * TAG >= grob) || 12;
      for (let i = 0, weiter = true; weiter; i += schritt) {
        const m = b.m - 1 + i, j = b.j + Math.floor(m / 12);
        weiter = nimm(Zeit.vonBerlin({ j, m: m % 12 + 1, t: 1, h: 0, min: 0 }), zwei(m % 12 + 1) + "." + j);
      }
      return liste;
    }
    const stunden = [1, 2, 3, 6, 12].find((x) => x * STUNDE >= grob);
    const tage = stunden ? 1 : [1, 2, 3, 5, 10, 20].find((x) => x * TAG >= grob);
    const mittag = Zeit.vonBerlin({ j: b.j, m: b.m, t: b.t, h: 12, min: 0 });
    for (let i = 0, weiter = true; weiter; i += tage) {
      const d = Zeit.berlin(mittag + i * TAG), wann = (h) => Zeit.vonBerlin({ j: d.j, m: d.m, t: d.t, h, min: 0 });
      weiter = nimm(wann(0), tagText(d));
      for (let h = stunden; stunden && h < 24; h += stunden) nimm(wann(h), zwei(h) + ":00");
    }
    return liste;
  };
  const linien = (ziel, o) => {
    Stil.laden();
    const ab = o.ab ?? -Infinity, bis = o.bis ?? Infinity;
    const reihen = o.reihen.map((r, i) => ({
      ...r, farbe: r.farbe || FARBEN[i % FARBEN.length],
      punkte: r.punkte.filter((p) => p[1] != null && p[0] >= ab && p[0] <= bis)
    }));
    ziel.replaceChildren();
    const zeiten = [...new Set(reihen.flatMap((r) => r.punkte.map((p) => p[0])))].sort((a, b) => a - b);
    if (!reihen.some((r) => r.punkte.length > 1)) return false;
    const zahl = o.text || Format.ganz, einheit = o.einheit ? " " + o.einheit : "";
    const wertText = (r, p) => (r.text ? r.text(p[1], p) : zahl(p[1], p) + einheit);
    const nach = reihen.map((r) => new Map(r.punkte.map((p) => [p[0], p])));
    const klein = !!o.klein, H = o.hoehe || (klein ? 60 : 220);
    const t0 = zeiten[0], t1 = zeiten[zeiten.length - 1];
    let wMin = Infinity, wMax = -Infinity;
    for (const r of reihen) for (const p of r.punkte) { if (p[1] < wMin) wMin = p[1]; if (p[1] > wMax) wMax = p[1]; }
    wMin = o.von ?? wMin; wMax = o.bisWert ?? wMax;
    const huelle = Dom.bau("div", { class: "myr-diagramm" + (klein ? " myr-klein" : "") });
    if (!klein && reihen.length > 1) {
      huelle.append(Dom.bau("div", { class: "myr-legende" }, ...reihen.map((r) => {
        const strich = Dom.bau("i", {});
        strich.style.background = r.farbe;
        return Dom.bau("span", {}, strich, r.name);
      })));
    }
    const bild = svg("svg", { height: H, role: "img", tabindex: 0,
      "aria-label": (o.titel || reihen.map((r) => r.name).filter(Boolean).join(", ") || "Verlauf") + ", " + Zeit.text(t0) + " bis " + Zeit.text(t1) + ". Pfeiltasten zeigen einzelne Werte." });
    const ablesung = Dom.bau("div", { class: "myr-ablesung", role: "status" });
    ablesung.hidden = true;
    huelle.append(bild, ablesung);
    ziel.append(huelle);
    let breite = 0, X, Y, zeiger, stelle = -1;
    const zeichne = () => {
      const W = Math.max(120, Math.round(bild.getBoundingClientRect().width || ziel.clientWidth || 600));
      if (W === breite) return;
      breite = W;
      const [y0, y1, schritt] = klein ? (wMax > wMin ? [wMin, wMax, 0] : [wMin - 1, wMax + 1, 0]) : skala(wMin, wMax, H < 160 ? 3 : 5);
      const striche = [];
      if (!klein) for (let i = 0; i <= Math.round((y1 - y0) / schritt); i++) striche.push(Number((y0 + i * schritt).toPrecision(12)));
      const beschriftung = striche.map((w) => zahl(w));
      const l = klein ? 5 : 14 + Math.max(...beschriftung.map((s) => s.length)) * 7, r = klein ? 5 : 14, o1 = klein ? 5 : 12, u = klein ? 5 : 24;
      X = (t) => l + (t - t0) / (t1 - t0 || 1) * (W - l - r);
      Y = (w) => o1 + (1 - (w - y0) / (y1 - y0)) * (H - o1 - u);
      bild.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const teile = [];
      if (!klein) {
        striche.forEach((w, i) => {
          teile.push(svg("line", { x1: l, x2: W - r, y1: Y(w), y2: Y(w), stroke: "#1d4529" }),
            svg("text", { x: l - 6, y: Y(w) + 4, "text-anchor": "end" }, beschriftung[i]));
        });
        for (const [t, s] of zeitstriche(t0, t1, (W - l - r) / 64)) {
          const x = X(t), halb = s.length * 3.5;
          teile.push(svg("line", { x1: x, x2: x, y1: o1, y2: H - u, stroke: "#17381f" }),
            svg("text", { x: Math.min(x, W - 4 - halb), y: H - 8, "text-anchor": "middle" }, s));
        }
        if (o.null0 && y0 < 0 && y1 > 0) teile.push(svg("line", { x1: l, x2: W - r, y1: Y(0), y2: Y(0), stroke: "#e6f5ea", "stroke-dasharray": "4 3" }));
      }
      for (const re of reihen) {
        const neu = (p, i) => !i || (o.luecke && p[0] - re.punkte[i - 1][0] > o.luecke);
        const d = re.punkte.map((p, i) => (neu(p, i) ? "M" : "L") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1) + (neu(p, i) ? "h0" : "")).join("");
        teile.push(svg("path", { d, fill: "none", stroke: re.farbe, "stroke-width": klein ? 1.5 : 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        for (const p of re.punkte) {
          if (re.punkte.length === 1 || (re.marke && re.marke(p))) teile.push(svg("circle", { cx: X(p[0]), cy: Y(p[1]), r: 3.5, fill: "#0b1c11", stroke: re.farbe, "stroke-width": 1.5 }));
        }
      }
      zeiger = svg("g", {});
      bild.replaceChildren(...teile, zeiger);
      if (stelle >= 0) zeige(stelle);
    };
    const weg = () => { stelle = -1; ablesung.hidden = true; if (zeiger) zeiger.replaceChildren(); };
    const zeige = (i) => {
      stelle = i;
      const t = zeiten[i], x = X(t);
      const punkte = reihen.map((r, n) => nach[n].get(t));
      zeiger.replaceChildren(svg("line", { x1: x, x2: x, y1: 4, y2: H - (klein ? 4 : 24), stroke: "#9cc9a8" }),
        ...punkte.flatMap((p, n) => (p ? [svg("circle", { cx: x, cy: Y(p[1]), r: 4, fill: "#fff", stroke: reihen[n].farbe, "stroke-width": 2 })] : [])));
      ablesung.replaceChildren(Dom.bau("span", {}, Zeit.text(t)), ...reihen.map((r, n) => {
        const strich = Dom.bau("i", {});
        strich.style.background = r.farbe;
        const zeile = Dom.bau("div", {}, strich, Dom.bau("b", {}, punkte[n] ? wertText(r, punkte[n]) : "–"));
        if (r.name) zeile.append(Dom.bau("span", {}, " " + r.name));
        return zeile;
      }));
      ablesung.hidden = false;
      const links = bild.getBoundingClientRect().left - huelle.getBoundingClientRect().left, b = ablesung.offsetWidth;
      const neben = x + 12 + b <= breite ? x + 12 : x - 12 - b;
      ablesung.style.left = links + Math.max(0, Math.min(neben, breite - b)) + "px";
      ablesung.style.top = klein ? H + 4 + "px" : bild.getBoundingClientRect().top - huelle.getBoundingClientRect().top + 6 + "px";
    };
    const beiFinger = (ev) => {
      const re = bild.getBoundingClientRect(), x = (ev.clientX - re.left) * breite / re.width;
      let lo = 0, hi = zeiten.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X(zeiten[m]) < x) lo = m; else hi = m; }
      const i = Math.abs(X(zeiten[lo]) - x) <= Math.abs(X(zeiten[hi]) - x) ? lo : hi;
      if (i !== stelle) zeige(i);
    };
    bild.addEventListener("pointermove", beiFinger);
    bild.addEventListener("pointerdown", beiFinger);
    bild.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") weg(); });
    bild.addEventListener("blur", weg);
    bild.addEventListener("keydown", (ev) => {
      const letzte = zeiten.length - 1, i = stelle < 0 ? letzte : stelle;
      const neu = { ArrowLeft: stelle < 0 ? i : i - 1, ArrowRight: i + 1, Home: 0, End: letzte }[ev.key];
      if (ev.key === "Escape") weg();
      if (neu == null) return;
      ev.preventDefault();
      zeige(Math.max(0, Math.min(letzte, neu)));
    });
    zeichne();
    if (window.ResizeObserver) new ResizeObserver(zeichne).observe(huelle);
    return true;
  };
  return { linien, FARBEN };
})();
// oberflaeche/40_block.js
const Block = (() => {
  const links = [], zusaetze = new Map();
  let block = null, linkliste, aktiv = null;
  const bauen = () => {
    linkliste = Dom.bau("div", { class: "myr-block-links" });
    block = Dom.bau("nav", { class: "myr-block", "aria-label": "Myrmidon" }, Dom.bau("div", { class: "myr-block-titel" }, "Myrmidon"), linkliste);
  };
  const einsetzen = () => {
    if (block.isConnected) return;
    const menues = Dom.alle("#main td > table.shop").filter((t) => t.querySelector("#shopmenu"));
    const main = Dom.eins("#main");
    block.classList.toggle("myr-quer", !menues.length);
    if (menues.length) {
      const breite = Stil.handy() ? 0 : menues[0].offsetWidth;
      if (breite) block.style.setProperty("--m-breite", breite + "px");
      menues[menues.length - 1].after(block);
    }
    else if (main) {
      const br = Dom.eins(":scope > br", main);
      if (br) br.after(block); else main.prepend(block);
    }
  };
  const zeichneLinks = () => {
    links.sort((a, b) => a.rang - b.rang);
    linkliste.replaceChildren(...links.map((l) => {
      const a = Dom.bau("a", { href: l.href }, l.titel);
      if (l.id === aktiv) a.setAttribute("aria-current", "page");
      return a;
    }));
  };
  const start = () => {
    if (block) return;
    Stil.laden();
    bauen();
    zeichneLinks();
    einsetzen();
    Beobachter.bei(einsetzen);
  };
  const link = (id, titel, href, rang = 50) => {
    const alt = links.findIndex((l) => l.id === id);
    if (alt >= 0) links.splice(alt, 1);
    links.push({ id, titel, href, rang });
    if (block) zeichneLinks();
  };
  const setzeAktiv = (id) => { aktiv = id; if (block) zeichneLinks(); };
  const zusatz = (id, titel, element, { offen, rang = 50 } = {}) => {
    start();
    const alt = zusaetze.get(id);
    if (!element) { if (alt) { Dom.weg(alt); zusaetze.delete(id); } return; }
    if (alt) { alt.firstChild.textContent = titel; alt.lastChild.replaceChildren(element); return; }
    const merker = "myr:geraet:block_" + id;
    const d = Dom.bau("details", { class: "myr-zusatz" }, Dom.bau("summary", {}, titel), Dom.bau("div", {}, element));
    const war = Manager.lies(merker, "");
    d.open = war ? war === "auf" : !!offen;
    let stand = d.open;
    d.addEventListener("toggle", () => { if (d.open !== stand) { stand = d.open; Manager.setze(merker, stand ? "auf" : "zu"); } });
    d.dataset.myrRang = rang;
    const danach = [...zusaetze.values()].find((x) => Number(x.dataset.myrRang) > rang);
    if (danach) danach.before(d); else block.append(d);
    zusaetze.set(id, d);
    const sortiert = [...zusaetze].sort((a, b) => a[1].dataset.myrRang - b[1].dataset.myrRang);
    zusaetze.clear();
    sortiert.forEach(([k, v]) => zusaetze.set(k, v));
  };
  return { start, link, setzeAktiv, zusatz };
})();
// oberflaeche/50_rahmen.js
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
  const oeffne = () => {
    const menue = Dom.eins("#main td > table.shop");
    const zelle = (menue && menue.parentElement.nextElementSibling) || Dom.eins("#main");
    if (!zelle) { Meldung.fehler("Eigene Seite", new Error("kein Platz für den Inhalt gefunden")); return null; }
    const vorher = [...zelle.childNodes].filter((n) => !(n.classList && n.classList.contains("myr-block")));
    vorher.forEach(Dom.weg);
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
    document.addEventListener("click", (ev) => {
      const a = ev.target.closest && ev.target.closest("a[href]");
      if (offen && a && a.href === location.href) { ev.preventDefault(); zeige(true); }
    });
    const ziel = ausAdresse();
    if (ziel && seiten.has(ziel.name)) zeige(true);
    else if (ziel) setTimeout(() => { if (!offen) zeige(true); }, 0);
  };
  return { anmelden, start, adresse, neu: () => { if (offen) zeige(false); }, reiter: zeichneReiter, offen: () => (offen ? offen.name : null) };
})();
// oberflaeche/60_einstellungen.js
const Einstellungen = (() => {
  const REITER = [
    ["ameisenzimmer", "Ameisenzimmer", ["Formicarien", "Lager", "Futtertierzucht"]],
    ["markt", "Markt", ["Ameisenshop", "Kleinanzeigen", "Selbst verkaufen"]],
    ["aktionen", "Aktionen", ["Ameisen und Futter suchen", "Jobs und Forschung", "Wenn die Aktion fertig ist"]],
    ["spieler", "Spieler", ["Nachrichten", "Profile und Statistik"]],
    ["daten", "Daten", ["Je Tick aufzeichnen", "Bei Gelegenheit aufzeichnen", "Ansehen", "Zwischen Geräten abgleichen"]],
    ["oberflaeche", "Oberfläche", ["Aussehen", "Formulare nach oben schieben", "Myrmidon-Block im Menü", "Spielhilfe"]]
  ];
  const GRUNDAUSSTATTUNG = ["max_punkte", "auswachsen", "hunger_genau", "job_info", "rec_kolonien", "rec_konto", "verlauf"];
  const REIHEN = [["kolonie", "rec_kolonien"], ["detail", "rec_futter"], ["konto", "rec_konto"], ["lager", "rec_lager"],
    ["preise", "rec_preise"], ["zucht", "rec_zucht"], ["fuetterung", "rec_fuetterung"], ["funde", "rec_suche"]];
  const LIESMICH = "https://github.com/iFuzzle/OpenEBA#readme";
  const SERVER = { n: "Normalserver", s: "Speedserver" };
  const CSS = `
.myr-suchleiste{margin:0;flex:1;justify-content:flex-end}
.myr-suche{width:215px}
.myr-suchleiste small:empty{display:none}
.myr-option{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:2px 10px;padding:8px 9px;background:var(--m-flaeche);border:1px solid var(--m-linie);border-radius:5px;margin-bottom:5px;align-items:start}
.myr-option.myr-unter{margin-left:26px;background:var(--m-flaeche2)}
.myr-option.myr-unter2{margin-left:52px;background:var(--m-flaeche2)}
.myr-option.myr-ziel{border-color:var(--m-merk)}
.myr-option-titel{display:flex}
.myr-option-titel label{cursor:pointer;font-weight:bold}
.myr-option.myr-ruht label{color:var(--m-leise)}
.myr-seite .myr-option p{margin:1px 0 0;color:var(--m-leise);font-size:12px}
.myr-marken{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;max-width:230px}
.myr-marken:empty{display:none}
.myr-option-feld{grid-column:2/-1}
.myr-seite mark{background:var(--m-merk);color:#222}
@media (max-width: 959px){
 .myr-suchleiste{flex-wrap:nowrap}
 .myr-seite .myr-suche{order:-1;flex:1}
 .myr-option{grid-template-columns:44px minmax(0,1fr)}
 .myr-marken{grid-column:2;justify-content:flex-start;max-width:none}
 .myr-option.myr-unter,.myr-option.myr-unter2{margin-left:14px}
}`;
  const alle = () => Register.alle().filter((f) => f.reiter);
  const finde = (schluessel) => alle().find((f) => f.schluessel === schluessel);
  const nameVon = (schluessel) => (finde(schluessel) || { titel: schluessel }).titel;
  const kette = (schluessel, nachbarn, gesehen = new Set([schluessel])) => {
    for (const n of nachbarn(schluessel)) if (!gesehen.has(n)) { gesehen.add(n); kette(n, nachbarn, gesehen); }
    return [...gesehen].slice(1);
  };
  const gebraucht = (s) => (finde(s) || {}).braucht || [];
  const abhaengige = (s) => alle().filter((f) => (f.braucht || []).includes(s)).map((f) => f.schluessel);
  const schalte = (schluessel, an) => {
    const mit = kette(schluessel, an ? gebraucht : abhaengige).filter((s) => Option.an(s) !== an);
    Option.setze(schluessel, an);
    mit.forEach((s) => Option.setze(s, an));
    return mit;
  };
  const geordnet = (liste, unter, tiefe = 0) => liste
    .filter((f) => (tiefe ? f.unter === unter : !f.unter || !liste.some((x) => x.schluessel === f.unter)))
    .flatMap((f) => [[f, tiefe], ...geordnet(liste, f.schluessel, tiefe + 1)]);
  const reiterListe = () => {
    const fest = REITER.map((r) => r[0]);
    const weitere = [...new Set(alle().map((f) => f.reiter))].filter((r) => !fest.includes(r)).map((r) => [r, r, []]);
    return [...REITER, ...weitere];
  };
  const gruppen = (reiter) => {
    const liste = alle().filter((f) => f.reiter === reiter[0]);
    return [...new Set([...reiter[2], ...liste.map((f) => f.gruppe)])].map((g) => [g, liste.filter((f) => f.gruppe === g)]).filter((g) => g[1].length);
  };
  const reiterLinks = () => [["start", "Start"], ...reiterListe().map(([id, titel]) => {
    const liste = alle().filter((f) => f.reiter === id);
    return [id, titel, liste.length ? liste.filter((f) => Option.an(f.schluessel)).length + "/" + liste.length : ""];
  })];
  let zeilen = new Map(), suche = null, treffer = null;
  const zeilenZu = (f) => {
    const id = "myr-opt-" + f.schluessel;
    const schalter = Ui.schalterKnopf(Option.an(f.schluessel), (an) => {
      const mit = schalte(f.schluessel, an);
      if (mit.length) Meldung.hinweis((an ? "Mit eingeschaltet: " : "Mit ausgeschaltet: ") + mit.map((s) => "„" + nameVon(s) + "“").join(", "));
      gleicheAn();
    });
    schalter.id = id;
    const titel = Dom.bau("div", { class: "myr-option-titel" }, Dom.bau("label", { for: id }, ...markiert(f.titel)));
    if (f.mehr) titel.append(Ui.frage(f.mehr));
    const text = Dom.bau("div", {}, titel);
    if (f.kurz) text.append(Dom.bau("p", {}, ...markiert(f.kurz)));
    const wort = suchwort();
    if (wort && f.mehr && !(f.titel + " " + (f.kurz || "")).toLowerCase().includes(wort) && f.mehr.toLowerCase().includes(wort)) {
      const i = Math.max(0, f.mehr.toLowerCase().indexOf(wort) - 40);
      text.append(Dom.bau("p", {}, "Erklärung: " + (i ? "…" : ""), ...markiert(f.mehr.slice(i, i + 110)), f.mehr.length > i + 110 ? "…" : ""));
    }
    const verweise = [...(f.hinweis || []), ...(f.braucht || []).filter((s) => s !== f.unter)].map((s) => {
      const z = finde(s);
      return z ? Ui.marke("braucht", "braucht „" + z.titel + "“", Rahmen.adresse("einstellungen", z.reiter, s)) : null;
    }).filter(Boolean);
    const marken = Dom.bau("div", { class: "myr-marken" }, ...(f.marken || []).map(([art, t]) => Ui.marke(art, t)), ...verweise);
    const zeile = Dom.bau("div", { class: "myr-option" }, schalter, text, marken);
    zeilen.set(f.schluessel, { f, zeile, schalter, feld: null });
    return zeile;
  };
  const baueFeld = (f) => {
    if (typeof f.feld === "function") return f.feld();
    return Ui.feld({ titel: f.feld, art: "zeilen", wert: Option.feld(f.schluessel), beim: (w) => Option.setzeFeld(f.schluessel, w) });
  };
  const gleicheAn = () => {
    for (const z of zeilen.values()) {
      const an = Option.an(z.f.schluessel);
      z.schalter.checked = an;
      z.zeile.classList.toggle("myr-ruht", !an && gebraucht(z.f.schluessel).some((s) => !Option.an(s)));
      if (an && z.f.feld && !z.feld) {
        z.feld = Dom.bau("div", { class: "myr-option-feld" }, baueFeld(z.f));
        z.zeile.append(z.feld);
      }
      if (z.feld) z.feld.hidden = !an;
    }
    Rahmen.reiter();
  };
  const felderNeu = () => {
    for (const z of zeilen.values()) if (z.feld) { Dom.weg(z.feld); z.feld = null; }
    gleicheAn();
  };
  const suchwort = () => (suche ? suche.value.trim().toLowerCase() : "");
  const markiert = (text) => {
    const wort = suchwort(), i = wort ? text.toLowerCase().indexOf(wort) : -1;
    return i < 0 ? [text] : [text.slice(0, i), Dom.bau("mark", {}, text.slice(i, i + wort.length)), text.slice(i + wort.length)];
  };
  const zeigeSuche = (ziel) => {
    const wort = suchwort();
    let n = 0;
    for (const r of reiterListe()) for (const [g, liste] of gruppen(r)) {
      const passend = liste.filter((f) => [f.titel, f.kurz, f.mehr, g, typeof f.feld === "string" ? f.feld : "", ...(f.marken || []).map((m) => m[1])].join(" ").toLowerCase().includes(wort));
      if (!passend.length) continue;
      n += passend.length;
      ziel.append(Dom.bau("h3", { class: "myr-h" }, Dom.bau("a", { href: Rahmen.adresse("einstellungen", r[0]) }, r[1]), " › " + g), ...passend.map(zeilenZu));
    }
    if (!n) ziel.append(Dom.bau("p", {}, "Keine Option gefunden. Gesucht wird in Titeln, Kurztexten und Erklärungen."));
    treffer.textContent = n + " Treffer";
  };
  const kopf = () => {
    suche = Dom.bau("input", { type: "search", class: "myr-eingabe myr-suche", placeholder: "Option suchen …", "aria-label": "Option suchen", autocomplete: "off" });
    suche.addEventListener("input", () => Rahmen.neu());
    treffer = Dom.bau("small", { class: "myr-leise", role: "status" });
    return Dom.bau("div", { class: "myr-leiste myr-suchleiste" }, treffer, suche);
  };
  const tagHeute = () => { const b = Zeit.berlin(Zeit.jetzt()), zwei = (n) => String(n).padStart(2, "0"); return b.j + "-" + zwei(b.m) + "-" + zwei(b.t); };
  const kilobyte = (zeichen) => (zeichen ? Format.ganz(Math.max(1, Math.round(zeichen / 1024))) + " kB" : "–");
  const uebersicht = () => {
    const tick = Zeit.tick();
    const umfang = Reihen.umfang();
    const zeilenDaten = REIHEN.flatMap(([reihe, schluessel]) => {
      const f = finde(schluessel);
      const teile = umfang.filter((u) => u.reihe === reihe || u.reihe.startsWith(reihe + "."));
      const messungen = Format.summe(teile, (u) => u.messungen), zeichen = Format.summe(teile, (u) => u.zeichen);
      const an = !!f && Option.an(schluessel);
      if (!f && !messungen) return [];
      const letzter = Math.max(0, ...teile.map((u) => u.letzter || 0));
      const jeTick = ["kolonie", "detail", "konto", "preise"].includes(reihe);
      return [[f ? f.titel : reihe,
        { zeige: an ? (letzter ? Zeit.kurz(letzter * 60000) : "noch nichts") : "aus" + (letzter ? " (" + Zeit.kurz(letzter * 60000) + ")" : ""),
          klasse: !an ? "myr-leise" : letzter && jeTick ? (letzter >= tick.nr - tick.minuten ? "myr-gut" : "myr-warn") : "" },
        messungen ? Format.ganz(messungen) : "–", kilobyte(zeichen)]];
    });
    const summe = Format.summe(umfang, (u) => u.zeichen);
    return [Ui.tabelle({ spalten: ["Reihe", "Letzter Stand", { titel: "Messungen", zahl: true }, { titel: "Größe", zahl: true }], zeilen: zeilenDaten }),
      Dom.bau("p", { class: "myr-leise" }, "Zusammen " + kilobyte(summe) + " auf dem " + SERVER[Seite.server] + ".")];
  };
  const zustaende = () => {
    const liste = Dom.bau("div", {});
    for (const f of alle().filter((x) => x.zustand && Option.an(x.schluessel))) {
      const wert = Dom.bau("span", {}, "…");
      liste.append(Dom.bau("p", {}, f.titel + ": ", wert));
      const zeige = ({ text, art }) => { wert.textContent = text; wert.className = art ? "myr-" + art : ""; };
      new Promise((ok) => ok(f.zustand())).then(zeige).catch((err) => { zeige({ text: "nicht lesbar", art: "warn" }); Meldung.fehler("Zustand von „" + f.titel + "“", err); });
    }
    const fehler = Meldung.liste();
    if (!fehler.length) liste.append(Dom.bau("p", {}, "Fehler in dieser Sitzung: ", Dom.bau("span", { class: "myr-gut" }, "keine")));
    else {
      liste.append(Dom.bau("p", {}, "Fehler in dieser Sitzung:"), Ui.tabelle({ spalten: ["Zeit", "Was", { titel: "Anzahl", zahl: true }],
        zeilen: fehler.map((x) => [Zeit.kurz(x.zeit), x.wo, x.anzahl]) }));
    }
    return liste;
  };
  const grundausstattung = (platz) => {
    const neu = GRUNDAUSSTATTUNG.filter((s) => finde(s) && !Option.an(s));
    const mit = [...new Set(neu.flatMap((s) => kette(s, gebraucht)))].filter((s) => !neu.includes(s) && !Option.an(s));
    if (!neu.length) { platz.replaceChildren(Ui.hinweis("Die Grundausstattung ist schon eingeschaltet.", "gut")); return; }
    const punkte = [...neu, ...mit].map((s) => {
      const f = finde(s);
      return Dom.bau("li", {}, Dom.bau("b", {}, f.titel), f.kurz ? " – " + f.kurz + " " : " ", ...(f.marken || []).map(([art, t]) => Ui.marke(art, t)));
    });
    platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, Dom.bau("p", {}, "Das wird eingeschaltet. Alles andere bleibt, wie es ist:"), Dom.bau("ul", {}, ...punkte)),
      ja: neu.length + mit.length === 1 ? "Einschalten" : "Diese " + (neu.length + mit.length) + " einschalten",
      beim: () => { neu.forEach((s) => schalte(s, true)); Rahmen.neu(); }
    }));
  };
  const zeigeStart = (ziel) => {
    const f = alle(), an = f.filter((x) => Option.an(x.schluessel)).length, platz = Dom.bau("div", {});
    ziel.append(
      Ui.hinweis(Dom.bau("div", {}, Dom.bau("p", {}, Dom.bau("b", {}, an + " von " + f.length + " Optionen sind an."),
        " Ab Werk ist alles aus. Änderungen gelten ab dem nächsten Seitenaufruf."),
      Dom.bau("p", {}, "Neu hier? Die Grundausstattung schaltet die nützlichsten Funktionen ein und zeigt vorher, welche."),
      Ui.knopf("Grundausstattung …", () => grundausstattung(platz), { art: an ? "" : "haupt" }))),
      platz,
      Dom.bau("h3", { class: "myr-h" }, "Aufzeichnung auf einen Blick"), ...uebersicht(),
      Dom.bau("h3", { class: "myr-h" }, "Zustand"), zustaende(),
      Dom.bau("p", { class: "myr-leise" }, "Myrmidon " + Manager.version + " · " + SERVER[Seite.server]));
  };
  const ueberschrift = (text) => Dom.bau("h3", { class: "myr-h" }, text);
  const absatz = (...inhalt) => Dom.bau("p", {}, ...inhalt);
  const sichern = () => {
    const platz = Dom.bau("div", {}), nurHier = { an: false };
    const text = () => Sicherung.export(nurHier.an ? { server: Seite.server } : {});
    const melde = (inhalt, art) => platz.replaceChildren(Ui.hinweis(inhalt, art));
    const speichern = () => {
      const a = Dom.bau("a", { href: URL.createObjectURL(new Blob([text()], { type: "text/plain" })), download: "myrmidon_" + tagHeute() + ".txt" });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      melde("Die Datei liegt im Download-Ordner deines Browsers.", "gut");
    };
    const kopieren = () => (navigator.clipboard ? navigator.clipboard.writeText(text()) : Promise.reject()).then(() => melde("Kopiert. Jetzt in eine Textdatei oder eine Notiz einfügen.", "gut"),
      () => melde("Der Browser erlaubt das Kopieren nicht. Bitte als Datei speichern.", "warn"));
    const pruefe = (inhalt) => {
      let v;
      try { v = Sicherung.vorschau(inhalt); } catch (err) { melde(err.message, "schlecht"); return; }
      platz.replaceChildren(Ui.nachfrage({
        inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Das steht in der Datei:")), Dom.bau("ul", {}, ...v.zeilen.map((z) => Dom.bau("li", {}, z))),
          absatz("Messungen kommen zu den vorhandenen dazu, nichts geht verloren. Einstellungen und Eingabefelder werden ersetzt.")),
        ja: "Importieren",
        beim: () => { try { melde(Sicherung.import(inhalt), "gut"); felderNeu(); } catch (err) { melde(err.message, "schlecht"); } }
      }));
    };
    const datei = Dom.bau("input", { type: "file", accept: ".txt,.json,text/plain", hidden: "" });
    datei.addEventListener("change", () => { if (datei.files[0]) datei.files[0].text().then(pruefe); datei.value = ""; });
    const einfuegen = Ui.feld({ titel: "Kopierten Export hier einfügen", art: "zeilen" });
    return [ueberschrift("Sichern und übertragen"),
      Ui.schalter("Nur " + SERVER[Seite.server] + " exportieren", false, (an) => { nurHier.an = an; }),
      Dom.bau("div", { class: "myr-leiste" }, Ui.knopf("Als Datei speichern", speichern), Ui.knopf("Kopieren", kopieren), Ui.knopf("Datei importieren …", () => datei.click()), datei),
      Ui.klappe("Export als Text einfügen", Dom.bau("div", {}, einfuegen, Ui.knopf("Prüfen", () => pruefe(einfuegen.querySelector("textarea").value)))),
      absatz("Daten aus dem alten openEBA: Der Weg steht in der ", Dom.bau("a", { href: LIESMICH, target: "_blank", rel: "noopener" }, "README"), "."),
      platz];
  };
  const umziehen = () => {
    const liste = Reihen.kolonien(), platz = Dom.bau("div", {});
    const wahl = [["", "bitte wählen"], ...liste.map((k) => [String(k.id), (k.art || "unbekannte Art") + " · " + k.id])];
    const eine = Ui.feld({ titel: "Eine Nummer", art: "wahl", wahl }), andere = Ui.feld({ titel: "Andere Nummer", art: "wahl", wahl });
    const wert = (f) => f.querySelector("select").value;
    const pruefe = () => {
      if (!wert(eine) || !wert(andere)) { platz.replaceChildren(Ui.hinweis("Bitte beide Nummern wählen.", "warn")); return; }
      const p = Kolonien.pruefe(wert(eine), wert(andere));
      if (p.fehler.length) { platz.replaceChildren(Ui.hinweis(p.fehler.join(" "), "schlecht")); return; }
      platz.replaceChildren(Ui.nachfrage({
        inhalt: Dom.bau("div", {}, absatz(p.neu + " bleibt und bekommt den Verlauf von " + p.alt + " dazu. Danach gibt es " + p.alt + " nicht mehr. Das lässt sich nicht rückgängig machen."),
          ...p.hinweise.map((h) => absatz(h))),
        ja: p.hinweise.length ? "Trotzdem zusammenführen" : "Zusammenführen", art: "ernst",
        beim: () => { Kolonien.umziehen(p.alt, p.neu); Rahmen.neu(); Meldung.hinweis("Verlauf zusammengeführt."); }
      }));
    };
    return [ueberschrift("Kolonie umziehen"),
      absatz("Nach dem Einlagern und Wiederaufstellen hat eine Kolonie eine neue, größere Nummer. Wähle beide Nummern: Die größere bleibt, der Verlauf der kleineren kommt dazu."),
      Dom.bau("div", { class: "myr-leiste" }, eine, andere, Ui.knopf("Zusammenführen …", pruefe)), platz];
  };
  const loeschen = () => {
    const platz = Dom.bau("div", {});
    const frage = (server, text) => platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, absatz(text), absatz("Das lässt sich nicht rückgängig machen, außer mit einem Export von vorher."),
        ...(Option.an("abgleich") ? [absatz("Der Abgleich ist eingeschaltet: Was im gemeinsamen Ordner liegt, kommt beim nächsten Lauf zurück.")] : [])),
      ja: "Endgültig löschen", art: "ernst", beim: () => { Sicherung.loesche(server); location.reload(); }
    }));
    const hier = SERVER[Seite.server];
    return [ueberschrift("Löschen"),
      Dom.bau("div", { class: "myr-leiste" },
        Ui.knopf("Nur " + hier + " …", () => frage(Seite.server, "Gelöscht werden alle Aufzeichnungen vom " + hier + " auf diesem Gerät. Der andere Server, Einstellungen, Sammlung, Markierungen und andere Listen bleiben."), { art: "ernst" }),
        Ui.knopf("Alles …", () => frage(null, "Gelöscht werden die Aufzeichnungen beider Server und alle Einstellungen, Listen und Notizen auf diesem Gerät."), { art: "ernst" })),
      platz];
  };
  const zeigeDaten = (ziel) => ziel.append(...sichern(), ...umziehen(), ...loeschen());
  const zeige = (ziel, { reiter, teile, frisch }) => {
    if (frisch && suche) suche.value = "";
    zeilen = new Map();
    treffer.textContent = "";
    if (suchwort()) zeigeSuche(ziel);
    else if (reiter === "start") zeigeStart(ziel);
    else {
      for (const [g, liste] of gruppen(reiterListe().find((r) => r[0] === reiter))) {
        ziel.append(Dom.bau("h3", { class: "myr-h" }, g), ...geordnet(liste).map(([f, tiefe]) => {
          const z = zeilenZu(f);
          if (tiefe) z.classList.add(tiefe > 1 ? "myr-unter2" : "myr-unter");
          return z;
        }));
      }
      if (reiter === "daten") zeigeDaten(ziel);
    }
    gleicheAn();
    const gemeint = frisch && zeilen.get(teile[1]);
    if (gemeint) {
      gemeint.zeile.classList.add("myr-ziel");
      requestAnimationFrame(() => { gemeint.zeile.scrollIntoView({ block: "center" }); gemeint.schalter.focus({ preventScroll: true }); });
    }
  };
  const start = () => {
    Dom.stil("myr-einstellungen", CSS);
    Rahmen.anmelden({ name: "einstellungen", titel: "Einstellungen", rang: 10, reiter: reiterLinks, kopf, zeige });
  };
  return { start };
})();
// oberflaeche/verlauf.js
const Verlauf = (() => {
  const TAG = 86400000, MINUTE = 60000;
  const LUECKE = 2 * TAG; // länger nichts gemessen (eingelagert, Pause): Die Linie wird unterbrochen
  const RAEUME = [["24h", "24 Stunden", TAG], ["7d", "7 Tage", 7 * TAG], ["30d", "30 Tage", 30 * TAG], ["alles", "Alles", 0]];
  const GRUEN = "#3cac56", ORANGE = "#e8963c", GELB = "#f2d14b", BLAU = "#5bc0eb", LILA = "#c77dff";
  const PALETTE = [GRUEN, ORANGE, BLAU, GELB, LILA, "#ff6b6b", "#a5d6a7", "#ffb74d", "#90a4ae", "#f06292", "#80deea", "#d4e157"];
  const CSS = `
.myr-kasten{margin:0 0 18px;min-width:0}
.myr-kasten>.myr-platz{min-height:var(--m-hoehe)}
.myr-kasten p.myr-kennzahl{margin:-4px 0 4px;font-size:12px;color:var(--m-leise)}
.myr-preisraster{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px}
.myr-seite.myr-preise{margin:14px 0;min-height:0}
.myr-seite button.myr-knopf[aria-pressed=true]{background:var(--m-akzent);color:var(--m-auf-akzent);font-weight:bold}
.myr-messungen .myr-tabelle td{white-space:nowrap}
.myr-messungen .myr-tabelle td.myr-umbruch{white-space:normal;min-width:340px}
.myr-seite button.myr-knopf.myr-weg{padding:3px 8px}
.myr-verlauf-link{display:block;margin:4px 0 0;text-align:center}
#status a.myr-kurve{color:inherit;text-decoration:none;cursor:pointer}
#status a.myr-kurve:hover,#status a.myr-kurve:focus-visible{text-decoration:underline dotted;text-underline-offset:3px}
.myr-kurvenfenster{position:absolute;z-index:9999;box-sizing:border-box;width:270px;padding:7px 9px;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-akzent);border-radius:5px;
  font:11px/1.45 Verdana,Arial,sans-serif;text-align:left;box-shadow:0 3px 14px rgba(0,0,0,.55);pointer-events:none}
.myr-kurvenfenster b{display:block;margin:0 0 3px;font-size:12px}
@media (max-width:959px){.myr-preisraster{grid-template-columns:minmax(0,1fr)}.myr-verlauf-link a{display:inline-block;padding:8px 14px}}`;
  const stil = () => { Stil.laden(); Dom.stil("myr-verlauf", CSS); };
  const spanne = (raum, ende) => {
    const dauer = (RAEUME.find((r) => r[0] === raum) || RAEUME[1])[2], bis = ende || Zeit.jetzt();
    return { seit: dauer ? bis - dauer : 0, bis };
  };
  const zeitraum = (raum, beim) => {
    stil();
    return Dom.bau("div", { class: "myr-leiste", role: "group", "aria-label": "Zeitraum" }, RAEUME.map(([id, titel]) => {
      const k = Ui.knopf(titel, () => { if (id !== raum) beim(id); });
      k.setAttribute("aria-pressed", String(id === raum));
      return k;
    }));
  };
  const wennSichtbar = (el, fn) => {
    const sicher = () => { try { fn(); } catch (err) { Meldung.fehler("Diagramm im Verlauf", err); el.textContent = "Dieses Diagramm lässt sich gerade nicht zeichnen."; } };
    if (!window.IntersectionObserver) { sicher(); return; }
    const waechter = new IntersectionObserver((liste) => { if (liste.some((x) => x.isIntersecting)) { waechter.disconnect(); sicher(); } }, { rootMargin: "250px" });
    waechter.observe(el);
  };
  const diagramm = ({ titel, daten, hoehe = 220, kennzahlen, leer, unten }) => {
    stil();
    const platz = Dom.bau("div", { class: "myr-platz", style: "--m-hoehe:" + hoehe + "px" });
    const kasten = Dom.bau("section", { class: "myr-kasten" }, Dom.bau("h3", { class: "myr-h" }, titel), platz);
    queueMicrotask(() => wennSichtbar(platz, () => {
      const o = daten(), reihen = o.reihen.map((r) => ({ ...r, punkte: r.punkte.filter((p) => p[1] != null) }));
      const da = Diagramm.linien(platz, { titel, hoehe, luecke: LUECKE, ...o, reihen });
      platz.style.minHeight = "0";
      if (!da) platz.append(Dom.bau("p", { class: "myr-leise" }, leer || "Im gewählten Zeitraum gibt es noch keine (ausreichenden) Messungen."));
      const zeile = (text) => { if (text) kasten.append(Dom.bau("p", { class: "myr-kennzahl" }, text)); };
      if (da && kennzahlen) {
        const p = reihen[0].punkte, text = (w) => (o.text || Format.ganz)(w);
        let von = Infinity, bis = -Infinity;
        for (const [, w] of p) { von = Math.min(von, w); bis = Math.max(bis, w); }
        if (p.length) zeile("Min " + text(von) + " · Max " + text(bis) + " · Zuletzt " + text(p[p.length - 1][1]) + " (" + Format.ganz(p.length) + " Messungen)");
      }
      if (unten) zeile(unten(o));
    }));
    return kasten;
  };
  const takt = () => Zeit.tick().minuten;
  const inTicks = ({ seit, bis }) => ({ ab: Math.ceil(seit / MINUTE), bis: Math.floor(bis / MINUTE) });
  const punkteVon = (zeilen, feld) => zeilen.map((z) => [z.tick * MINUTE, z.werte[feld]]);
  const eins = (w) => (Math.abs(w) >= 1000 ? Format.ganz(Math.round(w)) : Format.dez(w, 1));
  const prozent = (w) => Format.prozent(w, 1);
  const mit = (text, einheit) => (w) => text(w) + " " + einheit;
  const jeTick = (zeilen) => {
    const da = zeilen.filter((z) => z.werte.punkte !== null), t = takt();
    return da.slice(1).map((z, i) => { const n = Math.max(1, Math.round((z.tick - da[i].tick) / t)); return [z.tick * MINUTE, (z.werte.punkte - da[i].werte.punkte) / n, n]; });
  };
  const VIELE = 500;
  const jeTagEine = (zeilen) => (zeilen.length <= VIELE ? zeilen : zeilen.filter((z, i) => !i || Math.floor(z.tick / 1440) !== Math.floor(zeilen[i - 1].tick / 1440)));
  const zuwachs = (zeilen) => ({ ...zuwachsReihe(jeTick(jeTagEine(zeilen.filter((z) => z.werte.punkte !== null)))), ...(zeilen.length > VIELE ? { marke: () => false } : {}) });
  const zuwachsReihe = (punkte) => ({ name: "", punkte, farbe: ORANGE, marke: (p) => p[2] > 1, text: (w, p) => (w > 0 ? "+" : "") + eins(w) + (p && p[2] > 1 ? " (Ø über " + Format.ganz(p[2]) + " Ticks)" : "") });
  const ausStand = (abschnitte, wertVon) => abschnitte.flatMap(({ tick, bis, werte }) => {
    const w = wertVon(werte);
    return bis > tick ? [[tick * MINUTE, w], [bis * MINUTE, w]] : [[tick * MINUTE, w]];
  });
  const hat = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  let raum = "7d";
  const offen = new Set(); // aufgeklappte Bereiche
  const waehle = (r) => { raum = r; Rahmen.neu(); };
  const klappe = (id, titel, fuelle) => {
    const ziel = Dom.bau("div", {});
    const neu = () => { ziel.replaceChildren(); fuelle(ziel, neu); };
    let gefuellt = false;
    const beim = (auf) => { if (auf) offen.add(id); else offen.delete(id); if (auf && !gefuellt) { gefuellt = true; neu(); } };
    const k = Ui.klappe(titel, ziel, { offen: offen.has(id), beim });
    if (offen.has(id)) beim(true);
    return k;
  };
  const weg = (beschriftung, fn) => {
    const k = Ui.knopf("✕", fn, { art: "ernst" });
    k.classList.add("myr-weg");
    k.setAttribute("aria-label", beschriftung);
    k.title = beschriftung;
    return k;
  };
  const ENDGUELTIG = "Das lässt sich nicht rückgängig machen. Mit eingeschaltetem Abgleich gilt es auch auf deinen anderen Geräten.";
  const absatz = (...t) => Dom.bau("p", {}, ...t);
  const optionLink = (schluessel, text) => Dom.bau("a", { href: Rahmen.adresse("einstellungen", "daten", schluessel) }, text);
  const LAGER = [["futter", "Futter"], ["zubehoer", "Zubehör"], ["nester", "Nester und Formicarien"], ["moebel", "Möbel"], ["ameisen", "Ameisen"]];
  const listeText = (werte, text) => Object.keys(werte).sort((a, b) => a.localeCompare(b, "de")).map((n) => n + ": " + text(werte[n])).join(", ") || "leer";
  const menge = (n) => (n === null ? "?" : Format.dez(n, 2).replace(/,00$/, ""));
  const kontoText = ({ geld, punkte, tickdauer }) => [geld !== null && Format.euro(geld), punkte !== null && Format.ganz(punkte) + " Punkte", tickdauer !== null && "Tick " + eins(tickdauer / 1000) + " s"].filter(Boolean).join(" · ");
  const MESSREIHEN = [
    { id: "konto", titel: "Geld, Punkte, Ticklänge", reihe: "konto", text: kontoText },
    { id: "ameisen", titel: "Ameisensuchen", reihe: "funde", suche: "ameisen", text: (w) => w.text },
    { id: "futter", titel: "Futtersuchen", reihe: "funde", suche: "futter", text: (w) => w.text },
    ...LAGER.map(([a, titel]) => ({ id: "lager." + a, titel: "Lager: " + titel, reihe: "lager." + a, stand: true,
      text: (w) => listeText(w, a === "ameisen" ? (x) => menge(x.koeniginnen) + " Kön. / " + menge(x.arbeiterinnen) + " Arb." : menge) })),
    { id: "preise", titel: "Ankaufspreise", reihe: "preise", text: (w) => listeText(w, Format.euro) }
  ];
  let messreihe = "konto", messzeilen = 30, alleReihen = true;
  const neueste = (m, n) => {
    if (m.suche) return Reihen.lies("funde").filter((z) => z.werte.suche === m.suche).slice(-n).reverse().map((z) => ({ ms: z.zeit, werte: z.werte }));
    const aus = [];
    for (const z of Reihen.letzte(m.reihe, null, n)) {
      for (let t = m.stand ? z.bis : z.tick; t >= z.tick && aus.length < n; t -= takt()) aus.push({ ms: t * MINUTE, tick: t, werte: z.werte });
    }
    return aus;
  };
  const reihenUm = (tick) => ["konto", "preise", ...LAGER.map((l) => "lager." + l[0]), "zucht", "kolonie", "detail"]
    .flatMap((reihe) => Reihen.lies(reihe, { ab: tick, bis: tick }).map(({ id }) => ({ reihe, id })));
  const loescheZeile = (m, z) => {
    Reihen.loesche(m.suche ? [{ reihe: "funde", zeit: z.ms, werte: z.werte }]
      : (alleReihen ? reihenUm(z.tick) : [{ reihe: m.reihe, id: null }]).map((x) => ({ ...x, tick: z.tick })));
  };
  const messungen = (ziel, neu) => {
    const m = MESSREIHEN.find((x) => x.id === messreihe), zeilen = neueste(m, messzeilen + 1), mehr = zeilen.length > messzeilen;
    const platz = Dom.bau("div", {});
    const frage = (z) => {
      const reihen = !m.suche && alleReihen ? reihenUm(z.tick) : [], n = new Set(reihen.filter((r) => r.reihe === "kolonie").map((r) => r.id)).size;
      platz.replaceChildren(Ui.nachfrage({
        inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Diese Zeile löschen?")), absatz(m.titel + ", " + Zeit.text(z.ms) + ": " + m.text(z.werte)),
          reihen.length > 1 ? absatz("Gelöscht wird alles, was in diesem Tick gemessen wurde: " + Format.ganz(reihen.length) + " Einträge" + (n ? ", darunter " + Format.ganz(n) + (n === 1 ? " Kolonie" : " Kolonien") : "") + ".") : null, absatz(ENDGUELTIG)),
        ja: "Löschen", art: "ernst", beim() { loescheZeile(m, z); Rahmen.neu(); }
      }));
    };
    ziel.append(Dom.bau("div", { class: "myr-messungen" },
      Ui.feld({ titel: "Reihe", art: "wahl", wert: messreihe, wahl: MESSREIHEN.map((x) => [x.id, x.titel]), beim(w) { messreihe = w; messzeilen = 30; neu(); } }),
      m.suche ? null : Ui.schalter("Beim Löschen alle Reihen dieses Zeitpunkts löschen", alleReihen, (an) => { alleReihen = an; }, { kurz: "Geld, Punkte, Ticklänge, Lager, Preise, Zucht und Kolonien. Ein falscher Aufruf betrifft meist alle." }),
      platz,
      zeilen.length ? Ui.tabelle({ spalten: ["Zeitpunkt", m.suche ? "Ergebnis" : "Wert", ""],
        zeilen: zeilen.slice(0, messzeilen).map((z) => [Zeit.text(z.ms), { zeige: m.text(z.werte), klasse: "myr-umbruch" }, weg("Zeile von " + Zeit.text(z.ms) + " löschen", () => frage(z))]) }) : absatz("Keine Messungen."),
      mehr ? Ui.knopf("Weitere anzeigen", () => { messzeilen += 100; neu(); }) : null));
  };
  const ueberblick = (ziel) => {
    const { seit, bis } = spanne(raum);
    let konto = null;
    const zeilen = () => konto || (konto = Reihen.lies("konto", inTicks({ seit, bis })));
    const ohne = Option.an("rec_konto") ? null : "Im gewählten Zeitraum gibt es keine Messungen. Zum Mitschreiben „Geld, Punkte, Ticklänge“ einschalten.";
    ziel.append(zeitraum(raum, waehle),
      Option.an("rec_konto") ? "" : absatz("Neue Werte kommen nur dazu, wenn ", optionLink("rec_konto", "Geld, Punkte, Ticklänge"), " aufgezeichnet wird, hier oder auf einem abgeglichenen Gerät."),
      diagramm({ titel: "Geld", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(zeilen(), "geld") }], text: Format.euro }) }),
      diagramm({ titel: "Punkte", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(zeilen(), "punkte"), farbe: BLAU }] }) }),
      diagramm({ titel: "Punkte je Tick", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [zuwachs(zeilen())], text: eins, null0: true }) }),
      diagramm({ titel: "Ticklänge", kennzahlen: true, leer: ohne, daten: () => ({ reihen: [{ name: "", punkte: zeilen().map((z) => [z.tick * MINUTE, z.werte.tickdauer === null ? null : z.werte.tickdauer / 1000]), farbe: LILA }], text: mit(eins, "s") }) }),
      klappe("messungen", "Einzelne Messungen ansehen und löschen", messungen));
  };
  const nameVon = (k) => k.art || "unbekannte Art";
  const vergissKnopf = (k, platz, danach) => Ui.knopf("Vergessen", () => {
    platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Diese ehemalige Kolonie vergessen?")), absatz(nameVon(k) + ", Nummer " + k.id + ", gemessen von " + Zeit.text(k.von * MINUTE) + " bis " + Zeit.text(k.bis * MINUTE) + "."),
        absatz("Verlauf, Futterdaten und Markierung werden gelöscht. " + ENDGUELTIG)),
      ja: "Vergessen", art: "ernst", beim() { Kolonien.vergiss(k.id); danach(); }
    }));
  }, { art: "ernst" });
  const kolonienListe = (ziel) => {
    const alle = Reihen.kolonien();
    if (!alle.length) {
      ziel.append(absatz("Noch keine Kolonie aufgezeichnet. Dafür muss ", optionLink("rec_kolonien", "Kolonien"), " eingeschaltet sein; danach einmal die Formicarien-Übersicht öffnen."));
      return;
    }
    const zeile = (k, ...mehr) => {
      const z = Reihen.lies("kolonie", { id: k.id, ab: k.bis, bis: k.bis })[0], w = z ? z.werte : { arbeiterinnen: null, punkte: null };
      return [{ wert: nameVon(k), zeige: Dom.bau("a", { href: Rahmen.adresse("verlauf", "kolonie", k.id) }, nameVon(k)) }, Number(k.id),
        ...["arbeiterinnen", "punkte"].map((f) => ({ wert: w[f], zeige: Format.ganz(w[f]) })), { wert: k.bis, zeige: Zeit.kurz(k.bis * MINUTE) }, ...mehr];
    };
    const spalten = ["Kolonie", { titel: "Nummer", zahl: true }, { titel: "Arbeiterinnen", zahl: true }, { titel: "Punkte", zahl: true }, "Zuletzt gemessen"];
    const nachName = (a, b) => nameVon(a).localeCompare(nameVon(b), "de") || a.id - b.id;
    const aktive = alle.filter((k) => k.aktiv).sort(nachName), ehemalige = alle.filter((k) => !k.aktiv).sort((a, b) => b.bis - a.bis);
    ziel.append(Dom.bau("h3", { class: "myr-h" }, "Kolonien (" + aktive.length + ")"),
      aktive.length ? Ui.tabelle({ spalten, sortierbar: true, zeilen: aktive.map((k) => zeile(k)) }) : absatz("Zurzeit ist keine Kolonie aufgestellt."));
    if (ehemalige.length) {
      ziel.append(klappe("ehemalige", "Ehemalige Kolonien (" + ehemalige.length + ")", (z) => {
        const platz = Dom.bau("div", {});
        z.append(absatz("Eingelagert, verkauft oder ausgewildert. Wer eine Kolonie wieder aufstellt, bekommt vom Spiel eine neue Nummer; beide Verläufe lassen sich in den ",
          Dom.bau("a", { href: Rahmen.adresse("einstellungen") }, "Einstellungen"), " zusammenführen."), platz,
          Ui.tabelle({ spalten: [...spalten, ""], sortierbar: true, zeilen: ehemalige.map((k) => zeile(k, { wert: null, zeige: vergissKnopf(k, platz, () => Rahmen.neu()) })) }));
      }));
    }
  };
  const futterText = (f) => (f === null ? "" : f.length ? f.map((p) => p.name + " " + (p.gramm === null ? "?" : Format.dez(p.gramm, 2)) + "g " + (p.zustand === null ? "?" : prozent(p.zustand)) + "%").join(" | ") : "leer");
  const schutzText = (d) => (d.schutzArt === "keiner" ? "keiner" : [d.schutzArt, d.schutz === null ? null : String(d.schutz).replace(".", ",")].filter(Boolean).join(" "));
  const komma = (w) => (w === null || w === undefined ? "" : String(w).replace(".", ","));
  const LEER = { futter: null, schutzArt: null, schutz: null, belegungNest: null, belegungFormi: null };
  const SPALTEN = [
    ["Kön.", (w) => komma(w.koeniginnen), true], ["Arb.", (w) => komma(w.arbeiterinnen), true], ["Eier", (w) => komma(w.eier), true], ["Larven", (w) => komma(w.larven), true],
    ["Puppen", (w) => komma(w.puppen), true], ["Punkte", (w) => komma(w.punkte), true], ["Nest", (w) => w.nest || ""], ["Formicarium", (w) => w.formi || ""],
    ["Zucker (%)", (w) => komma(w.hungerZucker), true, "hungerZucker"], ["Körnervorrat (%)", (w) => komma(w.koerner), true, "koerner"],
    ["Protein (%)", (w) => komma(w.hungerProtein), true, "hungerProtein"], ["Pilz (%)", (w) => komma(w.pilz), true, "pilz"],
    ["Futter", (w, d) => futterText(d.futter)], ["Ausbruchschutz", (w, d) => schutzText(d)], ["Formi-Bel. (%)", (w, d) => komma(d.belegungFormi), true], ["Nest-Bel. (%)", (w, d) => komma(d.belegungNest), true]
  ];
  const spaltenFuer = (zeilen) => SPALTEN.filter((s) => !s[3] || zeilen.some((z) => z.werte[s[3]] != null));
  const ladeCsv = (k) => {
    const zeilen = Reihen.lies("kolonie", { id: k.id }), detail = new Map(Reihen.lies("detail", { id: k.id }).map((d) => [d.tick, d.werte])), spalten = spaltenFuer(zeilen);
    const zelle = (v) => (/[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
    const text = [["Zeit (h)", "Uhrzeit", ...spalten.map((s) => s[0])],
      ...zeilen.map((z) => [komma(Math.round((z.tick - zeilen[0].tick) / 0.6) / 100), Zeit.text(z.tick * MINUTE), ...spalten.map((s) => s[1](z.werte, detail.get(z.tick) || LEER))])]
      .map((z) => z.map(zelle).join(";")).join("\r\n");
    const b = Zeit.berlin(Zeit.jetzt()), zwei = (n) => String(n).padStart(2, "0");
    const adresse = URL.createObjectURL(new Blob(["\uFEFF" + text + "\r\n"], { type: "text/csv;charset=utf-8" }));
    const a = Dom.bau("a", { href: adresse, download: "Myrmidon_" + nameVon(k).replace(/[^\wäöüÄÖÜß-]+/g, "_") + "_" + k.id + "_" + b.j + "-" + zwei(b.m) + "-" + zwei(b.t) + ".csv" });
    document.body.append(a);
    a.click();
    setTimeout(() => { Dom.weg(a); URL.revokeObjectURL(adresse); }, 1000);
  };
  let koloniezeilen = 60;
  const kolonieTabelle = (k) => (ziel, neu) => {
    const alle = Reihen.letzte("kolonie", k.id, koloniezeilen + 1), zeilen = alle.slice(0, koloniezeilen), platz = Dom.bau("div", {});
    if (!zeilen.length) { ziel.append(absatz("Keine Messungen.")); return; }
    const detail = new Map(Reihen.lies("detail", { id: k.id, ab: zeilen[zeilen.length - 1].tick, bis: zeilen[0].tick }).map((d) => [d.tick, d.werte])), spalten = spaltenFuer(zeilen);
    const frage = (z) => platz.replaceChildren(Ui.nachfrage({
      inhalt: Dom.bau("div", {}, absatz(Dom.bau("b", {}, "Diese Zeile löschen?")), absatz(nameVon(k) + ", " + Zeit.text(z.tick * MINUTE) + ": " + Format.ganz(z.werte.arbeiterinnen) + " Arbeiterinnen, " + Format.ganz(z.werte.punkte) + " Punkte"),
        absatz("Futter, Ausbruchschutz und Belegung dieses Zeitpunkts verschwinden mit. " + ENDGUELTIG)),
      ja: "Löschen", art: "ernst", beim() { Reihen.loesche(["kolonie", "detail"].map((reihe) => ({ reihe, tick: z.tick, id: k.id }))); Rahmen.neu(); }
    }));
    ziel.append(platz, Dom.bau("div", { class: "myr-messungen" }, Ui.tabelle({
      spalten: ["Zeitpunkt", "", ...spalten.map((s) => ({ titel: s[0], zahl: s[2] }))],
      zeilen: zeilen.map((z) => [Zeit.text(z.tick * MINUTE), weg("Zeile von " + Zeit.text(z.tick * MINUTE) + " löschen", () => frage(z)),
        ...spalten.map((s) => { const t = s[1](z.werte, detail.get(z.tick) || LEER) || "–"; return s[0] === "Futter" && t.length > 30 ? { zeige: t, klasse: "myr-umbruch" } : t; })])
    })), alle.length > koloniezeilen ? Ui.knopf("Weitere anzeigen", () => { koloniezeilen += 200; neu(); }) : "");
  };
  const fuetterungen = (k) => (ziel) => {
    const alle = Reihen.lies("fuetterung").filter((z) => String(z.werte.kolonie) === k.id), zeilen = alle.slice(-30).reverse();
    if (!zeilen.length) { ziel.append(absatz("Keine Fütterung aufgezeichnet.")); return; }
    ziel.append(absatz("Neueste zuerst, " + zeilen.length + " von " + Format.ganz(alle.length) + "."),
      Ui.tabelle({ spalten: ["Zeit", "Futter", { titel: "Gramm", zahl: true }, { titel: "Posten", zahl: true }], zeilen: zeilen.map(({ zeit, werte }) => [Zeit.text(zeit), werte.sorte || "–", menge(werte.gramm), werte.posten === null ? "–" : String(werte.posten)]) }));
  };
  const zuwachsText = (k, zeilen, punkte) => {
    const aus = [], letzte = zeilen.filter((z) => z.werte.punkte !== null).pop(), mitKoenigin = zeilen.filter((z) => z.werte.koeniginnen !== null).pop();
    const max = letzte && k.art ? Arten.max(k.art, mitKoenigin ? mitKoenigin.werte.koeniginnen : 1, Seite.server === "s") : null;
    if (max && max.punkte !== null) {
      const rest = max.punkte - letzte.werte.punkte;
      aus.push(rest > 0 ? "Bis zum Maximum von " + Format.ganz(max.punkte) + " Punkten fehlen " + Format.ganz(Math.ceil(rest)) + "." : "Das Maximum von " + Format.ganz(max.punkte) + " Punkten ist erreicht.");
    }
    let still = 0, i = punkte.length - 1;
    for (; i >= 0 && punkte[i][1] <= 0; i--) still += punkte[i][2];
    if (still >= 2) {
      const stunden = still * takt() / 60;
      aus.push((i < 0 ? "Im ganzen Zeitraum" : "Seit " + Format.dez(stunden, stunden < 10 && stunden % 1 ? 1 : 0) + " h") + " ohne Zuwachs (" + Format.ganz(still) + " Ticks).");
    }
    return aus.join(" ");
  };
  const kolonie = (ziel, id) => {
    const alle = Reihen.kolonien(), k = alle.find((x) => x.id === id);
    if (!k) {
      ziel.append(Ui.hinweis("Zur Kolonie " + id + " gibt es keinen Verlauf.", "warn"));
      kolonienListe(ziel);
      return;
    }
    const wahl = [...alle].sort((a, b) => b.aktiv - a.aktiv || nameVon(a).localeCompare(nameVon(b), "de") || a.id - b.id);
    const zeitspanne = spanne(raum, k.aktiv ? null : k.bis * MINUTE), ticks = inTicks(zeitspanne);
    let zeilen = null, details = null;
    const lies = () => zeilen || (zeilen = Reihen.lies("kolonie", { id, ...ticks }));
    const liesDetail = () => details || (details = Reihen.lies("detail", { id, ...ticks }));
    const letzte = Reihen.lies("kolonie", { id, ab: k.bis, bis: k.bis })[0], w = letzte ? letzte.werte : {}, platz = Dom.bau("div", {});
    const brut = (z) => (z.werte.eier === null || z.werte.larven === null || z.werte.puppen === null ? null : z.werte.eier + z.werte.larven + z.werte.puppen);
    const koerner = w.koerner != null, pilz = w.pilz != null;
    const hunger = [!koerner && { name: "Zucker", feld: "hungerZucker", farbe: GRUEN }, !pilz && { name: "Protein", feld: "hungerProtein", farbe: ORANGE }].filter(Boolean);
    const vorrat = (titel, feld, farbe) => diagramm({ titel: titel + " (100 % ist gut)", hoehe: 180, kennzahlen: true, daten: () => ({ reihen: [{ name: "", farbe, punkte: punkteVon(lies(), feld) }], text: mit(prozent, "%"), von: 0, bisWert: 100 }) });
    ziel.append(
      Ui.feld({ titel: "Kolonie", art: "wahl", wert: id, wahl: wahl.map((x) => [x.id, nameVon(x) + " (" + x.id + ")" + (x.aktiv ? "" : ", ehemalig")]), beim(neu) { location.href = Rahmen.adresse("verlauf", "kolonie", neu); } }),
      Dom.bau("h3", { class: "myr-h" }, nameVon(k) + " (Nummer " + id + ")"),
      absatz(Format.ganz(w.arbeiterinnen) + " Arbeiterinnen · " + Format.ganz(w.punkte) + " Punkte · zuletzt gemessen " + Zeit.kurz(k.bis * MINUTE)),
      k.aktiv ? "" : absatz(Ui.marke("warn", "ehemalig"), " Der Zeitraum endet mit der letzten Messung."),
      zeitraum(raum, waehle), platz,
      diagramm({ titel: "Arbeiterinnen", kennzahlen: true, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(lies(), "arbeiterinnen") }] }) }),
      diagramm({ titel: "Punkte", kennzahlen: true, daten: () => ({ reihen: [{ name: "", punkte: punkteVon(lies(), "punkte"), farbe: BLAU }] }) }),
      diagramm({ titel: "Punktezuwachs je Tick", kennzahlen: true, daten() { const reihe = zuwachs(lies()); return { reihen: [reihe], text: eins, null0: true, ...nullDabei(reihe.punkte) }; }, unten: () => zuwachsText(k, lies(), jeTick(lies())) }),
      diagramm({ titel: "Brut", daten: () => ({ reihen: [["Eier", "eier", GELB], ["Larven", "larven", BLAU], ["Puppen", "puppen", LILA]].map(([name, feld, farbe]) => ({ name, farbe, punkte: punkteVon(lies(), feld) }))
        .concat({ name: "Gesamt", farbe: GRUEN, punkte: lies().map((z) => [z.tick * MINUTE, brut(z)]) }) }) }),
      hunger.length ? diagramm({ titel: hunger.length > 1 ? "Hunger" : "Hunger auf " + hunger[0].name, hoehe: 180, daten: () => ({ reihen: hunger.map(({ name, feld, farbe }) => ({ name, farbe, punkte: punkteVon(lies(), feld) })), text: mit(prozent, "%") }) }) : "",
      koerner ? vorrat("Körnervorrat", "koerner", GELB) : "",
      pilz ? vorrat("Pilz", "pilz", LILA) : "",
      diagramm({ titel: "Ausbruchschutz", hoehe: 180, kennzahlen: true, leer: "Im gewählten Zeitraum noch keine Werte. Sie kommen aus der Aufzeichnung „Futter, Ausbruchschutz, Belegung“.",
        daten: () => ({ text: mit(prozent, "%"), von: 0, bisWert: 100, reihen: [{ name: "", farbe: BLAU, punkte: liesDetail().map((z) => [z.tick * MINUTE, z.werte.schutz, z.werte.schutzArt]),
          text: (wert, p) => prozent(wert) + " %" + (p && p[2] ? " " + p[2] : "") }] }) }),
      klappe("tabelle", "Einzelne Messungen ansehen und löschen", kolonieTabelle(k)),
      klappe("fuetterungen", "Fütterungen", fuetterungen(k)),
      Dom.bau("div", { class: "myr-leiste" }, Ui.knopf("Als Tabelle speichern (CSV)", () => { try { ladeCsv(k); } catch (err) { Meldung.fehler("Verlauf als CSV", err); } }),
        k.aktiv ? null : vergissKnopf(k, platz, () => { location.href = Rahmen.adresse("verlauf", "kolonie"); })));
  };
  const nullDabei = (punkte) => { let von = 0, bis = 0; for (const [, w] of punkte) { von = Math.min(von, w); bis = Math.max(bis, w); } return von < bis ? { von, bisWert: bis } : {}; };
  const artNachName = (n) => (/(körner|samen)$/i.test(n) ? "Körner" : /blätter$/i.test(n) ? "Blätter" : "Protein");
  const GRUPPEN = [["Zuckerhaltig", "Zucker", GELB], ["Protein", "Protein", ORANGE], ["Körner", "Körner", LILA], ["Blätter", "Blätter", GRUEN]];
  const gewicht = (hoechstens) => (hoechstens >= 5000 ? { text: (g) => Format.dez(g / 1000, g >= 100000 ? 0 : 1) + " kg" } : { text: mit(Format.ganz, "g") });
  const hoechster = (reihen) => { let m = 0; for (const r of reihen) for (const p of r.punkte) m = Math.max(m, p[1] || 0); return m; };
  const lager = (ziel) => {
    const ticks = inTicks(spanne(raum));
    let futter = null, zubehoer = null, gruppen = null;
    const liesFutter = () => futter || (futter = Reihen.lies("lager.futter", ticks)), liesZubehoer = () => zubehoer || (zubehoer = Reihen.lies("lager.zubehoer", ticks));
    const namen = (abschnitte) => [...new Set(abschnitte.flatMap((z) => Object.keys(z.werte)))];
    const gruppeVon = (name) => {
      if (!gruppen) { const arten = new Set(GRUPPEN.map((g) => g[0])); gruppen = new Map(namen(liesFutter()).map((n) => { const f = Futter.finde(n); return [n, f && arten.has(f.art) ? f.art : artNachName(n)]; })); }
      return gruppen.get(name);
    };
    const jeName = (abschnitte, liste) => liste.map((name) => ({ name, punkte: ausStand(abschnitte, (w) => (hat(w, name) ? w[name] : 0)) }))
      .map((r) => ({ ...r, max: hoechster([r]) })).filter((r) => r.max > 0).sort((a, b) => b.max - a.max).map((r, i) => ({ ...r, farbe: PALETTE[i % PALETTE.length] }));
    const summe = (w, gruppe) => { let s = 0; for (const n of Object.keys(w)) if (gruppeVon(n) === gruppe) { if (w[n] === null) return null; s += w[n]; } return s; };
    const leer = "Im gewählten Zeitraum kein Bestand.";
    if (!Reihen.letzte("lager.futter", null, 1).length && !Reihen.letzte("lager.zubehoer", null, 1).length) {
      ziel.append(absatz("Noch kein Lagerbestand aufgezeichnet. Dafür muss ", optionLink("rec_lager", "Lagerbestand"), " eingeschaltet sein."));
      return;
    }
    ziel.append(zeitraum(raum, waehle),
      diagramm({ titel: "Futtervorrat nach Art", leer, daten() {
        const reihen = GRUPPEN.map(([art, name, farbe]) => ({ name, farbe, punkte: ausStand(liesFutter(), (w) => summe(w, art)) }));
        return { reihen, von: 0, ...gewicht(hoechster(reihen)) };
      }, unten() {
        const z = liesFutter()[liesFutter().length - 1];
        return z ? "Zuletzt: " + GRUPPEN.map(([art, name]) => { const g = summe(z.werte, art); return name + " " + (g === null ? "–" : Format.dez(g / 1000, 1) + " kg"); }).join(" · ") : null;
      } }),
      ...GRUPPEN.map(([art, name]) => diagramm({ titel: name + " nach Sorte", leer, daten() {
        const reihen = jeName(liesFutter(), namen(liesFutter()).filter((n) => gruppeVon(n) === art));
        return { reihen, von: 0, ...gewicht(hoechster(reihen)) };
      } })),
      diagramm({ titel: "Zubehör (Stück)", leer, daten: () => ({ reihen: jeName(liesZubehoer(), namen(liesZubehoer())), von: 0 }) }));
  };
  let fenster = null;
  const zu = () => { if (fenster) { Dom.weg(fenster); fenster = null; } };
  const kleineKurve = (link, feld, titel, text) => {
    zu();
    const liesSeit = (ab) => punkteVon(Reihen.lies("konto", ab ? { ab: Math.ceil(ab / MINUTE) } : {}), feld).filter((p) => p[1] !== null);
    let punkte = liesSeit(Zeit.jetzt() - 7 * TAG);
    if (punkte.length < 2) punkte = liesSeit(0);
    const bild = Dom.bau("div", {});
    fenster = Dom.bau("div", { class: "myr-kurvenfenster" }, Dom.bau("b", {}, titel), bild);
    document.body.append(fenster);
    if (Diagramm.linien(bild, { reihen: [{ name: "", punkte }], klein: true, hoehe: 80, text, titel, luecke: LUECKE })) {
      const werte = punkte.map((p) => p[1]);
      let von = Infinity, bis = -Infinity;
      for (const w of werte) { von = Math.min(von, w); bis = Math.max(bis, w); }
      fenster.append(Dom.bau("div", {}, "Min " + text(von) + " · Max " + text(bis)), Dom.bau("div", {}, "Zuletzt " + text(werte[werte.length - 1])),
        Dom.bau("div", { class: "myr-leise" }, Zeit.text(punkte[0][0]) + " bis " + Zeit.text(punkte[punkte.length - 1][0])), Dom.bau("div", { class: "myr-leise" }, "Klick: Verlauf"));
    } else bild.append("Noch zu wenige Messungen. Einschalten unter Daten: „Geld, Punkte, Ticklänge“.");
    const r = link.getBoundingClientRect(), b = fenster.getBoundingClientRect();
    fenster.style.left = Math.max(4, Math.min(r.left, document.documentElement.clientWidth - b.width - 4)) + window.scrollX + "px";
    fenster.style.top = r.bottom + 4 + window.scrollY + "px";
  };
  const kopf = () => {
    const status = document.getElementById("status");
    if (!status || !Seite.angemeldet || Dom.eins(".myr-kurve", status)) return;
    const texte = document.createTreeWalker(status, NodeFilter.SHOW_TEXT), da = [];
    while (texte.nextNode()) da.push(texte.currentNode);
    for (const [muster, feld, titel, text] of [[/^\s*Geld:/, "geld", "Geld", Format.euro], [/^\s*Punkte:/, "punkte", "Punkte", Format.ganz]]) {
      const n = da.find((x) => muster.test(x.nodeValue) && !x.parentElement.closest("#message,#error,#headercountdown,script,a"));
      if (!n) { Meldung.fehler("Kurven bei Geld und Punkten", new Error(titel + " im Seitenkopf nicht gefunden")); continue; }
      const link = Dom.bau("a", { class: "myr-kurve", "data-myr-huelle": true, href: Rahmen.adresse("verlauf") });
      n.replaceWith(link);
      link.append(n);
      const zeige = () => { try { kleineKurve(link, feld, titel, text); } catch (err) { zu(); Meldung.fehler("Kurven bei Geld und Punkten", err); } };
      link.addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") zeige(); });
      link.addEventListener("pointerleave", zu);
      link.addEventListener("focus", () => { if (link.matches(":focus-visible")) zeige(); });
      link.addEventListener("blur", zu);
      link.addEventListener("click", zu);
    }
  };
  const links = () => {
    const einzeln = Seite.art === "kolonie" ? LeseKolonie(document) : null;
    for (const k of einzeln ? [einzeln] : Seite.art === "uebersicht" ? LeseUebersicht(document) || [] : []) {
      if (!k.id || !k.el || Dom.eins(".myr-verlauf-link", k.el)) continue;
      const anschauen = Dom.mitText("a", /^Formicarium anschauen$/, k.el)[0], tabelle = k.zellen.punkte && k.zellen.punkte.closest("table"), anker = anschauen || tabelle;
      if (!anker) { Meldung.fehler("Link zum Verlauf einer Kolonie", new Error("kein Platz gefunden")); continue; }
      anker.after(Dom.bau("div", { class: "myr-verlauf-link" }, Dom.bau("a", { href: Rahmen.adresse("verlauf", "kolonie", k.id) }, "Verlauf")));
    }
  };
  Register.funktion({
    schluessel: "verlauf",
    titel: "Verlauf mit Diagrammen", kurz: "Kurven bei Geld und Punkten, Seite „Verlauf“",
    mehr: "Eigene Seite mit Diagrammen aus den aufgezeichneten Werten: Geld, Punkte und Ticklänge, jede Kolonie mit Arbeiterinnen, Punkten, Brut, Hunger und Ausbruchschutz, dazu der Futtervorrat. Einzelne falsche Messungen lassen sich dort löschen und ehemalige Kolonien vergessen. "
      + "Bei jeder Kolonie steht ein Link „Verlauf“. Fährst du oben auf der Seite mit der Maus über Geld oder Punkte, erscheint eine kleine Kurve der letzten sieben Tage; ein Klick öffnet den Verlauf.",
    reiter: "daten", gruppe: "Ansehen", hinweis: ["rec_kolonien", "rec_konto"], seiten: "*", rang: 60, alt: "eba_enable_history_charts",
    start() {
      stil();
      Rahmen.anmelden({
        name: "verlauf", titel: "Verlauf", rang: 20,
        reiter: [["ueberblick", "Überblick"], ["kolonie", "Kolonien"], ["lager", "Lager"]],
        zeige(ziel, { reiter, teile, frisch }) {
          if (frisch) { messzeilen = 30; koloniezeilen = 60; }
          if (reiter === "lager") lager(ziel);
          else if (reiter !== "kolonie") ueberblick(ziel);
          else if (teile[1]) kolonie(ziel, teile[1]);
          else kolonienListe(ziel);
        }
      });
      kopf();
      links();
    },
    erneut() { kopf(); links(); }
  });
  return { zeitraum, spanne, diagramm };
})();
// bereiche/aktionen.js
try {
(() => {
  const stil = () => {
    Stil.laden();
    Dom.stil("myr-aktionen", `
.myr-arten{font-size:.85em;margin:0 0 .6em}
.myr-arten>div{margin-left:1.2em}
.myr-gesucht{font-weight:bold;background:#1f3d1f;color:#ffe680;padding:0 3px;border-radius:3px}
.myr-altefunde{margin:8px 0;text-align:left}
.myr-altefunde>p{margin:6px 0}
.myr-altefunde .myr-leiste{justify-content:center}
#main .myr-altefunde button{appearance:none;width:auto;min-height:0;margin:0;padding:4px 0;border:0;background:none;box-shadow:none;color:var(--m-link);font:inherit;text-decoration:underline;cursor:pointer}
#main .myr-altefunde button:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
.myr-artenwahl{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,14em),1fr));gap:2px 10px}
.myr-artenwahl label{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
@media (max-width:959px){#main .myr-altefunde button{min-height:40px;padding:8px 4px}.myr-artenwahl label{min-height:40px}}
`);
  };
  const VERSTECKT = "versteckte Art. Diese Art wird im Lexikon erst angezeigt, nachdem man sie gefunden hat.";
  const stern = () => Ui.tip(Dom.bau("span", {}, "*"), VERSTECKT);
  const SUCHEN = { reiter: "aktionen", gruppe: "Ameisen und Futter suchen" }, JOBS = { reiter: "aktionen", gruppe: "Jobs und Forschung" }, ENDE = { reiter: "aktionen", gruppe: "Wenn die Aktion fertig ist" };
  const textIn = (form, muster) => [...form.childNodes].filter((n) => n.nodeType === 3 && muster.test(n.nodeValue)).pop() || null;
  Register.funktion({
    schluessel: "suche_arten", ...SUCHEN,
    titel: "Findbare Arten je Suchort", kurz: "Community-Daten",
    mehr: "Zeigt unter „Ameisen suchen“ bei jedem Suchort zwischen Beschreibung und Dauer, welche Arten man dort finden kann, getrennt nach Arten, die es auch im Shop gibt, und den übrigen. "
      + "Die Zuordnung stammt aus der Community-Spielhilfe, ist nicht vom Spielbetreiber und kann unvollständig sein.",
    seiten: ["suche-ameisen"], alt: "eba_enable_search_species",
    erneut() {
      const suche = LeseSuche(document);
      if (!suche) { Meldung.fehler("Suchorte nicht lesbar", new Error("keine Suchseite")); return; }
      stil();
      for (const ort of suche.orte.filter((o) => o.art === "ameisen" && !Dom.eins(".myr-arten", o.form))) {
        const fundort = Suchorte.finde(ort.name), arten = fundort ? Suchorte.arten(fundort) : [];
        const vor = textIn(ort.form, /^\s*Dauer/) || Dom.eins("[id='taskc'],[id='myr-taskc']", ort.form);
        if (!arten.length || !vor) { Meldung.fehler("Findbare Arten bei einem Suchort", new Error((arten.length ? "Dauer nicht gefunden: " : "Suchort unbekannt: ") + ort.name)); continue; }
        const zeile = (titel, liste) => (liste.length ? Dom.bau("div", {}, Dom.bau("b", {}, titel), " ",
          liste.map((a, i) => [i ? ", " : "", a.name, a.versteckt ? stern() : ""])) : null);
        vor.before(Dom.bau("div", { class: "myr-arten", title: "Quelle: Community-Spielhilfe, nicht vom Spielbetreiber" }, Dom.bau("b", {}, "Findbare Arten:"),
          zeile("auch im Shop:", arten.filter((a) => a.verkauf)), zeile("nicht im Shop:", arten.filter((a) => !a.verkauf))));
      }
    }
  });
  const gesuchtMuster = () => {
    const namen = Object.keys(Zustand.lies("gesucht")).sort((a, b) => b.length - a.length);
    return namen.length ? new RegExp("(?<![\\p{L}\\p{N}_])(?:" + namen.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\p{L}\\p{N}_])", "gu") : null;
  };
  const hebeHervor = (el, muster) => {
    const lauf = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), texte = [];
    while (lauf.nextNode()) if (!lauf.currentNode.parentElement.closest(".myr-gesucht")) texte.push(lauf.currentNode);
    for (const t of texte) {
      const treffer = [...t.nodeValue.matchAll(muster)];
      for (const m of treffer.reverse()) {
        const name = t.splitText(m.index);
        name.splitText(m[0].length);
        const huelle = Dom.bau("span", { class: "myr-gesucht", "data-myr-huelle": true });
        name.replaceWith(huelle);
        huelle.append(name);
      }
    }
  };
  const gesuchtFeld = () => {
    stil();
    const gewaehlt = new Set(Object.keys(Zustand.lies("gesucht"))), alle = Arten.alle();
    const zahl = Dom.bau("span", {}), zaehle = () => { zahl.textContent = " (" + gewaehlt.size + " gewählt)"; };
    const kasten = (name, versteckt) => {
      const e = Dom.bau("input", { type: "checkbox" });
      e.checked = gewaehlt.has(name);
      e.addEventListener("change", () => {
        if (e.checked) gewaehlt.add(name); else gewaehlt.delete(name);
        Zustand.setze("gesucht", name, e.checked ? "ja" : null);
        zaehle();
      });
      return Dom.bau("span", {}, Dom.bau("label", {}, e, name), versteckt ? stern() : "");
    };
    const gruppe = (titel, liste) => (liste.length ? [Dom.bau("p", {}, Dom.bau("b", {}, titel + " (" + liste.length + ")")),
      Dom.bau("div", { class: "myr-artenwahl" }, liste.sort((a, b) => a.name.localeCompare(b.name, "de")).map((a) => kasten(a.name, a.versteckt)))] : []);
    zaehle();
    return Ui.klappe(Dom.bau("span", {}, "Arten auswählen", zahl), Dom.bau("div", {},
      Dom.bau("p", { class: "myr-leise" }, "Auswahl für den " + (Seite.server === "s" ? "Speedserver" : "Normalserver") + ", je Server getrennt."),
      [[1, "einheimisch"], [2, "südeuropäisch"], [3, "exotisch"]].map(([nr, titel]) => gruppe(titel, alle.filter((a) => a.gruppe === nr))),
      gruppe("ohne Kategorie", [...gewaehlt].filter((n) => !Arten.finde(n)).map((name) => ({ name })))));
  };
  const ergebnisse = () => {
    if (Seite.cat !== null && Seite.cat !== 3) return null;
    const s = LeseSuche(document);
    if (s && s.ergebnisse) return s;
    Meldung.fehler("Suchergebnisse nicht lesbar", new Error("keine Ergebnistabelle erkannt"));
    return null;
  };
  const gesuchte = () => {
    const muster = gesuchtMuster();
    if (!muster) return;
    const s = ergebnisse();
    if (!s) return;
    stil();
    (s.ergebnisse.ameisen || []).forEach((e) => hebeHervor(e.el, muster));
    Dom.alle(".myr-altefunde[data-suche='ameisen'] td").forEach((td) => hebeHervor(td, muster));
  };
  Register.funktion({
    schluessel: "suche_gesucht", ...SUCHEN,
    titel: "Gesuchte Arten hervorheben", kurz: "im Suchergebnis",
    mehr: "Im Ergebnis der Ameisensuche stehen die Namen der gewählten Arten fett auf dunklem Grund. Das gilt auch für die älteren gespeicherten Ergebnisse, die Futtersuche ist nicht betroffen. "
      + "Die Auswahl gilt je Server getrennt.",
    feld: gesuchtFeld,
    seiten: ["suche-ergebnis"], rang: 60, alt: "eba_enable_search_wanted", // nach suche_alte
    erneut: gesuchte
  });
  const JE_SEITE = 50, ansicht = { ameisen: { offen: false, seite: 0 }, futter: { offen: false, seite: 0 } };
  const datum = (ms) => Zeit.text(ms).replace(/\.\d\d(\d\d) /, ".$1 ");
  const summe = (art, texte) => {
    const teile = [Format.ganz(texte.length) + (texte.length === 1 ? " Suche" : " Suchen") + " gespeichert"];
    if (art === "ameisen") {
      const n = texte.map((t) => /(\d[\d.]*)\s+Königin(?:nen)?\s+gefunden/i.exec(t)).map((m) => (m ? Format.leseZahl(m[1]) : null));
      if (!n.includes(null)) { const k = Format.summe(n); teile.push(Format.ganz(k) + (k === 1 ? " Königin" : " Königinnen") + " gefunden"); }
    } else {
      const je = new Map();
      for (const t of texte) {
        const m = /gefunden:\s*(.+)$/i.exec(t), posten = m ? m[1].split(",").map((x) => /^(\d[\d.]*)\s+(\S.*)$/.exec(x.trim())) : [];
        if (!posten.includes(null)) posten.forEach((p) => je.set(p[2], (je.get(p[2]) || 0) + Format.leseZahl(p[1])));
      }
      if (je.size) teile.push([...je].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([n, x]) => n + ": " + Format.ganz(x)).join(", "));
    }
    return teile.join(" · ");
  };
  const zeigeAlte = (art, liste, tabelle) => {
    const sichtbar = new Set(liste.map((e) => e.zeit + "|" + e.text));
    const alle = Reihen.lies("funde").filter((f) => f.werte.suche === art), alte = alle.filter((f) => !sichtbar.has(f.zeit + "|" + f.werte.text)).reverse();
    const stand = ansicht[art], da = Dom.eins(".myr-altefunde[data-suche='" + art + "']");
    const was = JSON.stringify([alte.length, alle.length, alte[0] || null, stand]);
    if (da && da.myrStand === was && da.previousElementSibling === tabelle) return;
    Dom.weg(da);
    if (!alte.length) return;
    const neu = () => { zeigeAlte(art, liste, tabelle); if (Option.an("suche_gesucht")) gesuchte(); };
    const knopf = (text, fn) => Dom.bau("button", { type: "button", onclick: () => { fn(); neu(); } }, text);
    const kasten = Dom.bau("div", { class: "myr-altefunde", "data-suche": art },
      knopf(stand.offen ? "Ältere Ergebnisse ausblenden" : alte.length === 1 ? "Weiteres älteres Ergebnis anzeigen" : "Weitere " + Format.ganz(alte.length) + " ältere Ergebnisse anzeigen", () => { stand.offen = !stand.offen; }));
    if (stand.offen) {
      const seiten = Math.ceil(alte.length / JE_SEITE);
      stand.seite = Math.min(stand.seite, seiten - 1);
      const zeile = (klasse, ...zellen) => Dom.bau("tr", { class: klasse }, zellen.map((z, i) => Dom.bau("td", { class: "liste", style: i ? null : "text-align:left;white-space:nowrap" }, z)));
      kasten.append(Dom.bau("p", {}, summe(art, alle.map((f) => f.werte.text))),
        Dom.bau("div", { class: "myr-rolle" }, Dom.bau("table", { class: "liste", style: "margin:0 auto" }, zeile("liste", "Datum", "Ergebnis"),
          alte.slice(stand.seite * JE_SEITE, (stand.seite + 1) * JE_SEITE).map((f, i) => zeile(i % 2 ? "color2" : "color1", datum(f.zeit), f.werte.text)))));
      if (seiten > 1) {
        kasten.append(Dom.bau("div", { class: "myr-leiste" }, stand.seite > 0 ? knopf("« neuere", () => { stand.seite--; }) : null,
          " Seite " + (stand.seite + 1) + " von " + seiten + " ", stand.seite < seiten - 1 ? knopf("ältere »", () => { stand.seite++; }) : null));
      }
    }
    kasten.myrStand = was;
    tabelle.after(kasten);
  };
  Register.funktion({
    schluessel: "suche_alte", ...SUCHEN,
    titel: "Ältere Suchergebnisse zeigen", kurz: "unter den letzten 10 des Spiels",
    mehr: "Das Spiel zeigt nur die letzten zehn Ergebnisse jeder Suche. Darunter lassen sich hier die älteren gespeicherten aufklappen, neueste oben, mit kurzen Summen. "
      + "Gespeichert wird beim Öffnen dieser Seite, die Liste wächst also nur, wenn man sie regelmäßig aufruft.",
    marken: [["daten", "speichert"]],
    seiten: ["suche-ergebnis"], alt: "eba_enable_search_history_view",
    erneut() {
      const s = ergebnisse();
      if (!s) return;
      stil();
      if (s.fehlt.length) Meldung.fehler("Suchergebnisse nicht lesbar", new Error(s.fehlt.join(", ")));
      for (const art of ["ameisen", "futter"]) {
        const liste = s.ergebnisse[art];
        if (!liste || !liste.length) continue; // noch nie gesucht
        const lesbar = liste.filter((e) => e.zeit !== null && e.text);
        if (lesbar.length < liste.length) Meldung.fehler("Zeile im Suchergebnis nicht lesbar", new Error(art));
        Reihen.schreibe("funde", lesbar.map((e) => ({ zeit: e.zeit, werte: { suche: art, text: e.text } })));
        zeigeAlte(art, lesbar, liste[0].el.closest("table"));
      }
    }
  });
  const TAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  const uhrzeit = (ms) => Zeit.text(ms).slice(-5);
  const endet = (ms) => Dom.bau("span", { class: "myr-ende" }, " [Endet " + TAGE[Zeit.berlin(ms).wt] + ", " + uhrzeit(ms) + "]");
  const stundenlohn = (cent, ms) => Dom.bau("span", { class: "myr-lohn" }, " [Stundenlohn " + Format.euro(Math.floor(cent * 3600000 / ms + 1e-6)) + "] ");
  const jobDauer = (name) => {
    const n = String(name || "").toLowerCase();
    const job = Jobs.alle().find((j) => n.includes(j.job.toLowerCase()) || j.stufen.some((s) => n.includes(s.name.toLowerCase())));
    return n && job ? job.stufen[0].stunden * 3600000 / (Seite.server === "s" ? 5 : 1) : null;
  };
  const ergaenzeAngebot = (a, ab) => {
    const dauer = textIn(a.form, /^\s*Dauer:\s*\d/), lohn = a.lohn === null ? null : textIn(a.form, /^\s*Lohn:/);
    if (!dauer || (a.lohn !== null && !lohn)) { Meldung.fehler("Endzeit bei einem Angebot", new Error("Dauer oder Lohn nicht gefunden: " + a.name)); return; }
    dauer.after(endet(ab + a.dauer));
    if (lohn && a.dauer > 0) lohn.after(stundenlohn(a.lohn, a.dauer));
  };
  const ergaenzeLaufende = (a) => {
    const uhr = Dom.eins("[id='taskc'],[id='myr-taskc']", a.form);
    if (!uhr || !a.bis) { Meldung.fehler("Endzeit der laufenden Aktion", new Error((uhr ? "Restzeit" : "Countdown") + " nicht gefunden: " + a.name)); return; }
    uhr.style.display = "inline";
    const ende = endet(a.bis);
    uhr.after(ende);
    let letztes = ende;
    for (let n = ende.nextElementSibling; n && n.nodeName === "SCRIPT"; n = n.nextElementSibling) letztes = n;
    letztes.after(Dom.bau("br", { class: "myr-ende" }));
    const lohn = a.lohn === null ? null : textIn(a.form, /Lohn:/), ganz = lohn && jobDauer(a.name);
    if (ganz) lohn.after(stundenlohn(a.lohn, ganz));
  };
  let takt = null;
  const suchzeiten = (orte) => {
    const jetzt = Zeit.jetzt(); // nicht ab dem Ende der laufenden Aktion: Einreihen gibt es nicht
    for (const { ms, el } of orte.flatMap((o) => o.dauern)) {
      if (ms === null) continue;
      const ende = jetzt + ms, tage = Zeit.tag(ende) - Zeit.tag(jetzt);
      const text = " → " + (["heute", "morgen", "übermorgen"][tage] || TAGE[Zeit.berlin(ende).wt].slice(0, 2)) + " " + uhrzeit(ende);
      const da = Dom.eins(".myr-ende", el);
      if (!da) el.append(Dom.bau("span", { class: "myr-ende" }, text));
      else if (da.textContent !== text) da.textContent = text;
    }
  };
  Register.funktion({
    schluessel: "job_info", ...JOBS,
    titel: "Stundenlohn und Endzeit", kurz: "bei Jobs, Forschung und Suchen",
    mehr: "Zeigt bei Jobs und Forschungen, wann sie enden würden, wenn man sie gleich nach der laufenden Aktion beginnt, und bei Jobs den Stundenlohn. Bei den Suchen steht die Endzeit in der Auswahl der Dauer. "
      + "Auch die laufende Aktion im Internet bekommt ihre Endzeit, ein laufender Job dazu den Stundenlohn, sofern seine Dauer bekannt ist.",
    seiten: ["internet", "arbeitsamt", "forschung", "suche-ameisen", "suche-futter", "suche-ergebnis"], alt: "eba_enable_process_jobs",
    erneut() {
      const suche = LeseSuche(document), orte = suche ? suche.orte : [];
      const status = LeseStatus(document), ab = (status && status.aktionBis) || Zeit.jetzt();
      const internet = Seite.ist("internet", "arbeitsamt", "forschung");
      for (const a of [...(LeseForschung(document) || LeseJobs(document) || []), ...orte]) {
        if (Dom.eins(".myr-ende", a.form)) continue;
        if (a.laeuft) { if (internet) ergaenzeLaufende(a); }
        else if (a.dauer !== null) ergaenzeAngebot(a, ab);
        else if (a.fehlt.includes("dauer")) Meldung.fehler("Endzeit bei einem Angebot", new Error("Dauer nicht lesbar: " + a.name));
      }
      suchzeiten(orte);
      if (orte.some((o) => o.dauern.length) && !takt) takt = setInterval(() => { const s = LeseSuche(document); if (s) suchzeiten(s.orte); }, 60000);
    }
  });
  Register.funktion({
    schluessel: "forschung_stufe", ...JOBS,
    titel: "Tatsächlich erforschte Stufe", kurz: "angezeigte Stufe um 1 verringern",
    mehr: "Das Spiel nennt auf der Forschungsseite die Stufe, die man als nächste erforschen kann. Mit dieser Option steht dort die Stufe, die man schon hat.",
    seiten: ["forschung"], alt: "eba_enable_research_level",
    erneut() {
      const liste = LeseForschung(document);
      if (!liste) { Meldung.fehler("Forschung nicht lesbar", new Error("keine Forschungsseite")); return; }
      for (const a of liste) {
        if (a.titel && Dom.eins(".myr-stufe", a.titel)) continue;
        const text = a.titel && a.stufe !== null && [...a.titel.childNodes].find((n) => n.nodeType === 3 && /\(Stufe\s+\d+\)/.test(n.nodeValue));
        if (!text) { Meldung.fehler("Stufe einer Forschung nicht lesbar", new Error(String(a.name))); continue; }
        const teile = /^(.*?\(Stufe\s+)(\d+)/s.exec(text.nodeValue), zahl = text.splitText(teile[1].length);
        zahl.splitText(teile[2].length);
        const huelle = Dom.bau("span", { "data-myr-huelle": true, hidden: true });
        zahl.replaceWith(huelle);
        huelle.append(zahl);
        huelle.after(Dom.bau("span", { class: "myr-stufe" }, String(a.stufe - 1)));
      }
    }
  });
  const Ton = (() => {
    const MERKER = "myr:geraet:ton:" + Seite.server, RENNEN = 150;
    let geraet = null, spielt = false;
    const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const laeuft = () => !!geraet && geraet.state === "running";
    const wecke = async () => {
      const Bauart = window.AudioContext || window.webkitAudioContext;
      if (!Bauart) return false;
      geraet = geraet || new Bauart();
      if (!laeuft()) await Promise.race([geraet.resume(), warte(400)]);
      return laeuft();
    };
    const ruhe = () => { if (!spielt && laeuft()) geraet.suspend().catch(() => {}); };
    const EREIGNISSE = ["pointerup", "touchend", "keydown"];
    const freischalten = () => {
      const beruehrt = async () => {
        try {
          if (!(await wecke())) return;
          EREIGNISSE.forEach((e) => document.removeEventListener(e, beruehrt, true));
          ruhe();
        } catch { /* nächste Berührung */ }
      };
      EREIGNISSE.forEach((e) => document.addEventListener(e, beruehrt, true));
    };
    const meiner = async (bis) => {
      const ich = Math.random().toString(36).slice(2), lies = () => String(Manager.lies(MERKER, "")).split("|");
      if (Number(lies()[0]) === bis) return false;
      Manager.setze(MERKER, bis + "|" + ich);
      await warte(RENNEN);
      return lies()[1] === ich;
    };
    const spiele = () => new Promise((ok) => {
      const ab = geraet.currentTime + 0.02;
      [[880, 0], [1320, 0.22]].forEach(([hoehe, nach]) => {
        const ton = geraet.createOscillator(), laut = geraet.createGain(), t = ab + nach;
        ton.frequency.value = hoehe;
        laut.gain.setValueAtTime(0, t);
        laut.gain.linearRampToValueAtTime(0.25, t + 0.02);
        laut.gain.setValueAtTime(0.25, t + 0.12);
        laut.gain.linearRampToValueAtTime(0, t + 0.2);
        ton.connect(laut).connect(geraet.destination);
        ton.start(t);
        ton.stop(t + 0.21);
        if (nach) ton.onended = ok;
      });
      setTimeout(ok, 900);
    });
    const piepe = async (bis) => {
      try {
        if (!(await wecke()) || !(await meiner(bis))) return;
        spielt = true;
        await spiele();
      } catch (err) { console.warn("Myrmidon: Ton", err); } finally { spielt = false; }
      ruhe();
    };
    return { freischalten, piepe };
  })();
  let gestartet = false;
  const aktionsende = () => {
    if (gestartet) return;
    gestartet = true;
    const bleib = Option.an("bleib_da"), ton = Option.an("ton");
    if (ton) Ton.freischalten();
    const status = LeseStatus(document), bis = status && status.aktionBis;
    if (!bis) { if (status && status.fehlt.includes("aktionBis")) Meldung.fehler("Ende der laufenden Aktion", new Error("Endzeit im Kopf nicht lesbar")); return; }
    if (!Zeit.sicher()) return; // meldet schon der Start; mit einer falschen Uhr lüde die Seite womöglich immer wieder neu
    let uhren = [], ziel = null;
    if (!document.getElementById("myr-countdown")) {
      const skripte = Dom.alle("script").map((s) => s.textContent);
      const rumpf = skripte.map((s) => /function taskcounter\b[\s\S]*/.exec(s)).find(Boolean), m = rumpf && /location\.href\s*=\s*(["'])(\/(?!\/)[^"']*)\1/.exec(rumpf[0]);
      ziel = m ? m[2] : null; // die Nachrichtenseiten lädt das Spiel nicht neu
      if (!bleib && !ziel && (!rumpf || /location/.test(rumpf[0]))) { Meldung.fehler("Ton am Ende der Aktion", new Error("Ziel des Neuladens nicht gefunden")); return; }
      const ids = new Set(skripte.flatMap((s) => [...s.matchAll(/\btaskcounter\(\s*["']([\w-]+)["']/g)].map((x) => x[1])));
      uhren = [...ids].map((id) => document.getElementById(id)).filter(Boolean);
      uhren.forEach((el) => { el.id = el.id === "headercountdown" ? "myr-countdown" : "myr-" + el.id; });
    }
    const zeige = (text) => uhren.forEach((el) => {
      const n = el.lastChild;
      if (n && n.nodeType === 3) n.nodeValue = n.nodeValue.replace(/(\d+:\d{2}:\d{2}|fertig)?\s*$/, text);
      else el.append(text);
    });
    const fertig = async () => {
      if (ton) await Ton.piepe(bis);
      if (!bleib && ziel && !Rahmen.offen()) location.href = ziel;
    };
    const uhr = () => {
      const s = Math.round((bis - Zeit.jetzt()) / 1000), vorbei = s < 0;
      if (uhren.length) {
        zeige(vorbei ? "fertig" : Zeit.dauer(s * 1000));
        document.title = vorbei ? "EatenByAnts" : Zeit.dauer(s * 1000) + " EatenByAnts";
      }
      if (vorbei) fertig(); else setTimeout(uhr, 1000);
    };
    uhr();
  };
  Register.funktion({
    schluessel: "bleib_da", ...ENDE,
    titel: "Kein automatisches Neuladen", kurz: "",
    mehr: "Wenn ein Job, eine Forschung oder eine Suche fertig ist, lädt das Spiel die Seite neu. Mit dieser Option bleibt sie stehen, wie sie ist, und im Kopf steht „fertig“.",
    seiten: "*", rang: 90, alt: "eba_disable_reload", start: aktionsende
  });
  Register.funktion({
    schluessel: "ton", ...ENDE,
    titel: "Ton abspielen", kurz: "",
    mehr: "Zwei kurze Töne, wenn die laufende Aktion fertig ist. Dafür muss das Spiel in einem Tab offen sein, bei mehreren Tabs piept nur einer. "
      + "Browser erlauben Ton erst, wenn man die Seite einmal angeklickt, angetippt oder eine Taste gedrückt hat.",
    seiten: "*", rang: 90, alt: "eba_enable_sound_on_job_end", start: aktionsende
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/aktionen.js", err); }
// bereiche/allgemein.js
try {
(() => {
  const MERKER = "myr:geraet:auswahl:" + Seite.server;
  const gemerkt = () => { try { const g = JSON.parse(Manager.lies(MERKER, "{}")); return g && typeof g === "object" ? g : {}; } catch { return {}; } };
  const texte = new WeakMap();  // Eintrag -> Text des Spiels, ohne angehängte Anzahl
  const textVon = (o) => (texte.has(o) ? texte.get(o) : o.text);
  const listen = () => Dom.alle("select.dropdown").filter((s) => !s.multiple && !s.closest(".myr-block,.myr-seite"));
  const platz = (s, i) => s.name + "_" + i;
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
      let uhr = null;
      const sichere = () => { if (uhr === null) return; clearTimeout(uhr); uhr = null; Option.setzeFeld("notiz", feld.value); };
      feld.addEventListener("input", () => { clearTimeout(uhr); uhr = setTimeout(sichere, 400); });
      feld.addEventListener("blur", sichere);
      window.addEventListener("pagehide", sichere);
      feld.addEventListener("focus", () => { const stand = Option.feld("notiz"); if (uhr === null && feld.value !== stand) feld.value = stand; });
      Block.zusatz("notiz", "Notizblock", feld, { rang: 80 });
    }
  });
  Register.funktion({
    schluessel: "abruf_hinweis",
    titel: "Hinweis bei Hintergrund-Abrufen", kurz: "kleine Plakette unten rechts",
    mehr: "Solange Myrmidon im Hintergrund Seiten abruft oder abgleicht, steht unten rechts, was gerade läuft und was noch kommt, zum Beispiel „Myrmidon 1/4 · Futter 3/12 · noch: Zucht, Ankaufspreise“. "
      + "Danach steht dort kurz „fertig“, bei Fehlern mit deren Anzahl.",
    reiter: "daten", gruppe: "Ansehen", seiten: "*", alt: "eba_enable_bg_indicator",
    start() {}
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/allgemein.js", err); }
// bereiche/ameisenzimmer.js
try {
(() => {
  const SPEED = Seite.server === "s", SERVER = SPEED ? "Speedserver" : "Normalserver";
  const { ganz, prozent } = Format;
  const gemeldet = new Set();
  const melde = (wo, was) => { if (!gemeldet.has(wo + was)) { gemeldet.add(wo + was); Meldung.fehler(wo, new Error(was)); } };
  const lesbar = (k, wo, ...felder) => {
    const weg = felder.filter((f) => k.fehlt.includes(f));
    if (weg.length) melde(wo, "nicht lesbar: " + weg.join(", "));
    return !weg.length;
  };
  let gelesen = null;
  const kolonien = () => {
    if (gelesen) return gelesen;
    if (Seite.art === "uebersicht") gelesen = LeseUebersicht(document);
    else { const k = LeseKolonie(document); gelesen = k && [k]; }
    if (!gelesen) { melde("Kolonien im Ameisenzimmer", "Seite nicht erkannt"); gelesen = []; }
    queueMicrotask(() => { gelesen = null; });
    return gelesen;
  };
  const balkenVon = (k, name) => Dom.eins("span[id^='" + name + "']", k.el);
  const artVon = (k) => Arten.finde(k.art) || (k.bildArt && (Arten.finde(k.bildArt) || Arten.finde(k.bildArt + "."))) || null;
  const erneuere = (alt, stand, bau, setze) => {
    const s = JSON.stringify(stand);
    if (alt && alt.dataset.myrStand === s) return;
    const neu = bau();
    neu.dataset.myrStand = s;
    if (alt) alt.replaceWith(neu); else setze(neu);
  };
  const stil = () => Dom.stil("myr-ameisenzimmer", `
.myr-punkte>span,.myr-schutz td{white-space:nowrap}
.myr-anlauf{color:#8fb8d0}.myr-fertig{color:#fff;font-weight:bold}
.myr-schutz td{vertical-align:middle}
.myr-schutz .myr-alt{opacity:.6;font-style:italic}
.myr-noetig{font-size:.85em;margin-top:.4em;color:var(--m-leise)}
.myr-noetig .myr-zeichen{font-weight:bold}
.myr-noetig .myr-rechnung{text-decoration:underline dotted;text-underline-offset:2px}
.myr-oben{margin-bottom:7px}
button.myr-stern{appearance:none;position:relative;display:inline-block;min-width:1.5em;margin:0 0 0 4px;padding:0 3px;border:0;background:none;color:#8a9a8e;font:inherit;font-weight:normal;line-height:1.2;cursor:pointer;text-align:center}
button.myr-stern::before{content:"\\2606"}
button.myr-stern[data-myr-marke=stern]::before{content:"\\2605";color:var(--m-merk)}
button.myr-stern[data-myr-marke=ausruf]::before{content:"!";color:var(--m-schlecht);font-weight:bold}
button.myr-stern[data-myr-marke=haken]::before{content:"\\2713";color:#b0b8b2}
button.myr-stern:focus-visible{outline:2px solid var(--m-merk)}
.myr-name[data-myr-marke]{border-radius:3px;padding:0 4px}
.myr-name[data-myr-marke=stern]{background:rgba(240,196,70,.22)}
.myr-name[data-myr-marke=ausruf]{background:rgba(240,90,70,.26)}
.myr-name[data-myr-marke=haken]{background:rgba(140,140,140,.14);color:#9aa39c}
@media (max-width:959px){button.myr-stern{min-width:2em}button.myr-stern::after{content:"";position:absolute;inset:-11px -4px}}`);
  const zuwachs = (k) => {
    if (!k.id) return null;
    const zeilen = Reihen.letzte("kolonie", k.id, 3).filter((z) => z.werte.punkte != null).reverse().map((z) => ({ tick: z.tick, punkte: z.werte.punkte }));
    if (!zeilen.length) return null;
    const seite = Zeit.geladen === null ? null : Zeit.tick(Zeit.geladen);
    if (seite && seite.fertig && zeilen[zeilen.length - 1].tick < seite.nr) zeilen.push({ tick: seite.nr, punkte: k.punkte });
    if (zeilen.length < 2) return null;
    const [a, b] = zeilen.slice(-2), ticks = Math.max(1, Math.round((b.tick - a.tick) / Zeit.tick().minuten));
    const je = (b.punkte - a.punkte) / ticks, n = Math.round(Math.abs(je)), wann = Zeit.kurz(b.tick * 60000);
    return {
      klasse: !n ? "myr-leise" : je > 0 ? "myr-gut" : "myr-warn",
      text: (!n ? "±0" : (je > 0 ? "+" : "−") + n) + (ticks > 1 ? "⌀" : ""),
      tip: ticks > 1 ? "Punkte je Tick, Durchschnitt über " + ticks + " Ticks (bis " + wann + ")" : "Punkte im letzten Tick (" + wann + ")"
    };
  };
  const unbekannt = (art) => "Wie viel jede weitere Königin bei " + art.name + " auf dem " + SERVER + " bringt, ist nicht bekannt.";
  const maximum = (k, art, max) => {
    const tip = [];
    if (max.punkte === null) tip.push(unbekannt(art));
    else {
      tip.push("max. " + ganz(max.punkte) + " Punkte bei " + ganz(max.arbeiterinnen) + " Arbeiterinnen");
      if (!art.polygyn) tip.push("monogyn: von der Königinnenzahl unabhängig");
      else if (max.zuwachs == null) tip.push("1 Königin, polygyn. " + unbekannt(art));
      else if (max.koeniginnen > 1) tip.push(max.koeniginnen + " Königinnen, polygyn, " + SERVER + ": " + ganz(art.arbeiterinnen) + " + " + (max.koeniginnen - 1) + " × " + ganz(max.zuwachs));
      else tip.push("1 Königin, polygyn, " + SERVER + ": je weitere Königin + " + ganz(max.zuwachs) + " Arbeiterinnen");
    }
    if (art.polygyn && !k.koeniginnen) tip.push("keine Königin, gerechnet mit 1");
    const zuletzt = [];
    if (max.punkte !== null) zuletzt.push("aktuell " + prozent(k.punkte / max.punkte * 100) + " %");
    zuletzt.push(Format.dez(art.punkte / art.arbeiterinnen, 3).replace(/,?0+$/, "") + " Punkte je Arbeiterin");
    tip.push(zuletzt.join(" · "));
    return { klasse: "myr-leise", text: "/ " + (max.punkte === null ? "?" : max.punkte), tip: tip.join("\n") };
  };
  const phase = (p) => (p === null ? { name: null, klasse: "myr-leise" }
    : p >= 100 - 1e-9 ? { name: "ausgewachsen", klasse: "myr-fertig" }
    : p >= 94 ? { name: "Endphase, fast ausgewachsen (ab 94 %)", klasse: "myr-merk" }
    : p >= 24 ? { name: "Hauptwachstumsphase (ca. 24–94 %)", klasse: "myr-gut" }
    : { name: "Anlaufphase (unter 24 %)", klasse: "myr-anlauf" });
  const ausgewachsen = (k, art, max) => {
    const anteil = max.arbeiterinnen === null ? null : k.arbeiterinnen / max.arbeiterinnen * 100;
    const nestWort = k.nestbecken ? "Nestbecken" : "Nest", einzeln = Seite.art === "kolonie";
    const jeNest = art.nest / art.arbeiterinnen, jeFormi = art.formi / art.arbeiterinnen;
    const passt = (platz, je) => (platz === null || !(je > 0) ? null : { voll: Math.floor(platz / je + 1e-9), ab75: Math.floor(platz * Behausung.BREMSE / 100 / je + 1e-9) });
    const platzNest = k.nest ? Behausung.platz(k.nest) : null;
    const nest = passt(platzNest, jeNest * (1 + art.brut)), formi = passt(k.formi ? Behausung.platz(k.formi) : null, jeFormi);
    const tip = [max.arbeiterinnen === null ? unbekannt(art)
      : ganz(k.arbeiterinnen) + " von max. " + ganz(max.arbeiterinnen) + " Arbeiterinnen" + (art.polygyn && max.koeniginnen > 1 ? " (" + max.koeniginnen + " Königinnen, polygyn)" : "")];
    const zeile = (wort, name, p, zusatz) => {
      if (!p) return;
      tip.push(wort + " (" + name + "): voll bei ca. " + ganz(p.voll) + " Arbeiterinnen (75 % bei ca. " + ganz(p.ab75) + ")"
        + (einzeln ? "" : ", aktuell ca. " + prozent(k.arbeiterinnen / p.voll * 100) + " % (" + zusatz + ")")
        + (max.arbeiterinnen !== null && p.voll >= max.arbeiterinnen ? ", reicht für das Maximum" : ""));
    };
    zeile(nestWort, k.nest, nest, "Brut mit geschätztem Anteil");
    zeile("Formicarium", k.formi, formi, "nur Arbeiterinnen");
    const ph = phase(anteil);
    if (ph.name) tip.push("Phase: " + ph.name);
    if (max.arbeiterinnen !== null) {
      const eng = [[nestWort, nest], ["Formicarium", formi]].filter(([, p]) => p && p.voll < max.arbeiterinnen).sort((a, b) => a[1].voll - b[1].voll)[0];
      if (eng) tip.push("Zuerst voll: " + eng[0] + ". Ausgewachsen gemessen daran: " + prozent(k.arbeiterinnen / eng[1].voll * 100) + " %");
    }
    const belegt = [[nestWort, k.belegungNest], ["Formicarium", k.belegungFormi]].filter(([, w]) => w != null);
    if (belegt.length) tip.push("Belegung laut Spiel: " + belegt.map(([wort, w]) => wort + " " + prozent(w) + " %").join(", "));
    else tip.push("Das Spiel zählt im Nest die Brut mit, im Formicarium nur die Arbeiterinnen. Die Nestgrenzen sind mit einem aus Messungen geschätzten Brutanteil gerechnet. Die genaue Belegung steht in der Einzelansicht.");
    const teile = [{ klasse: ph.klasse, text: "(" + (anteil === null ? "?" : prozent(anteil) + " %") + ")", tip: tip.join("\n") }];
    const warne = (text) => teile.push({ klasse: "myr-warn", text: "⚠", tip: text + " Über 75 % Belegung bremst das Wachstum. Ein größeres Nest nutzen." });
    if (einzeln) {
      if (k.belegungNest > Behausung.BREMSE) warne(nestWort + " ist laut Spiel zu " + prozent(k.belegungNest) + " % belegt.");
    } else if (platzNest !== null) {
      const brut = [k.eier, k.larven, k.puppen], bekannt = brut.every((n) => n !== null);
      const voll = (k.arbeiterinnen + (bekannt ? brut[0] + brut[1] + brut[2] : k.arbeiterinnen * art.brut)) * jeNest / platzNest * 100;
      if (voll > Behausung.BREMSE) warne(nestWort + ": Arbeiterinnen und Brut belegen schätzungsweise " + prozent(voll) + " %.");
    }
    return teile;
  };
  const punkte = () => {
    const mitMax = Option.an("max_punkte"), mitAnteil = Option.an("auswachsen"), wo = "Punkte einer Kolonie";
    stil();
    for (const k of kolonien()) {
      if (!lesbar(k, wo, "punkte", "arbeiterinnen")) continue;
      const art = artVon(k), teile = [];
      if (!art) { if (k.art) melde("Höchstwerte einer Ameisenart", "Art nicht in der Tabelle: " + k.art); else lesbar(k, wo, "art"); }
      else if (!art.polygyn || lesbar(k, wo, "koeniginnen")) {
        const max = Arten.max(art.name, k.koeniginnen, SPEED), plus = zuwachs(k);
        if (mitAnteil) lesbar(k, "Nest oder Formicarium einer Kolonie", "nest", "formi", "belegungNest", "belegungFormi");
        if (mitMax) teile.push(maximum(k, art, max));
        if (plus) teile.push(plus);
        if (mitAnteil) teile.push(...ausgewachsen(k, art, max));
      }
      const alt = Dom.eins(".myr-punkte", k.zellen.punkte);
      if (!teile.length) { Dom.weg(alt); continue; }
      erneuere(alt, teile, () => Dom.bau("span", { class: "myr-punkte" }, teile.map((t) => [" ", Ui.tip(Dom.bau("span", { class: t.klasse }, t.text), t.tip)])),
        (neu) => (Dom.eins(":scope > center", k.zellen.punkte) || k.zellen.punkte).append(neu));
    }
  };
  Register.funktion({
    schluessel: "max_punkte",
    titel: "Maximale Punkte und Zuwachs", kurz: "12340 / 50000 +37 hinter den Punkten jeder Kolonie",
    mehr: "Hinter den Punkten jeder Kolonie steht, wie viele sie höchstens erreichen kann, dahinter der Zuwachs im letzten Tick (grün, bei Verlust orange mit −, ohne Änderung ±0). Der Zuwachs kommt aus der Aufzeichnung „Kolonien“. "
      + "Liegen zwischen den beiden jüngsten Aufzeichnungen mehrere Ticks, ist es der Durchschnitt je Tick mit ⌀. Ohne Aufzeichnung erscheint kein Zuwachs. Bei polygynen Arten zählt jede weitere Königin mit, auf dem Speedserver mit anderen Werten. "
      + "Ist der Wert je Königin nicht bekannt, steht ab zwei Königinnen ein ?. Der Tooltip zeigt die Rechnung.",
    reiter: "ameisenzimmer", gruppe: "Formicarien",
    seiten: ["uebersicht", "kolonie"], alt: "eba_enable_max_points",
    erneut: punkte
  });
  Register.funktion({
    schluessel: "auswachsen",
    titel: "Auswachszustand in Prozent", kurz: "(99,9 %) mit Wachstumsphase und Warnung bei vollem Nest",
    mehr: "Hinter den Punkten steht in Klammern, wie weit die Kolonie ausgewachsen ist: Arbeiterinnen geteilt durch die Höchstzahl der Art, abgeschnitten statt gerundet. Die Farbe zeigt die Phase: unter 24 % Anlaufphase (blau), 24 bis 94 % Hauptwachstumsphase (grün), "
      + "ab 94 % Endphase (gelb), 100 % ausgewachsen (weiß, fett). Ein ⚠ heißt: Das Nest ist zu mehr als 75 % belegt, das bremst das Wachstum. In der Einzelansicht zählt dafür die Belegung des Spiels, in der Übersicht eine Schätzung aus Arbeiterinnen und Brut. "
      + "Der Tooltip zeigt, ob Nest oder Formicarium zuerst voll ist.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", unter: "max_punkte",
    seiten: ["uebersicht", "kolonie"], alt: "eba_enable_growth_percent",
    erneut() { if (!Option.an("max_punkte")) punkte(); }
  });
  const NACHSEHEN = 3000, GEDULD = 5 * 60000;
  let uhr = null, seit = null, aufgegeben = false;
  const holtJemand = () => !aufgegeben && Option.an("rec_futter") && Option.an("rec_kolonien");
  const schutzInhalt = (z, nr, wartet, mitBalken) => {
    const w = z && z.werte, sand = wartet && [" ", Dom.bau("span", { title: "wird aktualisiert …" }, "⏳")];
    if (!w || (w.schutzArt !== "keiner" && w.schutz == null)) {
      return [Ui.tip(Dom.bau("span", {}, "–"), wartet ? "wird aktualisiert …" : z ? "zuletzt nicht lesbar" : "Noch kein Wert aufgezeichnet. Dafür muss „Futter, Ausbruchschutz, Belegung“ an sein (Einstellungen, Reiter Daten)."), sand];
    }
    const alt = z.tick < nr, stand = "Stand: " + Zeit.kurz(z.tick * 60000) + (alt ? " (älter als der aktuelle Tick)" : "");
    if (w.schutzArt === "keiner") return [Ui.tip(Dom.bau("span", { class: alt && "myr-alt" }, "keiner"), stand), sand];
    const v = Math.max(0, Math.min(100, w.schutz)), farbe = v < 10 ? "myr-schlecht" : v < 20 ? "myr-warn" : "";
    const balken = mitBalken && [Dom.bau("img", { src: "/img/percentbar/percentImage.png", alt: "",
      style: "width:100px;height:9px;background-image:url(/img/percentbar/percentImage_back" + (v < 25 ? 4 : v < 50 ? 3 : v < 75 ? 2 : 1) + ".png);background-position:" + (v - 120) + "px 50%" }), " "];
    const text = Dom.bau("span", { class: (farbe + (alt ? " myr-alt" : "")).trim() || null }, prozent(w.schutz) + " %");
    return [balken, Ui.tip(text, (w.schutzArt ? w.schutzArt + "\n" : "") + stand), sand];
  };
  const schutz = () => {
    stil();
    const { nr } = Zeit.tick(), offen = [], mitBalken = Option.an("schutz_balken");
    for (const k of kolonien()) {
      const balken = balkenVon(k, "proteinhunger"), tr = balken && balken.closest("tr");
      if (!k.id || !tr) { melde("Ausbruchschutz in der Übersicht", "Kolonie ohne Nummer oder ohne Hungerzeile"); continue; }
      const wartet = holtJemand() && !Reihen.hat("detail", nr, k.id), z = Reihen.letzte("detail", k.id, 1)[0];
      if (wartet) offen.push(k.id);
      erneuere(Dom.eins(".myr-schutz", k.el), [nr, wartet, z && [z.tick, z.werte.schutzArt, z.werte.schutz]],
        () => Dom.bau("tr", { class: "myr-schutz" }, Dom.bau("td", {}, "Ausbruchschutz: "), Dom.bau("td", {}, schutzInhalt(z, nr, wartet, mitBalken))), (neu) => tr.after(neu));
    }
    if (offen.length && !uhr) uhr = setTimeout(() => nachsehen(offen, nr), NACHSEHEN);
  };
  const nachsehen = (offen, nr) => {
    uhr = null;
    try {
      const tick = Zeit.tick(), neu = offen.some((id) => Reihen.hat("detail", nr, id));
      if (neu || seit === null || !tick.fertig) seit = Zeit.jetzt();
      if (tick.nr !== nr || Zeit.jetzt() - seit > GEDULD) aufgegeben = true;
      if (neu || aufgegeben) Beobachter.still(schutz);
      else uhr = setTimeout(() => nachsehen(offen, nr), NACHSEHEN);
    } catch (err) { Meldung.fehler("Ausbruchschutz in der Übersicht", err); }
  };
  Register.funktion({
    schluessel: "schutz_uebersicht",
    titel: "Ausbruchschutz in der Übersicht", kurz: "Prozentwert aus dem letzten Tick",
    mehr: "Unter dem Hunger jeder Kolonie steht der Ausbruchschutz; die Art, zum Beispiel PTFE, nennt der Tooltip. Das Spiel zeigt ihn in der Übersicht nicht, der Wert kommt aus der Aufzeichnung „Futter, Ausbruchschutz, Belegung“. "
      + "Ist er älter als der aktuelle Tick, erscheint er blasser und kursiv. Wird gerade ein neuer geholt, steht ⏳ dahinter, danach frischt sich die Zeile von selbst auf. Unter 20 % orange, unter 10 % rot.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", hinweis: ["rec_futter"],
    seiten: ["uebersicht"], alt: "eba_enable_overview_escape",
    erneut: schutz
  });
  Register.funktion({
    schluessel: "schutz_balken",
    titel: "mit Balken", kurz: "Balken vor dem Wert",
    mehr: "Zeigt vor dem Prozentwert des Ausbruchschutzes einen Balken wie beim Hunger.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", unter: "schutz_uebersicht", braucht: ["schutz_uebersicht"],
    seiten: ["uebersicht"], alt: "eba_enable_overview_escape_bar",
    start() {} // den Balken zeichnet schutz_uebersicht
  });
  const hunger = () => {
    for (const k of kolonien()) {
      for (const [name, feld] of [["sugarhunger", k.zellen.koerner ? "koerner" : "hungerZucker"], ["proteinhunger", k.zellen.pilz ? "pilz" : "hungerProtein"]]) {
        const balken = balkenVon(k, name), zelle = balken && balken.closest("td");
        if (!lesbar(k, "Hunger bei einer Kolonie", feld) || !zelle || k[feld] === null) continue;
        let huelle = Dom.eins(".myr-gerundet", zelle), genau = Dom.eins(".myr-genau", zelle);
        if (k.gerundet.includes(feld)) { if (genau) { Dom.weg(genau); huelle.hidden = false; } continue; }
        const text = String(k[feld]).replace(".", ",") + "%";
        if (genau && genau.textContent.trim() === text) continue;
        if (!huelle) {
          let n = balken.nextSibling;
          while (n && !(n.nodeType === 3 && /^\s*-?\d+(?:[.,]\d+)?\s*%/.test(n.nodeValue))) n = n.nextSibling;
          if (!n) { melde("Hunger bei einer Kolonie", "Prozentzahl neben dem Balken fehlt"); continue; }
          huelle = Dom.bau("span", { class: "myr-gerundet", "data-myr-huelle": true });
          n.replaceWith(huelle);
          huelle.append(n);
        }
        huelle.hidden = true;
        if (genau) genau.textContent = "\u00a0" + text;
        else huelle.after(Dom.bau("span", { class: "myr-genau" }, "\u00a0" + text));
      }
    }
  };
  Register.funktion({
    schluessel: "hunger_genau",
    titel: "Hunger mit Nachkommastelle", kurz: "genauer Wert statt gerundeter Prozente",
    mehr: "Zeigt in der Übersicht und in der Einzelansicht den genauen Hunger (oder Pilzstatus und Körnervorrat), zum Beispiel 2,3% statt 2%. Das Spiel liefert den Wert mit, zeigt aber nur die ganze Zahl.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["uebersicht", "kolonie"], alt: "eba_enable_copy_percentages",
    erneut: hunger
  });
  const noetigZeile = (k, art, g, istNest) => {
    const teil = istNest ? g.nest : g.formi, was = istNest ? (g.becken ? "Nestbecken" : "Nest") : "Formicarium";
    const jetzt = istNest ? k.nest : k.formi, haselnuss = /haselnuss/i;
    const note = !art.polygyn ? "" : g.zuwachsFehlt || !k.koeniginnen ? " (für 1 Königin)" : g.koeniginnen === 1 ? " (bei 1 Königin)" : "";
    let zusatz = istNest && g.becken ? " (als Nestbecken)" : "", ziel = teil.name;
    if (g.haselnuss) {
      zusatz += istNest ? " (oder Haselnuss)" : " (mit Haselnuss: " + g.haselnuss + ")";
      if (!istNest && haselnuss.test(k.nest || "")) ziel = g.haselnuss;
    } else if (istNest && !g.becken && Behausung.stufe(g.tabelle.nest) > Behausung.stufe(g.nest.name)) zusatz += " (empfohlen: " + g.tabelle.nest + ")";
    const platz = jetzt ? Behausung.platz(jetzt) : null, platzZiel = Behausung.platz(ziel);
    const belegt = platz ? Behausung.BELEGUNG * teil.bedarf / platz * 100 : null;
    const gerechnet = ganz(Math.round(g.arbeiterinnen)) + " max. Arbeiterinnen" + (note || " bei " + g.koeniginnen + " Königinnen");
    const dein = "Dein " + was + " (" + jetzt + ")";
    let zeichen = null;
    if (istNest && g.haselnuss && haselnuss.test(jetzt || "")) zeichen = null;
    else if (art.polygyn && k.koeniginnen > 1) zeichen = ["?", "myr-leise", "Bei mehreren Königinnen hängt der Bedarf von ihrer Zahl ab. Vermutlich nötig: " + teil.name + " (gerechnet mit " + gerechnet + ")."];
    else if (platz !== null && platz < platzZiel) {
      const warum = belegt > 100 ? " und reicht dann nicht mehr"
        : g.gezogen === (istNest ? "nest" : "formi") ? " (das größere " + (istNest ? "Formicarium braucht ein passendes Nest" : "Nest braucht ein passendes Formicarium") + ")" : "";
      zeichen = ["↑", "myr-warn", dein + " wäre bei 98 % der Höchstzahl zu " + prozent(belegt) + " % belegt" + warum + ". Empfohlen: " + ziel + "."];
    } else if (platz !== null && platz > platzZiel) {
      zeichen = ["⚠", "myr-merk", dein + " ist größer als nötig (bei 98 % der Höchstzahl zu " + prozent(belegt) + " % belegt)" + (istNest ? "." : " und belegt unnötig Regalplätze.")];
    } else if (platz !== null && belegt > Behausung.BREMSE) {
      zeichen = ["75 %", "myr-leise", dein + " passt, ist bei 98 % der Höchstzahl aber zu " + prozent(belegt) + " % belegt. Über 75 % Belegung ab ca. "
        + ganz(Math.floor(platz * Behausung.BREMSE / 100 / teil.jeArbeiterin + 1e-9)) + " Arbeiterinnen: Laut Spiel wächst die Kolonie dann langsamer."];
    }
    const kl = teil.kleiner, rechnung = [
      was + " " + teil.name + ": " + Behausung.rechnung(g) + ".",
      art.polygyn && "Polygyn: gerechnet mit " + gerechnet + ".",
      platz !== null && "Aktuell: " + jetzt + " (Platz " + ganz(platz) + ", Bedarf " + ganz(Math.round(teil.bedarf)) + (istNest ? " mit Brut" : "") + ", bei 98 % der Höchstzahl " + prozent(belegt) + " % belegt).",
      kl && "Nächstkleinere Stufe: " + kl.name + " reicht bis " + ganz(kl.ab75) + " Arbeiterinnen (75 %) bzw. " + ganz(kl.voll) + " (100 %).",
      teil.belegt > Behausung.BREMSE && was + " " + teil.name + " ist ab ca. " + ganz(teil.ab75) + " Arbeiterinnen über 75 % belegt, laut Spiel wächst die Kolonie dann langsamer."
    ].filter(Boolean).join("\n");
    return { text: "höchstens nötig: " + teil.name + zusatz + note, zeichen, rechnung };
  };
  const behausung = () => {
    const formulare = Dom.alle("form").map((form) => ({ form, was: (Dom.eins("input[name='action']", form) || {}).value })).filter((f) => f.was === "changenest" || f.was === "changeformi");
    const k = kolonien()[0], wo = "Höchstens nötige Behausung";
    if (!formulare.length || !k) return;
    const art = artVon(k);
    if (!art) { melde("Höchstwerte einer Ameisenart", "Art nicht in der Tabelle: " + k.art); return; }
    if (art.polygyn && !lesbar(k, wo, "koeniginnen")) return;
    lesbar(k, wo, "nest", "formi");
    const g = Behausung.noetig(art.name, k.koeniginnen, SPEED);
    if (!g) return; // zu groß für jede Behausung
    stil();
    for (const { form, was } of formulare) {
      const z = noetigZeile(k, art, g, was === "changenest"), danach = form.nextElementSibling;
      erneuere(danach && danach.matches(".myr-noetig") ? danach : null, z, () => Dom.bau("div", { class: "myr-noetig" }, z.text,
        z.zeichen && [" ", Ui.tip(Dom.bau("span", { class: "myr-zeichen " + z.zeichen[1] }, z.zeichen[0]), z.zeichen[2])],
        " ", Ui.tip(Dom.bau("span", { class: "myr-rechnung" }, "Rechnung"), z.rechnung)), (neu) => form.after(neu));
    }
  };
  Register.funktion({
    schluessel: "behausung_noetig",
    titel: "Höchstens nötige Behausung", kurz: "zeigt bei „wechseln“, welches Nest und Formicarium reicht",
    mehr: "Steht in der Einzelansicht unter „Formicarium wechseln“ und „Nest wechseln“: die kleinste Behausung, die bei 98 % der Höchstzahl an Arbeiterinnen höchstens voll ist, beim Nest mit geschätzter Brut, bei polygynen Arten mit der jetzigen Königinnenzahl. "
      + "Das Zeichen dahinter: ↑ = deine ist kleiner als empfohlen, ⚠ = größer als nötig, 75 % = passt, wird aber zu mehr als 75 % belegt und bremst dann das Wachstum, ? = hängt bei mehreren Königinnen von ihrer Zahl ab. Ohne Zeichen passt sie genau. „Rechnung“ zeigt, wie der Wert entsteht.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["kolonie"], alt: "eba_enable_max_habitat",
    erneut: behausung
  });
  const DANACH = { "": "stern", stern: "ausruf", ausruf: "haken", haken: "" };
  const MARKE = { "": "nicht markiert", stern: "Stern", ausruf: "Ausrufezeichen", haken: "Haken" };
  const markeVon = (alle, id) => (alle[id] in MARKE ? alle[id] : "");
  const namensHuelle = (k) => {
    const einzeln = Seite.art === "kolonie";
    const ort = einzeln ? Dom.alle("h3").find((h) => /^Formicarium\s+(?!wechseln|einrichten)\S/.test(Dom.text(h))) : k.zellen.art && (Dom.eins("b", k.zellen.art) || k.zellen.art);
    if (!ort) return null;
    const da = Dom.eins(".myr-name", ort);
    if (da) return da;
    const huelle = Dom.bau("span", { class: "myr-name", "data-myr-huelle": true });
    if (!einzeln) { huelle.append(...ort.childNodes); ort.append(huelle); return huelle; }
    let n = [...ort.childNodes].find((x) => x.nodeType === 3 && /^\s*Formicarium\s+\S/.test(x.nodeValue));
    if (!n) return null;
    n = n.splitText(/^\s*Formicarium\s+/.exec(n.nodeValue)[0].length);
    n.replaceWith(huelle);
    huelle.append(n);
    return huelle;
  };
  const markieren = () => {
    stil();
    const alle = Zustand.lies("markierung");
    for (const k of kolonien()) {
      const huelle = k.id && namensHuelle(k);
      if (!huelle) { melde("Markierung einer Kolonie", "Name oder Nummer nicht lesbar"); continue; }
      const { id } = k, marke = markeVon(alle, id);
      let knopf = Dom.eins(".myr-stern", huelle.closest("td,h3"));
      if (!knopf) {
        knopf = Dom.bau("button", { type: "button", class: "myr-stern", onclick() {
          try { Zustand.setze("markierung", id, DANACH[markeVon(Zustand.lies("markierung"), id)] || null); markieren(); } catch (err) { Meldung.fehler("Markierung einer Kolonie", err); }
        } });
        (huelle.closest("b") || huelle).after(knopf);
      }
      for (const el of [huelle, knopf]) { if (marke) el.dataset.myrMarke = marke; else delete el.dataset.myrMarke; }
      knopf.title = "Markierung wechseln (jetzt: " + MARKE[marke] + ")";
      knopf.setAttribute("aria-label", knopf.title);
    }
  };
  Register.funktion({
    schluessel: "kolonie_marke",
    titel: "Kolonien markieren", kurz: "Stern, Ausrufezeichen oder Haken neben dem Namen",
    mehr: "Neben dem Artnamen jeder Kolonie erscheint ein kleines Zeichen, in der Übersicht und in der Einzelansicht. Ein Klick wechselt reihum: leer, Stern (Name gelb hinterlegt), Ausrufezeichen (rot), Haken (grau). "
      + "Die Markierungen gelten je Server, stehen in der Sicherung und lassen sich mit anderen Geräten abgleichen. Beim Vergessen einer Kolonie verschwindet ihre Markierung, beim Zusammenführen geht sie auf die neue Nummer über.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["uebersicht", "kolonie"], alt: "eba_enable_formi_mark",
    erneut: markieren
  });
  const ERSTES = ["Zuckerhaltig", "Körner"];
  const fuettere = (erstes) => {
    const k = kolonien()[0], wo = "Füttern mit der Taste";
    if (!k || !k.futterEl) return;
    const formulare = Dom.alle("form", k.futterEl).filter((f) => Dom.eins("input[name='action'][value='addfood']", f));
    const mitArt = formulare.map((form) => ({ form, sorte: Dom.alle("select[name='foodid'] option", form).map((o) => Futter.finde(Dom.text(o).replace(/\s*\(.*$/, ""))).find(Boolean) }));
    const treffer = mitArt.find((f) => f.sorte && ERSTES.includes(f.sorte.art) === erstes);
    if (!treffer) { if (mitArt.some((f) => !f.sorte)) melde(wo, "Futtersorte nicht bekannt"); return; }
    const knopf = Dom.eins("input[type='submit'], button", treffer.form);
    if (knopf) knopf.click(); else melde(wo, "Knopf zum Füttern nicht gefunden");
  };
  const blaettere = (muster) => { const a = Dom.mitText("a", muster)[0]; if (a) a.click(); };
  const vor = () => blaettere(/^nächstes Formicarium/), zurueck = () => blaettere(/^voriges Formicarium/);
  const TASTEN = new Map([["n", vor], ["e", vor], ["v", zurueck], ["q", zurueck], ["z", () => fuettere(true)], ["p", () => fuettere(false)]]);
  Register.funktion({
    schluessel: "kolonie_tasten",
    titel: "Tastatur", kurz: "v / n blättert zwischen Formicarien, z / p füttert",
    mehr: "In der Einzelansicht: v oder q zum vorigen, n oder e zum nächsten Formicarium. z füttert Zucker (oder Körner), p Proteine (oder Blätter), so wie es im Formular gerade eingestellt ist. In Eingabefeldern und Auswahllisten wirken die Tasten nicht.",
    reiter: "ameisenzimmer", gruppe: "Formicarien", seiten: ["kolonie"], alt: "eba_enable_key_navi",
    start() {
      document.addEventListener("keydown", (ev) => {
        const tut = TASTEN.get(ev.key), ziel = ev.target;
        if (!tut || ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
        if (ziel && ziel.closest && ziel.closest("input:not([type=submit]):not([type=button]):not([type=checkbox]),textarea,select,[contenteditable]")) return;
        try { tut(); } catch (err) { Meldung.fehler("Tastatur in der Einzelansicht", err); }
      });
    }
  });
  Register.funktion({
    schluessel: "fuettern_oben",
    titel: "Füttern", kurz: "über die Futtertabelle",
    mehr: "Schiebt in der Einzelansicht einer Kolonie das Formular zum Füttern über die Tabelle mit dem vorhandenen Futter.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: ["kolonie"], alt: "eba_enable_formi_move_form",
    erneut() {
      const k = kolonien()[0];
      if (!k || !lesbar(k, "Futter einer Kolonie", "futter") || !k.futter.length) return;
      const tabelle = k.futter[0].el.closest("table");
      for (let n = tabelle.nextElementSibling; n; n = n.nextElementSibling) if (n.matches("form")) { tabelle.parentElement.append(tabelle); return; }
    }
  });
  Register.funktion({
    schluessel: "formi_oben",
    titel: "Formicarium einrichten", kurz: "",
    mehr: "Schiebt den Kasten „neues Formicarium einrichten“ in der Übersicht nach ganz oben. Er erscheint nur, wenn noch Platz frei ist.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: ["uebersicht"], alt: "eba_enable_form_move_form",
    erneut() {
      const kaesten = Dom.alle("div[id='shopitem']"), neu = kaesten.find((k) => Dom.text(k) === "neues Formicarium einrichten");
      if (!neu || neu === kaesten[0]) return;
      stil();
      const huelle = Dom.bau("div", { class: "myr-oben", "data-myr-huelle": true });
      kaesten[0].before(huelle);
      huelle.append(neu);
    }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/ameisenzimmer.js", err); }
// bereiche/aufgestellt.js
try {
(() => {
  const TAG = 86400000, MINUTE = 60000;
  const angabe = (kolonie, beginn, letzter, tick) => {
    if (!kolonie || kolonie.von === tick.nr) {
      const laeuft = Option.an("rec_kolonien") || tick.nr - letzter <= 3 * tick.minuten;
      return laeuft ? { text: "dieser Tick", tip: "In diesem Tick zum ersten Mal aufgezeichnet." } : null;
    }
    const ms = kolonie.von * MINUTE, tage = Math.floor((Zeit.jetzt() - ms) / TAG), wann = Zeit.kurz(ms);
    const seit = "seit " + (tage < 2 ? wann : wann.replace(/ \d\d:\d\d$/, "")) + (tage < 2 ? "" : " (" + Format.ganz(tage) + " Tage)");
    return kolonie.von === beginn
      ? { text: "mindestens " + seit, tip: "Stand schon hier, als die Aufzeichnung begann: " + Zeit.text(ms) + "." }
      : { text: seit, tip: "Zum ersten Mal aufgezeichnet: " + Zeit.text(ms) + "." };
  };
  Register.funktion({
    schluessel: "aufgestellt_seit",
    titel: "Aufgestellt seit", kurz: "erster aufgezeichneter Tick jeder Kolonie",
    mehr: "In der Übersicht und in der Einzelansicht steht bei jeder Kolonie, seit wann sie aufgestellt ist. Das Spiel verrät das nicht, darum zählt der erste Tick mit Aufzeichnung. Kolonien, die beim Beginn der Aufzeichnung schon da waren, "
      + "sind älter; bei ihnen steht „mindestens seit“. Nach dem Wiederaufstellen hat eine Kolonie eine neue Nummer und beginnt von vorn, außer du ziehst ihren alten Verlauf um (Einstellungen, Daten).",
    reiter: "ameisenzimmer", gruppe: "Formicarien", hinweis: ["rec_kolonien"], seiten: ["uebersicht", "kolonie"],
    erneut() {
      const einzeln = Seite.art === "kolonie" ? LeseKolonie(document) : null, hier = einzeln ? [einzeln] : LeseUebersicht(document) || [];
      const alle = Reihen.kolonien(), tick = Zeit.tick();
      const beginn = Math.min(...alle.map((k) => k.von)), letzter = Math.max(...alle.map((k) => k.bis));
      for (const k of hier) {
        if (Dom.eins(".myr-aufgestellt", k.el)) continue;
        const zeile = k.zellen.formi && k.zellen.formi.closest("tr");
        if (!k.id || !zeile) { Meldung.fehler("Aufgestellt seit", new Error("Kolonie ohne Nummer oder ohne Zeile „Formicarium“")); continue; }
        const a = angabe(alle.find((x) => x.id === k.id), beginn, letzter, tick);
        if (a) zeile.after(Dom.bau("tr", { class: "myr-aufgestellt" }, Dom.bau("td", {}, "Aufgestellt: "), Dom.bau("td", {}, Ui.tip(Dom.bau("span", {}, a.text), a.tip))));
      }
    }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/aufgestellt.js", err); }
// bereiche/aufzeichnung.js
try {
(() => {
  const GRUPPE = { reiter: "daten", gruppe: "Je Tick aufzeichnen" }, GELEGENHEIT = { reiter: "daten", gruppe: "Bei Gelegenheit aufzeichnen" };
  const FRUEH = 10; // vor allen Anzeigen: Die bauen Tabellen um
  const { melde } = Messen;
  const seitentick = () => {
    const t = Zeit.geladen === null || !Seite.angemeldet ? null : Zeit.tick(Zeit.geladen);
    return t && t.fertig ? t : null;
  };
  const HALTBAR = 120000;
  const merkzettel = (name) => ({
    lies() {
      try {
        const l = JSON.parse(sessionStorage.getItem(name) || "[]"), jetzt = Date.now();
        return Array.isArray(l) ? l.filter((x) => x && jetzt >= x.t && jetzt - x.t <= HALTBAR) : [];
      } catch { return []; }
    },
    setze(liste) { try { if (liste.length) sessionStorage.setItem(name, JSON.stringify(liste)); else sessionStorage.removeItem(name); } catch { /* ohne Speicher geht nur der Weg ohne Neuladen */ } }
  });
  const beimAbschicken = (fn) => {
    let klick = null;
    const horch = (ev) => {
      const ziel = ev.target, form = ziel && ziel.closest ? ziel.closest("form") : null;
      if (!form) return;
      if (ev.type === "click") {
        const knopf = ziel.closest("input[type='submit'],input[type='image'],button");
        if (!knopf || knopf.type === "button") return;
        klick = { form, um: Date.now() };
        lauf(form, knopf);
      } else if (klick && klick.form === form && Date.now() - klick.um < 1000) klick = null;
      else lauf(form, ev.submitter);
    };
    const lauf = (form, knopf) => { try { fn(form, knopf); } catch (err) { Meldung.fehler("Aufzeichnung beim Abschicken", err); } };
    document.addEventListener("click", horch, true);
    document.addEventListener("submit", horch, true);
  };
  const feldwert = (form, name) => { const e = Dom.eins("[name='" + name + "']", form); return e ? String(e.value).trim() : ""; };
  const ENTWICKLUNG = ["arbeiterinnen", "eier", "larven", "puppen", "punkte"];
  const entwicklung = (k, tick) => {
    const vor = Reihen.lies("kolonie", { id: k.id, ab: tick.nr - 7 * 1440, bis: tick.nr - 1 }).pop();
    if (!vor) return;
    const stunden = (tick.nr - vor.tick) / 60;
    for (const feld of ENTWICKLUNG) {
      if (k[feld] === null || vor.werte[feld] === null || !k.zellen[feld]) continue;
      const je = (k[feld] - vor.werte[feld]) / stunden;
      const text = (je < 0 ? "" : "+") + Format.dez(je, 1).replace(",0", "") + " je Stunde" + (tick.nr - vor.tick > tick.minuten ? " (Ø über " + Format.dez(stunden, 1).replace(",0", "") + " h)" : "");
      if (feld === "punkte") k.zellen[feld].title = text; else Ui.tip(k.zellen[feld], text);
    }
  };
  Register.funktion({
    schluessel: "rec_kolonien", ...GRUPPE,
    titel: "Kolonien", kurz: "Arbeiterinnen, Brut, Punkte, Hunger; beim Öffnen der Übersicht",
    mehr: "Hält beim Öffnen der Formicarien-Übersicht einmal je Tick jede Kolonie fest: Königinnen, Arbeiterinnen, Brut, Punkte, Nest, Formicarium und Hunger. Daraus entstehen die Kurven im Verlauf und der Zuwachs. "
      + "In der Übersicht nennt der Tooltip an den Zahlen, wie viele es seit der letzten Messung je Stunde mehr oder weniger wurden. Kein zusätzlicher Abruf. Gleich nach dem Tickwechsel rechnet das Spiel noch, dann wird nichts festgehalten.",
    marken: [["daten", "ca. 35 B je Kolonie und Tick"]], seiten: ["uebersicht"], rang: FRUEH, alt: "eba_enable_formi_statistic",
    start() {
      const tick = seitentick();
      Messen.kolonien(document, tick).forEach((k) => entwicklung(k, tick));
    }
  });
  Register.funktion({
    schluessel: "rec_futter", ...GRUPPE,
    titel: "Futter, Ausbruchschutz, Belegung", kurz: "aus der Detailansicht",
    mehr: "Hält je Tick und Kolonie fest, was im Formicarium liegt, wie gut der Ausbruchschutz ist und wie voll Nest und Formicarium sind. Diese Werte stehen nur in der Einzelansicht: Beim ersten Öffnen der Übersicht nach einem Tick holt Myrmidon sie im Hintergrund, eine Kolonie nach der anderen. "
      + "Hast du die Einzelansicht in diesem Tick schon geöffnet, entfällt der Abruf. Der Ausbruchschutz in der Übersicht kommt aus dieser Aufzeichnung.",
    unter: "rec_kolonien", braucht: ["rec_kolonien"],
    marken: [["abruf", "1 Abruf je Kolonie und Tick"], ["daten", "größter Anteil"]], seiten: ["uebersicht", "kolonie"], rang: FRUEH + 1, alt: "eba_enable_food_snapshot",
    start() {
      if (Seite.art === "kolonie") {
        const tick = seitentick(), k = tick && LeseKolonie(document);
        if (!tick) return;
        if (!k || !k.id) { melde("Futter und Ausbruchschutz aufzeichnen", "Einzelansicht nicht lesbar"); return; }
        if (!Reihen.hat("detail", tick.nr, k.id)) Messen.detail(k, tick);
        return;
      }
      for (const { id, el } of LeseUebersicht(document) || []) {
        if (!id) continue;
        const link = Dom.alle("a[href*='cat=9']", el).map((a) => new URL(a.getAttribute("href"), location.href)).find((u) => u.origin === location.origin && u.searchParams.get("id") === id);
        Abruf.jeTick({
          id: "detail:" + id, titel: "Futter und Ausbruchschutz", pfad: link ? link.pathname + link.search : "/ameisenzimmer.php?cat=9&id=" + id,
          wenn: (tick) => !Reihen.hat("detail", tick.nr, id),
          dann(doc, tick) {
            const k = LeseKolonie(doc);
            if (!k || k.id !== id) throw new Error("Einzelansicht nicht lesbar");
            return Messen.detail(k, tick);
          }
        });
      }
    },
    zustand() {
      const { nr } = Zeit.tick(), da = Reihen.kolonien().filter((k) => k.aktiv), n = da.filter((k) => Reihen.hat("detail", nr, k.id)).length;
      return { text: da.length ? n + " von " + da.length + " Kolonien in diesem Tick" : "noch keine Kolonie bekannt", art: da.length && n === da.length ? "gut" : "" };
    }
  });
  Register.funktion({
    schluessel: "rec_konto", ...GRUPPE,
    titel: "Geld, Punkte, Ticklänge", kurz: "von jeder Seite",
    mehr: "Hält einmal je Tick fest, wie viel Geld und wie viele Punkte du hast (steht oben auf jeder Seite), und wie lange das Spiel für den Tick gerechnet hat. Die Ticklänge steht nur in der Serverstatistik und wird einmal je Tick geholt. "
      + "Sie hilft auch, das Ende der Berechnung genauer zu treffen.",
    marken: [["abruf", "1 Abruf je Tick"]], seiten: "*", rang: FRUEH, alt: "eba_enable_global_statistic",
    start() {
      const tick = seitentick();
      if (tick) Messen.konto(document, tick);
      Abruf.jeTick({
        id: "tickdauer", titel: "Ticklänge", pfad: "/stats.php?s=serverstats", offen: Seite.art === "statistik-server",
        wenn({ nr }) {
          const da = Reihen.letzte("konto", null, 1)[0], ms = da && da.tick === nr ? da.werte.tickdauer : null;
          if (ms) Zeit.setzeTickdauer(ms);
          return !ms;
        },
        dann: Messen.tickdauer
      });
    }
  });
  Register.funktion({
    schluessel: "rec_lager", ...GRUPPE,
    titel: "Lagerbestand", kurz: "Futter, Zubehör, Behausungen, Möbel, Ameisen",
    mehr: "Hält einmal je Tick den ganzen Lagerbestand fest. Öffnest du das Lager selbst, wird die offene Seite gelesen, sonst kommt sie mit einem Abruf im Hintergrund. Das Inventar in der Seitenleiste nutzt denselben Abruf.",
    marken: [["abruf", "1 Abruf je Tick"]], seiten: "*", rang: FRUEH, alt: "eba_enable_stock_history",
    start() {
      Abruf.jeTick({
        id: "lager", titel: "Lager", pfad: "/ameisenzimmer.php?cat=2", offen: Seite.art === "lager",
        wenn: (tick) => !Messen.hatLager(tick),
        dann: Messen.lager
      });
    }
  });
  let raum = "alles";
  const preisDiagramme = (a) => {
    const alt = Dom.eins(".myr-preise");
    const { seit, bis } = Verlauf.spanne(raum), messungen = new Map(a.preise.map((p) => [p.art, []]));
    for (const { tick, werte } of Reihen.lies("preise", { ab: Math.ceil(seit / 60000), bis: Math.floor(bis / 60000) })) {
      for (const [art, liste] of messungen) if (werte[art] != null) liste.push([tick * 60000, werte[art]]);
    }
    const kaesten = [...messungen].map(([art, punkte]) => {
      const werte = punkte.map((p) => p[1]), von = Math.min(...werte), hoch = Math.max(...werte);
      return Verlauf.diagramm({
        titel: art, hoehe: 170, daten: () => ({ reihen: [{ name: "", punkte }], text: Format.euro }),
        leer: punkte.length ? "Erst eine Messung: " + Format.euro(von) + " am " + Zeit.text(punkte[0][0]) + "." : "Im gewählten Zeitraum noch keine Messung.",
        unten: () => (punkte.length ? "min. " + Format.euro(von) + " · max. " + Format.euro(hoch) + " · Spanne: " + Format.euro(hoch - von) : null)
      });
    });
    const neu = Dom.bau("div", { class: "myr-seite myr-preise" }, Dom.bau("h3", { class: "myr-h" }, "Preisverlauf (eigene Messungen)"),
      Verlauf.zeitraum(raum, (r) => { raum = r; Beobachter.still(() => preisDiagramme(a)); }), Dom.bau("div", { class: "myr-preisraster" }, kaesten));
    if (alt) alt.replaceWith(neu); else a.tabelle.after(neu);
  };
  Register.funktion({
    schluessel: "rec_preise", ...GRUPPE,
    titel: "Ankaufspreise", kurz: "mit Diagrammen im Ankauf",
    mehr: "Hält fest, was der Ameisenshop für Königinnen bezahlt: bei jedem Abruf für „Ankaufspreise im Menü“ und immer, wenn du die Seite „Ankauf“ selbst öffnest. Eigene Abrufe gibt es nicht; ohne die Menüpreise wächst die Reihe also nur mit deinen Besuchen. "
      + "Unter der Kurstabelle erscheint je Art ein Diagramm mit Minimum, Maximum und Spanne.",
    hinweis: ["ankauf_menue"], seiten: ["ankauf"], rang: FRUEH, alt: "eba_enable_shop_price_history",
    start() {
      const a = Messen.preise(document, seitentick());
      if (a) preisDiagramme(a);
    },
    erneut() {
      if (Dom.eins(".myr-preise")) return;
      const a = LeseAnkauf(document);
      if (a && a.preise && a.preise.length) preisDiagramme(a);
    },
    zustand: () => (Option.an("ankauf_menue") ? { text: "stündlich mit den Menüpreisen, sonst beim Öffnen der Seite „Ankauf“" } : { text: "nur beim Öffnen der Seite „Ankauf“, denn die Menüpreise sind aus", art: "warn" })
  });
  const WECHSEL = ["sorte", "menge", "status", "groesse"];
  const zuchtZettel = merkzettel("myr-zucht");
  const schreibeWechsel = (boxen, tick, absicht) => {
    const bisher = new Map();
    const merke = (box, w) => bisher.set(box, JSON.stringify(WECHSEL.map((f) => w[f])));
    for (const b of boxen) { const z = Reihen.letzte("zucht", b.box, 1)[0]; if (z && z.bis === tick.nr) merke(b.box, z.werte); }
    for (const { werte } of Reihen.lies("zucht.wechsel", { ab: tick.beginn })) merke(String(werte.box), werte);
    const neu = [];
    for (const b of boxen) {
      const w = Messen.werteVon(b, WECHSEL), aktion = absicht && absicht.box === b.box ? absicht.aktion : null;
      if (WECHSEL.some((f) => w[f] === null)) continue;
      const da = bisher.get(b.box), anders = da !== undefined && da !== JSON.stringify(WECHSEL.map((f) => w[f]));
      if (anders || (da === undefined && aktion)) neu.push({ zeit: Zeit.geladen, werte: { box: b.box, ...w, aktion } });
    }
    if (neu.length) Reihen.schreibe("zucht.wechsel", neu);
  };
  Register.funktion({
    schluessel: "rec_zucht", ...GRUPPE,
    titel: "Futtertierzucht", kurz: "Anzahl und Status je Box",
    mehr: "Hält je Tick und Zuchtbox fest: Futtertier, Behälter, Anzahl, Platzverbrauch, Status und den Vorrat im Lager. Öffnest du die Seite Futtertierzucht selbst, wird sie direkt gelesen; ändert sich im selben Tick etwas, etwa durch + oder −, kommt das dazu. "
      + "Sonst wird sie einmal je Tick im Hintergrund geholt, auch wenn gerade keine Zucht aufgestellt ist.",
    marken: [["abruf", "1 Abruf je Tick"]], seiten: "*", rang: FRUEH, alt: "eba_enable_zucht_log",
    start() {
      const hier = Seite.art === "zucht", tick = hier ? seitentick() : null;
      if (hier) {
        const absicht = zuchtZettel.lies()[0] || null;
        zuchtZettel.setze([]);
        beimAbschicken((form, knopf) => {
          const aktion = feldwert(form, "action"), kachel = form.closest("[id='shopitem']"), box = feldwert(form, "boxid") || (kachel ? feldwert(kachel, "boxid") : "");
          if (!aktion || !/^\d+$/.test(box)) return;
          const wort = aktion === "changeamount" && knopf ? { add: "plus", remove: "minus" }[knopf.name] : null, menge = feldwert(form, "amount").replace(/[\s:]+/g, "");
          zuchtZettel.setze(wort ? [{ box, aktion: menge ? wort + ":" + menge : wort, t: Date.now() }] : []);
        });
        const boxen = LeseZucht(document);
        if (!boxen) melde("Futtertierzucht aufzeichnen", "Seite nicht erkannt");
        if (boxen && tick) {
          schreibeWechsel(boxen, tick, absicht);
          Messen.zucht(boxen, tick);
          if (tick.nr === Zeit.tick().nr) Abruf.hakeAb("zucht");
          return;
        }
      }
      Abruf.jeTick({ id: "zucht", titel: "Futtertierzucht", pfad: "/ameisenzimmer.php?cat=8", dann: (doc, t) => { Messen.zucht(LeseZucht(doc) || [], t); } });
    }
  });
  const futterZettel = merkzettel("myr-fuetterung");
  const glatt = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();
  const bestaetigungen = () => {
    const texte = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), stuecke = [];
    while (texte.nextNode()) if (!/^(SCRIPT|STYLE)$/.test(texte.currentNode.parentNode.nodeName)) stuecke.push(texte.currentNode.nodeValue);
    return [...stuecke.join(" ").replace(/\s+/g, " ").matchAll(/(?:^|\s)(\d+(?:[.,]\d+)?)\s?g\s+([^|<>]{1,80}?)\s+gefüttert/g)]
      .map((m) => ({ sorte: m[2].trim(), gramm: Number(m[1].replace(",", ".")) }));
  };
  const pruefeFuetterung = (neuGeladen) => {
    const alle = futterZettel.lies();
    if (!alle.length || !Zeit.sicher()) return;
    const k = LeseKolonie(document);
    if (!k || !k.id || !k.futter) return; // das Spiel baut gerade um
    const offene = alle.filter((x) => x.kolonie === k.id), andere = alle.filter((x) => x.kolonie !== k.id);
    if (!offene.length) return;
    const nummern = k.futter.map((f) => f.posten).filter(Boolean), vorher = offene[0].vorher, zeilen = [];
    for (const f of vorher ? k.futter.filter((x) => x.posten && !vorher.includes(x.posten)).sort((x, y) => x.posten - y.posten) : []) {
      const i = offene.findIndex((x) => glatt(x.sorte) === glatt(f.name));
      if (i >= 0) zeilen.push({ sorte: f.name, gramm: offene.splice(i, 1)[0].menge, posten: f.posten });
    }
    if (neuGeladen) {
      const meldungen = bestaetigungen(), m = meldungen[meldungen.length - 1];
      if (m && !zeilen.length) zeilen.push({ ...m, posten: null });
      else if (m && zeilen.length === 1 && glatt(m.sorte) === glatt(zeilen[0].sorte)) zeilen[0].gramm = m.gramm;
    }
    const zeit = neuGeladen && Zeit.geladen !== null ? Zeit.geladen : Zeit.jetzt();
    if (zeilen.length) Reihen.schreibe("fuetterung", zeilen.map((w) => ({ zeit, werte: { kolonie: k.id, ...w } })));
    if (neuGeladen) futterZettel.setze(andere);
    else if (zeilen.length) futterZettel.setze([...andere, ...offene.map((x) => ({ ...x, vorher: nummern }))]);
  };
  Register.funktion({
    schluessel: "rec_fuetterung", ...GELEGENHEIT,
    titel: "Fütterungen", kurz: "was du selbst fütterst",
    mehr: "Schreibt jede Fütterung in der Einzelansicht mit: Zeit, Kolonie, Futter und Gramm, egal ob mit dem Knopf oder mit den Tasten z und p. Nur wenn das Spiel sie bestätigt hat; reicht der Vorrat nicht, wird nichts notiert. "
      + "Die Fütterungen stehen im Verlauf bei der Kolonie. Kein zusätzlicher Abruf.",
    seiten: ["kolonie"], rang: FRUEH, alt: "eba_enable_feed_log",
    start() {
      pruefeFuetterung(true);
      beimAbschicken((form) => {
        if (feldwert(form, "action") !== "addfood") return;
        const wahl = Dom.eins("select[name='foodid']", form), eintrag = wahl && wahl.selectedOptions[0], kolonie = feldwert(form, "id");
        if (!eintrag || !/^\d+$/.test(kolonie)) { melde("Fütterung aufzeichnen", "Formular nicht lesbar"); return; }
        const k = LeseKolonie(document);
        futterZettel.setze([...futterZettel.lies(), { kolonie, sorte: Dom.text(eintrag).replace(/\s*\(max[^)]*\)\s*$/, ""), menge: Number(feldwert(form, "amount").replace(",", ".")) || null,
          vorher: k && k.futter ? k.futter.map((f) => f.posten).filter(Boolean) : null, t: Date.now() }]);
      });
    },
    erneut() { pruefeFuetterung(false); }
  });
  Register.funktion({
    schluessel: "rec_suche", ...GELEGENHEIT,
    titel: "Suchergebnisse", kurz: "Futter- und Ameisensuchen",
    mehr: "Das Spiel zeigt nur die letzten zehn Ergebnisse jeder Suche. Öffnest du die Seite mit den Ergebnissen, werden sie dauerhaft gespeichert, jedes einmal und mit der Zeit aus der Liste. "
      + "Wer länger nicht nachsieht, verliert Ergebnisse. Ansehen lassen sie sich mit „Ältere Suchergebnisse zeigen“ und im Verlauf.",
    seiten: ["suche-ergebnis"], rang: FRUEH, alt: "eba_enable_search_statistic",
    start() {
      const wo = "Suchergebnisse aufzeichnen", s = LeseSuche(document);
      if (!s || !s.ergebnisse) { melde(wo, "keine Ergebnisliste gefunden"); return; }
      if (s.fehlt.length) melde(wo, "nicht lesbar: " + s.fehlt.join(", "));
      for (const suche of ["ameisen", "futter"]) {
        const liste = s.ergebnisse[suche] || [], lesbar = liste.filter((e) => e.zeit !== null && e.text);
        if (lesbar.length < liste.length) melde(wo, "Zeile ohne Zeit oder Text");
        if (lesbar.length) Reihen.schreibe("funde", lesbar.map((e) => ({ zeit: e.zeit, werte: { suche, text: e.text } })));
      }
    }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/aufzeichnung.js", err); }
// bereiche/aussehen.js
try {
(() => {
  const EIGEN = ".myr-seite *,.myr-block *,.myr-zuchtrechner *,[class*=myr-]";
  const KNOPF = "#fix input:is([type=submit],[type=button],[type=reset])";
  const LINK = "#main a:where(:not(" + EIGEN + "))";
  const LINKKNOPF = "#main :is(#group>center>a[href*='cat=9'],.myr-verlauf-link>a,#shopitem td>center>a[href*='loc=create'],#shopitem a[href*='loc=backtolager'])";
  const ERNST = ":is([value^='Lösch'],[name=backtolager])";
  const MARKT = "#main table.liste:has(a[href*='action=show'][href*='sort='])", AMEISEN = MARKT + ":has(a[href*='showants'][href*='sort='])", SONSTIGES = MARKT + ":has(a[href*='showitems'][href*='sort='])";
  const POST = "#main table.liste:has(input[name=checkall])";
  const KOLONIE = "#main #shopitem>table>tbody>tr:has(>td:nth-child(2)>center>table.liste):has(>td:nth-child(3):last-child>:is(#group,table.inner))>td";
  const CSS = `
/* ---- Grundlage ---- */
#fix{position:relative}
#main,#status{color-scheme:dark;accent-color:var(--m-akzent)}
#main{color:var(--m-text);font-size:13px;line-height:1.5}
#main table{font-variant-numeric:tabular-nums}
#main font[color=red]{color:var(--m-schlecht)}
#main hr{background:var(--m-linie)}
#fix :is(a,input,select,textarea,summary):focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}

/* ---- Links ---- */
${LINK},#status a:not([style],[class*=myr-]){color:var(--m-link);text-decoration:underline;text-decoration-color:rgba(143,227,164,.4);text-underline-offset:3px}
${LINK}:hover,#status a:hover{color:#fff;text-decoration-color:currentColor}
${LINK}:has(>img:only-child){text-decoration:none}
#main a.tooltip[href$="#"]{color:inherit;text-decoration:underline dotted rgba(156,201,168,.6);cursor:help}
#fix a.tooltip:hover span{padding:7px 10px;border:1px solid var(--m-akzent);border-radius:5px;background:var(--m-tief);color:var(--m-text);
  font-size:12px;font-weight:normal;line-height:1.45;white-space:normal;box-shadow:0 3px 14px rgba(0,0,0,.55)}
${LINKKNOPF}{display:inline-block;margin:8px 4px 0;padding:4px 12px;border:1px solid var(--m-akzent);border-radius:4px;color:var(--m-text);text-decoration:none}
${LINKKNOPF}:hover{background:var(--m-linie);color:#fff}
#main .myr-verlauf-link{display:inline-block}
#fix #main #shopitem a[href*="loc=backtolager"]{border-color:var(--m-schlecht);color:var(--m-schlecht)}
#fix #main #shopitem a[href*="loc=backtolager"]:hover{background:#4a1d17;color:#fff}

/* ---- Kopf, Hauptmenü, Fuß ---- */
#menu li>a:hover{text-decoration:none;background-color:rgba(42,106,58,.75)}
#menu li>a[data-myr-hier]{font-weight:bold;background-color:var(--m-flaeche);box-shadow:inset 0 -3px var(--m-akzent)}
#footer,#footer a{color:var(--m-leise)!important;font-size:12px}

/* ---- Menü links, dazu passend der Myrmidon-Block ---- */
#main table.shop,#main .myr-block{border-color:var(--m-linie)!important}
#shopmenu{padding:10px;font-size:13px}
#main .shop hr{margin:0 0 4px}
#main #shopmenucats{width:auto!important}
#main #shopmenucats br{display:none}
#main #shopmenucats a{height:auto;margin:0;padding:6px 10px;border:0;border-radius:4px;font-size:13px;line-height:1.4}
#main #shopmenucats a,#main .myr-block-links a{color:var(--m-text);text-decoration:none}
#main #shopmenucats a:hover,#main .myr-block-links a:hover{background:var(--m-linie);color:#fff;text-decoration:none}
#main #shopmenucats a:is([data-myr-hier],:has(>b)),#main .myr-block-links a[aria-current]{background:var(--m-flaeche);color:var(--m-link);font-weight:bold}

/* ---- Überschriften ---- */
#main :is(h2,h3){color:#fff;font-weight:bold;line-height:1.3}
#main h2:not(.myr-titel){font-size:20px}
#main h3:not(.myr-h){margin:0 0 10px;font-size:17px}
#main #shopitem h3{margin:0 0 4px;font-size:15px}
#main center:has(>h3:only-child)+br{display:none}
#main #shopitem :is(td,form,td>center)>b:first-of-type,#main #shopitem>b:first-child{color:#fff;font-size:14px}
#main #shopitem #group b:first-of-type,#main table.liste b{font-size:inherit}
#main #text>b:has(+p),#main p>b:has(+br:last-child):not(#shopitem *),#main #text>center>b:first-child{color:var(--m-link);font-size:14px}

/* ---- Karten ---- */
#main #shopitem{box-sizing:border-box;padding:14px 16px;border:1px solid var(--m-linie)!important;border-radius:8px;background:var(--m-flaeche)!important}
#main #shopitem:not([style*="width:5"],[style*="width: 5"]){width:100%!important;max-width:680px}
#main #shopitem:empty{display:none}
#main #shopitem #shopitem{border-radius:5px;background:var(--m-tief)!important}
#main #shopitem img:not([src*=percentbar],[src*=bullet],.percentImage){border-radius:4px}
#main #shopitem #text{padding:4px 0 0}
#main #shopitem td:has(>img:only-child)+td:has(>form){padding-left:12px}
#main #shopitem table.inner td:has(>span[id]:first-child){white-space:nowrap}
#main #shopitem table.inner table.inner td:first-child,#main #shopitem[data-formi=stats] table.inner td:first-child{padding-right:10px;color:var(--m-leise);white-space:nowrap}
#main a[href*="formiup="]{display:block;float:right;position:relative;z-index:1;margin:4px 4px -30px 0;padding:8px;border-radius:4px}
#main a[href*="formiup="]:hover{background:var(--m-linie)}
#main a[href*="formiup="] img{display:block;float:none!important}

/* ---- Tabellen ---- */
#main table.liste{border:1px solid var(--m-linie)!important;border-collapse:collapse;font:inherit;font-variant-numeric:tabular-nums}
#main table.liste>tbody>tr{border:0;border-top:1px solid #1d4a2a;background:var(--m-flaeche)}
#main table.liste>tbody>tr.color2{background:var(--m-flaeche2)}
#main table.liste>tbody>tr.markplayer{background:#1f5c2d}
table.liste>tbody>tr>td{padding:4px 8px;vertical-align:middle}
#main table.liste>tbody>tr:is(.liste,:not([class]):first-child:not(:only-child),:has(input[name=checkall])){background:#1c5a2d;color:#fff;font-weight:bold}
#main table.liste>tbody>tr:is(.liste,:not([class]):first-child) a{color:#fff}
#main table.liste td[data-myr-spalte=zahl],#main table.liste td[data-myr-spalte=zahl]>center{text-align:right!important}
#main table.liste td[data-myr-spalte=text],#main table.liste td[data-myr-spalte=text]>center{text-align:left!important}
#main table.liste .myr-minmax-kopf>th{padding:4px 8px;background:#1c5a2d;color:#fff;font-size:inherit;font-weight:bold}
#main #shopitem table.liste{border:0!important}
#main #shopitem table.liste>tbody>tr:not(.liste){background:none}
#main #shopitem table.liste>tbody>tr:first-child{border-top:0}
#main center>table:not([class])>tbody>tr:has(>td+td[style*="right"]:last-child)>td{padding:3px 8px;border-top:1px solid #1d4a2a}
#main center>table:not([class])>tbody>tr>td:first-child:has(>b:only-child):has(+td:empty:last-child){padding:3px 8px;color:var(--m-link);font-size:14px}

/* ---- Knöpfe und Felder ---- */
${KNOPF},#main #filechooser{appearance:none;box-sizing:border-box;min-height:30px;margin:2px 0;padding:4px 14px;border:1px solid var(--m-akzent);border-radius:4px;background:var(--m-linie);color:#fff;
  font:13px/1.4 Verdana,Arial,sans-serif;cursor:pointer;vertical-align:middle}
${KNOPF}:hover{border-color:var(--m-link);background:#337f46}
${KNOPF}${ERNST}{border-color:var(--m-schlecht);background:none;color:var(--m-schlecht)}
${KNOPF}${ERNST}:hover{background:#4a1d17;color:#fff}
${KNOPF}:disabled{border-color:var(--m-linie);background:none;color:var(--m-leise);cursor:default}
#main table.liste input[type=submit]{min-height:26px;margin:0;padding:2px 10px}
#fix :is(input:is([type=text],[type=password],[type=number],[type=email],:not([type])),select,textarea):where(:not(${EIGEN})){box-sizing:border-box;margin:2px 0;padding:4px 8px;
  border:1px solid var(--m-rand);border-radius:4px;background-color:var(--m-tief);color:var(--m-text);font:13px/1.4 Verdana,Arial,sans-serif;vertical-align:middle}
#fix :is(input:is([type=text],[type=password],[type=number],[type=email],:not([type])),select):where(:not(${EIGEN})){min-height:30px}
#main select{max-width:100%}
#main select[name=foodid]{width:290px!important}
#main input[name=amount]{width:72px!important}
#main input:is([type=checkbox],[type=radio]):where(:not(${EIGEN})){width:16px;height:16px;margin:2px;vertical-align:middle}

/* ---- Meldungen des Spiels ---- */
#fix :is(#message,#error),#main .eba-notice{box-sizing:border-box;padding:9px 14px;border:1px solid var(--m-linie);border-left:4px solid var(--m-merk);border-radius:4px;background:var(--m-grund);color:#fff;
  font-size:13px;font-weight:bold;line-height:1.45;text-align:left}

@media (hover:hover){#main table.liste>tbody>tr:is([class*=color],.markplayer):hover{background:#245c33}}
/* Nur unter der Maus: Sonst blendet jede Seite beim Laden sichtbar vom alten zum neuen Aussehen über */
@media (prefers-reduced-motion:no-preference){
 #menu li>a:hover,#main a:hover,#fix input:hover,#main table.liste>tbody>tr:hover{transition:background-color .12s,border-color .12s,color .12s}
}

@media (min-width:960px){
 #status{height:147px;padding-top:28px}
 #status>:is(table,form>table){padding:6px 8px;border:1px solid var(--m-linie);border-radius:6px;background:rgba(14,36,21,.9);line-height:1.4}
 #status td>br:first-child{display:none}
 #main td:has(>table.shop){width:200px}
 #main table.shop,#main .myr-block:not(.myr-quer){width:186px;border-radius:6px;background:var(--m-flaeche2)}
 #main .myr-block:not(.myr-quer){font-size:13px}
 #main .myr-block-links a{padding:6px 10px;border-radius:4px}
 #main .myr-block:not(.myr-quer) .myr-block-links{padding:0 3px}
 #main #shopinfo{padding:0 5px}
 /* Gleiche Spalten in allen Kolonien und Zuchtboxen untereinander */
 ${KOLONIE}:first-child{width:156px}
 ${KOLONIE}:nth-child(2){width:168px}
 ${KOLONIE}:nth-child(2) table.liste{width:100%}
 ${KOLONIE}:nth-child(3){width:auto!important;padding-left:8px}
 #main #shopitem td>#group{padding:0}
 /* Eine Kolonie soll nicht viel höher werden als im Original, sonst passen weniger auf den Bildschirm */
 ${KOLONIE}{line-height:1.3}
 ${KOLONIE} table.liste>tbody>tr>td{padding-top:2px;padding-bottom:2px}
 ${KOLONIE} :is(#group>center>a[href*='cat=9'],.myr-verlauf-link>a){margin-top:3px;padding-top:2px;padding-bottom:2px}
 #main #shopitem:has(>table>tbody>tr>td:nth-child(2)>center>table.liste){padding:8px 14px}
 ${MARKT}{white-space:nowrap}
 #main #shopitem table.liste td.liste:first-child{white-space:nowrap}
 /* Meldungen stehen im Kopf neben dem Kasten mit Geld und Punkten; so rutscht der Inhalt darunter nicht */
 #fix :is(#message,#error){position:absolute;z-index:101;right:292px;bottom:calc(100% - 168px);width:max-content;max-width:380px;box-shadow:0 3px 14px rgba(0,0,0,.55)}
 #main :is(#message,center:has(>#error:only-child),#error)+br{display:none}
}

/* ---- Handy: ergänzt das Layout des Spiels ---- */
@media (max-width:959px){
 #menu #mainmenu li>a{display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:42px;padding:4px 2px;border-color:var(--m-linie);background:var(--m-flaeche)}
 #menu #mainmenu li>a[data-myr-hier]{border-color:var(--m-akzent);color:var(--m-link);font-weight:normal}
 #status td a:not([class*=myr-]){display:inline-block;margin:-5px 0;padding:11px 0}
 #shopmenu{padding:2px 4px 4px;font-size:14px}
 #main #shopmenucats a{display:inline-flex;align-items:center;box-sizing:border-box;min-height:40px;margin:3px 5px 3px 2px;padding:6px 13px;border:1px solid var(--m-linie);border-radius:20px;background:rgba(0,0,0,.25)}
 #main .myr-block-links a{border-color:var(--m-linie)}
 #main #shopmenucats a:is([data-myr-hier],:has(>b)),#main .myr-block-links a[aria-current]{border-color:var(--m-akzent);background:var(--m-flaeche)}
 ${KNOPF},#main table.liste input[type=submit]{min-height:40px;font-size:15px}
 #fix :is(input:is([type=text],[type=password],[type=number],[type=email],:not([type])),select,textarea):where(:not(${EIGEN})){min-height:42px;font-size:16px}
 ${LINKKNOPF}{padding:9px 14px}
 #main a[href*="formiup="]{padding:14px;margin-bottom:-42px}
 #main :is(table.liste td,td[width])>a:only-of-type:where(:not(.tooltip,${EIGEN})){display:inline-block;padding:10px 0}
 #main table.liste>tbody>tr>td{padding-left:4px;padding-right:4px}
 #main table.liste:has(.myr-anzahl)>tbody>tr>td{padding-left:2px;padding-right:2px}
 /* Eine Regel des Spiels für breite Kästen trifft auch den Tabellenkopf im Lager und stapelt ihn */
 #main table.liste>tbody>tr.liste>td{display:table-cell;padding-left:4px!important;text-align:left}
 #main table.liste>tbody>tr.liste b{font-size:12px}
 #main select.dropdown{width:100%!important}
 #main input[name=price_cent]{width:120px}
 #main #group input[name=amount]{width:56px!important}
 #main center>table:has(>tbody>tr>td>#shopitem){table-layout:fixed;width:100%}
 /* Das Spiel macht Tabellen zu Blöcken, die in sich rollen; ohne das bliebe rechts eine Lücke */
 #main table.liste>tbody{display:table;width:100%}
 #main input:is([type=checkbox],[type=radio]):where(:not(${EIGEN})){appearance:none;display:inline-grid;place-items:center;width:40px;height:40px;margin:0;border:0;background:none}
 #main input:is([type=checkbox],[type=radio]):where(:not(${EIGEN}))::before{content:"";box-sizing:border-box;width:20px;height:20px;border:1px solid var(--m-rand);border-radius:4px;background:var(--m-tief);color:var(--m-auf-akzent);font:bold 15px/18px Arial,sans-serif;text-align:center}
 #main input[type=radio]:where(:not(${EIGEN}))::before{border-radius:50%}
 #main input:is([type=checkbox],[type=radio]):checked:where(:not(${EIGEN}))::before{content:"\\2713";border-color:var(--m-akzent);background:var(--m-akzent)}
 #fix :is(#message,#error){width:auto;margin:6px 0}
}
/* Kleinanzeigen und Nachrichten in zwei Zeilen je Eintrag: Preis und Knopf bleiben im Bild, statt rechts hinauszurollen */
@media (max-width:599px){@supports (grid-template-columns:subgrid){
 ${MARKT},${POST}{width:100%}
 ${MARKT}>tbody,${POST}>tbody{display:grid}
 ${MARKT}>tbody{grid-template-columns:auto auto minmax(0,1fr) auto auto}
 ${SONSTIGES}>tbody{grid-template-columns:auto minmax(0,1fr) auto auto}
 ${POST}>tbody{grid-template-columns:auto minmax(0,1fr) auto 40px 34px}
 :is(${MARKT},${POST})>tbody>tr{display:grid;grid-template-columns:subgrid;grid-column:1/-1;align-items:center;padding:3px 0}
 :is(${MARKT},${POST})>tbody>tr>td{min-width:0!important;width:auto;padding-top:2px;padding-bottom:2px}
 ${MARKT}>tbody>tr[data-myr-linie]{border-top-color:var(--m-akzent)}
 ${MARKT}>tbody>tr[data-myr-linie]>td{border-top:0}
 ${MARKT}>tbody>tr>td:first-child{grid-area:1/1/2/-3;font-weight:bold}
 ${MARKT}>tbody>tr>td:nth-last-child(1){grid-area:1/-2/3/-1}
 ${AMEISEN}>tbody>tr>td:nth-child(5){grid-area:1/4;white-space:nowrap}
 ${AMEISEN}>tbody>tr>td:nth-child(6){grid-area:2/4;text-align:right!important}
 ${SONSTIGES}>tbody>tr>td:nth-child(3){grid-area:1/3;white-space:nowrap}
 ${SONSTIGES}>tbody>tr>td:nth-child(4){grid-area:2/3;white-space:nowrap}
 ${SONSTIGES}>tbody>tr>td:nth-child(5){grid-area:2/2}
 ${POST}>tbody>tr>td:nth-child(1){grid-area:1/1/3/2}
 ${POST}>tbody>tr>td:nth-child(3){grid-area:2/2/3/4}
 ${POST}>tbody>tr>td:nth-child(4){grid-area:1/3;color:inherit}
 ${POST}>tbody>tr>td:nth-child(5){grid-area:1/4/3/5;padding:0}
 ${POST}>tbody>tr>td:nth-child(6){grid-area:1/5/3/6}
 ${POST}>tbody>tr>td[colspan]{grid-area:1/1/2/-1}
}}
@media (max-width:379px){@supports (grid-template-columns:subgrid){
 ${POST}>tbody{grid-template-columns:auto minmax(0,1fr) min-content 40px 30px}
 ${AMEISEN}>tbody>tr>td:nth-child(4){grid-area:2/3/3/5}
 ${AMEISEN}>tbody>tr>td:nth-child(6){grid-area:3/3/4/5;text-align:left!important}
 ${AMEISEN}>tbody>tr>td:nth-child(7){grid-area:1/5/4/6}
}}
`;
  const setze = (el, name, wert) => { if (el.getAttribute(name) !== wert) el.setAttribute(name, wert); };
  const markiereMenue = () => {
    const hier = new URL(location.href), haupt = (p) => (p === "/" ? "/index.php" : p);
    Dom.alle("#menu li > a[href], #shopmenucats a[href]").forEach((a) => {
      const u = new URL(a.href, hier);
      if (u.origin !== hier.origin || haupt(u.pathname) !== haupt(hier.pathname)) return;
      if (a.closest("#menu li") || (u.searchParams.has("cat") && u.searchParams.get("cat") === hier.searchParams.get("cat"))) setze(a, "data-myr-hier", "");
    });
  };
  const ZAHL = /^[+\u2212±-]?\d[\d.,]*\s*(?:[€%gchs]|x)?$/;
  const markiereSpalten = () => Dom.alle("#main table.liste").forEach((t) => {
    const zeilen = [...t.rows].filter((r) => ![...r.cells].some((z) => z.colSpan > 1)), spalten = [];
    for (const r of zeilen) [...r.cells].forEach((z, i) => { if (!z.matches("[class*=myr-minmax]")) (spalten[i] = spalten[i] || []).push(z); });
    spalten.forEach((zellen) => {
      const texte = zellen.map(Dom.text), rumpf = texte.slice(ZAHL.test(texte[0]) ? 0 : 1).filter(Boolean);
      if (!rumpf.length) return;
      const art = rumpf.every((x) => ZAHL.test(x)) ? "zahl" : spalten.length > 2 ? "text" : null;
      if (art) zellen.forEach((z) => setze(z, "data-myr-spalte", art));
    });
  });
  Register.funktion({
    schluessel: "aussehen",
    titel: "Modernes Aussehen", kurz: "Karten, ruhige Tabellen, größere Knöpfe, Meldungen im Kopf",
    mehr: "Die Seiten des Spiels bekommen ein ruhigeres Aussehen: Kolonien, Forschung, Jobs und Suchorte als Karten, Tabellen mit rechtsbündigen Zahlen, größere Knöpfe und Felder, erkennbare Links. Im Menü ist die offene Seite hervorgehoben. "
      + "In den Kleinanzeigen bricht keine Zeile um, am Handy stehen Preis und Knopf immer im Bild. Meldungen des Spiels stehen am PC im Kopf der Seite und verschieben den Inhalt nicht mehr. Texte, Formulare und Reihenfolge bleiben, wie sie sind.",
    reiter: "oberflaeche", gruppe: "Aussehen", seiten: "*", alt: "eba_modify_gui",
    rang: 95,
    start() {
      Stil.laden();
      Dom.stil("myr-aussehen", CSS);
      markiereMenue();
      this.erneut();
    },
    erneut() { markiereSpalten(); }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/aussehen.js", err); }
// bereiche/forschung.js
try {
(() => {
  const SCHLUESSEL = "myr:geraet:forschung:" + Seite.server;
  const lade = () => {
    const leer = { zeit: null, aktion: null, gesamtpunkte: null, voll: false, stand: {}, laeuft: null, gezaehlt: {}, mindestens: {}, ablesungen: [] };
    try { return { ...leer, ...JSON.parse(Manager.lies(SCHLUESSEL, "{}")) }; } catch { return leer; }
  };
  const sichere = (g) => Manager.setze(SCHLUESSEL, JSON.stringify(g));
  const glatt = (s) => String(s || "").replace(/\(.*?\)/g, "").toLowerCase().replace(/[^a-zäöüß0-9]/g, "");
  const zweigVon = (a) => {
    const name = glatt(a.name), zweige = Forschung.alle();
    const vorn = zweige.filter((z) => name.startsWith(glatt(z.name))).sort((x, y) => glatt(y.name).length - glatt(x.name).length)[0];
    const hinten = zweige.filter((z) => z.name.includes(": ") && name.includes(glatt(z.name.split(": ")[1])));
    const bild = /research_(\w+)\.\w+$/.exec((Dom.eins("img", a.el) || { getAttribute: () => "" }).getAttribute("src") || "");
    const nachBild = (bild && Object.keys(Forschung.BILDER).find((id) => Forschung.BILDER[id] === bild[1])) || null, nachName = vorn ? vorn.id : hinten.length === 1 ? hinten[0].id : null;
    if (nachName && nachBild && nachName !== nachBild) return null;
    const z = Forschung.zweig(nachName || nachBild);
    return z && a.stufe >= 1 && a.stufe <= z.stufen.length ? z.id : null;
  };
  const zaehlerLage = (g) => ({ zaehler, anzahl }) => {
    if (zaehler === "punkte") return { ja: g.gesamtpunkte !== null && g.gesamtpunkte >= anzahl, nein: false };
    if (zaehler.startsWith("kolonie")) {
      const nah = Zeit.tick().minuten * 60000, gross = g.ablesungen.filter((a) => (a.kolonien[zaehler] || 0) >= anzahl);
      return { ja: gross.some((a) => Math.abs(a.zeit - g.zeit) <= nah) || (gross.some((a) => a.zeit <= g.zeit) && gross.some((a) => a.zeit >= g.zeit)), nein: false };
    }
    const bekannt = g.ablesungen.filter((a) => typeof a.zaehler[zaehler] === "number"), gleich = (a) => Boolean(g.aktion) && a.aktion === g.aktion;
    return { ja: bekannt.some((a) => (a.zeit <= g.zeit || gleich(a)) && a.zaehler[zaehler] >= anzahl), nein: bekannt.some((a) => (a.zeit >= g.zeit || gleich(a)) && a.zaehler[zaehler] < anzahl) };
  };
  const moegliche = (g, fertig) => {
    const zweige = Forschung.alle(), zaehler = zaehlerLage(g), m = {};
    const bedingungen = new Map(zweige.map((z) => [z.id, z.stufen.map((s, i) => Forschung.bedingungen(z.id, i + 1))]));
    for (const { id, stufen } of zweige) {
      const alle = [...new Array(stufen.length + 1).keys()];
      m[id] = id in g.stand ? [g.stand[id]] : fertig.has(id) ? [stufen.length] : alle.filter((n) => n >= (g.mindestens[id] || 0));
    }
    const sicher = (b) => (b.zweig ? Math.min(...m[b.zweig]) >= b.stufe : zaehler(b).ja);
    const nie = (b) => (b.zweig ? Math.max(...m[b.zweig]) < b.stufe : zaehler(b).nein);
    const kuerze = (id, passt) => { const vorher = m[id].length; m[id] = m[id].filter(passt); return m[id].length < vorher; };
    for (let weiter = true; weiter;) {
      weiter = false;
      for (const { id, stufen } of zweige) {
        const gelistet = id in g.stand, je = bedingungen.get(id);
        const bis = (n) => je.slice(0, n + (gelistet ? 1 : 0)).flat();
        if (kuerze(id, (n) => !bis(n).some(nie) && (gelistet || n === stufen.length || !je[n].every(sicher)))) weiter = true;
        if (!m[id].length) return null;
        for (const b of bis(Math.min(...m[id])).filter((x) => x.zweig)) if (kuerze(b.zweig, (n) => n >= b.stufe)) weiter = true;
        if (zweige.some((z) => !m[z.id].length)) return null;
      }
    }
    return m;
  };
  const schreibe = (g) => {
    if (g.zeit === null) return; // Forschungsseite noch nie gesehen
    const jetzt = Zustand.lies("forschung"), stufeJetzt = (id) => parseInt(jetzt[id], 10);
    const fertig = new Set(Forschung.alle().filter((z) => !(z.id in g.stand) && stufeJetzt(z.id) >= z.stufen.length).map((z) => z.id));
    const m = g.voll ? moegliche(g, fertig) : null;
    if (g.voll && !m) Meldung.fehler("Forschungsstufen passen nicht zusammen", new Error(JSON.stringify(g)));
    for (const { id, stufen } of Forschung.alle()) {
      const offen = (n) => n < stufen.length && Forschung.bedingungen(id, n + 1).some((b) => b.zweig in g.gezaehlt);
      const gesperrt = (n) => n + (n >= stufen.length || offen(n) ? "" : " gesperrt");
      let wert = jetzt[id] === undefined ? null : jetzt[id];
      if (id in g.gezaehlt) wert = String(g.gezaehlt[id]);
      else if (id in g.stand) wert = g.stand[id] + " moeglich";
      else if (!m) { if (/ gesperrt$/.test(wert || "")) wert = gesperrt(stufeJetzt(id)); } // nichts Neues bekannt
      else wert = m[id].length === 1 ? gesperrt(m[id][0]) : null;
      Zustand.setze("forschung", id, wert);
    }
  };
  const leseSeite = (g) => {
    const liste = LeseForschung(document);
    if (!liste) { Meldung.fehler("Forschung nicht lesbar", new Error("keine Forschungsseite")); return; }
    const stand = {}, unbekannt = [];
    let laeuft = null;
    for (const a of liste) {
      const id = zweigVon(a);
      if (!id || id in stand) { unbekannt.push(a.name + " (" + a.stufe + ")"); continue; }
      stand[id] = a.stufe - 1;
      if (!a.laeuft) continue;
      if (a.bis) laeuft = { id, stufe: a.stufe, bis: a.bis };
      else Meldung.fehler("Endzeit der laufenden Forschung", new Error("nicht lesbar: " + a.name));
    }
    const ueberschriften = Dom.mitText("#main b", /\(Stufe\s+\d+\)/).length;
    if (unbekannt.length || ueberschriften !== liste.length) Meldung.fehler("Forschung nicht erkannt", new Error(unbekannt.join(", ") || ueberschriften + " Überschriften, " + liste.length + " gelesen"));
    for (const [id, stufe] of Object.entries(g.gezaehlt)) g.mindestens[id] = Math.max(stufe, g.mindestens[id] || 0);
    Object.assign(g.mindestens, stand);
    const status = LeseStatus(document);
    Object.assign(g, { zeit: Zeit.geladen, aktion: status ? status.aktionBis : null, gesamtpunkte: status ? status.punkte : null, voll: !unbekannt.length && ueberschriften === liste.length, stand, laeuft, gezaehlt: {} });
    kuerzeAblesungen(g);
    schreibe(g);
    sichere(g);
  };
  const kuerzeAblesungen = (g) => {
    const a = g.ablesungen.sort((x, y) => x.zeit - y.zeit), t = g.zeit === null ? Infinity : g.zeit;
    g.ablesungen = [...new Set([a.filter((x) => x.zeit <= t).pop(), a.find((x) => x.zeit >= t), a[a.length - 1]])].filter(Boolean);
  };
  const leseProfil = (g) => {
    const p = LeseProfil(document);
    if (!p) { Meldung.fehler("Profil nicht lesbar", new Error("keine Profilseite")); return; }
    if (!p.eigen) return;
    const kaputt = p.fehlt.filter((f) => /^(zaehler\.|kolonien)/.test(f));
    if (kaputt.length) Meldung.fehler("Zähler im eigenen Profil", new Error(kaputt.join(", ")));
    const z = p.zaehler, gruppe = (k) => { const a = Arten.finde(k.art); return a ? a.gruppe : null; };
    const groesste = (passt) => Math.max(0, ...p.kolonien.filter(passt).map((k) => k.arbeiterinnen || 0));
    const status = LeseStatus(document);
    g.ablesungen.push({
      zeit: Zeit.geladen, aktion: status ? status.aktionBis : null,
      zaehler: { klos: z.toiletten, regale: z.regale, museum: z.sortiert, futtertiere: z.futtertiere, samen: z.samen, blaetter: z.blaetter },
      kolonien: { kolonie: groesste(() => true), "kolonie-einh": groesste((k) => gruppe(k) === 1), "kolonie-sued": groesste((k) => gruppe(k) === 2) }
    });
    kuerzeAblesungen(g);
    schreibe(g);
    sichere(g);
  };
  const pruefeLaufende = (g) => {
    const { id, stufe, bis } = g.laeuft;
    if (Zeit.geladen >= bis) { g.gezaehlt[id] = stufe; g.laeuft = null; schreibe(g); sichere(g); return; }
    const status = LeseStatus(document);
    if (!status || status.fehlt.includes("aktionBis")) return;
    if (status.aktionBis === null || Math.abs(status.aktionBis - bis) > 60000) { g.laeuft = null; sichere(g); }
  };
  Register.funktion({
    schluessel: "forschung_merken",
    titel: "Forschungsstufen merken", kurz: "für Forschungsbaum und Haltbarkeit in der Spielhilfe",
    mehr: "Liest mit, wenn du die Forschungsseite oder dein eigenes Profil öffnest, und merkt sich je Server, wie weit jeder Zweig erforscht ist. Der Forschungsbaum zeigt dann „fertig“, „möglich“ und „gesperrt“, "
      + "und die Haltbarkeit im Futter-Lexikon rechnet mit deiner Stufe. Läuft eine Forschung, zählt nach ihrem Ende die neue Stufe. Was sich nicht eindeutig sagen lässt, bleibt „unklar“; "
      + "oft hilft es, Forschungsseite und eigenes Profil zu öffnen, während dieselbe Aktion läuft. Es wird nichts zusätzlich abgerufen.",
    reiter: "aktionen", gruppe: "Jobs und Forschung", marken: [["daten", "speichert"]],
    seiten: "*", rang: 20, // vor forschung_stufe
    start() {
      if (!Seite.angemeldet || Zeit.geladen === null) return; // die fehlende Uhr meldet schon der Start
      const g = lade();
      if (g.laeuft) pruefeLaufende(g);
      if (Seite.art === "forschung") leseSeite(g);
      else if (Seite.art === "profil") leseProfil(g);
    }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/forschung.js", err); }
// bereiche/lager.js
try {
(() => {
  const hat = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const gemeldet = new Set();
  const melde = (wo, was) => { if (!gemeldet.has(wo + was)) { gemeldet.add(wo + was); Meldung.fehler(wo, new Error(was)); } };
  const lager = () => { const l = LeseLager(document); if (!l) melde("Lager", "Seite nicht erkannt"); return l; };
  const zeilenVon = (tabelle) => Dom.alle("tr", tabelle).slice(1);
  const ordne = (zeilen, sortiert) => {
    if (sortiert.some((z, i) => z !== zeilen[i])) sortiert[0].parentNode.append(...sortiert);
    sortiert.filter((z) => z.style.display !== "none").forEach((z, i) => { z.classList.toggle("color1", i % 2 === 0); z.classList.toggle("color2", i % 2 === 1); });
  };
  const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  Register.funktion({
    schluessel: "lager_ameisen",
    titel: "Ameisen im Lager zusammenfassen", kurz: "",
    mehr: "Gleiche Kolonien im Lager (Art, Königinnen, Arbeiterinnen und Nest) stehen nur einmal da, mit einer Spalte „Anzahl“, sortiert nach Art und Größe.",
    reiter: "ameisenzimmer", gruppe: "Lager", seiten: ["lager"], alt: "eba_enable_stock_filter",
    erneut() {
      const l = lager(), tabelle = l && l.tabellen.ameisen;
      if (!tabelle) return;
      if (!l.ameisen) { melde("Ameisen im Lager", "Zahl nicht lesbar"); return; }
      if (!l.ameisen.length) return;
      Dom.stil("myr-lager", "table.liste td.myr-anzahl{text-align:center}"
        + "@media (max-width:959px){table.liste:has(.myr-anzahl) td{padding-left:2px;padding-right:2px;font-size:11.5px;white-space:normal}}");
      const zeilen = zeilenVon(tabelle), kopf = Dom.eins("tr", tabelle);
      const sortiert = [...l.ameisen].sort((a, b) => text(a.art, b.art) || a.koeniginnen - b.koeniginnen || a.arbeiterinnen - b.arbeiterinnen || text(a.nest || "", b.nest || ""));
      const gleich = (a, b) => a.art === b.art && a.koeniginnen === b.koeniginnen && a.arbeiterinnen === b.arbeiterinnen && a.nest === b.nest;
      if (!Dom.eins(".myr-anzahl", kopf)) {
        kopf.append(Dom.bau("td", { class: "liste myr-anzahl" }, Dom.bau("b", {}, "Anzahl")));
        kopf.cells[0].style.minWidth = ""; // sonst wird die Tabelle mit der neuen Spalte zu breit
      }
      for (let i = 0, n; i < sortiert.length; i = n) {
        for (n = i + 1; n < sortiert.length && gleich(sortiert[i], sortiert[n]);) n++;
        sortiert.slice(i, n).forEach(({ el }, j) => {
          let zelle = Dom.eins(".myr-anzahl", el);
          if (!zelle) { zelle = Dom.bau("td", { class: "liste myr-anzahl" }); el.append(zelle); }
          zelle.textContent = j ? "" : String(n - i);
          el.style.display = j ? "none" : "";
        });
      }
      const dabei = sortiert.map((a) => a.el);
      ordne(zeilen, [...dabei, ...zeilen.filter((z) => !dabei.includes(z))]);
    }
  });
  Register.funktion({
    schluessel: "lager_groesse",
    titel: "Nester und Formicarien nach Größe ordnen", kurz: "statt alphabetisch",
    mehr: "Erst die Formicarien, dann die Nester, jeweils von klein nach groß. Was Myrmidon nicht kennt, steht am Ende.",
    reiter: "ameisenzimmer", gruppe: "Lager", seiten: ["lager"], alt: "eba_enable_stock_sort",
    erneut() {
      const l = lager(), tabelle = l && l.tabellen.nester;
      if (!tabelle) return;
      const zeilen = zeilenVon(tabelle);
      const rang = (z) => { const name = Lesen.text(z.cells[0]), s = Behausung.stufe(name); return s < 0 ? 100 : s + (Behausung.istFormi(name) ? 0 : 10); };
      if (zeilen.length) ordne(zeilen, [...zeilen].sort((a, b) => rang(a) - rang(b)));
    }
  });
  const ABSCHNITTE = ["futter", "zubehoer", "nester", "moebel"], MERKER = "myr:geraet:inventar:" + Seite.server;
  const NACHSEHEN = 3000, GEDULD = 2 * 60000;
  const ausSeite = (l) => {
    const s = {};
    for (const a of ABSCHNITTE) s[a] = l[a] && Object.fromEntries(l[a].map((p) => [p.name, p.menge]));
    s.ameisen = l.ameisen && {};
    for (const { art, koeniginnen, arbeiterinnen } of l.ameisen || []) {
      const e = hat(s.ameisen, art) ? s.ameisen[art] : (s.ameisen[art] = { koeniginnen: 0, arbeiterinnen: 0 });
      e.koeniginnen += koeniginnen; e.arbeiterinnen += arbeiterinnen;
    }
    return s;
  };
  const ausReihen = () => {
    const stand = {};
    let bis = -Infinity;
    for (const a of [...ABSCHNITTE, "ameisen"]) {
      const z = Reihen.letzte("lager." + a, null, 1)[0];
      stand[a] = z ? z.werte : null;
      if (z) bis = Math.max(bis, z.bis);
    }
    return bis > -Infinity ? { stand, bis } : null;
  };
  const gemerkt = () => { try { const s = JSON.parse(Manager.lies(MERKER, "null")); return s && typeof s === "object" ? s : null; } catch { return null; } };
  const zahl = (n) => (Number.isInteger(n) ? Format.ganz(n) : Format.dez(n, 2));
  const suche = (liste, begriff) => {
    if (hat(liste, begriff)) return [liste[begriff]];
    const klein = begriff.toLowerCase();
    return klein ? Object.keys(liste).filter((n) => n.toLowerCase().includes(klein)).map((n) => liste[n]) : [];
  };
  const wert = (stand, zeile) => {
    if (zeile.startsWith("@")) {
      if (!stand.ameisen) return "–";
      const treffer = suche(stand.ameisen, zeile.slice(1).trim()), summe = (feld) => zahl(Format.summe(treffer, (a) => a[feld]));
      return summe("koeniginnen") + "/" + summe("arbeiterinnen");
    }
    const da = ABSCHNITTE.map((a) => stand[a] || null), genau = da.filter((a) => a && hat(a, zeile));
    if (genau.length) return zahl(Format.summe(genau, (a) => a[zeile]));
    return da.includes(null) ? "–" : zahl(Format.summe(da.flatMap((a) => suche(a, zeile))));
  };
  const zeige = (stand) => {
    const zeilen = Option.feld("inventar").trim().split(/\r?\n/).map((z) => z.trim());
    Dom.stil("myr-inventar", `
.myr-inventar{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin:0}
.myr-inventar dt{min-width:0}.myr-inventar dd{margin:0;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.myr-inventar hr{grid-column:1/-1;width:100%;margin:2px 0;border:0;border-top:1px solid var(--m-linie)}
.myr-zusatz a.myr-inventar-wahl{color:var(--m-link)}`);
    Block.zusatz("inventar", "Inventar", zeilen.join("")
      ? Dom.bau("dl", { class: "myr-inventar" }, zeilen.map((z) => (z ? [Dom.bau("dt", {}, z.replace(/^@\s*/, "")), Dom.bau("dd", {}, stand ? wert(stand, z) : "–")] : Dom.bau("hr"))))
      : Dom.bau("a", { class: "myr-inventar-wahl", href: Rahmen.adresse("einstellungen", "ameisenzimmer", "inventar") }, "Begriffe festlegen"), { rang: 20, offen: !Stil.handy() });
  };
  Register.funktion({
    schluessel: "inventar",
    titel: "Inventar in der Seitenleiste", kurz: "ausgewählte Bestände im Myrmidon-Block",
    mehr: "Zeigt ausgewählte Bestände aus dem Lager im Myrmidon-Block. Ein Begriff zählt zuerst als genauer Name, sonst als Teil des Namens mit der Summe aller Treffer (Nest = alle Nester). Ameisen mit @, zum Beispiel @Lasius niger; gezeigt werden Königinnen/Arbeiterinnen. "
      + "Eine leere Zeile trennt. Der Bestand wird höchstens einmal je Tick geholt; ist auch die Aufzeichnung „Lagerbestand“ an, teilen sich beide diesen Abruf.",
    reiter: "ameisenzimmer", gruppe: "Lager", marken: [["abruf", "1 Abruf je Tick"]],
    feld: "Begriffe, einer pro Zeile (Ameisen mit @Art)", seiten: "*", alt: "eba_enable_show_inventory",
    start() {
      const tick = Zeit.tick();
      if (Option.an("rec_lager")) {
        const ende = Math.max(Zeit.jetzt(), tick.fertigAb) + GEDULD;
        const lauf = () => {
          const r = ausReihen();
          Beobachter.still(() => zeige(r ? r.stand : gemerkt()));
          if (Seite.angemeldet && !(r && r.bis >= tick.nr) && Zeit.tick().nr === tick.nr && Zeit.jetzt() < ende) {
            setTimeout(() => { try { lauf(); } catch (err) { Meldung.fehler("Inventar", err); } }, NACHSEHEN);
          }
        };
        lauf();
        return;
      }
      const offen = Seite.art === "lager" && !tick.fertig ? LeseLager(document) : null;
      zeige(offen ? ausSeite(offen) : gemerkt());
      Abruf.jeTick({
        id: "inventar", titel: "Lager", pfad: "/ameisenzimmer.php?cat=2", offen: Seite.art === "lager",
        dann(doc) {
          const l = LeseLager(doc);
          if (!l) return false;
          if (l.fehlt.length) melde("Lager", "nicht lesbar: " + l.fehlt.join(", "));
          const stand = ausSeite(l);
          Manager.setze(MERKER, JSON.stringify(stand));
          zeige(stand);
        }
      });
    }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/lager.js", err); }
// bereiche/markt.js
try {
(() => {
  const stil = () => {
    Stil.laden();
    Dom.stil("myr-markt", `
#main tr[data-myr-weg]{display:none!important}
#main tr[data-myr-linie]>td{border-top:1px solid var(--m-akzent);padding-top:2px}
.myr-mehr{white-space:nowrap}
#main .myr-mehr button{appearance:none;display:inline;width:auto;min-width:0;min-height:0;margin:0;padding:0;border:0;background:none;box-shadow:none;color:var(--m-link);font:inherit;text-decoration:underline;cursor:pointer;position:relative}
#main .myr-mehr button::before{content:"";position:absolute;inset:-10px -4px}
#main .myr-mehr button:focus-visible,.myr-kurse:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
tr[data-myr-kurs="hoch"]>td{color:var(--m-merk)}
tr[data-myr-kurs="sehrhoch"]>td{color:var(--m-schlecht)}
tr[data-myr-kurs="hoechst"]>td{color:#fff;background:#8b0000;font-weight:bold}
.myr-kurse table{border-collapse:collapse;background:var(--m-grund);color:#fff}
.myr-kurse td{padding:3px 4px;text-align:left}
.myr-kurse td+td{text-align:right;white-space:nowrap}
.myr-kurse caption{caption-side:bottom;padding:3px 4px;text-align:left;color:var(--m-leise);background:var(--m-grund)}
.myr-block .myr-kurse table{width:100%;background:none}
.myr-block .myr-kurse caption{background:none}
#menu .myr-kurse{position:absolute;z-index:100;margin-top:1px;border:1px solid var(--m-akzent);font:13px/1.3 Verdana,Arial,sans-serif;white-space:nowrap;cursor:zoom-in;transform:scale(.15);transform-origin:left top}
#menu .myr-kurse:hover,#menu .myr-kurse:focus{transform:none;cursor:default}
#menu a[data-myr-kurse]{width:122px;text-align:right}
#main .myr-minmax{padding-left:12px;vertical-align:top;line-height:1.5;text-align:left;font-size:.85em;white-space:nowrap;color:var(--m-leise)}
#main .myr-minmax-kopf th{font-size:.85em;font-weight:normal;text-align:left;color:var(--m-leise)}
#main .myr-minmax-kopf th+th{text-align:right}
#main .myr-minmax-kopf th+th+th{padding-left:12px;text-align:left}
#main .myr-minmax [data-myr-tipp]{text-decoration:underline dotted;text-underline-offset:3px}
@media (max-width:959px){#main .myr-minmax,#main .myr-minmax-kopf th+th+th{padding-left:6px;white-space:normal}}
`);
  };
  const faerbe = (zeile, art, cent) => {
    const a = Arten.finde(art), grenze = a && a.verkauf ? Math.round(a.verkauf.ankauf * 100) : 0, anteil = grenze ? cent * 100 / grenze : 0;
    const stufe = anteil >= 100 ? "hoechst" : anteil >= 98 ? "sehrhoch" : anteil >= 95 ? "hoch" : "";
    if (!stufe) {
      if (zeile.hasAttribute("data-myr-kurs")) { zeile.removeAttribute("data-myr-kurs"); zeile.removeAttribute("title"); }
      return;
    }
    zeile.setAttribute("data-myr-kurs", stufe);
    zeile.title = Format.dez(anteil, 1).replace(",0", "") + " % des Höchstpreises";
  };
  const MERKER = "myr:geraet:ankauf_" + Seite.server;
  const gemerkt = () => {
    try { const g = JSON.parse(Manager.lies(MERKER, "")); return g && Number.isInteger(g.tick) && Array.isArray(g.preise) ? g : null; } catch { return null; }
  };
  let gezeigt = { was: "", el: null };
  const zeigeKurse = () => {
    const stand = gemerkt();
    if (!stand) return;
    const handy = Stil.handy(), alt = stand.tick !== Zeit.tick().nr, was = JSON.stringify([handy, alt, stand]);
    if (gezeigt.was === was && gezeigt.el.isConnected) return;
    const zeilen = stand.preise.map(([art, cent], i) => {
      const tr = Dom.bau("tr", { class: i % 2 ? "color1" : "color2" }, Dom.bau("td", null, art), Dom.bau("td", null, Format.euro(cent)));
      if (Option.an("ankauf_farben")) faerbe(tr, art, cent);
      return tr;
    });
    const el = Dom.bau("div", { class: "myr-kurse" }, Dom.bau("table", null, alt ? Dom.bau("caption", null, "Stand: " + Zeit.kurz(stand.tick * 60000)) : null, Dom.bau("tbody", null, zeilen)));
    Dom.alle("#menu .myr-kurse").forEach(Dom.weg);
    const link = Dom.alle("#menu a").find((a) => /(^|\/)shop\.php$/.test(a.getAttribute("href") || ""));
    if (link) link.toggleAttribute("data-myr-kurse", !handy);
    if (handy) Block.zusatz("ankauf", "Ankaufspreise", el, { rang: 60 });
    else {
      Block.zusatz("ankauf", "", null);
      if (!link) { Meldung.fehler("Ankaufspreise im Menü", new Error("Eintrag Ameisenshop nicht gefunden")); return; }
      el.tabIndex = 0;
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", "Ankaufspreise");
      link.before(el);
    }
    gezeigt = { was, el };
  };
  const merkeKurse = (doc, tick) => {
    const a = LeseAnkauf(doc);
    if (!a || !a.preise || !a.preise.length) throw new Error("Kurstabelle nicht lesbar");
    if (a.fehlt.length) Meldung.fehler("Ankaufspreise lesen", new Error("nicht lesbar: " + a.fehlt.join(", ")));
    Manager.setze(MERKER, JSON.stringify({ tick: tick.nr, preise: a.preise.map((p) => [p.art, p.cent]) }));
    if (Option.an("rec_preise")) Reihen.schreibe("preise", { tick: tick.nr, werte: Object.fromEntries(a.preise.map((p) => [p.art, p.cent])) });
  };
  Register.funktion({
    schluessel: "ankauf_menue",
    titel: "Ankaufspreise im Menü", kurz: "neben dem Eintrag Ameisenshop",
    mehr: "Zeigt auf jeder Seite, was der Ameisenshop gerade für Königinnen bezahlt. Am PC steht die Liste verkleinert links neben dem Menüeintrag „Ameisenshop“ und wird groß, sobald du mit der Maus darauf zeigst. "
      + "Am Handy steht sie zum Aufklappen im Myrmidon-Block. Die Preise werden höchstens einmal je Stunde geholt; sind sie älter, steht der Stand dabei.",
    reiter: "markt", gruppe: "Ameisenshop", marken: [["abruf", "1 Abruf je Stunde"]], seiten: "*", alt: "eba_enable_always_show_shop_prices",
    start() {
      stil();
      zeigeKurse();
      window.addEventListener("resize", zeigeKurse);
      const stunde = (nr) => Math.floor(nr / 60);
      Abruf.jeTick({
        id: "ankauf", titel: "Ankaufspreise", pfad: "/shop.php?cat=99", offen: Seite.art === "ankauf",
        wenn: (tick) => { const g = gemerkt(); return !g || stunde(g.tick) !== stunde(tick.nr); },
        dann: merkeKurse
      }).then((ergebnis) => { if (ergebnis === "neu") Beobachter.still(zeigeKurse); });
    },
    erneut: zeigeKurse
  });
  Register.funktion({
    schluessel: "ankauf_farben",
    titel: "Preise färben", kurz: "ab 95, 98 und 100 % des Höchstpreises",
    mehr: "Färbt die Ankaufspreise im Menü und auf der Seite „Ankauf“: ab 95 % des Höchstpreises gelb, ab 98 % hellrot, beim Höchstpreis weiß auf dunkelrot.",
    reiter: "markt", gruppe: "Ameisenshop", unter: "ankauf_menue", seiten: ["ankauf"], rang: 55, alt: "eba_enable_highlight_shop_prices",
    erneut() {
      stil();
      const a = LeseAnkauf(document);
      if (!a || !a.preise) { Meldung.fehler("Preise färben", new Error("Kurstabelle nicht lesbar")); return; }
      a.preise.forEach((p) => faerbe(p.el, p.art, p.cent));
    }
  });
  Register.funktion({
    schluessel: "ankauf_minmax",
    titel: "Gemessenes Min./Max. im Ankauf", kurz: "eigene Spalte in der Kurstabelle",
    mehr: "Neben jedem Preis auf der Seite „Ankauf“ steht der niedrigste und der höchste Preis, den du selbst gemessen hast, zum Beispiel „1,72 €/2,44 €“, ohne Messung „unbekannt“. Der Tooltip nennt Anzahl und erste Messung. "
      + "Neue Messungen kommen nur dazu, solange die Ankaufspreise aufgezeichnet werden.",
    reiter: "markt", gruppe: "Ameisenshop", hinweis: ["rec_preise"], seiten: ["ankauf"], rang: 60, alt: "eba_enable_shop_price_minmax",
    erneut() {
      const a = LeseAnkauf(document);
      if (!a || !a.preise) { Meldung.fehler("Gemessenes Min./Max. im Ankauf", new Error("Kurstabelle nicht lesbar")); return; }
      if (!a.preise.length || Dom.eins(".myr-minmax", a.tabelle)) return;
      stil();
      const messungen = new Map();
      for (const { tick, werte } of Reihen.lies("preise")) {
        for (const [art, cent] of Object.entries(werte)) {
          if (cent === null) continue;
          const m = messungen.get(art);
          if (!m) messungen.set(art, { von: cent, bis: cent, n: 1, erste: tick });
          else { m.von = Math.min(m.von, cent); m.bis = Math.max(m.bis, cent); m.n++; }
        }
      }
      a.preise.forEach(({ art, el }) => {
        const m = messungen.get(art);
        el.append(Dom.bau("td", { class: "myr-minmax" }, m
          ? Ui.tip(Dom.bau("span", null, Format.euro(m.von) + "/" + Format.euro(m.bis)), m.n + (m.n === 1 ? " Messung" : " Messungen") + ", erste Messung am " + Zeit.text(m.erste * 60000))
          : "unbekannt"));
      });
      a.tabelle.rows[0].before(Dom.bau("tr", { class: "myr-minmax-kopf" }, ["Art", "Preis", "gem. min/max"].map((t) => Dom.bau("th", { scope: "col" }, t))));
    }
  });
  const SEITEN = ["anzeigen-ameisen", "anzeigen-sonstiges"];
  let offen = null;
  const angebote = () => {
    const t = offen && offen.tabelle;
    if (t && t.isConnected && t.rows.length === offen.anzahl && offen.zeilen.every((z) => z.el.isConnected)) return offen;
    const a = LeseAnzeigen(document);
    if (!a) { Meldung.fehler("Kleinanzeigen lesen", new Error("Überschrift nicht gefunden")); return null; }
    const luecken = [...a.fehlt, ...new Set((a.zeilen || []).flatMap((z) => z.fehlt))];
    if (luecken.length) Meldung.fehler("Kleinanzeigen lesen", new Error("nicht lesbar: " + luecken.join(", ")));
    if (!a.tabelle) return null;
    stil();
    Dom.alle(".myr-mehr", a.tabelle).forEach(Dom.weg);
    a.zeilen.forEach((z) => z.el.removeAttribute("data-myr-weg"));
    offen = { ...a, anzahl: a.tabelle.rows.length, fertig: new Set(), linien: false };
    return offen;
  };
  const einmal = (name, fn) => () => {
    const a = angebote();
    if (!a || a.fertig.has(name)) return;
    a.fertig.add(name);
    fn(a);
    if (a.linien) zeichneLinien(a);
  };
  const sichtbar = (a) => {
    const je = new Map(a.zeilen.map((z) => [z.el, z]));
    return [...a.tabelle.rows].map((tr) => je.get(tr)).filter((z) => z && !z.el.hasAttribute("data-myr-weg"));
  };
  const zellentext = (z, feld) => Lesen.text(z.zellen[feld]);
  const zeichneLinien = (a) => {
    let vorher = null;
    sichtbar(a).forEach((z) => {
      const name = zellentext(z, "name");
      z.el.toggleAttribute("data-myr-linie", name !== vorher);
      vorher = name;
    });
  };
  const fasseZusammen = (a, { grund, felder, knopf, hilfe, setze, beimZeigen }) => {
    const gruppen = new Map();
    for (const z of sichtbar(a)) {
      if (felder.some((f) => !z.zellen[f])) continue;
      const k = JSON.stringify(felder.map((f) => zellentext(z, f)));
      if (gruppen.has(k)) gruppen.get(k).push(z); else gruppen.set(k, [z]);
    }
    for (const [erste, ...rest] of gruppen.values()) {
      if (!rest.length) continue;
      rest.forEach((z) => z.el.setAttribute("data-myr-weg", grund));
      const [vor, text, nach] = knopf(rest.length);
      const zeige = () => {
        Dom.weg(marke);
        rest.forEach((z) => z.el.removeAttribute("data-myr-weg"));
        if (beimZeigen) beimZeigen(erste, rest);
        if (a.linien) zeichneLinien(a);
      };
      const marke = Dom.bau("span", { class: "myr-mehr" }, vor, Dom.bau("button", { type: "button", title: hilfe, onclick: () => Beobachter.still(zeige) }, text), nach + " ");
      setze(erste.zellen.verkaeufer, marke);
    }
  };
  Register.funktion({
    schluessel: "anzeigen_filter",
    titel: "Angebote ausblenden", kurz: "nach Ware oder Anbieter",
    mehr: "Blendet in den Kleinanzeigen jede Zeile aus, deren Ware oder Anbieter einen der Suchbegriffe enthält. Groß- und Kleinschreibung zählt. „Lasius“ blendet alle Lasius-Arten aus, aber auch die Angebote eines Spielers, "
      + "in dessen Namen „Lasius“ vorkommt. Für Nachrichten gibt es eine eigene Liste.",
    reiter: "markt", gruppe: "Kleinanzeigen", feld: "Suchbegriffe, einer pro Zeile", seiten: SEITEN, rang: 61, alt: "eba_enable_shop_filter",
    erneut: einmal("filter", (a) => {
      const begriffe = Option.zeilen("anzeigen_filter");
      a.zeilen.forEach((z) => {
        const text = zellentext(z, "name") + ";" + zellentext(z, "verkaeufer");
        if (begriffe.some((b) => text.includes(b))) z.el.setAttribute("data-myr-weg", "filter");
      });
    })
  });
  Register.funktion({
    schluessel: "anzeigen_gleiche",
    titel: "Gleiche Angebote zusammenfassen", kurz: "(3x) vor dem Verkäufer",
    mehr: "Völlig gleiche Angebote eines Verkäufers werden zu einer Zeile. Davor steht, wie viele es sind, zum Beispiel „(3x)“. Ein Klick darauf zeigt sie wieder einzeln.",
    reiter: "markt", gruppe: "Kleinanzeigen", seiten: SEITEN, rang: 64, alt: "eba_enable_shop_sumMultipleShopLines",
    erneut: einmal("gleiche", (a) => fasseZusammen(a, {
      grund: "gleiche", hilfe: "Einzeln zeigen", knopf: (n) => ["(", n + 1 + "x", ")"],
      felder: a.art === "ameisen" ? ["name", "koeniginnen", "arbeiterinnen", "nest", "preis", "verkaeufer"] : ["name", "menge", "preis", "stueckpreis", "verkaeufer"],
      setze: (zelle, marke) => zelle.prepend(marke),
      beimZeigen: (erste, rest) => erste.el.after(...rest.map((z) => z.el))
    }))
  });
  Register.funktion({
    schluessel: "anzeigen_erstes",
    titel: "nur das erste je Verkäufer", kurz: "auch bei anderem Preis, nach Sortierung",
    mehr: "Bietet ein Verkäufer dieselbe Ware in derselben Menge zu verschiedenen Preisen an, bleibt nur das erste Angebot stehen. Davor steht, wie viele weitere es gibt, zum Beispiel „[+4]“. Ein Klick darauf zeigt sie wieder. "
      + "Achtung: Das erste Angebot richtet sich nach der Sortierung und ist nicht unbedingt das billigste.",
    reiter: "markt", gruppe: "Kleinanzeigen", unter: "anzeigen_gleiche", seiten: SEITEN, rang: 65, alt: "eba_enable_shop_filterAdditionalShopLines",
    erneut: einmal("erstes", (a) => fasseZusammen(a, {
      grund: "erstes", hilfe: "Weitere Angebote zeigen", knopf: (n) => ["[", "+" + n, "]"],
      felder: a.art === "ameisen" ? ["name", "koeniginnen", "arbeiterinnen", "nest", "verkaeufer"] : ["name", "menge", "verkaeufer"],
      setze: (zelle, marke) => { const vorn = Dom.eins(":scope > .myr-mehr", zelle); if (vorn) vorn.after(marke); else zelle.prepend(marke); }
    }))
  });
  Register.funktion({
    schluessel: "anzeigen_linien",
    titel: "Trennlinien zwischen Waren", kurz: "",
    mehr: "Eine Linie über der ersten Zeile jeder Ware macht die Tabelle übersichtlicher.",
    reiter: "markt", gruppe: "Kleinanzeigen", seiten: SEITEN, rang: 67, alt: "eba_enable_shop_separator",
    erneut: einmal("linien", (a) => { a.linien = true; })
  });
  const formular = () => { const a = LeseAnzeigen(document); return a && a.verkauf; };
  const gewaehlt = (v) => { const o = v.auswahl && v.auswahl.selectedOptions[0], p = o && v.posten.find((x) => x.el === o); return (p && p.name) || null; };
  const beiAuswahl = (fn, zusatz) => {
    const da = new WeakSet();
    return () => {
      const v = formular();
      if (!v || da.has(v.el)) return;
      da.add(v.el);
      Dom.auf(v.el, "change", "select", () => Beobachter.still(fn));
      if (zusatz) zusatz(v.el);
      fn();
    };
  };
  const ZUBEHOER = /Arena|Formicarium|Anlage|Reagenzglas|Nest|Ausbruchschutz|Zuchtbeh|Kommode/;
  Register.funktion({
    schluessel: "verkauf_kategorie",
    titel: "Auswahlliste nach Kategorie", kurz: "",
    mehr: "Ist in den Kleinanzeigen eine Unterkategorie gewählt, zum Beispiel „exotische“, enthält auch die Auswahlliste zum Verkaufen nur exotische Arten. Ebenso bei Futter und Zubehör. Die Unterkategorie bleibt nach dem Kaufen und Verkaufen erhalten.",
    reiter: "markt", gruppe: "Selbst verkaufen", seiten: SEITEN, rang: 60, alt: "eba_enable_shop_filter_by_category",
    erneut() {
      const nr = Number(new URLSearchParams(location.search).get("subcat")), ameisen = Seite.art === "anzeigen-ameisen";
      if (!(ameisen ? [1, 2, 3] : [1, 2]).includes(nr)) return;
      Dom.alle("#main form").forEach((f) => {
        const ziel = new URL(f.getAttribute("action") || "", location.href);
        if (ziel.pathname !== "/internet.php" || ziel.searchParams.get("subcat") === String(nr)) return;
        ziel.searchParams.set("subcat", nr);
        f.setAttribute("action", ziel.pathname + ziel.search);
      });
      const v = formular();
      if (!v) return;
      v.posten.forEach(({ name, el }) => {
        const art = ameisen ? Arten.finde(name) : null;
        if (ameisen && !art) { Meldung.fehler("Auswahlliste nach Kategorie", new Error("unbekannte Art: " + name)); return; }
        if ((ameisen ? art.gruppe : ZUBEHOER.test(name) ? 2 : 1) !== nr) Dom.weg(el);
      });
    }
  });
  Register.funktion({
    schluessel: "verkauf_oben",
    titel: "Gewählte Ware nach oben", kurz: "",
    mehr: "Wählst du beim Verkaufen eine Ware aus, rücken alle Angebote dieser Ware an den Anfang der Tabelle. So siehst du sofort, was andere verlangen.",
    reiter: "markt", gruppe: "Selbst verkaufen", seiten: SEITEN, rang: 63, alt: "eba_enable_shop_move_selection",
    erneut: beiAuswahl(() => {
      const a = angebote(), v = formular(), ware = v && gewaehlt(v);
      if (!a || !ware || !a.zeilen.length) return;
      const je = new Map(a.zeilen.map((z) => [z.el, z.name])), zeilen = [...a.tabelle.rows].filter((tr) => je.has(tr));
      zeilen[0].before(...zeilen.filter((tr) => je.get(tr) === ware));
      if (a.linien) zeichneLinien(a);
    })
  });
  const vorgabe = (ware) => {
    const g = Zustand.lies("verkaufspreis")[ware] || {};
    return g.preis > 0 ? { menge: g.menge > 0 ? g.menge : 1, preis: g.preis } : { menge: 1, preis: 100 };
  };
  const preistext = (cent) => (cent / 100).toFixed(2).replace(".", ",");
  const rechnePreis = (v, g) => {
    const menge = v.menge ? Format.leseZahl(v.menge.value) : g.menge;
    if (v.preis && menge > 0) v.preis.value = preistext(g.preis * menge / g.menge);
  };
  Register.funktion({
    schluessel: "verkauf_merken",
    titel: "Preise und Mengen merken", kurz: "für das nächste eigene Angebot",
    mehr: "Beim Verkaufen werden Menge und Preis je Ware gemerkt und beim nächsten Mal wieder eingetragen. Änderst du die Menge, wird der Preis passend umgerechnet. Ohne gemerkten Preis steht dort 1,00 € je Stück.",
    reiter: "markt", gruppe: "Selbst verkaufen", seiten: SEITEN, rang: 66, alt: "eba_enable_shop_remember_prices",
    erneut: beiAuswahl(() => {
      const v = formular(), ware = v && gewaehlt(v);
      if (!ware) return;
      const g = vorgabe(ware);
      if (v.menge) v.menge.value = g.menge;
      rechnePreis(v, g);
    }, (el) => {
      Dom.auf(el, "input", "input[name='amount']", () => { const v = formular(), ware = v && gewaehlt(v); if (ware) rechnePreis(v, vorgabe(ware)); });
      Dom.auf(el, "submit", "form", () => {
        const v = formular(), ware = v && gewaehlt(v), preis = v && v.preis ? Format.leseEuro(v.preis.value) : null, menge = v && v.menge ? Format.leseZahl(v.menge.value) : null;
        if (ware && preis > 0 && (!v.menge || menge > 0)) Zustand.setze("verkaufspreis", ware, { menge, preis });
      });
    })
  });
  Register.funktion({
    schluessel: "anzeigen_form_oben",
    titel: "Kleinanzeigen", kurz: "Verkaufsformular über die Tabelle",
    mehr: "In den Kleinanzeigen steht das Formular zum Verkaufen über der Tabelle mit den Angeboten statt darunter.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: SEITEN, rang: 62, alt: "eba_enable_shop_move_form",
    erneut: einmal("form", (a) => {
      if (!a.verkauf) return;
      a.tabelle.before(a.verkauf.el);
      a.verkauf.el.style.marginBottom = "7px";
    })
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/markt.js", err); }
// bereiche/spieler.js
try {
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
  let post = null;
  const postfach = () => {
    const t = post && post.tabelle;
    if (t && t.isConnected && t.rows.length === post.anzahl && post.zeilen.every((z) => z.el.isConnected)) return post;
    const n = LeseNachrichten(document);
    if (!n) { if (Seite.art === "posteingang") Meldung.fehler("Nachrichten lesen", new Error("Überschrift nicht gefunden")); return null; }
    const luecken = [...n.fehlt, ...new Set((n.zeilen || []).flatMap((z) => z.fehlt))];
    if (luecken.length) Meldung.fehler("Nachrichten lesen", new Error("nicht lesbar: " + luecken.join(", ")));
    if (!n.tabelle || !n.zeilen) return null;
    stil();
    Dom.alle(".myr-weitere", n.tabelle).forEach(Dom.weg);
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
      document.addEventListener("change", gleicheHaken);
      document.addEventListener("submit", gleicheHaken, true);
      this.erneut();
    },
    erneut: einmal("gleiche", (p) => {
      const je = new Map();
      for (const z of p.zeilen) {
        if (z.id === null || z.absender === null || !z.zellen.betreff) continue;
        const k = JSON.stringify([z.absender, z.absenderId, z.betreff.replace(/^Re: /, ""), !!z.haken]);
        if (je.has(k)) je.get(k).push(z); else je.set(k, [z]);
      }
      for (const [erste, ...rest] of je.values()) {
        if (!rest.length) continue;
        const gruppe = { erste, rest };
        const zeige = () => {
          p.gruppen = p.gruppen.filter((g) => g !== gruppe);
          Dom.weg(marke);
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
      weg.forEach((z) => Dom.weg(z.el));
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
        post.zeilen.forEach((z) => { if (z.haken && z.absender === "Kleinanzeigen Markt" && z.absenderId === null) z.haken.checked = true; });
        gleicheHaken();
      };
      loeschen.before(Dom.bau("input", { type: "button", class: "myr-markieren", value: "Kleinanzeigen markieren", onclick: markiere }), Dom.bau("br", { class: "myr-umbruch" }));
    }
  });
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
  const tausender = () => {
    for (const zelle of Dom.alle("#main table.liste td")) {
      let n = zelle;
      while (n.childNodes.length === 1 && n.firstChild.nodeType === 1 && !n.firstChild.matches("a,[class*='myr-']")) n = n.firstChild;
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
} catch (err) { Meldung.fehler("Laden von bereiche/spieler.js", err); }
// bereiche/zucht.js
try {
(() => {
  const MERKER = "myr:geraet:zuchtrechner"; // zuletzt gewählt, nur auf diesem Gerät
  const SPEED = Seite.server === "s";
  const spanne = (n) => (SPEED ? n + (n === 1 ? " Tick" : " Ticks") + " (" + Zeit.dauer(n * 720000).slice(0, -3) + " h)" : n + (n === 1 ? " Stunde" : " Stunden"));
  const wahl = () => {
    let w = null;
    try { w = JSON.parse(Manager.lies(MERKER, "null")); } catch { /* unlesbar: Vorgabe */ }
    const { stunden, sorte, groesse } = w || {};
    return { stunden: Number.isInteger(stunden) && stunden >= 1 && stunden <= 24 ? stunden : 8, sorte: Zucht.SORTEN.includes(sorte) ? sorte : Zucht.SORTEN[0], groesse: groesse === 400 ? 400 : 800 };
  };
  const CSS = `
.myr-zuchtrechner{display:inline-block;box-sizing:border-box;max-width:100%;margin:6px auto 12px;padding:8px 12px;border:1px solid var(--m-linie);border-radius:6px;background:var(--m-grund);color:var(--m-text);font-size:12px;line-height:1.5;text-align:left}
.myr-zuchtrechner>div{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 6px}
.myr-zuchtrechner>div:first-child{flex-wrap:nowrap}
.myr-zuchtrechner input[type=range]{flex:1 1 150px;width:150px;min-width:60px;margin:0;accent-color:var(--m-akzent)}
.myr-zuchtrechner .myr-fest{display:grid}
.myr-zuchtrechner .myr-fest>*,.myr-zuchtrechner .myr-fest::after{grid-area:1/1}
.myr-zuchtrechner .myr-fest::after{visibility:hidden;content:attr(data-laengster)}
.myr-zuchtrechner>.myr-fest{font-weight:bold}
.myr-zuchtrechner button,.myr-zuchtrechner select{margin:0;padding:4px 9px;border:1px solid var(--m-rand);border-radius:4px;background:var(--m-tief);color:var(--m-text);font:inherit;max-width:100%}
.myr-zuchtrechner button{appearance:none;cursor:pointer}
.myr-zuchtrechner button[aria-pressed=true]{background:var(--m-akzent);color:var(--m-auf-akzent);font-weight:bold}
.myr-zuchtrechner button.myr-frage{flex:none;width:20px;height:20px;padding:0;border-radius:50%;cursor:help}
.myr-zuchtrechner :focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
@media (max-width:959px){.myr-zuchtrechner{font-size:14px}.myr-zuchtrechner button,.myr-zuchtrechner select{min-height:42px}.myr-zuchtrechner select{font-size:16px}
 .myr-zuchtrechner input[type=range]{height:40px}.myr-zuchtrechner button.myr-frage{width:40px;height:40px;min-height:40px}}`;
  const fest = (teil, laengster) => Dom.bau("span", { class: "myr-fest", "data-laengster": laengster }, teil);
  Register.funktion({
    schluessel: "zucht_rechner",
    titel: "Zucht-Rechner", kurz: "beste Startmenge für 1 bis 24 Stunden",
    mehr: "Auf der Seite Futtertierzucht: Zeit, Futtertier und Behälter wählen, der Rechner nennt die günstigste Startmenge und den erwarteten Zuwachs aus einer festen Tabelle. Annahme: Die Box ist frisch versorgt (Status 100 %) und wird danach nicht mehr angefasst. "
      + "Auf dem Speedserver zählt er Ticks zu 12 Minuten. Die Auswahl merkt sich nur dieses Gerät.",
    reiter: "ameisenzimmer", gruppe: "Futtertierzucht", seiten: ["zucht"], alt: "eba_enable_zucht_rechner",
    erneut() {
      if (Dom.eins(".myr-zuchtrechner")) return;
      const titel = Dom.alle("h3").find((h) => /^Futtertierzucht/.test(Dom.text(h)));
      if (!titel) { Meldung.fehler("Zucht-Rechner", new Error("Überschrift nicht gefunden")); return; }
      Dom.stil("myr-zuchtrechner", CSS);
      const w = wahl(), dauer = Dom.bau("span"), ergebnis = Dom.bau("output");
      const zeichne = () => {
        dauer.textContent = "Optimum für " + spanne(w.stunden);
        regler.setAttribute("aria-valuetext", spanne(w.stunden));
        knoepfe.forEach((k) => k.setAttribute("aria-pressed", String(k.textContent === w.sorte)));
        const o = Zucht.optimum(w.sorte, w.groesse, w.stunden);
        ergebnis.textContent = o ? "Start: " + (o.von === o.bis ? o.von : o.von + "–" + o.bis) + " Tiere, erwarteter Zuwachs: +" + o.zuwachs : "keine Angabe";
      };
      const setze = (neu) => { Object.assign(w, neu); Manager.setze(MERKER, JSON.stringify(w)); zeichne(); };
      const regler = Dom.bau("input", { type: "range", min: 1, max: 24, step: 1, value: w.stunden, "aria-label": SPEED ? "Ticks" : "Stunden", oninput: () => setze({ stunden: Number(regler.value) }) });
      const knoepfe = Zucht.SORTEN.map((s) => Dom.bau("button", { type: "button", onclick: () => setze({ sorte: s }) }, s));
      const behaelter = Dom.bau("select", { "aria-label": "Behälter", onchange: () => setze({ groesse: Number(behaelter.value) }), value: w.groesse },
        Dom.bau("option", { value: 800 }, "groß (800 Tiere, 1 Regalplatz)"), Dom.bau("option", { value: 400 }, "klein (400 Tiere, 0,5 Regalplätze)"));
      const tipp = "Richtwert aus einer festen Tabelle: wie viele Tiere du aufstellen solltest, wenn du erst nach dieser Zeit wieder nachsiehst. Die Box gilt als frisch versorgt (Status 100 %) und wird danach nicht mehr angefasst. "
        + "„Versorgen“ ist kostenlos und setzt den Status auf 100 %. Bei einem Bereich ist jede Zahl daraus fast gleich gut.";
      titel.after(Dom.bau("div", { class: "myr-zucht-ort", style: "text-align:center" }, Dom.bau("div", { class: "myr-zuchtrechner" },
        Dom.bau("div", {}, fest(dauer, "Optimum für " + spanne(24)), regler, Ui.frage(tipp)), Dom.bau("div", {}, knoepfe), Dom.bau("div", {}, behaelter),
        fest(ergebnis, "Start: 268–281 Tiere, erwarteter Zuwachs: +458"))));
      zeichne();
    }
  });
  Register.funktion({
    schluessel: "zucht_oben",
    titel: "Futtertierzucht einrichten", kurz: "",
    mehr: "Schiebt den Kasten „neue Futtertierzucht einrichten“ nach ganz oben. Er erscheint nur, wenn noch Platz frei ist.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: ["zucht"], alt: "eba_enable_food_move_form",
    erneut() {
      const kaesten = Dom.alle("div[id='shopitem']"), neu = kaesten.find((k) => Dom.text(k) === "neue Futtertierzucht einrichten");
      if (!neu || neu === kaesten[0]) return;
      const huelle = Dom.bau("div", { class: "myr-zucht-oben", "data-myr-huelle": true, style: "margin-bottom:7px" });
      kaesten[0].before(huelle);
      huelle.append(neu);
    }
  });
})();
} catch (err) { Meldung.fehler("Laden von bereiche/zucht.js", err); }
// spielhilfe/10_bausteine.js
const Hilfe = (() => {
  const CSS = `
.myr-chip{appearance:none;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-linie);border-radius:12px;padding:3px 10px;margin:0;font:inherit;font-size:12px;cursor:pointer}
.myr-chip:hover{border-color:var(--m-akzent)}
.myr-chip[aria-pressed=true]{background:var(--m-akzent);color:var(--m-auf-akzent);border-color:var(--m-akzent)}
.myr-filter{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:0 0 9px}
.myr-filter>span{color:var(--m-leise);font-size:12px;margin-right:2px}
.myr-klein{font-size:12px;color:var(--m-leise)}
.myr-seite p.myr-klein{margin:4px 0 8px}
:where(.myr-seite) small{font-size:11px;color:var(--m-leise)}
.myr-liste{margin:4px 0 8px;padding:0 0 0 18px;list-style:disc}
.myr-liste li{margin:3px 0}
.myr-hilfe-tag{display:inline-block;font-size:11px;line-height:1.5;border-radius:3px;padding:0 5px;margin:2px 3px 0 0;background:#2a6a3a;color:#fff;white-space:nowrap}
.myr-hilfe-tag.myr-g1{background:#2e7d4a}.myr-hilfe-tag.myr-g2{background:#7d621a}.myr-hilfe-tag.myr-g3{background:#8a3a3a}
.myr-hilfe-tag.myr-poly{background:#5a3a8a}.myr-hilfe-tag.myr-mono{background:#33556b}.myr-hilfe-tag.myr-shop{background:#2f6fa8}
.myr-hilfe-tag.myr-versteckt{background:#c9a800;color:#222}
.myr-seite .myr-hilfe-bild{flex:none;display:inline-flex;align-items:center;justify-content:center;width:72px;height:72px;object-fit:cover;border-radius:6px;border:1px solid var(--m-akzent);background:var(--m-tief);
  color:var(--m-akzent);font-size:22px;font-weight:bold}
.myr-hilfe-bild.myr-ersatz{border-style:dashed}
.myr-hilfe-kopf{display:flex;gap:9px;align-items:center;margin-bottom:6px}
.myr-hilfe-kopf>div{flex:1;min-width:0}
.myr-bildkarte .myr-hilfe-kopf{align-items:flex-start;margin:0}
.myr-seite .myr-karte .myr-tabelle td,.myr-seite .myr-karte .myr-tabelle th{padding:4px 5px}
.myr-balken{height:5px;background:var(--m-tief);border-radius:3px;margin-top:6px;overflow:hidden}
.myr-balken>span{display:block;height:100%;background:var(--m-akzent)}
.myr-seite table.myr-werte{width:100%;border-collapse:collapse;border:0;margin:0;background:none;font-size:13px}
.myr-seite .myr-werte th,.myr-seite .myr-werte td{padding:2px 3px;border:0;border-bottom:1px solid #1d4a2a;background:none;color:var(--m-text);text-align:left;vertical-align:top;font-weight:normal}
.myr-seite .myr-werte th{color:var(--m-leise);width:44%}
.myr-seite .myr-tabelle tbody tr.myr-gruppe td{background:var(--m-linie);font-weight:bold}
.myr-seite .myr-tabelle tbody tr.myr-summe td{background:#1c5a2d;font-weight:bold}
.myr-seite .myr-tabelle tbody tr td.myr-gold{background:#6b5200;color:var(--m-merk);font-weight:bold}
.myr-seite .myr-tabelle tbody tr td.myr-gruen{background:#1c6a35;color:#b6f5c6;font-weight:bold}
.myr-seite .myr-tabelle tbody tr.myr-verlust td{background:#4a1d17}
.myr-fest th:first-child,.myr-fest td:first-child{position:sticky;left:0;z-index:1}
.myr-fuss{margin:16px 0 0;text-align:center;font-size:12px;color:var(--m-leise)}
.myr-hilfe-rechts{display:inline-flex;gap:7px;align-items:center;cursor:pointer}
@media (max-width: 959px){.myr-chip{min-height:40px;border-radius:20px;padding:6px 13px;font-size:13px}.myr-werte{font-size:14px}}
`;
  const UNBEKANNT = "unbekannt";
  let speedWerte = null; // Schalter oben rechts; ohne eigene Wahl gilt der Server, auf dem man ist
  const speed = () => speedWerte ?? Seite.server === "s";
  const zahl = (n, stellen = 0) => (n == null || Number.isNaN(n) ? "–" : Number(n.toFixed(stellen)).toLocaleString("de-DE", { maximumFractionDigits: stellen }));
  const euro = (n) => (n == null ? "–" : zahl(n, 2) + "\u00a0€");
  const dauer = (minuten, sp = speed()) => {
    const s = Math.round(minuten * (sp ? 12 : 60)), zwei = (n) => String(n).padStart(2, "0"), tage = Math.floor(s / 86400);
    return (tage ? tage + "\u00a0T " : "") + Math.floor(s % 86400 / 3600) + ":" + zwei(Math.floor(s % 3600 / 60)) + (s % 60 ? ":" + zwei(s % 60) : "") + "\u00a0h";
  };
  const el = (tag, klasse, ...kinder) => Dom.bau(tag, klasse ? { class: klasse } : {}, ...kinder.flat(2).filter((k) => k != null && k !== false && k !== ""));
  const satz = (text) => text.split(/(\*\*[^*]+\*\*|_[^_]+_)/).filter(Boolean).map((t) =>
    t.startsWith("**") ? el("b", "", t.slice(2, -2)) : /^_.+_$/.test(t) ? el("i", "", t.slice(1, -1)) : t);
  const absatz = (text) => el("p", "myr-klein", satz(text));
  const liste = (punkte) => el("ul", "myr-liste", punkte.map((p) => el("li", "", typeof p === "string" ? satz(p) : p)));
  const titel = (text, ...dazu) => el("h3", "myr-h", text, dazu);
  const tag = (text, art) => el("span", "myr-hilfe-tag" + (art ? " myr-" + art : ""), text);
  const karten = (...k) => el("div", "myr-karten", k);
  const werte = (zeilen) => el("table", "myr-werte", el("tbody", "", zeilen.filter(Boolean).map(([name, ...wert]) => el("tr", "", el("th", "", name), el("td", "", wert)))));
  const bild = (pfad, name, klasse = "myr-hilfe-bild") => {
    const b = Dom.bau("img", { class: klasse, src: pfad, alt: name, loading: "lazy" });
    b.addEventListener("error", () => b.replaceWith(el("span", klasse + " myr-ersatz", name.charAt(0).toUpperCase())));
    return b;
  };
  const bildkarte = (pfad, name, ...inhalt) => {
    const k = Ui.karte(null, el("div", "myr-hilfe-kopf", [].concat(pfad).map((p) => bild(p, name)), el("div", "", inhalt)));
    k.classList.add("myr-bildkarte");
    k.dataset.myrName = name;
    return k;
  };
  const chip = (text, an, fn) => {
    const k = Dom.bau("button", { type: "button", class: "myr-chip", "aria-pressed": String(!!an) }, text);
    k.addEventListener("click", fn);
    return k;
  };
  const auswahl = (stand, feld, wahl) => wahl.map(([wert, text]) => chip(text, stand[feld] === wert, () => { stand[feld] = wert; neu(text); }));
  const umschalter = (stand, feld, text) => chip(text, stand[feld], () => { stand[feld] = !stand[feld]; neu(text); });
  const filter = (...teile) => el("div", "myr-filter", teile);
  const neu = (text) => {
    Rahmen.neu();
    const k = text && Dom.alle(".myr-inhalt button").find((b) => Dom.text(b) === text);
    if (k) k.focus({ preventScroll: true });
  };
  const tabelle = ({ stand, spalten, zeilen, gruppe, gruppenTitel }) => {
    const sp = spalten.find((s) => s.id === stand.sort), r = stand.auf ? 1 : -1, gruppiert = gruppe && sp === spalten[0];
    const nach = (a, b) => {
      const x = sp.wert(a), y = sp.wert(b);
      if (x == null || y == null) return (x == null) - (y == null); // Unbekanntes immer unten
      return r * (typeof x === "string" ? x.localeCompare(y, "de") : x - y);
    };
    const sortiert = sp ? [...zeilen].sort((a, b) => (gruppiert ? r * (gruppe(a) - gruppe(b)) : 0) || nach(a, b)) : zeilen;
    const kopf = spalten.map((s) => {
      const k = Dom.bau("button", { type: "button", class: "myr-sortierer" }, s.titel), th = el("th", s.zahl ? "myr-zahl" : "", k);
      th.scope = "col";
      if (s === sp) th.setAttribute("aria-sort", stand.auf ? "ascending" : "descending");
      k.addEventListener("click", () => { stand.auf = s === sp ? !stand.auf : !!s.auf; stand.sort = s.id; neu(s.titel); });
      if (s.tip) Ui.tip(k, s.tip);
      return th;
    });
    let davor = null;
    const koerper = sortiert.flatMap((z) => {
      const tr = el("tr", "", spalten.map((s) => {
        let c = s.zeige(z);
        if (!c || c instanceof Node || Array.isArray(c) || typeof c !== "object") c = { inhalt: c };
        const td = el("td", [s.zahl ? "myr-zahl" : "", c.klasse || ""].join(" ").trim(), c.inhalt);
        return c.tip ? Ui.tip(td, c.tip) : td;
      }));
      if (!gruppiert || gruppe(z) === davor) return [tr];
      davor = gruppe(z);
      const td = el("td", "", gruppenTitel(davor));
      td.colSpan = spalten.length;
      return [el("tr", "myr-gruppe", td), tr];
    });
    const rolle = el("div", "myr-rolle myr-fest", el("table", "myr-tabelle", el("thead", "", el("tr", "", kopf)), el("tbody", "", koerper)));
    rolle.addEventListener("scroll", () => { stand.links = rolle.scrollLeft; });
    queueMicrotask(() => { rolle.scrollLeft = stand.links || 0; });
    return rolle;
  };
  const plaetze = (n) => zahl(n, 1) + (n === 1 ? " Regalplatz" : " Regalplätze");
  function behausungTip(g) {
    const wort = g.becken ? "Nestbecken" : "Nest";
    const kleiner = (was, k) => k && "Nächstkleineres " + was + ": " + k.name + " reicht bis " + zahl(k.ab75) + " Arbeiterinnen (75 %) bzw. " + zahl(k.voll) + " (100 %).";
    const eng = (was, t) => t.belegt > Behausung.BREMSE && "Hinweis: Über 75 % Belegung ab ca. " + zahl(t.ab75) + " Arbeiterinnen (" + was + "), laut Spiel wächst die Kolonie dann langsamer.";
    return [
      wort + " " + g.nest.name + ", Formicarium " + g.formi.name + ".",
      "Rechnung: " + Behausung.rechnung(g) + ".",
      kleiner(wort, g.nest.kleiner), kleiner("Formicarium", g.formi.kleiner),
      g.becken && g.nest.kleiner && "Als Nestbecken wäre " + g.nest.kleiner.name + " bei ca. " + zahl(g.nest.kleiner.voll) + " Arbeiterinnen (" + Math.round(g.nest.kleiner.voll / g.arbeiterinnen * 100) + " % der Höchstzahl) voll.",
      "Regalplätze " + zahl(g.regal, 1) + (g.becken ? " (nur das Formicarium; das Nestbecken belegt keine Regalplätze)." : "; Nester belegen keinen Regalplatz."),
      g.formi.bedarf <= Behausung.platz("riesige Anlage") && "Mit riesiger Anlage (ASW-Aktion: 150 ASW-Punkte + 1 Regal) 0 Regalplätze; sie braucht einen eigenen Platz in der Wohnung (Bedarf " + zahl(g.formi.bedarf, 2) + " ≤ 200.000: passt).",
      eng(wort, g.nest), eng("Formicarium", g.formi),
      g.haselnuss && "Sonderfall Haselnuss: Wird die Art selten in einer Haselnuss gefunden (verbraucht dann kein Reagenzglas), wächst sie in der Mini Arena aus, weil die Haselnuss mehr Platz bietet als das Reagenzglas: 0,5 Regalplätze."
    ].filter(Boolean).join("\n");
  }
  function abweichung(g) {
    if (g.haselnuss) return "Max. Nest und Formi gelten für den seltenen Fund in einer Haselnuss (" + g.haselnuss + ", 0,5 Regalplätze); normal braucht die Art " + g.nest.name + " und " + g.formi.name + ".";
    const nest = Behausung.stufe(g.tabelle.nest) !== Behausung.stufe(g.nest.name), formi = Behausung.stufe(g.tabelle.formi) !== Behausung.stufe(g.formi.name);
    return !nest && !formi ? null : "Die Rechnung ergibt "
      + [nest && g.nest.name + " statt " + g.tabelle.nest + " (Bedarf mit Brut " + zahl(g.nest.bedarf, 2) + ", bei 98 % der Höchstzahl zu " + zahl(g.nest.belegt) + " % belegt)", formi && g.formi.name + " statt " + g.tabelle.formi].filter(Boolean).join(" und ") + ".";
  }
  const POLYGYNIE = "**Polygynie:** Die meisten Angaben beziehen sich auf eine Königin; bei polygynen Arten bringt jede Königin denselben Zuwachs an Arbeiterinnen.";
  function forschungsstand() {
    const roh = Object.entries(Zustand.lies("forschung") || {}), stand = {}, lage = {};
    roh.forEach(([id, wert]) => {
      const m = /^(\d+)(?: (moeglich|gesperrt))?$/.exec(wert);
      if (m && Forschung.zweig(id)) { stand[id] = +m[1]; lage[id] = m[2]; }
    });
    if (!Object.keys(stand).length) return null;
    return { stufe: (id) => stand[id] ?? null,
      lage: (id) => (stand[id] >= Forschung.zweig(id).stufen.length ? "fertig" : lage[id] || Forschung.lage(id, stand)) };
  }
  const setzeSpeed = (an) => { speedWerte = an; Rahmen.neu(); };
  const stil = () => Dom.stil("myr-spielhilfe", CSS);
  return { UNBEKANNT, POLYGYNIE, speed, setzeSpeed, zahl, euro, dauer, el, satz, absatz, liste, titel, tag, karten, werte, bild, bildkarte, chip, auswahl, umschalter, filter, neu, tabelle,
    plaetze, behausungTip, abweichung, forschungsstand, stil };
})();
// spielhilfe/abzeichen.js
const HilfeAbzeichen = (() => {
  const { el } = Hilfe;
  function zeige(ziel) {
    Dom.stil("myr-hilfe-abzeichen", `.myr-abzeichen{list-style:none;margin:0;padding:0}.myr-abzeichen li{margin:4px 0}.myr-seite .myr-abzeichenbild{width:16px;height:16px;margin-right:3px;vertical-align:middle;border:0;border-radius:0;background:none;font-size:11px}`);
    ziel.append(Hilfe.absatz("Abzeichen und Symbole im Spielerprofil."), Hilfe.karten(Abzeichen.alle().map((g) => Ui.karte(g.titel,
      g.vorher ? el("p", "myr-klein", g.vorher) : "",
      el("ul", "myr-abzeichen", g.abzeichen.map((a) => el("li", "", a.bilder.map((b) => Hilfe.bild(b, a.name, "myr-hilfe-bild myr-abzeichenbild")), " ", el("b", "", a.name), a.text && el("span", "myr-klein", " " + a.text)))),
      g.nachher ? el("p", "myr-klein", g.nachher) : ""))));
  }
  return { zeige };
})();
// spielhilfe/ameisen.js
const HilfeAmeisen = (() => {
  const { el, zahl, tag } = Hilfe;
  const stand = { gruppe: 0, shop: false, poly: false, versteckt: false, suche: "", sort: "name", auf: null, offen: new Map() }; // offen: Art → Königinnen im Rechner
  const SORTIERUNG = [
    ["name", "Name", null, true],
    ["punkte", "Maximalpunkte", (a) => a.punkte],
    ["groesse", "Koloniegröße", (a) => a.arbeiterinnen],
    ["je", "Punkte je Arbeiterin", (a) => a.punkte / a.arbeiterinnen],
    ["asw", "ASW-Punkte", (a) => Arten.asw(a.punkte)],
    ["platz", "Platzbedarf je Arbeiterin", (a) => a.nest / a.arbeiterinnen, true]
  ];
  const sortierung = () => SORTIERUNG.find((s) => s[0] === stand.sort);
  const aufsteigend = () => stand.auf ?? !!sortierung()[3];
  const preis = (v) => {
    if (!v || (v.von == null && v.bis == null)) return v ? Hilfe.UNBEKANNT : "–";
    if (v.von === v.bis) return "ca. " + Hilfe.euro(v.von);
    return (v.von == null ? Hilfe.UNBEKANNT : zahl(v.von, 2)) + " – " + Hilfe.euro(v.bis);
  };
  function rechner(a) {
    const aus = el("span", ""), feld = Dom.bau("input", { type: "number", min: 1, max: 99, class: "myr-eingabe myr-koeniginnen", "aria-label": "Königinnen" });
    feld.value = stand.offen.get(a.name);
    const rechne = () => {
      const q = parseInt(feld.value, 10) || 1, m = Arten.max(a.name, q, Hilfe.speed());
      stand.offen.set(a.name, q);
      aus.replaceChildren(...(m.punkte == null ? ["Zuwachs unbekannt"] : ["→ ", el("b", "", zahl(m.arbeiterinnen)), " Arbeiterinnen, ", el("b", "", zahl(m.punkte)), " Punkte, Nest min. "
        + zahl(m.arbeiterinnen * a.nest / a.arbeiterinnen) + ", Formicarium min. " + zahl(m.arbeiterinnen * a.formi / a.arbeiterinnen)]));
    };
    feld.addEventListener("input", rechne);
    rechne();
    return el("div", "myr-rechner", el("label", "", "Königinnen: ", feld), " ", aus);
  }
  function details(a, g) {
    const teil = Hilfe.speed() ? 5 : 1, z = a.zuwachs[Hilfe.speed() ? "s" : "n"], [ei, larve, puppe] = a.dauer, frei = Forschung.fuerArt(a.name), hinweis = g && Hilfe.abweichung(g);
    const je = (n) => [zahl(n, 2) + " ", el("small", "", "(" + zahl(n / a.arbeiterinnen, 4) + " je Arbeiterin)")];
    return [Hilfe.werte([
      ["Polygyn", !a.polygyn ? "nein" : z == null ? "ja, Zuwachs unbekannt" : "ja, " + zahl(z) + " Arbeiterinnen je weitere Königin"],
      ["Punkte / Arbeiterin", zahl(a.punkte / a.arbeiterinnen, 3)],
      ["Fundorte", a.fundorte.join(", ") || "–"],
      ["Platzbedarf Nest", je(a.nest)],
      ["Platzbedarf Formicarium", je(a.formi)],
      a.brutTabelle != null && ["Brut (nur im Nest)", zahl(a.brutTabelle, 3) + " Platz je Arbeiterin"],
      hinweis && ["Hinweis zu Nest und Formi", hinweis],
      ["Futter", a.futter],
      a.name === "Marsameise" && ["Hinweis", "Eine reine Spiel-Art, inspiriert von ", el("i", "", "Martialis heureka"), " (2008 beschriebene augenlose Ameise; „wie vom Mars“)."],
      ["Entwicklung", ei == null ? "–" : ["Ei " + zahl(ei / teil, 1) + " h · Larve " + zahl(larve / teil, 1) + " h · Puppe " + zahl(puppe / teil, 1) + " h ", el("small", "", "(Σ " + zahl((ei + larve + puppe) / teil, 1) + " h)")]],
      ["Shop-Preis", Hilfe.euro(a.preis)],
      ["Freischaltung", frei ? Forschung.zweig(frei.zweig).name + ", Stufe " + frei.stufe : "–"]
    ]), a.polygyn && rechner(a), galerie(a)];
  }
  function galerie(a) {
    const bilder = Arten.bilder(a.name).map((b) => {
      const text = b.stufe === "Shop" ? "Shop" : "Stufe " + b.stufe, i = Dom.bau("img", { src: b.pfad, alt: text, loading: "lazy" });
      i.addEventListener("error", () => Dom.weg(i));
      return Ui.tip(i, text);
    });
    return bilder.length ? el("div", "myr-galerie", el("b", "", "Bilder je Wachstumsstufe"), el("div", "", bilder)) : null;
  }
  function karte(a, meiste) {
    const offen = stand.offen.has(a.name), g = Behausung.noetig(a.name, 1, Hilfe.speed()), k = el("div", "myr-karte myr-art"), bilder = Arten.bilder(a.name);
    const balken = el("div", "myr-balken", Dom.bau("span", { style: "width:" + Math.max(3, Math.round(100 * Math.sqrt(a.punkte / meiste))) + "%" }));
    const kopf = el("div", "myr-hilfe-kopf", Hilfe.bild(bilder.length ? bilder[bilder.length - 1].pfad : "", a.name), el("div", "", el("b", "", el("i", "", a.name)),
      el("div", "", tag(Arten.GRUPPEN[a.gruppe], "g" + a.gruppe), tag(a.polygyn ? "poly" : "mono", a.polygyn ? "poly" : "mono"), a.verkauf && tag("im Shop", "shop"), a.versteckt && tag("versteckt", "versteckt")),
      Ui.tip(balken, "Anteil an der höchsten Maximalpunktzahl (Wurzelskala)")));
    const mehr = Dom.bau("button", { type: "button", class: "myr-mehr", "aria-expanded": String(offen) }, offen ? "▲ weniger" : "▼ Details");
    const platz = g && Ui.tip(el("b", "", Hilfe.plaetze(g.regal) + (g.becken ? " (Nestbecken: 0)" : "")), Hilfe.behausungTip(g));
    k.dataset.myrName = a.name;
    k.append(kopf, Hilfe.werte([
      ["Max. Punkte", el("b", "", zahl(a.punkte))],
      ["Max. Kolonie", zahl(a.arbeiterinnen) + " Arbeiterinnen"],
      ["ASW-Punkte", zahl(Arten.asw(a.punkte))],
      ["Verkaufspreis", preis(a.verkauf)],
      ["Max. Nest", g.tabelle.nest, g.haselnuss && [" ", Hilfe.bild("/img/items/item_haselnuss.jpg", "Haselnuss", "myr-mini")]],
      ["Max. Formi", g.tabelle.formi],
      ["Platzbedarf", platz]
    ]), mehr, ...(offen ? details(a, g).filter(Boolean) : []));
    mehr.addEventListener("click", () => {
      if (offen) stand.offen.delete(a.name); else stand.offen.set(a.name, 2);
      const frisch = karte(a, meiste);
      k.replaceWith(frisch);
      frisch.querySelector(".myr-mehr").focus({ preventScroll: true });
    });
    kopf.addEventListener("click", (ev) => { if (!balken.contains(ev.target)) mehr.click(); });
    return k;
  }
  function fuelle(ziel) {
    const q = stand.suche.trim().toLowerCase(), alle = Arten.alle(), [, , wert] = sortierung(), r = aufsteigend() ? 1 : -1;
    const meiste = Math.max(...alle.map((a) => a.punkte)), name = (a, b) => (a.name < b.name ? -1 : 1);
    const arten = alle.filter((a) => (!stand.gruppe || a.gruppe === stand.gruppe) && (!stand.shop || a.verkauf) && (!stand.poly || a.polygyn) && (!stand.versteckt || a.versteckt)
      && (!q || (a.name + " " + a.fundorte.join(", ")).toLowerCase().includes(q)))
      .sort((a, b) => (wert ? r * (wert(a) - wert(b)) || name(a, b) : r * name(a, b)));
    ziel.replaceChildren(arten.length ? Hilfe.karten(arten.map((a) => karte(a, meiste))) : el("p", "", "Keine Art entspricht dem Filter."),
      el("p", "myr-klein", arten.length + " von " + alle.length + " Arten"));
  }
  function zeige(ziel) {
    Dom.stil("myr-hilfe-ameisen", `
.myr-steckbriefe .myr-karten{align-items:start}.myr-art .myr-hilfe-kopf{cursor:pointer}.myr-mini{height:30px;vertical-align:middle;border-radius:3px}
.myr-seite button.myr-mehr{appearance:none;display:block;width:100%;background:none;border:0;padding:6px 0 2px;margin:0;color:var(--m-link);font:inherit;font-size:12px;cursor:pointer}
.myr-seite button.myr-mehr:hover{color:#fff}
.myr-rechner{margin-top:7px;padding:6px 8px;background:var(--m-tief);border-radius:4px}.myr-seite input.myr-koeniginnen{width:64px}
.myr-galerie{margin-top:8px}.myr-galerie>div{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.myr-galerie img{height:60px;border-radius:3px;border:1px solid var(--m-linie)}
.myr-suchfeld{width:170px}
@media (max-width: 959px){.myr-seite button.myr-mehr{min-height:40px}}`);
    const liste = el("div", "myr-steckbriefe"), suche = Dom.bau("input", { type: "search", class: "myr-eingabe myr-suchfeld", placeholder: "Art oder Fundort", "aria-label": "Art oder Fundort" });
    suche.value = stand.suche;
    suche.addEventListener("input", () => { stand.suche = suche.value; fuelle(liste); });
    const wahl = Dom.bau("select", { class: "myr-eingabe", "aria-label": "Sortierung" }, ...SORTIERUNG.map(([w, t]) => Dom.bau("option", { value: w }, t)));
    wahl.value = stand.sort;
    wahl.addEventListener("change", () => { stand.sort = wahl.value; stand.auf = null; Rahmen.neu(); });
    ziel.append(
      Hilfe.filter(Hilfe.auswahl(stand, "gruppe", [[0, "Alle"], [1, Arten.GRUPPEN[1]], [2, Arten.GRUPPEN[2]], [3, Arten.GRUPPEN[3]]]),
        Hilfe.umschalter(stand, "shop", "im Shop"), Hilfe.umschalter(stand, "poly", "polygyn"), Hilfe.umschalter(stand, "versteckt", "versteckt")),
      Hilfe.filter(suche, el("span", "", "Sortierung"), wahl, Ui.tip(Hilfe.chip(aufsteigend() ? "▲ aufsteigend" : "▼ absteigend", false, () => { stand.auf = !aufsteigend(); Hilfe.neu(stand.auf ? "▲ aufsteigend" : "▼ absteigend"); }), "Sortierrichtung umkehren")),
      Hilfe.absatz(Hilfe.POLYGYNIE), liste);
    fuelle(liste);
  }
  return { zeige };
})();
// spielhilfe/asw.js
const HilfeAsw = (() => {
  const { el, euro, dauer } = Hilfe;
  function zeige(ziel) {
    const speed = Hilfe.speed();
    ziel.append(
      Hilfe.absatz("Die **Ameisenschutzwarte (ASW)** findest du unter _Draußen → Ameisenschutzwarte_ mit den Unterseiten _Statistik_, _Kolonie auswildern_, _ehemalige Kolonien_ und _Aktionen_. Die Mitgliedschaft schaltet die Forschung _Ameisenschutzwarte (ASW)_ frei (siehe Forschungsbaum)."),
      Hilfe.absatz("**ASW-Punkte** erhältst du, indem du Kolonien auswilderst; für nicht einheimische Arten fällt dabei eine Gebühr an. Wie viele Punkte welche Art bringt, steht in den Reitern Ameisen und Vergleich. "
        + "**Formel:** ASW-Punkte = ⌊√(√P / 7 + P / 5000) × 10 − 6⌋ (abgerundet, mindestens 1), dabei ist P die Punktzahl der Kolonie."),
      Hilfe.titel("Aktionen (Draußen → Ameisenschutzwarte → Aktionen)"),
      Hilfe.absatz("Beim Herstellen werden die **ASW-Punkte verbraucht**. Auf dem Speedserver dauert alles ein Fünftel, die Kosten bleiben gleich."),
      Hilfe.karten(Jobs.asw().map((a) => Hilfe.bildkarte("/img/" + a.bild, a.name, el("b", "", a.name), el("div", "myr-klein", a.text), Hilfe.werte([
        ["Verbraucht", el("b", "", a.punkte + "\u00a0ASW-Punkte"), a.dazu && " (+ " + a.dazu + ")"],
        ["Dauer", dauer(a.minuten), speed && el("small", "", " (Normalserver " + dauer(a.minuten, false) + ")")],
        ["Kosten", euro(a.kosten)]
      ]))))
    );
  }
  return { zeige };
})();
// spielhilfe/baum.js
const HilfeBaum = (() => {
  const { el, zahl, euro, dauer } = Hilfe;
  const offen = new Set(); // aufgeklappte Zweige
  const GRUPPEN = { arten: ["Ameisenarten & Suchen", "#4fa8d8"], futter: ["Futter & Sammeln", "#E8963C"], bio: ["Biologie & Wachstum", "#d9c34a"], hand: ["Handwerk", "#b08adf"], jobs: ["Jobs & ASW", "#d96a8a"], stamm: ["Stamm", "#3CAC56"] };
  const KARTEN = [
    ["allg",     "Allgemeines|über Ameisen",     "stamm",  0, -1, 0],
    ["einh",     "Einheimische|Arten",           "arten",  0,  0, 0],
    ["sued",     "Südeuropäische|Arten",         "arten",  0,  1, 1],
    ["exot",     "Exotische|Arten",              "arten",  0,  2, 1],
    ["blaetter", "Blätter-|sammeln",             "futter", 0,  3, 1],
    ["ausb",     "Ausbruchschutz",               "futter", 1,  0, 1],
    ["bonus",    "Forschungs-|bonus",            "bio",    1,  1, 1],
    ["find",     "Ameisen finden|und bestimmen", "arten",  1,  2, 1],
    ["jobs",     "Jobver-|besserungen",          "jobs",   1,  3, 1],
    ["futt",     "Futtertiere",                  "futter", 2,  0, 0],
    ["zucht",    "Futtertier-|zucht",            "futter", 2,  1, 1],
    ["samen",    "Samen-|sammeln",               "futter", 2,  2, 1],
    ["zucker",   "Zuckerwasser|selbst|herstellen", "futter", 2,  3, 1],
    ["hand",     "Handwerkliches|Geschick",      "hand",   2,  4, 1],
    ["bio",      "Biologie der|Ameisen",         "bio",    3,  0, 0],
    ["poly",     "Polygynie",                    "bio",    3,  1, 1],
    ["wachs",    "Ameisen-|wachstum",            "bio",    3,  2, 1],
    ["form",     "Formicarien-|bau",             "hand",   3,  3, 1],
    ["nest",     "Nestbau",                      "hand",   3,  4, 1],
    ["asw",      "Ameisen-|schutzwarte",         "jobs",   3,  5, 1]
  ];
  const ZWEIGE = { jobs: ["jk", "jv", "jf"] };
  const LINIEN = [
    ["allg", "einh", 3], ["allg", "ausb", 4], ["allg", "futt", 5], ["allg", "bonus", 7], ["allg", "bio", 8], ["allg", "find", 8], ["allg", "jobs", 11],
    ["einh", "sued", 2], ["sued", "exot", 4], ["exot", "blaetter", 3],
    ["futt", "zucht", 10], ["futt", "samen", 10], ["futt", "zucker", 6], ["bio", "zucker", 6, "seite dazu"],
    ["bio", "poly", 5], ["bio", "wachs", 7], ["bio", "form", 3], ["bio", "nest", 4], ["bio", "asw", 4], ["hand", "form", 2, "seite"], ["hand", "nest", 2, "seite"]
  ];
  const BEDINGUNG = { hand: "1000 Pkt." };
  const DAZU = {
    asw: "Aktionen der ASW (riesige Anlage, Riesen YTong Nest, Käferlarven) stehen im Reiter ASW.",
    samen: "Erhöht nur den Ertrag; Körner und Samen sammeln kann man schon mit Futtertiere Stufe 6."
  };
  const LAGE = { fertig: ["✓ fertig", "gut"], moeglich: ["▸ möglich", "merk"], gesperrt: ["✕ gesperrt", "schlecht"], unklar: ["? unklar", "leise"] };
  function lageVon(forschung, zweige) {
    const l = zweige.map(forschung.lage);
    return l.every((x) => x === "fertig") ? "fertig" : ["moeglich", "unklar"].find((x) => l.includes(x)) || "gesperrt";
  }
  function standVon(forschung, zweige) {
    const s = zweige.map(forschung.stufe);
    return s.includes(null) ? null : Format.summe(s);
  }
  const BREIT = 138, RUECK = 14, RAND = 4;
  const svg = (name, attr, ...kinder) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attr).forEach(([k, v]) => e.setAttribute(k, v));
    e.append(...kinder);
    return e;
  };
  function zeichnung(forschung) {
    const HOCH = forschung ? 78 : 66, ZEILE = HOCH + 24, LEISTE = HOCH + 14, OBEN = LEISTE + 24; // mit Stand eine Zeile mehr je Karte
    const spalten = [RAND, 0, 0, 0], platz = new Map();
    for (let s = 1; s < 4; s++) spalten[s] = spalten[s - 1] + BREIT + RUECK * (KARTEN.some((k) => k[3] === s - 1 && k[5]) ? 1 : 0) + (s === 3 ? 46 : 10);
    KARTEN.forEach(([id, , gruppe, spalte, zeile, rueck]) => platz.set(id, { x: spalten[spalte] + rueck * RUECK, y: zeile < 0 ? 3 : OBEN + zeile * ZEILE, spalte, rueck, farbe: GRUPPEN[gruppe][1] }));
    const breite = spalten[3] + BREIT + RUECK + RAND, hoehe = OBEN + Math.max(...KARTEN.map((k) => k[4])) * ZEILE + HOCH + 6;
    const wurzel = platz.get("allg"), abzweige = LINIEN.filter((l) => l[0] === "allg").map((l) => platz.get(l[1])).map((p) => (p.rueck ? p.x - 7 : p.x + 20));
    const links = Math.min(...abzweige), rechts = Math.max(...abzweige), mitte = (links + rechts) / 2;
    wurzel.x = mitte - BREIT / 2;
    const linien = [svg("path", { d: `M${mitte} ${wurzel.y + HOCH}V${LEISTE}M${links} ${LEISTE}H${rechts}`, class: "myr-linie", stroke: GRUPPEN.stamm[1] })], plaketten = [];
    const linie = (d, farbe, dazu) => linien.push(svg("path", { d, class: "myr-linie" + (dazu ? " myr-dazu" : ""), stroke: farbe }));
    const plakette = (x, y, text, farbe, tip, dazu) => {
      const w = Math.max(32, Math.round(text.length * 5.2 + 9));
      plaketten.push(Ui.tip(svg("g", { class: "myr-plakette" + (dazu ? " myr-dazu" : "") }, svg("rect", { x: x - w / 2, y: y - 7.5, width: w, height: 15, rx: 7.5, stroke: farbe }), svg("text", { x, y: y + 3.4, "text-anchor": "middle" }, text)), tip));
    };
    LINIEN.forEach(([von, nach, stufe, art = ""]) => {
      const p = platz.get(von), k = platz.get(nach), dazu = art.includes("dazu"), oben = k.y - 8, mp = p.y + HOCH / 2, mk = k.y + HOCH / 2;
      let x = k.x + 20, y = oben;
      if (art.includes("seite") && p.x < k.x) {
        y = mk === mp ? mp : k.y + HOCH - 14; x = k.x - 22;
        linie(`M${p.x + BREIT} ${mp}H${spalten[k.spalte] - 30}V${y}H${k.x}`, k.farbe, dazu);
      } else if (art.includes("seite")) {
        y = mk; x = k.x + BREIT + 22;
        linie(`M${p.x} ${mp}H${p.x - 12}V${y}H${k.x + BREIT + 4}`, k.farbe, dazu);
      } else if (von === "allg") linie(k.rueck ? `M${k.x - 7} ${LEISTE}V${oben}H${k.x + 6}` : `M${x} ${LEISTE}V${oben}`, k.farbe);
      else linie(k.x === p.x ? `M${x} ${p.y + HOCH}V${oben}` : `M${p.x + 9} ${p.y + HOCH}V${oben}H${k.x + 6}`, k.farbe);
      plakette(x, y, "St. " + stufe, k.farbe, "Voraussetzung: " + Forschung.zweig(von).name + ", Stufe " + stufe + (dazu ? " (zusätzlich)" : ""), dazu);
    });
    Object.entries(BEDINGUNG).forEach(([id, text]) => { const p = platz.get(id); plakette(p.x + 32, p.y - 8, text, p.farbe, "Voraussetzung: " + Forschung.zweig(id).braucht); });
    const karten = KARTEN.map(([id, name]) => {
      const bild = Forschung.BILDER[id === "jobs" ? "jf" : id];
      const p = platz.get(id), zweige = ZWEIGE[id] || [id], s = Forschung.summe(zweige), zeilen = name.split("|"), braucht = Forschung.zweig(zweige[0]).braucht;
      const lage = forschung && lageVon(forschung, zweige), stand = forschung && standVon(forschung, zweige);
      const g = svg("g", { class: "myr-knoten" + (lage ? " myr-" + lage : ""), transform: `translate(${p.x} ${p.y})`, "data-myr-zweig": id },
        svg("rect", { width: BREIT, height: HOCH, rx: 6, stroke: p.farbe, class: "myr-flaeche" }),
        svg("rect", { x: 5, y: 5, width: 34, height: 34, rx: 4, class: "myr-leer" }), svg("text", { x: 22, y: 29, "text-anchor": "middle", class: "myr-buchstabe" }, name.charAt(0)),
        ...zeilen.map((t, i) => svg("text", { x: 46, y: 15 + i * 11.5, class: "myr-name" }, t)),
        svg("text", { x: 6, y: 49 }, s.stufen + " St. · " + zahl(s.kosten, 1) + " €"), svg("text", { x: 6, y: 60 }, dauer(s.minuten)));
      if (bild) {
        const b = svg("image", { href: "/img/tasks/research_" + bild + ".jpg", x: 5, y: 5, width: 34, height: 34, preserveAspectRatio: "xMidYMid slice" });
        b.addEventListener("error", () => Dom.weg(b));
        g.append(b);
      }
      if (lage) g.append(svg("text", { x: 6, y: 72, class: "myr-lage" }, LAGE[lage][0] + (stand != null && lage !== "fertig" ? " " + stand + "/" + s.stufen : "")));
      return Ui.tip(g, [name.replace(/-\|(?=[a-zäöü])/g, "").replace(/\|/g, " "), s.stufen + " Stufen, " + zahl(s.punkte) + " Punkte, " + zahl(s.kosten, 2) + " €, " + dauer(s.minuten),
        lage && "Stand: " + LAGE[lage][0].slice(2) + (stand == null ? "" : ", " + stand + " von " + s.stufen + " Stufen erforscht"), braucht && "Voraussetzung: " + braucht, DAZU[id]].filter(Boolean).join("\n"));
    });
    return el("div", "myr-rolle", svg("svg", { viewBox: `0 0 ${breite} ${hoehe}`, class: "myr-baum", role: "group", "aria-label": "Forschungsbaum" }, ...linien, ...karten, ...plaketten));
  }
  function stufen(z, stand) {
    const s = Forschung.summe(z.id), zelle = (inhalt, art) => el("td", art || "myr-zahl", inhalt);
    return el("div", "myr-rolle", el("table", "myr-tabelle", el("thead", "", el("tr", "", ["St.", "Bezeichnung", "Pkt", "Kosten", "Dauer", "Voraussetzung / Sonstiges"].map((k, i) => el("th", i === 1 || i === 5 ? "" : "myr-zahl", k)))),
      el("tbody", "", z.stufen.map((x, i) => el("tr", "", zelle([stand > i && el("span", "myr-gut", "✓ "), String(i + 1)]), zelle(x.name || "–", "myr-text"), zelle(zahl(x.punkte)), zelle(euro(x.kosten)), zelle(dauer(x.minuten)),
        zelle([x.braucht && el("b", "", x.braucht), x.braucht && x.bringt && "; ", x.bringt], "myr-text"))),
        el("tr", "myr-summe", zelle(""), zelle("Gesamt", "myr-text"), zelle(zahl(s.punkte)), zelle(euro(s.kosten)), zelle(dauer(s.minuten)), zelle("")))));
  }
  function klappe(z, forschung) {
    const s = Forschung.summe(z.id), lage = forschung && forschung.lage(z.id), stand = forschung && forschung.stufe(z.id), ort = el("div", "");
    const fuelle = () => { if (!ort.childElementCount) ort.append(stufen(z, stand)); };
    const kopf = el("span", "", el("b", "", z.name), " ", el("small", "", s.stufen + " St. · " + euro(s.kosten) + " · " + dauer(s.minuten)),
      lage && [" ", el("small", "myr-" + LAGE[lage][1], LAGE[lage][0] + (stand == null || lage === "fertig" ? "" : ", " + stand + " von " + s.stufen))]);
    if (offen.has(z.id)) fuelle();
    return Ui.klappe(kopf, el("div", "", z.braucht && el("p", "myr-klein", "Voraussetzung: " + z.braucht), z.hinweis && el("p", "myr-klein", z.hinweis), ort),
      { offen: offen.has(z.id), beim: (auf) => { if (auf) { offen.add(z.id); fuelle(); } else offen.delete(z.id); } });
  }
  function zeige(ziel) {
    Dom.stil("myr-hilfe-baum", `
.myr-seite svg.myr-baum{display:block;width:100%;min-width:570px;height:auto;box-sizing:border-box;background:var(--m-tief);border:1px solid var(--m-linie);border-radius:6px}
.myr-baum text{fill:var(--m-leise);font:8.8px Verdana,Arial,sans-serif}
.myr-baum text.myr-name{fill:#fff;font-size:10.5px;font-weight:bold}
.myr-baum text.myr-buchstabe{fill:var(--m-akzent);font-size:20px;font-weight:bold}
.myr-baum .myr-leer{fill:var(--m-tief);stroke:var(--m-akzent);stroke-dasharray:3 2}
.myr-baum .myr-flaeche{fill:var(--m-flaeche);stroke-width:1.6}
.myr-linie{fill:none;stroke-width:1.5;opacity:.75}.myr-linie.myr-dazu{stroke-dasharray:4 3}
.myr-plakette rect{fill:var(--m-tief);stroke-width:1.3}.myr-plakette.myr-dazu rect{stroke-dasharray:3 2}.myr-plakette text{fill:var(--m-text);font-size:9.5px}
.myr-baum text.myr-lage{font-size:9px;font-weight:bold}
.myr-knoten.myr-fertig .myr-flaeche{fill:#1c5a2d}.myr-knoten.myr-fertig .myr-lage{fill:var(--m-gut)}
.myr-knoten.myr-moeglich .myr-flaeche{fill:#4a3d08}.myr-knoten.myr-moeglich .myr-lage{fill:var(--m-merk)}
.myr-knoten.myr-gesperrt .myr-flaeche{fill:#3b1c18}.myr-knoten.myr-gesperrt .myr-lage{fill:var(--m-schlecht)}
.myr-farben{display:flex;flex-wrap:wrap;gap:4px 13px;font-size:12px;margin:0 0 6px}.myr-farben i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}`);
    const forschung = Hilfe.forschungsstand(), alle = Forschung.alle(), s = Forschung.summe(alle.map((z) => z.id));
    ziel.append(
      Hilfe.absatz("Die Plakette am Ende jeder Linie nennt die benötigte Stufe des Vorgängers. Eine zweite Linie von der Seite ist eine weitere Voraussetzung, gestrichelt = nur zusätzlich; weitere Voraussetzungen stehen im Tooltip der Karte. "
        + "Auf jeder Karte: Stufen · Gesamtkosten, darunter die Gesamtdauer (" + (Hilfe.speed() ? "Speedserver" : "Normalserver") + "). Ein Buchstabe statt Bild: Bild nicht bekannt."),
      el("div", "myr-farben", Object.values(GRUPPEN).map(([name, farbe]) => el("span", "", Dom.bau("i", { style: "background:" + farbe }), name))),
      forschung ? el("div", "myr-farben", "Dein Stand:", Object.values(LAGE).map(([text, art]) => el("span", "myr-" + art, text))) : "",
      zeichnung(forschung),
      el("p", "myr-klein", Hilfe.satz("Alles erforscht: **" + zahl(s.punkte) + "** Punkte, **" + euro(s.kosten) + "**, **" + dauer(s.minuten) + "** (" + s.stufen + " Stufen).")),
      Hilfe.titel("Stufen je Zweig"), ...alle.map((z) => klappe(z, forschung))
    );
  }
  return { zeige, stufen, LINIEN };
})();
// spielhilfe/futter.js
const HilfeFutter = (() => {
  const { el, zahl, euro, tag } = Hilfe;
  const stand = { art: "", shop: "alle", zucht: false, sort: null, auf: true };
  const FARBE = { "Protein": "#d96a8a", "Zuckerhaltig": "#E8963C", "Körner": "#d9c34a", "Blätter": "#3CAC56" };
  const kurz = (art) => (art === "Zuckerhaltig" ? "Zucker" : art);
  const fest = (n, stellen) => n.toFixed(stellen).replace(".", ",");
  function zeige(ziel) {
    Dom.stil("myr-hilfe-futter", `.myr-punkt{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}.myr-futterart{white-space:nowrap}.myr-jegramm small{display:block}.myr-seite .myr-futterliste table.myr-tabelle :is(th,td){padding-left:4px;padding-right:4px}.myr-futterliste .myr-sortierer{letter-spacing:-.2px}.myr-seite .myr-zersetzung{display:inline-block;width:28px;margin:0 5px 0 0;vertical-align:middle}`);
    const forschung = Hilfe.forschungsstand(), stufe = (forschung && forschung.stufe("futt")) || 0;
    const alle = Futter.alle().map((f) => ({ ...f, eigen: Futter.rate(f.zersetzung, stufe), jeGramm: f.preis != null && f.gramm ? f.preis / f.gramm : null }));
    const groesste = Math.max(...alle.map((f) => f.zersetzung));
    const zeilen = alle.filter((f) => (!stand.art || f.art === stand.art) && (stand.shop === "alle" || (stand.shop === "shop") === (f.preis != null)) && (!stand.zucht || f.zuechtbar));
    const farbig = (f, klasse, stil = "") => Dom.bau("span", { class: klasse, style: stil + "background:" + (FARBE[f.art] || "#888") });
    ziel.append(
      Hilfe.filter(el("span", "", "Futterart"), Hilfe.auswahl(stand, "art", [["", "alle Arten"], ["Zuckerhaltig", "Zucker"], ["Protein", "Protein"], ["Körner", "Körner"], ["Blätter", "Blätter"]])),
      Hilfe.filter(Hilfe.auswahl(stand, "shop", [["alle", "alle"], ["shop", "im Shop"], ["ohne", "nicht im Shop"]]),
        Ui.tip(Hilfe.umschalter(stand, "zucht", "züchtbar"), "Futtertiere, die man mit der Forschung Futtertierzucht selbst züchten kann")),
      Hilfe.absatz("Die Zersetzungsrate je Tick bestimmt, wie schnell Futter verdirbt." + (stufe ? " Sie ist mit deiner Forschung _Futtertiere_ Stufe " + stufe + " gerechnet, der Grundwert steht im Tooltip." : "") + " Spalte anklicken = sortieren, nochmal klicken = umkehren."),
      el("div", "myr-futterliste", Hilfe.tabelle({ stand, zeilen, spalten: [
        { id: "name", titel: "Futter", auf: true, wert: (f) => f.name, zeige: (f) => [f.name + " ", f.preis != null && tag("Shop", "shop"), " ", f.zuechtbar && tag("züchtbar")] },
        { id: "art", titel: "Art", auf: true, wert: (f) => f.art, zeige: (f) => ({ inhalt: [farbig(f, "myr-punkt"), kurz(f.art)], klasse: "myr-futterart" }) },
        { id: "zersetzung", titel: "Zersetzung", tip: "Zersetzungsrate je Tick; kleiner = hält länger", auf: true, zahl: true, wert: (f) => f.zersetzung, zeige: (f) => ({
          inhalt: [el("span", "myr-balken myr-zersetzung", farbig(f, "", "width:" + Math.round(100 * f.eigen / groesste) + "%;")), zahl(f.eigen, 2) + "\u00a0%"],
          tip: stufe ? "Grundwert " + zahl(f.zersetzung, 2) + " %" : null }) },
        { id: "vermehrung", titel: "Vermehrung", zahl: true, wert: (f) => f.vermehrung, zeige: (f) => zahl(f.vermehrung, 2) },
        { id: "gramm", titel: "Packung", tip: "Packungsgröße im Shop in Gramm", zahl: true, wert: (f) => f.gramm, zeige: (f) => (f.preis != null ? f.gramm + "\u00a0g" : "–") },
        { id: "preis", titel: "Preis", tip: "Shop-Preis je Packung", auf: true, zahl: true, wert: (f) => f.preis, zeige: (f) => euro(f.preis) },
        { id: "jeGramm", titel: "Preis pro g", tip: "Shop-Preis / Gramm (in Klammern je kg)", auf: true, zahl: true, wert: (f) => f.jeGramm,
          zeige: (f) => (f.jeGramm == null ? "–" : { inhalt: [fest(f.jeGramm, 4) + "\u00a0€ ", el("small", "", "(" + fest(f.jeGramm * 1000, 2) + "\u00a0€/kg)")], klasse: "myr-jegramm" }) },
        { id: "frei", titel: "Freischaltung", auf: true, wert: (f) => f.freiStufe, zeige: (f) => f.frei || "–" }
      ] })),
      el("p", "myr-klein", zeilen.length + " von " + alle.length + " Futtersorten"),
      Hilfe.titel("Futtersuche (Draußen → Futter suchen)"),
      Hilfe.karten(Suchorte.futter().map((s) => Hilfe.bildkarte("/img/tasks/" + s.bild, s.name, el("b", "", s.name), el("div", "myr-klein", s.text),
        el("div", "myr-klein", el("b", "", "Freischaltung: "), s.frei), s.besser && el("div", "myr-klein", el("b", "", "Verbesserung: "), s.besser)))),
      Hilfe.titel("Relikte und frühere Events"),
      Hilfe.karten(Hilfe.bildkarte(["/img/items/food_osterei.jpg", "/img/awards/osterei.png"], "Osterei", el("b", "", "Osterei"), " ", tag("Relikt"), el("div", "myr-klein", "Futterart Protein. Waren während der Oster-Events 2009, 2010, 2011, 2012 und 2013 sammelbar und sind nicht mehr im Spiel erhältlich (außer über Verkauf). "
        + "Zersetzungsrate: die geringste aller Protein-Futter, genauer Wert unbekannt."))),
      Hilfe.liste(["Oster-Events 2009–2013 (Ostereiersuche, Osterei als Futter)", "Weihnachtsaktion mit Job als Weihnachtsmann (Jahr und Details unbekannt; siehe Reiter Jobs)"]),
      Hilfe.absatz("Ob die Events wiederkommen, ist offen.")
    );
  }
  return { zeige };
})();
// spielhilfe/info.js
const HilfeInfo = (() => {
  const { el } = Hilfe;
  const extern = (text, href) => Dom.bau("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
  function zeige(ziel) {
    ziel.append(
      Ui.karte("Hinweise zum Wachstum", Hilfe.liste([
        "**Über 75 %** Belegung von Nest oder Formicarium bremst das Wachstum (laut Spiel). Die Empfehlung hält bei 98 % der Höchstzahl nur 100 % ein, der Tooltip nennt die Grenze für 75 %.",
        "Hauptwachstumsphase: etwa **24–94 %** der Koloniegröße.",
        "Brut verbraucht nur Platz im **Nest**, nicht im Formicarium.",
        "Polygyne Arten: Arbeiterinnen = Basis + (Königinnen − 1) × Zuwachs (Normal- und Speedserver unterschiedlich); den Rechner gibt es in den Details der polygynen Arten."
      ]), el("p", "", Hilfe.tag("im Shop", "shop"), " die Art ist im Shop kaufbar"), el("p", "", Hilfe.tag("versteckt", "versteckt"), " versteckte Art; sie steht im Lexikon erst, nachdem man sie gefunden hat")),
      Hilfe.titel("Quelle und Dank"),
      el("p", "", "Die Inhalte stammen hauptsächlich aus der Community-Spielhilfe (Excel). Sie wurde um Daten aus dem Lexikon erweitert."),
      el("p", "", el("b", "", "Nicht vom Spielbetreiber:"), " Die Angaben können veraltet oder fehlerhaft sein. Karten, Baum und Summen berechnet Myrmidon selbst aus diesen Daten."),
      el("p", "", el("b", "", "Speziellen Dank an:")),
      Hilfe.liste([
        "Pepper (für das openEBA-Skript, aus dem Myrmidon entstanden ist)",
        "Benni93 / l3oodix (für den polygynen Zuwachs auf dem Speedserver)",
        "Arthuriel (für den Forschungsbaum)",
        "Mr_kokonut (Wachstum und Übersicht der Ameisen)",
        "brambob (für den Ankaufspreis der _Acromyrmex spec._)",
        [Dom.bau("a", { href: "https://www.eatenbyants.de/profil.php?id=101011" }, "Telas"), " (Mod und Korrektur der Formeln in der Spielhilfe)"],
        "seupai8969 (Discord) – hat Peppers Skript nach dem Serverumzug (ca. 2019) wieder lauffähig gemacht."
      ]),
      el("p", "", el("b", "", "Nützliche Links:")),
      Hilfe.liste([
        [extern("Discord", "https://discord.gg/Vy2kRC3")],
        [extern("Myrmidon auf GitHub", "https://www.github.com/ifuzzle/openEBA"), " von ", Dom.bau("a", { href: "https://www.eatenbyants.de/profil.php?id=2577" }, "iFuzzle")],
        ["Vorgänger: ", extern("openEBA-Userscript", "https://pastebin.com/raw/MZkjZPUW#.user.js"), " von Pepper (leider nicht mehr aktiv)"]
      ])
    );
  }
  return { zeige };
})();
// spielhilfe/jobs.js
const HilfeJobs = (() => {
  const { el, euro, dauer } = Hilfe;
  function karte(job, s, i) {
    const speed = Hilfe.speed(), [vor, nach] = s.hinweis.split("*");
    return Hilfe.bildkarte("/img/tasks/" + s.bild, s.name, el("b", "", s.name), job.stufen.length > 1 && el("small", "", " (Lohnstufe " + (i + 1) + " von " + job.stufen.length + ")"),
      Hilfe.werte([
        ["Dauer", s.stunden === 1 && speed ? "12\u00a0min" : speed ? dauer(s.stunden * 60) : s.stunden + "\u00a0h"],
        ["Lohn", euro(s.lohn)],
        ["Stundenlohn", el("b", "", euro(s.stundenlohn)), " je " + (speed ? "Spielstunde" : "Stunde")]
      ]),
      el("div", "myr-klein", el("b", "", i ? "Verbesserung (nur Lohn): " : "Freischaltung: "), s.frei),
      s.hinweis && el("div", "myr-klein", vor, nach && [Ui.tip(el("span", "myr-merk", "*"), Jobs.UNSICHER), nach]));
  }
  function zeige(ziel) {
    const speed = Hilfe.speed(), u = Hilfe.UNBEKANNT;
    ziel.append(
      Hilfe.absatz("Angaben aus der Spielerschaft und aus dem Arbeitsamt; die Liste ist nicht zwingend vollständig."),
      Hilfe.absatz("**Prinzip:** Die Joblänge unterscheidet die Jobs, das Gehalt die Stufen je Länge. Ein Job hat also eine feste Länge; Verbesserungen (z. B. Pümpel, Gabelstaplerschein) erhöhen nur den Lohn. "
        + "Auf dem Speedserver entspricht 1 h = 12 min (Faktor 1/5), der Lohn bleibt gleich. " + (speed ? "Die Dauern hier sind umgerechnet, der Stundenlohn gilt je Spielstunde = 12 min." : "Die Dauern hier gelten für den Normalserver.")),
      Hilfe.karten(Jobs.alle().flatMap((j) => j.stufen.map((s, i) => karte(j, s, i))),
        Hilfe.bildkarte("/img/tasks/job_weihnachtsmann.jpg", "Weihnachtsmann", el("b", "", "Weihnachtsmann"), " ", Hilfe.tag("nicht mehr im Spiel"),
          Hilfe.werte([["Dauer", u], ["Lohn", u], ["Stundenlohn", u]]),
          el("div", "myr-klein", el("b", "", "Freischaltung: "), "Man brauchte ein frisches Weihnachtsmann-Kostüm aus dem Adventskalender, damit der Job angezeigt wurde. Gab es nur während der früheren Weihnachtsaktion."))),
      Hilfe.titel("Jobverbesserungen (Forschung)"),
      ...["jk", "jv", "jf"].flatMap((id) => {
        const z = Forschung.zweig(id);
        return [el("p", "myr-klein", el("b", "", z.name.replace("Jobverbesserung: ", "")), " – Voraussetzung: " + z.braucht), HilfeBaum.stufen(z)];
      })
    );
  }
  return { zeige };
})();
// spielhilfe/sammlung.js
const HilfeSammlung = (() => {
  const { el, tag } = Hilfe;
  const STATI = ["open", "ready", "active", "done"], GESPEICHERT = ["offen", "bereit", "aktiv", "fertig"];
  const HEISST = { open: "noch nichts", ready: "Ameise im Lager", active: "Kolonie aufgestellt", done: "Kolonie ausgewachsen" };
  const TAG = 86400000;
  const stand = { ohneFertig: false, meldung: "", vorschau: null, text: "", optionen: false };
  const status = () => { const z = Zustand.lies("sammlung"); return (art) => STATI[Math.max(0, GESPEICHERT.indexOf(z[art]))]; };
  const setze = (art, st) => Zustand.setze("sammlung", art, GESPEICHERT[STATI.indexOf(st)]);
  const hoeher = (a, b) => STATI.indexOf(a) > STATI.indexOf(b);
  function sammler() {
    const map = new Map();
    return { map, merke: (name, st, grund) => {
      const a = Arten.finde(name || "");
      if (a && (!map.has(a.name) || hoeher(st, map.get(a.name)[0]))) map.set(a.name, [st, grund]);
    } };
  }
  const ausProfil = (s, profil) => {
    profil.kolonien.forEach((art) => s.merke(art, "active", "Formicarium laut Profil"));
    profil.ausgewachsen.forEach((art) => s.merke(art, "done", "Abzeichen"));
  };
  const profilSchluessel = () => "myr:geraet:profil_" + Seite.server;
  const gemerktesProfil = () => { try { return JSON.parse(Manager.lies(profilSchluessel(), "")) || null; } catch { return null; } };
  function lagerArten() {
    const letzte = Reihen.letzte("lager.ameisen", null, 1)[0];
    return letzte ? { zeit: (letzte.bis ?? letzte.tick) * 60000, arten: Object.keys(letzte.werte) } : { zeit: 0, arten: [] };
  }
  const kolonien = () => Reihen.kolonien().filter((k) => k.aktiv !== false).map((k) => { const l = Reihen.letzte("kolonie", k.id, 1)[0]; return { art: k.art, ...(l ? l.werte : {}) }; });
  function vorschlaege() {
    const s = sammler(), p = gemerktesProfil();
    lagerArten().arten.forEach((art) => s.merke(art, "ready", "im Lager"));
    if (p) ausProfil(s, { ausgewachsen: p.ausgewachsen, kolonien: Zeit.jetzt() - p.zeit <= TAG ? p.kolonien : [] });
    kolonien().forEach((k) => {
      s.merke(k.art, "active", "Kolonie aktiv");
      const m = k.arbeiterinnen != null && Arten.max(k.art, k.koeniginnen, Seite.server === "s");
      if (m && m.arbeiterinnen && k.arbeiterinnen >= m.arbeiterinnen) s.merke(k.art, "done", "ausgewachsen");
    });
    return s.map;
  }
  async function einlesen() {
    const kopf = LeseStatus(document), gemerkt = gemerktesProfil(), id = (kopf && kopf.id) || (gemerkt && gemerkt.id);
    if (!id) throw new Error("Eigene Spieler-ID nicht gefunden (Link zum Profil im Seitenkopf).");
    const lager = lagerArten(), frisch = Zeit.jetzt() - lager.zeit <= 2 * Zeit.tick().minuten * 60000;
    const aufgabe = Meldung.aufgabe("sammlung", "Sammlung", frisch ? 1 : 2);
    aufgabe.start();
    let hinweis = "";
    try {
      const p = LeseProfil(await Abruf.seite("/profil.php?id=" + id));
      if (!p) throw new Error("Das eigene Profil konnte nicht gelesen werden (nicht angemeldet oder keine Verbindung).");
      const profil = { zeit: Zeit.jetzt(), id, ausgewachsen: p.ausgewachsen, kolonien: p.kolonien.map((k) => k.art) };
      Manager.setze(profilSchluessel(), JSON.stringify(profil));
      aufgabe.schritt(true);
      let arten = lager.arten;
      if (!frisch) {
        const l = LeseLager(await Abruf.seite("/ameisenzimmer.php?cat=2").catch(() => null));
        if (l && l.ameisen) arten = l.ameisen.filter((a) => a.koeniginnen + a.arbeiterinnen > 0).map((a) => a.art);
        else hinweis = "Lager nicht abrufbar, letzter bekannter Stand verwendet.";
        aufgabe.schritt(!hinweis);
      }
      const s = sammler(), jetzt = status();
      arten.forEach((art) => s.merke(art, "ready", "im Lager"));
      ausProfil(s, profil);
      aufgabe.ende(true);
      return { hinweis, neu: [...s.map].filter(([art, [st]]) => hoeher(st, jetzt(art))) };
    } catch (err) {
      aufgabe.ende(false);
      throw err;
    }
  }
  const OPTIONEN = "myr:geraet:sammlung_text";
  const VORGABE = {
    fmt: { open: { b: false, i: false }, ready: { b: true, i: false }, active: { b: true, i: false }, done: { b: false, i: false } },
    shop: { mode: "st", st: { open: true, ready: true, active: true, done: false } },
    hid: { mode: "on", st: { open: true, ready: true, active: true, done: true } },
    disc: true, date: false
  };
  const ueber = (vorgabe, neu) => Object.fromEntries(Object.entries(vorgabe).map(([k, v]) => {
    const n = neu && neu[k];
    return [k, typeof v === "object" ? ueber(v, n) : k === "mode" ? (["on", "off", "st"].includes(n) ? n : v) : typeof n === typeof v ? n : v];
  }));
  function optionen() { let roh = null; try { roh = JSON.parse(Manager.lies(OPTIONEN, "")); } catch { /* nie gespeichert */ } return ueber(VORGABE, roh); }
  const zeigt = (o, was, st) => o[was].mode === "on" || (o[was].mode === "st" && o[was].st[st]);
  function nurBei(o, was) {
    const an = STATI.filter((st) => o[was].st[st]);
    return o[was].mode !== "st" || an.length === 4 ? "" : " (nur bei " + (an.length === 3 ? "nicht " + STATI.find((st) => !o[was].st[st]) : an.join(", ")) + ")";
  }
  const LUECKEN = ["\u2002", "\u2009", "\u200a"], ZIFFERNBREIT = "\u2007";
  function messer() {
    const c = document.createElement("canvas").getContext("2d");
    if (!c || !c.measureText) return null;
    const s = getComputedStyle(Dom.eins("#text") || document.body);
    c.font = [s.fontStyle, s.fontWeight, s.fontSize, s.fontFamily].join(" ");
    return (t) => c.measureText(t).width;
  }
  const luecke = (px, breite) => LUECKEN.map((z, i) => {
    const w = breite(z);
    if (!(w > 0)) return "";
    const n = Math.max(0, i === LUECKEN.length - 1 ? Math.round(px / w) : Math.floor(px / w));
    px -= n * w;
    return z.repeat(n);
  }).join("");
  function profiltext() {
    const o = optionen(), st = status(), arten = Arten.alle(), breite = messer(), laenge = breite || ((t) => t.length), max = Math.max(...arten.map((a) => laenge(a.name)));
    const zeile = (a) => {
      const s = st(a.name), f = o.fmt[s], rest = max - laenge(a.name);
      let t = f.i ? "[i]" + s + "[/i]" : s;
      if (f.b) t = "[b]" + t + "[/b]";
      return a.name + (breite ? luecke(rest, breite) : ZIFFERNBREIT.repeat(rest)) + " | " + t + (a.versteckt && zeigt(o, "hid", s) ? " [i]HIDDEN[/i]" : "") + (a.verkauf && zeigt(o, "shop", s) ? " [i]Shop[/i]" : "");
    };
    const aus = [1, 2, 3].flatMap((g) => ["== " + Arten.GRUPPEN[g] + "e Arten ==", ...arten.filter((a) => a.gruppe === g).map(zeile), ""]);
    aus.push("[center][b]open[/b] --[i](Ameise im Lager)[/i]--> [b]ready[/b] --[i](Kolonie aufgestellt)[/i]--> [b]active[/b] --[i](Kolonie ausgewachsen)[/i]--> [b]done[/b][/center]");
    const dazu = [["hid", "Hidden: Muss selbst gefangen werden"], ["shop", "Shop: Kann im Shop gekauft werden"]].filter(([was]) => o.disc && STATI.some((s) => zeigt(o, was, s))).map(([was, t]) => t + nurBei(o, was));
    if (dazu.length) aus.push("", ...dazu);
    if (o.date) aus.push("", "[center]Stand vom " + new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) + "[/center]");
    return aus.join("\n");
  }
  const statusKnopf = (art, st) => {
    const k = Dom.bau("button", { type: "button", class: "myr-status myr-" + st, "aria-label": art + ": " + st }, (st === "done" ? "✓ " : "") + st);
    k.addEventListener("click", () => {
      setze(art, STATI[(STATI.indexOf(st) + 1) % 4]);
      zeichneNeu(art);
    });
    return Ui.tip(k, HEISST[st] + "\nKlick: nächster Status");
  };
  function zeichneNeu(art) {
    Rahmen.neu();
    const k = art && Dom.alle(".myr-sammlung [data-myr-name]").find((z) => z.dataset.myrName === art);
    if (k) k.querySelector("button").focus({ preventScroll: true });
  }
  function vorschau() {
    if (!stand.vorschau) return null;
    const liste = stand.vorschau, n = liste.length + " Änderung" + (liste.length === 1 ? "" : "en");
    if (!liste.length) return Ui.hinweis("Keine Änderungen: Der Stand ist schon aktuell.");
    const fertig = (meldung) => { stand.vorschau = null; stand.meldung = meldung; Rahmen.neu(); };
    return Ui.hinweis(el("div", "", el("b", "", n + " übernehmen?"), Hilfe.liste(liste.map(([art, [st, grund]]) => [art + " → ", el("b", "", st), el("small", "", " (" + grund + ")")])),
      el("p", "myr-klein", "Höhere Stati, die du selbst gesetzt hast, werden nie herabgestuft."),
      el("div", "myr-leiste", Ui.knopf("Übernehmen", () => { liste.forEach(([art, [st]]) => setze(art, st)); fertig(n + " übernommen."); }, { art: "haupt" }), Ui.knopf("Verwerfen", () => fertig("")))), "merk");
  }
  function optionenFeld() {
    const o = optionen(), sichern = () => { Manager.setze(OPTIONEN, JSON.stringify(o)); Rahmen.neu(); };
    const haken = (ziel, feld, text, aus) => {
      const h = Dom.bau("input", { type: "checkbox" });
      h.checked = ziel[feld]; h.disabled = !!aus;
      h.addEventListener("change", () => { ziel[feld] = h.checked; sichern(); });
      return el("label", "myr-haken", h, " " + text);
    };
    return el("div", "", el("p", "", el("b", "", "Markierung des Zustands"), Ui.frage("[b] = fett, [i] = kursiv; beide zusammen sind möglich.")),
      Hilfe.werte(STATI.map((st) => [st, haken(o.fmt[st], "b", "[b]"), haken(o.fmt[st], "i", "[i]")])),
      [["shop", "Shop anzeigen"], ["hid", "Hidden anzeigen"]].map(([was, titel]) => el("div", "",
        Ui.feld({ titel, art: "wahl", wert: o[was].mode, wahl: [["on", "immer an"], ["off", "immer aus"], ["st", "je Zustand"]], beim: (w) => { o[was].mode = w; sichern(); } }),
        STATI.map((st) => haken(o[was].st, st, st, o[was].mode !== "st")))),
      el("div", "", haken(o, "disc", "Erklärzeilen zu Shop/Hidden unter dem Text")), el("div", "", haken(o, "date", "Zeile „Stand vom <Datum>“ unten")),
      Ui.knopf("Optionen zurücksetzen", () => { Manager.setze(OPTIONEN, JSON.stringify(VORGABE)); Rahmen.neu(); }));
  }
  function zeige(ziel) {
    Dom.stil("myr-hilfe-sammlung", `
.myr-arten{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:3px 10px}
.myr-arten>div{display:flex;align-items:center;flex-wrap:wrap;gap:2px 7px;padding:2px 0}
.myr-status{appearance:none;display:inline-block;min-width:66px;border-radius:10px;border:1px solid var(--m-rand);padding:2px 8px;margin:0;font:12px/1.4 Verdana,Arial,sans-serif;text-align:center;background:var(--m-tief);color:var(--m-leise)}
button.myr-status{cursor:pointer}span.myr-status{min-width:0;padding:0 7px}
.myr-status.myr-ready{background:#6b5200;color:var(--m-merk);border-color:#c9a800}.myr-status.myr-active{background:#1c6a35;color:#b6f5c6;border-color:var(--m-akzent)}
.myr-status.myr-done{background:var(--m-akzent);color:var(--m-auf-akzent);border-color:var(--m-akzent);font-weight:bold}
.myr-vorschlag{appearance:none;background:none;border:1px dashed #c9a800;border-radius:10px;color:var(--m-merk);padding:1px 8px;margin:0;font:11px/1.4 Verdana,Arial,sans-serif;cursor:pointer}
.myr-haken{display:inline-flex;align-items:center;gap:3px;margin:2px 12px 2px 0;cursor:pointer}.myr-gross{font-size:15px;color:#fff}
@media (max-width: 959px){button.myr-status,.myr-vorschlag{min-height:40px;border-radius:20px;min-width:80px}.myr-haken{min-height:40px}.myr-haken input{width:20px;height:20px}}`);
    const st = status(), arten = Arten.alle(), vor = vorschlaege(), o = optionen(), zaehle = (s) => arten.filter((a) => st(a.name) === s).length, fertig = zaehle("done");
    const muster = (s) => el("span", "myr-status myr-" + s, (s === "done" ? "✓ " : "") + s);
    const lesen = Ui.knopf("Alle Stati einlesen", async () => {
      lesen.disabled = true;
      stand.vorschau = null; meldung.textContent = "Lese Profil und Lager …";
      try { const r = await einlesen(); stand.vorschau = r.neu; stand.meldung = r.hinweis; } catch (err) { stand.meldung = err.message; }
      if (ziel.isConnected && ziel.contains(meldung)) Rahmen.neu();
    });
    const meldung = Dom.bau("span", { class: "myr-klein", role: "status" }, stand.meldung);
    const kasten = Ui.karte(null, el("div", "", el("b", "myr-gross", fertig + " / " + arten.length + " done"), " · " + zaehle("active") + " active · " + zaehle("ready") + " ready · " + zaehle("open") + " open"),
      el("div", "myr-balken", Dom.bau("span", { style: "width:" + Math.round(100 * fertig / arten.length) + "%" })),
      el("p", "myr-klein", muster("open"), " –(Ameise im Lager)→ ", muster("ready"), " –(Kolonie aufgestellt)→ ", muster("active"), " –(Kolonie ausgewachsen)→ ", muster("done")),
      Hilfe.absatz("Klick auf den Status schaltet weiter; gestrichelte Vorschläge aus Lager, Kolonien und Statistik werden erst mit einem Klick übernommen. Gespeichert wird getrennt für den " + (Seite.server === "s" ? "Speedserver" : "Normalserver") + "."),
      el("div", "myr-leiste", Hilfe.umschalter(stand, "ohneFertig", "done ausblenden"), lesen, meldung), vorschau() || "");
    const gruppen = [1, 2, 3].flatMap((g) => {
      const liste = arten.filter((a) => a.gruppe === g);
      return [Hilfe.titel(Arten.GRUPPEN[g], el("small", "", " (" + liste.filter((a) => st(a.name) === "done").length + " / " + liste.length + ")")),
        el("div", "myr-arten", liste.filter((a) => !stand.ohneFertig || st(a.name) !== "done").map((a) => {
          const s = st(a.name), v = vor.get(a.name), zeile = el("div", "", statusKnopf(a.name, s), el("span", s === "done" ? "myr-leise" : "", a.name),
            a.versteckt && Ui.tip(tag("versteckt", "versteckt"), "Diese Art steht im Lexikon erst, nachdem man sie gefunden hat."), a.verkauf && zeigt(o, "shop", s) && tag("Shop", "shop"));
          if (v && hoeher(v[0], s)) {
            const k = Dom.bau("button", { type: "button", class: "myr-vorschlag" }, "→ " + v[0] + " (" + v[1] + ")");
            k.addEventListener("click", () => { setze(a.name, v[0]); zeichneNeu(a.name); });
            zeile.append(Ui.tip(k, "Vorschlag übernehmen: " + HEISST[v[0]]));
          }
          zeile.dataset.myrName = a.name;
          return zeile;
        }))];
    });
    const feld = Dom.bau("textarea", { class: "myr-eingabe", rows: 10, readonly: "", placeholder: "Hier erscheint der Text", "aria-label": "Text für das Spielerprofil" });
    feld.value = stand.text;
    feld.addEventListener("click", () => feld.select());
    ziel.append(el("div", "myr-sammlung", kasten, gruppen, Hilfe.titel("Fürs Spielerprofil ausgeben"), Ui.karte(null,
      Hilfe.absatz("Text mit BBCode für das Profil (erlaubt sind dort nur [b], [i] und [center]); eine Zeile je Art. Ausrichtung für die Spielschrift berechnet; in anderen Schriften leicht versetzt."),
      feld, Ui.klappe("Optionen", optionenFeld(), { offen: stand.optionen, beim: (auf) => { stand.optionen = auf; } }),
      Ui.knopf("Als Text ausgeben (BBCode)", () => { stand.text = feld.value = profiltext(); feld.select(); }, { art: "haupt" }))));
  }
  const kurz = () => { const st = status(), a = Arten.alle(); return a.filter((x) => st(x.name) === "done").length + "/" + a.length; };
  return { zeige, kurz };
})();
// spielhilfe/vergleich.js
const HilfeVergleich = (() => {
  const { zahl, euro } = Hilfe;
  const stand = { zeige: "alle", gruppe: 0, sort: "euroTag", auf: false };
  const SPALTEN = [
    ["name",       "Art",               "", true],
    ["tage",       "Tage",              "Auswachszeit bei höchster Stufe Ameisenwachstum; nur für Shopameisen bekannt", true, 0],
    ["punkte",     "Punkte",            "Maximalpunkte bei einer Königin", false, 0],
    ["kolonie",    "Kolonie",           "Maximale Arbeiterinnen bei einer Königin", false, 0],
    ["je",         "Pt/A",              "Punkte je Arbeiterin = Punkte / Kolonie", false, 2],
    ["asw",        "ASW-Pt",            "Punkte für die Ameisenschutzwarte", false, 0],
    ["regal",      "Regalplätze",       "Regalplätze der Formicarien, die die Art bei voller Kolonie braucht; ein Nestbecken belegt keine. Rechnung im Tooltip der Zeile, * = siehe unter der Tabelle", true],
    ["formi",      "min. Formi",        "Mindest-Formicarium; sortiert nach Kapazität", true],
    ["verkauf",    "Verkauf (€)",       "Erlös einer ausgewachsenen Kolonie im Shop; nur für Shopameisen bekannt", false],
    ["ankauf",     "Ankauf max./Ameise", "Höchster Ankaufspreis je Ameise; nur für Shopameisen bekannt", false],
    ["punkteTag",  "Pkt/Tag",           "Punkte / Tage; nur wo Tage bekannt sind", false],
    ["punktePlatz", "Pkt/Tag/Platz",    "Punkte / Tage / Regalplatz; nur wo Tage bekannt sind", false, 1],
    ["euroTag",    "€/Tag",             "Verkauf (Höchstwert) / Tage; nur für Shopameisen", false],
    ["euroPlatz",  "€/Tag/Platz",       "Verkauf (Höchstwert) / Tage / Regalplatz; nur für Shopameisen", false, 2],
    ["aswTag",     "ASW/Tag",           "ASW-Punkte / Tage; nur wo Tage bekannt sind", false, 2],
    ["aswPlatz",   "ASW/Tag/Platz",     "ASW-Punkte / Tage / Regalplatz; nur wo Tage bekannt sind", false, 2],
    ["aswEuro",    "ASW je € Kauf",     "ASW-Punkte / Shop-Kaufpreis der Art; nur für Arten mit Shop-Preis", false, 2]
  ];
  function rechne(a) {
    const g = Behausung.noetig(a.name, 1, Hilfe.speed()), v = a.verkauf || {}, asw = Arten.asw(a.punkte), jeTag = (x) => (v.tage && x != null ? x / v.tage : null), jePlatz = (x) => (g && x != null ? x / g.regal : null);
    const punkteTag = jeTag(a.punkte), euroTag = jeTag(v.bis), aswTag = jeTag(asw);
    return { a, g, name: a.name, tage: v.tage, punkte: a.punkte, kolonie: a.arbeiterinnen, je: a.punkte / a.arbeiterinnen, asw, regal: g && g.regal, formi: Behausung.platz(g.tabelle.formi), verkauf: v.bis, ankauf: v.ankauf,
      punkteTag, punktePlatz: jePlatz(punkteTag), euroTag, euroPlatz: jePlatz(euroTag), aswTag, aswPlatz: jePlatz(aswTag), aswEuro: a.preis ? asw / a.preis : null };
  }
  function zeige(ziel) {
    const alle = Arten.alle().map(rechne).sort((a, b) => (a.name < b.name ? -1 : 1)), shop = alle.filter((z) => z.a.verkauf).length;
    const zeilen = alle.filter((z) => (stand.zeige === "alle" || (stand.zeige === "shop") === !!z.a.verkauf) && (!stand.gruppe || z.a.gruppe === stand.gruppe));
    const beste = (id) => zeilen.filter((z) => z[id] != null).sort((a, b) => b[id] - a[id]).slice(0, 3);
    const gold = beste("euroTag"), gruen = beste("punkteTag");
    const ANZEIGE = {
      name: (z) => [Hilfe.el("i", "", z.name), z.a.versteckt && Hilfe.el("small", "", " (versteckt)")],
      regal: (z) => (z.g ? { inhalt: [zahl(z.regal, 1), Hilfe.abweichung(z.g) && " *"], tip: Hilfe.behausungTip(z.g) } : "–"),
      formi: (z) => z.g.tabelle.formi,
      verkauf: (z) => (z.verkauf == null ? "–" : (z.a.verkauf.von == null ? "??" : zahl(z.a.verkauf.von, 2)) + " – " + zahl(z.verkauf, 2)),
      ankauf: (z) => euro(z.ankauf),
      punkteTag: (z) => ({ inhalt: zahl(z.punkteTag, 1), klasse: gruen.includes(z) ? "myr-gruen" : "" }),
      euroTag: (z) => ({ inhalt: [zahl(z.euroTag, 2), gold.includes(z) && Hilfe.el("small", "", " #" + (gold.indexOf(z) + 1))], klasse: gold.includes(z) ? "myr-gold" : "" })
    };
    const abweichend = zeilen.map((z) => [z, z.g && Hilfe.abweichung(z.g)]).filter(([, text]) => text);
    ziel.append(
      Hilfe.filter(Hilfe.auswahl(stand, "zeige", [["alle", "Alle (" + alle.length + ")"], ["shop", "im Shop kaufbar (" + shop + ")"], ["ohne", "nicht im Shop (" + (alle.length - shop) + ")"]])),
      Hilfe.filter(Hilfe.auswahl(stand, "gruppe", [[0, "alle Kategorien"], [1, Arten.GRUPPEN[1]], [2, Arten.GRUPPEN[2]], [3, Arten.GRUPPEN[3]]])),
      Hilfe.absatz(Hilfe.POLYGYNIE),
      Ui.klappe("Was die Spalten bedeuten", Hilfe.liste([
        "**Im Shop kaufbar:** Die Art wird im Shop angeboten; auch diese Arten lassen sich in der Natur finden. Fundorte stehen im Reiter Ameisen.",
        "**Tage** (Auswachszeit bei höchster Stufe _Ameisenwachstum_), **Verkauf** und **Ankauf** sind nur für Shopameisen bekannt, sonst steht „–“; ebenso in allen Spalten, die davon abhängen. **ASW je € Kauf** gibt es nur für Arten mit Shop-Kaufpreis.",
        "**Regalplätze:** Platzbedarf je Arbeiterin × max. Arbeiterinnen, abgebildet auf das kleinste Nest bzw. Formicarium, das bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 % belegt ist. Nest und Formicarium haben dieselbe Klasse (das größere zieht das andere mit), nur Formicarien belegen Regalplätze.",
        "Ein **Nestbecken** (Acromyrmex, Polyrhachis dives) ist ein eigenes Formicarium neben dem Formicarium, unabhängig von dessen Größe, und belegt keine Regalplätze.",
        "Mit der **riesigen Anlage** (ASW-Aktion, 150 ASW-Punkte + 1 Regal) wären es 0 Regalplätze. Sie fasst jede Art, braucht aber einen eigenen Platz in der Wohnung.",
        "**Gold** = Top 3 nach €/Tag, **grün** = Top 3 nach Pkt/Tag, jeweils innerhalb der gezeigten Arten.",
        "Spalte anklicken = sortieren, nochmal klicken = umkehren (Art: nach Kategorie gruppiert)."
      ])),
      Hilfe.tabelle({ stand, zeilen, gruppe: (z) => z.a.gruppe, gruppenTitel: (g) => Arten.GRUPPEN[g],
        spalten: SPALTEN.map(([id, titel, tip, auf, stellen]) => ({ id, titel, tip, auf, zahl: id !== "name" && id !== "formi", wert: (z) => z[id], zeige: ANZEIGE[id] || ((z) => zahl(z[id], stellen)) })) }),
      Hilfe.el("p", "myr-klein", zeilen.length + " von " + alle.length + " Arten"),
      ...(abweichend.length ? [Hilfe.el("p", "myr-klein", "* „min. Formi“ und Rechnung unterscheiden sich:"), Hilfe.liste(abweichend.map(([z, text]) => [Hilfe.el("i", "", z.name), ": " + text]))] : []),
      Hilfe.absatz("Für _Acromyrmex spec._ ist der Mindestpreis unbekannt.")
    );
  }
  return { zeige };
})();
// spielhilfe/wohnungen.js
const HilfeWohnungen = (() => {
  const { el, zahl, euro } = Hilfe;
  const stand = { sort: "spiel" };
  const SORTIERUNG = { punkte: (w) => w.punkte, preis: (w) => w.preis, plaetze: (w) => w.plaetze, je: (w) => w.preis / w.plaetze };
  function zeige(ziel) {
    Dom.stil("myr-hilfe-wohnungen", `
.myr-wohnungen{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.myr-seite .myr-wohnbild{width:100%;height:110px;margin-bottom:6px}
.myr-plaetze{display:flex;flex-wrap:wrap;gap:2px;margin:4px 0}.myr-plaetze i{width:9px;height:9px;background:var(--m-akzent);border-radius:2px}`);
    const wert = SORTIERUNG[stand.sort], liste = Wohnungen.alle();
    if (wert) liste.sort((a, b) => wert(a) - wert(b) || a.nr - b.nr);
    ziel.append(
      Hilfe.filter(el("span", "", "Sortierung"), Hilfe.auswahl(stand, "sort", [["spiel", "Spielreihenfolge"], ["punkte", "benötigte Punkte"], ["preis", "Preis"], ["plaetze", "Regalplätze"], ["je", "€ je Regalplatz"]])),
      Hilfe.absatz("Spielreihenfolge: Start ist das Zimmer bei den Eltern, danach aufsteigend nach Regalplätzen und Preis (beides steigt gleichzeitig). "
        + "Die benötigten Punkte bestimmen nur, wann eine Wohnung freigeschaltet wird; danach wäre die Reihenfolge Dachboden vor Schuppen und Haus vor Hochhaus."),
      el("div", "myr-wohnungen", liste.map((w) => {
        const erste = !w.preis && !w.punkte;
        return Ui.karte(null, Hilfe.bild("/img/items/Wohnung_" + w.bild + ".jpg", w.name, "myr-hilfe-bild myr-wohnbild"), el("b", "", w.nr + ". " + w.name),
          el("div", "myr-plaetze", [...new Array(w.plaetze).keys()].map(() => el("i", ""))),
          Hilfe.werte([
            ["Regalplätze", el("b", "", String(w.plaetze))],
            ["Preis", erste ? "Standard" : euro(w.preis)],
            ["benötigte Punkte", erste ? "–" : zahl(w.punkte)],
            !erste && ["€ je Regalplatz", zahl(w.preis / w.plaetze, 2)]
          ]));
      })),
      Hilfe.liste(["Wer eine größere Wohnung gekauft hat, kann nicht in eine kleinere zurückziehen.", "Der Kaufpreis wird um den Preis der aktuellen Wohnung gekürzt."])
    );
  }
  return { zeige };
})();
// spielhilfe/ziele.js
const HilfeZiele = (() => {
  const { el, euro, dauer } = Hilfe;
  const KLO = 4, REGALE = 2.5; // Stundenlohn zum Vergleich
  const tabelle = (kopf, zeilen) => el("div", "myr-rolle", el("table", "myr-tabelle", el("thead", "", el("tr", "", kopf.map((k, i) => el("th", i ? "myr-zahl" : "", k)))), el("tbody", "", zeilen)));
  const zeile = (klasse, erste, ...rest) => el("tr", klasse, el("td", "", erste), rest.map((r) => (r instanceof Node ? r : el("td", "myr-zahl", r))));
  function ziel1([name, teile]) {
    const summe = { kosten: 0, minuten: 0 };
    const zeilen = teile.map(([id, bis, dazu]) => {
      const s = Forschung.summe(id, bis);
      summe.kosten += s.kosten; summe.minuten += s.minuten;
      return zeile("", [Forschung.zweig(id).name, dazu && el("div", "myr-klein", dazu)], String(bis), euro(s.kosten), dauer(s.minuten));
    });
    return Ui.karte(name, tabelle(["Zweig", "Stufe", "Kosten", "Dauer"], [...zeilen, zeile("myr-summe", "Gesamt", "", euro(summe.kosten), dauer(summe.minuten))]));
  }
  function zeige(ziel) {
    const basis = Forschung.BONUS_BASIS, spart = basis * 0.05;
    ziel.append(
      Hilfe.absatz("Was man für bestimmte Ziele insgesamt erforschen muss (Summen der Zweige bis zur genannten Stufe)."),
      Hilfe.karten(Forschung.ZIELE.map(ziel1)),
      Hilfe.titel("Forschungsbonus: Lerne von den Ameisen"),
      Hilfe.absatz("Bis zu welcher Stufe lohnt der Forschungsbonus? Das hängt davon ab, wie viel schon erforscht ist: mehr erforscht = weniger zu sparen. Mit der Voraussetzung _Ameisen finden und bestimmen_ Stufe 7 und dem nicht erforschten Zweig bleiben maximale Forschungskosten von **"
        + euro(basis) + "**. 5 % Ersparnis je Stufe = **" + euro(spart) + "**. **Netto** = Ersparnis der Stufe minus ihre Kosten. Gelb: Verdienst, wenn man die Forschungszeit stattdessen mit Kloputzen (4 €/h) bzw. Regale einräumen (20 € je 8 h) verbringt (Normalserver-Dauer)."),
      tabelle(["St.", "Kosten", "Dauer", "Ersparnis gesamt", "Netto je Stufe", "Klo (4 €/h)", "Regale (2,50 €/h)"], Forschung.zweig("bonus").stufen.map((s, i) => {
        const netto = spart - s.kosten, klo = s.minuten / 60 * KLO;
        return zeile(netto < klo ? "myr-verlust" : "", String(i + 1), euro(s.kosten), dauer(s.minuten), euro(spart * (i + 1)),
          el("td", "myr-zahl " + (netto < 0 ? "myr-schlecht" : "myr-gut"), euro(netto)), el("td", "myr-zahl myr-merk", euro(klo)), el("td", "myr-zahl myr-merk", euro(s.minuten / 60 * REGALE)));
      })),
      Hilfe.absatz("**Fazit:** Die letzte Stufe Forschungsbonus ist ein finanzielles Verlustgeschäft, wenn man bereits andere Zweige erforscht hat und die Zeit alternativ mit Kloputzen und Regalauffüllen (nachts) verbringt. Rot markierte Zeilen: Der Netto-Gewinn liegt unter dem Verdienst durch den Klo-Job.")
    );
  }
  return { zeige };
})();
// spielhilfe/start.js
(() => {
  const REITER = [
    ["ameisen", "Ameisen", () => HilfeAmeisen], ["vergleich", "Vergleich", () => HilfeVergleich], ["wohnungen", "Wohnungen", () => HilfeWohnungen], ["baum", "Forschungsbaum", () => HilfeBaum],
    ["ziele", "Ziele & Bonus", () => HilfeZiele], ["jobs", "Jobs", () => HilfeJobs], ["asw", "ASW", () => HilfeAsw], ["futter", "Futter", () => HilfeFutter],
    ["sammlung", "Sammlung", () => HilfeSammlung], ["abzeichen", "Abzeichen", () => HilfeAbzeichen], ["info", "Info", () => HilfeInfo]
  ];
  Register.funktion({
    schluessel: "spielhilfe",
    titel: "Spielhilfe", kurz: "Arten, Wohnungen, Forschung, Jobs (Community-Daten)",
    mehr: "Eigene Seite mit Ameisen-Steckbriefen, Artenvergleich, Wohnungen, Forschungsbaum, Forschungszielen und -bonus, Jobs, ASW-Aktionen, Futter, Sammlung und Abzeichen. "
      + "Die Daten stammen hauptsächlich aus der Community-Spielhilfe, erweitert um Daten aus dem Lexikon, und sind nicht vom Spielbetreiber. Die Bilder kommen vom Spiel und laden erst beim Anzeigen.",
    reiter: "oberflaeche", gruppe: "Spielhilfe", seiten: "*", alt: "eba_enable_spielhilfe",
    start() {
      Rahmen.anmelden({
        name: "spielhilfe", titel: "Spielhilfe", rang: 30,
        reiter: () => REITER.map(([id, titel]) => (id === "sammlung" ? [id, titel, HilfeSammlung.kurz()] : [id, titel])),
        kopf() {
          const schalter = Ui.schalterKnopf(Hilfe.speed(), Hilfe.setzeSpeed);
          return Dom.bau("label", { class: "myr-hilfe-rechts" }, schalter, "Speedserver-Werte");
        },
        zeige(ziel, { reiter }) {
          Hilfe.stil();
          ziel.append(Dom.bau("p", { class: "myr-klein" }, "Community-Daten, nicht vom Spielbetreiber, ohne Gewähr. Quellen unter ", Dom.bau("a", { href: Rahmen.adresse("spielhilfe", "info") }, "Info"), "."));
          REITER.find((r) => r[0] === reiter)[2]().zeige(ziel);
          ziel.append(Dom.bau("p", { class: "myr-fuss" }, "Danke an Martin für EBA!"));
        }
      });
    }
  });
  const TICK = { n: 60, s: 12 }, SERVER = { n: "Normalserver", s: "Speedserver" };
  const zeitText = (ticks, minuten) => {
    const m = ticks * minuten;
    return [[Math.floor(m / 1440), " T"], [Math.floor(m % 1440 / 60), " h"], [m % 60, " min"]].filter((t) => t[0]).map((t) => t.join("")).join(" ");
  };
  const zahl = (n) => String(Number(n.toFixed(4))).replace(".", ",");
  Register.funktion({
    schluessel: "lexikon_haltbarkeit",
    titel: "Haltbarkeit im Futter-Lexikon", kurz: "",
    mehr: "Zeigt im Lexikon bei jedem Futter unter der Zersetzungsrate, wie lange es hält, bis die Frische von allein 0 % erreicht. Ist deine Stufe der Forschung „Futtertiere“ bekannt, ist sie eingerechnet und der Grundwert steht im Tooltip. "
      + "Der Tooltip zeigt auch die Rechnung und den Wert des anderen Servers.",
    reiter: "oberflaeche", gruppe: "Spielhilfe", seiten: ["lexikon-futter"], alt: "eba_enable_lexikon_food_life",
    start() {
      const forschung = Hilfe.forschungsstand(), stufe = (forschung && forschung.stufe("futt")) || 0, hier = Seite.server, dort = hier === "s" ? "n" : "s";
      Dom.alle("table.liste").forEach((tabelle) => {
        if (tabelle.querySelector(".myr-haltbarkeit")) return;
        const zeile = Dom.alle("tr", tabelle).find((tr) => /^Zersetzungsrate/.test(Dom.text(tr)));
        if (!zeile) return;
        const grund = parseFloat(Dom.text(zeile.lastElementChild).replace(",", "."));
        if (!(grund > 0)) { Meldung.fehler("Haltbarkeit im Lexikon", new Error("Zersetzungsrate nicht lesbar: " + Dom.text(zeile))); return; }
        const rechne = (rate) => { const t = Futter.ticks(rate); return { t, text: zeitText(t, TICK[hier]), rechnung: "100 % / " + zahl(rate) + " % je Tick = " + t + " Ticks zu " + TICK[hier] + " min" }; };
        const g = rechne(grund), e = stufe ? rechne(Futter.rate(grund, stufe)) : g;
        const wert = Dom.bau("td", { class: "liste", style: "text-align:right" }, Dom.bau("span", {}, e.text));
        const neu = Dom.bau("tr", { class: "myr-haltbarkeit" }, Dom.bau("td", { class: "liste" }, "Haltbarkeit: "), wert);
        Ui.tip(wert.firstChild, [
          stufe ? "Mit deiner Forschung Futtertiere Stufe " + stufe + ":" : "", e.rechnung + " (" + SERVER[hier] + ")",
          stufe ? "Grundwert ohne Forschung: " + g.text + "\n" + g.rechnung : "", SERVER[dort] + ": " + zeitText(e.t, TICK[dort])
        ].filter(Boolean).join("\n"));
        zeile.after(neu);
        Dom.alle("tr", tabelle).forEach((tr, i) => { tr.classList.remove("color1", "color2"); tr.classList.add(i % 2 ? "color2" : "color1"); });
      });
    }
  });
})();
// start.js
(() => {
  if (!Seite.server) return;
  const sicher = (wo, fn) => { try { fn(); } catch (err) { Meldung.fehler(wo, err); } };
  if (Seite.angemeldet && Zeit.geladen === null) Meldung.fehler("Serverzeit der Seite nicht lesbar", new Error("currenttime fehlt"));
  sicher("Myrmidon-Block im Menü", () => Block.start());
  sicher("Einstellungen", () => Einstellungen.start());
  sicher("Eigene Seiten", () => Rahmen.start());
  sicher("Start der Funktionen", () => Register.starte());
  setTimeout(() => sicher("Suche nach dem alten openEBA", () => {
    if (Dom.eins("[id^='eba_'], [class^='eba_'], [class*=' eba_'], .ebash, html[data-eba-sync], html[data-eba-zucht]")) {
      Meldung.hinweis("Das alte openEBA läuft auf dieser Seite auch. Beide zusammen stören sich; bitte eines im Skript-Manager ausschalten.", { taeglich: true });
    }
  }), 3000);
})();
})();
