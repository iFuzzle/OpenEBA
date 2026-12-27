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

Der Block nimmt auch auf, was openEBA heute einzeln in die linke Spalte hängt: eigene Links, Inventar und Notizblock (zugeklappt). Fünf Funktionen suchen sich dort bisher jede selbst einen Platz.

Alle drei nutzen denselben Rahmen: Titel, Reiter, Inhalt. Die bisherigen Links funktionieren weiter.

**Reiter der Einstellungen:** nach den Bereichen des Spiels, nicht nach der Technik.

| Reiter | Inhalt | Optionen |
|---|---|---|
| Start | Was zeichnet openEBA auf, wann zuletzt, wie groß; Zustand des Abgleichs; Fehler; Grundausstattung | – |
| Ameisenzimmer | Formicarien, Lager, Futtertierzucht (wie das gleichnamige Spielmenü) | 12 |
| Markt | Ameisenshop, Kleinanzeigen, selbst verkaufen | 10 |
| Aktionen | Suchen, Jobs, Forschung und was am Ende des Countdowns passiert | 7 |
| Spieler | Nachrichten, Profile, Statistik | 6 |
| Daten | aufzeichnen, ansehen, abgleichen, Export/Import, Kolonie umziehen, Löschen | 11 |
| Oberfläche | Aussehen, Formulare nach oben, openEBA-Block, Spielhilfe | 12 |

**Änderungen gegenüber dem ersten Entwurf** (neun Reiter):

- „Lager & Zucht“ gehört im Spiel zum Ameisenzimmer und hatte nur fünf Optionen.
- „Aufzeichnung“ und „Daten & Abgleich“ sind ein Thema. Der zweite Reiter hatte nur noch eine Option.
- Die Countdown-Optionen stehen bei den Aktionen, die Statistik bei den Spielern. Beide lagen unter „Allgemein“, dem Sammelbecken.
- Die vier Optionen „Formular nach oben“ waren auf drei Reiter verteilt und stehen jetzt zusammen.
- Sieben Reiter passen am PC in eine Zeile und am Handy in drei statt vier.
- Hängt eine Option an einem anderen Reiter, führt ihre Marke direkt dorthin.

## 3 Eine Zeile je Option

- **Schalter**, kurzer Titel und eine Zeile Erklärung, die immer sichtbar ist. Die langen Texte bleiben hinter „?“.
- **Marken** zeigen Kosten und Bedingungen: orange = zusätzlicher Abruf an den Spielserver, gelb = Speicherbedarf, grau = braucht eine andere Option.
- **Unteroptionen** stehen eingerückt darunter. Nur echte Abhängigkeiten schalten mit: „mit Balken“, „Futter, Ausbruchschutz, Belegung“ und „Link auf jeder Seite“. Was heute allein läuft, läuft weiter allein.
- **Eingabefelder** erscheinen direkt unter ihrer Option, sobald sie an ist.
- **Suche** über alle Optionen, auch in den langen Texten.
- Änderungen gelten sofort beim nächsten Seitenaufruf, wie heute. Kein Speichern-Knopf.

## 4 Regeln, die gleich bleiben

- Alles ist ab Werk aus. Der Knopf **„Grundausstattung einschalten“** ist eine bewusste Aktion und listet vorher auf, was er einschaltet. Er enthält keine Funktion, die Abrufe je Kolonie auslöst.
- Optionsschlüssel dürfen neu benannt werden. Alte Einstellungen kommen über den Umwandler mit (PLAN, Abschnitt 4).
- Spielhilfe-Regeln gelten weiter: keine Spieltexte in Karten, Tooltips im openEBA-Stil.

## 5 Zusammenlegen

Chris hat am 25.12.2026 allen vier Punkten zugestimmt. Den Block auf jeder Seite sieht er sich vorher noch in der Replika an.

| Vorschlag | Folge |
|---|---|
| Ein openEBA-Block auf jeder Seite, auch wenn sonst alles aus ist | „Spielhilfe überall zugänglich“ wird überflüssig |
| Getrennte Listen für Kleinanzeigen und Nachrichten | der Umwandler trägt die alten Einträge in beide Listen ein |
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

**Ankaufspreise im Menü am Handy:** Die auf 15 % verkleinerte Tabelle ist dort nicht lesbar und verdeckt den Nachbarknopf. Am Handy bleibt der Knopf „Ameisenshop“ unverändert, die Preise stehen zugeklappt im openEBA-Block.

**Handy:** ab 959 px Breite abwärts, wie im Spiel. Beim Öffnen springt die Seite zum openEBA-Rahmen, weil darüber sonst Kopf und Spielmenü den ganzen Bildschirm füllen. Reiter brechen um, Marken rutschen unter den Text, Tooltips öffnen per Antippen.

## 7 Modernes Aussehen der Spielseiten

„GUI anpassen“ macht heute drei Dinge: etwas mehr Abstand im Seitenmenü, kein Zeilenumbruch in den Kleinanzeigen, Meldungen in den Kopf schieben. Daraus wird **„Modernes Aussehen“**, weiterhin eine Option und ab Werk aus.

- **Nur Stil, kein Umbau.** Reines CSS auf den vorhandenen Elementen. Ist die Option aus oder fehlt ein Element, sieht die Seite aus wie im Spiel.
- **Direkte Verbesserungen:** ruhige Tabellen mit klaren Zeilen und Hervorhebung unter der Maus, einheitliche Knöpfe, Felder und Auswahllisten, Karten für Kolonien, Forschung und Jobs, lesbare Abstände, Meldungen als eigener Hinweis statt mitten im Layout.
- **Das Spiel bleibt erkennbar:** Grün, Logo und das jahreszeitliche Kopfbild bleiben.
- **Handy:** Das Spiel hat ab 959 px ein eigenes Layout. Das neue Aussehen ergänzt es und ersetzt es nicht.
- Farben und Bausteine sind dieselben wie in Abschnitt 6.
