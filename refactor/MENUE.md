# Neues openEBA-Menü

Vorschlag. Zum Durchklicken: [menue-entwurf.html](menue-entwurf.html) (Datei herunterladen und im Browser öffnen). Vorlage ist die openEBA-Spielhilfe im Spiel: dunkelgrüner Rahmen, Reiter oben, Karten und Marken.

## 1 Was heute stört

- 59 Optionen stehen in einer Liste ohne Gruppen. Die Reihenfolge ist historisch gewachsen.
- Die Einstellungen sind nur auf der Statistik-Seite zu finden und haben keinen eigenen Link.
- Was eine Option bewirkt, steht oft nur im Tooltip. Am Handy klappt der schlecht auf.
- Abhängigkeiten zeigen sich erst, wenn etwas nicht funktioniert.
- Eingabefelder stehen weit weg von der Option, zu der sie gehören.
- Einstellungen, Verlauf und Spielhilfe sehen aus wie drei verschiedene Programme.

## 2 Aufbau

**Ein Block „openEBA“ im linken Spielmenü**, auf jeder Seite an derselben Stelle (unten, nach den Bookmarks):

| Eintrag | Adresse |
|---|---|
| Einstellungen | `stats.php#eba-einstellungen[:<reiter>]` (neu) |
| Verlauf | `stats.php#eba-verlauf[-<id>]` (wie bisher) |
| Spielhilfe | `lexikon.php#eba-spielhilfe[:<reiter>]` (wie bisher), nur bei eingeschalteter Spielhilfe |

Alle drei nutzen denselben Rahmen: Titel, Reiter, Inhalt. Die bisherigen Links funktionieren weiter.

**Reiter der Einstellungen:** nach den Bereichen des Spiels, nicht nach der Technik.

| Reiter | Inhalt | Optionen |
|---|---|---|
| Start | Was zeichnet openEBA auf, wann zuletzt, wie groß; Zustand des Abgleichs; Fehler; Grundausstattung | – |
| Ameisenzimmer | Übersicht, Einzelansicht, Tastatur | 10 |
| Lager & Zucht | Lager, Inventar, Zucht-Rechner | 5 |
| Markt | Ameisenshop, Kleinanzeigen | 11 |
| Draußen & Arbeit | Suchen, Jobs, Forschung | 5 |
| Nachrichten & Profil | Nachrichten, Spielerprofile | 5 |
| Aufzeichnung | alles, was je Tick gespeichert wird | 10 |
| Allgemein | Layout, Countdown, Notizen, Spielhilfe | 11 |
| Daten & Abgleich | WebDAV, Export/Import, Kolonie umziehen, Löschen | 1 |

## 3 Eine Zeile je Option

- **Schalter**, kurzer Titel und eine Zeile Erklärung, die immer sichtbar ist. Die langen Texte bleiben hinter „?“.
- **Marken** zeigen Kosten und Bedingungen: orange = zusätzlicher Abruf an den Spielserver, gelb = Speicherbedarf, grau = braucht eine andere Option.
- **Unteroptionen** stehen eingerückt darunter. Nur echte Abhängigkeiten schalten mit: „mit Balken“, „Futter, Ausbruchschutz, Belegung“ und „Link auf jeder Seite“. Was heute allein läuft, läuft weiter allein.
- **Eingabefelder** erscheinen direkt unter ihrer Option, sobald sie an ist.
- **Suche** über alle Optionen, auch in den langen Texten.
- Änderungen gelten sofort beim nächsten Seitenaufruf, wie heute. Kein Speichern-Knopf.

## 4 Regeln, die gleich bleiben

- Alles ist ab Werk aus. Der Knopf **„Grundausstattung einschalten“** ist eine bewusste Aktion und listet vorher auf, was er einschaltet. Er enthält keine Funktion, die Abrufe je Kolonie auslöst.
- Kein Optionsschlüssel wird umbenannt. Gespeicherte Einstellungen gelten weiter.
- Spielhilfe-Regeln gelten weiter: keine Spieltexte in Karten, Tooltips im openEBA-Stil.

## 5 Zusammenlegen

Chris hat am 25.12.2026 allen vier Punkten zugestimmt. Den Block auf jeder Seite sieht er sich vorher noch in der Replika an.

| Vorschlag | Folge |
|---|---|
| Ein openEBA-Block auf jeder Seite, auch wenn sonst alles aus ist | „Spielhilfe überall zugänglich“ wird überflüssig |
| Getrennte Listen für Kleinanzeigen und Nachrichten | vorhandene Einträge wandern in beide Listen |
| „Historien ausdünnen“ streichen | löscht Messpunkte, sperrt WebDAV; ein sparsameres Format löst das besser |
| Bildersuche streichen | rund 12 kB weniger, Suche ist abgeschlossen |

## 6 Gemeinsamer Stil

Die Farben der Spielhilfe werden zu benannten Variablen und gelten für alle drei Seiten:

| Name | Wert | Verwendung |
|---|---|---|
| `--e-grund`, `--e-tief` | `#0e2415`, `#0b1c11` | Rahmen, Eingabefelder |
| `--e-flaeche`, `--e-flaeche2` | `#14391f`, `#103018` | Karten, abwechselnde Zeilen |
| `--e-linie`, `--e-akzent` | `#2a6a3a`, `#3cac56` | Ränder, aktiver Reiter |
| `--e-text`, `--e-leise`, `--e-link` | `#e6f5ea`, `#9cc9a8`, `#8fe3a4` | Text, Nebentext, Links |
| `--e-gut`, `--e-warn`, `--e-schlecht`, `--e-merk` | `#8fe3a4`, `#e8963c`, `#ff8a7a`, `#ffd75e` | Zustände, überall gleich |

**Bausteine**, die alle Seiten verwenden: Rahmen mit Reitern, Optionszeile, Karte, sortierbare Tabelle, Marke, Tooltip, Knopf, Feld, Hinweis, Aufklappbereich, Liniendiagramm.

**Einfügungen in Spielseiten** (Punktezuwachs, Ausbruchschutz, Markierungen) behalten Schrift und Hintergrund des Spiels und übernehmen nur die vier Zustandsfarben.

**Handy:** ab 959 px Breite abwärts, wie im Spiel. Reiter brechen um, Marken rutschen unter den Text, Tooltips öffnen per Antippen.
