// Serverzeit und Ticks.
//
// Alle Zeitpunkte sind ms seit 1970 UTC nach der Uhr des SERVERS. Das Spiel zeigt Berliner Zeit (MEZ/MESZ); alles Gelesene und
// Angezeigte geht deshalb über berlin() und vonBerlin(), nie über getHours() und Verwandte, die von der Zeitzone des PCs abhängen.
//
// Tick-Raster: Berlin liegt immer ganze Stunden neben UTC. Volle Stunden (Normalserver) und 12-Minuten-Ticks (Speedserver) fallen
// deshalb genau auf Vielfache der Ticklänge seit 1970, auch an den Tagen der Zeitumstellung.
const Zeit = (() => {
  const MINUTE = 60000, STUNDE = 60 * MINUTE, TAG = 24 * STUNDE;
  const zwei = (n) => String(n).padStart(2, "0");

  // ---- Berliner Wanduhr
  // Versatz zu UTC in ms. Die Umstellungen liegen auf vollen UTC-Stunden, darum je Stunde gemerkt: Intl ist langsam.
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
  // {j, m (1-12), t, h, min, s, wt (0 = Sonntag)}
  const berlin = (ms) => {
    const d = new Date(ms + versatzUm(ms));
    return { j: d.getUTCFullYear(), m: d.getUTCMonth() + 1, t: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), s: d.getUTCSeconds(), wt: d.getUTCDay() };
  };
  // Beim Ende der Sommerzeit gibt es 02:00-03:00 doppelt: genommen wird, was näher an nahe liegt, ohne nahe das frühere.
  // Die fehlende Stunde im Frühjahr zählt mit dem Versatz davor weiter, wie bei new Date() auf einem deutschen PC.
  const vonBerlin = ({ j, m, t, h = 0, min = 0, s = 0 }, nahe) => {
    const w = Date.UTC(j, m - 1, t, h, min, s);
    const moeglich = [w - versatzUm(w - 3 * STUNDE), w - versatzUm(w + 3 * STUNDE)];
    const echt = moeglich.filter((e) => e + versatzUm(e) === w);
    if (!echt.length) return moeglich[0];
    return nahe === undefined ? Math.min(...echt) : echt.reduce((a, b) => (Math.abs(b - nahe) < Math.abs(a - nahe) ? b : a));
  };
  // Kalendertag in Berlin als fortlaufende Zahl, zum Vergleichen
  const tag = (ms) => { const b = berlin(ms); return Date.UTC(b.j, b.m - 1, b.t) / TAG; };

  // ---- Serveruhr
  // Jede Seite trägt in einem Skript den Zeitpunkt, zu dem der Server sie gebaut hat: var currenttime = 'December 25, 2026 13:56:48'.
  // Gelesen wird der Text, nicht die Variable: An die kommt ein Userskript nicht heran.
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
  // Stand der offenen Seite. Daraus folgt der Versatz zur PC-Uhr, der auch nach Umbauten der Seite gilt. Die Ladezeit steckt mit drin,
  // jetzt() geht also etwas nach. Das ist gewollt: Eine um 13:59:59 gebaute Seite zeigt den Tick von 13 Uhr, auch wenn sie erst um 14:00:01 da ist.
  const geladen = ausSeite(document);
  let versatz = geladen === null ? null : geladen - Date.now();

  // Ersatz, falls das Skript fehlt: die Uhr in der Fußzeile. Sie nennt nur die Uhrzeit, das Datum kommt vom PC (höchstens 12 Stunden daneben).
  // Sie steht erst nach dem Laden der Seite da, darum wird sie bei jedem Aufruf gelesen.
  const ausFusszeile = () => {
    const f = /(\d+):(\d+):(\d+)/.exec(Dom.text(document.getElementById("servertime")));
    if (!f) return null;
    const jetztPc = Date.now(), b = berlin(jetztPc);
    const daneben = ((+f[1] - b.h) * 3600 + (+f[2] - b.min) * 60 + (+f[3] - b.s)) * 1000;
    return jetztPc + ((daneben + TAG / 2) % TAG + TAG) % TAG - TAG / 2;
  };
  const lies = () => (versatz === null ? ausFusszeile() : Date.now() + versatz);
  const jetzt = () => { const z = lies(); return z === null ? Date.now() : z; };
  // false: jetzt() ist nur die PC-Uhr. Dann nichts aufzeichnen, der Tick wäre geraten.
  const sicher = () => lies() !== null;
  // Eine frisch geholte Seite kennt die Serverzeit genauer als die offene. Rückgabe: ihr Stand oder null.
  const stelle = (doc) => { const z = ausSeite(doc); if (z !== null) versatz = z - Date.now(); return z; };

  // ---- Ticks
  // Der Tick beginnt zur vollen Stunde (Speedserver: alle 12 Minuten), aber das Spiel rechnet dann erst. Vorher zeigen die Seiten
  // alte oder halbe Werte. Wie lange der letzte Tick brauchte, steht in der Serverstatistik; wer sie liest, meldet es mit setzeTickdauer().
  // Gemessen über 1.197 Ticks bis 22.12.2026: Mitte 31 s, 99 % unter 62 s, höchstens 93 s. Von einem Tick zum nächsten werden es in
  // 28 % der Fälle mehr als 3 s mehr (der Spielraum in 35.16), aber nur in 1 % mehr als 18 s. Daher 20 s.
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

  // ---- Text
  const gut = (ms) => typeof ms === "number" && Number.isFinite(ms);
  const uhr = (b) => zwei(b.h) + ":" + zwei(b.min);
  const text = (ms) => { if (!gut(ms)) return "–"; const b = berlin(ms); return zwei(b.t) + "." + zwei(b.m) + "." + b.j + " " + uhr(b); };
  const kurz = (ms) => {
    if (!gut(ms)) return "–";
    const b = berlin(ms), heute = jetzt(), wort = { "-1": "gestern", 0: "heute", 1: "morgen" }[tag(ms) - tag(heute)];
    return (wort || zwei(b.t) + "." + zwei(b.m) + "." + (b.j === berlin(heute).j ? "" : b.j)) + " " + uhr(b);
  };
  // Dauern wie im Spiel: "0:15:00", "133:20:00"
  const leseDauer = (s) => { const f = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(String(s == null ? "" : s).trim()); return f ? ((+f[1] * 60 + +f[2]) * 60 + +f[3]) * 1000 : null; };
  const dauer = (ms) => {
    if (!gut(ms)) return "–";
    const s = Math.round(Math.abs(ms) / 1000);
    return (ms < 0 && s ? "-" : "") + Math.floor(s / 3600) + ":" + zwei(Math.floor(s / 60) % 60) + ":" + zwei(s % 60);
  };

  return { jetzt, sicher, geladen, ausSeite, stelle, tick, setzeTickdauer, berlin, vonBerlin, tag, text, kurz, leseDauer, dauer };
})();
