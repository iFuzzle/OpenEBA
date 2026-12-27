// Der Myrmidon-Block im Menü. Er steht auf jeder Seite, auch wenn alles aus ist.
const Block = (() => {
  const links = [], zusaetze = new Map();
  let block = null, linkliste, aktiv = null;

  const bauen = () => {
    linkliste = Dom.bau("div", { class: "myr-block-links" });
    block = Dom.bau("nav", { class: "myr-block", "aria-label": "Myrmidon" }, Dom.bau("div", { class: "myr-block-titel" }, "Myrmidon"), linkliste);
  };

  // Unter das linke Menü des Spiels. Startseite und Profil haben keins, dort wird der Block zur Leiste oben im Inhalt.
  const einsetzen = () => {
    if (block.isConnected) return;
    const menues = Dom.alle("#main td > table.shop").filter((t) => t.querySelector("#shopmenu"));
    const main = Dom.eins("#main");
    block.classList.toggle("myr-quer", !menues.length);
    if (menues.length) {
      // Das Spielmenü ist je nach Seite verschieden breit
      const breite = Stil.handy() ? 0 : menues[0].offsetWidth;
      if (breite) block.style.setProperty("--m-breite", breite + "px");
      menues[menues.length - 1].after(block);
    }
    else if (main) {
      // Hinter den Zeilenumbruch, mit dem das Spiel jeden Inhalt beginnt
      const br = Dom.eins(":scope > br", main);
      if (br) br.after(block); else main.prepend(block);
    }
  };

  const zeichneLinks = () => {
    links.sort((a, b) => a.rang - b.rang);
    linkliste.replaceChildren(...links.map((l) => {
      const a = Dom.bau("a", { href: l.href }, l.titel);
      if (l.id === aktiv) a.setAttribute("aria-current", "page");
      return a;
    }));
  };

  const start = () => {
    if (block) return;
    Stil.laden();
    bauen();
    zeichneLinks();
    einsetzen();
    // Baut das Spiel die Seite um, verschwindet der Block mit
    Beobachter.bei(einsetzen);
  };

  const link = (id, titel, href, rang = 50) => {
    const alt = links.findIndex((l) => l.id === id);
    if (alt >= 0) links.splice(alt, 1);
    links.push({ id, titel, href, rang });
    if (block) zeichneLinks();
  };
  const setzeAktiv = (id) => { aktiv = id; if (block) zeichneLinks(); };

  const zusatz = (id, titel, element, { offen, rang = 50 } = {}) => {
    start();
    const alt = zusaetze.get(id);
    if (!element) { if (alt) { alt.remove(); zusaetze.delete(id); } return; }
    if (alt) { alt.firstChild.textContent = titel; alt.lastChild.replaceChildren(element); return; }
    const merker = "myr:geraet:block_" + id;
    const d = Dom.bau("details", { class: "myr-zusatz" }, Dom.bau("summary", {}, titel), Dom.bau("div", {}, element));
    const war = Manager.lies(merker, "");
    d.open = war ? war === "auf" : !!offen;
    // "toggle" kommt auch nach dem Setzen von open; gemerkt wird nur, was sich gegenüber jetzt ändert
    let stand = d.open;
    d.addEventListener("toggle", () => { if (d.open !== stand) { stand = d.open; Manager.setze(merker, stand ? "auf" : "zu"); } });
    d.dataset.myrRang = rang;
    const danach = [...zusaetze.values()].find((x) => Number(x.dataset.myrRang) > rang);
    if (danach) danach.before(d); else block.append(d);
    zusaetze.set(id, d);
    const sortiert = [...zusaetze].sort((a, b) => a[1].dataset.myrRang - b[1].dataset.myrRang);
    zusaetze.clear();
    sortiert.forEach(([k, v]) => zusaetze.set(k, v));
  };

  return { start, link, setzeAktiv, zusatz };
})();
