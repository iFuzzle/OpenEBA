# Ideen und Vormerkungen

Gesammelte Ideen für spätere Versionen (v35+), die noch nicht umgesetzt sind. Erledigtes steht im [CHANGELOG](CHANGELOG.md).

## Saison-Effekte (v35)

Der bestehende Schnee-Effekt (Option *Schnee*) bleibt eine eigene Option. Weitere jahreszeitliche Effekte sind nur nach Beobachtung des Spiels geplant.

- **Winter-Skin und Winter-Titelbilder: erledigt/gestrichen (Entscheidung vom 01.12.2026).** Das Spiel zeigt das Dezember-Titelbild jetzt selbst (`https://www.eatenbyants.de/img/winter/winter01.png` bis `winter27.png`, 27 Dateien); ein eigener Winter-Skin im Skript entfällt.
  Quelle der Liste: Spielerprofil https://www.eatenbyants.de/profil.php?id=39267
- **Vorlage für weitere Jahreszeiten** (Beobachtung im Spiel, Stand 01.12.2026):
  - Aufbau: Das Bild ist das erste Kind von `#header` (vor `<div id="status">`), ein `<img>` mit `float:left`, `padding-top:45px` und `padding-left:307px`. Die Angabe `position:absolut` im Original ist ein Tippfehler und wirkungslos; die Platzierung kommt von float und Padding.
  - Am 01.12. war es `winter01.png`. Dass die Nummer dem Tag des Monats entspricht, ist nur vermutet (ein Datenpunkt).
  - Handy: Die mobile CSS des Spiels blendet das Bild aus (`#header > img[src*="img/winter/"] { display: none; }`).
  - Für Ostern, Halloween usw. sind weiterhin keine Bilder bekannt (bekannt nur: Abzeichen `img/awards/osterei.png` und Futter `img/items/food_osterei.jpg`; geprüfte Namen in `BILDERSUCHE_GEPRUEFT.md`). Umgesetzt wird erst nach Beobachtung des Spiels zur jeweiligen Zeit.
- **Adventskalender:** Das Ameisenzimmer-Menü des Spiels hat seit Dezember 2026 die Kategorie „Adventskalender“ (`ameisenzimmer.php?cat=24`). Inhalt und Zeitraum sind unbekannt.
- Weitere Jahreszeiten (Frühling, Sommer, Herbst, Ostern) als Ideen offen (Ostern-Titelbilder nicht gefunden; Halloween gab es im Spiel nicht).

## Offen nach v34

- **Auswachsprognose:** dW/dt = r·W·b, r ≈ 0,0052/h bei Stufe 12, Bremse ab 81 %, Restzeit-Formeln; braucht noch Daten für Pheidole und Camponotus.
- **Verkaufserlös im Lager:** Erlös ≈ Punkte·(0,084 + 0,013·Grundpreis) für L. niger; offen: Skalierung mit der Koloniegröße, Einfluss des Nests.
- **Job-Anzeige Pizza/ASW im Menü** (Idee eines anderen Spielers); Variante ohne Hintergrundabruf: Angebot beim Besuch der Jobseite merken.
- **Fundorte aus eigenen Funden** (siehe unten, vertagt).
- **Polygynie-Zuwachs auf dem Speedserver** (siehe unten, vertagt).
- **Fehlende Forschungsbilder:** Bildersuche-Kandidaten im Spiel prüfen.
- **Bildersuche entfernen?** Entscheidung offen (derzeit versteckt, nur per Konsole einblendbar).
- **Profil-Blättern (Links und Q/E):** Beibehalten vom Nutzer noch zu bestätigen.
- **Saison-Effekte** für Ostern, Halloween usw. erst nach Beobachtung des Spiels (siehe oben); Winter-Skin gestrichen, das Spiel zeigt das Bild selbst.
- **Unbekannte Spieldaten:** Weihnachtsmann-Job, Brut-Platzbedarf, Speed-Abzeichen ab Stufe 5.
- **Bekannt:** Plakatjobs (Werbeplakate kleben) lassen sich stapeln (laut Nutzer, Stand 29.11.2026; Zahlen, Dauer und Lohn dazu unbekannt).

## Bilder

- Für noch nicht erforschte oder entdeckte Arten nutzt das Spiel `https://www.eatenbyants.de/img/lexikon/notfindable.jpg`.
- Manche Arten haben keine größeren Stufenbilder (z. B. Pheidologeton diversus: `Pheidologeton_diversus2.jpg` auch bei 8 Königinnen und 275.000 Arbeiterinnen).
- Die Stufenbilder aller 35 Arten sind vollständig bekannt (Stufen-Scan abgeschlossen, Ergebnis in `ebaShAntImgs` und `BILDERSUCHE_GEPRUEFT.md`).
