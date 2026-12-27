// Optionen und Eingabefelder. Ohne gespeicherte Wahl ist alles aus.
const Option = (() => {
  const OPT = "myr:opt:", FELD = "myr:feld:";
  const an = (schluessel) => Manager.lies(OPT + schluessel, false) === true;
  const setze = (schluessel, wahr) => Manager.setze(OPT + schluessel, !!wahr);
  const feld = (schluessel) => String(Manager.lies(FELD + schluessel, ""));
  const setzeFeld = (schluessel, text) => Manager.setze(FELD + schluessel, String(text == null ? "" : text));
  const zeilen = (schluessel) => feld(schluessel).split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  return { an, setze, feld, setzeFeld, zeilen };
})();
