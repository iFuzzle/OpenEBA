// Tampermonkey führt das Skript in derselben Umgebung aus wie die Seite. Die Formicarien-Seiten laden dort die Bibliothek prototype.js
// (1.6 von 2008), und die ersetzt Grundfunktionen für alle: JSON.stringify([1]) ergibt "\"[1]\"", weil Listen ein toJSON bekommen,
// Array.from kennt weder Map noch zweiten Parameter, reduce() und entries() tun etwas ganz anderes, und remove() eines Elements ohne
// Elternteil ist ein Fehler. bauen.js lässt darum Array.from, .reduce( und .entries() nicht zu. JSON steht hier in einer Fassung, die
// sich an toJSON nicht stört; außerhalb dieses Falls ist es die des Browsers.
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
