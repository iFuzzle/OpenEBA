// Gemeinsamer Stil für alles, was Myrmidon anzeigt. Regeln gelten nur für .myr-…; auf :root stehen
// nur die Farbvariablen, damit auch Einfügungen in Spielseiten die vier Zustandsfarben benutzen können.
// Das Spiel-CSS arbeitet mit nackten Elementnamen (td, input, textarea, a:visited) und am Handy mit #main …;
// deshalb steht hier oft "element.klasse", sonst gewinnt das Spiel.
const Stil = (() => {
  const HANDY = "(max-width: 959px)";

  const CSS = `
:root{--m-grund:#0e2415;--m-tief:#0b1c11;--m-flaeche:#14391f;--m-flaeche2:#103018;--m-linie:#2a6a3a;--m-rand:#5b9b6d;
  --m-akzent:#3cac56;--m-auf-akzent:#06200d;--m-text:#e6f5ea;--m-leise:#9cc9a8;--m-link:#8fe3a4;
  --m-gut:#8fe3a4;--m-warn:#e8963c;--m-schlecht:#ff8a7a;--m-merk:#ffd75e}
.myr-gut{color:var(--m-gut)}.myr-warn{color:var(--m-warn)}.myr-schlecht{color:var(--m-schlecht)}.myr-merk{color:var(--m-merk)}.myr-leise{color:var(--m-leise)}
.myr-seite,.myr-seite *,.myr-block,.myr-block *,.myr-tipp{box-sizing:border-box}

.myr-seite{color-scheme:dark;width:0;min-width:100%;min-height:420px;background:var(--m-grund);color:var(--m-text);border:1px solid var(--m-akzent);
  border-radius:6px;padding:12px 14px 16px;font:13px/1.45 Verdana,Arial,sans-serif;text-align:left;overflow-wrap:break-word;scroll-margin-top:6px}
.myr-seite p{margin:0 0 8px}
.myr-seite a{color:var(--m-link);text-decoration:underline;text-underline-offset:2px}
.myr-seite a:hover{color:#fff}
.myr-seite :focus-visible,.myr-block :focus-visible,[data-myr-tipp]:focus-visible{outline:2px solid var(--m-merk);outline-offset:2px}
.myr-seite [hidden],.myr-block [hidden]{display:none}
.myr-kopf{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;min-height:32px}
.myr-seite h2.myr-titel{font-size:18px;line-height:1.3;margin:0;padding:0;color:#fff;font-weight:bold}
.myr-kopf-rechts{margin-left:auto;display:flex;align-items:center;gap:8px}
.myr-seite h3.myr-h{font-size:14px;line-height:1.4;margin:18px 0 7px;padding:0 0 3px;color:var(--m-link);border-bottom:1px solid var(--m-linie);font-weight:bold}
.myr-seite h3.myr-h:first-child{margin-top:4px}
.myr-seite h3.myr-h a{font-size:inherit;font-weight:inherit;color:inherit}
.myr-reiter{display:flex;flex-wrap:wrap;gap:2px;margin:10px 0 12px;border-bottom:2px solid var(--m-akzent)}
.myr-reiter:empty{margin:4px 0 8px}
.myr-seite .myr-reiter a{display:flex;align-items:center;gap:5px;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-linie);border-bottom:0;
  border-radius:5px 5px 0 0;padding:6px 7px;font-size:12px;text-decoration:none}
.myr-seite .myr-reiter a:hover{background:var(--m-linie)}
.myr-seite .myr-reiter a[aria-current]{background:var(--m-akzent);color:var(--m-auf-akzent)}
.myr-reiter small{font-size:11px;color:var(--m-leise);font-variant-numeric:tabular-nums}
.myr-reiter a[aria-current] small{color:inherit}

.myr-seite button.myr-knopf{appearance:none;display:inline-block;background:var(--m-flaeche);color:var(--m-text);border:1px solid var(--m-akzent);border-radius:4px;
  padding:6px 12px;margin:0;font:inherit;line-height:1.4;cursor:pointer;text-align:center}
.myr-seite button.myr-knopf:hover{background:var(--m-linie)}
.myr-seite button.myr-knopf.myr-haupt{background:var(--m-akzent);color:var(--m-auf-akzent);font-weight:bold}
.myr-seite button.myr-knopf.myr-haupt:hover{background:#55c26e}
.myr-seite button.myr-knopf.myr-ernst{border-color:var(--m-schlecht);color:var(--m-schlecht)}
.myr-seite button.myr-knopf.myr-ernst:hover{background:#4a1d17;color:#fff}
.myr-seite button.myr-knopf:disabled{border-color:var(--m-linie);color:var(--m-leise);background:none;cursor:default;font-weight:normal}
.myr-leiste{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
.myr-leiste:has(.myr-feld){align-items:flex-end}
.myr-leiste .myr-feld{margin:0}

.myr-marke{display:inline-block;font-size:11px;line-height:1.5;border-radius:3px;padding:0 5px;border:1px solid var(--m-linie);color:var(--m-leise)}
.myr-marke.myr-abruf,.myr-marke.myr-warn{border-color:var(--m-warn);color:var(--m-warn)}
.myr-marke.myr-daten{border-color:var(--m-merk);color:var(--m-merk)}
.myr-marke.myr-gut{border-color:var(--m-gut);color:var(--m-gut)}
.myr-marke.myr-schlecht{border-color:var(--m-schlecht);color:var(--m-schlecht)}
.myr-seite a.myr-marke{color:var(--m-link);border-color:var(--m-rand);text-decoration:none}
.myr-seite a.myr-marke:hover{background:var(--m-linie);color:#fff}

.myr-karten{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:8px;margin:0 0 10px}
.myr-karte{background:var(--m-flaeche);border:1px solid var(--m-linie);border-radius:6px;padding:9px 10px;min-width:0}
.myr-karte>:last-child{margin-bottom:0}
.myr-karte>h4{font-size:13px;margin:0 0 5px;color:#fff;font-weight:bold}
.myr-hinweis{background:var(--m-flaeche);border:1px solid var(--m-linie);border-left:4px solid var(--m-akzent);border-radius:4px;padding:8px 10px;margin:0 0 10px;color:var(--m-text)}
.myr-hinweis.myr-warn{border-left-color:var(--m-warn)}.myr-hinweis.myr-schlecht{border-left-color:var(--m-schlecht)}
.myr-hinweis.myr-merk{border-left-color:var(--m-merk)}
.myr-hinweis>:last-child{margin-bottom:0}
.myr-hinweis ul{margin:4px 0 8px;padding:0 0 0 18px;list-style:disc}

.myr-rolle{overflow-x:auto;margin:0 0 10px}
.myr-seite table.myr-tabelle{width:100%;border-collapse:collapse;border:0;font-size:12px;line-height:1.4;background:none}
.myr-seite .myr-tabelle th,.myr-seite .myr-tabelle td{border:1px solid #1d4a2a;padding:4px 7px;text-align:left;vertical-align:middle;font-weight:normal}
.myr-seite .myr-tabelle th{background:#1c5a2d;color:#fff;font-weight:bold}
.myr-seite .myr-tabelle td{background:var(--m-flaeche)}
.myr-seite .myr-tabelle tbody tr:nth-child(even) td{background:var(--m-flaeche2)}
.myr-seite .myr-tabelle .myr-zahl{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.myr-tabelle button.myr-sortierer{appearance:none;background:none;border:0;padding:0;margin:0;color:inherit;font:inherit;font-weight:bold;cursor:pointer;text-align:inherit}
.myr-tabelle button.myr-sortierer::after{content:"\\2195";display:inline-block;width:1em;margin-left:3px;opacity:.55;text-align:center}
.myr-tabelle th[aria-sort=ascending] .myr-sortierer::after{content:"\\2191";opacity:1}
.myr-tabelle th[aria-sort=descending] .myr-sortierer::after{content:"\\2193";opacity:1}

.myr-feld{display:block;margin:6px 0 8px}
.myr-feld>span{display:block;color:var(--m-leise);font-size:12px;margin-bottom:2px}
.myr-seite .myr-eingabe,.myr-block textarea.myr-eingabe{background:var(--m-tief);color:var(--m-text);border:1px solid var(--m-rand);border-radius:3px;padding:5px 7px;
  margin:0;font:13px/1.4 Verdana,Arial,sans-serif;max-width:100%}
.myr-seite textarea.myr-eingabe,.myr-block textarea.myr-eingabe{display:block;width:100%;min-height:74px;resize:vertical}
.myr-seite .myr-eingabe::placeholder{color:var(--m-leise);opacity:1}
.myr-seite input.myr-schalter{appearance:none;flex:none;width:36px;height:20px;border-radius:10px;background:var(--m-tief);border:1px solid var(--m-rand);position:relative;
  margin:0;padding:0;cursor:pointer;vertical-align:middle}
input.myr-schalter::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:var(--m-leise);transition:transform .12s ease-out}
.myr-seite input.myr-schalter:checked{background:var(--m-akzent);border-color:var(--m-akzent)}
input.myr-schalter:checked::after{transform:translateX(16px);background:var(--m-auf-akzent)}
.myr-schalterzeile{display:flex;gap:9px;align-items:flex-start;margin:6px 0;cursor:pointer}
.myr-schalterzeile small{display:block;font-size:12px;color:var(--m-leise)}

.myr-klappe{margin:0 0 8px}
.myr-klappe>summary{cursor:pointer;color:var(--m-link);padding:3px 0}
.myr-klappe>summary:hover{color:#fff}

.myr-seite button.myr-frage{appearance:none;display:inline-block;width:18px;height:18px;padding:0;margin:0 0 0 6px;border:1px solid var(--m-rand);border-radius:50%;background:none;
  color:var(--m-link);font:bold 11px/16px Verdana,Arial,sans-serif;text-align:center;cursor:help;flex:none;vertical-align:1px;position:relative}
.myr-seite button.myr-frage::before{content:"";position:absolute;inset:-6px}
.myr-seite button.myr-frage:hover{background:var(--m-linie);color:#fff}
[data-myr-tipp]{cursor:help}
.myr-tipp{position:fixed;left:0;top:0;z-index:100000;width:max-content;max-width:min(340px,calc(100vw - 16px));max-height:min(60vh,420px);overflow-y:auto;background:var(--m-tief);color:var(--m-text);
  border:1px solid var(--m-akzent);border-radius:5px;padding:7px 10px;font:12px/1.45 Verdana,Arial,sans-serif;text-align:left;white-space:pre-line;overflow-wrap:break-word;
  box-shadow:0 3px 14px rgba(0,0,0,.55)}
.myr-tipp[hidden]{display:none}

.myr-diagramm{position:relative;margin:0 0 10px}
.myr-diagramm svg{display:block;width:100%;background:var(--m-tief);border:1px solid var(--m-linie);border-radius:4px;touch-action:pan-y}
.myr-diagramm svg:focus:not(:focus-visible){outline:none}
.myr-diagramm.myr-klein svg{border:0;border-radius:3px}
.myr-diagramm text{fill:var(--m-leise);font:11px Verdana,Arial,sans-serif}
.myr-legende{display:flex;flex-wrap:wrap;gap:2px 14px;margin:0 0 5px;font-size:12px}
.myr-legende i,.myr-ablesung i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.myr-ablesung{position:absolute;left:0;top:0;z-index:5;pointer-events:none;background:var(--m-grund);color:var(--m-text);border:1px solid var(--m-akzent);border-radius:4px;
  padding:4px 8px;font:12px/1.45 Verdana,Arial,sans-serif;white-space:nowrap}
.myr-ablesung[hidden]{display:none}
.myr-ablesung span{color:var(--m-leise)}

.myr-block{border:1px solid #3aab54;margin:8px 0 0;padding:0 0 6px;color:#fff;font:12px/1.4 Verdana,Arial,sans-serif;text-align:left;width:var(--m-breite,178px)}
.myr-block-titel{padding:10px;text-align:center;font-weight:bold;border-bottom:1px solid var(--m-linie);margin-bottom:4px}
.myr-block-links a,.myr-block-links a:visited{display:block;padding:6px 8px;color:#fff;text-decoration:none}
.myr-block-links a:hover{text-decoration:underline}
.myr-block-links a[aria-current]{font-weight:bold;color:#b8f0c4}
.myr-zusatz{border-top:1px solid var(--m-linie);margin:4px 0 0;padding:0 8px;overflow-wrap:break-word}
.myr-zusatz>summary{cursor:pointer;padding:7px 0;color:#fff}
.myr-zusatz>summary:hover{text-decoration:underline}
.myr-zusatz>div{padding:0 0 8px}
.myr-block.myr-quer{display:flex;flex-wrap:wrap;align-items:center;gap:0 6px;width:auto;margin:0 14px;padding:0 8px}
.myr-quer .myr-block-titel{padding:6px 8px 6px 2px;margin:0;border:0}
.myr-quer .myr-block-links{display:flex;flex-wrap:wrap}
.myr-quer .myr-zusatz{border-top:0;margin:0}
.myr-quer .myr-zusatz[open]{flex-basis:100%;order:1}

@media ${HANDY}{
 .myr-seite{padding:10px 9px 14px;border-radius:8px;font-size:14px}
 .myr-kopf-rechts{margin-left:0;flex:1 1 100%}
 .myr-seite .myr-reiter a{min-height:40px;padding:6px 10px;font-size:14px}
 .myr-seite button.myr-knopf{min-height:42px;padding:8px 14px}
 .myr-seite .myr-eingabe,.myr-block textarea.myr-eingabe{font-size:16px;min-height:42px}
 input.myr-schalter::before{content:"";position:absolute;inset:-8px}
 .myr-seite input.myr-schalter{width:44px;height:26px;border-radius:13px}
 input.myr-schalter::after{width:20px;height:20px}
 input.myr-schalter:checked::after{transform:translateX(18px)}
 .myr-schalterzeile{min-height:40px;align-items:center}
 .myr-seite button.myr-frage{width:22px;height:22px;line-height:20px;font-size:12px}
 .myr-seite button.myr-frage::before{inset:-10px}
 .myr-seite a.myr-marke{padding:11px 10px;font-size:12px}
 .myr-klappe>summary{padding:10px 0}
 .myr-tabelle button.myr-sortierer{min-height:40px}
 .myr-block,.myr-block.myr-quer{display:block;width:auto;border:0;border-bottom:1px solid #2e6a32;margin:0 0 10px;padding:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px}
 .myr-block .myr-block-titel{padding:2px 4px 4px;margin:0;border:0;text-align:left;font-size:14px;font-family:Verdana,Arial,sans-serif}
 .myr-block .myr-block-links{display:block}
 .myr-block-links a,.myr-block-links a:visited{display:inline-block;margin:3px 5px 3px 2px;padding:10px 12px;border:1px solid #2e6a32;border-radius:20px;background:rgba(0,0,0,.25)}
 .myr-block .myr-zusatz{border:1px solid #2e6a32;border-radius:8px;margin:5px 2px 0;padding:0 11px}
 .myr-zusatz>summary{padding:11px 0}
}
@media (prefers-reduced-motion:reduce){input.myr-schalter::after{transition:none}}
`;

  const laden = () => Dom.stil("myr-stil", CSS);
  const handy = () => window.matchMedia(HANDY).matches;
  return { laden, handy };
})();
