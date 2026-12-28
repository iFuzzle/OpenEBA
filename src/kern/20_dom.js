// Kleine Hilfen für die Seite, nur was wirklich gebraucht wird.
const Dom = (() => {
  const eins = (sel, w) => (w || document).querySelector(sel);
  const alle = (sel, w) => [...(w || document).querySelectorAll(sel)];
  // \s enthält in JavaScript auch das geschützte und die schmalen Leerzeichen, die das Spiel benutzt
  const text = (el) => ((el && el.textContent) || "").replace(/\s+/g, " ").trim();
  // search() statt test(): Ein Ausdruck mit g merkt sich sonst die Stelle und trifft nur jedes zweite Mal
  const mitText = (sel, gesucht, w) => alle(sel, w).filter((el) => (typeof gesucht === "string" ? text(el).includes(gesucht) : text(el).search(gesucht) >= 0));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

  // Alles hier Gebaute gilt als eigen, auch was später darin entsteht. Der Beobachter übergeht Änderungen in eigenen Elementen.
  // Hüllen um Spielinhalt bekommen data-myr-huelle und zählen weiter als Spiel.
  const gebaut = new WeakSet();
  const eigen = (knoten) => {
    for (let n = knoten; n; n = n.parentNode) {
      if (gebaut.has(n)) return true;
      if (n.nodeType === 1 && n.hasAttribute("data-myr-huelle")) return false;
    }
    return false;
  };

  // bau("a", {href: "...", class: "myr-x", onclick: fn}, "Text", element, [noch, mehr]). Texte werden nie als HTML gelesen.
  // null, undefined und false fallen weg, true setzt ein leeres Attribut (checked, hidden).
  const bau = (tag, attr, ...kinder) => {
    const el = document.createElement(tag), a = attr || {};
    for (const [k, v] of Object.entries(a)) {
      if (v == null || v === false || k === "value") continue;
      if (typeof v === "function" && k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kinder.flat(Infinity).filter((k) => k != null && k !== false && k !== true));
    // Zuletzt und als Eigenschaft: textarea kennt das Attribut nicht, select braucht erst seine Einträge
    if (a.value != null) { if ("value" in el) el.value = a.value; if (/^(option|input|button|li)$/i.test(tag)) el.setAttribute("value", a.value); }
    if (!el.hasAttribute("data-myr-huelle")) gebaut.add(el);
    return el;
  };

  // DOMParser führt keine Skripte aus und lädt weder Bilder noch Stile
  const dokument = (html) => new DOMParser().parseFromString(String(html), "text/html");

  // Stil einmal je Seite; ein zweiter Aufruf mit anderem Text ersetzt ihn
  const stil = (id, css) => {
    const name = id.startsWith("myr-") ? id : "myr-" + id;
    let el = document.getElementById(name);
    if (!el) { el = bau("style", { id: name }); (document.head || document.documentElement).append(el); }
    if (el.textContent !== css) el.textContent = css;
    return el;
  };

  // Ereignis an el für alle jetzigen und späteren Elemente, die zu sel passen: fn(ereignis, treffer). Rückgabe meldet wieder ab.
  const auf = (el, typ, sel, fn) => {
    const horch = (ev) => {
      const start = ev.target && (ev.target.nodeType === 1 ? ev.target : ev.target.parentElement);
      const treffer = start && start.closest(sel);
      if (treffer && el.contains(treffer)) fn(ev, treffer);
    };
    el.addEventListener(typ, horch);
    return () => el.removeEventListener(typ, horch);
  };

  // Statt knoten.remove(), siehe 00_json.js. Schadet nicht, wenn er fehlt oder das Spiel ihn schon entfernt hat
  const weg = (knoten) => { if (knoten && knoten.parentNode) knoten.parentNode.removeChild(knoten); };

  return { eins, alle, mitText, text, esc, bau, weg, eigen, dokument, stil, auf };
})();
