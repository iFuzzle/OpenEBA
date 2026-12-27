// Reiter "Info": Hinweise zum Wachstum, Herkunft der Daten und Dank.
const HilfeInfo = (() => {
  const { el } = Hilfe;
  const extern = (text, href) => Dom.bau("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
  function zeige(ziel) {
    ziel.append(
      Ui.karte("Hinweise zum Wachstum", Hilfe.liste([
        "**Über 75 %** Belegung von Nest oder Formicarium bremst das Wachstum (laut Spiel). Die Empfehlung hält bei 98 % der Höchstzahl nur 100 % ein, der Tooltip nennt die Grenze für 75 %.",
        "Hauptwachstumsphase: etwa **24–94 %** der Koloniegröße.",
        "Brut verbraucht nur Platz im **Nest**, nicht im Formicarium.",
        "Polygyne Arten: Arbeiterinnen = Basis + (Königinnen − 1) × Zuwachs (Normal- und Speedserver unterschiedlich); den Rechner gibt es in den Details der polygynen Arten."
      ]), el("p", "", Hilfe.tag("im Shop", "shop"), " die Art ist im Shop kaufbar"), el("p", "", Hilfe.tag("versteckt", "versteckt"), " versteckte Art; sie steht im Lexikon erst, nachdem man sie gefunden hat")),
      Hilfe.titel("Quelle und Dank"),
      el("p", "", "Die Inhalte stammen hauptsächlich aus der Community-Spielhilfe (Excel). Sie wurde um Daten aus dem Lexikon erweitert."),
      el("p", "", el("b", "", "Nicht vom Spielbetreiber:"), " Die Angaben können veraltet oder fehlerhaft sein. Karten, Baum und Summen berechnet Myrmidon selbst aus diesen Daten."),
      el("p", "", el("b", "", "Speziellen Dank an:")),
      Hilfe.liste([
        "Pepper (für das openEBA-Skript, aus dem Myrmidon entstanden ist)",
        "Benni93 / l3oodix (für den polygynen Zuwachs auf dem Speedserver)",
        "Arthuriel (für den Forschungsbaum)",
        "Mr_kokonut (Wachstum und Übersicht der Ameisen)",
        "brambob (für den Ankaufspreis der _Acromyrmex spec._)",
        [Dom.bau("a", { href: "https://www.eatenbyants.de/profil.php?id=101011" }, "Telas"), " (Mod und Korrektur der Formeln in der Spielhilfe)"],
        "seupai8969 (Discord) – hat Peppers Skript nach dem Serverumzug (ca. 2019) wieder lauffähig gemacht."
      ]),
      el("p", "", el("b", "", "Nützliche Links:")),
      Hilfe.liste([
        [extern("Discord", "https://discord.gg/Vy2kRC3")],
        [extern("Myrmidon auf GitHub", "https://www.github.com/ifuzzle/openEBA"), " von ", Dom.bau("a", { href: "https://www.eatenbyants.de/profil.php?id=2577" }, "iFuzzle")],
        ["Vorgänger: ", extern("openEBA-Userscript", "https://pastebin.com/raw/MZkjZPUW#.user.js"), " von Pepper (leider nicht mehr aktiv)"]
      ])
    );
  }
  return { zeige };
})();
