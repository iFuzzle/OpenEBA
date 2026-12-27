# Refactoring: Plan

Stand 27.12.2026 (nachmittags), Branch `Refactor` (von `beta` 35.16). **Es ist noch nichts am Skript geändert.** Die Entscheidungen stehen in Abschnitt 7.

> **Nichts aus diesem Branch geht nach `beta`, bis Chris den fertigen Umbau freigibt.** Mindestens ein dauerhaft laufender Browser installiert `beta` von selbst.

**Kurz:** Der Umbau wird ein eigenes, neues Skript in Version 2.0.0. Grundlage ist die Originalfassung 31.0; die Funktionen aus 35.16 kommen Bereich für Bereich dazu. Das Speicherformat ist neu. Das alte Skript bleibt unverändert liegen.

- [INVENTUR.md](INVENTUR.md): Optionen, Daten, Code und Messwerte
- [MENUE.md](MENUE.md) und [menue-entwurf.html](menue-entwurf.html): neues Menü und gemeinsamer Stil

Der ältere [V35_PLAN.md](../V35_PLAN.md) bleibt als Checkliste für die Bereiche bestehen, [V35_DATENKONZEPT.md](../V35_DATENKONZEPT.md) als Vorarbeit zum Speicherformat. [V35_MIGRATION.md](../V35_MIGRATION.md) ist hinfällig. Bei Widersprüchen gilt dieser Plan.

## 1 Ziele

1. **Ein Menü und ein Aussehen** für Einstellungen, Verlauf und Spielhilfe.
2. **Jede Sache nur einmal im Code.** Eine neue Funktion braucht einen Eintrag und eine Startfunktion, sonst nichts.
3. **Kürzer.** Ausgeliefertes Skript von 594 auf etwa 420–450 kB (Schätzung). Rund 120 kB davon sind Kommentare, die nur im Quelltext bleiben.
4. **Schnell bleiben.** Der Start kostet heute wenige Millisekunden. Das darf nicht schlechter werden; der Speicher wird gemessen und bei Bedarf verkleinert.
5. **Neuanfang ohne Altlasten.** Alte Schlüssel, alte Exporte und alte WebDAV-Dateien muss das neue Skript nicht verstehen.

Nicht Ziel: neue Funktionen (Ausnahme: Forschungsstufen, Abschnitt 8), Wechsel weg von jQuery.

## 2 Neues Skript und Aufbau des Codes

### Eigenes Skript statt Update

| | Neu | Alt |
|---|---|---|
| Name in Tampermonkey | neuer Name (Vorschlag „openEBA 2“) | `openEBA` |
| Version | 2.0.0 bei der Freigabe, bis dahin 1.9.x | bleibt bei 35.16 |
| Datei | eigene Datei (Vorschlag `openEBA2.user.js`) | `OpenEBA.js`, unverändert |
| Speicher | eigener, anfangs leer | bleibt unberührt |

- **Der neue Name ist der entscheidende Teil.** Tampermonkey erkennt ein Skript an `@name` und `@namespace`. Mit neuem Namen ist es ein eigenes Skript mit eigenem Speicher und wird bewusst installiert. Bliebe der Name gleich, wäre 2.0.0 ein Rückschritt über den alten Daten.
- **Niemand wird automatisch umgestellt.** Alte Installationen holen Updates von der Adresse der `OpenEBA.js`; die Datei bleibt, wie sie ist.
- **Beide gleichzeitig darf nicht unbemerkt bleiben.** Das neue Skript benutzt eigene Element-Namen und zeigt einen Hinweis, solange es das alte auf der Seite erkennt.

### Grundlage 31.0

Machbar und empfohlen. Gemessen an der Originaldatei (Commit `2cd2192`):

- Alle 46 Funktionen und alle 33 Optionen aus 31.0 gibt es in 35.16 noch, 26 der Funktionen unverändert.
- Ohne Kommentare sind die Funktionen aus 31.0 zusammen 36 kB groß, die heutigen 361 kB. Das Original ist also das kleine, stabile Fundament; rund 90 % sind später dazugekommen.

Deshalb beginnt `src/` mit 31.0, in Dateien zerlegt. Danach wird je Bereich bewusst übernommen, was 35.16 mehr kann. Was niemand übernimmt, fällt weg, statt mitgeschleppt zu werden. Damit dabei nichts vergessen wird, bleibt 35.16 der Maßstab im Vergleichstest, und jede der 58 verbleibenden Optionen wird einzeln abgehakt.

**Notausgang:** Zeigt der erste Bereich, dass dieser Weg mehr kostet als bringt, wird stattdessen 35.16 zerlegt. Kern, Speicherformat und Menü bleiben gleich.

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
- `OpenEBA.js` ist davon nicht betroffen und bleibt die Datei für Fehlerbehebungen am alten Skript.

```text
src/
  kopf.js               Userskript-Kopf
  kern/                 speicher, zeit, server, seite, abruf, beobachter, format, register
  daten/                reihen, format, zusammenfuehren, export, loeschliste
  webdav/               anfrage, index, lauf
  oberflaeche/          stil, bausteine, diagramm, rahmen, einstellungen, verlauf
  bereiche/             ameisenzimmer, lager, zucht, markt, draussen, arbeit, nachrichten, profil, allgemein
  spielhilfe/           ein Reiter je Datei
  spieldaten/           arten, behausung, futter, forschung, zucht (nur Tabellen)
  start.js              letzte Datei: Seite bestimmen, Funktionen starten
  helfer/               nur für das Helferskript: Zeitplan, Rundgang, spielweite Statistik
bauen.js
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
- **Eine Datei je Monat** für spielweite Daten. Eine Ranglistenseite sind rund 1,3 kB je Tick, zwei also bis zu 2 MB im Monat; heute wird die ganze Datei je Tick herunter- und hochgeladen.
- **openEBA lädt diese Reihen nie.** Sie stehen unter eigenem Namen (`ebs_`) und enthalten fremde Spielernamen, also nur im privaten Ordner.
- **Ein ausgefallener Durchlauf muss auffallen.** Der Helfer meldet je Stunde, welche Reihen vollständig sind.
- **Eigene Version.** Sie steigt nur bewusst; sonst zieht sich die Dauer-Instanz jeden Zwischenstand.

**Umstieg:** Der Helfer schreibt von Anfang an das neue Format in einen eigenen WebDAV-Ordner. Das alte openEBA zeichnet daneben weiter auf. Nach einem Tag werden die alten Reihen umgewandelt und mit denen des Helfers verglichen. Stimmen sie überein, übernimmt er, und die Aufzeichnung im alten Skript wird auf dieser Instanz ausgeschaltet. An dem Vergleichstag wird doppelt abgerufen, danach nicht mehr. Zugangsdaten und Adressen stehen nur im Speicher des Skripts, nie im Quelltext.

## 4 Schritte

Jeder Schritt ist einzeln testbar und endet mit grünem Testsatz. Heute: 579 Prüfungen, 0 Fehler.

| Schritt | Inhalt | Fertig, wenn |
|---|---|---|
| **0 Absichern** | Seitenvorlagen (Abschnitt 5) und Tests im privaten Repo. Automatischer Vergleich zweier Skripte: jede Option einzeln und alle zusammen auf jeder Vorlage, Normal- und Speedserver; verglichen werden Seite und Abrufe. Ein Prototyp läuft schon. Er muss in einem echten Browser laufen oder doppelte IDs umgehen: jsdom findet auf der Übersicht nur das erste von mehreren Elementen mit derselben ID, Chromium alle. Ladezeit mit vollem und leerem Speicher im Browser und am Handy messen. | 35.16 gegen sich selbst zeigt keinen Unterschied, eine absichtlich eingebaute Änderung wird gefunden; Messwerte stehen in der Inventur |
| **1 Grundgerüst** | 31.0 in Dateien zerlegen, Bauskript, GitHub Action, neuer Name und eigene Datei | das gebaute Skript verhält sich auf allen Vorlagen wie 31.0 |
| **2 Kern und Speicherformat** | Register, Seitenerkennung, abgesicherter Start, ein Weg zum Lesen von Optionen. Speicherformat zuerst als Dokument, dann Speicher, Zusammenführen, Export und die Umwandlung der alten Daten | Umwandlung mit echten Daten hin und zurück ohne Verlust; Größe und Ladezeit gemessen |
| **3 Dienste und Aufzeichnung** | Kolonien lesen, Beobachter, Tick-Dienst, Zahlen, Tooltip; alle Reihen im neuen Format, WebDAV | gleiche Messwerte wie 35.16 auf denselben Seiten, nicht mehr Abrufe |
| **4 Helferskript** | zweites Bauziel, stündlicher Durchlauf, Statistik-Skript übernehmen, alle Spieler, eigenes Profil einmal am Tag, Abgleich mit Nachfassen (Abschnitt 3) | einen Tag lang gleiche Reihen wie das alte openEBA |
| **5 Menü und Stil** | gemeinsamer Rahmen, neue Einstellungen, openEBA-Block, dann Verlauf und Spielhilfe | PC und Handy geprüft, von Chris angesehen |
| **6 Bereiche** | je Bereich übernehmen, was 35.16 mehr kann als 31.0, Doppeltes dabei zusammenlegen, feste Werte eintragen, einmal mit Chris durchsehen; zuletzt die Forschungsstufen (Abschnitt 8) | alle 58 Optionen abgehakt; Vergleich mit 35.16 zeigt nur gewollte Unterschiede; Skriptgröße und Startzeit dokumentiert |
| **7 Abschluss** | README, Leitfaden „neue Funktion einbauen“, CHANGELOG, Umstellung | Chris gibt frei und setzt 2.0.0 |

Das Speicherformat steht vor dem Helfer, weil der von Anfang an das neue Format schreiben soll. Sonst müsste seine Aufzeichnung später noch einmal umgebaut werden.

### Speicherformat

Festgelegt wird es in Schritt 2. Vorgaben aus der Inventur und dem Datenkonzept:

- Lager nur bei Änderung speichern (rund 80 statt 803 kB), Kurzzeichen für Futtersorten (rund 1,4 statt 3 MB). Zusammen rund 2,9 statt 5,2 MB.
- Jede Reihe nennt ihr Format und ihren Server selbst. Eine unbekannte, neuere Fassung wird abgelehnt statt falsch gemischt.
- Zeitangabe ist der Beginn des Ticks in UTC, die erste Ablesung gewinnt.
- Zu prüfen: nur die letzten Monate lokal halten und Älteres erst im Verlauf aus dem Ordner laden.

### Alte Daten

- **Das neue Skript liest keine alten Daten.** Im Skript gibt es dafür keinen Code.
- **Chris' Verlauf seit Oktober soll nicht verloren gehen** (Vorschlag). Ein eigenes kleines Programm außerhalb des Skripts wandelt den alten Datenordner einmal in das neue Format um. Der alte Ordner bleibt unverändert als Archiv.
- **Alle anderen beginnen mit leerem Verlauf** und stellen ihre Optionen neu ein. Die „Grundausstattung“ verkürzt das.

### Ausprobieren ohne Risiko

Durch den eigenen Namen ist das neue Skript von selbst getrennt: eigener Speicher, eigener Datenordner. Beim Testen das alte openEBA im selben Browser ausschalten, sonst laufen beide zugleich. Updates holt sich die Testfassung aus `Refactor`, weil Tampermonkey die Installationsadresse benutzt.

### Umstellung am Ende

1. Letzten Stand von `beta` markieren (Git-Tag) und den Datenordner sichern.
2. Alte Daten umwandeln. Der Helfer zeichnet auf der Dauer-Instanz schon seit Schritt 4 auf; die Umstellung kostet keine Messwerte.
3. `Refactor` nach `beta`, einige Tage im echten Spiel, dann gibt Chris nach `main` frei. Alte und neue Datei liegen dort nebeneinander.
4. PC und Handy: neues Skript installieren, altes ausschalten, nicht löschen.
5. **Rückweg:** neues Skript aus, altes wieder an. Dessen Daten sind unverändert; es fehlt nur die Zeit seit dem Wechsel.
6. Danach entscheidet Chris, ob das alte Skript in einer letzten Version auf das neue hinweist.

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
| Beim Aufbau auf 31.0 wird eine spätere Verbesserung vergessen | 35.16 ist Maßstab im Vergleichstest; Liste aller Optionen und des CHANGELOG seit 31.0 zum Abhaken |
| Datenverlust | altes Skript und alter Datenordner werden nie verändert; Umwandlung schreibt nur in einen neuen Ordner |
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
| 16 | Neues Speicherformat? | mit dem Umbau, nicht danach |
| 17 | Version und Name? | bewusst neu installieren: 2.0.0 und/oder neuer Name. Verträglichkeit mit alten Fassungen ist nicht mehr nötig |
| 18 | Auf Grundlage der Originalfassung 31.0? | gewünscht, aber kein Muss. Geprüft: machbar (Abschnitt 2) |

**Offen:**

| Frage | Empfehlung |
|---|---|
| Wie heißt das neue Skript? | „openEBA 2“ |
| Chris' alten Verlauf einmalig umwandeln? | ja, außerhalb des Skripts |

**Nächster Schritt nach Freigabe:** Schritt 0, danach Schritt 1.

## 8 Forschungsstufen

Neue Funktion, ab Werk aus, für Normal- und Speedserver getrennt. **Zweck:** tatsächliche Haltbarkeit des Futters statt des Grundwerts, echte Forschungskosten, Forschungsbaum in der Spielhilfe mit „fertig“, „möglich“ und „gesperrt“.

**So wird gelesen:** Die Forschungsseite listet nur, was gerade erforscht werden kann, und zwar mit der nächsten Stufe.

1. Gelistet: erforscht ist die angezeigte Stufe minus eins. Vor der Option „erforschte Stufe anzeigen“ lesen, sie ändert die Zahl auf der Seite.
2. Nicht gelistet und Voraussetzungen erfüllt: fertig.
3. Nicht gelistet und eine Voraussetzung fehlt: gesperrt. Die Zähler im eigenen Profil (Futtertiere, Samen, Blätter, Toiletten, Regale, sortierte Ameisen) und die Koloniegrößen entscheiden das.
4. Rest: bleibt „unklar“. Die Punktsumme entscheidet nichts (siehe unten).

**Kein zusätzlicher Abruf.** Wer eine Forschung startet, muss die Forschungsseite öffnen. openEBA liest dort mit und merkt sich Forschung und Endzeit; nach dem Ende gilt die neue Stufe. Das eigene Profil wird ebenso nur beim Öffnen gelesen.

**Laufende Forschung:** Es ist nicht bekannt, ob sie gelistet bleibt. Eine eigene Vorlage ist dafür nicht nötig. Verschwindet eine bekannte Forschung während einer laufenden Aktion, gilt sie als laufend und nicht als fertig. Wird die Seite zum ersten Mal gelesen, während eine Aktion läuft, sind nicht gelistete Forschungen vorläufig, bis sie einmal ohne Aktion gelesen wurden.

**Eindeutigkeit** (400 simulierte Spielstände): In rund 95 % bleibt genau ein Stand übrig. Offen bleiben Zweige mit Koloniegrößen als Bedingung, wenn große Kolonien verkauft wurden. Futtertiere, Ameisenwachstum und Forschungsbonus waren immer eindeutig. Unklare Stufen heißen „unklar“, dort gilt der Grundwert.

**Punktsumme:** Der Forschungsbaum ergibt vollständig erforscht 9.346 Punkte. Genau so viele haben in der Statistik 19 Spieler, die Summe im Baum stimmt also. Beim geprüften Konto liegt das Profil trotzdem 92 Punkte unter dem errechneten Stand. Rechnerisch ginge das nur, wenn Stufen fehlten, deren Wirkung im Spiel nachweislich da ist. Vermutung: Früher gab es für einzelne Stufen andere Punkte. Darum zählt nur der **Zuwachs** nach einer Forschung als Bestätigung, nie die Gesamtsumme.

**Vorher zu klären:**

- Der erste Schritt bei „Blätter sammeln“ (Werkzeug kaufen) kostet trotz Forschungsbonus den vollen Preis. Gilt das für alle Werkzeugkäufe?
- Ausbruchschutz bleibt beim Grundwert: Der gemessene Verbrauch passt noch nicht zur Stufe.
