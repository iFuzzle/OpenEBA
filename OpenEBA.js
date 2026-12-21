// ==UserScript==
// @name           openEBA
// @namespace      openEBA
// @description    Erweiterungen für EatenByAnts
// @include        http://eatenbyants.de/*
// @include        http://*.eatenbyants.de/*
// @include        https://eatenbyants.de/*
// @include        https://*.eatenbyants.de/*
// @exclude        http://forum.eatenbyants.de/*
// @exclude        https://forum.eatenbyants.de/*
// @version        35.15
// @require        http://ajax.googleapis.com/ajax/libs/jquery/1/jquery.min.js
// @grant          GM_getValue
// @grant          GM_setValue
// @grant          GM_listValues
// @grant          GM_deleteValue
// @grant          GM_xmlhttpRequest
// ==/UserScript==

// Fallback für die angezeigte Skriptversion, falls GM_info fehlt (bei Versionserhöhung mit @version angleichen).
const EBA_VERSION_FALLBACK = "35.14";
function ebaScriptVersion() {
  try { if (typeof GM_info !== "undefined" && GM_info && GM_info.script && GM_info.script.version) { return String(GM_info.script.version); } } catch (e) { /* ignorieren */ }
  return EBA_VERSION_FALLBACK;
}

// Version des Speicherschemas der Historien.
// 0/1 = Altbestand (nur Formi- und Futter-Historie, ohne Versionsschlüssel)
// 2   = zusätzliche Zeitreihen für Geld, Punkte, Ticklänge sowie Futter-/Ameisensuchen
// 3   = Formi-Historie höchstens eine Zeile je Tick; Futter-Historie eine Zeile je
//       Tick mit leerem Feld 1 (früher Abrufzeit) und Feld 3 = Ausbruchschutz
// 4   = Futtertiersuchen, die fälschlich in der Ameisensuche-Reihe lagen, wandern
//       in die Reihe foodsearch
const EBA_SCHEMA_VERSION = 4;
// Format der Kopfzeile der eba_hist_*-Reihen. Bewusst getrennt von der Schema-
// Version: Schema 3 ändert nur Formi-/Futter-Historie, die Kopfzeilen der übrigen
// Reihen bleiben "2", damit Geräte mit älterem Skript sie weiter lesen.
const EBA_HIST_FORMAT = 2;
// Obergrenze an Zeilen pro Zeitreihe, ab der ausgedünnt wird (nur mit aktivierter Kompaktierung)
const EBA_HIST_MAX_LINES = 2000;

// Bereichspräfixe aller servergetrennten Schlüssel. Direkt dahinter steht
// srvKey(), also "" oder "speed_". Siehe keyServer().
// Bewusst NICHT hier: Optionen (eba_enable_*, eba_disable_*, eba_sort_*),
// eba_shopfilter, eba_bookmarks, eba_note, eba_stock_items - die gelten für
// alle Server.
var EBA_SRV_PREFIXES = [
  "eba_hist_", "eba_statistic_", "eba_food_", "eba_tickdur_",
  "eba_schemaversion_", "eba_points_", "eba_hours_",
  "eba_inventory_", "eba_shop_prices_", "eba_saved_state_",
  "eba_shop_remember_price_", "eba_formi_active_", "eba_rowdel_", "eba_collection_", "eba_profile_",
  "eba_searchwanted_", "eba_formimark_"
];

const EBA_CONFIG_SUB = { "eba_enable_spielhilfe_everywhere": true };
// Optionen, die ohne gespeicherte Wahl eingeschaltet sind (derzeit keine, neue Funktionen sind standardmäßig aus).
// Ein gespeicherter Wert (auch true) gilt immer; der Standard greift nur ohne gespeicherten Wert.
const EBA_CONFIG_DEFAULT_ON = {};
function ebaOptionOn(k) { return !!GM_getValue(k, !!EBA_CONFIG_DEFAULT_ON[k]); }

// ---------------------------------------------------------------------------
// Zentraler Hintergrundabruf: ALLE GM_xmlhttpRequest-Aufrufe des Skripts laufen hier durch.
// Zählt laufende Abrufe für den optionalen Hinweis (Option eba_enable_bg_indicator,
// Standard aus): eine kleine feste Plakette unten rechts, ein einziges DOM-Element, das nur
// umgeschaltet wird (Text/Sichtbarkeit). Keine Animation, im Leerlauf kein Timer.
// kind "dav" = WebDAV-Abgleich.
//
// Aufgabenliste (ebaTask*): Jede Hintergrundaufgabe dieses Seitenaufrufs meldet sich an, sobald
// feststeht, dass sie läuft (ebaTaskPlan, "geplant"), dann ebaTaskStart ("läuft"), dann
// ebaTaskEnd ("fertig"/"Fehler"). Fortschritt in Einheiten: ebaTaskProgress (Dateien/Schritte) bzw.
// ebaTaskStep (Warteschlange). Die Plakette zeigt daraus eine Zeile, z. B.
//   "openEBA 2/4 · Zucht … · noch: Shop-Preise, WebDAV"   /   "openEBA 3/4 · WebDAV 3/12"
// und nach Abschluss ~3 s "openEBA: fertig" (mit Fehlern "openEBA: fertig · 1 Fehler"), dann weg.
// Ohne die Option wird nur mitgezählt (kleine Objekte), nie ein Timer gesetzt oder das DOM berührt.
// Ohne angemeldete Aufgabe (z. B. Verbindungstest) bleibt der alte Text "lädt … (n/m)" / "Abgleich …".
// ---------------------------------------------------------------------------
var ebaBg = { active: 0, total: 0, done: 0, dav: 0, el: null, text: "", title: "", tasks: [], fin: false, timer: null };
var EBA_BG_FIN_MS = 3000;
function ebaTaskFind(id) {
  for (var i = 0; i < ebaBg.tasks.length; i++) { if (ebaBg.tasks[i].id === id) { return ebaBg.tasks[i]; } }
  return null;
}
function ebaTaskOpen(t) { return t.st === "plan" || t.st === "run"; }
function ebaTaskAnyOpen() {
  for (var i = 0; i < ebaBg.tasks.length; i++) { if (ebaTaskOpen(ebaBg.tasks[i])) { return true; } }
  return false;
}
// Anmelden. n = Zahl der Einheiten (optional). Läuft die Aufgabe schon, kommen nur Einheiten dazu.
function ebaTaskPlan(id, label, n) {
  try {
    var t = ebaTaskFind(id);
    if (t && ebaTaskOpen(t)) { t.total += n || 0; ebaBgRender(); return; }
    if (!ebaTaskAnyOpen()) { ebaBg.tasks = []; t = null; } // neue Runde: die abgeschlossene Liste verwerfen
    if (ebaBg.timer) { clearTimeout(ebaBg.timer); ebaBg.timer = null; }
    ebaBg.fin = false;
    if (!t) { t = { id: id, label: label }; ebaBg.tasks.push(t); }
    t.st = "plan"; t.done = 0; t.total = n || 0; t.err = 0;
    ebaBgRender();
  } catch (err) { /* Anzeige darf nie stören */ }
}
function ebaTaskStart(id) {
  try { var t = ebaTaskFind(id); if (t && t.st === "plan") { t.st = "run"; ebaBgRender(); } } catch (err) {}
}
function ebaTaskProgress(id, done, total) {
  try {
    var t = ebaTaskFind(id);
    if (!t || !ebaTaskOpen(t)) { return; }
    t.done = done; if (total !== undefined) { t.total = total; }
    ebaBgRender();
  } catch (err) {}
}
// Eine Einheit erledigt (ok = false zählt als Fehler der Aufgabe).
function ebaTaskStep(id, ok) {
  try {
    var t = ebaTaskFind(id);
    if (!t || !ebaTaskOpen(t)) { return; }
    t.done++; if (ok === false) { t.err++; }
    ebaBgRender();
  } catch (err) {}
}
// Ende. ok weggelassen: Fehler nur, wenn Einheiten fehlschlugen. Mehrfachaufruf schadet nicht.
function ebaTaskEnd(id, ok) {
  try {
    var t = ebaTaskFind(id);
    if (!t || !ebaTaskOpen(t)) { return; }
    if (ok === false) { t.err++; }
    t.st = t.err > 0 ? "err" : "ok";
    if (!ebaTaskAnyOpen()) {
      ebaBg.fin = true;
      if (ebaOptionOn("eba_enable_bg_indicator")) {
        if (ebaBg.timer) { clearTimeout(ebaBg.timer); }
        ebaBg.timer = setTimeout(function() {
          ebaBg.timer = null;
          if (!ebaTaskAnyOpen()) { ebaBg.fin = false; ebaBg.tasks = []; ebaBgRender(); }
        }, EBA_BG_FIN_MS);
      }
    }
    ebaBgRender();
  } catch (err) {}
}
function ebaTaskCount(t) { return t.total > 0 ? t.label + " " + t.done + "/" + t.total : t.label; }
// Text und title der Plakette aus dem Zustand; null = nichts anzuzeigen.
function ebaBgCompose() {
  var tasks = ebaBg.tasks, i, t, fin = 0, errs = 0, run = [], wait = [], lines = [];
  for (i = 0; i < tasks.length; i++) {
    t = tasks[i];
    if (t.st === "run") { run.push(t.total > 0 ? ebaTaskCount(t) : t.label + " …"); }
    else if (t.st === "plan") { wait.push(t.label); }
    else { fin++; if (t.st === "err") { errs++; } }
    lines.push(t.label + ": " + (t.st === "plan" ? "geplant" : t.st === "run" ? "läuft" + (t.total > 0 ? " (" + t.done + "/" + t.total + ")" : "") : t.st === "ok" ? "fertig" : "Fehler"));
  }
  var title = lines.join("\n");
  if (run.length || wait.length) {
    var txt = "openEBA " + fin + "/" + tasks.length;
    if (run.length) { txt += " · " + run.join(", "); }
    if (wait.length) { txt += " · noch: " + wait.join(", "); }
    return { text: txt, title: title };
  }
  if (ebaBg.active > 0) {
    return { text: ebaBg.dav > 0 ? "openEBA: Abgleich …" : "openEBA: lädt … (" + Math.min(ebaBg.done + 1, ebaBg.total) + "/" + ebaBg.total + ")", title: "" };
  }
  if (ebaBg.fin && tasks.length) {
    return { text: "openEBA: fertig" + (errs ? " · " + errs + " Fehler" : ""), title: title };
  }
  return null;
}
function ebaBgRender() {
  try {
    var on = ebaOptionOn("eba_enable_bg_indicator");
    var c = on ? ebaBgCompose() : null;
    var show = !!c;
    if (!show && !ebaBg.el) { return; }
    if (!ebaBg.el) {
      if (!document.body) { return; }
      var el = document.createElement("div");
      el.id = "eba_bg_indicator";
      el.setAttribute("style", "position:fixed;right:8px;bottom:8px;z-index:99999;display:none;padding:2px 8px;" +
        "font:11px/1.4 sans-serif;color:#fff;background:rgba(0,0,0,0.65);border-radius:3px");
      document.body.appendChild(el);
      ebaBg.el = el;
    }
    if (show) {
      if (c.text !== ebaBg.text) { ebaBg.text = c.text; ebaBg.el.textContent = c.text; }
      if (c.title !== ebaBg.title) { ebaBg.title = c.title; if (c.title) { ebaBg.el.setAttribute("title", c.title); } else { ebaBg.el.removeAttribute("title"); } }
      if (ebaBg.el.style.display !== "block") { ebaBg.el.style.display = "block"; }
    } else if (ebaBg.el.style.display !== "none") {
      ebaBg.el.style.display = "none";
      ebaBg.text = ""; ebaBg.title = "";
    }
  } catch (err) { /* Hinweis darf nie einen Abruf stören */ }
}
function ebaBgBegin(kind) {
  if (ebaBg.active === 0) { ebaBg.total = 0; ebaBg.done = 0; }
  ebaBg.active++; ebaBg.total++;
  if (kind === "dav") { ebaBg.dav++; }
  ebaBgRender();
}
function ebaBgEnd(kind) {
  ebaBg.active = Math.max(0, ebaBg.active - 1); ebaBg.done++;
  if (kind === "dav") { ebaBg.dav = Math.max(0, ebaBg.dav - 1); }
  ebaBgRender();
}
// Wie GM_xmlhttpRequest(req). Der Zähler sinkt erst NACH dem Rückruf des Aufrufers, damit ein dort
// gestarteter Folgeabruf die Anzeige ohne Lücke weiterführt.
function ebaBgXhr(req, kind) {
  var o = {}, ended = false, k;
  for (k in req) { if (Object.prototype.hasOwnProperty.call(req, k)) { o[k] = req[k]; } }
  var finish = function() { if (!ended) { ended = true; ebaBgEnd(kind); } };
  $.each(["onload", "onerror", "ontimeout", "onabort"], function(i, name) {
    var orig = req[name];
    o[name] = function() {
      try { if (orig) { return orig.apply(this, arguments); } } finally { finish(); }
    };
  });
  ebaBgBegin(kind);
  try { return GM_xmlhttpRequest(o); } catch (err) { finish(); throw err; }
}
const configItems = {
  "eba_disable_reload"                       : [disableReloadOnFinish, "Auto-Reload ausschalten", "Nach Ende eines Jobs, einer Forschung usw. wird die Seite nicht mehr neu geladen."],
  "eba_enable_sound_on_job_end"              : [enableSoundOnJobEnd, "Am Ende des Countdowns einen Sound abspielen"],
  "eba_enable_note"                          : [insertNote, "Notizblock", "Der Inhalt wird lokal auf dem Computer gespeichert."],
  "eba_sort_filter_options"                  : [sortAndFilterOptions, "Alle Auswahllisten sortieren und zusammenfassen", "Sortierung nach Alphabet. Gleiche Eintr&auml;ge werden zu einer Zeile zusammengefasst und die Anzahl dahintergeh&auml;ngt."],
  "eba_enable_shop_filter_by_category"       : [shopFilterList, "Auswahllisten in den Kleinanzeigen nach Kategorie filtern", "Wird unter <i>Kleinanzeigen</i>/<i>Ameisen</i> die Unterkategorie <i>exotische</i> gew&auml;hlt, dann wird auch die Auswahlliste auf exotische Arten eingeschr&auml;nkt. Analog f&uuml;r <i>Kleinanzeigen</i>/<i>Sonstige</i>."],
  "eba_enable_shop_filter"                   : [enableShopFilter, "Kleinanzeigen filtern", "Pflege der Suchbegriffe in der Liste unten. In den Kleinanzeigen wird die jeweils erste (das Angebot) und vorletzte Spalte (der Anbieter) gepr&uuml;ft, ob sie einen der Suchbegriffe enth&auml;lt. Falls ja, wird die Zeile ausgeblendet.<br>Z.B. blendet der Eintrag <i>Lasius</i> alle Lasius-Arten aus, aber auch die Angebote eines Spielers namens \"Lasiusz&uuml;chter\"."],
  "eba_enable_shop_move_form"                : [shopMoveForm, "Formular in den Kleinanzeigen &uuml;ber die Tabelle schieben"],
  "eba_enable_shop_move_selection"           : [shopMoveSelection, "Selektierte Kleinanzeigen-Eintr&auml;ge nach oben schieben", "Auswahl eines Eintrags in der Auswahlliste bef&ouml;rdert alle entsprechenden Zeilen an den Anfang der Tabelle."],
  "eba_enable_shop_sumMultipleShopLines"     : [sumMultipleShopLines, "Gleichartige Kleinanzeigen-Eintr&auml;ge zusammenfassen", "Exakt gleiche Angebote eines Verk&auml;ufers werden zusammengefasst und die Anzahl wird dem Verk&auml;ufer vorangestellt. Z.B. &quot;(3x)&quot;, also 3 identische Angebote. Ein Klick darauf f&uuml;gt die ausgeblendeten Angebote wieder ein."],
  "eba_enable_shop_filterAdditionalShopLines": [filterAdditionalShopLines, "Nur das jeweils erste Angebot eines Verk&auml;ufers anzeigen (Sortierung beachten!)", "Weitere Angebote eines Verk&auml;ufers f&uuml;r die gleiche Sache (inkl. Anzahl) zu verschiedenen Preisen werden ausgeblendet und die Anzahl wird dem Verk&auml;ufer vorangestellt. Z.B. &quot;[+4]&quot;, also 4 weitere Angebote derselben Sache. Ein Klick darauf f&uuml;gt die ausgeblendeten Angebote wieder ein.<br><b>Achtung:</b> Es wird das erste Angebot behalten entsprechend der Sortierung, also ggf. nicht das billigste."],
  "eba_enable_shop_remember_prices"          : [rememberShopPrices, "Preise im Shop wiederverwenden", ""],
  "eba_enable_shop_separator"                : [shopSeparator, "Kleinanzeigen-Eintr&auml;ge trennen", "Optische Trennung in der Tabelle."],
  "eba_enable_stock_filter"                  : [processStock, "Ameisen im Lager zusammenfassen"],
  "eba_enable_copy_percentages"              : [copyHungerPercentages, "Hunger-Prozente mit Nachkommastelle"],
  "eba_enable_formi_move_form"               : [processSingleFormicariumView, "F&uuml;tterformular &uuml;ber die Futtertabelle schieben"],
  "eba_enable_key_navi"                      : [enableKeyNavi, "Mit v und n (bzw. q und e) zwischen Formicarien navigieren, mit z bzw. p f&uuml;ttern"],
  "eba_enable_profile_nav"                   : [ebaProfileNav, "Auf Spielerprofilen zur vorherigen/n&auml;chsten ID bl&auml;ttern (Links)", "Auf Spielerprofilen erscheinen links und rechts neben dem Spielernamen die Links <i>vorherige ID</i> / <i>n&auml;chste ID</i> (ID &minus;1 / +1). Nur Navigation, es gibt keine automatischen Abrufe."],
  "eba_enable_profile_hotkeys"               : [ebaProfileHotkeys, "Profil-Bl&auml;ttern mit Q / E", "Auf Spielerprofilen mit Q / E zum vorherigen / n&auml;chsten Spieler (ID &minus;1 / +1) bl&auml;ttern. Nur Navigation per Tastendruck, es gibt keine automatischen Abrufe. Wirkt nicht in Eingabefeldern und nicht mit Strg/Alt/Meta."],
  "eba_enable_always_show_shop_prices"       : [alwaysShowShopPrices, "Ameisenshop-Preise immer zeigen", "Links neben dem Ameisenshop-Men&uuml;eintrag. Kann sein, dass nicht jeder Browser das richtig (verkleinert) darstellt."],
  "eba_enable_highlight_shop_prices"         : [highlightShopPrices, "Ameisenshop-Preise f&auml;rben", "Preise ab 95 % des H&ouml;chstpreises gelb, ab 98 % sanft rot, bei 100 % dunkelrot mit wei&szlig;er Schrift."],
  "eba_enable_shop_price_history"            : [ebaShopPriceHistory, "Ankaufspreise des Ameisenshops festhalten und als Diagramme zeigen", "Die Ankaufspreise (<i>shop.php?cat=99</i>) werden je Tick einmal pro Art festgehalten: bei der st&uuml;ndlichen Preisabfrage der Men&uuml;anzeige und bei jedem Besuch der Seite. Es gibt keine zus&auml;tzlichen Abrufe. Unter der Kurstabelle erscheint je Art ein Diagramm (zwei nebeneinander, auf dem Handy untereinander) mit gemessenem Minimum, Maximum und der Spanne. Die Werte stammen aus den eigenen Messungen, nicht aus der Spielhilfe; sie werden wie die anderen Historien exportiert und per WebDAV abgeglichen."],
  "eba_enable_shop_price_minmax"            : [ebaShopPriceMinMax, "Ankauf: gemessenes Min./Max. in der Kurstabelle", "Die Kurstabelle des Ankaufs (<i>shop.php?cat=99</i>) bekommt eine Kopfzeile <i>Art | Preis | gem. min/max</i> und rechts neben jedem Preis das selbst gemessene Minimum/Maximum der gesamten Reihe, z.B. <i>1,72 &euro;/2,44 &euro;</i> (ohne Messwerte <i>unbekannt</i>; der Tooltip nennt Anzahl und erste Messung). Ist die Option aus, bleibt die Tabelle wie vom Spiel. Die Werte kommen aus den eigenen Messungen; erfasst wird nur mit der Option <i>Ankaufspreise des Ameisenshops festhalten und als Diagramme zeigen</i>. Ohne sie erscheinen vorhandene Werte, es kommen aber keine neuen hinzu und es gibt keine Diagramme."],
  "eba_enable_stat_beautify"                 : [statBeautify, "Statistik verbessern", "Einf&uuml;gen von 1.000er-Trennzeichen und Tooltips, die die Differenz zu den eigenen Punkten anzeigen. Das Avatar-Bild oben rechts bekommt als Tooltip die eigene Punkte-Entwicklung pro Stunde."],
  "eba_enable_process_jobs"                  : [processJobOffers, "Jobs/Forschungen mit Informationen anreichern", "Stundenlohn und Dauer (nach Abschluss der aktuellen Aktion) anzeigen und bei den Suchen die Endzeit in der Auswahl der Dauer. Die laufende Aktion (Internet-Startseite, Arbeitsamt, Forschung) bekommt ebenfalls die Endzeit, ein laufender Job zus&auml;tzlich den Stundenlohn (sobald die Jobdauer bekannt ist)."],
  "eba_enable_formi_statistic"               : [updateFormiStatistic, "Formicarien-Statistik", "Wird aktualisiert bei jedem Aufruf der Formicarien-&Uuml;bersicht. Aufzurufen dort mit dem Link <i>Statistik</i> bei jedem Formicarium. Optimiert zum Kopieren und Einf&uuml;gen in Excel und Co. Die Werte werden auch genutzt, um die Entwicklung von Eiern, Larven, Puppen, Ameisen und Punkten pro Stunde als jeweiligen Tooltip anzuzeigen. In der Formicarium-Einzelansicht stehen die Links <i>Verlauf | CSV | Tabelle</i> unter den Hungerleisten."],
  "eba_enable_food_snapshot"                 : [ebaFoodSnapshotDetail, "Futterbestand, Ausbruchschutz und Belegung pro Tick festhalten", "Beim ersten Aufruf der Formicarien-&Uuml;bersicht nach einem Tick wird die Futtertabelle jedes Formicariums samt Ausbruchschutz (Typ und Prozent, z.B. <i>PTFE 97,4</i>) im Hintergrund aus der Detailansicht geholt und in der Formicarien-Statistik erg&auml;nzt. Aus derselben Seite werden die Nummer jedes Futterpostens (hinter dem Zustand, z.B. <i>69% #118115885</i>) und die Belegung von Formicarium und Nest in Prozent (z.B. <i>48,8 / 29</i>) mitgeschrieben; die Belegung steht in der Tabelle und im CSV in zwei zus&auml;tzlichen Spalten. Es gibt keine zus&auml;tzlichen Abrufe. Wird die Detailansicht des Formicariums vorher aufgerufen, wird der Bestand direkt beim Laden bzw. unmittelbar vor dem F&uuml;ttern erfasst (Zustand vor dem F&uuml;ttern). Funktioniert nur zusammen mit der Formicarien-Statistik."],
  "eba_enable_feed_log"                      : [ebaFeedLog, "F&uuml;tterungen mitschreiben", "Jede vom Spiel best&auml;tigte F&uuml;tterung (Meldung <i>1g gemixtes Zuckerwasser gef&uuml;ttert</i>) wird als eine Zeile festgehalten: Tick, Formicarium, Sorte, Gramm, Nummer des neuen Futterpostens (falls eindeutig erkennbar) und Zeitpunkt. Eine gemeinsame Reihe f&uuml;r alle Kolonien; in der Tabelle einer Kolonie (Link <i>Tabelle</i>) stehen darunter ihre letzten F&uuml;tterungen. Ohne Best&auml;tigung des Spiels (Fehlermeldung, zu wenig Vorrat) wird nichts geschrieben. Es gibt keine zus&auml;tzlichen Abrufe; erfasst wird nur, was du selbst &uuml;ber die Detailansicht f&uuml;tterst (Button oder Taste z/p)."],
  "eba_enable_zucht_log"                     : [ebaZuchtLog, "Futtertierzucht protokollieren", "Beim Aufruf der Seite <i>Futtertierzucht</i> (<i>ameisenzimmer.php?cat=8</i>) wird je Zuchtbox eine Zeile festgehalten: Tick, Box, Art, Beh&auml;ltergr&ouml;&szlig;e (800/400), Anzahl, Platzverbrauch %, Status %, Lagerbestand der Art und Zeitpunkt. Eine gemeinsame Reihe f&uuml;r alle Boxen. Identische Werte werden im selben Tick nicht doppelt geschrieben; &auml;ndern sie sich (z.B. nach Versorgen oder +/-), kommt eine neue Zeile hinzu, bei der die ausl&ouml;sende Aktion (+/-) mitgeschrieben wird. Erfasst wird beim eigenen Aufruf der Seite und zus&auml;tzlich durch einen einzigen Hintergrundabruf der Seite <i>ameisenzimmer.php?cat=8</i> je Tick (nach Tickende, wie beim Lagerbestand; auch ohne Zucht wird je Tick einmal abgerufen, damit Daten ab dem ersten Tick mit aufgestellter Zucht erfasst werden). Die Reihe wird wie die anderen Historien exportiert und per WebDAV abgeglichen."],
  "eba_enable_zucht_rechner"                 : [ebaZuchtRechner, "Zucht-Rechner &bdquo;Optimum f&uuml;r X Stunden&ldquo;", "Auf der Seite <i>Futtertierzucht</i> (<i>ameisenzimmer.php?cat=8</i>) oben ein kleiner Rechner: Schieberegler 1&ndash;24 Stunden, Art (Waldschaben, Mehlw&uuml;rmer, Heimchen), Beh&auml;lter (gro&szlig; 800 / klein 400) und Variante (nur beim Aufstellen versorgt / st&uuml;ndlich versorgt). Ausgabe: empfohlene Startmenge und erwarteter Zuwachs, aus einer festen Tabelle (keine Berechnung im Browser, keine Abrufe). Die Auswahl wird nur auf diesem Ger&auml;t gemerkt und nicht per WebDAV abgeglichen."],
  "eba_enable_bg_indicator"                  : [ebaBgIndicatorInit, "Hinweis bei Hintergrund-Abrufen anzeigen", "Solange openEBA im Hintergrund arbeitet (Tick-Dauer, Lager, Futtertierzucht, Futter-Warteschlange, Shop-Preise, Sammlung, WebDAV-Abgleich), erscheint unten rechts eine kleine Plakette mit Fortschritt und Warteschlange, z.&nbsp;B. <i>openEBA 2/4 &middot; Zucht &hellip; &middot; noch: Shop-Preise, WebDAV</i> oder <i>openEBA 3/4 &middot; WebDAV 3/12</i>. Danach steht ca. 3&nbsp;Sekunden <i>openEBA: fertig</i> (bzw. mit Fehleranzahl) da, dann verschwindet sie. Beim Dar&uuml;berfahren zeigt sie die Liste mit dem Status je Aufgabe. Es ist ein einziges Element ohne Animation; im Leerlauf kostet es nichts (nur ein einmaliger Zeitgeber f&uuml;r das Ausblenden)."],
  "eba_enable_mark_shop_messages"            : [enableMarkShopMessages, "Option zum Markieren von Kleinanzeigen-Nachrichten einblenden"],
  "eba_enable_sum_multiple_messages"         : [sumMultipleMessages, "Gleichartige Nachrichten zusammenfassen", "Nachrichten desselben Benutzers mit demselben Betreff werden zusammengefasst. Der Haken zum L&ouml;schen bezieht sich auf alle zusammengefassten Nachrichten!"],
  "eba_enable_message_filter"                : [enableMessageFilter, "Nachrichten nach Absendern filtern", "Pflege der Suchbegriffe in der Liste unten. In den Nachrichten wird der Absender gepr&uuml;ft, ob er einen der Suchbegriffe enth&auml;lt. Falls ja, wird die Zeile ausgeblendet.<br>Z.B. blendet der Eintrag <i>Pepper</i> alle Nachrichten von Pepper aus, aber auch die Nachrichten eines Spielers namens \"Pepperoni\"."],
  "eba_enable_research_level"                : [researchLevelCorrection, "Forschungsstufe um 1 verringern", "Korrigiert die angezeigte Stufe um 1 nach unten, auf die Stufe, die man tatsächlich erforscht hat."],
  "eba_modify_gui"                           : [modifyGUI, "GUI anpassen", "- Breitenanpassungen<br>- Zeilenumbruch in den Kleinanzeigen verhindern<br>- Meldungen in den Kopf verschieben, damit sie nicht das Layout st&ouml;ren."],
  "eba_enableBookmarks"                      : [enableBookmarks, "Bookmarks einblenden", "Pflege der Bookmarks in der Liste unten. Sie werden an das Navigationsmen&uuml; links gehängt."],
  "eba_snow"                                 : [initSnow, "Schnee"],
  "eba_enable_food_move_form"                : [foodMoveForm, "Dialog 'Futtertierzucht einrichten' an den Anfang der Seite schieben"],
  "eba_enable_form_move_form"                : [formiMoveForm, "Dialog 'Formicarium einrichten' an den Anfang der Seite schieben"],
  "eba_enable_stock_sort"                    : [sortStock, "Nester und Formicarien im Lager nach Größe statt alphabetisch ordnen"],
  "eba_enable_show_inventory"                : [showInventory, "Inventar in der Seitenleiste anzeigen", "Bestimmte Items aus dem Lager in der linken Seitenleiste anzeigen. Begriffe werden in der unteren Liste gepflegt. Ein Begriff z&auml;hlt zun&auml;chst als exakter Name, sonst als Teilstring mit der Summe aller Treffer (z.B. <i>Nest</i> = alle Nester). Ameisen mit <i>@Lasius niger</i> (K&ouml;niginnen/Arbeiterinnen). Der Lagerstand wird h&ouml;chstens einmal pro Tick im Hintergrund geholt."],
  "eba_enable_stock_history"                 : [ebaStockHistory, "Lagerbestand je Tick festhalten", "Je Tick wird einmal das Lager (Futter, Zubeh&ouml;r, Formicarien und Nester, M&ouml;bel, Ameisen) mit Zeitstempel festgehalten. Auf der Lagerseite direkt aus der Seite, sonst durch einen einzigen Hintergrundabruf der Lagerseite nach Ende des Ticks."],
  "eba_enable_global_statistic"              : [updateGlobalStatistic, "Geld, Punkte und Tickl&auml;nge historisieren", "Je Tick wird einmal der Geldbestand, die Punktzahl und die Dauer des letzten Ticks mit Zeitstempel festgehalten. Die Erfassung l&auml;uft auf jeder Spielseite (die Werte stehen in der Statusbox oben), aber immer nur einmal pro Tick."],
  "eba_enable_search_statistic"              : [updateSearchStatistic, "Futter- und Ameisensuchen vollst&auml;ndig historisieren", "Das Spiel zeigt nur die letzten Ergebnisse einer Futtersuche bzw. K&ouml;niginnensuche. Beim Aufruf der jeweiligen Seite wird die angezeigte Tabelle mit der gespeicherten Historie verschmolzen, sodass auch &auml;ltere Treffer erhalten bleiben."],
  "eba_enable_history_compaction"            : [function(){}, "Historien ausd&uuml;nnen, wenn sie zu gro&szlig; werden", "Ohne diese Option wachsen die Historien unbegrenzt (bisheriges Verhalten). Mit der Option wird in einer Reihe ab " + EBA_HIST_MAX_LINES + " Zeilen aus der <b>&auml;lteren H&auml;lfte</b> jede zweite Zeile entfernt. Die j&uuml;ngere H&auml;lfte und die Kopfzeile bleiben unangetastet. <b>Achtung:</b> Das entfernt alte Messpunkte unwiderruflich. Den aktuellen Speicherverbrauch zeigt die Zeile unten. Vertr&auml;gt sich nicht mit dem WebDAV-Abgleich, der ist bei eingeschalteter Kompaktierung gesperrt."],
  "eba_enable_max_points"                    : [showMaxPoints, "Maximale Punktzahl in der Formicarien-&Uuml;bersicht anzeigen", "Hinter den Punkten jedes Formicariums erscheint die maximal erreichbare Punktzahl, z.B. <i>12340 / 50000</i>, dahinter der Punktezuwachs im letzten Tick aus der Formicarien-Statistik, z.B. <i>12340 / 50000 +37</i> (gr&uuml;n, bei Verlust orange mit &minus;, ohne Zuwachs <i>&plusmn;0</i>). Liegen zwischen den beiden j&uuml;ngsten Statistikzeilen mehrere Ticks, steht der Durchschnitt je Tick mit <i>&#8960;</i>. Ohne Statistikdaten erscheint kein Zuwachs. Bei monogynen Arten ist das ein harter Wert, bei polygynen Arten wird der Zuwachs je weiterer K&ouml;nigin eingerechnet (auf dem Speedserver mit anderen Werten als auf dem Normalserver). Der Tooltip zeigt Arbeiterinnen-Maximum, Auslastung in Prozent und die Punkte je Arbeiterin laut Tabelle. Quelle der Werte ist die Spielhilfe; f&uuml;r zwei Arten ist der polygyne Zuwachs auf dem Speedserver dort unbekannt, dann erscheint ab zwei K&ouml;niginnen ein <i>?</i>."],
  "eba_enable_webdav_sync"                   : [enableWebdavSync, "Historien per WebDAV/Nextcloud zwischen Ger&auml;ten abgleichen", "Jede Zeitreihe (Formicarien, Futter, Geld, Punkte, Tickl&auml;nge, Suchen) liegt als eigene Datei in einem WebDAV-Ordner und wird mit den lokalen Daten verschmolzen, h&ouml;chstens einmal pro Tick und nur f&uuml;r den aktuellen Server. Lokal geht dabei nie etwas verloren. Einrichtung unten unter <i>Abgleich der Historien per WebDAV</i>; der automatische Abgleich startet erst nach einem erfolgreichen <i>Verbindung testen</i> auf diesem Ger&auml;t. Tampermonkey fragt dabei einmal, ob das Skript den Host erreichen darf. Ein Skriptmanager, der stattdessen hart blockt, braucht im Skriptkopf eine Zeile <i>// @connect &lt;host&gt;</i>. Optionen, Filter und Notizen werden nie abgeglichen; Ausnahme sind die Kolonie-Markierungen und die gesuchten Arten, aber nur mit dem Haken <i>Markierungen (Kolonien und gesuchte Arten) mit abgleichen</i> (standardm&auml;&szlig;ig aus). Vertr&auml;gt sich nicht mit der Kompaktierung."],
  "eba_enable_search_history_view"          : [showSearchHistory, "Alle gespeicherten Ergebnisse unter draussen.php?cat=3 anzeigen", "Zeigt unter jeder der beiden Ergebnistabellen des Spiels (Ameisensuche, Futtertiersuche; nur die letzten 10) eine einklappbare Tabelle mit den &auml;lteren gespeicherten Ergebnissen, neueste oben, samt kurzen Summen. Die Erfassung wird auf dieser Seite selbst angesto&szlig;en (Option <i>Futter- und Ameisensuchen vollst&auml;ndig historisieren</i> ist nicht n&ouml;tig, aber die Historie w&auml;chst nur, wenn die Seite aufgerufen wird). Wird keine Tabelle erkannt, erscheint ein kleiner Hinweis."],
  "eba_enable_search_wanted"                 : [ebaSearchWanted, "Gesuchte Ameisenarten in den Suchergebnissen hervorheben", "Im Ergebnis der Ameisensuche unter <i>draussen.php?cat=3</i> wird der Artname der unten gew&auml;hlten Arten fett auf dunklem Hintergrund markiert, die Zeile bleibt sonst unver&auml;ndert. Gilt auch f&uuml;r die &auml;lteren gespeicherten Ergebnisse (Option <i>Alle gespeicherten Ergebnisse ... anzeigen</i>); die Futtertiersuche ist nicht betroffen. Die Auswahl der Arten steht direkt unter dieser Option (einklappbar) und gilt je Server getrennt (Normal-/Speedserver). Mit dem Haken <i>Markierungen mit abgleichen</i> im WebDAV-Abschnitt wird die Auswahl zwischen Ger&auml;ten abgeglichen. Es werden keine zus&auml;tzlichen Abrufe an den Spielserver gemacht."],
  "eba_enable_formi_mark"                    : [ebaFormiMark, "Kolonien im Ameisenzimmer markieren", "Rechts neben dem Artnamen jeder Kolonie (Formicarien-&Uuml;bersicht und Einzelansicht) erscheint ein kleines Symbol. Ein Klick wechselt reihum: leer, Stern (Name gelb hinterlegt), Ausrufezeichen (Name rot hinterlegt), Haken (Name grau ged&auml;mpft). Die Markierung wird je Server lokal gespeichert, in Export/Import mitgenommen und, wenn im WebDAV-Abschnitt <i>Markierungen mit abgleichen</i> gesetzt ist, zwischen Ger&auml;ten abgeglichen (je Eintrag z&auml;hlt die j&uuml;ngere &Auml;nderung, auch das Entmarkieren). Beim Vergessen einer Kolonie wird ihre Markierung gel&ouml;scht, beim Kolonie-Umzug geht sie auf die gr&ouml;&szlig;ere ID &uuml;ber."],
  "eba_enable_growth_percent"                : [showGrowthPercent, "Auswachszustand der Kolonien in Prozent anzeigen", "Hinter den Punkten (bei aktivierter maximaler Punktzahl dahinter) steht in Klammern der Auswachszustand, z.B. <i>4998 / 5000 +37 (99,9 %)</i> (ohne maximale Punktzahl <i>4998 +37 (99,9 %)</i>; der Zuwachs im letzten Tick kommt aus der Formicarien-Statistik) in Formicarien-&Uuml;bersicht und Einzelansicht: Arbeiterinnen geteilt durch die maximalen Arbeiterinnen der Art (bei polygynen Arten mit dem Zuwachs je K&ouml;nigin laut Polygynierechner wie bei der maximalen Punktzahl, bei unbekanntem Zuwachs ein <i>?</i>). Die Prozentzahl wird abgeschnitten, nicht gerundet. Die Farbe zeigt die Wachstumsphase: unter 24 % Anlaufphase (blau), 24&ndash;94 % Hauptwachstumsphase (gr&uuml;n), ab 94 % Endphase (gelb), 100 % ausgewachsen (hell, fett). Ist das Nest zu mehr als 75 % belegt, erscheint ein oranges <i>&#9888;</i>, denn das bremst das Wachstum (in der Einzelansicht mit der Belegung des Spiels, in der &Uuml;bersicht nur, wenn schon die Arbeiterinnen allein dar&uuml;ber liegen). Der Tooltip zeigt Phase, ob Nest oder Formicarium zuerst voll ist (z.B. <i>Nest voll bei ca. 5.000 Arbeiterinnen</i>) und die Belegung. Der Platzbedarf der Brut ist nicht eingerechnet."],
  "eba_enable_max_habitat"                   : [showMaxHabitat, "Formicarium-Einzelansicht: h&ouml;chstens ben&ouml;tigtes Formicarium bzw. Nest anzeigen", "In der Formicarium-Detailansicht unter &bdquo;Formicarium wechseln&ldquo; und &bdquo;Nest wechseln&ldquo; anzeigen, welches Formicarium bzw. Nest die Art h&ouml;chstens braucht (Platzbedarf &times; maximale Arbeiterinnen, beim Nest mit gesch&auml;tzter Brut: die kleinste Behausung, die bei 98&nbsp;% der H&ouml;chstzahl an Arbeiterinnen h&ouml;chstens 100&nbsp;% belegt ist (&uuml;ber 75&nbsp;% nur als Hinweis); bei polygynen Arten wird die aktuelle K&ouml;niginnenzahl eingerechnet). Dahinter steht ein Symbol: <i>&uarr;</i> = dein Formicarium/Nest ist kleiner als empfohlen, <i>75&nbsp;%</i> = passt, ist aber bei 98&nbsp;% der H&ouml;chstzahl &uuml;ber 75&nbsp;% belegt, <i>&#9888;</i> = gr&ouml;&szlig;er als n&ouml;tig (belegt unn&ouml;tig Regalpl&auml;tze), <i>?</i> = bei mehreren K&ouml;niginnen h&auml;ngt der Bedarf von ihrer Zahl ab; passt es genau, steht kein Symbol. Der Tooltip <i>Rechnung</i> zeigt die Rechnung."],
  "eba_enable_history_charts"                : [enableHistoryCharts, "Verlaufsgrafiken f&uuml;r Geld, Punkte und Formicarien", "Beim &Uuml;berfahren von <i>Geld</i> und <i>Punkte</i> in der Kopfzeile erscheint eine kleine Kurve aus den gespeicherten Werten. Ein Klick darauf &ouml;ffnet unter <i>Statistik</i> die Seite <i>openEBA-Verlauf</i> mit gro&szlig;en Diagrammen (Geld, Punkte, Tickl&auml;nge, je Formicarium Arbeiterinnen, Punkte, Brut und Hunger). Die Kurven brauchen die Optionen <i>Geld, Punkte und Tickl&auml;nge historisieren</i> bzw. <i>Formicarien-Statistik</i>."],
  "eba_enable_overview_escape_bar"           : [ebaNoop, "Ausbruchschutz in der &Uuml;bersicht mit Prozentbalken", "Zeigt in der Zeile <i>Ausbruchschutz</i> zus&auml;tzlich einen Prozentbalken vor dem Text. Wirkt nur, wenn die Option <i>Ausbruchschutz in der Formicarien-&Uuml;bersicht anzeigen</i> aktiv ist; ohne diese Option erscheint nur der Text (z.B. <i>97,4 % PTFE</i>)."],
  "eba_enable_overview_escape"               : [showOverviewEscape, "Ausbruchschutz in der Formicarien-&Uuml;bersicht anzeigen", "Unter dem Hunger (Proteine) bzw. dem Pilzstatus jeder Kolonie erscheint eine Zeile <i>Ausbruchschutz</i> mit Balken, Prozentwert (z.B. <i>97,4 %</i>; die Art, z.B. PTFE, steht im Tooltip). Das Spiel zeigt ihn in der &Uuml;bersicht nicht; der Wert stammt aus der zuletzt festgehaltenen Futter-Historie (daf&uuml;r muss die Option <i>Futterbestand und Ausbruchschutz pro Tick festhalten</i> aktiv sein). Stammt der Wert nicht aus dem aktuellen Tick, erscheint er blasser und kursiv, der Tooltip nennt den Zeitpunkt; solange ein Abruf aussteht, erscheint dahinter ein &#9203;. Sobald der Hintergrundabruf den neuen Wert geholt hat, wird die Zeile automatisch normal dargestellt. Den Prozentbalken schaltet die separate Option <i>mit Prozentbalken</i> zu. Unter 20 % orange, unter 10 % rot."],
  "eba_enable_spielhilfe"                    : [enableSpielhilfe, "Spielhilfe im Lexikon anzeigen (Community-Daten)", "F&uuml;gt unter <i>lexikon.php</i> den Men&uuml;punkt <i>openEBA: Spielhilfe</i> ein: Ameisen-Steckbriefe mit Bildern, Artenvergleich (Arten im Shop und nicht im Shop), Wohnungen, Forschungsbaum als Grafik, Forschungsziele und -bonus, Jobs, ASW-Aktionen, Futter. Die Daten stammen haupts&auml;chlich aus der Community-Spielhilfe (Excel), erweitert um Daten aus dem Lexikon, und sind <b>nicht vom Spielbetreiber</b>. Bilder werden vom Spielserver geladen, der Reiter l&auml;dt sie erst beim Anzeigen."],
  "eba_enable_spielhilfe_everywhere"         : [ebaSpielhilfeEverywhere, "Spielhilfe &uuml;berall zug&auml;nglich", "F&uuml;gt auf jeder Seite mit Men&uuml;leiste links ganz unten, unter den Bookmarks, den Link <i>openEBA: Spielhilfe</i> ein (Ziel: <i>lexikon.php#eba-spielhilfe</i>). Setzt <i>Spielhilfe im Lexikon anzeigen</i> voraus: Wird diese Option eingeschaltet, schaltet sich jene mit ein; wird jene ausgeschaltet, schaltet sich diese mit aus."],
  "eba_enable_search_species"               : [ebaSearchSpecies, "Findbare Arten bei den Suchorten anzeigen (Ameisen suchen)", "F&uuml;gt unter <i>nach Drau&szlig;en &rarr; Ameisen suchen</i> bei jedem Suchort zwischen Beschreibung und Dauer eine kleine Zeile <i>Findbare Arten</i> ein. Die Zuordnung stammt aus der Community-Spielhilfe (Excel), ist <b>nicht vom Spielbetreiber</b> und kann unvollst&auml;ndig sein; Arten im Shop sind getrennt aufgef&uuml;hrt. Es werden keine zus&auml;tzlichen Anfragen gestellt."],
  "eba_enable_lexikon_food_life"            : [ebaLexikonFoodLife, "Haltbarkeit der Futter im Lexikon anzeigen", "F&uuml;gt unter <i>lexikon.php?cat=4</i> (Futter) in jeder Kachel unter <i>Zersetzungsrate</i> die Zeile <i>Haltbarkeit</i> ein: Zeit, bis die Frische von allein 0,0&nbsp;% erreicht. Je Tick werden die Prozentpunkte der Zersetzungsrate abgezogen, also 100&nbsp;% / Rate Ticks (aufgerundet); angezeigt f&uuml;r den aktuellen Server (Normalserver 1 Tick = 60 min, Speedserver 12 min). Der Tooltip zeigt die Rechnung und den Wert des anderen Servers. Es werden keine zus&auml;tzlichen Anfragen gestellt."]
}
const shopPriceLimits = {
  "Camponotus ligniperda": 6.34,
  "Formica fusca": 4.39,
  "Lasius flavus": 2.44,
  "Lasius niger": 1.47,
  "Myrmica rubra": 3.03,
  "Crematogaster scutellaris": 10.24,
  "Messor barbarus": 8.29,
  "Pheidole pallidula": 12.19,
  "Camponotus substitutus": 23.89,
  "Polyrhachis dives": 43.39,
  "Acromyrmex spec.": 49.24
}
const nonfood = ["Arena", "Formicarium", "Anlage", "Reagenzglas", "Nest", "Ausbruchschutz", "Zuchtbeh", "Kommode"];
const antcat = {
  "Camponotus herculeanus": 1,
  "Camponotus ligniperda": 1,
  "Formica fusca": 1,
  "Formica sanguinea": 1,
  "Lasius emarginatus": 1,
  "Lasius flavus": 1,
  "Lasius fuliginosus": 1,
  "Lasius niger": 1,
  "Myrmica rubra": 1,
  "Myrmica ruginodis": 1,
  "Ponera coarctata": 1,
  "Solenopsis fugax": 1,
  "Temnothorax nylanderi": 1,
  "Anochetus ghilianii": 2,
  "Aphaenogaster senilis": 2,
  "Camponotus cruentatus": 2,
  "Camponotus lateralis": 2,
  "Cataglyphis velox": 2,
  "Crematogaster scutellaris": 2,
  "Lasius grandis": 2,
  "Messor barbarus": 2,
  "Messor structor": 2,
  "Pheidole pallidula": 2,
  "Plagiolepis pygmaea": 2,
  "Acromyrmex spec.": 3,
  "Acromyrmex versicolor": 3,
  "Camponotus sericeus": 3,
  "Camponotus substitutus": 3,
  "Messor alexandri": 3,
  "Myrmecia chrysogaster": 3,
  "Myrmecia pavida": 3,
  "Myrmecocystus mexicanus": 3,
  "Pheidologeton diversus": 3,
  "Polyrhachis dives": 3,
  "Marsameise": 3
}
// Maximalwerte je Ameisenart, Quelle: Spielhilfe-Excel, Blatt "Ameisen".
// Die Schlüssel sind identisch mit denen von antcat (Harness-Test sichert das ab).
//   p    = Punkte bei einer Königin und voller Kolonie        (Spalte B = C * P)
//   a    = Arbeiterinnen bei einer Königin                    (Spalte C)
//   poly = true: polygyn, weitere Königinnen erhöhen das Maximum (Spalte F)
//   pn   = polygyner Zuwachs an Arbeiterinnen je weiterer Königin, Normalserver (Spalte G)
//   ps   = dito Speedserver (Spalte H); null = in der Spielhilfe als "???" unbekannt
//   n    = Platzbedarf im Nest bei a Arbeiterinnen            (Spalte M = C * Q)
//   f    = Platzbedarf im Formicarium bei a Arbeiterinnen     (Spalte N = C * R)
//   b    = Platzbedarf der Brut je Arbeiterin im Nest         (Spalte O); geht nur als Untergrenze von br ein (ebaBrutRate)
//   br   = Brut (Eier+Larven+Puppen) je Arbeiterin der ausgewachsenen Kolonie, aus Messungen geschätzt (nur Arten mit Messreihe,
//          siehe ebaBrutRate / EBA_BRUT_STD); die Brut zählt im Nest voll mit, im Formicarium nicht
// Punkte werden immer als Math.floor(arbeiterinnen * p / a) gerechnet (das Spiel
// rundet ab, an Messdaten belegt). Dadurch bleiben alle Werte Ganzzahlen aus
// dem Blatt; die krummen Float-Werte der Spalten Q/R (z.B. 7.0000000000000007E-2)
// kommen hier bewusst nicht vor.
const antmax = {
  // --- Einheimische Arten (Blatt "Ameisen", Zeile 2) ---
  "Camponotus herculeanus":    { p: 5000, a: 10000, poly: false, n: 4000, f: 4000, br: 0.36 },
  "Camponotus ligniperda":     { p: 4000, a: 10000, poly: false, n: 4000, f: 4000 },
  "Formica fusca":             { p: 1250, a: 5000, poly: true, pn: 2000, ps: 3000, n: 1000, f: 1000, br: 0.20 },
  "Formica sanguinea":         { p: 10000, a: 10000, poly: true, pn: 2000, ps: 2000, n: 3000, f: 3000 },
  "Lasius emarginatus":        { p: 15000, a: 50000, poly: false, n: 5000, f: 5500 },
  "Lasius flavus":             { p: 12000, a: 100000, poly: false, n: 10000, f: 2000, br: 0.18 },
  "Lasius fuliginosus":        { p: 500000, a: 1000000, poly: true, pn: 50000, ps: null, n: 100000, f: 110000 },
  "Lasius niger":              { p: 5000, a: 50000, poly: false, n: 5000, f: 7500, br: 0.16 },
  "Myrmica rubra":             { p: 4000, a: 20000, poly: true, pn: 5000, ps: 10000, n: 3000, f: 4000, br: 0.12 },
  "Myrmica ruginodis":         { p: 30000, a: 100000, poly: true, pn: 10000, ps: 80000, n: 20000, f: 20000 },
  "Ponera coarctata":          { p: 2500, a: 125, poly: false, n: 6.25, f: 12.5 },
  "Solenopsis fugax":          { p: 125000, a: 250000, poly: false, n: 17500, f: 25000, br: 0.15 },
  "Temnothorax nylanderi":     { p: 250, a: 250, poly: false, n: 12.5, f: 25, br: 0.24 },
  // --- Südeuropäische Arten (Blatt "Ameisen", Zeile 17) ---
  "Aphaenogaster senilis":     { p: 5000, a: 10000, poly: false, n: 3000, f: 3000, br: 0.49 },
  "Anochetus ghilianii":       { p: 10000, a: 100, poly: false, n: 12, f: 12 },
  "Camponotus cruentatus":     { p: 70000, a: 100000, poly: false, n: 45000, f: 45000, br: 0.29 },
  "Camponotus lateralis":      { p: 75000, a: 10000, poly: false, n: 3500, f: 3500 },
  "Cataglyphis velox":         { p: 13000, a: 10000, poly: true, pn: 5000, ps: null, n: 4000, f: 6000 },
  "Crematogaster scutellaris": { p: 35000, a: 100000, poly: false, n: 10000, f: 20000 },
  "Lasius grandis":            { p: 80000, a: 100000, poly: false, n: 10000, f: 9000 },
  "Messor barbarus":           { p: 35000, a: 100000, poly: false, n: 40000, f: 40000 },
  "Messor structor":           { p: 45000, a: 100000, poly: true, pn: 10000, ps: 75000, n: 35000, f: 35000 },
  "Pheidole pallidula":        { p: 50000, a: 250000, poly: false, n: 25000, f: 50000, br: 0.25 },
  "Plagiolepis pygmaea":       { p: 100000, a: 500000, poly: true, pn: 100000, ps: 300000, n: 12500, f: 12500, b: 0.02 },
  // --- Exotische Arten (Blatt "Ameisen", Zeile 30) ---
  "Acromyrmex spec.":          { p: 120000, a: 100000, poly: false, n: 55000, f: 45000, b: 0.4, br: 0.25 },
  "Acromyrmex versicolor":     { p: 150000, a: 100000, poly: true, pn: 20000, ps: 80000, n: 55000, f: 45000, b: 0.4 },
  "Camponotus sericeus":       { p: 250000, a: 50000, poly: false, n: 30000, f: 30000 },
  "Camponotus substitutus":    { p: 80000, a: 80000, poly: false, n: 36000, f: 36000 },
  "Messor alexandri":          { p: 150000, a: 100000, poly: false, n: 40000, f: 40000, br: 0.25 },
  "Myrmecia chrysogaster":     { p: 70000, a: 1000, poly: false, n: 300, f: 400 },
  "Myrmecia pavida":           { p: 50000, a: 1000, poly: false, n: 400, f: 500, br: 0.34 },
  "Myrmecocystus mexicanus":   { p: 168000, a: 120000, poly: false, n: 36000, f: 60000, b: 0.25 },
  "Pheidologeton diversus":    { p: 130000, a: 100000, poly: true, pn: 25000, ps: 25000, n: 30000, f: 40000 },
  "Polyrhachis dives":         { p: 90000, a: 100000, poly: true, pn: 10000, ps: 75000, n: 30000, f: 50000, b: 0.25 },
  "Marsameise":                { p: 50000, a: 500, poly: false, n: 200, f: 200, b: 0.3 },
}
// Brut je Arbeiterin für die Nestrechnung. Messung (Formicarien-Statistik, 24 Kolonien, 13 Arten, Stand 19.12.2026): Brut/Arbeiterinnen
// liegt je Art zwischen 0,12 und 0,49 und ist über die Wachstumsphasen weitgehend stabil. antmax[..].br = oberes Quantil (P90) der
// Messreihe je Art (bei nur in der Anlaufphase gemessenen Arten +0,05). Arten ohne Messung: EBA_BRUT_STD = oberes Quantil
// (P90) der 13 Artwerte. Liegt die Spalte "Brut je Arbeiterin" der Spielhilfe (antmax.b) höher, gilt sie.
// Das Nest zählt die Brut mit Gewicht ~1 (Messung: k = 1,0 +/- 0,04 bei Lasius niger, Camponotus cruentatus, Acromyrmex spec.;
// Myrmecia pavida ~0,8, einzelne Arten >1). Vorsichtig wird mit 1 gerechnet. Geschätzt, nicht aus dem Spiel bekannt.
var EBA_BRUT_STD = 0.36;
function ebaBrutRate(e) {
  var m = (e && e.br != null) ? e.br : EBA_BRUT_STD;
  return Math.max(m, (e && e.b) || 0);
}

// Kapazität der Behausungen in Platzeinheiten, Quelle: Spielhilfe-Excel, Blatt
// "Ameisen". Schlüssel sind die Namen, wie das Spiel sie in der Übersicht
// ausgibt (vgl. sortStock()). Lookup klein geschrieben, weil der Bestand
// "YTong" und "Ytong" gemischt verwendet.
const nestCapacity = {
  "reagenzglas": 10, "kleines nest": 100, "mittleres nest": 500, "großes nest": 2500,
  "mittleres ytong nest": 15000, "großes ytong nest": 100000, "riesiges ytong nest": 200000
}
const formiCapacity = {
  "mini arena": 30, "kleines formicarium": 100, "mittleres formicarium": 500,
  "großes formicarium": 2500, "mittlere anlage": 15000, "große anlage": 100000,
  "riesige anlage": 200000
}

// Zustand der Futter-Warteschlange. Der Start der Features (Init-Schleife) steht
// ganz am Ende der Datei, siehe dort.
var foodQueue = [];
var foodQueueRunning = false;
var foodQueued = {};
var foodPending = {}; // Abrufe dieses Seitenaufrufs, die noch ausstehen (Schlüssel wie foodQueued)
// Meldet der Übersicht (showOverviewEscape), dass sich Snapshot oder Abrufstatus geändert haben.
function ebaFoodChanged() { try { $(document).trigger("eba_food_changed"); } catch (err) {} }

// Seitenleiste: Werte der Begriffe aus eba_stock_items (ein Begriff pro Zeile).
// Der Lagerstand kommt aus ebaParseStock() und dem Tick-Abruf ebaStockRun().
// Zuordnung eines Begriffs: zuerst exakter Name (Futter, Zubehör, Formicarien/
// Nester, Möbel), sonst Teilstring ohne Beachtung der Groß-/Kleinschreibung mit
// der SUMME aller Treffer ("Nest" = alle Nester, "Anlage" = alle Anlagen).
// Ameisen nur mit eigener Syntax: "@Lasius niger" zeigt Königinnen/Arbeiterinnen
// (ebenfalls erst exakt, sonst Teilstring mit Summe); sonst werden sie nicht gezählt.
function ebaStockLookup(stock, term) {
  var cats = ["food", "acc", "nest", "furn"];
  if (term.charAt(0) === "@") {
    var an = $.trim(term.substr(1)), ants = stock.ants || {}, sub = {q: 0, w: 0}, r;
    if (Object.prototype.hasOwnProperty.call(ants, an)) { r = ants[an]; }
    else {
      var low = an.toLowerCase();
      $.each(ants, function(n, e) { if (low && n.toLowerCase().indexOf(low) >= 0) { sub.q += e.q; sub.w += e.w; } });
      r = sub;
    }
    return ebaStockNum(r.q) + "/" + ebaStockNum(r.w);
  }
  var sum = 0, found = false, i, k;
  for (i = 0; i < cats.length; i++) {
    var c = stock[cats[i]] || {};
    if (Object.prototype.hasOwnProperty.call(c, term)) { sum += c[term]; found = true; }
  }
  if (!found) {
    var lt = term.toLowerCase();
    for (i = 0; i < cats.length; i++) {
      var d = stock[cats[i]] || {};
      for (k in d) {
        if (Object.prototype.hasOwnProperty.call(d, k) && lt && k.toLowerCase().indexOf(lt) >= 0) { sum += d[k]; }
      }
    }
  }
  return ebaStockNum(sum);
}
function showInventory(){
  var items = $.map(("" + GM_getValue("eba_stock_items", "")).split("\n"), function(l) { return $.trim(l); });
  var render = function(stock) {
    var esc = function(s) { return $("<div>").text(s).html(); };
    var width = 0, i;
    var labels = $.map(items, function(t) { return t.charAt(0) === "@" ? $.trim(t.substr(1)) : t; });
    for (i = 0; i < labels.length; i++) { width = Math.max(width, labels[i].length); }
    var html = "<p id=\"eba_inventory\" style=\"color:white;font-family:monospace\">";
    for (i = 0; i < items.length; i++) {
      if (!items[i].length) { html += "<br>"; continue; }
      var pad = "";
      for (var j = 0; j < width - labels[i].length; j++) { pad += "&nbsp;"; }
      html += "&nbsp;" + esc(labels[i]) + ":&nbsp;" + pad + ebaStockLookup(stock, items[i]) + "<br>";
    }
    html += "</p>";
    $("#eba_inventory").remove();
    $("body").append(html);
  };
  var cache = ebaStockCacheRead();
  if (cache) { render(cache.stock); }
  ebaStockListeners.push(render);
  ebaStockRun();
}
function researchLevelCorrection () {
  if(!$("h3:contains('Forschung')").length){return}
  $("form b:first-of-type").each(function (i) {
     var x = (/(.+)\(Stufe (\d+)\)/).exec($(this).html());
     $(this).text(x[1]+"(Stufe "+(parseInt(x[2])-1)+")");
  });
}
function enableMarkShopMessages() {
  if(!$("h3:contains('Private Nachrichten : Posteingang')").length){return}
  $("input[type='submit']").before("<input id='eba_mark_shop_messages' type='button' value='Kleinanzeigen markieren'><br>");
  $("#eba_mark_shop_messages").on("click", function(e) {
    $("table.liste td:contains('Kleinanzeigen Markt') ~ td input").prop("checked", true);
  });
}
function sumMultipleMessages() {
  if(!$("h3:contains('Private Nachrichten :')").length){return}
  var trs = $("table.liste").first().find("tr").slice(1);
  var lookup = new Object();
  trs.each(function() {
    var tr = $(this);
    var tds = tr.find("td");
    var trTxt = tds.eq(2).text(); //subject
    if (trTxt.indexOf("Re: ")==0) {
      trTxt = trTxt.substr(4);
    }
    trTxt += tds.eq(1).text(); //sender
    if (typeof(lookup[trTxt])==="undefined") {
      lookup[trTxt]=[tr, new Array()];
    } else {
      lookup[trTxt][1].push(tr);
      tr.css("display", "none");
    }
  });
  var counter=0;
  $.each(lookup, function(k,v){
    if (v[1].length>0) {
      var id = "reinsert_"+(counter++);
      v[0].find("td").eq(2).append("<span> (<a href='javascript: void(0)' id='"+id+"'>+"+(v[1].length)+"</a>)</span>");
      v[0].find("input.check").on("click", function(){
        $.each(v[1], function(i, e) {
          e.find("input.check").prop("checked", v[0].find("input.check").prop("checked"));
        });
      });
      $("#"+id).on("click", function(){
        $.each(v[1], function(i, e) {
          e.css("display", "");
        });
        $(this).parent().remove();
      });
    }
  });
}
function highlightShopPrices() {
  var colorize = function() {
    var rows = $("#eba_shop_prices tr");
    // Ankauf-Seite: Die Überschrift "Ameisen verkaufen" gibt es nur vor der Preisanfrage.
    // "Königinnen werden momentan ..." steht dagegen vor und nach der Anfrage da.
    if ($("center b:contains('Königinnen werden momentan')").length){
      rows = rows.add("table.liste tr");
    }
    rows.each(function () {
      var row = $(this);
      var ant = row.find("td").eq(0).text();
      var price = parseFloat(row.find("td").eq(1).text().replace(/,/, "."));
      var limit = shopPriceLimits[ant];
      var ratio = limit ? price/limit : NaN;
      var color = "", bg = "", weight = "", title = "";
      // kleines Epsilon gegen Gleitkomma-Ungenauigkeiten (z.B. 6,34 bei Grenze 6.34)
      if (ratio >= 1-1e-9) {
        color = "#FFFFFF"; bg = "#8B0000"; weight = "bold";   // Höchstpreis erreicht
      } else if (ratio >= 0.98-1e-9) {
        color = "#FF8A8A";                                    // sanftes Rot
      } else if (ratio >= 0.95-1e-9) {
        color = "#FFFF00";
      }
      if (color) {
        title = (Math.round(ratio*1000)/10).toString().replace(".", ",") + " % des H\u00F6chstpreises";
      }
      // nur färben, wenn sich die Farbe ändert (verhindert Endlosschleife mit dem Observer
      // und entfernt die Farbe wieder, wenn der Preis gefallen ist)
      var key = color + "|" + bg + "|" + title;
      if (row.data("eba_color") !== key) {
        row.data("eba_color", key);
        row.css({"color": color, "font-weight": weight, "background-color": bg});
        row.children("td").css("background-color", bg);
        if (title) { row.attr("title", title); } else { row.removeAttr("title"); }
      }
    });
  };
  colorize();
  // Nach einer AJAX-Aktion (Füttern, Preisanfrage) baut das Spiel Teile der Seite neu auf
  // und die Farben sind weg, daher nach jeder DOM-Änderung erneut einfärben.
  // Nur ein Observer, weil alwaysShowShopPrices() diese Funktion ebenfalls aufruft.
  if (!highlightShopPrices.observer) {
    highlightShopPrices.observer = new MutationObserver(colorize);
    highlightShopPrices.observer.observe(document.body, {childList: true, subtree: true});
  }
}
function alwaysShowShopPrices() {
  var isMobile = function() { return window.matchMedia("(max-width: 959px)").matches; };

  // Mobile: Preise sitzen IM Button (a), Button wächst mit Inhalt
  $("head").append("<style>@media screen and (max-width: 959px){" +
    "#eba_shop_link{display:inline-flex !important;align-items:center;gap:6px;" +
      "width:auto !important;min-width:max-content !important;white-space:nowrap;text-align:left !important}" +
    "#eba_shop_prices{position:static !important;transform:none !important;zoom:0.15;" +
      "border:none !important;margin:0 !important;flex:none;pointer-events:none}" +
  "}</style>");

  var priceDiv = "<div id='eba_shop_prices' style='border:1px solid #3CAC56;z-index:100;margin-top:1px;color:white;transform:scale(0.15);position:absolute;transform-origin: left top;'></div>";
  var priceRows = null;   // Preiszeilen, sobald sie aus Cache oder Abfrage vorliegen
  var observer = null;

  // Preisblock an den Menüeintrag hängen. Beliebig oft aufrufbar: solange der Block
  // noch im DOM steht, passiert nichts (verhindert Endlosschleife mit dem Observer).
  var insertPrices = function() {
    if (priceRows == null || $("#eba_shop_prices").length) {return}
    // Den Link jedes Mal neu suchen, nach einem DOM-Neuaufbau ist das alte Element weg.
    var link = $("a:contains('Ameisenshop')").first();
    if (!link.length) {
      // Kein Ameisenshop-Menüeintrag auf dieser Seite, dann gibt es auch nichts einzuhängen.
      if (observer) {observer.disconnect();}
      return;
    }
    link.attr("id", "eba_shop_link");
    if (isMobile()) {
      link.prepend(priceDiv);   // Preise in den Button
    } else {
      link.css("text-align", "right").css("width", "122px").before(priceDiv);   // Desktop wie bisher
    }
    $("#eba_shop_prices").hover(
      function () { if (!isMobile()) { $(this).css('transform', 'none'); } },
      function () { if (!isMobile()) { $(this).css('transform', 'scale(0.15)'); } }
    ).append("<table style='border-collapse:collapse'>"+priceRows+"</table>");
    //highlight if enabled
    GM_getValue("eba_enable_highlight_shop_prices", false) && highlightShopPrices();
  };
  var doInsert = function(rowsHTML) {
    priceRows = rowsHTML;
    insertPrices();
  };
  // Preis-Cache pro Server: die Abfrage-URL ist serverlokal, der Schlüssel war
  // es nicht - wer zuerst lud, hat dem anderen Server seine Preise gezeigt.
  var priceKey = "eba_shop_prices_" + srvKey();
  var storedData = GM_getValue(priceKey, "0\nx").split("\n", 2);
  // Stundenraster der Serverzeit (echte Epoch), nicht der PC-Uhr. Ein alter Cache mit
  // PC-Stunde passt fast nie dazu (Vergleich per !=) und wird einmalig neu geladen.
  var hours = Math.floor(getServerNow()/3600000);
  if (hours!=storedData[0]) {
    ebaTaskPlan("shop", "Shop-Preise"); ebaTaskStart("shop");
    var shopFail = function() { ebaTaskEnd("shop", false); };
    ebaBgXhr({
      method: "GET",
      url: document.URL.substring(0, document.URL.indexOf("/", 9))+"/shop.php?cat=99",
      onload: function(response) {
        var shopOk = false;
        try {
          //find "<table class=liste>...</table>"
          var regexp = /<table class=liste>(.*?)<\/table>/g;
          var rows = regexp.exec(response.responseText)[1];
          doInsert(rows);
          try { ebaShopPriceRecord(response.responseText); } catch (err) { /* Erfassung darf die Anzeige nicht stören */ }
          GM_setValue(priceKey, ""+hours+"\n"+rows);
          shopOk = true;
        } finally { ebaTaskEnd("shop", shopOk); }
      },
      onerror: shopFail,
      ontimeout: shopFail
    });
  } else {
    doInsert(storedData[1]);
  }
  // Nach einer AJAX-Aktion (z.B. Füttern) baut das Spiel Teile der Seite neu auf und der
  // Preisblock verschwindet mit dem Menüeintrag, daher nach jeder DOM-Änderung erneut einhängen.
  observer = new MutationObserver(insertPrices);
  observer.observe(document.body, {childList: true, subtree: true});
}

// ---------------------------------------------------------------------------
// Formicarien-Statistik: Tick-Erkennung, Serverzeit, Futter-Snapshots
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Zeitbasis: echte Epoch, Anzeige in Berliner Zeit
//
// Der Spielserver läuft auf Europe/Berlin (MEZ/MESZ). getServerNow() liefert die
// ECHTE Epoch (ms seit 1970 UTC) der Serveruhr - unabhängig von Zeitzone und Uhr
// des PCs. Alle Zeitschlüssel (Ticks, Historien, WebDAV) bauen darauf auf.
// Alles, was als Datum/Uhrzeit angezeigt oder von der Seite gelesen wird, geht
// über ebaBerlinParts() bzw. ebaBerlinToEpoch(), nie über die lokalen Getter
// (getHours() usw.), die von der Zeitzone des PCs abhängen.
//
// Rückwärtskompatibilität: Bis Version 33.8 war getServerNow() ein "Wanduhr-Epoch"
// (die Epoch, deren LOKALE Wanduhr der Server-Wanduhr entspricht). Auf einem PC in
// deutscher Zeitzone ist das genau die echte Epoch; ebaBerlinToEpoch() wählt in
// der doppelten Stunde bei der Umstellung auf Winterzeit und in der fehlenden
// Stunde bei der Umstellung auf Sommerzeit dieselbe Epoch wie new Date(y, m, d, ...)
// auf einem solchen PC. Daten von deutschen PCs bleiben damit gültig; eine
// Umwandlung ist nicht nötig.
//
// Tick-Raster: Berlin liegt immer ganze Stunden (+1 h/+2 h) neben UTC. Volle
// Stunden (Normalserver) und 12-Minuten-Raster (Speedserver, 60 = 5 * 12) der
// Berliner Wanduhr fallen deshalb exakt auf floor(epoch / tickMs) * tickMs - auch an
// den Umstellungstagen (die Umstellung erfolgt um 01:00 UTC, also selbst auf
// einer Tickgrenze; die Epoch läuft dabei gleichmäßig weiter).
//
// Ohne Intl-Zeitzonen (sehr alte Browser) wird wie bis Version 33.8 mit der
// Zeitzone des PCs gerechnet.
// ---------------------------------------------------------------------------
var ebaTzFmt = null, ebaTzCache = {}, ebaTzCacheN = 0;
// Versatz der Berliner Wanduhr zu UTC (ms) zum Zeitpunkt t, null ohne Intl-Zeitzonen.
// Die Umstellungen liegen auf vollen UTC-Stunden, daher je UTC-Stunde zwischengespeichert.
function ebaBerlinOff(t) {
  if (typeof t !== "number" || isNaN(t)) { return null; }
  var hk = Math.floor(t / 3600000);
  if (ebaTzCache.hasOwnProperty(hk)) { return ebaTzCache[hk]; }
  var off = null;
  try {
    if (!ebaTzFmt) {
      ebaTzFmt = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", hour12: false, year: "numeric",
        month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    }
    var h0 = hk * 3600000;
    var p = {}, parts = ebaTzFmt.formatToParts(new Date(h0));
    for (var i = 0; i < parts.length; i++) { p[parts[i].type] = parseInt(parts[i].value, 10); }
    off = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - h0;
    if (isNaN(off) || Math.abs(off) > 86400000) { off = null; }
  } catch (err) { off = null; }
  if (ebaTzCacheN > 5000) { ebaTzCache = {}; ebaTzCacheN = 0; }
  ebaTzCache[hk] = off; ebaTzCacheN++;
  return off;
}
// Berliner Wanduhr zur Epoch ms: {y, mo (1-12), d, h, mi, s, wd (0 = Sonntag)}
function ebaBerlinParts(ms) {
  var o = ebaBerlinOff(ms), d;
  if (o === null) {
    d = new Date(ms);
    return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(),
             mi: d.getMinutes(), s: d.getSeconds(), wd: d.getDay() };
  }
  d = new Date(ms + o);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(),
           mi: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() };
}
// Berliner Wanduhr (Monat 1-12) als echte Epoch ms. Wie new Date(...) auf einem
// PC in deutscher Zeitzone: doppelte Stunde (Ende der Sommerzeit) -> die frühere,
// fehlende Stunde (Beginn der Sommerzeit) -> mit dem Versatz davor.
function ebaBerlinToEpoch(y, mo, d, h, mi, s) {
  var w = Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0);
  var oA = ebaBerlinOff(w - 10800000), oB = ebaBerlinOff(w + 10800000);
  if (oA === null || oB === null) { return new Date(y, mo - 1, d, h || 0, mi || 0, s || 0).getTime(); }
  var eA = w - oA, eB = w - oB;
  var okA = ebaBerlinOff(eA) === oA, okB = ebaBerlinOff(eB) === oB;
  if (okA && okB) { return Math.min(eA, eB); }
  if (okA) { return eA; }
  if (okB) { return eB; }
  return eA; // Lücke: Versatz vor der Umstellung
}
// Kalendertag (Tage seit 1970) der Berliner Wanduhr, für "heute/morgen"
function ebaBerlinDay(ms) {
  var p = ebaBerlinParts(ms);
  return Math.round(Date.UTC(p.y, p.mo - 1, p.d) / 86400000);
}

function formatStatTime(ms) {
  var b = ebaBerlinParts(ms);
  var p = function(n) { return (n < 10 ? "0" : "") + n; };
  return p(b.d) + "." + p(b.mo) + "." + b.y + " " + p(b.h) + ":" + p(b.mi);
}

// Serveruhr. Rückgabe ist die echte Epoch (ms seit 1970 UTC) der Serveruhr.
// Quellen in dieser Reihenfolge:
// 1. Inline-Skript des Spiels (Variable currenttime, Format "Month DD, YYYY HH:MM:SS",
//    Berliner Wanduhr): liefert Datum UND Uhrzeit. Wird beim Skriptstart einmal aus dem
//    Seitenquelltext gelesen (nicht über window, wegen Tampermonkey-Sandbox), als
//    Europe/Berlin in die echte Epoch umgerechnet und als fester Offset zur PC-Uhr
//    gemerkt; er gilt auch nach AJAX-Neuaufbauten weiter. Zeitzone und Uhr des PCs
//    spielen damit keine Rolle (nur der Gang der PC-Uhr seit dem Seitenladen).
//    Das Element #servertime ist im Quelltext leer und wird erst in window.onload gefüllt.
// 2. #servertime (nur Uhrzeit, ±12 h zur Berliner Uhrzeit der PC-Uhr; das Datum kommt
//    von der PC-Uhr)
// 3. PC-Uhr
// Randfall: In der doppelten Stunde am Ende der Sommerzeit (02:00-03:00) ist die
// Wanduhr mehrdeutig; gewählt wird die frühere Epoch (wie bisher auf deutschen PCs),
// also höchstens eine Stunde Abweichung bis zum nächsten Seitenladen nach 03:00.
var EBA_MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
function readServerOffset() {
  var scripts = document.getElementsByTagName("script");
  var re = /\bcurrenttime\s*=\s*(['"])\s*([A-Za-z]+)\s+(\d{1,2})\s*,\s*(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*\1/;
  for (var i = 0; i < scripts.length; i++) {
    var m = re.exec(scripts[i].text || scripts[i].textContent || "");
    if (!m) { continue; }
    var mon = EBA_MONTHS.indexOf(m[2].toLowerCase());
    var y = parseInt(m[4], 10), day = parseInt(m[3], 10);
    var h = parseInt(m[5], 10), mi = parseInt(m[6], 10), sec = parseInt(m[7], 10);
    if (mon < 0 || day < 1 || day > 31 || h > 23 || mi > 59 || sec > 59) { continue; } // nicht eindeutig
    var chk = new Date(Date.UTC(y, mon, day));
    if (chk.getUTCMonth() !== mon || chk.getUTCDate() !== day) { continue; } // z.B. 31. Februar
    return ebaBerlinToEpoch(y, mon + 1, day, h, mi, sec) - Date.now();
  }
  return null;
}
var EBA_SERVER_OFFSET = readServerOffset();

function getServerNow() {
  if (EBA_SERVER_OFFSET !== null) { return Date.now() + EBA_SERVER_OFFSET; }
  var t = /(\d+):(\d+):(\d+)/.exec($("#servertime").text());
  var now = Date.now();
  if (!t) { return now; } // Fallback: PC-Uhr
  var srv = (parseInt(t[1])*3600 + parseInt(t[2])*60 + parseInt(t[3])) * 1000;
  var b = ebaBerlinParts(now); // Berliner Uhrzeit laut PC-Uhr
  var loc = ((b.h*60 + b.mi)*60 + b.s)*1000 + now % 1000;
  var day = 86400000;
  var diff = (((srv - loc + day/2) % day) + day) % day - day/2; // in [-12h, +12h)
  return now + diff;
}

// Zwei Server, getrennt gespeichert: Normal (eatenbyants.de, www.) und Speed (speed.).
// Alle anderen Hosts (z.B. forum.) werden ignoriert, damit dort nichts in die gemeinsamen GM-Daten
// geschrieben wird. Die Prüfung im Code ist nötig, weil @include/@exclude bei
// bestehenden Installationen erst nach einem Update gelten. Die Subdomain wird
// verankert geprüft (frühere unverankerte Prüfung erkannte jedes "speed").
function ebaHostAllowed(h) {
  return /^(www\.|speed\.)?eatenbyants\.de$/i.test(h === undefined ? location.hostname : h);
}
var EBA_HOST_OK = ebaHostAllowed();
// Server-Präfix zu einem Hostnamen: "" (Normal), "speed_"
function ebaHostSrvKey(h) {
  h = h === undefined ? location.hostname : h;
  if (/^speed\./i.test(h)) { return "speed_"; }
  return "";
}
// "Speed-Regeln" (Tick 12 min, Jobdauer 1/5, Speed-Polygynie ...) gelten für den Speedserver
function isSpeedServer() { return ebaHostSrvKey() === "speed_"; }
// Tick-Länge in Minuten: Normal = 60, Speed = 12
function getTickMinutes() { return isSpeedServer() ? 12 : 60; }
// GM-Werte gelten für alle Subdomains, daher eigener Präfix je Server
function srvKey() { return ebaHostSrvKey(); }
// Klartextname zu einem Server-Präfix, für Dialoge und Anzeigen
function srvName(key) {
  return key === "speed_" ? "Speedserver" : "Normalserver";
}
// Kurzname für Dateinamen (WebDAV-Index): normal, speed
function ebaSrvFileName(key) { return key ? key.replace(/_$/, "") : "normal"; }

// Zu welchem Server gehört ein gespeicherter Wert?
// Alle servergetrennten Schlüssel haben die Form "<bereich>" + srvKey() + "<rest>",
// der Server steckt also direkt hinter dem festen Bereichspräfix.
// Rückgabe: "" (Normal), "speed_", "alt_" (unbekannte alte Präfixe, ignoriert) oder null (gilt für alle).
function keyServer(k) {
  for (var i = 0; i < EBA_SRV_PREFIXES.length; i++) {
    var p = EBA_SRV_PREFIXES[i];
    if (k.indexOf(p) === 0) {
      var rest = k.substr(p.length);
      if (rest.indexOf("speed_") === 0) { return "speed_"; }
      // unbekannte alte Server-Präfixe: weder Normal noch Speed, werden ignoriert
      if (/^test(speed)?_/.test(rest)) { return "alt_"; }
      return "";
    }
  }
  return null; // Optionen, Filter, Notizen, Bookmarks: bewusst für beide Server
}
// Gehört der Wert zum aktuellen Server (oder zu beiden)?
function isOwnServerKey(k) {
  var s = keyServer(k);
  return s === null || s === srvKey();
}

// Dauer des letzten Ticks: pro Tick einmal von der Serverstatistik holen
function refreshTickDuration() {
  var tickMs = getTickMinutes() * 60000;
  var tick = Math.floor(getServerNow() / tickMs);
  var k = "eba_tickdur_" + srvKey();
  if (GM_getValue(k + "tick", 0) == tick) { return; }
  var tdFail = function() { ebaTaskEnd("tickdur", false); };
  ebaTaskPlan("tickdur", "Tick-Dauer"); ebaTaskStart("tickdur");
  ebaBgXhr({
    method: "GET",
    url: location.origin + "/stats.php?s=serverstats",
    onerror: tdFail,
    ontimeout: tdFail,
    onload: function(response) {
      var m = /Dauer des letzten Tick\s*<\/td>\s*<td[^>]*>\s*([\d.,]+)\s*s/.exec(response.responseText);
      ebaTaskEnd("tickdur", !!m);
      if (m) {
        var ms = Math.round(parseFloat(m[1].replace(",", ".")) * 1000);
        GM_setValue(k + "ms", ms);
        GM_setValue(k + "tick", tick);
        // Ticklänge zusätzlich historisieren: genau eine Messung pro Tick,
        // weil diese Funktion pro Tick nur einmal bis hierher kommt.
        if (GM_getValue("eba_enable_global_statistic", false)) {
          histAppend("tickdur", tick * getTickMinutes(), "" + ms, "ms");
        }
      }
    }
  });
}
function getTickDurationMs() { return GM_getValue("eba_tickdur_" + srvKey() + "ms", 30000); } // Fallback 30 s

// Aktueller Tick (Serverzeit): Beginn in ms und ob er abgeschlossen ist
function getTickInfo() {
  var tickMs = getTickMinutes() * 60000;
  var serverNow = getServerNow();
  var nowTick = Math.floor(serverNow / tickMs) * tickMs;
  return { nowTick: nowTick, done: (serverNow - nowTick) > getTickDurationMs() + 3000 };
}
// Stunden seit Basis-Stunde (Epoch-Stunden) bis Tick-Beginn, 2 Nachkommastellen
function elapsedHours(baseHour, tickStartMs) {
  return Math.round((tickStartMs - baseHour * 3600000) / 36000) / 100;
}

// ---------------------------------------------------------------------------
// Plausibilität von Zeitschlüsseln
//
// histAppend() prüft nur die LETZTE Zeile einer Reihe, ob schon etwas für den
// aktuellen Tick vorliegt (updateFormiStatistic() und hasFoodSnapshot() suchen
// dagegen in der ganzen Reihe). Eine einzige Zeile mit einem Zeitschlüssel aus der
// Zukunft genügt deshalb, um die Erfassung von Geld, Punkten und Ticklänge
// dauerhaft und ohne jede Fehlermeldung einzufrieren - und weil aufsteigend
// sortiert wird, landet so ein Wert garantiert genau an dieser Gift-Position.
// Die Grenzen hier fangen das an zwei Stellen ab: eingehende Daten werden vor dem
// Verschmelzen gefiltert, und ein trotzdem vorhandener Zukunftswert blockiert das
// Anhängen nicht mehr.
// ---------------------------------------------------------------------------

// Frühestes plausibles Datum: 01.01.2020 UTC. Davor gab es diese Reihen nicht.
var EBA_TIME_MIN = 1577836800000;

// Spätester plausibler Zeitpunkt: ein Tick in der Zukunft.
function ebaTimeMax() { return getServerNow() + getTickMinutes() * 60000; }

// Liegt ein absoluter Zeitpunkt (ms) im plausiblen Bereich?
function ebaTimePlausible(ms) {
  return !isNaN(ms) && ms >= EBA_TIME_MIN && ms <= ebaTimeMax();
}

// ---------------------------------------------------------------------------
// Futter-Historie (eba_food_<id>): genau eine Zeile je Tick
//   Feld 0 = Tick in Minuten seit Epoch
//   Feld 1 = leer (früher die krumme Uhrzeit des Abrufs, wird nicht mehr geführt)
//   Feld 2 = Futter "Name 1,00g 97% #118115885 | ..." oder "leer"; der Zusatz
//            " #<Posten-ID>" hinter dem Zustand ist seit 35.5 dabei (Nummer aus dem
//            Entfernen-Link der Zeile), bei älteren Zeilen und ohne Link fehlt er
//   Feld 3 = Ausbruchschutz "PTFE 97,4" (Typ, Wert in %), leer = keiner
// Ältere Zeilen haben nur drei Felder; mergeFoodHistory() bringt sie in die
// Form oben.
//
// Rückwärtskompatibilität (Geräte mit 35.4 und älter gleichen dieselbe Datei ab):
// mergeFoodHistory() älterer Versionen baut jede Zeile aus GENAU den Feldern 0, 2
// und 3 neu und verwirft alle weiteren Felder. Ein neues Feld 4 würde dort bei
// jedem Abgleich abgeschnitten und von einem neuen Gerät wieder ergänzt: Verlust
// und dauerndes Hin- und Herschreiben. Neue Angaben dürfen deshalb nicht in ein
// neues Feld und nicht in Feld 3 (die Auswertung dort liest die Zahl am Ende:
// "PTFE 97,4" -> Typ + Prozent). Die Posten-ID steht darum im Text von Feld 2,
// den alte Versionen unverändert durchreichen (Feld 2 wird dort nur angezeigt,
// "Futter"-Spalte, nie ausgewertet). Die Auswahl je Tick (Ausbruchschutz vor
// lexikografisch kleinerer Zeile) ist für alte und neue Fassung dieselbe; haben
// zwei Geräte denselben Tick einmal mit und einmal ohne ID erfasst, entscheidet der
// Zeileninhalt (je nach Stelle der ID); auf alter und neuer Fassung gleich, also ohne
// Hin- und Herschreiben, und ohne Verlust gegenüber dem Stand davor.
// Die Belegung (Formicarium/Nest in %) steht aus demselben Grund in einer eigenen
// Reihe eba_hist_belegung (siehe ebaBelegungStore()), nicht in dieser Datei.
// ---------------------------------------------------------------------------

// Zwei Futter-Historien verschmelzen: höchstens eine Zeile je Tick.
// Bei mehreren Zeilen zum selben Tick gewinnt die mit Ausbruchschutz-Angabe (sie
// ist vollständiger), danach die lexikografisch kleinere. Das ist eine totale
// Ordnung auf dem Inhalt, also kommutativ, assoziativ und idempotent.
function mergeFoodHistory(a, b) {
  var best = {};
  var add = function(text) {
    if (typeof text !== "string") { return; }
    var ls = text.split("\n");
    for (var i = 0; i < ls.length; i++) {
      if (!ls[i]) { continue; }
      var f = ls[i].split("\t");
      var t = parseFloat(f[0]);
      if (isNaN(t)) { continue; }
      var esc = f[3] || "";
      var line = t + "\t\t" + (f[2] == null ? "" : f[2]) + "\t" + esc;
      var cur = best["k" + t];
      if (!cur || (esc !== "" && cur.esc === "") ||
          ((esc !== "") === (cur.esc !== "") && syncCmpLine(line, cur.line) < 0)) {
        best["k" + t] = { t: t, line: line, esc: esc };
      }
    }
  };
  add(a); add(b);
  var all = [];
  for (var k in best) { if (Object.prototype.hasOwnProperty.call(best, k)) { all.push(best[k]); } }
  all.sort(function(x, y) { return x.t - y.t; });
  var out = [];
  for (var j = 0; j < all.length; j++) { out.push(all[j].line); }
  return out.join("\n");
}

// Gibt es für diesen Tick schon einen Futter-Snapshot?
// Es wird die ganze Reihe nach dem Zeitschlüssel durchsucht, nicht nur die letzte
// Zeile: nach dem Verschmelzen mit einem anderen Gerät muss die letzte Zeile
// nicht die aktuellste sein.
function hasFoodSnapshot(id, tickMin) {
  if (ebaRowDelHas("eba_food_" + srvKey() + id, "" + tickMin)) { return true; } // gelöscht
  var saved = GM_getValue("eba_food_" + srvKey() + id, "");
  if (!saved) { return false; }
  var ls = saved.split("\n");
  for (var i = ls.length - 1; i >= 0; i--) {
    if (parseFloat(ls[i]) === tickMin) { return true; }
  }
  return false;
}

// Ausbruchschutz aus dem Quelltext der Detailseite:
//   <b>Ausbruchschutz: PTFE</b> ... jsProgressBar($('escape'), 97.4, {...
// Rückgabe "PTFE 97,4" bzw. "Talkum 75"; leer, wenn kein Balken da ist.
function ebaParseEscape(html) {
  var v = /jsProgressBar\s*\(\s*\$\(\s*['"]escape['"]\s*\)\s*,\s*(-?[\d.]+)/.exec(html);
  if (!v) { return ""; }
  var t = /<b>\s*Ausbruchschutz:\s*([^<]*?)\s*<\/b>/.exec(html);
  var val = parseFloat(v[1]);
  if (isNaN(val)) { return ""; }
  return $.trim((t ? t[1] + " " : "") + val.toString().replace(".", ","));
}

// Posten-ID einer Zeile der Futtertabelle (Link "entfernen"), "" wenn keiner da ist.
// Die Nummer ist die ID des einzelnen Futterpostens; "foodid" im Formular zum
// Füttern ist dagegen die Sorte (z.B. 453 = gemixtes Zuckerwasser).
function ebaFoodPostenId(tr) {
  var id = "";
  tr.find("a").each(function() {
    var h = $(this).attr("href") || "";
    var m = /[?&]action=deletefood(?:&|$)/.test(h) && /[?&]foodid=(\d+)/.exec(h);
    if (m) { id = m[1]; return false; }
  });
  return id;
}
// Alle Posten-IDs einer Futtertabelle (Box div[data-formi='food']), in Seitenreihenfolge.
function ebaFoodPostenIds(box) {
  var ids = [];
  box.find("table.liste tr").slice(1).each(function() {
    var id = ebaFoodPostenId($(this));
    if (id) { ids.push(id); }
  });
  return ids;
}
// " #<ID>" aus einem Futtertext entfernen (Anzeige, CSV).
function ebaFoodStripIds(text) { return String(text == null ? "" : text).replace(/ #\d+(?= \| |$)/g, ""); }

// Belegung von Formicarium und Nest aus dem Quelltext der Detailseite:
//   jsProgressBar($('spaceformi'), 48.8, {...   und   jsProgressBar($('spacenest'), 29 , {...
// Rückgabe {formi, nest} als Text mit Dezimalkomma ("48,8", "29"), "" = nicht lesbar
// (unbekannt, z.B. Kolonie ohne Nest).
function ebaParseSpace(html) {
  var r = {formi: "", nest: ""};
  var re = /\$\(\s*['"]space(nest|formi)['"]\s*\)\s*,\s*(-?[\d.]+)/g, m;
  while ((m = re.exec(html))) {
    var v = parseFloat(m[2]);
    if (!isNaN(v)) { r[m[1]] = v.toString().replace(".", ","); }
  }
  return r;
}

// Zeile der Futter-Historie aus dem Futter-Block (div[data-formi='food']) und dem
// HTML der Seite (für den Ausbruchschutz). Format: tickMin\t\tFutter\tAusbruch
function ebaFoodLine(tickMin, box, html) {
  var entries = [];
  box.find("table.liste tr").slice(1).each(function() {
    var td = $(this).children("td");
    var name = $.trim(td.eq(0).text());
    if (!name) { return; }
    var gram = $.trim(td.eq(1).text()).replace(".", ",");
    var cond = $.trim(td.eq(3).text());
    // Posten-ID aus dem Entfernen-Link: ...action=deletefood&cat=9&id=461146&foodid=118127704
    var pid = ebaFoodPostenId($(this));
    entries.push(name + " " + gram + "g " + cond + (pid ? " #" + pid : ""));
  });
  return tickMin + "\t\t" + (entries.length ? entries.join(" | ") : "leer") + "\t" + ebaParseEscape(html);
}

// Snapshot direkt aus der geöffneten Detailseite (ameisenzimmer.php?cat=9&id=...).
// Läuft beim Laden der Seite und vor jedem Füttern (Button, AJAX, Hotkey z/p), also
// bevor das Futter verändert wird. Nur nach Tickende und genau einmal je Tick:
// ist schon eine Zeile für den Tick da, passiert nichts (erster Stand gewinnt).
function ebaCaptureFoodFromPage() {
  try {
    if (!GM_getValue("eba_enable_food_snapshot", false)) { return; }
    if (!/\/ameisenzimmer\.php/.test(location.pathname)) { return; }
    var box = $("div[data-formi='food']").first();
    if (!box.length) { return; }
    var m = /[?&]id=(\d+)/.exec(location.search);
    var id = m ? m[1] : box.find("input[name='id']").first().val();
    if (!id) { return; }
    var tk = getTickInfo();
    if (!tk.done) { return; }
    var tickMin = tk.nowTick / 60000;
    var needFood = !hasFoodSnapshot(id, tickMin), needSpace = !ebaBelegungHas(id, tickMin);
    if (!needFood && !needSpace) { return; }
    var html = document.documentElement.outerHTML;
    if (needSpace) { ebaBelegungStore(id, tickMin, html); }
    if (!needFood) { return; }
    var key = "eba_food_" + srvKey() + id;
    GM_setValue(key, mergeFoodHistory(GM_getValue(key, ""), ebaFoodLine(tickMin, box, html)));
  } catch (err) {}
}

// Belegung von Formicarium und Nest in Prozent (eine Dezimalstelle, wie das Spiel sie
// liefert) je Tick und Kolonie. Gemeinsame Reihe eba_hist_belegung für alle Kolonien:
//   Kopfzeile  2<TAB>belegung<TAB>prozent<TAB><Ticklänge min>
//   Zeile      <Tick-Beginn in Minuten seit Epoch><TAB><Formicarium-ID><TAB><Formicarium %><TAB><Nest %>
//   Beispiel   29892120<TAB>461146<TAB>48,8<TAB>29
// Dezimalkomma; ein leeres Feld heißt unbekannt (z.B. kein Nest, Seite ohne Balken). Erste Ablesung je
// Tick und Kolonie gewinnt. Bewusst eine eigene Reihe und kein weiteres Feld der
// Futter-Datei: ältere Versionen behandeln eba_hist_* allgemein (Vereinigung ganzer
// Zeilen) und geben die Zeilen unverändert weiter, in eba_food_* würden sie ein
// neues Feld abschneiden (siehe Kommentar bei der Futter-Historie).
function ebaBelegungHas(id, tickMin) {
  var key = histKey("belegung");
  if (ebaRowDelHas(key, "" + tickMin)) { return true; } // gelöscht: nicht erneut schreiben
  var saved = GM_getValue(key, "");
  if (!saved) { return false; }
  var ls = saved.split("\n");
  for (var i = ls.length - 1; i >= 1; i--) {
    var f = ls[i].split("\t"), t = parseFloat(f[0]);
    if (t === tickMin && f[1] === "" + id) { return true; }
    if (t < tickMin) { return false; }
  }
  return false;
}
// Belegung aus dem Seitentext lesen und anhängen. true, wenn geschrieben wurde.
function ebaBelegungStore(id, tickMin, html) {
  var sp = ebaParseSpace(html);
  // Nichts lesbar: trotzdem eine Zeile mit leeren Feldern (= unbekannt), sonst würde der
  // Hintergrundabruf dieser Kolonie bei jedem Aufruf der Übersicht wiederholt.
  if (ebaBelegungHas(id, tickMin)) { return false; }
  ebaHistAppendRow("belegung", "prozent", tickMin, tickMin + "\t" + id + "\t" + sp.formi + "\t" + sp.nest);
  return true;
}
// Zeile an eine eba_hist_*-Reihe mit mehreren Zeilen je Tick anhängen (anders als
// histAppend(), das je Tick nur eine zulässt). Normal ans Ende; liegt dort schon ein
// späterer Tick (anderes Gerät), wird kanonisch einsortiert. Ohne compactHistory():
// Ausdünnen würde bei Reihen mit mehreren Kolonien je Tick ganze Kolonien auslöschen.
function ebaHistAppendRow(name, unit, tickMin, row) {
  var key = histKey(name);
  var saved = GM_getValue(key, "") || histHead(name, unit);
  var last = parseFloat(saved.substr(saved.lastIndexOf("\n") + 1));
  GM_setValue(key, (saved.indexOf("\n") < 0 || isNaN(last) || last <= tickMin)
    ? saved + "\n" + row : mergeSeries(saved, histHead(name, unit) + "\n" + row, true, false));
}
// Belegungen einer Kolonie: {"<Tick in Minuten>": {formi: Zahl|null, nest: Zahl|null}}
function ebaBelegungSeries(id) {
  var out = {}, saved = GM_getValue(histKey("belegung"), "");
  if (!saved) { return out; }
  var num = function(x) { var v = parseFloat(String(x || "").replace(",", ".")); return isNaN(v) ? null : v; };
  var ls = saved.split("\n");
  for (var i = 1; i < ls.length; i++) {
    var f = ls[i].split("\t"), t = parseFloat(f[0]);
    if (isNaN(t) || f[1] !== "" + id || out[t]) { continue; }
    out[t] = {formi: num(f[2]), nest: num(f[3])};
  }
  return out;
}
function ebaFoodSnapshotDetail() {
  ebaCaptureFoodFromPage();
  // Capture-Phase: läuft vor den Handlern des Spiels (auch vor dem AJAX-Absenden)
  var guard = function(e) {
    var f = e.target && e.target.closest ? e.target.closest("form") : null;
    if (!f) { return; }
    if (e.type === "click" && !(e.target.type === "submit" || e.target.type === "image")) { return; }
    var act = $(f).find("input[name='action']").val();
    if (act === "addfood" || act === "newescapeprotection" || $(f).find("select[name='foodid']").length) {
      ebaCaptureFoodFromPage();
    }
  };
  document.addEventListener("click", guard, true);
  document.addEventListener("submit", guard, true);
}

// ---------------------------------------------------------------------------
// Fütterungs-Log (eba_hist_feed): eine Zeile je vom Spiel bestätigter Fütterung
//   Kopfzeile  2<TAB>feed<TAB>gramm<TAB><Ticklänge min>
//   Zeile      Tick<TAB>Formicarium<TAB>Sorte<TAB>Futtername<TAB>Gramm<TAB>Posten-ID<TAB>Zeit
//   Beispiel   29892120<TAB>461146<TAB>453<TAB>gemixtes Zuckerwasser<TAB>1<TAB>118127704<TAB>1795046321
//   Tick       Beginn des Ticks in Minuten seit Epoch (wie die anderen Reihen)
//   Sorte      foodid aus dem Formular (451 Zuckerwasser, 452 Honig, 453 gemixtes
//              Zuckerwasser, 401 Mehlwürmer, ...); leer, wenn der Name der Meldung
//              nicht zur gewählten Sorte passt
//   Gramm      aus der Meldung des Spiels ("1g ... gefüttert"), Dezimalkomma
//   Posten-ID  Nummer des neuen Futterpostens (Entfernen-Link), leer wenn nicht
//              eindeutig (kein oder mehrere neue Posten gegenüber dem Stand vor dem Füttern)
//   Zeit       Serverzeit in Sekunden seit Epoch beim Eintreffen der Bestätigung (Schätzung
//              der Serveruhr); trennt mehrere gleiche Fütterungen im selben Tick
// Gemeinsam für alle Kolonien. Geschrieben wird NUR nach Bestätigung durch die Meldung
// des Spiels: bei Fehlern (zu wenig Vorrat, falsche Eingabe) hat nichts stattgefunden,
// eine Zeile aus der bloßen Absicht wäre erfunden. Ältere Versionen gleichen die Reihe
// als allgemeine eba_hist_*-Reihe ab (Vereinigung ganzer Zeilen, nichts geht verloren).
// Doppelerfassung: die Absicht wird beim Absenden gemerkt (sessionStorage dieses
// Tabs) und beim Eintreffen der Antwort genau einmal verbraucht; zusätzlich wird eine
// Posten-ID nie ein zweites Mal geschrieben.
// Zwei Wege: Antwortseite nach normalem Absenden (Seite lädt neu, POST ohne cat/id in
// der Adresse) und Aktualisierung im geöffneten Fenster (die Seite lädt den Block
// per AJAX nach; dort beobachtet ein MutationObserver bis zu 15 s lang).
// ---------------------------------------------------------------------------
var EBA_FEED_SESSION_KEY = "eba_feedintent";
var EBA_FEED_INTENT_MAX_MS = 120000;
var ebaFeedMem = null, ebaFeedObserver = null, ebaFeedTimer = 0, ebaFeedListening = false;

// Absicht aus einem Fütterformular (action=addfood); null bei anderen Formularen.
function ebaFeedIntentFrom(form) {
  var f = $(form);
  if (f.find("input[name='action']").val() !== "addfood") { return null; }
  var sel = f.find("select[name='foodid']"), fid = sel.val();
  var formi = f.find("input[name='id']").val();
  if (!formi || !fid) { return null; }
  var name = $.trim(sel.find("option:selected").first().text()).replace(/\s*\(max[^)]*\)\s*$/, "");
  var box = $("div[data-formi='food']").first();
  return { formi: "" + formi, foodid: "" + fid, name: name, amount: "" + (f.find("input[name='amount']").val() || ""),
           pre: box.length ? ebaFoodPostenIds(box) : null, t: new Date().getTime() };
}
// Beim Absenden aufgerufen (Klick/Submit in der Capture-Phase, Hotkeys z/p).
function ebaFeedNote(form) {
  try {
    if (!ebaOptionOn("eba_enable_feed_log")) { return; }
    var intent = ebaFeedIntentFrom(form);
    if (!intent) { return; }
    ebaFeedMem = intent;
    try { sessionStorage.setItem(EBA_FEED_SESSION_KEY, JSON.stringify(intent)); } catch (e) { /* ohne Speicher: nur der AJAX-Weg */ }
    ebaFeedWatch(intent);
  } catch (err) {}
}
function ebaFeedUnwatch() {
  if (ebaFeedObserver) { try { ebaFeedObserver.disconnect(); } catch (e) {} ebaFeedObserver = null; }
  if (ebaFeedTimer) { clearTimeout(ebaFeedTimer); ebaFeedTimer = 0; }
}
function ebaFeedDone(intent) {
  if (ebaFeedMem === intent) { ebaFeedMem = null; }
  try { sessionStorage.removeItem(EBA_FEED_SESSION_KEY); } catch (e) {}
  ebaFeedUnwatch();
}
// AJAX-Weg: auf die Aktualisierung des Futterblocks warten.
function ebaFeedWatch(intent) {
  ebaFeedUnwatch();
  if (typeof MutationObserver === "undefined" || !document.body) { return; }
  ebaFeedObserver = new MutationObserver(function() {
    try { if (ebaFeedMem === intent && ebaFeedResolve(intent, true)) { ebaFeedDone(intent); } } catch (e) {}
  });
  ebaFeedObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  ebaFeedTimer = setTimeout(function() { ebaFeedTimer = 0; ebaFeedUnwatch(); }, 15000);
}
// Sichtbarer Seitentext ohne Skripte, Leerraum zusammengezogen.
function ebaPageText() {
  var parts = [], w = document.createTreeWalker(document.body, 4, null);
  while (w.nextNode()) {
    var n = w.currentNode, par = n.parentNode;
    if (par && /^(SCRIPT|STYLE)$/i.test(par.nodeName)) { continue; }
    parts.push(n.nodeValue);
  }
  return parts.join(" ").replace(/\s+/g, " ");
}
// Meldung "<X>g <Futtername> gefüttert" suchen. Rückgabe {gram, name, match} oder null.
// match: Name stimmt mit der gewählten Sorte überein (sonst nur beim Neuladen akzeptiert).
function ebaFeedMessage(intent, text, strict) {
  var re = /(?:^|\s)(\d+(?:[.,]\d+)?)\s?g\s+([^|<>]{1,80}?)\s+gefüttert/g, m, last = null, hit = null;
  var norm = function(x) { return $.trim(String(x).toLowerCase().replace(/\s+/g, " ")); };
  while ((m = re.exec(text))) {
    var r = { gram: m[1].replace(".", ","), name: $.trim(m[2]), match: norm(m[2]) === norm(intent.name) };
    last = r;
    if (r.match) { hit = r; }
  }
  return hit || (strict ? null : last);
}
// Posten-IDs im zuletzt gespeicherten Bestand der Kolonie (Ersatz, wenn beim Absenden
// kein Stand gemerkt werden konnte).
function ebaFeedKnownIds(formi) {
  var rows = ebaFoodSeries(formi), ids = [];
  if (!rows.length) { return ids; }
  $.each(rows[rows.length - 1].entries, function(i, e) { if (e.id) { ids.push(e.id); } });
  return ids;
}
// Absicht gegen die aktuelle Seite prüfen und bei Bestätigung schreiben.
// ajax: die Seite wurde nicht neu geladen; dann zählt die Meldung nur zusammen mit einem
// neuen Posten (sonst könnte eine ältere Meldung noch im Dokument stehen).
// true, wenn erledigt (geschrieben oder bereits vorhanden).
function ebaFeedResolve(intent, ajax) {
  var box = $("div[data-formi='food']").first();
  if (!box.length) { return false; }
  var msg = ebaFeedMessage(intent, ebaPageText(), ajax);
  if (!msg) { return false; }
  var pre = intent.pre || ebaFeedKnownIds(intent.formi);
  var fresh = $.grep(ebaFoodPostenIds(box), function(x) { return $.inArray(x, pre) < 0; });
  if (ajax && !fresh.length) { return false; }
  ebaFeedWrite({ formi: intent.formi, foodid: msg.match ? intent.foodid : "", name: msg.name, gram: msg.gram,
                 posten: fresh.length === 1 ? fresh[0] : "" });
  return true;
}
// Zeile anhängen (siehe Format oben). false, wenn schon vorhanden.
function ebaFeedWrite(rec) {
  var tickMin = getTickInfo().nowTick / 60000;
  var clean = function(x) { return String(x == null ? "" : x).replace(/[\t\r\n]+/g, " "); };
  var row = [tickMin, clean(rec.formi), clean(rec.foodid), clean(rec.name), clean(rec.gram), clean(rec.posten),
             Math.floor(getServerNow() / 1000)].join("\t");
  var saved = GM_getValue(histKey("feed"), "");
  if (rec.posten && saved) {
    var ls = saved.split("\n");
    for (var i = ls.length - 1; i >= 1; i--) {
      var f = ls[i].split("\t");
      if (f[1] === "" + rec.formi && f[5] === "" + rec.posten) { return false; } // schon erfasst (Neuladen, zweites Gerät)
    }
  }
  ebaHistAppendRow("feed", "gramm", tickMin, row);
  return true;
}
// Antwortseite nach normalem Absenden: gemerkte Absicht genau einmal verbrauchen.
function ebaFeedFromSession() {
  var raw = null, intent = null;
  try { raw = sessionStorage.getItem(EBA_FEED_SESSION_KEY); sessionStorage.removeItem(EBA_FEED_SESSION_KEY); } catch (e) { return; }
  if (!raw) { return; }
  try { intent = JSON.parse(raw); } catch (e) { return; }
  var age = new Date().getTime() - (intent && intent.t);
  if (!intent || !intent.formi || isNaN(age) || age < 0 || age > EBA_FEED_INTENT_MAX_MS) { return; }
  ebaFeedResolve(intent, false);
}
// Option eba_enable_feed_log: läuft auf jeder Seite, wirkt nur auf der Detailansicht
// (auch auf der Antwortseite des POST, deren Adresse kein cat/id enthält).
function ebaFeedLog() {
  if (!/\/ameisenzimmer\.php$/.test(location.pathname)) { return; }
  if (!$("div[data-formi='food']").length) { return; }
  ebaFeedFromSession();
  if (ebaFeedListening) { return; }
  ebaFeedListening = true;
  var guard = function(e) {
    var f = e.target && e.target.closest ? e.target.closest("form") : null;
    if (!f) { return; }
    if (e.type === "click" && !(e.target.type === "submit" || e.target.type === "image")) { return; }
    ebaFeedNote(f);
  };
  document.addEventListener("click", guard, true);
  document.addEventListener("submit", guard, true);
}
// Fütterungen einer Kolonie, neueste zuerst: [{t (Tick, Minuten), foodid, name, gram, posten, ts (s)}]
function ebaFeedRows(id) {
  var out = [], saved = GM_getValue(histKey("feed"), "");
  if (!saved) { return out; }
  var ls = saved.split("\n");
  for (var i = ls.length - 1; i >= 1; i--) {
    var f = ls[i].split("\t"), t = parseFloat(f[0]);
    if (isNaN(t) || f[1] !== "" + id) { continue; }
    out.push({ t: t, foodid: f[2] || "", name: f[3] || "", gram: f[4] || "", posten: f[5] || "", ts: parseFloat(f[6]) });
  }
  out.sort(function(a, b) { return (b.ts || b.t * 60) - (a.ts || a.t * 60); });
  return out;
}

// ---------------------------------------------------------------------------
// Futtertierzucht-Log (eba_hist_zucht): eine Zeile je Zuchtbox und Änderung
//   Seite      ameisenzimmer.php?cat=8 (Überschrift "Futtertierzucht"), je Box ein div#shopitem
//   Kopfzeile  2<TAB>zucht<TAB>stueck<TAB><Ticklänge min>
//   Zeile      Tick<TAB>Box-ID<TAB>Art<TAB>Kapazität<TAB>Anzahl<TAB>Platz %<TAB>Status %<TAB>Lager<TAB>Zeit<TAB>Aktion
//   Beispiel   29892120<TAB>4649261<TAB>Mehlwürmer<TAB>800<TAB>587<TAB>73<TAB>99<TAB>118123<TAB>1795046321<TAB>plus:10
//   Tick       Beginn des Ticks in Minuten seit Epoch (wie die anderen Reihen)
//   Kapazität  800 (großer Zuchtbehälter) / 400 (kleiner); leer, wenn der Behälter nicht erkannt wird
//   Platz/Status  Prozent wie angezeigt, Lager = "auf Lager" der Art (ohne Tausenderpunkt)
//   Zeit       Serverzeit in Sekunden seit Epoch (Schätzung der Serveruhr), trennt Änderungen im selben Tick
//   Aktion     was zur Seite geführt hat (nur +/-: plus:<Menge> / minus:<Menge>), leer sonst (bloßer Aufruf,
//              Hintergrundabruf, Versorgen und Zurück ins Lager werden nicht erfasst: Versorgen zeigt der
//              Status-Sprung auf 100 %, Zurück ins Lager das Verschwinden der Box-ID). Wird beim Absenden in
//              sessionStorage gemerkt und beim nächsten Seitenaufbau genau einmal verbraucht
//              (nur für diese Box, höchstens 2 min alt).
// Eine gemeinsame Reihe für alle Boxen. Allgemeine eba_hist_*-Reihe (Vereinigung ganzer Zeilen);
// keine Kompaktierung (mehrere Zeilen je Tick). Je Box und Tick wird nur geschrieben, wenn sich
// Art, Behälter, Anzahl, Platz, Status oder Lager gegenüber der letzten Zeile dieser Box im selben Tick
// geändert haben.
var EBA_ZUCHT_SESSION_KEY = "eba_zuchtintent";
var EBA_ZUCHT_INTENT_MAX_MS = 120000;
var ebaZuchtListening = false;

// Zellentext ohne Skripte und Formulare, Leerzeichen zusammengezogen
function ebaZuchtCellText(cell) {
  return $.trim(cell.clone().find("script,form").remove().end().text().replace(/[\s\u00A0]+/g, " "));
}
// erste Zahl ("118.123") ohne Tausenderpunkte; leer, wenn keine Zahl
function ebaZuchtInt(s) {
  var m = /\d[\d.]*/.exec(String(s || ""));
  return m ? m[0].replace(/\./g, "") : "";
}
// Parser: $root = Dokument oder jQuery-Element der Seite. Liefert je Zuchtbox (div#shopitem mit
// Eingabe boxid) {boxId, art, kap, anzahl, platz, status, lager} (alles Strings, leer = unbekannt;
// kap = 800/400). "neue Futtertierzucht einrichten" ist keine Box und fehlt im Ergebnis.
function ebaZuchtParse($root) {
  var out = [];
  $($root).find("div[id=shopitem]").each(function() {
    var box = $(this), bid = $.trim(box.find("input[name=boxid]").first().val() || "");
    if (!/^\d+$/.test(bid)) { return; }
    var art = "", lager = "", kap = "";
    box.find("td").each(function() {
      var td = $(this), label = $.trim(td.text());
      if (/^Art\b/.test(label) && !art) {
        var val = td.next("td"), b = val.find("b").first();
        art = $.trim((b.length ? b : val).text().replace(/[\s\u00A0]+/g, " "));
        var m = /auf Lager:\s*([\d.]+)/i.exec(val.text());
        lager = m ? ebaZuchtInt(m[1]) : "";
      } else if (/^Beh(ä|ae|&auml;)lter\b/i.test(label) && !kap) {
        var t = td.next("td").text();
        kap = /klein/i.test(t) ? "400" : (/gro(ß|ss)/i.test(t) ? "800" : "");
      }
    });
    var fa = box.find("input[name=action][value=changeamount]").first().closest("form");
    // Spielseite: Anzahl steht als Textknoten direkt im <form> vor dem Eingabefeld ("587 &nbsp;..."), nicht daneben
    var anzahl = "";
    if (fa.length) {
      var ft = fa.contents().filter(function() { return this.nodeType === 3; }).text();
      anzahl = ebaZuchtInt(ft) || ebaZuchtInt(ebaZuchtCellText(fa.closest("td")));
    }
    var pct = function(id) {
      var sp = box.find("[id='" + id + bid + "']").first();
      if (!sp.length) { return ""; }
      var m = /(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(ebaZuchtCellText(sp.closest("td")));
      return m ? m[1] : "";
    };
    out.push({ boxId: bid, art: art, kap: kap, anzahl: anzahl, platz: pct("stats2"), status: pct("stats"), lager: lager });
  });
  return out;
}
// Zeile für eine Box; Tabs und Zeilenumbrüche werden in den Werten ersetzt
function ebaZuchtRow(tickMin, b, aktion) {
  var clean = function(x) { return String(x == null ? "" : x).replace(/[\t\r\n]+/g, " "); };
  return [tickMin, clean(b.boxId), clean(b.art), clean(b.kap), clean(b.anzahl), clean(b.platz), clean(b.status), clean(b.lager),
          Math.floor(getServerNow() / 1000), clean(aktion)].join("\t");
}
// Neueste Zeile dieser Box im Tick (Felder), sonst null
function ebaZuchtLastInTick(saved, boxId, tickMin) {
  if (!saved) { return null; }
  var ls = saved.split("\n"), best = null, bestZ = -1;
  for (var i = ls.length - 1; i >= 1; i--) {
    var f = ls[i].split("\t"), t = parseFloat(f[0]);
    if (isNaN(t)) { continue; }
    if (t < tickMin) { break; }
    if (t === tickMin && f[1] === "" + boxId) {
      var z = parseFloat(f[8]); if (isNaN(z)) { z = 0; }
      if (z >= bestZ) { best = f; bestZ = z; }
    }
  }
  return best;
}
// Geparste Boxen schreiben (Dubletten unterdrückt). Gibt die Zahl neuer Zeilen zurück.
// intent: {boxid, aktion} oder null.
function ebaZuchtStore(boxes, intent) {
  var tickMin = getTickInfo().nowTick / 60000, key = histKey("zucht"), n = 0;
  if (ebaRowDelHas(key, "" + tickMin)) { return 0; }
  $.each(boxes, function(i, b) {
    var last = ebaZuchtLastInTick(GM_getValue(key, ""), b.boxId, tickMin);
    if (last && last.slice(2, 8).join("\t") === [b.art, b.kap, b.anzahl, b.platz, b.status, b.lager].join("\t")) { return; }
    ebaHistAppendRow("zucht", "stueck", tickMin, ebaZuchtRow(tickMin, b, intent && intent.boxid === b.boxId ? intent.aktion : ""));
    n++;
  });
  return n;
}
// Aktion eines Formulars der Box beschreiben (beim Absenden). null bei fremden Formularen.
function ebaZuchtIntentFrom(form, submitter) {
  var f = $(form), act = $.trim(f.find("input[name='action']").val() || "");
  var bid = $.trim(f.find("input[name=boxid]").first().val() || f.closest("div[id=shopitem]").find("input[name=boxid]").first().val() || "");
  if (!act || !/^\d+$/.test(bid)) { return null; }
  // Nur +/-: Formular changeamount, Knopf name=add (+) bzw. name=remove (-). Alles andere (Versorgen,
  // Zurück ins Lager, unbekannter Knopf) wird nicht erfasst.
  if (act !== "changeamount") { return null; }
  var btn = submitter ? $(submitter).attr("name") : "";
  if (btn !== "add" && btn !== "remove") { return null; }
  var amt = $.trim(f.find("input[name=amount]").first().val() || "").replace(/[\s:]+/g, "");
  var parts = [btn === "add" ? "plus" : "minus"];
  if (amt) { parts.push(amt); }
  return { boxid: bid, aktion: parts.join(":"), t: new Date().getTime() };
}
function ebaZuchtNote(form, submitter) {
  try {
    if (!ebaOptionOn("eba_enable_zucht_log")) { return; }
    var intent = ebaZuchtIntentFrom(form, submitter);
    if (intent) { sessionStorage.setItem(EBA_ZUCHT_SESSION_KEY, JSON.stringify(intent)); }
    else { sessionStorage.removeItem(EBA_ZUCHT_SESSION_KEY); } // eine andere Aktion (z.B. Versorgen) löscht eine liegengebliebene +/- 
  } catch (err) {}
}
// Gemerkte Aktion genau einmal verbrauchen (null, wenn keine oder zu alt)
function ebaZuchtTakeIntent() {
  var raw = null, intent = null;
  try { raw = sessionStorage.getItem(EBA_ZUCHT_SESSION_KEY); sessionStorage.removeItem(EBA_ZUCHT_SESSION_KEY); } catch (e) { return null; }
  if (!raw) { return null; }
  try { intent = JSON.parse(raw); } catch (e) { return null; }
  var age = new Date().getTime() - (intent && intent.t);
  if (!intent || !intent.boxid || isNaN(age) || age < 0 || age > EBA_ZUCHT_INTENT_MAX_MS) { return null; }
  return intent;
}
// Option eba_enable_zucht_log: läuft auf jeder Seite, wirkt nur auf der Futtertierzucht-Seite.
function ebaZuchtOnPage() {
  return /\/ameisenzimmer\.php$/.test(location.pathname) && $("h3:contains('Futtertierzucht')").length > 0;
}
// Ergebnis am <html>-Element für das Helferskript: data-eba-zucht = ok | leer | aus | fehler, data-eba-zucht-n = Zahl erkannter Boxen.
// Nur auf der Zucht-Seite.
function ebaZuchtMark(state, n) {
  try {
    if (!ebaZuchtOnPage()) { return; }
    document.documentElement.setAttribute("data-eba-zucht", state);
    document.documentElement.setAttribute("data-eba-zucht-n", "" + (n || 0));
  } catch (err) {}
}
// Hintergrunderfassung: höchstens EIN Abruf von ameisenzimmer.php?cat=8 je Tick und Server, nur nach
// Tickende (wie das Lager, ebaStockFetch) und nur, wenn der Tick noch nicht erfasst ist (eigener Aufruf
// der Seite nach Tickende zählt). Versuchszähler "<Tick>|<Versuche>|<Serverzeit ms>|<Kennung>" wie beim
// Lager (alle Tabs, höchstens EBA_STOCK_MAX_TRIES Versuche, 10 min Abstand). Eine Seite ohne Überschrift
// "Futtertierzucht" oder ohne Box ist ein erfolgreicher Abruf ohne Zeilen (Tick erledigt, im nächsten Tick
// wieder Abruf). Ausgeloggt (Seite ohne div#status) zählt als Fehlversuch.
function ebaZuchtScanKey() { return "eba_inventory_" + srvKey() + "zuchtscan"; }
function ebaZuchtLockKey() { return "eba_inventory_" + srvKey() + "zuchtlock"; }
function ebaZuchtScanned(tickMin) { return parseFloat(GM_getValue(ebaZuchtScanKey(), 0)) === tickMin; }
function ebaZuchtBgRun() {
  try {
    if (!$("div#status").length) { return; }
    var tk = getTickInfo(), tickMin = tk.nowTick / 60000;
    if (!tk.done || ebaZuchtScanned(tickMin)) { return; }
    var lockKey = ebaZuchtLockKey(), now = getServerNow(), count = 0;
    var p = ("" + GM_getValue(lockKey, "")).split("|");
    if (p.length >= 4 && parseFloat(p[0]) === tickMin) {
      var last = parseFloat(p[2]);
      count = parseInt(p[1], 10) || 0;
      if (count >= EBA_STOCK_MAX_TRIES) { return; }
      if (!isNaN(last) && Math.abs(now - last) < EBA_STOCK_RETRY_MS) { return; }
    }
    var mine = tickMin + "|" + (count + 1) + "|" + now + "|" + now + "." + Math.random();
    GM_setValue(lockKey, mine);
    if (GM_getValue(lockKey, "") !== mine) { return; }
    // Zähler bleibt: Wiederholung frühestens nach 10 Minuten
    var fail = function() { ebaTaskEnd("zucht", false); };
    ebaTaskPlan("zucht", "Zucht"); ebaTaskStart("zucht");
    ebaBgXhr({
      method: "GET",
      url: location.origin + "/ameisenzimmer.php?cat=8",
      overrideMimeType: "text/html; charset=windows-1252",
      timeout: 20000,
      onload: function(response) {
        try {
          if (response.status && response.status !== 200) { fail(); return; }
          var doc = new DOMParser().parseFromString(response.responseText, "text/html");
          if (!$(doc).find("div#status").length) { fail(); return; } // ausgeloggt o. ä.
          if (ebaZuchtScanned(tickMin) || getTickInfo().nowTick / 60000 !== tickMin) { return; }
          var boxes = $(doc).find("h3:contains('Futtertierzucht')").length ? ebaZuchtParse($(doc)) : [];
          GM_setValue(ebaZuchtScanKey(), tickMin);
          if (boxes.length) { ebaZuchtStore(boxes, null); } // ohne Box: erledigt, nichts schreiben
        } catch (err) { fail(); } finally { ebaTaskEnd("zucht", true); }
      },
      onerror: fail,
      ontimeout: fail
    });
  } catch (err) { /* Hintergrunderfassung darf nie eine Seite stören */ }
}
// Zucht-Rechner (Option eba_enable_zucht_rechner): feste Tabelle "Optimum für X Stunden", keine Laufzeitrechnung.
// Herkunft: Auswertung Z_zucht (optimum_tabelle.json, Stand 22.12.2026). Modell: X += r*floor(X)*(S/100)*f(floor(X)/K),
// r = 0,06 (Waldschaben) / 0,045 (Mehlwürmer) / 0,03 (Heimchen); f = 1 bis 75 % Auslastung, darüber (1-p)/0,25;
// Status sinkt je Tick um 2,0 / 1,6 / 1,0 (Waldschaben / Mehlwürmer / Heimchen).
// Aufbau: EBA_ZUCHT_OPT[Art][Behältergröße][Variante A|B] = [[Stunden, Start von, Start bis, Zuwachs], ...] für 1..24 h.
// A = nur beim Aufstellen versorgt, B = stündlich versorgt.
const EBA_ZUCHT_OPT = {"Waldschaben":{"400":{"A":[[1,300,300,18],[2,279,292,34],[3,268,269,50],[4,253,273,64],[5,247,261,78],[6,237,253,91],[7,225,244,103],[8,222,230,115],[9,215,220,126],[10,205,214,136],[11,194,210,145],[12,188,205,154],[13,184,194,163],[14,177,186,171],[15,169,184,178],[16,164,179,185],[17,161,172,192],[18,155,168,198],[19,150,163,204],[20,150,155,210],[21,143,153,215],[22,140,148,220],[23,134,147,224],[24,134,140,229]],"B":[[1,300,300,18],[2,276,297,34],[3,267,267,51],[4,252,272,66],[5,244,259,81],[6,238,239,96],[7,222,240,109],[8,212,229,122],[9,208,215,135],[10,198,207,147],[11,186,201,158],[12,178,192,169],[13,172,181,180],[14,166,173,190],[15,154,170,199],[16,152,158,209],[17,140,154,217],[18,139,144,226],[19,131,137,234],[20,122,135,241],[21,120,126,249],[22,117,120,256],[23,107,118,262],[24,106,108,269]]},"800":{"A":[[1,600,600,36],[2,565,570,69],[3,536,539,100],[4,518,539,129],[5,502,511,157],[6,478,484,183],[7,454,481,207],[8,443,459,230],[9,429,437,252],[10,408,431,272],[11,395,414,291],[12,382,398,309],[13,368,389,326],[14,356,373,342],[15,345,360,357],[16,334,353,371],[17,320,343,384],[18,316,329,397],[19,307,315,409],[20,300,308,420],[21,287,304,430],[22,280,296,440],[23,272,289,449],[24,268,281,458]],"B":[[1,600,600,36],[2,559,580,69],[3,534,534,102],[4,522,537,133],[5,498,508,163],[6,476,477,192],[7,450,462,219],[8,435,452,245],[9,414,431,270],[10,394,413,294],[11,375,398,317],[12,361,379,339],[13,346,362,360],[14,336,336,381],[15,313,335,399],[16,302,316,418],[17,285,303,435],[18,276,288,452],[19,262,275,468],[20,249,267,483],[21,237,252,498],[22,230,239,512],[23,217,229,525],[24,209,216,538]]}},"Heimchen":{"400":{"A":[[1,289,305,13],[2,286,291,26],[3,275,288,38],[4,262,283,49],[5,253,275,60],[6,251,264,71],[7,242,256,81],[8,232,253,90],[9,231,236,100],[10,220,239,108],[11,221,227,117],[12,215,219,125],[13,203,219,132],[14,197,215,139],[15,192,209,146],[16,189,202,153],[17,183,198,159],[18,178,193,165],[19,176,187,171],[20,169,186,176],[21,172,175,182],[22,167,171,187],[23,158,174,191],[24,156,167,196]],"B":[[1,289,305,13],[2,283,295,26],[3,270,291,38],[4,274,275,51],[5,253,273,62],[6,251,256,74],[7,242,252,85],[8,229,248,95],[9,229,235,106],[10,220,228,116],[11,208,225,125],[12,206,213,135],[13,199,207,144],[14,195,195,153],[15,184,196,161],[16,177,191,169],[17,171,185,177],[18,168,176,185],[19,159,172,192],[20,154,168,199],[21,149,163,206],[22,146,156,213],[23,138,152,219],[24,136,144,226]]},"800":{"A":[[1,600,600,27],[2,571,582,52],[3,549,575,76],[4,531,556,99],[5,517,540,121],[6,501,528,142],[7,484,511,162],[8,483,485,182],[9,464,477,200],[10,446,469,217],[11,438,452,234],[12,427,436,250],[13,413,430,265],[14,398,422,279],[15,391,411,293],[16,379,402,306],[17,371,388,319],[18,364,378,331],[19,351,373,342],[20,343,365,353],[21,341,350,364],[22,332,343,374],[23,321,340,383],[24,313,334,392]],"B":[[1,600,600,27],[2,566,590,52],[3,546,576,77],[4,525,558,101],[5,518,535,125],[6,502,514,148],[7,483,504,170],[8,467,489,191],[9,457,469,212],[10,440,454,232],[11,421,445,251],[12,413,427,270],[13,398,412,288],[14,387,392,306],[15,367,392,322],[16,359,373,339],[17,350,359,355],[18,335,351,370],[19,324,340,385],[20,310,329,399],[21,304,317,413],[22,297,297,427],[23,281,300,439],[24,272,285,452]]}},"Mehlwürmer":{"400":{"A":[[1,300,300,9],[2,281,303,17],[3,273,300,25],[4,277,286,34],[5,274,276,42],[6,260,281,49],[7,263,269,57],[8,253,267,64],[9,250,261,71],[10,246,253,78],[11,237,254,84],[12,239,241,91],[13,232,241,97],[14,227,236,103],[15,226,226,109],[16,215,231,114],[17,215,224,120],[18,209,221,125],[19,203,219,130],[20,200,215,135],[21,198,210,140],[22,197,203,145],[23,189,205,149],[24,192,196,154]],"B":[[1,300,300,9],[2,280,303,17],[3,281,294,26],[4,272,292,34],[5,264,286,42],[6,259,281,50],[7,254,275,58],[8,251,267,66],[9,252,253,74],[10,240,254,81],[11,234,252,88],[12,228,247,95],[13,224,241,102],[14,221,234,109],[15,218,224,116],[16,210,225,122],[17,204,222,128],[18,205,211,135],[19,201,208,141],[20,196,203,147],[21,186,204,152],[22,184,198,158],[23,182,189,164],[24,176,189,169]]},"800":{"A":[[1,600,600,18],[2,578,593,35],[3,557,591,51],[4,553,571,68],[5,547,553,84],[6,531,551,99],[7,524,537,114],[8,506,532,128],[9,498,522,142],[10,495,505,156],[11,482,497,169],[12,478,482,182],[13,463,481,194],[14,453,472,206],[15,451,453,218],[16,438,453,229],[17,430,444,240],[18,417,443,250],[19,415,428,261],[20,408,420,271],[21,395,420,280],[22,393,408,290],[23,386,401,299],[24,379,393,308]],"B":[[1,600,600,18],[2,575,598,35],[3,562,586,52],[4,554,571,69],[5,536,566,85],[6,525,553,101],[7,516,540,117],[8,518,519,133],[9,502,507,148],[10,481,510,162],[11,475,493,177],[12,465,483,191],[13,457,473,205],[14,440,467,218],[15,440,450,232],[16,432,439,245],[17,413,438,257],[18,409,423,270],[19,398,414,282],[20,393,405,294],[21,377,401,305],[22,374,388,317],[23,365,379,328],[24,359,370,339]]}}};
// Wahl (Stunden, Art, Behälter, Variante) lokal; Schlüssel ohne Server-Präfix und kein Verlaufsschlüssel, daher nie im WebDAV-Abgleich.
const EBA_ZUCHT_UI_KEY = "eba_zuchtrechner_ui";
function ebaZuchtOptLookup(art, kap, variante, h) {
  var t = EBA_ZUCHT_OPT[art] && EBA_ZUCHT_OPT[art]["" + kap] && EBA_ZUCHT_OPT[art]["" + kap][variante];
  h = Math.round(h);
  if (!t || !(h >= 1 && h <= t.length)) { return null; }
  var r = t[h - 1];
  return { h: r[0], von: r[1], bis: r[2], zuwachs: r[3] };
}
function ebaZuchtUiGet() {
  var o = {};
  try { o = JSON.parse(GM_getValue(EBA_ZUCHT_UI_KEY, "{}")) || {}; } catch (e) { o = {}; }
  var h = parseInt(o.h, 10);
  return {
    h: (h >= 1 && h <= 24) ? h : 8,
    art: EBA_ZUCHT_OPT[o.art] ? o.art : "Waldschaben",
    kap: ("" + o.kap === "400") ? 400 : 800,
    v: o.v === "B" ? "B" : "A"
  };
}
function ebaZuchtUiSet(s) { GM_setValue(EBA_ZUCHT_UI_KEY, JSON.stringify({ h: s.h, art: s.art, kap: s.kap, v: s.v })); }
function ebaZuchtRechner() {
  if (!ebaZuchtOnPage() || $("#eba_zucht_rechner").length) { return; }
  var s = ebaZuchtUiGet();
  var box = $("<div id='eba_zucht_rechner' style='margin:6px auto;padding:4px 8px;font-size:90%;border:1px solid #888;display:inline-block;text-align:left'></div>");
  var out = $("<div class='eba_zr_out'></div>");
  var lbl = $("<span class='eba_zr_h'></span>");
  var slider = $("<input type='range' min='1' max='24' step='1'>").val(s.h);
  var btns = $("<span></span>");
  var kapSel = $("<select><option value='800'>groß (800 Tiere, 1 Regalplatz)</option><option value='400'>klein (400 Tiere, 0,5 Regalplätze)</option></select>").val("" + s.kap);
  var varSel = $("<select><option value='A'>nur beim Aufstellen versorgt</option><option value='B'>stündlich versorgt</option></select>").val(s.v);
  var render = function() {
    lbl.text("Optimum für " + s.h + " Stunde" + (s.h === 1 ? "" : "n") + " ");
    btns.find("button").each(function() { $(this).css("font-weight", $(this).attr("data-art") === s.art ? "bold" : "normal"); });
    var r = ebaZuchtOptLookup(s.art, s.kap, s.v, s.h);
    if (!r) { out.text("keine Angabe"); return; }
    out.text("Start: " + (r.von === r.bis ? r.von : r.von + "–" + r.bis) + " Tiere, erwarteter Zuwachs nach " + s.h + " h: +" + r.zuwachs);
  };
  $.each(["Waldschaben", "Mehlwürmer", "Heimchen"], function(i, a) {
    btns.append($("<button type='button' style='margin-right:3px;font-size:90%'></button>").attr("data-art", a).text(a).on("click", function() { s.art = a; ebaZuchtUiSet(s); render(); }));
  });
  slider.on("input change", function() { s.h = parseInt(slider.val(), 10) || 1; ebaZuchtUiSet(s); render(); });
  kapSel.on("change", function() { s.kap = parseInt(kapSel.val(), 10); ebaZuchtUiSet(s); render(); });
  varSel.on("change", function() { s.v = varSel.val() === "B" ? "B" : "A"; ebaZuchtUiSet(s); render(); });
  var tip = ebaTip("?", "Richtwert aus einer festen Tabelle: wie viele Tiere du aufstellen solltest, wenn du in X Stunden wieder nachsiehst. „Versorgen“ ist kostenlos und setzt den Status auf 100 %. Variante „nur beim Aufstellen“: einmal versorgt, danach nicht mehr. Variante „stündlich“: jede Stunde versorgt. Bei einem Bereich ist jede Zahl daraus nahezu gleich gut.");
  box.append(lbl, slider, " ", tip, "<br>", btns, "<br>", kapSel, " ", varSel, out);
  $("h3:contains('Futtertierzucht')").first().after($("<div style='text-align:center'></div>").append(box));
  render();
}
// Option eba_enable_bg_indicator: die Anzeige selbst hängt am zentralen Abruf (ebaBgXhr); hier nichts zu tun.
function ebaBgIndicatorInit() {}
function ebaZuchtLog() {
  if (!ebaOptionOn("eba_enable_zucht_log")) { ebaZuchtMark("aus", 0); return; }
  if (!ebaZuchtOnPage()) { ebaZuchtBgRun(); return; }
  var intent = ebaZuchtTakeIntent();
  try {
    var boxes = ebaZuchtParse($(document));
    ebaZuchtStore(boxes, intent);
    if (boxes.length && getTickInfo().done) { GM_setValue(ebaZuchtScanKey(), getTickInfo().nowTick / 60000); } // Hintergrundabruf dieses Tick überflüssig
    ebaZuchtMark(boxes.length ? "ok" : "leer", boxes.length);
  } catch (err) { ebaZuchtMark("fehler", 0); }
  if (ebaZuchtListening) { return; }
  ebaZuchtListening = true;
  var guard = function(e) {
    var t = e.target, f = t && t.closest ? t.closest("form") : null;
    if (!f) { return; }
    if (e.type === "click" && !(t.type === "submit" || t.type === "image")) { return; }
    ebaZuchtNote(f, e.type === "click" ? t : e.submitter);
  };
  document.addEventListener("click", guard, true);
  document.addEventListener("submit", guard, true);
}

// Futter-Snapshots im Hintergrund holen (sequentiell, um den Server zu schonen)
function queueFoodSnapshot(id, url, tickMin) {
  var k = srvKey() + id + "_" + tickMin;
  // Abruf nur, wenn Futter oder Belegung dieses Ticks fehlt (derselbe Abruf liefert beides)
  if (foodQueued[k] || (hasFoodSnapshot(id, tickMin) && ebaBelegungHas(id, tickMin))) { return; }
  foodQueued[k] = true;
  foodPending[k] = true;
  foodQueue.push({id: id, url: url, tickMin: tickMin, qk: k});
  ebaTaskPlan("food", "Futter", 1);
  ebaFoodChanged();
  if (!foodQueueRunning) { runFoodQueue(); }
}
function runFoodQueue() {
  var job = foodQueue.shift();
  if (!job) { foodQueueRunning = false; ebaTaskEnd("food"); return; }
  foodQueueRunning = true;
  ebaTaskStart("food");
  var stepped = false;
  var next = function(ok) {
    if (!stepped) { stepped = true; ebaTaskStep("food", ok !== false); }
    delete foodPending[job.qk]; ebaFoodChanged(); setTimeout(runFoodQueue, 300);
  };
  var fail = function() { delete foodQueued[job.qk]; next(false); }; // Retry beim nächsten Aufruf erlauben
  ebaBgXhr({
    method: "GET",
    url: job.url,
    overrideMimeType: "text/html; charset=windows-1252",
    onload: function(response) {
      try {
        var doc = new DOMParser().parseFromString(response.responseText, "text/html");
        var box = $(doc).find("div[data-formi='food']");
        if (!box.length) { fail(); return; } // z.B. ausgeloggt
        if (!hasFoodSnapshot(job.id, job.tickMin)) {
          var key = "eba_food_" + srvKey() + job.id;
          var line = ebaFoodLine(job.tickMin, box, response.responseText);
          GM_setValue(key, mergeFoodHistory(GM_getValue(key, ""), line));
        }
        if (!ebaBelegungHas(job.id, job.tickMin)) { ebaBelegungStore(job.id, job.tickMin, response.responseText); }
        next();
      } catch (err) { fail(); }
    },
    onerror: fail,
    ontimeout: fail,
    timeout: 20000 // sonst blockiert ein hängender Abruf die ganze Warteschlange
  });
}

// Hunger-Prozentwert einer Zelle (Zahl als Text mit Komma, "" wenn unlesbar).
// Der genaue Wert steht im Skriptaufruf hinter dem Span:
//   jsProgressBar($('sugarhunger123'), 0.3, {...
// Der sichtbare Text ist vom Spiel auf ganze Prozent gerundet und wird von
// copyHungerPercentages() verändert; er dient nur als Notnagel. Früher wurde
// childNodes[2] der Zelle gelesen - das hängt an der Knotenreihenfolge und
// liefert bei jeder Abweichung NaN bzw. einen gerundeten Wert.
function ebaHungerFromCell(td) {
  var val = NaN;
  td.find("script").each(function() {
    var m = /jsProgressBar\s*\(\s*\$\(\s*['"][^'"]*['"]\s*\)\s*,\s*(-?[\d.]+)/.exec($(this).text());
    if (m) { val = parseFloat(m[1]); return false; }
  });
  if (isNaN(val)) {
    var clone = td.clone();
    clone.find("script,span").remove();
    var tm = /(-?\d+(?:[.,]\d+)?)\s*%/.exec(clone.text());
    if (tm) { val = parseFloat(tm[1].replace(",", ".")); }
  }
  return isNaN(val) ? "" : val.toString().replace(".", ",");
}

// Detailansicht: unter den Hungerleisten dieselben Links wie in der Übersicht (Verlauf | CSV | Tabelle).
// Die Ansicht wird nach dem Füttern per AJAX neu aufgebaut, daher idempotent und per Observer erneut.
function ebaDetailStatLinks() {
  var apply = function() {
    try {
      var box = $("div[data-formi='stats']").first();
      if (!box.length || box.find(".eba_detail_stat").length) { return; }
      var sp = box.find("span[id^='sugarhunger']").first();
      var id = sp.length ? sp.attr("id").substr(11) : "";
      if (!/^\d+$/.test(id)) { return; }
      var host = box.find("table.inner").first();
      if (!host.length) { return; }
      var links = "";
      if (GM_getValue("eba_enable_history_charts", false)) {
        links += "<a id='eba_statistic_hist_"+id+"' href='/stats.php#eba-verlauf-"+id+"'>Verlauf</a> | ";
      }
      links += "<a id='eba_statistic_csv_"+id+"' href='javascript:void(0)'>CSV</a> | "
        + "<a id='eba_statistic_show_"+id+"' href='javascript:void(0)'>Tabelle</a>";
      var el = $("<div class='eba_detail_stat' style='text-align:center;margin-top:4px'></div>").html(links);
      el.find("#eba_statistic_csv_"+id).on("click", function(e) { e.preventDefault(); ebaDownloadFormiCsv(id); });
      el.find("#eba_statistic_show_"+id).on("click", function(e) { e.preventDefault(); ebaShowFormiTable(id, 60); });
      host.after(el);
    } catch (err) {}
  };
  apply();
  new MutationObserver(apply).observe(document.body, {childList: true, subtree: true});
}

function updateFormiStatistic() {
  if($("div[data-formi='stats']").length && !$("h3:contains('Deine Formicarien')").length){ ebaDetailStatLinks(); return; }
  if(!$("h3:contains('Deine Formicarien')").length){return}
  refreshTickDuration();
  var tk = getTickInfo();
  var tickMin = getTickMinutes();
  var tickHours = tickMin / 60;
  // Aktuell vorhandene Formicarien merken (nur aus der vollständigen Übersicht).
  // Kolonien im Lager fehlen hier; die Verlaufsseite zeigt sie als "ehemalig".
  var activeIds = [];
  $("div[id='shopitem']:contains('Larven') span[id^='sugarhunger']").each(function() {
    var aid = $(this).attr("id").substr(11);
    if (/^\d+$/.test(aid) && $.inArray(aid, activeIds) < 0) { activeIds.push(aid); }
  });
  GM_setValue("eba_formi_active_" + srvKey(), getServerNow() + "\t" + activeIds.join(","));
  if (tk.done && activeIds.length && ebaTickEdit() && !$("#eba_recapture").length) {
    var rb = $("<div style='text-align:center;font-size:0.85em;margin:4px 0'><a id='eba_recapture' href='javascript:void(0)' title='Verwirft die Statistik- und Futterzeilen des aktuellen Ticks aller Kolonien dieser Seite (auch auf anderen Ger\u00E4ten per WebDAV) und erfasst sie neu.'>\u21BB aktuellen Tick neu erfassen</a></div>");
    $("h3:contains('Deine Formicarien')").first().after(rb);
    rb.find("a").on("click", function(e) {
      e.preventDefault();
      if (!confirm("Statistik- und Futterzeilen des aktuellen Ticks f\u00FCr " + activeIds.length + " Kolonien verwerfen und neu erfassen?")) { return; }
      ebaRecaptureTick(activeIds);
      location.reload();
    });
  }
  $("div[id='shopitem']:contains('Larven')").each(function(i, e) {
    var div = $(this);
    var long_str = ["Reagenzglas", "Mini Arena", "kleines Formicarium", "mittleres Formicarium", "großes Formicarium", "mittlere Anlage",
              "große Anlage", "riesige Anlage", "kleines Nest", "großes Nest", "mittleres YTong Nest", "großes YTong Nest", "riesiges YTong Nest"];
    var short_str = ["Reagenzglas", "Mini Arena", "kleines Formi", "mittl. Formi", "großes Formi", "mittl. Anlage",
                 "große Anlage", "ries. Anlage", "kleines Nest", "großes Nest", "mittl. YTong", "großes YTong", "ries. YTong"];
    var cells = div.find("table.liste td").add(div.find("div[id='group'] table.inner td")).filter(":odd");
    var queens = parseInt(cells.eq(0).text());
    var ants = parseInt(cells.eq(1).text());
    var eggs = parseInt(cells.eq(2).text());
    var larvae = parseInt(cells.eq(3).text());
    var cocoons = parseInt(cells.eq(4).text());
    var kind = cells.eq(5).text();
    var points = parseInt(cells.eq(6).text());
    var nest = cells.eq(7).text();
    var formicarium = cells.eq(8).text();
    var idSpan = cells.eq(9).find("span").first();
    if (!idSpan.length) { return; } // keine Formicarium-Kachel
    var id = idSpan.attr("id").substr(11);
    var sugarHunger = ebaHungerFromCell(cells.eq(9));
    var proteinHunger = ebaHungerFromCell(cells.eq(10));
    for(var n = 0; n < long_str.length; n++){
      if(long_str[n] == nest){ nest = short_str[n]; }
      if(long_str[n] == formicarium){ formicarium = short_str[n]; }
    }

    var dataLine = queens+"\t"+ants+"\t"+eggs+"\t"+larvae+"\t"+cocoons+"\t"+points+"\t"+nest+"\t"+formicarium+"\t"+sugarHunger+"\t"+proteinHunger;
    var key = "eba_statistic_" + srvKey() + id;
    var timeStr = formatStatTime(tk.nowTick);
    var savedData = GM_getValue(key, null);

    // allererste Erfassung (erst nach Tick-Ende)
    if (savedData == null && tk.done) {
      var startHour = Math.floor(tk.nowTick / 3600000);
      savedData = startHour+"\t"+kind+"\n"+elapsedHours(startHour, tk.nowTick)+"\t"+dataLine+"\t"+timeStr;
      GM_setValue(key, savedData);
    }
    if (savedData == null) { return; } // Tick läuft noch, noch keine Daten

    // Mehrfachzeilen zum selben Tick (aus älteren Versionen oder von einem noch
    // nicht aktualisierten Gerät) beseitigen: höchstens eine Zeile je Tick.
    var healed = mergeFormiHistory(savedData, "");
    if (healed && healed !== savedData) { savedData = healed; GM_setValue(key, savedData); }

    var baseHour = parseInt(savedData.substring(0, savedData.indexOf("\t")));
    var nowElapsed = elapsedHours(baseHour, tk.nowTick);
    var lines = savedData.split("\n"); // lines[0] = Kopfzeile

    // Gibt es für diesen Tick schon eine Zeile? Es wird die ganze Reihe geprüft,
    // nicht nur die letzte Zeile: nach dem Verschmelzen (WebDAV, Import) muss die
    // letzte Zeile nicht die des aktuellen Ticks sein. Ein Zeitstempel aus der
    // Zukunft blockiert so auch nichts. Ausgefallene Ticks werden nicht aufgefüllt.
    var haveTick = false;
    for (var q = lines.length - 1; q >= 1; q--) {
      if (Math.abs(parseFloat(lines[q].split("\t")[0]) - nowElapsed) < 0.005) { haveTick = true; break; }
    }
    // Zeile dieses Ticks vom Nutzer gelöscht: nicht neu anlegen
    if (!haveTick && ebaRowDelHas(key, "" + Math.round((baseHour + nowElapsed) * 60))) { haveTick = true; }
    if (tk.done && !haveTick) {
      // chronologisch einsortieren (normal: ans Ende)
      var at = lines.length;
      while (at > 1 && parseFloat(lines[at - 1].split("\t")[0]) > nowElapsed) { at--; }
      lines.splice(at, 0, nowElapsed+"\t"+dataLine+"\t"+timeStr);
      savedData = lines.join("\n");
      GM_setValue(key, savedData);
    }

    // Futter-Snapshot samt Ausbruchschutz im Hintergrund holen (einmal pro Tick und Formicarium)
    if (tk.done && GM_getValue("eba_enable_food_snapshot", false)) {
      var href = div.find("a:contains('Formicarium anschauen')").attr("href");
      var detailUrl = href ? new URL(href, location.href).href
                           : location.origin + "/ameisenzimmer.php?cat=9&id=" + id;
      queueFoodSnapshot(id, detailUrl, tk.nowTick / 60000);
    }

    // Entwicklung (Tooltips): Vergleich mit der letzten Zeile aus einem früheren Tick
    if (tk.done) {
      var prev = null;
      for (var j = lines.length - 1; j >= 1; j--) {
        var f = lines[j].split("\t");
        if (parseFloat(f[0]) < nowElapsed) { prev = f; break; }
      }
      if (prev) {
        var gap = nowElapsed - parseFloat(prev[0]);
        var applier = function(pos, index, newVal) {
          var rate = Math.round((newVal - parseInt(prev[index])) / gap * 10) / 10;
          var txt = rate < 0 ? ""+rate : "+"+rate;
          if (gap > tickHours * 1.5) { txt += " (Ø über " + (Math.round(gap * 10) / 10) + " h)"; }
          cells.eq(pos).attr("title", txt);
        };
        applier(1, 2, ants);
        applier(2, 3, eggs);
        applier(3, 4, larvae);
        applier(4, 5, cocoons);
        applier(6, 6, points);
      }
    }

    // Statistik anzeigen: Verlauf (Detailseite), CSV-Download, Tabelle zum Kopieren
    var links = "";
    if (GM_getValue("eba_enable_history_charts", false)) {
      links += "<a id='eba_statistic_hist_"+id+"' href='/stats.php#eba-verlauf-"+id+"'>Verlauf</a> | ";
    }
    links += "<a id='eba_statistic_csv_"+id+"' href='javascript:void(0)'>CSV</a> | "
      + "<a id='eba_statistic_show_"+id+"' href='javascript:void(0)'>Tabelle</a>";
    div.find("div[id='group'] center").append("<br>" + links);
    $("#eba_statistic_csv_"+id).on("click", function(e) {
      e.preventDefault();
      ebaDownloadFormiCsv(id);
    });
    $("#eba_statistic_show_"+id).on("click", function(e) {
      e.preventDefault();
      ebaShowFormiTable(id, 60);
    });
  });
}

// Tabellenansicht einer Kolonie (Link "Tabelle"): Text zum Kopieren und darunter
// die Zeilen, neueste zuerst, je Zeile mit Papierkorb zum Löschen.
function ebaShowFormiTable(id, limit) {
  var mainArea = $("td[width='700px']");
  mainArea.empty();
  var savedData = GM_getValue("eba_statistic_" + srvKey() + id, "");
  var box = $("<div id='shopitem'></div>");
  box.append("<textarea id='eba_statistic_area' style='height:300px;width:100%;padding:0;border:1px solid #3aab54;font-family:monospace;'></textarea>");
  box.append("<button id='eba_statistic_ok' type='button'>OK</button>");
  mainArea.append(box);
  if (!savedData) { box.append("<p>Keine Daten.</p>"); }
  var t = savedData ? ebaFormiStatTable(id, savedData) : { head: [], rows: [], keys: [] };
  var headLines = savedData.substring(0, savedData.indexOf("\n")) + "\n" + t.head.join("\t") + "\n";
  var body = $.map(t.rows, function(r) { return r.join("\t"); }).join("\n");
  $("#eba_statistic_area").val(headLines + body).select();
  $("#eba_statistic_ok").on("click", function() {
    window.location.href = window.location.href.replace(/\?.*/, '');
  });
  ebaShowFeedTable(id, box);
  if (!t.rows.length || !ebaTickEdit()) { return; }
  var n = t.rows.length, shown = Math.min(n, limit || n);
  var wrap = $("<div class='eba_rowtable' style='margin-top:10px;overflow-x:auto'></div>");
  wrap.append("<b>Zeilen</b> (neueste zuerst) &ndash; <span style='font-size:0.9em'>&#128465; l&ouml;scht die Zeile dieses Zeitpunkts "
    + "samt Futterangabe; bei aktivem WebDAV-Abgleich auch auf den anderen Ger&auml;ten.</span>");
  var tbl = $("<table class='liste' style='border-collapse:collapse;font-size:0.85em'></table>");
  var htr = $("<tr class='liste'></tr>");
  $.each(t.head, function(j, h) { htr.append($("<td class='liste'></td>").text($.trim(h))); });
  htr.append("<td class='liste'></td>");
  tbl.append(htr);
  for (var i = n - 1, c = 0; i >= n - shown; i--, c++) {
    var tr = $("<tr></tr>").addClass(c % 2 ? "color2" : "color1");
    $.each(t.rows[i], function(j, v) { tr.append($("<td class='liste'></td>").text(v)); });
    var del = $("<a href='javascript:void(0)' class='eba_rowdel' title='Zeile l\u00F6schen' style='text-decoration:none'>\uD83D\uDDD1</a>");
    del.on("click", (function(idx) { return function(ev) {
      ev.preventDefault();
      var r = t.rows[idx], k = t.keys[idx];
      if (!k) { return; }
      var parts = [];
      $.each(t.head, function(j, h) { h = $.trim(h); if (r[j] !== "" && r[j] != null && h !== "Nest" && h !== "Formicarium") { parts.push(h + " " + r[j]); } });
      if (!window.confirm("Zeile l\u00F6schen?\n\nKolonie: " + (ebaFormiKind(id) || "?") + " (Formicarium " + id + ")\n"
        + "Zeitpunkt: " + r[11] + "\nWerte: " + parts.join(", ") + "\n\n"
        + "Gel\u00F6scht werden die Statistik- und die Futterzeile dieses Zeitpunkts. Das l\u00E4sst sich nicht r\u00FCckg\u00E4ngig machen; "
        + "mit WebDAV-Abgleich wird die L\u00F6schung auf die anderen Ger\u00E4te \u00FCbertragen.")) { return; }
      ebaRowDelRemove([["eba_statistic_" + srvKey() + id, k], ["eba_food_" + srvKey() + id, k]]);
      ebaShowFormiTable(id, limit);
    }; })(i));
    tr.append($("<td class='liste'></td>").append(del));
    tbl.append(tr);
  }
  wrap.append(tbl);
  if (shown < n) {
    wrap.append($("<a href='javascript:void(0)'></a>").text("alle " + n + " Zeilen anzeigen").on("click", function(ev) {
      ev.preventDefault(); ebaShowFormiTable(id, 0);
    }));
  }
  box.append(wrap);
}

// Letzte Fütterungen einer Kolonie (Fütterungs-Log), neueste zuerst, als einfache Tabelle.
function ebaShowFeedTable(id, box) {
  var rows = ebaFeedRows(id);
  if (!rows.length) { return; }
  var shown = Math.min(rows.length, 30);
  var wrap = $("<div class='eba_feedtable' style='margin-top:10px;overflow-x:auto'></div>");
  wrap.append("<b>F&uuml;tterungen</b> (neueste zuerst, " + shown + " von " + rows.length + ")");
  var tbl = $("<table class='liste' style='border-collapse:collapse;font-size:0.85em'></table>");
  var htr = $("<tr class='liste'></tr>");
  $.each(["Zeit", "Futter", "Gramm", "Posten"], function(j, h) { htr.append($("<td class='liste'></td>").text(h)); });
  tbl.append(htr);
  for (var i = 0; i < shown; i++) {
    var r = rows[i], tr = $("<tr></tr>").addClass(i % 2 ? "color2" : "color1");
    tr.append($("<td class='liste'></td>").text(formatStatTime((isNaN(r.ts) ? r.t * 60 : r.ts) * 1000)));
    tr.append($("<td class='liste'></td>").text(r.name));
    tr.append($("<td class='liste' style='text-align:right'></td>").text(r.gram));
    tr.append($("<td class='liste'></td>").text(r.posten));
    tbl.append(tr);
  }
  wrap.append(tbl);
  box.append(wrap);
}

// Statistik-Tabelle einer Kolonie: {head: [Spalten], rows: [[Felder]], keys: [absolute Minuten]}.
// Zeiten in Serverzeit-Darstellung, Dezimalkomma bei der Zeit(h)-Spalte.
function ebaFormiStatTable(id, savedData) {
  var tickMin = getTickMinutes();
  // Futter und Ausbruchschutz nach Tick (Minuten seit Epoch) indexieren
  var foodMap = {};
  $.each(mergeFoodHistory(GM_getValue("eba_food_" + srvKey() + id, ""), "").split("\n"), function(k, line) {
    if (!line) { return; }
    var ff = line.split("\t");
    foodMap[ff[0]] = [ebaFoodStripIds(ff[2] || ""), ff[3] || ""];
  });
  var spaceMap = ebaBelegungSeries(id); // Tick (Minuten) -> {formi, nest}
  var baseHour = parseInt(savedData.substring(0, savedData.indexOf("\t")));
  var head = ["Zeit(h)", "Kön.", "Arb.", "Eier", "Larven", "Puppen", "Punkte", "Nest       ", "Formicarium", "Zu(%)", "Pr(%)", "Uhrzeit", "Futter", "Ausbruchschutz", "Formi-Bel.(%)", "Nest-Bel.(%)"];
  var rows = [], keys = [];
  $.each(savedData.substr(savedData.indexOf("\n")+1).split("\n"), function(k, line) {
    var r = line.split("\t");
    var elapsed = parseFloat(r[0]);
    keys.push(isNaN(elapsed) ? "" : "" + Math.round((baseHour + elapsed) * 60));
    if (r.length < 12) { // alte Zeile ohne Uhrzeit
      r.push(formatStatTime((baseHour + elapsed) * 3600000));
    }
    var tickKey = Math.round((baseHour * 60 + elapsed * 60) / tickMin) * tickMin;
    var fd = foodMap[tickKey];
    r.push(fd ? fd[0] : "", fd ? fd[1] : "");
    var sd = spaceMap[tickKey], sn = function(v) { return v == null ? "" : String(v).replace(".", ","); };
    r.push(sd ? sn(sd.formi) : "", sd ? sn(sd.nest) : "");
    r[0] = r[0].replace(".", ",");
    rows.push(r);
  });
  return { head: head, rows: rows, keys: keys };
}

// Statistik einer Kolonie als CSV laden (Semikolon, UTF-8 mit BOM für Excel)
function ebaDownloadFormiCsv(id) {
  var saved = GM_getValue("eba_statistic_" + srvKey() + id, "");
  if (!saved) { return false; }
  var t = ebaFormiStatTable(id, saved);
  var cell = function(v) {
    v = String(v == null ? "" : v);
    return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  var lines = [$.map(t.head, function(h) { return cell($.trim(h)); }).join(";")];
  $.each(t.rows, function(i, r) { lines.push($.map(r, cell).join(";")); });
  var kind = (ebaFormiKind(id) || "Kolonie").replace(/[^A-Za-z0-9\u00C4\u00D6\u00DC\u00E4\u00F6\u00FC\u00DF_-]+/g, "_").replace(/^_+|_+$/g, "");
  var d = ebaBerlinParts(getServerNow()), p = function(n) { return (n < 10 ? "0" : "") + n; };
  var name = "openEBA_" + kind + "_" + id + "_" + d.y + "-" + p(d.mo) + "-" + p(d.d) + ".csv";
  var blob = new Blob(["\uFEFF" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
  return true;
}

// ---------------------------------------------------------------------------
// Erweiterte Historisierung (Schema-Version 2)
//
// Speicherformat aller Zeitreihen (gleiches Muster wie die Formi-Historie):
//   Zeile 0  = Kopfzeile mit Metadaten, durch Tab getrennt
//   Zeile 1+ = eine Messung, Felder durch Tab getrennt, Feld 0 = Zeitschlüssel
// Vorteil gegenüber JSON-Objekten: keine wiederholten Schlüsselnamen, reines
// Anhängen ohne Umbau des gespeicherten Werts, direkt in Excel einfügbar.
//
// Zeitschlüssel:
//   eba_hist_*money/points/tickdur -> Tick-Beginn in Minuten seit Epoch (Serverzeit)
//   eba_hist_*foodsearch/antsearch -> Zeitpunkt der Erfassung in ms seit Epoch
//   eba_statistic_*                -> Stunden seit der Basis-Stunde aus Zeile 0
//   eba_food_*                     -> Tick-Beginn in Minuten seit Epoch
// ---------------------------------------------------------------------------

// Schlüssel einer Zeitreihe. Der Server-Präfix trennt Normal- und Speed-Server,
// weil GM-Werte für alle Subdomains gelten.
function histKey(name) { return "eba_hist_" + srvKey() + name; }

// Kopfzeile einer Zeitreihe: Schema, Name, Einheit, Ticklänge in Minuten
function histHead(name, unit) {
  return EBA_HIST_FORMAT + "\t" + name + "\t" + unit + "\t" + getTickMinutes();
}

// Messwert anhängen. Pro Zeitschlüssel landet nur ein Wert, geprüft an der
// letzten Zeile (gleiches Muster wie hasFoodSnapshot()). Gibt true zurück,
// wenn tatsächlich geschrieben wurde.
function histAppend(name, timeKey, fields, unit) {
  var key = histKey(name);
  if (ebaRowDelHas(key, "" + timeKey)) { return false; } // dieser Zeitpunkt wurde gelöscht
  var saved = GM_getValue(key, "");
  if (!saved) {
    saved = histHead(name, unit);
  } else {
    var last = saved.substr(saved.lastIndexOf("\n") + 1);
    var lastKey = parseFloat(last);
    // Ein Zeitschlüssel aus der Zukunft wird nicht als Sperre gewertet, sonst
    // würde diese Reihe nie wieder etwas erfassen (siehe ebaTimePlausible()).
    // Der Zeitschlüssel ist hier immer in Minuten seit Epoch.
    if (!ebaTimePlausible(lastKey * 60000)) { lastKey = NaN; }
    // lastIndexOf liefert -1, solange nur die Kopfzeile da ist; dann ist das
    // erste Feld die Schema-Version und kleiner als jeder Zeitschlüssel.
    if (saved.indexOf("\n") >= 0 && !isNaN(lastKey) && lastKey >= timeKey) { return false; }
  }
  GM_setValue(key, compactHistory(saved + "\n" + timeKey + "\t" + fields));
  return true;
}

// Ausdünnen: Ist die Reihe zu lang, wird aus der ÄLTEREN Hälfte jede zweite
// Zeile entfernt. Kopfzeile und jüngere Hälfte bleiben unangetastet, damit die
// aktuelle Entwicklung in voller Auflösung erhalten bleibt. Nur aktiv, wenn der
// Nutzer die Kompaktierung eingeschaltet hat.
function compactHistory(data) {
  if (!GM_getValue("eba_enable_history_compaction", false)) { return data; }
  var lines = data.split("\n");
  if (lines.length <= EBA_HIST_MAX_LINES) { return data; }
  var half = 1 + Math.floor((lines.length - 1) / 2); // erste Zeile der jüngeren Hälfte
  var keep = [lines[0]];
  for (var i = 1; i < half; i++) {
    if ((i % 2) == 1) { keep.push(lines[i]); }
  }
  for (var j = half; j < lines.length; j++) { keep.push(lines[j]); }
  return keep.join("\n");
}

// Statusbox ohne eingeblendete Meldungen lesen. modifyGUI() verschiebt #message
// bzw. #error in die Statusbox; dort könnten ebenfalls Beträge stehen.
function statusText() {
  var box = $("div#status").clone();
  box.find("#message,#error,#headercountdown").remove();
  return box.text();
}
// Geldbestand in Cent (ganzzahlig und damit exakt), null wenn nicht gefunden
function readStatusMoney() {
  var m = /Geld:\s*([\d.]+)(?:,(\d{1,2}))?/.exec(statusText());
  if (!m) { return null; }
  var euro = parseInt(m[1].replace(/\./g, ""), 10);
  if (isNaN(euro)) { return null; }
  var cent = m[2] ? parseInt((m[2] + "0").substr(0, 2), 10) : 0;
  return euro * 100 + cent;
}
// Punktestand, null wenn nicht gefunden
function readStatusPoints() {
  var m = /Punkte:\s*([\d.]+)/.exec(statusText());
  if (!m) { return null; }
  var p = parseInt(m[1].replace(/\./g, ""), 10);
  return isNaN(p) ? null : p;
}

// Geld und Punkte je Tick festhalten. Läuft auf jeder Spielseite mit Statusbox,
// schreibt aber nur einmal pro Tick (kein Aufwand pro Rendering).
function updateGlobalStatistic() {
  if (!$("div#status").length) { return; }
  refreshTickDuration(); // historisiert die Ticklänge in seinem Callback
  var tk = getTickInfo();
  if (!tk.done) { return; } // Tick läuft noch, die Werte können sich noch ändern
  var timeKey = tk.nowTick / 60000;
  var money = readStatusMoney();
  if (money != null) { histAppend("money", timeKey, "" + money, "cent"); }
  var points = readStatusPoints();
  if (points != null) { histAppend("points", timeKey, "" + points, "punkte"); }
}

// ---------------------------------------------------------------------------
// Lagerbestand je Tick (ameisenzimmer.php?cat=2, "Dein Lager")
//
// Fünf Reihen je Server, Schlüssel histKey("stock_<kat>"), Kopfzeile wie bei den
// anderen eba_hist_*-Reihen (Format 2):
//   stock_food  Futter in Gramm              2<TAB>stock_food<TAB>gramm<TAB><Ticklänge min>
//   stock_acc   Zubehör (Anzahl)             ... stueck
//   stock_nest  Formicarien und Nester       ... stueck
//   stock_furn  Möbel                        ... stueck
//   stock_ants  Ameisen                      ... koeniginnen/arbeiterinnen
// Datenzeile, spärlich (Name alphabetisch, 0/fehlend weggelassen):
//   <Tick-Beginn in Minuten seit Epoch>TAB Name=Wert TAB Name=Wert ...
//   Ameisen: Art=Königinnen/Arbeiterinnen, Zeilen der Art (unterschiedliche
//   Nester) werden addiert. Ein leerer Bestand ergibt eine Zeile nur mit Zeitschlüssel.
// Höchstens eine Zeile je Tick und Reihe; beim Verschmelzen (mergeStockHistory)
// gewinnt die nichtleere, dann die lexikografisch kleinere Zeile.
//
// Lesen für Auswertungen: ebaStockSeries(kat) -> [{t: ms, values: {Name: Zahl}}]
// ---------------------------------------------------------------------------

var EBA_STOCK_CATS = { food: "gramm", acc: "stueck", nest: "stueck", furn: "stueck", ants: "koeniginnen/arbeiterinnen" };
var EBA_STOCK_HEADINGS = { "Ameisen": "ants", "Futter": "food", "Zubehör": "acc", "Formicarien und Nester": "nest", "Möbel": "furn" };
var EBA_STOCK_RETRY_MS = 10 * 60000; // frühestens nach 10 Minuten erneut abrufen
var ebaStockEarly = null;            // Lager, direkt aus der Seite gelesen (vor anderen Features)
var ebaStockStarted = false;
var ebaStockListeners = [];

// Lagerseite lesen. Argument: Document, Element, jQuery-Objekt oder HTML-Text.
// Rückgabe {food:{Name:Gramm}, acc:{Name:Anzahl}, nest:{...}, furn:{...},
// ants:{Art:{q:Königinnen, w:Arbeiterinnen, n:Zeilen}}} oder null, wenn die Seite
// kein Lager ist ("Dein Lager" fehlt) oder eine Zahl nicht lesbar ist.
// Gelesen wird über die Abschnittsüberschriften (<b>Name</b> vor der Tabelle),
// nicht über Tabellenpositionen. Reihen mit gleichem Namen werden addiert.
function ebaParseStock(docOrHtml) {
  var root;
  try {
    root = (typeof docOrHtml === "string")
      ? $(new DOMParser().parseFromString(docOrHtml, "text/html"))
      : $(docOrHtml);
  } catch (err) { return null; }
  var ok = false;
  root.find("h3").each(function() { if ($(this).text().indexOf("Dein Lager") >= 0) { ok = true; } });
  if (!ok) { return null; }
  var res = { food: {}, acc: {}, nest: {}, furn: {}, ants: {} };
  var clean = function(s) { return $.trim(("" + s).replace(/[\s ]+/g, " ")); };
  var bad = false;
  // In Dokumentreihenfolge: Überschrift (<b> außerhalb von table.liste) setzt die
  // Kategorie, die nächste Tabelle gehört dazu. Wie der Parser <p> und <table>
  // verschachtelt (je nach Dokumentmodus), spielt so keine Rolle.
  var cat = null;
  root.find("b, table.liste").each(function() {
    if (this.nodeName.toUpperCase() === "B") {
      if ($(this).closest("table.liste").length) { return; }
      cat = EBA_STOCK_HEADINGS[clean($(this).text())] || null;
      return;
    }
    if (!cat || $(this).parents("table.liste").length) { return; } // verschachtelte Tabellen nicht
    var cur = cat;
    cat = null; // eine Tabelle je Überschrift
    var rows = $(this).find("tr");
    // Kopfzeile prüfen: erste Zelle "Name" - sonst ist es nicht die Lagertabelle
    var h = rows.first().children("td,th");
    if (h.length < 2 || clean(h.eq(0).text()) !== "Name") { return; }
    rows.slice(1).each(function() {
      var tds = $(this).children("td,th");
      if (tds.length < 2) { return; }
      var name = clean(tds.eq(0).text());
      if (!name) { return; }
      var a = parseDeNumber(clean(tds.eq(1).text()));
      if (a === null) { bad = true; return; }
      if (cur === "ants") {
        var w = parseDeNumber(clean(tds.eq(2).text()));
        if (w === null) { bad = true; return; }
        var e = res.ants[name] || (res.ants[name] = { q: 0, w: 0, n: 0 });
        e.q += a; e.w += w; e.n++;
      } else {
        res[cur][name] = (res[cur][name] || 0) + a;
      }
    });
  });
  return bad ? null : res;
}

// Namen für die Reihe: Tab, Zeilenumbruch und "=" ersetzen
function ebaStockName(n) { return ("" + n).replace(/[\t\r\n=]/g, "-"); }
function ebaStockNum(v) { return "" + (Math.round(v * 100) / 100); }

// Datenzeile ohne Zeitschlüssel ("Name=Wert\tName=Wert"), "" bei leerem Bestand
function ebaStockFields(cat, stock) {
  var sum = {};
  var src = stock[cat] || {};
  for (var k in src) {
    if (!Object.prototype.hasOwnProperty.call(src, k)) { continue; }
    var n = ebaStockName(k);
    if (cat === "ants") {
      var s = sum["k" + n] || (sum["k" + n] = { n: n, q: 0, w: 0 });
      s.q += src[k].q; s.w += src[k].w;
    } else {
      var t = sum["k" + n] || (sum["k" + n] = { n: n, v: 0 });
      t.v += src[k];
    }
  }
  var list = [];
  for (var j in sum) {
    if (!Object.prototype.hasOwnProperty.call(sum, j)) { continue; }
    var e = sum[j];
    if (cat === "ants") {
      if (!(e.q || e.w)) { continue; }
      list.push([e.n, e.n + "=" + ebaStockNum(e.q) + "/" + ebaStockNum(e.w)]);
    } else {
      if (!e.v) { continue; }
      list.push([e.n, e.n + "=" + ebaStockNum(e.v)]);
    }
  }
  list.sort(function(x, y) { return x[0] < y[0] ? -1 : (x[0] > y[0] ? 1 : 0); });
  return $.map(list, function(p) { return p[1]; }).join("\t");
}

// Gibt es in dieser Reihe schon eine Zeile für den Tick? Die Reihe wird von hinten
// durchsucht (nach dem Abgleich muss die letzte Zeile nicht die jüngste sein).
function ebaStockHasTick(cat, tickMin) { return ebaSeriesHasTick("stock_" + cat, tickMin); }
function ebaSeriesHasTick(name, tickMin) {
  if (ebaRowDelHas(histKey(name), "" + tickMin)) { return true; } // gelöscht: nicht erneut schreiben
  var saved = GM_getValue(histKey(name), "");
  if (!saved) { return false; }
  var ls = saved.split("\n");
  for (var i = ls.length - 1; i >= 1; i--) {
    var t = parseFloat(ls[i]);
    if (t === tickMin) { return true; }
    if (t < tickMin) { return false; }
  }
  return false;
}

// Eine Zeile je Kategorie und Tick anhängen. true, wenn etwas geschrieben wurde.
function ebaStockStore(stock, tickMin) {
  var wrote = false;
  $.each(EBA_STOCK_CATS, function(cat, unit) {
    if (ebaStockHasTick(cat, tickMin)) { return; }
    var key = histKey("stock_" + cat);
    var saved = GM_getValue(key, "") || histHead("stock_" + cat, unit);
    var f = ebaStockFields(cat, stock);
    GM_setValue(key, compactHistory(saved + "\n" + tickMin + (f ? "\t" + f : "")));
    wrote = true;
  });
  return wrote;
}

// Verschmelzen zweier Lager-Reihen: eine Zeile je Zeitschlüssel. Auswahl bei
// gleichem Zeitschlüssel: nichtleere Zeile vor leerer, dann die lexikografisch
// kleinere. Totale Ordnung auf dem Inhalt, also kommutativ, assoziativ,
// idempotent; die Ausgabe ist kanonisch (Kopfzeile, dann aufsteigend nach Zeit).
function mergeStockHistory(a, b) {
  var head = "", best = {};
  var add = function(text) {
    if (typeof text !== "string") { return; }
    var ls = text.replace(/\r/g, "").split("\n");
    for (var i = 0; i < ls.length; i++) {
      var l = ls[i];
      if (!l) { continue; }
      if (/^\d+\t(stock_[a-z]+|shopprice)(\t|$)/.test(l)) { head = head ? mergeHeadLine(head, l) : l; continue; }
      var t = parseFloat(l);
      if (isNaN(t)) { continue; }
      var tab = l.indexOf("\t");
      var rest = tab < 0 ? "" : l.substr(tab + 1);
      var line = t + (rest ? "\t" + rest : "");
      var cur = best["k" + t];
      if (!cur || (rest !== "" && cur.rest === "") ||
          ((rest !== "") === (cur.rest !== "") && syncCmpLine(line, cur.line) < 0)) {
        best["k" + t] = { t: t, line: line, rest: rest };
      }
    }
  };
  add(a); add(b);
  var all = [];
  for (var k in best) { if (Object.prototype.hasOwnProperty.call(best, k)) { all.push(best[k]); } }
  all.sort(function(x, y) { return x.t - y.t; });
  var out = head ? [head] : [];
  for (var j = 0; j < all.length; j++) { out.push(all[j].line); }
  return out.join("\n");
}

// Lesezugriff für Auswertungen. cat = "food" | "acc" | "nest" | "furn" | "ants".
// Rückgabe chronologisch aufsteigend: [{t: ms, values: {Name: Zahl}}].
// Die Zeilen sind spärlich: ein Name, der in values fehlt, hatte in diesem Tick
// den Bestand 0 (eine Zeile ohne Namen = Lager dieser Kategorie leer). Bei "ants"
// ist values = Königinnen + Arbeiterinnen; zusätzlich gibt es queens:{Art:Zahl}
// und workers:{Art:Zahl}. t = Tick-Beginn in ms seit Epoch (Serverzeit); die Zeile
// zeigt das Lager, wie es nach dem Ende dieses Ticks war.
function ebaStockSeries(cat) {
  var out = [];
  if (!EBA_STOCK_CATS.hasOwnProperty(cat)) { return out; }
  var saved = GM_getValue(histKey("stock_" + cat), "");
  if (!saved) { return out; }
  var ls = saved.split("\n");
  for (var i = 1; i < ls.length; i++) {
    var f = ls[i].split("\t");
    var t = parseFloat(f[0]);
    if (isNaN(t)) { continue; }
    var row = { t: t * 60000, values: {} };
    if (cat === "ants") { row.queens = {}; row.workers = {}; }
    for (var j = 1; j < f.length; j++) {
      var p = f[j].lastIndexOf("=");
      if (p < 1) { continue; }
      var name = f[j].substr(0, p), val = f[j].substr(p + 1);
      if (cat === "ants") {
        var qw = val.split("/"), q = parseFloat(qw[0]), w = parseFloat(qw[1]);
        if (isNaN(q) || isNaN(w)) { continue; }
        row.queens[name] = q; row.workers[name] = w; row.values[name] = q + w;
      } else {
        var v = parseFloat(val);
        if (!isNaN(v)) { row.values[name] = v; }
      }
    }
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ankaufspreise des Ameisenshops (shop.php?cat=99)
//
// Eine Reihe je Server, Schlüssel histKey("shopprice"), Kopfzeile wie bei den
// anderen eba_hist_*-Reihen (Format 2): 2<TAB>shopprice<TAB>cent<TAB><Ticklänge min>
// Datenzeile, wie bei den Lager-Reihen (gleiche Merge-Funktion, Art "stock"):
//   <Tick in Minuten seit Epoch>TAB Art=Cent TAB Art=Cent ...   (Art alphabetisch)
// Eine Zeile je Tick mit ALLEN Arten: die Preise ändern sich nur zum Tick, und
// eine vollständige Zeile je Tick lässt sich beim Verschmelzen eindeutig
// auswählen; "nur bei Änderung" ließe offen, ob ein fehlender Tick unverändert
// oder nicht gemessen war. Erfasst wird bei dem vorhandenen stündlichen Abruf der
// Menüanzeige und bei jedem Besuch der Seite, nie durch einen eigenen Abruf.
// Wird in den ersten Sekunden nach dem Tick gelesen (Preise evtl. noch alt), zählt
// der Wert für den vorigen Tick.
// ---------------------------------------------------------------------------

// Preise aus der Kurstabelle lesen. Argument: Document, Element, jQuery-Objekt oder
// HTML-Text. Rückgabe {order: [Art, ...], prices: {Art: Cent}} oder null.
function ebaParseShopPrices(docOrHtml) {
  var root;
  try {
    root = (typeof docOrHtml === "string")
      ? $(new DOMParser().parseFromString(docOrHtml, "text/html"))
      : $(docOrHtml);
  } catch (err) { return null; }
  var res = null;
  root.filter("table.liste").add(root.find("table.liste")).each(function() {
    if (res || $(this).parents("table.liste").length) { return; }
    var order = [], prices = {}, bad = false;
    $(this).find("tr").each(function() {
      var tds = $(this).children("td");
      if (tds.length < 2) { return; }
      var name = $.trim(tds.eq(0).text().replace(/[\s ]+/g, " "));
      var m = /^([\d.]+,\d{1,2})\s*€$/.exec($.trim(tds.eq(1).text().replace(/[\s ]+/g, " ")));
      var v = m ? parseDeNumber(m[1]) : null;
      if (!name || v === null) { bad = true; return; }
      name = ebaStockName(name);
      if (!prices.hasOwnProperty(name)) { order.push(name); }
      prices[name] = Math.round(v * 100);
    });
    if (order.length && !bad) { res = { order: order, prices: prices }; }
  });
  return res;
}

// Preise (HTML-Text oder Document/Element) für den aktuellen Tick speichern, höchstens
// eine Zeile je Tick. true, wenn geschrieben wurde.
function ebaShopPriceRecord(docOrHtml) {
  if (!GM_getValue("eba_enable_shop_price_history", false)) { return false; }
  var parsed = ebaParseShopPrices(docOrHtml);
  if (!parsed) { return false; }
  var tk = getTickInfo();
  var tickMin = (tk.done ? tk.nowTick : tk.nowTick - getTickMinutes() * 60000) / 60000;
  if (ebaSeriesHasTick("shopprice", tickMin)) { return false; }
  var names = parsed.order.slice().sort();
  var f = $.map(names, function(n) { return n + "=" + parsed.prices[n]; }).join("\t");
  var key = histKey("shopprice");
  var saved = GM_getValue(key, "") || histHead("shopprice", "cent");
  GM_setValue(key, compactHistory(saved + "\n" + tickMin + "\t" + f));
  return true;
}

// Lesen: {Art: [[tMs, Cent], ...]} chronologisch aufsteigend
function ebaShopPriceSeries() {
  var out = {}, saved = GM_getValue(histKey("shopprice"), "");
  if (typeof saved !== "string" || !saved) { return out; }
  var ls = saved.split("\n"), rows = [];
  for (var i = 1; i < ls.length; i++) {
    var f = ls[i].split("\t"), t = parseFloat(f[0]);
    if (isNaN(t)) { continue; }
    rows.push([t * 60000, f]);
  }
  rows.sort(function(a, b) { return a[0] - b[0]; });
  $.each(rows, function(i, r) {
    for (var j = 1; j < r[1].length; j++) {
      var p = r[1][j].lastIndexOf("=");
      if (p < 1) { continue; }
      var v = parseFloat(r[1][j].substr(p + 1));
      if (isNaN(v)) { continue; }
      var n = r[1][j].substr(0, p);
      (out[n] || (out[n] = [])).push([r[0], v]);
    }
  });
  return out;
}

// Kennzahlen einer Reihe [[t, Cent]]: {min, max, span (Cent), n}, null ohne Werte
function ebaShopPriceStats(points) {
  if (!points || !points.length) { return null; }
  var mn = Infinity, mx = -Infinity;
  $.each(points, function(i, p) { if (p[1] < mn) { mn = p[1]; } if (p[1] > mx) { mx = p[1]; } });
  return { min: mn, max: mx, span: mx - mn, n: points.length };
}
function ebaShopEuro(cent) { return ebaFmtNum(cent / 100, 2) + " €"; }

// Kurstabelle: Kopfzeile "Art | Preis | gem. min/max" und je Zeile eine Zusatzzelle mit
// dem gemessenen Minimum/Maximum der gesamten Reihe (unabhängig vom Zeitraum der
// Diagramme). Eigene Klassen (tr.eba_sphead, td.eba_spmm), werden bei jedem Aufruf
// ersetzt (idempotent); ebaParseShopPrices liest nur td-Zellen und die ersten zwei.
// Ist die Option aus, werden die Zusätze nur entfernt.
function ebaShopPriceMinMaxCells(table, series) {
  table.find("td.eba_spmm, tr.eba_sphead").remove();
  if (!ebaOptionOn("eba_enable_shop_price_minmax")) { return; }
  if (!$("#eba_spmm_style").length) {
    $("head").append("<style id='eba_spmm_style'>td.eba_spmm{font-size:0.85em;opacity:0.75;"
      + "padding-left:12px;white-space:nowrap;text-align:left}"
      + "tr.eba_sphead th{font-size:0.85em;font-weight:normal;opacity:0.75;text-align:left;white-space:nowrap}"
      + "tr.eba_sphead th.eba_sph_p{text-align:right}tr.eba_sphead th.eba_sph_m{padding-left:12px}"
      + "@media (max-width:959px){td.eba_spmm{white-space:normal;padding-left:6px}"
      + "tr.eba_sphead th.eba_sph_m{white-space:normal;padding-left:6px}}</style>");
  }
  var first = null;
  table.find("tr").each(function() {
    var tds = $(this).children("td");
    if (tds.length < 2) { return; }
    if (!first) { first = $(this); }
    var name = ebaStockName($.trim(tds.eq(0).text().replace(/[\s\u00a0]+/g, " ")));
    var pts = series[name] || [], st = ebaShopPriceStats(pts);
    var td = $("<td class='eba_spmm'></td>");
    if (!st) {
      td.text("unbekannt");
    } else {
      td.text(ebaShopEuro(st.min) + "/" + ebaShopEuro(st.max));
      td.append(" ", ebaTip("i", st.n + " Messung" + (st.n === 1 ? "" : "en") + ", erste Messung am " + ebaFmtDate(pts[0][0])));
    }
    tds.eq(1).after(td);
  });
  if (first) {
    first.before("<tr class='eba_sphead'><th>Art</th><th class='eba_sph_p'>Preis</th><th class='eba_sph_m'>gem. min/max</th></tr>");
  }
}

// Option "gemessenes Min./Max. in der Kurstabelle": wirkt auch ohne die Verlaufs-Option
// (zeigt dann nur vorhandene Werte). Ist die Verlaufs-Option an, zeichnet deren
// Darstellung dasselbe ebenfalls; mehrfacher Aufruf ist unschädlich.
function ebaShopPriceMinMax() {
  if (!/shop\.php$/.test(location.pathname) || !/(^|[?&])cat=99(&|$)/.test(location.search)) { return; }
  var table = $("table.liste").filter(function() { return !!ebaParseShopPrices(this); }).first();
  if (!table.length) { return; }
  try { ebaShopPriceMinMaxCells(table, ebaShopPriceSeries()); } catch (err) { /* optional */ }
}

var EBA_SHOPPRICE_RANGE = "all";
function ebaShopPriceRender(table) {
  var ranges = [["24h", "24 Stunden", 86400000], ["7d", "7 Tage", 7 * 86400000],
                ["30d", "30 Tage", 30 * 86400000], ["all", "Alles", 0]];
  var span = 0, btns = "";
  $.each(ranges, function(i, r) {
    if (r[0] === EBA_SHOPPRICE_RANGE) { span = r[2]; }
    btns += "<button type='button' class='eba_spr' data-range='" + r[0] + "'"
      + (r[0] === EBA_SHOPPRICE_RANGE ? " disabled" : "") + ">" + r[1] + "</button> ";
  });
  var box = $("#eba_shopprice_box");
  if (!box.length) { box = $("<div id='eba_shopprice_box' style='margin:12px 0;text-align:left'></div>"); table.after(box); }
  box.empty().off("click");
  box.append("<style>.eba_spg{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:8px}"
    + ".eba_spg>div{min-width:0}.eba_spg svg{height:auto}"
    + "@media (max-width:959px){.eba_spg{grid-template-columns:1fr}}</style>");
  box.append("<b>Preisverlauf (eigene Messungen)</b><div style='margin:4px 0'>Zeitraum: " + btns + "</div>");
  box.on("click", ".eba_spr", function() { EBA_SHOPPRICE_RANGE = $(this).attr("data-range"); ebaShopPriceRender(table); });
  var parsed = ebaParseShopPrices(table);
  var series = ebaShopPriceSeries();
  try { ebaShopPriceMinMaxCells(table, series); } catch (err) { /* Zusatzzelle ist optional */ }
  var names = parsed ? parsed.order.slice() : [];
  var since = span ? getServerNow() - span : 0;
  var grid = $("<div class='eba_spg'></div>");
  box.append(grid);
  $.each(names, function(i, n) {
    var pts = ebaSeriesSince(series[n] || [], since);
    var cell = $("<div class='eba_spc'></div>");
    cell.append($("<b></b>").text(n));
    var holder = $("<div></div>");
    cell.append(holder);
    grid.append(cell);
    var st = ebaShopPriceStats(pts);
    if (!st) {
      holder.text("Im gewählten Zeitraum noch keine Messwerte.");
      return;
    }
    var eur = $.map(pts, function(p) { return [[p[0], p[1] / 100]]; });
    var info = ebaDrawLineChart(holder, eur, { width: 336, height: 170, tooltip: true, unit: "€",
      fmt: function(v) { return ebaFmtNum(v, 2); } });
    if (!info) {
      // ein einzelner Messwert: Punkt statt Linie
      holder.append('<svg xmlns="http://www.w3.org/2000/svg" width="336" height="60" viewBox="0 0 336 60" '
        + 'style="display:block;background:#0f2a17;border-radius:3px;max-width:100%"><circle cx="168" cy="30" r="4" fill="#3CAC56"/></svg>');
      holder.append($("<div class='eba_spone' style='font-size:0.9em;color:#a8d5b3'></div>")
        .text("noch zu wenige Messwerte (" + ebaFmtDate(pts[0][0]) + ")"));
    }
    cell.append($("<div class='eba_spstat' style='font-size:0.9em'></div>").text(
      "min. " + ebaShopEuro(st.min) + " · max. " + ebaShopEuro(st.max) + " · Spanne: " + ebaShopEuro(st.span)));
  });
}

// Option: auf shop.php?cat=99 erfassen und unter der Kurstabelle anzeigen. Die
// Erfassung beim stündlichen Abruf der Menüanzeige hängt in alwaysShowShopPrices().
function ebaShopPriceHistory() {
  if (!/shop\.php$/.test(location.pathname) || !/(^|[?&])cat=99(&|$)/.test(location.search)) { return; }
  var table = $("table.liste").filter(function() { return !!ebaParseShopPrices(this); }).first();
  if (!table.length) { return; }
  try { ebaShopPriceRecord(table); } catch (err) { /* Anzeige trotzdem versuchen */ }
  ebaShopPriceRender(table);
}

// Zwischenspeicher für die Seitenleiste: "<Marke in Tick-Minuten>\n<JSON>".
// Die Marke ist der Tick, dessen Ende der Stand abbildet (bei laufendem Tick der
// vorige), so dass nach Tickende neu geholt wird.
function ebaStockCacheKey() { return "eba_inventory_" + srvKey(); }
function ebaStockCacheRead() {
  var raw = GM_getValue(ebaStockCacheKey(), "");
  if (typeof raw !== "string") { return null; }
  var p = raw.indexOf("\n");
  if (p < 1) { return null; }
  try {
    var t = parseFloat(raw.substr(0, p)), s = JSON.parse(raw.substr(p + 1));
    if (isNaN(t) || !s || typeof s !== "object" || !s.food || !s.acc || !s.nest || !s.furn || !s.ants) { return null; }
    return { t: t, stock: s };
  } catch (err) { return null; }
}

function ebaStockHistoryOn() { return !!GM_getValue("eba_enable_stock_history", false); }
function ebaStockInventoryOn() { return !!GM_getValue("eba_enable_show_inventory", false); }

// Pro Tick und Server höchstens EIN Scan des Lagers (Lagerseite, Hintergrundabruf,
// mehrere Tabs, Seitenleiste: egal, der erste Stand gewinnt). Gescannt wird nur
// nach Tickende. Ein Scan zählt, sobald er beansprucht ist (ebaStockClaimScan);
// Fehlversuche des Hintergrundabrufs zählen nicht, werden aber begrenzt.
var EBA_STOCK_MAX_TRIES = 3;         // Abrufversuche je Tick (ein Fehlversuch ist kein Scan)
function ebaStockScanKey() { return "eba_inventory_" + srvKey() + "scan"; }
function ebaStockScanned(tickMin) { return parseFloat(GM_getValue(ebaStockScanKey(), 0)) === tickMin; }

// Neuen Lagerstand verarbeiten: Reihen (nur bei aktivierter Option) und
// Zwischenspeicher der Seitenleiste. Läuft nur nach Tickende und nur einmal je Tick.
function ebaStockApply(stock) {
  var tk = getTickInfo();
  var tickMin = tk.nowTick / 60000;
  if (ebaStockHistoryOn() && tk.done) { ebaStockStore(stock, tickMin); }
  if (ebaStockInventoryOn()) {
    var mark = tk.done ? tickMin : tickMin - getTickMinutes();
    GM_setValue(ebaStockCacheKey(), mark + "\n" + JSON.stringify(stock));
  }
  $.each(ebaStockListeners, function(i, fn) { try { fn(stock); } catch (err) { /* Anzeige darf nichts blockieren */ } });
}

// Hintergrundabruf der Lagerseite. Der Versuchszähler (GM-Wert, alle Tabs) hat die
// Form "<Tick-Minuten>|<Versuche>|<Serverzeit ms>|<Kennung>" und wird VOR dem Request
// geschrieben; wer die Kennung beim Zurücklesen nicht mehr findet, hat das Rennen
// gegen einen anderen Tab verloren. Wartezeit nach einem Versuch: 10 Minuten.
function ebaStockFetch(tickMin) {
  var lockKey = "eba_inventory_" + srvKey() + "lock";
  var now = getServerNow(), count = 0; // Serverzeit: der Zähler wird zwischen Tabs/Geräten verglichen
  var p = ("" + GM_getValue(lockKey, "")).split("|");
  if (p.length >= 4 && parseFloat(p[0]) === tickMin) {
    var last = parseFloat(p[2]);
    count = parseInt(p[1], 10) || 0;
    if (count >= EBA_STOCK_MAX_TRIES) { return; }
    if (!isNaN(last) && Math.abs(now - last) < EBA_STOCK_RETRY_MS) { return; }
  }
  var token = now + "." + Math.random();
  var mine = tickMin + "|" + (count + 1) + "|" + now + "|" + token;
  GM_setValue(lockKey, mine);
  if (GM_getValue(lockKey, "") !== mine) { return; }
  var fail = function() { ebaTaskEnd("stock", false); }; // Zähler bleibt: Wiederholung frühestens nach 10 Minuten
  ebaTaskPlan("stock", "Lager"); ebaTaskStart("stock");
  try {
    ebaBgXhr({
      method: "GET",
      url: location.origin + "/ameisenzimmer.php?cat=2",
      overrideMimeType: "text/html; charset=windows-1252",
      timeout: 20000,
      onload: function(response) {
        try {
          if (response.status && response.status !== 200) { fail(); return; }
          var stock = ebaParseStock(response.responseText);
          if (!stock) { fail(); return; }
          // Hat inzwischen ein anderer Weg (Lagerseite in einem Tab) den Tick
          // gescannt, gewinnt dessen Stand.
          if (ebaStockScanned(tickMin) || getTickInfo().nowTick / 60000 !== tickMin) { return; }
          GM_setValue(ebaStockScanKey(), tickMin);
          ebaStockApply(stock);
        } catch (err) { fail(); } finally { ebaTaskEnd("stock", true); }
      },
      onerror: fail,
      ontimeout: fail
    });
  } catch (err) { fail(); }
}

// Einstieg, einmal je Seitenaufruf (Option "Lagerbestand je Tick festhalten"
// und Seitenleiste rufen beide hierher). Nach Tickende und nur wenn dieser Tick
// noch nicht gescannt ist: auf der Lagerseite direkt der Seiteninhalt (kein
// Request), sonst ein Hintergrundabruf. Bei laufendem Tick gibt es keinen Scan
// (auch nicht beim allerersten Mal ohne Zwischenspeicher): die Lagerseite füllt
// dann nur die Anzeige.
function ebaStockRun() {
  if (ebaStockStarted || !(ebaStockHistoryOn() || ebaStockInventoryOn())) { return; }
  ebaStockStarted = true;
  if (!$("div#status").length) { return; }
  var tk = getTickInfo();
  var tickMin = tk.nowTick / 60000;
  if (!tk.done) {
    if (ebaStockEarly) { $.each(ebaStockListeners, function(i, fn) { try { fn(ebaStockEarly); } catch (err) { } }); }
    return;
  }
  if (ebaStockScanned(tickMin)) { return; }
  if (ebaStockEarly) {
    GM_setValue(ebaStockScanKey(), tickMin);
    ebaStockApply(ebaStockEarly);
    return;
  }
  ebaStockFetch(tickMin);
}
function ebaStockHistory() { ebaStockRun(); }
// Muss vor allen Features laufen: "Ameisen im Lager zusammenfassen" und die
// Sortierung bauen die Tabellen um.
function ebaStockSnapshotEarly() {
  if (!(ebaStockHistoryOn() || ebaStockInventoryOn())) { return; }
  if (!$("h3:contains('Dein Lager')").length) { return; }
  ebaStockEarly = ebaParseStock(document);
}

// ---------------------------------------------------------------------------
// Futter- und Ameisensuchen: Das Spiel zeigt nur die letzten Treffer (10).
// Bei jedem Seitenaufruf wird die angezeigte Tabelle mit der Historie
// verschmolzen, indem die längste Überlappung gesucht wird.
// ---------------------------------------------------------------------------

// Art der Suchseite anhand der Überschrift, sonst anhand einer Tabelle, die
// die Suche in der Kopfzeile nennt. Die Forschung nennt die Königinnensuche
// ebenfalls, hat aber eine andere Überschrift und keine passende Tabelle.
function searchPageKind() {
  var k = searchPageKindBase();
  if (k || !isDraussenCat3()) { return k; }
  // draussen.php?cat=3: Überschrift/Kopfzeile ungetestet, daher großzügiger
  // über alle Überschriften und Tabellenköpfe suchen.
  var t = $("h1,h2,h3,h4,b,strong,th").text();
  if (/Futtersuche/i.test(t)) { return "foodsearch"; }
  if (/(Königinnensuche|Ameisensuche)/i.test(t)) { return "antsearch"; }
  return null;
}
// Seite draussen.php?cat=3 bzw. draussen.php ohne cat (Spiel zeigt dann cat=3).
function isDraussenCat3() {
  if (location.pathname !== "/draussen.php") { return false; }
  // Ohne cat-Parameter zeigt das Spiel automatisch cat=3 (Ergebnisse).
  if (!/[?&]cat=/.test(location.search)) { return true; }
  // Nach Aktionsende leitet das Spiel auf ?cat=&id= weiter (cat leer): wie cat=3.
  return /[?&]cat=(3)?(&|#|$)/.test(location.search);
}
function searchPageKindBase() {
  var h = $("h3").text();
  if (/Futtersuche/i.test(h)) { return "foodsearch"; }
  if (/(Königinnensuche|Ameisensuche)/i.test(h)) { return "antsearch"; }
  // Forschung, Arbeitsamt und Aktionen listen die Suchen als Angebot auf,
  // enthalten aber keine Ergebnisse. Dort nie erfassen.
  if (/(Forschung|Arbeitsamt|Aktionen)/i.test(h)) { return null; }
  var found = null;
  $("table.liste").each(function() {
    var head = $(this).find("tr").first().text();
    if (/Futtersuche/i.test(head)) { found = "foodsearch"; return false; }
    if (/(Königinnensuche|Ameisensuche)/i.test(head)) { found = "antsearch"; return false; }
  });
  return found;
}

// Ergebnistabelle der Suche: die Liste mit den meisten Datenzeilen
function findSearchTable() {
  var best = null, bestRows = 0;
  $("table.liste").each(function() {
    if ($(this).closest(".eba_search_hist").length) { return; } // eigene Anzeige
    var rows = $(this).find("tr").length;
    if (rows > bestRows) { bestRows = rows; best = $(this); }
  });
  return (bestRows >= 2) ? best : null;
}

// draussen.php?cat=3 zeigt ZWEI Ergebnistabellen (Ameisensuche, Futtertiersuche),
// jeweils mit einer h3-Überschrift davor. Zuordnung über die letzte h3 vor der
// Tabelle. Rückgabe: [{kind, tbl}]
function draussenSearchTables() {
  var out = [];
  $("table.liste").each(function() {
    var tbl = $(this), el = this;
    if (tbl.closest(".eba_search_hist").length) { return; } // eigene Anzeige
    if (tbl.find("tr").length < 2) { return; }
    var h = $("h3").filter(function() { return !!(el.compareDocumentPosition(this) & 2); }).last().text();
    var kind = null;
    if (/Futter(tier)?suche/i.test(h)) { kind = "foodsearch"; }
    else if (/(Königinnen|Ameisen)suche/i.test(h)) { kind = "antsearch"; }
    if (kind) { out.push({kind: kind, tbl: tbl}); }
  });
  return out;
}
// Gehört eine gespeicherte Zeile zu dieser Reihe? Ameisensuchen nennen immer
// "Königin(nen) gefunden", Futtersuchen nie. Schützt vor falsch einsortierten
// Altzeilen (z.B. von einem Gerät mit älterem Skript über den Abgleich).
function searchRowBelongs(kind, text) {
  var q = /Königin/i.test(text);
  return kind === "antsearch" ? q : !q;
}

// Zellen einer Zeile als Tab-getrennte Zeichenkette (Tabs/Umbrüche entschärft)
function rowCells(tr) {
  return $.map(tr.children("td,th").get(), function(td) {
    return $.trim($(td).text()).replace(/[\t\r\n]+/g, " ");
  }).join("\t");
}

// Zeitwert aus einer Zeile ziehen (Datum+Uhrzeit oder nur Uhrzeit), sonst null
function rowTimeValue(row) {
  var m = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(row);
  if (m) {
    var y = m[3].length == 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
    // Datumsangaben der Seite sind Berliner Wanduhr
    return ebaBerlinToEpoch(y, parseInt(m[2], 10), parseInt(m[1], 10),
                    parseInt(m[4] || "0", 10), parseInt(m[5] || "0", 10), parseInt(m[6] || "0", 10));
  }
  var t = /(\d{1,2}):(\d{2}):(\d{2})/.exec(row);
  if (t) { return (parseInt(t[1], 10) * 3600 + parseInt(t[2], 10) * 60 + parseInt(t[3], 10)) * 1000; }
  return null;
}
// Läuft die Tabelle zeitlich aufwärts? Ohne erkennbare Zeitspalte wird die
// Anzeigereihenfolge übernommen.
function rowsAscending(rows) {
  var first = null, last = null;
  for (var i = 0; i < rows.length; i++) {
    var v = rowTimeValue(rows[i]);
    if (v == null) { continue; }
    if (first == null) { first = v; }
    last = v;
  }
  if (first == null || first === last) { return true; }
  return first <= last;
}

// Längste Überlappung zwischen dem Ende der Historie und dem Anfang der neu
// gelesenen Zeilen bestimmen und nur den Rest zurückgeben. Positionsbezogen,
// damit auch mehrere gleich aussehende Treffer hintereinander erhalten bleiben.
function mergeRollingRows(oldRows, newRows) {
  var max = Math.min(oldRows.length, newRows.length);
  for (var k = max; k > 0; k--) {
    var ok = true;
    for (var i = 0; i < k; i++) {
      if (oldRows[oldRows.length - k + i] !== newRows[i]) { ok = false; break; }
    }
    if (ok) { return newRows.slice(k); }
  }
  return newRows; // keine Überlappung: alles ist neu
}

function updateSearchStatistic() {
  if (isDraussenCat3()) {
    $.each(draussenSearchTables(), function(i, t) { captureSearchRows(t.kind, t.tbl, true); });
    return;
  }
  var kind = searchPageKind();
  if (!kind) { return; }
  var tbl = findSearchTable();
  if (!tbl) { return; }
  captureSearchRows(kind, tbl, false);
}

// bySet: neue Zeilen = alle, die inhaltlich noch nicht gespeichert sind (robust
// gegen eine nach Abgleich/Migration andere Reihenfolge der Historie). Sonst
// die Überlappungssuche von mergeRollingRows().
function captureSearchRows(kind, tbl, bySet) {
  var trs = tbl.find("tr");
  if (trs.length < 2) { return; }

  var header = rowCells(trs.eq(0));
  var rows = $.grep($.map(trs.slice(1).get(), function(tr) { return rowCells($(tr)); }), function(r) {
    return /[^\t\s]/.test(r);
  });
  if (!rows.length) { return; }
  if (!rowsAscending(rows)) { rows.reverse(); }

  var key = histKey(kind);
  var saved = GM_getValue(key, "");
  var lines = saved ? saved.split("\n") : [histHead(kind, "ms") + "\t" + header];
  // Nur Datenzeilen mit numerischem Zeitschlüssel vergleichen; "H"-Zeilen sind
  // Marker für eine geänderte Spaltenbelegung.
  var oldContent = [];
  for (var i = 1; i < lines.length; i++) {
    if (!/^\d/.test(lines[i])) { continue; }
    oldContent.push(lines[i].substr(lines[i].indexOf("\t") + 1));
  }
  var fresh;
  var gone = ebaRowDelSet(); // vom Nutzer gelöschte Ergebniszeilen nicht erneut erfassen
  if (bySet) {
    var known = {};
    for (var o = 0; o < oldContent.length; o++) { known["C " + oldContent[o]] = true; }
    fresh = $.grep(rows, function(r) {
      if (known["C " + r]) { return false; }
      known["C " + r] = true; // auch innerhalb der Seite nicht doppelt
      return true;
    });
  } else {
    fresh = mergeRollingRows(oldContent, rows);
  }

  fresh = $.grep(fresh, function(r) { return gone[key + "\t" + r] !== true; });

  // Spaltenbelegung geändert? Kopfzeile aktualisieren und den Wechsel als
  // Marker festhalten, damit ältere Zeilen weiterhin deutbar bleiben.
  var headFields = lines[0].split("\t");
  var oldHeader = headFields.slice(4).join("\t");
  if (oldHeader !== header) {
    lines[0] = histHead(kind, "ms") + "\t" + header;
    if (saved && oldContent.length) { lines.push("H\t" + header); }
  } else if (!fresh.length) {
    return;
  }

  var now = getServerNow(); // Erfassungszeitpunkt, für alle neuen Zeilen derselbe
  for (var j = 0; j < fresh.length; j++) { lines.push(now + "\t" + fresh[j]); }
  GM_setValue(key, compactHistory(lines.join("\n")));
}

// ---------------------------------------------------------------------------
// draussen.php?cat=3: alle gespeicherten Ergebnisse anzeigen
// ---------------------------------------------------------------------------

// Zahl in deutscher Schreibweise lesen, sonst null
function parseDeNumber(v) {
  v = $.trim(v);
  if (!/^[-+]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(v)) { return null; }
  return parseFloat(v.replace(/\./g, "").replace(",", "."));
}

// Kurze Summen aus dem Ergebnistext, nur wo robust lesbar.
// Ameisensuche: "... 3 Königinnen gefunden: ..." / "... 1 Königin gefunden".
// Futtertiersuche: "... 25 Blätter gefunden: 25 Brombeerblätter" bzw. mehrere
// Sorten, durch Komma getrennt. Zeilen, die nicht passen, zählen nur als Suche.
function searchSummaryHTML(kind, rows) {
  var out = $("<div>");
  var parts = [rows.length + " Suchen gespeichert"];
  var text = function(r) { return r.cells.slice(1).join(" "); };
  if (kind === "antsearch") {
    var qs = 0, ok = 0;
    $.each(rows, function(i, r) {
      var m = /(\d+)\s+Königin(?:nen)?\s+gefunden/i.exec(text(r));
      if (m) { qs += parseInt(m[1], 10); ok++; }
    });
    if (ok === rows.length) { parts.push(qs + " Königinnen gefunden"); }
  } else {
    var sums = {}, names = [];
    $.each(rows, function(i, r) {
      var m = /gefunden:\s*(.+)$/i.exec(text(r));
      if (!m) { return; }
      var items = $.map(m[1].split(","), function(x) { return $.trim(x); });
      var parsed = [];
      for (var k = 0; k < items.length; k++) {
        var im = /^(\d+)\s+(\S.*)$/.exec(items[k]);
        if (!im) { return; } // Zeile nicht robust lesbar: auslassen
        parsed.push([im[2], parseInt(im[1], 10)]);
      }
      $.each(parsed, function(j, p) {
        if (!Object.prototype.hasOwnProperty.call(sums, p[0])) { sums[p[0]] = 0; names.push(p[0]); }
        sums[p[0]] += p[1];
      });
    });
    names.sort(function(a, b) { return sums[b] - sums[a] || (a < b ? -1 : 1); });
    if (names.length) {
      parts.push($.map(names, function(n) { return n + ": " + sums[n]; }).join(", "));
    }
  }
  out.text(parts.join(" · "));
  return out;
}

// Ältere gespeicherte Ergebnisse einer Reihe: alle, die nicht (mehr) in der
// sichtbaren Spieltabelle stehen, neueste oben (nach Spieldatum).
function olderSearchRows(kind, tbl) {
  var visible = {};
  tbl.find("tr").slice(1).each(function() { visible[rowCells($(this))] = true; });
  var all = $.grep(ebaSearchSeries(kind).rows, function(r) {
    return searchRowBelongs(kind, r.cells.join(" "));
  });
  var seen = {};
  all = $.grep(all, function(r) {
    var c = "C " + r.cells.join("\t");
    if (seen[c]) { return false; }
    seen[c] = true;
    return true;
  });
  var older = $.grep(all, function(r) { return !visible[r.cells.join("\t")]; });
  var tv = function(r) { var v = rowTimeValue(r.cells[0] || ""); return v == null ? r.t : v; };
  older.sort(function(a, b) { return tv(b) - tv(a); });
  return {older: older, all: all};
}

// Zustand/Konstanten lazy anlegen: die Optionen laufen oben im Skript, bevor
// Zuweisungen weiter unten ausgeführt wurden.
function renderSearchHistory() {
  if (!isDraussenCat3()) { return; }
  var tables = draussenSearchTables();
  if (!tables.length) {
    if (!$(".eba_search_hist").length) {
      var hint = $("<div class='eba_search_hist' style='font-size:0.8em;color:#888;margin:6px 0'>").text("openEBA: Ergebnistabelle nicht erkannt");
      var main = $("td[width='700px']").first();
      (main.length ? main : $("body")).append(hint);
    }
    return;
  }
  $(".eba_search_hist").not("[data-kind]").remove(); // Hinweis, falls vorhanden
  $.each(tables, function(i, t) { renderSearchHistoryFor(t.kind, t.tbl); });
}

function renderSearchHistoryFor(kind, tbl) {
  var SEARCH_VIEW_PAGE_SIZE = 50;
  var states = window.ebaSearchViewState || (window.ebaSearchViewState = {});
  var st = states[kind] || (states[kind] = {open: false, page: 0});
  captureSearchRows(kind, tbl, true); // idempotent: ohne neue Zeilen wird nichts geschrieben
  var res = olderSearchRows(kind, tbl);
  var rows = res.older;
  var cont = tbl.nextAll(".eba_search_hist[data-kind='" + kind + "']").first();
  var sig = kind + "|" + rows.length + "|" + (rows.length ? rows[0].cells.join("\t") : "") + "|" + res.all.length + "|" + st.open + "|" + st.page;
  if (cont.length && cont.data("sig") === sig && cont.prev().is(tbl)) { return; }
  $(".eba_search_hist[data-kind='" + kind + "']").remove();
  if (!rows.length) { return; }
  var pages = Math.ceil(rows.length / SEARCH_VIEW_PAGE_SIZE);
  if (st.page >= pages) { st.page = pages - 1; }
  cont = $("<div class='eba_search_hist' style='margin:8px 0'>").attr("data-kind", kind).data("sig", sig);
  var rerender = function() { cont.remove(); renderSearchHistory(); };
  var label = rows.length === 1 ? "Weiteres älteres Ergebnis anzeigen" : "Weitere " + rows.length + " ältere Ergebnisse anzeigen";
  var toggle = $("<a href='#'>").text(st.open ? "Ältere Ergebnisse ausblenden" : label)
    .click(function(e) { e.preventDefault(); st.open = !st.open; rerender(); });
  cont.append($("<div>").append(toggle));
  if (st.open) {
    cont.append(searchSummaryHTML(kind, res.all).css("margin", "6px 0"));
    var t = $("<table class='liste'>");
    var head = tbl.find("tr").first().children("td,th").map(function() { return $.trim($(this).text()); }).get();
    var htr = $("<tr class='liste'>");
    $.each(head, function(j, h) { htr.append($("<td class='liste'>").text(h)); });
    if (ebaTickEdit()) { htr.append("<td class='liste'></td>"); }
    t.append(htr);
    var start = st.page * SEARCH_VIEW_PAGE_SIZE, n = 0;
    $.each(rows.slice(start, start + SEARCH_VIEW_PAGE_SIZE), function(i, r) {
      var row = $("<tr>").addClass(n++ % 2 ? "color2" : "color1");
      $.each(r.cells, function(j, v) {
        row.append($("<td class='liste'>").text(v).css(j === 0 ? {textAlign: "left"} : {}));
      });
      var delLink = $("<a href='#' class='eba_rowdel' title='Zeile l\u00F6schen' style='text-decoration:none'>\uD83D\uDDD1</a>");
      delLink.on("click", function(e) {
        e.preventDefault();
        if (!window.confirm("Gespeicherte Zeile l\u00F6schen?\n\n" + r.cells.join(" | ") + "\n\n"
          + "Betrifft nur die gespeicherte Historie (nicht die Spieltabelle). Das l\u00E4sst sich nicht r\u00FCckg\u00E4ngig machen; "
          + "mit WebDAV-Abgleich wird die L\u00F6schung auf die anderen Ger\u00E4te \u00FCbertragen.")) { return; }
        ebaRowDelRemove([[histKey(kind), r.cells.join("\t")]]);
        rerender();
      });
      if (ebaTickEdit()) { row.append($("<td class='liste'>").append(delLink)); }
      t.append(row);
    });
    cont.append($("<center>").append(t));
    if (pages > 1) {
      var nav = $("<div style='margin-top:4px;text-align:center'>");
      var go = function(p) { return function(e) { e.preventDefault(); st.page = p; rerender(); }; };
      if (st.page > 0) { nav.append($("<a href='#'>").text("« neuere").click(go(st.page - 1))).append(" "); }
      nav.append(document.createTextNode("Seite " + (st.page + 1) + " von " + pages));
      if (st.page < pages - 1) { nav.append(" ").append($("<a href='#'>").text("ältere »").click(go(st.page + 1))); }
      cont.append(nav);
    }
  }
  tbl.after(cont);
}

function showSearchHistory() {
  if (!isDraussenCat3()) { return; }
  renderSearchHistory();
  // Das Spiel kann die Seite per AJAX neu aufbauen; renderSearchHistory() ist
  // idempotent (Signatur), daher löst die eigene Einfügung keine Endlosschleife aus.
  var timer = null;
  new MutationObserver(function() {
    if (timer) { return; }
    timer = setTimeout(function() { timer = null; renderSearchHistory(); }, 100);
  }).observe(document.body, {childList: true, subtree: true});
}

// ---------------------------------------------------------------------------
// Kolonien im Ameisenzimmer markieren
//
// Rechts neben dem Artnamen (Übersicht ameisenzimmer.php und Einzelansicht
// ameisenzimmer.php?cat=9&id=...) ein kleines Symbol, das per Klick reihum
// wechselt: 0 leer, 1 Stern (gelb), 2 Ausrufezeichen (rot), 3 Haken (grau).
// Speicherung je Server unter eba_formimark_<srv> als JSON {ID: 1..3}
// (Zustand 0 = kein Eintrag). Keine Abrufe an den Spielserver. WebDAV nur mit der
// Option "Markierungen mit abgleichen" (ebaMarkReconcile/ebaMarkApply).
// Das Symbol ist ein leeres Element, das Zeichen kommt per CSS (::before):
// So bleibt der Text der Art-Zelle/Überschrift unverändert, den andere
// Funktionen (Statistik, Auswachs-%, Max-Punkte) auslesen.
// ---------------------------------------------------------------------------
function ebaFormiMarkKey() { return "eba_formimark_" + srvKey(); }
function ebaFormiMarkLoad() {
  try {
    var o = JSON.parse(GM_getValue(ebaFormiMarkKey(), "{}"));
    return (o && typeof o === "object" && !$.isArray(o)) ? o : {};
  } catch (e) { return {}; }
}
function ebaFormiMarkSet(id, state) {
  var m = ebaFormiMarkLoad();
  state = parseInt(state, 10) || 0;
  if (state >= 1 && state <= 3) { m[id] = state; } else if (!(id in m)) { return; } else { delete m[id]; }
  if ($.isEmptyObject(m)) { GM_deleteValue(ebaFormiMarkKey()); } else { GM_setValue(ebaFormiMarkKey(), JSON.stringify(m)); }
}
var EBA_FORMIMARK_TITLES = ["nicht markiert", "Stern", "Ausrufezeichen", "Haken"];
function ebaFormiMarkPaint(m) {
  m = m || ebaFormiMarkLoad();
  $(".eba_fm_btn").each(function() {
    var b = $(this), s = parseInt(m[b.attr("data-id")], 10) || 0;
    if (s < 1 || s > 3) { s = 0; }
    b.attr("data-s", s).attr("title", "Markierung wechseln (jetzt: " + EBA_FORMIMARK_TITLES[s] + ")");
    var n = b.prevAll(".eba_fm_name").first();
    if (!n.length) { n = b.parent().find(".eba_fm_name").first(); }
    n.attr("data-s", s);
  });
}
function ebaFormiMark() {
  if (!/\/ameisenzimmer\.php$/.test(location.pathname)) { return; }
  var q = /[?&]cat=(\d+)/.exec(location.search);
  var cat = q ? q[1] : "";
  var detail = cat === "9";
  if (!detail && cat !== "" && cat !== "1") { return; }
  var detailId = (/[?&]id=(\d+)/.exec(location.search) || [])[1] || "";
  // Antwortseite nach dem Füttern: POST an ameisenzimmer.php ohne cat/id in der Adresse,
  // zeigt aber die Detailansicht. Erkennbar am Futterblock; die ID steht im Formular.
  if (!detail && cat === "" && $("div[data-formi='food']").length) {
    var fid = $("div[data-formi='food'] input[name='id']").first().val();
    if (fid) { detail = true; detailId = "" + fid; }
  }
  if (!$("#eba_fm_css").length) {
    $("<style id='eba_fm_css'>"
      + ".eba_fm_btn{display:inline-block;cursor:pointer;margin-left:6px;padding:0 4px;font-size:1em;line-height:1.2;vertical-align:baseline;user-select:none;-webkit-user-select:none;min-width:1.1em;text-align:center;font-weight:normal}"
      + ".eba_fm_btn::before{content:'\\2606';color:#777}"
      + ".eba_fm_btn[data-s='1']::before{content:'\\2605';color:#f0c446}"
      + ".eba_fm_btn[data-s='2']::before{content:'!';color:#f06a5a;font-weight:bold}"
      + ".eba_fm_btn[data-s='3']::before{content:'\\2713';color:#9a9a9a}"
      + ".eba_fm_name[data-s='1']{background:rgba(240,196,70,.22);border-radius:3px;padding:0 4px}"
      + ".eba_fm_name[data-s='2']{background:rgba(240,90,70,.26);border-radius:3px;padding:0 4px}"
      + ".eba_fm_name[data-s='3']{color:#8c8c8c;background:rgba(140,140,140,.14);border-radius:3px;padding:0 4px}"
      + "@media (max-width:700px){.eba_fm_btn{padding:2px 8px}}"
      + "</style>").appendTo("head");
  }
  var mkBtn = function(id) { return $("<span class='eba_fm_btn' role='button' data-id='" + id + "' data-s='0'></span>"); };
  var apply = function() {
    try {
      var added = false;
      if (detail) {
        var h = $("h3").filter(function() { return /^\s*Formicarium\s+\S/.test($(this).text()) && !/wechseln|einrichten/.test($(this).text()); }).first();
        if (h.length && detailId && !h.find(".eba_fm_btn").length) {
          for (var i = 0; i < h[0].childNodes.length; i++) {
            var nd = h[0].childNodes[i];
            var m = nd.nodeType === 3 && /^(\s*Formicarium\s+)(\S[\s\S]*?)(\s*)$/.exec(nd.nodeValue);
            if (!m) { continue; }
            var nm = $("<span class='eba_fm_name'></span>").text(m[2]);
            nd.nodeValue = m[1];
            $(nd).after(nm);
            nm.after(mkBtn(detailId));
            added = true;
            break;
          }
        }
      } else {
        $("div[id='shopitem']").each(function() {
          var div = $(this);
          if (div.find(".eba_fm_btn").length) { return; }
          var link = div.find("a[href*='cat=9']").filter(function() { return /[?&]id=\d+/.test($(this).attr("href") || ""); }).first();
          var id = (/[?&]id=(\d+)/.exec(link.attr("href") || "") || [])[1];
          var cell = ebaColonyCells(div)["Art"];
          if (!id || !cell || !cell.length) { return; }
          var b = cell.find("b").first();
          if (!b.length) { return; }
          b.addClass("eba_fm_name");
          b.after(mkBtn(id));
          added = true;
        });
      }
      if (added) { ebaFormiMarkPaint(); }
    } catch (e) {}
  };
  $(document).off("click.ebafm").on("click.ebafm", ".eba_fm_btn", function(e) {
    e.preventDefault();
    e.stopPropagation();
    var id = $(this).attr("data-id");
    var cur = parseInt(ebaFormiMarkLoad()[id], 10) || 0;
    ebaFormiMarkSet(id, (cur + 1) % 4);
    ebaFormiMarkPaint();
  });
  apply();
  new MutationObserver(apply).observe(document.body, {childList: true, subtree: true});
}

// ---------------------------------------------------------------------------
// Gesuchte Arten in den Suchergebnissen hervorheben
//
// Auswahl je Server als JSON-Array von Artnamen unter eba_searchwanted_<srv>list
// (Auswahl in der openEBA-Einstellungsseite). Markiert wird nur der Artname in
// Textknoten der Ameisensuche-Tabelle des Spiels und der älteren gespeicherten
// Ergebnisse (.eba_search_hist). Keine Abrufe an den Spielserver; WebDAV nur mit der
// Option "Markierungen mit abgleichen".
// ---------------------------------------------------------------------------
function ebaSearchWantedKey() { return "eba_searchwanted_" + srvKey() + "list"; }
function ebaSearchWantedLoad() {
  try {
    var a = JSON.parse(GM_getValue(ebaSearchWantedKey(), "[]"));
    return $.isArray(a) ? $.grep(a, function(x) { return typeof x === "string" && x; }) : [];
  } catch (e) { return []; }
}
function ebaSearchWantedSave(names) {
  var a = $.grep(names, function(x, i) { return $.inArray(x, names) === i; }).sort();
  GM_setValue(ebaSearchWantedKey(), JSON.stringify(a));
  return a;
}
// Regex über alle Namen, längste zuerst; Namensgrenze statt Teiltreffer.
function ebaSearchWantedRegex(names) {
  if (!names.length) { return null; }
  var sorted = names.slice().sort(function(a, b) { return b.length - a.length || (a < b ? -1 : 1); });
  var alt = $.map(sorted, function(n) { return n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|");
  return new RegExp("(^|[^\\p{L}\\p{N}_])(" + alt + ")(?![\\p{L}\\p{N}_])", "gu");
}
// Umhüllt Treffer in Textknoten unterhalb von root; idempotent (bereits markierte Knoten werden übersprungen).
function ebaSearchWantedMark(root, re) {
  if (!re) { return 0; }
  var doc = root.ownerDocument, nodes = [], n = 0;
  var walker = doc.createTreeWalker(root, 4, null);
  while (walker.nextNode()) {
    var tn = walker.currentNode, par = tn.parentNode;
    if (!par || /^(SCRIPT|STYLE|TEXTAREA)$/i.test(par.nodeName) || $(par).closest(".eba_wanted").length) { continue; }
    nodes.push(tn);
  }
  $.each(nodes, function(i, tn) {
    var text = tn.nodeValue, last = 0, m, frag = null;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      var start = m.index + m[1].length;
      frag = frag || doc.createDocumentFragment();
      frag.appendChild(doc.createTextNode(text.substring(last, start)));
      var sp = doc.createElement("span");
      sp.className = "eba_wanted";
      sp.setAttribute("style", "font-weight:bold;background:#1f3d1f;color:#ffe680;padding:0 3px;border-radius:3px");
      sp.textContent = m[2];
      frag.appendChild(sp);
      last = start + m[2].length;
      n++;
    }
    if (frag) {
      frag.appendChild(doc.createTextNode(text.substring(last)));
      tn.parentNode.replaceChild(frag, tn);
    }
  });
  return n;
}
function ebaSearchWantedApply() {
  var re = ebaSearchWantedRegex(ebaSearchWantedLoad());
  if (!re) { return; }
  $.each(draussenSearchTables(), function(i, t) {
    if (t.kind === "antsearch") { ebaSearchWantedMark(t.tbl.get(0), re); }
  });
  $(".eba_search_hist[data-kind='antsearch']").each(function() { ebaSearchWantedMark(this, re); });
}
function ebaSearchWanted() {
  if (!isDraussenCat3()) { return; }
  ebaSearchWantedApply();
  var timer = null;
  new MutationObserver(function() {
    if (timer) { return; }
    timer = setTimeout(function() { timer = null; ebaSearchWantedApply(); }, 150);
  }).observe(document.body, {childList: true, subtree: true});
}
// Einstellungsseite: einklappbare Artenliste (einheimisch/südeuropäisch/exotisch)
function ebaSearchWantedSpecies() {
  var seen = {}, groups = {1: [], 2: [], 3: [], 0: []};
  $.each([antcat, ebaShAnts], function(i, o) {
    $.each(o, function(n) {
      if (seen[n]) { return; }
      seen[n] = true;
      groups[antcat[n] === 1 || antcat[n] === 2 || antcat[n] === 3 ? antcat[n] : 0].push(n);
    });
  });
  $.each(groups, function(c, l) { l.sort(function(a, b) { return a.localeCompare(b, "de"); }); });
  return groups;
}
function ebaSearchWantedConfigHTML() {
  var sel = ebaSearchWantedLoad(), groups = ebaSearchWantedSpecies();
  var names = {1: "einheimisch", 2: "s&uuml;deurop&auml;isch", 3: "exotisch", 0: "ohne Kategorie"};
  var h = "<details id='eba_wanted_box' style='margin:0.3em 0 0.6em 1.6em'><summary style='cursor:pointer'><b>Gesuchte Arten</b> <small id='eba_wanted_count'></small></summary>";
  h += "<div style='font-size:0.9em;color:#555;margin:0.3em 0'>Auswahl f&uuml;r den <b>" + srvName(srvKey()) + "</b> (je Server getrennt).</div>";
  $.each([1, 2, 3, 0], function(i, c) {
    var l = groups[c];
    if (!l.length) { return; }
    h += "<div style='margin:0.5em 0 0.2em 0;font-weight:bold'>" + names[c] + " (" + l.length + ")</div>";
    h += "<div style='display:grid;grid-template-columns:repeat(auto-fill,minmax(14em,1fr));gap:2px 8px'>";
    $.each(l, function(j, n) {
      h += "<span><label><input type='checkbox' class='eba_wanted_cb' data-name='" + ebaShE(n) + "'"
        + ($.inArray(n, sel) >= 0 ? " checked" : "") + "> " + ebaShE(n) + "</label>"
        + ($.inArray(n, ebaShHidden) >= 0 ? ebaTip("*", ebaHiddenSpeciesTip(), true).replace("class=\"tooltip\"", "class=\"tooltip eba-species-hid\"") : "")
        + "</span>";
    });
    h += "</div>";
  });
  return h + "</details>";
}
function ebaSearchWantedConfigBind() {
  var upd = function() {
    var n = $(".eba_wanted_cb:checked").length;
    $("#eba_wanted_count").text("(" + n + " gewählt)");
  };
  $(".eba_wanted_cb").on("change", function() {
    ebaSearchWantedSave($(".eba_wanted_cb:checked").map(function() { return $(this).attr("data-name"); }).get());
    upd();
  });
  upd();
}

// ---------------------------------------------------------------------------
// Migration auf die aktuelle Schema-Version
// ---------------------------------------------------------------------------

// Versionsschlüssel des Speicherschemas - pro Server, weil die Migration auf
// jedem Server einmal laufen muss. Ein globaler Schlüssel hätte den jeweils
// zweiten Server dauerhaft von allen Migrationen ausgeschlossen.
function schemaKey() { return "eba_schemaversion_" + srvKey(); }

// Die beiden Stützstellen des Punkte-Fensters von insertPointsDiff(), pro
// Server. Früher global - dadurch hat der eine Server die Punkte des anderen
// in seine Rate gerechnet. n ist 1 (ältere) oder 2 (jüngere Stützstelle).
function pointsWindowKey(n) { return "eba_points_" + srvKey() + n; }
function hoursWindowKey(n) { return "eba_hours_" + srvKey() + n; }

// Umschlüsselung von Werten, die früher global lagen, aber serverabhängig sind.
// Läuft vor jeder Schema-Migration und ist über die Existenz der Altschlüssel
// abgesichert, also beliebig oft wiederholbar.
function migrateServerKeys() {
  // 1) Punkte-/Stundenfenster von insertPointsDiff() (B2). Die Altwerte sind
  //    keinem Server zuzuordnen, deshalb gehen sie an den Normalserver; der
  //    Speedserver startet mit leerem Fenster.
  var pairs = [["eba_points1", "eba_points_1"], ["eba_points2", "eba_points_2"],
               ["eba_hours1", "eba_hours_1"], ["eba_hours2", "eba_hours_2"]];
  for (var i = 0; i < pairs.length; i++) {
    var old = GM_getValue(pairs[i][0], null);
    if (old === null) { continue; }
    if (GM_getValue(pairs[i][1], null) === null) { GM_setValue(pairs[i][1], old); }
    GM_deleteValue(pairs[i][0]);
  }

  // 2) Gemerkte Mengen/Preise aus den Kleinanzeigen (B7). Das alte Präfix
  //    eba_enable_* war irreführend, der Wert ist kein Optionsschalter.
  //    Der Unterstrich am Ende grenzt den Optionsschalter selbst aus.
  var oldPre = "eba_enable_shop_remember_prices_";
  $.each(GM_listValues(), function(j, k) {
    if (k.indexOf(oldPre) !== 0) { return; }
    var item = k.substr(oldPre.length);
    var dst = "eba_shop_remember_price_" + item; // Altwerte an den Normalserver
    if (GM_getValue(dst, null) === null) { GM_setValue(dst, GM_getValue(k, null)); }
    GM_deleteValue(k);
  });

  // 3) Reine Stundencaches (B4/B6): nicht zuordenbar und ohnehin nach einer
  //    Stunde wertlos, werden daher nur entfernt. Die neuen Schlüssel tragen
  //    srvKey(). eba_inv wurde nie geschrieben (Tippfehler), eba_inventory nie
  //    gelesen - beide sind damit kein Datenverlust.
  var stale = ["eba_inv", "eba_inventory", "eba_shop_prices"];
  for (var s = 0; s < stale.length; s++) {
    if (GM_getValue(stale[s], null) !== null) { GM_deleteValue(stale[s]); }
  }

  // 4) Versionsschlüssel (B1): der alte globale Wert wird für BEIDE Server
  //    übernommen. Weil nicht feststellbar ist, auf welchem Server die
  //    v2-Migration tatsächlich gelaufen ist, wird höchstens Version 1
  //    übernommen - die v2-Schritte prüfen selbst, ob ihre Zeitreihe schon
  //    existiert, laufen also gefahrlos erneut und holen den bisher
  //    übersprungenen Server nach.
  var legacyVer = GM_getValue("eba_schema_version", null);
  if (legacyVer !== null) {
    var v = parseInt(legacyVer, 10);
    if (isNaN(v) || v < 0) { v = 0; }
    if (v > 1) { v = 1; }
    var keys = ["eba_schemaversion_", "eba_schemaversion_speed_"];
    for (var n = 0; n < keys.length; n++) {
      if (GM_getValue(keys[n], null) === null) { GM_setValue(keys[n], v); }
    }
    GM_deleteValue("eba_schema_version");
  }
}

// Schema 2 erweitert nur um neue Schlüssel (Schema 3 bereinigt dann die Formi- und
// Futter-Historien, siehe unten). Zusätzlich werden die alten Einzelwerte aus
// eba_points_1/2 (Punkte je Epoch-Stunde) und eba_tickdur_* (eine Ticklänge)
// verlustfrei als Startpunkte in die neuen Zeitreihen übernommen.
function migrateHistorySchema() {
  migrateServerKeys(); // erst umschlüsseln, dann die Version auswerten
  var from = parseInt(GM_getValue(schemaKey(), 0), 10);
  if (isNaN(from)) { from = 0; }
  if (from >= EBA_SCHEMA_VERSION) { return; }

  if (from < 2) {
    // Punkte: die beiden gespeicherten Stützstellen von insertPointsDiff()
    if (!GM_getValue(histKey("points"), "")) {
      var seeds = [];
      // Der Seed stammt aus der PC-Uhr (Epoch-Stunden), die laufende Erfassung
      // aus der Server-Uhr (Tick-Beginn). Liegt ein Seed im aktuellen Tick oder
      // dahinter, würde histAppend() die erste echte Messung dieses Ticks
      // verwerfen - solche Stützstellen werden deshalb übersprungen (B11).
      var curTick = getTickInfo().nowTick / 60000;
      var add = function(h, p) {
        h = parseInt(h, 10); p = parseInt(p, 10);
        if (isNaN(h) || isNaN(p) || h <= 0 || p <= 0) { return; }
        if (h * 60 >= curTick) { return; }
        seeds.push([h * 60, p]);
      };
      add(GM_getValue(hoursWindowKey(1), 0), GM_getValue(pointsWindowKey(1), 0));
      add(GM_getValue(hoursWindowKey(2), 0), GM_getValue(pointsWindowKey(2), 0));
      var out = [histHead("points", "punkte")];
      var prev = -1;
      for (var i = 0; i < seeds.length; i++) {
        if (seeds[i][0] <= prev) { continue; }
        prev = seeds[i][0];
        out.push(seeds[i][0] + "\t" + seeds[i][1]);
      }
      if (out.length > 1) { GM_setValue(histKey("points"), out.join("\n")); }
    }
    // Ticklänge: der zuletzt gemessene Wert samt seines Ticks
    if (!GM_getValue(histKey("tickdur"), "")) {
      var tk = parseInt(GM_getValue("eba_tickdur_" + srvKey() + "tick", 0), 10);
      var ms = parseInt(GM_getValue("eba_tickdur_" + srvKey() + "ms", 0), 10);
      if (!isNaN(tk) && !isNaN(ms) && tk > 0 && ms > 0) {
        GM_setValue(histKey("tickdur"), histHead("tickdur", "ms") + "\n" + (tk * getTickMinutes()) + "\t" + ms);
      }
    }
  }
  if (from < 3) {
    // Schema 3: Mehrfachzeilen je Tick beseitigen. Bis Version 31.3 hängte jeder
    // Aufruf der Übersicht eine neue Zeile an (siehe Start am Dateiende).
    // Formi-Historie: eine Zeile je Tick (mergeFormiHistory()). Futter-Historie:
    // eine Zeile je Tick, Feld 1 (Abrufzeit) geleert, Feld 3 (Ausbruchschutz)
    // ergänzt (mergeFoodHistory()). Geld/Punkte/Ticklänge: nur ganz gleiche Zeilen
    // zusammenfassen, denn zwei verschiedene Werte desselben Ticks können echt sein.
    $.each(GM_listValues(), function(i, k) {
      if (!isHistoryKey(k) || keyServer(k) !== srvKey()) { return; }
      var v = GM_getValue(k, "");
      if (typeof v !== "string" || !v) { return; }
      var res = v;
      if (k.indexOf("eba_statistic_") === 0) {
        if (isNaN(parseInt(v, 10))) { return; } // unlesbare Kopfzeile nicht anfassen
        res = mergeFormiHistory(v, "");
      } else if (k.indexOf("eba_food_") === 0) {
        res = mergeFoodHistory(v, "");
      } else if (new RegExp("^eba_hist_" + srvKey() + "(money|points|tickdur)$").test(k)) {
        if (isNaN(parseInt(v, 10))) { return; }
        res = mergeSeries(v, "", true, false);
      }
      if (res && res !== v) { GM_setValue(k, res); }
    });
  }
  if (from < 4) { migrateMisfiledSearches(); }
  GM_setValue(schemaKey(), EBA_SCHEMA_VERSION);
}

// Schema 4: Bis 31.8 landete auf draussen.php die Futtertiersuche in der Reihe
// antsearch. Zeilen ohne "Königin" wandern nach foodsearch; beide Reihen werden
// danach über (Datum, Ergebnis) entdoppelt. Das Verschieben geschieht über
// mergeSeries(), die Ergebnisse sind also kanonisch und konvergieren beim Abgleich.
function migrateMisfiledSearches() {
  var aKey = histKey("antsearch"), fKey = histKey("foodsearch");
  var a = GM_getValue(aKey, "");
  if (typeof a !== "string" || !a) { return; }
  var lines = a.split("\n");
  if (isNaN(parseInt(lines[0], 10))) { return; } // unlesbare Kopfzeile nicht anfassen
  var fh = lines[0].split("\t");
  fh[1] = "foodsearch";
  var keep = [lines[0]], moved = [fh.join("\t")];
  var marker = null, markerIn = {keep: false, moved: false};
  for (var i = 1; i < lines.length; i++) {
    var line = lines[i];
    if (!line) { continue; }
    if (line.indexOf("H\t") === 0) { marker = line; markerIn = {keep: false, moved: false}; continue; }
    if (isNaN(parseFloat(line))) { continue; }
    var to = /Königin/i.test(line.substr(line.indexOf("\t") + 1)) ? "keep" : "moved";
    var target = to === "keep" ? keep : moved;
    if (marker && !markerIn[to]) { target.push(marker); markerIn[to] = true; }
    target.push(line);
  }
  var keepTxt = keep.join("\n");
  if (moved.length > 1) {
    var f = GM_getValue(fKey, "");
    var merged = mergeSeries(typeof f === "string" ? f : "", moved.join("\n"), true, true);
    GM_setValue(fKey, mergeSeries(merged, merged, true, true)); // Inhalt entdoppeln
  }
  GM_setValue(aKey, mergeSeries(keepTxt, keepTxt, true, true));
}

// ---------------------------------------------------------------------------
// Sammlung (Spielhilfe, Reiter "Sammlung"): Status je Ameisenart zum Abhaken
//
// Schlüssel eba_collection_<srv>ants (Normal- und Speedserver getrennt), Text:
//   Kopfzeile "eba_collection<TAB>1", dann je Art "<Art><TAB><Status><TAB><Zeit>".
//   Status: open | ready | active | done; Zeit = Serverzeit in ms beim Setzen.
// Je Art gewinnt der spätere Zeitstempel (last-write-wins), bei Gleichstand der
// größere Statusname. Das ist idempotent, kommutativ und assoziativ, die Ausgabe
// ist kanonisch (nach Art sortiert) - Grundlage für Import und WebDAV-Abgleich.
// Arten ohne Zeile gelten als "open".
// ---------------------------------------------------------------------------

var EBA_COLL_STATES = ["open", "ready", "active", "done"];
var EBA_COLL_MAX = 2000;
function ebaCollKey() { return "eba_collection_" + srvKey() + "ants"; }
function ebaIsCollKey(k) { return typeof k === "string" && /^eba_collection_(speed_)?ants$/.test(k); }

// Zeilen aus text in die Map dict ("k"+Art -> {name, st, ts}) einarbeiten
function ebaCollParseInto(dict, text, states) {
  if (typeof text !== "string") { return dict; }
  states = states || EBA_COLL_STATES;
  var ls = text.replace(/\r/g, "").split("\n");
  for (var i = 0; i < ls.length && i <= EBA_COLL_MAX; i++) {
    var f = ls[i].split("\t");
    if (f.length !== 3 || !f[0] || f[0].length > 80 || $.inArray(f[1], states) < 0 || !/^\d{1,15}$/.test(f[2])) { continue; }
    var ts = parseInt(f[2], 10), cur = dict["k" + f[0]];
    if (!cur || ts > cur.ts || (ts === cur.ts && f[1] > cur.st)) { dict["k" + f[0]] = { name: f[0], st: f[1], ts: ts }; }
  }
  return dict;
}
function ebaCollText(dict) {
  var list = [];
  for (var k in dict) { if (Object.prototype.hasOwnProperty.call(dict, k)) { list.push(dict[k]); } }
  if (!list.length) { return ""; }
  list.sort(function(a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
  var out = ["eba_collection\t1"];
  for (var i = 0; i < list.length; i++) { out.push(list[i].name + "\t" + list[i].st + "\t" + list[i].ts); }
  return out.join("\n");
}
function ebaCollMerge(a, b, states) { return ebaCollText(ebaCollParseInto(ebaCollParseInto({}, a, states), b, states)); }
// Gespeicherter Stand dieses Servers als Map "k"+Art -> {name, st, ts}
function ebaCollLoad() { return ebaCollParseInto({}, GM_getValue(ebaCollKey(), "")); }
// Status je Art: {Art: "open"|...}; fehlende Arten fehlen auch hier
function ebaCollGet() {
  var d = ebaCollLoad(), out = {};
  for (var k in d) { if (Object.prototype.hasOwnProperty.call(d, k)) { out[d[k].name] = d[k].st; } }
  return out;
}
// Status setzen. changes = {Art: Status}; geschrieben wird nur, was sich ändert.
// Rückgabe: Anzahl geänderter Arten.
function ebaCollSet(changes) {
  var d = ebaCollLoad(), now = getServerNow(), n = 0;
  for (var name in changes) {
    if (!Object.prototype.hasOwnProperty.call(changes, name) || $.inArray(changes[name], EBA_COLL_STATES) < 0) { continue; }
    var cur = d["k" + name];
    if ((cur ? cur.st : "open") === changes[name]) { continue; } // unverändert (fehlende Art = open)
    d["k" + name] = { name: name, st: changes[name], ts: Math.max(now, cur ? cur.ts + 1 : 0) };
    n++;
  }
  if (n) { GM_setValue(ebaCollKey(), ebaCollText(d)); }
  return n;
}

// ---------------------------------------------------------------------------
// Export und Import (JSON)
// ---------------------------------------------------------------------------

// Zeitreihen-Schlüssel: werden beim Import verschmolzen statt überschrieben
function isHistoryKey(k) {
  return k.indexOf("eba_hist_") === 0 || k.indexOf("eba_statistic_") === 0 || k.indexOf("eba_food_") === 0
    || k.indexOf("eba_rowdel_") === 0;
}

// ---------------------------------------------------------------------------
// Zeilen-Tombstones: gelöschte Zeilen einer Zeitreihe
//
// Wer eine falsche Zeile löscht, würde sie beim WebDAV-Abgleich (Zwei-Wege-
// Verschmelzen = Vereinigung) sofort von einem anderen Gerät oder der Datei
// zurückbekommen. Deshalb merkt sich eba_rowdel_<srv>list die gelöschten Zeilen:
//   Kopfzeile "eba_rowdel<TAB>1", dann je Zeile "<Speicherschlüssel><TAB><Zeilenschlüssel>".
// Zeilenschlüssel = der Zeitpunkt der Zeile, bei Suchen deren Inhalt:
//   eba_hist_*money/points/tickdur, eba_hist_*stock_*, eba_food_*  Tick-Beginn in Minuten seit Epoch
//   eba_statistic_*                                              ebenfalls absolute Minuten (Basis-Stunde + Zeit)
//   eba_hist_*foodsearch/antsearch                               Inhalt der Zeile (ohne Erfassungszeit)
// Die Datei ist eine Menge (sortiert, ohne Doppelte): Vereinigung ist idempotent,
// kommutativ und assoziativ, die Geräte konvergieren. Sie wird wie eine Zeitreihe
// per WebDAV abgeglichen (Dateiname eba_rowdel_<srv>list.tsv). Ältere Skript-
// versionen kennen die Datei nicht und ignorieren sie; neue Geräte filtern alles,
// was ein altes Gerät zurückbringt, beim Verschmelzen wieder heraus.
// Ein Tombstone gilt dauerhaft: auch die laufende Erfassung schreibt diesen
// Zeitpunkt nicht noch einmal.
// ---------------------------------------------------------------------------
// Zeilen löschen / Tick neu erfassen sind ausgeblendet. Einblenden in der
// Browser-Konsole (F12) auf eatenbyants.de: localStorage.setItem("eba_tickedit", "1")
// Ausblenden: localStorage.removeItem("eba_tickedit"). Bereits gelöschte Zeilen
// bleiben gelöscht, der Abgleich der Löschliste läuft immer.
function ebaTickEdit() {
  try { return window.localStorage.getItem("eba_tickedit") === "1"; } catch (e) { return false; }
}
function ebaRowDelKey() { return "eba_rowdel_" + srvKey() + "list"; }
var EBA_ROWDEL_CACHE = { raw: null, set: {} };

// Text -> Menge {"Schlüssel\tZeile": true}. Ungültige Zeilen fallen weg.
function ebaRowDelParse(text) {
  var set = {}, n = 0, dropped = 0;
  if (typeof text !== "string") { return { set: set, dropped: 0 }; }
  var lines = text.replace(/\r/g, "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    if (!l || l === "eba_rowdel\t1") { continue; }
    var tab = l.indexOf("\t");
    var k = tab > 0 ? l.substr(0, tab) : "";
    if (!k || tab === l.length - 1 || !isHistoryKey(k) || k.indexOf("eba_rowdel_") === 0
        || keyServer(k) !== srvKey() || !/^[a-z0-9_]+$/.test(k) || ++n > 20000) { dropped++; continue; }
    set[l] = true;
  }
  return { set: set, dropped: dropped };
}
function ebaRowDelText(set) {
  var ks = [];
  for (var k in set) { if (Object.prototype.hasOwnProperty.call(set, k)) { ks.push(k); } }
  if (!ks.length) { return ""; }
  ks.sort();
  return "eba_rowdel\t1\n" + ks.join("\n");
}
// Vereinigung zweier Texte, kanonisch
function ebaRowDelMerge(a, b) {
  var s = ebaRowDelParse(a).set, t = ebaRowDelParse(b).set;
  for (var k in t) { if (Object.prototype.hasOwnProperty.call(t, k)) { s[k] = true; } }
  return ebaRowDelText(s);
}
function ebaRowDelSet() {
  var raw = GM_getValue(ebaRowDelKey(), "");
  if (typeof raw !== "string") { raw = ""; }
  if (EBA_ROWDEL_CACHE.raw !== raw) { EBA_ROWDEL_CACHE = { raw: raw, set: ebaRowDelParse(raw).set }; }
  return EBA_ROWDEL_CACHE.set;
}
// Wurde diese Zeile (Zeilenschlüssel als Text) gelöscht?
function ebaRowDelHas(key, rowKey) {
  return ebaRowDelSet()[key + "\t" + rowKey] === true;
}

// Zeilenschlüssel einer Datenzeile; null = keine Datenzeile
function ebaRowDelRowKey(kind, base, line) {
  if (kind === "search") {
    var tab = line.indexOf("\t");
    return (isNaN(parseFloat(line)) || tab < 0) ? null : line.substr(tab + 1);
  }
  var t = parseFloat(line);
  if (isNaN(t)) { return null; }
  if (kind === "formi") { return isNaN(base) ? null : "" + Math.round((base + t) * 60); }
  return "" + t;
}
// Alle Zeilenschlüssel einer Reihe (für Tabellen und "alle Reihen dieses Zeitpunkts")
function ebaRowDelKeysOf(key, text) {
  var out = [];
  if (typeof text !== "string" || !text) { return out; }
  var kind = davKind(key), lines = text.split("\n");
  var base = kind === "formi" ? parseInt(lines[0], 10) : NaN;
  for (var i = kind === "food" ? 0 : 1; i < lines.length; i++) {
    if (!lines[i] || (kind === "search" && lines[i].indexOf("H\t") === 0)) { continue; }
    var k = ebaRowDelRowKey(kind, base, lines[i]);
    if (k !== null) { out.push(k); }
  }
  return out;
}

// Gelöschte Zeilen aus einer Reihe entfernen. Gibt denselben String zurück,
// wenn nichts zu entfernen ist.
function ebaRowDelFilter(key, text, set) {
  if (typeof text !== "string" || !text) { return text; }
  set = set || ebaRowDelSet();
  var prefix = key + "\t", has = false;
  for (var s in set) { if (set.hasOwnProperty(s) && s.indexOf(prefix) === 0) { has = true; break; } }
  if (!has) { return text; }
  var kind = davKind(key), lines = text.split("\n"), out = [], changed = false, base = NaN, start = 1;
  if (kind === "formi") { base = parseInt(lines[0], 10); if (isNaN(base)) { return text; } }
  if (kind === "food") { start = 0; }
  for (var h = 0; h < start; h++) { out.push(lines[h]); }
  for (var i = start; i < lines.length; i++) {
    var line = lines[i];
    if (!line || (kind === "search" && line.indexOf("H\t") === 0)) { out.push(line); continue; }
    var rk = ebaRowDelRowKey(kind, base, line);
    if (rk !== null && (set[prefix + rk] === true || set[prefix + rk + "#" + ebaRowContentHash(kind, line)] === true)) { changed = true; continue; }
    out.push(line);
  }
  return changed ? out.join("\n") : text;
}
// Inhalts-Fingerabdruck einer Zeile (ohne Zeitspalte; bei Kolonien auch ohne
// Uhrzeit am Ende). Ein Tombstone "Zeitpunkt#Hash" entfernt nur genau diese
// Fassung der Zeile, eine neu erfasste andere Zeile zum selben Tick bleibt.
function ebaRowContentHash(kind, line) {
  var tab = line.indexOf("\t");
  var rest = tab >= 0 ? line.substr(tab + 1) : line;
  if (kind === "formi") { var c = rest.lastIndexOf("\t"); if (c > 0) { rest = rest.substr(0, c); } }
  var h = 5381;
  for (var i = 0; i < rest.length; i++) { h = ((h * 33) ^ rest.charCodeAt(i)) >>> 0; }
  return h.toString(36);
}
// Aktuellen Tick der Kolonien neu erfassen: die Zeilen dieses Ticks (Statistik
// und Futter) werden per Inhalts-Tombstone verworfen (auch auf anderen Geräten
// per WebDAV), danach lädt die Seite neu und erfasst den Tick frisch.
function ebaRecaptureTick(ids) {
  var tk = getTickInfo(), entries = [];
  $.each(ids, function(i, id) {
    var key = "eba_statistic_" + srvKey() + id, saved = GM_getValue(key, "");
    if (typeof saved === "string" && saved) {
      var lines = saved.split("\n"), base = parseInt(lines[0], 10);
      if (!isNaN(base)) {
        var nowEl = elapsedHours(base, tk.nowTick);
        for (var q = 1; q < lines.length; q++) {
          if (Math.abs(parseFloat(lines[q]) - nowEl) < 0.005) {
            entries.push([key, ebaRowDelRowKey("formi", base, lines[q]) + "#" + ebaRowContentHash("formi", lines[q])]);
          }
        }
      }
    }
    var fkey = "eba_food_" + srvKey() + id, fsaved = GM_getValue(fkey, "");
    if (typeof fsaved === "string" && fsaved) {
      var tm = "" + (tk.nowTick / 60000);
      $.each(fsaved.split("\n"), function(j, l) {
        if (l && l.split("\t")[0] === tm) { entries.push([fkey, tm + "#" + ebaRowContentHash("food", l)]); }
      });
    }
  });
  if (entries.length) { ebaRowDelRemove(entries); }
  return entries.length;
}

// Alle lokalen Reihen dieses Servers bereinigen (nach Löschen, Abgleich, Import)
function ebaRowDelApplyAll() {
  var set = ebaRowDelSet(), n = 0;
  $.each(GM_listValues(), function(i, k) {
    if (!isHistoryKey(k) || k.indexOf("eba_rowdel_") === 0 || keyServer(k) !== srvKey()) { return; }
    var v = GM_getValue(k, "");
    if (typeof v !== "string") { return; }
    var nv = ebaRowDelFilter(k, v, set);
    if (nv !== v) { GM_setValue(k, nv); n++; }
  });
  return n;
}
// Zeilen löschen: entries = [[Speicherschlüssel, Zeilenschlüssel], ...]
function ebaRowDelRemove(entries) {
  var set = $.extend({}, ebaRowDelSet());
  $.each(entries, function(i, e) { set[e[0] + "\t" + e[1]] = true; });
  GM_setValue(ebaRowDelKey(), ebaRowDelText(set));
  return ebaRowDelApplyAll();
}
// Reihen dieses Servers (ohne Suchen), die eine Zeile zu diesem Zeitpunkt (Minuten) haben
function ebaRowDelSeriesAt(minute) {
  var out = [], want = "" + minute;
  $.each(GM_listValues(), function(i, k) {
    if (!isHistoryKey(k) || k.indexOf("eba_rowdel_") === 0 || keyServer(k) !== srvKey()) { return; }
    if (davKind(k) === "search") { return; }
    if ($.inArray(want, ebaRowDelKeysOf(k, GM_getValue(k, ""))) >= 0) { out.push(k); }
  });
  out.sort();
  return out;
}
// Lesbarer Name einer Reihe für Rückfragen
function ebaRowDelLabel(key) {
  var rest = key.replace(/^eba_(hist|statistic|food)_(speed_)?/, "");
  if (key.indexOf("eba_hist_") === 0) {
    var names = { money: "Geld", points: "Punkte", tickdur: "Ticklänge", foodsearch: "Futtersuchen", antsearch: "Ameisensuchen",
      stock_food: "Lager Futter", stock_acc: "Lager Zubehör", stock_nest: "Lager Nester", stock_furn: "Lager Möbel", stock_ants: "Lager Ameisen", shopprice: "Ankaufspreise", zucht: "Futtertierzucht" };
    return names[rest] || rest;
  }
  if (/^\d+$/.test(rest)) { return (key.indexOf("eba_food_") === 0 ? "Futter " : "") + "Kolonie " + rest; }
  return rest;
}

// ---------------------------------------------------------------------------
// Verschmelzen von Zeitreihen
//
// Damit mehrere Geräte über eine gemeinsame Datei zusammenlaufen KÖNNEN, muss
// das Verschmelzen vier Eigenschaften haben. Fehlt eine davon, schreiben sich
// die Geräte bei jedem Abgleich gegenseitig im Kreis, ohne Ende:
//   idempotent    m(x,x) = x
//   kommutativ    m(a,b) = m(b,a)   - und zwar BYTEGLEICH, nicht nur inhaltlich
//   assoziativ    m(m(a,b),c) = m(a,m(b,c))
//   kanonisch     gleiche Zeilenmenge => gleiche Bytes
// Nur dann gibt es einen Fixpunkt, nach dem kein Gerät mehr schreibt.
// ---------------------------------------------------------------------------

// Lexikografischer Vergleich zweier Zeilen. Dient als Tie-Break und stellt die
// Ordnung von der (argumentabhängigen) Einfügereihenfolge auf den Inhalt um.
function syncCmpLine(x, y) { return x < y ? -1 : (x > y ? 1 : 0); }

// Kopfzeile deterministisch wählen: höhere Schema-Version gewinnt, bei
// Gleichstand die lexikografisch kleinere Zeile. Vorher gewann immer die Seite,
// die als erstes Argument übergeben wurde - bei abweichenden Kopfzeilen (anderes
// Schema, geänderte Suchspalten) war das Ergebnis damit argumentabhängig.
function mergeHeadLine(x, y) {
  if (typeof x !== "string") { return typeof y === "string" ? y : ""; }
  if (typeof y !== "string") { return x; }
  var sx = parseInt(x, 10), sy = parseInt(y, 10);
  if (isNaN(sx)) { sx = -1; }
  if (isNaN(sy)) { sy = -1; }
  if (sx !== sy) { return sx > sy ? x : y; }
  return syncCmpLine(x, y) <= 0 ? x : y;
}

// Markerbestand einer Seite als vergleichbare Zeichenkette. "H"-Zeilen halten
// einen Wechsel der Spaltenbelegung fest und werden positionsabhängig gedeutet.
function syncMarkerList(lines, start) {
  var m = [];
  for (var i = start; i < lines.length; i++) {
    if (lines[i] && lines[i].indexOf("H\t") === 0) { m.push(lines[i]); }
  }
  m.sort();
  return m.join("\n");
}

// Zwei zeilenbasierte Reihen mit absolutem Zeitschlüssel verschmelzen.
// hasHeader: Zeile 0 ist Kopfzeile (eba_hist_*) oder schon eine Datenzeile (eba_food_*).
// byContent: nach Inhalt statt nach ganzer Zeile entdoppeln (Suchen, deren
//            Erfassungszeitpunkt je Browser abweicht); dabei gewinnt der frühere Zeitpunkt.
//
// Das Ergebnis ist immer die kanonische Form der Vereinigung - auch wenn eine
// Seite leer ist. Deshalb gibt es hier keine Abkürzung "ist a leer, gib b
// zurück": sie würde eine unsortierte Seite unverändert durchlassen und damit
// die Idempotenz brechen.
function mergeSeries(a, b, hasHeader, byContent) {
  if (typeof a !== "string") { a = ""; }
  if (typeof b !== "string") { b = ""; }
  if (!a && !b) { return ""; }
  var la = a ? a.split("\n") : [], lb = b ? b.split("\n") : [];
  var start = hasHeader ? 1 : 0;
  // Haben die beiden Seiten NICHT denselben Markerbestand, wird nicht nach
  // Inhalt entdoppelt: eine Zeile könnte sonst über eine Spaltenwechsel-Grenze
  // wandern und anschließend unter der falschen Kopfzeile gedeutet werden.
  // Konservativ bleiben dann beide Seiten vollständig erhalten.
  if (byContent && syncMarkerList(la, start) !== syncMarkerList(lb, start)) {
    byContent = false;
  }
  var seen = {}, data = [];
  var collect = function(lines) {
    var pending = []; // "H"-Marker warten auf den Zeitschlüssel ihrer Folgezeile
    for (var i = start; i < lines.length; i++) {
      var line = lines[i];
      if (!line) { continue; }
      if (line.indexOf("H\t") === 0) { pending.push(line); continue; }
      var t = parseFloat(line);
      // Zeilen ohne deutbaren Zeitschlüssel verwerfen. Früher landeten sie im
      // null-Pfad an beliebiger Position und verfälschten alle Folgezeilen.
      if (isNaN(t)) { continue; }
      var content = line.substr(line.indexOf("\t") + 1);
      // Jeder wartende Marker bekommt den Zeitschlüssel SEINER Folgezeile und
      // wird regulär einsortiert. Rang 0 hält ihn vor der Datenzeile.
      for (var p = 0; p < pending.length; p++) {
        var mid = "H\u0000" + t + "\u0000" + pending[p];
        if (seen[mid] === true) { continue; }
        seen[mid] = true;
        data.push([t, 0, pending[p]]);
      }
      pending = [];
      // Präfix vor dem Schlüssel, damit kein Inhalt je einen Namen aus
      // Object.prototype (z.B. "constructor") treffen kann.
      var id = (byContent ? "C\u0000" : "L\u0000") + (byContent ? content : line);
      if (typeof seen[id] === "number") {
        // Das Minimum ist von der Reihenfolge unabhängig und damit kommutativ.
        if (byContent && t < data[seen[id]][0]) { data[seen[id]][0] = t; }
        continue;
      }
      seen[id] = data.length;
      data.push([t, 1, content]);
    }
    // Marker ohne Folgezeile gehören an das Ende der Reihe.
    for (var q = 0; q < pending.length; q++) {
      var eid = "E\u0000" + pending[q];
      if (seen[eid] === true) { continue; }
      seen[eid] = true;
      data.push([Infinity, 0, pending[q]]);
    }
  };
  collect(la); collect(lb);
  // Endgültige Textform VOR dem Sortieren bestimmen, damit der Tie-Break genau
  // auf den Bytes arbeitet, die später in der Datei stehen.
  for (var i = 0; i < data.length; i++) {
    data[i][3] = (data[i][1] === 0) ? data[i][2] : (data[i][0] + "\t" + data[i][2]);
  }
  // Vollständige Ordnung: Zeitschlüssel, dann Rang (Marker vor Datenzeile),
  // dann die komplette Zeile. Ohne den letzten Teil entschied bei gleichem
  // Zeitschlüssel die stabile Sortierung, also die Argumentreihenfolge - und
  // gleiche Zeitschlüssel sind der Normalfall, weil money/points/tickdur
  // tickbasierte, geräteunabhängige Schlüssel verwenden.
  data.sort(function(x, y) {
    if (x[0] !== y[0]) { return x[0] < y[0] ? -1 : 1; }
    if (x[1] !== y[1]) { return x[1] - y[1]; }
    return syncCmpLine(x[3], y[3]);
  });
  var res = [];
  if (hasHeader) { res.push(mergeHeadLine(la[0], lb[0])); }
  var prev = null;
  for (var j = 0; j < data.length; j++) {
    // Identische Zeilen zusammenfassen - das betrifft auch unmittelbar
    // benachbarte gleiche "H"-Marker. Gleiche Marker an verschiedenen
    // Zeitschlüsseln bleiben erhalten, sie trennen verschiedene Abschnitte.
    if (data[j][3] === prev) { continue; }
    prev = data[j][3];
    res.push(data[j][3]);
  }
  return res.join("\n");
}

// Formi-Historien speichern die Zeit relativ zur Basis-Stunde aus Zeile 0.
// Beim Verschmelzen werden daher beide Seiten auf die kleinere Basis-Stunde
// umgerechnet, damit die Zeitstempel zueinander passen und positiv bleiben.
//
// Pro Tick bleibt höchstens EINE Zeile. Früher blieben bei gleichem Zeitstempel
// alle Zeilen mit abweichenden Datenfeldern erhalten ("der Spieler hat mitten im
// Tick gefüttert, beide Werte sind richtig"). Zusammen mit dem Append-Fehler
// (siehe Start am Dateiende) wuchs die Reihe dadurch bei jedem Abgleich. Die
// Auswahl je Tick (bestRow unten) ist eine totale Ordnung auf dem Inhalt und
// damit kommutativ, assoziativ und idempotent; die Geräte konvergieren.
// Ist nur eine Seite lesbar, wird trotzdem kanonisiert (sortiert, entdoppelt):
// mergeFormiHistory(x, "") ist die Bereinigung einer einzelnen Reihe.
function mergeFormiHistory(a, b) {
  if (typeof a !== "string") { a = ""; }
  if (typeof b !== "string") { b = ""; }
  if (!a && !b) { return ""; }
  var la = a ? a.split("\n") : [], lb = b ? b.split("\n") : [];
  var ba = a ? parseInt(la[0], 10) : NaN, bb = b ? parseInt(lb[0], 10) : NaN;
  // Unerwartetes Format: deterministisch entscheiden, damit m(a,b) === m(b,a)
  // auch hier gilt. Der Abgleich verschmilzt eine solche Reihe gar nicht erst
  // (siehe syncMergeOne()), damit nie lokale Daten verloren gehen.
  if (isNaN(ba) && isNaN(bb)) { return syncCmpLine(a, b) <= 0 ? a : b; }
  var base = isNaN(ba) ? bb : (isNaN(bb) ? ba : Math.min(ba, bb));
  var shift = function(lines, oldBase) {
    var out = [], d = oldBase - base;
    for (var i = 1; i < lines.length; i++) {
      var el = parseFloat(lines[i]);
      var tab = lines[i].indexOf("\t");
      if (isNaN(el) || tab < 0) { continue; }
      out.push([Math.round((el + d) * 100) / 100, lines[i].substr(tab + 1)]);
    }
    return out;
  };
  var all = (isNaN(ba) ? [] : shift(la, ba)).concat(isNaN(bb) ? [] : shift(lb, bb));
  // Rangfolge innerhalb eines Ticks (kleiner = gewinnt):
  //  1. größere Hunger-Summe (Zucker + Protein). Hunger sinkt innerhalb eines
  //     Ticks nur durch Füttern; die Zeile mit dem höchsten Wert ist daher die,
  //     die dem Tickbeginn am nächsten liegt (= die zuerst erfasste). Die Zeilen
  //     mit 0/0 sind Aufrufe NACH dem Füttern. Unlesbarer Hunger zählt als -1.
  //  2. kleinerer Dedup-Schlüssel: Zeit + alle Felder OHNE das letzte. Das letzte
  //     Feld ist timeStr aus formatStatTime(). Es ist inzwischen immer
  //     Berliner Zeit, hing bei älteren Versionen aber von Zeitzone und
  //     Sommerzeit des Geräts ab - bei identischen Messwerten ist es ein
  //     Artefakt und entscheidet nicht über die Identität.
  //  3. kleinere Gesamtzeile.
  for (var i = 0; i < all.length; i++) {
    var line = all[i][0] + "\t" + all[i][1];
    var cut = line.lastIndexOf("\t");
    var f = all[i][1].split("\t"); // queens ... points, nest, formicarium, sugar, protein, time
    var hs = function(x) { var v = parseFloat(("" + (x == null ? "" : x)).replace(",", ".")); return isNaN(v) ? -1 : v; };
    all[i][2] = line;
    all[i][3] = (cut > 0) ? line.substr(0, cut) : line; // Dedup-Schlüssel ohne timeStr
    all[i][4] = hs(f[8]) + hs(f[9]);
  }
  all.sort(function(x, y) {
    if (x[0] !== y[0]) { return x[0] - y[0]; }
    if (x[4] !== y[4]) { return y[4] - x[4]; }
    var d = syncCmpLine(x[3], y[3]);
    if (d !== 0) { return d; }
    return syncCmpLine(x[2], y[2]);
  });
  // Zeile 0 trägt die Basis-Stunde: die Seite mit der kleineren Basis-Stunde
  // gewinnt, bei Gleichstand die lexikografisch kleinere Zeile.
  var head;
  if (isNaN(ba)) { head = lb[0]; }
  else if (isNaN(bb)) { head = la[0]; }
  else if (ba !== bb) { head = (base === ba) ? la[0] : lb[0]; }
  else { head = syncCmpLine(la[0], lb[0]) <= 0 ? la[0] : lb[0]; }
  var res = [head];
  var prevT = null;
  for (var j = 0; j < all.length; j++) {
    // Je Zeitstempel nur die erste Zeile der Sortierung behalten (= die beste).
    if (all[j][0] === prevT) { continue; }
    prevT = all[j][0];
    res.push(all[j][2]);
  }
  return res.join("\n");
}

// Alle openEBA-Werte als JSON ausgeben. Ohne Argument ein Voll-Backup über
// beide Server; mit onlyThisServer=true nur die Werte des aktuellen Servers
// plus die für beide geltenden Optionen, Filter und Notizen.
// Das Feld "onlyServer" hält fest, ob gefiltert wurde; der Import weist darauf
// hin, wenn ein so gefilterter Export auf dem falschen Server landet.
function exportHistoryJSON(onlyThisServer) {
  var out = {
    format: "openEBA-history",
    schema: EBA_SCHEMA_VERSION,
    exported: getServerNow(),
    server: srvKey(),
    onlyServer: !!onlyThisServer,
    values: {}
  };
  $.each(GM_listValues(), function(i, k) {
    if (k.indexOf("eba_") !== 0) { return; }
    if (davIsOwnKey(k)) { return; } // Zugangsdaten und Zustand des WebDAV-Abgleichs nie exportieren
    if (k.indexOf("eba_formi_active_") === 0 || k === EBA_ZUCHT_UI_KEY) { return; } // Zustand dieses Geräts, kein Datenbestand
    if (onlyThisServer && !isOwnServerKey(k)) { return; } // Filtermuster wie in ebaFormiIds()
    out.values[k] = GM_getValue(k, null);
  });
  return JSON.stringify(out);
}

// JSON einlesen. Zeitreihen werden mit den vorhandenen Daten verschmolzen,
// alle anderen Werte (Optionen, Filter, Notizen) ersetzt.
function importHistoryJSON(text) {
  var data = JSON.parse(text);
  if (!data || data.format !== "openEBA-history" || !data.values) {
    throw new Error("Unbekanntes Format");
  }
  // Der Export notiert, von welchem Server er stammt. Passt das nicht zum
  // aktuellen Server, wird nachgefragt. Die Reihen vermischen sich dabei nicht
  // (verschmolzen wird schlüsseltreu), aber ein Export des einen Servers auf
  // dem anderen einzuspielen ist fast immer ein Versehen.
  if (typeof data.server === "string" && data.server !== srvKey()) {
    if (!window.confirm("Dieser Export stammt vom " + srvName(data.server)
      + ", du bist aber auf dem " + srvName(srvKey()) + " (" + location.hostname + ").\n\n"
      + "Die Zeitreihen werden schlüsseltreu verschmolzen, vermischen sich also nicht: "
      + "die Daten des " + srvName(data.server) + " landen in dessen Schlüsseln.\n\n"
      + (data.onlyServer
          ? "Der Export wurde auf den " + srvName(data.server) + " eingeschränkt, "
            + "enthält also KEINE Daten für " + srvName(srvKey()) + ".\n\n"
          : "")
      + "Achtung: Optionen, Filter, Bookmarks und Notizen gelten für beide Server "
      + "und werden ersetzt.\n\nTrotzdem importieren?")) {
      return "Import abgebrochen (Export vom " + srvName(data.server) + ")";
    }
  }
  var merged = 0, replaced = 0;
  $.each(data.values, function(k, v) {
    if (k.indexOf("eba_") !== 0) { return; }
    // Versionsschlüssel beschreiben den Zustand des LOKALEN Speichers, nicht
    // die Daten. Würden sie übernommen, gälte eine fremde Migration hier als
    // erledigt. Sie werden unten von migrateHistorySchema() gesetzt.
    if (k === "eba_schema_version" || k.indexOf("eba_schemaversion_") === 0) { return; }
    // Eine fremde Datei darf weder die Ziel-URL noch die Zugangsdaten des
    // WebDAV-Abgleichs setzen - sonst ließen sich die Historien umleiten.
    if (davIsOwnKey(k)) { return; }
    if (k.indexOf("eba_formi_active_") === 0 || k === EBA_ZUCHT_UI_KEY) { return; } // Zustand dieses Geräts
    if ((ebaIsCollKey(k) || ebaIsMarkKey(k)) && typeof v === "string") {
      // Sammlung (und Markierungs-Zustände): je Eintrag gewinnt der spätere Zeitstempel; unplausible Zeitstempel fliegen raus
      var cst = ebaCollStates(k);
      GM_setValue(k, ebaCollMerge(GM_getValue(k, ""), ebaCollClean(v, cst).text, cst));
      merged++;
    } else if (isHistoryKey(k) && typeof v === "string") {
      var mine = GM_getValue(k, "");
      var res;
      if (k.indexOf("eba_rowdel_") === 0) {
        res = ebaRowDelMerge(mine, v);
      } else if (k.indexOf("eba_statistic_") === 0) {
        res = mergeFormiHistory(mine, v);
      } else if (k.indexOf("eba_food_") === 0) {
        res = mergeFoodHistory(mine, v);
      } else if (/_(foodsearch|antsearch)$/.test(k)) {
        res = mergeSeries(mine, v, true, true);
      } else if (davKind(k) === "stock") {
        res = mergeStockHistory(mine, v);
      } else {
        res = mergeSeries(mine, v, true, false);
      }
      GM_setValue(k, res);
      merged++;
    } else {
      GM_setValue(k, v);
      replaced++;
    }
  });
  // Bisher wurde hier blind die aktuelle Version gestempelt - ein Export aus
  // Schema 1 wäre danach nie migriert worden. Stattdessen wird die lokale
  // Version auf den Stand der Importdaten zurückgesetzt (nur nach unten) und
  // die Migration regulär angestoßen.
  ebaRowDelApplyAll(); // importierte Zeilen, die hier gelöscht wurden, wieder entfernen
  var incoming = parseInt(data.schema, 10);
  if (!isNaN(incoming) && incoming < EBA_SCHEMA_VERSION) { GM_setValue(schemaKey(), incoming); }
  migrateHistorySchema();
  return merged + " Zeitreihen verschmolzen, " + replaced + " Werte ersetzt";
}

// Speicherverbrauch der openEBA-Daten (Zeichen), für die Anzeige in der Konfiguration
function historyStorageInfo() {
  var info = {chars: 0, series: 0, lines: 0};
  $.each(GM_listValues(), function(i, k) {
    if (k.indexOf("eba_") !== 0) { return; }
    if (keyServer(k) === "alt_") { return; } // unbekannte alte Server-Präfixe: ignorieren
    var v = GM_getValue(k, "");
    var s = (typeof v === "string") ? v : "" + v;
    info.chars += s.length + k.length;
    if (isHistoryKey(k) && typeof v === "string" && v.length) {
      info.series++;
      info.lines += v.split("\n").length;
    }
  });
  return info;
}

// ---------------------------------------------------------------------------
// Lese-Zugriff für Auswertungen (z.B. eine Graphen-Ansicht)
// Alle Zeitstempel sind Millisekunden seit Epoch.
// ---------------------------------------------------------------------------

// Globale Zeitreihe: metric = "money" (Cent) | "points" | "tickdur" (ms)
// Rückgabe: [[tMs, wert], ...] chronologisch aufsteigend
function ebaGlobalSeries(metric) {
  var out = [];
  var saved = GM_getValue(histKey(metric), "");
  if (!saved) { return out; }
  var lines = saved.split("\n");
  for (var i = 1; i < lines.length; i++) {
    var f = lines[i].split("\t");
    var t = parseFloat(f[0]), v = parseFloat(f[1]);
    if (isNaN(t) || isNaN(v)) { continue; }
    out.push([t * 60000, v]);
  }
  return out;
}

// Punkte pro Tick, abgeleitet aus der globalen Punkte-Reihe.
// Je Messpunkt: (Punkte - vorherige Punkte) / Ticks seit der vorherigen Messung.
// Mehrere Werte im selben Tick: der jeweils letzte zählt. Rückgabe: [[tMs, wert, ticks], ...];
// ticks > 1 bedeutet Lücke, der Wert ist dann ein Durchschnitt.
function ebaPointsPerTickSeries() {
  var tickMs = getTickMinutes() * 60000;
  var keys = [], byTick = {};
  $.each(ebaGlobalSeries("points"), function(i, p) {
    var k = Math.floor(p[0] / tickMs);
    if (byTick[k] === undefined) { keys.push(k); }
    byTick[k] = p; // später gespeicherter Wert im selben Tick überschreibt
  });
  keys.sort(function(a, b) { return a - b; });
  var out = [];
  for (var i = 1; i < keys.length; i++) {
    var n = keys[i] - keys[i - 1];
    var cur = byTick[keys[i]], prev = byTick[keys[i - 1]];
    out.push([cur[0], (cur[1] - prev[1]) / n, n]);
  }
  return out;
}

// Punktezuwachs je Tick eines Formicariums, gleiche Rechnung wie
// ebaPointsPerTickSeries(): je Zeile (Punkte - vorherige Punkte) / Ticks seit der
// vorherigen Zeile (Lücke = Durchschnitt), mehrere Zeilen im selben Tick: die letzte zählt.
// Rückgabe: {series: [[tMs, wert, ticks], ...], stagnant: Ticks seit dem letzten Zuwachs
// (null = weniger als zwei Messwerte), lastT, points, queens}
function ebaFormiPointsPerTick(id) {
  var tickMs = getTickMinutes() * 60000;
  var keys = [], byTick = {}, queens = null;
  $.each(ebaFormiRows(id), function(i, r) {
    if (r.queens != null) { queens = r.queens; }
    if (r.points == null) { return; }
    var k = Math.floor(r.t / tickMs);
    if (byTick[k] === undefined) { keys.push(k); }
    byTick[k] = r;
  });
  keys.sort(function(a, b) { return a - b; });
  var out = [], lastGrow = null;
  for (var i = 1; i < keys.length; i++) {
    var n = keys[i] - keys[i - 1];
    var cur = byTick[keys[i]], prev = byTick[keys[i - 1]];
    out.push([cur.t, (cur.points - prev.points) / n, n]);
    if (cur.points > prev.points) { lastGrow = keys[i]; }
  }
  if (keys.length < 2) { return {series: out, stagnant: null, queens: queens}; }
  var last = byTick[keys[keys.length - 1]];
  return {series: out, queens: queens, points: last.points, lastT: last.t,
          stagnant: keys[keys.length - 1] - (lastGrow != null ? lastGrow : keys[0]), neverGrew: lastGrow == null};
}

// IDs aller Formicarien mit Historie auf dem aktuellen Server
function ebaFormiIds() {
  var pre = "eba_statistic_" + srvKey();
  var out = [];
  $.each(GM_listValues(), function(i, k) {
    if (k.indexOf(pre) !== 0) { return; }
    var rest = k.substr(pre.length);
    if (/^\d+$/.test(rest)) { out.push(rest); } // filtert auf den anderen Servern deren Präfix-Schlüssel
  });
  return out;
}

// IDs der Formicarien aus der letzten vollständigen Übersicht; null = noch unbekannt
// (dann gelten alle als aktiv).
function ebaFormiActiveIds() {
  var raw = GM_getValue("eba_formi_active_" + srvKey(), "");
  if (typeof raw !== "string" || raw.indexOf("\t") < 0) { return null; }
  var list = raw.split("\t")[1];
  return list ? list.split(",") : [];
}

// Verlauf einer ehemaligen Kolonie lokal löschen, samt WebDAV-Zustand (ETag/Länge, Fehlerliste).
// Die Datei auf dem Server bleibt; ein Marker in der Ignorierliste (davForget) verhindert, dass sie zurückkommt.
function ebaForgetFormi(id) {
  ebaFormiMarkSet(id, 0); // Markierung (Kolonien markieren) mit entfernen
  $.each(["eba_statistic_" + srvKey() + id, "eba_food_" + srvKey() + id], function(i, key) {
    GM_deleteValue(key);
    GM_deleteValue(davStateKey(key));
    davSetBad(key, false);
  });
  // Marker in der Ignorierliste (geht per Index-Datei auch an die anderen Geräte);
  // die Dateien auf dem Server bleiben, werden aber nicht mehr geholt oder hochgeladen.
  davForget(["eba_statistic_" + srvKey() + id, "eba_food_" + srvKey() + id]);
}

// Art des Formicariums aus der Kopfzeile der Historie
function ebaFormiKind(id) {
  var saved = GM_getValue("eba_statistic_" + srvKey() + id, "");
  if (!saved) { return ""; }
  var head = saved.substring(0, saved.indexOf("\n") < 0 ? saved.length : saved.indexOf("\n")).split("\t");
  return head[1] || "";
}

// Vollständige Formi-Historie als Objekte:
// [{t, queens, ants, eggs, larvae, cocoons, points, nest, formicarium, sugar, protein, time}]
// sugar/protein sind Prozentwerte (Zahl), nest/formicarium/time sind Texte.
function ebaFormiRows(id) {
  var out = [];
  var saved = GM_getValue("eba_statistic_" + srvKey() + id, "");
  if (!saved) { return out; }
  var lines = saved.split("\n");
  var baseHour = parseInt(lines[0], 10);
  if (isNaN(baseHour)) { return out; }
  var num = function(s) {
    if (s == null) { return null; }
    var v = parseFloat(("" + s).replace(",", "."));
    return isNaN(v) ? null : v;
  };
  for (var i = 1; i < lines.length; i++) {
    var f = lines[i].split("\t");
    var el = parseFloat(f[0]);
    if (isNaN(el)) { continue; }
    out.push({
      t: Math.round((baseHour + el) * 3600000),
      elapsed: el,
      queens: num(f[1]), ants: num(f[2]), eggs: num(f[3]), larvae: num(f[4]),
      cocoons: num(f[5]), points: num(f[6]),
      nest: f[7] || "", formicarium: f[8] || "",
      sugar: num(f[9]), protein: num(f[10]),
      time: f[11] || ""
    });
  }
  return out;
}

// Einzelne Zahlenreihe eines Formicariums.
// field = "queens"|"ants"|"eggs"|"larvae"|"cocoons"|"points"|"sugar"|"protein"
// Rückgabe: [[tMs, wert], ...]
function ebaFormiSeries(id, field) {
  var out = [];
  $.each(ebaFormiRows(id), function(i, r) {
    if (r[field] != null && typeof r[field] === "number") { out.push([r.t, r[field]]); }
  });
  return out;
}

// Futter-Snapshots eines Formicariums:
// [{t, servertime, raw, entries:[{name, gram, cond, id}], escape, escapeType, escapePct}]
// id = Posten-ID (ab 35.5, "" = unbekannt); cond ohne den Zusatz " #<ID>"
// servertime ist seit Schema 3 immer leer; escape z.B. "PTFE 97,4" (leer = keiner).
function ebaFoodSeries(id) {
  var out = [];
  var saved = GM_getValue("eba_food_" + srvKey() + id, "");
  if (!saved) { return out; }
  $.each(saved.split("\n"), function(i, line) {
    if (!line) { return; }
    var f = line.split("\t");
    var t = parseFloat(f[0]);
    if (isNaN(t)) { return; }
    var entries = [];
    if (f[2] && f[2] !== "leer") {
      $.each(f[2].split(" | "), function(j, e) {
        var m = /^(.*)\s([\d.,]+)g\s(.*)$/.exec(e);
        if (m) {
          var cond = $.trim(m[3]), pm = /^(.*?)\s*#(\d+)$/.exec(cond); // ab 35.5: "69% #118115885"
          if (pm) { cond = $.trim(pm[1]); }
          entries.push({name: $.trim(m[1]), gram: parseFloat(m[2].replace(",", ".")), cond: cond, id: pm ? pm[2] : ""});
        } else {
          entries.push({name: e, gram: null, cond: "", id: ""});
        }
      });
    }
    // Feld 3 (ab Schema 3): Ausbruchschutz "PTFE 97,4", leer = keiner
    var escRaw = f[3] || "";
    var em = /^(.*?)\s*(-?[\d.,]+)$/.exec(escRaw);
    out.push({t: t * 60000, servertime: f[1] || "", raw: f[2] || "", entries: entries,
              escape: escRaw, escapeType: em ? $.trim(em[1]) : escRaw,
              escapePct: em ? parseFloat(em[2].replace(",", ".")) : null});
  });
  return out;
}

// Suchen-Historie: kind = "foodsearch" | "antsearch"
// Rückgabe: {header: [Spaltennamen], rows: [{t, cells:[...]}]}
// t ist der Erfassungszeitpunkt (ms). Steht in den Zellen ein eigenes Datum,
// ist dieses genauer - siehe Spaltennamen in header.
function ebaSearchSeries(kind) {
  var res = {header: [], rows: []};
  var saved = GM_getValue(histKey(kind), "");
  if (!saved) { return res; }
  var lines = saved.split("\n");
  res.header = lines[0].split("\t").slice(4);
  for (var i = 1; i < lines.length; i++) {
    var line = lines[i];
    if (!line) { continue; }
    if (line.indexOf("H\t") === 0) { // Spaltenwechsel ab hier
      res.header = line.split("\t").slice(1);
      continue;
    }
    var t = parseFloat(line);
    if (isNaN(t)) { continue; }
    res.rows.push({t: t, cells: line.split("\t").slice(1), header: res.header});
  }
  return res;
}

// ---------------------------------------------------------------------------

function disableReloadOnFinish() {
  //change original script do prevent auto reload
  var script = $("script:contains('function taskcounter')");
  //only if present
  if (!script.length) {return}
  var t = script.html();
  var pre = t.substr(0, 556); var post = t.substr(t.length-798);
  if (pre.charAt(pre.length-1)==';' && post.charAt(0)=='}') { //only if unchanged
    var result = pre+"return;"+post;
//do it old style because jquery breaks on this:
//    $("body").append("<script type='text/javascript'>"+result+"</script>");
    var newS = document.createElement("script");
    newS.type = "application/javascript";
    newS.text = result;
    document.body.appendChild(newS);
    //remove original
    script.remove();
  } else {
    alert("Function changed!"); //cancel!
    return;
  }
}
function enableSoundOnJobEnd() {
  //establish own action on job finish
  var fishedReceived = false;
  $("#status").on("DOMNodeInserted", "#headercountdown", function(e){
    if ($("#headercountdown").text().indexOf("fertig")>=0 && !fishedReceived) {
      fishedReceived = true;
      var a = document.createElement('audio');
      a.src='http://d.zaix.ru/jqHc.mp3';
      a.load();
      a.play();
    }
  });
}
// Ausbruchschutz in der Formicarien-Übersicht. Die Übersicht des Spiels zeigt ihn
// nicht; er stammt aus der Futter-Historie (4. Feld, siehe ebaFoodSeries()), die
// beim Hintergrundabruf bzw. beim Öffnen der Detailseite je Tick gefüllt wird.
// Die Zeile wird direkt unter der Zeile mit span[id^=proteinhunger] eingefügt (heißt
// je nach Art "Hunger (Proteine)" oder "Pilzstatus"). Idempotent über .eba_escape_row.
// Der Balken nutzt die Spiel-Grafiken wie jsProgressBar: 100 x 9 px, Hintergrund-
// position -120 + Wert; "100 % = gut" -> Farbreihenfolge back4 (0-25) bis back1 (75-100).
function ebaNoop() {}
function showOverviewEscape() {
  if (!$("h3:contains('Deine Formicarien')").length) { return; }
  var apply = function() {
    try {
      var tk = getTickInfo();
      var bar = GM_getValue("eba_enable_overview_escape_bar", false);
      var optTip = "noch kein Wert erfasst (Option 'Futterbestand und Ausbruchschutz pro Tick festhalten')";
      $("div[id='shopitem']:contains('Larven')").each(function() {
        try {
          var div = $(this);
          var span = div.find("div[id='group'] table.inner span[id^='proteinhunger']").first();
          if (!span.length) { return; }
          var id = (span.attr("id") || "").substr(13);
          if (!/^\d+$/.test(id)) { return; }
          var tr = span.closest("tr");
          if (!tr.length) { return; }
          var series = ebaFoodSeries(id);
          var last = series.length ? series[series.length - 1] : null;
          var pending = !!foodPending[srvKey() + id + "_" + (tk.nowTick / 60000)];
          var wait = " – wird aktualisiert …";
          var hg = pending ? " <span title='wird aktualisiert …'>\u23f3</span>" : "";
          var html;
          if (!last || (last.escape && last.escapePct == null)) {
            html = "<span class='eba_escape_txt' title=\"" + (pending ? "wird aktualisiert …" : optTip) + "\">&ndash;</span>" + hg;
          } else if (!last.escape) {
            html = "<span class='eba_escape_txt' title='Stand: " + ebaFmtDate(last.t, "short") + " " + ebaFmtDate(last.t, "time") + "'>keiner</span>" + (last.t < tk.nowTick ? hg : "");
          } else {
            var v = Math.max(0, Math.min(100, last.escapePct));
            var img = v < 25 ? 4 : v < 50 ? 3 : v < 75 ? 2 : 1;
            var old = last.t < tk.nowTick;
            var stale = old; // immer blass/kursiv, solange der Wert nicht aus dem aktuellen Tick stammt
            var col = v < 10 ? "#ff5a5a" : v < 20 ? "#ff9a5c" : "";
            var txt = ebaFmtPct(last.escapePct) + " %";
            var typ = last.escapeType ? " (" + $("<div>").text(last.escapeType).html().replace(/'/g, "&#39;") + ")" : "";
            var tip = "Stand: " + ebaFmtDate(last.t, "short") + " " + ebaFmtDate(last.t, "time") + (stale ? " (älter als der aktuelle Tick)" : "") + typ;
            html = (bar ? "<img class='percentImage' src='img/percentbar/percentImage.png' title='" + ebaFmtPct(last.escapePct) + "%'"
                 + " style='width:100px;height:9px;background-position:" + (-120 + v) + "px 50%;background-image:url(img/percentbar/percentImage_back" + img + ".png)'>" : "")
                 + "<span class='eba_escape_txt' title='" + tip + "' style='"
                 + (col ? "color:" + col + ";" : "") + (stale ? "opacity:0.6;font-style:italic;" : "") + "'>" + (bar ? " " : "") + txt + "</span>" + (stale ? hg : "");
          }
          var sig = html;
          var oldRow = div.find("tr.eba_escape_row");
          if (oldRow.length && oldRow.attr("data-sig") === sig) { return; }
          oldRow.remove();
          var row = $("<tr class='eba_escape_row'><td style='vertical-align:middle;white-space:nowrap;'>Ausbruchschutz: </td>"
                    + "<td style='vertical-align:middle;white-space:nowrap;'>" + html + "</td></tr>");
          row.attr("data-sig", sig);
          tr.after(row);
        } catch (err) {}
      });
    } catch (err) {}
  };
  apply();
  $(document).on("eba_food_changed", apply); // neuer Snapshot bzw. Abruf beendet
  // Die Übersicht wird nach dem Füttern teils per AJAX neu aufgebaut; apply() ist idempotent.
  new MutationObserver(apply).observe(document.body, {childList: true, subtree: true});
}
function copyHungerPercentages() {
  if (!($("h3:contains('Formicarium')").length || $("h3:contains('Deine Formicarien')").length) || ($("h3:contains('einrichten')").length)) {return;}
//  $("div[id='shopitem']").css("width", 650);
  // genauen Wert aus dem Fortschrittsbalken-Skript hinter dem Span übernehmen
  var copyPercentage = function(span) {
    var m = /.*\s+([\d\.]+),/.exec(span.next().html() || "");
    var textNode = span.parent().get(0) && span.parent().get(0).childNodes[2];
    if (!m || !textNode) {return}
    var text = " "+parseFloat(m[1])+"%";
    if (textNode.nodeValue != text) {textNode.nodeValue = text;}
  };
  var copyAll = function() {
    $("div[id='shopitem']:contains('Larven')").each(function(i, e) {
      var div = $(this);
      copyPercentage(div.find("span[id^='sugarhunger']"));
      copyPercentage(div.find("span[id^='proteinhunger']"));
    });
  };
  copyAll();
  // Beim Füttern per Button lädt die Seite den Block per AJAX neu (gerundete Prozente),
  // daher nach jeder DOM-Änderung erneut anwenden.
  new MutationObserver(copyAll).observe(document.body, {childList: true, subtree: true});
}
function enableKeyNavi() {
  if (!$("h3:contains('Formicarium')").length || ($("h3:contains('einrichten')").length)) {return;}
  $(document).keypress(function(e) {
    var link;
    if (e.which==110 || e.which==101) { //next
      link = $("a:contains('chstes')").attr('href');
    } else if (e.which==118 || e.which==113) { //prev
      link = $("a:contains('voriges')").attr('href');
    } else if (e.which==122) { //feed sugar
      ebaCaptureFoodFromPage();
      ebaFeedNote($("select[name='foodid']").eq(0).parent());
      $("select[name='foodid']").eq(0).parent().submit();
    } else if (e.which==112) { //feed protein
      ebaCaptureFoodFromPage();
      ebaFeedNote($("select[name='foodid']").eq(1).parent());
      $("select[name='foodid']").eq(1).parent().submit();
    }
    if (link!=null) window.location.href = link;
  });
}
// Profilseite profil.php?id=N: aktuelle ID oder null
function ebaProfileId() {
  if (!/\/profil\.php$/.test(window.location.pathname)) { return null; }
  var m = /[?&]id=(\d+)/.exec(window.location.search);
  return m ? parseInt(m[1], 10) : null;
}
// Links "vorherige ID" / "nächste ID" links und rechts neben dem Spielernamen (nur Navigation, keine Abrufe).
// Beschriftung mit (Q)/(E) nur, wenn die Tasten-Option aktiv ist.
function ebaProfileNav() {
  var id = ebaProfileId();
  if (id === null) { return; }
  var h2 = $("#text h2").first();
  if (!h2.length || $(".eba-prof-nav").length) { return; }
  var keys = !!GM_getValue("eba_enable_profile_hotkeys", false);
  var go = function(n) { return "profil.php?id=" + n; };
  var st = "style='font-size:1.15em;white-space:nowrap'";
  var prev = id > 1 ? "<a class='eba-prof-prev' " + st + " href='" + go(id - 1) + "'>&larr; " + (keys ? "(Q) " : "") + "vorherige ID</a>" : "";
  var next = "<a class='eba-prof-next' " + st + " href='" + go(id + 1) + "'>n&auml;chste ID " + (keys ? "(E) " : "") + "&rarr;</a>";
  var box = $("<div class='eba-prof-nav' style='display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:0.4em 1.5em'></div>");
  h2.before(box);
  box.append(prev).append(h2).append(next);
  h2.css("margin", "0.3em 0");
}
// Entwickler-Werkzeug: auf profil.php?id=N mit Q / E zu N-1 / N+1 blättern (nur Navigation, keine Abrufe)
function ebaProfileHotkeys() {
  var id = ebaProfileId();
  if (id === null) { return; }
  var go = function(n) { return "profil.php?id=" + n; };
  $(document).on("keydown", function(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) { return; }
    var t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select" || (t && (t.isContentEditable || t.contentEditable === "true"))) { return; }
    var k = (e.key || "").toLowerCase(), n = 0;
    if (k === "q") { n = id - 1; } else if (k === "e") { n = id + 1; } else { return; }
    if (n < 1) { return; }
    window.location.href = go(n);
  });
}
function processSingleFormicariumView() {
  if (!$("h3:contains('Formicarium')").length || ($("h3:contains('einrichten')").length)) {return}
  //move food table
  var moveFoodTable = function() {
    var foodTable = $("div[id='shopitem'] b:contains('Futter') ~ div[id='text'] > table.liste");
    // nur verschieben, wenn noch ein Formular dahinter steht (verhindert Endlosschleife mit dem Observer)
    if (foodTable.nextAll("form").length) {
      foodTable.appendTo(foodTable.parent());
    }
  };
  moveFoodTable();
  // Beim Füttern per Button lädt die Seite den Futter-Block per AJAX neu (Originalreihenfolge),
  // daher nach jeder DOM-Änderung erneut anwenden.
  new MutationObserver(moveFoodTable).observe(document.body, {childList: true, subtree: true});
}
// Schlüssel der gemerkten Menge/Preis-Vorgabe eines Artikels. Mit Server-Präfix,
// weil der Spielermarkt je Server andere Spieler und Preise hat. Das frühere
// Präfix eba_enable_* war irreführend - es ist kein Optionsschalter.
function shopPriceKey(item) { return "eba_shop_remember_price_" + srvKey() + item; }
function rememberShopPrices() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  //remember price
  $("#shopitem form").on("submit", function(e){
    var text = $("#shopitem option:selected").text();
    text = text.substring(0, text.indexOf(" ("));
    var amount = $("#shopitem input[name='amount']").val();
    var price = $("#shopitem input[name='price_cent']").val().replace(",", ".");
    GM_setValue(shopPriceKey(text), amount+"|"+price);
  });
  //use price
  $("#shopitem select").on("change", function(e){
    var text = $("#shopitem option:selected").text();
    text = text.substring(0, text.indexOf(" ("));
    var values = GM_getValue(shopPriceKey(text), "1|1.00").split("|");
    var amount = values[0];
    var price = values[1];
    if (!$("#shopitem input[name='amount']").length) {
      $("#shopitem input[name='price_cent']").val(parseFloat(price).toFixed(2).toString().replace(".", ","));
    } else {
      $("#shopitem input[name='amount']").val(amount);
      $("#shopitem input[name='amount']").off(".open_eba").on("keyup.open_eba", function(e) {
        var a = parseFloat($("#shopitem input[name='amount']").val());
        var r = (parseFloat(price) * a / parseFloat(amount)).toFixed(2).toString().replace(".", ",");
        $("#shopitem input[name='price_cent']").val(r);
      });
      $("#shopitem input[name='amount']").keyup();
    }
  });
  $("#shopitem select").change();
}
function foodMoveForm() {
  if (!$("h3:contains('Futtertierzucht')").length) {return}
  if($("#shopitem > table").parent().last().text() != "neue Futtertierzucht einrichten") {return}
  $("#shopitem > table").parent().last().insertBefore($("#shopitem > table").parent().first()).css({"margin-bottom":"7px"});
}
function formiMoveForm() {
  if (!$("h3:contains('Deine Formicarien')").length) {return}
  if($("#shopitem > table").parent().last().text() != "neues Formicarium einrichten") {return}
  $("#shopitem > table").parent().last().insertBefore($("#shopitem > table").parent().first()).css({"margin-bottom":"7px"});
}
function shopMoveForm() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  $("#shopitem").insertBefore($("table.liste")).css({"margin-bottom":"7px"});
}
function enableShopFilter() {
  if (!$("center b:contains('Kleinanzeigen')").length){return}
  var filters = $.grep(GM_getValue("eba_shopfilter", "").split("\n"), function(e,i){
    return e.length;
  });
  var trs = $("table.liste").first().find("tr").slice(1);
  trs.each(function() {
    var tr = $(this);
    var tds = $(this).children();
    var trTxt = tds.first().text() + ";" + tds.last().prev().text();
    $.each(filters, function(i,f) {
      if (trTxt.indexOf(f)>=0) {
        tr.remove();
      }
    });
  });
}
function enableMessageFilter() {
  if(!$("h3:contains('Private Nachrichten :')").length){return}
  var filters = $.grep(GM_getValue("eba_shopfilter", "").split("\n"), function(e,i){
    return e.length;
  });
  var trs = $("table.liste").first().find("tr").slice(1);
  trs.each(function() {
    var tr = $(this);
    var tds = $(this).children();
    var trTxt = tds.first().next().text();
    $.each(filters, function(i,f) {
      if (trTxt.indexOf(f)>=0) {
        tr.remove();
      }
    });
  });
}
function shopSeparator() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  var last = "Name";
  $("table.liste").find("tr").each(function() {
    var text = $(this).children().first().text();
    if (text!=last) {
      last = text;
      $(this).children().css({"padding-top":2, "border-top":"1px solid #3CAC56"});
    }
  });
}
function shopMoveSelection() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  $("#shopitem select").on("change", function(e){
    var text = $("#shopitem option:selected").text();
    text = text.substring(0, text.indexOf("(")-1);
    var trs = $("table.liste").find("tr");
    trs.filter(function(i){
      return $(this).html().indexOf(">"+text)>0;
    }).insertAfter(trs.eq(0));
  });
  $("#shopitem select").change();
}
function sortStock() {
  if (!$("h3:contains('Dein Lager')").length) {return}
  var table = $("table.liste").eq(3);
  var rows = table.find("tr");
  var header = rows.first();
  //header.append("<td class='liste'><b>Anzahl</b></td>");
  //header.find("td").first().css("min-width", "");

  var data = new Object();
  var regexp = /<td class="liste">(.*)<\/td><td class="liste"><center>(.*)<\/center><\/td>/;
  rows.slice(1).each(function(){
    var html = $(this).html();
    var result = regexp.exec(html);
    var key = result[1]+":"+result[2];
    if (typeof(data[key])==="undefined") {
      data[key]=1;
    } else {
      data[key]++;
    }
  });

  var results = new Array();
  $.each(data, function(k,v){
    var result = new Object();
    var values=k.split(":");
    result.kind=values[0];
    result.amount=values[1];
    results.push(result);
  });

  var items = ["Mini Arena", "kleines Formicarium", "mittleres Formicarium", "großes Formicarium", "mittlere Anlage", "große Anlage",
               "riesige Anlage", "kleines Nest", "mittleres Nest", "großes Nest", "mittleres YTong Nest", "großes YTong Nest", "riesiges Ytong Nest"];

  var html = "";
  for(i = 0; i < items.length; i++){
    var idx = -1;
    for (j = 0; j < results.length; j++) {
      if (results[j].kind === items[i]) {
        idx = j;
        break;
      }
    }
    if(idx != -1){
      html += "<tr class=color1><td class=liste>"+results[idx].kind+"</td><td class=liste><center>"+results[idx].amount+"</center></td></tr>";
    }
  }

  // fast variant like with the dropboxes
  // table.empty();//400
  var t = table.get(0); var ct = t.cloneNode(false); t.parentNode.replaceChild(ct, t);table=$(ct);//6

  rows = table.append(header).append(html).find("tr").slice(1);
  rows.filter(":odd").addClass("color2");
  rows.filter(":even").addClass("color1");
}

function processStock() {
  if (!$("h3:contains('Dein Lager')").length) {return}
  var table = $("table.liste").first();
  var rows = table.find("tr");
  var header = rows.first();
  header.append("<td class='liste'><b>Anzahl</b></td>");
  header.find("td").first().css("min-width", "");

  var data = new Object();
  //<td class="liste">Myrmecia chrysogaster</td><td class="liste"><center>1</center></td><td class="liste"><center>0</center></td><td class="liste"><center>Reagenzglas</center></td>
  var regexp = /<td class="liste">(.*)<\/td><td class="liste"><center>(.*)<\/center><\/td><td class="liste"><center>(.*)<\/center><\/td><td class="liste"><center>(.*)<\/center><\/td>/;
  rows.slice(1).each(function(){
    var html = $(this).html();
    var result = regexp.exec(html);
    var key = result[1]+":"+result[2]+":"+result[3]+":"+result[4];
    if (typeof(data[key])==="undefined") {
      data[key]=1;
    } else {
      data[key]++;
    }
  });

  var results = new Array();
  $.each(data, function(k,v){
    var result = new Object();
    var values=k.split(":");
    result.kind=values[0];
    result.queens=values[1];
    result.ants=values[2];
    result.nest=values[3];
    result.count=v;
    results.push(result);
  });

  results.sort(function(a,b){
    if (a.kind > b.kind) return 1;
    if (a.kind < b.kind) return -1;
    var diff = a.queens - b.queens;
    if (diff!=0) return diff;
    diff = a.ants - b.ants;
    if (diff!=0) return diff;
    return (a.nest > b.nest)? 1 : -1;
  });

  // fast variant like with the dropboxes
  // table.empty();//400
  var t = table.get(0); var ct = t.cloneNode(false); t.parentNode.replaceChild(ct, t);table=$(ct);//6

  var html = "";
  $.each(results, function(i,e){
    html +=
      "<tr><td class='liste'>"+e.kind+"</td>"+
      "<td class='liste'><center>"+e.queens+"</center></td>"+
      "<td class='liste'><center>"+e.ants+"</center></td>"+
      "<td class='liste'><center>"+e.nest+"</center></td>"+
      "<td class='liste'><center>"+e.count+"</center></td></tr>";
  });
  rows = table.append(header).append(html).find("tr").slice(1);
  rows.filter(":odd").addClass("color2");
  rows.filter(":even").addClass("color1");
}
function sortAndFilterOptions() {
  $("select.dropdown").each(function (index){
    var select = $(this);
    var data = new Object();

    var options = select.find("option").each(function(){
      var key = this.text;
      if (typeof(data[key])==="undefined") {
        data[key]=[1, this.value];
      } else {
        data[key][0]++;
      }
    });

    var results = new Array();
    $.each(data, function(k,v){
      var result = new Object();
      result.text=k;
      result.val=v[1];
      result.count=v[0];
      results.push(result);
    });

    results.sort(function(a,b) {
      if (a.text.toUpperCase() > b.text.toUpperCase()) return 1;
      if (a.text.toUpperCase() < b.text.toUpperCase()) return -1;
      return 0;
    });

    var html = "";
    $.each(results, function(i,e){
      html += "<option value='"+e.val+"'>"+e.text;
      if (e.count>1) {
        html += " ("+e.count+"x)";
      }
      html += "</option>";
    });

    // various possibilities with significant different runtimes
    // var newSelect = $(this.cloneNode(false));select.replaceWith(newSelect);select = newSelect;//20
    var cs = this.cloneNode(false); this.parentNode.replaceChild(cs, this);select=$(cs);//2
    // this.innerHTML = "";//150
    // select.empty();//220
    // select.html("");//150
    // options.remove();//300

    select.append(html);

    //select the last active item
    // Mit Server-Präfix: die Auswahllisten unterscheiden sich je Server.
    var key = "eba_saved_state_"+srvKey()+select.attr("name")+"_"+index;
    var last = GM_getValue(key, "null");
    var opt = null;
    do {
      opt = select.find("option:contains('"+last+"')");
      last = last.substring(0, last.length-1);
    } while(opt.length==0 && last.length>0);
    opt.prop("selected", true);

    //remember selections
    select.on("change", function(){
      var text = select.find("option:selected").text();
      GM_setValue(key, text);
    });
  });
}
function shopFilterList() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  var result = /subcat=(\d)/.exec(document.location.href);
  var subcat = result==null? 0: result[1];
  if (subcat==0) {return}

  //store subcat in form URLs because otherwise it is not available after post
  $("form").each(function (){
    this.action += "?subcat="+subcat;
  });
  var inMisc = $("#shopitem").find("h3:contains('Sonstiges')").length;
  $("select.dropdown option").each(function (i, o) {
    var text = o.text.substring(0, o.text.indexOf("(")-1);
    if (inMisc) {
      var isFood = true;
      $.each(nonfood, function(i, e) {
        if (text.indexOf(e)>=0) {
          isFood = false; return false;
        }
      });
      if ((isFood && subcat==2) || (!isFood && subcat==1)) {
        $(o).remove();
      }
    } else {
      if (antcat[text]!=subcat) {
        $(o).remove();
      }
    }
  });
}
function sumMultipleShopLines() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  var column = $("#shopitem").find("h3:contains('Sonstiges')").length?4:5;
  var trs = $("table.liste").first().find("tr").slice(1);
  var lookup = new Object();
  trs.each(function() {
    var tr = $(this);
    var trTxt = tr.text();
    if (typeof(lookup[trTxt])==="undefined") {
      lookup[trTxt]=[tr, new Array()];
    } else {
      lookup[trTxt][1].push(tr);
      tr.remove();
    }
  });
  var counter=0;
  $.each(lookup, function(k,v){
    if (v[1].length>0) {
      var id = "spread_"+(counter++);
      v[0].find("td").eq(column).prepend("<span>(<a href='javascript: void(0)' id='"+id+"'>"+(v[1].length+1)+"x</a>) </span>");
      $("#"+id).on("click", function(){
        v[0].after(v[1]);
        $(this).parent().remove();
      });
    }
  });
}
function filterAdditionalShopLines() {
  if (!$("center > b:contains('Kleinanzeigen')").length){return}
  var column = $("#shopitem").find("h3:contains('Sonstiges')").length?4:5;
  var trs = $("table.liste").first().find("tr").slice(1);
  var lookup = new Object();
  trs.each(function() {
    var tr = $(this);
    var tds = tr.find("td");
    var trTxt;
    if (column==4){
      trTxt = tds.eq(0).text()+tds.eq(1).text()+tds.eq(4).find("a").last().text();
    } else {
      trTxt = tds.eq(0).text()+tds.eq(1).text()+tds.eq(2).text()+tds.eq(3).text()+tds.eq(5).find("a").last().text();
    }
    if (typeof(lookup[trTxt])==="undefined") {
      lookup[trTxt]=[tr, new Array()];
    } else {
      lookup[trTxt][1].push(tr);
      tr.css("display", "none");
    }
  });
  var counter=0;
  $.each(lookup, function(k,v){
    if (v[1].length>0) {
      var id = "reinsert_"+(counter++);
      v[0].find("td").eq(column).find("a").last().before("<span>[<a href='javascript: void(0)' id='"+id+"'>+"+(v[1].length)+"</a>] </span>");
      $("#"+id).on("click", function(){
        $.each(v[1], function(i, e) {
          e.css("display", "");
        });
        $(this).parent().remove();
      });
    }
  });
}
function modifyGUI() {
  var sheet= document.styleSheets[0];
  sheet.insertRule('#shopmenucats a{padding:6px 4px 6px 4px; height:auto; margin:0}', sheet.cssRules.length);
  sheet.insertRule('#shopmenucats br{display:none}', sheet.cssRules.length);
  sheet.insertRule('div#text{margin-top:0;padding:5px}', sheet.cssRules.length);
  if ($("center > b:contains('Kleinanzeigen')").length) {
    //prevent wrapping of cells
    sheet.insertRule('table.liste { white-space: nowrap; }', sheet.cssRules.length);
  }
  //message in formis are #error elsewhere #message
  var message = $("#message,#error");
  //only if one found
  if (message) {
    $("center #error").unwrap(); //only error ist wraped in <center>
    //remove <br> surrounding message
    message.siblings("br").remove();
    //move message to status
    $("#status").append(message).css("position", "relative");
    message.css({"position":"absolute", "color":"white", "background":"#004E12", "bottom":10, "right":300, "width":300});
  }
}
function insertNote() {
  if (!$("#shopmenucats").length){return}
  // gleicher Breakpoint wie mobile.css (max-width: 959px)
  var mobile = window.matchMedia("(max-width: 959px)").matches;
  $("head").append("<style>" +
    "#eba_note{height:750px;width:100%;padding:0;border:1px solid #3aab54;box-sizing:border-box}" +
    "#eba_note_box summary{cursor:pointer}" +
    "@media screen and (max-width: 959px){#eba_note{height:150px}}" +
    "</style>");
  $("table.shop").first().parent().append(
    "<br><details id='eba_note_box'" + (mobile ? "" : " open") + ">" +
    "<summary>Notizen</summary>" +
    "<textarea id='eba_note'></textarea></details>");
  $("#eba_note").on("blur", function(){
    GM_setValue("eba_note", $(this).val());
  }).val(GM_getValue("eba_note", ""));
}
// Basiszeit für Endzeit-Anzeigen: Serverzeit, bzw. Ende der laufenden Aktion (Header-Countdown), falls vorhanden.
function ebaActionBaseTime() {
  var starttime = getServerNow(); // Serverzeit (echte Epoch)
  var to = $("#headercountdown span").text();
  if (to!="") {
    // "bis TT.MM.JJJJ HH:MM:SS" ist Berliner Wanduhr
    var result = /(\d+).(\d+).(\d+) (\d+):(\d+):(\d+)/.exec(to.substring(4));
    if (result) {
      starttime = ebaBerlinToEpoch(parseInt(result[3], 10), parseInt(result[2], 10), parseInt(result[1], 10),
        parseInt(result[4], 10), parseInt(result[5], 10), parseInt(result[6], 10));
    }
  }
  return starttime;
}
// Suchseiten (draussen.php cat=1/2): Endzeit hinter jede Dauer-Option schreiben ("8:00:00 → morgen 07:53").
function ebaSearchEndTimes() {
  var sels = $("form select[name=dauer]");
  if (!sels.length) { return; }
  var wd = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  var apply = function() {
    var base = getServerNow(); // immer ab Seitenaufruf/jetzt: es läuft nur eine Aktion, Einreihen gibt es nicht
    var today = ebaBerlinDay(base);
    sels.find("option").each(function() {
      var opt = $(this);
      var min = parseInt(opt.val(), 10);
      if (isNaN(min)) { return; }
      var orig = opt.attr("data-eba-orig");
      if (orig === undefined) { orig = opt.text(); opt.attr("data-eba-orig", orig); }
      var endMs = base + min * 60000, end = ebaBerlinParts(endMs);
      var days = ebaBerlinDay(endMs) - today;
      var day = days === 0 ? "heute" : days === 1 ? "morgen" : days === 2 ? "\u00fcbermorgen" : wd[end.wd];
      opt.text(orig + " \u2192 " + day + " " + ("0" + end.h).slice(-2) + ":" + ("0" + end.mi).slice(-2));
    });
  };
  apply();
  window.setInterval(apply, 60000);
}
// Suchorte (draussen.php?cat=1) -> Fundort-Schlüssel der Spielhilfe (Blatt Ameisen, Spalte Fundorte)
function ebaSearchPlaceKey(name) {
  var n = $.trim(name).toLowerCase();
  if (/mars/.test(n)) { return "Südamerika: Mars-Plateau"; }
  if (/kaiserstuhl/.test(n)) { return "Kaiserstuhl"; }
  if (/bulgarien|balkan/.test(n)) { return "Bulgarien"; }
  if (/frankreich|normandie/.test(n)) { return "Frankreich"; }
  if (/spanien|sierra/.test(n)) { return "Spanien"; }
  if (/orient|t\u00fcrkei|syrien/.test(n)) { return "Orient"; }
  if (/costa rica|corcovado/.test(n)) { return "Südamerika: Costa Rica"; }
  if (/s\u00fcd-ost|indonesi/.test(n)) { return "Süd-Ost Asien"; }
  if (/arizona/.test(n)) { return "Amerika: Arizona"; }
  if (/australien|down under/.test(n)) { return "Australien"; }
  if (n === "stadt") { return "Stadt"; }
  if (n === "wiese") { return "Wiese"; }
  if (n === "wald") { return "Wald"; }
  return null;
}
// Art -> Fundorte (ebaShAnts, Spielhilfe): { Fundort: [{ n: Art, shop: bool, hid: bool }] }, Reihenfolge nach Kategorie, dann Name
function ebaSearchSpeciesMap() {
  var map = {}, names = [];
  $.each(ebaShAnts, function(name) { names.push(name); });
  names.sort(function(a, b) { return ((antcat[a] || 0) - (antcat[b] || 0)) || (a < b ? -1 : a > b ? 1 : 0); });
  $.each(names, function(i, name) {
    $.each(String(ebaShAnts[name][2] || "").split(", "), function(j, place) {
      place = $.trim(place);
      if (!place) { return; }
      (map[place] = map[place] || []).push({ n: name, shop: shopPriceLimits[name] != null, hid: $.inArray(name, ebaShHidden) >= 0 });
    });
  });
  return map;
}
// Tooltip-Text für versteckte Arten (Suchorte-Zeile und Auswahl gesuchter Arten)
function ebaHiddenSpeciesTip() {
  return "versteckte Art. Diese Art wird im Lexikon erst angezeigt, nachdem man sie gefunden hat.";
}
// Gemeinsamer Tooltip im Stil der openEBA-Einstellungsseite (Spiel-CSS "a.tooltip"): Auslöser mit aufklappendem <span>.
// ebaTip(label, html, asHtml): label = Text des Auslösers, html = Inhalt (Text; mit asHtml=true HTML-String).
// Rückgabe: jQuery-Element (asHtml=true: HTML-String zum Einbetten, ohne Klick-Handler). Klick springt nicht nach oben.
function ebaTip(label, html, asHtml) {
  var a = $("<a class='tooltip' href='#'></a>").text(label).append($("<span></span>")[asHtml === true ? "html" : "text"](html));
  if (asHtml === true) { return a.prop("outerHTML"); }
  a.on("click", function(e) { e.preventDefault(); });
  return a;
}
// "Ameisen suchen": je Suchort eine Zeile "Findbare Arten: ..." zwischen Beschreibung und "Dauer:"
function ebaSearchSpecies() {
  if (location.pathname !== "/draussen.php") { return; }
  var map = ebaSearchSpeciesMap();
  $("form").each(function() {
    var form = $(this);
    if (form.find(".eba-species").length || !form.find("input[name=taketask]").length || form.find("input[name=cat]").val() !== "1") { return; }
    var key = ebaSearchPlaceKey(form.find("b").first().text()), list = key ? map[key] : null;
    if (!list || !list.length) { return; }
    var dauer = form.contents().filter(function() { return this.nodeType === 3 && /^\s*Dauer/.test(this.nodeValue); }).first();
    if (!dauer.length) { return; }
    var tip = ebaHiddenSpeciesTip();
    var part = function(shop) {
      var out = $("<span></span>");
      $.each($.grep(list, function(a) { return a.shop === shop; }), function(i, a) {
        out.append(i ? ", " : "", $("<span></span>").text(a.n).append(a.hid ? ebaTip("*", tip).addClass("eba-species-hid") : ""));
      });
      return out.contents().length ? out.contents() : null;
    };
    var el = $("<div class='eba-species' style='font-size:0.85em;margin:0 0 0.6em 0' title='Quelle: Community-Spielhilfe, nicht vom Spielbetreiber'><b>Findbare Arten:</b></div>");
    var line = function(label, nodes) {
      if (nodes) { el.append($("<div style='margin-left:1.2em'></div>").append($("<b></b>").text(label), " ", nodes)); }
    };
    line("auch im Shop:", part(true));
    line("nicht im Shop:", part(false));
    dauer.before(el);
  });
}
// Lexikon Futter (lexikon.php?cat=4): Zeile "Haltbarkeit" unter "Zersetzungsrate".
// Je Tick werden die Zersetzungsrate-Prozentpunkte abgezogen: Ticks = aufrunden(100 / Rate).
function ebaFoodLifeText(ticks, tickMin) {
  var m = ticks * tickMin, d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = Math.round(m % 60), t = [];
  if (d) { t.push(d + " T"); }
  if (h) { t.push(h + " h"); }
  if (mi) { t.push(mi + " min"); }
  return t.join(" ") || "0 h";
}
function ebaLexikonFoodLife() {
  if (!/lexikon\.php$/.test(location.pathname) || !/(^|[?&])cat=4(&|$)/.test(location.search)) { return; }
  var speed = isSpeedServer(), tickMin = getTickMinutes();
  $("div#shopitem table.liste").each(function() {
    var tbl = $(this);
    if (tbl.find(".eba-foodlife").length) { return; }
    var row = tbl.find("tr").filter(function() { return /^\s*Zersetzungsrate/.test($(this).find("td").first().text()); }).first();
    if (!row.length) { return; }
    var rate = parseFloat($.trim(row.find("td").last().text()).replace(",", ".").replace("%", ""));
    if (!(rate > 0)) { return; }
    var ticks = Math.ceil(Math.round(100 / rate * 1e6) / 1e6);
    var other = ebaFoodLifeText(ticks, speed ? 60 : 12);
    var tip = "100 % / " + String(rate).replace(".", ",") + " % je Tick = " + ticks + " Ticks; 1 Tick = " + tickMin + " min (" + (speed ? "Speedserver" : "Normalserver") + "). "
      + (speed ? "Normalserver" : "Speedserver") + ": " + other;
    var tr = $("<tr class='eba-foodlife'></tr>").addClass(row.hasClass("color1") ? "color2" : "color1").attr("title", tip);
    tr.append($("<td class='liste'></td>").text("Haltbarkeit: "))
      .append($("<td class='liste' style='text-align:right'></td>").text(ebaFoodLifeText(ticks, tickMin)));
    row.after(tr);
    // Zebra neu durchnummerieren (im Spiel sind mehrere Zeilen color1), Bezeichnung vereinheitlichen
    tbl.find("tr").each(function(i) { $(this).removeClass("color1 color2").addClass(i % 2 ? "color2" : "color1"); });
    tbl.find("td").filter(function() { return /^schon züchtbar/.test($(this).text()); }).each(function() {
      $(this).text($(this).text().replace(/^schon/, "Schon"));
    });
  });
}
// Spielhilfe-Link in der Seitenleiste jeder Seite (nicht auf lexikon.php, dort fügt enableSpielhilfe ihn ein)
function ebaSpielhilfeEverywhere() {
  if (/lexikon\.php$/.test(location.pathname) || !GM_getValue("eba_enable_spielhilfe", false)) { return; }
  // Im Shop gibt es zwei Blöcke mit id shopmenucats (Kategorien, dann Ankauf): ans Ende des letzten
  var host = $("div[id=shopmenucats]").last();
  if (!host.length) { host = $("#shopmenucats").first(); }
  if (!host.length || $("#eba_sh_start").length) { return; }
  host.append("<hr style='margin:6px 0'>").append("<a id='eba_sh_start' href='/lexikon.php#eba-spielhilfe'>openEBA: Spielhilfe</a>");
}
// Stundenlohn aus Lohn in Cent und Dauer in Sekunden (wie bisher bei den Angeboten: auf Cent abgeschnitten)
function ebaHourlyWage(cents, sec) { return parseFloat(parseInt(cents / (sec / 3600))) / 100; }
function ebaEndText(ms) {
  var weekday = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var end = ebaBerlinParts(ms);
  return " [Endet " + weekday[end.wd] + ", " + ("0" + end.h).slice(-2) + ":" + ("0" + end.mi).slice(-2) + "]";
}
// Feste Jobdauer in Sekunden aus der Spielhilfe (ebaShJobs, nach Jobname); Speedserver = 1/5; null = unbekannt
function ebaJobDuration(name) {
  var n = $.trim(name || "").toLowerCase(), found = null;
  var sec = function(j) {
    if (j[2] === "tick") { return getTickMinutes() * 60; }
    return typeof j[2] === "number" ? j[2] * 3600 / (isSpeedServer() ? 5 : 1) : null;
  };
  $.each(ebaShJobs, function(i, fam) {
    $.each(fam[1], function(k, j) {
      var s = sec(j);
      if (s === null) { return true; }
      if (found === null && n && (n.indexOf(fam[0].toLowerCase()) >= 0 || n.indexOf(j[0].toLowerCase()) >= 0)) { found = s; }
    });
  });
  return found;
}
// Laufende Aktion (internet.php: Startseite, Forschung, Arbeitsamt): "[Endet ...]" neben den Countdown,
// bei laufendem Job zusätzlich "[Stundenlohn ...]" hinter den Lohn.
function ebaRunningAction() {
  if (!/internet\.php$/.test(location.pathname)) { return; }
  var base = getServerNow(); // Restsekunden des taskcounter gelten ab Seitenaufruf
  $("form").each(function() {
    var form = $(this), tc = form.find("#taskc").first();
    if (!tc.length || form.find(".eba-runend").length) { return; }
    var rest = null;
    form.find("script").each(function() {
      var m = /taskcounter\(\s*(["'])taskc\1\s*,\s*(["'])(?:(?!\2)[^\\]|\\.)*\2\s*,\s*(\d+)/.exec(this.text || this.textContent || "");
      if (m) { rest = parseInt(m[3], 10); return false; }
    });
    if (rest === null) { return; }
    var end = $("<span class='eba-runend'></span>").text(ebaEndText(base + rest * 1000));
    tc.css("display", "inline").after(end);
    var next = end.nextAll("script").last();
    (next.length ? next : end).after("<br class='eba-runend-br'>");
    // Stundenlohn nur bei laufendem Job (Lohn statt Kosten)
    var lohn = form.contents().filter(function() { return this.nodeType === 3 && /Lohn:\s*[\d.]*\d,\d\d/.test(this.nodeValue); }).first();
    if (!lohn.length) { return; }
    var r = /Lohn:\s*([\d.]*\d),(\d\d)/.exec(lohn[0].nodeValue);
    var cents = parseInt(r[1].replace(/\./g, ""), 10) * 100 + parseInt(r[2], 10);
    var sec = ebaJobDuration(form.find("b").first().text());
    if (!(sec > 0)) { return; }
    lohn[0].nodeValue = lohn[0].nodeValue.replace(/\s*$/, "") + " [Stundenlohn " + ebaHourlyWage(cents, sec) + "] ";
  });
}
function processJobOffers() {
  ebaSearchEndTimes();
  ebaRunningAction();
  if(!($("h3:contains('Aktionen')").length || $("h3:contains('Forschung')").length || $("h3:contains('Arbeitsamt')").length)) {return}
  const weekday = new Array("Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag");
  //start from now
  //start from end of current if any, else from now
  var starttime = ebaActionBaseTime();
  $("form:contains('Dauer')").each(function() {
    var form = $(this);
    var nodes = form.contents().filter(function() {
      var result = this.nodeType === 3 && //text
        ((this.nodeValue.indexOf("Dauer")===0 && this.nextSibling!=null) || //starts with "Dauer", is not the current countdown
          this.nodeValue.indexOf(" Lohn")===0 || //starts with "Lohn"
          this.nodeValue.indexOf(" Kosten")===0); //starts with "Kosten"
      return result;
    }).get();
    if (nodes.length!=2) return true; //not found correctly => try next
    if (nodes[0].nodeValue.indexOf("[Endet")>=0) return true; //schon angereichert
    //duration nodes[0]
    var result = /(\d+):(\d+):(\d+)/.exec(nodes[0].nodeValue.substring(7));
    var sec = parseInt(result[1])*60*60 + parseInt(result[2])*60 + parseInt(result[3]);
    var end = ebaBerlinParts(starttime+sec*1000); // Anzeige in Berliner Zeit
    var target = " [Endet "+weekday[end.wd]+", ";
    if (end.h<10) target += "0";
    target += end.h + ":";
    if (end.mi<10) target += "0";
    target += end.mi + "]";
    nodes[0].nodeValue = nodes[0].nodeValue+target;
    //earnings nodes[1], only with "Lohn"
    if (nodes[1].nodeValue.indexOf(" Lohn")==0) {
      result = /(\d+),(\d+) /.exec(nodes[1].nodeValue.substring(6));
      var mon = parseInt(result[1])*100 + parseInt(result[2]);
      var hourly = parseFloat(parseInt((mon)/(sec/3600)))/100;
      nodes[1].nodeValue = nodes[1].nodeValue+" [Stundenlohn "+hourly+"]";
    }
  });
}
function statBeautify() {
  insertPointsDiff();
  if (!$("#shopmenu:contains('Statistik')").length){return}
  //insert diff if on total points
  var ownPoints=null;
  if ($("#shopmenucats a b:contains('Gesamtpunktzahl')").length) {
    ownPoints = parseInt(/<br>Punkte: (.*?)<br>/.exec($("div#status").html())[1].replace(/\./g, ""));
  }
  //format 1000000 => 1.000.000
  $("table.liste td").each(function() {
    var td = $(this);
    var text = td.text();
    if (/^\d{4,}$/.test(text)) {
      if (ownPoints!=null) {
        var diff = parseInt(text)-ownPoints;
        td.attr("title", ((diff>0? "+":"")+diff).replace(/(\d)(?=(\d\d\d)+(?!\d))/g, "$1."));
      }
      td.text(text.replace(/(\d)(?=(\d\d\d)+(?!\d))/g, "$1."));
    }
  });
}
function insertPointsDiff() {
  //determine current hours
  var hours = parseInt(getServerNow() / (1000*60*60));
  // Einmalige Umstellung der Stundenfenster von PC-Stunden auf Serverzeit-Stunden:
  // alte Fenster verwerfen (sie würden sonst bis zu ±14 h falsch verglichen); sie füllen sich neu.
  var winMark = "eba_points_" + srvKey() + "t";
  if (GM_getValue(winMark, "") !== "s") {
    $.each([1, 2], function(i, n) { GM_deleteValue(pointsWindowKey(n)); GM_deleteValue(hoursWindowKey(n)); });
    GM_setValue(winMark, "s");
  }
  //find current value
  //div#status => Punkte xxx => first group => remove points => parseInt
  var status = $("div#status");
  var result = /Punkte:\s*([\.\d]*)/.exec(status.html());
  if (result==null) {return;} //reoccuring error for some users
  var currentPoints = parseInt(result[1].replace(/\./g, ""));
  // Das Fenster liegt pro Server, sonst schiebt der Speedserver seine Punkte
  // in die Reihe des Normalservers und die Rate wird absurd (B2).
  var oldPoints1 = GM_getValue(pointsWindowKey(1), 0);
  var oldPoints2 = GM_getValue(pointsWindowKey(2), 0);
  var oldHours1 = GM_getValue(hoursWindowKey(1), 0);
  var oldHours2 = GM_getValue(hoursWindowKey(2), 0);

  if (hours>oldHours2) {
    //save new values and shift
    oldPoints1 = oldPoints2; GM_setValue(pointsWindowKey(1), oldPoints1);
    oldPoints2 = currentPoints; GM_setValue(pointsWindowKey(2), oldPoints2);
    oldHours1 = oldHours2; GM_setValue(hoursWindowKey(1), oldHours1);
    oldHours2 = hours; GM_setValue(hoursWindowKey(2), oldHours2);
  }
  var hourDiff = oldHours2 - oldHours1;
  var pointsDiff = oldPoints2 - oldPoints1;
  // Ohne zwei brauchbare Stützstellen gibt es keine Rate: hourDiff==0 ergäbe
  // Infinity, ein noch leeres Fenster (oldHours1==0) eine absurd kleine Rate.
  var title = (oldHours1 > 0 && hourDiff > 0) ? "+" + (pointsDiff / hourDiff).toFixed(1) : "+?";
  $("div#status img").attr("title", title);
}
function enableBookmarks() {
  if (!$("#shopmenucats").length) {return}
  var html = "<hr>";
  var bookmarks = $.grep(GM_getValue("eba_bookmarks", "").split("\n"), function(e,i){
    return e.length;
  });
  $.each(bookmarks, function(i, bm) {
    var tl = bm.split(";");
    html+="<a href='"+tl[1]+"'>"+tl[0]+"</a>";
  });
  $("#shopmenucats").append(html);
}
// Gespeicherte Werte löschen. onlyThisServer=true entfernt nur die Werte, die
// den Präfix des aktuellen Servers tragen; Optionen, Filter und Notizen bleiben
// stehen, weil sie bewusst für beide Server gelten.
function resetStoredValues(onlyThisServer) {
  var removed = 0;
  $.each(GM_listValues(), function(i, k) {
    if (onlyThisServer && keyServer(k) !== srvKey()) { return; }
    GM_deleteValue(k);
    removed++;
  });
  return removed;
}
// ---------------------------------------------------------------------------
// Kolonie umziehen: Historie einer alten Spiel-ID in die neue ID übernehmen
//
// Wer eine Kolonie ins Lager räumt, verliert die Brut (Eier/Larven/Puppen = 0),
// und beim Wiederaufstellen vergibt das Spiel eine neue ID. Arbeiterinnen und
// Königinnen bleiben gleich. Die Historie der kleineren (alten) ID wird hier mit den
// normalen Merge-Funktionen in die größere (neue) ID verschmolzen; die kleinere ID wird vergessen.
// ---------------------------------------------------------------------------
function ebaColonyFmtTime(ms) { return formatStatTime(ms); }
// Kurzbeschreibung einer Historie für Auswahllisten
function ebaColonyDescribe(id) {
  var rows = ebaFormiRows(id);
  var s = "ID " + id + " (" + (ebaFormiKind(id) || "?") + ")";
  if (!rows.length) { return s + ", keine Zeilen"; }
  var last = rows[0];
  $.each(rows, function(i, r) { if (r.t > last.t) { last = r; } });
  return s + ", " + rows.length + " Zeilen, letzter Stand " + ebaColonyFmtTime(last.t)
    + ": " + (last.queens == null ? "?" : last.queens) + " Kön., " + (last.ants == null ? "?" : last.ants) + " Arb.";
}
// Reihenfolge: Es wird immer die kleinere (ältere) ID vergessen und die größere (neuere) behalten,
// gleich in welcher Reihenfolge die IDs eingegeben werden. Rückgabe {oldId, newId} oder null.
function ebaColonyOrder(a, b) {
  a = $.trim("" + a); b = $.trim("" + b);
  if (!/^\d+$/.test(a) || !/^\d+$/.test(b) || a === b) { return null; }
  return parseInt(a, 10) < parseInt(b, 10) ? { oldId: a, newId: b } : { oldId: b, newId: a };
}
// Prüfung ohne Schreibzugriff. Die Eingaben dürfen vertauscht sein: alt = kleinere ID, neu = größere ID.
// Rückgabe {errors:[], warnings:[], infos:[], canMerge, needConfirm}
function ebaColonyCheck(idA, idB) {
  var res = { errors: [], warnings: [], infos: [], canMerge: false, needConfirm: false };
  var ord = ebaColonyOrder(idA, idB);
  if (!/^\d+$/.test($.trim("" + idA)) || !/^\d+$/.test($.trim("" + idB))) { res.errors.push("Bitte zwei numerische IDs angeben."); return res; }
  if (!ord) { res.errors.push("Die beiden IDs sind gleich."); return res; }
  var oldId = ord.oldId, newId = ord.newId;
  res.infos.push("Behalten: " + newId + " (neu, größere ID). Vergessen: " + oldId + " (alt, kleinere ID).");
  var ro = ebaFormiRows(oldId), rn = ebaFormiRows(newId);
  if (!ro.length) { res.errors.push("Zur kleineren ID " + oldId + " gibt es auf diesem Server keine Historie."); }
  if (!rn.length) { res.errors.push("Zur größeren ID " + newId + " gibt es auf diesem Server keine Historie."); }
  if (res.errors.length) { return res; }
  var ko = ebaFormiKind(oldId), kn = ebaFormiKind(newId);
  if (ko !== kn) {
    res.errors.push("Verschiedene Art: kleinere ID \"" + ko + "\", größere ID \"" + kn + "\". Das ist keine Umstellung derselben Kolonie, Zusammenführen nicht möglich.");
    return res;
  }
  var oldFirst = ro[0], oldLast = ro[0], newFirst = rn[0], newLast = rn[0];
  $.each(ro, function(i, r) { if (r.t > oldLast.t) { oldLast = r; } if (r.t < oldFirst.t) { oldFirst = r; } });
  $.each(rn, function(i, r) { if (r.t > newLast.t) { newLast = r; } if (r.t < newFirst.t) { newFirst = r; } });
  var brood = function(r) { return (r.eggs || 0) + "/" + (r.larvae || 0) + "/" + (r.cocoons || 0); };
  res.infos.push("Art: " + ko + " (gleich).");
  res.infos.push("Alt: " + ro.length + " Zeilen, letzter Stand " + ebaColonyFmtTime(oldLast.t) + ": "
    + oldLast.queens + " Königinnen, " + oldLast.ants + " Arbeiterinnen, Brut " + brood(oldLast) + ".");
  res.infos.push("Neu: " + rn.length + " Zeilen, erster Stand " + ebaColonyFmtTime(newFirst.t) + ": "
    + newFirst.queens + " Königinnen, " + newFirst.ants + " Arbeiterinnen, Brut " + brood(newFirst) + ".");
  if (oldLast.ants !== newFirst.ants) {
    res.warnings.push("Arbeiterinnenzahl weicht ab: alt " + oldLast.ants + ", neu " + newFirst.ants + ". Möglicherweise nicht dieselbe Kolonie!");
  }
  if (oldLast.queens !== newFirst.queens) {
    res.warnings.push("Königinnenzahl weicht ab: alt " + oldLast.queens + ", neu " + newFirst.queens + ". Möglicherweise nicht dieselbe Kolonie!");
  }
  if (oldLast.t >= newFirst.t) {
    res.warnings.push("Zeitliche Überlappung: die alte Historie endet (" + ebaColonyFmtTime(oldLast.t) + ") nicht vor dem Beginn der neuen ("
      + ebaColonyFmtTime(newFirst.t) + "). Je Tick bleibt nur eine Zeile.");
  }
  res.infos.push("Hinweis: Beim Einlagern wird die Brut auf 0 gesetzt, ein Sprung der Brut auf 0 am Übergang ist normal.");
  res.infos.push("Ergebnis: höchstens " + (ro.length + rn.length) + " Zeilen von " + ebaColonyFmtTime(Math.min(oldFirst.t, newFirst.t))
    + " bis " + ebaColonyFmtTime(Math.max(oldLast.t, newLast.t)) + ".");
  res.canMerge = true;
  res.needConfirm = res.warnings.length > 0;
  return res;
}
// Zusammenführen. Rückgabe Text fürs Ergebnisfeld. Wirft bei Prüffehlern.
// Die kleinere ID wird danach immer vergessen (wie der "Vergessen"-Knopf), die größere behalten.
function ebaColonyMerge(idA, idB, confirmed) {
  var chk = ebaColonyCheck(idA, idB);
  if (!chk.canMerge) { throw new Error(chk.errors.join(" ")); }
  var ord = ebaColonyOrder(idA, idB), oldId = ord.oldId, newId = ord.newId;
  if (chk.needConfirm && !confirmed) { throw new Error("Warnungen müssen bestätigt werden (\"trotzdem zusammenführen\")."); }
  var sk = srvKey();
  var kOldF = "eba_statistic_" + sk + oldId, kNewF = "eba_statistic_" + sk + newId;
  var kOldFood = "eba_food_" + sk + oldId, kNewFood = "eba_food_" + sk + newId;
  var mergedF = mergeFormiHistory(GM_getValue(kOldF, ""), GM_getValue(kNewF, ""));
  if (!mergedF) { throw new Error("Verschmelzen ergab eine leere Reihe, nichts geändert."); }
  GM_setValue(kNewF, mergedF);
  var oldFood = GM_getValue(kOldFood, ""), newFood = GM_getValue(kNewFood, "");
  var foodTxt = "";
  var keys = [kNewF];
  if (oldFood || newFood) {
    var mergedFood = mergeFoodHistory(oldFood, newFood);
    GM_setValue(kNewFood, mergedFood);
    keys.push(kNewFood);
    foodTxt = " Futter-Historie: " + (mergedFood ? mergedFood.split("\n").length : 0) + " Zeilen.";
  }
  // Die neue Reihe muss beim nächsten WebDAV-Lauf hoch: die Länge im Merkzustand
  // ungültig machen (davDirty() vergleicht gegen die gespeicherte Länge).
  $.each(keys, function(i, k) { davSetState(k, davState(k).etag, -1); });
  if (ebaFormiMarkLoad()[oldId] && !ebaFormiMarkLoad()[newId]) { ebaFormiMarkSet(newId, ebaFormiMarkLoad()[oldId]); } // Markierung auf die behaltene ID
  ebaForgetFormi(oldId); // lokal löschen, WebDAV-Zustand und Lösch-Marker im Index wie beim Vergessen-Knopf
  var delTxt = " Die kleinere ID " + oldId + " wurde vergessen.";
  return "Zusammengeführt: " + oldId + " (vergessen) -> " + newId + " (behalten), " + ebaFormiRows(newId).length + " Zeilen unter der größeren ID." + foodTxt + delTxt
    + " Die behaltene Reihe wird beim nächsten WebDAV-Abgleich hochgeladen. Die Datei der vergessenen ID bleibt auf dem Server, wird aber "
    + "von allen Geräten nicht mehr abgeglichen. Andere Geräte behalten ihre lokale Reihe der kleineren ID, bis sie dort vergessen wird.";
}
function colonyConfigHTML() {
  var h = "<br><b>Kolonie umziehen / Historien zusammenf&uuml;hren</b>";
  h += "<div style='font-size:0.9em'>Nach dem Einlagern und Wiederaufstellen einer Kolonie vergibt das Spiel eine neue, h&ouml;here ID. "
     + "Hier werden zwei Historien zusammengef&uuml;hrt: die <b>gr&ouml;&szlig;ere ID wird behalten</b>, "
     + "die <b>kleinere ID wird danach vergessen</b> (wie mit dem Vergessen-Knopf). Die Reihenfolge der Eingabe ist egal.</div>";
  h += "Kolonie A <input type='text' id='eba_colony_old' size='8'> <select id='eba_colony_oldsel'></select><br>";
  h += "Kolonie B <input type='text' id='eba_colony_new' size='8'> <select id='eba_colony_newsel'></select><br>";
  h += "<div><button id='eba_colony_check' type='button'>Pr&uuml;fen</button> ";
  h += "<button id='eba_colony_go' type='button' disabled>Zusammenf&uuml;hren</button></div>";
  h += "<div id='eba_colony_confirmbox' style='display:none;color:#a00'><label><input type='checkbox' id='eba_colony_force'>trotzdem zusammenf&uuml;hren</label></div>";
  h += "<div id='eba_colony_out' style='font-size:0.9em;white-space:pre-wrap'></div>";
  return h;
}
function colonyConfigBind() {
  var reset = function() {
    $("#eba_colony_go").prop("disabled", true);
    $("#eba_colony_confirmbox").hide();
    $("#eba_colony_force").prop("checked", false);
  };
  var fill = function(sel, input) {
    sel.empty().append($("<option>").val("").text("(Auswahl)"));
    $.each(ebaFormiIds(), function(i, id) { sel.append($("<option>").val(id).text(ebaColonyDescribe(id))); });
    sel.on("change", function() { if ($(this).val()) { input.val($(this).val()); } reset(); });
  };
  fill($("#eba_colony_oldsel"), $("#eba_colony_old"));
  fill($("#eba_colony_newsel"), $("#eba_colony_new"));
  $("#eba_colony_old, #eba_colony_new").on("input", reset);
  $("#eba_colony_check").on("click", function() {
    var c = ebaColonyCheck($("#eba_colony_old").val(), $("#eba_colony_new").val());
    var t = [];
    $.each(c.errors, function(i, s) { t.push("FEHLER: " + s); });
    $.each(c.warnings, function(i, s) { t.push("WARNUNG: " + s); });
    $.each(c.infos, function(i, s) { t.push(s); });
    $("#eba_colony_out").text(t.join("\n"));
    reset();
    $("#eba_colony_go").prop("disabled", !c.canMerge);
    if (c.canMerge && c.needConfirm) { $("#eba_colony_confirmbox").show(); }
  });
  $("#eba_colony_go").on("click", function() {
    try {
      $("#eba_colony_out").text(ebaColonyMerge($("#eba_colony_old").val(), $("#eba_colony_new").val(),
        $("#eba_colony_force").prop("checked")));
      reset();
    } catch (err) {
      $("#eba_colony_out").text("Fehler: " + err.message);
    }
  });
}
function enableConfig() {
  if (!$("#shopmenu:contains('Statistik')").length) {return}
  //$("#shopmenucats").append("<a href='/stats.php?limitplayers=14'>14-Tage-Statistik</a>");
  $("#shopmenucats").append("<hr><a id='eba_config_start' href='javascript:void(0)'>openEBA</a>");
  ebaPlaceVerlaufLink();
  $("#eba_config_start").on("click", function(e) {
    if($("#eba_config_cancel").length) {
      return;
    }
    var mainArea = $("td[width='700px']");
    //show config
    mainArea.empty();
    var configHTML = "<div id='shopitem'>";
    configHTML += "<h3 id='eba_version' style='margin:0 0 0.8em 0;padding-bottom:0.3em;border-bottom:1px solid #bbb;font-weight:bold;color:#555'>openEBA Version " + ebaShE(ebaScriptVersion()) + "</h3>";
    $.each(configItems, function(k, v) {
      configHTML += (EBA_CONFIG_SUB[k] ? "<span style='display:inline-block;width:1.6em'></span>" : "") + "<input type='checkbox' id='"+k+"'>"+v[1];
      if (v[2]) {
        configHTML+= " (" + ebaTip("Mehr Info", v[2], true) + ")";
      }
      configHTML+="<br>";
      if (k === "eba_enable_search_wanted") { configHTML += ebaSearchWantedConfigHTML(); }
    });
    configHTML += "<br>Kleinanzeigen- bzw. Nachrichten-Filter (ein Suchbegriff pro Zeile)<br><textarea id='eba_shopfilter' style='height:100px;width:90%'></textarea>";
    configHTML += "<br>Bookmarks in der Form <i>Text;Link</i><br><textarea id='eba_bookmarks' style='height:100px;width:90%'></textarea>";
    configHTML += "<br>Itemfilter für die linke Leiste (ein Begriff pro Zeile)<br><textarea id='eba_stock_items' style='height:100px;width:90%'></textarea>";
    // Datensicherung/Umzug: Export erzeugt JSON, Import verschmilzt Zeitreihen
    configHTML += "<br>Daten-Export/Import (JSON)<br><textarea id='eba_io' style='height:100px;width:90%'></textarea>";
    configHTML += "<div><button id='eba_io_export' type='button'>Exportieren</button> ";
    configHTML += "<button id='eba_io_import' type='button'>Importieren</button> ";
    configHTML += "<label><input type='checkbox' id='eba_io_only_srv'>nur dieser Server</label> ";
    configHTML += "<span id='eba_io_info'></span></div>";
    configHTML += "<div id='eba_io_usage' style='font-size:0.9em'></div>";
    configHTML += davConfigHTML();
    configHTML += colonyConfigHTML();
    configHTML += "<div style='text-align:right;'><button id='eba_config_reset_srv' type='button'>Nur die Daten dieses Servers l&ouml;schen</button> ";
    configHTML += "<button id='eba_config_reset' type='button'>Alle gespeicherten Daten l&ouml;schen</button></div>";
    configHTML += "</div>";
    mainArea.append(configHTML);

    //init config with current values
    $.each(configItems, function(k) {
      $("#"+k).prop("checked", ebaOptionOn(k)).change(function() {
        GM_setValue(k, $("#"+k).prop("checked"));
        // Abhängigkeit: "überall" setzt "im Lexikon" voraus
        var on = $("#"+k).prop("checked"), a = "eba_enable_spielhilfe", b = "eba_enable_spielhilfe_everywhere";
        if (k === b && on && !$("#"+a).prop("checked")) { $("#"+a).prop("checked", true); GM_setValue(a, true); }
        if (k === a && !on && $("#"+b).prop("checked")) { $("#"+b).prop("checked", false); GM_setValue(b, false); }
      });
    });
    $("#eba_shopfilter").val(GM_getValue("eba_shopfilter", "")).on("blur", function() {
      GM_setValue("eba_shopfilter", $("#eba_shopfilter").val());
    });
    $("#eba_bookmarks").val(GM_getValue("eba_bookmarks", "")).on("blur", function() {
      GM_setValue("eba_bookmarks", $("#eba_bookmarks").val());
    });
    $("#eba_stock_items").val(GM_getValue("eba_stock_items", "")).on("blur", function() {
      GM_setValue("eba_stock_items", $("#eba_stock_items").val());
    });
    //Export/Import und Speicherverbrauch
    var showUsage = function() {
      var u = historyStorageInfo();
      $("#eba_io_usage").text("Gespeichert: " + Math.round(u.chars / 1024) + " kB in "
        + u.series + " Zeitreihen mit " + u.lines + " Messzeilen (beide Server, Schema "
        + GM_getValue(schemaKey(), 0) + ", Grenze je Reihe " + EBA_HIST_MAX_LINES + " Zeilen).");
    };
    showUsage();
    $("#eba_io_export").on("click", function(e) {
      // Standard ist das Voll-Backup über beide Server; der Haken schränkt auf
      // den aktuellen Server ein (Optionen und Filter sind immer dabei).
      var only = $("#eba_io_only_srv").prop("checked");
      $("#eba_io").val(exportHistoryJSON(only)).select();
      $("#eba_io_info").text(only
        ? "Exportiert: nur " + srvName(srvKey()) + " - jetzt kopieren."
        : "Exportiert: beide Server - jetzt kopieren.");
    });
    $("#eba_io_import").on("click", function(e) {
      if (!window.confirm("Import: Zeitreihen werden mit den vorhandenen Daten verschmolzen, Optionen und Filter werden ersetzt. Fortfahren?")) { return; }
      try {
        $("#eba_io_info").text(importHistoryJSON($("#eba_io").val()));
        showUsage();
      } catch (err) {
        $("#eba_io_info").text("Fehler: " + err.message);
      }
    });
    ebaSearchWantedConfigBind();
    davConfigBind();
    colonyConfigBind();
    //Reset: beide Varianten fragen vorher nach, weil hier Monate an Historie hängen
    $("#eba_config_reset").on("click", function(e) {
      if (!window.confirm("ALLE gespeicherten openEBA-Daten werden unwiderruflich gelöscht - "
        + "und zwar für ALLE Server (Normal, Speed), weil der Speicher "
        + "für alle eatenbyants.de-Adressen derselbe ist.\n\n"
        + "Betroffen sind sämtliche Historien (Formicarien, Futter, Geld, Punkte, "
        + "Ticklänge, Suchen) sowie alle Optionen, Filter, Bookmarks und Notizen.\n\n"
        + "Tipp: Vorher exportieren. Für nur einen Server gibt es den Knopf links daneben.\n\n"
        + "Wirklich alles löschen?")) { return; }
      resetStoredValues(false);
      window.location.href = window.location.href.replace(/\?.*/, '');
    });
    $("#eba_config_reset_srv").on("click", function(e) {
      if (!window.confirm("Es werden nur die Daten des aktuellen Servers ("
        + srvName(srvKey()) + ", " + location.hostname + ") gelöscht: dessen Historien "
        + "für Formicarien, Futter, Geld, Punkte, Ticklänge und Suchen.\n\n"
        + "Der andere Server behält seine Historie. Optionen, Filter, Bookmarks und "
        + "Notizen bleiben ebenfalls erhalten, weil sie für beide Server gelten.\n\n"
        + "Wirklich die Daten von " + srvName(srvKey()) + " löschen?")) { return; }
      resetStoredValues(true);
      window.location.href = window.location.href.replace(/\?.*/, '');
    });
  });
}
// Nach einer Idee von Fabian Schlieper (http://www.fabi.me/)
function randInt(from, to) { return from + Math.floor(Math.random() * (to - from)); }
function initSnow(){
  var header = $("#header").css("position", "relative");
  var bl = 22;
  var bt = 20;
  var br = bl + 590;
  var bb = bt + 140;

  var fonts  = ['Arial Black', 'Arial Narrow', 'Times', 'Comic Sans MS'];
  var colors = ['#AAAACC','#DDDDFF','#CCCCDD','#F3F3F3','#F0FFFF'];
  var flakesHTML=""; for (var i = 0; i < 30; i++) { flakesHTML+='<span class="snowflake">*</span>'; }
  header.append(flakesHTML);
  $("span.snowflake").each(function (i, flake){
    $(flake).css({
      position: "absolute",
      zIndex: 99,
      fontFamily: fonts[randInt(0, fonts.length)],
      fontSize: randInt(10, 22),
      color: colors[randInt(0, colors.length)],
      left: randInt(bl, br),
      top: randInt(bt, bb),
      marginLeft: 0
    });
  });
  window.setInterval(function() { return function() {
    $("span.snowflake").each(function (i, flake){
      var size = parseInt(flake.style.fontSize);
      var ym = Math.round(parseInt(flake.style.top) + 0.08 * size);
      var xm = Math.round(size * Math.sin(new Date().getTime()/(50*size)));
      if (ym > bb) {
        ym = bt;
      }
      flake.style.marginLeft = xm+"px";
      flake.style.top = ym+"px";
    });
  } }(), 50);
}

// ---------------------------------------------------------------------------
// Maximal erreichbare Punktzahl je Formicarium
//
// Belegt ist: Punkte sind linear in der Arbeiterinnenzahl. In der
// Spielhilfe-Excel steht in Spalte B die Formel PRODUCT(C,P), also
// Punkte = Arbeiterinnen * Pt/Arbeiterin. Daraus folgt für eine Kolonie mit
// mehr Arbeiterinnen als dem Einzelköniginnen-Maximum:
//   Punkte = Math.floor(Arbeiterinnen * p / a)
// Beide Operanden sind Ganzzahlen aus dem Blatt, deshalb genau diese Form und
// nicht arbeiterinnen * (p/a) -- sonst schlägt die Gleitkomma-Ungenauigkeit
// der Division durch.
//
// Polygynie (belegt durch den Polygynierechner, Blatt "Polygynie"; die Datei
// selbst ist nicht im Repo): Arbeiterinnen = H + (Gynen - 1) * Zuwachs, in der
// Excel-Formel if(len(Gynen), H + (Gynen-1) * I bzw. J, H). Also streng
// linear in der Königinnenzahl, ohne Deckel und ohne Höchstzahl an Königinnen.
// H = Arbeiterinnen bei einer Königin (= antmax.a), I = Zuwachs je weiterer
// Königin Normalserver (= pn), J = Speedserver (= ps). Je Art gibt es nur diese
// drei Werte; die Formel ist für alle Arten dieselbe. Bei Lasius fuliginosus und
// Cataglyphis velox steht der Speed-Zuwachs im Rechner als "---" (unbekannt,
// der Rechner selbst liefert dort #WERT!). Der Rechner kennt keine Punkte; die
// Punkte folgen aus der Spielhilfe (Spalte B = C * P, siehe oben). Das
// Nest-/Formicarium-Minimum des Rechners ist Arbeiterinnen * P/Nest bzw. * Pt/Formi
// und stimmt mit n/a bzw. f/a aus antmax überein; der Rechner markiert ab 75 %
// Belegung rot (Wachstum bremst). Monogyne Arten kommen im Rechner nicht vor.
// Ist der Zuwachs unbekannt (ps: null), erscheint ab zwei Königinnen ein
// Fragezeichen statt einer Zahl; geraten wird nie.
// ---------------------------------------------------------------------------

// Normalform eines Artnamens für den Fallback-Vergleich: klein geschrieben,
// Rand-Leerraum weg, Mehrfach-Leerraum zu einem Leerzeichen.
function ebaAntmaxNorm(s) {
  return ("" + s).replace(/^\s+|\s+$/g, "").toLowerCase().replace(/\s+/g, " ");
}

// Einmalig gebauter Index über die Normalformen. null = noch nicht gebaut.
var ebaAntmaxIndex = null;

// Eintrag aus antmax zu einem Artnamen aus dem DOM. Zuerst exakt (nur
// getrimmt), dann über die Normalform. Unbekannte Art -> null.
function ebaAntmaxLookup(kind) {
  if (typeof kind != "string") { return null; }
  var name = kind.replace(/^\s+|\s+$/g, "");
  if (Object.prototype.hasOwnProperty.call(antmax, name)) { return antmax[name]; }
  if (ebaAntmaxIndex == null) {
    ebaAntmaxIndex = {};
    for (var k in antmax) {
      if (Object.prototype.hasOwnProperty.call(antmax, k)) { ebaAntmaxIndex[ebaAntmaxNorm(k)] = antmax[k]; }
    }
  }
  var norm = ebaAntmaxNorm(name);
  if (Object.prototype.hasOwnProperty.call(ebaAntmaxIndex, norm)) { return ebaAntmaxIndex[norm]; }
  return null;
}

// Maximum einer Kolonie. speed ist bewusst ein Parameter und nicht intern
// isSpeedServer(), damit die Funktion ohne DOM und ohne location testbar ist.
// Rückgabe:
//   null                               Art nicht in antmax
//   {points, ants, poly, queens, grow, ratio, base, unknown}
//   points/ants == null bei unknown == true (unbekannter polygyner Zuwachs)
function ebaMaxPoints(kind, queens, speed) {
  var e = ebaAntmaxLookup(kind);
  if (!e) { return null; }
  var q = (isFinite(queens) && queens >= 1) ? Math.floor(queens) : 1;
  var ratio = e.p / e.a;
  // monogyn: harter Wert, weitere Königinnen ändern nichts
  if (!e.poly) {
    return { points: e.p, ants: e.a, poly: false, queens: q, grow: 0, ratio: ratio, base: e.a, unknown: false };
  }
  var z = speed ? e.ps : e.pn;
  if (z == null) {
    // Zuwachs in der Spielhilfe unbekannt ("???"). Bei genau einer Königin
    // ist das Maximum davon unabhängig und bleibt belegt.
    if (q > 1) {
      return { points: null, ants: null, poly: true, queens: q, grow: null, ratio: ratio, base: e.a, unknown: true };
    }
    return { points: e.p, ants: e.a, poly: true, queens: 1, grow: null, ratio: ratio, base: e.a, unknown: false };
  }
  var ants = e.a + (q - 1) * z;
  return { points: Math.floor(ants * e.p / e.a), ants: ants, poly: true, queens: q,
           grow: z, ratio: ratio, base: e.a, unknown: false };
}

// Tausenderpunkte, gleiches Idiom wie im Bestand (statBeautify/insertPointsDiff).
function ebaFmtInt(n) {
  return String(n).replace(/(\d)(?=(\d\d\d)+(?!\d))/g, "$1.");
}

// Dezimalzahl mit deutschem Komma, auf digits Stellen gerundet, ohne
// überflüssige Nullen.
function ebaFmtDec(x, digits) {
  var f = Math.pow(10, digits);
  return ("" + (Math.round(x * f) / f)).replace(".", ",");
}

// Prozent auf eine Nachkommastelle ABGESCHNITTEN, nicht gerundet: 99,96 % bleibt
// 99,9 %, 100 % erscheint erst bei erreichtem Maximum. Über dem Maximum ehrlich
// (z.B. 105,0 %). Der Epsilon fängt Gleitkomma-Fehler wie 29,999999 ab.
function ebaFmtPct(x) {
  return ("" + (Math.floor(x * 10 + 1e-6) / 10)).replace(".", ",");
}

// Element in der Punkte-Zelle, an das showMaxPoints() und showGrowthPercent()
// anhängen: das einzige Element-Kind (meist <center>), sonst die Zelle selbst,
// damit nichts in einem <img>/<a> landet. Nur vor dem ersten Anhängen aufrufen
// (danach wäre das eigene <span> das einzige Kind).
function ebaPointsHost(td) {
  var kids = td.children();
  return (kids.length == 1) ? kids.last() : td;
}

// Punktezuwachs eines Formicariums im letzten Tick aus der Formi-Statistik:
// Differenz der beiden jüngsten Zeilen. Liegt dazwischen mehr als ein Tick, ist es
// der Durchschnitt je Tick (avg = true). Ist der jüngste Tick schon abgeschlossen,
// aber (noch) nicht erfasst, zählt der aktuelle Punktestand der Seite als jüngste
// Zeile. null = zu wenige Daten.
function ebaPointsDelta(id, pagePoints) {
  var rows = [];
  $.each(ebaFormiRows(id), function(i, r) { if (r.points != null) { rows.push(r); } });
  if (!rows.length) { return null; }
  var tickMs = getTickMinutes() * 60000;
  var tk = getTickInfo();
  var last = rows[rows.length - 1];
  if (tk.done && isFinite(pagePoints) && last.t < tk.nowTick - 1000) {
    rows.push({t: tk.nowTick, points: pagePoints, time: formatStatTime(tk.nowTick)});
  }
  if (rows.length < 2) { return null; }
  var a = rows[rows.length - 2], b = rows[rows.length - 1];
  var ticks = Math.max(1, Math.round((b.t - a.t) / tickMs));
  var raw = (b.points - a.points) / ticks;
  var delta = (raw < 0 ? -1 : 1) * Math.round(Math.abs(raw));
  var when = (b.time || formatStatTime(b.t)).replace(/^(\d\d\.\d\d)\.\d{4}/, "$1.");
  return {delta: delta, ticks: ticks, avg: ticks > 1, when: when};
}

// Id des Formicariums: aus dem Hunger-Balken (Übersicht und Einzelansicht),
// sonst aus der Adresse der Einzelansicht.
function ebaColonyId(div) {
  var sp = div.find("span[id^='sugarhunger']").first();
  if (sp.length && /^\d+$/.test(sp.attr("id").substr(11))) { return sp.attr("id").substr(11); }
  var m = /[?&]id=(\d+)/.exec(location.search);
  return m ? m[1] : "";
}

// "+37" hinter Punkte/Maximum (vor der Prozentklammer), idempotent. Aufrufer
// ist showMaxPoints() und showGrowthPercent(), je nachdem, welche Option an ist.
function ebaShowPointsDelta(div, td, points) {
  if (td.find("span.eba_ptdelta").length) { return; }
  var id = ebaColonyId(div);
  if (!id) { return; }
  var d = ebaPointsDelta(id, points);
  if (!d) { return; }
  var txt = d.delta > 0 ? "+" + d.delta : (d.delta < 0 ? "−" + (-d.delta) : "±0");
  if (d.avg) { txt += "⌀"; }
  var color = d.delta > 0 ? "#6cc070" : (d.delta < 0 ? "#ff9a5c" : "#808080");
  var tip = d.avg ? "Punkte je Tick, Ø über " + d.ticks + " Ticks (bis " + d.when + ")"
                  : "Punkte im letzten Tick (" + d.when + ")";
  var span = $("<span class='eba_ptdelta' style='white-space:nowrap'></span>")
    .css("color", color).text(" " + txt).attr("title", tip);
  var g = td.find("span.eba_growth").first();
  var m = td.find("span.eba_maxpt").first();
  if (g.length) { g.before(span); } else if (m.length) { m.after(span); } else { ebaPointsHost(td).append(span); }
}

// Hinter den Punkten jedes Formicariums das Maximum anzeigen: "12.340 / 50.000".
// Die Prozentzahl steht absichtlich NICHT in der Spalte (zu schmal), sondern im
// Tooltip des eigenen <span>. Das Tooltip hängt am <span> und nicht am <td>,
// weil updateFormiStatistic() auf dem <td> schon die Punkte-Entwicklung pro
// Stunde als title setzt -- beide müssen nutzbar bleiben. Die eigene Punktzahl
// wird nicht umformatiert, damit parseInt(cells.eq(6).text()) dort unabhängig
// von der Reihenfolge der Features weiter funktioniert.
function showMaxPoints() {
  var overview = $("h3:contains('Deine Formicarien')").length > 0;
  if (!overview && (!$("h3:contains('Formicarium')").length || $("h3:contains('einrichten')").length)) { return; }
  var apply = function() {
  try {
    var speed = isSpeedServer();
    var srv = speed ? "Speedserver" : "Normalserver";
    var boxes = overview ? $("div[id='shopitem']:contains('Larven')") : $("div[data-formi='stats']");
    boxes.each(function(i, el) {
      try {
        var div = $(this);
        if (div.find("span.eba_maxpt").length) { return; } // schon angezeigt
        // Zellen über ihre Beschriftung lesen (Übersicht und Einzelansicht
        // haben unterschiedliche Reihenfolgen; die Einzelansicht hat keine Art-Zeile).
        var c = ebaColonyCells(div);
        if (!c["Punkte"] || !c["Arbeiterinnen"]) { return; }
        var kind = c["Art"] ? ("" + c["Art"].text()).replace(/^\s+|\s+$/g, "") : ebaDetailKind(div);
        if (!kind) { return; }
        var qRaw = c["Königinnen"] ? parseInt(("" + c["Königinnen"].text()).replace(/\./g, ""), 10) : NaN;
        var max = ebaMaxPoints(kind, qRaw, speed);
        if (!max) { return; } // Art nicht in antmax -> gar nichts anzeigen
        var ants = parseInt(("" + c["Arbeiterinnen"].text()).replace(/\./g, ""), 10);
        var points = parseInt(("" + c["Punkte"].text()).replace(/\./g, ""), 10);

        var tip = [];
        if (max.unknown) {
          tip.push("Polygyner Zuwachs für " + kind + " auf dem " + srv
                 + " ist in der Spielhilfe nicht bekannt (???).");
        } else {
          tip.push("max. " + ebaFmtInt(max.points) + " Punkte bei " + ebaFmtInt(max.ants) + " Arbeiterinnen");
          if (!max.poly) {
            tip.push("monogyn: " + ebaFmtInt(max.base) + " Arbeiterinnen, von der Königinnenzahl unabhängig");
          } else if (max.grow == null) {
            tip.push("1 Königin, polygyn. Der polygyne Zuwachs ist auf dem " + srv
                   + " in der Spielhilfe nicht bekannt (???), ab 2 Königinnen ist daher keine Rechnung möglich.");
          } else if (max.queens > 1) {
            tip.push(max.queens + " Königinnen, polygyn, " + srv + ": " + ebaFmtInt(max.base)
                   + " + " + (max.queens - 1) + " × " + ebaFmtInt(max.grow));
          } else {
            tip.push("1 Königin, polygyn, " + srv + ": je weitere Königin + "
                   + ebaFmtInt(max.grow) + " Arbeiterinnen");
          }
        }
        if (max.poly && !(isFinite(qRaw) && qRaw >= 1)) {
          tip.push("Königinnenzahl unklar, gerechnet mit 1");
        }
        var probe = [];
        if (!max.unknown && isFinite(points) && max.points > 0) {
          probe.push("aktuell " + ebaFmtPct(points / max.points * 100) + " %");
        }
        probe.push(ebaFmtDec(max.ratio, 3) + " Pt/Arbeiterin");
        if (probe.length) { tip.push(probe.join("  ·  ")); }

        // In das letzte Element-Kind der Punkte-Zelle hängen (meist <center>),
        // aber nur wenn es genau eines ist -- sonst in die Zelle selbst, damit
        // das <span> nicht in einem <img>/<a> landet.
        // Steht die Prozentklammer (showGrowthPercent) schon da, davor einsetzen.
        var td = c["Punkte"];
        var maxHtml = " <span class='eba_maxpt' style='color:#808080'>/ "
                    + (max.unknown ? "?" : max.points) + "</span>";
        var gSpan = td.find("span.eba_growth").first();
        if (gSpan.length) { gSpan.before(maxHtml); } else { ebaPointsHost(td).append(maxHtml); }
        // title per attr() statt inline, damit der Artname aus dem DOM nicht
        // escaped werden muss.
        div.find("span.eba_maxpt").last().attr("title", tip.join("\n"));
        ebaShowPointsDelta(div, td, points);
      } catch (err) {}
    });
  } catch (err) {}
  };
  apply();
  // Einzelansicht: wird nach dem Füttern per AJAX neu aufgebaut, apply() ist idempotent.
  if (!overview) { new MutationObserver(apply).observe(document.body, {childList: true, subtree: true}); }
}

// ---------------------------------------------------------------------------
// Auswachszustand der Kolonien in Prozent
//
// Arbeiterinnen / maximale Arbeiterinnen der Art. Das Maximum kommt aus
// ebaMaxPoints() und damit mit derselben Polygynie-Rechnung wie bei
// showMaxPoints() (Polygynierechner): bei polygynen Arten wächst es um
// (Königinnen - 1) * Zuwachs, bei unbekanntem Zuwachs und mehr als einer
// Königin gibt es kein Ergebnis.
//
// Platzbedarf: n bzw. f aus antmax gelten für a Arbeiterinnen, je Arbeiterin
// also n/a bzw. f/a. In ein Nest der Kapazität C passen damit C * a / n
// Arbeiterinnen. Die Brut ist NICHT eingerechnet, die Grenze ist daher eine
// obere Schranke. Gemessen am Spiel: Formicarium zählt nur Arbeiterinnen (Aphaenogaster
// 9996 Arb: 9996*0,3/15000 = 19,99 % = Spielwert 19,9), das Nest zählt Brut mit
// (Spielwert 27/28 % statt 20 %). Zwei Datenpunkte (Aphaenogaster, Temnothorax
// 131 Arb/9+11+9 Brut/Reagenzglas = "76% belegt") lassen mehrere Formeln zu, z.B.
// Larven+Puppen mit Arbeiterinnen-Gewicht oder alle Brut mit Faktor 0,75. Darum
// nutzt die Einzelansicht den vom Spiel gelieferten Wert (ebaGameSpace()).
// ---------------------------------------------------------------------------

// Wert-Zellen einer Kolonie über ihre Beschriftung ("Arbeiterinnen: " usw.),
// unabhängig von der Zeilenreihenfolge und von Übersicht/Einzelansicht.
// Zeilen mit verschachtelter Tabelle werden übergangen.
// Rückgabe: { "Arbeiterinnen": <td>, "Nest": <td>, ... }
function ebaColonyCells(root) {
  var map = {};
  root.find("tr").each(function() {
    var tr = $(this);
    if (tr.find("table").length) { return; }
    var tds = tr.children("td");
    if (tds.length < 2) { return; }
    var label = ("" + tds.eq(0).text()).split(":")[0].replace(/^\s+|\s+$/g, "");
    if (label && !Object.prototype.hasOwnProperty.call(map, label)) { map[label] = tds.eq(1); }
  });
  return map;
}

// Kapazität einer Behausung nach Namen aus der Übersicht. Beim Pilzzüchter
// steht unter "Nestbecken:" ein Formicarium, daher auch dort nachschlagen.
function ebaHousingCap(name, formiFirst) {
  var key = ebaAntmaxNorm(name);
  var a = formiFirst ? formiCapacity : nestCapacity;
  var b = formiFirst ? nestCapacity : formiCapacity;
  if (Object.prototype.hasOwnProperty.call(a, key)) { return a[key]; }
  if (Object.prototype.hasOwnProperty.call(b, key)) { return b[key]; }
  return null;
}

// Reine Rechnung ohne DOM. Rückgabe null bei unbekannter Art, sonst
// { max, percent (null = unbekannt), nestFit, formiFit, nestFit75, formiFit75, nestEst, limiting }.
// nestFit/formiFit: Arbeiterinnen, bei denen die Behausung voll ist (null =
// Behausung unbekannt); das Nest rechnet die Brut mit (ebaBrutRate, geschätzt),
// das Formicarium nicht. nestFit75/formiFit75: dasselbe für 75 % Belegung (ab
// da bremst das Wachstum). brood (optional): aktuelle Brut aus der Kolonie-Karte
// für nestEst. limiting: "Nest", "Formicarium" oder null, wenn die
// Behausung das Art-Maximum fasst (oder das Maximum unbekannt ist).
function ebaGrowth(kind, queens, workers, nestName, formiName, speed, brood) {
  var max = ebaMaxPoints(kind, queens, speed);
  if (!max) { return null; }
  var e = ebaAntmaxLookup(kind);
  var percent = (!max.unknown && isFinite(workers) && max.ants > 0) ? workers / max.ants * 100 : null;
  var nc = nestName ? ebaHousingCap(nestName, false) : null;
  var fc = formiName ? ebaHousingCap(formiName, true) : null;
  var br = ebaBrutRate(e), lim = EBA_NEST_BRAKE / 100;
  var nestFit = (nc != null && e.n > 0) ? Math.floor(nc * e.a / (e.n * (1 + br)) + 1e-9) : null;
  var formiFit = (fc != null && e.f > 0) ? Math.floor(fc * e.a / e.f + 1e-9) : null;
  var nestFit75 = (nc != null && e.n > 0) ? Math.floor(nc * lim * e.a / (e.n * (1 + br)) + 1e-9) : null;
  var formiFit75 = (fc != null && e.f > 0) ? Math.floor(fc * lim * e.a / e.f + 1e-9) : null;
  // Untere Schranke der Nestbelegung in %: nur Arbeiterinnen (Brut zählt im Spiel mit).
  var nestMin = (nc != null && e.n > 0 && isFinite(workers)) ? workers * e.n / (e.a * nc) * 100 : null;
  // Schätzung mit Brut: tatsächliche Brut der Karte, sonst Anteil br der Arbeiterinnen (Brut zählt mit Gewicht ~1).
  var units = isFinite(workers) ? workers + ((brood != null && isFinite(brood)) ? brood : workers * br) : null;
  var nestEst = (nc != null && e.n > 0 && units != null) ? units * e.n / (e.a * nc) * 100 : null;
  var limiting = null;
  if (!max.unknown) {
    var lim = max.ants;
    if (nestFit != null && nestFit < lim) { lim = nestFit; limiting = "Nest"; }
    if (formiFit != null && formiFit < lim) { lim = formiFit; limiting = "Formicarium"; }
  }
  return { max: max, percent: percent, nestFit: nestFit, formiFit: formiFit, nestFit75: nestFit75, formiFit75: formiFit75,
           limiting: limiting, nestMin: nestMin, nestEst: nestEst };
}

// Art aus dem Bildnamen, z.B. "img/ants/Lasius_niger9.jpg" -> "Lasius niger",
// "Acromyrmex_spec3.jpg" -> "Acromyrmex spec.", "Pheidole_pallidula_shop.jpg".
// Abgleich robust über ebaAntmaxLookup(); nicht gefunden -> "".
function ebaKindFromImg(div) {
  var src = div.find("img").first().attr("src") || "";
  var base = src.split("?")[0].split("/").pop().replace(/\.[A-Za-z]+$/, "");
  base = base.replace(/_shop$/i, "").replace(/\d+$/, "").replace(/_/g, " ").replace(/^\s+|\s+$/g, "");
  var cands = [base, base + ".", base.replace(/\s+shop$/i, "")];
  for (var i = 0; i < cands.length; i++) {
    if (cands[i] && ebaAntmaxLookup(cands[i])) { return cands[i]; }
  }
  return "";
}

// Art in der Einzelansicht: primär aus der Überschrift "Formicarium <Art>",
// weil manche Arten das Bild je Entwicklungsstufe wechseln; Bildname nur als
// Fallback. Nicht gefunden -> "".
function ebaDetailKind(div) {
  var h = "";
  $("h3").each(function() {
    var m = /^\s*Formicarium\s+(.+?)\s*$/.exec($(this).text());
    if (m && ebaAntmaxLookup(m[1])) { h = m[1]; return false; }
  });
  return h || ebaKindFromImg(div);
}

// Belegung, die die Einzelansicht selbst liefert: jsProgressBar($('spacenest'), 28, ...)
// bzw. $('spaceformi'). Der Wert steht nur in einem Skript. null = nicht vorhanden.
function ebaGameSpace() {
  var r = {nest: null, formi: null};
  $("script").each(function() {
    var t = this.text || this.textContent || "";
    var m = /\$\('space(nest|formi)'\)\s*,\s*([\d.]+)/.exec(t);
    if (m) { r[m[1]] = parseFloat(m[2]); }
  });
  return r;
}

// Wachstumsphasen laut Spielhilfe: Hauptwachstumsphase ~24-94 % der
// Koloniegröße. percent = unabgeschnittener Wert; 100 % gilt erst bei erreichtem
// Maximum (passend zu ebaFmtPct, das ebenfalls abschneidet). null = unbekannt.
function ebaGrowthPhase(percent) {
  if (percent == null || !isFinite(percent)) { return {name: "unbekannt", color: "#808080", bold: false}; }
  if (percent >= 100 - 1e-9) { return {name: "ausgewachsen", color: "#f2f7f2", bold: true}; }
  if (percent >= 94) { return {name: "Endphase, fast ausgewachsen (ab 94 %)", color: "#e6c35c", bold: false}; }
  if (percent >= 24) { return {name: "Hauptwachstumsphase (ca. 24-94 %)", color: "#9bd66b", bold: false}; }
  return {name: "Anlaufphase (unter 24 %)", color: "#8fb8d0", bold: false};
}

// Nest über 75 % Belegung bremst das Wachstum (Spielhilfe, Polygynierechner).
// Ob auch ein volles Formicarium bremst, ist nicht belegt; der Hinweis "über 75 %" im Tooltip gilt vorsichtshalber für beide.
var EBA_NEST_BRAKE = 75;

function ebaGrowthTip(g, kind, workers, nestLabel, nestName, formiName, srv, space) {
  var tip = [], max = g.max;
  if (max.unknown) {
    tip.push("Polygyner Zuwachs für " + kind + " auf dem " + srv + " ist in der Spielhilfe nicht bekannt (???).");
  } else {
    tip.push(ebaFmtInt(workers) + " von max. " + ebaFmtInt(max.ants) + " Arbeiterinnen"
           + (max.poly && max.queens > 1 ? " (" + max.queens + " Königinnen, polygyn)" : ""));
  }
  var part = function(label, name, fit, fit75, withBrood) {
    if (fit == null) { return; }
    var line = label + " (" + name + "): voll bei ca. " + ebaFmtInt(fit) + " Arbeiterinnen" + (fit75 != null ? " (75 % bei ca. " + ebaFmtInt(fit75) + ")" : "");
    if (!space && isFinite(workers) && fit > 0) { line += ", aktuell ca. " + ebaFmtPct(workers / fit * 100) + " %" + (withBrood ? " (Arbeiterinnen, Brut mit geschätztem Anteil)" : " (nur Arbeiterinnen)"); }
    if (!max.unknown && fit >= max.ants) { line += " (reicht für das Maximum)"; }
    tip.push(line);
  };
  part(nestLabel, nestName, g.nestFit, g.nestFit75, true);
  part("Formicarium", formiName, g.formiFit, g.formiFit75);
  var ph = ebaGrowthPhase(g.percent);
  if (g.percent != null) { tip.push("Phase: " + ph.name); }
  if (g.limiting) {
    var fit = g.limiting == "Nest" ? g.nestFit : g.formiFit;
    tip.push("Begrenzend: " + g.limiting + ". Ausgewachsen relativ zur Behausung: "
           + ebaFmtPct(workers / fit * 100) + " %");
  }
  if (space && (space.nest != null || space.formi != null)) {
    tip.push("Belegung laut Spiel: " + (space.nest != null ? nestLabel + " " + ebaFmtPct(space.nest) + " %" : "")
           + (space.nest != null && space.formi != null ? ", " : "")
           + (space.formi != null ? "Formicarium " + ebaFmtPct(space.formi) + " %" : ""));
  } else {
    tip.push("Hinweis: Das Spiel zählt im Nest die Brut mit (Formicarium nur Arbeiterinnen). Die Nestgrenzen sind mit einem aus Messungen geschätzten Brutanteil gerechnet. Exakte Belegung in der Einzelansicht.");
  }
  return tip.join("\n");
}

function showGrowthPercent() {
  var overview = $("h3:contains('Deine Formicarien')").length > 0;
  if (!overview && !$("h3:contains('Formicarium')").length) { return; }
  if ($("h3:contains('einrichten')").length) { return; }
  var apply = function() {
    try {
      var speed = isSpeedServer();
      var srv = speed ? "Speedserver" : "Normalserver";
      var boxes = overview ? $("div[id='shopitem']:contains('Larven')") : $("div[data-formi='stats']");
      boxes.each(function() {
        try {
          var div = $(this);
          if (div.find("span.eba_growth").length) { return; } // schon angezeigt, verhindert Endlosschleife mit dem Observer
          var c = ebaColonyCells(div);
          if (!c["Arbeiterinnen"]) { return; }
          var nestLabel = c["Nestbecken"] ? "Nestbecken" : "Nest";
          // Die Einzelansicht hat keine Art-Zeile: Art dann aus dem Bildnamen ableiten.
          var kind = c["Art"] ? ("" + c["Art"].text()).replace(/^\s+|\s+$/g, "") : ebaDetailKind(div);
          if (!kind) { return; }
          var workers = parseInt(("" + c["Arbeiterinnen"].text()).replace(/\./g, ""), 10);
          var qRaw = c["Königinnen"] ? parseInt(("" + c["Königinnen"].text()).replace(/\./g, ""), 10) : NaN;
          var nestName = c[nestLabel] ? $.trim(c[nestLabel].text()) : "";
          var formiName = c["Formicarium"] ? $.trim(c["Formicarium"].text()) : "";
          var cnt = function(l) { return c[l] ? parseInt(("" + c[l].text()).replace(/\./g, ""), 10) : NaN; };
          var brood = (isFinite(cnt("Eier")) && isFinite(cnt("Larven")) && isFinite(cnt("Puppen"))) ? cnt("Eier") + cnt("Larven") + cnt("Puppen") : null;
          var g = ebaGrowth(kind, qRaw, workers, nestName, formiName, speed, brood);
          if (!g || !isFinite(workers)) { return; } // Art nicht in antmax -> nichts anzeigen
          var txt = "(" + (g.percent == null ? "?" : ebaFmtPct(g.percent) + " %") + ")";
          var ph = ebaGrowthPhase(g.percent);
          var html = "<span class='eba_growth' style='color:" + ph.color + (ph.bold ? ";font-weight:bold" : "")
                   + ";white-space:nowrap'> " + txt;
          // Nestwarnung kompakt: nur ein Zeichen, Text im Tooltip. Einzelansicht mit
          // der Spiel-Belegung, Übersicht nur wenn schon die Arbeiterinnen allein
          // über der Grenze liegen (untere Schranke).
          var space = overview ? null : ebaGameSpace();
          var warnTip = "";
          if (space && space.nest != null) {
            if (space.nest > EBA_NEST_BRAKE) {
              warnTip = nestLabel + " ist laut Spiel zu " + ebaFmtPct(space.nest) + " % belegt (über 75 %): das bremst das Wachstum. Ein größeres Nest nutzen.";
            }
          } else if (!space && g.nestEst != null && g.nestEst > EBA_NEST_BRAKE) {
            warnTip = nestLabel + ": Arbeiterinnen und Brut belegen schätzungsweise " + ebaFmtPct(g.nestEst)
                    + " % (Brut " + (brood != null ? "laut Karte" : "mit geschätztem Anteil") + " eingerechnet, die Spielformel ist nicht bekannt). Über 75 % Belegung bremst das Wachstum. Ein größeres Nest nutzen.";
          }
          if (warnTip) { html += "<span class='eba_nestwarn' style='color:#ff9a5c;font-weight:normal'> &#9888;</span>"; }
          html += "</span>";
          // In die Punkte-Zelle, hinter die Max-Punkte (falls schon da).
          var td = c["Punkte"];
          if (!td) { return; }
          var mSpan = td.find("span.eba_maxpt").first();
          var pSpan = td.find("span.eba_ptdelta").first();
          if (pSpan.length) { pSpan.after(html); } else if (mSpan.length) { mSpan.after(html); } else { ebaPointsHost(td).append(html); }
          var gs = td.find("span.eba_growth").first();
          gs.attr("title", ebaGrowthTip(g, kind, workers, nestLabel, nestName, formiName, srv, space));
          if (warnTip) { gs.find("span.eba_nestwarn").attr("title", warnTip); }
          ebaShowPointsDelta(div, td, parseInt(("" + td.text()).replace(/\./g, ""), 10));
        } catch (err) {}
      });
    } catch (err) {}
  };
  apply();
  // Die Einzelansicht wird nach dem Füttern per AJAX neu aufgebaut, daher nach
  // jeder DOM-Änderung erneut anwenden. apply() ist idempotent.
  if (!overview) { new MutationObserver(apply).observe(document.body, {childList: true, subtree: true}); }
}

// ---------------------------------------------------------------------------
// Einzelansicht: höchstens nötiges Formicarium / Nest
//
// Unter "Formicarium wechseln" und "Nest wechseln" je eine dezente Zeile
// "höchstens nötig: <Vorschlag>" (Regalrechnung ebaShRegal() der Spielhilfe, bei
// polygynen Arten mit der Königinnenzahl der Kolonie hochgerechnet). ✓, wenn das
// aktuelle Formicarium bzw. Nest schon reicht. Unbekannte Art -> keine Zeile.
// ---------------------------------------------------------------------------

// Reine Rechnung ohne DOM. Rückgabe null bei unbekannter Art, sonst
// { key, g (ebaShRegal), q (Königinnen für die Rechnung), ants (max. Arbeiterinnen), note, polyNote, excel, alt }
function ebaMaxHabitatCalc(kind, queens, speed) {
  var key = null, nk = ebaAntmaxNorm(kind);
  $.each(ebaShAnts, function(k) { if (ebaAntmaxNorm(k) === nk) { key = k; return false; } });
  var e = key ? antmax[key] : null;
  if (!e) { return null; }
  var fac = 1, q = (isFinite(queens) && queens >= 1) ? Math.floor(queens) : null, note = "", ants = e.a;
  if (e.poly) {
    var mp = q != null ? ebaMaxPoints(key, q, speed) : null;
    if (mp && !mp.unknown && mp.ants > 0) { fac = mp.ants / e.a; ants = mp.ants; if (q === 1) { note = " (bei 1 Königin)"; } }
    else { note = " (für 1 Königin)"; q = 1; }
  }
  var g = ebaShRegal(key, fac);
  if (!g) { return null; }
  var a = ebaShAnts[key], excel = null;
  if (!g.formNest && !g.alt && ebaShNestIdx(a[1]) > ebaShNestIdx(g.nest)) { excel = a[1]; }
  return { key: key, g: g, q: q, ants: ants, poly: !!e.poly, note: note, excel: excel };
}

function showMaxHabitat() {
  if (!$("h3:contains('Formicarium')").length || $("h3:contains('einrichten')").length) { return; }
  var apply = function() {
    try {
      var forms = $("form").filter(function() { return $(this).find("input[name=action]").val() === "changeformi" || $(this).find("input[name=action]").val() === "changenest"; });
      if (!forms.length) { return; }
      var box = $("div[data-formi='stats']").first();
      var c = box.length ? ebaColonyCells(box) : {};
      var kind = c["Art"] ? $.trim(c["Art"].text()) : ebaDetailKind(box);
      if (!kind) { return; }
      var qRaw = c["Königinnen"] ? parseInt(("" + c["Königinnen"].text()).replace(/\./g, ""), 10) : NaN;
      var r = ebaMaxHabitatCalc(kind, qRaw, isSpeedServer());
      if (!r) { return; }
      var g = r.g;
      var nestCur = c["Nest"] ? $.trim(c["Nest"].text()) : "";
      var hazel = /haselnuss/i.test(nestCur); // Nest ist eine Haselnuss: dann gilt die Mini Arena als passend
      var multi = r.poly && isFinite(qRaw) && qRaw > 1;
      forms.each(function() {
        var form = $(this), isNest = form.find("input[name=action]").val() === "changenest";
        if (form.next(".eba_maxhab").length) { return; }
        var cur = $.trim(form.closest("td").find("b").first().text().replace(/^[^:]*:\s*/, ""));
        var formiFirst = !isNest || g.formNest;
        var name = isNest ? g.nest : g.form, extra = "";
        var need = isNest ? g.nestNeed : g.formNeed;
        var target = name; // Vorschlag, gegen den "größer als nötig" gemessen wird
        if (isNest && g.formNest) { extra = " (als Nestbecken)"; }
        if (g.alt) {
          if (isNest) { extra += " (oder Haselnuss)"; }
          else { extra += " (mit Haselnuss: " + g.alt.form + ")"; if (hazel) { target = g.alt.form; } }
        }
        if (isNest && r.excel) { extra += " (empfohlen: " + r.excel + ")"; }
        var cap = ebaHousingCap(cur, formiFirst), capTarget = ebaHousingCap(target, formiFirst);
        var occ = (cap != null && cap > 0) ? EBA_HAB_AT * need / cap * 100 : null; // Belegung bei 98 % der Höchstzahl in %
        var what = isNest ? g.nestWord : "Formicarium";
        var per = isNest ? g.perNest : g.perForm;
        var w75cur = (cap != null && per > 0) ? Math.floor(cap * EBA_NEST_BRAKE / 100 / per + 1e-9) : null; // ab so vielen Arbeiterinnen über 75 %
        var hint75 = " Über 75 % Belegung ab ca. " + ebaFmtInt(w75cur) + " Arbeiterinnen: laut Spiel wächst die Kolonie dann langsamer.";
        var sym = null; // {ch, color, tip}
        if (isNest && g.alt && /haselnuss/i.test(cur)) { sym = null; }
        else if (multi) {
          sym = { ch: "?", color: "#999", tip: "Bei mehreren K\u00F6niginnen h\u00E4ngt der Bedarf von ihrer Zahl ab. Vermutlich n\u00F6tig: " + name + " (gerechnet mit " + ebaFmtInt(Math.round(r.ants)) + " max. Arbeiterinnen" + (r.note ? r.note : " bei " + r.q + " K\u00F6niginnen") + ")." };
        } else if (cap != null && capTarget != null && cap < capTarget) {
          var why = occ > 100 ? " und reicht dann nicht mehr"
            : (isNest ? (g.lifted ? " (das gr\u00F6\u00DFere Formicarium braucht ein passendes Nest)" : "") : (g.pulled ? " (das gr\u00F6\u00DFere Nest braucht ein passendes Formicarium)" : ""));
          sym = { ch: "\u2191", color: "#6ab0f3", tip: "Dein " + what + " (" + cur + ") w\u00E4re bei 98 % der H\u00F6chstzahl zu " + ebaFmtPct(occ) + " % belegt" + why + ". Ein Upgrade auf " + target + " wird empfohlen." };
        } else if (cap != null && capTarget != null && cap > capTarget) {
          sym = { ch: "\u26A0", color: "#f2c230", tip: "Dein " + what + " (" + cur + ") ist gr\u00F6\u00DFer als n\u00F6tig (bei 98 % der H\u00F6chstzahl zu " + ebaFmtPct(occ) + " % belegt)" + (!isNest ? " und belegt unn\u00F6tig Regalpl\u00E4tze." : ".") };
        } else if (cap != null && occ > EBA_NEST_BRAKE) {
          sym = { ch: "75 %", color: "#999", tip: "Dein " + what + " (" + cur + ") passt, ist bei 98 % der H\u00F6chstzahl aber zu " + ebaFmtPct(occ) + " % belegt." + hint75 };
        }
        var reachTxt = isNest ? g.nestReach : g.formReach;
        var tip = what + " " + name + ": " + g.calc + "."
          + (r.poly ? " Polygyn: gerechnet mit " + ebaFmtInt(Math.round(r.ants)) + " max. Arbeiterinnen" + (r.note ? r.note : " bei " + r.q + " K\u00F6niginnen") + "." : "")
          + (cap != null ? " Aktuell: " + cur + " (Kapazit\u00E4t " + ebaFmtInt(cap) + ", Bedarf " + ebaFmtInt(Math.round(need)) + (isNest ? " mit Brut" : "") + ", bei 98 % der H\u00F6chstzahl " + ebaFmtPct(occ) + " % belegt)." : "")
          + (reachTxt ? " N\u00E4chstkleinere Stufe: " + reachTxt + "." : "")
          + (isNest && g.formNest && g.prevNest ? " Als Nestbecken w\u00E4re " + g.prevNest.name + " bei ca. " + ebaFmtInt(g.prevNest.w100) + " Arbeiterinnen (" + g.prevNest.pctMax + " % der H\u00F6chstzahl) voll." : "")
          + (isNest && g.formNest ? " Das Nestbecken belegt keine Regalpl\u00E4tze." : "")
          + ((isNest ? g.nestOcc : g.formOcc) > EBA_NEST_BRAKE ? " Hinweis: " + what + " " + name + " ist ab ca. " + ebaFmtInt(isNest ? g.nestW75 : g.formW75) + " Arbeiterinnen \u00FCber 75 % belegt, laut Spiel wächst die Kolonie dann langsamer." : "")
          + (isNest ? " Brut ca. " + ebaFmtInt(Math.round(g.brut * 100)) + " % der Arbeiterinnen eingerechnet (aus Messungen gesch\u00E4tzt)." : " Brut nicht eingerechnet (zählt im Formicarium nicht).");
        var el = $("<div class='eba_maxhab' style='font-size:0.8em;opacity:0.8;margin-top:0.3em'></div>").append($("<span></span>").text("h\u00F6chstens n\u00F6tig: " + name + extra + (r.note || "")));
        if (sym) { el.append(" ", $("<span class='eba_maxhab_sym' style='font-weight:bold'></span>").css("color", sym.color).append(ebaTip(sym.ch, sym.tip).css("color", sym.color))); if (sym.ch === "75 %") { el.find(".eba_maxhab_sym").css({"font-weight": "normal", "font-size": "0.9em"}); } }
        el.append(" ", ebaTip("Rechnung", tip));
        form.after(el);
      });
    } catch (err) {}
  };
  apply();
  // Die Einzelansicht wird nach dem Füttern per AJAX neu aufgebaut; apply() ist idempotent.
  new MutationObserver(apply).observe(document.body, {childList: true, subtree: true});
}

// ---------------------------------------------------------------------------
// Abgleich der Historien über WebDAV (z.B. Nextcloud)
//
// Wer auf mehreren Geräten spielt, erfasst auf jedem nur, was sein Tab
// mitbekommt. Der Abgleich legt jede Zeitreihe als eigene Datei in einen
// WebDAV-Ordner und verschmilzt sie mit den lokalen Daten:
//   <Ordner>/eba_hist_money.tsv, <Ordner>/eba_hist_speed_money.tsv,
//   <Ordner>/eba_statistic_17.tsv, <Ordner>/eba_food_17.tsv, ...
// Dateiname = Storage-Schlüssel, Inhalt = der rohe TSV-String. Die Trennung
// der Spielserver steckt schon im Schlüssel. Eine Datei pro Reihe hält die
// Konfliktfläche klein: kollidieren zwei Geräte, betrifft das genau eine Reihe.
//
// Grundsätze, die beim Ändern erhalten bleiben müssen:
// - Die lokalen Daten sind die Wahrheit, die Datei ist nur Austauschmedium.
//   Lokal wird ausschließlich in der Form GM_setValue(k, merge(lokal, remote))
//   geschrieben. Im ganzen Block gibt es kein GM_deleteValue und kein
//   unbedingtes GM_setValue auf einen Historien-Schlüssel.
// - Remote-Inhalt wird vollständig geprüft, bevor er verschmolzen wird
//   (davValidate): HTML statt Daten, fremde Kopfzeile, neueres Schema und
//   Zeitschlüssel außerhalb des plausiblen Bereichs (siehe ebaTimePlausible()).
// - Nur Zeitreihen werden abgeglichen (isHistoryKey()). Optionen, Filter,
//   Notizen und die Zugangsdaten selbst nie. Einzige Ausnahme, nur mit dem
//   Haken eba_dav_marks: Kolonie-Markierungen und gesuchte Arten (siehe ebaMarkKeys).
// - Der Merge ist kommutativ und kanonisch (siehe mergeSeries()). Deshalb
//   erkennt der Byte-Vergleich "nichts zu tun" und die Geräte erreichen einen
//   Fixpunkt. Der Zähler "PUTs ohne inhaltliche Änderung" macht sichtbar, wenn
//   das je nicht mehr stimmt.
// - Kompaktierung und Abgleich vertragen sich nicht: das Ausdünnen entfernt
//   Zeilen, das Verschmelzen bringt sie vom anderen Gerät zurück, endlos.
//   Bei aktiver Kompaktierung wird daher nicht abgeglichen.
//
// GM_xmlhttpRequest und NICHT fetch(): Nextcloud setzt auf den DAV-Endpunkten
// keine CORS-Header, ein fetch() mit Authorization scheitert am Preflight.
// GM_xmlhttpRequest läuft im Kontext des Skriptmanagers ohne Preflight. Für
// den fremden Host gibt es bewusst keine @connect-Zeile: Tampermonkey fragt
// beim ersten Zugriff nach und merkt sich die Freigabe pro Skript und Host.
// Damit diese Frage nicht im Hintergrund unbeantwortet hängt, läuft der
// automatische Abgleich erst, wenn auf diesem Gerät ein Verbindungstest
// geklappt hat (eba_dav_ok_ms).
// ---------------------------------------------------------------------------

var EBA_DAV_TIMEOUT = 20000;          // ms je Request
var EBA_DAV_AUTO_BUDGET = 6;          // höchstens so viele Requests pro automatischem Lauf
var EBA_DAV_AUTO_IDLE = 2;            // davon unveränderte Reihen im Rundlauf
var EBA_DAV_WARN_CHARS = 1048576;     // Größenwarnung je Datei (~1 MB)
var EBA_DAV_BACKOFF = [5, 15, 60];    // Minuten Wartezeit nach Netz- bzw. Serverfehlern
var EBA_DAV_STUCK_PAUSE = 900000;     // ms: so lange lässt der Auto-Lauf eine dauerhaft mit 412 scheiternde Reihe in Ruhe
var EBA_DAV_MAX_412 = 3;              // Wiederholungen bei konkurrierendem Schreiben
var EBA_DAV_NEW_BUDGET = 40;          // zusätzliche Requests pro Auto-Lauf, solange noch nie abgeglichene Reihen anstehen
var EBA_DAV_INV_INTERVAL = 1800000;   // ms: so selten fragt der Auto-Lauf das Server-Inventar neu ab
var EBA_DAV_IDX_MAX = 5000;           // Zeilen der Index-Datei, mehr werden verworfen

// ---------------------------------------------------------------------------
// Zeitbasis des Abgleichs: Serverzeit statt PC-Uhr
//
// davNow(): Sperren, Wartezeiten, Inventar-Zeitpunkt und Statuszeile. Diese
//   Werte bleiben im Browser (GM-Speicher), es zählt nur, dass alle Tabs
//   dieselbe Uhr benutzen: getServerNow().
// davStamp(): Zeitstempel der Lösch-Marker in der Index-Datei. Sie werden
//   zwischen Geräten verglichen (größerer gewinnt), brauchen also eine Uhr, die
//   auf allen Geräten gleich läuft - unabhängig von PC-Uhr UND PC-Zeitzone.
//   Das ist die echte Epoch der Serveruhr, also genau getServerNow() (bis
//   Version 33.8 rechnete davStamp() die damalige Wanduhr-Epoch hier selbst nach
//   Europe/Berlin um; das Ergebnis ist dasselbe). Damit liegt der Wert im selben
//   Bereich wie die PC-ms (Date.now()), die ältere Skriptversionen schreiben und
//   die schon im Index stehen; Unterschiede sind nur Fehler der PC-Uhr. Format
//   und Bedeutung der Index-Datei bleiben deshalb unverändert (ältere Parser
//   verwerfen Zeilen mit zusätzlichen Spalten und schreiben den Index ohne sie
//   zurück - eine Formatkennung würde zwischen alten und neuen Geräten hin- und
//   herkippen).
// Ältere Skriptversionen (oder Tabs, die seit dem Update nicht neu geladen
// wurden) schreiben Sperren und Wartezeiten noch in PC-Zeit. Damit eine
// falsch gehende PC-Uhr daraus keine Dauersperre macht, gelten solche Werte
// nur innerhalb ihres Zeitfensters, gemessen in beide Richtungen (davWithin,
// Obergrenze beim Backoff).
// ---------------------------------------------------------------------------
function davNow() { return getServerNow(); }
function davStamp() { return getServerNow(); }
// Liegt der gespeicherte Zeitpunkt t (davNow-ms) weniger als win ms entfernt?
// Auch nach vorn begrenzt: ein Wert weit in der Zukunft stammt von einer
// vorgehenden PC-Uhr und gilt als abgelaufen.
function davWithin(t, win) {
  t = parseInt(t, 10) || 0;
  return t > 0 && Math.abs(davNow() - t) < win;
}

// Schlüssel des Abgleichs selbst. Gelten für beide Server (ein Zugang für
// Normal- und Speedserver) und werden weder exportiert noch importiert:
// im Export stünde sonst das Passwort, und ein manipulierter Import könnte
// die Ziel-URL umbiegen.
function davIsOwnKey(k) { return k.indexOf("eba_dav_") === 0 || k.indexOf("eba_wdav_") === 0; }

// Zugangsdaten. Die URL wird auf einen abschließenden "/" normiert.
function davConf() {
  var url = $.trim(GM_getValue("eba_dav_url", ""));
  if (url && url.charAt(url.length - 1) !== "/") { url += "/"; }
  return { url: url, user: GM_getValue("eba_dav_user", ""), pass: GM_getValue("eba_dav_pass", "") };
}
function davConfigured() { var c = davConf(); return /^https?:\/\/[^\/]+/i.test(c.url) && c.user !== ""; }
function davFileUrl(key) { return davConf().url + key + ".tsv"; }

// Basic-Auth, UTF-8-sicher (btoa() allein scheitert an Umlauten).
function davAuth(user, pass) { return "Basic " + btoa(unescape(encodeURIComponent(user + ":" + pass))); }

// ETag aus den rohen Antwort-Headern. Header-Namen sind unabhaengig von der
// Schreibweise; das letzte Vorkommen gewinnt. Nextcloud liefert zusaetzlich
// OC-ETag mit dem unveraenderten Wert; den veraendern Proxys nicht (nginx macht
// beim Komprimieren aus dem ETag einen schwachen W/"...", Apache mod_deflate
// haengt "-gzip" an). Der Server vergleicht If-Match aber gegen den
// urspruenglichen Wert. Deshalb gilt OC-ETag, falls vorhanden, und jeder ETag
// wird auf den Kern ohne W/, Anfuehrungszeichen und -gzip reduziert und
// einheitlich in Anfuehrungszeichen gesetzt.
function davEtagCore(e) {
  return ("" + (e || "")).replace(/^\s+|\s+$/g, "").replace(/^W\//i, "").replace(/^"(.*)"$/, "$1").replace(/-gzip$/, "");
}
function davEtagNorm(e) { var c = davEtagCore(e); return c === "" ? "" : '"' + c + '"'; }
function davHdr(raw, name) {
  var re = new RegExp("^" + name + ":[ \\t]*(.*?)[ \\t]*$", "gim"), m, e = "";
  while ((m = re.exec(raw || "")) !== null) { e = m[1]; }
  return e;
}
function davParseEtag(raw) {
  var oc = davHdr(raw, "oc-etag");
  return davEtagNorm(oc !== "" ? oc : davHdr(raw, "etag"));
}

// Ein Request mit einheitlichem Ergebnis {ok, status, body, etag, err}.
function davRequest(method, url, body, headers, cb) {
  var c = davConf();
  // Cache-Control/nocache: eine zwischengespeicherte Antwort (samt altem ETag)
  // darf nie an die Stelle der aktuellen Datei treten.
  var h = { "Authorization": davAuth(c.user, c.pass), "Accept-Encoding": "identity",
            "Cache-Control": "no-cache", "Pragma": "no-cache" };
  for (var k in headers) { if (headers.hasOwnProperty(k)) { h[k] = headers[k]; } }
  if (method === "PUT") { h["Content-Type"] = "text/plain; charset=utf-8"; }
  var called = false;
  var done = function(res) { if (called) { return; } called = true; cb(res); };
  try {
    ebaBgXhr({
      method: method,
      url: url,
      headers: h,
      data: body,
      // ohne Cookies: sonst entscheidet Nextcloud womöglich über eine
      // Browsersitzung statt über die Basic-Auth, und der Fehler tritt nur
      // auf einem Gerät auf
      anonymous: true,
      nocache: true,
      timeout: EBA_DAV_TIMEOUT,
      overrideMimeType: "text/plain; charset=utf-8",
      onload: function(r) {
        done({ ok: r.status >= 200 && r.status < 300, status: r.status,
               body: r.responseText || "", etag: davParseEtag(r.responseHeaders), err: "",
               rawEtag: davHdr(r.responseHeaders, "etag"), rawOc: davHdr(r.responseHeaders, "oc-etag") });
      },
      onerror: function(r) { done({ ok: false, status: (r && r.status) || 0, body: "", etag: "", err: "network" }); },
      ontimeout: function() { done({ ok: false, status: 0, body: "", etag: "", err: "timeout" }); }
    }, "dav");
  } catch (err) {
    done({ ok: false, status: 0, body: "", etag: "", err: "exception: " + err.message });
  }
}

// Welche Merge-Funktion gehört zu einem Schlüssel? Gleiche Zuordnung wie im Import.
function davKind(key) {
  if (ebaIsCollKey(key) || ebaIsMarkKey(key)) { return "coll"; }
  if (key.indexOf("eba_rowdel_") === 0) { return "rowdel"; }
  if (key.indexOf("eba_statistic_") === 0) { return "formi"; }
  if (key.indexOf("eba_food_") === 0) { return "food"; }
  if (/_(foodsearch|antsearch)$/.test(key)) { return "search"; }
  if (/^eba_hist_(speed_)?(stock_(food|acc|nest|furn|ants)|shopprice)$/.test(key)) { return "stock"; }
  return "hist";
}
// Sammlung bereinigen: Zeilen mit unplausiblem Zeitstempel fliegen raus (Rückgabe kanonischer Text)
function ebaCollClean(text, states) {
  var d = ebaCollParseInto({}, text, states), good = {}, dropped = 0;
  for (var k in d) {
    if (!Object.prototype.hasOwnProperty.call(d, k)) { continue; }
    if (ebaTimePlausible(d[k].ts)) { good[k] = d[k]; } else { dropped++; }
  }
  return { text: ebaCollText(good), dropped: dropped };
}
function davMerge(key, a, b) {
  var r;
  switch (davKind(key)) {
    case "coll": return ebaCollMerge(a, b, ebaCollStates(key));
    case "rowdel": return ebaRowDelMerge(a, b);
    case "formi": r = mergeFormiHistory(a, b); break;
    case "food": r = mergeFoodHistory(a, b); break;
    case "search": r = mergeSeries(a, b, true, true); break;
    case "stock": r = mergeStockHistory(a, b); break;
    default: r = mergeSeries(a, b, true, false);
  }
  // Gelöschte Zeilen (Tombstones) kommen auch von anderen Geräten nicht zurück.
  return ebaRowDelFilter(key, r);
}

// Remote-Inhalt prüfen und filtern, ohne irgendetwas zu schreiben.
// Rückgabe {ok, text, dropped, newer, reason}. text enthält nur noch Zeilen
// mit plausiblem Zeitschlüssel; dropped zählt die verworfenen.
function davValidate(key, text) {
  var res = { ok: false, text: "", dropped: 0, newer: false, reason: "" };
  if (typeof text !== "string") { res.reason = "kein Text"; return res; }
  text = text.replace(/\r/g, "");
  if (text === "") { res.ok = true; return res; }
  if (/^\s*</.test(text)) { res.reason = "HTML statt Daten (Login-Seite oder Fehlerseite?)"; return res; }
  var kind = davKind(key);
  if (kind === "coll") {
    var hd = text.split("\n")[0];
    if (hd !== "eba_collection\t1") {
      res.newer = /^eba_collection\t\d+$/.test(hd) && parseInt(hd.split("\t")[1], 10) > 1;
      res.reason = res.newer ? "Sammlung in neuerem Format - bitte openEBA aktualisieren" : "keine Sammlung (Kopfzeile)";
      return res;
    }
    var cl = ebaCollClean(text, ebaCollStates(key));
    res.ok = true; res.dropped = cl.dropped; res.text = cl.text;
    return res;
  }
  if (kind === "rowdel") {
    if (text.split("\n")[0] !== "eba_rowdel\t1") { res.reason = "keine L\u00F6schliste oder neueres Format"; return res; }
    var pr = ebaRowDelParse(text);
    res.ok = true; res.dropped = pr.dropped; res.text = ebaRowDelText(pr.set);
    return res;
  }
  var lines = text.split("\n");
  var out = [], start = 0;
  if (kind === "formi") {
    var base = parseInt(lines[0], 10);
    if (isNaN(base) || !/^\d+\t/.test(lines[0]) || !ebaTimePlausible(base * 3600000)) {
      res.reason = "Kopfzeile ist keine Formicarien-Historie"; return res;
    }
    out.push(lines[0]); start = 1;
  } else if (kind !== "food") {
    var head = lines[0].split("\t");
    var name = key.substr(("eba_hist_" + (keyServer(key) || "")).length);
    var schema = parseInt(head[0], 10);
    if (isNaN(schema) || head[1] !== name) { res.reason = "Kopfzeile gehört nicht zu " + key; return res; }
    if (schema > EBA_HIST_FORMAT) {
      res.newer = true;
      res.reason = "Datei hat Schema " + schema + ", dieses Skript kennt nur " + EBA_HIST_FORMAT + " - bitte openEBA aktualisieren";
      return res;
    }
    out.push(lines[0]); start = 1;
  }
  for (var i = start; i < lines.length; i++) {
    var line = lines[i];
    if (!line) { continue; }
    if (kind === "search" && line.indexOf("H\t") === 0) { out.push(line); continue; }
    var t = parseFloat(line), ms;
    if (kind === "formi") { ms = (base + t) * 3600000; }
    else if (kind === "search") { ms = t; }
    else { ms = t * 60000; }
    if (isNaN(t) || !ebaTimePlausible(ms)) { res.dropped++; continue; }
    if (kind === "stock" && !/^\d+(\.\d+)?(\t[^\t=]+=\d+(\.\d+)?(\/\d+(\.\d+)?)?)*$/.test(line)) { res.dropped++; continue; }
    out.push(line);
  }
  res.ok = true;
  res.text = out.join("\n");
  return res;
}

// Ist eine lokale Reihe so lesbar, dass sie gefahrlos verschmolzen werden kann?
// Sonst bleibt sie unangetastet (mergeFormiHistory() würde bei unlesbarer
// Kopfzeile eine Seite verwerfen).
function davLocalReadable(key, text) {
  if (!text) { return true; }
  var kind = davKind(key);
  if (kind === "rowdel" || kind === "coll") { return true; }
  if (kind === "formi") { return !isNaN(parseInt(text, 10)); }
  if (kind === "food") { return true; }
  return !isNaN(parseInt(text, 10));
}

// Was hochgeladen wird: die verschmolzene Reihe ohne unplausible Zeilen, in
// kanonischer Form. Lokal bleiben solche Zeilen stehen (lokal ist die
// Wahrheit), aber remote kommen sie nie an - sonst würde jedes andere Gerät
// sie wieder herausfiltern und zurückschreiben, und die Geräte schaukelten sich
// gegenseitig hoch.
function davBody(key, merged) {
  var v = davValidate(key, merged);
  return v.ok ? davMerge(key, v.text, "") : null;
}

// Eine Reihe mit dem Remote-Stand verschmelzen. Schreibt lokal nur, wenn sich
// etwas ändert, und dann in der Form GM_setValue(k, merge(lokal, remote)).
// Der Name syncMergeOne ist in mergeFormiHistory() referenziert.
// Rückgabe {ok, local, body, dropped, newer, reason, changed}
function syncMergeOne(key, remoteText) {
  var res = { ok: false, local: "", body: null, dropped: 0, newer: false, reason: "", changed: false };
  var v = davValidate(key, remoteText);
  res.dropped = v.dropped; res.newer = v.newer;
  if (!v.ok) { res.reason = v.reason; return res; }
  if (ebaIsMarkKey(key)) { ebaMarkReconcile(key); } // lokale Markierungen erst in den Zustand übernehmen
  var mine = GM_getValue(key, "");
  if (typeof mine !== "string") { res.reason = "lokaler Wert ist kein Text"; return res; }
  if (!davLocalReadable(key, mine)) { res.reason = "lokale Reihe unlesbar, wird nicht angefasst"; return res; }
  var merged = davMerge(key, mine, v.text);
  var body = davBody(key, merged);
  if (body === null) { res.reason = "verschmolzene Reihe ungültig"; return res; }
  if (merged !== mine) { GM_setValue(key, merged); res.changed = true; }
  if (ebaIsMarkKey(key)) { ebaMarkApply(key, merged); } // Zustand in die Markierungsdaten der Seite zurückschreiben
  // Neue Tombstones von einem anderen Gerät: lokale Reihen sofort bereinigen
  if (res.changed && davKind(key) === "rowdel") { ebaRowDelApplyAll(); }
  res.ok = true; res.local = merged; res.body = body;
  return res;
}

// Merkzustand je Reihe: ETag der Datei und Länge der lokalen Reihe beim
// letzten erfolgreichen Abgleich. Jeder Append ändert die Länge, damit ist
// "muss hoch" erkennbar, ohne die Erfassungspfade anzufassen.
function davStateKey(key) { return "eba_dav_sync_" + key; }
function davState(key) {
  try { var s = JSON.parse(GM_getValue(davStateKey(key), "")); if (s && typeof s === "object") { return s; } } catch (err) {}
  return { etag: "", len: -1 };
}
function davSetState(key, etag, len) { GM_setValue(davStateKey(key), JSON.stringify({ etag: etag || "", len: len })); }
// Merkzahl des lokalen Stands. Zeitreihen wachsen nur, da genügt die Länge. In der
// Sammlung ändert sich beim Statuswechsel oft nur der Inhalt (open -> done), daher
// dort Länge plus Prüfsumme.
function davSig(key, v) {
  if (typeof v !== "string") { return -1; }
  if (!ebaIsCollKey(key) && !ebaIsMarkKey(key)) { return v.length; }
  var h = 5381;
  for (var i = 0; i < v.length; i++) { h = ((h * 33) ^ v.charCodeAt(i)) >>> 0; }
  return v.length * 4294967296 + h;
}
function davDirty(key) {
  if (ebaIsMarkKey(key)) { ebaMarkReconcile(key); }
  return davSig(key, GM_getValue(key, "")) !== davState(key).len;
}

// Liste der Reihen mit ungültiger Remote-Datei (für "Remote-Dateien überschreiben")
function davBadKey() { return "eba_dav_bad_" + srvKey(); }
function davBadList() { return $.grep(("" + GM_getValue(davBadKey(), "")).split("\n"), function(k) { return !!k; }); }
function davSetBad(key, bad) {
  var l = $.grep(davBadList(), function(k) { return k !== key; });
  if (bad) { l.push(key); }
  l.sort();
  GM_setValue(davBadKey(), l.join("\n"));
}

// ---------------------------------------------------------------------------
// Markierungen abgleichen (Option "Markierungen mit abgleichen", Ausnahme von
// "Optionen, Filter und Notizen werden nie abgeglichen")
//
// Zwei Listen je Server: die Kolonie-Markierungen (eba_formimark_<srv>, JSON
// {ID: 1..3}) und die gesuchten Arten (eba_searchwanted_<srv>list, JSON-Liste).
// Beide behalten ihr Speicherformat. Der Abgleich führt je Eintrag einen Zustand
// mit Zeitstempel in einem Begleitschlüssel, der zugleich der Dateiname ist:
//   eba_collection_<srv>formimark   Zustände none | star | excl | check
//   eba_collection_<srv>wanted      Zustände off | on
// Format wie die Sammlung ("eba_collection<TAB>1", dann "<Name><TAB><Zustand><TAB><Serverzeit>"),
// last-write-wins je Eintrag, bei Gleichstand gewinnt die Markierung (none/off sind
// die kleinsten Namen). Entmarkieren ist ein Eintrag mit Zustand none/off (Tombstone).
//  - ebaMarkReconcile: Unterschiede zwischen Markierungsdaten und Zustand bekommen
//    den Zeitstempel "jetzt" (so auch die Migration bestehender Markierungen).
//  - ebaMarkApply: der verschmolzene Zustand wird in die Markierungsdaten geschrieben.
// Bewusst NICHT in der Index-Datei und nicht in davKeyValid(): Geräte mit 35.5 oder
// älter verwerfen unbekannte Index-Zeilen und schrieben den Index ohne sie zurück,
// die Geräte schaukelten sich hoch. Die Dateinamen sind fest; sie werden direkt
// abgefragt (404 = noch nicht angelegt), ältere Geräte ignorieren die Dateien.
// ---------------------------------------------------------------------------
var EBA_MARK_FORMI = ["none", "star", "excl", "check"];
var EBA_MARK_WANTED = ["off", "on"];
function ebaIsMarkKey(k) { return typeof k === "string" && /^eba_collection_(speed_)?(formimark|wanted)$/.test(k); }
function ebaMarkOn() { return !!GM_getValue("eba_dav_marks", false); }
function ebaMarkKeys() {
  if (!ebaMarkOn()) { return []; }
  return ["eba_collection_" + srvKey() + "formimark", "eba_collection_" + srvKey() + "wanted"];
}
function ebaCollStates(key) {
  if (/formimark$/.test(key)) { return EBA_MARK_FORMI; }
  if (/wanted$/.test(key)) { return EBA_MARK_WANTED; }
  return EBA_COLL_STATES;
}
function ebaMarkNameOk(n) { return typeof n === "string" && n.length >= 1 && n.length <= 80 && !/[\t\r\n]/.test(n); }
// Markierte Einträge der Seite als {Name: Zustand}
function ebaMarkDataGet(key) {
  var out = {}, st = ebaCollStates(key);
  if (/formimark$/.test(key)) {
    var m = ebaFormiMarkLoad();
    for (var id in m) {
      if (!Object.prototype.hasOwnProperty.call(m, id) || !ebaMarkNameOk(id)) { continue; }
      var v = parseInt(m[id], 10);
      if (v >= 1 && v <= 3) { out[id] = st[v]; }
    }
  } else {
    $.each(ebaSearchWantedLoad(), function(i, n) { if (ebaMarkNameOk(n)) { out[n] = "on"; } });
  }
  return out;
}
function ebaMarkReconcile(key) {
  var raw = GM_getValue(key, "");
  if (typeof raw !== "string") { return; }
  var states = ebaCollStates(key), d = ebaCollParseInto({}, raw, states), data = ebaMarkDataGet(key);
  var now = davNow(), changed = false, k;
  for (var name in data) {
    if (!Object.prototype.hasOwnProperty.call(data, name)) { continue; }
    var cur = d["k" + name];
    if (!cur || cur.st !== data[name]) { d["k" + name] = { name: name, st: data[name], ts: Math.max(now, cur ? cur.ts + 1 : 0) }; changed = true; }
  }
  for (k in d) {
    if (!Object.prototype.hasOwnProperty.call(d, k)) { continue; }
    var e = d[k];
    if (e.st !== states[0] && !Object.prototype.hasOwnProperty.call(data, e.name)) {
      d[k] = { name: e.name, st: states[0], ts: Math.max(now, e.ts + 1) }; changed = true; // lokal entmarkiert
    }
  }
  if (changed) { GM_setValue(key, ebaCollText(d)); }
}
function ebaMarkApply(key, text) {
  var states = ebaCollStates(key), d = ebaCollParseInto({}, text, states), k;
  if (/formimark$/.test(key)) {
    var m = ebaFormiMarkLoad(), before = JSON.stringify(m);
    for (k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) { continue; }
      var i = $.inArray(d[k].st, states);
      if (i > 0) { m[d[k].name] = i; } else { delete m[d[k].name]; }
    }
    if (JSON.stringify(m) !== before) {
      GM_setValue(ebaFormiMarkKey(), JSON.stringify(m));
      try { ebaFormiMarkPaint(m); } catch (err) {}
    }
  } else {
    var cur = ebaSearchWantedLoad(), want = cur.slice();
    for (k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) { continue; }
      var at = $.inArray(d[k].name, want);
      if (d[k].st === "on") { if (at < 0) { want.push(d[k].name); } } else if (at >= 0) { want.splice(at, 1); }
    }
    want = $.grep(want, function(x, j) { return $.inArray(x, want) === j; }).sort();
    if (JSON.stringify(want) !== JSON.stringify(cur.slice().sort())) { GM_setValue(ebaSearchWantedKey(), JSON.stringify(want)); }
  }
}

// Schlüssel, der als Datei im Ordner liegen darf: Zeitreihe des aktuellen Servers.
// (Präfix-Falle: eba_hist_ ist auch Präfix von eba_hist_speed_; der Name wird Dateiname.)
function davKeyValid(k) {
  return typeof k === "string" && (isHistoryKey(k) || ebaIsCollKey(k)) && keyServer(k) === srvKey() && /^[a-z0-9_]+$/.test(k);
}

// ---------------------------------------------------------------------------
// Index-Datei eba_index_<normal|speed>.tsv im Ordner
//
// Sie hat zwei Aufgaben:
//  1. Inventar, falls der Server PROPFIND (Dateiliste) nicht erlaubt: jedes
//     Gerät trägt seine Schlüssel ein ("announce"), die anderen finden sie dort.
//  2. Lösch-Marker (Tombstones) für "Vergessen" und "Kolonie umziehen". Die
//     Datei der Reihe selbst wird NIE gelöscht; der Marker sagt allen Geräten
//     nur: diese Reihe nicht mehr abgleichen (weder holen noch hochladen).
// Format: Kopfzeile "eba_index<TAB>1", dann je Zeile "schlüssel<TAB>ms<TAB>a|f".
//   a = angekündigt/vorhanden, f = vergessen. Je Schlüssel gewinnt der größere
//   Zeitstempel, bei Gleichstand f. Das ist idempotent, kommutativ, assoziativ
//   und kanonisch (sortiert) - die Geräte erreichen also einen Fixpunkt.
//   "Wieder zulassen" schreibt a mit größerem Zeitstempel. ms ist die Serverzeit
//   (davStamp), bei älteren Skriptversionen die PC-Uhr des Geräts; beide
//   liegen im selben Wertebereich und werden gleich behandelt. Lokale Kopie:
//   eba_dav_idx_<srv>, Stand des Servers: eba_dav_idxst_<srv> {etag, text}.
// ---------------------------------------------------------------------------
function davSrvName() { return ebaSrvFileName(srvKey()); }
function davIndexUrl() { return davConf().url + "eba_index_" + davSrvName() + ".tsv"; }
function davIdxKey() { return "eba_dav_idx_" + srvKey(); }
function davIdxStateKey() { return "eba_dav_idxst_" + srvKey(); }
function davIdxPut(map, k, ms, st) {
  var o = map[k];
  if (!o || ms > o.ms || (ms === o.ms && st === "f" && o.st === "a")) { map[k] = { ms: ms, st: st }; }
}
function davIdxText(map) {
  var ks = [], out = ["eba_index\t1"];
  for (var k in map) { if (map.hasOwnProperty(k)) { ks.push(k); } }
  ks.sort();
  $.each(ks, function(i, k) { out.push(k + "\t" + map[k].ms + "\t" + map[k].st); });
  return out.join("\n");
}
// Rückgabe {ok, map, dropped, reason}; ungültige Zeilen werden verworfen.
function davIdxParse(text) {
  var res = { ok: false, map: {}, dropped: 0, reason: "" };
  if (typeof text !== "string") { res.reason = "kein Text"; return res; }
  text = text.replace(/\r/g, "");
  if (text.replace(/\s/g, "") === "") { res.ok = true; return res; }
  if (/^\s*</.test(text)) { res.reason = "HTML statt Daten"; return res; }
  var lines = text.split("\n");
  if (lines[0] !== "eba_index\t1") { res.reason = "keine Index-Datei oder neueres Format"; return res; }
  var maxMs = davStamp() + 7 * 86400000, n = 0;
  for (var i = 1; i < lines.length; i++) {
    if (!lines[i]) { continue; }
    var p = lines[i].split("\t");
    if (p.length !== 3 || !davKeyValid(p[0]) || !/^\d{1,15}$/.test(p[1]) || (p[2] !== "a" && p[2] !== "f")
        || parseInt(p[1], 10) > maxMs || ++n > EBA_DAV_IDX_MAX) { res.dropped++; continue; }
    davIdxPut(res.map, p[0], parseInt(p[1], 10), p[2]);
  }
  res.ok = true;
  return res;
}
function davIdxMap() { var p = davIdxParse(GM_getValue(davIdxKey(), "")); return p.ok ? p.map : {}; }
function davIdxSave(map) { GM_setValue(davIdxKey(), davIdxText(map)); }
function davIdxState() {
  try { var s = JSON.parse(GM_getValue(davIdxStateKey(), "")); if (s && typeof s === "object") { return s; } } catch (err) {}
  return { etag: "", text: null };
}
function davIdxDirty() {
  var m = davIdxMap();
  for (var k in m) { if (m.hasOwnProperty(k)) { return davIdxText(m) !== davIdxState().text; } }
  return false; // leer: nichts zu melden
}
// Vergessene Reihen als Menge. Ein Formicarium, das dieses Gerät noch als aktiv
// kennt, wird nie ignoriert: ein Fehlgriff auf einem Gerät soll dort keine
// laufende Erfassung stilllegen.
function davIgnoreMap() {
  var m = davIdxMap(), out = {}, active = ebaFormiActiveIds();
  for (var k in m) {
    if (!m.hasOwnProperty(k) || m[k].st !== "f") { continue; }
    if (active) {
      var pre = k.indexOf("eba_statistic_") === 0 ? "eba_statistic_" : (k.indexOf("eba_food_") === 0 ? "eba_food_" : "");
      if (pre && $.inArray(k.substr((pre + srvKey()).length), active) >= 0) { continue; }
    }
    out[k] = true;
  }
  return out;
}
function davIgnoredCount() { var n = 0, m = davIgnoreMap(); for (var k in m) { if (m.hasOwnProperty(k)) { n++; } } return n; }
// Reihen vergessen: lokaler Marker, geht beim nächsten Lauf in die Index-Datei.
function davForget(keys) {
  var m = davIdxMap(), now = davStamp();
  $.each(keys, function(i, k) {
    if (!davKeyValid(k)) { return; }
    davIdxPut(m, k, Math.max(now, (m[k] ? m[k].ms : 0) + 1), "f");
  });
  davIdxSave(m);
}
// Alle Marker aufheben; die Reihen werden wieder abgeglichen.
function davRestoreIgnored() {
  var m = davIdxMap(), now = davStamp(), n = 0;
  for (var k in m) {
    if (m.hasOwnProperty(k) && m[k].st === "f") { davIdxPut(m, k, Math.max(now, m[k].ms + 1), "a"); n++; }
  }
  davIdxSave(m);
  return n;
}

// Abzugleichende Reihen des aktuellen Servers, sortiert, ohne vergessene.
// Ohne Argument nur die lokal vorhandenen; mit true auch die, die laut
// Server-Inventar (eba_dav_inv_<srv>) dort liegen und lokal fehlen.
function davKeys(withRemote) {
  var withFood = GM_getValue("eba_dav_food", true);
  var ign = davIgnoreMap(), seen = {}, out = [];
  var add = function(k) {
    if (seen[k] || ign[k] || !davKeyValid(k)) { return; }
    if (!withFood && k.indexOf("eba_food_") === 0) { return; }
    seen[k] = true; out.push(k);
  };
  $.each(GM_listValues(), function(i, k) { add(k); });
  if (withRemote) { $.each(davInvList(), function(i, k) { add(k); }); }
  out.sort();
  // Die Löschliste zuerst: ihre Tombstones wirken dann schon beim Verschmelzen
  // der übrigen Reihen dieses Laufs.
  var rd = ebaRowDelKey(), at = $.inArray(rd, out);
  if (at > 0) { out.splice(at, 1); out.unshift(rd); }
  return out;
}
// Markierungs-Dateien (Kolonien, gesuchte Arten) stehen nie im Inventar und nie in der Index-Datei
// (siehe ebaMarkKeys); sie hängen hinter den Zeitreihen an.
function davAllKeys() { return davKeys(true).concat(ebaMarkKeys()); }
function davInvKey() { return "eba_dav_inv_" + srvKey(); }
function davInvList() { return $.grep(("" + GM_getValue(davInvKey(), "")).split("\n"), function(k) { return !!k; }); }
function davHasState(key) { return GM_getValue(davStateKey(key), "") !== ""; }
// Fortschritt: wie viele der bekannten Reihen sind abgeglichen?
function davProgress() {
  var all = davAllKeys(), done = 0;
  $.each(all, function(i, k) { if (davHasState(k) && !davDirty(k)) { done++; } });
  return { done: done, total: all.length };
}

// Gleiche Zeilenmenge? Erkennt einen PUT, der nur die Reihenfolge ändert.
function davSameLines(a, b) {
  if (typeof a !== "string" || typeof b !== "string") { return false; }
  return a.split("\n").sort().join("\n") === b.split("\n").sort().join("\n");
}

// Index-Datei abgleichen: GET -> verschmelzen (+ eigene Schlüssel ankündigen)
// -> ggf. bedingtes PUT. Angekündigt wird erst NACH dem Verschmelzen mit dem
// Server-Stand, sonst könnte ein frischer a-Eintrag einen f-Marker überstimmen.
function davIdxSync(announce, stats, cb, attempt, trail) {
  attempt = attempt || 0;
  trail = trail || [];
  var uncond = attempt > EBA_DAV_MAX_412 - 1; // wie bei den Reihen (siehe davSyncKey)
  var st = davIdxState();
  var local = davIdxMap();
  var gh = {};
  var dirty = davIdxText(local) !== st.text;
  if (attempt === 0 && !dirty && st.etag) { gh["If-None-Match"] = davEtagNorm(st.etag); }
  stats.requests++;
  davRequest("GET", davIndexUrl() + (attempt > 0 ? davBust() : ""), undefined, gh, function(g) {
    var remoteText, etag = g.etag;
    if (g.status === 304) { remoteText = st.text; etag = st.etag; }
    else if (g.status === 200) { remoteText = g.body.replace(/\r/g, ""); }
    else if (g.status === 404) { remoteText = null; }
    else { return cb(davFailure(g, "eba_index_" + davSrvName())); }
    var rp = davIdxParse(remoteText === null ? "" : remoteText);
    if (!rp.ok) { stats.skipped.push("Index-Datei: " + rp.reason); return cb(null); } // fremder Inhalt: nicht anfassen
    var merged = local, k;
    for (k in rp.map) { if (rp.map.hasOwnProperty(k)) { davIdxPut(merged, k, rp.map[k].ms, rp.map[k].st); } }
    var now = davStamp();
    $.each(announce, function(i, key) { if (davKeyValid(key) && !merged[key]) { merged[key] = { ms: now, st: "a" }; } });
    var text = davIdxText(merged);
    davIdxSave(merged);
    stats.idxOk = true;
    var empty = true;
    for (k in merged) { if (merged.hasOwnProperty(k)) { empty = false; } }
    if (remoteText === null && empty) { return cb(null); }
    if (remoteText !== null && text === remoteText) {
      GM_setValue(davIdxStateKey(), JSON.stringify({ etag: etag, text: text }));
      return cb(null);
    }
    var ph = (remoteText === null) ? { "If-None-Match": "*" } : (etag && !uncond ? { "If-Match": etag } : {});
    stats.requests++;
    davRequest("PUT", davIndexUrl(), text, ph, function(p) {
      stats.status = p.status;
      if (p.ok) { GM_setValue(davIdxStateKey(), JSON.stringify({ etag: p.etag, text: text })); return cb(null); }
      if (p.status === 412) {
        stats.conflicts++;
        trail.push(etag);
        var same = true;
        for (var t = 1; t < trail.length; t++) { if (davEtagCore(trail[t]) !== davEtagCore(trail[0])) { same = false; } }
        // Der Index ist eine reine Vereinigung (Einträge kommen bei jedem Gerät wieder vor):
        // bei dauerhaft abgelehntem, unverändertem ETag einmal ohne If-Match schreiben.
        var stuck = same && trail.length >= EBA_DAV_MAX_412 && remoteText !== null && !!etag;
        if (!uncond && (attempt + 1 < EBA_DAV_MAX_412 || stuck)) { return davIdxSync(announce, stats, cb, attempt + 1, trail); }
        return cb({ kind: "other", msg: "Index-Datei lässt sich gerade nicht bedingt schreiben (412; gesendet If-Match " + (etag || "-")
          + ", Server ETag " + (g.rawEtag || "-") + ", OC-ETag " + (g.rawOc || "-") + "), neuer Versuch beim nächsten Lauf." });
      }
      if ((p.status === 404 || p.status === 409) && remoteText === null) {
        return cb({ kind: "folder", msg: "Zielordner existiert nicht (HTTP " + p.status + "). Bitte im Webinterface anlegen: " + davConf().url });
      }
      return cb(davFailure(p, "eba_index_" + davSrvName()));
    });
  });
}

// Dateiliste per PROPFIND (Depth 1) aus der Multi-Status-Antwort lesen.
// Namespace-unabhängig (d:, D:, ohne Präfix), href url-kodiert, absolut oder
// nur als Pfad (Nextcloud: /remote.php/dav/files/<nutzer>/<ordner>/... bzw.
// /public.php/webdav/...). Rückgabe: Dateinamen (ohne Ordner) oder null bei Parsefehler.
function davParseList(xml) {
  var doc;
  try { doc = new DOMParser().parseFromString(xml, "application/xml"); } catch (err) { return null; }
  if (!doc || !doc.documentElement || doc.getElementsByTagName("parsererror").length) { return null; }
  var resp = doc.getElementsByTagNameNS("*", "response"), out = [];
  for (var i = 0; i < resp.length; i++) {
    if (resp[i].getElementsByTagNameNS("*", "collection").length) { continue; }
    var hrefs = resp[i].getElementsByTagNameNS("*", "href");
    if (!hrefs.length) { continue; }
    var h = $.trim(hrefs[0].textContent || "").replace(/[?#].*$/, "").replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/]*/i, "");
    var seg = h.split("/").pop();
    try { seg = decodeURIComponent(seg); } catch (err2) {}
    if (seg) { out.push(seg); }
  }
  return out;
}
// cb({keys, status, fatal}); keys null = PROPFIND nicht nutzbar (dann Index-Datei).
function davList(cb) {
  var body = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>';
  davRequest("PROPFIND", davConf().url, body, { "Depth": "1", "Content-Type": "application/xml; charset=utf-8" }, function(r) {
    var flag = "eba_dav_pf_" + srvKey();
    // 401 und Netzfehler sind kein "PROPFIND geht nicht", sondern echte Fehler
    if (r.status === 401 || r.status === 0 || r.status === 429) { return cb({ keys: null, status: r.status, fatal: davFailure(r, "") }); }
    var names = (r.status === 207 || r.status === 200) ? davParseList(r.body) : null;
    if (names === null) { GM_setValue(flag, "no"); return cb({ keys: null, status: r.status, fatal: null }); }
    var keys = [];
    $.each(names, function(i, n) {
      if (/\.tsv$/.test(n) && davKeyValid(n.slice(0, -4))) { keys.push(n.slice(0, -4)); }
    });
    GM_setValue(flag, "ok");
    cb({ keys: keys, status: r.status, fatal: null });
  });
}

// Server-Inventar: PROPFIND (falls erlaubt) und Index-Datei. Ergebnis ist die
// Liste eba_dav_inv_<srv>; vergessene Reihen filtert davKeys() heraus.
function davInvDue(manual) {
  if (manual) { return true; }
  var t = GM_getValue("eba_dav_inv_ms_" + srvKey(), 0);
  return !davWithin(t, EBA_DAV_INV_INTERVAL) || davIdxDirty();
}
function davInventory(manual, stats, cb) {
  var tryPf = manual || GM_getValue("eba_dav_pf_" + srvKey(), "") !== "no";
  var afterList = function(l) {
    if (l.fatal) { return cb(l.fatal); }
    var listed = l.keys;
    var announce = davKeys().concat(listed || []);
    stats.idxOk = false;
    davIdxSync(announce, stats, function(fail) {
      if (fail && fail.kind !== "other") { return cb(fail); }
      if (fail) { stats.skipped.push(fail.msg); }
      var inv = {}, m = davIdxMap();
      $.each(listed || [], function(i, k) { inv[k] = true; });
      for (var k in m) { if (m.hasOwnProperty(k) && m[k].st === "a") { inv[k] = true; } }
      var arr = [];
      for (var k2 in inv) { if (inv.hasOwnProperty(k2)) { arr.push(k2); } }
      arr.sort();
      if (listed || stats.idxOk) {
        GM_setValue(davInvKey(), arr.join("\n"));
        GM_setValue("eba_dav_inv_ms_" + srvKey(), davNow());
      }
      stats.inv = (listed ? "PROPFIND ok (" + listed.length + " Dateien)" : (tryPf ? "PROPFIND nicht möglich (HTTP " + l.status + ")" : "PROPFIND aus"))
        + ", Index-Datei " + (stats.idxOk ? "ok" : "nicht lesbar") + ", " + arr.length + " Reihen bekannt";
      cb(null);
    });
  };
  if (!tryPf) { return afterList({ keys: null, status: 0, fatal: null }); }
  stats.requests++;
  davList(afterList);
}

// Eine Reihe abgleichen: GET -> prüfen -> verschmelzen -> ggf. bedingtes PUT.
// stats sammelt die Zahlen für die Statuszeile, cb(fatal) meldet einen Fehler,
// nach dem der Lauf abgebrochen werden soll (Anmeldung, Netz, Server).
// 412-Strategie (Precondition Failed bei If-Match):
//  - Wiederholung = frischer, unbedingter GET (kein If-None-Match, Cache-Buster
//    in der URL), dann neu verschmelzen. Nie einfach nochmal PUTen.
//  - Liefert der Server bei allen Wiederholungen denselben ETag und lehnt ihn
//    trotzdem ab, schreibt er nicht konkurrierend, sondern kaputt (ETag wird
//    auf dem Weg verändert, Cache, Proxy). Dann folgt eine letzte Runde: noch
//    ein frischer GET, der denselben Inhalt liefern muss, danach EIN PUT ohne
//    If-Match. Risiko: schreibt in der Lücke zwischen diesem GET und dem PUT
//    ein anderes Gerät, fehlt dessen Fassung kurz auf dem Server. Verloren geht
//    nichts: dieses Gerät hat seine Daten lokal, holt die Datei beim nächsten
//    Lauf wegen des geänderten ETags neu und lädt sie verschmolzen wieder hoch.
//  - Echte Rennen (ETag ändert sich zwischen den Versuchen) werden nie
//    unbedingt überschrieben.
function davBust() { return "?eba=" + new Date().getTime() + Math.floor(Math.random() * 1000); }
function davSyncKey(key, stats, cb, attempt, trail) {
  attempt = attempt || 0;
  trail = trail || [];
  var uncond = attempt > EBA_DAV_MAX_412 - 1; // letzte Runde: unbedingtes Schreiben (siehe oben)
  var st = davState(key);
  var dirty = davDirty(key);
  var gh = {};
  // Auto-Läufe lassen eine Reihe, die gerade dauerhaft 412 liefert, eine Weile in Ruhe
  var stuckAt = parseInt(GM_getValue("eba_dav_stuck_" + key, 0), 10) || 0;
  if (attempt === 0 && !stats.manual && davWithin(stuckAt, EBA_DAV_STUCK_PAUSE)) {
    stats.skipped.push(key + ": pausiert nach 412");
    return cb(null);
  }
  // Unverändert auf beiden Seiten kostet genau ein 304. Ist lokal etwas dazu-
  // gekommen, wird der Inhalt in jedem Fall gebraucht. Nach einem 412 gibt es
  // das nie: ein 304 brächte keine neue Fassung und der alte ETag bliebe.
  if (attempt === 0 && !dirty && st.etag) { gh["If-None-Match"] = davEtagNorm(st.etag); }
  stats.requests++;
  davRequest("GET", davFileUrl(key) + (attempt > 0 ? davBust() : ""), undefined, gh, function(g) {
    stats.status = g.status;
    if (g.status === 304) { stats.unchanged++; return cb(null); }
    if (g.status !== 200 && g.status !== 404) { return cb(davFailure(g, key)); }
    var remote = (g.status === 200) ? g.body : null;
    var r = syncMergeOne(key, remote === null ? "" : remote);
    stats.dropped += r.dropped;
    if (!r.ok) {
      stats.skipped.push(key + ": " + r.reason);
      if (!r.newer && remote !== null) { davSetBad(key, true); }
      return cb(null);
    }
    davSetBad(key, false);
    if (r.changed) { stats.pulled++; }
    if (r.body.length > EBA_DAV_WARN_CHARS) { stats.big.push(key); }
    if (remote === null && r.body === "") { // nichts anzulegen; als abgeglichen merken
      davSetState(key, "", davSig(key, r.local));
      stats.equal++;
      return cb(null);
    }
    if (remote !== null && r.body === remote.replace(/\r/g, "")) {
      davSetState(key, g.etag, davSig(key, r.local));
      stats.equal++;
      return cb(null);
    }
    // Erstanlage nur, wenn die Datei wirklich noch fehlt: If-None-Match: *
    // schließt das Rennen zweier Geräte, die gleichzeitig zum ersten Mal schreiben.
    // Liefert der Server keinen ETag, ist konkurrierendes Schreiben nicht
    // abzusichern; der Verbindungstest weist darauf hin.
    var ph = (remote === null) ? { "If-None-Match": "*" } : (g.etag ? { "If-Match": g.etag } : {});
    var doPut = function() {
    stats.requests++;
    davRequest("PUT", davFileUrl(key), r.body, ph, function(p) {
      stats.status = p.status;
      if (p.ok) {
        GM_setValue("eba_dav_stuck_" + key, 0);
        if (uncond) { stats.uncond.push(key); }
        // ETag der neuen Fassung, falls der Server ihn mitliefert. Sonst holt
        // der nächste Lauf die Datei einmal vollständig.
        davSetState(key, p.etag, davSig(key, r.local));
        stats.pushed++;
        if (remote !== null && davSameLines(r.body, remote.replace(/\r/g, ""))) {
          stats.noChange++;
          GM_setValue("eba_dav_nochange", GM_getValue("eba_dav_nochange", 0) + 1);
        }
        return cb(null);
      }
      if (p.status === 412) {
        // Ein anderes Gerät war schneller: neu holen und neu verschmelzen,
        // niemals einfach erneut PUTen.
        stats.conflicts++;
        trail.push(g.etag);
        var same = true;
        for (var t = 1; t < trail.length; t++) { if (davEtagCore(trail[t]) !== davEtagCore(trail[0])) { same = false; } }
        var stuck = same && trail.length >= EBA_DAV_MAX_412 && remote !== null && g.etag !== "";
        if (!uncond && (attempt + 1 < EBA_DAV_MAX_412 || stuck)) { return davSyncKey(key, stats, cb, attempt + 1, trail); }
        GM_setValue("eba_dav_stuck_" + key, davNow());
        return cb({ kind: "412", msg: "Datei " + key + ".tsv lässt sich nicht bedingt schreiben (412) "
          + (same && remote !== null ? "- der Server lehnt seinen eigenen ETag ab. " : "- andere Geräte schreiben gleichzeitig, neuer Versuch beim nächsten Lauf. ")
          + "Gesendet: If-Match " + (ph["If-Match"] || ph["If-None-Match"] || "-") + "; Server lieferte ETag "
          + (g.rawEtag || "-") + ", OC-ETag " + (g.rawOc || "-") + "; Versuche: " + (attempt + 1) + "." });
      }
      if ((p.status === 404 || p.status === 409) && remote === null) {
        return cb({ kind: "folder", msg: "Zielordner existiert nicht (HTTP " + p.status + "). Bitte im Webinterface anlegen: " + davConf().url });
      }
      return cb(davFailure(p, key));
    });
    };
    if (!uncond) { return doPut(); }
    // Letzte Runde: ohne If-Match, aber nur, wenn ein zweiter frischer GET
    // dieselbe Fassung liefert, gegen die gerade verschmolzen wurde.
    delete ph["If-Match"];
    stats.requests++;
    davRequest("GET", davFileUrl(key) + davBust(), undefined, {}, function(v) {
      if (v.status !== 200 || v.body.replace(/\r/g, "") !== remote.replace(/\r/g, "")) {
        GM_setValue("eba_dav_stuck_" + key, davNow());
        stats.status = v.status;
        return cb({ kind: "412", msg: "Datei " + key + ".tsv lässt sich nicht bedingt schreiben (412) und ändert sich zugleich "
          + "laufend (oder wird zwischengespeichert); nichts überschrieben, neuer Versuch später." });
      }
      doPut();
    });
  });
}

// Fehlerbild eines Requests als {kind, msg}. kind steuert die Reaktion:
// auth = Abgleich anhalten, backoff = später wieder, quota/size = Hochladen
// einstellen, other = nur melden.
function davFailure(r, key) {
  var s = r.status;
  if (s === 401 || s === 403) {
    return { kind: "auth", msg: "Anmeldung abgelehnt (HTTP " + s + "). Der automatische Abgleich ist angehalten, "
      + "bis ein Verbindungstest oder ein manueller Abgleich klappt - Nextcloud sperrt nach wiederholten "
      + "Fehlanmeldungen die IP." };
  }
  if (s === 0) {
    return { kind: "backoff", msg: "Keine Verbindung (" + (r.err || "Netzwerk") + "): offline, DNS/TLS-Problem "
      + "oder Tampermonkey-Freigabe für den Host abgelehnt." };
  }
  if (s === 413) {
    return { kind: "size", msg: "Datei " + key + ".tsv ist für den Server zu groß (HTTP 413). Meist begrenzt ein "
      + "Reverse Proxy die Uploadgröße (nginx: client_max_body_size, Standard 1 MB)." };
  }
  if (s === 507) { return { kind: "quota", msg: "Speicherplatz auf dem Server erschöpft (HTTP 507)." }; }
  if (s === 423 || s === 429 || s >= 500) { return { kind: "backoff", msg: "Server meldet HTTP " + s + ", neuer Versuch später." }; }
  return { kind: "other", msg: "Unerwartete Antwort HTTP " + s + " bei " + key + ".tsv" };
}

// Statuszeile des letzten Laufs (pro Server)
function davStatusKey() { return "eba_dav_status_" + srvKey(); }
function davSaveStatus(o) { o.time = davNow(); GM_setValue(davStatusKey(), JSON.stringify(o)); }
function davStatusText() {
  var s;
  try { s = JSON.parse(GM_getValue(davStatusKey(), "")); } catch (err) { s = null; }
  var out = [];
  var halt = GM_getValue("eba_dav_halt", "");
  if (halt) { out.push("ANGEHALTEN: " + halt); }
  if (GM_getValue("eba_enable_history_compaction", false)) {
    out.push("Kompaktierung ist eingeschaltet - der Abgleich ist deshalb gesperrt.");
  }
  if (!s) { out.push("Noch kein Abgleich auf dem " + srvName(srvKey()) + "."); return out.join("\n"); }
  var pg = davProgress();
  out.push("Fortschritt: " + pg.done + " von " + pg.total + " Reihen abgeglichen"
    + (davIgnoredCount() ? " (" + davIgnoredCount() + " vergessene Reihen werden ignoriert)" : ""));
  out.push("Letzter Abgleich (" + (s.manual ? "manuell" : "automatisch") + ", " + srvName(srvKey()) + "): "
    + formatStatTime(s.time) + ", HTTP " + s.status + ", " + s.keys + " Reihen, " + s.requests + " Requests");
  if (s.inv) { out.push("Server-Inventar: " + s.inv); }
  out.push("unverändert " + s.unchanged + " · gleich " + s.equal + " · geholt " + s.pulled + " · hochgeladen "
    + s.pushed + " · Konflikte " + s.conflicts + " · verworfene Zeilen " + s.dropped
    + " · PUTs ohne inhaltliche Änderung " + GM_getValue("eba_dav_nochange", 0));
  if (s.uncond && s.uncond.length) {
    out.push("Ohne ETag-Prüfung geschrieben (Server lehnte seinen eigenen ETag ab, Inhalt vorher doppelt geprüft): " + s.uncond.join(", "));
  }
  if (s.failed) { out.push(s.failed + " Reihe(n) nicht abgeglichen, die übrigen sind durchgelaufen (siehe Übersprungen)."); }
  if (s.big && s.big.length) { out.push("Größer als 1 MB: " + s.big.join(", ")); }
  if (s.skipped && s.skipped.length) { out.push("Übersprungen: " + s.skipped.join("; ")); }
  if (s.error) { out.push("Fehler: " + s.error); }
  if (s.left) { out.push(s.left + " Reihen kommen beim nächsten Lauf dran (automatisch je Tick, oder sofort mit Jetzt abgleichen)."); }
  return out.join("\n");
}

// Mehrere Reihen nacheinander abgleichen (300 ms Abstand, Muster runFoodQueue()).
// keys und budget dürfen Funktionen sein, die erst nach dem Vorlauf pre (Server-
// Inventar) ausgewertet werden: keys(), budget(keys, stats). budget begrenzt die
// Requests; ein schwerer Fehler bricht den Lauf ab. progress(stats) nach jeder Reihe.
function davRun(keysArg, budgetArg, manual, done, progress, pre) {
  var stats = { keys: 0, requests: 0, status: 0, unchanged: 0, equal: 0, pulled: 0, pushed: 0,
                conflicts: 0, failed: 0, dropped: 0, noChange: 0, skipped: [], big: [], uncond: [], error: "", left: 0, manual: !!manual, inv: "" };
  var i = 0, keys = [], budget = 0, total = 0;
  ebaTaskPlan("dav", "WebDAV"); ebaTaskStart("dav"); // läuft bis zum Ende des Abgleichs, auch in den Pausen zwischen den Abrufen
  var finish = function(fail) {
    ebaTaskEnd("dav", !fail && stats.failed === 0);
    if (fail) {
      stats.error = fail.msg;
      if (fail.kind === "auth") { GM_setValue("eba_dav_halt", fail.msg); }
      if (fail.kind === "backoff") {
        var lvl = Math.min(GM_getValue("eba_dav_backoff_lvl", 0), EBA_DAV_BACKOFF.length - 1);
        GM_setValue("eba_dav_backoff_until", davNow() + EBA_DAV_BACKOFF[lvl] * 60000);
        GM_setValue("eba_dav_backoff_lvl", lvl + 1);
      }
      if (fail.kind === "quota" || fail.kind === "size") { GM_setValue("eba_dav_halt", fail.msg); }
    } else {
      GM_setValue("eba_dav_backoff_lvl", 0);
      GM_setValue("eba_dav_backoff_until", 0);
      if (manual) {
        GM_setValue("eba_dav_halt", "");
        // Ein fehlerfreier manueller Lauf mit mindestens einer erfolgreichen Serverantwort
        // beweist die Verbindung ebenso wie der Verbindungstest.
        if ((stats.status >= 200 && stats.status < 300) || stats.status === 304) { GM_setValue("eba_dav_ok_ms", davNow()); }
      }
    }
    stats.left = keys.length - i;
    if (manual && !fail && stats.left === 0) { GM_setValue("eba_dav_full_" + srvKey(), davNow()); }
    davSaveStatus(stats);
    GM_setValue("eba_dav_busy", 0);
    if (done) { done(stats); }
  };
  var step = function() {
    // Eine Reihe kostet im Normalfall bis zu zwei Requests (GET + PUT).
    if (i >= keys.length || stats.requests + 2 > budget) { return finish(null); }
    var key = keys[i++];
    stats.keys++;
    davSyncKey(key, stats, function(fail) {
      ebaTaskProgress("dav", i, total);
      if (progress) { try { progress(stats); } catch (err) {} }
      // 412 und "other" betreffen nur diese Reihe: melden, mit den anderen weitermachen
      if (fail && fail.kind !== "other" && fail.kind !== "412") { return finish(fail); }
      if (fail) { stats.skipped.push(fail.msg); stats.failed++; }
      setTimeout(step, 300);
    });
  };
  GM_setValue("eba_dav_busy", davNow());
  var start = function(fail) {
    if (fail && fail.kind !== "other") { return finish(fail); }
    if (fail) { stats.skipped.push(fail.msg); }
    keys = typeof keysArg === "function" ? keysArg() : keysArg;
    budget = typeof budgetArg === "function" ? budgetArg(keys, stats) : budgetArg;
    // Gesamtzahl für die Plakette: alle Reihen, beim Autoabgleich höchstens so viele wie das Budget (je Reihe mindestens ein Request)
    total = Math.max(0, Math.min(keys.length, budget - stats.requests));
    ebaTaskProgress("dav", 0, total);
    step();
  };
  if (pre) { pre(stats, start); } else { start(null); }
}

// Reihen für einen automatischen Lauf: zuerst alle mit lokalen Änderungen, dann
// Reihen, die noch nie abgeglichen wurden (neu vom Server oder neu lokal; ein
// neues Gerät holt so seine Reihen über mehrere Läufe), dann ein paar
// unveränderte im Rundlauf, damit auch Daten der anderen Geräte irgendwann
// ankommen. info.fresh meldet die Zahl der noch nie abgeglichenen.
function davAutoKeys(info) {
  var all = davKeys(true), dirty = [], fresh = [], idle = [], marks = ebaMarkKeys();
  $.each(all, function(i, k) { (!davHasState(k) ? fresh : (davDirty(k) ? dirty : idle)).push(k); });
  if (info) { info.fresh = fresh.length; }
  dirty = dirty.concat(fresh);
  if (idle.length) {
    var rrKey = "eba_dav_rr_" + srvKey();
    var rr = GM_getValue(rrKey, 0) % idle.length;
    var n = Math.min(EBA_DAV_AUTO_IDLE, idle.length);
    for (var j = 0; j < n; j++) { dirty.push(idle[(rr + j) % idle.length]); }
    GM_setValue(rrKey, (rr + n) % idle.length);
  }
  // Markierungen sind winzig und stehen in jedem Lauf vorn (unverändert kostet das je einen 304).
  return marks.concat(dirty);
}

// Ein Lauf mit Server-Inventar. manual: alle Reihen, ohne Budget. Sonst das
// Auto-Budget, bei noch nie abgeglichenen Reihen um EBA_DAV_NEW_BUDGET höher
// (diese kosten meist nur einen GET); der Rest kommt beim nächsten Lauf.
function davStart(manual, done, progress) {
  var info = { fresh: 0 };
  davRun(function() { return manual ? davAllKeys() : davAutoKeys(info); },
    function(keys, stats) {
      return manual ? Infinity : stats.requests + EBA_DAV_AUTO_BUDGET + 2 * ebaMarkKeys().length + (info.fresh ? EBA_DAV_NEW_BUDGET : 0);
    },
    manual, done, progress,
    function(stats, next) { if (davInvDue(manual)) { davInventory(manual, stats, next); } else { next(null); } });
}

// Automatischer Abgleich: höchstens einmal pro Tick, nach Ende des Ticks,
// mit 60 s Abstand und nur in einem Tab gleichzeitig.
function davAutoRun() {
  if (!davConfigured()) { return; }
  if (!GM_getValue("eba_dav_ok_ms", 0)) { return; }      // noch kein erfolgreicher Verbindungstest
  if (GM_getValue("eba_dav_halt", "")) { return; }       // nach 401/403/507/413 nur manuell
  if (GM_getValue("eba_enable_history_compaction", false)) { return; }
  var now = davNow();
  // Wartezeit nach Fehlern; ein Wert jenseits der längsten Stufe stammt von einer
  // vorgehenden PC-Uhr (ältere Version) und wird ignoriert.
  var until = parseInt(GM_getValue("eba_dav_backoff_until", 0), 10) || 0;
  if (until > now && until - now <= EBA_DAV_BACKOFF[EBA_DAV_BACKOFF.length - 1] * 60000 + 60000) { return; }
  if (davWithin(GM_getValue("eba_dav_busy", 0), 60000)) { return; } // anderer Tab gleicht gerade ab
  if (davWithin(GM_getValue("eba_dav_last_ms", 0), 60000)) { return; }
  var tk = getTickInfo();
  if (!tk.done) { return; } // erst nach dem Tick, dann ist er erfasst
  var tickKey = "eba_dav_tick_" + srvKey();
  if (GM_getValue(tickKey, 0) == tk.nowTick) { return; }
  // Marker VOR dem Request setzen, sonst starten mehrere Tabs denselben Lauf
  GM_setValue(tickKey, tk.nowTick);
  GM_setValue("eba_dav_last_ms", now);
  davStart(false, null, null);
}

// Abgleich auf Anforderung (für ein Helferskript auf einer Dauer-Instanz oder die Konsole).
// Schnittstelle:
//   document.dispatchEvent(new Event("openeba:sync"))   oder   openEBA.sync()
// startet den vollständigen Abgleich wie der Knopf "Jetzt abgleichen" (davStart(true), alle
// Reihen ohne Budget) mit denselben Sicherungen wie davAutoRun. Zustand am <html>-Element:
//   data-eba-sync = laeuft | ok | fehler | aus | busy,  data-eba-sync-ms = Serverzeit des Endes.
// Am Ende folgt document-Ereignis "openeba:sync-done" mit detail = Status als String (String,
// damit es über Sandbox-Grenzen lesbar bleibt).
//   aus    = Option "Historien per WebDAV abgleichen" aus, nicht konfiguriert, noch kein
//            erfolgreicher Verbindungstest oder Kompaktierung eingeschaltet
//   fehler = Abgleich angehalten (eba_dav_halt) oder Lauf mit Fehler/Ausnahme
//   busy   = es läuft schon ein Abgleich (hier oder in einem anderen Tab, eba_dav_busy < 60 s)
var ebaSyncRunning = false;

function ebaSyncReport(st) {
  try {
    var root = document.documentElement;
    root.setAttribute("data-eba-sync", st);
    if (st !== "laeuft") { root.setAttribute("data-eba-sync-ms", String(davNow())); }
  } catch (err) {}
  if (st === "laeuft") { return; }
  try {
    var ev;
    try { ev = new CustomEvent("openeba:sync-done", { detail: st }); }
    catch (err) { ev = document.createEvent("CustomEvent"); ev.initCustomEvent("openeba:sync-done", false, false, st); }
    document.dispatchEvent(ev);
  } catch (err) {}
}

function ebaSyncRequest() {
  if (!ebaOptionOn("eba_enable_webdav_sync")) { return ebaSyncReport("aus"); }
  if (!davConfigured() || !GM_getValue("eba_dav_ok_ms", 0)) { return ebaSyncReport("aus"); }
  if (GM_getValue("eba_enable_history_compaction", false)) { return ebaSyncReport("aus"); }
  if (GM_getValue("eba_dav_halt", "")) { return ebaSyncReport("fehler"); }
  if (ebaSyncRunning || davWithin(GM_getValue("eba_dav_busy", 0), 60000)) { return ebaSyncReport("busy"); }
  ebaSyncRunning = true;
  ebaSyncReport("laeuft");
  try {
    davStart(true, function(s) {
      ebaSyncRunning = false;
      ebaSyncReport(s.error ? "fehler" : "ok");
    }, null);
  } catch (err) {
    ebaSyncRunning = false;
    GM_setValue("eba_dav_busy", 0);
    ebaSyncReport("fehler");
  }
}

// Hört immer (auch bei ausgeschalteter Option, dann Antwort "aus"). Die Konsolenfunktion
// openEBA.sync() entsteht über ein kleines <script> im Seitenkontext (kein unsafeWindow);
// verbietet eine CSP das, bleibt nur das Ereignis.
function ebaSyncInit() {
  try {
    document.addEventListener("openeba:sync", function() {
      try { ebaSyncRequest(); } catch (err) { ebaSyncReport("fehler"); }
    });
  } catch (err) { return; }
  try {
    var s = document.createElement("script");
    s.textContent = "window.openEBA = window.openEBA || {}; window.openEBA.sync = function() { document.dispatchEvent(new Event('openeba:sync')); };";
    (document.head || document.documentElement).appendChild(s);
    if (s.parentNode) { s.parentNode.removeChild(s); }
  } catch (err) {}
}

// Option "Historien per WebDAV abgleichen". Die Init-Schleife hat kein
// try/catch - ein Fehler hier darf die übrigen Features nicht abschalten, und
// die eigentliche Arbeit läuft erst nach dem Seitenaufbau.
function enableWebdavSync() {
  try {
    setTimeout(function() { try { davAutoRun(); } catch (err) {} }, 2000);
  } catch (err) {}
}

// Verbindungstest: nur GET, ändert nichts. Erst den Ordner, dann eine Datei,
// damit Fehlkonfigurationen beim Einrichten auffallen. Löst bei Tampermonkey
// die Freigabe-Frage für den Host aus.
function davTest(cb) {
  if (!davConfigured()) { return cb("Bitte Ordner-URL und Benutzer eintragen."); }
  var c = davConf();
  var probe = davKeys()[0] || ("eba_hist_" + srvKey() + "money");
  davRequest("GET", c.url, undefined, {}, function(f) {
    if (f.status === 0) { return cb("Nicht erreichbar (" + (f.err || "Netzwerk") + "): offline, falsche Adresse, TLS-Problem oder Tampermonkey-Freigabe abgelehnt."); }
    if (f.status === 401) { return cb("Anmeldung abgelehnt (401): Benutzer/Token oder Passwort falsch."); }
    if (f.status === 403) { return cb("Zugriff verweigert (403)."); }
    if (f.status === 404) { return cb("Ordner nicht gefunden (404): " + c.url + " - bitte im Webinterface anlegen bzw. URL prüfen."); }
    davRequest("GET", davFileUrl(probe), undefined, {}, function(g) {
      if (g.status === 401 || g.status === 403) { return cb("Anmeldung für Dateien abgelehnt (" + g.status + ")."); }
      if (g.status !== 200 && g.status !== 404) { return cb("Unerwartete Antwort " + g.status + " für " + probe + ".tsv"); }
      if (g.status === 200 && /^\s*</.test(g.body)) { return cb("Der Server liefert HTML statt Daten - leitet er auf eine Login-Seite um? URL prüfen."); }
      GM_setValue("eba_dav_ok_ms", davNow());
      GM_setValue("eba_dav_halt", "");
      var msg = "Verbindung ok (Ordner HTTP " + f.status + ", " + probe + ".tsv HTTP " + g.status
        + (g.etag ? ", ETag " + g.etag : (g.status === 200 ? ", OHNE ETag - konkurrierendes Schreiben ist nicht abgesichert" : "")) + ").";
      // Dateiliste prüfen: damit findet ein neues Gerät die Reihen der anderen
      davList(function(l) {
        if (l.fatal) { return cb(msg + " Dateiliste: " + l.fatal.msg); }
        msg += l.keys ? " Dateiliste (PROPFIND) ok: " + l.keys.length + " Reihen dieses Servers im Ordner."
                      : " PROPFIND nicht möglich (HTTP " + l.status + ") - die Index-Datei im Ordner ersetzt die Dateiliste.";
        if (!GM_getValue("eba_dav_full_" + srvKey(), 0)) {
          msg += " Noch kein vollständiger Abgleich auf diesem Gerät: Jetzt abgleichen holt alle Reihen des Servers.";
        }
        cb(msg);
      });
    });
  });
}

// Remote-Dateien, die die Prüfung nicht bestanden haben, durch den lokalen
// Stand ersetzen - ohne If-Match, nur nach ausdrücklicher Rückfrage.
function davOverwriteBad(cb) {
  var keys = davBadList(), i = 0, okN = 0, msgs = [];
  var step = function() {
    if (i >= keys.length) { return cb(okN + " von " + keys.length + " Dateien überschrieben." + (msgs.length ? " " + msgs.join("; ") : "")); }
    var key = keys[i++];
    var local = GM_getValue(key, "");
    if (typeof local !== "string") { local = ""; }
    var body = davBody(key, local);
    if (body === null) { msgs.push(key + ": lokale Reihe ungültig"); return setTimeout(step, 300); }
    davRequest("PUT", davFileUrl(key), body, {}, function(p) {
      if (p.ok) { okN++; davSetBad(key, false); davSetState(key, p.etag, davSig(key, local)); }
      else { msgs.push(key + ": HTTP " + p.status); }
      setTimeout(step, 300);
    });
  };
  step();
}

// Abschnitt in der openEBA-Konfiguration. Das Passwort wird NIE in das HTML
// geschrieben: die Konfiguration rendert in die Spielseite, fremde Skripte und
// die DevTools lesen dort mit. Das Feld bleibt leer und speichert nur bei
// Eingabe; ein Platzhalter zeigt, ob eines hinterlegt ist.
function davConfigHTML() {
  var h = "<br><b>Abgleich der Historien per WebDAV (z.B. Nextcloud)</b> - Option oben: <i>Historien per WebDAV abgleichen</i>";
  h += "<div style='font-size:0.9em'>Empfohlen: in Nextcloud einen eigenen Ordner <i>openEBA</i> anlegen, ihn per Link freigeben "
     + "mit <i>Hochladen und Bearbeiten erlauben</i> und den Freigabe-Token (letzter Teil des Links) als Benutzer verwenden, "
     + "URL dann <i>https://&lt;host&gt;/public.php/webdav/</i>. So kommt man mit den Zugangsdaten nur an diesen einen Ordner. "
     + "Zweitbeste Wahl: App-Passwort eines eigenen Nutzers mit kleinem Kontingent, URL "
     + "<i>https://&lt;host&gt;/remote.php/dav/files/&lt;nutzer&gt;/openEBA/</i>. Nicht das eigene Konto verwenden. "
     + "<b>Die Zugangsdaten liegen im Klartext im Speicher des Skriptmanagers</b> (auch in dessen Backups und Cloud-Sync).</div>";
  h += "Ordner-URL<br><input type='text' id='eba_dav_url' style='width:90%' placeholder='https://cloud.example.de/public.php/webdav/'><br>";
  h += "Benutzer bzw. Freigabe-Token<br><input type='text' id='eba_dav_user' style='width:45%' autocomplete='off'><br>";
  h += "Passwort bzw. Freigabe-Passwort<br><input type='password' id='eba_dav_pass' style='width:45%' autocomplete='new-password'><br>";
  h += "<label><input type='checkbox' id='eba_dav_food'>Futter-Snapshots mit abgleichen (größter Anteil der Daten)</label>";
  h += "<label><input type='checkbox' id='eba_dav_marks'>Markierungen (Kolonien und gesuchte Arten) mit abgleichen</label>";
  h += "<div><button id='eba_dav_test' type='button'>Verbindung testen</button> ";
  h += "<button id='eba_dav_sync' type='button'>Jetzt abgleichen</button> ";
  h += "<button id='eba_dav_restore' type='button'>Vergessene Reihen wieder zulassen</button> ";
  h += "<button id='eba_dav_overwrite' type='button'>Ungültige Remote-Dateien überschreiben</button> ";
  h += "<button id='eba_dav_clear' type='button'>Zugangsdaten löschen</button></div>";
  h += "<div id='eba_dav_info'></div><div id='eba_dav_status' style='font-size:0.9em;white-space:pre-wrap'></div>";
  return h;
}
function davConfigBind() {
  var passHint = function() {
    $("#eba_dav_pass").val("").attr("placeholder", GM_getValue("eba_dav_pass", "") ? "gespeichert - leer lassen, um es zu behalten" : "");
  };
  var showStatus = function() { $("#eba_dav_status").text(davStatusText()); };
  var showIgnored = function() {
    var n = davIgnoredCount();
    $("#eba_dav_restore").text("Vergessene Reihen wieder zulassen (" + n + ")").prop("disabled", !n);
  };
  showIgnored();
  // Nur eine tatsächliche Änderung macht einen neuen Verbindungstest nötig (die Felder
  // lösen vor "Verbindung testen"/"Jetzt abgleichen" auch ohne Änderung change aus).
  $("#eba_dav_url").val(GM_getValue("eba_dav_url", "")).on("change", function() {
    var v = $.trim($(this).val());
    if (v !== GM_getValue("eba_dav_url", "")) {
      GM_setValue("eba_dav_url", v);
      GM_setValue("eba_dav_ok_ms", 0); // neue Adresse: erst wieder testen
    }
    if (/^http:/i.test($(this).val())) { $("#eba_dav_info").text("Achtung: http:// überträgt die Zugangsdaten unverschlüsselt."); }
  });
  $("#eba_dav_user").val(GM_getValue("eba_dav_user", "")).on("change", function() {
    var v = $.trim($(this).val());
    if (v !== GM_getValue("eba_dav_user", "")) {
      GM_setValue("eba_dav_user", v);
      GM_setValue("eba_dav_ok_ms", 0);
    }
  });
  passHint();
  $("#eba_dav_pass").on("change", function() {
    var v = $(this).val();
    if (v !== "" && v !== GM_getValue("eba_dav_pass", "")) { GM_setValue("eba_dav_pass", v); GM_setValue("eba_dav_ok_ms", 0); }
    passHint();
  });
  $("#eba_dav_food").prop("checked", GM_getValue("eba_dav_food", true)).on("change", function() {
    GM_setValue("eba_dav_food", $(this).prop("checked"));
  });
  $("#eba_dav_marks").prop("checked", GM_getValue("eba_dav_marks", false)).on("change", function() {
    GM_setValue("eba_dav_marks", $(this).prop("checked"));
  });
  showStatus();
  // Ein noch nicht per change gespeichertes Feld vor jeder Aktion übernehmen
  var flush = function() { $("#eba_dav_url, #eba_dav_user, #eba_dav_pass").trigger("change"); };
  $("#eba_dav_test").on("click", function() {
    flush();
    $("#eba_dav_info").text("Teste ...");
    davTest(function(msg) { $("#eba_dav_info").text(msg); showStatus(); });
  });
  $("#eba_dav_sync").on("click", function() {
    flush();
    if (!davConfigured()) { $("#eba_dav_info").text("Bitte Ordner-URL und Benutzer eintragen."); return; }
    if (GM_getValue("eba_enable_history_compaction", false)) {
      $("#eba_dav_info").text("Die Kompaktierung ist eingeschaltet. Sie verträgt sich nicht mit dem Abgleich (ausgedünnte Zeilen kämen vom anderen Gerät zurück) - bitte erst ausschalten.");
      return;
    }
    $("#eba_dav_info").text("Gleiche ab ...");
    davStart(true, function(s) {
      $("#eba_dav_info").text(s.error ? "Abgebrochen: " + s.error : "Fertig.");
      showStatus();
      showIgnored();
    }, function() {
      var pg = davProgress();
      $("#eba_dav_info").text("Gleiche ab ... " + pg.done + " von " + pg.total + " Reihen");
    });
  });
  $("#eba_dav_restore").on("click", function() {
    if (!window.confirm("Alle vergessenen Reihen (ehemalige Kolonien, die hier oder auf einem anderen Gerät vergessen bzw. umgezogen wurden) wieder in den Abgleich aufnehmen? Ihre Dateien liegen noch im Ordner und kommen beim nächsten Abgleich zurück.")) { return; }
    var n = davRestoreIgnored();
    GM_setValue("eba_dav_inv_ms_" + srvKey(), 0);
    showIgnored();
    $("#eba_dav_info").text(n + " Reihen wieder zugelassen.");
  });
  $("#eba_dav_overwrite").on("click", function() {
    var bad = davBadList();
    if (!bad.length) { $("#eba_dav_info").text("Keine ungültigen Remote-Dateien bekannt."); return; }
    if (!window.confirm("Diese Remote-Dateien haben die Prüfung nicht bestanden und werden durch den lokalen Stand ersetzt:\n\n"
      + bad.join("\n") + "\n\nIhr bisheriger Inhalt geht dabei verloren. Gehören sie zu einem Gerät mit neuerer "
      + "openEBA-Version, besser erst dieses Skript aktualisieren.\n\nÜberschreiben?")) { return; }
    $("#eba_dav_info").text("Überschreibe ...");
    davOverwriteBad(function(msg) { $("#eba_dav_info").text(msg); showStatus(); });
  });
  $("#eba_dav_clear").on("click", function() {
    if (!window.confirm("Ordner-URL, Benutzer und Passwort für den Abgleich auf diesem Gerät löschen? Die Historien bleiben erhalten.")) { return; }
    GM_deleteValue("eba_dav_url"); GM_deleteValue("eba_dav_user"); GM_deleteValue("eba_dav_pass");
    GM_setValue("eba_dav_ok_ms", 0);
    $("#eba_dav_url, #eba_dav_user").val("");
    passHint();
    $("#eba_dav_info").text("Zugangsdaten gelöscht.");
  });
}

// ---------------------------------------------------------------------------
// Verlaufsgrafiken (Option eba_enable_history_charts)
// Alles als Funktionsdeklarationen, weil die Init-Schleife oben läuft, bevor
// Variablen weiter unten in der Datei initialisiert wären.
// ---------------------------------------------------------------------------

// Deutsche Zahl mit fester Nachkommastellenzahl und Tausenderpunkt
function ebaFmtNum(x, digits) {
  var neg = x < 0;
  var s = Math.abs(x).toFixed(digits || 0).split(".");
  var out = (neg ? "-" : "") + ebaFmtInt(s[0]);
  return s.length > 1 ? out + "," + s[1] : out;
}

function ebaPad2(n) { return (n < 10 ? "0" : "") + n; }

// Datum/Uhrzeit deutsch: "26.10.2026 14:00" (mode "short": nur Datum, "time": nur Uhrzeit)
function ebaFmtDate(t, mode) {
  var d = ebaBerlinParts(t); // Berliner Zeit, unabhängig von der PC-Zeitzone
  var date = ebaPad2(d.d) + "." + ebaPad2(d.mo) + ".";
  var time = ebaPad2(d.h) + ":" + ebaPad2(d.mi);
  if (mode === "short") { return date; }
  if (mode === "time") { return time; }
  return date + d.y + " " + time;
}

// Runde Achsenschritte: [Start, Ende, Schritt]
function ebaNiceScale(min, max, n) {
  if (!(max > min)) { var pad = Math.abs(min) * 0.05 || 1; min -= pad; max += pad; }
  var raw = (max - min) / n;
  var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
  var f = raw / mag;
  var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step, step];
}

// Wiederverwendbarer Liniengraph als Inline-SVG.
//   container: jQuery-Objekt oder Selektor, wird geleert
//   points:    [[tMs, wert], ...] aufsteigend
//   opts:      width, height, color, fmt(wert)->Text, compact (ohne Achsen),
//              tooltip (bool), unit, extra: [{points, color, name}] weitere Linien,
//              yMin/yMax (feste Achsengrenzen), multiTip (Tooltip zeigt alle Linien
//              zum Zeitpunkt; exactTip: nur exakt gleicher Zeitpunkt, sonst Strich), tipText(punkt)->Text (Zusatz im Tooltip),
//              markFn(punkt)->bool (Punkt als Ring markieren), zeroLine (Nulllinie hervorheben),
//              Linien in extra mit axis2: true laufen auf einer eigenen rechten y-Achse (Beschriftung
//              in Linienfarbe, Format l.fmt), die Hauptlinie bleibt links
// Rückgabe: {min, max, last, first, count, from, to} oder null bei <2 Punkten.
function ebaDrawLineChart(container, points, opts) {
  opts = opts || {};
  var $c = $(container).empty();
  if (!points || points.length < 2) { return null; }
  var W = opts.width || 600, H = opts.height || 220;
  var fmt = opts.fmt || function(v) { return ebaFmtNum(v, 0); };
  var lines = [{ points: points, color: opts.color || "#3CAC56", name: opts.name || "" }];
  $.each(opts.extra || [], function(i, e) { lines.push(e); });
  var tMin = Infinity, tMax = -Infinity, vMin = Infinity, vMax = -Infinity, v2Min = Infinity, v2Max = -Infinity;
  var has2 = false;
  $.each(lines, function(li, l) {
    $.each(l.points || [], function(j, p) {
      if (p[0] < tMin) { tMin = p[0]; } if (p[0] > tMax) { tMax = p[0]; }
      if (l.axis2) {
        has2 = true;
        if (p[1] < v2Min) { v2Min = p[1]; } if (p[1] > v2Max) { v2Max = p[1]; }
      } else {
        if (p[1] < vMin) { vMin = p[1]; } if (p[1] > vMax) { vMax = p[1]; }
      }
    });
  });
  if (opts.yMin != null) { vMin = opts.yMin; }
  if (opts.yMax != null) { vMax = opts.yMax; }
  var compact = !!opts.compact;
  var ml = compact ? 6 : 64, mr = compact ? 6 : (has2 ? 64 : 14), mt = compact ? 6 : 12, mb = compact ? 6 : 26;
  var scale = compact ? (vMax > vMin ? [vMin, vMax, 0] : [vMin - 1, vMax + 1, 0]) : ebaNiceScale(vMin, vMax, 5);
  var y0 = scale[0], y1 = scale[1];
  var tSpan = (tMax > tMin) ? (tMax - tMin) : 1;
  var X = function(t) { return ml + (t - tMin) / tSpan * (W - ml - mr); };
  var Y = function(v) { return mt + (1 - (v - y0) / (y1 - y0)) * (H - mt - mb); };
  var sc2 = has2 ? ebaNiceScale(v2Min, v2Max, 5) : null;
  var Y2 = function(v) { return mt + (1 - (v - sc2[0]) / (sc2[1] - sc2[0])) * (H - mt - mb); };
  var c2 = "#E8963C";
  $.each(lines, function(li, l) { if (l.axis2) { c2 = l.color; } });
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H
    + '" style="display:block;background:#0f2a17;border-radius:3px;max-width:100%">';
  if (!compact) {
    for (var v = y0; v <= y1 + scale[2] / 2; v += scale[2]) {
      var yy = Y(v);
      svg += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="#2a5a36" stroke-width="1"/>';
      svg += '<text x="' + (ml - 6) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#a8d5b3">'
        + fmt(v) + '</text>';
    }
    if (has2 && sc2[2] > 0) {
      for (var v2 = sc2[0]; v2 <= sc2[1] + sc2[2] / 2; v2 += sc2[2]) {
        svg += '<text x="' + (W - mr + 6) + '" y="' + (Y2(v2) + 4).toFixed(1) + '" text-anchor="start" font-size="11" fill="' + c2 + '">'
          + (opts.fmt2 || fmt)(v2) + '</text>';
      }
    }
    if (opts.zeroLine && y0 < 0 && y1 > 0) {
      svg += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1)
        + '" stroke="#e6f5ea" stroke-width="1.5" stroke-dasharray="4 3"/>';
    }
    var longRange = tSpan > 2 * 86400000;
    for (var i = 0; i <= 4; i++) {
      var tt = tMin + tSpan * i / 4, xx = X(tt).toFixed(1);
      svg += '<line x1="' + xx + '" x2="' + xx + '" y1="' + mt + '" y2="' + (H - mb) + '" stroke="#1d4529" stroke-width="1"/>';
      svg += '<text x="' + xx + '" y="' + (H - 8) + '" text-anchor="' + (i == 0 ? "start" : i == 4 ? "end" : "middle")
        + '" font-size="11" fill="#a8d5b3">' + ebaFmtDate(tt, longRange ? "short" : "time") + '</text>';
    }
  }
  $.each(lines, function(li, l) {
    if (!l.points || l.points.length < 2) { return; }
    var d = "";
    var YY = l.axis2 ? Y2 : Y;
    $.each(l.points, function(i, p) { d += (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + YY(p[1]).toFixed(1); });
    svg += '<path d="' + d + '" fill="none" stroke="' + l.color + '" stroke-width="' + (compact ? 1.5 : 2) + '" stroke-linejoin="round"/>';
  });
  if (opts.markFn) {
    $.each(points, function(i, p) {
      if (opts.markFn(p)) {
        svg += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="3" fill="#0f2a17" stroke="'
          + (opts.color || "#3CAC56") + '" stroke-width="1.5"/>';
      }
    });
  }
  svg += '<circle class="eba_chart_marker" r="4" cx="-10" cy="-10" fill="#fff" stroke="#3CAC56" stroke-width="2"/>';
  svg += '</svg>';
  var wrap = $('<div class="eba_chart_wrap" style="position:relative;display:inline-block;max-width:100%"></div>');
  wrap.append(svg);
  $c.append(wrap);
  if (opts.tooltip) {
    var tip = $('<div class="eba_chart_tip" style="display:none;position:absolute;pointer-events:none;background:#0a1d10;color:#e6f5ea;'
      + 'border:1px solid #3CAC56;border-radius:3px;padding:2px 6px;font-size:11px;white-space:nowrap;z-index:10"></div>');
    wrap.append(tip);
    var marker = wrap.find(".eba_chart_marker");
    wrap.find("svg").on("mousemove", function(ev) {
      var rect = this.getBoundingClientRect();
      var px = (ev.clientX - rect.left) * (W / rect.width);
      var best = null, bd = Infinity;
      $.each(points, function(i, p) {
        var dd = Math.abs(X(p[0]) - px);
        if (dd < bd) { bd = dd; best = p; }
      });
      if (!best) { return; }
      var cx = X(best[0]), cy = Y(best[1]);
      marker.attr({ cx: cx, cy: cy });
      var u = opts.unit ? " " + opts.unit : "";
      if (opts.multiTip) {
        // Wert jeder Linie zum nächstgelegenen Zeitpunkt
        var h = $("<div></div>").text(ebaFmtDate(best[0])).html();
        $.each(lines, function(li, l) {
          var q = null, qd = Infinity;
          $.each(l.points || [], function(j, p) {
            var d2 = Math.abs(p[0] - best[0]);
            if (d2 < qd) { qd = d2; q = p; }
          });
          if (opts.exactTip && q && q[0] !== best[0]) { q = null; }
          if (!q && opts.exactTip) {
            h += '<br><span style="color:' + l.color + '">&#9632;</span> '
              + $("<div></div>").text((l.name ? l.name + ": " : "") + "\u2013").html();
          } else if (q) {
            h += '<br><span style="color:' + l.color + '">&#9632;</span> '
              + $("<div></div>").text((l.name ? l.name + ": " : "") + (l.fmt || fmt)(q[1]) + (l.fmt ? "" : u)).html();
          }
        });
        tip.html(h).show();
      } else {
        var extraTxt = opts.tipText ? opts.tipText(best) : "";
        tip.text(ebaFmtDate(best[0]) + ": " + (extraTxt ? extraTxt + " " : "") + fmt(best[1]) + u).show();
      }
      var left = cx * rect.width / W + 10;
      if (left + tip.outerWidth() > rect.width) { left = cx * rect.width / W - 10 - tip.outerWidth(); }
      tip.css({ left: Math.max(0, left), top: Math.max(0, cy * rect.height / H - 26) });
    }).on("mouseleave", function() { tip.hide(); marker.attr({ cx: -10, cy: -10 }); });
  }
  var vals = $.map(points, function(p) { return p[1]; });
  return { min: Math.min.apply(null, vals), max: Math.max.apply(null, vals),
           last: points[points.length - 1][1], first: points[0][1], count: points.length,
           from: points[0][0], to: points[points.length - 1][0] };
}

function ebaMinOf(series) { var m = Infinity; $.each(series, function(i, p) { if (p[1] < m) { m = p[1]; } }); return m; }
function ebaMaxOf(series) { var m = -Infinity; $.each(series, function(i, p) { if (p[1] > m) { m = p[1]; } }); return m; }

// Nur Punkte ab tFrom (inklusive)
function ebaSeriesSince(series, tFrom) {
  return $.grep(series, function(p) { return p[0] >= tFrom; });
}

// Formatierer und Einheit je Messgröße
function ebaMetricFmt(metric) {
  if (metric === "money") { return function(c) { return ebaFmtNum(c / 100, 2); }; }
  if (metric === "tickdur") { return function(ms) { return ebaFmtNum(ms / 1000, 1); }; }
  return function(v) { return ebaFmtNum(Math.round(v), 0); };
}
function ebaMetricUnit(metric) {
  return metric === "money" ? "€" : metric === "tickdur" ? "s" : metric === "pct" ? "%" : "";
}

// Farben der Brut-Linien (Gesamt = Summe aus Eiern, Larven und Puppen).
// Funktion statt var, weil die Seite schon in der Init-Schleife gezeichnet werden kann.
function ebaBroodColors() {
  return { total: "#3CAC56", eggs: "#F2D14B", larvae: "#5BC0EB", cocoons: "#C77DFF" };
}

// Ausbruchschutz eines Formicariums aus der Futter-Historie:
// {points: [[tMs, Prozent], ...], types: {tMs: "PTFE"}, last: Eintrag|null}
// Ohne Glättung: jeder Tick ein Punkt, damit Erneuerungen als Sprung sichtbar bleiben.
function ebaFormiEscapeSeries(id) {
  var res = { points: [], types: {}, last: null };
  var rows = ebaFoodSeries(id);
  $.each(rows, function(i, r) {
    if (r.escapePct == null || isNaN(r.escapePct)) { return; }
    res.points.push([r.t, r.escapePct]);
    res.types[r.t] = r.escapeType;
  });
  res.points.sort(function(a, b) { return a[0] - b[0]; });
  var lr = rows.length ? rows[rows.length - 1] : null;
  if (lr && lr.escapePct != null && !isNaN(lr.escapePct)) { res.last = lr; }
  return res;
}

// Brut = Eier + Larven + Puppen je Zeitpunkt
function ebaFormiBroodSeries(id) {
  var out = [];
  $.each(ebaFormiRows(id), function(i, r) {
    if (r.eggs == null && r.larvae == null && r.cocoons == null) { return; }
    out.push([r.t, (r.eggs || 0) + (r.larvae || 0) + (r.cocoons || 0)]);
  });
  return out;
}

// --- Hover im Header ---------------------------------------------------------

function enableHistoryCharts() {
  enableHistoryHeaderHover();
  enableHistoryPage();
}

function ebaIsStatsPage() { return /stats\.php$/.test(location.pathname); }

// Textknoten "Geld: ..." und "Punkte: ..." in der Statusbox in Spans wickeln.
// Der Text bleibt unverändert, daher funktionieren die Regexe in
// insertPointsDiff() und readStatusMoney()/readStatusPoints() weiter.
function enableHistoryHeaderHover() {
  var status = $("div#status");
  if (!status.length) { return; }
  var defs = [[/^\s*Geld:/, "money", "Geld"], [/^\s*Punkte:/, "points", "Punkte"]];
  var nodes = [];
  var walk = function(el) {
    $.each(el.childNodes, function(i, n) {
      if (n.nodeType === 3) { nodes.push(n); }
      else if (n.nodeType === 1 && n.id !== "headercountdown" && n.id !== "message" && n.id !== "error") { walk(n); }
    });
  };
  walk(status[0]);
  $.each(nodes, function(i, n) {
    $.each(defs, function(j, d) {
      if (!d[0].test(n.nodeValue)) { return; }
      var span = document.createElement("span");
      span.className = "eba_hist_hover";
      span.setAttribute("data-metric", d[1]);
      span.setAttribute("data-label", d[2]);
      span.style.cursor = "pointer";
      n.parentNode.replaceChild(span, n);
      span.appendChild(n);
      return false;
    });
  });
  var pop = null;
  var hide = function() { if (pop) { pop.remove(); pop = null; } };
  status.on("mouseenter", ".eba_hist_hover", function() {
    hide();
    var el = $(this), metric = el.attr("data-metric");
    var all = ebaGlobalSeries(metric);
    var recent = ebaSeriesSince(all, getServerNow() - 7 * 86400000);
    var pts = recent.length >= 2 ? recent : all;
    pop = $('<div class="eba_hist_pop" style="position:absolute;z-index:9999;width:260px;padding:6px 8px;background:#14391f;'
      + 'color:#e6f5ea;border:1px solid #3CAC56;border-radius:4px;font-size:11px;line-height:1.4;text-align:left;'
      + 'box-shadow:0 2px 8px rgba(0,0,0,.5)"></div>');
    pop.append('<div style="font-weight:bold;margin-bottom:3px">' + el.attr("data-label") + '-Verlauf</div>');
    var chart = $('<div></div>');
    pop.append(chart);
    var fmt = ebaMetricFmt(metric);
    var info = ebaDrawLineChart(chart, pts, { width: 244, height: 80, compact: true, fmt: fmt });
    if (!info) {
      chart.remove();
      pop.append("Noch keine Daten &ndash; Option 'Geld, Punkte und Tickl&auml;nge historisieren' aktivieren");
    } else {
      var u = ebaMetricUnit(metric) ? " " + ebaMetricUnit(metric) : "";
      pop.append("Min: " + fmt(info.min) + u + " &middot; Max: " + fmt(info.max) + u
        + "<br>Aktuell: " + fmt(info.last) + u
        + "<br>" + ebaFmtDate(info.from) + " &ndash; " + ebaFmtDate(info.to)
        + "<br><i>Klick: Detailseite</i>");
    }
    $("body").append(pop);
    var off = el.offset();
    pop.css({ left: Math.max(4, Math.min(off.left, $(window).width() - 280)), top: off.top + el.outerHeight() + 4 });
  }).on("mouseleave", ".eba_hist_hover", hide).on("click", ".eba_hist_hover", function() {
    hide();
    if (ebaIsStatsPage()) {
      location.hash = "eba-verlauf";
      renderHistoryPage();
    } else {
      location.href = "/stats.php#eba-verlauf";
    }
  });
}

// --- Detailseite unter Statistik --------------------------------------------

function enableHistoryPage() {
  if (!$("#shopmenu:contains('Statistik')").length) { return; }
  if (!$("#eba_verlauf_start").length) {
    $("#shopmenucats").append("<a id='eba_verlauf_start' href='/stats.php#eba-verlauf'>openEBA-Verlauf</a>");
  }
  ebaPlaceVerlaufLink();
  $("#eba_verlauf_start").on("click", function(e) {
    if (ebaIsStatsPage()) {
      e.preventDefault();
      location.hash = "eba-verlauf";
      renderHistoryPage();
    }
  });
  if (ebaHistHash() && ebaIsStatsPage()) { renderHistoryPage(); }
}

// "openEBA-Verlauf" gehört direkt unter "openEBA" (vor das <hr> der Bookmarks),
// egal in welcher Reihenfolge die Menüpunkte eingefügt werden.
function ebaPlaceVerlaufLink() {
  var cfg = $("#eba_config_start"), v = $("#eba_verlauf_start");
  if (!cfg.length || !v.length) { return; }
  if (cfg.next().is("br.eba_verlauf_br") && cfg.next().next().is(v)) { return; }
  v.prev("br.eba_verlauf_br").remove();
  v.detach();
  v.insertAfter(cfg);
  $("<br class='eba_verlauf_br'>").insertBefore(v);
}

// Hash der Verlaufsseite: null oder {id} (id = Formicarium zum Aufklappen oder "")
function ebaHistHash() {
  var m = /^#eba-verlauf(?:-(\d+))?$/.exec(location.hash);
  return m ? { id: m[1] || "" } : null;
}

function renderHistoryPage(rangeKey) {
  var mainArea = $("td[width='700px']");
  if (!mainArea.length) { return; }
  var ranges = [["24h", "24 Stunden", 86400000], ["7d", "7 Tage", 7 * 86400000],
                ["30d", "30 Tage", 30 * 86400000], ["all", "Alles", 0]];
  var cur = rangeKey || "7d";
  var span = 0, btns = "";
  $.each(ranges, function(i, r) {
    if (r[0] === cur) { span = r[2]; }
    btns += "<button type='button' class='eba_range' data-range='" + r[0] + "'"
      + (r[0] === cur ? " disabled" : "") + ">" + r[1] + "</button> ";
  });
  mainArea.empty();
  var page = $("<div id='shopitem' class='eba_verlauf'></div>");
  page.append("<h3>openEBA-Verlauf (" + srvName(srvKey()) + ")</h3><div>Zeitraum: " + btns + "</div>");
  mainArea.append(page);
  page.on("click", ".eba_range", function() { renderHistoryPage($(this).attr("data-range")); });
  var since = span ? getServerNow() - span : 0;
  var add = function(target, title, series, metric, extra, o) {
    o = o || {};
    var box = $("<div style='margin:10px 0'></div>");
    box.append("<b>" + title + "</b><br>");
    if (o.legend) {
      var lg = "<div style='font-size:0.9em;margin:2px 0'>";
      $.each(o.legend, function(i, l) {
        lg += "<span style='margin-right:12px'><span style='color:" + l[1] + "'>&#9632;</span> " + l[0] + "</span>";
      });
      box.append(lg + "</div>");
    }
    var holder = $("<div></div>");
    box.append(holder);
    target.append(box);
    var ex = [];
    $.each(extra || [], function(i, e) { ex.push({ points: ebaSeriesSince(e.points, since), color: e.color, name: e.name, axis2: e.axis2, fmt: e.fmt }); });
    var fmt = o.fmt || ebaMetricFmt(metric), unit = o.unit != null ? o.unit : ebaMetricUnit(metric);
    if (o.emptyHint && !series.length) {
      holder.text(o.emptyHint);
      return;
    }
    var info = ebaDrawLineChart(holder, ebaSeriesSince(series, since), $.extend({ width: 660, height: 220,
      color: o.color || "#3CAC56", fmt: fmt, unit: unit, tooltip: true, extra: ex }, o.chart || {}));
    if (!info) {
      holder.text("Im gewählten Zeitraum noch keine (ausreichenden) Daten.");
    } else if (!o.noStats) {
      var u = unit ? " " + unit : "";
      box.append("<div style='font-size:0.9em'>Min " + fmt(info.min) + u + " &middot; Max " + fmt(info.max) + u
        + " &middot; Aktuell " + fmt(info.last) + u + " (" + info.count + " Messwerte)</div>");
    }
    if (o.sub) { box.append("<div style='font-size:0.9em'>" + o.sub + "</div>"); }
  };
  add(page, "Geld (&euro;)", ebaGlobalSeries("money"), "money");
  add(page, "Punkte", ebaGlobalSeries("points"), "points");
  add(page, "Punkte pro Tick", ebaPointsPerTickSeries(), "points", null, { color: "#E8963C",
    fmt: function(v) { return ebaFmtNum(v, 1); },
    chart: { markFn: function(p) { return p[2] > 1; },
             tipText: function(p) { return p[2] > 1 ? "\u00D8 \u00FCber " + p[2] + " Ticks:" : ""; } } });
  add(page, "Tickl&auml;nge (Sekunden)", ebaGlobalSeries("tickdur"), "tickdur");
  var open = ebaHistOpenLoad();
  var jumpId = (ebaHistHash() || {}).id || "";
  if (jumpId) { open[jumpId] = 1; ebaHistOpenSave(open); }
  var hs = "style='cursor:pointer;background:#14391f;color:#e6f5ea;border:1px solid #3CAC56;border-radius:3px;"
    + "padding:4px 8px;margin:4px 0;user-select:none'";
  ebaHistStockSection(page, add, since, open, hs);
  if (ebaTickEdit()) { ebaHistRowsSection(page, open, hs, function() { renderHistoryPage(cur); }); }
  var ids = ebaFormiIds();
  ids.sort(function(a, b) { return parseInt(a, 10) - parseInt(b, 10); });
  if (!ids.length) {
    page.append("<p>Keine Formicarien-Historie vorhanden (Option <i>Formicarien-Statistik</i> aktivieren).</p>");
    return;
  }
  // Formicarien: je Gruppe eingeklappt, Diagramme werden erst beim Aufklappen gezeichnet
  var act = ebaFormiActiveIds();
  var activeList = [], formerList = [];
  $.each(ids, function(i, id) { ((act && $.inArray(id, act) < 0) ? formerList : activeList).push(id); });
  var bar = $("<div style='margin:12px 0 4px'><b>Formicarien</b> "
    + "<button type='button' class='eba_formi_all' data-open='1'>alle aufklappen</button> "
    + "<button type='button' class='eba_formi_all' data-open='0'>alle zuklappen</button></div>");
  page.append(bar);
  var activeBox = $("<div class='eba_formi_active'></div>");
  page.append(activeBox);
  var drawGroup = function(g) {
    var id = g.attr("data-id"), body = g.find(".eba_formi_body");
    body.empty();
    // Arbeiterinnen und Punkte wachsen proportional: eine Grafik, Punkte auf eigener rechter Achse
    var ptsS = ebaFormiSeries(id, "points");
    add(body, "Arbeiterinnen (gr&uuml;n, links) und Punkte (orange, rechts)", ebaFormiSeries(id, "ants"), "count",
      [{ points: ptsS, color: "#E8963C", name: "Punkte", axis2: true, fmt: ebaMetricFmt("points") }],
      { chart: { multiTip: true, name: "Arbeiterinnen" },
        legend: [["Arbeiterinnen", "#3CAC56"], ["Punkte", "#E8963C"]] });
    // Punktezuwachs je Tick: zeigt, ob eine noch nicht ausgewachsene Kolonie stagniert
    var pt = ebaFormiPointsPerTick(id), subs = [];
    var mx = ebaMaxPoints(ebaFormiKind(id), pt.queens, isSpeedServer());
    if (pt.points != null && mx && !mx.unknown && mx.points != null) {
      var rest = mx.points - pt.points;
      subs.push(rest > 0 ? "Bis zum Maximum fehlen " + ebaFmtInt(rest) + " Punkte (Maximum " + ebaFmtInt(mx.points) + ")."
                         : "Maximum von " + ebaFmtInt(mx.points) + " Punkten erreicht.");
    }
    if (pt.stagnant != null && pt.stagnant >= 2) {
      var hrs = pt.stagnant * getTickMinutes() / 60;
      subs.push((pt.neverGrew ? "Im gesamten Verlauf" : "Seit " + ebaFmtNum(hrs, hrs < 10 && hrs % 1 ? 1 : 0) + " h")
        + " ohne Zuwachs (" + pt.stagnant + " Ticks).");
    }
    add(body, "Punktezuwachs je Tick", pt.series, "points", null, { color: "#E8963C", sub: subs.join(" "),
      fmt: function(v) { return ebaFmtNum(v, 1); },
      chart: { zeroLine: true, yMin: Math.min(0, ebaMinOf(pt.series)), yMax: Math.max(0, ebaMaxOf(pt.series)),
               markFn: function(p) { return p[2] > 1; },
               tipText: function(p) { return p[2] > 1 ? "\u00D8 \u00FCber " + p[2] + " Ticks:" : ""; } } });
    var bc = ebaBroodColors();
    add(body, "Brut", ebaFormiBroodSeries(id), "count", [
      { points: ebaFormiSeries(id, "eggs"), color: bc.eggs, name: "Eier" },
      { points: ebaFormiSeries(id, "larvae"), color: bc.larvae, name: "Larven" },
      { points: ebaFormiSeries(id, "cocoons"), color: bc.cocoons, name: "Puppen" }
    ], { color: bc.total, chart: { multiTip: true, name: "Gesamt" },
         legend: [["Eier", bc.eggs], ["Larven", bc.larvae], ["Puppen", bc.cocoons], ["Gesamt", bc.total]] });
    var esc = ebaFormiEscapeSeries(id);
    add(body, "Ausbruchschutz (%)", esc.points, "pct", null, { color: "#4FC3F7", fmt: function(v) { return ebaFmtNum(v, 1); },
      chart: { yMin: 0, yMax: 100, tipText: function(p) { return esc.types[p[0]] || ""; } },
      emptyHint: "Noch keine Werte – werden ab dem nächsten Tick beim Abruf der Detailseite erfasst; "
        + "benötigt die Option „Futterbestand und Ausbruchschutz pro Tick festhalten“." });
    add(body, "Hunger in % (Zucker gr&uuml;n, Protein orange)", ebaFormiSeries(id, "sugar"), "pct",
      [{ points: ebaFormiSeries(id, "protein"), color: "#E8963C", name: "Protein" }],
      { fmt: function(v) { return ebaFmtNum(v, 1); }, chart: { multiTip: true, exactTip: true, name: "Zucker" } });
  };
  var setGroup = function(g, isOpen) {
    var id = g.attr("data-id");
    g.find(".eba_formi_arrow").text(isOpen ? "\u25BE" : "\u25B8");
    g.find(".eba_formi_body").toggle(isOpen);
    g.attr("data-open", isOpen ? "1" : "0");
    if (isOpen) { drawGroup(g); open[id] = 1; } else { g.find(".eba_formi_body").empty(); delete open[id]; }
    ebaHistOpenSave(open);
  };
  var addGroup = function(target, id, former) {
    var kind = ebaFormiKind(id);
    var ants = ebaFormiSeries(id, "ants"), pts = ebaFormiSeries(id, "points");
    var cur = [];
    if (ants.length) { cur.push(ebaFmtNum(ants[ants.length - 1][1], 0) + " Arbeiterinnen"); }
    if (pts.length) { cur.push(ebaFmtNum(pts[pts.length - 1][1], 0) + " Punkte"); }
    if (former) {
      var rows = ebaFormiRows(id);
      if (rows.length) { cur.push("zuletzt erfasst " + formatStatTime(rows[rows.length - 1].t)); }
    }
    var g = $("<div class='eba_formi_group' data-id='" + id + "' data-open='0'></div>");
    g.append("<div class='eba_formi_head' " + hs + "><span class='eba_formi_arrow'>\u25B8</span> <b>Formicarium " + id
      + (kind ? " (" + $("<div>").text(kind).html() + ")" : "") + "</b>"
      + (cur.length ? " <span style='color:#a8d5b3;font-size:0.9em'>&ndash; " + cur.join(" &middot; ") + "</span>" : "")
      + (former ? " <button type='button' class='eba_formi_forget' data-id='" + id + "' style='float:right'>Vergessen</button>" : "")
      + " <a href='javascript:void(0)' class='eba_formi_csv' data-id='" + id + "' style='float:right;margin-right:8px;color:inherit;font-size:0.9em'>CSV</a>"
      + "</div>");
    g.append("<div class='eba_formi_body' style='display:none;padding-left:8px'></div>");
    target.append(g);
    if (open[id] && (!former || id === jumpId)) { setGroup(g, true); }
  };
  $.each(activeList, function(i, id) { addGroup(activeBox, id, false); });
  if (formerList.length) {
    var fs = "style='cursor:pointer;background:#2a2a2a;color:#ddd;border:1px solid #777;border-radius:3px;"
      + "padding:4px 8px;margin:12px 0 4px;user-select:none'";
    var fSec = $("<div class='eba_former' data-open='0'></div>");
    fSec.append("<div class='eba_former_head' " + fs + "><span class='eba_former_arrow'>\u25B8</span> <b>Ehemalige Kolonien ("
      + formerList.length + ")</b></div>");
    var fBody = $("<div class='eba_former_body' style='display:none;padding-left:8px'></div>");
    fSec.append(fBody);
    page.append(fSec);
    $.each(formerList, function(i, id) { addGroup(fBody, id, true); });
  }
  page.on("click", ".eba_formi_head", function() {
    var g = $(this).closest(".eba_formi_group");
    setGroup(g, g.attr("data-open") !== "1");
  });
  page.on("click", ".eba_former_head", function() {
    var sec = $(this).closest(".eba_former");
    var isOpen = sec.attr("data-open") !== "1";
    sec.attr("data-open", isOpen ? "1" : "0");
    sec.find(".eba_former_arrow").text(isOpen ? "\u25BE" : "\u25B8");
    sec.find(".eba_former_body").toggle(isOpen);
    if (!isOpen) { return; }
    sec.find(".eba_formi_group").each(function() {
      var g = $(this);
      if (open[g.attr("data-id")] && g.attr("data-open") !== "1") { setGroup(g, true); }
    });
  });
  page.on("click", ".eba_formi_forget", function(e) {
    e.stopPropagation();
    var id = $(this).attr("data-id");
    var kind = ebaFormiKind(id) || "unbekannte Art";
    var n = ebaFormiRows(id).length;
    if (!window.confirm("Ehemalige Kolonie vergessen?\n\n" + kind + ", Formicarium " + id + " (" + n + " Zeilen)\n\n"
      + "Verlauf und Futterdaten werden auf diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.\n\n"
      + "Eine Datei auf dem WebDAV-Server bleibt bestehen, andere Geräte behalten ihre Kopie. "
      + "Der Abgleich lädt die Reihe nicht von selbst wieder herunter.")) { return; }
    ebaForgetFormi(id);
    delete open[id];
    ebaHistOpenSave(open);
    renderHistoryPage(cur);
  });
  page.on("click", ".eba_formi_csv", function(e) {
    e.stopPropagation();
    e.preventDefault();
    ebaDownloadFormiCsv($(this).attr("data-id"));
  });
  if (jumpId) {
    var jg = page.find(".eba_formi_group[data-id='" + jumpId + "']").first();
    if (jg.length) {
      var fh = jg.closest(".eba_former");
      if (fh.length && fh.attr("data-open") !== "1") { fh.find(".eba_former_head").first().click(); }
      if (jg.attr("data-open") !== "1") { setGroup(jg, true); }
      if (jg[0].scrollIntoView) { jg[0].scrollIntoView(); }
    }
  }
  page.on("click", ".eba_formi_all", function() {
    var o = $(this).attr("data-open") === "1";
    activeBox.find(".eba_formi_group").each(function() { setGroup($(this), o); });
  });
}

// Futtergruppen der Lager-Grafiken. Zuordnung nach Name; alles, was in keiner
// Liste steht, zählt zum Protein (rest:true). Neue Sorten hier eintragen.
function ebaStockFoodGroups() {
  return [
    { key: "sugar", name: "Zucker", color: "#F2D14B", items: ["gemixtes Zuckerwasser", "Zuckerwasser", "Honig"] },
    { key: "protein", name: "Protein", color: "#E8963C", rest: true },
    { key: "grain", name: "Körner", color: "#C77DFF", items: ["Löwenzahnsamen", "Grassamen"] },
    { key: "leaf", name: "Blätter", color: "#3CAC56", items: ["Brombeerblätter"] }
  ];
}
// Gruppenschlüssel zu einem Futternamen
function ebaStockFoodGroupOf(name) {
  var gs = ebaStockFoodGroups(), rest = null;
  for (var i = 0; i < gs.length; i++) {
    if (gs[i].rest) { rest = gs[i].key; }
    else if ($.inArray(name, gs[i].items) >= 0) { return gs[i].key; }
  }
  return rest;
}
// Summe je Gruppe für eine Zeile aus ebaStockSeries("food"): {Gruppenschlüssel: Gramm}
function ebaStockGroupSums(row) {
  var sums = {};
  $.each(ebaStockFoodGroups(), function(i, g) { sums[g.key] = 0; });
  $.each(row.values, function(n, v) { sums[ebaStockFoodGroupOf(n)] += v; });
  return sums;
}
// Einheit für Gramm-Diagramme: ab 5 kg im Maximum in kg, sonst Gramm.
function ebaStockUnit(maxGram) {
  if (maxGram >= 5000) { return { div: 1000, unit: "kg", fmt: function(v) { return ebaFmtNum(v, 1); } }; }
  return { div: 1, unit: "g", fmt: function(v) { return ebaFmtNum(v, 0); } };
}
// Alle Namen einer Lagerreihe, alphabetisch
function ebaStockNames(rows) {
  var seen = {}, out = [];
  $.each(rows, function(i, r) { $.each(r.values, function(n) { if (!seen[n]) { seen[n] = 1; out.push(n); } }); });
  return out.sort();
}

// Bereich "Lager" der Verlaufsseite: Futter nach Art, Einzelsorten je Gruppe, Zubehör.
// add = Zeichenfunktion aus renderHistoryPage, since = Zeitraum-Beginn (ms),
// open = Auf/Zu-Zustand der Sitzung, hs = Stil der Kopfzeilen.
function ebaHistStockSection(page, add, since, open, hs) {
  var food = ebaStockSeries("food"), acc = ebaStockSeries("acc");
  var sec = $("<div class='eba_lager' data-open='0' style='margin:12px 0'></div>");
  page.append(sec);
  if (!food.length && !acc.length) {
    sec.append("<b>Lager</b><p>Noch keine Lagerdaten &ndash; Option &bdquo;Lagerbestand je Tick festhalten&ldquo; "
      + "aktivieren und einmal die Lagerseite &ouml;ffnen.</p>");
    return;
  }
  var groups = ebaStockFoodGroups();
  var esc = function(t) { return $("<div>").text(t).html(); };
  var sum = [];
  if (food.length) {
    var ls = ebaStockGroupSums(food[food.length - 1]);
    $.each(groups, function(i, g) { sum.push(g.name + " " + ebaFmtNum(ls[g.key] / 1000, 1) + " kg"); });
  }
  var palette = ["#3CAC56", "#E8963C", "#5BC0EB", "#F2D14B", "#C77DFF", "#FF6B6B", "#4FC3F7", "#A5D6A7", "#FFB74D", "#BA68C8", "#90A4AE", "#F06292"];
  // Mehrlinien-Diagramm der Werte einer Namensliste (nur Namen mit Bestand > 0 im Zeitraum)
  var multi = function(target, title, rows, names, gram) {
    var inR = $.grep(rows, function(r) { return r.t >= since; });
    var list = [];
    $.each(names, function(i, n) {
      var mx = 0;
      $.each(inR, function(j, r) { if ((r.values[n] || 0) > mx) { mx = r.values[n]; } });
      if (mx > 0) { list.push({ name: n, max: mx }); }
    });
    list.sort(function(a, b) { return b.max - a.max; });
    if (!list.length) { target.append("<p style='font-size:0.9em'>Im gew&auml;hlten Zeitraum kein Bestand.</p>"); return; }
    var u = gram ? ebaStockUnit(list[0].max) : { div: 1, unit: "", fmt: function(v) { return ebaFmtNum(v, 0); } };
    var lines = $.map(list, function(l, i) {
      return { name: l.name, color: palette[i % palette.length], points: $.map(rows, function(r) { return [[r.t, (r.values[l.name] || 0) / u.div]]; }) };
    });
    var legend = $.map(lines, function(l) { return [[esc(l.name), l.color]]; });
    add(target, title + (u.unit ? " (" + u.unit + ")" : ""), lines[0].points, "", lines.slice(1),
      { color: lines[0].color, fmt: u.fmt, unit: u.unit, legend: legend, noStats: true, chart: { multiTip: true, name: lines[0].name, yMin: 0 } });
  };
  var drawSub = function(sub) {
    var key = sub.attr("data-key"), body = sub.find(".eba_lager_sub_body");
    body.empty();
    if (key === "acc") { multi(body, "Zubeh&ouml;r (St&uuml;ck)", acc, ebaStockNames(acc), false); return; }
    var names = [];
    $.each(food, function(i, r) { $.each(r.values, function(n) { if (ebaStockFoodGroupOf(n) === key && $.inArray(n, names) < 0) { names.push(n); } }); });
    var g = $.grep(groups, function(x) { return x.key === key; })[0];
    multi(body, g.name + " nach Sorte", food, names, true);
  };
  var setSub = function(sub, isOpen) {
    var key = sub.attr("data-key");
    sub.find(".eba_lager_sub_arrow").text(isOpen ? "▾" : "▸");
    sub.find(".eba_lager_sub_body").toggle(isOpen);
    sub.attr("data-open", isOpen ? "1" : "0");
    if (isOpen) { drawSub(sub); open["lager_" + key] = 1; } else { sub.find(".eba_lager_sub_body").empty(); delete open["lager_" + key]; }
    ebaHistOpenSave(open);
  };
  var addSub = function(body, key, title) {
    var sub = $("<div class='eba_lager_sub' data-key='" + key + "' data-open='0'></div>");
    sub.append("<div class='eba_lager_sub_head' " + hs + "><span class='eba_lager_sub_arrow'>▸</span> <b>" + title + "</b></div>");
    sub.append("<div class='eba_lager_sub_body' style='display:none;padding-left:8px'></div>");
    body.append(sub);
    if (open["lager_" + key]) { setSub(sub, true); }
  };
  var drawMain = function() {
    var body = sec.find(".eba_lager_body").empty();
    if (food.length) {
      var rows = $.grep(food, function(r) { return r.t >= since; });
      var mx = 0, per = {};
      $.each(groups, function(i, g) { per[g.key] = []; });
      $.each(rows, function(i, r) {
        var sm = ebaStockGroupSums(r);
        $.each(groups, function(j, g) { per[g.key].push([r.t, sm[g.key]]); if (sm[g.key] > mx) { mx = sm[g.key]; } });
      });
      var u = ebaStockUnit(mx);
      var sc = function(pts) { return $.map(pts, function(p) { return [[p[0], p[1] / u.div]]; }); };
      add(body, "Futtervorrat nach Art (" + u.unit + ")", sc(per[groups[0].key]), "", $.map(groups.slice(1), function(g) {
        return { points: sc(per[g.key]), color: g.color, name: g.name };
      }), { color: groups[0].color, fmt: u.fmt, unit: u.unit, noStats: true,
            legend: $.map(groups, function(g) { return [[g.name, g.color]]; }),
            chart: { multiTip: true, name: groups[0].name, yMin: 0 } });
      $.each(groups, function(i, g) { addSub(body, g.key, g.name + " nach Sorte"); });
    }
    if (acc.length) { addSub(body, "acc", "Zubeh&ouml;r"); }
  };
  sec.append("<div class='eba_lager_head' " + hs + "><span class='eba_lager_arrow'>▸</span> <b>Lager</b>"
    + (sum.length ? " <span style='color:#a8d5b3;font-size:0.9em'>&ndash; " + sum.join(" &middot; ") + "</span>" : "") + "</div>");
  sec.append("<div class='eba_lager_body' style='display:none;padding-left:8px'></div>");
  var setMain = function(isOpen) {
    sec.attr("data-open", isOpen ? "1" : "0");
    sec.find(".eba_lager_arrow").text(isOpen ? "▾" : "▸");
    sec.find(".eba_lager_body").toggle(isOpen);
    if (isOpen) { drawMain(); open.lager = 1; } else { sec.find(".eba_lager_body").empty(); delete open.lager; }
    ebaHistOpenSave(open);
  };
  sec.on("click", ".eba_lager_head", function() { setMain(sec.attr("data-open") !== "1"); });
  sec.on("click", ".eba_lager_sub_head", function() {
    var sub = $(this).closest(".eba_lager_sub");
    setSub(sub, sub.attr("data-open") !== "1");
  });
  if (open.lager) { setMain(true); }
}

// Datentabellen: die Zeilen der globalen Reihen (Geld, Punkte, Tickdauer, Suchen,
// Lager), neueste zuerst, je Zeile mit Papierkorb. Eine falsche Zeile (z.B. ein
// Fehlaufruf mit falschen Werten) lässt sich so entfernen; ein Tombstone sorgt
// dafür, dass sie der WebDAV-Abgleich nicht zurückholt (siehe ebaRowDelRemove()).
var EBA_ROWS_STATE = { sel: null, all: true, n: 30 };
function ebaHistRowsSection(page, open, hs, rerender) {
  var defs = [["money", "Geld"], ["points", "Punkte"], ["tickdur", "Tickl\u00E4nge"], ["foodsearch", "Futtersuchen"],
    ["antsearch", "Ameisensuchen"], ["stock_food", "Lager Futter"], ["stock_acc", "Lager Zubeh\u00F6r"],
    ["stock_nest", "Lager Nester"], ["stock_furn", "Lager M\u00F6bel"], ["stock_ants", "Lager Ameisen"],
    ["shopprice", "Ankaufspreise"]];
  var avail = $.grep(defs, function(d) {
    var v = GM_getValue(histKey(d[0]), "");
    return typeof v === "string" && v.indexOf("\n") >= 0;
  });
  if (!avail.length) { return; }
  var st = EBA_ROWS_STATE;
  if (!st.sel || !$.grep(avail, function(d) { return d[0] === st.sel; }).length) { st.sel = avail[0][0]; }
  var sec = $("<div class='eba_rows' data-open='0' style='margin:12px 0'></div>");
  page.append(sec);
  sec.append("<div class='eba_rows_head' " + hs + "><span class='eba_rows_arrow'>\u25B8</span> <b>Datentabellen</b> "
    + "<span style='color:#a8d5b3;font-size:0.9em'>&ndash; Zeilen ansehen und falsche Zeilen l&ouml;schen</span></div>");
  var body = $("<div class='eba_rows_body' style='display:none;padding-left:8px'></div>");
  sec.append(body);
  var rowsOf = function(name) {
    var key = histKey(name), kind = davKind(key), out = [];
    var lines = ("" + GM_getValue(key, "")).split("\n");
    for (var i = 1; i < lines.length; i++) {
      var line = lines[i];
      if (!line || (kind === "search" && line.indexOf("H\t") === 0)) { continue; }
      var rk = ebaRowDelRowKey(kind, NaN, line);
      if (rk === null) { continue; }
      var f = line.split("\t"), t = parseFloat(f[0]), text;
      if (kind === "search") { text = f.slice(1).join(" | "); }
      else {
        t = t * 60000;
        if (kind === "stock") { text = f.slice(1).join(", ") || "(leer)"; }
        else {
          var v = parseFloat(f[1]);
          text = isNaN(v) ? f.slice(1).join(" ") : ebaMetricFmt(name)(v) + (ebaMetricUnit(name) ? " " + ebaMetricUnit(name) : "");
        }
      }
      out.push({ rk: rk, t: t, text: text });
    }
    out.reverse(); // neueste zuerst
    return out;
  };
  var draw = function() {
    body.empty();
    var name = st.sel, key = histKey(name), kind = davKind(key);
    var label = $.grep(avail, function(d) { return d[0] === name; })[0][1];
    var sel = $("<select class='eba_rows_sel'></select>");
    $.each(avail, function(i, d) { sel.append($("<option></option>").attr("value", d[0]).text(d[1]).prop("selected", d[0] === name)); });
    sel.on("change", function() { st.sel = $(this).val(); st.n = 30; draw(); });
    body.append($("<div style='margin:4px 0'></div>").append("Reihe: ").append(sel));
    if (kind !== "search") {
      var cb = $("<input type='checkbox' class='eba_rows_all'>").prop("checked", st.all).on("change", function() { st.all = this.checked; });
      body.append($("<div style='margin:4px 0;font-size:0.9em'></div>").append($("<label></label>").append(cb)
        .append(" Beim L&ouml;schen alle Reihen dieses Servers zu genau diesem Zeitpunkt l&ouml;schen "
          + "(Geld, Punkte, Tickl&auml;nge, Lager, Kolonien &ndash; ein Fehlaufruf betrifft meist alle)")));
    }
    var rows = rowsOf(name);
    if (!rows.length) { body.append("<p>Keine Zeilen.</p>"); return; }
    var tbl = $("<table class='liste' style='border-collapse:collapse;font-size:0.9em'></table>");
    tbl.append("<tr class='liste'><td class='liste'>Zeitpunkt</td><td class='liste'>" + (kind === "search" ? "Ergebnis" : "Wert")
      + "</td><td class='liste'></td></tr>");
    $.each(rows.slice(0, st.n), function(i, row) {
      var tr = $("<tr></tr>").addClass(i % 2 ? "color2" : "color1");
      tr.append($("<td class='liste'></td>").text(formatStatTime(row.t)));
      tr.append($("<td class='liste' style='text-align:left;word-break:break-word'></td>").text(row.text));
      var del = $("<a href='javascript:void(0)' class='eba_rowdel' title='Zeile l\u00F6schen' style='text-decoration:none'>\uD83D\uDDD1</a>");
      del.on("click", function(ev) {
        ev.preventDefault();
        var targets = [key], names = label;
        if (kind !== "search" && st.all) {
          var at = ebaRowDelSeriesAt(row.rk);
          if (at.length && $.inArray(key, at) >= 0) {
            targets = at;
            names = $.map(at, function(k) { return ebaRowDelLabel(k); }).join(", ");
          }
        }
        var msg = "Zeile l\u00F6schen?\n\nZeitpunkt: " + formatStatTime(row.t) + "\n" + label + ": " + row.text + "\n\n"
          + (targets.length > 1 ? "Gel\u00F6scht wird dieser Zeitpunkt in " + targets.length + " Reihen: " + names + "."
                                : "Gel\u00F6scht wird nur diese Zeile der Reihe " + label + ".")
          + "\n\nDas l\u00E4sst sich nicht r\u00FCckg\u00E4ngig machen. Mit WebDAV-Abgleich wird die L\u00F6schung auf die anderen Ger\u00E4te \u00FCbertragen.";
        if (!window.confirm(msg)) { return; }
        var entries = [];
        $.each(targets, function(j, k) { entries.push([k, row.rk]); });
        ebaRowDelRemove(entries);
        open.rows = 1;
        ebaHistOpenSave(open);
        rerender();
      });
      tr.append($("<td class='liste'></td>").append(del));
      tbl.append(tr);
    });
    body.append($("<div style='overflow-x:auto'></div>").append(tbl));
    if (rows.length > st.n) {
      body.append($("<a href='javascript:void(0)'></a>").text("weitere anzeigen (" + st.n + " von " + rows.length + ")")
        .on("click", function(ev) { ev.preventDefault(); st.n += 100; draw(); }));
    } else {
      body.append("<div style='font-size:0.9em;margin-top:2px'>" + rows.length + " Zeilen</div>");
    }
  };
  var setOpen = function(isOpen) {
    sec.attr("data-open", isOpen ? "1" : "0");
    sec.find(".eba_rows_arrow").text(isOpen ? "\u25BE" : "\u25B8");
    body.toggle(isOpen);
    if (isOpen) { draw(); open.rows = 1; } else { body.empty(); delete open.rows; }
    ebaHistOpenSave(open);
  };
  sec.on("click", ".eba_rows_head", function() { setOpen(sec.attr("data-open") !== "1"); });
  if (open.rows) { setOpen(true); }
}

// Auf/Zu-Zustand der Formi-Gruppen nur für die Sitzung (sessionStorage), nicht dauerhaft
var EBA_HIST_OPEN_MEM = null;
function ebaHistOpenLoad() {
  try {
    var raw = sessionStorage.getItem("eba_hist_open_" + srvKey());
    if (raw) { var o = JSON.parse(raw); if (o && typeof o === "object") { return o; } }
  } catch (e) { /* ohne sessionStorage: nur im Speicher */ }
  return $.extend({}, EBA_HIST_OPEN_MEM || {});
}
function ebaHistOpenSave(o) {
  EBA_HIST_OPEN_MEM = $.extend({}, o);
  try { sessionStorage.setItem("eba_hist_open_" + srvKey(), JSON.stringify(o)); } catch (e) { /* egal */ }
}

$(window).on("hashchange", function() {
  if (EBA_HOST_OK && ebaHistHash() && ebaIsStatsPage() && GM_getValue("eba_enable_history_charts", false)) {
    renderHistoryPage();
  }
});

// Daten der Spielhilfe, abgeleitet aus dem Community-Excel (Blätter Ameisen, Shopameisen,
// Wohnungen, Forschungsbaum) und den Lexikon-Tabellen (Entwicklungszeiten, Shop-Preis, Futter).
// Lexikon-Felder wie "Schon_findbar" werden nicht ausgewertet.
// ebaShAnts:  Art -> [min. Formicarium, min. Nest, Fundorte, Futter, ASW-Punkte, Verkaufspreis (Text),
//                     Shop-Preis Lexikon, "Ei/Larve/Puppe" in Stunden oder null]
//             (Punkte, Koloniegröße, Platzbedarf, Polygynie stehen in antmax; Kategorie in antcat)
// ebaShShop:  Art -> [Auswachszeit in Tagen, Regalplätze, Verkaufserlös min, Verkaufserlös max]
//             (Ankaufspreise je Ameise stehen in shopPriceLimits)
// ebaShWohn:  [Name, Regalplätze, Preis, benötigte Punkte, Bildkürzel]; Reihenfolge = Spielreihenfolge (Plätze und Preis steigen
//             gleichermaßen; das Excel ordnet nach benötigten Punkten)
// ebaShFood:  [Name, Preis, Menge, Art, Zersetzung %, Vermehrung, züchtbar]
// ebaShTree:  [id, Titel, Voraussetzung, Hinweis, Stufen]; Stufe = [Bezeichnung, Punkte, Kosten,
//             Dauer in Minuten (Normalserver; Speed = Minuten * 12 Sekunden), Voraussetzung, Sonstiges]
const ebaShAnts = {"Camponotus herculeanus":["mittlere Anlage","mittleres Ytong","Wald, Kaiserstuhl, Bulgarien","Zucker/ Protein",27,null,null,"20/35/18"],"Camponotus ligniperda":["mittlere Anlage","mittleres Ytong","Wald, Kaiserstuhl","Zucker/ Protein",25,"396,50-423",29.99,"20/35/18"],"Formica fusca":["großes Formi","großes Nest","Stadt, Wiese, Wald, Kaiserstuhl","Zucker/ Protein",17,"160,20-170,30",19.99,"13/20/14"],"Formica sanguinea":["mittlere Anlage","mittleres Ytong","Wald","Zucker/ Protein",34,null,null,"14/25/15"],"Lasius emarginatus":["mittlere Anlage","mittleres Ytong","Wiese, Kaiserstuhl","Zucker/ Protein",39,null,null,"10/16/10"],"Lasius flavus":["mittlere Anlage","mittleres Ytong","Stadt, Wiese, Wald, Kaiserstuhl","Zucker/ Protein",36,"753-800,50",9.99,"11/16/12"],"Lasius fuliginosus":["riesige Anlage","riesiges Ytong","Stadt, Wiese, Wald","Zucker/ Protein",135,null,null,"15/20/18"],"Lasius niger":["mittlere Anlage","mittleres Ytong","Stadt, Wiese, Wald, Kaiserstuhl, Bulgarien","Zucker/ Protein",27,"486-516,50",5.0,"10/15/8"],"Myrmica rubra":["mittlere Anlage","mittleres Ytong","Stadt, Wiese, Wald, Kaiserstuhl","Zucker/ Protein",25,"395-420,50",12.99,"12/17/13"],"Myrmica ruginodis":["große Anlage","großes Ytong","Wiese, Wald, Kaiserstuhl","Zucker/ Protein",49,null,null,"13/18/14"],"Ponera coarctata":["Mini Arena","Reagenzglas","Stadt, Wiese, Wald, Kaiserstuhl","Zucker/ Protein",21,null,null,"15/17/15"],"Solenopsis fugax":["große Anlage","großes Ytong","Stadt, Wiese, Kaiserstuhl","Zucker/ Protein",80,null,null,"13/18/14"],"Temnothorax nylanderi":["Mini Arena","Haselnuss","Wald","Zucker/ Protein",9,null,null,"13/18/14"],"Aphaenogaster senilis":["mittlere Anlage","mittleres Ytong","Bulgarien, Spanien","Zucker/ Protein",27,null,null,"12/25/14"],"Anochetus ghilianii":["kleines Formi","kleines Nest","Spanien","Zucker/ Protein",34,null,null,"13/14/13"],"Camponotus cruentatus":["große Anlage","großes Ytong","Spanien","Zucker/ Protein",65,null,null,"12/25/14"],"Camponotus lateralis":["mittlere Anlage","mittleres Ytong","Bulgarien, Frankreich, Spanien, Orient","Zucker/ Protein",67,null,null,"11/24/13"],"Cataglyphis velox":["mittlere Anlage","mittleres Ytong","Spanien, Orient","Zucker/ Protein",37,null,null,"14/27/18"],"Crematogaster scutellaris":["große Anlage","mittleres Ytong","Stadt, Bulgarien, Spanien","Zucker/ Protein",52,"1290-1370",49.99,"12/22/15"],"Lasius grandis":["mittlere Anlage","mittleres Ytong","Frankreich","Zucker/ Protein",69,null,null,"10/16/10"],"Messor barbarus":["große Anlage","großes Ytong","Frankreich, Spanien","Körner/ Protein",52,"1280-1370",39.99,"12/20/15"],"Messor structor":["große Anlage","großes Ytong","Kaiserstuhl, Bulgarien, Frankreich, Spanien","Körner/ Protein",56,null,null,"12/20/15"],"Pheidole pallidula":["große Anlage","großes Ytong","Bulgarien, Frankreich, Spanien, Orient","Zucker/ Protein",58,"1540-1640",59.99,"12/19/14"],"Plagiolepis pygmaea":["mittlere Anlage","mittleres Ytong","Spanien, Orient","Zucker/ Protein",74,null,null,"12/19/14"],"Acromyrmex spec.":["große Anlage","große Anlage","Südamerika: Costa Rica","Zucker/ Blätter",79,"????-2572,22",249.99,"13/25/15"],"Acromyrmex versicolor":["große Anlage","große Anlage","Amerika: Arizona","Zucker/ Blätter",86,null,null,"13/25/15"],"Camponotus sericeus":["große Anlage","großes Ytong","Süd-Ost Asien","Zucker/ Protein",104,null,null,"15/30/16"],"Camponotus substitutus":["große Anlage","großes Ytong","Südamerika: Costa Rica","Zucker/ Protein",69,"1950-2080",119.99,"13/25/14"],"Messor alexandri":["große Anlage","großes Ytong","Orient","Körner/ Protein",86,null,null,"12/20/15"],"Myrmecia chrysogaster":["mittleres Formi","mittleres Nest","Australien","Zucker/ Protein",65,null,null,"16/26/26"],"Myrmecia pavida":["mittleres Formi","mittleres Nest","Australien","Zucker/ Protein",58,null,null,"18/28/36"],"Myrmecocystus mexicanus":["große Anlage","großes Ytong","Amerika: Arizona","Zucker/ Protein",89,null,null,"13/25/15"],"Pheidologeton diversus":["große Anlage","großes Ytong","Süd-Ost Asien","Zucker/ Protein",82,null,null,"13/25/15"],"Polyrhachis dives":["große Anlage","große Anlage","Süd-Ost Asien","Zucker/ Protein",72,"~2200€",219.99,"13/25/15"],"Marsameise":["mittleres Formi","mittleres Nest","Südamerika: Mars-Plateau","Zucker/ Protein",58,null,null,"12/20/15"]};
const ebaShShop = {"Camponotus ligniperda":[59,4,396.5,423],"Formica fusca":[50,3,160.2,170.3],"Lasius flavus":[75,4,753,800.5],"Lasius niger":[67,4,486,516.5],"Myrmica rubra":[83,4,395,420.5],"Crematogaster scutellaris":[85,6,1290,1370],"Messor barbarus":[76,6,1280,1370],"Pheidole pallidula":[70,6,1540,1640],"Acromyrmex spec.":[102,6,null,2572.22],"Camponotus substitutus":[89,6,1950,2080],"Polyrhachis dives":[108,6,2200,2200]};
const ebaShWohn = [["Zimmer bei deinen Eltern",2,0,0,"Eltern"],["alter Schuppen",3,100,2000,"Schuppen"],["Dachboden bei Oma Gertrude",4,500,500,"Dachboden"],["Zimmerwohnung in Hochhaus",6,2000,50000,"Hochhaus"],["Haus",8,5000,5000,"Haus"],["Schloss",12,50000,1000000,"Schloss"]];
const ebaShFood = [["Mehlwürmer",1.49,50,"Protein",1.2,0.3,1],["Maden",1.99,50,"Protein",1.1,null,0],["Grashüpfer",null,null,"Protein",0.95,null,0],["Regenwürmer",null,null,"Protein",0.85,null,0],["Baumwanzen",null,null,"Protein",0.75,null,0],["Käferlarven",null,null,"Protein",0.65,null,0],["Heimchen",5.99,50,"Protein",1.75,0.45,1],["Waldschaben",9.99,50,"Protein",2.5,0.6,1],["Zuckerwasser",0.99,50,"Zuckerhaltig",0.7,null,0],["gemixtes Zuckerwasser",null,null,"Zuckerhaltig",0.6,null,0],["Honig",2.99,200,"Zuckerhaltig",0.3,null,0],["Grassamen",5.99,100,"Körner",0.3,null,0],["Löwenzahnsamen",null,null,"Körner",0.5,null,0],["Brombeerblätter",null,null,"Blätter",2.0,null,0]];
const ebaShTree = [["allg","Allgemeines über Ameisen","","",[["Erste Schritte",1,0.5,5,"",""],["Körperbau einer Ameise",2,1,13,"",""],["Ameisen als Haustiere",3,2,30,"","Schaltet frei: Einheimische Ameisenarten"],["verschiedene Haltungsmöglichkeiten",4,6,60,"","Schaltet frei: Ausbruchschutz"],["Wachstum einer Ameisenkolonie",6,10,120,"","Schaltet frei: Futtertiere"],["Organisation im Ameisenstaat (1/2)",10,15,240,"",""],["Organisation im Ameisenstaat (2/2)",16,20,600,"","Schaltet frei: Forschungsbonus: Lerne von den Ameisen"],["Aufbau und Systematik der Ameisen",22,25,800,"","Schaltet frei: Biologie der Ameisen und Ameisen finden und bestimmen"],["Ameisen in Europa",27,35,1000,"","Schaltet frei: südeuropäische Ameisenarten"],["Ameisen im Rest der Welt (1/2)",35,45,2000,"",""],["Ameisen im Rest der Welt (2/2)",45,60,3995,"","Schaltet frei: exotische Ameisenarten"]]],["ausb","Ausbruchschutz","Allgemeines über Ameisen Stufe 4","Prozentwerte beziehen sich auf die Grundwerte der Ausbruchschutzmittel.",[["Grundlagen des Ausbruchschutz",3,10,60,"","AS hält 5% länger"],["Talkum (1/2)",7,15,160,"","AS hält 9,75% länger"],["Talkum (2/2)",10,30,300,"","AS hält 14,26% länger; Talkum"],["Verbesserung des Ausbruchschutz",13,45,520,"Kolonie mit min. 50 Arbeiterinnen","AS hält 18,55% länger"],["PTFE (1/3)",16,50,700,"Kolonie mit min. 100 Arbeiterinnen","AS hält 22,62% länger"],["PTFE (2/3)",19,55,955,"Kolonie mit min. 200 Arbeiterinnen","AS hält 26,49% länger"],["PTFE (3/3)",22,65,1605,"Kolonie mit min. 400 Arbeiterinnen","AS hält 30,17% länger; PTFE"],["Verbesserung des Ausbruchschutz",25,75,1700,"Kolonie mit min. 800 Arbeiterinnen","AS hält 33,66% länger"],["Verbesserung des Ausbruchschutz",30,85,2100,"Kolonie mit min. 5000 Arbeiterinnen","AS hält 36,98% länger"]]],["futt","Futtertiere","Allgemeines über Ameisen Stufe 5","Prozentangaben beziehen sich auf die Grundwerte des Futters.",[["Futtertiere Grundlagen",2,7,80,"","Futter hält 5% länger; Futter: Grashüpfer"],["Futtertiere Abbrühen",5,15,180,"","Futter hält 9,75% länger; Futter: Maden; Aktion: Futtertiersuche (Futtertiere sammeln)"],["Inhaltsstoffe der Futtertiere",8,24,335,"","Futter hält 14,26% länger; Futter: Regenwürmer"],["Weiterbildung",15,30,650,"","Futter hält 18,55% länger; Futter: Löwenzahnsamen"],["Weiterbildung",30,46,1200,"","Futter hält 22,62% länger; Futter: Baumwanzen"],["Weiterbildung",50,60,1510,"","Futter hält 26,49% länger; Futter: Honig; Aktion: Samensuche (Körner und Samen sammeln); Zuckerwasserherstellung (Biologie der Ameise Stufe 6)"],["Weiterbildung",75,90,1705,"","Futter hält 30,17% länger; Futter: Käferlarven"],["Weiterbildung",100,130,1910,"","Futter hält 33,66% länger; Futter: Heimchen"],["Weiterbildung",150,190,2180,"","Futter hält 36,98% länger; Futter: Waldschaben"],["Weiterbildung",200,250,2510,"","Futter hält 40,13% länger; Aktion: Futtertierzucht"]]],["einh","Einheimische Ameisenarten","Allgemeines über Ameisen Stufe 3","",[["Lasius flavus",1,1,90,"","Lasius flavus (im Shop)"],["Formica fusca",2,3,150,"","Formica fusca (im Shop), Temnothorax nylanderi (nicht im Shop)"],["Myrmica rubra",3,6,300,"","Myrmica rubra (im Shop)"],["Campontus ligniperda",6,10,600,"","Camponotus ligniperda (im Shop)"],["Arten in freier Wildbahn",10,16,1000,"","Myrmica ruginodis (nicht im Shop)"],["Arten in freier Wildbahn",15,20,1400,"","Camponotus herculeanus (nicht im Shop)"],["Arten in freier Wildbahn",30,30,1600,"","Lasius emarginatus (nicht im Shop)"],["Arten in freier Wildbahn",40,40,1800,"","Solenopsis fugax (nicht im Shop)"],["Arten in freier Wildbahn",45,55,2000,"","Lasius fuliginosus (nicht im Shop), Messor structor (nicht im Shop)"],["Arten in freier Wildbahn",20,30,700,"","Formica sanguinea (nicht im Shop)"]]],["sued","Südeuropäische Ameisenarten","Allgemeines über Ameisen Stufe 9 und einheimische Arten Stufe 2","",[["Messor barbarus",3,20,160,"","Messor barbarus (im Shop), Messor structor (nicht im Shop)"],["Crematogaster scutellaris",7,30,260,"","Crematogaster scutellaris (im Shop)"],["Pheidole pallidula",15,40,400,"min. 40 einheimische Ameisen","Pheidole pallidula (im Shop)"],["Arten in freier Wildbahn",20,50,520,"min. 100 einheimische Ameisen","Aphaenogaster senilis (nicht im Shop); wird benötigt für Exotische Ameisenarten"],["Arten in freier Wildbahn",25,60,700,"min. 200 einheimische Ameisen","Camponotus cruentatus (nicht im Shop)"],["Arten in freier Wildbahn",30,70,900,"min. 500 einheimische Ameisen","Cataglyphis velox (nicht im Shop)"],["Arten in freier Wildbahn",35,80,1100,"min. 1000 einheimische Ameisen","Plagiolepis pygmaea (nicht im Shop)"],["Arten in freier Wildbahn",40,100,1300,"min. 2500 einheimische Ameisen","Lasius grandis (nicht im Shop)"],["Arten in freier Wildbahn",45,120,1550,"min. 5000 einheimische Ameisen","noch keine weiteren Arten"]]],["exot","Exotische Ameisenarten","Allgemeines über Ameisen Stufe 11 und südeuropäische Ameisen Stufe 4","",[["Camponotus substitutus",23,40,190,"","Camponotus substitutus (im Shop)"],["Exotische Ameisenarten",27,45,260,"","Polyrhachis dives (im Shop)"],["Exotische Ameisenarten",35,50,300,"40 südeuropäische Ameisen","Acromyrmex spec. (im Shop); Blättersammeln (mit Futtertiere Stufe 10)"],["Exotische Ameisenarten",50,70,520,"100 südeuropäische Ameisen","Messor alexandri (nicht im Shop), Myrmecia pavida (nicht im Shop)"],["Exotische Ameisenarten",55,90,600,"200 südeuropäische Ameisen","Pheidologeton diversus (nicht im Shop)"],["Exotische Ameisenarten",60,100,900,"500 südeuropäische Ameisen","Acromyrmex versicolor (nicht im Shop)"],["Exotische Ameisenarten",75,110,1300,"1000 südeuropäische Ameisen","Myrmecocystus mexicanus (nicht im Shop)"],["Exotische Ameisenarten",80,130,1500,"2500 südeuropäische Ameisen","Myrmecia chrysogaster (nicht im Shop)"],["Exotische Ameisenarten",95,150,1750,"5000 südeuropäische Ameisen","Camponotus sericeus (nicht im Shop), Marsameise (erst mit Finden und Bestimmen Stufe 16 findbar)"]]],["bio","Biologie der Ameisen","Allgemeines über Ameisen Stufe 8","",[["Körperbau",3,20,200,"",""],["Duftdrüsen",6,25,295,"",""],["Systematik der Ameisen",10,35,350,"Kolonie mit 125 Ameisen",""],["",15,50,560,"Kolonie mit 250 Ameisen","Job (20h 50€ Betreuer bei studentischer Biologie Exkursion)"],["",21,60,855,"Kolonie mit 500 Ameisen","Polygynie"],["",27,70,940,"Kolonie mit 1000 Ameisen","Zuckerwasser selbst herstellen (mit Futtertiere Stufe 6)"],["",35,90,1115,"Kolonie mit 2000 Ameisen","Ameisenwachstum"]]],["find","Ameisen finden und bestimmen","Allgemeines über Ameisen Stufe 8","Die Stufen 4 bis 16 schalten neue Fundorte frei.",[["Grundlagen des Ameisensammelns",3,10,60,"einheimische Ameisen Stufe 3","Stadtsuche"],["Ameisen im Wald",6,15,160,"einheimische Ameisen Stufe 4","Waldsuche"],["Ameisen in der Wiese",10,22,300,"","Wiesensuche"],["Wo sind die besten Chancen?",14,30,520,"einheimische Ameisen Stufe 5","Süddeutschland: Kaiserstuhl; Job ( 3h 8€ Myrmekologe gesucht )"],["Wo sind die besten Chancen?",18,43,1000,"einheimische Ameisen Stufe 6","Bulgarien: Balkangebirge (südeuropäische Ameisen Stufe 3)"],["Wo sind die besten Chancen?",23,55,1200,"einheimische Ameisen Stufe 7","Frankreich: Normandie (wird mit südeuropäische Ameisen Stufe 3 freigeschaltet)"],["Wo sind die besten Chancen?",28,70,1400,"einheimische Ameisen Stufe 8","Spanien: Sierra Morena (wird mit südeuropäische Ameisen Stufe 1 freigeschaltet)"],["Wo sind die besten Chancen?",35,85,1600,"einheimische Ameisen Stufe 9","Orient: Südtürkei und Syrien (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],["Wo sind die besten Chancen?",45,95,1800,"südeuropäische Ameisen Stufe 5","Südamerika: Corcovado National Park, Costa Rica (wird mit exotische Ameisen Stufe 1 freigeschaltet)"],["Wo sind die besten Chancen?",55,110,2000,"südeuropäische Ameisen Stufe 6","Süd-Ost Asien: indonesischer Regenwald ( wird mit exotische Ameisen Stufe 2 freigeschaltet )"],["Wo sind die besten Chancen?",70,125,2200,"südeuropäische Ameisen Stufe 7","Amerika: Wüstentrip durch Arizona (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],["Wo sind die besten Chancen?",90,145,2400,"südeuropäische Ameisen Stufe 8","Australien: down under (wird mit exotische Ameisen Stufe 4 freigeschaltet)"],["Wo sind die besten Chancen?",115,165,2600,"südeuropäische Ameisen Stufe 9",""],["Wo sind die besten Chancen?",140,185,2800,"exotische Ameisen Stufe 6",""],["Wo sind die besten Chancen?",180,205,3000,"exotische Ameisen Stufe 7",""],["Wo sind die besten Chancen?",220,225,3200,"exotische Ameisen Stufe 8","Südamerika: Mars-Plateau in Brasilien (benötigt exotische Ameisen Stufe 9)"]]],["bonus","Forschungsbonus: Lerne von den Ameisen","Allgemeines über Ameisen Stufe 7","",[["Lerne von den Ameisen",3,5,215,"","Forschungen kosten 5% weniger"],["Lerne von den Ameisen",6,9.5,495,"","Forschungen kosten 10% weniger"],["Lerne von den Ameisen",9,18,750,"","Forschungen kosten 15% weniger"],["Lerne von den Ameisen",12,34,960,"","Forschungen kosten 20% weniger"],["Lerne von den Ameisen",50,48,1255,"","Forschungen kosten 25% weniger"],["Lerne von den Ameisen",100,67.5,2540,"","Forschungen kosten 30% weniger"],["Lerne von den Ameisen",150,84,4500,"","Forschungen kosten 35% weniger"],["Lerne von den Ameisen",200,90.99,8000,"","Forschungen kosten 40% weniger"],["Lerne von den Ameisen",250,102,11000,"","Forschungen kosten 45% weniger"],["Lerne von den Ameisen",300,110,16000,"","Forschungen kosten 50% weniger"]]],["poly","Polygynie","Biologie der Ameisen Stufe 5","",[["Grundlagen der Polygynie",3,100,960,"",""],["Adoption neuer Königinnen",6,30,400,"",""],["Adoption neuer Königinnen",10,40,500,"",""],["Adoption neuer Königinnen",14,50,600,"",""],["Adoption neuer Königinnen",18,60,1020,"",""],["Adoption neuer Königinnen",23,80,2040,"",""],["Adoption neuer Königinnen",28,100,3080,"",""],["Adoption neuer Königinnen",35,125,4005,"",""],["Adoption neuer Königinnen",45,140,5050,"",""],["Adoption neuer Königinnen",55,155,5505,"",""],["Adoption neuer Königinnen",55,170,6005,"",""],["Adoption neuer Königinnen",55,190,6505,"",""],["Adoption neuer Königinnen",55,210,7000,"",""],["Adoption neuer Königinnen",55,230,7550,"",""],["Adoption neuer Königinnen",55,250,8000,"",""],["Adoption neuer Königinnen",55,270,8505,"",""]]],["hand","Handwerkliches Geschick","1000 Gesamtpunkte","",[["Werkeug kaufen",20,99.99,45,"",""],["Wie bediene ich mein Werkzeug?",35,40,480,"","Formicarienbau Stufe 1 und Nestbau Stufe 1"]]],["form","Formicarienbau","Handwerkliches Geschick Stufe 2 und Biologie der Ameisen Stufe 3","",[["Miniformicarium bauen",30,30,240,"","Miniarena bauen (0:45:00 1€ bietet 30 Platz und braucht 0,5 Regalplätze)"],["Schlauch-Technik",40,50,340,"","mittlere Anlage bauen (1:30:00 10€ 2 mittlere Formicarien; bietet 15.000 Platz und braucht 4 Regalplätze)"],["Schlauch-Technik",50,80,440,"","große Anlage bauen (2:30:00 20€ 2 große Formicarien; bietet 100.000 Platz und braucht 6 Regalplätze)"]]],["nest","Nestbau","Handwerkliches Geschick Stufe 2 und Biologie der Ameisen Stufe 4","",[["YTong Nester bauen",30,25,280,"",""],["YTong Nester bauen",40,45,400,"","mittleres YTong Nest bauen (3:00:00 30€; bietet 15.000 Platz)"],["YTong Nester bauen",50,65,600,"","großes YTong Nest bauen (4:00:00 50€; bietet 100.000 Platz)"]]],["wachs","Ameisenwachstum","Biologie der Ameisen Stufe 7","Je höher die Stufe, desto schneller entwickeln sich die Ameisen, pro Stufe 2 %.",[["Wie werden die Kleinen schneller groß?",3,50,300,"",""],["Wie werden die Kleinen schneller groß?",6,90,400,"",""],["Wie werden die Kleinen schneller groß?",10,150,500,"",""],["Wie werden die Kleinen schneller groß?",14,190,600,"",""],["Wie werden die Kleinen schneller groß?",18,220,1020,"",""],["Wie werden die Kleinen schneller groß?",23,250,1340,"",""],["Wie werden die Kleinen schneller groß?",28,280,1680,"",""],["Wie werden die Kleinen schneller groß?",35,315,1905,"",""],["Wie werden die Kleinen schneller groß?",45,350,2250,"",""],["Wie werden die Kleinen schneller groß?",55,400,2505,"",""],["Wie werden die Kleinen schneller groß?",70,450,2805,"",""],["Wie werden die Kleinen schneller groß?",90,500,3105,"",""],["Wie werden die Kleinen schneller groß?",110,550,3400,"",""],["Wie werden die Kleinen schneller groß?",140,600,3700,"",""],["Wie werden die Kleinen schneller groß?",180,650,4000,"",""],["Wie werden die Kleinen schneller groß?",220,700,4605,"",""]]],["jk","Jobverbesserung: Kloputz-Ausrüstung","200 Klos geputzt","",[["Pümpel",5,19.99,15,"","Klo Job bringt nun 4€ statt 3€ je Stunde und der Pizzajob bringt 25€ statt 20€ Euro je fünf Stunden"]]],["jv","Jobverbesserung: Verhaltensforscher für Studie","150-mal den Museumsjob gemacht und Allgemeines über Ameisen Stufe 11","",[["Lehrbücher kaufen",50,29.99,30,"",""],["Lehrbücher auswendig lernen",70,0,720,"",""],["Prüfung ablegen",30,0,120,"","Neuer Job: Verhaltensforscher für Studie gesucht (Dauer: 12:00:00 Verdienst: 30€)"]]],["jf","Jobverbesserung: Online-Fahrschule","75 Regale eingeräumt","",[["Gabelstaplerschein",5,20,300,"","Regale einräumen bringt nun 20 € pro 8 h"]]],["zucht","Futtertierzucht","Futtertiere Stufe 10","",[["Grundlagen der Futtertierzucht",50,100,45,"2000 gefundene Futtertiere",""],["Wie züchte ich Mehlwürmer?",100,150,145,"",""],["Wie züchte ich Heimchen?",150,230,380,"",""],["Wie züchte ich Schaben?",250,300,480,"",""]]],["samen","Samensammeln","5000 gefundene Samen und Futtertiere Stufe 10","Erhöht nur den Ertrag der Aktion „Körner und Samen sammeln“. Die Aktion selbst gibt es schon mit Futtertiere Stufe 6 (Aktion: Samensuche).",[["Ertrag erhöhen",100,70,120,"",""],["Ertrag erhöhen",200,140,180,"",""],["Ertrag erhöhen",300,210,240,"",""],["Ertrag erhöhen",400,280,300,"",""],["Ertrag erhöhen",500,400,400,"",""]]],["blaetter","Blättersammeln","2000 gefundene Blätter, Exotische Ameisen Stufe 3 und Futtertiere Stufe 10","",[["Werkzeug kaufen",100,99.99,40,"",""],["Ertrag erhöhen",200,50,200,"",""],["Ertrag erhöhen",300,100,300,"",""],["Ertrag erhöhen",400,200,400,"",""]]],["zucker","Zuckerwasser selbst herstellen","Futtertiere Stufe 6 und Biologie der Ameisen Stufe 6","",[["Mixer kaufen",25,49.99,15,"","Zuckerwasser: 0:01:00 (Speed 0:00:12)1 €--> 500 Gramm Zuckerwasser mit 0,6% Zersetzung"],["Massenproduktion",10,10,120,"","Zuckerwasser Massenproduktion: 0:20:00 (Speed 0:04:00) 18€--> 10000 Gramm Zuckerwasser mit 0,6% Zersetzung"]]],["asw","Ameisenschutzwarte (ASW)","Job \"Ameisenschutzwarte sucht Freiwillige\" dreimal annehmen; erscheint nach einem Tick mit 5 % Wahrscheinlichkeit (Biologie der Ameisen Stufe 4)","",[["Aufnahme in die ASW",100,0,120,"Ameisenschutzwarte sucht Freiwillige","Mit der Mitgliedschaft in der ASW sind riesige Ytong-Nester und riesige Anlagen baubar."]]]];

// ---------------------------------------------------------------------------
// openEBA: Spielhilfe (Lexikon)
//
// Zeigt unter lexikon.php eine eigene Ansicht mit den Daten der Community-
// Spielhilfe (Excel von Mr_kokonut, Arthuriel u.a., siehe Reiter "Info") und den
// Lexikon-Tabellen (Entwicklungszeiten, Futter). Das sind Drittanbieter-Daten
// und KEINE Angaben des Spielbetreibers; das steht im Menüeintrag und im Kopf
// der Ansicht. Die Excel-Dateien liegen nicht im Repo, die Daten sind als
// kompakte JS-Konstanten abgeleitet (ebaShAnts, ebaShShop, ebaShWohn, ebaShTree,
// ebaShFood). Wiederverwendet werden antmax, antcat und shopPriceLimits.
//
// Einhängen (echte Struktur von lexikon.php): Menü in div#shopmenucats, der Eintrag
// kommt abgesetzt (<hr>) ans Ende; Inhalt in td[width=700px] > div#shopinfo, der
// durch die Ansicht ersetzt wird. Fallbacks: Menü #shopmenu, sonst Linkleiste oben im
// Inhaltsbereich; Inhaltsbereich td[width='700px'], #content/#main, zuletzt ein
// Container am Anfang von <body>. Aufruf auch direkt über lexikon.php#eba-spielhilfe[:reiter].
//
// Bilder kommen zur Laufzeit vom Spielserver (nichts im Repo): Ameisen
// /img/ants/<Art>_shop.jpg, dann <Art>1.jpg, sonst Platzhalter; Wohnungen
// /img/items/Wohnung_*.jpg; Forschung /img/tasks/research_*.jpg; Jobs
// /img/tasks/*.jpg. Fehlschläge fängt ein Capture-Listener ab (error bubbelt
// nicht). Es wird nur der sichtbare Reiter gerendert, die Bilder laden lazy;
// die Entwicklungsstufen-Galerie erst auf Klick.
// ---------------------------------------------------------------------------

var ebaShState = { tab: "ameisen", speed: null, cat: 0, shop: false, poly: false, hid: false, q: "", sort: "name", shopSort: "gpd", shopDir: "desc", vmode: "all", vcat: 0, sortDir: null, open: {}, wsort: "spiel", fsort: "def", fdir: "asc", fart: "", fshop: "all", fzucht: false };
var ebaShTabs = [["ameisen", "Ameisen"], ["shop", "Vergleich"], ["wohn", "Wohnungen"], ["baum", "Forschungsbaum"],
                 ["ziele", "Ziele &amp; Bonus"], ["jobs", "Jobs"], ["asw", "ASW"], ["futter", "Futter"], ["samm", "Sammlung"], ["abz", "Abzeichen"], ["info", "Info"]];
var ebaShCatNames = { 1: "Einheimisch", 2: "Südeuropäisch", 3: "Exotisch" };
// Arten, die laut Spielhilfe "versteckt" (gelb markiert) sind.
var ebaShHidden = ["Ponera coarctata", "Anochetus ghilianii", "Camponotus lateralis"];

function ebaShE(s) { return ("" + s).replace(/[&<>"']/g, function(c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
// Deutsche Zahl, höchstens d Nachkommastellen (ohne überflüssige Nullen)
function ebaShN(n, d) {
  if (n == null || isNaN(n)) { return "&ndash;"; }
  var v = Math.abs(+(+n).toFixed(d || 0)), p = ("" + v).split(".");
  p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (n < 0 && v ? "-" : "") + p.join(",");
}
function ebaShEuro(n) { return n == null ? "&ndash;" : ebaShN(n, 2) + "&nbsp;&euro;"; }
// Dauer aus Minuten (Normalserver); Speedserver = 1/5 (Spielhilfe: Minuten * 12 Sekunden)
function ebaShDur(min, speed) {
  var s = Math.round(speed ? min * 12 : min * 60), d = Math.floor(s / 86400), h, m;
  s -= d * 86400; h = Math.floor(s / 3600); s -= h * 3600; m = Math.floor(s / 60); s -= m * 60;
  return (d ? d + "&nbsp;T " : "") + h + ":" + ebaPad2(m) + (s ? ":" + ebaPad2(s) : "") + "&nbsp;h";
}
function ebaShSpeed() { return ebaShState.speed == null ? isSpeedServer() : ebaShState.speed; }
function ebaShSec(id) {
  for (var i = 0; i < ebaShTree.length; i++) { if (ebaShTree[i][0] === id) { return ebaShTree[i]; } }
  return null;
}
// Summe der Stufen 1..upTo (ohne upTo: alle) eines Zweigs
function ebaShSum(id, upTo) {
  var s = ebaShSec(id), r = { n: 0, pts: 0, cost: 0, min: 0 };
  $.each(s[4], function(i, l) {
    if (upTo && i >= upTo) { return false; }
    r.n++; r.pts += l[1]; r.cost += l[2]; r.min += l[3];
  });
  return r;
}
// Bildkette: img mit data-chain (|-getrennt), error-Handler schaltet weiter, am Ende Platzhalter
function ebaShImg(chain, cls, alt) {
  var ph = ebaShE((alt || "?").charAt(0));
  return "<img class='" + cls + "' src='" + chain[0] + "' data-chain='" + chain.join("|") + "' data-i='0' data-ph='" + ph
    + "' alt='" + ebaShE(alt || "") + "' loading='lazy'>";
}
function ebaShAntBase(name) { return name.replace(/\./g, "").replace(/\s+/g, "_"); }
// Bestätigte Bildpfade je Art (Scan-Ergebnis, img/ants/) in Stufenreihenfolge (Bildnummer steigt mit der
// Koloniegröße, "_shop" am Ende); [vollständig?, Pfade ab /img/]. Die letzte Datei ist das Hauptbild. false = Lücken
// in der Nummerierung oder keine Stufenbilder (der Scan ist abgeschlossen, die Lücken sind echt; alle Listen gelten als vollständig).
// Temnothorax nylanderi: Stufe 1 = items/item_haselnuss.jpg.
const ebaShAntImgs = {
  "Camponotus herculeanus": [true, ["ants/Camponotus_herculeanus1.jpg", "ants/Camponotus_herculeanus2.jpg", "ants/Camponotus_herculeanus_shop.jpg"]],
  "Camponotus ligniperda": [true, ["ants/Camponotus_ligniperda1.jpg", "ants/Camponotus_ligniperda2.jpg", "ants/Camponotus_ligniperda3.jpg", "ants/Camponotus_ligniperda_shop.jpg"]],
  "Formica fusca": [true, ["ants/Formica_fusca1.jpg", "ants/Formica_fusca2.jpg", "ants/Formica_fusca3.jpg", "ants/Formica_fusca5.jpg", "ants/Formica_fusca6.jpg", "ants/Formica_fusca7.jpg", "ants/Formica_fusca8.jpg", "ants/Formica_fusca9.jpg", "ants/Formica_fusca10.jpg", "ants/Formica_fusca11.jpg", "ants/Formica_fusca_shop.jpg"]],
  "Formica sanguinea": [true, ["ants/Formica_sanguinea1.jpg", "ants/Formica_sanguinea2.jpg", "ants/Formica_sanguinea3.jpg", "ants/Formica_sanguinea_shop.jpg"]],
  "Lasius emarginatus": [true, ["ants/Lasius_emarginatus1.jpg", "ants/Lasius_emarginatus_shop.jpg"]],
  "Lasius flavus": [true, ["ants/Lasius_flavus1.jpg", "ants/Lasius_flavus2.jpg", "ants/Lasius_flavus3.jpg", "ants/Lasius_flavus4.jpg", "ants/Lasius_flavus5.jpg", "ants/Lasius_flavus6.jpg", "ants/Lasius_flavus_shop.jpg"]],
  "Lasius fuliginosus": [true, ["ants/Lasius_fuliginosus1.jpg", "ants/Lasius_fuliginosus3.jpg", "ants/Lasius_fuliginosus4.jpg", "ants/Lasius_fuliginosus5.jpg", "ants/Lasius_fuliginosus6.jpg", "ants/Lasius_fuliginosus_shop.jpg"]],
  "Lasius niger": [true, ["ants/Lasius_niger1.jpg", "ants/Lasius_niger2.jpg", "ants/Lasius_niger3.jpg", "ants/Lasius_niger4.jpg", "ants/Lasius_niger5.jpg", "ants/Lasius_niger6.jpg", "ants/Lasius_niger7.jpg", "ants/Lasius_niger8.jpg", "ants/Lasius_niger9.jpg", "ants/Lasius_niger10.jpg", "ants/Lasius_niger_shop.jpg"]],
  "Myrmica rubra": [true, ["ants/Myrmica_rubra1.jpg", "ants/Myrmica_rubra2.jpg", "ants/Myrmica_rubra3.jpg", "ants/Myrmica_rubra4.jpg", "ants/Myrmica_rubra_shop.jpg"]],
  "Myrmica ruginodis": [true, ["ants/Myrmica_ruginodis1.jpg", "ants/Myrmica_ruginodis2.jpg", "ants/Myrmica_ruginodis_shop.jpg"]],
  "Ponera coarctata": [true, ["ants/Ponera_coarctata1.jpg", "ants/Ponera_coarctata_shop.jpg"]],
  "Solenopsis fugax": [true, ["ants/Solenopsis_fugax_shop.jpg"]],
  "Temnothorax nylanderi": [true, ["items/item_haselnuss.jpg", "ants/Temnothorax_nylanderi2.jpg", "ants/Temnothorax_nylanderi3.jpg", "ants/Temnothorax_nylanderi4.jpg", "ants/Temnothorax_nylanderi5.jpg", "ants/Temnothorax_nylanderi_shop.jpg"]],
  "Anochetus ghilianii": [true, ["ants/Anochetus_ghilianii1.jpg", "ants/Anochetus_ghilianii_shop.jpg"]],
  "Aphaenogaster senilis": [true, ["ants/Aphaenogaster_senilis_shop.jpg"]],
  "Camponotus cruentatus": [true, ["ants/Camponotus_cruentatus1.jpg", "ants/Camponotus_cruentatus2.jpg", "ants/Camponotus_cruentatus3.jpg", "ants/Camponotus_cruentatus4.jpg", "ants/Camponotus_cruentatus_shop.jpg"]],
  "Camponotus lateralis": [true, ["ants/Camponotus_lateralis1.jpg", "ants/Camponotus_lateralis2.jpg", "ants/Camponotus_lateralis3.jpg"]],
  "Cataglyphis velox": [true, ["ants/Cataglyphis_velox2.jpg", "ants/Cataglyphis_velox3.jpg", "ants/Cataglyphis_velox_shop.jpg"]],
  "Crematogaster scutellaris": [true, ["ants/Crematogaster_scutellaris1.jpg", "ants/Crematogaster_scutellaris2.jpg", "ants/Crematogaster_scutellaris3.jpg", "ants/Crematogaster_scutellaris4.jpg", "ants/Crematogaster_scutellaris5.jpg", "ants/Crematogaster_scutellaris_shop.jpg"]],
  "Lasius grandis": [true, ["ants/Lasius_grandis1.jpg", "ants/Lasius_grandis_shop.jpg"]],
  "Messor barbarus": [true, ["ants/Messor_barbarus1.jpg", "ants/Messor_barbarus2.jpg", "ants/Messor_barbarus3.jpg", "ants/Messor_barbarus_shop.jpg"]],
  "Messor structor": [true, ["ants/Messor_structor1.jpg", "ants/Messor_structor2.jpg", "ants/Messor_structor3.jpg", "ants/Messor_structor4.jpg", "ants/Messor_structor5.jpg", "ants/Messor_structor_shop.jpg"]],
  "Pheidole pallidula": [true, ["ants/Pheidole_pallidula1.jpg", "ants/Pheidole_pallidula2.jpg", "ants/Pheidole_pallidula_shop.jpg"]],
  "Plagiolepis pygmaea": [true, ["ants/Plagiolepis_pygmaea1.jpg", "ants/Plagiolepis_pygmaea2.jpg", "ants/Plagiolepis_pygmaea3.jpg", "ants/Plagiolepis_pygmaea4.jpg", "ants/Plagiolepis_pygmaea5.jpg", "ants/Plagiolepis_pygmaea6.jpg", "ants/Plagiolepis_pygmaea_shop.jpg"]],
  "Acromyrmex spec.": [true, ["ants/Acromyrmex_spec3.jpg", "ants/Acromyrmex_spec4.jpg", "ants/Acromyrmex_spec5.jpg", "ants/Acromyrmex_spec_shop.jpg"]],
  "Acromyrmex versicolor": [true, ["ants/Acromyrmex_versicolor1.jpg", "ants/Acromyrmex_versicolor_shop.jpg"]],
  "Camponotus sericeus": [true, ["ants/Camponotus_sericeus1.jpg", "ants/Camponotus_sericeus2.jpg", "ants/Camponotus_sericeus3.jpg", "ants/Camponotus_sericeus4.jpg", "ants/Camponotus_sericeus5.jpg", "ants/Camponotus_sericeus_shop.jpg"]],
  "Camponotus substitutus": [true, ["ants/Camponotus_substitutus1.jpg", "ants/Camponotus_substitutus2.jpg", "ants/Camponotus_substitutus3.jpg", "ants/Camponotus_substitutus4.jpg", "ants/Camponotus_substitutus5.jpg", "ants/Camponotus_substitutus_shop.jpg"]],
  "Messor alexandri": [true, ["ants/Messor_alexandri1.jpg", "ants/Messor_alexandri2.jpg", "ants/Messor_alexandri3.jpg", "ants/Messor_alexandri4.jpg", "ants/Messor_alexandri5.jpg", "ants/Messor_alexandri6.jpg", "ants/Messor_alexandri7.jpg", "ants/Messor_alexandri8.jpg", "ants/Messor_alexandri9.jpg", "ants/Messor_alexandri10.jpg", "ants/Messor_alexandri_shop.jpg"]],
  "Myrmecia chrysogaster": [true, ["ants/Myrmecia_chrysogaster1.jpg", "ants/Myrmecia_chrysogaster2.jpg", "ants/Myrmecia_chrysogaster3.jpg", "ants/Myrmecia_chrysogaster_shop.jpg"]],
  "Myrmecia pavida": [true, ["ants/Myrmecia_pavida1.jpg", "ants/Myrmecia_pavida2.jpg", "ants/Myrmecia_pavida3.jpg", "ants/Myrmecia_pavida4.jpg", "ants/Myrmecia_pavida5.jpg", "ants/Myrmecia_pavida_shop.jpg"]],
  "Myrmecocystus mexicanus": [true, ["ants/Myrmecocystus_mexicanus_shop.jpg"]],
  "Pheidologeton diversus": [true, ["ants/Pheidologeton_diversus1.jpg", "ants/Pheidologeton_diversus2.jpg", "ants/Pheidologeton_diversus_shop.jpg"]],
  "Polyrhachis dives": [true, ["ants/Polyrhachis_dives1.jpg", "ants/Polyrhachis_dives2.jpg", "ants/Polyrhachis_dives3.jpg", "ants/Polyrhachis_dives4.jpg", "ants/Polyrhachis_dives5.jpg", "ants/Polyrhachis_dives6.jpg", "ants/Polyrhachis_dives7.jpg", "ants/Polyrhachis_dives8.jpg", "ants/Polyrhachis_dives9.jpg", "ants/Polyrhachis_dives10.jpg", "ants/Polyrhachis_dives_shop.jpg"]],
  "Marsameise": [true, ["ants/Marsameise_shop.jpg"]]
};
function ebaShAntImg(name, cls) {
  var l = ebaShAntImgs[name];
  return ebaShImg([l ? "/img/" + l[1][l[1].length - 1] : "/img/ants/" + ebaShAntBase(name) + "_shop.jpg"], cls, name);
}
// Galerie "Bilder je Wachstumsstufe" (nur Arten mit bestätigter Liste); Stufe = Zahl im Dateinamen, sonst Position
function ebaShAntStages(name) {
  var l = ebaShAntImgs[name];
  if (!l) { return ""; }
  var h = "<div class='sh-galbox'><b>Bilder je Wachstumsstufe</b>" + "<div class='sh-gal'>";
  $.each(l[1], function(i, f) {
    var m = /(\d+)\.jpg$/.exec(f), st = /_shop\.jpg$/.test(f) ? "Shop" : "Stufe " + (m ? m[1] : i + 1);
    h += "<img src='/img/" + f + "' data-gal='1' title='" + st + "' alt='" + st + "' loading='lazy'>";
  });
  return h + "</div></div>";
}
// Fehlerbehandlung für alle Bilder der Ansicht (error bubbelt nicht -> Capture)
function ebaShImgError(e) {
  var t = e.target, $t = $(t);
  if (!t || !t.tagName) { return; }
  var tag = t.tagName.toLowerCase();
  if (tag === "image") {
    t.setAttribute("opacity", "0");
    var nid = $(t).parent().attr("data-nid");
    if (nid && ebaShImgRes[nid]) { // gecachte Datei ist verschwunden: Cache-Eintrag verwerfen
      var cc = ebaShImgCacheLoad();
      if (cc[nid]) { delete cc[nid]; ebaShImgCacheSave(cc); }
      delete ebaShImgRes[nid];
    }
    return;
  }
  if (tag !== "img") { return; }
  if ($t.attr("data-gal")) { $t.remove(); return; }
  var ch = ($t.attr("data-chain") || "").split("|"), i = parseInt($t.attr("data-i"), 10) + 1;
  if (ch[i]) { $t.attr("data-i", i).attr("src", ch[i]); return; }
  $t.replaceWith("<span class='sh-ph " + ($t.attr("class") || "") + "'>" + ($t.attr("data-ph") || "?") + "</span>");
}

// Freischaltung einer Art in der Forschung (aus dem Baum abgeleitet)
function ebaShUnlock(name) {
  if (name === "Marsameise") { return "Ameisen finden und bestimmen 16"; }
  var base = name.replace(/\.$/, ""), res = null;
  $.each([["einh", "Einheimische Arten"], ["sued", "Südeuropäische Arten"], ["exot", "Exotische Arten"]], function(i, s) {
    $.each(ebaShSec(s[0])[4], function(j, l) {
      if ((l[5] + " " + l[0]).indexOf(base) >= 0) { res = s[1] + " " + (j + 1); return false; }
    });
    if (res) { return false; }
  });
  return res;
}

function ebaShAntRows() {
  var out = [], maxP = 0;
  $.each(ebaShAnts, function(name, a) {
    var m = antmax[name] || {};
    out.push({ name: name, cat: antcat[name] || 0, a: a, m: m, ppa: m.p / m.a, shop: shopPriceLimits[name] != null,
               hid: $.inArray(name, ebaShHidden) >= 0 });
    maxP = Math.max(maxP, m.p || 0);
  });
  out.maxP = maxP;
  return out;
}

// ---- Reiter: Ameisen --------------------------------------------------------

function ebaShAntCard(r, maxP) {
  var m = r.m, a = r.a, n = r.name, rg = ebaShRegal(n), speed = ebaShSpeed(), dev = a[7] ? a[7].split("/") : null, dv = speed ? 5 : 1;
  var w = Math.max(3, Math.round(100 * Math.sqrt(m.p / maxP))), open = ebaShState.open[n];
  var pv = speed ? m.ps : m.pn;
  var zuw = !m.poly ? "nein" : (pv == null ? "ja, Zuwachs unbekannt" : ebaShN(pv) + "&nbsp;A je K");
  var platz = "&ndash;", nestImg = "";
  if (n === "Temnothorax nylanderi") { nestImg = " <img class='sh-mini' src='/img/items/item_haselnuss.jpg' data-gal='1' alt=''>"; }
  if (rg) {
    platz = ebaShN(rg.shelf, 1) + (rg.shelf === 1 ? " Regalplatz" : " Regalpl&auml;tze") + (rg.formNest ? " (Nestbecken: 0)" : "");
    platz = "<b>" + platz + "</b>" + (rg.dev.length ? " <sup>&Dagger;</sup>" : "");
  }
  var tags = "<span class='sh-tag c" + r.cat + "'>" + ebaShCatNames[r.cat] + "</span>"
    + "<span class='sh-tag " + (m.poly ? "poly" : "mono") + "'>" + (m.poly ? "poly" : "mono") + "</span>"
    + (r.shop ? "<span class='sh-tag shop'>im Shop</span>" : "") + (r.hid ? "<span class='sh-tag hid'>versteckt</span>" : "");
  var h = "<div class='sh-card" + (open ? " sh-open" : "") + "' data-name='" + ebaShE(n) + "'>"
    + "<div class='sh-card-h'>" + ebaShAntImg(n, "sh-ant") + "<div class='sh-card-t'><b><i>" + ebaShE(n) + "</i></b><div>" + tags + "</div>"
    + "<div class='sh-bar' title='Anteil an der h&ouml;chsten Maximalpunktzahl (Wurzelskala)'><span style='width:" + w + "%'></span></div></div></div>"
    + "<table class='sh-kv'>"
    + "<tr><td>Max. Punkte</td><td><b>" + ebaShN(m.p) + "</b></td></tr>"
    + "<tr><td>Max. Kolonie</td><td>" + ebaShN(m.a) + "&nbsp;A</td></tr>"
    + "<tr><td>ASW-Punkte</td><td>" + ebaShN(a[4]) + "</td></tr>"
    + "<tr><td>Verkaufspreis</td><td>" + (a[5] ? ebaShE(a[5]) + "&nbsp;&euro;" : "&ndash;") + "</td></tr>"
    + "<tr><td>Max. Nest</td><td>" + ebaShE(a[1]) + nestImg + "</td></tr>"
    + "<tr><td>Max. Formi</td><td>" + ebaShE(a[0]) + "</td></tr>"
    + "<tr><td>Platzbedarf</td><td class='sh-regal' title='" + (rg ? ebaShE(ebaShRegalTip(rg)) : "") + "'>" + platz + "</td></tr></table>"
    + "<div class='sh-more'>" + (open ? "&#9650; weniger" : "&#9660; Details") + "</div>";
  if (open) {
    var ph = (m.n != null ? m.n / m.a : null), pf = (m.f != null ? m.f / m.a : null);
    h += "<table class='sh-kv sh-det'>"
      + "<tr><td>Polygyn</td><td>" + zuw + "</td></tr>"
      + "<tr><td>Punkte / Arbeiterin</td><td>" + ebaShN(r.ppa, 3) + "</td></tr>"
      + "<tr><td>Fundorte</td><td>" + (a[2] ? ebaShE(a[2]) : "&ndash;") + "</td></tr>"
      + "<tr><td>Platzbedarf Nest</td><td>" + ebaShN(m.n, 2) + " <small>(" + ebaShN(ph, 4) + " je Arbeiterin)</small></td></tr>"
      + "<tr><td>Platzbedarf Formicarium</td><td>" + ebaShN(m.f, 2) + " <small>(" + ebaShN(pf, 4) + " je Arbeiterin)</small></td></tr>"
      + (m.b != null ? "<tr><td>Brut (nur im Nest)</td><td>" + ebaShN(m.b, 3) + " Platz je Arbeiterin</td></tr>" : "")
      + "<tr><td>Futter</td><td>" + ebaShE(a[3]) + "</td></tr>"
      + (n === "Marsameise" ? "<tr><td>Hinweis</td><td>Eine reine Spiel-Art, inspiriert von <i>Martialis heureka</i> (2008 beschriebene augenlose Ameise; &bdquo;wie vom Mars&ldquo;).</td></tr>" : "")
      + "<tr><td>Entwicklung (Lexikon)</td><td>" + (dev ? "Ei " + ebaShN(dev[0] / dv, 1) + " h &middot; Larve " + ebaShN(dev[1] / dv, 1) + " h &middot; Puppe " + ebaShN(dev[2] / dv, 1) + " h <small>(&Sigma; "
          + ebaShN((+dev[0] + +dev[1] + +dev[2]) / dv, 1) + " h)</small>" : "&ndash;") + "</td></tr>"
      + "<tr><td>Shop-Preis (Lexikon)</td><td>" + ebaShEuro(a[6]) + "</td></tr>"
      + "<tr><td>Freischaltung</td><td>" + (ebaShUnlock(n) ? ebaShE(ebaShUnlock(n)) : "&ndash;") + "</td></tr></table>";
    if (m.poly) {
      h += "<div class='sh-calc' data-name='" + ebaShE(n) + "'>K&ouml;niginnen: <input type='number' class='sh-q' min='1' max='99' value='"
        + (ebaShState.open[n].q || 2) + "'> <span class='sh-calc-out'></span></div>";
    }
    h += ebaShAntStages(n);
  }
  return h + "</div>";
}

function ebaShCalc(box) {
  var n = box.attr("data-name"), q = parseInt(box.find(".sh-q").val(), 10) || 1, st = ebaShState.open[n];
  if (st) { st.q = q; }
  var r = ebaMaxPoints(n, q, ebaShSpeed()), out = box.find(".sh-calc-out"), m = antmax[n];
  if (!r || r.unknown) { out.text("Zuwachs unbekannt (Spielhilfe: ???)"); return; }
  out.html("&rarr; <b>" + ebaShN(r.ants) + "</b> Arbeiterinnen, <b>" + ebaShN(r.points) + "</b> Punkte, Nest min. "
    + ebaShN(r.ants * m.n / m.a) + ", Formicarium min. " + ebaShN(r.ants * m.f / m.a));
}

// Sortierrichtung der Steckbriefe: Name und Platzbedarf zuerst aufsteigend, sonst absteigend
function ebaShAntDir() {
  return ebaShState.sortDir || ($.inArray(ebaShState.sort, ["name", "space"]) >= 0 ? "asc" : "desc");
}
function ebaShAntBody() {
  var s = ebaShState, rows = ebaShAntRows(), q = $.trim(s.q).toLowerCase(), list = [];
  $.each(rows, function(i, r) {
    if (s.cat && r.cat !== s.cat) { return; }
    if (s.shop && !r.shop) { return; }
    if (s.poly && !r.m.poly) { return; }
    if (s.hid && !r.hid) { return; }
    if (q && (r.name + " " + r.a[2]).toLowerCase().indexOf(q) < 0) { return; }
    list.push(r);
  });
  var key = { p: function(r) { return r.m.p; }, a: function(r) { return r.m.a; }, ppa: function(r) { return r.ppa; },
              asw: function(r) { return r.a[4]; }, space: function(r) { return r.m.n / r.m.a; } }[s.sort];
  var dir = ebaShAntDir() === "asc" ? 1 : -1;
  list.sort(function(x, y) { return key ? dir * (key(x) - key(y)) || (x.name < y.name ? -1 : 1) : dir * (x.name < y.name ? -1 : 1); });
  var h = "";
  $.each(list, function(i, r) { h += ebaShAntCard(r, rows.maxP); });
  return (h || "<p>Keine Art entspricht dem Filter.</p>") + "<div class='sh-cnt'>" + list.length + " von " + rows.length + " Arten</div>";
}

function ebaShAntsTab() {
  var s = ebaShState, h = "<div class='sh-tool'>";
  $.each([[0, "Alle"], [1, "Einheimisch"], [2, "S&uuml;deurop&auml;isch"], [3, "Exotisch"]], function(i, c) {
    h += "<button type='button' class='sh-chip" + (s.cat === c[0] ? " on" : "") + "' data-f='cat' data-v='" + c[0] + "'>" + c[1] + "</button>";
  });
  $.each([["shop", "im Shop"], ["poly", "polygyn"], ["hid", "versteckt"]], function(i, c) {
    h += "<button type='button' class='sh-chip" + (s[c[0]] ? " on" : "") + "' data-f='" + c[0] + "'>" + c[1] + "</button>";
  });
  h += " <input type='text' class='sh-q-in' placeholder='Art oder Fundort' value='" + ebaShE(s.q) + "'> Sortierung: <select class='sh-sort'>";
  $.each([["name", "Name"], ["p", "Maximalpunkte"], ["a", "Koloniegr&ouml;&szlig;e"], ["ppa", "Punkte je Arbeiterin"],
          ["asw", "ASW-Punkte"], ["space", "Platzbedarf je Arbeiterin"]], function(i, o) {
    h += "<option value='" + o[0] + "'" + (s.sort === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
  });
  return h + "</select> <button type='button' class='sh-chip sh-dir' title='Sortierrichtung umkehren'>"
    + (ebaShAntDir() === "asc" ? "&#9650; aufsteigend" : "&#9660; absteigend") + "</button></div>"
    + "<p class='sh-note sh-polynote'><b>Polygynie:</b> Die meisten Angaben beziehen sich auf eine K&ouml;nigin; bei polygynen Arten bringt jede K&ouml;nigin denselben Zuwachs an Arbeiterinnen.</p><div class='sh-grid'>" + ebaShAntBody() + "</div>";
}

// ---- Reiter: Vergleich (alle Arten; Shopameisen mit Verkaufsrechnung) -------

// Regalplätze je Art (alle Arten). Regeln (im Spiel geprüft): Platzbedarf = Platzbedarf je Arbeiterin x max. Arbeiterinnen
// (antmax.n bzw. antmax.f). Seit 35.9: kleinstes Nest bzw. Formicarium, das bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 %
// belegt ist (75 % nur noch als Hinweis, siehe ebaShRegal). Das Nest rechnet die Brut mit (ebaBrutRate, aus Messungen geschätzt), das
// Formicarium nicht (Kapazitäten: nestCapacity/formiCapacity; Stufenwahl ebaShPickStep). Ein normales Nest steht IM Formicarium: Das Formicarium hat mindestens die Klasse
// des Nests (Reagenzglas/Mini Arena, kleines Nest/kleines Formi, mittleres Nest/mittleres Formi, großes Nest/großes Formi,
// mittleres Ytong/mittlere Anlage, großes Ytong/große Anlage, riesiges Ytong/riesige Anlage), sonst zieht es nach (z.B. Lasius flavus).
// Normale Nester belegen keine Regalplätze, Formicarien ihre eigenen (riesige Anlage: 0, Absicht: braucht eigenen Platz in der Wohnung).
// Nestbecken (Excel: min. Nest ist ein Formicarium; Acromyrmex spec., A. versicolor, Polyrhachis dives): Das Nest ist ein eigenes
// Formicarium NEBEN dem Formicarium, seine Größe ist unabhängig davon (kein Nachziehen); es belegt 0 Regalplätze, Regalplätze = nur Formicarium.
// Temnothorax nylanderi: Normalfall (im Reagenzglas gefunden) kleines Nest + kleines Formi; selten in einer Haselnuss gefunden:
// Haselnuss in Mini Arena (0,5), dann als Variante (.alt) mitgeführt. Das Excel (Blatt Ameisen: min. Nest / min. Formi von Hand
// eingetragen, Blatt Shopameisen: Regalplätze) wird nur verglichen; Abweichungen stehen in .dev (‡ + Erklärung im Tooltip).
var ebaShNestSteps = [["Reagenzglas", "reagenzglas", "Mini Arena"], ["kleines Nest", "kleines nest", "kleines Formicarium"],
  ["mittleres Nest", "mittleres nest", "mittleres Formicarium"], ["großes Nest", "großes nest", "großes Formicarium"],
  ["mittleres Ytong Nest", "mittleres ytong nest", "mittlere Anlage"], ["großes Ytong Nest", "großes ytong nest", "große Anlage"],
  ["riesiges Ytong Nest", "riesiges ytong nest", "riesige Anlage"]];
var ebaShFormiSteps = [["Mini Arena", 0.5], ["kleines Formicarium", 1], ["mittleres Formicarium", 2], ["großes Formicarium", 3],
  ["mittlere Anlage", 4], ["große Anlage", 6], ["riesige Anlage", 0]];
function ebaShFormiIdx(nm) {
  var k = ("" + nm).toLowerCase().replace(/formi$/, "formicarium");
  for (var i = 0; i < ebaShFormiSteps.length; i++) { if (ebaShFormiSteps[i][0].toLowerCase() === k) { return i; } }
  return -1;
}
function ebaShNestIdx(nm) {
  var k = ("" + nm).toLowerCase().replace(/ytong$/, "ytong nest");
  for (var i = 0; i < ebaShNestSteps.length; i++) { if (ebaShNestSteps[i][1] === k) { return i; } }
  return -1;
}
// Auswahlregel seit 35.9 (Entscheidung Chris, Spielwissen vor Messwerten): Maßgeblich ist die Belegung bei 98 % der Höchstzahl an
// Arbeiterinnen (Abgabezeitpunkt). Gewählt wird die kleinste Stufe, die dann höchstens 100 % belegt ist. 75 % ist keine harte
// Grenze mehr, sondern nur ein Hinweis im Tooltip (laut Spiel wächst die Kolonie über 75 % Belegung langsamer).
var EBA_HAB_AT = 0.98;
// Kleinste Stufe, deren Kapazität den Bedarf bei EBA_HAB_AT der Höchstzahl hält (Belegung <= 100 %). Nichts passt -> -1.
function ebaShPickStep(capOf, count, need) {
  for (var i = 0; i < count; i++) { if (capOf(i) >= need * EBA_HAB_AT - 1e-9) { return i; } }
  return -1;
}
// Bis zu wie vielen Arbeiterinnen eine Behausung der Kapazität cap reicht (75 % bzw. 100 % Belegung), bei need je max. Arbeiterinnen m.a
function ebaShReach(cap, need, a) {
  if (!(need > 0)) { return null; }
  return { w75: Math.floor(cap * EBA_NEST_BRAKE / 100 * a / need + 1e-9), w100: Math.floor(cap * a / need + 1e-9) };
}
// Regel "höchstens nötig" (seit 35.9): je Behausung die kleinste Stufe, die bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 %
// belegt ist (ebaShPickStep). Nest mit Brut (m.n * (1 + br), br = ebaBrutRate), Formicarium ohne Brut. Ein normales Nest braucht ein
// Formicarium seiner Klasse; zusätzlich wird ein Nest auf die Klasse eines größeren Formicariums angehoben (Chris: "passen sie in die
// mittlere Anlage? Wenn nicht, dann großes Ytong und große Anlage", z.B. Crematogaster scutellaris), damit beide zusammenpassen.
// Ein Nestbecken belegt keine Regalplätze und ist vom Formicarium unabhängig. Zeile "höchstens nötig" siehe showMaxHabitat().
function ebaShRegal(name, fac) {
  var m = antmax[name], a = ebaShAnts[name];
  if (!m || !a || m.n == null || m.f == null) { return null; }
  var br = ebaBrutRate(m);
  // fac: Vielfaches der Koloniegröße (polygyne Arten mit mehreren Königinnen), Platzbedarf wächst linear mit den Arbeiterinnen
  if (fac && fac !== 1) { m = { n: m.n * fac, f: m.f * fac, a: m.a * fac }; }
  var ni = -1, fi = -1, bi = -1, dev = [], nestWork = m.n, nestAll = m.n * (1 + br), prevNest = null, prevForm = null;
  var xf = ebaShFormiIdx(a[0]), xnF = ebaShFormiIdx(a[1]), xn = ebaShNestIdx(a[1]);
  var becken = xnF >= 0; // Excel: als min. Nest steht ein Formicarium = Nestbecken (eigenes Formicarium, 0 Regalplätze)
  var formiCapAt = function(k) { return formiCapacity[ebaShFormiSteps[k][0].toLowerCase()]; };
  var nestCapAt = function(k) { return nestCapacity[ebaShNestSteps[k][1]]; };
  fi = ebaShPickStep(formiCapAt, ebaShFormiSteps.length, m.f);
  var fiNeed = fi; // Klasse nach Bedarf, vor dem Nachziehen
  if (becken) { bi = ebaShPickStep(formiCapAt, ebaShFormiSteps.length, nestAll); }
  else { ni = ebaShPickStep(nestCapAt, ebaShNestSteps.length, nestAll); }
  if (fi < 0 || (becken ? bi < 0 : ni < 0)) { return null; }
  var pulled = false, lifted = false, niNeed = ni;
  if (!becken) {
    // Nest und Formicarium derselben Klasse: Stufen von ebaShNestSteps und ebaShFormiSteps laufen paarweise gleich
    var pair = ebaShFormiIdx(ebaShNestSteps[ni][2]);
    if (pair > fi) { pulled = true; fi = pair; }
    else if (fi > pair) { lifted = true; ni = fi; }
  }
  var nest = becken ? ebaShFormiSteps[bi][0] : ebaShNestSteps[ni][0], form = ebaShFormiSteps[fi][0];
  var nestShelf = 0, shelf = ebaShFormiSteps[fi][1]; // Nestbecken und Nester belegen keine Regalplätze
  var nestCap = becken ? formiCapAt(bi) : nestCapAt(ni), formCap = formiCapAt(fi);
  var nk = becken ? bi : ni;
  if (nk > 0) {
    var pc = becken ? formiCapAt(nk - 1) : nestCapAt(nk - 1), r = ebaShReach(pc, nestAll, m.a);
    prevNest = { name: becken ? ebaShFormiSteps[nk - 1][0] : ebaShNestSteps[nk - 1][0], w75: r.w75, w100: r.w100, pctMax: Math.round(r.w100 / m.a * 100) };
  }
  if (fi > 0) {
    var rf = ebaShReach(formiCapAt(fi - 1), m.f, m.a);
    prevForm = { name: ebaShFormiSteps[fi - 1][0], w75: rf.w75, w100: rf.w100, pctMax: Math.round(rf.w100 / m.a * 100) };
  }
  // 75-%-Hinweis: ab wie vielen Arbeiterinnen die gewählte Behausung über 75 % belegt ist; occ = Belegung bei 98 % der Höchstzahl
  var perN = nestAll / m.a, perF = m.f / m.a;
  var nestW75 = Math.floor(nestCap * EBA_NEST_BRAKE / 100 / perN + 1e-9), formW75 = Math.floor(formCap * EBA_NEST_BRAKE / 100 / perF + 1e-9);
  var nestOcc = EBA_HAB_AT * nestAll / nestCap * 100, formOcc = EBA_HAB_AT * m.f / formCap * 100;
  var alt = null, s = ebaShShop[name];
  // Haselnuss-Variante (Excel nennt sie als min. Nest): wächst in der Mini Arena aus, weil die Haselnuss mehr Platz bietet als das
  // Reagenzglas, aber in die Arena passt; selten gefunden, das Formicarium folgt derselben Regel
  if (!becken && a[1] === "Haselnuss" && xf >= 0) {
    var pa = ebaShPickStep(formiCapAt, ebaShFormiSteps.length, m.f), ai = pa >= 0 ? pa : xf;
    alt = { nest: "Haselnuss", form: ebaShFormiSteps[ai][0], shelf: ebaShFormiSteps[ai][1] };
    dev.push("Excel nennt nur die Haselnuss-Variante (" + ebaShFormiSteps[xf][0] + ", " + ebaShN(ebaShFormiSteps[xf][1], 1) + " Regalplätze); der Normalfall (im Reagenzglas gefunden) braucht " + nest + " + " + form
      + (ai !== xf ? "; auch bei der Haselnuss wäre nach der Rechnung " + alt.form + " nötig statt " + ebaShFormiSteps[xf][0] : ""));
  } else {
    if (becken ? xnF !== bi : xn !== ni) {
      var exNest = becken ? ebaShFormiSteps[xnF][0] : (xn >= 0 ? ebaShNestSteps[xn][0] : a[1]);
      dev.push("Nest: Rechnung " + nest + " (Bedarf mit Brut " + ebaShN(nestAll, 2) + " = " + ebaShN(nestOcc, 0) + " % der Kapazität bei 98 % der Höchstzahl), Excel " + exNest);
    }
    if (xf >= 0 && xf !== fi) { dev.push("Formicarium: Rechnung " + form + ", Excel " + ebaShFormiSteps[xf][0]); }
  }
  if (s && s[1] != null && s[1] !== shelf) {
    dev.push("Regalplätze: Spielhilfe-Blatt Shopameisen " + ebaShN(s[1], 1) + ", Rechnung " + ebaShN(shelf, 1)
      + (becken ? " (das Nestbecken belegt keine Regalplätze)" : ""));
  }
  var rn = nestWork / m.a, rfm = m.f / m.a, fm = function(x) { return ebaShN(x, 4); };
  var reach = function(p) { return p ? p.name + " reicht bis " + ebaShN(p.w75) + " Arbeiterinnen (75 %) bzw. " + ebaShN(p.w100) + " (100 %)" : ""; };
  return { nest: nest, form: form, formNest: becken, nestWord: becken ? "Nestbecken" : "Nest", nestShelf: nestShelf, shelf: shelf, alt: alt,
           dev: dev, pulled: pulled, lifted: lifted, nestNeed: nestAll, nestWork: nestWork, formNeed: m.f, brut: br,
           nestCap: nestCap, formCap: formCap, nestOcc: nestOcc, formOcc: formOcc, nestW75: nestW75, formW75: formW75, maxAnts: m.a,
           perNest: perN, perForm: perF, prevNest: prevNest, prevForm: prevForm,
           nestReach: reach(prevNest), formReach: reach(prevForm),
           calc: fm(rn) + " Nest und " + fm(rfm) + " Formicarium je Arbeiterin × " + ebaShN(m.a) + " = Nest " + ebaShN(nestWork, 2)
             + ", mit Brut (+" + ebaShN(br * 100, 0) + " %, aus Messungen geschätzt) " + ebaShN(nestAll, 2) + "; Formicarium " + ebaShN(m.f, 2) + " (ohne Brut)"
             + "; gewählt wird die kleinste Stufe, die bei 98 % der Höchstzahl an Arbeiterinnen höchstens 100 % belegt ist"
             + (pulled ? "; Formicarium zieht auf die Klasse des Nests nach" : "")
             + (lifted ? "; Nest wird auf die Klasse des Formicariums angehoben (Nest und Formicarium passen zusammen)" : "")
             + (becken ? "; Nestbecken belegt keinen Regalplatz und ist vom Formicarium unabhängig" : "") };
}
function ebaShRegalTip(g) {
  var t = g.nestWord + " " + g.nest + ", Formicarium " + g.form + " (Rechnung: " + g.calc + ")."
    + (g.nestReach ? " Nächstkleineres " + g.nestWord + ": " + g.nestReach + "." : "")
    + (g.formReach ? " Nächstkleineres Formicarium: " + g.formReach + "." : "")
    + (g.formNest && g.prevNest ? " Als Nestbecken wäre " + g.prevNest.name + " bei ca. " + ebaShN(g.prevNest.w100) + " Arbeiterinnen (" + g.prevNest.pctMax + " % der Höchstzahl) voll." : "")
    + " Regalplätze " + ebaShN(g.shelf, 1) + (g.formNest ? " (nur das Formicarium; das Nestbecken belegt keine Regalplätze)" : "; Nester belegen keinen Regalplatz") + "."
    + (g.formNeed <= 200000 ? " Mit riesiger Anlage (ASW-Aktion: 150 ASW-Punkte + 1 Regal) 0 Regalplätze; sie braucht einen eigenen Platz in der Wohnung (Bedarf " + ebaShN(g.formNeed, 2) + " ≤ 200.000: passt)." : "")
    + (g.nestOcc > EBA_NEST_BRAKE ? " Hinweis: Über 75 % Belegung ab ca. " + ebaShN(g.nestW75) + " Arbeiterinnen (" + g.nestWord + "), laut Spiel wächst die Kolonie dann langsamer." : "")
    + (g.formOcc > EBA_NEST_BRAKE ? " Hinweis: Über 75 % Belegung ab ca. " + ebaShN(g.formW75) + " Arbeiterinnen (Formicarium), laut Spiel wächst die Kolonie dann langsamer." : "");
  if (g.alt) { t += " Sonderfall Haselnuss: Wird die Art selten in einer Haselnuss gefunden (verbraucht dann kein Reagenzglas), wächst sie in der " + g.alt.form + " aus, weil die Haselnuss mehr Platz bietet als das Reagenzglas: " + ebaShN(g.alt.shelf, 1) + " Regalplätze."; }
  if (g.dev.length) { t += " ‡ Abweichung zur Spielhilfe: " + g.dev.join("; ") + "."; }
  return t;
}
function ebaShRegalTxt(g) { return g ? ebaShE(g.nestWord) + " " + ebaShE(g.nest) + ", " + ebaShE(g.form) + ", " + ebaShN(g.shelf, 1) + " Regalplätze" : "&ndash;"; }

// Zeilen für ALLE Arten. Werte, die es nur für Shopameisen gibt (Blatt "Shopameisen":
// Tage, Verkaufserlös), bleiben bei den übrigen Arten null (Anzeige "–"). Regalplätze: ebaShRegal().
// Punkte, Kolonie, Pt/A und min. Formi gelten für alle Arten (Blatt "Ameisen", Pt/A = Punkte / Kolonie).
function ebaShShopRows() {
  var out = [];
  $.each(ebaShAnts, function(name, a) {
    var m = antmax[name], s = ebaShShop[name], d = s ? s[0] : null, g = s ? s[3] : null, rg = ebaShRegal(name), sh = rg ? rg.shelf : null;
    out.push({ rg: rg, name: name, cat: antcat[name] || 0, hid: $.inArray(name, ebaShHidden) >= 0, buyable: shopPriceLimits[name] != null,
               days: d, shelf: sh, pmin: s ? s[2] : null, pmax: g, buy: shopPriceLimits[name],
               p: m.p, a: m.a, pta: m.p / m.a, minf: a[0],
               ppd: d ? m.p / d : null, ppds: d && sh ? m.p / d / sh : null,
               gpd: d ? g / d : null, gpds: d && sh ? g / d / sh : null,
               asw: a[4], aswd: d ? a[4] / d : null, aswds: d && sh ? a[4] / d / sh : null, awe: a[6] ? a[4] / a[6] : null });
  });
  return out;
}
// Spalten: Schlüssel, Titel, Tooltip, erster Klick aufsteigend? (sonst absteigend)
var ebaShVCols = [
  ["name", "Art", "", true], ["days", "Tage", "Auswachszeit bei höchster Stufe Ameisenwachstum; nur für Shopameisen bekannt", true],
  ["p", "Punkte &dagger;", "Maximalpunkte bei einer Königin (Blatt Ameisen, alle Arten)", false],
  ["a", "Kolonie &dagger;", "Maximale Arbeiterinnen bei einer Königin (Blatt Ameisen, alle Arten)", false],
  ["pta", "Pt/A &dagger;", "Punkte je Arbeiterin = Punkte / Kolonie; aus Blatt Ameisen gerechnet, alle Arten", false],
  ["asw", "ASW-Pt &dagger;", "Punkte f\u00FCr die Ameisenschutzwarte (Blatt Ameisen, Spalte ASW Pt; alle Arten)", false],
  ["shelf", "Regalpl&auml;tze", "Regalplätze = Regalplätze der Formicarien, die die Art bei voller Kolonie braucht (nur Formicarien; ein Nestbecken belegt keine; Rechnung im Tooltip der Zeile); &Dagger; = Abweichung zur Spielhilfe", true],
  ["minf", "min. Formi &dagger;", "Mindest-Formicarium (Blatt Ameisen, alle Arten); sortiert nach Kapazität", true],
  ["pmax", "Verkauf (&euro;)", "Erlös einer ausgewachsenen Kolonie im Shop; nur für Shopameisen bekannt", false],
  ["buy", "Ankauf max./Ameise", "Höchster Ankaufspreis je Ameise; nur für Shopameisen bekannt", false],
  ["ppd", "Pkt/Tag", "Punkte / Tage; nur wo Tage bekannt sind", false],
  ["ppds", "Pkt/Tag/Platz", "Punkte / Tage / Regalplatz; nur wo Tage bekannt sind", false],
  ["gpd", "&euro;/Tag", "Verkauf (Höchstwert) / Tage; nur für Shopameisen", false],
  ["gpds", "&euro;/Tag/Platz", "Verkauf (Höchstwert) / Tage / Regalplatz; nur für Shopameisen", false],
  ["aswd", "ASW/Tag", "ASW-Punkte / Tage; nur wo Tage bekannt sind", false],
  ["aswds", "ASW/Tag/Platz", "ASW-Punkte / Tage / Regalplatz; nur wo Tage bekannt sind", false],
  ["awe", "ASW je &euro; Kauf", "ASW-Punkte / Shop-Kaufpreis der Art (Lexikon); nur f\u00FCr Arten mit Shop-Preis", false]
];
// Sortierwert; null = fehlt (steht beim Sortieren immer am Ende)
function ebaShVVal(r, k) {
  if (k === "minf") {
    var c = formiCapacity[r.minf.toLowerCase().replace(/formi$/, "formicarium")];
    return c == null ? null : c;
  }
  var v = r[k];
  return v == null || (typeof v === "number" && isNaN(v)) ? null : v;
}
function ebaShShopTab() {
  var s = ebaShState, k = s.shopSort, dir = s.shopDir === "asc" ? 1 : -1, rows = [], all = ebaShShopRows(), cnt = { all: all.length, shop: 0, noshop: 0 };
  $.each(all, function(i, r) { if (r.buyable) { cnt.shop++; } else { cnt.noshop++; } });
  $.each(all, function(i, r) {
    if (s.vmode === "shop" && !r.buyable) { return; }
    if (s.vmode === "noshop" && r.buyable) { return; }
    if (s.vcat && r.cat !== s.vcat) { return; }
    rows.push(r);
  });
  // Top 3 nur innerhalb der gefilterten Menge (und nur Arten mit Wert)
  var top = {};
  $.each(["gpd", "ppd"], function(i, f) {
    var srt = $.grep(rows, function(r) { return r[f] != null; }).sort(function(x, y) { return y[f] - x[f]; });
    top[f] = $.map(srt.slice(0, 3), function(r) { return r.name; });
  });
  rows.sort(function(x, y) {
    if (k === "name") { return dir * (x.cat - y.cat || (x.name < y.name ? -1 : 1)); }
    var vx = ebaShVVal(x, k), vy = ebaShVVal(y, k);
    if (vx == null || vy == null) { return vx == null && vy == null ? (x.name < y.name ? -1 : 1) : (vx == null ? 1 : -1); }
    return dir * (vx - vy) || (x.name < y.name ? -1 : 1);
  });
  var h = "<div class='sh-tool'>Zeige: ";
  $.each([["all", "Alle", cnt.all], ["shop", "im Shop kaufbar", cnt.shop], ["noshop", "nicht im Shop", cnt.noshop]], function(i, c) {
    h += "<button type='button' class='sh-chip" + (s.vmode === c[0] ? " on" : "") + "' data-f='vmode' data-v='" + c[0] + "'>" + c[1] + " (" + c[2] + ")</button>";
  });
  h += " &nbsp;";
  $.each([[0, "alle Kategorien"], [1, "Einheimisch"], [2, "S&uuml;deurop&auml;isch"], [3, "Exotisch"]], function(i, c) {
    h += "<button type='button' class='sh-chip" + (s.vcat === c[0] ? " on" : "") + "' data-f='vcat' data-v='" + c[0] + "'>" + c[1] + "</button>";
  });
  h += "</div><p class='sh-note sh-polynote'><b>Polygynie:</b> Die meisten Angaben beziehen sich auf eine K&ouml;nigin; bei polygynen Arten bringt jede K&ouml;nigin denselben Zuwachs an Arbeiterinnen.</p><p class='sh-note'>Vergleich aller Arten. <b>Im Shop kaufbar</b> = die Art wird im Shop angeboten (auch diese Arten lassen sich in der Natur finden), <b>nicht im Shop</b> = kein Shop-Angebot. Fundorte stehen im Steckbrief (Reiter Ameisen). "
    + "<b>Tage</b> (Auswachszeit bei h&ouml;chster Stufe <i>Ameisenwachstum</i>), <b>Verkauf</b> und <b>Ankauf</b> gibt es in der Spielhilfe nur f&uuml;r Shopameisen, "
    + "sonst steht &bdquo;&ndash;&ldquo;; die davon abh&auml;ngigen Spalten (Pkt/Tag, &euro;/Tag, &hellip;) ebenso. "
    + "<b>Regalpl&auml;tze</b> gibt es f&uuml;r alle Arten: Platzbedarf je Arbeiterin &times; max. Arbeiterinnen, abgebildet auf das kleinste Nest bzw. Formicarium, das bei 98&nbsp;% der H&ouml;chstzahl an Arbeiterinnen h&ouml;chstens 100&nbsp;% belegt ist; Nest und Formicarium haben dieselbe Klasse (das gr&ouml;&szlig;ere zieht das andere mit), nur Formicarien belegen Regalpl&auml;tze; ein <i>Nestbecken</i> (Acromyrmex, Polyrhachis dives) ist ein eigenes Formicarium neben dem Formicarium, unabh&auml;ngig von dessen Gr&ouml;&szlig;e, und belegt keine Regalpl&auml;tze. Temnothorax nylanderi: Normalfall kleines Nest + kleines Formicarium, in einer Haselnuss gefunden (selten) Mini Arena. Rechnung im Tooltip. <sup>&Dagger;</sup> = Abweichung zur Spielhilfe (Erkl&auml;rung im Tooltip). "
    + "Mit der <i>riesigen Anlage</i> (ASW-Aktion, 150 ASW-Punkte + 1 Regal) w&auml;ren es 0 Regalpl&auml;tze, sie braucht aber einen eigenen Platz in der Wohnung (Absicht); sie fasst jede Art. "
    + "<b>&dagger;</b> = f&uuml;r alle Arten aus dem Blatt <i>Ameisen</i> (Pt/A = Punkte je Arbeiterin, gerechnet; ASW-Pt = Punkte f&uuml;r die Ameisenschutzwarte). "
    + "<b>ASW/Tag</b> und <b>ASW/Tag/Platz</b> gibt es nur, wo die Auswachszeit bekannt ist, <b>ASW je &euro; Kauf</b> nur f&uuml;r Arten mit Shop-Kaufpreis. "
    + "Gold = Top 3 nach &euro;/Tag, <span class='sh-top2'>gr&uuml;n</span> = Top 3 nach Pkt/Tag, jeweils innerhalb der gezeigten Arten. "
    + "Spalte anklicken = sortieren, nochmal klicken = umkehren (Art: nach Kategorie gruppiert).</p>"
    + "<table class='liste sh-tab'><tr>";
  $.each(ebaShVCols, function(i, c) {
    h += "<th class='sh-th" + (k === c[0] ? " on" : "") + "' data-s='" + c[0] + "'" + (c[2] ? " title='" + c[2] + "'" : "") + ">" + c[1]
      + (k === c[0] ? (dir > 0 ? " &#9650;" : " &#9660;") : "") + "</th>";
  });
  h += "</tr>";
  var lastCat = -1;
  $.each(rows, function(i, r) {
    if (k === "name" && r.cat !== lastCat) {
      lastCat = r.cat; h += "<tr class='sh-grp'><td colspan='" + ebaShVCols.length + "'>" + ebaShCatNames[r.cat] + "</td></tr>";
    }
    var g = $.inArray(r.name, top.gpd), pp = $.inArray(r.name, top.ppd);
    h += "<tr><td><i>" + ebaShE(r.name) + "</i>" + (r.hid ? " <small title='versteckte Art'>(versteckt)</small>" : "") + "</td><td>" + (r.days != null ? r.days : "&ndash;")
      + "</td><td>" + ebaShN(r.p) + "</td><td>" + ebaShN(r.a) + "</td><td>" + ebaShN(r.pta, 2) + "</td><td>" + ebaShN(r.asw) + "</td><td title='" + (r.rg ? ebaShE(ebaShRegalTip(r.rg)) : "") + "'>" + (r.rg ? ebaShN(r.shelf, 1) + (r.rg.dev.length ? " <sup>&Dagger;</sup>" : "") : "&ndash;")
      + "</td><td>" + ebaShE(r.minf) + "</td><td>" + (r.pmax == null ? "&ndash;" : (r.pmin != null ? ebaShN(r.pmin, 2) + " &ndash; " : "?? &ndash; ") + ebaShN(r.pmax, 2))
      + "</td><td>" + ebaShEuro(r.buy) + "</td><td class='" + (pp >= 0 ? "sh-top2" : "") + "'>" + ebaShN(r.ppd, 1) + "</td><td>" + ebaShN(r.ppds, 1)
      + "</td><td class='" + (g >= 0 ? "sh-top1" : "") + "'>" + ebaShN(r.gpd, 2) + (g >= 0 ? " <small>#" + (g + 1) + "</small>" : "")
      + "</td><td>" + ebaShN(r.gpds, 2) + "</td><td>" + ebaShN(r.aswd, 2) + "</td><td>" + ebaShN(r.aswds, 2) + "</td><td>" + ebaShN(r.awe, 2) + "</td></tr>";
  });
  return h + "</table><p class='sh-note'>" + rows.length + " von " + cnt.all + " Arten. F&uuml;r <i>Acromyrmex spec.</i> fehlt der Mindestpreis in der Spielhilfe (&bdquo;da fehlen Daten&ldquo;), ebenso Ankaufspreise f&uuml;r nicht aufgef&uuml;hrte Arten.</p>";
}

// ---- Reiter: Wohnungen ------------------------------------------------------

function ebaShWohnTab() {
  var st = ebaShState, list = [];
  $.each(ebaShWohn, function(i, w) { list.push({ nr: i + 1, w: w }); });
  var key = { pts: function(x) { return x.w[3]; }, ppp: function(x) { return x.w[2] / x.w[1]; }, plaetze: function(x) { return x.w[1]; }, preis: function(x) { return x.w[2]; } }[st.wsort];
  if (key) { list.sort(function(x, y) { return key(x) - key(y) || x.nr - y.nr; }); }
  var h = "<div class='sh-tool'>Sortierung: ";
  $.each([["spiel", "Spielreihenfolge"], ["pts", "ben&ouml;tigte Punkte"], ["preis", "Preis"], ["plaetze", "Regalpl&auml;tze"], ["ppp", "&euro; je Regalplatz"]], function(i, c) {
    h += "<button type='button' class='sh-chip" + (st.wsort === c[0] ? " on" : "") + "' data-f='wsort' data-v='" + c[0] + "'>" + c[1] + "</button>";
  });
  h += "</div><p class='sh-note'>Spielreihenfolge: Start ist das Zimmer bei den Eltern, danach aufsteigend nach Regalpl&auml;tzen und Preis (beides steigt gleichzeitig). "
    + "Die ben&ouml;tigten Punkte bestimmen nur, wann eine Wohnung freigeschaltet wird; danach w&auml;re die Reihenfolge Dachboden vor Schuppen und Haus vor Hochhaus.</p><div class='sh-wohn'>";
  $.each(list, function(i, x) {
    var w = x.w, start = !w[2] && !w[3];
    var img = w[4] ? ebaShImg(["/img/items/Wohnung_" + w[4] + ".jpg"], "sh-wimg", w[0]) : "<span class='sh-ph sh-wimg'>" + ebaShE(w[0].charAt(0)) + "</span>";
    var dots = ""; for (var k = 0; k < w[1]; k++) { dots += "<i></i>"; }
    h += "<div class='sh-card sh-wcard' data-nr='" + x.nr + "'>" + img + "<div class='sh-wb'><b>" + x.nr + ". " + ebaShE(w[0]) + "</b>"
      + "<div class='sh-dots' title='Regalpl&auml;tze'>" + dots + "</div>"
      + "<table class='sh-kv'><tr><td>Regalpl&auml;tze</td><td><b>" + w[1] + "</b></td></tr>"
      + "<tr><td>Preis</td><td>" + (start ? "Standard" : ebaShEuro(w[2])) + "</td></tr>"
      + "<tr><td>ben&ouml;tigte Punkte</td><td>" + (start ? "&ndash;" : ebaShN(w[3])) + "</td></tr>"
      + (!start && w[1] ? "<tr><td>&euro; je Regalplatz</td><td>" + ebaShN(w[2] / w[1], 2) + "</td></tr>" : "") + "</table></div></div>";
  });
  return h + "</div><ul class='sh-list'><li>Wer eine gr&ouml;&szlig;ere Wohnung gekauft hat, kann nicht in eine kleinere zur&uuml;ckziehen.</li>"
    + "<li>Der Kaufpreis wird um den Preis der aktuellen Wohnung gek&uuml;rzt.</li>"
    + "</ul>";
}

// ---- Reiter: Forschungsbaum (SVG) ------------------------------------------

// Knoten: id, Name (\n = Umbruch), Bildkandidaten (Dateien unter /img/tasks/, werden nur auf Knopfdruck im Browser
// nacheinander geprobt, das erste ladbare gilt), Gruppe, Zweige. Steht nur ein Name da, ist die Datei vom Nutzer im Spiel
// bestätigt und wird normal geladen; die übrigen sind GESCHÄTZTE Namen (das Namensschema im Spiel ist gemischt deutsch/englisch).
// Der Knoten "jobs" hat keine eigenen Kandidaten: er zeigt das erste gefundene Bild von jk/jv/jf (ebaShImgExtra).
// Alle erfolglos geprüften Kandidaten (ausb, bio, form, nest, ha2, jk, jv, Saison Halloween, Abzeichen-Varianten) stehen in BILDERSUCHE_GEPRUEFT.md und werden
// nicht erneut geprüft; Knoten mit leerer Liste gelten als "nicht gefunden" (Buchstabe statt Bild). allg (research_allgemeinwissen.jpg)
// und jf (research_gabelstapler.jpg) sind vom Nutzer im Spiel bestätigt. Osterei-Futter: img/items/food_osterei.jpg (bestätigt, kommt in der Spielhilfe nicht vor).
// Kandidaten mit "img/..." sind Pfade ab Wurzel (z. B. img/awards/...), alle anderen liegen unter /img/tasks/.
var ebaShNodes = [
  ["allg", "Allgemeines\nüber Ameisen", ["research_allgemeinwissen.jpg"], "t", ["allg"]],
  ["einh", "Einheimische\nArten", ["research_ameisen_einheimisch.jpg"], "a", ["einh"]],
  ["ausb", "Ausbruchschutz", [
    "research_escapeprevention.jpg", "research_ausbruchverhinderung.jpg", "research_ausbruch_verhindern.jpg",
    "research_anti_ausbruch.jpg", "research_antiausbruch.jpg", "research_ausbruchschutzmittel.jpg",
    "research_schutzmittel.jpg", "research_gleitmittel.jpg", "research_ausbruch_gleitmittel.jpg",
    "research_teflon.jpg", "research_teflonbeschichtung.jpg", "research_fluonbeschichtung.jpg",
    "research_fluonschutz.jpg", "research_barriere.jpg", "research_barriere2.jpg",
    "research_ausbruchkante.jpg", "research_kante.jpg", "research_ausbruchsicherung2.jpg",
    "research_Ausbruchschutz.jpg", "research_Ausbruch.jpg",
    "research_AusbruchSchutz.jpg", "research_AusbruchSicherung.jpg", "research_AusbruchVerhinderung.jpg",
    "research_EscapeProtection.jpg", "research_EscapePrevention.jpg", "research_FluonSchutz.jpg",
    "research_FluonBeschichtung.jpg", "research_TeflonBeschichtung.jpg", "research_AntiAusbruch.jpg",
    "research_AusbruchGleitmittel.jpg", "research_AusbruchKante.jpg", "research_AusbruchSchutzmittel.jpg",
    "research_Schutz.jpg", "research_Sicherung.jpg", "research_Gleitmittel.jpg",
    "research_Teflon.jpg", "research_Fluon.jpg", "research_Barriere.jpg",
    "research_Escape.jpg", "research_Protection.jpg", "research_Prevention.jpg",
    "research_Kante.jpg", "research_Gitter.jpg", "research_Talkum.jpg",
    "Research_ausbruch.jpg"
  ], "f", ["ausb"]],
  ["futt", "Futtertiere", ["research_futter.jpg"], "f", ["futt"]],
  ["bonus", "Forschungs-\nbonus", ["research_forschungsbonus.jpg"], "b", ["bonus"]],
  ["bio", "Biologie der\nAmeisen", [
    "research_biologie3.jpg", "research_bio2.jpg", "research_bio_ameisen.jpg",
    "research_ameisen_bio.jpg", "research_ameisenbio.jpg", "research_ameisenkunde.jpg",
    "research_ameisenleben.jpg", "research_lebenszyklus.jpg", "research_entwicklung.jpg",
    "research_larve.jpg", "research_puppe.jpg", "research_ei.jpg",
    "research_insekt.jpg", "research_insekten.jpg", "research_biology_drawing.jpg",
    "research_ant_body.jpg", "research_bio_anatomie.jpg", "research_anatomy2.jpg",
    "research_Biologie.jpg",
    "research_AmeisenBiologie.jpg", "research_AmeisenAnatomie.jpg", "research_AntBiology.jpg",
    "research_AntAnatomy.jpg", "research_AmeisenLeben.jpg", "research_KoerperBau.jpg",
    "research_AmeisenKunde.jpg", "research_AntBody.jpg", "research_AmeisenEntwicklung.jpg",
    "research_LebensZyklus.jpg", "research_Bio.jpg", "research_Ameisen.jpg",
    "research_Biology.jpg", "research_Anatomy.jpg", "research_Koerperbau.jpg",
    "research_Systematik.jpg", "research_Lebenszyklus.jpg", "research_Entwicklung.jpg",
    "research_Larve.jpg", "research_Puppe.jpg", "research_Insekt.jpg",
    "research_Lebensweise.jpg", "research_Zoologie.jpg", "research_Anatomie.jpg",
    "research_Ameisenkunde.jpg"
  ], "b", ["bio"]],
  ["hand", "Handwerkliches\nGeschick", ["research_werkzeug.jpg"], "h", ["hand"]],
  ["find", "Ameisen finden\nund bestimmen", ["research_ameisenfinden.jpg"], "a", ["find"]],
  ["jobs", "Jobver-\nbesserungen", [], "j", ["jk", "jv", "jf"]],
  ["sued", "Südeuropäische\nArten", ["research_ameisen_suedeurop.jpg"], "a", ["sued"]],
  ["zucht", "Futtertier-\nzucht", ["research_futtertierzucht.jpg"], "f", ["zucht"]],
  ["samen", "Samen-\nsammeln", ["research_seeds.jpg"], "f", ["samen"]],
  ["zucker", "Zuckerwasser\nselbst\nherstellen", ["research_sugarwater.jpg"], "f", ["zucker"]],
  ["poly", "Polygynie", ["research_polygyny.jpg"], "b", ["poly"]],
  ["wachs", "Ameisen-\nwachstum", ["research_wachstum.jpg"], "b", ["wachs"]],
  ["form", "Formicarien-\nbau", [
    "research_formicarium_bauen.jpg", "research_formicariumbauen.jpg", "research_formikarium_bauen.jpg",
    "research_formicarienbauanleitung.jpg", "research_formicarien_bauanleitung.jpg", "research_formicariumbauanleitung.jpg",
    "research_formicarium_anleitung.jpg", "research_formicarium_einrichtung.jpg", "research_formicarium_setup.jpg",
    "research_formicarium_glas.jpg", "research_formicarium_kammer.jpg", "research_bauplan.jpg",
    "research_bauplan_formicarium.jpg", "research_formicariumbau2.jpg", "research_formicary2.jpg",
    "research_acrylformicarium.jpg", "research_formicarium_acryl.jpg", "research_Formicarienbau.jpg",
    "research_Formicarium.jpg",
    "research_FormicariumBau.jpg", "research_FormicarienBau.jpg", "research_FormicariumBauen.jpg",
    "research_FormicariumAnleitung.jpg", "research_FormicaryBuilding.jpg", "research_FormicariumEinrichtung.jpg",
    "research_FormikariumBau.jpg", "research_FormicariumGlas.jpg", "research_FormicariumAcryl.jpg",
    "research_BauAnleitung.jpg", "research_Formikarium.jpg", "research_Formicarien.jpg",
    "research_Formicary.jpg", "research_Bauplan.jpg", "research_Terrarium.jpg",
    "research_Acryl.jpg", "research_Glas.jpg", "research_Einrichtung.jpg",
    "research_Behaelter.jpg", "Research_formicarium.jpg", "Research_formikarium.jpg",
    "Research_formicarien.jpg", "Research_formicary.jpg", "Research_bauplan.jpg",
    "Research_terrarium.jpg"
  ], "h", ["form"]],
  ["nest", "Nestbau", [
    "research_nestbau3.jpg", "research_nest_material.jpg", "research_nestbau_material2.jpg",
    "research_nester3.jpg", "research_ameisenbau.jpg", "research_ameisenbau_nest.jpg",
    "research_bau.jpg", "research_nesthoehle.jpg", "research_nest_kammer.jpg",
    "research_nestkammer.jpg", "research_kammerbau.jpg", "research_gaenge.jpg",
    "research_gaenge_bauen.jpg", "research_tunnel.jpg", "research_tunnelbau.jpg",
    "research_bodennest.jpg", "research_nest_untergrund.jpg", "research_nestbau_erde.jpg",
    "research_nest_beton.jpg", "research_zement.jpg", "research_kies.jpg",
    "research_Nestbau.jpg", "research_Nest.jpg",
    "research_NestBau.jpg", "research_NestBuilding.jpg", "research_NestKammer.jpg",
    "research_NestMaterial.jpg", "research_AntNest.jpg", "research_AmeisenNest.jpg",
    "research_NestYtong.jpg", "research_NestBeton.jpg", "research_TunnelBau.jpg",
    "research_NestHoehle.jpg", "research_BauMaterial.jpg", "research_Ytong.jpg",
    "research_Gasbeton.jpg", "research_Beton.jpg", "research_Zement.jpg",
    "research_Gips.jpg", "research_Lehm.jpg", "research_Kies.jpg",
    "research_Erde.jpg", "research_Tunnel.jpg", "research_Gaenge.jpg",
    "research_Kammer.jpg", "research_Nesthoehle.jpg", "Research_nest.jpg",
    "Research_nestbau.jpg"
  ], "h", ["nest"]],
  ["asw", "Ameisen-\nschutzwarte", ["research_asw.jpg"], "j", ["asw"]],
  ["exot", "Exotische\nArten", ["research_ameisen_exotisch.jpg"], "a", ["exot"]],
  ["blaetter", "Blätter-\nsammeln", ["research_blaetter.jpg"], "f", ["blaetter"]]
];
// Die drei Jobverbesserungen einzeln (nur Bildsuche, kein eigener Baumknoten): Kloputz-Ausrüstung (Pümpel),
// Verhaltensforscher (Lehrbücher), Online-Fahrschule (Gabelstaplerschein).
var ebaShImgExtra = [
  ["jk", "Jobverbesserung:\nKloputz (Pümpel)", [
    "research_kloputzer.jpg", "research_kloputzer2.jpg", "research_kloputzer_pumpel.jpg",
    "research_puempel2.jpg", "research_pumpel2.jpg", "research_pumpelausruestung.jpg",
    "research_puempel_ausruestung.jpg", "research_toilettenpumpe.jpg", "research_toilettenreiniger.jpg",
    "research_wc2.jpg", "research_wc_pumpel.jpg", "research_wcbuerste.jpg",
    "research_plunger2.jpg", "research_sauger.jpg", "research_gummisauger.jpg",
    "research_toilettenbuerste.jpg", "research_toilet_plunger.jpg", "research_toilet_pumpel.jpg",
    "research_Kloputz.jpg", "research_Pumpel.jpg",
    "research_KloPutz.jpg", "research_KloPumpel.jpg", "research_PuempelAusruestung.jpg",
    "research_PumpelAusruestung.jpg", "research_ToilettenPumpe.jpg", "research_ToilettenBuerste.jpg",
    "research_WcBuerste.jpg", "research_GummiSauger.jpg", "research_ToiletPlunger.jpg",
    "research_ToiletBrush.jpg", "research_RohrReiniger.jpg", "research_ToilettenReiniger.jpg",
    "research_Puempel.jpg", "research_Plunger.jpg", "research_Toilette.jpg",
    "research_Wc.jpg", "research_Klobuerste.jpg", "research_Sauger.jpg",
    "research_Klo.jpg", "research_Reiniger.jpg", "research_Gummi.jpg",
    "research_Abfluss.jpg", "research_Rohr.jpg", "Research_kloputz.jpg",
    "Research_pumpel.jpg"
  ], "j", []],
  ["jv", "Jobverbesserung:\nVerhaltensforscher", [
    "research_verhaltensforscher2.jpg", "research_verhalten2.jpg", "research_lehrbuch2.jpg",
    "research_lehrbuecher2.jpg", "research_buch.jpg", "research_buch_forschung.jpg",
    "research_forschungsbuch.jpg", "research_studienbuch.jpg", "research_fachbuecher.jpg",
    "research_notizen.jpg", "research_beobachtungen.jpg", "research_kamera.jpg",
    "research_videokamera.jpg", "research_fernglas.jpg", "research_stoppuhr.jpg",
    "research_labor.jpg", "research_ethologe.jpg", "research_Verhaltensforscher.jpg",
    "research_VerhaltensForscher.jpg", "research_LehrBuch.jpg", "research_VerhaltensStudie.jpg",
    "research_VerhaltensForschung.jpg", "research_StudienBuch.jpg", "research_ForschungsBuch.jpg",
    "research_FachBuch.jpg", "research_FachBuecher.jpg", "research_NotizBuch.jpg",
    "research_BehaviorStudy.jpg", "research_EthologyBook.jpg", "research_Verhalten.jpg",
    "research_Lehrbuch.jpg", "research_Lehrbuecher.jpg", "research_Buch.jpg",
    "research_Studie.jpg", "research_Behavior.jpg", "research_Ethology.jpg",
    "research_Ethologie.jpg", "research_Notizen.jpg", "research_Fernglas.jpg",
    "research_Kamera.jpg", "research_Labor.jpg", "research_Buecher.jpg",
    "research_Forschung.jpg"
  ], "j", []],
  ["jf", "Jobverbesserung:\nGabelstaplerschein", ["research_gabelstapler.jpg"], "j", []],
  // Weiteres Bild (nur Bildersuche): zweites Bild von Handwerkliches Geschick (Stufe 2); neue Kandidaten, siehe BILDERSUCHE_GEPRUEFT.md
  ["ha2", "Handwerkliches Geschick:\nzweites Bild", [
    "research_werkzeugb.jpg", "research_werkzeug_stufe_2.jpg", "research_stufe2.jpg",
    "research_stufe_2.jpg", "research_hand2.jpg", "research_hand_2.jpg",
    "research_craft2.jpg", "research_crafting2.jpg", "research_crafting_2.jpg",
    "research_craft_2.jpg", "research_tools2.jpg", "research_tools_2.jpg",
    "research_tool.jpg", "research_werkbank.jpg", "research_bohrmaschine.jpg",
    "research_schraube.jpg", "research_leim.jpg", "research_schere.jpg",
    "research_Werkzeug.jpg",
    "research_WerkzeugStufe.jpg", "research_HandWerk.jpg", "research_HandWerkzeug.jpg",
    "research_CraftTools.jpg", "research_WerkBank.jpg", "research_BohrMaschine.jpg",
    "research_WerkzeugKasten.jpg", "research_WerkzeugSet.jpg", "research_Handwerk.jpg",
    "research_Craft.jpg", "research_Crafting.jpg", "research_Tools.jpg",
    "research_Hand.jpg", "research_Werkbank.jpg", "research_Basteln.jpg",
    "research_Schraube.jpg", "research_Leim.jpg", "research_Schere.jpg",
    "research_Bohrmaschine.jpg", "research_Zange.jpg", "research_Hammer.jpg",
    "Research_werkzeug.jpg", "Research_handwerk.jpg", "Research_craft.jpg",
    "Research_crafting.jpg"
  ], "x", []]
];
// Raster von oben nach unten: id -> [Spalte, Zeile, eingerückt]. Zeile 0 = Zweige unter der Wurzel,
// darunter hängen deren Folge-Forschungen (eingerückt, Ast links daneben) bzw. stehen bei Ketten direkt darunter;
// die Zweige ohne Folgeforschung hängen als Spalte direkt unter der Wurzelleiste.
var ebaShLay = {
  allg: [0, -1], einh: [0, 0], sued: [0, 1, 1], exot: [0, 2, 1], blaetter: [0, 3, 1], ausb: [1, 0, 1], bonus: [1, 1, 1], find: [1, 2, 1], jobs: [1, 3, 1],
  futt: [2, 0], zucht: [2, 1, 1], samen: [2, 2, 1], zucker: [2, 3, 1],
  bio: [3, 0], poly: [3, 1, 1], wachs: [3, 2, 1], form: [3, 3, 1], nest: [3, 4, 1], asw: [3, 5, 1], hand: [2, 4, 1]
};
// Kanten: von, nach, benötigte Stufe des Vorgängers, gestrichelt (= nur zusätzliche Voraussetzung),
// zweite Voraussetzung (Leitung von rechts in die Karte statt Ast von oben)
var ebaShEdges = [["allg", "einh", 3], ["allg", "ausb", 4], ["allg", "futt", 5], ["allg", "bonus", 7], ["allg", "bio", 8], ["allg", "find", 8],
  ["allg", "jobs", 11], ["einh", "sued", 2], ["sued", "exot", 4], ["exot", "blaetter", 3], ["futt", "zucht", 10], ["futt", "samen", 10],
  ["futt", "zucker", 6], ["bio", "zucker", 6, 1, 1], ["bio", "poly", 5], ["bio", "wachs", 7], ["bio", "form", 3], ["bio", "nest", 4], ["bio", "asw", 4],
  ["hand", "form", 2, 0, 1], ["hand", "nest", 2, 0, 1]];
// Wurzel ohne Vorgänger, aber mit Bedingung (statt "St. n")
var ebaShReq = { hand: "1000 Pkt." };
var ebaShGroupCol = { t: "#3CAC56", a: "#4fa8d8", f: "#E8963C", b: "#d9c34a", h: "#b08adf", j: "#d96a8a" };
var ebaShGroupNames = { a: "Ameisenarten &amp; Suchen", f: "Futter &amp; Sammeln", b: "Biologie &amp; Wachstum", h: "Handwerk", j: "Jobs &amp; ASW", t: "Stamm" };

// ---- Bildersuche: nur auf Knopfdruck, Ergebnis im Cache ----
// Es gibt KEINE automatischen Probe-Anfragen (Last und Logs beim Spielbetreiber). Knoten mit genau einem
// Dateinamen sind bekannt und werden normal geladen. Bei den übrigen steht ein Buchstabe, bis der Nutzer
// unter Info -> Bildersuche einmal "Bildnamen jetzt einmal prüfen" drückt; die gefundenen Dateien merkt
// sich der Cache für diesen Nutzer (kein erneutes Probieren von selbst).
// ebaShImgRes: id -> Dateiname | "" (nicht gefunden); fehlt = nicht geprüft.
// Cache (GM): eba_sh_imgcache = JSON { id: { f: Datei | "none", t: Zeitpunkt, s: Kandidaten } }.
var ebaShImgRes = {}, ebaShImgRun = {}, ebaShImgGen = 0, ebaShTitleBase = {}, ebaShImgKnown = {}, ebaShImgDone = false;
function ebaShImgSrc(f) { return f.indexOf("img/") === 0 ? "/" + f : "/img/tasks/" + f; }
function ebaShNode(id) {
  var all = ebaShNodes.concat(ebaShImgExtra);
  for (var i = 0; i < all.length; i++) { if (all[i][0] === id) { return all[i]; } }
  return null;
}
// Knoten mit eigenen Dateinamen (Baumknoten ohne Kandidaten, z. B. "jobs", zeigen das Bild eines Unterknotens)
function ebaShImgList() { return $.grep(ebaShNodes.concat(ebaShImgExtra), function(n) { return n[2].length > 0; }); }
function ebaShImgCands(n) {
  if (n[2].length) { return n[2]; }
  var c = [];
  $.each(n[4], function(i, id) { var k = ebaShNode(id); if (k && k !== n) { c = c.concat(k[2]); } });
  return c;
}
// Baumknoten ohne eigene Kandidaten: erstes gefundenes Bild der Unterknoten; unbekannt, solange eines noch nicht geprüft ist
function ebaShImgDerive() {
  $.each(ebaShImgExtra, function(i, n) { if (!n[2].length) { ebaShImgRes[n[0]] = ""; } });
  $.each(ebaShNodes, function(i, n) {
    if (n[2].length) { return; }
    var res = "", open = false;
    $.each(n[4], function(j, id) {
      if (id === n[0]) { ebaShImgRes[id] = ""; return; }
      var r = ebaShImgRes[id];
      if (r) { res = r; return false; }
      if (r === undefined) { open = true; }
    });
    if (res || !open) { ebaShImgRes[n[0]] = res; } else { delete ebaShImgRes[n[0]]; }
  });
}
function ebaShImgCacheLoad() {
  try { var c = JSON.parse(GM_getValue("eba_sh_imgcache", "")); if (c && typeof c === "object") { return c; } } catch (e) { /* ignorieren */ }
  return {};
}
function ebaShImgCacheSave(c) { try { GM_setValue("eba_sh_imgcache", JSON.stringify(c)); } catch (e) { /* ignorieren */ } }
// Ergebnisse aus Dateinamenliste (bekannt) und Cache (früher manuell geprüft) einlesen - ohne Netzzugriff
function ebaShImgInit() {
  var cache = ebaShImgCacheLoad();
  $.each(ebaShImgList(), function(i, n) {
    var id = n[0], c = cache[id];
    if (ebaShImgRun[id]) { return; }
    ebaShImgKnown[id] = n[2].length === 1;
    if (ebaShImgKnown[id]) { ebaShImgRes[id] = n[2][0]; return; }
    if (c && c.s === n[2].join("|") && (c.f === "none" || $.grep(c.f.split(","), function(x) { return $.inArray(x, n[2]) < 0; }).length === 0)) {
      ebaShImgRes[id] = c.f === "none" ? "" : c.f;
    } else {
      delete ebaShImgRes[id];
    }
  });
  ebaShImgDerive();
}
function ebaShImgStatus(n) {
  var r = ebaShImgRes[n[0]];
  if (r === undefined) { return ebaShImgRun[n[0]] ? "Bild: wird gesucht ..." : "Bild: noch nicht geprüft"; }
  var cs = ebaShImgCands(n);
  return r ? "Bild: " + r : "Bild nicht gefunden" + (cs.length ? "; geprüft: " + cs.join(", ") : " (siehe BILDERSUCHE_GEPRUEFT.md)");
}
function ebaShImgNodeUpdate(id) {
  ebaShImgDerive();
  var ids = [id];
  $.each(ebaShNodes, function(i, d) { if (!d[2].length && $.inArray(id, d[4]) >= 0) { ids.push(d[0]); } });
  $.each(ids, function(i, nid) {
    var n = ebaShNode(nid), g = $("svg.sh-tree g[data-nid='" + nid + "']");
    if (g.length && n) {
      var r = ebaShImgRes[nid], im = g.find("image");
      if (r) { im.removeAttr("opacity"); im[0].setAttribute("href", ebaShImgSrc(r)); }
      g.find("title").first().text((ebaShTitleBase[nid] || n[1].replace(/\n/g, " ")) + " | " + ebaShImgStatus(n));
    }
  });
  ebaShImgInfoUpdate();
}
function ebaShImgProbeNode(n, gen, done) {
  var c = n[2], i = 0, hits = [];
  var next = function() {
    if (gen !== ebaShImgGen) { return; }
    if (i >= c.length) { done(hits.join(",")); return; }
    var file = c[i++], im = new Image(), fin = false, to;
    var end = function(ok) {
      if (fin) { return; }
      fin = true; window.clearTimeout(to); im.onload = im.onerror = null;
      if (ok && !n[5]) { done(file); return; }
      if (ok) { hits.push(file); }
      window.setTimeout(next, 4); // kurze Pause zwischen den Anfragen
    };
    im.onload = function() { end(im.naturalWidth > 0); };
    im.onerror = function() { end(false); };
    to = window.setTimeout(function() { end(false); }, 10000);
    im.src = ebaShImgSrc(file);
  };
  next();
}
// Anzahl der Anfragen eines vollständigen Durchlaufs (alle Kandidaten der noch unbekannten Knoten; bekannte werden nicht geprüft)
function ebaShImgProbeCount(grp) {
  var n = 0;
  $.each(ebaShImgList(), function(i, nd) { if (nd[2].length > 1 && (!grp || nd[3] === grp)) { n += nd[2].length; } });
  return n;
}
// Nur auf Knopfdruck: alle Kandidaten einmal prüfen, Cache neu schreiben
function ebaShProbeManual() {
  if ($.grep(ebaShImgList(), function(n) { return ebaShImgRun[n[0]]; }).length) { return; } // läuft schon
  ebaShImgGen++; ebaShImgRes = {}; ebaShImgRun = {}; ebaShImgDone = false;
  ebaShImgCacheSave({});
  var gen = ebaShImgGen, todo = [];
  $.each(ebaShImgList(), function(i, n) {
    ebaShImgKnown[n[0]] = n[2].length === 1;
    if (ebaShImgKnown[n[0]]) { ebaShImgRes[n[0]] = n[2][0]; return; } // bekannte Dateien nicht prüfen
    todo.push(n); ebaShImgRun[n[0]] = true;
  });
  ebaShImgDerive();
  var active = 0, step = function() {
    while (active < 4 && todo.length) {
      (function(n) {
        active++;
        ebaShImgProbeNode(n, gen, function(file) {
          active--;
          if (gen !== ebaShImgGen) { return; }
          delete ebaShImgRun[n[0]];
          ebaShImgRes[n[0]] = file;
          var cc = ebaShImgCacheLoad();
          cc[n[0]] = { f: file || "none", t: new Date().getTime(), s: n[2].join("|") };
          ebaShImgCacheSave(cc);
          if (!todo.length && !active) { ebaShImgDone = true; }
          ebaShImgNodeUpdate(n[0]);
          step();
        });
      })(todo.shift());
    }
  };
  $.each(todo, function(i, n) { ebaShImgNodeUpdate(n[0]); });
  step();
}


function ebaShPill(cx, cy, text, col, dash, title) {
  var w = Math.max(32, Math.round(text.length * 5.2 + 9));
  return "<g class='sh-pillg'><title>" + ebaShE(title) + "</title><rect x='" + (cx - w / 2) + "' y='" + (cy - 7.5) + "' width='" + w + "' height='15' rx='7.5' class='sh-pill' stroke='" + col + "'"
    + (dash ? " stroke-dasharray='3 2'" : "") + "/><text x='" + cx + "' y='" + (cy + 3.4) + "' class='sh-elab' text-anchor='middle'>" + ebaShE(text) + "</text></g>";
}

function ebaShTreeSvg() {
  var NW = 136, NH = 66, IND = 14, RP = NH + 24, PADX = 4, ROOTY = 3, BUSY = 80, Y1 = 104, speed = ebaShSpeed(), pos = {}, gut = { 2: 46 }, hasInd = {}, colX = [PADX], ncol = 0;
  $.each(ebaShLay, function(id, l) { if (l[2]) { hasInd[l[0]] = true; } ncol = Math.max(ncol, l[0] + 1); });
  for (var c = 0; c < ncol; c++) { colX[c + 1] = colX[c] + NW + (hasInd[c] ? IND : 0) + (gut[c] != null ? gut[c] : 10); }
  var W = colX[ncol - 1] + NW + (hasInd[ncol - 1] ? IND : 0) + PADX, maxR = 0;
  $.each(ebaShNodes, function(i, n) {
    var l = ebaShLay[n[0]];
    pos[n[0]] = { x: colX[l[0]] + (l[2] ? IND : 0), y: l[1] < 0 ? ROOTY : Y1 + l[1] * RP, n: n };
    maxR = Math.max(maxR, l[1]);
  });
  var H = Math.ceil(Y1 + maxR * RP + NH + 6);
  var ports = [];
  $.each(ebaShEdges, function(i, e) { if (e[0] === "allg") { ports.push(ebaShLay[e[1]][2] ? pos[e[1]].x - 7 : pos[e[1]].x + 20); } });
  var cx = (Math.min.apply(null, ports) + Math.max.apply(null, ports)) / 2;
  pos.allg.x = cx - NW / 2;
  var paths = "", pills = "", byP = {}, spineY = {};
  $.each(ebaShEdges, function(i, e) { (byP[e[0]] = byP[e[0]] || []).push(e); });
  var path = function(d, col, dash) { return "<path d='" + d + "' class='sh-edge" + (dash ? " dash" : "") + "' stroke='" + col + "'/>"; };
  var ttl = function(e) { return "Voraussetzung: " + ebaShSec(e[0])[1] + ", Stufe " + e[2] + (e[3] ? " (zusätzlich)" : ""); };
  var A = pos.allg;
  paths += "<path d='M" + cx + " " + (A.y + NH) + " V" + BUSY + " M" + Math.min.apply(null, ports) + " " + BUSY + " H" + Math.max.apply(null, ports) + "' class='sh-edge sh-bus'/>";
  $.each(byP, function(pid, list) {
    var p = pos[pid];
    list = list.slice().sort(function(a, b) { return pos[a[1]].y - pos[b[1]].y; });
    var prevY = p.y + NH;
    $.each(list, function(j, e) {
      var ch = pos[e[1]], col = ebaShGroupCol[ch.n[3]], py = ch.y - 8;
      if (e[4] && p.x + NW < ch.x) {
        // zweite Voraussetzung von einer Karte links in der Nachbarspalte: Leitung rechts aus der Karte, über die Lücke von links in die Zielkarte
        var hy = p.y + NH / 2, ey = ch.y + NH / 2 === hy ? hy : ch.y + NH - 14, gx = colX[ebaShLay[e[1]][0]] - 30;
        paths += path("M" + (p.x + NW) + " " + hy + (ey === hy ? "" : " H" + gx + " V" + ey) + " H" + ch.x, col, e[3]);
        pills += ebaShPill(ch.x - 22, ey, "St. " + e[2], col, e[3], ttl(e));
      } else if (e[4]) {
        // zweite Voraussetzung: Leitung von der rechts stehenden Karte, links neben der Spalte nach unten, von rechts in die Zielkarte
        var tx = p.x - 12, xr = ch.x + NW, yc = ch.y + NH / 2;
        paths += path("M" + p.x + " " + (p.y + NH / 2) + " H" + tx + " V" + yc + " H" + (xr + 4), col, e[3]);
        pills += ebaShPill(xr + 22, yc, "St. " + e[2], col, e[3], ttl(e));
      } else if (pid === "allg" && ebaShLay[e[1]][2]) {
        // Spalte unter der Wurzelleiste: Ast links neben den Karten
        var sx = ch.x - 7;
        spineY[sx] = spineY[sx] || BUSY;
        paths += path("M" + sx + " " + spineY[sx] + " V" + py + " H" + (ch.x + 6), col, e[3]);
        pills += ebaShPill(ch.x + 20, py, "St. " + e[2], col, e[3], ttl(e));
        spineY[sx] = py;
      } else if (pid === "allg") {
        paths += path("M" + (ch.x + 20) + " " + BUSY + " V" + py, col, e[3]);
        pills += ebaShPill(ch.x + 20, py, "St. " + e[2], col, e[3], ttl(e));
      } else if (ch.x === p.x) {
        paths += path("M" + (p.x + 20) + " " + (p.y + NH) + " V" + py, col, e[3]);
        pills += ebaShPill(ch.x + 20, py, "St. " + e[2], col, e[3], ttl(e));
      } else {
        paths += path("M" + (p.x + 9) + " " + prevY + " V" + py + " H" + (ch.x + 6), col, e[3]);
        pills += ebaShPill(ch.x + 20, py, "St. " + e[2], col, e[3], ttl(e));
        prevY = py;
      }
    });
  });
  $.each(ebaShReq, function(id, t) {
    var p = pos[id];
    pills += ebaShPill(p.x + 32, p.y - 8, t, ebaShGroupCol[p.n[3]], 0, "Voraussetzung: " + ebaShSec(id)[2]);
  });
  var svg = "<svg class='sh-tree' viewBox='0 0 " + W + " " + H + "' width='100%' style='height:auto;min-width:" + Math.round(W * 0.85) + "px' xmlns='http://www.w3.org/2000/svg'>"
    + "<defs><clipPath id='shclip'><rect x='5' y='5' width='36' height='36' rx='4'/></clipPath></defs>" + paths;
  $.each(ebaShNodes, function(i, n) {
    var p = pos[n[0]], c = ebaShGroupCol[n[3]], t = { n: 0, pts: 0, cost: 0, min: 0 }, lines = n[1].split("\n"), r = ebaShImgRes[n[0]];
    $.each(n[4], function(j, sid) { var q = ebaShSum(sid); t.n += q.n; t.pts += q.pts; t.cost += q.cost; t.min += q.min; });
    var pr = ebaShSec(n[4][0])[2], dur = ebaShDur(t.min, speed).replace(/&nbsp;/g, " ");
    ebaShTitleBase[n[0]] = lines.join(" ") + " - " + t.n + " Stufen, " + t.pts + " Punkte, " + ebaShN(t.cost, 2) + " €, " + dur + (pr ? "; Voraussetzung: " + pr : "")
      + (n[0] === "asw" ? "; Aktionen der ASW (riesige Anlage, Riesen YTong Nest, Käferlarven) im Reiter ASW" : "")
      + (n[0] === "samen" ? "; erhöht nur den Ertrag, die Aktion Körner und Samen sammeln gibt es schon mit Futtertiere Stufe 6" : "");
    svg += "<g class='sh-nodeg' data-nid='" + n[0] + "' transform='translate(" + p.x + " " + p.y + ")'><title>" + ebaShE(ebaShTitleBase[n[0]] + " | " + ebaShImgStatus(n)) + "</title>"
      + "<rect class='sh-node' width='" + NW + "' height='" + NH + "' rx='6' stroke='" + c + "'/>"
      + "<rect x='5' y='5' width='36' height='36' rx='4' class='sh-nph'/><text x='23' y='30' class='sh-nphl' text-anchor='middle'>" + ebaShE(lines[0].charAt(0)) + "</text>"
      + "<image" + (r ? " href='" + ebaShImgSrc(r) + "'" : "") + " x='5' y='5' width='36' height='36' preserveAspectRatio='xMidYMid slice' clip-path='url(#shclip)'/>";
    $.each(lines, function(j, l) { svg += "<text x='46' y='" + (15 + j * 11.5) + "' class='sh-nname'>" + ebaShE(l) + "</text>"; });
    svg += "<text x='6' y='" + (NH - 17) + "' class='sh-nstat'>" + t.n + " St. &middot; " + ebaShN(t.cost, 1) + " €</text>"
      + "<text x='6' y='" + (NH - 6) + "' class='sh-nstat'>" + dur + "</text></g>";
  });
  return "<div class='sh-treewrap'>" + svg + pills + "</svg></div>";
}

function ebaShLevelTable(s, speed) {
  var h = "<table class='liste sh-tab sh-lv'><tr><th>St.</th><th>Bezeichnung</th><th>Pkt</th><th>Kosten</th><th>Dauer</th><th>Voraussetzung / Sonstiges</th></tr>", t = { pts: 0, cost: 0, min: 0 };
  $.each(s[4], function(i, l) {
    t.pts += l[1]; t.cost += l[2]; t.min += l[3];
    h += "<tr><td>" + (i + 1) + "</td><td>" + (l[0] ? ebaShE(l[0]) : "&ndash;") + "</td><td>" + ebaShN(l[1]) + "</td><td>" + ebaShEuro(l[2]) + "</td><td>"
      + ebaShDur(l[3], speed) + "</td><td class='sh-small'>" + (l[4] ? "<b>" + ebaShE(l[4]) + "</b>" + (l[5] ? "; " : "") : "") + ebaShE(l[5]) + "</td></tr>";
  });
  return h + "<tr class='sh-sum'><td></td><td>Gesamt</td><td>" + ebaShN(t.pts) + "</td><td>" + ebaShEuro(t.cost) + "</td><td>" + ebaShDur(t.min, speed) + "</td><td></td></tr></table>";
}

function ebaShTreeTab() {
  var speed = ebaShSpeed(), all = { n: 0, pts: 0, cost: 0, min: 0 }, leg = "";
  $.each(ebaShTree, function(i, s) { var q = ebaShSum(s[0]); all.n += q.n; all.pts += q.pts; all.cost += q.cost; all.min += q.min; });
  $.each(ebaShGroupNames, function(k, v) { leg += "<span><i style='background:" + ebaShGroupCol[k] + "'></i>" + v + "</span>"; });
  var h = "<p class='sh-note'>Forschungsbaum nach der Spielhilfe (Arthuriel). Die Plakette am Ende jeder Linie (direkt an der Karte) nennt die ben&ouml;tigte Stufe des Vorg&auml;ngers; kommt eine zweite Linie von der Seite, ist das eine weitere Voraussetzung, gestrichelt = nur zus&auml;tzlich;"
    + " weitere Voraussetzungen stehen im Tooltip der Karte. Unter jedem Namen: Stufen &middot; Gesamtkosten &middot; Gesamtdauer (" + (speed ? "Speedserver" : "Normalserver")
    + "). Ein Buchstabe statt Bild bedeutet: Bild nicht bekannt bzw. nicht gefunden (die Dateinamen werden nur auf Knopfdruck im Browser geprobt; Ergebnis im Tooltip; &bdquo;Bildnamen jetzt einmal pr&uuml;fen&ldquo; unter Info &rarr; Bildersuche). Nur wenn die Spalte sehr schmal ist (z.&nbsp;B. am Handy), l&auml;sst sich der Baum seitlich schieben.</p>"
    + "<div class='sh-legend'>" + leg + "</div>" + ebaShTreeSvg()
    + "<p class='sh-note'>Alles erforscht: <b>" + ebaShN(all.pts) + "</b> Punkte, <b>" + ebaShEuro(all.cost) + "</b>, <b>" + ebaShDur(all.min, speed) + "</b> (" + all.n + " Stufen).</p>"
    + "<h4>Stufen je Zweig</h4>";
  $.each(ebaShTree, function(i, s) {
    var q = ebaShSum(s[0]);
    h += "<details class='sh-det-box'" + (ebaShState.open["t_" + s[0]] ? " open" : "") + " data-id='" + s[0] + "'><summary><b>" + ebaShE(s[1]) + "</b> <small>"
      + q.n + " St. &middot; " + ebaShEuro(q.cost) + " &middot; " + ebaShDur(q.min, speed) + "</small></summary>"
      + (s[2] ? "<div class='sh-small'>Voraussetzung: " + ebaShE(s[2]) + "</div>" : "") + (s[3] ? "<div class='sh-small'>" + ebaShE(s[3]) + "</div>" : "")
      + (ebaShState.open["t_" + s[0]] ? ebaShLevelTable(s, speed) : "") + "</details>";
  });
  return h;
}

// ---- Reiter: Ziele & Bonus --------------------------------------------------

// Ziel: Titel, [Zweig, Stufe, Zusatzvoraussetzung]. Kosten/Dauer folgen aus dem Baum
// (Summe der Stufen 1..n) und stimmen mit den Summen des Blatts "Forschungsziele" überein.
var ebaShGoals = [
  ["Gemixtes Zuckerwasser", [["allg", 8], ["futt", 6], ["bio", 6, "Kolonie mit 1000 Ameisen"], ["zucker", 2]]],
  ["Formicarien- und Nestbau (Voraussetzungen)", [["allg", 8], ["bio", 3, "Kolonie mit 125 Ameisen"], ["hand", 2, "1000 Gesamtpunkte"]]],
  ["Futtertierzucht (Voraussetzungen)", [["allg", 5], ["futt", 10, "2000 gefundene Futtertiere"]]],
  ["Marsameise", [["allg", 11], ["einh", 10, "Stufe 9 gen\u00FCgt als Voraussetzung; die Spielhilfe rechnet mit allen 10 Stufen"], ["sued", 9, "Kolonie mit 5000 einheimischen Ameisen"], ["exot", 9, "Kolonie mit 5000 südeuropäischen Ameisen"], ["find", 16]]]
];
var ebaShBonusBase = 15777.95; // Spielhilfe: maximale Forschungskosten bei Voraussetzung "Finden" Stufe 7 ohne Bonus
function ebaShGoalsTab() {
  var speed = ebaShSpeed(), h = "<p class='sh-note'>Was man f&uuml;r bestimmte Ziele insgesamt erforschen muss (Summen der Zweige bis zur genannten Stufe).</p><div class='sh-goals'>";
  $.each(ebaShGoals, function(i, g) {
    var t = { cost: 0, min: 0, pts: 0 };
    h += "<div class='sh-card'><b>" + ebaShE(g[0]) + "</b><table class='liste sh-tab'><tr><th>Zweig</th><th>Stufe</th><th>Kosten</th><th>Dauer</th></tr>";
    $.each(g[1], function(j, z) {
      var q = ebaShSum(z[0], z[1]); t.cost += q.cost; t.min += q.min; t.pts += q.pts;
      h += "<tr><td>" + ebaShE(ebaShSec(z[0])[1]) + (z[2] ? "<div class='sh-small'>" + ebaShE(z[2]) + "</div>" : "") + "</td><td>" + z[1] + "</td><td>" + ebaShEuro(q.cost)
        + "</td><td>" + ebaShDur(q.min, speed) + "</td></tr>";
    });
    h += "<tr class='sh-sum'><td>Gesamt</td><td></td><td>" + ebaShEuro(t.cost) + "</td><td>" + ebaShDur(t.min, speed) + "</td></tr></table></div>";
  });
  h += "</div><h4>Forschungsbonus: Lerne von den Ameisen</h4><p class='sh-note'>Bis zu welcher Stufe lohnt der Forschungsbonus? Das h&auml;ngt davon ab, wie viel schon erforscht ist: "
    + "mehr erforscht = weniger zu sparen. Mit der Voraussetzung <i>Ameisen finden und bestimmen</i> Stufe 7 und dem nicht erforschten Zweig bleiben maximale Forschungskosten von <b>"
    + ebaShEuro(ebaShBonusBase) + "</b>. 5&nbsp;% Ersparnis je Stufe = <b>" + ebaShEuro(ebaShBonusBase * 0.05) + "</b>. <b>Netto</b> = Ersparnis der Stufe minus ihre Kosten. "
    + "Gelb: Verdienst, wenn man die Forschungszeit stattdessen mit Kloputzen (4&nbsp;&euro;/h) bzw. Regale einr&auml;umen (20&nbsp;&euro; je 8&nbsp;h) verbringt (Normalserver-Dauer).</p>"
    + "<table class='liste sh-tab'><tr><th>St.</th><th>Kosten</th><th>Dauer</th><th>Ersparnis gesamt</th><th>Netto je Stufe</th><th>Klo (4&nbsp;&euro;/h)</th><th>Regale (2,50&nbsp;&euro;/h)</th></tr>";
  var last = null;
  $.each(ebaShSec("bonus")[4], function(i, l) {
    var sav = ebaShBonusBase * 0.05, net = sav - l[2], klo = l[3] / 60 * 4, reg = l[3] / 60 * 2.5, loss = net < klo;
    h += "<tr" + (loss ? " class='sh-loss'" : "") + "><td>" + (i + 1) + "</td><td>" + ebaShEuro(l[2]) + "</td><td>" + ebaShDur(l[3], speed) + "</td><td>" + ebaShEuro(sav * (i + 1))
      + "</td><td class='" + (net < 0 ? "sh-neg" : "sh-pos") + "'>" + ebaShEuro(net) + "</td><td class='sh-yel'>" + ebaShEuro(klo) + "</td><td class='sh-yel'>" + ebaShEuro(reg) + "</td></tr>";
  });
  return h + "</table><p class='sh-note'><b>Fazit der Spielhilfe:</b> Die letzte Stufe Forschungsbonus ist ein finanzielles Verlustgesch&auml;ft, wenn man bereits andere Zweige erforscht hat "
    + "und die Zeit alternativ mit Kloputzen und Regalauff&uuml;llen (nachts) verbringt. Rot markierte Zeilen: der Netto-Gewinn liegt unter dem Verdienst durch Klo-Job.</p>";
}

// ---- Reiter: Jobs -----------------------------------------------------------

// Jobs: Familie -> Lohnstufen. Prinzip: Die Joblänge unterscheidet die Jobs, das Gehalt die Stufen je Länge
// (ein Job = eine Länge; Verbesserungen erhöhen nur den Lohn).
// Stufe: [Name, Bild (oder null), Dauer in h (oder "tick" = Länge eines Ticks), Lohn in EUR (gesamt), Stundenlohn, Freischaltung, Hinweis,
//         (ID, nicht angezeigt), Verknüpfung [Text, Familie] (oder fehlt)]
// Dauern gelten für den Normalserver; Speedserver = 1/5. null = unbekannt (wird so angezeigt). Quellen: Nutzerangaben und echte Seite des Arbeitsamts (haben Vorrang) und Blatt Forschungsbaum.
var ebaShJobs = [
  ["Kloputzer", [
    ["Kloputzer", "klo.jpg", "tick", 3, 3, "von Anfang an", "Nach 200 geputzten Klos kann man einen Pümpel kaufen.", 301],
    ["Kloputzer mit Pümpel", "klo2.jpg", "tick", 4, 4, "mit gekauftem Pümpel", "", 301]]],
  ["Pizzeria Omerta sucht Pizzaboten", [
    ["Pizzeria Omerta sucht Pizzaboten", "job_pizza.jpg", 5, 20, 4, "von Anfang an", "Je 12{P} aktive Spieler pro Tick wird ein Pizzajob vergeben. Fährt jemand gerade Pizza aus, ist dieser Slot 4 Stunden lang blockiert.", null],
    ["Pizzeria Omerta sucht Pizzaboten", "job_pizza.jpg", 5, 25, 5, "Forschung Pümpel (wie beim Kloputzer)", "Pizzeria Omerta zahlt mehr als beim Kloputzen. Dein Lohn steigt deswegen ebenfalls an.", null]]],
  ["Regale einräumen", [
    ["Aushilfskraft zum Regale einräumen gesucht", "supermarkt.jpg", 8, 15, 15 / 8, "von Anfang an", "", 302],
    ["Aushilfskraft zum Regale einräumen gesucht", "supermarkt2.jpg", 8, 20, 2.5, "Forschung Gabelstaplerschein (Online-Fahrschule, frei nach 75 eingeräumten Regalen)", "", 302]]],
  ["Museum sucht versierten Myrmekologen", [
    ["Museum sucht versierten Myrmekologen", "job_museum.jpg", 3, 8, 8 / 3, "Forschung Ameisen finden und bestimmen, Stufe 4 („Wo sind die besten Chancen?“)", "", 305]]],
  ["Verhaltensforscher für Studie gesucht", [
    ["Verhaltensforscher für Studie gesucht", "job_verhaltensforscher.jpg", 12, 30, 2.5, "150-mal den Museumsjob, Allgemeines über Ameisen Stufe 11, dann Forschung Verhaltensforscher für Studie (Lehrbücher kaufen, auswendig lernen, Prüfung ablegen)", "", null]]],
  ["Werbeplakate kleben", [
    ["Werbeplakate kleben", "job_plakate.jpg", 10, 25, 2.5, "Je 40 Klicks auf die Werbebanner (Abstimmen für EBA) gibt es einen Job ‚Werbeplakate kleben‘. Plakatjobs lassen sich stapeln (laut Nutzer); wie viele sich ansammeln können, ist unbekannt.", "", 315]]],
  ["Betreuer bei studentischer Biologie-Exkursion", [
    ["Betreuer bei studentischer Biologie Exkursion", "job_exkursion.jpg", 20, 50, 2.5, "Forschung Biologie der Ameisen, Stufe 4", "", 304]]],
  ["Ameisenschutzwarte sucht Freiwillige", [
    ["Ameisenschutzwarte sucht Freiwillige", "job_asw.jpg", 6, 5, 5 / 6, ebaShSec("asw")[2], "", null]]]
];
function ebaShJobsTab() {
  var speed = ebaShSpeed();
  var h = "<p class='sh-note'>Jobs mit Bild je Lohnstufe, Dauer, Lohn und Stundenlohn. Nicht bekannte Werte stehen als &bdquo;unbekannt&ldquo;. "
    + "Quelle: Angaben aus der Spielerschaft, Arbeitsamt im Spiel und Spielhilfe (Forschungsbaum); die Liste ist nicht zwingend vollst&auml;ndig.</p>"
    + "<p class='sh-note'><b>Prinzip:</b> Die Joblänge unterscheidet die Jobs, das Gehalt die Stufen je Länge. Ein Job hat also eine feste Länge; "
    + "Verbesserungen (z.&nbsp;B. P&uuml;mpel, Gabelstaplerschein) erh&ouml;hen nur den Lohn. "
    + "<b>Jobdauern gelten f&uuml;r den Normalserver.</b> Auf dem Speedserver entspricht 1&nbsp;h = 12&nbsp;min (Faktor 1/5); "
    + (speed ? "der Schalter &bdquo;Speedserver-Werte&ldquo; ist an, die Dauern sind umgerechnet, der Lohn bleibt gleich (Stundenlohn je Spielstunde = 12&nbsp;min). "
             : "mit dem Schalter &bdquo;Speedserver-Werte&ldquo; oben werden die Dauern umgerechnet (der Lohn bleibt gleich). ")
    + "</p><div class='sh-jobs'>";
  var u = "<i class='sh-unk'>unbekannt</i>";
  $.each(ebaShJobs, function(i, fam) {
    $.each(fam[1], function(k, j) {
      var dur = j[2] == null ? u : (j[2] === "tick" ? (speed ? "12&nbsp;min" : "1&nbsp;h")
        : (typeof j[2] === "string" ? ebaShE(j[2]) : (speed ? ebaShDur(j[2] * 60, true) : j[2] + "&nbsp;h")));
      h += "<div class='sh-card sh-jcard' data-job='" + ebaShE(fam[0]) + "' data-stage='" + (k + 1) + "'>"
        + (j[1] ? ebaShImg(["/img/tasks/" + j[1]], "sh-jimg", j[0]) : "<span class='sh-ph sh-jimg'>?</span>")
        + "<div><b>" + ebaShE(j[0]) + "</b>" + (fam[1].length > 1 ? " <small>(Lohnstufe " + (k + 1) + " von " + fam[1].length + ")</small>" : "")
        + (j[8] ? "<div class='sh-small'><i>" + ebaShE(j[8][0]) + "</i> <a href='#' class='sh-jlink' data-target='" + ebaShE(j[8][1]) + "'>"
                  + ebaShE(j[8][1]) + "</a></div>" : "")
        + "<table class='sh-kv'><tr><td>Dauer</td><td>" + dur + "</td></tr>"
        + "<tr><td>Lohn</td><td>" + (j[3] != null ? ebaShEuro(j[3]) : u) + "</td></tr>"
        + "<tr><td>Stundenlohn</td><td>" + (j[4] != null ? "<b>" + ebaShEuro(j[4]) + "</b> je " + (speed ? "Spielstunde" : "Stunde") : u) + "</td></tr></table>"
        + "<div class='sh-small'><b>" + (k ? "Verbesserung (nur Lohn)" : "Freischaltung") + ":</b> " + ebaShE(j[5]) + (j[6] ? "<br>" + ebaShE(j[6]).replace("{P}", ebaShTip("*", "bei der genauen Anzahl unsicher, könnten auch 10 sein")) : "") + "</div></div></div>";
    });
  });
  // Früherer Job der Weihnachtsaktion (nicht mehr im Spiel); Werte unbekannt
  h += "<div class='sh-card sh-jcard sh-relikt' data-job='Weihnachtsmann'>" + ebaShImg(["/img/tasks/job_weihnachtsmann.jpg"], "sh-jimg", "Weihnachtsmann")
    + "<div><b>Weihnachtsmann</b> <span class='sh-tag'>nicht mehr im Spiel</span>"
    + "<table class='sh-kv'><tr><td>Dauer</td><td>" + u + "</td></tr><tr><td>Lohn</td><td>" + u + "</td></tr><tr><td>Stundenlohn</td><td>" + u + "</td></tr></table>"
    + "<div class='sh-small'><b>Freischaltung:</b> Man brauchte ein frisches Weihnachtsmann-Kost&uuml;m aus dem Adventskalender, damit der Job angezeigt wurde.<br>Gab es nur w&auml;hrend der fr&uuml;heren Weihnachtsaktion.</div></div></div>";
  h += "</div><h4>Jobverbesserungen (Forschung)</h4>";
  $.each(["jk", "jv", "jf"], function(i, id) {
    var s = ebaShSec(id);
    h += "<div class='sh-small'><b>" + ebaShE(s[1].replace("Jobverbesserung: ", "")) + "</b> &ndash; Voraussetzung: " + ebaShE(s[2]) + "</div>" + ebaShLevelTable(s, ebaShSpeed());
  });
  return h;
}

// ---- Reiter: ASW (Ameisenschutzwarte) ---------------------------------------

// Aktionen unter Draußen > Ameisenschutzwarte > Aktionen (echte Seite, Bilder vom Spielserver).
// [Name, Bild, benötigte ASW-Punkte, Sonstiges Benötigtes, Dauer in Minuten (Normalserver), Kosten in EUR, taketask-ID, Beschreibung]
var ebaShAswActions = [
  ["riesige Anlage herstellen", "/img/tasks/action_MakeRiesenAnlage.jpg", 150, "1 Regal", 350, 20, 708,
   "Die Experten bei der Ameisenschutzwarte helfen dir, ein Regal so umzubauen, dass man es als riesiges Formicarium nutzen kann."],
  ["Riesen YTong Nest herstellen", "/img/items/item_riesenYTongNest.jpg", 100, "", 480, 60, 709,
   "Im Baumarkt gibt es YTong zu kaufen; mit deinem Werkzeug bastelst du leicht G\u00E4nge und Kammern f\u00FCr deine Ameisen."],
  ["K\u00E4ferlarven abholen", "/img/items/food_kaeferlarve.jpg", 5, "", 5, 0, 710,
   "Wegen einer Maik\u00E4ferplage wurden K\u00E4ferlarven gesammelt; die Ameisenschutzwarte gibt dir einen Haufen davon ab."]
];
function ebaShAswTab() {
  var speed = ebaShSpeed();
  var h = "<p class='sh-note'><b>Ameisenschutzwarte (ASW)</b> findest du unter <i>Drau&szlig;en &rarr; Ameisenschutzwarte</i> mit den Unterseiten "
    + "<i>Statistik</i>, <i>Kolonie auswildern</i>, <i>ehemalige Kolonien</i> und <i>Aktionen</i>. Die Mitgliedschaft schaltet die Forschung <i>Ameisenschutzwarte (ASW)</i> frei (siehe Forschungsbaum). "
    + "<b>ASW-Punkte</b> erh&auml;ltst du, indem du Kolonien auswilderst (<i>Kolonie auswildern</i>); f&uuml;r nicht einheimische Arten f&auml;llt dabei eine Geb&uuml;hr an. "
    + "Wie viele Punkte welche Art bringt, steht in den Ameisen-Karten und im Vergleich (Spalte ASW-Punkte). "
    + "<b>Formel:</b> ASW-Punkte = &lfloor;&radic;(&radic;P / 7 + P / 5000) &times; 10 &minus; 6&rfloor; (abgerundet, mindestens 1), dabei ist P die Punktzahl der Kolonie.</p>"
    + "<p class='sh-note'><b>Dauer:</b> Die Angaben im Spiel gelten f&uuml;r den Normalserver. "
    + (speed ? "Der Schalter &bdquo;Speedserver-Werte&ldquo; ist an: die Dauern sind mit Faktor 1/5 umgerechnet (wie bei den Jobs), die Kosten bleiben gleich. "
             : "Mit dem Schalter &bdquo;Speedserver-Werte&ldquo; oben werden die Dauern mit Faktor 1/5 umgerechnet (wie bei den Jobs), die Kosten bleiben gleich. ")
    + "<b>Die ASW-Punkte werden beim Herstellen verbraucht</b>; der Spieltext sagt &bdquo;Ben&ouml;tigt &hellip;&ldquo;.</p>"
    + "<h4>Aktionen (Drau&szlig;en &rarr; Ameisenschutzwarte &rarr; Aktionen)</h4><div class='sh-jobs'>";
  $.each(ebaShAswActions, function(i, a) {
    h += "<div class='sh-card sh-jcard sh-aswcard' data-asw='" + a[6] + "'>" + ebaShImg([a[1]], "sh-jimg", a[0])
      + "<div><b>" + ebaShE(a[0]) + "</b> <small class='sh-jid' title='taketask-ID im Formular der Seite'>taketask " + a[6] + "</small>"
      + "<div class='sh-small'>" + ebaShE(a[7]) + "</div>"
      + "<table class='sh-kv'><tr><td>Verbraucht</td><td><b>" + a[2] + "&nbsp;ASW-Punkte</b>" + (a[3] ? " (+ " + ebaShE(a[3]) + ")" : "") + "</td></tr>"
      + "<tr><td>Dauer</td><td>" + ebaShDur(a[4], speed) + (speed ? " <small>(Normalserver " + ebaShDur(a[4], false) + ")</small>" : "") + "</td></tr>"
      + "<tr><td>Kosten</td><td>" + ebaShEuro(a[5]) + "</td></tr></table></div></div>";
  });
  return h + "</div>";
}

// ---- Reiter: Futter ---------------------------------------------------------

// Freischaltung: Forschungsstufe laut Baum, sonst Sonderfälle laut Excel/Lexikon
var ebaShFoodOther = {
  "Mehlwürmer": "von Beginn an (Shop)", "Zuckerwasser": "von Beginn an (Shop)", "Grassamen": "von Beginn an (Shop)",
  "gemixtes Zuckerwasser": "Zuckerwasser selbst herstellen, Stufe 1 (Mixer)",
  "Brombeerblätter": "Blättersammeln"
};
function ebaShFoodUnlock(name) {
  var res = null;
  $.each(ebaShSec("futt")[4], function(i, l) { if (("; " + l[5] + ";").indexOf("Futter: " + name) >= 0) { res = "Futtertiere, Stufe " + (i + 1); return false; } });
  return res || ebaShFoodOther[name] || null;
}
// Spalten: Schlüssel, Titel, Tooltip, erster Klick aufsteigend?
var ebaShFCols = [
  ["name", "Futter", "", true], ["art", "Art", "", true], ["zers", "Zersetzung", "Zersetzungsrate je Tick; kleiner = h\u00E4lt l\u00E4nger", true],
  ["verm", "Vermehrung", "", false], ["menge", "Packung", "Packungsgr\u00F6\u00DFe im Shop in Gramm", false], ["preis", "Preis", "Shop-Preis je Packung", true],
  ["pg", "Preis pro g", "Shop-Preis / Gramm (in Klammern je kg)", true], ["frei", "Freischaltung", "", true]
];
var ebaShFArt = [["", "alle Arten"], ["Zuckerhaltig", "Zucker"], ["Protein", "Protein"], ["Körner", "K\u00F6rner"], ["Blätter", "Bl\u00E4tter"]];
function ebaShFoodRows() {
  var out = [];
  $.each(ebaShFood, function(i, f) {
    var fr = ebaShFoodUnlock(f[0]), m = /Stufe (\d+)/.exec(fr || "");
    out.push({ i: i, f: f, name: f[0], art: f[3], zers: f[4], verm: f[5], menge: f[2], preis: f[1], shop: f[1] != null,
               pg: f[1] != null && f[2] ? f[1] / f[2] : null, unlock: fr, zucht: !!f[6],
               frei: /Beginn/.test(fr || "") ? 0 : (m && /^Futtertiere/.test(fr) ? +m[1] : null) });
  });
  return out;
}
function ebaShFoodTab() {
  var st = ebaShState, maxZ = 0, cols = { Protein: "#d96a8a", Zuckerhaltig: "#E8963C", "Körner": "#d9c34a", "Blätter": "#3CAC56" };
  $.each(ebaShFood, function(i, f) { maxZ = Math.max(maxZ, f[4]); });
  var all = ebaShFoodRows(), rows = $.grep(all, function(r) {
    return (!st.fart || r.art === st.fart) && (st.fshop === "all" || (st.fshop === "shop") === r.shop) && (!st.fzucht || r.zucht);
  });
  var k = st.fsort, dir = st.fdir === "asc" ? 1 : -1;
  rows.sort(function(x, y) {
    if (k === "def") { return x.i - y.i; }
    var vx = x[k], vy = y[k];
    if (vx == null || vy == null) { return vx == null && vy == null ? x.i - y.i : (vx == null ? 1 : -1); }
    if (typeof vx === "string") { return dir * vx.localeCompare(vy, "de") || x.i - y.i; }
    return dir * (vx - vy) || x.i - y.i;
  });
  var h = "<div class='sh-tool'>Futterart: ";
  $.each(ebaShFArt, function(i, c) {
    h += "<button type='button' class='sh-chip" + (st.fart === c[0] ? " on" : "") + "' data-f='fart' data-v='" + c[0] + "'>" + c[1] + "</button>";
  });
  h += " &nbsp;";
  $.each([["all", "alle"], ["shop", "im Shop"], ["noshop", "nicht im Shop"]], function(i, c) {
    h += "<button type='button' class='sh-chip" + (st.fshop === c[0] ? " on" : "") + "' data-f='fshop' data-v='" + c[0] + "'>" + c[1] + "</button>";
  });
  h += " <button type='button' class='sh-chip" + (st.fzucht ? " on" : "") + "' data-f='fzucht' title='Futtertiere, die man mit der Forschung Futtertierzucht selbst z&uuml;chten kann'>z&uuml;chtbar</button>";
  h += "</div><p class='sh-note'>Die Futterliste stammt aus dem Lexikon. Die Zersetzungsrate je Tick bestimmt, wie schnell Futter verdirbt; Freischaltung aus dem Forschungsbaum. "
    + "Spalte anklicken = sortieren, nochmal klicken = umkehren.</p>"
    + "<table class='liste sh-tab sh-food'><tr>";
  $.each(ebaShFCols, function(i, c) {
    h += "<th class='sh-th' data-fs='" + c[0] + "'" + (c[2] ? " title='" + c[2] + "'" : "") + ">" + c[1] + (k === c[0] ? (dir > 0 ? " &#9650;" : " &#9660;") : "") + "</th>";
  });
  h += "</tr>";
  $.each(rows, function(i, r) {
    var f = r.f;
    h += "<tr><td>" + ebaShE(f[0]) + (r.shop ? " <span class='sh-tag shop'>Shop</span>" : "") + (f[6] ? " <span class='sh-tag'>z&uuml;chtbar</span>" : "") + "</td>"
      + "<td><span class='sh-dot' style='background:" + (cols[f[3]] || "#888") + "'></span>" + ebaShE(f[3] === "Zuckerhaltig" ? "Zucker" : f[3]) + "</td>"
      + "<td><div class='sh-bar sh-fbar'><span style='width:" + Math.round(100 * f[4] / maxZ) + "%;background:" + (cols[f[3]] || "#888") + "'></span></div>" + ebaShN(f[4], 2) + "&nbsp;%</td>"
      + "<td>" + (f[5] != null ? ebaShN(f[5], 2) : "&ndash;") + "</td>"
      + "<td>" + (r.shop ? f[2] + "&nbsp;g" : "&ndash;") + "</td><td>" + (r.shop ? ebaShEuro(f[1]) : "&ndash;") + "</td>"
      + "<td>" + (r.pg != null ? r.pg.toFixed(4).replace(".", ",") + "&nbsp;&euro; <small>(" + (r.pg * 1000).toFixed(2).replace(".", ",") + "&nbsp;&euro;/kg)</small>" : "&ndash;") + "</td>"
      + "<td class='sh-small'>" + (r.unlock ? ebaShE(r.unlock) : "&ndash;") + "</td></tr>";
  });
  h += "</table><p class='sh-note'>" + rows.length + " von " + all.length + " Futtersorten.</p>";
  h += "<h4>Relikte</h4><div class='sh-jobs'><div class='sh-card sh-jcard sh-relikt'>" + ebaShImg(["/img/items/food_osterei.jpg"], "sh-jimg", "Osterei")
    + ebaShImg(["/img/awards/osterei.png"], "sh-jimg", "Osterei-Abzeichen")
    + "<div><b>Osterei</b> <span class='sh-tag'>Relikt</span> <span class='sh-small'>(Futterart Protein)</span><div class='sh-small'>"
    + "Waren w&auml;hrend der Oster-Events 2009, 2010, 2011, 2012 und 2013 sammelbar und sind nicht mehr im Spiel erh&auml;ltlich (au&szlig;er &uuml;ber Verkauf). "
    + "Zersetzungsrate: die geringste aller Protein-Futter, genauer Wert unbekannt.</div></div></div></div>";
  h += "<h4>Fr&uuml;here Events</h4><ul class='sh-list'><li>Oster-Events 2009&ndash;2013 (Ostereiersuche, Osterei als Futter)</li>"
    + "<li>Weihnachtsaktion mit Job als Weihnachtsmann (Jahr/Details unbekannt; siehe Reiter Jobs)</li></ul><p class='sh-small'>Ob die Events wiederkommen, ist offen.</p>";
  h += "<h4>Futtersuche (Drau&szlig;en &rarr; Futter suchen)</h4><div class='sh-jobs sh-ffind'>";
  $.each([["Futtertiere sammeln", "findfood.jpg", "Dauer 15, 30, 45 oder 60 Minuten. L\u00E4ngere Suchen geben weniger Ertrag pro Minute. Kosten 0 \u20AC. Liefert Futtertiere.", "Forschung Futtertiere, Stufe 2 (Futtertiersuche)"],
          ["K\u00F6rner und Samen sammeln", "findfood_loewensamen.jpg", "Dauer 15, 30, 45 oder 60 Minuten. L\u00E4ngere Suchen geben weniger Ertrag pro Minute. Kosten 0 \u20AC. Liefert K\u00F6rner und Samen.", "Forschung Futtertiere, Stufe 6 (Samensuche)", "nach 5000 gefundenen Samen und mit Futtertiere Stufe 10, Forschung Samensammeln, erh\u00F6ht den Ertrag."],
          ["Bl\u00E4tter sammeln", "findfood_brombeere.jpg", "Feste Dauer 15 Minuten, Kosten 0 \u20AC. Liefert Bl\u00E4tter f\u00FCr Blattschneiderameisen.", "Forschung Exotische Arten, Stufe 3 (Bl\u00E4ttersammeln, mit Futtertiere Stufe 10)", "nach 2000 gefundenen Bl\u00E4ttern, Exotische Arten Stufe 3 und Futtertiere Stufe 10, Forschung Bl\u00E4ttersammeln (Werkzeug kaufen, dann drei Ertragsstufen), erh\u00F6ht den Ertrag."]], function(i, f) {
    h += "<div class='sh-card sh-jcard'>" + ebaShImg(["/img/tasks/" + f[1]], "sh-jimg", f[0]) + "<div><b>" + ebaShE(f[0]) + "</b><div class='sh-small'>" + ebaShE(f[2])
      + "<br><b>Freischaltung:</b> " + ebaShE(f[3]) + (f[4] ? "<br><i>Verbesserung</i>: " + ebaShE(f[4]) : "") + "</div></div></div>";
  });
  return h + "</div>";
}

// ---- Reiter: Info -----------------------------------------------------------

function ebaShImgInfoHtml() {
  var h = "<table class='liste sh-tab sh-imgtab'><tr><th>Forschung</th><th>Ergebnis</th><th>geprobte Dateien</th></tr>", n = 0, found = 0, report = [], running = false, seenGrp = {}, cache = ebaShImgCacheLoad();
  // Knoten mit Dateinamen sowie eigene Knoten ohne Kandidaten (= nicht gefunden); abgeleitete Knoten (jobs) entfallen
  var rows = $.grep(ebaShNodes.concat(ebaShImgExtra), function(nd) { return nd[2].length > 0 || nd[4].length === 0 || nd[4][0] === nd[0]; });
  $.each(rows, function(i, nd) {
    var r = ebaShImgRes[nd[0]], known = ebaShImgKnown[nd[0]];
    if (nd[3] === "x" && !seenGrp.x) {
      seenGrp.x = true;
      h += "<tr><th colspan='3'>Weitere Bilder (zweites Bild Handwerkliches Geschick, Job Ameisenschutzwarte)</th></tr>";
    }
    if (nd[3] !== "x" && nd[3] !== "y") { n++; if (r) { found++; } }
    if (ebaShImgRun[nd[0]]) { running = true; }
    var c = cache[nd[0]];
    if (c && c.s === nd[2].join("|")) { report.push(nd[0] + "=" + (c.f === "none" ? "\u2013" : c.f)); } // geprüft (manuell)
    h += "<tr><td>" + ebaShE(nd[1].replace(/\n/g, " ")) + "</td><td class='" + (r ? "ok" : (r === "" ? "no" : "")) + "'>"
      + (r === undefined ? (ebaShImgRun[nd[0]] ? "wird gesucht &hellip;" : "nicht gepr&uuml;ft")
        : (r ? (known && !ebaShImgDone ? "bekannt: " : "gefunden: ") + ebaShE(r) : "nicht gefunden"))
      + "</td><td class='sh-small'>" + (known ? "&ndash;" : (nd[2].length ? ebaShE(nd[2].join(", ")) : "siehe BILDERSUCHE_GEPRUEFT.md")) + "</td></tr>";
  });
  var out = "<div class='sh-small'>" + found + " von " + n + " Forschungsbildern bekannt. Es gibt keine automatische Suche: Bilder mit festem Dateinamen werden normal geladen, "
    + "bei den &uuml;brigen steht ein Buchstabe. Der Knopf pr&uuml;ft einmal die Dateinamen der noch unbekannten Bilder im Browser (die bekannten werden nicht angefragt); gefundene Bilder merkt sich der Browser danach f&uuml;r dich. "
    + "Die Jobverbesserungen werden einzeln gesucht; der Baumknoten zeigt das erste gefundene der drei.</div>"
    + (ebaShImgProbeCount() > 0
      ? "<p><button type='button' class='sh-chip sh-imgre'" + (running ? " disabled" : "") + ">Bildnamen jetzt einmal pr&uuml;fen</button> "
        + "<span class='sh-small'>Macht ca. " + ebaShImgProbeCount() + " Anfragen an den Spielserver.</span></p>"
      : "<p class='sh-small'>Keine offenen Kandidaten: alle bisher geratenen Dateinamen sind gepr&uuml;ft (siehe BILDERSUCHE_GEPRUEFT.md).</p>")
    + h + "</table>";
  if (report.length && !running) {
    out += "<p class='sh-small'>Ergebnis zum Kopieren (bitte dem Entwickler schicken; &ndash; = nicht gefunden):<br>"
      + "<textarea class='sh-imgreport' readonly rows='" + Math.min(report.length + 1, 12) + "' style='width:100%;font-family:monospace'>"
      + ebaShE(report.join("\n")) + "</textarea></p>";
  }
  return out;
}
function ebaShImgInfoUpdate() {
  var b = $("#shopitem.ebash .sh-imgbody");
  if (b.length) { b.html(ebaShImgInfoHtml()); }
}
// Reiter Abzeichen: kompakt nach Gruppen, Bilder in Originalgröße 16x16 (alle unter /img/awards/)
function ebaShBadgesHtml() {
  var img = function(imgs, name) {
    var im = "";
    $.each(imgs, function(k, f) { im += ebaShImg(["/img/awards/" + f], "sh-abzimg", name); });
    return im;
  };
  var it = function(imgs, name, txt) {
    return "<li>" + img(imgs, name) + " <b>" + name + "</b>" + (txt ? " <span class='sh-small'>" + txt + "</span>" : "") + "</li>";
  };
  // Profil-Symbole liegen direkt unter /img/
  var sym = function(f, name, txt) {
    return "<li>" + ebaShImg(["/img/" + f], "sh-abzimg", name) + " <b>" + name + "</b>" + (txt ? " <span class='sh-small'>" + txt + "</span>" : "") + "</li>";
  };
  // Top 3 der Statistik: Gold, Silber, Bronze
  var top = function(name, g, s, b) { return it([g, s, b], name, ""); };
  var money = ["money_gold.png", "money_silver.png", "money_bronze.png"];
  return "<p class='sh-note'>Abzeichen im Profil. Die Bilder kommen vom Spielserver.</p>"
    + "<div class='sh-card'><h4>Kolonien</h4><ul class='sh-list sh-abzlist'>"
    + it(["award_star_gold_1.png"], "ausgewachsene &lt;Art&gt;-Kolonie", "Je Art einmal, dauerhaft; z&auml;hlt in der Sammlung als erledigt.")
    + it(["award_star_gold_3.png", "award_star_silver_3.png", "award_star_bronze_3.png"], "Gr&ouml;&szlig;enrekord", "Gr&ouml;&szlig;te aktuelle Kolonie einer Art (Platz 1&ndash;3).")
    + "</ul><p class='sh-small'>Der Gr&ouml;&szlig;enrekord richtet sich nach der aktuellen Gr&ouml;&szlig;e und wandert zu anderen Spielern, wenn du die Kolonie einlagerst oder sie &uuml;berholt wird (Wanderpokal).</p></div>"
    + "<div class='sh-card'><h4>Top 3 der Statistik</h4><p class='sh-small'>Gold, Silber und Bronze f&uuml;r Platz 1&ndash;3 unter Statistik &rarr; Top 3. Auch diese Abzeichen wandern.</p><ul class='sh-list sh-abzlist'>"
    + top("Pizzaboten", "Pizza_gold_icon.png", "Pizza_silber_icon.png", "Pizza_bronze_icon.png")
    + top("Kloputzer", "toliette_gold_icon.png", "toliette_silber_icon.png", "toliette_bronze_icon.png")
    + top("Regaleinr&auml;umer", "1_palette_gold_icon.png", "2_palette_silber_icon.png", "3_palette_bronze_icon.png")
    + top("Ameisensortierer (Museumsjob)", "1_mikroskop_gold_icon.png", "2_mikroskop_silber_icon.png", "3_mikroskop_bronze_icon.png")
    + top("Exkursionsleiter", "flasche_gold.png", "flasche_silver.png", "flasche_bronze.png")
    + it(money, "flei&szlig;igste Arbeiter", "")
    + it(money, "Verk&auml;ufer in den Kleinanzeigen", "")
    + it(money, "Lieferanten vom Ameisenshop", "")
    + top("Ameisensammler", "ameisen_gold_icon.png", "ameisen_silber_icon.png", "ameisen_bronze_icon.png")
    + top("Futtertiersammler", "bug_gold.png", "bug_silver.png", "bug_bronze.png")
    + top("Bl&auml;ttersammler", "blatt_gold.png", "blatt_silver.png", "blatt_bronze.png")
    + top("Samensammler", "samen_gold.png", "samen_silver.png", "samen_bronze.png")
    + "</ul></div>"
    + "<div class='sh-card'><h4>ASW</h4><ul class='sh-list sh-abzlist'>"
    + it(["award_asw_gold.png", "award_asw_silver.png", "award_asw_bronze.png"], "Platz 1&ndash;3 in der ASW-Statistik", "")
    + it(["award_aswmonhtly_gold.png", "award_aswmonhtly_silver.png", "award_aswmonhtly_bronze.png"], "Platz 1&ndash;3 in der ASW-Statistik des letzten Monats", "")
    + "</ul></div>"
    + "<div class='sh-card'><h4>Sonstige</h4><ul class='sh-list sh-abzlist'>"
    + it(["house_schuppen.png", "house_silver.png", "house_bronze.png", "house_gold.png", "house_schloss.png"], "bei den Eltern ausgezogen", "Das Bild h&auml;ngt von der Wohnung ab.")
    + it(["forklift.png"], "Gabelstaplerschein bestanden", "")
    + it(["marsameise.png"], "Marsameise gefunden", "&bdquo;als N. gefunden am &lt;Datum&gt;&ldquo;.")
    + it(["osterei.png"], "Ostereiersuche", "Platzierung bei den Events 2009&ndash;2013.")
    + it(["speed1.png", "speed2.png", "speed3.png", "speed4.png"], "Speedserver-Medaillen", "Teilnahme an Speedserver-Events, Stufen 1&ndash;4.")
    + it(["Sponsor_gold.png", "Sponsor_silver.png", "Sponsor_bronze.png"], "Sponsor", "Fr&uuml;here finanzielle Unterst&uuml;tzung des Spiels.")
    + "</ul></div>"
    + "<div class='sh-card'><h4>Profil-Symbole</h4><p class='sh-small'>Keine Abzeichen, sondern Symbole im Profil hinter dem Spielernamen.</p><ul class='sh-list sh-abzlist'>"
    + sym("icon_gesperrt.png", "gesperrter Spieler", "")
    + sym("icon_urlaub.png", "Urlaubsmodus", "Die Kolonien entwickeln sich in dieser Zeit nicht weiter.")
    + "</ul></div>";
}
function ebaShBadgeTab() { return ebaShBadgesHtml(); }
// Bildersuche ist ein Entwickler-Werkzeug: sichtbar nur nach localStorage.setItem("eba_bildersuche", "1") in der Browser-Konsole.
function ebaShBildersuche() {
  try { return window.localStorage.getItem("eba_bildersuche") === "1"; } catch (e) { return false; }
}
function ebaShInfoTab() {
  return (ebaShBildersuche() ? "<div class='sh-card'><details class='sh-det-img'" + (ebaShState.open.imgs ? " open" : "") + "><summary><b>Bildersuche</b> <small>(Forschungsbilder)</small></summary>"
    + "<div class='sh-imgbody'>" + ebaShImgInfoHtml() + "</div></details></div>" : "")
    + "<div class='sh-card'><h4>Hinweise zum Wachstum</h4><ul class='sh-list'>"
    + "<li><span class='sh-tag warn'>&gt; 75 %</span> Belegung von Nest oder Formicarium bremst das Wachstum (laut Spiel); die Empfehlung h&auml;lt bei 98&nbsp;% der H&ouml;chstzahl nur 100&nbsp;% ein, der Tooltip nennt die Grenze f&uuml;r 75&nbsp;%.</li>"
    + "<li>Hauptwachstumsphase: etwa <b>24&ndash;94&nbsp;%</b> der Koloniegr&ouml;&szlig;e.</li>"
    + "<li>Brut verbraucht nur Platz im <b>Nest</b>, nicht im Formicarium.</li>"
    + "<li>Polygyne Arten: Arbeiterinnen = Basis + (K&ouml;niginnen &minus; 1) &times; Zuwachs (Normal- und Speedserver unterschiedlich); den Rechner gibt es in den Details der polygynen Arten.</li></ul>"
    + "<h4>Legende</h4><p><span class='sh-tag shop'>im Shop</span> die Art ist im Shop kaufbar (blau in der Tabelle) &nbsp; <span class='sh-tag hid'>versteckt</span> versteckte Art (gelb)</p></div>"
    + "<div class='sh-card'><h4>Quelle und Dank</h4><p>Die Inhalte stammen haupts&auml;chlich aus der Community-Spielhilfe (Excel). Sie wurde um Daten aus dem Lexikon erweitert.<br>"
    + "<b>Nicht vom Spielbetreiber:</b> Die Angaben können veraltet oder fehlerhaft sein. Karten, Baum und Summen berechnet openEBA selbst aus diesen Daten.</p>"
    + "<p><b>Speziellen Dank an:</b></p><ul class='sh-list'><li>Pepper (f&uuml;r das openEBA-Skript)</li>"
    + "<li>Benni93 / l3oodix (f&uuml;r den polygynen Zuwachs auf dem Speedserver)</li><li>Arthuriel (f&uuml;r den Forschungsbaum)</li>"
    + "<li>Mr_kokonut (Wachstum und &Uuml;bersicht der Ameisen)</li><li>brambob (f&uuml;r den Ankaufspreis der <i>Acromyrmex spec.</i>)</li>"
    + "<li><a href='https://www.eatenbyants.de/profil.php?id=101011'>Telas</a> (Mod und Korrektur der Formeln in der Spielhilfe)</li>"
    + "<li>seupai8969 (Discord) &ndash; hat Peppers Skript nach dem Serverumzug (ca. 2019) wieder lauff&auml;hig gemacht.</li></ul>"
    + "<p><b>N&uuml;tzliche Links:</b></p><ul class='sh-list'>"
    + "<li><a href='https://discord.gg/Vy2kRC3' target='_blank' rel='noopener noreferrer'>Discord</a></li>"
    + "<li><a href='https://www.github.com/ifuzzle/openEBA' target='_blank' rel='noopener noreferrer'>openEBA auf GitHub</a> von <a href='https://www.eatenbyants.de/profil.php?id=2577'>iFuzzle</a>"
    + "<ul class='sh-list'><li>Geforkt von <a href='https://pastebin.com/raw/MZkjZPUW#.user.js' target='_blank' rel='noopener noreferrer'>openEBA-Userscript</a> von Pepper (leider nicht mehr aktiv)</li></ul></li></ul></div>";
}

// ---- Reiter: Sammlung (Arten abhaken) ---------------------------------------

var ebaShCollHidTip = "versteckte Art. Diese Art wird im Lexikon erst angezeigt, nachdem man sie gefunden hat.";
var ebaShCollLegend = "open --(Ameise im Lager)--> ready --(Kolonie aufgestellt)--> active --(Kolonie ausgewachsen)--> done";
var ebaShCollTips = { open: "noch nichts", ready: "Ameise im Lager", active: "Kolonie aufgestellt", done: "Kolonie ausgewachsen" };
var ebaShCollGroupNames = { 1: "Einheimische Arten", 2: "Südeuropäische Arten", 3: "Exotische Arten" };

// Artname (auch in anderer Schreibweise) -> Name wie in antcat, sonst null
function ebaCollCanon(kind) {
  if (typeof kind !== "string") { return null; }
  var n = ebaAntmaxNorm(kind);
  for (var name in antcat) { if (Object.prototype.hasOwnProperty.call(antcat, name) && ebaAntmaxNorm(name) === n) { return name; } }
  return null;
}
// Arten im Lager laut zuletzt erfasster Lager-Ameisentabelle: Zwischenspeicher der
// Seitenleiste (eba_inventory_) oder Lager-Historie (stock_ants), je nachdem, was jünger ist.
function ebaCollStockNames() {
  var names = {}, tCache = -1, cache = null, row = null;
  try { cache = ebaStockCacheRead(); } catch (e) { cache = null; }
  if (cache) { tCache = cache.t * 60000; }
  try { var ser = ebaStockSeries("ants"); row = ser.length ? ser[ser.length - 1] : null; } catch (e2) { row = null; }
  if (row && row.t > tCache) {
    $.each(row.values, function(n, v) { if (v > 0) { names[n] = true; } });
  } else if (cache && cache.stock && cache.stock.ants) {
    $.each(cache.stock.ants, function(n, e) { if (e && (e.q || 0) + (e.w || 0) > 0) { names[n] = true; } });
  }
  return names;
}
// ---- Profil (Abzeichen, Formicarien) -------------------------------------------
// Zwischenspeicher je Server: JSON {t: Serverzeit ms, id: Spieler-ID, done: [Arten], active: [Arten]}
function ebaCollProfileKey() { return "eba_profile_" + srvKey(); }
function ebaCollProfileRead() {
  try {
    var o = JSON.parse(GM_getValue(ebaCollProfileKey(), ""));
    if (o && typeof o === "object" && $.isArray(o.done) && $.isArray(o.active) && typeof o.t === "number") { return o; }
  } catch (e) { /* kein Zwischenspeicher */ }
  return null;
}
// Eigene Spieler-ID: aus dem Seitenkopf, sonst aus dem Zwischenspeicher; sonst null
function ebaCollOwnId() {
  var h = $("#status a[href^='profil.php?id=']").first().attr("href"), m = h && /[?&]id=(\d+)/.exec(h);
  if (m) { return m[1]; }
  var c = ebaCollProfileRead();
  return c && /^\d+$/.test("" + c.id) ? "" + c.id : null;
}
// Profilseite lesen: {done: [Art], active: [Art]} (Namen wie in antcat) oder null, wenn es kein Profil ist.
// done = Abzeichen "ausgewachsene <Art> Kolonie"; active = Arten im Abschnitt "Formicarien von <Name>".
function ebaCollParseProfile(html) {
  var doc;
  try { doc = new DOMParser().parseFromString(html, "text/html"); } catch (e) { return null; }
  if ($(doc.body).text().indexOf("registriert seit") < 0) { return null; }
  var clean = function(t) { return $.trim(("" + t).replace(/[\s ]+/g, " ")); };
  var done = {}, active = {};
  $(doc).find("td").each(function() {
    if ($(this).children().length) { return; }
    var m = /^ausgewachsene (.+) Kolonie$/.exec(clean($(this).text())), n = m && ebaCollCanon(m[1]);
    if (n) { done[n] = true; }
  });
  var inForm = false;
  $(doc).find("h3, #shopitem").each(function() {
    if (this.nodeName.toUpperCase() === "H3") { inForm = /^Formicarien von\b/.test(clean($(this).text())); return; }
    if (!inForm) { return; }
    var n = ebaCollCanon(clean($(this).find("b").first().text()));
    if (n) { active[n] = true; }
  });
  return { done: $.map(done, function(v, k) { return k; }), active: $.map(active, function(v, k) { return k; }) };
}
// Seite im Hintergrund holen (wie die anderen Hintergrundabrufe); cb(html|null)
function ebaCollGetPage(path, cb) {
  var fin = false, end = function(h) { if (!fin) { fin = true; cb(h); } };
  try {
    ebaBgXhr({
      method: "GET", url: location.origin + "/" + path,
      overrideMimeType: "text/html; charset=windows-1252", timeout: 20000,
      onload: function(r) { end(r.status && r.status !== 200 ? null : r.responseText); },
      onerror: function() { end(null); }, ontimeout: function() { end(null); }
    });
  } catch (e) { end(null); }
}
// Lager frisch genug (höchstens zwei Ticks alt)?
function ebaCollStockFresh() {
  var c = null;
  try { c = ebaStockCacheRead(); } catch (e) { c = null; }
  return !!c && getServerNow() - c.t * 60000 <= 2 * getTickMinutes() * 60000;
}
// Alle Stati einlesen: Profil und (wenn nicht frisch) Lager abrufen, daraus Vorschau ableiten.
// cb({err} | {pend: {Art: Status}, why: {Art: Grund}, notes: [Text]}). Setzt nichts.
function ebaCollReadAll(cb0) {
  var id = ebaCollOwnId(), notes = [];
  if (!id) { cb0({ err: "Eigene Spieler-ID nicht gefunden (Link zum Profil im Seitenkopf)." }); return; }
  ebaTaskPlan("coll", "Sammlung"); ebaTaskStart("coll");
  var cb = function(res) { ebaTaskEnd("coll", !(res && res.err)); cb0(res); };
  ebaCollGetPage("profil.php?id=" + id, function(html) {
    var prof = html ? ebaCollParseProfile(html) : null;
    if (!prof) { cb({ err: "Das eigene Profil konnte nicht gelesen werden (nicht angemeldet oder keine Verbindung)." }); return; }
    GM_setValue(ebaCollProfileKey(), JSON.stringify({ t: getServerNow(), id: id, done: prof.done, active: prof.active }));
    var finish = function(stockNames) {
      var sug = ebaCollDerive(prof, stockNames), cur = ebaCollGet(), pend = {}, why = {};
      $.each(sug, function(n, v) {
        if (ebaCollRank[v.st] > ebaCollRank[cur[n] || "open"]) { pend[n] = v.st; why[n] = v.why; }
      });
      cb({ pend: pend, why: why, notes: notes });
    };
    if (ebaCollStockFresh()) { finish(ebaCollStockNames()); return; }
    ebaCollGetPage("ameisenzimmer.php?cat=2", function(h2) {
      var st = h2 ? ebaParseStock(h2) : null;
      if (!st) { notes.push("Lager nicht abrufbar, letzter bekannter Stand verwendet."); finish(ebaCollStockNames()); return; }
      var names = {};
      $.each(st.ants, function(n, e) { if ((e.q || 0) + (e.w || 0) > 0) { names[n] = true; } });
      finish(names);
    });
  });
}

var ebaCollRank = { open: 0, ready: 1, active: 2, done: 3 };
// Höchster Schritt je Art aus Profil ({done, active} oder null) und Lagerarten ({Name: true}); done gewinnt.
function ebaCollDerive(prof, stockNames) {
  var sug = {};
  var put = function(name, st, why) { if (name && (!sug[name] || ebaCollRank[st] > ebaCollRank[sug[name].st])) { sug[name] = { st: st, why: why }; } };
  $.each(stockNames || {}, function(n) { put(ebaCollCanon(n), "ready", "im Lager"); });
  if (prof) {
    $.each(prof.active, function(i, n) { put(n, "active", "Formicarium laut Profil"); });
    $.each(prof.done, function(i, n) { put(n, "done", "Abzeichen"); });
  }
  return sug;
}
// Vorschläge {Art: {st, why}}: höchster Schritt, der aus den Daten folgt. Setzt nichts.
// Das Profil aus dem Zwischenspeicher zählt für Abzeichen immer, für Formicarien nur bis 24 h Alter.
function ebaCollSuggest() {
  var cp = ebaCollProfileRead(), prof = null;
  if (cp) { prof = { done: cp.done, active: getServerNow() - cp.t <= 86400000 ? cp.active : [] }; }
  var sug = ebaCollDerive(prof, ebaCollStockNames());
  var put = function(name, st, why) { if (name && (!sug[name] || ebaCollRank[st] > ebaCollRank[sug[name].st])) { sug[name] = { st: st, why: why }; } };
  var act = ebaFormiActiveIds(), speed = isSpeedServer();
  $.each(ebaFormiIds(), function(i, id) {
    if (act && $.inArray(id, act) < 0) { return; } // ehemalige Kolonie
    var kind = ebaFormiKind(id), name = ebaCollCanon(kind);
    if (!name) { return; }
    put(name, "active", "Kolonie aktiv");
    var rows = ebaFormiRows(id), last = null;
    for (var j = rows.length - 1; j >= 0; j--) { if (rows[j].ants != null) { last = rows[j]; break; } }
    if (!last) { return; }
    var mx = ebaMaxPoints(kind, last.queens, speed);
    if (mx && !mx.unknown && mx.ants && last.ants >= mx.ants) { put(name, "done", "ausgewachsen"); }
  });
  return sug;
}

// Spalten im Profil-Text: Die Profilschrift ist proportional, und normale Leerzeichen werden dort
// zusammengefasst. Deshalb wird die Lücke hinter dem Artnamen pixelgenau mit breiten Leerzeichen
// (U+2002, bleibt im Profil erhalten) und schmalen zum Feinabgleich (U+2009, U+200A) aufgefüllt;
// die Breiten misst ein Canvas mit der Schrift der Seite. Ohne Canvas: U+2007 nach Zeichenzahl.
var EBA_COLL_FILL_FALLBACK = "\u2007";
var EBA_COLL_FILLS = ["\u2002", "\u2009", "\u200a"]; // breit -> schmal
// Messfunktion Text -> Pixel (Schrift des Spiels), oder null
function ebaCollMeasurer() {
  try {
    var c = document.createElement("canvas").getContext("2d");
    if (!c || typeof c.measureText !== "function") { return null; }
    var el = $("#text").first(); if (!el.length) { el = $("body"); }
    var cs = window.getComputedStyle(el[0]);
    c.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    return function(t) { return c.measureText(t).width; };
  } catch (e) { return null; }
}
// Lücke von px Pixeln: greedy erst breite, dann schmale Zeichen; Rest auf das schmalste gerundet
function ebaCollFillPx(px, m) {
  var out = "", i, w;
  for (i = 0; i < EBA_COLL_FILLS.length; i++) {
    w = m(EBA_COLL_FILLS[i]);
    if (!(w > 0)) { continue; }
    var n = i === EBA_COLL_FILLS.length - 1 ? Math.round(px / w) : Math.floor(px / w);
    if (n > 0) { out += new Array(n + 1).join(EBA_COLL_FILLS[i]); px -= n * w; }
  }
  return out;
}
// Optionen des Profil-Exports (ein GM-Schlüssel, JSON; Geräteeinstellung, kein Abgleich, kein Zeitreihen-/Sammlungsschlüssel)
var EBA_COLL_OPT_KEY = "eba_coll_export_opt";
var EBA_COLL_STATES = ["open", "ready", "active", "done"];
function ebaCollOptDefault() {
  return {
    fmt: { open: { b: false, i: false }, ready: { b: true, i: false }, active: { b: true, i: false }, done: { b: false, i: false } },
    shop: { mode: "st", st: { open: true, ready: true, active: true, done: false } },
    hid: { mode: "on", st: { open: true, ready: true, active: true, done: true } },
    disc: true, date: false
  };
}
// gespeicherte Optionen lesen; unbekannte oder kaputte Teile fallen je Feld auf den Standard zurück
function ebaCollOptGet() {
  var o = ebaCollOptDefault(), raw;
  try { raw = JSON.parse(GM_getValue(EBA_COLL_OPT_KEY, "")); } catch (e) { return o; }
  if (!raw || typeof raw !== "object") { return o; }
  $.each(EBA_COLL_STATES, function(i, st) {
    var f = raw.fmt && typeof raw.fmt === "object" ? raw.fmt[st] : null;
    if (f && typeof f === "object") {
      if (typeof f.b === "boolean") { o.fmt[st].b = f.b; }
      if (typeof f.i === "boolean") { o.fmt[st].i = f.i; }
    }
  });
  $.each(["shop", "hid"], function(i, k) {
    var r = raw[k];
    if (!r || typeof r !== "object") { return; }
    if (r.mode === "on" || r.mode === "off" || r.mode === "st") { o[k].mode = r.mode; }
    if (r.st && typeof r.st === "object") {
      $.each(EBA_COLL_STATES, function(j, st) { if (typeof r.st[st] === "boolean") { o[k].st[st] = r.st[st]; } });
    }
  });
  if (typeof raw.disc === "boolean") { o.disc = raw.disc; }
  if (typeof raw.date === "boolean") { o.date = raw.date; }
  return o;
}
function ebaCollOptSave(o) { try { GM_setValue(EBA_COLL_OPT_KEY, JSON.stringify(o)); } catch (e) { /* ignorieren */ } }
// Shop bzw. Hidden (k = "shop"/"hid") im Zustand st anzeigen?
function ebaCollOptShow(o, k, st) { return o[k].mode === "on" || (o[k].mode === "st" && !!o[k].st[st]); }
function ebaCollOptAny(o, k) {
  var any = false;
  $.each(EBA_COLL_STATES, function(i, st) { if (ebaCollOptShow(o, k, st)) { any = true; } });
  return any;
}
// Klammerzusatz der Erklärzeile: leer bei allen Zuständen, sonst "(nur bei nicht X)" bzw. "(nur bei a, b)"
function ebaCollOptWhen(o, k) {
  if (o[k].mode !== "st") { return ""; }
  var on = [], off = [];
  $.each(EBA_COLL_STATES, function(i, st) { (o[k].st[st] ? on : off).push(st); });
  if (on.length === 4) { return ""; }
  return " (nur bei " + (on.length === 3 ? "nicht " + off[0] : on.join(", ")) + ")";
}
function ebaCollDate() {
  var d = new Date(), p = function(n) { return (n < 10 ? "0" : "") + n; };
  return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear();
}
// Text für das Spielerprofil (BBCode, nur [b] [i] [center]; eine Zeile je Art, keine Tabs)
function ebaCollExport() {
  var cur = ebaCollGet(), groups = { 1: [], 2: [], 3: [] }, m = ebaCollMeasurer(), o = ebaCollOptGet();
  $.each(antcat, function(name, c) { groups[c].push(name); });
  var out = [], w = 0;
  // eine gemeinsame Spaltenbreite über alle Gruppen, damit die | überall bündig stehen
  $.each(antcat, function(n) { w = Math.max(w, m ? m(n) : n.length); });
  $.each([1, 2, 3], function(i, c) {
    out.push("== " + ebaShCollGroupNames[c] + " ==");
    $.each(groups[c], function(j, n) {
      var st = cur[n] || "open", pad = "";
      if (m) { pad = ebaCollFillPx(w - m(n), m); }
      else { for (var k = n.length; k < w; k++) { pad += EBA_COLL_FILL_FALLBACK; } }
      var t = st;
      if (o.fmt[st].i) { t = "[i]" + t + "[/i]"; }
      if (o.fmt[st].b) { t = "[b]" + t + "[/b]"; }
      var line = n + pad + " | " + t;
      if ($.inArray(n, ebaShHidden) >= 0 && ebaCollOptShow(o, "hid", st)) { line += " [i]HIDDEN[/i]"; }
      if (shopPriceLimits[n] != null && ebaCollOptShow(o, "shop", st)) { line += " [i]Shop[/i]"; }
      out.push(line);
    });
    out.push("");
  });
  out.push("[center][b]open[/b] --[i](Ameise im Lager)[/i]--> [b]ready[/b] --[i](Kolonie aufgestellt)[/i]--> [b]active[/b] --[i](Kolonie ausgewachsen)[/i]--> [b]done[/b][/center]");
  var disc = [];
  if (o.disc && ebaCollOptAny(o, "hid")) { disc.push("Hidden: Muss selbst gefangen werden" + ebaCollOptWhen(o, "hid")); }
  if (o.disc && ebaCollOptAny(o, "shop")) { disc.push("Shop: Kann im Shop gekauft werden" + ebaCollOptWhen(o, "shop")); }
  if (disc.length) { out.push(""); out = out.concat(disc); }
  if (o.date) { out.push(""); out.push("[center]Stand vom " + ebaCollDate() + "[/center]"); }
  return out.join("\n");
}

// Optionen-Block des Exports (eingeklappt unter dem Textfeld); data-o = Pfad im Optionsobjekt
function ebaShCollOptHtml(o) {
  var ck = function(path, on, dis) { return "<input type='checkbox' class='sh-cl-opt' data-o='" + path + "'" + (on ? " checked" : "") + (dis ? " disabled" : "") + ">"; };
  var h = "<div class='sh-note'><b>Markierung des Zustands</b> " + ebaShTip("?", "[b] = fett, [i] = kursiv; beide zusammen sind m\u00f6glich.") + "<table class='sh-kv'>";
  $.each(EBA_COLL_STATES, function(i, st) {
    h += "<tr><td>" + st + "</td><td><label>" + ck("fmt." + st + ".b", o.fmt[st].b) + " [b]</label> <label>" + ck("fmt." + st + ".i", o.fmt[st].i) + " [i]</label></td></tr>";
  });
  h += "</table>";
  $.each([["shop", "Shop"], ["hid", "Hidden"]], function(i, kv) {
    var k = kv[0], r = o[k];
    h += "<p><b>" + kv[1] + " anzeigen</b> <select class='sh-cl-opt' data-o='" + k + ".mode'>"
      + "<option value='on'" + (r.mode === "on" ? " selected" : "") + ">immer an</option>"
      + "<option value='off'" + (r.mode === "off" ? " selected" : "") + ">immer aus</option>"
      + "<option value='st'" + (r.mode === "st" ? " selected" : "") + ">je Zustand</option></select><br>";
    $.each(EBA_COLL_STATES, function(j, st) { h += "<label>" + ck(k + ".st." + st, r.st[st], r.mode !== "st") + " " + st + "</label> "; });
    h += "</p>";
  });
  h += "<p><label>" + ck("disc", o.disc) + " Erkl&auml;rzeilen zu Shop/Hidden unter dem Text</label><br>"
    + "<label>" + ck("date", o.date) + " Zeile &bdquo;Stand vom &lt;Datum&gt;&ldquo; unten</label></p>"
    + "<p><button type='button' class='sh-chip sh-cl-optreset'>Optionen zur&uuml;cksetzen</button></p></div>";
  return h;
}
function ebaShCollTab() {
  var s = ebaShState, cur = ebaCollGet(), sug = ebaCollSuggest();
  var rank = ebaCollRank, opt = ebaCollOptGet();
  var cnt = { open: 0, ready: 0, active: 0, done: 0 }, groups = { 1: [], 2: [], 3: [] }, total = 0;
  $.each(antcat, function(name, c) {
    cnt[cur[name] || "open"]++; total++;
    groups[c].push(name);
  });
  var h = "<div class='sh-card sh-cl-top'><b class='sh-cl-prog'>" + cnt.done + " / " + total + " done</b>"
    + " &middot; <span class='sh-cl-c active'>" + cnt.active + " active</span> &middot; <span class='sh-cl-c ready'>" + cnt.ready + " ready</span>"
    + " &middot; <span class='sh-cl-c open'>" + cnt.open + " open</span>"
    + "<div class='sh-bar'><span style='width:" + Math.round(100 * cnt.done / total) + "%'></span></div>"
    + "<p class='sh-note'><span class='sh-cl-st st-open'>open</span> &ndash;(Ameise im Lager)&rarr; <span class='sh-cl-st st-ready'>ready</span> &ndash;(Kolonie aufgestellt)&rarr; "
    + "<span class='sh-cl-st st-active'>active</span> &ndash;(Kolonie ausgewachsen)&rarr; <span class='sh-cl-st st-done'>&#10003; done</span>"
    + "<br>" + ebaShTip("*", ebaShCollHidTip) + " versteckte Art (Erkl&auml;rung per Klick). <span class='sh-tag shop'>Shop</span> im Shop kaufbar (Anzeige je Zustand unter &bdquo;F&uuml;rs Spielerprofil ausgeben &rsaquo; Optionen&ldquo; einstellbar). "
    + "Klick auf den Status schaltet weiter; gestrichelte Vorschl&auml;ge aus Lager, Kolonien und Statistik werden erst mit einem Klick &uuml;bernommen. "
    + "Gespeichert wird getrennt f&uuml;r " + "den " + srvName(srvKey()) + ".</p>"
    + "<button type='button' class='sh-chip" + (s.cdone ? " on" : "") + "' data-f='cdone'>done ausblenden</button> "
    + "<button type='button' class='sh-chip sh-cl-read'>Alle Stati einlesen</button> <span class='sh-cl-msg sh-note'>" + ebaShE(s.collMsg || "") + "</span>"
    + ebaShCollPending() + "</div>";
  $.each([1, 2, 3], function(i, c) {
    var d = 0;
    $.each(groups[c], function(j, n) { if (cur[n] === "done") { d++; } });
    h += "<h4>" + ebaShCatNames[c] + " <small>(" + d + " / " + groups[c].length + ")</small></h4><div class='sh-cl-grid'>";
    $.each(groups[c], function(j, n) {
      var st = cur[n] || "open";
      if (s.cdone && st === "done") { return; }
      var sg = sug[n], hid = $.inArray(n, ebaShHidden) >= 0;
      h += "<div class='sh-cl-row st-" + st + "' data-name='" + ebaShE(n) + "'>"
        + "<button type='button' class='sh-cl-st st-" + st + "' title='" + ebaShE(ebaShCollTips[st]) + " - Klick: n&auml;chster Status'>" + (st === "done" ? "&#10003; " : "") + st + "</button> "
        + "<span class='sh-cl-n'>" + ebaShE(n) + "</span>"
        + (hid ? ebaShTip("*", ebaShCollHidTip) : "")
        + (shopPriceLimits[n] != null && ebaCollOptShow(opt, "shop", st) ? " <span class='sh-tag shop'>Shop</span>" : "")
        + (sg && rank[sg.st] > rank[st] ? " <button type='button' class='sh-cl-sug' data-st='" + sg.st + "' title='Vorschlag &uuml;bernehmen: " + ebaShE(ebaShCollTips[sg.st]) + "'>&rarr; " + sg.st + " (" + ebaShE(sg.why) + ")</button>" : "")
        + "</div>";
    });
    h += "</div>";
  });
  h += "<h4>F&uuml;rs Spielerprofil ausgeben</h4><div class='sh-card'><p class='sh-note'>Text mit BBCode f&uuml;r das Profil (erlaubt sind dort nur <code>[b]</code>, <code>[i]</code> und <code>[center]</code>); eine Zeile je Art. Ausrichtung f&uuml;r die Spielschrift berechnet; in anderen Schriften leicht versetzt.</p>"
    + "<textarea class='sh-cl-txt' rows='10' style='width:98%' readonly placeholder='Hier erscheint der Text'>" + ebaShE(s.collTxt || "") + "</textarea><br>"
    + "<details class='sh-cl-opts'" + (s.collOptOpen ? " open" : "") + "><summary class='sh-cl-optsum'>Optionen</summary>" + ebaShCollOptHtml(opt) + "</details>"
    + "<button type='button' class='sh-chip sh-cl-exp'>Als Text ausgeben (BBCode)</button></div>";
  return h;
}
// Aufklappbarer Hinweis im Stil der Einstellungsseite (a.tooltip mit span), per Hover oder Klick
function ebaShTip(label, text) { return "<a class='tooltip sh-tip' href='#'>" + label + "<span>" + ebaShE(text) + "</span></a>"; }
// Vorschau der eingelesenen Änderungen (s.collPend = {pend, why}) mit Übernehmen/Verwerfen
function ebaShCollPending() {
  var p = ebaShState.collPend;
  if (!p) { return ""; }
  var n = 0, items = [];
  $.each(p.pend, function(name, st) { n++; items.push(ebaShE(name) + " &rarr; <b>" + st + "</b> <small>(" + ebaShE(p.why[name]) + ")</small>"); });
  if (!n) { return "<div class='sh-cl-pend'>Keine &Auml;nderungen: Der Stand ist schon aktuell.</div>"; }
  return "<div class='sh-cl-pend'><b>" + n + " &Auml;nderung" + (n === 1 ? "" : "en") + " &uuml;bernehmen?</b> <button type='button' class='sh-chip sh-cl-apply'>&Uuml;bernehmen</button> "
    + "<button type='button' class='sh-chip sh-cl-drop'>Verwerfen</button><ul class='sh-list'><li>" + items.join("</li><li>") + "</li></ul>"
    + "<span class='sh-note'>H&ouml;here Stati, die du selbst gesetzt hast, werden nie herabgestuft.</span></div>";
}
function ebaShCollRefresh(root) { root.find(".sh-body").html(ebaShCollTab()); }

// ---- Rahmen -----------------------------------------------------------------

var ebaShCss = "#shopitem.ebash{background:#0e2415;color:#e6f5ea;border:1px solid #3CAC56;border-radius:6px;padding:10px 12px;text-align:left;font-size:13px;line-height:1.35}"
  + ".ebash a{color:#8fe3a4}.ebash h3{margin:0 0 4px;color:#fff;font-size:18px}.ebash h4{margin:14px 0 6px;color:#8fe3a4;border-bottom:1px solid #2a6a3a}"
  + ".ebash .sh-banner{background:#14391f;border:1px dashed #E8963C;border-radius:4px;padding:5px 8px;margin:4px 0 8px;font-size:12px}"
  + ".ebash .sh-tabs{display:flex;flex-wrap:wrap;gap:3px;margin:6px 0 10px;border-bottom:2px solid #3CAC56}"
  + ".ebash .sh-tabs button{background:#14391f;color:#e6f5ea;border:1px solid #2a6a3a;border-bottom:0;border-radius:5px 5px 0 0;padding:5px 10px;cursor:pointer;font-size:13px}"
  + ".ebash .sh-tabs button.on{background:#3CAC56;color:#06200d;font-weight:bold}"
  + ".ebash .sh-chip{background:#14391f;color:#e6f5ea;border:1px solid #2a6a3a;border-radius:12px;padding:2px 9px;cursor:pointer;margin:0 2px 3px 0}"
  + ".ebash .sh-chip.on{background:#3CAC56;color:#06200d;border-color:#3CAC56}.ebash .sh-tool{margin-bottom:8px}"
  + ".ebash input[type=text],.ebash input[type=number],.ebash select{background:#0b1c11;color:#e6f5ea;border:1px solid #2a6a3a;border-radius:3px;padding:2px 4px}"
  + ".ebash .sh-q{width:48px}.ebash .sh-q-in{width:130px}"
  + ".ebash .sh-grid,.ebash .sh-goals,.ebash .sh-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:8px}"
  + ".ebash .sh-wohn{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}"
  + ".ebash .sh-card{background:#14391f;border:1px solid #2a6a3a;border-radius:6px;padding:8px;position:relative}"
  + ".ebash .sh-card:hover{border-color:#3CAC56}"
  + ".ebash .sh-card-h{display:flex;gap:8px;align-items:center;margin-bottom:6px}.ebash .sh-card-t{flex:1;min-width:0}"
  + ".ebash .sh-ant{width:72px;height:72px;object-fit:cover;border-radius:6px;border:1px solid #3CAC56;background:#0b1c11}"
  + ".ebash .sh-ph{display:inline-flex;align-items:center;justify-content:center;background:#0b1c11;color:#3CAC56;border:1px dashed #3CAC56;border-radius:6px;font-weight:bold;font-size:22px}"
  + ".ebash .sh-ph.sh-ant{width:72px;height:72px}.ebash .sh-mini{height:30px;vertical-align:middle;border-radius:3px}"
  + ".ebash .sh-tag{display:inline-block;font-size:11px;border-radius:3px;padding:0 5px;margin:2px 3px 0 0;background:#2a6a3a;color:#fff}"
  + ".ebash .sh-tag.c1{background:#2e7d4a}.ebash .sh-tag.c2{background:#8a6d1c}.ebash .sh-tag.c3{background:#8a3a3a}"
  + ".ebash .sh-tag.poly{background:#5a3a8a}.ebash .sh-tag.mono{background:#33556b}.ebash .sh-tag.shop{background:#2f6fa8}"
  + ".ebash .sh-tag.hid{background:#c9a800;color:#222}.ebash .sh-tag.warn{background:#cc4125}"
  + ".ebash .sh-bar{height:5px;background:#0b1c11;border-radius:3px;margin-top:5px;overflow:hidden}.ebash .sh-bar span{display:block;height:100%;background:#3CAC56}"
  + ".ebash .sh-fbar{display:inline-block;width:70px;vertical-align:middle;margin:0 6px 0 0}"
  + ".ebash table.sh-kv{width:100%;border-collapse:collapse;background:none}.ebash .sh-kv td{padding:1px 3px;border-bottom:1px solid #1d4a2a;background:none;color:#e6f5ea}"
  + ".ebash .sh-kv td:first-child{color:#9cc9a8;width:46%}.ebash .sh-det{margin-top:4px}"
  + ".ebash .sh-more{cursor:pointer;text-align:center;color:#8fe3a4;font-size:12px;margin-top:4px;user-select:none}"
  + ".ebash .sh-calc{margin-top:6px;padding:4px 6px;background:#0b1c11;border-radius:4px}.ebash .sh-gal{display:flex;flex-wrap:wrap;gap:3px;margin-top:4px}"
  + ".ebash .sh-gal img{height:60px;border-radius:3px;border:1px solid #2a6a3a}.ebash .sh-galbox{margin-top:6px}"
  + ".ebash .sh-cnt,.ebash .sh-note,.ebash .sh-small{font-size:12px;color:#9cc9a8}.ebash .sh-cnt{grid-column:1/-1}.ebash .sh-note{margin:4px 0 8px}"
  + ".ebash table.sh-tab{width:100%;border-collapse:collapse;font-size:12px}"
  + ".ebash .sh-tab th{background:#1c5a2d;color:#fff;padding:3px 5px;text-align:left;border:1px solid #2a6a3a}.ebash .sh-tab th.sh-th{cursor:pointer}.ebash .sh-tab th.on{background:#3CAC56;color:#06200d}"
  + ".ebash .sh-tab td{background:#14391f;color:#e6f5ea;padding:2px 5px;border:1px solid #1d4a2a}.ebash .sh-tab tr:nth-child(even) td{background:#103018}"
  + ".ebash .sh-grp td{background:#2a6a3a!important;font-weight:bold}.ebash .sh-sum td{background:#1c5a2d!important;font-weight:bold}"
  + ".ebash .sh-top1{background:#6b5200!important;color:#ffd75e!important;font-weight:bold}.ebash .sh-top2{background:#1c6a35!important;color:#b6f5c6!important;font-weight:bold}"
  + ".ebash .sh-pos{color:#8fe3a4}.ebash .sh-neg{color:#ff8a7a}.ebash .sh-yel{color:#ffd75e}.ebash .sh-loss td{background:#4a1d17!important}"
  + ".ebash .sh-wimg,.ebash .sh-jimg{width:100%;height:110px;object-fit:cover;border-radius:5px;border:1px solid #3CAC56;display:flex}.ebash .sh-jimg{width:70px;height:70px;flex:none}"
  + ".ebash .sh-abzimg{width:16px;height:16px;image-rendering:auto;vertical-align:middle;border:0;margin-right:2px}.ebash .sh-abzlist{list-style:none;margin-left:4px}.ebash .sh-abzlist li{margin:2px 0}.ebash .sh-thanks{margin:14px 0 0;text-align:center;font-size:12px;color:#9cc9a8}.ebash .sh-unk{color:#9cc9a8}"
  + ".ebash .sh-jcard{display:flex;gap:8px;align-items:center}.ebash .sh-wb{margin-top:6px}"
  + ".ebash .sh-dots i{display:inline-block;width:9px;height:9px;margin:2px 2px 0 0;background:#3CAC56;border-radius:2px}"
  + ".ebash .sh-list{margin:4px 0 4px 18px;padding:0}.ebash .sh-det-box{background:#14391f;border:1px solid #2a6a3a;border-radius:4px;padding:4px 8px;margin:3px 0}"
  + ".ebash .sh-det-box summary{cursor:pointer}.ebash .sh-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}"
  + ".ebash .sh-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;margin-bottom:4px}.ebash .sh-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}"
  + ".ebash .sh-body{overflow-x:auto}.ebash .sh-treewrap{display:block;width:0;min-width:100%;overflow-x:auto}.ebash svg.sh-tree{display:block;box-sizing:border-box;background:#0b1c11;border:1px solid #2a6a3a;border-radius:6px}"
  + ".ebash .sh-node{fill:#14391f;stroke-width:1.6}.ebash .sh-nph{fill:#0b1c11;stroke:#3CAC56;stroke-dasharray:3 2}.ebash .sh-nphl{fill:#3CAC56;font-size:20px;font-weight:bold}"
  + ".ebash .sh-nname{fill:#fff;font-size:10.5px;font-weight:bold}.ebash .sh-nstat{fill:#9cc9a8;font-size:8.8px}"
  + ".ebash .sh-edge{fill:none;stroke-width:1.5;opacity:.75}.ebash .sh-edge.dash{stroke-dasharray:4 3}"
  + ".ebash .sh-elab{fill:#e6f5ea;font-size:9.5px}.ebash .sh-pill{fill:#0b1c11;stroke-width:1.3}.ebash .sh-bus{stroke:#3CAC56;opacity:.55}"
  + ".ebash .sh-cl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:3px 10px}"
  + ".ebash .sh-cl-row{display:flex;align-items:center;flex-wrap:wrap;gap:2px 6px;padding:2px 4px;border-radius:4px;border:1px solid transparent}.ebash .sh-cl-row.st-done .sh-cl-n{color:#9cc9a8}"
  + ".ebash .sh-cl-st{min-width:64px;border-radius:10px;border:1px solid #2a6a3a;padding:1px 8px;cursor:pointer;font-size:12px;background:#0b1c11;color:#9cc9a8}"
  + ".ebash .sh-cl-st.st-ready{background:#6b5200;color:#ffd75e;border-color:#c9a800}.ebash .sh-cl-st.st-active{background:#1c6a35;color:#b6f5c6;border-color:#3CAC56}"
  + ".ebash .sh-cl-st.st-done{background:#3CAC56;color:#06200d;border-color:#3CAC56;font-weight:bold}"
  + ".ebash .sh-cl-c.ready{color:#ffd75e}.ebash .sh-cl-c.active{color:#b6f5c6}.ebash .sh-cl-c.open{color:#9cc9a8}"
  + ".ebash a.sh-tip{position:relative;color:#ffd75e;font-weight:bold;cursor:help;text-decoration:none;margin:0 2px}.ebash a.sh-tip span{display:none;position:absolute;left:0;top:1.5em;z-index:20;width:240px;padding:6px 8px;background:#0b1c11;color:#e6f5ea;border:1px solid #3CAC56;border-radius:4px;font-weight:normal;font-size:12px;line-height:1.35;text-align:left}.ebash a.sh-tip:hover span,.ebash a.sh-tip.open span{display:block}.ebash .sh-cl-pend{margin-top:6px;padding:6px 8px;border:1px dashed #c9a800;border-radius:6px}.ebash .sh-cl-pend ul{margin:4px 0}.ebash .sh-cl-sug{background:none;border:1px dashed #c9a800;border-radius:10px;color:#ffd75e;padding:0 7px;cursor:pointer;font-size:11px}"
  + ".ebash textarea.sh-cl-txt{background:#0b1c11;color:#e6f5ea;border:1px solid #2a6a3a;border-radius:3px;font-size:12px}.ebash .sh-note .sh-cl-st{cursor:default;min-width:0}"
  + ".ebash .sh-cl-top{margin-bottom:6px}.ebash .sh-cl-prog{font-size:15px;color:#fff}"
  + ".ebash .sh-imgtab td.ok{color:#8fe3a4}.ebash .sh-imgtab td.no{color:#ff8a7a}.ebash .sh-qm{display:inline-block;font-size:10px;line-height:12px;width:12px;text-align:center;border:1px solid #8fb39a;border-radius:50%;color:#8fb39a;cursor:help;margin-left:3px}.ebash .sh-jid{font-size:10px;color:#6fae80;font-weight:normal}"
  + ""
  + "@media screen and (max-width:700px){.ebash .sh-grid,.ebash .sh-goals,.ebash .sh-jobs{grid-template-columns:1fr}.ebash .sh-body{overflow-x:auto}}";

function ebaShMain() {
  var area = $("#shopinfo").first();
  if (!area.length) { area = $("td[width='700px']").first(); }
  if (!area.length) { area = $("#content, #main").first(); }
  if (!area.length) {
    area = $("<div id='eba_sh_area'></div>");
    $("body").prepend(area);
  }
  return area;
}

function ebaShRender(tab) {
  var s = ebaShState;
  if (tab) { s.tab = tab; }
  if (!$("#eba_sh_css").length) { $("head").append("<style id='eba_sh_css'>" + ebaShCss + "</style>"); }
  var area = ebaShMain(), root = $("#shopitem.ebash").first();
  if (!root.length) {
    area.empty();
    root = $("<div id='shopitem' class='ebash'></div>");
    area.append(root);
    root[0].addEventListener("error", ebaShImgError, true);
    ebaShBind(root);
  }
  var tabs = "";
  $.each(ebaShTabs, function(i, t) { tabs += "<button type='button' data-t='" + t[0] + "'" + (s.tab === t[0] ? " class='on'" : "") + ">" + t[1] + "</button>"; });
  ebaShImgInit(); // nur Cache und feste Namen, keine Anfragen
  var body = { ameisen: ebaShAntsTab, shop: ebaShShopTab, wohn: ebaShWohnTab, baum: ebaShTreeTab, ziele: ebaShGoalsTab,
               jobs: ebaShJobsTab, asw: ebaShAswTab, futter: ebaShFoodTab, samm: ebaShCollTab, abz: ebaShBadgeTab, info: ebaShInfoTab }[s.tab] || ebaShAntsTab;
  root.html("<h3>openEBA: Spielhilfe</h3>"
    + "<div class='sh-banner'><b>Community-Daten, nicht vom Spielbetreiber.</b> Zusammengetragen von Spielern, ohne Gew&auml;hr; Quellen unter <a href='#' class='sh-tolinfo'>Info</a>. "
    + "<label style='white-space:nowrap'><input type='checkbox' class='sh-speed'" + (ebaShSpeed() ? " checked" : "") + "> Speedserver-Werte</label></div>"
    + "<div class='sh-tabs'>" + tabs + "</div><div class='sh-body'>" + body() + "</div>"
    + "<p class='sh-thanks'>Danke an Martin f&uuml;r EBA!</p>");
  ebaShOpenCalc();
  try { history.replaceState(null, "", "#eba-spielhilfe:" + s.tab); } catch (e) { /* ignorieren */ }
}
function ebaShOpenCalc() {
  $("#shopitem.ebash .sh-calc").each(function() { ebaShCalc($(this)); });
}

function ebaShBind(root) {
  var s = ebaShState;
  var refresh = function(sel) { root.find(".sh-grid").html(ebaShAntBody()); ebaShOpenCalc(); };
  root.on("click", ".sh-tabs button", function() { ebaShRender($(this).attr("data-t")); });
  root.on("click", ".sh-imgre", function() { ebaShProbeManual(); });
  root.on("focus click", ".sh-imgreport", function() { this.select(); });
  root.on("click", ".sh-jlink", function(e) {
    e.preventDefault();
    var t = $(this).attr("data-target");
    var card = root.find(".sh-jcard").filter(function() { return $(this).attr("data-job") === t; }).first();
    if (!card.length) { return; }
    if (card[0].scrollIntoView) { card[0].scrollIntoView({ block: "center" }); }
    card.css("outline", "2px solid #E8963C");
    window.setTimeout(function() { card.css("outline", ""); }, 1800);
  });
  root.on("click", ".sh-cl-st", function() {
    var n = $(this).closest(".sh-cl-row").attr("data-name"), cur = ebaCollGet()[n] || "open";
    var ch = {}; ch[n] = EBA_COLL_STATES[($.inArray(cur, EBA_COLL_STATES) + 1) % EBA_COLL_STATES.length];
    ebaCollSet(ch); ebaShCollRefresh(root);
  });
  root.on("click", ".sh-cl-sug", function() {
    var ch = {}; ch[$(this).closest(".sh-cl-row").attr("data-name")] = $(this).attr("data-st");
    ebaCollSet(ch); ebaShCollRefresh(root);
  });
  root.on("click", ".sh-cl-read", function() {
    s.collMsg = "Lese Profil und Lager ..."; s.collPend = null; ebaShCollRefresh(root);
    ebaCollReadAll(function(r) {
      if (r.err) { s.collMsg = r.err; } else { s.collPend = r; s.collMsg = r.notes.join(" "); }
      if (s.tab === "samm") { ebaShCollRefresh(root); }
    });
  });
  root.on("click", ".sh-cl-apply", function() {
    var n = s.collPend ? ebaCollSet(s.collPend.pend) : 0;
    s.collPend = null; s.collMsg = n + " Änderung" + (n === 1 ? "" : "en") + " übernommen.";
    ebaShCollRefresh(root);
  });
  root.on("click", ".sh-cl-drop", function() { s.collPend = null; s.collMsg = ""; ebaShCollRefresh(root); });
  root.on("click", ".sh-cl-optsum", function() { s.collOptOpen = !$(this).closest("details").prop("open"); });
  root.on("change", ".sh-cl-opt", function() {
    var o = ebaCollOptGet(), path = String($(this).attr("data-o")).split("."), t = o, i;
    for (i = 0; i < path.length - 1; i++) { t = t[path[i]]; }
    t[path[path.length - 1]] = this.type === "checkbox" ? !!this.checked : String($(this).val());
    ebaCollOptSave(o); ebaShCollRefresh(root);
  });
  root.on("click", ".sh-cl-optreset", function() { ebaCollOptSave(ebaCollOptDefault()); ebaShCollRefresh(root); });
  root.on("click", ".sh-cl-exp", function() {
    s.collTxt = ebaCollExport(); s.collMsg = "Ausgegeben - zum Kopieren ins Textfeld klicken.";
    ebaShCollRefresh(root);
    root.find(".sh-cl-txt").first().select();
  });
  root.on("click", ".sh-cl-txt", function() { this.select(); });
  root.on("click", "a.sh-tip", function(e) {
    e.preventDefault();
    var o = $(this).hasClass("open");
    root.find("a.sh-tip.open").removeClass("open");
    if (!o) { $(this).addClass("open"); }
  });
  root.on("click", ".sh-tolinfo", function(e) { e.preventDefault(); ebaShRender("info"); });
  root.on("change", ".sh-speed", function() { s.speed = this.checked; ebaShRender(); });
  root.on("click", ".sh-chip", function() {
    var f = $(this).attr("data-f");
    if (!f) { return; }
    if (f === "cat" || f === "vcat") { s[f] = parseInt($(this).attr("data-v"), 10); }
    else if (f === "vmode" || f === "wsort" || f === "fart" || f === "fshop") { s[f] = $(this).attr("data-v"); } else { s[f] = !s[f]; }
    ebaShRender();
  });
  root.on("input", ".sh-q-in", function() { s.q = $(this).val(); refresh(); });
  root.on("change", ".sh-sort", function() { s.sort = $(this).val(); s.sortDir = null; ebaShRender(); });
  root.on("click", ".sh-dir", function() { s.sortDir = ebaShAntDir() === "asc" ? "desc" : "asc"; ebaShRender(); });
  root.on("click", ".sh-card .sh-more, .sh-card-h", function() {
    var card = $(this).closest(".sh-card"), n = card.attr("data-name");
    if (!n) { return; }
    if (s.open[n]) { delete s.open[n]; } else { s.open[n] = { q: 2 }; }
    refresh();
  });
  root.on("input change", ".sh-q", function() { ebaShCalc($(this).closest(".sh-calc")); });
  root.on("click", ".sh-th[data-fs]", function() {
    var k = $(this).attr("data-fs");
    if (s.fsort === k) { s.fdir = s.fdir === "asc" ? "desc" : "asc"; }
    else {
      s.fsort = k; s.fdir = "desc";
      $.each(ebaShFCols, function(i, c) { if (c[0] === k && c[3]) { s.fdir = "asc"; } });
    }
    ebaShRender();
  });
  root.on("click", ".sh-th[data-s]", function() {
    var k = $(this).attr("data-s");
    if (s.shopSort === k) { s.shopDir = s.shopDir === "asc" ? "desc" : "asc"; }
    else {
      s.shopSort = k; s.shopDir = "desc";
      $.each(ebaShVCols, function(i, c) { if (c[0] === k && c[3]) { s.shopDir = "asc"; } });
    }
    ebaShRender();
  });
  // toggle bubbelt nicht -> Capture
  root[0].addEventListener("toggle", function(e) {
    var d = $(e.target);
    if (d.is("details.sh-det-img")) { s.open.imgs = d[0].open; return; }
    if (!d.is("details.sh-det-box")) { return; }
    var id = d.attr("data-id");
    s.open["t_" + id] = d[0].open;
    if (d[0].open && !d.find("table").length) { d.append(ebaShLevelTable(ebaShSec(id), ebaShSpeed())); }
  }, true);
}

function enableSpielhilfe() {
  if (!/lexikon\.php$/.test(location.pathname)) { return; }
  if ($("#eba_sh_start").length) { return; }
  var label = "openEBA: Spielhilfe";
  var link = $("<a id='eba_sh_start' href='/lexikon.php#eba-spielhilfe'>" + label + "</a>");
  var host = $("#shopmenucats").first();
  if (!host.length) { host = $("#shopmenu").first(); }
  if (host.length) {
    host.append("<hr style='margin:6px 0'>").append(link);
  } else {
    // Fallback ohne bekanntes Menü: Linkleiste oben im Inhaltsbereich
    var bar = $("<div id='eba_sh_bar' style='margin:4px 0'></div>").append(link);
    var area = $("td[width='700px']").first();
    if (area.length) { area.prepend(bar); } else { $("body").prepend(bar); }
  }
  link.on("click", function(e) {
    e.preventDefault();
    try { history.replaceState(null, "", "#eba-spielhilfe"); } catch (x) { location.hash = "eba-spielhilfe"; }
    ebaShRender();
  });
  var m = /^#eba-spielhilfe(?::(\w+))?$/.exec(location.hash);
  if (m) { ebaShRender(m[1]); }
}

// ---------------------------------------------------------------------------
// Start. MUSS die letzte Anweisung der Datei sein: "var"-Konstanten wie
// EBA_TIME_MIN oder EBA_DAV_* werden erst beim Erreichen ihrer Zeile gesetzt.
// Stand der Init-Schleife früher davor, sah updateFormiStatistic() beim Laden
// EBA_TIME_MIN === undefined; ebaTimePlausible() lieferte dann für jeden Wert
// false, der Append-Guard wertete die letzte Zeile als "Zukunftswert" und
// hängte bei JEDEM Aufruf der Übersicht eine neue Zeile an (ebenso histAppend()
// und hasFoodSnapshot()).
// ---------------------------------------------------------------------------

// Einmalige Schema-Migration vor allen Features, damit der Versionsschlüssel
// auch gesetzt wird, wenn keine der neuen Optionen aktiv ist.
if (EBA_HOST_OK) {
  migrateHistorySchema();
  enableConfig();
  ebaStockSnapshotEarly();
  ebaSyncInit();
  $.each(configItems, function(k, v) {
    var timer = new Date().getTime();
    ebaOptionOn(k) && v[0]();
    var time = new Date().getTime()-timer;
  });
  if (!ebaOptionOn("eba_enable_zucht_log")) { ebaZuchtMark("aus", 0); }
}
