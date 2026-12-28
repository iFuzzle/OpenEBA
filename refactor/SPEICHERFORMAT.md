# Myrmidon: Speicherformat

Fassung 1. Gilt für den Speicher im Browser, die Exportdatei und den WebDAV-Ordner. Umgesetzt in `src/daten/`, Schnittstelle in [ARCHITEKTUR.md](ARCHITEKTUR.md) Abschnitt 5.

## 1 Kurzfassung

1. Alles steht in **Blättern**: einfacher Text, Felder durch Tab getrennt, am Anfang erklärt sich das Blatt selbst.
2. **`heute`** enthält alle Reihen von heute und gestern (UTC). Alles Ältere liegt in **Monatsblättern**, die nur einmal am Tag geschrieben werden.
3. Geschrieben wird nur, was sich gegenüber der **Zeile darüber** ändert. Gerechnet und gemischt wird immer mit vollständigen Zeilen.
4. **Mischen** ist unabhängig von Reihenfolge und Wiederholung und ergibt auf jedem Gerät bytegleich denselben Text.
5. Nichts wird an einer Stelle entfernt, bevor es an der nächsten **gelesen** wurde. Darum gehen bei zwei Tabs und bei Abbrüchen keine Messungen verloren.

Gemessen an echten Daten (Normalserver, 57 Tage, zuletzt 11 Kolonien):

| | 35.16 | Myrmidon |
|---|---|---|
| Gesamt | 5.413 kB | 1.259 kB |
| voller Monat | | 724 kB, also rund 9 MB im Jahr (vorher rund 35 MB) |
| geändert je Tick | fast alle Dateien | `heute` mit 28 kB, dazu 10 kB im Eingang |
| Lesen für die Übersicht | | 5 ms, nur `heute` |
| Verlauf einer Kolonie über zwei Monate, mit Futter | | 14 ms |

## 2 Ein Blatt

```text
Ameisenblatt	1	Normalserver	2026-12	kolonie
# Messwerte aus dem Browserspiel eatenbyants.de. Felder sind durch Tab getrennt, alle Zeiten sind UTC.
# …
Tick	60
Reihe	kolonie	je Tick und Kolonie	arbeiterinnen	eier	…	nest (Kürzel)	…
Inhalt	kolonie	8928	01T00	31T23
Kürzel	a	Lasius niger
Kürzel	b	mittleres Nest
[kolonie 101]
01T00	7000	562	1075	395	3597	2.6	8.6		1	b	c	a
01T01	7020
01T02/01T05	7041	570
Ende	3f9a01c7
```

| Zeile | Bedeutung |
|---|---|
| 1 | Kennwort, Fassung, Server (`Normalserver`, `Speedserver`, `beide Server`), Bezugsmonat, Name des Blatts |
| `#` | Erklärung für Menschen, wird beim Lesen übersprungen |
| `Tick` | Ticklänge in Minuten (60 oder 12) |
| `Reihe` | Name, Art, Spalten. Hinter der Spalte steht in Klammern, wie sie zu lesen ist; ohne Angabe ist es eine Zahl |
| `Inhalt` | Zahl der Messungen, erste und letzte Zeit. Nur zur Übersicht, wird beim Schreiben neu berechnet |
| `Kürzel` | Kurzzeichen und Name, alphabetisch vergeben |
| `[reihe id]` | Abschnitt; die ID ist die Kolonie, die Zuchtbox oder der Name eines Zustands |
| `Ende` | Prüfsumme über alles davor: FNV-1a, 32 Bit, über die UTF-16-Zeichen, hexadezimal |

**Zeiten:** `21T19` ist der 21. des Bezugsmonats, 19 Uhr UTC. Minuten und Sekunden stehen nur da, wenn sie nicht null sind (`21T19:12`). Außerhalb des Bezugsmonats steht das volle Datum (`2026-11-30T23`). `01T02/01T05` heißt: an **jedem** Tick von 2 bis 5 Uhr wurde genau dieser Wert gemessen. Eine Messlücke beginnt immer eine neue Zeile.

**Felder:**

| Zeichen | Bedeutung |
|---|---|
| leer oder fehlend | wie in der Zeile darüber; in der ersten Zeile eines Abschnitts unbekannt |
| `?` | unbekannt, nicht lesbar |
| `-` | bekannt und leer, zum Beispiel ein leeres Lager oder kein Futter |
| Zahl | Punkt als Dezimalzeichen |
| Kürzel | Verweis auf die Liste oben |
| Mengen | `a120 b9.2 c-`: Kürzel und Zahl, nur die Änderungen; `c-` heißt weg. Mehrere Werte trennt ein Doppelpunkt (`a3:4703`), ein leerer Teil ist unverändert (`a:4710`) |
| Posten | wie Mengen, das Kürzel meint hier einen Futterposten. Die Liste `Posten <Kürzel> <Sorte> <Nummer im Spiel>` steht am Anfang des Abschnitts, der Wert ist Gramm:Zustand |
| Text | Tab, Zeilenumbruch und `\` als `\t`, `\n`, `\\`; ein Text, der nur aus `-` oder `?` besteht, bekommt `\` davor |

**Von Hand ändern:** erlaubt. Die letzte Zeile wird dann zu `Ende	von Hand`; Myrmidon rechnet die Prüfsumme beim nächsten Schreiben neu.

## 3 Reihen

| Reihe | Blatt | Art | Felder |
|---|---|---|---|
| `kolonie` | `kolonie` | je Tick und Kolonie | arbeiterinnen, eier, larven, puppen, punkte, hungerZucker, hungerProtein, pilz, koeniginnen, nest, formi, art, koerner |
| `detail` | `detail` | je Tick und Kolonie | futter (Posten: name, gramm, zustand, posten), schutz, belegungFormi, belegungNest, schutzArt |
| `konto` | `konto` | je Tick | geld (Cent), punkte, tickdauer (ms), kolonien (Anzahl laut vollständiger Übersicht) |
| `preise` | `preise` | je Tick | Cent je Art |
| `lager.futter`, `.zubehoer`, `.nester`, `.moebel` | `lager` | Stand | Menge je Name; was fehlt, war 0 |
| `lager.ameisen` | `lager` | Stand | Königinnen und Arbeiterinnen je Art |
| `zucht` | `zucht` | Stand je Box | menge, status, platz, lager, sorte, groesse |
| `zucht.wechsel` | `zucht` | Ereignis | box, menge, status, sorte, groesse, aktion |
| `fuetterung` | `fuetterung` | Ereignis | kolonie, sorte, gramm, posten |
| `funde` | `funde` | Ereignis | suche (`ameisen`, `futter`), text |
| `zustand` | `zustand`, `marken` | Eintrag | wert, zeit |
| `option`, `feld`, `geraet` | `einstellungen`, nur in der Exportdatei | Eintrag | wert. `geraet` schreibt nur der Umwandler, und der Import nimmt davon nur `sammlung_text` an |

- **Je Tick:** ein Datensatz je Tick und Nummer.
- **Stand:** wird gleich gespeichert und gemischt wie „je Tick“. Beim Lesen kommen Abschnitte mit `tick` (von) und `bis` heraus statt einzelner Ticks.
- **Ereignis:** Zeitpunkt auf die Sekunde. Gleich ist ein Ereignis, wenn alles gleich ist; bei Fütterungen entscheidet die Postennummer.
- **Eintrag:** Name, Wert, Zeitstempel.
- `platz` und `lager` bei der Zucht braucht nur, wer sie nicht aus anderem ableiten kann: `platz` ist menge durch groesse, abgeschnitten.

**Zustände** (`[zustand <name>]`): `sammlung` (Art → `offen`, `bereit`, `aktiv`, `fertig`), `forschung`, `verkaufspreis` (Ware → `{menge, preis}`, Preis in Cent, Menge `null` bei Ameisen), im Blatt `marken`: `markierung` (Kolonie → `stern`, `ausruf`, `haken`) und `gesucht` (Art → `ja`). Dazu drei, die das Format selbst braucht: `vergessen`, `umgezogen`, `geloescht` (Abschnitt 6). Ein leerer Wert (`-`) heißt entfernt und bleibt als Eintrag stehen. Werte, die kein Text sind, stehen als JSON hinter `=`.

**Ehemalige Kolonien.** Eine Kolonie gilt als ehemalig, wenn sie in einer späteren, nachweislich vollständigen Übersicht fehlt. Vollständig heißt: `konto.kolonien` nennt für diesen Tick eine Anzahl, und so viele Zeilen gibt es dort in `kolonie` auch. Die Aufzeichnung schreibt die Anzahl nur, wenn sie jede Kolonie lesen konnte. War die letzte Übersicht unvollständig, zählt die letzte vollständige davor. Gibt es keine (auch direkt nach dem Umwandeln), gelten alle als aktiv.

## 4 Mischen

`Mischen.blatt(a, b)` liest beide Blätter vollständig, vereinigt die Datensätze und schreibt die kanonische Form.

- Verschiedene Schlüssel bleiben beide erhalten.
- **Gleicher Schlüssel, verschiedene Werte:** entschieden wird je Feldgruppe. Eine Gruppe sind die Felder, die zusammen abgelesen werden; bei `konto` ist jedes Feld eine eigene.
  1. Mehr bekannte Felder gewinnen.
  2. Dann die Ablesung, die näher am Tickbeginn liegt, soweit man es den Werten ansieht: `kolonie` mehr Brut (verschwindet nur beim Einlagern), dann größerer Hunger (sinkt im Tick nur durch Füttern), `detail` kleinere höchste Postennummer (Füttern vergibt neue), `punkte` kleinerer Wert.
  3. Sonst der alphabetisch kleinere Text.
- **Einträge:** der jüngere Zeitstempel gewinnt, bei Gleichstand der alphabetisch größere Wert.
- **Ereignisse** mit derselben Kennung, aber verschiedener Zeit (eine Fütterung, zweimal notiert): die frühere Zeit gilt.

Auf **einem** Gerät gewinnt immer die erste Ablesung: `Reihen.schreibe` füllt nur Lücken. Die Regeln oben greifen, wenn zwei Geräte denselben Tick verschieden abgelesen haben. Wer zuerst da war, steht bewusst nicht im Blatt: Eine Uhrzeit je Zeile würde jede Zusammenfassung gleicher Ticks verhindern.

## 5 `heute`, Monate und das Umlagern

**Schlüssel im Browser**

| Schlüssel | Inhalt |
|---|---|
| `myr:<n\|s>:heute` | alle Reihen ab gestern 0 Uhr UTC, also 24 bis 48 Stunden |
| `myr:<n\|s>:<jjjj-mm>:<blatt>` | Monatsblatt, Monat nach UTC |
| `myr:<n\|s>:zustand`, `:marken` | Zustände |
| `myr:<n\|s>:neu:<kennung>` | Eingang: kleine Blätter, die nur geschrieben, gelesen und gelöscht werden, nie geändert |
| `myr:<n\|s>:kaputt:<blatt>:<zeit>` | beiseite gelegte unlesbare Blätter |
| `myr:geraet:<n\|s>:…` | nur dieses Gerät: ausgelagerte Monate, Stand der Bereinigung |

**Schreiben:** `Reihen.schreibe` legt jede Ablesung als eigenes Blatt in den Eingang. Lesen berücksichtigt Eingang und `heute` zusammen.

**Pflege** (beim ersten Zugriff auf einer Seite, sonst nach Import und Abgleich), immer in dieser Reihenfolge:

1. Eingang lesen, dann `heute`, dann die betroffenen Monatsblätter.
2. Was älter ist als gestern, in die Monatsblätter mischen und diese schreiben.
3. `heute` neu schreiben. Alte Zeilen verschwinden dort erst, wenn sie **beim Lesen in Schritt 1 schon** im Monatsblatt standen, also frühestens beim nächsten Seitenaufruf.
4. Blätter aus dem Eingang löschen, die älter als eine Minute sind und in Schritt 1 schon vollständig in ihrem Ziel standen.

Warum das ohne Sperre zwischen Tabs auskommt: Jeder, der ein Blatt schreibt, hat vorher alles gelesen, was noch auf dem Weg dorthin war. Überschreibt ein Tab das Ergebnis eines anderen, steht das Verlorene noch eine Stufe davor und kommt beim nächsten Aufruf wieder an. Bricht das Schreiben zwischen zwei Schritten ab, ist etwas doppelt vorhanden, nie zu wenig.

**Voraussetzung:** Was ein Tab schreibt, sehen die anderen nach spätestens 30 Sekunden. Darauf ist die Minute ausgelegt, die ein Blatt mindestens im Eingang bleibt. Im Betrieb sind es Millisekunden. Ausnahme wäre ein vom Browser eingefrorener Tab, der nach dem Aufwachen schreibt, bevor er die Änderungen der anderen bekommen hat. Holt die Zurück-Taste eine eingefrorene Seite hervor, arbeitet sie darum nichts mehr ein und gleicht nicht ab (`Manager.veraltet`); was sie aufzeichnet, landet im Eingang.

## 6 Löschen, Vergessen, Umziehen

Wer nur Zeilen entfernt, bekommt sie vom nächsten Gerät zurück. Darum gibt es dafür Einträge im Blatt `zustand`, die überall gelten:

| Zustand | Eintrag → Wert | Wirkung |
|---|---|---|
| `vergessen` | Kolonie → Zeit | alle Zeilen dieser Kolonie bis zu dieser Zeit entfallen; neue Messungen danach zählen wieder |
| `vergessen` | `alles` → Zeit | alle Messungen dieses Servers bis zu dieser Zeit entfallen, auf allen Geräten |
| `umgezogen` | alte ID → neue ID | Zeilen der alten ID gelten als Zeilen der neuen, auch über mehrere Umzüge. Neu ist immer die größere Nummer, unter ihr misst das Spiel weiter. Gibt es einen Tick unter beiden, gilt Abschnitt 4: Es bleibt die Zeile mit mehr Brut, also die von vor dem Einlagern |
| `geloescht` | Reihe, Nummer, Zeit → `ja` | diese eine Zeile entfällt und wird nicht neu erfasst |

Ändert sich einer davon, durch den Nutzer, einen Import oder den Abgleich, werden alle Blätter auf dem Gerät bereinigt. Fremde Blätter werden vor dem Mischen bereinigt. Zurücknehmen heißt: leerer Wert mit neuerem Zeitstempel.

„Nur Normalserver löschen“ entfernt die Messungen von diesem Gerät ohne Eintrag; `zustand` und `marken` bleiben. Mit eingeschaltetem Abgleich kommen die Daten zurück, das ist so gewollt.

## 7 Fassungen

- **Fassung größer als die eigene:** Das Blatt wird weder gelesen noch gemischt noch überschrieben, eine Meldung bittet um das Update. Trifft es `heute` auf dem eigenen Gerät, sammeln sich neue Messungen im Eingang, bis ein neueres Skript sie einarbeitet.
- **Ein Export mit nur einem Blatt neuerer Fassung** wird ganz abgelehnt, bevor etwas geschrieben ist.
- **Neue Reihen und neue Felder brauchen keine neue Fassung.** Ältere Skripte lesen Art und Spalten aus dem Kopf, mischen sie nach den Regeln 1 und 3 (jedes unbekannte Feld für sich) und geben sie unverändert weiter. Dafür gilt:
  - Neue Reihen und Felder stehen alphabetisch hinter denen der Fassung 1.
  - Sie benutzen keine eigene Vorrangregel.
- **Alles andere** (neue Vorrangregel, anderer Aufbau, andere Bedeutung eines Feldes) erhöht die Fassung.

## 8 Kaputte Blätter

Kaputt heißt: falsches Kennwort, keine gültige letzte Zeile, falsche Prüfsumme, falscher Server oder Name, unlesbare Zeile. Aus einem kaputten Blatt wird nichts einzeln gerettet.

- **Lesen:** Das Blatt zählt als leer, `Meldung.fehler` nennt es, alle anderen arbeiten weiter.
- **Schreiben:** Der Text wird zuerst unverändert unter `kaputt:` abgelegt und nachgelesen, erst dann entsteht das Blatt neu. Klappt das Beiseitelegen nicht, wird nicht geschrieben.
- **Im WebDAV-Ordner:** Die Datei wird nicht überschrieben (Abschnitt 10).
- `Reihen.kaputte()` listet beiseite gelegte Blätter, `Reihen.kaputtText(schluessel)` gibt den Text heraus.

## 9 Aufbewahrung

Ab Werk bleibt alles auf dem Gerät. `Reihen.lagereAus(monate, nachweis)` entfernt ältere Monatsblätter nur vom Gerät und nur, wenn alle drei Bedingungen gelten:

1. Der Monat liegt mehr als `monate` zurück.
2. `nachweis(blatt)` liefert die Prüfsumme der Datei im WebDAV-Ordner, und sie ist gleich der des lokalen Blatts.
3. Im Eingang und in `heute` liegt nichts mehr für dieses Blatt.

Das Gerät merkt sich die Namen (`Reihen.ausgelagert()`). Der Verlauf kann sie vom Abgleich nachladen lassen; danach sind sie wieder normale Monatsblätter.

## 10 WebDAV-Ordner

```text
<Ordner>/n/heute.txt
<Ordner>/n/zustand.txt
<Ordner>/n/marken.txt
<Ordner>/n/2026/2026-12-kolonie.txt      je Monat bis zu 8 Dateien
<Ordner>/s/…                             Speedserver
```

`Ablage.datei(server, blatt)` und `Ablage.ausDatei(pfad)` übersetzen zwischen Blatt und Pfad.

**Ein Lauf** beginnt mit `Ablage.liste(server)`. Der Aufruf arbeitet auch ein, was auf dieser Seite gerade erst aufgezeichnet wurde. Dazu kommen die Dateien im Ordner.

1. `zustand` zuerst, damit Vergessenes nicht zurückkommt.
2. Dann die geänderten Monatsblätter, dann `marken`, **zuletzt `heute`**. So liegt eine Zeile im Ordner immer in mindestens einer Datei.
3. Je Datei: `GET`, `Ablage.einmischen(server, blatt, ferntext)`, und nur wenn `ergebnis.text !== ferntext`, ein `PUT` mit `If-Match`. Bei 412 von vorn.
4. Merken: ETag und `ergebnis.pruef`. Hat sich weder der ETag noch `Ablage.pruef(server, blatt)` geändert, gibt es nichts zu tun. Der Vergleich mit der lokalen Prüfsumme ist nötig: Er fängt den Fall ab, dass ein anderer Tab das Gemischte überschrieben hat.

**Was `einmischen` meldet:** `{text, pruef, geaendert}`; `geaendert` heißt, das Gerät hat etwas Neues bekommen, `text` ist leer, wenn es nichts hochzuladen gibt. Bei Fehlern wirft es einen Fehler mit `art`: `"neuer"` (nicht anfassen, Update nötig) oder `"kaputt"` (nicht überschreiben; Datei erst unter `<name>.kaputt-<zeit>.txt` ablegen, dann neu hochladen).

- `heute` wird ohne Zeilen hochgeladen, die älter als gestern sind. Die stehen in den Monatsblättern.
- „Futter mit abgleichen“ aus: `einmischen(…, {ohne: ["detail"]})` und die Datei `detail` auslassen. Was andere Geräte dazu hochgeladen haben, bleibt stehen.
- „Markierungen mit abgleichen“ aus: Datei `marken` auslassen.
- Zugangsdaten gehören unter `myr:geraet:`. Alles unter `myr:feld:abgleich` wird weder exportiert noch importiert.

## 11 Export und Import

Die Exportdatei ist die Aneinanderreihung aller Blätter beider Server und des Blatts `einstellungen`, danach `Sicherung	vollständig	<Anzahl Blätter>`. `heute` und der Eingang sind darin schon zusammengefasst.

Import: Messungen, Ereignisse und Zustände werden gemischt, Optionen und Eingabefelder ersetzt. Zuerst wird die ganze Datei geprüft. Ist ein Blatt kaputt, wird es ausgelassen und genannt, die übrigen werden übernommen. Fehlt die letzte Zeile, ist die Datei abgeschnitten; auch das wird gemeldet. Derselbe Import zweimal ändert nichts.

**Umwandler** (`werkzeuge/umwandler.html`): macht aus einem Export von openEBA 35.16 eine solche Datei, ohne Netz. Er benutzt dieselben Module `10_katalog`, `20_blatt` und `30_mischen`, die beim Bauen zwischen die Marken der Seite eingesetzt werden. Nicht übernommen wird, was sich ableiten lässt oder nichts aussagt:

- Futterstücke gleicher Frische stehen nach Nummer, Sorte und Gewicht, nicht in der alten Reihenfolge.
- Die Nummer der Futtersorte bei Fütterungen (eindeutig durch den Namen), der Zeitpunkt, zu dem ein Suchergebnis erfasst wurde, und der Ortszeittext je Zeile.
- Zwei verschiedene Werte im selben Tick (Geld, Punkte, Ticklänge, Belegung): Es bleibt der, der zu den Nachbarn passt. Die Seite nennt die Anzahl.

## 12 Abweichungen vom ersten Entwurf

| Abweichung | Grund |
|---|---|
| Eingang `neu:` vor `heute` | Zwei Tabs, die dasselbe Blatt lesen und schreiben, würden sich sonst gegenseitig Messungen löschen |
| „Stand“ speichert jeden gemessenen Tick, nur zusammengefasst | Lücken bleiben sichtbar, und Mischen braucht keine Sonderregel |
| Ein Blatt `lager` für fünf Reihen, eigenes Blatt `marken` | weniger Dateien im Ordner; Markierungen lassen sich vom Abgleich ausnehmen |
| Reihe `zucht.wechsel`, Felder `art`, `pilz`, `kolonien` | mehrere Ablesungen im selben Tick, Artname im Verlauf, Pilzzüchter, ehemalige Kolonien |

## 13 Spielweite Daten des Helferskripts

```text
<Ordner>/helfer/n/2026/2026-12-25.txt    eine Datei je Tag (UTC)
<Ordner>/helfer/s/…                      Speedserver
```

Myrmidon auf PC und Handy fragt `helfer/` nie an: Sein Abgleich folgt im Ordner nur `n/` und `s/`. Die Dateien enthalten Namen anderer Spieler und gehören nur in einen privaten Ordner.

Jede Datei ist ein Blatt nach Abschnitt 2 mit dem Namen `spielweit-<TT>` und zwei Reihen, die nicht im Katalog stehen:

```text
Ameisenblatt	1	Normalserver	2026-12	spielweit-25
Tick	60
Reihe	profil	je Tick	forschungspunkte	erarbeitet	anzeigenVerkauft	anzeigenGekauft	shopVerkauft	shopGekauft
Reihe	rangliste	je Tick	punkte (Mengen)
Kürzel	a	20001 Spieler 1
Kürzel	b	20002 Spieler 2
[profil]
25T12	1200	500	600	700	800	900
[rangliste]
25T12	a90000000 b45000000
25T13	b45000499
Ende	c8ffbe95
```

| Reihe | Inhalt |
|---|---|
| `rangliste` | Punkte aller Spieler der Rangliste „gesamt“. Das Kürzel steht für Nummer und Name im Spiel, beides also einmal je Datei. Nur Änderungen zur Zeile darüber; `c-` heißt nicht mehr in der Liste. Ein Tick steht nur da, wenn alle Seiten lückenlos gelesen wurden |
| `profil` | eigenes Profil, eine Zeile je Tag, Geld in Cent. Leer in der ersten Zeile heißt nicht lesbar |

- **Lokal** liegt ein Tag unter `myr:geraet:helfer_tag:<s>:<tag>`, bis der Ordner genau diesen Stand bestätigt hat, der laufende Tag immer. `myr:geraet:helfer_merk:<s>` merkt je Tag die bestätigte Prüfsumme.
- **Hochladen:** `GET`, mit `Mischen.blatt` mischen, lokal ablegen, `PUT` mit `If-Match` oder `If-None-Match: *`. Bei 412 von vorn, höchstens viermal.
- **Unlesbares** wird nach zweimaligem Lesen in `<tag>.kaputt-<zeit>.txt` umbenannt. Eine neuere Fassung und HTML-Seiten bleiben unberührt.
- **Größe:** rund 35 kB je Tag bei 200 Spielern, wenn sich je Tick zwei Drittel ändern.
