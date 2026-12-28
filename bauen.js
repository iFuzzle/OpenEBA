#!/usr/bin/env node
"use strict";
// Baut aus src/ die ausgelieferten Skripte. Braucht nur Node, keine Pakete.
//
//   node bauen.js                 schreibt Myrmidon.user.js (und Myrmidon-Helfer.user.js, sobald es src/helfer/kopf.js gibt)
//                                 und setzt die Speichermodule in werkzeuge/umwandler.html ein
//   node bauen.js --aus <datei>   schreibt woandershin, der Helfer daneben als <datei>-Helfer
//   node bauen.js --test          legt alle Module auf globalThis.__myr, nur für Tests. Steht vorher globalThis.__myrOhneStart
//                                 auf true, läuft start.js nicht
//   node bauen.js --pruefen       schreibt nichts, vergleicht nur gebaute Datei und Quelltext
const fs = require("fs"), path = require("path"), vm = require("vm");

const WURZEL = __dirname, SRC = path.join(WURZEL, "src");
const ZIELE = [
  { name: "Myrmidon", datei: "Myrmidon.user.js", kopf: "kopf.js", ordner: ["kern", "spieldaten", "leser", "daten", "webdav", "oberflaeche", "bereiche", "spielhilfe"], start: "start.js" },
  { name: "Helfer", datei: "Myrmidon-Helfer.user.js", kopf: "helfer/kopf.js", ordner: ["kern", "spieldaten", "leser", "daten", "webdav", "helfer"], start: null }
];
// Innerhalb eines Ordners zählt das Alphabet (dafür die Nummern im Dateinamen). Ausnahme: Diese Dateien kommen zuletzt.
const ZULETZT = { spielhilfe: ["start.js"], helfer: ["start.js"] };
// Dateien ohne eigene Konstante. Ein Fehler beim Laden bleibt dort bei der Datei, statt das ganze Skript anzuhalten.
const NUR_ANMELDUNG = new Set(["bereiche"]);

// Der Umwandler für alte openEBA-Daten schreibt dasselbe Speicherformat und bekommt dafür dieselben Module, statt eine Kopie zu pflegen
const UMWANDLER = { datei: "werkzeuge/umwandler.html", module: ["daten/10_katalog.js", "daten/20_blatt.js", "daten/30_mischen.js"] };

class Baufehler extends Error {}

// Geht den Quelltext Zeichen für Zeichen durch und nennt für jede Zeile, worin sie beginnt: "text" (Template-Text `…`),
// "kommentar" (/* … */) oder "code". Nur im Code dürfen Kommentar- und Leerzeilen weg.
function zeilenanfaenge(text, datei) {
  const zeilen = ["code"], stapel = []; // stapel: "`" = im Template-Text, Zahl = offene Klammern in ${…}
  let letztes = "", i = 0, zeile = 1;
  const fehler = (was) => { throw new Baufehler(`${datei}:${zeile}: ${was}`); };
  const neu = (worin = "code") => { zeile++; zeilen.push(stapel[stapel.length - 1] === "`" ? "text" : worin); };
  while (i < text.length) {
    const c = text[i], d = text[i + 1];
    if (stapel[stapel.length - 1] === "`") {
      if (c === "\\") { if (d === "\n") neu(); i += 2; }
      else if (c === "`") { stapel.pop(); letztes = "`"; i++; }
      else if (c === "$" && d === "{") { stapel.push(0); letztes = "{"; i += 2; }
      else { i++; if (c === "\n") neu(); }
      continue;
    }
    if (c === "\n") { i++; neu(); }
    else if (/\s/.test(c)) i++;
    else if (c === "/" && d === "/") { while (i < text.length && text[i] !== "\n") i++; }
    else if (c === "/" && d === "*") {
      const ende = text.indexOf("*/", i + 2);
      if (ende < 0) fehler("Kommentar /* ohne Ende");
      for (; i < ende + 2; i++) if (text[i] === "\n") neu("kommentar");
    } else if (c === '"' || c === "'") {
      for (i++; text[i] !== c; i++) {
        if (text[i] === "\\") { i++; if (text[i] === "\n") neu(); }
        else if (text[i] === undefined || text[i] === "\n") fehler("Zeichenkette ohne Ende");
      }
      i++; letztes = c;
    } else if (c === "`") { stapel.push("`"); i++; }
    // Nach einem Wert ist / das Geteiltzeichen, sonst beginnt ein regulärer Ausdruck
    else if (c === "/" && !(/[\w$)\]}"'`]$/.test(letztes) && !/^(return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield)$/.test(letztes))) {
      let klasse = false;
      for (i++; klasse || text[i] !== "/"; i++) {
        if (text[i] === undefined || text[i] === "\n") fehler("regulärer Ausdruck ohne Ende");
        if (text[i] === "\\") i++; else if (text[i] === "[") klasse = true; else if (text[i] === "]") klasse = false;
      }
      i++; letztes = ")";
    } else if (/[\w$]/.test(c)) { const wort = /^[\w$]+/.exec(text.slice(i, i + 200))[0]; letztes = wort; i += wort.length; }
    else {
      if (stapel.length) {
        if (c === "{") stapel[stapel.length - 1]++;
        else if (c === "}" && stapel[stapel.length - 1]-- === 0) { stapel.pop(); i++; continue; }
      }
      letztes = c; i++;
    }
  }
  if (stapel.length) fehler("Template-Text ohne Ende");
  return zeilen;
}

// Entfernt reine Kommentarzeilen und Leerzeilen. In Template-Texten bleibt alles stehen; Zeilen mit // sind dort verboten,
// weil sie wie Kommentare aussehen und beim nächsten Umbau verloren gehen könnten.
function kuerze(text, datei) {
  const worin = zeilenanfaenge(text, datei), verboten = [];
  const zeilen = text.split("\n").filter((z, i) => {
    if (worin[i] === "text" && /^\s*\/\//.test(z)) verboten.push(i + 1);
    if (worin[i] !== "code") return true;
    return z.trim() !== "" && !/^\s*\/\//.test(z);
  });
  if (verboten.length) throw new Baufehler(`${datei}:${verboten.join(", ")}: Zeile in einem Template-Text beginnt mit //. Bitte umbrechen oder "/" + "/" schreiben.`);
  return zeilen.map((z) => z.replace(/\r$/, "")).join("\n");
}

function lies(rel) {
  const text = fs.readFileSync(path.join(SRC, rel), "utf8");
  return text.replace(/^\uFEFF/, "");
}

function syntax(code, datei, versatz = 0) {
  try { new vm.Script(code, { filename: datei, lineOffset: versatz }); } catch (err) {
    const stelle = String(err.stack).split("\n").slice(0, 3).join("\n  ");
    throw new Baufehler(`${datei}: ${err.message}\n  ${stelle}`);
  }
}

function dateien(ordner) {
  const ort = path.join(SRC, ordner);
  if (!fs.existsSync(ort)) return [];
  const spaet = ZULETZT[ordner] || [], rang = (f) => spaet.indexOf(f) + 1;
  // Einfacher Zeichenvergleich, damit die Reihenfolge nicht von der Sprache des Rechners abhängt
  return fs.readdirSync(ort).filter((f) => f.endsWith(".js") && f !== "kopf.js").sort((a, b) => rang(a) - rang(b) || (a < b ? -1 : a > b ? 1 : 0)).map((f) => ordner + "/" + f);
}

function baue(ziel, test) {
  if (!fs.existsSync(path.join(SRC, ziel.kopf))) {
    if (ziel.start) throw new Baufehler(`src/${ziel.kopf} fehlt`);
    return null; // Helfer noch nicht angefangen
  }
  const kopf = lies(ziel.kopf).trim();
  if (!/^\/\/ ==UserScript==\n[\s\S]*^\/\/ @version\s+\S+$[\s\S]*^\/\/ ==\/UserScript==/m.test(kopf)) throw new Baufehler(`src/${ziel.kopf}: Userskript-Kopf unvollständig`);

  const teile = [], woher = new Map();
  for (const rel of ziel.ordner.flatMap(dateien)) {
    const roh = lies(rel), ordner = rel.split("/")[0], name = "src/" + rel;
    syntax('(() => { "use strict";' + roh + "\n})", name);
    const code = kuerze(roh, name);
    // Die Bibliothek des Spiels überschreibt diese Funktionen, siehe src/kern/00_json.js
    const heikel = /\.reduce\(|\.entries\(\)|\.remove\(\)|\bArray\.from\b|\bArray\.prototype\b/.exec(code);
    if (heikel) throw new Baufehler(`${name}: ${heikel[0]} ist auf den Seiten des Spiels nicht verlässlich. Stattdessen Format.summe, eine Schleife, [...x] oder Dom.weg benutzen`);
    for (const m of roh.matchAll(/^(?:const|let|var|function|class) +([\w$]+)/gm)) {
      if (woher.has(m[1])) throw new Baufehler(`${name}: ${m[1]} gibt es schon in ${woher.get(m[1])}`);
      woher.set(m[1], name);
    }
    if (!code) continue;
    teile.push("// " + rel, NUR_ANMELDUNG.has(ordner) ? `try {\n${code}\n} catch (err) { Meldung.fehler("Laden von ${rel}", err); }` : code);
  }
  if (test) teile.push(`globalThis.__myr = { ${[...woher.keys()].join(", ")} };`);
  if (ziel.start) {
    if (!fs.existsSync(path.join(SRC, ziel.start))) throw new Baufehler(`src/${ziel.start} fehlt`);
    const code = kuerze(lies(ziel.start), "src/" + ziel.start);
    teile.push("// " + ziel.start, test ? `if (!globalThis.__myrOhneStart) {\n${code}\n}` : code);
  }
  const fertig = `${kopf}\n\n// Gebaut aus src/ mit bauen.js. Bitte nicht von Hand ändern.\n(() => {\n"use strict";\n${teile.join("\n")}\n})();\n`;
  syntax(fertig, ziel.datei);
  return { text: fertig, module: woher.size };
}

function umwandler() {
  const datei = path.join(WURZEL, UMWANDLER.datei);
  if (!fs.existsSync(datei)) return null;
  const code = UMWANDLER.module.map((rel) => kuerze(lies(rel), "src/" + rel)).join("\n");
  if (/<\/script/i.test(code)) throw new Baufehler(`${UMWANDLER.datei}: "</script" in den Modulen würde die Seite zerreißen`);
  const alt = fs.readFileSync(datei, "utf8"), stelle = /(\/\* MODULE ANFANG \*\/\n)[\s\S]*?(\/\* MODULE ENDE \*\/)/;
  if (!stelle.test(alt)) throw new Baufehler(`${UMWANDLER.datei}: Marken MODULE ANFANG und MODULE ENDE nicht gefunden`);
  // Ersetzung als Funktion: Im Code stehen $-Zeichen, die replace sonst deuten würde
  const text = alt.replace(stelle, (x, anfang, ende) => anfang + code + "\n" + ende);
  return { ziel: { name: "Umwandler" }, bau: { text, module: UMWANDLER.module.length }, datei };
}

function schreibe(datei, text) {
  if (fs.existsSync(datei) && fs.readFileSync(datei, "utf8") === text) return "unverändert";
  // Erst vollständig daneben, dann in einem Schritt austauschen: Die alte Datei ist nie halb überschrieben
  const neben = path.join(path.dirname(datei), "." + path.basename(datei) + "." + process.pid + ".neu");
  try { fs.writeFileSync(neben, text); fs.renameSync(neben, datei); } finally { fs.rmSync(neben, { force: true }); }
  return "geschrieben";
}

function haupt(argumente) {
  let aus = null, test = false, pruefen = false;
  for (let i = 0; i < argumente.length; i++) {
    const a = argumente[i];
    if (a === "--test") test = true;
    else if (a === "--pruefen") pruefen = true;
    else if (a === "--aus") { aus = argumente[++i]; if (!aus || aus.startsWith("--")) throw new Baufehler("--aus braucht einen Dateinamen"); }
    else throw new Baufehler(`unbekannte Angabe ${a}. Möglich: --aus <datei>, --test, --pruefen`);
  }
  const ort = (ziel) => (!aus ? path.join(WURZEL, ziel.datei) : ziel.start ? path.resolve(aus) : path.resolve(aus).replace(/((?:\.user)?\.js)?$/, "-Helfer$1"));
  if (test && !aus) throw new Baufehler("--test nur zusammen mit --aus <datei>, die Testfassung darf nicht ausgeliefert werden");
  // Erst alles bauen, dann schreiben: Scheitert ein Ziel, bleiben beide alten Dateien liegen
  const fertig = ZIELE.map((ziel) => ({ ziel, bau: baue(ziel, test), datei: ort(ziel) }));
  if (!aus) fertig.push(umwandler());
  let gleich = true;
  for (const { ziel, bau, datei } of fertig.filter((f) => f && f.bau)) {
    const kurz = path.relative(process.cwd(), datei) || datei, groesse = (Buffer.byteLength(bau.text) / 1000).toFixed(1) + " kB";
    if (pruefen) {
      const da = fs.existsSync(datei) ? fs.readFileSync(datei, "utf8") : null;
      if (da === bau.text) console.log(`${ziel.name}: ${kurz} passt zum Quelltext`);
      else { gleich = false; console.error(`${ziel.name}: ${kurz} ${da === null ? "fehlt" : "passt nicht zum Quelltext"}, bitte "node bauen.js" ausführen`); }
    } else console.log(`${ziel.name}: ${kurz} ${schreibe(datei, bau.text)}, ${groesse}, ${bau.module} Module`);
  }
  return gleich ? 0 : 1;
}

try { process.exitCode = haupt(process.argv.slice(2)); } catch (err) {
  if (!(err instanceof Baufehler) && !err.code) throw err;
  console.error("Bauen abgebrochen, nichts geschrieben.\n" + err.message);
  process.exitCode = 1;
}
