// „Modernes Aussehen“: gestaltet die Seiten des Spiels neu, nur mit CSS auf vorhandenen Elementen. Ersetzt „GUI anpassen“.
// Das Spiel benutzt IDs mehrfach (#shopitem, #text, #group), gibt vieles als style="…" an und hat für das Handy eigene
// Regeln mit #main davor. Darum hier oft #main und !important. Myrmidons eigene Kästen (.myr-…) sind ausgenommen.
(() => {
  const EIGEN = ".myr-seite *,.myr-block *,.myr-zuchtrechner *,[class*=myr-]";
  const KNOPF = "#fix input:is([type=submit],[type=button],[type=reset])";
  const LINK = "#main a:where(:not(" + EIGEN + "))";
  // Links, die eine Aktion auslösen, sehen aus wie Knöpfe
  const LINKKNOPF = "#main :is(#group>center>a[href*='cat=9'],.myr-verlauf-link>a,#shopitem td>center>a[href*='loc=create'],#shopitem a[href*='loc=backtolager'])";
  const ERNST = ":is([value^='Lösch'],[name=backtolager])";
  const MARKT = "#main table.liste:has(a[href*='action=show'][href*='sort='])", AMEISEN = MARKT + ":has(a[href*='showants'][href*='sort='])", SONSTIGES = MARKT + ":has(a[href*='showitems'][href*='sort='])";
  const POST = "#main table.liste:has(input[name=checkall])";

  // Bild, Zahlen, Angaben: die drei Spalten einer Kolonie
  const KOLONIE = "#main #shopitem>table>tbody>tr:has(>td:nth-child(2)>center>table.liste):has(>td:nth-child(3):last-child>:is(#group,table.inner))>td";

  const CSS = `
/* ---- Grundlage ---- */
#fix{position:relative}
#main,#status{color-scheme:dark;accent-color:var(--m-akzent)}
#main{color:var(--m-text);font-size:13px;line-height:1.5}
#main table{font-variant-numeric:tabular-nums}
#main font[color=red]{color:var(--m-schlecht)}
#main hr{background:var(--m-linie)}
#fix :is(a,input,select,textarea,summary):focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}

/* ---- Links ---- */
${LINK},#status a:not([style],[class*=myr-]){color:var(--m-link);text-decoration:underline;text-decoration-color:rgba(143,227,164,.4);text-underline-offset:3px}
${LINK}:hover,#status a:hover{color:#fff;text-decoration-color:currentColor}
${LINK}:has(>img:only-child){text-decoration:none}
#main a.tooltip[href$="#"]{color:inherit;text-decoration:underline dotted rgba(156,201,168,.6);cursor:help}
#fix a.tooltip:hover span{padding:7px 10px;border:1px solid var(--m-akzent);border-radius:5px;background:var(--m-tief);color:var(--m-text);
  font-size:12px;font-weight:normal;line-height:1.45;white-space:normal;box-shadow:0 3px 14px rgba(0,0,0,.55)}
${LINKKNOPF}{display:inline-block;margin:8px 4px 0;padding:4px 12px;border:1px solid var(--m-akzent);border-radius:4px;color:var(--m-text);text-decoration:none}
${LINKKNOPF}:hover{background:var(--m-linie);color:#fff}
#main .myr-verlauf-link{display:inline-block}
#fix #main #shopitem a[href*="loc=backtolager"]{border-color:var(--m-schlecht);color:var(--m-schlecht)}
#fix #main #shopitem a[href*="loc=backtolager"]:hover{background:#4a1d17;color:#fff}

/* ---- Kopf, Hauptmenü, Fuß ---- */
#menu li>a:hover{text-decoration:none;background-color:rgba(42,106,58,.75)}
#menu li>a[data-myr-hier]{font-weight:bold;background-color:var(--m-flaeche);box-shadow:inset 0 -3px var(--m-akzent)}
#footer,#footer a{color:var(--m-leise)!important;font-size:12px}

/* ---- Menü links, dazu passend der Myrmidon-Block ---- */
#main table.shop,#main .myr-block{border-color:var(--m-linie)!important}
#shopmenu{padding:10px;font-size:13px}
#main .shop hr{margin:0 0 4px}
#main #shopmenucats{width:auto!important}
#main #shopmenucats br{display:none}
#main #shopmenucats a{height:auto;margin:0;padding:6px 10px;border:0;border-radius:4px;font-size:13px;line-height:1.4}
#main #shopmenucats a,#main .myr-block-links a{color:var(--m-text);text-decoration:none}
#main #shopmenucats a:hover,#main .myr-block-links a:hover{background:var(--m-linie);color:#fff;text-decoration:none}
#main #shopmenucats a:is([data-myr-hier],:has(>b)),#main .myr-block-links a[aria-current]{background:var(--m-flaeche);color:var(--m-link);font-weight:bold}

/* ---- Überschriften ---- */
#main :is(h2,h3){color:#fff;font-weight:bold;line-height:1.3}
#main h2:not(.myr-titel){font-size:20px}
#main h3:not(.myr-h){margin:0 0 10px;font-size:17px}
#main #shopitem h3{margin:0 0 4px;font-size:15px}
#main center:has(>h3:only-child)+br{display:none}
#main #shopitem :is(td,form,td>center)>b:first-of-type,#main #shopitem>b:first-child{color:#fff;font-size:14px}
#main #shopitem #group b:first-of-type,#main table.liste b{font-size:inherit}
#main #text>b:has(+p),#main p>b:has(+br:last-child):not(#shopitem *),#main #text>center>b:first-child{color:var(--m-link);font-size:14px}

/* ---- Karten ---- */
#main #shopitem{box-sizing:border-box;padding:14px 16px;border:1px solid var(--m-linie)!important;border-radius:8px;background:var(--m-flaeche)!important}
#main #shopitem:not([style*="width:5"],[style*="width: 5"]){width:100%!important;max-width:680px}
#main #shopitem:empty{display:none}
#main #shopitem #shopitem{border-radius:5px;background:var(--m-tief)!important}
#main #shopitem img:not([src*=percentbar],[src*=bullet],.percentImage){border-radius:4px}
#main #shopitem #text{padding:4px 0 0}
#main #shopitem td:has(>img:only-child)+td:has(>form){padding-left:12px}
#main #shopitem table.inner td:has(>span[id]:first-child){white-space:nowrap}
#main #shopitem table.inner table.inner td:first-child,#main #shopitem[data-formi=stats] table.inner td:first-child{padding-right:10px;color:var(--m-leise);white-space:nowrap}
#main a[href*="formiup="]{display:block;float:right;position:relative;z-index:1;margin:4px 4px -30px 0;padding:8px;border-radius:4px}
#main a[href*="formiup="]:hover{background:var(--m-linie)}
#main a[href*="formiup="] img{display:block;float:none!important}

/* ---- Tabellen ---- */
#main table.liste{border:1px solid var(--m-linie)!important;border-collapse:collapse;font:inherit;font-variant-numeric:tabular-nums}
#main table.liste>tbody>tr{border:0;border-top:1px solid #1d4a2a;background:var(--m-flaeche)}
#main table.liste>tbody>tr.color2{background:var(--m-flaeche2)}
#main table.liste>tbody>tr.markplayer{background:#1f5c2d}
table.liste>tbody>tr>td{padding:4px 8px;vertical-align:middle}
#main table.liste>tbody>tr:is(.liste,:not([class]):first-child:not(:only-child),:has(input[name=checkall])){background:#1c5a2d;color:#fff;font-weight:bold}
#main table.liste>tbody>tr:is(.liste,:not([class]):first-child) a{color:#fff}
#main table.liste td[data-myr-spalte=zahl],#main table.liste td[data-myr-spalte=zahl]>center{text-align:right!important}
#main table.liste td[data-myr-spalte=text],#main table.liste td[data-myr-spalte=text]>center{text-align:left!important}
#main table.liste .myr-minmax-kopf>th{padding:4px 8px;background:#1c5a2d;color:#fff;font-size:inherit;font-weight:bold}
#main #shopitem table.liste{border:0!important}
#main #shopitem table.liste>tbody>tr:not(.liste){background:none}
#main #shopitem table.liste>tbody>tr:first-child{border-top:0}
#main center>table:not([class])>tbody>tr:has(>td+td[style*="right"]:last-child)>td{padding:3px 8px;border-top:1px solid #1d4a2a}
#main center>table:not([class])>tbody>tr>td:first-child:has(>b:only-child):has(+td:empty:last-child){padding:3px 8px;color:var(--m-link);font-size:14px}

/* ---- Knöpfe und Felder ---- */
${KNOPF},#main #filechooser{appearance:none;box-sizing:border-box;min-height:30px;margin:2px 0;padding:4px 14px;border:1px solid var(--m-akzent);border-radius:4px;background:var(--m-linie);color:#fff;
  font:13px/1.4 Verdana,Arial,sans-serif;cursor:pointer;vertical-align:middle}
${KNOPF}:hover{border-color:var(--m-link);background:#337f46}
${KNOPF}${ERNST}{border-color:var(--m-schlecht);background:none;color:var(--m-schlecht)}
${KNOPF}${ERNST}:hover{background:#4a1d17;color:#fff}
${KNOPF}:disabled{border-color:var(--m-linie);background:none;color:var(--m-leise);cursor:default}
#main table.liste input[type=submit]{min-height:26px;margin:0;padding:2px 10px}
#fix :is(input:is([type=text],[type=password],[type=number],[type=email],:not([type])),select,textarea):where(:not(${EIGEN})){box-sizing:border-box;margin:2px 0;padding:4px 8px;
  border:1px solid var(--m-rand);border-radius:4px;background-color:var(--m-tief);color:var(--m-text);font:13px/1.4 Verdana,Arial,sans-serif;vertical-align:middle}
#fix :is(input:is([type=text],[type=password],[type=number],[type=email],:not([type])),select):where(:not(${EIGEN})){min-height:30px}
#main select{max-width:100%}
#main select[name=foodid]{width:290px!important}
#main input[name=amount]{width:72px!important}
#main input:is([type=checkbox],[type=radio]):where(:not(${EIGEN})){width:16px;height:16px;margin:2px;vertical-align:middle}

/* ---- Meldungen des Spiels ---- */
#fix :is(#message,#error),#main .eba-notice{box-sizing:border-box;padding:9px 14px;border:1px solid var(--m-linie);border-left:4px solid var(--m-merk);border-radius:4px;background:var(--m-grund);color:#fff;
  font-size:13px;font-weight:bold;line-height:1.45;text-align:left}

@media (hover:hover){#main table.liste>tbody>tr:is([class*=color],.markplayer):hover{background:#245c33}}
/* Nur unter der Maus: Sonst blendet jede Seite beim Laden sichtbar vom alten zum neuen Aussehen über */
@media (prefers-reduced-motion:no-preference){
 #menu li>a:hover,#main a:hover,#fix input:hover,#main table.liste>tbody>tr:hover{transition:background-color .12s,border-color .12s,color .12s}
}

@media (min-width:960px){
 #status{height:147px;padding-top:28px}
 #status>:is(table,form>table){padding:6px 8px;border:1px solid var(--m-linie);border-radius:6px;background:rgba(14,36,21,.9);line-height:1.4}
 #status td>br:first-child{display:none}
 #main td:has(>table.shop){width:200px}
 #main table.shop,#main .myr-block:not(.myr-quer){width:186px;border-radius:6px;background:var(--m-flaeche2)}
 #main .myr-block:not(.myr-quer){font-size:13px}
 #main .myr-block-links a{padding:6px 10px;border-radius:4px}
 #main .myr-block:not(.myr-quer) .myr-block-links{padding:0 3px}
 #main #shopinfo{padding:0 5px}
 /* Gleiche Spalten in allen Kolonien und Zuchtboxen untereinander */
 ${KOLONIE}:first-child{width:156px}
 ${KOLONIE}:nth-child(2){width:168px}
 ${KOLONIE}:nth-child(2) table.liste{width:100%}
 ${KOLONIE}:nth-child(3){width:auto!important;padding-left:8px}
 #main #shopitem td>#group{padding:0}
 /* Eine Kolonie soll nicht viel höher werden als im Original, sonst passen weniger auf den Bildschirm */
 ${KOLONIE}{line-height:1.3}
 ${KOLONIE} table.liste>tbody>tr>td{padding-top:2px;padding-bottom:2px}
 ${KOLONIE} :is(#group>center>a[href*='cat=9'],.myr-verlauf-link>a){margin-top:3px;padding-top:2px;padding-bottom:2px}
 #main #shopitem:has(>table>tbody>tr>td:nth-child(2)>center>table.liste){padding:8px 14px}
 ${MARKT}{white-space:nowrap}
 #main #shopitem table.liste td.liste:first-child{white-space:nowrap}
 /* Meldungen stehen im Kopf neben dem Kasten mit Geld und Punkten; so rutscht der Inhalt darunter nicht */
 #fix :is(#message,#error){position:absolute;z-index:101;right:292px;bottom:calc(100% - 168px);width:max-content;max-width:380px;box-shadow:0 3px 14px rgba(0,0,0,.55)}
 #main :is(#message,center:has(>#error:only-child),#error)+br{display:none}
}

/* ---- Handy: ergänzt das Layout des Spiels ---- */
@media (max-width:959px){
 #menu #mainmenu li>a{display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:42px;padding:4px 2px;border-color:var(--m-linie);background:var(--m-flaeche)}
 #menu #mainmenu li>a[data-myr-hier]{border-color:var(--m-akzent);color:var(--m-link);font-weight:normal}
 #status td a:not([class*=myr-]){display:inline-block;margin:-5px 0;padding:11px 0}
 #shopmenu{padding:2px 4px 4px;font-size:14px}
 #main #shopmenucats a{display:inline-flex;align-items:center;box-sizing:border-box;min-height:40px;margin:3px 5px 3px 2px;padding:6px 13px;border:1px solid var(--m-linie);border-radius:20px;background:rgba(0,0,0,.25)}
 #main .myr-block-links a{border-color:var(--m-linie)}
 #main #shopmenucats a:is([data-myr-hier],:has(>b)),#main .myr-block-links a[aria-current]{border-color:var(--m-akzent);background:var(--m-flaeche)}
 ${KNOPF},#main table.liste input[type=submit]{min-height:40px;font-size:15px}
 #fix :is(input:is([type=text],[type=password],[type=number],[type=email],:not([type])),select,textarea):where(:not(${EIGEN})){min-height:42px;font-size:16px}
 ${LINKKNOPF}{padding:9px 14px}
 #main a[href*="formiup="]{padding:14px;margin-bottom:-42px}
 #main :is(table.liste td,td[width])>a:only-of-type:where(:not(.tooltip,${EIGEN})){display:inline-block;padding:10px 0}
 #main table.liste>tbody>tr>td{padding-left:4px;padding-right:4px}
 #main table.liste:has(.myr-anzahl)>tbody>tr>td{padding-left:2px;padding-right:2px}
 /* Eine Regel des Spiels für breite Kästen trifft auch den Tabellenkopf im Lager und stapelt ihn */
 #main table.liste>tbody>tr.liste>td{display:table-cell;padding-left:4px!important;text-align:left}
 #main table.liste>tbody>tr.liste b{font-size:12px}
 #main select.dropdown{width:100%!important}
 #main input[name=price_cent]{width:120px}
 #main #group input[name=amount]{width:56px!important}
 #main center>table:has(>tbody>tr>td>#shopitem){table-layout:fixed;width:100%}
 /* Das Spiel macht Tabellen zu Blöcken, die in sich rollen; ohne das bliebe rechts eine Lücke */
 #main table.liste>tbody{display:table;width:100%}
 #main input:is([type=checkbox],[type=radio]):where(:not(${EIGEN})){appearance:none;display:inline-grid;place-items:center;width:40px;height:40px;margin:0;border:0;background:none}
 #main input:is([type=checkbox],[type=radio]):where(:not(${EIGEN}))::before{content:"";box-sizing:border-box;width:20px;height:20px;border:1px solid var(--m-rand);border-radius:4px;background:var(--m-tief);color:var(--m-auf-akzent);font:bold 15px/18px Arial,sans-serif;text-align:center}
 #main input[type=radio]:where(:not(${EIGEN}))::before{border-radius:50%}
 #main input:is([type=checkbox],[type=radio]):checked:where(:not(${EIGEN}))::before{content:"\\2713";border-color:var(--m-akzent);background:var(--m-akzent)}
 #fix :is(#message,#error){width:auto;margin:6px 0}
}
/* Kleinanzeigen und Nachrichten in zwei Zeilen je Eintrag: Preis und Knopf bleiben im Bild, statt rechts hinauszurollen */
@media (max-width:599px){@supports (grid-template-columns:subgrid){
 ${MARKT},${POST}{width:100%}
 ${MARKT}>tbody,${POST}>tbody{display:grid}
 ${MARKT}>tbody{grid-template-columns:auto auto minmax(0,1fr) auto auto}
 ${SONSTIGES}>tbody{grid-template-columns:auto minmax(0,1fr) auto auto}
 ${POST}>tbody{grid-template-columns:auto minmax(0,1fr) auto 40px 34px}
 :is(${MARKT},${POST})>tbody>tr{display:grid;grid-template-columns:subgrid;grid-column:1/-1;align-items:center;padding:3px 0}
 :is(${MARKT},${POST})>tbody>tr>td{min-width:0!important;width:auto;padding-top:2px;padding-bottom:2px}
 ${MARKT}>tbody>tr[data-myr-linie]{border-top-color:var(--m-akzent)}
 ${MARKT}>tbody>tr[data-myr-linie]>td{border-top:0}
 ${MARKT}>tbody>tr>td:first-child{grid-area:1/1/2/-3;font-weight:bold}
 ${MARKT}>tbody>tr>td:nth-last-child(1){grid-area:1/-2/3/-1}
 ${AMEISEN}>tbody>tr>td:nth-child(5){grid-area:1/4;white-space:nowrap}
 ${AMEISEN}>tbody>tr>td:nth-child(6){grid-area:2/4;text-align:right!important}
 ${SONSTIGES}>tbody>tr>td:nth-child(3){grid-area:1/3;white-space:nowrap}
 ${SONSTIGES}>tbody>tr>td:nth-child(4){grid-area:2/3;white-space:nowrap}
 ${SONSTIGES}>tbody>tr>td:nth-child(5){grid-area:2/2}
 ${POST}>tbody>tr>td:nth-child(1){grid-area:1/1/3/2}
 ${POST}>tbody>tr>td:nth-child(3){grid-area:2/2/3/4}
 ${POST}>tbody>tr>td:nth-child(4){grid-area:1/3;color:inherit}
 ${POST}>tbody>tr>td:nth-child(5){grid-area:1/4/3/5;padding:0}
 ${POST}>tbody>tr>td:nth-child(6){grid-area:1/5/3/6}
 ${POST}>tbody>tr>td[colspan]{grid-area:1/1/2/-1}
}}
@media (max-width:379px){@supports (grid-template-columns:subgrid){
 ${POST}>tbody{grid-template-columns:auto minmax(0,1fr) min-content 40px 30px}
 ${AMEISEN}>tbody>tr>td:nth-child(4){grid-area:2/3/3/5}
 ${AMEISEN}>tbody>tr>td:nth-child(6){grid-area:3/3/4/5;text-align:left!important}
 ${AMEISEN}>tbody>tr>td:nth-child(7){grid-area:1/5/4/6}
}}
`;

  // ---- Was ein Selektor nicht sehen kann: die offene Seite im Menü und welche Spalten Zahlen enthalten ----
  const setze = (el, name, wert) => { if (el.getAttribute(name) !== wert) el.setAttribute(name, wert); };

  const markiereMenue = () => {
    const hier = new URL(location.href), haupt = (p) => (p === "/" ? "/index.php" : p);
    Dom.alle("#menu li > a[href], #shopmenucats a[href]").forEach((a) => {
      const u = new URL(a.href, hier);
      if (u.origin !== hier.origin || haupt(u.pathname) !== haupt(hier.pathname)) return;
      if (a.closest("#menu li") || (u.searchParams.has("cat") && u.searchParams.get("cat") === hier.searchParams.get("cat"))) setze(a, "data-myr-hier", "");
    });
  };

  const ZAHL = /^[+\u2212±-]?\d[\d.,]*\s*(?:[€%gchs]|x)?$/;
  const markiereSpalten = () => Dom.alle("#main table.liste").forEach((t) => {
    const zeilen = [...t.rows].filter((r) => ![...r.cells].some((z) => z.colSpan > 1)), spalten = [];
    for (const r of zeilen) [...r.cells].forEach((z, i) => { if (!z.matches("[class*=myr-minmax]")) (spalten[i] = spalten[i] || []).push(z); });
    spalten.forEach((zellen) => {
      const texte = zellen.map(Dom.text), rumpf = texte.slice(ZAHL.test(texte[0]) ? 0 : 1).filter(Boolean);
      if (!rumpf.length) return;
      // Zweispaltige Tabellen nennen links den Namen und rechts Wörter und Zahlen gemischt: Die richtet das Spiel schon aus
      const art = rumpf.every((x) => ZAHL.test(x)) ? "zahl" : spalten.length > 2 ? "text" : null;
      if (art) zellen.forEach((z) => setze(z, "data-myr-spalte", art));
    });
  });

  Register.funktion({
    schluessel: "aussehen",
    titel: "Modernes Aussehen", kurz: "Karten, ruhige Tabellen, größere Knöpfe, Meldungen im Kopf",
    mehr: "Die Seiten des Spiels bekommen ein ruhigeres Aussehen: Kolonien, Forschung, Jobs und Suchorte als Karten, Tabellen mit rechtsbündigen Zahlen, größere Knöpfe und Felder, erkennbare Links. Im Menü ist die offene Seite hervorgehoben. "
      + "In den Kleinanzeigen bricht keine Zeile um, am Handy stehen Preis und Knopf immer im Bild. Meldungen des Spiels stehen am PC im Kopf der Seite und verschieben den Inhalt nicht mehr. Texte, Formulare und Reihenfolge bleiben, wie sie sind.",
    reiter: "oberflaeche", gruppe: "Aussehen", seiten: "*", alt: "eba_modify_gui",
    // Zuletzt: Dann stehen alle Zeilen und Spalten, die andere Funktionen einfügen
    rang: 95,
    start() {
      Stil.laden();
      Dom.stil("myr-aussehen", CSS);
      markiereMenue();
      this.erneut();
    },
    erneut() { markiereSpalten(); }
  });
})();
