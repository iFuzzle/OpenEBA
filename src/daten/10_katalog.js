// Welche Reihen es gibt, welche Felder sie haben und welche Ablesung vorgeht, wenn zwei
// Geräte denselben Tick verschieden gelesen haben. Beschreibung: refactor/SPEICHERFORMAT.md
//
// Neue Reihen und Felder sind ohne neue Fassung möglich, aber nur alphabetisch HINTER den
// vorhandenen und ohne eigene Vorrangregel. Sonst schreiben alte und neue Skripte dieselbe
// Datei verschieden und laden sie im Wechsel immer wieder hoch.
const Katalog = (() => {
  const FASSUNG = 1;
  const SERVER = { n: "Normalserver", s: "Speedserver", b: "beide Server" };
  const TAKT = { n: 60, s: 12 }; // Ticklänge in Minuten

  // Trennzeichen innerhalb einer Zelle im Arbeitsspeicher, kommen in keinem Spieltext vor
  const EINTRAG = "\x1e", TEIL = "\x1f";

  // "punkte" = Zahl, "nest/kuerzel" = Name über die Kürzelliste, dazu mengen, posten, text.
  // gruppen: Felder, die zusammen gelesen werden. naeher: je Gruppe [Zahlen], kleiner = früher im Tick gelesen.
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
      // Innerhalb eines Ticks verschwindet Brut nur beim Einlagern, und Hunger sinkt nur durch Füttern:
      // Mehr Brut, dann mehr Hunger wurde früher gelesen. Pilz und Körner steigen durch Füttern: weniger = früher.
      { je: "Kolonie", naeher: [(f) => [-(zahl(f[1]) + zahl(f[2]) + zahl(f[3])), zahl(f[7]) + zahl(f[12]) - zahl(f[5]) - zahl(f[6])]] }),
    reihe("detail", "tick", "futter/posten schutz belegungFormi belegungNest schutzArt/kuerzel",
      // Jede Fütterung bekommt eine neue, höhere Postennummer.
      { je: "Kolonie", naeher: [(f) => [hoechsterPosten(f[0])]] }),
    // kolonien = Anzahl laut einer vollständig gelesenen Übersicht. Daran erkennt man ehemalige Kolonien.
    reihe("konto", "tick", "geld punkte tickdauer kolonien",
      // Einzeln, weil die Werte von verschiedenen Seiten kommen. Punkte steigen: kleiner = früher.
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

  // Zustände, die der Nutzer im Abgleich ausschalten kann, liegen in einem eigenen Blatt.
  const MARKEN = ["gesucht", "markierung"];
  const blattVon = (name, id) => {
    if (name === "zustand") { return MARKEN.includes(id) ? "marken" : "zustand"; }
    const r = nach.get(name);
    return r ? r.blatt : name.split(".")[0];
  };

  // Schlüssel eines Ereignisses. Gleich ist, was in allem gleich ist; eine Fütterung erkennt
  // man an der Nummer des neuen Postens (Neuladen, zweites Gerät).
  const kennung = (r, t, f) =>
    r.kennfeld !== undefined && f[r.kennfeld] !== null
      ? "p" + f[r.kennfeld]
      : new Date(t * 1000).toISOString().slice(0, 19) + " " + f.map((x) => (x === null ? "?" : x)).join(" ");

  return {
    FASSUNG, SERVER, TAKT, EINTRAG, TEIL,
    reihe: (name) => nach.get(name), namen: () => [...nach.keys()], blattVon, kennung,
  };
})();
