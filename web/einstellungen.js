// CT Führungszeugnis – Einstellungen
//
// Hier stehen die Gruppen der Prozesskette und weitere feste Werte. Zum Umschalten von den
// TEST-Gruppen auf die echten Gruppen werden nur die Gruppen-IDs geändert.

const EINSTELLUNGEN = {
  // true, solange die TEST-Gruppen eingetragen sind (zeigt einen Hinweis in der Oberfläche)
  test: true,

  // Stufe 1 ist der Gesamtbestand. Die Stufen 2–5 bilden den Prozessschritt ab; jede Person
  // ist dort in genau einer Gruppe.
  stufen: [
    { nr: 1, name: "FZ erforderlich", gruppeId: 2392 },
    { nr: 2, name: "FZ fällig", gruppeId: 2419 },
    { nr: 3, name: "Bei EC West gemeldet", gruppeId: 2398 },
    { nr: 4, name: "Bescheinigung an MA gesendet", gruppeId: 2401 },
    { nr: 5, name: "FZ eingesehen", gruppeId: 2404 },
  ],

  // Personenfeld mit dem Jahr des letzten Führungszeugnisses
  fzFeld: "jahr_letztes_f_hrungszeugnis",

  // Ein Führungszeugnis gilt 5 Jahre
  gueltigJahre: 5,

  // Ab so vielen Tagen in Stufe 3 oder 4 gilt eine Person als „wartet lange“
  warteTage: 21,
};
