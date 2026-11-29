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

  // Kürzel der Extension in CT (für den Datenspeicher der Extension)
  extensionKuerzel: "fuehrungszeugnis",

  // Die Mailvorlagen pflegt das Gemeindebüro in der Extension. Sie liegen im Datenspeicher der
  // Extension in CT, im Ordner (CT: „Kategorie“) mit diesem Kürzel. Nur dorthin schreibt die
  // Extension (siehe AGENTS.md).
  vorlagenOrdner: { kuerzel: "mailvorlagen", name: "Mailvorlagen" },

  // Standardvorlage: wird angeboten, solange noch keine Vorlage angelegt ist. Normaler Text;
  // Leerzeile = neuer Absatz, Zeilen mit „- “ = Aufzählung, {Vorname} = Vorname der Person.
  // [Eckige Klammern] ergänzt das Gemeindebüro.
  standardVorlage: {
    name: "Bescheinigung (Standard)",
    betreff: "Dein erweitertes Führungszeugnis für die Mitarbeit bei uns",
    text: `Liebe(r) {Vorname},

schön, dass du im Bereich Kinder, Jugend und Familie mitarbeitest! Dafür brauchen wir von allen ab 14 Jahren ein erweitertes Führungszeugnis.

Im Anhang findest du eine Bescheinigung vom EC West. Mit ihr ist das Führungszeugnis für dich kostenfrei.

So beantragst du es:
- Wohnort Mainz / Rheinland-Pfalz: online beim Bürgeramt: [Link]. Gib an: [nötige Angaben]. Lade die Bescheinigung hoch.
- Wohnort Hessen: online über das Bundesamt für Justiz (fuehrungszeugnis.bund.de). Dafür brauchst du einen Personalausweis mit Online-Ausweisfunktion. Ohne sie geht es persönlich beim Bürgeramt; die Bescheinigung bitte mitnehmen.

Die Bearbeitung dauert etwa zwei Wochen. Bitte schick das Original des Führungszeugnisses an: [Adresse Gemeindebüro]. Wir sehen es ein und leiten es an den EC West weiter. Dort wird es nach der Erfassung vernichtet.

Übrigens: Vom EC West bekommst du womöglich auch eine Erinnerung, dass dein Führungszeugnis erneuert werden muss. Das hat seine Richtigkeit.

Danke und viele Grüße
[Annette, Gemeindebüro]`,
  },

};
