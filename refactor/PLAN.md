# Refactoring: Plan

Stand 25.12.2026, Branch `Refactor` (von `beta` 35.16). **Es ist noch nichts am Skript geändert.** Die Entscheidungen stehen in Abschnitt 7.

> **Nichts aus diesem Branch geht nach `beta`, bis Chris den fertigen Umbau freigibt.** Mindestens ein dauerhaft laufender Browser installiert `beta` von selbst.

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

### Automatisch bauen auf GitHub

Bei jedem Push, der `src/` oder `bauen.js` ändert, baut eine GitHub Action die ausgelieferten Dateien und legt sie als eigenen Commit im **selben** Branch ab.

- Sie schreibt nie in einen anderen Branch. `beta` und `main` bekommen das gebaute Skript nur über einen normalen Merge.
- Nach einem Push ist der Branch auf GitHub einen Commit weiter: vor dem nächsten Push erst `git pull`.
- Geprüft wird dort nur, was ohne echte Daten geht: Syntax und „gebaut = Quelltext“. Der Testsatz arbeitet mit echten Spieldaten und läuft deshalb weiter lokal vor dem Push.
- Schlägt das Bauen fehl, bleibt die letzte funktionierende Datei liegen.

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
  helfer/               nur für das Helferskript: Zeitplan, Rundgang, spielweite Statistik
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

## 3 Helferskript

Das Helferskript ist nur für die Dauer-Instanz gedacht und erfasst dort jede Stunde Daten. **openEBA verliert dadurch keine sinnvolle Funktion.**

| | openEBA (für alle) | Helferskript (nur Dauer-Instanz) |
|---|---|---|
| Aufzeichnen | bleibt vollständig, wie heute als Optionen: Kolonien, Futter, Lager, Zucht, Preise, Geld und Punkte | dieselben Reihen, aber in einem festen stündlichen Durchlauf, unabhängig von der offenen Seite |
| Spielweite Daten | keine | Top 100 (heute `OpenEBA-Statistik.user.js` 0.1), später Kleinanzeigen |
| Anzeige, Menü, Spielhilfe | ja | nein, nur ein kleiner Status |
| Abgleich per WebDAV | ja | ja, dieselben Dateien |
| Abgleich auf Zuruf (`openeba:sync`) | bleibt, bis der Helfer ihn übernommen hat | übernimmt Ereignis und Rückmeldung unverändert |
| `data-eba-zucht`, `data-eba-zucht-n` | entfällt | – |

**Aus denselben Quelldateien.** `bauen.js` erzeugt zwei Skripte. Lesen der Seiten, Datenformate, Zusammenführen und WebDAV gibt es nur einmal; der Helfer lässt Oberfläche und Spielhilfe weg. `OpenEBA-Statistik.user.js` geht darin auf.

**Was das bringt:** Die Aufzeichnung hängt nicht mehr an `beta`, und ein Fehler in der Oberfläche kann keine Messlücke mehr erzeugen. openEBA wird dadurch **kaum kürzer** (geschätzt 5 kB): Fast alles, was der Helfer braucht, brauchen auch Spieler ohne Helfer.

**Umstieg:** Der Helfer läuft zuerst in einen eigenen WebDAV-Ordner. Stimmen seine Reihen einen Tag lang mit denen von openEBA überein, übernimmt er; die Aufzeichnungs-Optionen von openEBA werden auf dieser Instanz ausgeschaltet. So wird nichts doppelt abgerufen. Zugangsdaten und Adressen stehen nur im Speicher des Skripts, nie im Quelltext.

## 4 Schritte

Jeder Schritt ist einzeln testbar und endet mit grünem Testsatz. Heute: 579 Prüfungen, 0 Fehler.

| Schritt | Inhalt | Fertig, wenn |
|---|---|---|
| **0 Absichern** | Seitenvorlagen (Abschnitt 5). Für jede Option das heutige Ergebnis auf der Seite als Vergleich festhalten. Ladezeit mit vollem und leerem Speicher im Browser und am Handy messen. | jede Option hat mindestens einen Vergleichstest; Messwerte stehen in der Inventur |
| **1 Aufteilen** | Quelltext in Dateien zerlegen, Bauskript, GitHub Action, Test „gebaut = Quelltext“. Noch keine Codeänderung. | das gebaute Skript ist Zeichen für Zeichen gleich dem heutigen; erst danach fallen die Kommentare weg |
| **2 Kern** | Register, Seitenerkennung, abgesicherter Start, ein Weg zum Lesen von Optionen | alle Vergleichstests unverändert |
| **3 Dienste** | Kolonien lesen, Beobachter, Tick-Dienst, Zahlen, Tooltip; Funktionen einzeln umstellen | alte Einzellösungen sind entfernt; nicht mehr Abrufe als vorher |
| **4 Helferskript** | zweites Bauziel, stündlicher Durchlauf, Statistik-Skript übernehmen (Abschnitt 3) | einen Tag lang gleiche Reihen wie openEBA, gleich viele Abrufe oder weniger |
| **5 Menü und Stil** | gemeinsamer Rahmen, neue Einstellungen, openEBA-Block, dann Verlauf und Spielhilfe | alle verbleibenden Optionen erreichbar, alte Links gehen, PC und Handy geprüft |
| **6 Bereiche** | Doppeltes zusammenlegen, Altlasten entfernen, feste Werte, je Bereich einmal mit Chris durchsehen | Skriptgröße und Startzeit gemessen und dokumentiert |
| **7 Speicherformat** | nur falls Schritt 0 einen Nutzen zeigt: Lager nur bei Änderung speichern, Kurzzeichen für Futter. Eigene Entscheidung, eigener Migrationsplan ([V35_MIGRATION.md](../V35_MIGRATION.md)) | Hin- und Rückwandlung verlustfrei, Abgleich mit älteren Geräten geprüft |
| **8 Abschluss** | README, Leitfaden „neue Funktion einbauen“, CHANGELOG, Übernahme nach `beta` | Chris gibt frei und setzt die Version |

Schritt 7 steht bewusst am Ende. Er ist der einzige, der gespeicherte Daten verändert und Geräte mit älterer Version betrifft.

### Ausprobieren ohne Risiko

Die Testfassung bekommt im Kopf einen eigenen Namen (`openEBA Refactor`). Tampermonkey führt sie dann als eigenes Skript mit eigenem Speicher. Die echten Daten bleiben unberührt; Testdaten kommen per Export/Import hinein, WebDAV bleibt dort aus. Updates holt sie sich aus `Refactor`, weil Tampermonkey die Installationsadresse benutzt. Beim Testen das normale openEBA ausschalten, sonst laufen beide zugleich.

### `beta` während des Umbaus

Auf `beta` kommen nur Fehlerbehebungen für das bisherige Skript, neue Funktionen warten bis nach dem Umbau. Jede Fehlerbehebung wird in `Refactor` übernommen, **nie umgekehrt**.

## 5 Seitenvorlagen

Die Vorlagen liegen außerhalb des Repos und werden nie veröffentlicht. Es sind echte Spielseiten mit Namen anderer Spieler.

**Vorhanden (25.12.2026, reine Spielseite ohne openEBA):** Formicarien-Übersicht, Lager, Kleinanzeigen (Ameisen, Sonstiges), Ameisenshop (Zubehör, Ankauf), Ameisen suchen, Futter suchen, Ergebnisse, Forschung, Arbeitsamt, Posteingang, Statistik (Gesamtpunktzahl, Server), eigenes Profil. Dazu Lexikon (drei Ameisen-Seiten), Futtertierzucht (Auszug) und eine ältere Übersicht mit echten Hungerwerten.

Jede Option wurde einzeln auf jeder Vorlage eingeschaltet: **50 von 59 zeigen dort ihre Wirkung.** Die übrigen neun:

| Option | Was fehlt |
|---|---|
| Tastatur-Navigation, höchstens nötige Behausung, Fütterungen mitschreiben | vollständige Einzelansicht einer Kolonie (vorhanden ist nur ein Auszug) |
| Haltbarkeit im Futter-Lexikon | Lexikon → Futter |
| „Formicarium einrichten“ nach oben | Übersicht, während ein Platz frei ist |
| „Futtertierzucht einrichten“ nach oben | Zuchtseite, während ein Platz frei ist |
| Ton am Countdown-Ende | nichts; die Option ist defekt (Inventur, Abschnitt 6) |
| WebDAV, Ausdünnen | keine Seite nötig; WebDAV hat eigene Tests, Ausdünnen entfällt |

- [ ] Einzelansicht einer Kolonie, vollständig, möglichst mit Hunger über 0
- [ ] Lexikon → Futter
- [ ] Bei Gelegenheit: Übersicht und Zuchtseite mit freiem Platz, Arbeitsamt ohne laufende Aktion

## 6 Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Eine Funktion verhält sich still anders | Vergleichstests aus Schritt 0 vor jeder Änderung |
| Reihenfolge der Funktionen ist heute wichtig (z. B. filtern, dann zusammenfassen) | Reihenfolge im Register festlegen, Test mit mehreren Optionen zugleich |
| Datenverlust | Speicherformat erst in Schritt 7, Testfassung mit eigenem Speicher |
| Umbau gelangt versehentlich nach `beta` | Regel in `CLAUDE.md` dieses Branches; die GitHub Action schreibt nur in den eigenen Branch |
| Stündliche Aufzeichnung bricht ab | Schnittstellen aus der Inventur, Abschnitt 3, haben eigene Tests; der Helfer übernimmt erst nach einem Tag Vergleich |
| `beta` und `Refactor` laufen auseinander | nur Fehlerbehebungen auf `beta`, zügig übernehmen |

## 7 Entscheidungen

Von Chris am 25.12.2026:

| # | Frage | Entscheidung |
|---|---|---|
| 1 | Mehrere Quelldateien mit Bauskript? | ja, gebaut wird automatisch auf GitHub |
| 2 | Menüaufbau und openEBA-Block auf jeder Seite? | grundsätzlich ja; endgültig nach Ansicht in der Replika |
| 3 | „Historien ausdünnen“ und Bildersuche streichen? | ja, beides |
| 4 | Knopf „Grundausstattung“? | ja: max. Punkte, Auswachszustand, genauer Hunger, Jobs mit Endzeit, Kolonien, Geld/Punkte, Verlauf |
| 5 | Filterlisten trennen? | ja |
| 6 | Neue Funktionen während des Umbaus? | nein, erst der Umbau |
| 7 | Startschleife vorab auf `beta` absichern? | nein, kommt mit dem Umbau |
| 8 | Wann geht etwas nach `beta`? | erst wenn der Umbau fertig ist und Chris freigibt |

**Offen:**

| Frage | Empfehlung |
|---|---|
| Ersetzt der Helfer auf der Dauer-Instanz die Aufzeichnung von openEBA, oder läuft er nur daneben? | ersetzen (Abschnitt 3) |
| Ton am Countdown-Ende reparieren oder streichen? | reparieren, mit kurzem eingebautem Ton statt fremder Adresse |

**Nächster Schritt:** Schritt 0 mit den vorhandenen Vorlagen, danach Schritt 1.
