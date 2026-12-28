# Myrmidon: Aufbau und Absprachen

Verbindlich für alle, die an `src/` arbeiten. Ziele und Entscheidungen stehen in [PLAN.md](PLAN.md), das Menü in [MENUE.md](MENUE.md) und [menue-entwurf.html](menue-entwurf.html). Vorbild für das Verhalten ist `OpenEBA.js` 35.16.

Wer eine Schnittstelle hier ändern muss, ändert sie in diesem Dokument mit und nennt es im Bericht.

## 1 Grundregeln

1. **Nichts von außen.** Kein `@require`, keine Bibliothek, keine fremden Adressen. Bilder nur vom Spiel (`/img/…`).
2. **Alles ist ab Werk aus.** Ausnahmen: der Myrmidon-Block im Menü und Fehlermeldungen.
3. **Lesen, zeigen und speichern sind getrennt.** `leser/` liest Seiten und kennt keinen Speicher. `daten/` speichert und kennt keine Seiten. `bereiche/` verbindet beides und zeigt an.
4. **Fehlt etwas auf der Seite:** diesen Wert auslassen, `Meldung.fehler(…)`, weitermachen. Nie raten, nie einen Ersatzwert speichern, nie eine Funktion abschalten. Eine Seite ohne Kolonien, ohne Lager oder ohne laufende Aktion ist kein Fehler.
5. **Keine zusätzlichen Abrufe** gegenüber 35.16.
6. **Text aus dem Spiel ist fremd.** Spielernamen, Nachrichten und Angebote kommen nur über `textContent` oder `Dom.esc` auf die Seite.
7. **Zwei Mal starten schadet nicht.** Das Spiel baut Teile der Seite nach Aktionen neu auf; jede Anzeige muss erneut laufen können, ohne sich zu verdoppeln.
8. **Das Skript teilt sich die Umgebung mit der Seite,** und die Formicarien-Seiten laden `prototype.js` 1.6. Diese Bibliothek überschreibt Grundfunktionen (`Array.from`, `[].reduce`, `[].entries`, `Element.remove` ohne Elternteil, JSON von Listen). Das Bauskript weist sie zurück, `src/kern/00_json.js` erklärt den Rest. Tests laufen darum auch mit der echten Bibliothek.
9. Unbekanntes heißt „unbekannt“. Keine Spieltexte in der Spielhilfe, keine Namen anderer Spieler, keine Kolonie-Nummern und keine Zugangsdaten im Repo.

## 2 Form

- Modernes JavaScript (ES2020), ohne Klassenhierarchien. Bezeichner deutsch, ohne Umlaute.
- `bauen.js` packt alle Dateien in fester Reihenfolge in **eine** Funktion mit `"use strict"`. Es gibt keine globalen Namen.
- Jede Moduldatei legt genau **eine** Konstante an: `const Zeit = (() => { …; return { jetzt, tick }; })();`
- Dateien in `bereiche/` legen keine Konstante an, sondern melden nur an: `(() => { Register.funktion({…}); })();`
- Zugriff nur auf Module, die weiter vorn stehen: `kern` → `spieldaten` → `leser` → `daten` → `webdav` → `oberflaeche` → `bereiche` → `spielhilfe` → `start.js`.
- Das Bauskript entfernt reine Kommentarzeilen (`//` am Zeilenanfang) und Leerzeilen. In mehrzeiligen Template-Texten darf deshalb keine Zeile mit `//` beginnen; das Bauskript prüft das.
- Kommentare sagen, warum etwas so ist. Besonderheiten des Spiels gehören unbedingt dazu; viele stehen als Kommentar in `OpenEBA.js`.

**Bauen:** `node bauen.js` schreibt `Myrmidon.user.js`. `node bauen.js --aus <datei>` schreibt woandershin, so stört niemand andere. `--test` legt zusätzlich alle Module auf `globalThis.__myr`, nur für Tests. `--pruefen` vergleicht Quelltext und gebaute Datei.

**Kopf:** `@name Myrmidon`, `@namespace Myrmidon`, `@match` für `eatenbyants.de` und Unteradressen (http und https), `@exclude` für das Forum, `@grant` nur `GM_getValue`, `GM_setValue`, `GM_listValues`, `GM_deleteValue`, `GM_xmlhttpRequest`, dazu `@connect *` für den eigenen WebDAV-Ordner. Version bis zur Freigabe 1.9.x.

**Eigene Namen auf der Seite:** Klassen, IDs und `data-`Attribute beginnen mit `myr-`, CSS-Variablen mit `--m-`. Nichts davon darf mit `eba` beginnen, sonst verwechseln altes und neues Skript ihre Elemente.

## 3 Kern (`src/kern/`)

Dateien mit Nummer in Ladereihenfolge. `ms` heißt immer: Serverzeit in Millisekunden seit 1970 UTC.

| Modul | Schnittstelle |
|---|---|
| `Manager` | einzige Stelle mit `GM_*`: `lies(k, std)`, `setze(k, v)`, `loesche(k)`, `alle()` → Schlüssel, `version`, `menue(titel, fn)` (Menü des Skript-Managers, nur im Helferskript wirksam). `anfrage({methode, url, kopf, koerper, zeit, zeichen, fremd, umleitung})` → Promise `{status, text, kopf(name)}`. Jede Antwort zählt, auch 404 und 412; abgelehnt wird nur ohne Antwort, mit `err.art` = `"netz"` oder `"zeit"`. `zeichen`: Zeichensatz der Antwort (sonst utf-8). `fremd: true` ohne Cookies und Zwischenspeicher, für WebDAV. `umleitung: "manual"` folgt keiner Weiterleitung |
| `Dom` | `eins(sel, w)`, `alle(sel, w)` → Array, `mitText(sel, text, w)` → Array der Elemente, deren Text `text` enthält (Zeichenkette oder RegExp), `bau(tag, attr, ...kinder)`, `esc(s)`, `text(el)` (Leerraum geglättet, `""` ohne Element), `dokument(html)` → Document ohne Skripte und ohne Bilder zu laden, `stil(id, css)`, `auf(el, typ, sel, fn(ereignis, treffer))`, `eigen(el)` |
| `Format` | `ganz(n)` 1.234 (abgeschnitten), `dez(n, stellen)` gerundet, `prozent(x, stellen)` abgeschnitten statt gerundet wie im Spiel, ohne Nullen am Ende und **ohne** Prozentzeichen, `euro(cent)` „5,85 €“, `summe(liste, wert)`. Unbekanntes wird „–“. `leseZahl("1.552,38")` → Zahl oder `null` (Einheit am Ende erlaubt: `%`, `g`, `€`, `s`), `leseEuro` → Cent oder `null` |
| `Seite` | `server` (`"n"` Normal, `"s"` Speed, `null` auf fremden Adressen), `art` (Liste unten), `cat` (Zahl oder `null`), `id` (Text oder `null`; bei Kolonien auch nach dem Füttern, wenn die Adresse sie nicht nennt), `ist(...arten)`, `angemeldet`, `eigene` → offene Myrmidon-Seite `{name, teile}` oder `null`. Für geholte Seiten: `bestimme(doc, adresse)` → `{art, cat, id}`, `istAngemeldet(doc)` |
| `Zeit` | `jetzt()` in ms, `sicher()` (falsch: nur PC-Uhr, dann nichts aufzeichnen), `geladen` Stand der offenen Seite in ms, `ausSeite(doc)` Stand einer geholten Seite. `tick(ms)` → `{nr, minuten, beginn, fertig, fertigAb}` (`nr` = Beginn des Ticks in Minuten seit 1970 UTC, `fertig` = Spiel hat den Tick berechnet; ohne Angabe der aktuelle). `setzeTickdauer(ms)` aus der Serverstatistik. `berlin(ms)` → `{j, m, t, h, min, s, wt}`, `vonBerlin({j, m, t, h, min, s})`, `tag(ms)` laufende Tagesnummer in Berlin, `text(ms)` „25.12.2026 14:05“, `kurz(ms)` „heute 14:05“, `leseDauer("8:00:00")` → ms oder `null`, `dauer(ms)` → „8:00:00“ |
| `Option` | `an(schluessel)`, `setze(schluessel, wahr)`, `feld(schluessel)` → Text, `setzeFeld(schluessel, text)`, `zeilen(schluessel)` → Array ohne Leerzeilen |
| `Meldung` | `fehler(wo, err)`, `hinweis(text, {taeglich})`, `aufgabe(id, titel, anzahl)` → `{start(), schritt(ok), ende(ok)}`, `liste()` → Fehler dieser Sitzung `[{wo, anzahl, zeit}]` |
| `Beobachter` | `bei(fn)`: ruft nach Änderungen der Seite gesammelt auf, Rückgabe meldet wieder ab; `still(fn)`: eigene Änderung, die niemanden aufrufen soll |
| `Abruf` | `seite(pfad)` → Promise Document, nacheinander mit 300 ms Pause, abgelehnt bei Netzfehler, anderem Status und Anmeldeseite; `jeTick({…})`, `erledigt(id)`, `hakeAb(id)` (unten) |
| `Register` | `funktion({…})` (Abschnitt 6), `alle()` → die angemeldeten Objekte unverändert, `starte()` |

`Seite.art`: `start`, `uebersicht`, `kolonie`, `lager`, `zucht`, `ameisenzimmer` (sonstige), `shop`, `ankauf`, `anzeigen-ameisen`, `anzeigen-sonstiges`, `forschung`, `arbeitsamt`, `internet` (sonstige), `suche-ameisen`, `suche-futter`, `suche-ergebnis`, `lexikon`, `lexikon-futter`, `posteingang`, `nachricht`, `statistik`, `statistik-server`, `profil`, `andere`. Bestimmt aus Adresse und Seiteninhalt; mehrere Seiten sind ohne `cat` erreichbar oder zeigen nach einer Aktion etwas anderes als die Adresse sagt.

**`Dom.bau`:** `attr` darf `null` sein. `null`, `undefined` und `false` fallen weg, `true` setzt ein leeres Attribut, `on…: fn` meldet ein Ereignis an, `value` wirkt auch bei `textarea` und `select`. Kinder sind Text, Elemente oder Arrays davon; Text wird nie als HTML gelesen.

**Wann ist ein Tick fertig?** Tickbeginn + zuletzt gemessene Rechenzeit + 20 s. Ohne Messung aus den letzten drei Ticks gelten mindestens 60 s Rechenzeit. 35.16 rechnet nur 3 s dazu; in 28 % der 1.197 gemessenen Ticks dauerte der nächste aber länger als das. Wer die Serverstatistik liest, ruft `Zeit.setzeTickdauer(ms)` auf.

**Einmal je Tick:**

```js
Abruf.jeTick({
  id: "lager",                       // Schlüssel der Sperre; je Kolonie zum Beispiel "detail:" + id
  titel: "Lager",                    // für die Anzeige; gleiche Titel werden zu „Futter 3/12“ zusammengefasst
  pfad: "/ameisenzimmer.php?cat=2",
  offen: Seite.art === "lager",      // optional: Zeigt die offene Seite schon den fertigen Tick, wird sie sofort gelesen statt geholt
  wenn: (tick) => true,              // optional: false = nicht nötig
  dann: (doc, tick) => { … }         // false oder ein Fehler = nicht lesbar, zählt als Fehlversuch; darf ein Promise liefern
}).then((ergebnis) => { … });        // "neu", "erledigt", "aus", "spaeter" oder "fehler"; wird nie abgelehnt
```

- Höchstens ein Erfolg je Tick und Server, höchstens 3 Versuche, über Tabs hinweg gesperrt. Nach einem Fehler, und vor dem dritten Versuch immer, vergehen 10 Minuten (Speedserver 2).
- Der Aufruf wartet, bis der Tick fertig ist, gilt aber nur für den Tick, in dem er kam. Einmal je Seitenaufruf rufen, nicht in `erneut()`.
- Netzfehler, Anmeldeseite und eine Seite aus einem anderen Tick schreiben nichts.
- `hakeAb(id)` erklärt den Tick für erledigt, wenn die Werte auf anderem Weg da sind.

**Beobachter:** Uhr und Countdown des Spiels zählen nicht als Änderung, ebenso alles innerhalb von Elementen aus `Dom.bau`. Wer Spielinhalt in ein eigenes Element steckt, gibt diesem `data-myr-huelle`, sonst bleiben Änderungen des Spiels darin unbemerkt.

**Meldungen unten rechts:** ein kleiner Kasten, gleiche Fehler zusammengefasst, wegklickbar, danach für diese Stelle bis zum nächsten Tag ruhig. `wo` nennt die Stelle in Worten für Spieler („Hunger bei einer Kolonie“), ohne Namen und Nummern, denn danach wird zusammengefasst. Technisches steht hinter „mehr“ zum Kopieren. Er verdeckt möglichst keine Bedienelemente des Spiels und lädt nichts. `hinweis` verschwindet nach zehn Sekunden; mit `taeglich: true` bleibt er stehen und kommt höchstens einmal am Tag. Aufgaben erscheinen nur mit der Option `abruf_hinweis`.

**Start:** erst Kern, dann `Block.start()`, `Einstellungen.start()`, `Rahmen.start()`, dann alle eingeschalteten Funktionen der Seite nach `rang`, jede einzeln abgesichert und alles im selben Durchlauf. Eine Funktion mit `braucht` läuft nur, wenn alles Genannte auch an ist. Fehlt `start`, läuft beim Start `erneut`. Erkennt der Start das alte openEBA auf der Seite, zeigt er einmal je Tag einen Hinweis.

**Reihenfolge der Dateien:** je Ordner nach dem Alphabet, darum die Nummern im Namen; nur `start.js` in `spielhilfe/` und `helfer/` kommt zuletzt. Module desselben Ordners erst in Funktionen benutzen, nicht schon beim Laden. Das zweite Skript `Myrmidon-Helfer.user.js` entsteht aus `kern`, `spieldaten`, `leser`, `daten`, `webdav` und `helfer`, sobald es `src/helfer/kopf.js` gibt; gestartet wird es in `src/helfer/start.js`.

## 4 Leser (`src/leser/`)

Reine Funktionen `(doc) → Daten`, für die offene Seite und für Hintergrundabrufe gleich. Sie suchen nach Beschriftung, nicht nach Position. Elemente der offenen Seite kommen als `el` und `zellen` mit, damit `bereiche/` dort etwas anzeigen kann.

**Gemeinsame Regeln**

- **`null` statt Ergebnis:** Das ist nicht die gesuchte Seite (falsche Seite, abgemeldet). Eine leere Liste heißt: richtige Seite, nichts da.
- **Nicht lesbar:** Der Wert ist `null` und sein Feldname steht in `fehlt: ["…"]`. Ist ein Wert `null` und steht nicht in `fehlt`, gibt es ihn dort nicht (zum Beispiel `pilz` bei Arten ohne Pilz). Bei Listen hat jede Zeile ihr eigenes `fehlt`; Zeilen mit `id: null` nie speichern.
- **Einheiten:** Mengen und Prozente sind Zahlen (2.3 heißt 2,3 %), Geld ganze Cent, Zeitpunkte und Dauern Millisekunden, IDs Text.
- **`gerundet: ["…"]`** (Kolonien und Zucht): Der genaue Wert war nicht zu finden, nur die ganze Prozentzahl der Anzeige.
- **Eigene Elemente** (Klasse `myr-…`) übergehen alle Leser. Anzeigen ändern deshalb keinen Spieltext, sondern ergänzen eigene Elemente. Muss Spieltext eingepackt oder versteckt werden, bekommt die Hülle zusätzlich `data-myr-huelle`; ihr Inhalt wird weiter gelesen.
- **`Dom.dokument` muss Skriptblöcke stehen lassen** (nur nicht ausführen): Hunger, Belegung und Restzeiten stehen nur dort.

| Leser | Ergebnis |
|---|---|
| `LeseStatus` | `{geld, punkte, name, id, aktionBis, serverzeit, ungelesen, fehlt}` aus dem Kopf. `aktionBis` ist `null` ohne laufende Aktion, `serverzeit` der Zeitpunkt des Seitenaufrufs, `ungelesen` wahr/falsch. Die Ticklänge steht nicht im Kopf, siehe `LeseServer` |
| `LeseUebersicht` | `[{id, art, koeniginnen, arbeiterinnen, eier, larven, puppen, punkte, nest, nestbecken, formi, hungerZucker, hungerProtein, pilz, koerner, warnung, el, zellen, gerundet, fehlt}]`. Namen von Nest und Formicarium wie im Spiel, ungekürzt. Bei Pilzzüchtern ist `hungerProtein` `null`, der Wert steht in `pilz` (35.16 speicherte ihn als Protein), und `nestbecken` ist wahr. Bei Körnersammlern (Messor) ist ebenso `hungerZucker` `null`, der Wert steht in `koerner`. `zellen` hat dieselben Schlüssel wie die Werte und zeigt auf die Zelle neben der Beschriftung |
| `LeseKolonie` | wie oben für eine Kolonie, dazu `{belegungNest, belegungFormi, schutzArt, schutz, futter, bildArt, futterEl}`. `futter`: `[{name, gramm, zustand, posten, el, fehlt}]`, `[]` = nichts drin, `null` = nicht lesbar. `schutzArt` ist `"keiner"`, wenn der Kasten da ist, aber kein Schutz. `bildArt` ist die Art laut Bildname, nur als Ersatz und nur nach Abgleich mit der Artentabelle |
| `LeseLager` | `{futter, zubehoer, nester, moebel, ameisen, tabellen, fehlt}`: Listen `{name, menge, el}` (gleiche Namen addiert) bzw. `{art, koeniginnen, arbeiterinnen, nest, el}` (eine je Zeile). Ein Abschnitt mit einer unlesbaren Zahl ist ganz `null`, damit kein halber Bestand gespeichert wird. `tabellen` hat je Abschnitt die Tabelle |
| `LeseZucht` | `[{box, sorte, behaelter, groesse (800/400), menge, platz, status, lager, el, zellen, gerundet, fehlt}]` |
| `LeseAnkauf` | `{preise: [{art, cent, el}], tabelle, fehlt}` in Seitenreihenfolge |
| `LeseAnzeigen` | `{art ("ameisen"/"sonstiges"), zeilen, tabelle, verkauf, fehlt}`. Zeile: `{id, name, preis, verkaeufer, verkaeuferId, eigen, el, zellen, fehlt}`, dazu bei Ameisen `koeniginnen, arbeiterinnen, nest`, bei Sonstigem `menge, stueckpreis` (Cent mit Nachkommastellen). `verkauf`: `{el, form, auswahl, preis, menge, posten: [{id, name, el}]}` (Elemente des Formulars) oder `null` |
| `LeseSuche` | `{orte, ergebnisse, reagenzglaeser, fehlt}`. Ort: Felder der Aufträge (unten), dazu `art` (`"ameisen"`/`"futter"`) und `dauern: [{ms, el}]`. `ergebnisse` ist `null` oder `{ameisen, futter}` mit `[{zeit, text, dauer, ort, anzahl, was, funde: [{name, menge}], el, fehlt}]`; `text` wie im Spiel |
| `LeseForschung`, `LeseJobs` | Aufträge: `[{name, aufgabe (Nummer im Spiel), dauer, kosten, lohn, laeuft, rest, bis, frei, el, form, titel, knopf, fehlt}]`, bei Forschung dazu `stufe`. Läuft der Auftrag, ist `dauer` `null` und `rest` die Restzeit beim Seitenaufruf; für Anzeigen besser `bis` benutzen. `frei` = der Knopf ist nicht gesperrt. `LeseJobs` gilt auch für „Aktionen“ und die laufende Aktion auf der Startseite des Internets |
| `LeseProfil` | `{id, name, eigen, punkte, rang, besterRang, ameisenpunkte, forschungspunkte, zaehler, stunden, geld, abzeichen, ausgewachsen, kolonien, fehlt}`. `zaehler`: `ameisen, futtertiere, samen, blaetter, pizzen, toiletten, regale, sortiert, studenten, plakate`. `stunden`: `ameisen, futtertiere, samen, blaetter, arbeit`. `geld`: `erarbeitet, anzeigenVerkauft, anzeigenGekauft, shopVerkauft, shopGekauft`. `abzeichen` Texte, `ausgewachsen` Arten, `kolonien` `[{art, nest, formi, koeniginnen, arbeiterinnen}]` |
| `LeseRangliste` | `{art ("gesamt"/"forschung"/"ameisen"/sonst wie in der Adresse), zeilen: [{rang, id, name, punkte, el}], lueckenlos, seiten: [{nr, ab, pfad}], tabelle, fehlt}` |
| `LeseServer` | `{tickDauer, werte: {Beschriftung: Zahl}, fehlt}` von der Serverstatistik |
| `LeseNachrichten` | `{ordner ("eingang"/"ausgang"), zeilen: [{id, absender, absenderId, betreff, zeit, neu, haken, el, zellen, fehlt}], seiten, tabelle, fehlt}`; im Ausgang ist `absender` der Empfänger |

Gemeinsame Hilfen der Leser stehen in `src/leser/lesen.js` (`Lesen`). Sie sind nur für `leser/` gedacht, `Lesen.text(el)` (Spieltext ohne Tooltips, Skripte und eigene Elemente) darf jeder benutzen.

## 5 Daten (`src/daten/`)

Einzelheiten stehen in [SPEICHERFORMAT.md](SPEICHERFORMAT.md). Grundzüge:

- **Blatt:** ein lesbarer Text mit Kopfzeile (Format, Server, Zeitraum), Kürzelliste und Abschnitten je Reihe, Felder durch Tab getrennt. Lokal, im Export und im WebDAV-Ordner dasselbe Format.
- **`heute`** enthält die Zeilen aller Reihen von heute und gestern (UTC), **Monatsblätter** alles Ältere. Ein Tick ändert damit nur ein kleines Blatt, und die Übersicht muss nur dieses lesen.
- **Eingang:** Geschrieben wird immer zuerst in ein eigenes kleines Blatt. So überschreiben sich zwei Tabs nie gegenseitig. Um das Einarbeiten kümmert sich das Modul selbst.
- **Drei Arten von Reihen:** *je Tick* (eine Zeile je Tick und Nummer, die erste Ablesung gewinnt), *Stand* (ebenso, kommt beim Lesen als „von“ und „bis“ heraus), *Ereignis* (eigener Schlüssel, zum Beispiel eine Fütterung).
- **Zustände** (Sammlung, Markierungen, gesuchte Arten, Forschungsstufen): je Eintrag Wert und Zeitstempel, der jüngste gewinnt.
- **Mischen** ist unabhängig von Reihenfolge und Wiederholung und verliert keine Messung.

### Messen (`75_messen.js`)

Macht aus einem gelesenen Dokument Messungen, gemeinsam für `bereiche/aufzeichnung.js` und den Helfer. Als einziges Modul in `daten/` kennt es Leser. Welche Seite wann gelesen wird, entscheidet der Aufrufer.

| Aufruf | Bedeutung |
|---|---|
| `kolonien(doc, tick)` | alle Zeilen der Übersicht; `konto.kolonien` nur, wenn sie vollständig ist. Rückgabe: gespeicherte Kolonien |
| `detail(kolonie, tick)` | Einzelansicht, Ergebnis von `LeseKolonie` |
| `konto(doc, tick)` | Geld und Punkte aus dem Seitenkopf |
| `leseTickdauer(doc)`, `tickdauer(doc, tick)` | Rechenzeit aus der Serverstatistik in ms, nur lesen oder auch speichern |
| `lager(doc, tick)`, `hatLager(tick)`, `preise(doc, tick)`, `zucht(boxen, tick)` | speichert, was lesbar ist |
| `werteVon(…)`, `melde(wo, text)` | Hilfen dazu: Unlesbares bleibt leer und wird gemeldet |

`tick` ist immer das Ergebnis von `Zeit.tick(…)`.

### Einheiten

| Feld | Einheit |
|---|---|
| `tick`, `bis`, `von`, `letzter`, auch `ab` und `bis` beim Lesen | **Ticknummer**, also Minuten seit 1970 wie `Zeit.tick().nr`. In ms: mal 60000 |
| `zeit`, nur bei Ereignissen (`fuetterung`, `funde`, `zucht.wechsel`), dort auch `ab` und `bis` | **ms** seit 1970, gespeichert auf die Sekunde |
| `geld`, `preise` | Cent |
| `tickdauer` | ms |
| Prozentwerte (`hunger…`, `pilz`, `koerner`, `belegung…`, `schutz`, `platz`, `status`) | 0 bis 100, wie abgelesen |

### Reihen

| Reihe | Art | `werte` |
|---|---|---|
| `kolonie` | je Tick und Kolonie | koeniginnen, arbeiterinnen, eier, larven, puppen, punkte, nest, formi, hungerZucker, hungerProtein, **pilz**, **koerner**, **art** |
| `detail` | je Tick und Kolonie | belegungNest, belegungFormi, schutzArt (`"keiner"` = ohne), schutz, futter: `[{name, gramm, zustand, posten}]`, `[]` = nichts drin |
| `konto` | je Tick | geld, punkte, tickdauer, **kolonien**. Jeder Wert darf einzeln kommen |
| `preise` | je Tick | `{Art: Cent}` |
| `lager.futter`, `.zubehoer`, `.nester`, `.moebel` | Stand | `{Name: Menge}`, `{}` = leer |
| `lager.ameisen` | Stand | `{Art: {koeniginnen, arbeiterinnen}}`, mehrere Zeilen einer Art vorher addieren |
| `zucht` | Stand je Box | sorte, menge, status, groesse, platz, lager |
| `zucht.wechsel` | Ereignis | box, sorte, menge, status, groesse, aktion (weitere Ablesungen im selben Tick) |
| `fuetterung` | Ereignis | kolonie, sorte, gramm, posten |
| `funde` | Ereignis | suche (`"ameisen"`, `"futter"`), text; `zeit` ist die Zeit aus der Ergebnisliste |

Namen und Bedeutung wie in Abschnitt 4. Ein unbekannter Wert ist `null` oder fehlt; was ein Leser unter `fehlt` nennt, gehört nicht als 0 in die Reihe.

- **`kolonie.art`** immer mitschreiben, sonst heißt die Kolonie im Verlauf „unbekannt“. **`kolonie.pilz`** ersetzt bei Pilzzüchtern `hungerProtein` (dort `null`) und bedeutet das Gegenteil: 100 ist gut. **`kolonie.koerner`** (Körnervorrat) ersetzt bei Körnersammlern ebenso `hungerZucker`. Beide nie als Hunger anzeigen oder verrechnen.
- **`konto.kolonien`** ist die Zahl der aufgestellten Kolonien. Sie wird **nur** geschrieben, wenn die Übersicht vollständig gelesen ist, also jede Kolonie eine Nummer hat, und **nach** den Zeilen in `kolonie`: `Reihen.schreibe("konto", {tick, werte: {kolonien: 12}})`. Nur daran erkennt `Reihen.kolonien()` ehemalige Kolonien. War etwas unlesbar, bleibt der Wert weg, dann gilt keine Kolonie als ehemalig.

### Schnittstelle

Alle Aufrufe gelten für den aktuellen Server; ein anderer steht als letzter Parameter (`"n"`, `"s"`).

| Aufruf | Bedeutung |
|---|---|
| `Reihen.schreibe(reihe, eintrag)` | `{tick, id, werte}`, bei Ereignissen `{zeit, werte}`, oder eine Liste davon. **Liste benutzen**, wenn mehrere Kolonien zusammen gelesen wurden: Sie wird ein einziger Schreibvorgang. Was im Tick schon bekannt ist, bleibt; nur vollständigere Ablesungen kommen dazu. Rückgabe: wie viele neu waren |
| `Reihen.hat(reihe, tick, id, feld)` | schon erfasst? `feld` darf fehlen. Auch wahr, wenn der Nutzer genau diese Zeile gelöscht oder die Kolonie vergessen hat; dann nicht neu abrufen |
| `Reihen.lies(reihe, {id, ab, bis})` | `[{tick, id, werte}]` aufsteigend, bei Stand `{tick, bis, id, werte}` je gleichbleibendem Abschnitt, bei Ereignissen `{zeit, werte}`. Unbekannte Werte sind `null` |
| `Reihen.letzte(reihe, id, n)` | die `n` jüngsten, **neueste zuerst**; `id` ist `null` bei Reihen ohne Nummer |
| `Reihen.kolonien()` | `[{id, art, aktiv, von, bis}]`; `aktiv: false` nur bei nachweislich ehemaligen |
| `Reihen.umfang()` | je Reihe `{reihe, messungen, zeichen, letzter}`; `letzter` ist `null`, wenn nichts da ist |
| `Reihen.loesche([{reihe, tick, id}])` | Zeilen löschen, auf allen Geräten; bei Ereignissen `{reihe, zeit, werte}` wie gelesen. Mehrere immer zusammen: Jeder Aufruf prüft alle Monate |
| `Reihen.kaputte()`, `.kaputtText(schluessel)` | beiseite gelegte unlesbare Blätter `[{schluessel, blatt, zeit, zeichen}]` |
| `Reihen.lagereAus(monate, nachweis)`, `.ausgelagert()` | ältere Monate vom Gerät nehmen, wenn sie nachweislich im WebDAV-Ordner liegen |
| `Zustand.lies(name)` | `{Eintrag: Wert}` ohne Zeitstempel, entfernte Einträge fehlen |
| `Zustand.setze(name, eintrag, wert)` | `null` entfernt. Gleicher Wert schreibt nichts |
| `Kolonien.pruefe(alt, neu)` | `{alt, neu, fehler: [], hinweise: []}`, Texte für Spieler. `neu` ist immer die größere Nummer, die das Spiel jetzt benutzt, egal in welcher Reihenfolge gefragt wird |
| `Kolonien.umziehen(alt, neu)` | Verlauf zusammenführen, Rückgabe wie `pruefe`. Wirft bei `fehler` |
| `Kolonien.vergiss(id)` | Verlauf einer Kolonie löschen, auf allen Geräten |
| `Sicherung.export({server})`, `.vorschau(text)`, `.import(text)`, `.loesche(server)` | siehe Abschnitt 7 |
| `Ablage.liste`, `.pruef`, `.einmischen`, `.datei`, `.ausDatei` | nur für den Abgleich, SPEICHERFORMAT Abschnitt 10 |
| `Mischen.blatt(a, b)` | zwei Blätter als Text mischen |

**Zustände:** `sammlung` (Art → `offen`, `bereit`, `aktiv`, `fertig`), `forschung` (Abschnitt 9), `markierung` (Kolonie → `stern`, `ausruf`, `haken`), `gesucht` (Art → `ja`), `verkaufspreis` (Ware → `{menge, preis}`, Preis in Cent, Menge `null` bei Ameisen). Werte sind Text, Zahl oder ein kleines Objekt.

**Speicherschlüssel:** `myr:opt:<schluessel>`, `myr:feld:<schluessel>`, `myr:<server>:heute`, `myr:<server>:<jjjj-mm>:<blatt>`, `myr:<server>:zustand`, `myr:<server>:marken`, `myr:<server>:neu:…`, `myr:<server>:kaputt:…`, `myr:geraet:<name>` (nur dieses Gerät, nie im Export). Gerätewerte eines einzelnen Servers enden auf `:n`/`:s` oder `_n`/`_s`, dann räumt „Nur dieser Server löschen“ sie mit weg. Zugangsdaten gehören unter `myr:geraet:`.

## 6 Funktionen anmelden

```js
Register.funktion({
  schluessel: "schutz_balken",
  titel: "mit Balken", kurz: "Balken vor dem Wert", mehr: "langer Text hinter ?",
  reiter: "ameisenzimmer", gruppe: "Formicarien",
  unter: "schutz_uebersicht",     // steht eingerückt darunter
  braucht: ["schutz_uebersicht"], // echte Abhängigkeit, schaltet mit
  hinweis: ["rec_futter"],        // zeigt nur eine Marke „braucht …“
  marken: [["abruf", "1 Abruf je Tick"], ["daten", "speichert"]],
  feld: "Begriffe, einer pro Zeile", // optional; oder eine Funktion, die ein eigenes Eingabefeld baut
  seiten: ["uebersicht"],         // oder "*"
  rang: 50,                       // kleinere zuerst; gleiche Ränge in Reihenfolge der Dateien
  start() { … },                  // einmal je Seite
  erneut() { … },                 // nach Änderungen der Seite, optional
  alt: "eba_enable_overview_escape_bar" // Schlüssel in 35.16, nur für den Umwandler
});
```

| Datei | Schlüssel (alter Schlüssel siehe Menüentwurf, gleiche Reihenfolge) |
|---|---|
| `bereiche/ameisenzimmer.js` | `max_punkte`, `auswachsen`, `schutz_uebersicht`, `schutz_balken`, `hunger_genau`, `behausung_noetig`, `kolonie_marke`, `kolonie_tasten`, `fuettern_oben`, `formi_oben` |
| `bereiche/aufgestellt.js` | `aufgestellt_seit` (neu, PLAN Abschnitt 9; Beispiel in [ANLEITUNG.md](../ANLEITUNG.md)) |
| `bereiche/lager.js` | `lager_ameisen`, `lager_groesse`, `inventar` |
| `bereiche/zucht.js` | `zucht_rechner`, `zucht_oben` |
| `bereiche/markt.js` | `ankauf_menue`, `ankauf_farben`, `ankauf_minmax`, `anzeigen_filter`, `anzeigen_gleiche`, `anzeigen_erstes`, `anzeigen_linien`, `verkauf_kategorie`, `verkauf_oben`, `verkauf_merken`, `anzeigen_form_oben` |
| `bereiche/aktionen.js` | `suche_arten`, `suche_gesucht`, `suche_alte`, `job_info`, `forschung_stufe`, `bleib_da`, `ton` |
| `bereiche/forschung.js` | `forschung_merken` (neu, PLAN Abschnitt 8) |
| `bereiche/spieler.js` | `nachrichten_gleiche`, `nachrichten_filter`, `nachrichten_anzeigen`, `profil_blaettern`, `profil_tasten`, `statistik_lesbar` |
| `bereiche/aufzeichnung.js` | `rec_kolonien`, `rec_futter`, `rec_konto`, `rec_lager`, `rec_preise`, `rec_zucht`, `rec_fuetterung`, `rec_suche` |
| `bereiche/allgemein.js` | `listen_sortieren`, `schnee`, `links`, `notiz`, `abruf_hinweis` |
| `bereiche/aussehen.js` | `aussehen` |
| `oberflaeche/verlauf.js` | `verlauf` |
| `webdav/abgleich.js` | `abgleich` |
| `spielhilfe/start.js` | `spielhilfe`, `lexikon_haltbarkeit` |

„Spielhilfe überall“ entfällt durch den Block im Menü, „Historien ausdünnen“ und Bildersuche sind gestrichen.

## 7 Oberfläche (`src/oberflaeche/`)

Dateien in Ladereihenfolge: `10_stil.js`, `20_ui.js`, `30_diagramm.js`, `40_block.js`, `50_rahmen.js`, `60_einstellungen.js`, `verlauf.js`.

**Start:** `start.js` ruft nach dem Kern `Block.start()`, `Einstellungen.start()` und `Rahmen.start()` auf, danach `Register.starte()`. Fertig ist die Seite auch dann, wenn alle Optionen aus sind.

**Farben und Stil (`Stil`):** `Stil.laden()` fügt den gemeinsamen Stil einmal ein; `Ui`, `Block` und `Rahmen` tun das selbst. Farben sind Variablen auf `:root`, überall benutzbar: `--m-grund`, `--m-tief`, `--m-flaeche`, `--m-flaeche2`, `--m-linie`, `--m-rand` (Ränder von Schaltern und Feldern, kontrastreicher als `--m-linie`), `--m-akzent`, `--m-auf-akzent`, `--m-text`, `--m-leise`, `--m-link`, `--m-gut`, `--m-warn`, `--m-schlecht`, `--m-merk` (Werte: MENUE Abschnitt 6). Regeln gelten nur für `.myr-…`. Textfarben: `.myr-gut`, `.myr-warn`, `.myr-schlecht`, `.myr-merk`, `.myr-leise`. Eigene Regeln einer Seite: `Dom.stil("myr-<name>", css)`. Handy ab 959 px abwärts (`Stil.handy()` → wahr/falsch), Eingabefelder dort mindestens 16 px Schrift, Tippflächen mindestens 40 px.

**Bausteine (`Ui`)** geben immer ein Element zurück. `Inhalt` ist Text oder ein Element, nie HTML.

| Aufruf | Ergebnis |
|---|---|
| `Ui.knopf(text, fn, {art, aus})` | Knopf; `art`: `"haupt"`, `"ernst"` |
| `Ui.schalter(titel, an, fn(an), {kurz})` | Schalter mit Beschriftung |
| `Ui.marke(art, text, href)` | Marke; `art`: `"abruf"`, `"daten"`, `"braucht"`, `"gut"`, `"warn"`, `"schlecht"`, sonst grau. Mit `href` ein Link |
| `Ui.karte(titel, ...Inhalt)` | Karte; Titel darf fehlen (`null`). Mehrere nebeneinander: Behälter mit Klasse `myr-karten` |
| `Ui.tabelle({spalten, zeilen, sortierbar})` | Spalte: Text oder `{titel, zahl, tip}`; Zelle: Inhalt oder `{wert, zeige, klasse}` (`wert` zum Sortieren, `zeige` = Inhalt). Rollt in sich, nie die Seite |
| `Ui.tip(el, text)` | Tooltip an ein vorhandenes Element (Maus, Tastatur, Antippen); gibt `el` zurück. Klickt das Element selbst etwas an, bleibt der Klick erhalten |
| `Ui.frage(text)` | rundes „?“ mit Tooltip |
| `Ui.klappe(titel, Inhalt, {offen, beim(offen)})` | Aufklappbereich |
| `Ui.feld({titel, art, wert, hilfe, wahl, beim(wert)})` | Eingabefeld mit Beschriftung; `art`: `"text"`, `"zeilen"`, `"zahl"`, `"passwort"`, `"wahl"` (`wahl: [[wert, text], …]`). `beim` läuft bei jeder Änderung |
| `Ui.hinweis(Inhalt, art)` | Hinweiskasten; `art` wie Zustandsfarben |
| `<h3 class="myr-h">`, Klasse `myr-leiste` | keine Aufrufe, nur Stil: Zwischenüberschrift, Reihe von Knöpfen und Feldern |
| `Ui.nachfrage({inhalt, ja, art, beim, nein})` | Kasten mit Bestätigen und Abbrechen, entfernt sich selbst |

**Diagramm:** `Diagramm.linien(ziel, {reihen, einheit, text, ab, bis, hoehe, von, bisWert, null0, klein, titel, luecke})` zeichnet ein SVG in `ziel` (wird geleert) und passt sich der Breite an. Rückgabe `true`, oder `false` bei weniger als zwei Punkten (dann bleibt `ziel` leer).

- `reihen: [{name, punkte: [[ms, wert], …], farbe, text(wert, punkt), marke(punkt)}]`, aufsteigend; `farbe` sonst aus `Diagramm.FARBEN` in fester Reihenfolge; `marke` zeichnet Ringe.
- `text(wert)` formatiert Achse und Werte (sonst `Format.ganz`), `ab`/`bis` Zeitraum in ms, `von`/`bisWert` feste Grenzen der Werteachse, `null0` hebt die Nulllinie hervor, `klein` ohne Achsen und Legende, `luecke` (ms) unterbricht die Linie, wenn länger nichts gemessen wurde.
- Ablesen mit Maus, Finger und Pfeiltasten; gezeigt werden alle Reihen zum Zeitpunkt, ein fehlender Wert als „–“. Ab zwei Reihen erscheint eine Legende.
- **Nur eine Werteachse.** Verschiedene Größen gehören in zwei Diagramme untereinander.

**Block im Menü (`Block`)** auf jeder Seite: Überschrift „Myrmidon“, darunter Einstellungen und die angemeldeten eigenen Seiten, dahinter Zusätze. Auf Seiten ohne linkes Menü (Startseite, Profil) steht er als Leiste oben im Inhalt.

- `Block.zusatz(id, titel, element, {offen, rang})` hängt etwas an (Inventar, eigene Links, Notizblock, Ankaufspreise am Handy). Es ist aufklappbar, der Zustand wird je Gerät gemerkt. Gleiche `id` ersetzt den Inhalt, `element: null` entfernt ihn.
- `Block.link(id, titel, href, rang)` nimmt einen Link auf; für eigene Seiten macht das `Rahmen`.

**Eigene Seiten (`Rahmen`)** ersetzen den Inhalt von `lexikon.php`: `/lexikon.php#myrmidon:einstellungen[:reiter[:schluessel]]`, `:verlauf[:kolonie:<id>]`, `:spielhilfe[:reiter]`. Jeder Wechsel ist ein normaler Link, Zurück und Vor im Browser funktionieren. Eigene Seiten lädt der Countdown nie neu; der Rahmen führt ihn dort selbst weiter.

```js
Rahmen.anmelden({
  name: "verlauf", titel: "Verlauf", rang: 20,      // Einstellungen 10, Verlauf 20, Spielhilfe 30
  reiter: [["ueberblick", "Überblick"], …],         // oder Funktion; dritter Wert = kleiner Zusatz („3/12“); darf fehlen
  kopf() { … },                                     // optional: Element rechts oben, bleibt beim Reiterwechsel stehen
  zeige(ziel, {reiter, teile, frisch}) { … }        // füllt das leere ziel; teile = alles hinter dem Namen; frisch = false bei Rahmen.neu()
});
```

- Angemeldet wird in `start()` der Funktion (`seiten: "*"`). Damit steht der Link im Block, und passt die Adresse, wird die Seite sofort gezeigt. Eine nicht angemeldete Seite zeigt einen Hinweis mit Link zu den Einstellungen.
- `Rahmen.adresse("verlauf", "kolonie", id)` → href. `Rahmen.neu()` zeichnet den offenen Reiter neu, ohne zu springen. `Rahmen.reiter()` frischt nur die Zusätze in den Reitern auf. `Rahmen.offen()` → Name oder `null`.

**Einstellungsseite** entsteht vollständig aus dem Register. Reihenfolge und Namen:

| `reiter` | Titel | `gruppe` in dieser Reihenfolge |
|---|---|---|
| `ameisenzimmer` | Ameisenzimmer | Formicarien, Lager, Futtertierzucht |
| `markt` | Markt | Ameisenshop, Kleinanzeigen, Selbst verkaufen |
| `aktionen` | Aktionen | Ameisen und Futter suchen, Jobs und Forschung, Wenn die Aktion fertig ist |
| `spieler` | Spieler | Nachrichten, Profile und Statistik |
| `daten` | Daten | Je Tick aufzeichnen, Bei Gelegenheit aufzeichnen, Ansehen, Zwischen Geräten abgleichen |
| `oberflaeche` | Oberfläche | Aussehen, Formulare nach oben schieben, Myrmidon-Block im Menü, Spielhilfe |

Unbekannte Reiter und Gruppen erscheinen dahinter. `feld` als Funktion bekommt nichts übergeben und liefert ein Element; es steht unter der Zeile, solange die Option an ist. Optional für jede Funktion: `zustand()` → `{text, art}` (oder Promise darauf), erscheint im Reiter „Start“ unter „Zustand“, solange die Option an ist. So meldet sich der Abgleich dort.

Von Kern und Daten braucht die Seite außer Abschnitt 3 und 5:

| Aufruf | Erwartet |
|---|---|
| `Meldung.liste()` | Fehler dieser Sitzung: `[{wo, anzahl, zeit (ms)}]` |
| `Register.alle()` | die angemeldeten Objekte unverändert, mit allen Feldern |
| `Reihen.umfang()` | je Reihe `{reihe, messungen, zeichen, letzter (Ticknummer oder null)}` für den aktuellen Server |
| `Reihen.kolonien()` | `[{id, art}]` |
| `Sicherung.export({server})` | Text; ohne `server` beide |
| `Sicherung.vorschau(text)` | `{zeilen: ["Normalserver: 12 Kolonien, …", …]}`, schreibt nichts; wirft einen Fehler mit Text für Spieler |
| `Sicherung.import(text)` | Ergebnis als Satz für Spieler |
| `Sicherung.loesche(server)` | leert dieses Gerät; `null` = beide Server samt Einstellungen |

## 8 Zusammenarbeit

- **Jede Datei gehört genau einer Person.** Fremde Dateien nur lesen. Fehlt dort etwas, im Bericht nennen, nicht selbst ändern.
- Niemand außer der Hauptsitzung committet, pusht oder wechselt den Branch. Zum Probieren `node bauen.js --aus <eigene Datei im Zwischenordner>`.
- `OpenEBA.js`, `OpenEBA-Statistik.user.js`, `CHANGELOG.md`, `README.md` und `OPENEBA.md` bleiben unverändert, außer es ist ausdrücklich die Aufgabe.
- Keine Anfragen an den Spielserver, auch nicht zum Testen. Vorlagen liegen in `/home/chris/eba-work/vorlagen/` und bleiben dort.
- Tests liegen in `/home/chris/eba-work/tests/myrmidon/`, je Modul eine Datei. Sie prüfen Verhalten an Vorlagen und erfundenen Daten, nicht den Aufbau des Codes.
- Fertig heißt: Tests grün, Vergleich mit 35.16 ohne ungewollten Unterschied, im echten Browser angesehen, auch auf Handybreite, wenn etwas sichtbar ist.

## 9 Spieldaten (`src/spieldaten/`)

Nur Tabellen und kleine Nachschlage-Funktionen, je Thema eine Datei. Jeder Wert steht genau einmal, eine Zeile je Art, Sorte oder Stufe. Beim Laden wird nichts gerechnet; aufbereitet wird beim ersten Zugriff. `null` heißt unbekannt. `speed` ist `true` auf dem Speedserver (`Seite.server === "s"`). Artnamen dürfen in beliebiger Groß- und Kleinschreibung kommen.

| Modul | Schnittstelle |
|---|---|
| `Arten` | `alle()`, `finde(name)` → `{name, gruppe (1–3), punkte, arbeiterinnen, polygyn, zuwachs: {n, s}, nest, formi, brut, dauer: [ei, larve, puppe], preis, futter, fundorte, versteckt, verkauf: {tage, von, bis, ankauf} oder null}` oder `null`. `verkauf` haben genau die Arten, die der Ameisenshop ankauft und verkauft. `max(name, koeniginnen, speed)` → `{punkte, arbeiterinnen, koeniginnen, zuwachs, polygyn}`, beide Höchstwerte `null` bei unbekanntem Zuwachs; unbekannte Art `null`. `asw(punkte)`, `bilder(name)`, `GRUPPEN` |
| `Behausung` | `noetig(name, koeniginnen, speed)` → `{nest, formi, regal, becken, haselnuss, gezogen, arbeiterinnen, koeniginnen, polygyn, zuwachsFehlt, brut, tabelle}` oder `null`; `nest` und `formi` sind `{name, bedarf, platz, jeArbeiterin, ab75, belegt, kleiner: {name, ab75, voll} oder null}`. `rechnung(ergebnis)` → Satzteil für Tooltips. `platz(name)` Kapazität, `stufe(name)` 0–6 (Sortierung im Lager), `istFormi(name)`, `STUFEN`, `BREMSE` (75) |
| `Futter` | `alle()`, `finde(name)` → `{name, art, zersetzung, vermehrung, preis, gramm, zuechtbar, frei, freiStufe}`; `rate(grundwert, stufe)` Zersetzung mit erforschter Stufe „Futtertiere“, `ticks(rate)` bis 0 % |
| `Forschung` | `alle()`, `zweig(id)` → `{id, name, braucht, hinweis, stufen: [{name, punkte, kosten, minuten, braucht, bringt}]}`; `summe(ids, bis)`, `prozent(id, stufe)`, `stufeMit(id, text)`, `fuerArt(name)` → `{zweig, stufe}`; `bedingungen(id, stufe)` → `[{zweig, stufe} oder {zaehler, anzahl}]`; `lage(id, stand, zaehler)` → `fertig`, `moeglich`, `gesperrt`, `unklar` |
| `Jobs` | `alle()` → `[{job, stufen: [{name, bild, stunden, lohn, stundenlohn, nr, frei, hinweis}]}]`, `asw()` |
| `Suchorte` | `finde(ueberschrift)` → Fundort oder `null`, `arten(fundort)` → Einträge aus `Arten`, `futter()` |
| `Zucht` | `SORTEN`, `optimum(sorte, groesse, stunden)` → `{von, bis, zuwachs}` oder `null` |
| `Wohnungen`, `Abzeichen` | `alle()` |

- **Zeiten** gelten für den Normalserver, auf dem Speedserver dauert alles ein Fünftel.
- **Kennungen der Forschungszweige:** `allg`, `ausb`, `futt`, `einh`, `sued`, `exot`, `bio`, `find`, `bonus`, `poly`, `hand`, `form`, `nest`, `wachs`, `jk` (Pümpel), `jv` (Verhaltensforscher), `jf` (Gabelstapler), `zucht`, `samen`, `blaetter`, `zucker`, `asw`.
- **Zähler in `bedingungen`:** `kolonie` (Arbeiterinnen einer Kolonie), `kolonie-einh`, `kolonie-sued`, `punkte`, `klos`, `regale`, `museum`, `futtertiere`, `samen`, `blaetter`, `asw-job`.
- **Zustand „forschung“** (liest die Spielhilfe, schreibt `bereiche/forschung.js`): Eintrag = Kennung des Zweigs, Wert = Zahl der erforschten Stufen als Text (`"0"` = keine), wahlweise mit bekannter Lage dahinter: `"7 moeglich"`, `"3 gesperrt"`. Ohne Lage entscheidet `Forschung.lage` aus den anderen Zweigen. Kein Eintrag = unklar.

Die Spielhilfe (Reiter Sammlung) braucht von den Daten außerdem: `Reihen.kolonien()` mit `aktiv: false` bei ehemaligen Kolonien (fehlt die Angabe, gilt die Kolonie als aufgestellt), `Reihen.letzte("kolonie", id, 1)` → `[{tick, werte: {koeniginnen, arbeiterinnen, …}}]`, `Reihen.letzte("lager.ameisen", null, 1)` → `[{tick, bis, werte: {Art: …}}]` (Ticknummern, wie überall) und `Zustand.lies(name)` → `{Eintrag: Wert}`.

## 10 Helferskript (`src/helfer/`)

Eigenes Userskript für eine dauerhaft laufende Instanz, ab Werk aus. Es hat einen eigenen Speicher und damit einen eigenen WebDAV-Zugang. Eigene Version in `helfer/kopf.js`; sie steigt nur bewusst.

| Modul | Aufgabe |
|---|---|
| `Spielweit` | Punkte aller Spieler und eigenes Profil, eine Datei je Tag, SPEICHERFORMAT Abschnitt 13 |
| `Dienst` | Kennzahlen an den Statusdienst, wird nie abgelehnt |
| `Durchlauf` | alle 15 s nachsehen, was dem Tick fehlt, es nacheinander holen, abgleichen, berichten |
| `Zuruf` | `openeba:sync` der Dauer-Instanz beantworten |
| `Dialog` | Einstellungen, Status, Plakette |

- **Kein Ablaufplan im Speicher.** Jeder Schritt sagt mit `da()`, ob der Tick ihn schon hat. Neuladen, zweiter Tab und Abgleich brauchen darum keine Sonderfälle. Neues kommt als weiterer Eintrag in `schritte()` dazu.
- **Die Serverstatistik kommt zuerst.** Nennt sie noch die Rechenzeit des vorigen Ticks, rechnet das Spiel noch, und alles andere wartet.
- **Eine Antwort zählt nur,** wenn ihre Serverzeit im selben Tick liegt und es die erwartete Seite ist. Der Schritt gilt erst als erledigt, wenn `da()` danach stimmt.
- **Höchstens vier Versuche** je Schritt und Tick mit wachsender Pause. Nach einer Anmeldeseite keine Anfrage mehr, bis eine später geladene Seite angemeldet ist.
- **`data-ebs-done`, `data-ebs-error`, `data-eba-sync`, `data-eba-sync-ms`, `openeba:sync`, `openeba:sync-done`** sind die Schnittstelle zum Skript der Dauer-Instanz, das sich nie ändert. Antwortet das alte openEBA auf den Zuruf, schweigt der Helfer.
- **Aufbewahrung:** Nach einem fehlerfreien Abgleich gehen Monatsblätter, die älter als drei Monate sind und nachweislich im Ordner liegen, vom Gerät.
- **Speicher:** `myr:geraet:helfer_an`, `_token`, `_dienst`, `_sperre`, `_abgemeldet` und je Server `_lauf`, `_ticks`, `_tag:<s>:<tag>`, `_merk`, `_kaputt`.
