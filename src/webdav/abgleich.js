// Option „abgleich“: Eingabefelder, Knöpfe und der Lauf je Tick.
(() => {
  const feld = () => {
    const z = Abgleich.zugang(), warnung = Ui.hinweis("Achtung: http:// überträgt Benutzer und Passwort unverschlüsselt. Besser eine Adresse mit https verwenden.", "schlecht");
    const warne = () => { warnung.hidden = !/^\s*http:/i.test(Abgleich.zugang().url); };
    const url = Ui.feld({ titel: "Ordner-URL", wert: z.url, hilfe: "Beispiele unter „Einrichten“", beim: (w) => { Abgleich.setzeZugang({ url: w.trim() }); warne(); } });
    // Die Adressen sind lang
    url.style.width = Dom.eins("input", url).style.width = "100%";
    const benutzer = Ui.feld({ titel: "Benutzer", wert: z.benutzer, hilfe: "oder Freigabe-Token", beim: (w) => Abgleich.setzeZugang({ benutzer: w.trim() }) });

    // Das gespeicherte Passwort kommt nie auf die Seite: Dort könnten es andere Skripte lesen
    let bisher = z.passwort;
    const passwort = Ui.feld({ titel: "Passwort", art: "passwort", beim: (w) => Abgleich.setzeZugang({ passwort: w || bisher }) }), eingabe = Dom.eins("input", passwort);
    eingabe.setAttribute("autocomplete", "new-password");
    const leere = () => { bisher = Abgleich.zugang().passwort; eingabe.value = ""; eingabe.placeholder = bisher ? "gespeichert, leer lassen" : ""; };
    eingabe.addEventListener("change", leere);
    leere();

    const antwort = Dom.bau("p", { role: "status" }), stand = Dom.bau("p", { class: "myr-leise" });
    const sage = (text, art) => { antwort.textContent = text; antwort.className = art ? "myr-" + art : ""; };
    const zeigeStand = () => { stand.textContent = "Stand: " + Abgleich.zustand().text; };
    const FARBE = { ok: "gut", teilweise: "warn", besetzt: "warn", fehler: "schlecht" };
    const mitKnopf = (text, anfang, fn, wahl) => {
      const k = Ui.knopf(text, async () => {
        knoepfe.forEach((x) => { x.disabled = true; });
        sage(anfang);
        try { const e = await fn(); sage(e.text, FARBE[e.art]); } finally { knoepfe.forEach((x) => { x.disabled = false; }); zeigeStand(); }
      }, wahl);
      return k;
    };
    const kilobyte = (n) => Format.ganz(Math.ceil(n / 1000)) + " kB";
    const testen = mitKnopf("Verbindung testen", "Teste …", Abgleich.teste);
    const abgleichen = mitKnopf("Jetzt abgleichen", "Gleiche ab …", async () => {
      const e = await Abgleich.starte({ manuell: true, fortschritt: (n, von) => sage("Gleiche ab … Monatsblatt " + n + " von " + von) });
      return e.art === "ok" ? { ...e, text: "Fertig: " + e.anfragen + " Anfragen, " + kilobyte(e.empfangen) + " geholt, " + kilobyte(e.gesendet) + " hochgeladen." } : e;
    }, { art: "haupt" });
    const platz = Dom.bau("div", {});
    const loeschen = Ui.knopf("Zugangsdaten löschen", () => platz.replaceChildren(Ui.nachfrage({
      inhalt: "Ordner-URL, Benutzer und Passwort auf diesem Gerät löschen? Die aufgezeichneten Daten bleiben hier und im Ordner erhalten.", ja: "Löschen", art: "ernst",
      beim: () => {
        Abgleich.vergissZugang();
        [url, benutzer].forEach((f) => { Dom.eins("input", f).value = ""; });
        leere(); warne(); zeigeStand();
        sage("Zugangsdaten gelöscht.");
      }
    })));
    const knoepfe = [testen, abgleichen, loeschen];

    const einrichten = Ui.klappe("Einrichten", Dom.bau("div", {},
      Dom.bau("p", {}, "Am besten in der Nextcloud einen neuen, leeren Ordner „Myrmidon“ anlegen und ihn per Link freigeben, mit Passwort und der Erlaubnis zum Hochladen und Bearbeiten. "
        + "Mit diesem Zugang kommt man nur an diesen einen Ordner. Benutzer ist dann der letzte Teil des Links, die Ordner-URL lautet:"),
      Dom.bau("p", {}, Dom.bau("code", {}, "https://<Server>/public.php/webdav/")),
      Dom.bau("p", {}, "Oder ein eigener Nutzer mit App-Passwort:"),
      Dom.bau("p", {}, Dom.bau("code", {}, "https://<Server>/remote.php/dav/files/<Nutzer>/Myrmidon/")),
      Dom.bau("p", {}, "Nicht den Ordner des alten openEBA verwenden. Beim ersten Test fragt der Skript-Manager, ob Myrmidon den Server erreichen darf.")), { offen: !z.url });

    warne(); zeigeStand();
    return Dom.bau("div", {}, einrichten, url, benutzer, passwort, warnung,
      Ui.schalter("Futter mit abgleichen", z.futter, (an) => Abgleich.setzeZugang({ futter: an }), { kurz: "größter Teil der Daten" }),
      Ui.schalter("Markierungen mit abgleichen", z.marken, (an) => Abgleich.setzeZugang({ marken: an }), { kurz: "Kolonien und gesuchte Arten" }),
      Dom.bau("div", { class: "myr-leiste" }, knoepfe), platz, antwort, stand,
      Dom.bau("p", { class: "myr-leise" }, "Die Zugangsdaten bleiben auf diesem Gerät, stehen aber unverschlüsselt im Speicher des Skript-Managers. In die Sicherung kommen sie nie."));
  };

  Register.funktion({
    schluessel: "abgleich", titel: "WebDAV / Nextcloud", kurz: "einmal je Tick, bei Bedarf öfter",
    mehr: "Myrmidon legt seine Aufzeichnungen in einen eigenen WebDAV-Ordner und mischt sie mit denen deiner anderen Geräte. Dabei geht auf keinem Gerät etwas verloren, auch wenn zwei gleichzeitig schreiben. "
      + "Abgeglichen wird immer der Server, auf dem du gerade spielst. Von selbst läuft der Abgleich erst, wenn auf diesem Gerät einmal „Verbindung testen“ oder „Jetzt abgleichen“ geklappt hat. "
      + "Zeichnet ein anderes Gerät für dich auf und fehlen seine Werte aus dem laufenden Tick noch, schaut Myrmidon alle fünf Minuten nach, höchstens sechsmal je Tick (Speedserver zweimal). "
      + "Optionen, Eingabefelder, Notizen und Zugangsdaten werden nie übertragen.",
    reiter: "daten", gruppe: "Zwischen Geräten abgleichen",
    feld, zustand: () => Abgleich.zustand(), seiten: "*", rang: 95, alt: "eba_enable_webdav_sync",
    start: () => { Abgleich.vonSelbst().catch((err) => Meldung.fehler("Abgleich mit dem eigenen Ordner", err)); }
  });
})();
