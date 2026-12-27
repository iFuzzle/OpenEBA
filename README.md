# Myrmidon

Erweiterungen für das Browserspiel [EatenByAnts](https://eatenbyants.de) als Userskript: mehr Übersicht bei Kolonien, Kleinanzeigen und Nachrichten, eigene Verläufe mit Diagrammen und eine Spielhilfe.

Myrmidon ist der Nachfolger von openEBA, neu geschrieben als eigenes Skript mit eigenem Speicher. Das bisherige openEBA (`OpenEBA.js`) bleibt verfügbar, seine Beschreibung steht in [OPENEBA.md](OPENEBA.md).

> **Noch nicht freigegeben.** Myrmidon wird im Branch `Refactor` entwickelt. Bis zur Version 2.0.0 kann sich alles ändern.

## Installieren

1. [Tampermonkey](https://www.tampermonkey.net/) im Browser installieren.
2. [Myrmidon.user.js](https://raw.githubusercontent.com/iFuzzle/OpenEBA/refs/heads/Refactor/Myrmidon.user.js) öffnen, Tampermonkey bietet die Installation an.
3. Im Spiel steht jetzt links im Menü der Block **Myrmidon**. Auf Seiten ohne linkes Menü ist er eine Leiste oben im Inhalt.
4. Unter **Einstellungen** einschalten, was du haben willst. Ab Werk ist alles aus. „Grundausstattung …“ schaltet die nützlichsten Funktionen auf einmal ein und zeigt vorher, welche.

Benutzt du noch openEBA, schalte es in Tampermonkey aus, bevor du Myrmidon benutzt. Laufen beide zugleich, erscheint ein Hinweis.

## Von openEBA umsteigen

Mitgenommen werden Einstellungen, Listen, Notizen und alle Verläufe, für Normal- und Speedserver getrennt.

1. **openEBA auf 35.16 oder neuer bringen.** Steht oben auf seiner Einstellungsseite (Statistik → *openEBA*) eine ältere Version, [OpenEBA.js](https://raw.githubusercontent.com/iFuzzle/OpenEBA/refs/heads/main/OpenEBA.js) öffnen und aktualisieren. Die Daten bleiben erhalten.
2. **Exportieren.** Auf derselben Seite *Exportieren* drücken und die Datei speichern.
3. **Umwandeln.** [umwandler.html](werkzeuge/umwandler.html) herunterladen (Knopf „Download raw file“) und die Datei mit einem Doppelklick öffnen. Dort die Exportdatei auswählen. Die Seite rechnet nur in deinem Browser und verschickt nichts. Heraus kommt eine Datei für Myrmidon.
4. **Importieren.** In Myrmidon unter Einstellungen → Daten → *Datei importieren …* diese Datei wählen. Vor dem Übernehmen siehst du, was sie enthält.
5. **openEBA ausschalten,** aber nicht löschen. Willst du zurück, schaltest du es wieder ein. Es fehlt dann nur die Zeit seit dem Wechsel.

Die Zugangsdaten für WebDAV stehen nicht im Export und müssen neu eingetragen werden, mit einem **neuen, leeren Ordner**. Ein Ordner mit Daten von openEBA wird abgelehnt.

## Sichern und auf ein anderes Gerät übertragen

Einstellungen → Daten:

- **Als Datei speichern** oder **Kopieren** sichert Aufzeichnungen, Einstellungen, Listen und Notizen.
- **Datei importieren …** oder der eingefügte Text spielt sie wieder ein. Verläufe werden zusammengeführt, dabei geht nichts verloren. Einstellungen werden ersetzt. Dieselbe Datei zweimal zu importieren ändert nichts.
- Zugangsdaten sind nie enthalten.

Am besten vor jedem Update einmal sichern.

## Funktionen

Alles lässt sich einzeln schalten. Das **?** neben jeder Option erklärt sie, Marken zeigen, ob sie zusätzliche Abrufe braucht oder Daten speichert.

| Reiter | Was es gibt |
|---|---|
| **Ameisenzimmer** | Höchstpunkte und Zuwachs, Auswachszustand, seit wann eine Kolonie steht, Ausbruchschutz und genauer Hunger in der Übersicht, höchstens nötige Behausung, Kolonien markieren, Tastatur, Zucht-Rechner, Inventar im Menü, übersichtlicheres Lager |
| **Markt** | Ankaufspreise im Menü mit Minimum und Maximum, Kleinanzeigen filtern und zusammenfassen, Preise und Mengen fürs nächste Angebot merken |
| **Aktionen** | Stundenlohn und Endzeit, findbare und gesuchte Arten, ältere Suchergebnisse, Forschungsstufen merken, Ton am Ende einer Aktion, kein automatisches Neuladen |
| **Spieler** | Nachrichten zusammenfassen und filtern, durch Profile blättern, lesbare Statistik |
| **Daten** | Aufzeichnen je Tick (Kolonien, Futter, Lager, Preise, Zucht, Geld und Punkte), Verlauf mit Diagrammen, Abgleich zwischen Geräten, Sichern, Kolonie umziehen, Löschen |
| **Oberfläche** | Modernes Aussehen, Formulare nach oben, eigene Links, Notizblock, Spielhilfe |

**Kolonie umziehen:** Stellst du eine eingelagerte Kolonie wieder auf, bekommt sie vom Spiel eine neue, größere Nummer. Einstellungen → Daten → *Kolonie umziehen* hängt den alten Verlauf an die neue Nummer.

**Spielhilfe:** Die Angaben stammen überwiegend aus der Community und nicht vom Spielbetreiber.

## Abgleich zwischen Geräten

Mit einem eigenen WebDAV-Ordner, zum Beispiel in einer Nextcloud, haben alle Geräte dieselben Verläufe.

1. In der Nextcloud einen **neuen, leeren Ordner** „Myrmidon“ anlegen.
2. Zugang wählen:
   - **Empfohlen:** den Ordner per Link freigeben, mit Passwort und der Erlaubnis zum Hochladen und Bearbeiten. Ordner-URL ist `https://<Server>/public.php/webdav/`, Benutzer ist der letzte Teil des Links.
   - Oder ein eigener Nextcloud-Nutzer mit App-Passwort: `https://<Server>/remote.php/dav/files/<Nutzer>/Myrmidon/`.
   - **Nicht** das eigene Hauptkonto: Dessen App-Passwort öffnet alle Dateien.
3. Einstellungen → Daten → *WebDAV / Nextcloud* einschalten, Zugang eintragen, **Verbindung testen**. Tampermonkey fragt einmal, ob Myrmidon den Server erreichen darf: *Immer erlauben*. Das ist auf jedem Gerät einmal nötig.

Gut zu wissen:

- Abgeglichen wird immer der Server, auf dem du gerade spielst. Von selbst läuft der Abgleich einmal je Tick, bei Bedarf öfter, und erst, wenn auf dem Gerät ein Test geklappt hat.
- Schreiben zwei Geräte zugleich, werden ihre Daten zusammengeführt. Nichts wird blind überschrieben.
- Einzelne gelöschte Zeilen und vergessene Kolonien verschwinden auf allen Geräten. Leerst du dagegen unter „Löschen“ nur dieses Gerät, holt der nächste Abgleich alles wieder zurück.
- Einstellungen, Listen und Notizen werden nie übertragen. Markierungen und gesuchte Arten nur mit dem eigenen Haken.
- Die Zugangsdaten liegen **unverschlüsselt** im Speicher des Skript-Managers, auch in dessen Sicherungen. Deshalb die Freigabe mit kleinem Wirkungskreis.
- Lehnt der Server die Anmeldung ab oder ist er voll, ruht der Abgleich, bis ein Test wieder klappt.

## Daten und Datenschutz

- Alles liegt im Speicher deines Skript-Managers. Ohne Abgleich verlässt nichts den Browser.
- Myrmidon spricht nur mit dem Spiel und, wenn eingeschaltet, mit deinem eigenen Ordner. Es lädt keine fremden Skripte, Schriften, Bilder oder Töne.
- Zusätzliche Abrufe beim Spiel laufen einzeln nacheinander und höchstens einmal je Tick. Welche Option welche braucht, steht an der Option.
- Normal- und Speedserver sind vollständig getrennt.
- Zeiten folgen der Uhr des Spiels, nicht der des Geräts.

## Wenn etwas nicht klappt

Kann Myrmidon eine Stelle der Seite nicht lesen, lässt es sie aus und meldet das unten rechts. Die übrigen Funktionen laufen weiter. Hinter „mehr“ steht der technische Text zum Kopieren. Fehler bitte als [Issue](https://github.com/iFuzzle/OpenEBA/issues) melden, ohne Zugangsdaten und ohne Namen anderer Spieler.

## Myrmidon-Helfer

`Myrmidon-Helfer.user.js` ist ein zweites Skript für einen Browser, der **dauerhaft läuft**, zum Beispiel auf einem eigenen Server. Es holt jeden Tick vollständig, egal welche Seite offen ist, und legt alles in denselben WebDAV-Ordner. PC und Handy lesen dann nur noch mit. Auf normalen Geräten bringt es nichts und macht unnötige Abrufe. Es ist nach der Installation ausgeschaltet, eingerichtet wird es über das Menü des Skript-Managers.

## Entwicklung

Quelltext in `src/`, gebaut wird mit `node bauen.js` ohne weitere Pakete. Wie man eine Funktion hinzufügt: [ANLEITUNG.md](ANLEITUNG.md). Änderungen: [CHANGELOG.md](CHANGELOG.md).

Myrmidon beruht auf dem openEBA-Userskript von Pepper, das zuvor von &lt;?> angepasst wurde ([Ausgangsfassung](https://pastebin.com/raw/MZkjZPUW#.user.js)).
