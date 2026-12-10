// CT Führungszeugnis – Einstellungen
//
// Hier stehen die Gruppen der Prozesskette und weitere feste Werte. Die Gruppen-IDs unten sind
// die der echten Instanz. Läuft die Extension in der Testinstanz, gelten automatisch deren IDs
// (siehe TESTINSTANZ am Ende).

const EINSTELLUNGEN = {
  // true in der Testinstanz (zeigt dort den Hinweis „Testinstanz“ in der Oberfläche)
  test: false,

  // Stufe 1 ist der Gesamtbestand. Die übrigen Stufen bilden den Prozessschritt ab; jede Person
  // ist dort in genau einer Gruppe. Ausnahme: Nach der 2. Erinnerung nimmt die Routine in CT
  // die Person zusätzlich in „nachfassen“ (6) auf, ohne sie aus Stufe 4 zu entfernen.
  //   nr      – feste Kennung der Stufe (41 = Schritt 4.1, 6 = Schritt 4.2)
  //   schritt – Nummer wie im Gruppennamen in CT („FZ Schritt 4.1 beantragt“)
  //   name    – Gruppenname in CT ohne „FZ Schritt <Nummer>“
  //   rang    – Fortschritt: Steht eine Person in mehreren Stufen, gilt die mit dem höchsten Rang
  // Die Reihenfolge der Liste ist die Reihenfolge der Felder im Dashboard.
  stufen: [
    { nr: 1, schritt: "1", rang: 1, name: "erforderlich", gruppeId: 2392 },
    { nr: 2, schritt: "2", rang: 2, name: "fällig", gruppeId: 2419 },
    { nr: 3, schritt: "3", rang: 3, name: "bei EC West gemeldet", gruppeId: 2398 },
    { nr: 4, schritt: "4", rang: 4, name: "Bescheinigung gesendet", gruppeId: 2434 },
    { nr: 41, schritt: "4.1", rang: 6, name: "beantragt", gruppeId: 2428 },
    { nr: 6, schritt: "4.2", rang: 5, name: "nachfassen", gruppeId: 2425 },
    { nr: 5, schritt: "5", rang: 7, name: "eingesehen", gruppeId: 2431 },
  ],

  // Gruppe „Kinder Jugend und Familie – aktuelle Leiter+MA“: Wer in einer ihrer Untergruppen
  // ist, kommt in Stufe 1. Der Pfeil in der Übersicht zeigt diese Untergruppen je Person.
  kjfGruppeId: 331,

  // Personenfeld mit dem Jahr des letzten Führungszeugnisses
  fzFeld: "jahr_letztes_f_hrungszeugnis",

  // Ein Führungszeugnis gilt 5 Jahre
  gueltigJahre: 5,

  // Ab so vielen Tagen in Stufe 3 oder 4 gilt eine Person als „wartet lange“
  warteTage: 28,

  // Knopf „Starte alle autom. Gruppenmitgliedschaften“: so oft wird eine Gruppe höchstens
  // gestartet, solange CT meldet, dass noch Läufe nötig sind (runsNeeded)
  regelMaxLaeufe: 10,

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

// Testinstanz stami-test.church.tools (aufgebaut am 03.12.2026): Gruppen-IDs je Stufe
const TESTINSTANZ = {
  host: "stami-test.church.tools",
  gruppen: { 1: 49, 2: 52, 3: 55, 4: 58, 41: 61, 6: 64, 5: 67 },
  kjfGruppeId: 16, // „TEST KJF aktuelle Leiter+MA“
};

// Passt die Einstellungen an die Instanz an, in der die Extension läuft
function fuerInstanz(einstellungen, host) {
  if (host !== TESTINSTANZ.host) return einstellungen;
  einstellungen.test = true;
  for (const s of einstellungen.stufen) s.gruppeId = TESTINSTANZ.gruppen[s.nr];
  einstellungen.kjfGruppeId = TESTINSTANZ.kjfGruppeId;
  return einstellungen;
}
fuerInstanz(EINSTELLUNGEN, typeof location !== "undefined" ? location.hostname : "");
