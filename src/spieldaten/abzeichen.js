// Abzeichen und Symbole im Spielerprofil.
const Abzeichen = (() => {
  // Bilder unter /img/awards/, mehrere durch Leerzeichen getrennt (Gold, Silber, Bronze); mit / am Anfang ab /img/
  const GELD = "money_gold.png money_silver.png money_bronze.png";
  const GRUPPEN = [
    ["Kolonien", "", [
      ["ausgewachsene <Art>-Kolonie", "award_star_gold_1.png", "Je Art einmal, dauerhaft; zählt in der Sammlung als erledigt."],
      ["Größenrekord", "award_star_gold_3.png award_star_silver_3.png award_star_bronze_3.png", "Größte aktuelle Kolonie einer Art (Platz 1–3)."]
    ], "Der Größenrekord richtet sich nach der aktuellen Größe und wandert zu anderen Spielern, wenn du die Kolonie einlagerst oder sie überholt wird (Wanderpokal)."],
    ["Top 3 der Statistik", "Gold, Silber und Bronze für Platz 1–3 unter Statistik → Top 3. Auch diese Abzeichen wandern.", [
      ["Pizzaboten", "Pizza_gold_icon.png Pizza_silber_icon.png Pizza_bronze_icon.png", ""],
      ["Kloputzer", "toliette_gold_icon.png toliette_silber_icon.png toliette_bronze_icon.png", ""],
      ["Regaleinräumer", "1_palette_gold_icon.png 2_palette_silber_icon.png 3_palette_bronze_icon.png", ""],
      ["Ameisensortierer (Museumsjob)", "1_mikroskop_gold_icon.png 2_mikroskop_silber_icon.png 3_mikroskop_bronze_icon.png", ""],
      ["Exkursionsleiter", "flasche_gold.png flasche_silver.png flasche_bronze.png", ""],
      ["fleißigste Arbeiter", GELD, ""],
      ["Verkäufer in den Kleinanzeigen", GELD, ""],
      ["Lieferanten vom Ameisenshop", GELD, ""],
      ["Ameisensammler", "ameisen_gold_icon.png ameisen_silber_icon.png ameisen_bronze_icon.png", ""],
      ["Futtertiersammler", "bug_gold.png bug_silver.png bug_bronze.png", ""],
      ["Blättersammler", "blatt_gold.png blatt_silver.png blatt_bronze.png", ""],
      ["Samensammler", "samen_gold.png samen_silver.png samen_bronze.png", ""]
    ], ""],
    ["ASW", "", [
      ["Platz 1–3 in der ASW-Statistik", "award_asw_gold.png award_asw_silver.png award_asw_bronze.png", ""],
      ["Platz 1–3 in der ASW-Statistik des letzten Monats", "award_aswmonhtly_gold.png award_aswmonhtly_silver.png award_aswmonhtly_bronze.png", ""]
    ], ""],
    ["Sonstige", "", [
      ["bei den Eltern ausgezogen", "house_schuppen.png house_silver.png house_bronze.png house_gold.png house_schloss.png", "Das Bild hängt von der Wohnung ab."],
      ["Gabelstaplerschein bestanden", "forklift.png", ""],
      ["Marsameise gefunden", "marsameise.png", "„als N. gefunden am <Datum>“."],
      ["Ostereiersuche", "osterei.png", "Platzierung bei den Events 2009–2013."],
      ["Speedserver-Medaillen", "speed1.png speed2.png speed3.png speed4.png", "Teilnahme an Speedserver-Events, Stufen 1–4."],
      ["Sponsor", "Sponsor_gold.png Sponsor_silver.png Sponsor_bronze.png", "Frühere finanzielle Unterstützung des Spiels."]
    ], ""],
    ["Profil-Symbole", "Keine Abzeichen, sondern Symbole im Profil hinter dem Spielernamen.", [
      ["gesperrter Spieler", "/icon_gesperrt.png", ""],
      ["Urlaubsmodus", "/icon_urlaub.png", "Die Kolonien entwickeln sich in dieser Zeit nicht weiter."]
    ], ""]
  ];
  // [{ titel, vorher, nachher, abzeichen: [{ name, bilder: [Pfad], text }] }]
  const alle = () => GRUPPEN.map(([titel, vorher, liste, nachher]) => ({ titel, vorher, nachher,
    abzeichen: liste.map(([name, bilder, text]) => ({ name, text, bilder: bilder.split(" ").map((b) => "/img" + (b[0] === "/" ? b : "/awards/" + b)) })) }));
  return { alle };
})();
