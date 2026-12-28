// Futtertierzucht: Rechner für die beste Startmenge, Kasten zum Einrichten nach oben.
(() => {
  const MERKER = "myr:geraet:zuchtrechner"; // zuletzt gewählt, nur auf diesem Gerät
  // Die Tabelle rechnet in Ticks. Auf dem Normalserver sind das Stunden, auf dem Speedserver nur 12 Minuten.
  const SPEED = Seite.server === "s";
  const spanne = (n) => (SPEED ? n + (n === 1 ? " Tick" : " Ticks") + " (" + Zeit.dauer(n * 720000).slice(0, -3) + " h)" : n + (n === 1 ? " Stunde" : " Stunden"));

  const wahl = () => {
    let w = null;
    try { w = JSON.parse(Manager.lies(MERKER, "null")); } catch { /* unlesbar: Vorgabe */ }
    const { stunden, sorte, groesse } = w || {};
    return { stunden: Number.isInteger(stunden) && stunden >= 1 && stunden <= 24 ? stunden : 8, sorte: Zucht.SORTEN.includes(sorte) ? sorte : Zucht.SORTEN[0], groesse: groesse === 400 ? 400 : 800 };
  };

  const CSS = `
.myr-zuchtrechner{display:inline-block;box-sizing:border-box;max-width:100%;margin:6px auto 12px;padding:8px 12px;border:1px solid var(--m-linie);border-radius:6px;background:var(--m-grund);color:var(--m-text);font-size:12px;line-height:1.5;text-align:left}
.myr-zuchtrechner>div{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 6px}
.myr-zuchtrechner>div:first-child{flex-wrap:nowrap}
.myr-zuchtrechner input[type=range]{flex:1 1 150px;width:150px;min-width:60px;margin:0;accent-color:var(--m-akzent)}
.myr-zuchtrechner .myr-fest{display:grid}
.myr-zuchtrechner .myr-fest>*,.myr-zuchtrechner .myr-fest::after{grid-area:1/1}
.myr-zuchtrechner .myr-fest::after{visibility:hidden;content:attr(data-laengster)}
.myr-zuchtrechner>.myr-fest{font-weight:bold}
.myr-zuchtrechner button,.myr-zuchtrechner select{margin:0;padding:4px 9px;border:1px solid var(--m-rand);border-radius:4px;background:var(--m-tief);color:var(--m-text);font:inherit;max-width:100%}
.myr-zuchtrechner button{appearance:none;cursor:pointer}
.myr-zuchtrechner button[aria-pressed=true]{background:var(--m-akzent);color:var(--m-auf-akzent);font-weight:bold}
.myr-zuchtrechner button.myr-frage{flex:none;width:20px;height:20px;padding:0;border-radius:50%;cursor:help}
.myr-zuchtrechner :focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
@media (max-width:959px){.myr-zuchtrechner{font-size:14px}.myr-zuchtrechner button,.myr-zuchtrechner select{min-height:42px}.myr-zuchtrechner select{font-size:16px}
 .myr-zuchtrechner input[type=range]{height:40px}.myr-zuchtrechner button.myr-frage{width:40px;height:40px;min-height:40px}}`;

  // Der längste mögliche Text liegt unsichtbar darunter: Regler und Kasten springen nicht mit der Stundenzahl.
  const fest = (teil, laengster) => Dom.bau("span", { class: "myr-fest", "data-laengster": laengster }, teil);

  Register.funktion({
    schluessel: "zucht_rechner",
    titel: "Zucht-Rechner", kurz: "beste Startmenge für 1 bis 24 Stunden",
    mehr: "Auf der Seite Futtertierzucht: Zeit, Futtertier und Behälter wählen, der Rechner nennt die günstigste Startmenge und den erwarteten Zuwachs aus einer festen Tabelle. Annahme: Die Box ist frisch versorgt (Status 100 %) und wird danach nicht mehr angefasst. "
      + "Auf dem Speedserver zählt er Ticks zu 12 Minuten. Die Auswahl merkt sich nur dieses Gerät.",
    reiter: "ameisenzimmer", gruppe: "Futtertierzucht", seiten: ["zucht"], alt: "eba_enable_zucht_rechner",
    erneut() {
      if (Dom.eins(".myr-zuchtrechner")) return;
      const titel = Dom.alle("h3").find((h) => /^Futtertierzucht/.test(Dom.text(h)));
      if (!titel) { Meldung.fehler("Zucht-Rechner", new Error("Überschrift nicht gefunden")); return; }
      Dom.stil("myr-zuchtrechner", CSS);
      const w = wahl(), dauer = Dom.bau("span"), ergebnis = Dom.bau("output");
      const zeichne = () => {
        dauer.textContent = "Optimum für " + spanne(w.stunden);
        regler.setAttribute("aria-valuetext", spanne(w.stunden));
        knoepfe.forEach((k) => k.setAttribute("aria-pressed", String(k.textContent === w.sorte)));
        const o = Zucht.optimum(w.sorte, w.groesse, w.stunden);
        ergebnis.textContent = o ? "Start: " + (o.von === o.bis ? o.von : o.von + "–" + o.bis) + " Tiere, erwarteter Zuwachs: +" + o.zuwachs : "keine Angabe";
      };
      const setze = (neu) => { Object.assign(w, neu); Manager.setze(MERKER, JSON.stringify(w)); zeichne(); };
      const regler = Dom.bau("input", { type: "range", min: 1, max: 24, step: 1, value: w.stunden, "aria-label": SPEED ? "Ticks" : "Stunden", oninput: () => setze({ stunden: Number(regler.value) }) });
      const knoepfe = Zucht.SORTEN.map((s) => Dom.bau("button", { type: "button", onclick: () => setze({ sorte: s }) }, s));
      const behaelter = Dom.bau("select", { "aria-label": "Behälter", onchange: () => setze({ groesse: Number(behaelter.value) }), value: w.groesse },
        Dom.bau("option", { value: 800 }, "groß (800 Tiere, 1 Regalplatz)"), Dom.bau("option", { value: 400 }, "klein (400 Tiere, 0,5 Regalplätze)"));
      const tipp = "Richtwert aus einer festen Tabelle: wie viele Tiere du aufstellen solltest, wenn du erst nach dieser Zeit wieder nachsiehst. Die Box gilt als frisch versorgt (Status 100 %) und wird danach nicht mehr angefasst. "
        + "„Versorgen“ ist kostenlos und setzt den Status auf 100 %. Bei einem Bereich ist jede Zahl daraus fast gleich gut.";
      titel.after(Dom.bau("div", { class: "myr-zucht-ort", style: "text-align:center" }, Dom.bau("div", { class: "myr-zuchtrechner" },
        Dom.bau("div", {}, fest(dauer, "Optimum für " + spanne(24)), regler, Ui.frage(tipp)), Dom.bau("div", {}, knoepfe), Dom.bau("div", {}, behaelter),
        fest(ergebnis, "Start: 268–281 Tiere, erwarteter Zuwachs: +458"))));
      zeichne();
    }
  });

  Register.funktion({
    schluessel: "zucht_oben",
    titel: "Futtertierzucht einrichten", kurz: "",
    mehr: "Schiebt den Kasten „neue Futtertierzucht einrichten“ nach ganz oben. Er erscheint nur, wenn noch Platz frei ist.",
    reiter: "oberflaeche", gruppe: "Formulare nach oben schieben", seiten: ["zucht"], alt: "eba_enable_food_move_form",
    erneut() {
      const kaesten = Dom.alle("div[id='shopitem']"), neu = kaesten.find((k) => Dom.text(k) === "neue Futtertierzucht einrichten");
      if (!neu || neu === kaesten[0]) return;
      const huelle = Dom.bau("div", { class: "myr-zucht-oben", "data-myr-huelle": true, style: "margin-bottom:7px" });
      kaesten[0].before(huelle);
      huelle.append(neu);
    }
  });
})();
