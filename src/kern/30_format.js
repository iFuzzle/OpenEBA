// Zahlen schreiben und lesen, wie das Spiel sie zeigt. Unbekanntes wird beim Schreiben zu „–“, beim Lesen zu null.
const Format = (() => {
  const zahl = (n) => typeof n === "number" && Number.isFinite(n);
  // Kein toLocaleString: braucht je Zelle ein Vielfaches der Zeit und hängt an der Sprachausstattung des Browsers
  const dez = (n, stellen = 1) => {
    if (!zahl(n)) return "–";
    const [ganze, rest] = Math.abs(n).toFixed(stellen).split(".");
    const text = ganze.replace(/\B(?=(\d{3})+$)/g, ".") + (rest ? "," + rest : "");
    return (n < 0 && /[1-9]/.test(text) ? "-" : "") + text;
  };
  // Das Spiel schneidet Punkte ab, statt zu runden
  const ganz = (n) => (zahl(n) ? dez(Math.trunc(n), 0) : "–");
  // Ohne Prozentzeichen, abgeschnitten, ohne Nullen am Ende: 97,46 wird 97,4 und 97,0 wird 97.
  // Der kleine Zuschlag fängt Werte wie 97,39999999 ab, die nur durch das Rechnen mit Kommazahlen entstehen.
  const prozent = (x, stellen = 1) => {
    if (!zahl(x)) return "–";
    const f = 10 ** stellen, w = Math.floor(Math.abs(x) * f + 1e-6) / f;
    return (x < 0 && w ? "-" : "") + String(w).replace(".", ",");
  };
  const euro = (cent) => (zahl(cent) ? dez(cent / 100, 2) + " €" : "–");

  // "1.552,38", "88.621", "97%", "0,02 g". Punkt trennt Tausender. Nur im Lexikon steht er vor Nachkommastellen ("1.2%", "0.3");
  // das ist an der Zahl der Stellen zu erkennen. Alles andere ist null, geraten wird nicht.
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
