// Liniendiagramm als SVG. Gezeichnet wird in echten Pixeln statt skaliert, sonst wäre die Schrift am Handy unlesbar klein.
const Diagramm = (() => {
  // Reihenfolge so, dass Nachbarn auch bei Farbfehlsichtigkeit unterscheidbar bleiben (nachgerechnet auf --m-tief)
  const FARBEN = ["#3cac56", "#c77dff", "#f2d14b", "#5bc0eb", "#e8963c"];
  const STUNDE = 3600000, TAG = 24 * STUNDE;

  const svg = (tag, attr, text) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attr) e.setAttribute(k, attr[k]);
    if (text != null) e.textContent = text;
    return e;
  };

  // Runde Achsenschritte: [Start, Ende, Schritt]
  const skala = (min, max, n) => {
    if (!(max > min)) { const rand = Math.abs(min) * 0.05 || 1; min -= rand; max += rand; }
    const roh = (max - min) / n, groesse = 10 ** Math.floor(Math.log10(roh)), f = roh / groesse;
    const schritt = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * groesse;
    return [Math.floor(min / schritt) * schritt, Math.ceil(max / schritt) * schritt, schritt];
  };

  const zwei = (n) => String(n).padStart(2, "0");
  const tagText = (b) => zwei(b.t) + "." + zwei(b.m) + ".";
  // Striche auf vollen Stunden, Tagen oder Monaten Berliner Zeit
  const zeitstriche = (ab, bis, platz) => {
    const grob = (bis - ab) / Math.max(1, platz), b = Zeit.berlin(ab), liste = [];
    const nimm = (ms, text) => { if (ms >= ab && ms <= bis) liste.push([ms, text]); return ms <= bis; };
    if (grob > 20 * TAG) {
      const schritt = [1, 2, 3, 6, 12].find((x) => x * 30 * TAG >= grob) || 12;
      for (let i = 0, weiter = true; weiter; i += schritt) {
        const m = b.m - 1 + i, j = b.j + Math.floor(m / 12);
        weiter = nimm(Zeit.vonBerlin({ j, m: m % 12 + 1, t: 1, h: 0, min: 0 }), zwei(m % 12 + 1) + "." + j);
      }
      return liste;
    }
    const stunden = [1, 2, 3, 6, 12].find((x) => x * STUNDE >= grob);
    const tage = stunden ? 1 : [1, 2, 3, 5, 10, 20].find((x) => x * TAG >= grob);
    // Mittag dient nur als sicherer Weg zum nächsten Datum, auch bei der Zeitumstellung
    const mittag = Zeit.vonBerlin({ j: b.j, m: b.m, t: b.t, h: 12, min: 0 });
    for (let i = 0, weiter = true; weiter; i += tage) {
      const d = Zeit.berlin(mittag + i * TAG), wann = (h) => Zeit.vonBerlin({ j: d.j, m: d.m, t: d.t, h, min: 0 });
      weiter = nimm(wann(0), tagText(d));
      for (let h = stunden; stunden && h < 24; h += stunden) nimm(wann(h), zwei(h) + ":00");
    }
    return liste;
  };

  const linien = (ziel, o) => {
    Stil.laden();
    const ab = o.ab ?? -Infinity, bis = o.bis ?? Infinity;
    const reihen = o.reihen.map((r, i) => ({
      ...r, farbe: r.farbe || FARBEN[i % FARBEN.length],
      punkte: r.punkte.filter((p) => p[1] != null && p[0] >= ab && p[0] <= bis)
    }));
    ziel.replaceChildren();
    const zeiten = [...new Set(reihen.flatMap((r) => r.punkte.map((p) => p[0])))].sort((a, b) => a - b);
    if (!reihen.some((r) => r.punkte.length > 1)) return false;

    const zahl = o.text || Format.ganz, einheit = o.einheit ? " " + o.einheit : "";
    const wertText = (r, p) => (r.text ? r.text(p[1], p) : zahl(p[1], p) + einheit);
    const nach = reihen.map((r) => new Map(r.punkte.map((p) => [p[0], p])));
    const klein = !!o.klein, H = o.hoehe || (klein ? 60 : 220);
    const t0 = zeiten[0], t1 = zeiten[zeiten.length - 1];
    let wMin = Infinity, wMax = -Infinity;
    for (const r of reihen) for (const p of r.punkte) { if (p[1] < wMin) wMin = p[1]; if (p[1] > wMax) wMax = p[1]; }
    wMin = o.von ?? wMin; wMax = o.bisWert ?? wMax;

    const huelle = Dom.bau("div", { class: "myr-diagramm" + (klein ? " myr-klein" : "") });
    if (!klein && reihen.length > 1) {
      huelle.append(Dom.bau("div", { class: "myr-legende" }, ...reihen.map((r) => {
        const strich = Dom.bau("i", {});
        strich.style.background = r.farbe;
        return Dom.bau("span", {}, strich, r.name);
      })));
    }
    const bild = svg("svg", { height: H, role: "img", tabindex: 0,
      "aria-label": (o.titel || reihen.map((r) => r.name).filter(Boolean).join(", ") || "Verlauf") + ", " + Zeit.text(t0) + " bis " + Zeit.text(t1) + ". Pfeiltasten zeigen einzelne Werte." });
    const ablesung = Dom.bau("div", { class: "myr-ablesung", role: "status" });
    ablesung.hidden = true;
    huelle.append(bild, ablesung);
    ziel.append(huelle);

    let breite = 0, X, Y, zeiger, stelle = -1;
    const zeichne = () => {
      const W = Math.max(120, Math.round(bild.getBoundingClientRect().width || ziel.clientWidth || 600));
      if (W === breite) return;
      breite = W;
      const [y0, y1, schritt] = klein ? (wMax > wMin ? [wMin, wMax, 0] : [wMin - 1, wMax + 1, 0]) : skala(wMin, wMax, H < 160 ? 3 : 5);
      const striche = [];
      // Zählen statt aufaddieren, sonst steht am Ende 0,30000000000000004
      if (!klein) for (let i = 0; i <= Math.round((y1 - y0) / schritt); i++) striche.push(Number((y0 + i * schritt).toPrecision(12)));
      const beschriftung = striche.map((w) => zahl(w));
      const l = klein ? 5 : 14 + Math.max(...beschriftung.map((s) => s.length)) * 7, r = klein ? 5 : 14, o1 = klein ? 5 : 12, u = klein ? 5 : 24;
      X = (t) => l + (t - t0) / (t1 - t0 || 1) * (W - l - r);
      Y = (w) => o1 + (1 - (w - y0) / (y1 - y0)) * (H - o1 - u);
      bild.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const teile = [];
      if (!klein) {
        striche.forEach((w, i) => {
          teile.push(svg("line", { x1: l, x2: W - r, y1: Y(w), y2: Y(w), stroke: "#1d4529" }),
            svg("text", { x: l - 6, y: Y(w) + 4, "text-anchor": "end" }, beschriftung[i]));
        });
        for (const [t, s] of zeitstriche(t0, t1, (W - l - r) / 64)) {
          const x = X(t), halb = s.length * 3.5;
          teile.push(svg("line", { x1: x, x2: x, y1: o1, y2: H - u, stroke: "#17381f" }),
            svg("text", { x: Math.min(x, W - 4 - halb), y: H - 8, "text-anchor": "middle" }, s));
        }
        if (o.null0 && y0 < 0 && y1 > 0) teile.push(svg("line", { x1: l, x2: W - r, y1: Y(0), y2: Y(0), stroke: "#e6f5ea", "stroke-dasharray": "4 3" }));
      }
      for (const re of reihen) {
        // Nach einer Lücke neu ansetzen; "h0" macht dort auch einen einzelnen Punkt sichtbar
        const neu = (p, i) => !i || (o.luecke && p[0] - re.punkte[i - 1][0] > o.luecke);
        const d = re.punkte.map((p, i) => (neu(p, i) ? "M" : "L") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1) + (neu(p, i) ? "h0" : "")).join("");
        teile.push(svg("path", { d, fill: "none", stroke: re.farbe, "stroke-width": klein ? 1.5 : 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        for (const p of re.punkte) {
          if (re.punkte.length === 1 || (re.marke && re.marke(p))) teile.push(svg("circle", { cx: X(p[0]), cy: Y(p[1]), r: 3.5, fill: "#0b1c11", stroke: re.farbe, "stroke-width": 1.5 }));
        }
      }
      zeiger = svg("g", {});
      bild.replaceChildren(...teile, zeiger);
      if (stelle >= 0) zeige(stelle);
    };
    const weg = () => { stelle = -1; ablesung.hidden = true; if (zeiger) zeiger.replaceChildren(); };
    const zeige = (i) => {
      stelle = i;
      const t = zeiten[i], x = X(t);
      const punkte = reihen.map((r, n) => nach[n].get(t));
      zeiger.replaceChildren(svg("line", { x1: x, x2: x, y1: 4, y2: H - (klein ? 4 : 24), stroke: "#9cc9a8" }),
        ...punkte.flatMap((p, n) => (p ? [svg("circle", { cx: x, cy: Y(p[1]), r: 4, fill: "#fff", stroke: reihen[n].farbe, "stroke-width": 2 })] : [])));
      ablesung.replaceChildren(Dom.bau("span", {}, Zeit.text(t)), ...reihen.map((r, n) => {
        const strich = Dom.bau("i", {});
        strich.style.background = r.farbe;
        const zeile = Dom.bau("div", {}, strich, Dom.bau("b", {}, punkte[n] ? wertText(r, punkte[n]) : "–"));
        if (r.name) zeile.append(Dom.bau("span", {}, " " + r.name));
        return zeile;
      }));
      ablesung.hidden = false;
      const links = bild.getBoundingClientRect().left - huelle.getBoundingClientRect().left, b = ablesung.offsetWidth;
      const neben = x + 12 + b <= breite ? x + 12 : x - 12 - b;
      ablesung.style.left = links + Math.max(0, Math.min(neben, breite - b)) + "px";
      // Im kleinen Diagramm würde der Kasten die Linie verdecken
      ablesung.style.top = klein ? H + 4 + "px" : bild.getBoundingClientRect().top - huelle.getBoundingClientRect().top + 6 + "px";
    };
    const beiFinger = (ev) => {
      const re = bild.getBoundingClientRect(), x = (ev.clientX - re.left) * breite / re.width;
      let lo = 0, hi = zeiten.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X(zeiten[m]) < x) lo = m; else hi = m; }
      const i = Math.abs(X(zeiten[lo]) - x) <= Math.abs(X(zeiten[hi]) - x) ? lo : hi;
      if (i !== stelle) zeige(i);
    };
    bild.addEventListener("pointermove", beiFinger);
    bild.addEventListener("pointerdown", beiFinger);
    bild.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") weg(); });
    bild.addEventListener("blur", weg);
    bild.addEventListener("keydown", (ev) => {
      const letzte = zeiten.length - 1, i = stelle < 0 ? letzte : stelle;
      const neu = { ArrowLeft: stelle < 0 ? i : i - 1, ArrowRight: i + 1, Home: 0, End: letzte }[ev.key];
      if (ev.key === "Escape") weg();
      if (neu == null) return;
      ev.preventDefault();
      zeige(Math.max(0, Math.min(letzte, neu)));
    });
    zeichne();
    if (window.ResizeObserver) new ResizeObserver(zeichne).observe(huelle);
    return true;
  };

  return { linien, FARBEN };
})();
