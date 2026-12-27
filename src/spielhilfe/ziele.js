// Reiter "Ziele & Bonus": was ein Ziel insgesamt kostet und bis wann sich der Forschungsbonus lohnt.
const HilfeZiele = (() => {
  const { el, euro, dauer } = Hilfe;
  const KLO = 4, REGALE = 2.5; // Stundenlohn zum Vergleich

  const tabelle = (kopf, zeilen) => el("div", "myr-rolle", el("table", "myr-tabelle", el("thead", "", el("tr", "", kopf.map((k, i) => el("th", i ? "myr-zahl" : "", k)))), el("tbody", "", zeilen)));
  const zeile = (klasse, erste, ...rest) => el("tr", klasse, el("td", "", erste), rest.map((r) => (r instanceof Node ? r : el("td", "myr-zahl", r))));

  function ziel1([name, teile]) {
    const summe = { kosten: 0, minuten: 0 };
    const zeilen = teile.map(([id, bis, dazu]) => {
      const s = Forschung.summe(id, bis);
      summe.kosten += s.kosten; summe.minuten += s.minuten;
      return zeile("", [Forschung.zweig(id).name, dazu && el("div", "myr-klein", dazu)], String(bis), euro(s.kosten), dauer(s.minuten));
    });
    return Ui.karte(name, tabelle(["Zweig", "Stufe", "Kosten", "Dauer"], [...zeilen, zeile("myr-summe", "Gesamt", "", euro(summe.kosten), dauer(summe.minuten))]));
  }

  function zeige(ziel) {
    const basis = Forschung.BONUS_BASIS, spart = basis * 0.05;
    ziel.append(
      Hilfe.absatz("Was man für bestimmte Ziele insgesamt erforschen muss (Summen der Zweige bis zur genannten Stufe)."),
      Hilfe.karten(Forschung.ZIELE.map(ziel1)),
      Hilfe.titel("Forschungsbonus: Lerne von den Ameisen"),
      Hilfe.absatz("Bis zu welcher Stufe lohnt der Forschungsbonus? Das hängt davon ab, wie viel schon erforscht ist: mehr erforscht = weniger zu sparen. Mit der Voraussetzung _Ameisen finden und bestimmen_ Stufe 7 und dem nicht erforschten Zweig bleiben maximale Forschungskosten von **"
        + euro(basis) + "**. 5 % Ersparnis je Stufe = **" + euro(spart) + "**. **Netto** = Ersparnis der Stufe minus ihre Kosten. Gelb: Verdienst, wenn man die Forschungszeit stattdessen mit Kloputzen (4 €/h) bzw. Regale einräumen (20 € je 8 h) verbringt (Normalserver-Dauer)."),
      tabelle(["St.", "Kosten", "Dauer", "Ersparnis gesamt", "Netto je Stufe", "Klo (4 €/h)", "Regale (2,50 €/h)"], Forschung.zweig("bonus").stufen.map((s, i) => {
        const netto = spart - s.kosten, klo = s.minuten / 60 * KLO;
        return zeile(netto < klo ? "myr-verlust" : "", String(i + 1), euro(s.kosten), dauer(s.minuten), euro(spart * (i + 1)),
          el("td", "myr-zahl " + (netto < 0 ? "myr-schlecht" : "myr-gut"), euro(netto)), el("td", "myr-zahl myr-merk", euro(klo)), el("td", "myr-zahl myr-merk", euro(s.minuten / 60 * REGALE)));
      })),
      Hilfe.absatz("**Fazit:** Die letzte Stufe Forschungsbonus ist ein finanzielles Verlustgeschäft, wenn man bereits andere Zweige erforscht hat und die Zeit alternativ mit Kloputzen und Regalauffüllen (nachts) verbringt. Rot markierte Zeilen: Der Netto-Gewinn liegt unter dem Verdienst durch den Klo-Job.")
    );
  }
  return { zeige };
})();
