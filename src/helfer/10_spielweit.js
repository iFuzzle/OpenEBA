// Spielweite Daten: Punkte aller Spieler der Rangliste je Tick und einmal am Tag das eigene Profil. Eine Datei je Tag (UTC) unter
// helfer/ im WebDAV-Ordner, siehe refactor/SPEICHERFORMAT.md Abschnitt 13. Myrmidon kennt weder die Reihen noch den Ordner.
//
// Auf dem Gerät bleibt ein Tag, bis der Ordner genau diesen Stand bestätigt hat, der laufende Tag immer.
const Spielweit = (() => {
  const TAG = (s) => "myr:geraet:helfer_tag:" + s + ":", MERK = (s) => "myr:geraet:helfer_merk:" + s, KAPUTT = "myr:geraet:helfer_kaputt:";
  const VERSUCHE = 4;
  const { fehler } = Dav, schlaf = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // Bewusst nicht im Katalog: Dort stehen nur die Reihen von Myrmidon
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

  // liste: [{id, name, punkte}]. Nummer und Name stehen zusammen in der Kürzelliste, also einmal je Datei
  const rangliste = (nr, liste, s = Seite.server) => setze(RANGLISTE, nr,
    [liste.map((x) => [x.id + " " + x.name, x.punkte]).sort((x, y) => Blatt.textVor(x[0], y[0])).map((x) => x.join(Katalog.TEIL)).join(Katalog.EINTRAG)], s);
  const profil = (nr, p, s = Seite.server) => setze(PROFIL, nr, [p.forschungspunkte, ...GELD.map((f) => p.geld[f])].map((w) => (w === null ? null : String(w))), s);
  const hatRangliste = (nr, s = Seite.server) => zeile(lies(s, tagVon(nr)), RANGLISTE, nr);
  // Das Profil gilt für den ganzen Tag
  const hatProfil = (nr, s = Seite.server) => zeile(lies(s, tagVon(nr)), PROFIL);

  // ---------- Hochladen ----------
  const tage = (s) => Manager.alle().filter((k) => k.startsWith(TAG(s))).map((k) => k.slice(TAG(s).length)).sort();
  // {ort, tage: {Tag: Prüfsumme des Stands, den der Ordner bestätigt hat}}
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
          // Unlesbares nie überschreiben. Erst beim zweiten Mal umbenennen: Es könnte nur eine gestörte Übertragung sein.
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

  // Lädt hoch, was noch nicht bestätigt ist, und räumt bestätigte frühere Tage vom Gerät. Wirft Fehler wie Dav.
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

  // Im Merkzettel stehen Adresse und Benutzer. Ohne ihn wird beim nächsten Mal nur noch einmal verglichen
  const vergissZugang = () => ["n", "s"].forEach((s) => Manager.loesche(MERK(s)));

  return { rangliste, profil, hatRangliste, hatProfil, gleicheAb, offen, vergissZugang };
})();
