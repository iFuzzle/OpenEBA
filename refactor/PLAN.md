# Refactoring: Plan

Stand 24.12.2026, Branch `Refactor` (von `beta` 35.16). **Es ist noch nichts am Skript geändert.** Umgesetzt wird erst nach Freigabe durch Chris.

- [INVENTUR.md](INVENTUR.md): Optionen, Daten, Code und Messwerte
- [MENUE.md](MENUE.md) und [menue-entwurf.html](menue-entwurf.html): neues Menü und gemeinsamer Stil

Der ältere [V35_PLAN.md](../V35_PLAN.md) bleibt als Checkliste für die Bereiche bestehen. Bei Widersprüchen gilt dieser Plan.

## 1 Ziele

1. **Ein Menü und ein Aussehen** für Einstellungen, Verlauf und Spielhilfe.
2. **Jede Sache nur einmal im Code.** Eine neue Funktion braucht einen Eintrag und eine Startfunktion, sonst nichts.
3. **Kürzer.** Ausgeliefertes Skript von 594 auf etwa 420–450 kB (Schätzung). Rund 120 kB davon sind Kommentare, die nur im Quelltext bleiben.
4. **Schnell bleiben.** Der Start kostet heute wenige Millisekunden. Das darf nicht schlechter werden; der Speicher wird gemessen und bei Bedarf verkleinert.

Nicht Ziel: neue Funktionen, andere Optionsschlüssel, Wechsel weg von jQuery.

## 2 Aufbau des Codes

**Empfehlung: mehrere Quelldateien, ein kleines Bauskript, weiterhin eine ausgelieferte `OpenEBA.js`.** Das Bauskript hängt die Dateien in fester Reihenfolge aneinander und entfernt Kommentarzeilen. Es braucht keine Pakete, der Code bleibt lesbar und wird nicht verkleinert oder umbenannt.

| | Mehrere Dateien + Bauskript | Eine Datei wie heute |
|---|---|---|
| Übersicht | je Bereich 100–900 Zeilen | 10.000 Zeilen |
| Installation und Updates | unverändert | unverändert |
| Kommentare | ausführlich im Quelltext, nicht im Skript | werden mit ausgeliefert |
| Nachteil | nach jeder Änderung bauen; ein Test prüft, dass Quelltext und `OpenEBA.js` zusammenpassen | jede Änderung in derselben Riesendatei |

Die Version steht weiter nur im Kopf von `OpenEBA.js` und kann dort wie bisher von Hand gesetzt werden. Das Bauskript übernimmt sie von dort, auch für die Ersatznummer.

```text
src/
  kopf.js               Userskript-Kopf
  kern/                 speicher, zeit, server, seite, abruf, beobachter, format, register
  daten/                reihen, zusammenfuehren, export, migration, loeschliste
  webdav/               anfrage, index, lauf
  oberflaeche/          stil, bausteine, diagramm, rahmen, einstellungen, verlauf
  bereiche/             ameisenzimmer, lager, zucht, markt, draussen, arbeit, nachrichten, profil, allgemein
  spielhilfe/           ein Reiter je Datei
  spieldaten/           arten, behausung, futter, forschung, zucht (nur Tabellen)
  start.js              letzte Datei: Migration, Seite bestimmen, Funktionen starten
bauen.js
```

### Register statt Optionsliste

Jede Funktion meldet sich an einer Stelle an. Menü, Start, Abhängigkeiten und Marken entstehen daraus:

```js
ebaFunktion({
  key: "eba_enable_overview_escape_bar",
  titel: "mit Balken",
  kurz: "Balken vor dem Wert",
  mehr: "…",                              // langer Text hinter "?"
  reiter: "ameisenzimmer",
  braucht: ["eba_enable_overview_escape"], // schaltet mit
  seiten: ["uebersicht"],                  // läuft nur hier
  start: ebaAusbruchBalken
});
```

### Gemeinsame Dienste

| Dienst | Aufgabe |
|---|---|
| `ebaSeite()` | bestimmt einmal je Aufruf: Seite, Kategorie, ID, Server |
| `ebaKolonien()` | liest alle Kolonien der Seite einmal als Objekte (ID, Art, Zahlen, Zellen) |
| `ebaBeiAenderung(fn)` | ein Beobachter für alle, mit kurzer Sammelpause |
| `ebaTickDienst({…})` | ein Abruf je Tick mit Sperre, Versuchen, Plakette; nacheinander statt gleichzeitig |
| `ebaOption(key)` | einziger Weg, eine Option zu lesen |
| `ebaZahl`, `ebaProzent`, `ebaEuro`, `ebaTip` | Ausgabe |

**Absicherung beim Start:** Jede Funktion läuft in einem eigenen `try/catch`. Fehler erscheinen im Reiter „Start“ und legen den Rest nicht mehr lahm.

**Feste Werte:** Die Behausungsempfehlung je Art wird als fertige Tabelle eingetragen (heute rund 11 kB Rechencode zur Laufzeit). Weitere Kandidaten kommen bei den Bereichen dazu.

## 3 Schritte

Jeder Schritt ist einzeln testbar und endet mit grünem Testsatz. Heute: 579 Prüfungen, 0 Fehler.

| Schritt | Inhalt | Fertig, wenn |
|---|---|---|
| **0 Absichern** | Seitenvorlagen sammeln (Abschnitt 4). Für jede Option das heutige Ergebnis auf der Seite als Vergleich festhalten. Ladezeit mit vollem und leerem Speicher im Browser und am Handy messen. | jede Option hat mindestens einen Vergleichstest; Messwerte stehen in der Inventur |
| **1 Aufteilen** | Quelltext in Dateien zerlegen, Bauskript, Test „gebaut = Quelltext“. Noch keine Codeänderung. | das gebaute Skript ist Zeichen für Zeichen gleich dem heutigen; erst danach fallen die Kommentare weg |
| **2 Kern** | Register, Seitenerkennung, abgesicherter Start, ein Weg zum Lesen von Optionen | alle Vergleichstests unverändert |
| **3 Dienste** | Kolonien lesen, Beobachter, Tick-Dienst, Zahlen, Tooltip; Funktionen einzeln umstellen | alte Einzellösungen sind entfernt; nicht mehr Abrufe als vorher |
| **4 Menü und Stil** | gemeinsamer Rahmen, neue Einstellungen, openEBA-Block, dann Verlauf und Spielhilfe | alle 59 Optionen erreichbar, alte Links gehen, PC und Handy geprüft |
| **5 Bereiche** | Doppeltes zusammenlegen, Altlasten entfernen, feste Werte, je Bereich einmal mit Chris durchsehen | Skriptgröße und Startzeit gemessen und dokumentiert |
| **6 Speicherformat** | nur falls Schritt 0 einen Nutzen zeigt: Lager nur bei Änderung speichern, Kurzzeichen für Futter. Eigene Entscheidung, eigener Migrationsplan ([V35_MIGRATION.md](../V35_MIGRATION.md)) | Hin- und Rückwandlung verlustfrei, Abgleich mit älteren Geräten geprüft |
| **7 Abschluss** | README, Leitfaden „neue Funktion einbauen“, CHANGELOG, Übernahme nach `beta` | Chris gibt frei und setzt die Version |

Schritt 6 steht bewusst am Ende. Er ist der einzige, der gespeicherte Daten verändert und Geräte mit älterer Version betrifft.

### Ausprobieren ohne Risiko

Die Testfassung bekommt im Kopf einen eigenen Namen (`openEBA Refactor`). Tampermonkey führt sie dann als eigenes Skript mit eigenem Speicher. Die echten Daten bleiben unberührt; Testdaten kommen per Export/Import hinein, WebDAV bleibt dort aus. Beim Testen das normale openEBA ausschalten, sonst laufen beide zugleich.

### `beta` während des Umbaus

Vorschlag: auf `beta` nur noch Fehlerbehebungen, neue Funktionen warten bis nach Schritt 5. Jede Fehlerbehebung wird sofort in `Refactor` übernommen.

## 4 Benötigte Seitenvorlagen

Vorhanden sind Einzelansicht, Futtertierzucht und drei Lexikon-Seiten. Es fehlen gespeicherte Seiten (im Browser „Seite speichern unter“). Sie bleiben außerhalb des Repos und werden nicht veröffentlicht. **Am besten bei ausgeschaltetem openEBA speichern**, damit die Vorlage die reine Spielseite zeigt.

- [ ] Formicarien-Übersicht (am wichtigsten)
- [ ] Lager
- [ ] Kleinanzeigen: Ameisen und Sonstiges
- [ ] Ameisenshop: eine Kategorie und Ankauf
- [ ] Nach Draußen: Ameisen suchen, Futter suchen, Ergebnisse
- [ ] Internet-Startseite, Arbeitsamt, Forschung
- [ ] Nachrichten: Posteingang
- [ ] Statistik, ein Spielerprofil

## 5 Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Eine Funktion verhält sich still anders | Vergleichstests aus Schritt 0 vor jeder Änderung |
| Reihenfolge der Funktionen ist heute wichtig (z. B. filtern, dann zusammenfassen) | Reihenfolge im Register festlegen, Test mit mehreren Optionen zugleich |
| Datenverlust | Speicherformat erst in Schritt 6, Testfassung mit eigenem Speicher |
| Helferskript bricht | Schnittstellen aus der Inventur, Abschnitt 3, haben eigene Tests |
| `beta` und `Refactor` laufen auseinander | nur Fehlerbehebungen auf `beta`, zügig übernehmen |

## 6 Entscheidungen für Chris

| # | Frage | Empfehlung |
|---|---|---|
| 1 | Mehrere Quelldateien mit Bauskript? | ja |
| 2 | Menüaufbau und Reiter wie im Entwurf? | ja |
| 3 | openEBA-Block auf jeder Seite, auch wenn alle Optionen aus sind? | ja; er ist der Zugang, keine Funktion |
| 4 | Knopf „Grundausstattung“, und was gehört hinein? | ja: max. Punkte, Auswachszustand, genauer Hunger, Jobs mit Endzeit, Kolonien, Geld/Punkte, Verlauf |
| 5 | Filterlisten trennen? | ja |
| 6 | „Historien ausdünnen“ und Bildersuche streichen? | ja, beides |
| 7 | `beta` während des Umbaus nur für Fehlerbehebungen? | ja |
| 8 | Startschleife schon jetzt auf `beta` absichern? | ja, kleine Änderung mit großem Nutzen |

**Nächster Schritt nach der Freigabe:** Schritt 0 mit den Seitenvorlagen.
