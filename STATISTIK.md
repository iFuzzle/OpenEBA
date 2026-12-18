# openEBA-Statistik

Zweites, eigenständiges Userskript (`OpenEBA-Statistik.user.js`, Stand 0.1). Es sammelt **spielweite** Statistikdaten, nicht die eigenen Kolonien. Gedacht für einen dauerhaft laufenden Remote-Chromium (eba.ifuzzle.de, Tampermonkey), in dem das eba-browser-Helferskript stündlich um hh:05 Seiten öffnet. `OpenEBA.js` wird nicht verändert.

Installation: Datei als Userskript installieren (Install-URL endet auf `.user.js`). `@match` ist nur `https://www.eatenbyants.de/*` (Normalserver). Der Code kennt auch `speed.` (Dateien `…_speed`, Tick 12 min); dafür müsste ein `@match` ergänzt werden.

## Grundsätze

- **Rein passiv.** Das Skript wertet jede Seite aus, die geöffnet ist (Rundgang oder von Hand). Es sendet keine Abrufe an den Spielserver und braucht kein `@connect` dorthin.
- **Eigener Speicher.** GM-Schlüssel und WebDAV-Dateien beginnen mit `ebs_`. openEBA (`eba_`) ignoriert sie (siehe unten).
- **Gleiche Zeitbasis wie openEBA.** Tick-Beginn in Minuten seit Epoch, Serveruhr aus dem Inline-Skript der Seite (`currenttime`), Normal 60 min, Speed 12 min. Eine Lesung in den ersten 33 s nach dem Tick zählt für den Tick davor (openEBA nutzt Tickdauer + 3 s; die Tickdauer kann dieses Skript nicht lesen, weil der GM-Speicher je Skript getrennt ist).
- Keine Cookies, Sitzungskennungen oder Zugangsdaten in Daten, Status oder Fehlertexten. Das WebDAV-Passwort liegt nur im GM-Speicher (`ebs_dav_pass`).

## Seiten und Module

| Seitenkennung | URL | Zustand |
|---|---|---|
| `top100` | `/stats.php?s=userstats` | fertig |
| `shopprice` | `/shop.php?cat=99` | fertig (Parser aus openEBA 35.4, Test gegen openEBA) |
| `kleinanzeigen` | offen | Platzhalter-Modul `EBS_MODULES[2]`, Schnittstelle und TODO im Code; erfasst nichts |

Schnittstelle eines Moduls: `id`, `page`, `label`, `implemented`, `matchPage(location)`, `parse(document)`, `record(daten, tick)`, `keys()`. Weitere Seiten werden als Modul in `EBS_MODULES` ergänzt.

## Schnittstelle zum Rundgang (eba-browser)

Nach dem Auswerten **und Speichern im GM-Speicher** setzt das Skript am `<html>`-Element:

- `data-ebs-done="<seitenkennung>"`: Seite ausgewertet. Auch gesetzt, wenn der Tick schon erfasst war (Dedupe), denn dann ist nichts mehr zu tun.
- `data-ebs-error="<seitenkennung>"`: Parserfehler (keine lesbare Tabelle, Rangfolge lückenhaft, doppelte IDs, weniger als 10 Zeilen).

Der WebDAV-Abgleich läuft danach asynchron weiter; der Rundgang muss darauf nicht warten. Bei Seiten ohne Modul (Startseite, `kleinanzeigen` bis zur Umsetzung) wird nichts gesetzt, der Rundgang braucht dort sein Zeitlimit oder eine feste Wartezeit. Die Attribute werden nicht zurückgesetzt; ein Seitenwechsel lädt das Dokument neu.

Status-Sidecar (optional): Mit gesetztem Token (`ebs_status_token` im GM-Speicher, über den Dialog; nie im Skript) meldet das Skript je erfolgreich ausgewerteter Seite `POST http://status:8080/m` mit `{"key":"ebs_top100_last_tick","value":<Tick in Minuten>}` bzw. `ebs_shopprice_last_tick` (Bearer-Token, Format wie `eba-browser-report.snippet.js`; Schlüssel `^[a-z0-9_.-]{1,40}$`). Ohne Token wird nichts gesendet. `@connect status` ist im Kopf eingetragen.

## Datenformate

Alle Dateien: UTF-8, Zeilen mit LF, Felder mit Tabulator, Kopfzeile `ebs1<TAB>name<TAB>einheit<TAB>ticklänge`. Zeilen nach Tick aufsteigend, höchstens eine je Tick. GM-Schlüssel = Dateiname ohne `.tsv`, `<srv>` = `normal` oder `speed`.

**`ebs_top100_<srv>.tsv`**: eine Zeile je Tick, Rangfolge 1..n:

```
ebs1	top100	id:punkte	60
29958660	10919:285178051,3482:235663739,…
```

Begründung: das HTML liefert je Zeile Rang, Profil-ID (`profil.php?id=…`), Name, Punkte. Der Rang ergibt sich aus der Position (geprüft: lückenlos ab 1), der Name steht in der Spielerdatei und nicht in jeder Zeile. Punkte sind im Fixture reine Ziffern; Tausenderpunkte würde der Parser entfernen.

**`ebs_spieler_<srv>.tsv`**: `id<TAB>name<TAB>ersterTick<TAB>letzterTick`. `letzterTick` leer = aktueller Name. Bei Namenswechsel wird die alte Zeile mit dem Tick der ersten Beobachtung des neuen Namens geschlossen (der alte Name galt also bis höchstens zu diesem Tick) und eine neue offene Zeile angelegt. Kehrt ein alter Name zurück, wird seine Zeile wieder geöffnet. Solange alle Namen gleich sind, ändert sich die Datei nicht.

**`ebs_shoppreise_<srv>.tsv`**: wie openEBAs `eba_hist_shopprice`, nur andere Kopfzeile: `<tick>TAB Art=Cent TAB Art=Cent …`, Arten alphabetisch. Die öffentliche Preisseite liest weiter openEBAs Datei.

## Speicherbedarf

Gemessen am (auf 80 Zeilen gekürzten) Fixture: 1064 Byte je Tick-Zeile, 13,3 Byte je Spieler. Hochgerechnet auf 100 Spieler **ca. 1,33 KB je Tick** (Ziel 1–1,5 KB erreicht), bei 720 Ticks **ca. 0,96 MB je Monat** (Normalserver). Dazu die Spielerliste (ca. 2,5 KB, wächst nur mit neuen Spielern/Namen). Speedserver: 5-fache Tickzahl, ca. 4,8 MB je Monat. Base36 für IDs/Punkte brächte etwa 26 % weniger, kostet aber Lesbarkeit; nicht umgesetzt.

Der WebDAV-Abgleich lädt die ganze Datei je Tick herunter und hoch; nach einem Monat also je ca. 1 MB. Siehe offene Punkte.

## WebDAV-Abgleich

- Einstellungen: Tampermonkey-Menü „openEBA-Statistik: Einstellungen und Status“ (Ordner-URL, Benutzer, App-Passwort). Gleicher Nextcloud-Ordner wie openEBA.
- Ein Gerät. Je Datei: GET, Vereinigung mit dem lokalen Stand, nur bei Unterschied PUT. Neue Datei: `If-None-Match: *`, sonst `If-Match` mit ETag (OC-ETag bevorzugt, wie openEBA). Bei 412 erneut GET, Vereinigung, PUT, höchstens 3 Runden. Zeilenweise nach Tick: bei gleichem Tick gewinnt die längere, dann die größere Zeile; in der Spielerdatei gilt für `letzterTick` der lokale Stand.
- Höchstens ein erfolgreicher PUT je Datei und Tick. Unveränderte Dateien (Prüfsumme) werden übersprungen. Bei 401/403 wird der Lauf abgebrochen, bei HTML statt Daten nicht geschrieben.
- Abgleich nach jedem Seitenaufruf (nach dem Auswerten) und über „Jetzt abgleichen“ im Dialog.

## Oberfläche

Nur der Dialog im Tampermonkey-Menü: WebDAV-Daten, Status-Token, Zugangsdaten löschen, Statusüberblick (letzter Tick je Reihe, Spielerzahl, letzter Abgleich, letzte Fehler). Keine Eingriffe ins Spiel-Layout.

## openEBA ignoriert `ebs_*`

Geprüft im Code und per Test (`st_openeba_ignore`): `davKeyValid` verlangt `isHistoryKey` (Präfixe `eba_hist_`, `eba_statistic_`, `eba_food_`, `eba_rowdel_`) oder Sammlungsschlüssel; `ebs_*` erfüllt nichts davon. PROPFIND-Inventar (`davList`), Index-Datei (`eba_index_<srv>.tsv`, Einträge laufen durch `davKeyValid`) und Import (`isHistoryKey`) verwerfen damit alle `ebs_*`-Namen. openEBA liest, schreibt und löscht diese Dateien nie.

Hinweis zu openEBA 35.5: Das Statistik-Skript liest keine `eba_food_*`-Daten. Wer sie extern auswertet: Feld 2 kann dort seit 35.5 hinter dem Zustand ` #<Posten-ID>` enthalten (z. B. `Honig 1,00g 90% #118127704`).

## Tests

`/home/chris/eba-work/tests/statistik/run_all.sh` (außerhalb des Repos, Fixture ist anonymisiert und nicht im Repo). Parser gegen Fixture, Tick-Dedupe und Tickrand, Namenswechsel, Fertig-Signal, kein eigener Abruf, Merge bei 412, ein PUT je Tick, Shoppreis-Parser gegen openEBA, `ebs_*`-Ignorieren.

## Offene Punkte

- **Fixture ist ein Auszug:** 80 Zeilen, Quelltext abgeschnitten. Ob die Seite 100 Zeilen auf einmal liefert oder blättert, ist unbekannt.
- **Quelltexte fehlen:** Kleinanzeigen (alle Angebote), Polygynie, Forschung, Nachrichten.
- **Profile:** Umfang offen (welche Daten, wie oft, welche Spieler). Nichts umgesetzt.
- **Speedserver:** `@match` fehlt; Top 100 alle 12 min wären viermal so viele Dateizugriffe.
- **Dateigröße:** Ganze Datei je Tick hoch/runter; nach Monaten ggf. Aufteilung nach Monat (`…_<jjjjmm>.tsv`).
- Seiten ohne Modul setzen kein Fertig-Signal; Rundgang-Seitenkennung für Kleinanzeigen steht schon fest (`kleinanzeigen`).
- Eigene Tickdauer unbekannt (feste 33 s Toleranz).
- `@downloadURL`/`@updateURL` nicht gesetzt (Zielbranch offen).
