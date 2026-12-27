# Inventur: Optionen, Daten, Code

Stand: `beta` 35.16 (`2fe5723`), 24.12.2026. Grundlage für [PLAN.md](PLAN.md) und [MENUE.md](MENUE.md). Zeilennummern beziehen sich auf diesen Stand.

## 1 Kurzfassung

- **59 Optionen** in einer ungruppierten Liste, erreichbar nur über die Statistik-Seite.
- **594 kB Skript**, 10.069 Zeilen. 21 % davon sind Kommentarzeilen, 27 % die Spielhilfe samt Daten.
- **Der Start ist schnell.** Gemessen in Node/jsdom auf einem PC: Einlesen 4–7 ms, Start rund 1 ms ohne Optionen und 6–11 ms mit fast allen Optionen (ohne WebDAV und Ausdünnen).
- **Der Speicher ist groß.** 5,2 MB nach knapp zwei Monaten, 58 % davon Futter-Historie. Ob das das Laden bremst, ist noch nicht gemessen (Abschnitt 5).
- **Viel Code ist mehrfach vorhanden:** Seitenerkennung an rund 50 Stellen, die Kolonie-Kachel wird von sechs Schleifen einzeln gelesen, fünf Hintergrundabrufe haben je eine eigene Steuerung.

## 2 Was openEBA aufzeichnet

„Abruf“ = zusätzliche Anfrage an den Spielserver. „Seite“ = wird nur gelesen, was ohnehin geöffnet ist.

| Daten | Schlüssel | Option | Quelle und Auslöser | Abrufe | Größe* |
|---|---|---|---|---|---|
| Kolonien (Königinnen, Arbeiterinnen, Brut, Punkte, Behausung, Hunger) | `eba_statistic_<id>` | `eba_enable_formi_statistic` | Übersicht, erster Aufruf nach dem Tick | keine | 1.017 kB |
| Futter und Ausbruchschutz | `eba_food_<id>` | `eba_enable_food_snapshot` | Detailseite: selbst geöffnet oder per Warteschlange aus der Übersicht | 1 je Kolonie und Tick | 3.021 kB |
| Belegung Nest/Formicarium | `eba_hist_belegung` | wie Futter | dieselbe Detailseite | keine zusätzlichen | 19 kB |
| Fütterungen | `eba_hist_feed` | `eba_enable_feed_log` | Bestätigung des Spiels nach eigener Fütterung | keine | 12 kB |
| Futtertierzucht | `eba_hist_zucht` | `eba_enable_zucht_log` | Zuchtseite oder Abruf von jeder Seite | 1 je Tick | 16 kB |
| Lager (5 Reihen) | `eba_hist_stock_*` | `eba_enable_stock_history` | Lagerseite oder Abruf von jeder Seite | 1 je Tick, geteilt mit „Inventar in der Seitenleiste“ | 803 kB |
| Ankaufspreise | `eba_hist_shopprice` | `eba_enable_shop_price_history` | Ankaufsseite oder Abruf der Menüpreise | keine eigenen; der Abruf hängt an `eba_enable_always_show_shop_prices` (1 je Stunde) | 270 kB |
| Geld, Punkte | `eba_hist_money`, `eba_hist_points` | `eba_enable_global_statistic` | Statusbox jeder Seite | keine | 37 kB |
| Ticklänge | `eba_hist_tickdur` | `eba_enable_global_statistic` | Serverstatistik | 1 je Tick, auch bei `eba_enable_formi_statistic` allein | 18 kB |
| Suchergebnisse | `eba_hist_antsearch`, `eba_hist_foodsearch` u. a. | `eba_enable_search_statistic` oder `eba_enable_search_history_view` | Suchseiten | keine | klein |
| Sammlung | `eba_collection_ants` | über die Spielhilfe | von Hand oder Knopf „Alle Stati einlesen“ | auf Knopfdruck Profil und Lager | klein |
| Markierungen, gesuchte Arten | `eba_formimark_*`, `eba_searchwanted_*` | eigene Optionen | von Hand | keine | klein |

\* Gemessen am 21.12.2026 an einem echten Datenbestand (Normalserver, Beginn Ende Oktober, 5,2 MB). Hochgerechnet sind das rund 35 MB im Jahr, auf dem Speedserver entsprechend mehr.

**Folgerungen**

1. **Kolonien und Futter entstehen nur, wenn die Übersicht geöffnet wird.** Alles andere läuft von jeder Seite aus. Wer nur im Shop unterwegs ist, hat Lücken in genau der wichtigsten Reihe. Der Reiter „Start“ im neuen Menü soll das sichtbar machen.
2. **Ankaufspreise haben eine versteckte Abhängigkeit:** Ohne „Preise im Menü“ wird nur beim eigenen Besuch der Ankaufsseite gemessen. Das steht heute nur im Tooltip.
3. **Das Lager speichert fast nur Wiederholungen:** 5.126 von 5.515 Zeilen sind gleich der Zeile davor. Nur Änderungen zu speichern ergäbe rund 80 statt 803 kB, ohne Verlust.
4. **Futtertexte wiederholen Sortennamen.** Mit Kurzzeichen je Sorte wären es rund 1.430 statt 3.057 kB (berechnet), ebenfalls ohne Verlust.

### Weitere Speicherinhalte

- **Optionen und Eingaben**, für beide Server gemeinsam: `eba_enable_*` usw., `eba_shopfilter` (gemeinsam für Kleinanzeigen **und** Nachrichten), `eba_bookmarks`, `eba_note`, `eba_stock_items`.
- **Nur auf dem Gerät:** `eba_dav_*` (Zugang und Betriebszustand), `eba_zuchtrechner_ui`, `eba_coll_export_opt`, `eba_sh_imgcache`.
- **Versteckte Schalter** im `localStorage`: `eba_tickedit`, `eba_bildersuche`.

## 3 Schnittstellen

Seit der Entscheidung für ein eigenes, neues Skript (27.12.2026) muss davon nur noch die zweite Zeile erhalten bleiben; sie geht an den Helfer. Die Adressen in Zeile drei bleiben aus Gewohnheit gleich.

| Schnittstelle | Wer nutzt sie |
|---|---|
| Schlüsselnamen aller Optionen und Reihen | gespeicherte Einstellungen, Export/Import, WebDAV-Dateien, Geräte mit älterer Version |
| Ereignisse `openeba:sync`, `openeba:sync-done`, Attribute `data-eba-sync`, `data-eba-sync-ms`, `openEBA.sync()` | Helferskript auf der Dauer-Instanz |
| `stats.php#eba-verlauf[-<id>]`, `lexikon.php#eba-spielhilfe[:<reiter>]` | Lesezeichen, Links im Skript |
| Raw-Adresse von `OpenEBA.js` auf `main` und `beta` | Tampermonkey-Updates |

`data-eba-zucht` und `data-eba-zucht-n` werden gesetzt, aber von keinem bekannten Skript mehr gelesen. Sie können entfallen.

## 4 Code nach Bereichen

| Bereich | Größe | davon Kommentar |
|---|---|---|
| Spielhilfe mit Daten | 163 kB | 16 kB |
| WebDAV | 64 kB | 17 kB |
| Verlauf | 43 kB | 4 kB |
| Kleinfunktionen (Shop, Nachrichten, Profil, Jobs …) | 41 kB | 6 kB |
| Kopf, Plakette, Optionstexte | 36 kB | 4 kB |
| Max. Punkte, Wachstum, Behausung | 34 kB | 11 kB |
| Lager und Ankaufspreise | 25 kB | 7 kB |
| Migration, Sammlung-Speicher, Löschliste | 22 kB | 8 kB |
| Futter, Belegung, Fütterung | 20 kB | 8 kB |
| Futter-Warteschlange, Kolonie-Statistik | 20 kB | 3 kB |
| Zucht | 17 kB | 3 kB |
| Einstellungsseite, Reset, Kolonie-Umzug | 16 kB | 2 kB |
| Suchergebnisse | 15 kB | 3 kB |
| Zusammenführen, Export/Import | 15 kB | 7 kB |
| Zeit, Server, Tick | 13 kB | 6 kB |
| Übriges | 49 kB | 17 kB |

### Mehrfach vorhandener Code

| Was | Heute | Künftig |
|---|---|---|
| Seite erkennen | rund 50 Stellen mit `h3:contains(…)`, `center > b:contains('Kleinanzeigen')` oder `location` | einmal je Aufruf bestimmen, Funktionen melden sich für Seiten an |
| Kolonie-Kachel lesen | sechs Schleifen über `div[id='shopitem']:contains('Larven')` (Z. 1713, 1728, 4266, 4328, 5634, 5880), teils nach Zellposition, teils nach Beschriftung | eine Funktion liefert alle Kolonien der Seite als Objekte |
| Auf Seitenänderungen reagieren | 13 eigene `MutationObserver`, 12 davon dauerhaft auf `document.body` | ein gemeinsamer mit kurzer Sammelpause |
| Hintergrundabruf je Tick | Ticklänge, Preise, Lager, Zucht, Futter: je eigene Sperre, Versuche, Fehlerweg | ein Tick-Dienst, jede Reihe meldet nur Adresse und Auswertung |
| Zahlen ausgeben | `ebaFmtInt`, `ebaFmtDec`, `ebaFmtPct`, `ebaFmtNum`, `ebaShN`, `ebaShEuro`, `ebaShopEuro`, dazu `toFixed` von Hand | eine Zahl-, eine Prozent-, eine Euro-Funktion |
| Tooltip | `ebaTip`, `ebaShTip`, `title`, `.sh-qm` | ein Baustein, auch per Antippen (heute kann das nur die Spielhilfe) |
| Formular nach oben schieben | vier Funktionen | eine Funktion mit Tabelle |
| Zeilen filtern | Kleinanzeigen und Nachrichten fast wortgleich | eine Funktion |
| Zeilen zusammenfassen | drei Funktionen | eine Funktion |
| Links Verlauf / CSV / Tabelle | Übersicht und Einzelansicht getrennt | ein Baustein |
| Farben | 87 verschiedene Werte; zum Beispiel drei sehr ähnliche Rottöne (`#ff5a5a`, `#ff8a7a`, `#ff8a8a`) | rund 14 benannte Farben |

## 5 Geschwindigkeit

| Messung (echter Datenbestand) | Ergebnis |
|---|---|
| Skript einlesen | 4–7 ms |
| Start ohne Optionen | rund 1 ms, 71 Speicherzugriffe |
| Start mit fast allen Optionen | 6–11 ms, 92–104 Zugriffe |
| Einzelansicht einer großen Kolonie | liest zusätzlich 440 kB (Futter dieser Kolonie) |
| Beobachter in der Einzelansicht | 9 laufen bei jeder Seitenänderung, zusammen 0,6 ms |

Gemessen in Node/jsdom auf einem PC, nicht im Browser und nicht auf dem Handy. Die Formicarien-Übersicht, auf der die meisten Funktionen laufen, ist noch nicht gemessen; die Vorlage liegt seit dem 25.12.2026 vor.

**Einordnung:** Kürzerer oder umsortierter Code macht das Laden kaum schneller. Der größte Kandidat ist der Speicher: Nach meinem Kenntnisstand übergibt Tampermonkey beim Start den gesamten Speicher eines Skripts an die Seite, also derzeit 5,2 MB bei jedem Seitenaufruf. **Das ist nicht gemessen** und wird in Schritt 0 geprüft, bevor am Format etwas geändert wird.

## 6 Gefundene Fehler und Altlasten

| Fund | Stelle | Vorschlag |
|---|---|---|
| Ein Fehler in einer Funktion schaltet alle folgenden Funktionen ab, weil die Startschleife nichts abfängt | Z. 10063 | jede Funktion einzeln absichern; lohnt sich schon jetzt auf `beta` |
| Ersatz-Versionsnummer steht auf 35.14 statt 35.16 | Z. 21 | beim Bauen automatisch setzen |
| README nennt „Min./Max. in der Kurstabelle“ noch „standardmäßig an“ | README | berichtigen |
| jQuery wird über `http://` und ohne feste Version geladen | Kopf | `https://`, feste Version |
| `EBA_COLL_STATES` ist zweimal definiert | Z. 3408, 9648 | eine Definition |
| `ebaShRegalTxt`, `ebaShCollLegend` werden nirgends benutzt | Z. 8551, 9473 | entfernen |
| Kleinanzeigen- und Nachrichtenfilter teilen sich eine Liste | `eba_shopfilter` | zwei Listen |
| Ankaufspreise im Menü verdecken am Handy den Knopf „nach Draußen“ (Screenshot vom 25.12.2026). Ursache: `width:auto; min-width:max-content` in einer Rasterzelle fester Breite; die Preise selbst sind mit `zoom:0.15` nicht lesbar | `alwaysShowShopPrices` | am Handy nicht in den Knopf setzen, siehe MENUE, Abschnitt 6 |
| „Historien ausdünnen“ sperrt an vier Stellen den WebDAV-Abgleich. Fällt nur der Schalter weg, bleibt der Abgleich bei allen gesperrt, die ihn anhatten | Z. 6904, 7032, 7082, 7254 | gar nicht erst übernehmen |
| Die Tests laufen mit jQuery 1.12.4, ausgeliefert wird 1.11.1 (nachgesehen: die Adresse `jquery/1` liefert diese Fassung) | Kopf, Testsatz | 1.11.1 fest eintragen und damit testen |
| Jedes Gerät mit eingeschalteter Aufzeichnung ruft selbst ab, auch wenn ein anderes den Tick schon hat: Der Abgleich startet erst 2 s nach dem Laden, die Abrufe sofort | `davAutoRun`, Hintergrundabrufe | Aufzeichnung nur auf einem Gerät (PLAN, Abschnitt 3) |
| Der Abgleich läuft je Tick nur einmal. Wer die Seite öffnet, bevor das aufzeichnende Gerät hochgeladen hat, sieht dessen Werte erst nach dem nächsten Tick | `davAutoRun` | später erneut versuchen, solange der aktuelle Tick fehlt |
| „Ton am Countdown-Ende“ kann nicht mehr funktionieren: Die Option wartet auf das Ereignis `DOMNodeInserted`, das aktuelles Chromium nicht mehr auslöst (nachgemessen). Die Tondatei liegt zudem auf einer fremden `http://`-Adresse | Z. 4241 | Chris: reparieren. Auf den gemeinsamen Beobachter umstellen, kurzer eingebauter Ton |
| Tests decken Einstellungsseite und Spielseiten kaum ab | Testsatz | Schritt 0 |
