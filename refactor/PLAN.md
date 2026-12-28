# Myrmidon: Plan für den Umbau von openEBA

Stand 27.12.2026 (abends), Branch `Refactor` (von `beta` 35.16). Freigegeben von Chris am 27.12.2026. Der Stand der fertigen Planung ist mit dem Git-Tag `planung-fertig` markiert. Die Entscheidungen stehen in Abschnitt 7.

> **Nichts aus diesem Branch geht nach `beta`, bis Chris den fertigen Umbau freigibt.** Mindestens ein dauerhaft laufender Browser installiert `beta` von selbst.

**Kurz:** Der Umbau wird ein eigenes, neu geschriebenes Skript: **Myrmidon**, Version 2.0.0. Es braucht nichts außer dem Spiel und einem Skript-Manager, damit es auch in zehn Jahren noch läuft. Einstellungen und Verläufe lassen sich aus dem alten openEBA mitnehmen; das beschreibt die README, das Skript selbst bleibt frei davon. Das alte Skript bleibt unverändert liegen.

- [INVENTUR.md](INVENTUR.md): Optionen, Daten, Code und Messwerte
- [MENUE.md](MENUE.md) und [menue-entwurf.html](menue-entwurf.html): neues Menü und gemeinsamer Stil

Der ältere [V35_PLAN.md](../V35_PLAN.md) bleibt als Checkliste für die Bereiche bestehen, [V35_DATENKONZEPT.md](../V35_DATENKONZEPT.md) als Vorarbeit zum Speicherformat. [V35_MIGRATION.md](../V35_MIGRATION.md) ist hinfällig. Bei Widersprüchen gilt dieser Plan.

## 1 Ziele

1. **Ein Menü und ein Aussehen** für Einstellungen, Verlauf und Spielhilfe.
2. **Jede Sache nur einmal im Code.** Eine neue Funktion braucht einen Eintrag und eine Startfunktion, sonst nichts.
3. **Kürzer.** Ausgeliefertes Skript von 594 auf etwa 420–450 kB (Schätzung). Rund 120 kB davon sind Kommentare, die nur im Quelltext bleiben.
4. **Schnell bleiben.** Der Start kostet heute wenige Millisekunden. Das darf nicht schlechter werden; der Speicher wird gemessen und bei Bedarf verkleinert.
5. **Haltbar.** Keine fremden Quellen, keine Bibliotheken (Abschnitt 2).
6. **Neuanfang ohne Altlasten.** Das Skript kennt nur sein eigenes Format. Alte Daten wandelt ein getrenntes kleines Werkzeug um.

Nicht Ziel: neue Funktionen (Ausnahme: Forschungsstufen, Abschnitt 8).

## 2 Neues Skript und Aufbau des Codes

### Eigenes Skript statt Update

| | Neu | Alt |
|---|---|---|
| Name in Tampermonkey | `Myrmidon` | `openEBA` |
| Version | 2.0.0 bei der Freigabe, bis dahin 1.9.x | bleibt bei 35.16 |
| Datei | `Myrmidon.user.js` | `OpenEBA.js`, unverändert |
| Speicher | eigener, anfangs leer | bleibt unberührt |

- **Der neue Name ist der entscheidende Teil.** Tampermonkey erkennt ein Skript an `@name` und `@namespace`. Mit neuem Namen ist es ein eigenes Skript mit eigenem Speicher und wird bewusst installiert. Bliebe der Name gleich, wäre 2.0.0 ein Rückschritt über den alten Daten.
- **Niemand wird automatisch umgestellt.** Alte Installationen holen Updates von der Adresse der `OpenEBA.js`; die Datei bleibt, wie sie ist.
- **Beide gleichzeitig darf nicht unbemerkt bleiben.** Das neue Skript benutzt eigene Element-Namen und zeigt einen Hinweis, solange es das alte auf der Seite erkennt.
- **Der Name steht nur an einer Stelle.** Speicherschlüssel, Dateinamen im Datenordner und Element-Namen hängen nicht davon ab.

### Haltbarkeit: zehn Jahre

Was das heutige Skript von außen lädt (nachgesehen in 35.16):

| Heute | Künftig |
|---|---|
| jQuery von einer Google-Adresse, über `http://` und ohne feste Version | entfällt, eigene kleine Hilfsfunktionen. Nebenbei verschwindet der Namensstreit um `$` mit der Bibliothek des Spiels |
| Tondatei von einer fremden Adresse | Ton entsteht im Skript |
| Bilder der Spielhilfe | wie heute vom Spiel selbst, mit Platzhalter, falls eins fehlt |
| WebDAV | wie heute nur der eigene Ordner, freiwillig |

Regeln für das neue Skript:

1. **Alles steckt in einer Datei:** kein `@require`, keine fremden Schriften, Bilder, Töne oder Daten. Ein Test durchsucht das gebaute Skript nach fremden Adressen, die geladen würden.
2. **Anfragen gehen nur an das Spiel** und, wenn eingeschaltet, an den eigenen Datenordner. GitHub wird nur für Updates gebraucht; ein installiertes Skript läuft ohne weiter.
3. **Der Skript-Manager steckt hinter einer einzigen Datei.** Gebraucht werden nur fünf Funktionen (Wert lesen, schreiben, löschen, auflisten, Anfrage senden). Ändert sich dort etwas, ist es eine Stelle.
4. **Nur bewährte Browser-Funktionen.** Der Ton ist kaputt, weil er auf einem abgeschafften Ereignis (`DOMNodeInserted`) beruhte.
5. **Lieber nichts als etwas Falsches.** Gelesen wird nach Beschriftung statt nach Position. Fehlt die erwartete Stelle, wird dieser eine Wert übersprungen und unten rechts erscheint eine Meldung. **Die Funktion bleibt eingeschaltet** und versucht es beim nächsten Seitenaufruf wieder. So fallen auch Fälle auf, an die niemand gedacht hat, zum Beispiel neue Konten ohne Kolonien.
6. **Spielwerte liegen getrennt** (`spieldaten/`) als einfache Tabellen. Ändert das Spiel etwas, ist es eine Zeile.
7. **Bauen braucht nur Node, keine Pakete.** Die GitHub Action ist Komfort, `node bauen.js` reicht. Das gebaute Skript bleibt lesbar und ließe sich zur Not direkt ändern.
8. **Daten bleiben einfacher Text,** ohne das Skript lesbar. Kurzzeichen erklärt die Datei selbst am Anfang.

**Grenze:** Gegen einen Umbau der Spielseiten oder das Ende der Skript-Manager hilft das nicht. Es sorgt dafür, dass nur diese beiden Dinge übrig bleiben und ein Bruch auffällt.

### Neu geschrieben, 35.16 als Maßstab

Ein Aufbau auf der Originalfassung 31.0 ist nicht nötig (Chris, 27.12.2026). Kern, Speicher, Menü und Stil entstehen neu; die Funktionen kommen Bereich für Bereich aus 35.16 dazu. Was niemand übernimmt, fällt weg. Damit nichts vergessen wird, bleibt 35.16 der Maßstab im Vergleichstest, und jede der 58 verbleibenden Optionen wird einzeln abgehakt. Der größte Teil der Umstellung sind die rund 590 jQuery-Aufrufe; viele davon fallen mit der einmaligen Seitenerkennung ohnehin weg.

### Dateien und Bauskript

**Empfehlung: mehrere Quelldateien, ein kleines Bauskript, weiterhin eine ausgelieferte Skriptdatei.** Das Bauskript hängt die Dateien in fester Reihenfolge aneinander und entfernt Kommentarzeilen. Es braucht keine Pakete, der Code bleibt lesbar und wird nicht verkleinert oder umbenannt.

| | Mehrere Dateien + Bauskript | Eine Datei wie heute |
|---|---|---|
| Übersicht | je Bereich 100–900 Zeilen | 10.000 Zeilen |
| Kommentare | ausführlich im Quelltext, nicht im Skript | werden mit ausgeliefert |
| Nachteil | nach jeder Änderung bauen; ein Test prüft, dass Quelltext und gebautes Skript zusammenpassen | jede Änderung in derselben Riesendatei |

Die Version steht nur in `src/kopf.js` und wird dort von Hand gesetzt.

### Automatisch bauen auf GitHub

Bei jedem Push, der `src/` oder `bauen.js` ändert, baut eine GitHub Action die ausgelieferten Dateien und legt sie als eigenen Commit im **selben** Branch ab.

- Sie schreibt nie in einen anderen Branch. `beta` und `main` bekommen das gebaute Skript nur über einen normalen Merge.
- Nach einem Push ist der Branch auf GitHub einen Commit weiter: vor dem nächsten Push erst `git pull`.
- Geprüft wird dort nur, was ohne echte Daten geht: Syntax und „gebaut = Quelltext“. Der Testsatz arbeitet mit echten Spieldaten und läuft deshalb weiter lokal vor dem Push.
- Schlägt das Bauen fehl, bleibt die letzte funktionierende Datei liegen.
- Das gebaute Skript wird nie von Hand geändert. Änderungen gehören nach `src/`.
- Die Action benutzt keine fremden Bausteine außer dem Auschecken des Repos.
- `OpenEBA.js` ist davon nicht betroffen und bleibt die Datei für Fehlerbehebungen am alten Skript.

```text
src/
  kopf.js               Userskript-Kopf
  kern/                 manager (GM-Funktionen), dom, speicher, zeit, server, seite, abruf, beobachter, format, register
  daten/                reihen, format, zusammenfuehren, export, loeschliste
  webdav/               anfrage, index, lauf
  oberflaeche/          stil, bausteine, diagramm, rahmen, einstellungen, verlauf
  bereiche/             ameisenzimmer, lager, zucht, markt, draussen, arbeit, nachrichten, profil, allgemein
  spielhilfe/           ein Reiter je Datei
  spieldaten/           arten, behausung, futter, forschung, zucht (nur Tabellen)
  start.js              letzte Datei: Seite bestimmen, Funktionen starten
  helfer/               nur für das Helferskript: Zeitplan, Rundgang, spielweite Statistik
bauen.js
werkzeuge/umwandler.html   macht aus einem Export von 35.16 eine Myrmidon-Datei
```

### Register statt Optionsliste

Jede Funktion meldet sich an einer Stelle an. Menü, Start, Abhängigkeiten und Marken entstehen daraus:

```js
ebaFunktion({
  key: "ausbruch_balken",
  titel: "mit Balken",
  kurz: "Balken vor dem Wert",
  mehr: "…",                              // langer Text hinter "?"
  reiter: "ameisenzimmer",
  braucht: ["ausbruch_uebersicht"],        // schaltet mit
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

**Countdown-Ende:** „Auto-Reload ausschalten“ stammt aus 31.0 und bleibt. Sie arbeitet mit dem Ton zusammen, deshalb ersetzt **eine** Stelle den Countdown des Spiels:

| | Neuladen aus | Neuladen an |
|---|---|---|
| Ton an | Ton, Seite bleibt | erst der Ton, kurz danach lädt die Seite neu |
| Ton aus | Seite bleibt | wie im Spiel |

- Heute schneidet die Option den Spielcode an festen Zeichenpositionen auf (556 und 798). Das passt auf allen 23 gespeicherten Seiten noch, meldet aber „Function changed!“, sobald das Spiel dort ein Zeichen ändert. Künftig wird die ganze Funktion ersetzt.
- Das Spiel lädt nicht dieselbe Adresse neu: Aus „Forschungspunkte“ wird die Gesamtpunktzahl, und die Seiten von openEBA gehen verloren. **Vorschlag:** Einstellungen, Verlauf und Spielhilfe laden nie von selbst neu.
- Nachrichtenseiten lädt das Spiel ohnehin nicht neu.

**Feste Werte:** Die Behausungsempfehlung je Art wird als fertige Tabelle eingetragen (heute rund 11 kB Rechencode zur Laufzeit). Weitere Kandidaten kommen bei den Bereichen dazu.

## 3 Helferskript

Das Helferskript ist nur für die Dauer-Instanz gedacht und erfasst dort jede Stunde Daten. **openEBA verliert dadurch keine sinnvolle Funktion.**

| | openEBA (für alle) | Helferskript (nur Dauer-Instanz) |
|---|---|---|
| Aufzeichnen | bleibt vollständig, wie heute als Optionen: Kolonien, Futter, Lager, Zucht, Preise, Geld und Punkte | dieselben Reihen, aber in einem festen stündlichen Durchlauf, unabhängig von der offenen Seite |
| Spielweite Daten | keine | Punkte **aller** angezeigten Spieler: Rangliste Seite für Seite bis zur letzten, derzeit zwei Seiten (heute nur Top 100 in `OpenEBA-Statistik.user.js` 0.1). Später Kleinanzeigen |
| Anzeige, Menü, Spielhilfe | ja | nein, nur ein kleiner Status |
| Eigenes Profil | liest beim Öffnen mit, nur für die Forschungsstufen | einmal am Tag: Forschungspunkte und fünf Geldsummen (erarbeitet, Kleinanzeigen verkauft und gekauft, Ameisenshop verkauft und gekauft). Nur hier, nicht in openEBA |
| Abgleich per WebDAV | ja | ja, dieselben Dateien |
| Abgleich auf Zuruf (`openeba:sync`) | nein; auf der Dauer-Instanz bedient ihn bis zum Wechsel das alte Skript | übernimmt Ereignis und Rückmeldung unverändert |

**Aus denselben Quelldateien.** `bauen.js` erzeugt zwei Skripte. Lesen der Seiten, Datenformate, Zusammenführen und WebDAV gibt es nur einmal; der Helfer lässt Oberfläche und Spielhilfe weg. `OpenEBA-Statistik.user.js` geht darin auf.

**Was das bringt:** Die Aufzeichnung hängt nicht mehr an `beta`, und ein Fehler in der Oberfläche kann keine Messlücke mehr erzeugen. openEBA wird dadurch **kaum kürzer** (geschätzt 5 kB): Fast alles, was der Helfer braucht, brauchen auch Spieler ohne Helfer.

**Der Helfer übernimmt die Aufzeichnung ganz** (Chris, 25.12.2026). Er fragt auf Dauer mehr ab, als openEBA speichert. Daraus folgt:

- **Die anderen Geräte lesen nur mit.** Zuwachs, Auswachszustand, Ausbruchschutz und Verlauf arbeiten mit den gespeicherten Reihen und brauchen die Aufzeichnungs-Optionen nicht (geprüft). Auf PC und Handy können sie aus; nötig ist der Abgleich, für den Ausbruchschutz mit „Futter mit abgleichen“.
- **Der Abgleich muss dafür nachfassen**, solange die Werte des aktuellen Ticks fehlen (Inventur, Abschnitt 6). Bis zum Wechsel bleiben PC und Handy beim alten Skript und wie heute eingestellt.
- **Eine Datei je Tag** für spielweite Daten (geplant war je Monat). Bei 200 Spielern sind das rund 35 kB, und nur diese kleine Datei wird je Tick übertragen.
- **Myrmidon lädt diese Daten nie.** Sie liegen im Ordner unter `helfer/` und enthalten fremde Spielernamen, also nur im privaten Ordner.
- **Ein ausgefallener Durchlauf muss auffallen.** Der Helfer meldet je Stunde, welche Reihen vollständig sind.
- **Eigene Version.** Sie steigt nur bewusst; sonst zieht sich die Dauer-Instanz jeden Zwischenstand.

**Umstieg:** Der Helfer schreibt von Anfang an das neue Format in einen eigenen WebDAV-Ordner. Das alte openEBA zeichnet daneben weiter auf. Nach einem Tag werden die alten Reihen mit dem Umwandler (Abschnitt 4) eingelesen und mit denen des Helfers verglichen. Stimmen sie überein, übernimmt er, und die Aufzeichnung im alten Skript wird auf dieser Instanz ausgeschaltet. An dem Vergleichstag wird doppelt abgerufen, danach nicht mehr. Zugangsdaten und Adressen stehen nur im Speicher des Skripts, nie im Quelltext.

## 4 Schritte

Jeder Schritt ist einzeln testbar und endet mit grünem Testsatz. Heute: 579 Prüfungen, 0 Fehler. Sie benutzen das alte Format und die alten Funktionsnamen und werden mit dem jeweiligen Bereich umgestellt.

| Schritt | Inhalt | Fertig, wenn |
|---|---|---|
| **0 Absichern** | Seitenvorlagen (Abschnitt 5) und Tests im privaten Repo. Automatischer Vergleich zweier Skripte: jede Option einzeln und alle zusammen auf jeder Vorlage, Normal- und Speedserver; verglichen werden Seite und Abrufe. Ein Prototyp läuft schon. Er muss in einem echten Browser laufen oder doppelte IDs umgehen: jsdom findet auf der Übersicht nur das erste von mehreren Elementen mit derselben ID, Chromium alle. Ladezeit mit vollem und leerem Speicher im Browser und am Handy messen. | 35.16 gegen sich selbst zeigt keinen Unterschied, eine absichtlich eingebaute Änderung wird gefunden; Messwerte stehen in der Inventur |
| **1 Grundgerüst** | Quellordner, Bauskript, GitHub Action, eigene Datei, Hilfsfunktionen statt jQuery, Register und abgesicherter Start; eine einfache Funktion als Durchstich | die eine Funktion läuft im echten Browser und verhält sich wie in 35.16; der Test auf fremde Adressen schlägt bei einer eingebauten Adresse an |
| **2 Kern und Speicherformat** | Seitenerkennung, ein Weg zum Lesen von Optionen. Speicherformat zuerst als Dokument, dann Speicher, Zusammenführen, Export und der Umwandler für Dateien aus 35.16 | Umwandlung mit echten Daten ohne Verlust, zurückgerechnet und verglichen; Größe und Ladezeit gemessen |
| **3 Dienste und Aufzeichnung** | Kolonien lesen, Beobachter, Tick-Dienst, Zahlen, Tooltip; alle Reihen im neuen Format, WebDAV | gleiche Messwerte wie 35.16 auf denselben Seiten, nicht mehr Abrufe |
| **4 Helferskript** | zweites Bauziel, stündlicher Durchlauf, Statistik-Skript übernehmen, alle Spieler, eigenes Profil einmal am Tag, Abgleich mit Nachfassen (Abschnitt 3) | einen Tag lang gleiche Reihen wie das alte openEBA |
| **5 Menü und Stil** | gemeinsamer Rahmen, neue Einstellungen, openEBA-Block, dann Verlauf und Spielhilfe | PC und Handy geprüft, von Chris angesehen |
| **6 Bereiche** | je Bereich die Funktionen aus 35.16 übernehmen, Doppeltes dabei zusammenlegen, feste Werte eintragen, einmal mit Chris durchsehen; zuletzt die Forschungsstufen (Abschnitt 8) | alle 58 Optionen abgehakt; Vergleich mit 35.16 zeigt nur gewollte Unterschiede; Skriptgröße und Startzeit dokumentiert |
| **7 Abschluss** | README, Leitfaden „neue Funktion einbauen“, CHANGELOG, Umstellung | Chris gibt frei und setzt 2.0.0 |

Das Speicherformat steht vor dem Helfer, weil der von Anfang an das neue Format schreiben soll. Sonst müsste seine Aufzeichnung später noch einmal umgebaut werden.

### Stand 28.12.2026

Schritte 0 bis 6 sind umgesetzt, dazu README, Anleitung und CHANGELOG aus Schritt 7. **Offen:** Vergleichstag des Helferskripts auf der Dauer-Instanz, Probelauf in echtem Tampermonkey auf PC und Handy, Durchsicht und Freigabe durch Chris.

| | openEBA 35.17 | Myrmidon |
|---|---|---|
| Größe | 609 kB, dazu jQuery | 552 kB, nichts weiter |
| Übersicht, alle Optionen an, zwei Monate Daten, bis zum fertigen Bild | 145 ms, mit vierfach gebremster CPU 635 ms | 63 ms, gebremst 339 ms |
| Einzelansicht, ebenso | 20 ms, gebremst 107 ms | 29 ms, gebremst 102 ms |
| Startseite, ebenso | 9 ms, gebremst 49 ms | 25 ms, gebremst 89 ms |

Gemessen in Chromium auf einem PC mit nachgestellten Seiten. In der ersten Minute nach einem großen Import dauert jeder Seitenaufruf rund 0,15 s länger, gebremst rund 0,55 s, weil die Daten noch einsortiert werden.

Der Vergleich aller Optionen auf allen Testseiten gegen 35.17 zeigt nur gewollte Unterschiede. Er läuft auch mit der echten Bibliothek `prototype.js`, die das Spiel auf den Formicarien-Seiten lädt. **Ohne diesen Test wäre Myrmidon dort unbrauchbar gewesen** (Array-Funktionen und JSON überschrieben); seitdem weist das Bauskript die betroffenen Aufrufe zurück.

### Speicherformat

Festgelegt wird es in Schritt 2. Vorgaben aus der Inventur und dem Datenkonzept:

- Lager nur bei Änderung speichern (rund 80 statt 803 kB), Kurzzeichen für Futtersorten (rund 1,4 statt 3 MB). Zusammen rund 2,9 statt 5,2 MB.
- Jede Reihe nennt ihr Format und ihren Server selbst. Eine unbekannte, neuere Fassung wird abgelehnt statt falsch gemischt.
- Zeitangabe ist der Beginn des Ticks in UTC, die erste Ablesung gewinnt.
- Zu prüfen: nur die letzten Monate lokal halten und Älteres erst im Verlauf aus dem Ordner laden.

### Daten mitnehmen

Der Weg steht in der README, nicht im Skript (Chris, 27.12.2026: sonst nur Ballast).

1. Altes openEBA auf 35.16 bringen, falls nötig. Name und Adresse sind seit 31.0 gleich, die neue Fassung ersetzt also die alte und behält deren Speicher.
2. Dort *Exportieren* drücken.
3. Die Datei mit dem Umwandler im Repo öffnen (`werkzeuge/umwandler.html`): eine einzelne Seite, die lokal im Browser läuft und nichts verschickt. Heraus kommt eine Myrmidon-Datei.
4. Diese Datei in Myrmidon importieren.

- **Im Skript steckt nur der eigene Export und Import,** den es zur Sicherung ohnehin braucht.
- **Mitgenommen werden Einstellungen, Listen, Notizen und alle Verläufe,** für Normal- und Speedserver getrennt. Beide Filterlisten bekommen die alten Einträge.
- **Auch 31.0 ist abgedeckt.** Es hat selbst keinen Export, aber 35.16 bringt die alten Daten auf den eigenen Stand. Geprüft auf gespeicherten Spielseiten: Alle 12 Kolonien, Futterzeilen und 31 von 31 eingeschalteten Optionen kamen im Export an. Nicht geprüft: Suchergebnisse und der Speedserver.
- **WebDAV:** Zugangsdaten stehen aus gutem Grund nicht im Export und werden neu eingegeben. Myrmidon benutzt einen eigenen Unterordner. Der alte Ordner bleibt als Archiv.
- **35.16 muss dafür abrufbar bleiben.** `OpenEBA.js` bleibt deshalb auf `main` liegen.

### Ausprobieren ohne Risiko

Durch den eigenen Namen ist das neue Skript von selbst getrennt: eigener Speicher, eigener Datenordner. Beim Testen das alte openEBA im selben Browser ausschalten, sonst laufen beide zugleich. Updates holt sich die Testfassung aus `Refactor`, weil Tampermonkey die Installationsadresse benutzt.

### Umstellung am Ende

1. Letzten Stand von `beta` markieren (Git-Tag) und den Datenordner sichern.
2. Chris' Daten umwandeln (Export aus 35.16). Der Helfer zeichnet auf der Dauer-Instanz schon seit Schritt 4 auf; die Umstellung kostet keine Messwerte.
3. `Refactor` nach `beta`, einige Tage im echten Spiel, dann gibt Chris nach `main` frei. Alte und neue Datei liegen dort nebeneinander.
4. PC und Handy: neues Skript installieren, altes ausschalten, nicht löschen.
5. **Rückweg:** neues Skript aus, altes wieder an. Dessen Daten sind unverändert; es fehlt nur die Zeit seit dem Wechsel.
6. Danach entscheidet Chris, ob das alte Skript in einer letzten Version auf Myrmidon hinweist.

### `beta` während des Umbaus

Auf `beta` kommen nur Fehlerbehebungen für das bisherige Skript. Jede wird in `Refactor` übernommen, soweit sie dort noch zutrifft, **nie umgekehrt**.

## 5 Seitenvorlagen

Die Vorlagen liegen außerhalb des Repos und werden nie veröffentlicht. Es sind echte Spielseiten mit Namen anderer Spieler.

**Vorhanden (27.12.2026, reine Spielseite ohne openEBA):** Startseite, Formicarien-Übersicht (voll und mit freiem Platz), Einzelansicht einer Kolonie, Lager, Kleinanzeigen (Ameisen, Sonstiges), Ameisenshop (Zubehör, Ankauf), Ameisen suchen, Futter suchen, Ergebnisse, Forschung, Arbeitsamt, Posteingang (mit und ohne ungelesene), einzelne Nachricht, Statistik (Gesamtpunktzahl, Forschungspunkte, Server), eigenes Profil, Lexikon → Futter. Dazu Lexikon (drei Ameisen-Seiten), Futtertierzucht (Auszug) und eine ältere Übersicht mit echten Hungerwerten.

Jede Option wurde einzeln auf jeder Vorlage eingeschaltet, dazu alle zusammen. Ohne Wirkung bleiben nur:

| Option | Was fehlt |
|---|---|
| „Futtertierzucht einrichten“ nach oben | Zuchtseite, während ein Platz frei ist |
| Ton am Countdown-Ende | nichts; die Option ist defekt (Inventur, Abschnitt 6) |
| WebDAV, Ausdünnen | keine Seite nötig; WebDAV hat eigene Tests, Ausdünnen entfällt |

Nichts davon hält den Umbau auf. Bei Gelegenheit nützlich: Zuchtseite mit freiem Platz, Arbeitsamt ohne laufende Aktion.

## 6 Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Eine Funktion verhält sich still anders | Vergleichstests aus Schritt 0 vor jeder Änderung |
| Reihenfolge der Funktionen ist heute wichtig (z. B. filtern, dann zusammenfassen) | Reihenfolge im Register festlegen, Test mit mehreren Optionen zugleich |
| Beim Neuschreiben wird eine Kleinigkeit vergessen | 35.16 ist Maßstab im Vergleichstest; Liste aller Optionen und des CHANGELOG seit 31.0 zum Abhaken |
| Eigene Hilfsfunktionen verhalten sich anders als jQuery | klein halten, eigene Tests; Vergleich im echten Browser |
| Datenverlust | altes Skript, Exportdatei und alter Datenordner werden nie verändert |
| Altes und neues Skript laufen zugleich | eigene Element-Namen, Hinweis im neuen Skript |
| Umbau gelangt versehentlich nach `beta` | Regel in `CLAUDE.md` dieses Branches; die GitHub Action schreibt nur in den eigenen Branch |
| Stündliche Aufzeichnung bricht ab | Schnittstellen aus der Inventur, Abschnitt 3, haben eigene Tests; der Helfer übernimmt erst nach einem Tag Vergleich |
| Tests, Seitenvorlagen und Replika gibt es nur einmal, ohne Versionsverlauf | privates Repo dafür, eingerichtet am 27.12.2026 |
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
| 9 | Übernimmt der Helfer die Aufzeichnung auf der Dauer-Instanz? | ja, ganz; dazu die Punkte aller angezeigten Spieler |
| 10 | Ton am Countdown-Ende? | reparieren, mit dem Umbau. Zusammen mit „Auto-Reload ausschalten“ aus 31.0 (Abschnitt 2) |
| 11 | Anzeige bei bekannter Forschungsstufe (27.12.2026)? | eigener Wert vorn, Grundwert im Tooltip |
| 12 | Forschungsstufen im Umbau oder danach (27.12.2026)? | der Umbau kommt in einem Schwung, also darin; Ausnahme zu Nr. 6 |

Am 27.12.2026, nachmittags:

| # | Frage | Entscheidung |
|---|---|---|
| 13 | Liest der Helfer das eigene Profil einmal am Tag? | ja, aber nur der Helfer, nicht openEBA |
| 14 | Sieben Reiter? | vorläufig ja, Chris hat sie noch nicht geprüft |
| 15 | Privates Repo für Tests und Vorlagen? | ja, eingerichtet |
| 16 | Neues Speicherformat? | mit dem Umbau, nicht danach. Alte Daten sollen mitgenommen werden können (Abschnitt 4) |
| 17 | Version und Name? | **Myrmidon** 2.0.0, bewusst neu installieren |
| 18 | Auf Grundlage der Originalfassung 31.0? | nicht nötig, es wird neu geschrieben |
| 19 | Fremde Quellen und Bibliotheken? | keine, das Skript soll auch in zehn Jahren noch laufen (Abschnitt 2) |
| 20 | Import alter Daten im Skript? | nein, Abschnitt in der README; das Skript bleibt schlank |
| 21 | Funktion findet ihre Stelle nicht mehr? | nicht abschalten, nur eine Meldung unten rechts |
| 22 | „GUI anpassen“? | darf ein moderneres Aussehen der Spielseiten werden (MENUE, Abschnitt 7) |
| 23 | Umsetzung? | freigegeben. Beliebig viele Helfer (Opus 5.6, Nachdenken bis extra hoch), Marker auf die fertige Planung |
| 24 | Reiter der Einstellungen am Handy? | drei Zeilen, alle sichtbar |
| 25 | Block auf Seiten ohne linkes Menü (Startseite, Profil)? | als Leiste oben |
| 26 | Kolonie umziehen: Welche Nummer bleibt? | immer die größere. Das Spiel vergibt beim Wiederaufstellen eine größere Nummer, und unter ihr kommen die weiteren Daten an |

Weiter gilt Nr. 8: Nichts geht nach `beta`, bevor Chris den fertigen Umbau freigibt. Dasselbe gilt für alles, was auf der Dauer-Instanz installiert wird.

## 8 Forschungsstufen

Neue Funktion, ab Werk aus, für Normal- und Speedserver getrennt. **Zweck:** tatsächliche Haltbarkeit des Futters statt des Grundwerts, echte Forschungskosten, Forschungsbaum in der Spielhilfe mit „fertig“, „möglich“ und „gesperrt“.

**So wird gelesen:** Die Forschungsseite listet nur, was gerade erforscht werden kann, und zwar mit der nächsten Stufe.

1. Gelistet: erforscht ist die angezeigte Stufe minus eins. Vor der Option „erforschte Stufe anzeigen“ lesen, sie ändert die Zahl auf der Seite.
2. Nicht gelistet und Voraussetzungen erfüllt: fertig.
3. Nicht gelistet und eine Voraussetzung fehlt: gesperrt. Die Zähler im eigenen Profil (Futtertiere, Samen, Blätter, Toiletten, Regale, sortierte Ameisen) und die Koloniegrößen entscheiden das.
4. Rest: bleibt „unklar“. Die Punktsumme entscheidet nichts (siehe unten).

**Kein zusätzlicher Abruf.** Wer eine Forschung startet, muss die Forschungsseite öffnen. openEBA liest dort mit und merkt sich Forschung und Endzeit; nach dem Ende gilt die neue Stufe. Das eigene Profil wird ebenso nur beim Öffnen gelesen.

**Laufende Forschung** (Chris, 27.12.2026): Sie bleibt mit der Stufe gelistet, die gerade erforscht wird, dazu Restlaufzeit und die Möglichkeit abzubrechen. Regel 1 gilt also auch hier unverändert. Nach dem Ende zählt openEBA die Stufe hoch. Abgebrochen wird auf derselben Seite, das sieht openEBA dort und verwirft die gemerkte Endzeit. Wurde auf einem anderen Gerät abgebrochen, berichtigt es der nächste Besuch der Forschungsseite.

**Eindeutigkeit** (400 simulierte Spielstände): In rund 95 % bleibt genau ein Stand übrig. Offen bleiben Zweige mit Koloniegrößen als Bedingung, wenn große Kolonien verkauft wurden. Futtertiere, Ameisenwachstum und Forschungsbonus waren immer eindeutig. Unklare Stufen heißen „unklar“, dort gilt der Grundwert.

**Punktsumme:** Der Forschungsbaum ergibt vollständig erforscht 9.346 Punkte. Genau so viele haben in der Statistik 19 Spieler, die Summe im Baum stimmt also. Beim geprüften Konto liegt das Profil trotzdem 92 Punkte unter dem errechneten Stand. Rechnerisch ginge das nur, wenn Stufen fehlten, deren Wirkung im Spiel nachweislich da ist. Vermutung: Früher gab es für einzelne Stufen andere Punkte. Darum zählt nur der **Zuwachs** nach einer Forschung als Bestätigung, nie die Gesamtsumme.

**Vorher zu klären:**

- Ein Abbruch gibt das Geld zurück. Im Geldverlauf ist das eine Einnahme in Höhe der Forschungskosten und kein Verdienst.
- Der erste Schritt bei „Blätter sammeln“ (Werkzeug kaufen) kostet trotz Forschungsbonus den vollen Preis. Gilt das für alle Werkzeugkäufe?
- Ausbruchschutz bleibt beim Grundwert: Der gemessene Verbrauch passt noch nicht zur Stufe.

## 9 Neue Funktionen

Ab Werk aus.

| Funktion | Beschreibung | Stand |
|---|---|---|
| Aufgestellt seit | Zeigt je Kolonie, seit wann sie steht: der erste Tick mit Aufzeichnung. Gibt es noch keine, „dieser Tick“ | umgesetzt (`aufgestellt_seit`) |

So umgesetzt:
- Kolonien, die schon beim Beginn der Aufzeichnung standen, sind in Wirklichkeit älter: „mindestens seit“.
- Ruht die Aufzeichnung auf allen Geräten, bleibt eine unbekannte Kolonie ohne Angabe. Sonst stünde dort dauerhaft „dieser Tick“.
- Nach dem Umziehen auf die größere Nummer zählt der erste Tick des ersten Aufstellens.
