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

  // Mail „Bescheinigung senden“ (Stufe 3 → 4). Vorläufig hier gepflegt; später ggf. als
  // E-Mail-Vorlage in CT. {{{person.firstName}}} setzt CT beim Versand durch den Vornamen.
  // [Eckige Klammern] ergänzt das Gemeindebüro.
  mail: {
    betreff: "Dein erweitertes Führungszeugnis für die Mitarbeit bei uns",
    text: `<p>Liebe(r) {{{person.firstName}}},</p>
<p>schön, dass du im Bereich Kinder, Jugend und Familie mitarbeitest! Dafür brauchen wir von allen ab 14 Jahren ein <b>erweitertes Führungszeugnis</b>.</p>
<p>Im Anhang findest du eine <b>Bescheinigung vom EC West</b>. Mit ihr ist das Führungszeugnis für dich <b>kostenfrei</b>.</p>
<p><b>So beantragst du es:</b></p>
<ul>
<li><b>Wohnort Mainz / Rheinland-Pfalz:</b> online beim Bürgeramt: [Link]. Gib an: [nötige Angaben]. Lade die Bescheinigung hoch.</li>
<li><b>Wohnort Hessen:</b> online über das Bundesamt für Justiz (fuehrungszeugnis.bund.de). Dafür brauchst du einen Personalausweis mit Online-Ausweisfunktion. Ohne sie geht es persönlich beim Bürgeramt; die Bescheinigung bitte mitnehmen.</li>
</ul>
<p>Die Bearbeitung dauert etwa zwei Wochen. Bitte schick das <b>Original</b> des Führungszeugnisses an: [Adresse Gemeindebüro]. Wir sehen es ein und leiten es an den EC West weiter. Dort wird es nach der Erfassung vernichtet.</p>
<p>Übrigens: Vom EC West bekommst du womöglich auch eine Erinnerung, dass dein Führungszeugnis erneuert werden muss. Das hat seine Richtigkeit.</p>
<p>Danke und viele Grüße<br />[Annette, Gemeindebüro]</p>`,
  },

  // Die Bescheinigung wird vorübergehend als Dokument bei der Person abgelegt (Dateibereich
  // „person“), als Anhang verschickt und danach wieder gelöscht. Am Dateinamen erkennt die
  // Extension ihre eigenen Dateien; andere Dokumente der Person werden nie angefasst.
  anhangName: "FZ-Bescheinigung-EC-West.pdf",
  // Frühestens nach so vielen Minuten wird ein versendeter Anhang gelöscht (der Versand
  // läuft in CT im Hintergrund und braucht die Datei noch).
  anhangLoeschenNachMinuten: 60,
};
