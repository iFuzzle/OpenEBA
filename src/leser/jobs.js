// Arbeitsamt und "Aktionen", dazu die laufende Aktion auf der Startseite des Internets.
const LeseJobs = (() => (doc) => {
  if (!doc || Lesen.titel(doc, /^Forschung$/)) { return null; }
  const jobs = Lesen.auftraege(doc).filter((a) => !/draussen\.php/.test(a.form.getAttribute("action") || ""));
  return jobs.length || Lesen.titel(doc, /^(Arbeitsamt|Aktionen)/) ? jobs : null;
})();
