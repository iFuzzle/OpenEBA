// Der einzige sichtbare Teil: ein Dialog über das Menü des Skript-Managers und eine kleine Plakette unten links.
const Dialog = (() => {
  const CSS = `#myr-helfer,#myr-plakette{box-sizing:border-box;position:fixed;z-index:99998;background:#0e2415;color:#e6f5ea;border:1px solid #2a6a3a;font:14px/1.45 sans-serif;text-align:left}
#myr-helfer{inset:16px 0 auto;margin:0 auto;width:min(560px,calc(100vw - 16px));max-height:calc(100vh - 32px);overflow:auto;padding:12px 16px;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,.5)}
#myr-plakette{left:8px;bottom:8px;padding:3px 8px;border-radius:6px;font-size:12px;cursor:pointer}
#myr-plakette.myr-warn,#myr-helfer .myr-warn{color:#ffd37a}
#myr-helfer h2{margin:0 0 8px;font-size:17px;color:inherit}
#myr-helfer h3{margin:12px 0 4px;font-size:14px;color:#9cc9a8}
#myr-helfer p{margin:6px 0}
#myr-helfer label{display:block;margin:6px 0}
#myr-helfer input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;padding:5px;background:#0b1c11;color:inherit;border:1px solid #4d9a60;border-radius:4px;font:inherit}
#myr-helfer button{margin:4px 6px 4px 0;padding:5px 10px;background:#1c4a29;color:inherit;border:1px solid #4d9a60;border-radius:4px;font:inherit;cursor:pointer}
#myr-helfer button:disabled{opacity:.5}
#myr-helfer ul{margin:0;padding:0;list-style:none;font-size:13px}`;
  let kasten = null, plakette = null, zeichne = () => {};

  const zeile = (t) => Zeit.kurz(t.nr * 60000) + ": " + (!t.fehlt ? "kein Durchlauf" : (t.fehlt.length ? "fehlt: " + t.fehlt.join(", ") : "vollständig") + " (" + t.abrufe + " Abrufe)");
  const gut = (t) => !!t.fehlt && !t.fehlt.length;

  const zeigePlakette = () => {
    if (!Durchlauf.an()) { Dom.weg(plakette); plakette = null; return; }
    const [jetzt, davor] = Durchlauf.verlauf(2), t = jetzt && jetzt.fehlt ? jetzt : davor;
    if (!plakette) {
      Dom.stil("myr-helfer-stil", CSS);
      plakette = Dom.bau("button", { type: "button", id: "myr-plakette", onclick: oeffne });
    }
    if (!plakette.isConnected) document.body.append(plakette);
    plakette.textContent = "Helfer · " + (t ? zeile(t) : "noch kein Durchlauf");
    plakette.className = t && gut(t) ? "" : "myr-warn";
  };

  const schliesse = () => { Dom.weg(kasten); kasten = null; zeichne = () => {}; };
  const oeffne = () => {
    schliesse();
    Dom.stil("myr-helfer-stil", CSS);
    const z = Abgleich.zugang();
    const feld = (titel, attr, beim) => { const e = Dom.bau("input", { autocomplete: "off", ...attr }); e.addEventListener("change", () => beim(e)); return [Dom.bau("label", {}, titel, e), e]; };
    // Gespeicherte Geheimnisse kommen nie auf die Seite: Dort könnten es andere Skripte lesen
    const geheim = (titel, da, setze) => {
      const [label, e] = feld(titel, { type: "password", autocomplete: "new-password" }, () => { if (e.value) setze(e.value); leere(); });
      const leere = () => { e.value = ""; e.placeholder = da() ? "gespeichert, leer lassen" : ""; };
      leere();
      return [label, leere];
    };
    const [adresse, eAdresse] = feld("Ordner-URL (derselbe Ordner wie in Myrmidon)", { type: "text", value: z.url }, (e) => Abgleich.setzeZugang({ url: e.value.trim() }));
    const [benutzer, eBenutzer] = feld("Benutzer oder Freigabe-Token", { type: "text", value: z.benutzer }, (e) => Abgleich.setzeZugang({ benutzer: e.value.trim() }));
    const [passwort, leerePasswort] = geheim("Passwort", () => Abgleich.zugang().passwort, (w) => Abgleich.setzeZugang({ passwort: w }));
    const [token, leereToken] = geheim("Token des Statusdienstes (freiwillig)", Dienst.eingerichtet, (w) => Dienst.setzeToken(w.trim()));

    const antwort = Dom.bau("p", { role: "status" }), stand = Dom.bau("div", {});
    const knopf = (text, fn) => Dom.bau("button", { type: "button", onclick: fn }, text);
    const arbeit = (text, anfang, fn) => {
      const k = knopf(text, async () => {
        k.disabled = true;
        antwort.textContent = anfang;
        try { antwort.textContent = await fn(); } catch (err) { Meldung.fehler(text, err); antwort.textContent = "Unerwarteter Fehler im Skript."; } finally { k.disabled = false; zeichne(); zeigePlakette(); }
      });
      return k;
    };
    const schalter = Dom.bau("input", { type: "checkbox", checked: Durchlauf.an() });
    schalter.addEventListener("change", () => { Durchlauf.setzeAn(schalter.checked); zeichne(); zeigePlakette(); });

    zeichne = () => {
      const offen = Spielweit.offen().length, fehler = Meldung.liste();
      stand.replaceChildren(Dom.bau("h3", {}, "Letzte Durchläufe"),
        Dom.bau("ul", {}, Durchlauf.verlauf(12).map((t) => Dom.bau("li", { class: gut(t) ? null : "myr-warn" }, zeile(t)))),
        Dom.bau("p", {}, "Abgleich: " + Abgleich.zustand().text), Dom.bau("p", {}, "Spielweite Daten: " + (offen ? offen + (offen === 1 ? " Tag" : " Tage") + " noch nicht vollständig hochgeladen" : "alles hochgeladen")),
        Dom.bau("p", {}, "Statusdienst: " + Dienst.zustand()),
        fehler.length ? Dom.bau("p", { class: "myr-warn" }, "Fehler dieser Sitzung: " + fehler.map((f) => f.wo + (f.anzahl > 1 ? " (" + f.anzahl + "×)" : "")).join("; ")) : "");
    };
    kasten = Dom.bau("div", { id: "myr-helfer", role: "dialog", "aria-label": "Myrmidon-Helfer" }, Dom.bau("h2", {}, "Myrmidon-Helfer " + Manager.version),
      Dom.bau("label", {}, schalter, " Eingeschaltet"),
      Dom.bau("p", {}, "Holt jeden Tick im Hintergrund alles, was Myrmidon aufzeichnet, dazu die Rangliste, und gleicht es ab. Nur auf einer dauerhaft laufenden Instanz einschalten, nicht auf PC und Handy."),
      adresse, benutzer, passwort, token,
      arbeit("Verbindung testen", "Teste …", async () => (await Abgleich.teste()).text + (/^\s*http:/i.test(Abgleich.zugang().url) ? " Achtung: http:// überträgt das Passwort unverschlüsselt." : "")),
      arbeit("Jetzt durchlaufen", "Läuft …", () => (Durchlauf.an() ? Durchlauf.jetzt() : "Bitte zuerst einschalten.")),
      knopf("Zugangsdaten löschen", () => {
        Abgleich.vergissZugang(); Spielweit.vergissZugang(); Dienst.setzeToken("");
        eAdresse.value = eBenutzer.value = "";
        leerePasswort(); leereToken(); zeichne();
        antwort.textContent = "Zugangsdaten gelöscht.";
      }),
      knopf("Schließen", schliesse), antwort, stand);
    zeichne();
    document.body.append(kasten);
  };

  // Nach jedem Nachsehen des Durchlaufs
  const frischeAuf = () => { zeigePlakette(); zeichne(); };
  return { oeffne, frischeAuf };
})();
