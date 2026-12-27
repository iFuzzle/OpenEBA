// Statusdienst neben der Dauer-Instanz: nimmt Kennzahlen an, aus denen die Überwachung Alarm schlägt. Ohne Token wird nichts gesendet.
// Schlüssel: a-z0-9_.- bis 40 Zeichen; Wert: Zahl oder Text bis 64 Zeichen.
const Dienst = (() => {
  const TOKEN = "myr:geraet:helfer_token", STAND = "myr:geraet:helfer_dienst", ADRESSE = "http://status:8080/m";
  const eingerichtet = () => Manager.lies(TOKEN, "") !== "";
  const setzeToken = (t) => (t ? Manager.setze(TOKEN, t) : Manager.loesche(TOKEN));

  // Wird nie abgelehnt: Fällt der Dienst aus, läuft der Helfer weiter. Dass Meldungen fehlen, merkt die Überwachung selbst.
  const melde = async (werte) => {
    if (!eingerichtet()) return;
    let text = "angekommen";
    try {
      const r = await Manager.anfrage({ methode: "POST", url: ADRESSE, zeit: 5000, fremd: true, umleitung: "manual", koerper: JSON.stringify({ metrics: werte }),
        kopf: { "Content-Type": "application/json", Authorization: "Bearer " + Manager.lies(TOKEN, "") } });
      if (r.status < 200 || r.status >= 300) text = "abgelehnt (HTTP " + r.status + ")";
    } catch { text = "nicht erreichbar"; }
    Manager.setze(STAND, Math.round(Zeit.jetzt()) + "|" + text);
  };
  const zustand = () => {
    const [zeit, text] = String(Manager.lies(STAND, "")).split("|");
    return !eingerichtet() ? "kein Token, es wird nichts gemeldet" : text ? "letzte Meldung " + Zeit.kurz(Number(zeit)) + " " + text : "noch keine Meldung";
  };
  return { melde, zustand, setzeToken, eingerichtet };
})();
