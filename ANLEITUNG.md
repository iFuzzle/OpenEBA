# Eine neue Funktion einbauen

Gebraucht wird nur [Node](https://nodejs.org), keine Pakete. Alle Schnittstellen stehen in [refactor/ARCHITEKTUR.md](refactor/ARCHITEKTUR.md), das Speicherformat in [refactor/SPEICHERFORMAT.md](refactor/SPEICHERFORMAT.md).

## Wo was liegt

| Ordner | Aufgabe |
|---|---|
| `src/kern` | Seite erkennen, Zeit und Tick, Abrufe, Meldungen, Optionen |
| `src/spieldaten` | feste Werte des Spiels als Tabellen: Arten, Futter, Forschung, Jobs |
| `src/leser` | lesen Seiten des Spiels und geben Werte zurück |
| `src/daten` | speichern und lesen Messungen |
| `src/webdav` | Abgleich zwischen Geräten |
| `src/oberflaeche` | Einstellungen, Menüblock, Knöpfe, Tabellen, Diagramme, Verlauf |
| `src/bereiche` | **die einzelnen Funktionen** |
| `src/spielhilfe` | Spielhilfe |

## In fünf Schritten

**1. Datei anlegen**, zum Beispiel `src/bereiche/aufgestellt.js`. Mehr ist nicht nötig: Das Bauskript nimmt jede Datei im Ordner auf, und die Option erscheint von selbst in den Einstellungen, ausgeschaltet.

**2. Funktion anmelden:**

```js
(() => {
  Register.funktion({
    schluessel: "aufgestellt_seit",            // bleibt für immer gleich, darunter wird der Schalter gespeichert
    titel: "Aufgestellt seit",
    kurz: "erster aufgezeichneter Tick jeder Kolonie",
    mehr: "Der längere Text hinter dem Fragezeichen.",
    reiter: "ameisenzimmer", gruppe: "Formicarien",
    hinweis: ["rec_kolonien"],                 // zeigt die Marke „braucht …“
    seiten: ["uebersicht", "kolonie"],         // nur dort läuft sie, "*" = überall
    erneut() {
      for (const k of LeseUebersicht(document) || []) {
        if (Dom.eins(".myr-aufgestellt", k.el)) continue;                 // steht schon da
        const zeile = k.zellen.formi && k.zellen.formi.closest("tr");
        if (!zeile) { Meldung.fehler("Aufgestellt seit", new Error("Zeile „Formicarium“ fehlt")); continue; }
        zeile.after(Dom.bau("tr", { class: "myr-aufgestellt" }, Dom.bau("td", {}, "Aufgestellt: "), Dom.bau("td", {}, "…")));
      }
    }
  });
})();
```

`start()` läuft einmal je Seite, `erneut()` zusätzlich nach jeder Änderung der Seite durch das Spiel. Fehlt `start`, läuft beim Öffnen `erneut`. Die ganze Funktion steht in [src/bereiche/aufgestellt.js](src/bereiche/aufgestellt.js).

**3. Bauen:** `node bauen.js`. Das schreibt `Myrmidon.user.js`. Fehler im Quelltext nennt das Bauskript mit Datei und Zeile und schreibt dann nichts. Nach einem Push auf `Refactor` baut GitHub die Datei von selbst.

**4. Ansehen:** Die gebaute Datei in Tampermonkey installieren, Option einschalten, Seite neu laden. Auch am Handy.

**5. Festhalten:** eine Zeile in der Tabelle in ARCHITEKTUR Abschnitt 6 und ein Eintrag im [CHANGELOG](CHANGELOG.md).

## Regeln

- **Ab Werk aus.** Ohne Ausnahme.
- **Fehlt etwas auf der Seite:** auslassen, `Meldung.fehler(…)`, weitermachen. Nie raten, nie einen Ersatzwert speichern.
- **Zweimal laufen darf nichts verdoppeln.** Vor dem Einfügen nachsehen, ob es schon da ist.
- **Text aus dem Spiel ist fremd.** Mit `Dom.bau` einsetzen, nie als HTML.
- **Eigene Namen auf der Seite** beginnen mit `myr-`.
- **Nichts von außen laden:** keine Bibliotheken, Schriften, Bilder oder Daten von fremden Adressen.
- **Keine neuen Abrufe beim Spiel** ohne Absprache. Erst prüfen, ob ein vorhandener die Werte schon liefert.

## Häufige Fälle

**Werte einer Seite lesen:** Es gibt für fast jede Seite einen Leser, zum Beispiel `LeseUebersicht`, `LeseLager`, `LeseAnkauf`. Er liefert Zahlen statt Text, Unlesbares ist `null` und steht unter `fehlt`. Einen neuen Wert dort ergänzen und nach der Beschriftung suchen, nicht nach der Position.

**Eine Seite im Hintergrund holen, höchstens einmal je Tick:**

```js
Abruf.jeTick({ id: "lager", titel: "Lager", pfad: "/ameisenzimmer.php?cat=2", offen: Seite.art === "lager",
  dann: (doc, tick) => { const l = LeseLager(doc); /* … */ } });
```

Wartezeit, Sperre zwischen Tabs, Wiederholung und Anzeige erledigt der Dienst. Den Bedarf nennt die Option mit `marken: [["abruf", "1 Abruf je Tick"]]`.

**Messungen lesen:** `Reihen.lies("kolonie", { id, ab, bis })`, `Reihen.letzte("konto", null, 1)`. Zeiten sind Ticknummern, in Millisekunden mal 60000.

**Eine neue Reihe aufzeichnen:** eine Zeile in `src/daten/10_katalog.js`, dann `Reihen.schreibe("name", { tick, werte })`. Sicherung, Abgleich und Löschen funktionieren damit von selbst. Felder nur hinten anhängen und nie umbenennen, sonst sind alte Daten nicht mehr lesbar.

**Neues Futter, neue Art, neuer Job:** eine Zeile in der passenden Tabelle in `src/spieldaten`. Unbekanntes bleibt `null`.

**Eine eigene Seite:** `Rahmen.anmelden({ name, titel, reiter, zeige })`, Vorbild ist `src/oberflaeche/verlauf.js`.
