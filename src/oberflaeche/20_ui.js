// Bausteine für alle eigenen Seiten. Jeder Aufruf gibt ein Element zurück; Inhalte sind Text oder Elemente, nie HTML.
const Ui = (() => {
  const klasse = (grund, art) => grund + (art ? " myr-" + art : "");

  const knopf = (text, fn, { art, aus } = {}) => {
    const k = Dom.bau("button", { type: "button", class: klasse("myr-knopf", art) }, text);
    k.disabled = !!aus;
    k.addEventListener("click", fn);
    return k;
  };

  // Nur der Schalter; die Einstellungsseite setzt ihn in ihre eigene Zeile
  const schalterKnopf = (an, fn) => {
    const e = Dom.bau("input", { type: "checkbox", role: "switch", class: "myr-schalter" });
    e.checked = !!an;
    e.addEventListener("change", () => fn(e.checked));
    return e;
  };
  const schalter = (titel, an, fn, { kurz } = {}) => {
    const text = Dom.bau("span", {}, titel);
    if (kurz) text.append(Dom.bau("small", {}, kurz));
    return Dom.bau("label", { class: "myr-schalterzeile" }, schalterKnopf(an, fn), text);
  };

  const marke = (art, text, href) => {
    const attr = { class: klasse("myr-marke", art) };
    if (href) attr.href = href;
    return Dom.bau(href ? "a" : "span", attr, text);
  };

  const karte = (titel, ...inhalt) => {
    const k = Dom.bau("div", { class: "myr-karte" });
    if (titel != null) k.append(Dom.bau("h4", {}, titel));
    k.append(...inhalt);
    return k;
  };

  const hinweis = (inhalt, art) => Dom.bau("div", { class: klasse("myr-hinweis", art) }, inhalt);

  const klappe = (titel, inhalt, { offen, beim } = {}) => {
    const d = Dom.bau("details", { class: "myr-klappe" }, Dom.bau("summary", {}, titel), inhalt);
    d.open = !!offen;
    if (beim) d.addEventListener("toggle", () => beim(d.open));
    return d;
  };

  const feld = ({ titel, art = "text", wert, hilfe, wahl, beim }) => {
    let e;
    if (art === "zeilen") e = Dom.bau("textarea", { rows: 4, spellcheck: "false" });
    else if (art === "wahl") e = Dom.bau("select", {}, ...wahl.map(([w, t]) => Dom.bau("option", { value: w }, t)));
    else e = Dom.bau("input", { type: art === "passwort" ? "password" : "text", autocomplete: "off", ...(art === "zahl" ? { inputmode: "decimal", size: 8 } : {}) });
    e.classList.add("myr-eingabe");
    if (wert != null) e.value = wert;
    // Sofort übernehmen: Beim Schließen des Tabs käme "change" nicht mehr
    if (beim) e.addEventListener(art === "wahl" ? "change" : "input", () => beim(e.value));
    const zeile = Dom.bau("label", { class: "myr-feld" }, Dom.bau("span", {}, titel), e);
    if (hilfe) zeile.append(Dom.bau("span", {}, hilfe));
    return zeile;
  };

  const nachfrage = ({ inhalt, ja, art = "haupt", beim, nein = "Abbrechen" }) => {
    const vorher = document.activeElement;
    const weg = () => {
      kasten.remove();
      if (vorher && vorher.isConnected) vorher.focus();
    };
    const zurueck = knopf(nein, weg);
    const kasten = hinweis(inhalt, art === "ernst" ? "schlecht" : "merk");
    kasten.setAttribute("role", "group");
    kasten.append(Dom.bau("div", { class: "myr-leiste" }, knopf(ja, () => { weg(); beim(); }, { art }), zurueck));
    kasten.addEventListener("keydown", (ev) => { if (ev.key === "Escape") weg(); });
    // Erst wenn der Aufrufer den Kasten eingesetzt hat. Bei Ernstem steht der Fokus auf dem harmlosen Knopf.
    queueMicrotask(() => {
      if (!kasten.isConnected) return;
      kasten.querySelector(art === "ernst" ? "button:last-child" : "button").focus();
      kasten.scrollIntoView({ block: "nearest" });
    });
    return kasten;
  };

  const zelle = (z) => (z !== null && typeof z === "object" && !(z instanceof Node) ? z : { wert: z, zeige: z });
  const tabelle = ({ spalten, zeilen, sortierbar }) => {
    const sp = spalten.map((s) => (typeof s === "string" ? { titel: s } : s));
    const koerper = Dom.bau("tbody", {});
    const zeichne = (liste) => koerper.replaceChildren(...liste.map((zeile) => Dom.bau("tr", {}, ...zeile.map((roh, i) => {
      const z = zelle(roh), inhalt = "zeige" in z ? z.zeige : z.wert;
      return Dom.bau("td", { class: [sp[i].zahl ? "myr-zahl" : "", z.klasse || ""].join(" ").trim() }, inhalt == null ? "–" : inhalt instanceof Node ? inhalt : String(inhalt));
    }))));
    const koepfe = sp.map((s, i) => {
      const th = Dom.bau("th", { scope: "col", class: s.zahl ? "myr-zahl" : "" });
      if (!sortierbar) th.append(s.titel);
      else {
        const k = Dom.bau("button", { type: "button", class: "myr-sortierer" }, s.titel);
        k.addEventListener("click", () => {
          // Zahlen zuerst absteigend, Text zuerst aufsteigend
          const war = th.getAttribute("aria-sort"), auf = war ? war === "descending" : !s.zahl;
          koepfe.forEach((x) => x.removeAttribute("aria-sort"));
          th.setAttribute("aria-sort", auf ? "ascending" : "descending");
          zeichne([...zeilen].sort((a, b) => vergleich(zelle(a[i]).wert, zelle(b[i]).wert, auf ? 1 : -1)));
        });
        th.append(k);
      }
      if (s.tip) th.append(frage(s.tip));
      return th;
    });
    zeichne(zeilen);
    return Dom.bau("div", { class: "myr-rolle" }, Dom.bau("table", { class: "myr-tabelle" }, Dom.bau("thead", {}, Dom.bau("tr", {}, ...koepfe)), koerper));
  };
  // Unbekanntes steht unabhängig von der Richtung unten
  const vergleich = (a, b, richtung) => {
    if (a == null || b == null) return (a == null) - (b == null);
    return richtung * (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "de", { numeric: true }));
  };

  // Ein Tooltip für die ganze Seite, direkt am body: Am Handy schneiden #main und #text (overflow) alles ab, was darin herausragt.
  let kasten = null, traeger = null, gleichWeg = 0;
  const texte = new WeakMap();
  const tippWeg = () => {
    clearTimeout(gleichWeg);
    if (!traeger) return;
    traeger.removeAttribute("aria-describedby");
    traeger = null;
    kasten.hidden = true;
  };
  const tippBald = () => { clearTimeout(gleichWeg); gleichWeg = setTimeout(tippWeg, 120); };
  const tippAuf = (el) => {
    clearTimeout(gleichWeg);
    if (traeger === el) return;
    if (!kasten) {
      kasten = Dom.bau("div", { id: "myr-tipp", class: "myr-tipp", role: "tooltip" });
      // Mit der Maus in den Tooltip fahren und dort lesen oder rollen
      kasten.addEventListener("pointerenter", () => clearTimeout(gleichWeg));
      kasten.addEventListener("pointerleave", tippBald);
      document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") tippWeg(); });
      document.addEventListener("pointerdown", (ev) => {
        if (traeger && !traeger.contains(ev.target) && !kasten.contains(ev.target)) tippWeg();
      }, true);
      window.addEventListener("scroll", (ev) => { if (ev.target !== kasten) tippWeg(); }, true);
    }
    tippWeg();
    if (!kasten.isConnected) document.body.append(kasten);
    traeger = el;
    kasten.textContent = texte.get(el);
    kasten.hidden = false;
    el.setAttribute("aria-describedby", "myr-tipp");
    const r = el.getBoundingClientRect(), k = kasten.getBoundingClientRect();
    const breite = document.documentElement.clientWidth, hoehe = window.innerHeight;
    const unten = r.bottom + 6 + k.height <= hoehe - 8 || r.top < k.height + 14;
    kasten.style.left = Math.max(8, Math.min(r.left, breite - k.width - 8)) + "px";
    kasten.style.top = Math.max(8, unten ? Math.min(r.bottom + 6, hoehe - k.height - 8) : r.top - k.height - 6) + "px";
  };
  const tip = (el, text) => {
    const neu = !texte.has(el);
    texte.set(el, text);
    if (!neu) return el;
    Stil.laden();
    const bedienbar = el.matches("a[href],button,input,select,textarea,summary,[tabindex]");
    if (!bedienbar) el.tabIndex = 0;
    // Merkmal statt Klasse: Die Leser übergehen alles mit myr-Klasse, ein Spielelement mit Tooltip soll aber lesbar bleiben
    if (!bedienbar) el.setAttribute("data-myr-tipp", "");
    let warOffen = false;
    el.addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") tippAuf(el); });
    el.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") tippBald(); });
    // Antippen löst erst focus, dann click aus: merken, ob er vorher schon offen war, sonst ginge er sofort wieder zu
    el.addEventListener("pointerdown", (ev) => { warOffen = traeger === el && ev.pointerType !== "mouse"; });
    el.addEventListener("focus", () => { if (el.matches(":focus-visible")) tippAuf(el); });
    el.addEventListener("blur", tippWeg);
    el.addEventListener("click", () => { if (warOffen) tippWeg(); else tippAuf(el); warOffen = false; });
    return el;
  };
  const frage = (text) => tip(Dom.bau("button", { type: "button", class: "myr-frage", "aria-label": "Erklärung" }, "?"), text);

  return { knopf, schalter, schalterKnopf, marke, karte, tabelle, tip, frage, klappe, feld, hinweis, nachfrage };
})();
