# Arbeitsregeln für KI-Agenten

Diese Datei gilt für alle Agenten und Werkzeuge, die an diesem Repo arbeiten
(Claude Code, GitHub Copilot, Cursor usw.). `CLAUDE.md` verweist nur hierher.

Der Projektinhaber ist kein Entwickler. Entscheidungen und Fachbegriffe kurz und
verständlich erklären. Sprache in Oberfläche, Doku und Kommunikation: Deutsch.

## Worum es geht
Eine CT-Extension, mit der das Gemeindebüro den Prozess der erweiterten
Führungszeugnisse (FZ) für Mitarbeitende im Bereich Kinder, Jugend und Familie
(KJF) bearbeitet. Fachliche Grundlage: [docs/konzept.md](docs/konzept.md).

## Arbeitsweise

### Erst besprechen, dann nur nach ausdrücklichem „Go“ schreiben
- Vor jeder Änderung (Code, Dateien, Umbenennungen, Commits, Pushes, Tags, Releases)
  zuerst analysieren, Rückfragen stellen und einen konkreten Vorschlag machen.
- Das gilt auch für Änderungen in CT selbst (Gruppen, Regeln, Routinen, Personendaten).
- Rückfragen einzeln stellen, nicht als großen Block.
- Erst schreiben, wenn der Nutzer ausdrücklich „Go“ gegeben hat. Zustimmung zu einem
  Vorschlag („gut“, „ja“, Auswahl von Optionen) ist noch kein Go, außer der Nutzer
  fordert ausdrücklich zur Umsetzung auf.
- Folgeänderungen, die bei der Umsetzung auffallen, nicht eigenmächtig mitändern,
  sondern als Vorschlag melden.

### Gemeinsames CT-Wissen (ct-skills)
- Allgemeines Wissen für CT-Projekte steht im Repo https://github.com/tihohub/ct-skills und
  wird über `.claude/settings.json` als Plugin `ct` eingebunden.
- Neue, allgemein nützliche Erkenntnisse kommen per Pull Request dorthin, mit Herkunft und
  Datum und nur nach Go des Inhabers.

### Jede Änderung als Pull Request
- Jeder Arbeitsschritt ist ein eigener, für sich funktionierender Pull Request
  gegen `main`.
- Die PR-Beschreibung erklärt in einfachen Worten, was sich ändert und wie es
  getestet wurde.
- Die automatischen Tests müssen grün sein, bevor ein PR übernommen wird.
- Wer Verhalten ändert oder ergänzt, passt die Tests in `tests/` mit an.
- Übernommen wird als ein zusammengefasster Commit („Squash“).

### Versionen und Releases
- Die aktuelle Version steht in der Datei `VERSION` (z. B. `v0.3`). Ein Release entsteht,
  wenn ein Pull Request mit geänderter `VERSION` nach `main` übernommen wird: Der
  Release-Ablauf legt dann Tag und GitHub Release an. Nicht über Dateinamen: Dateinamen
  bleiben über Versionen gleich.
- Eine neue Version wird wie jede Änderung erst vorgeschlagen und nur nach Go erhöht.
- Schema `vX.Y` mit einer Nachkommastelle (`v0.1`, `v0.2`, …, `v1.0`). Keine dritte Stelle.
- Die Versionsnummer steht nicht fest im Code. Sie wird beim Release-Build eingesetzt.
  Ohne Release zeigt die Extension „Entwicklungsversion“.
- Fertige Pakete (ZIP der Extension) werden **nie** ins Repo eingecheckt. Sie werden
  per GitHub Actions gebaut und an das Release gehängt.

## Feste Grundsätze der Extension
- Kommuniziert wird **nur** mit der CT-Instanz, in der die Extension läuft: keine Daten
  an Dritte, keine Telemetrie, kein Tracking, keine fremden Server oder CDNs.
- Die Extension nutzt die bestehende CT-Sitzung des angemeldeten Nutzers. Login-Tokens
  werden weder benötigt noch gespeichert.
- Geändert wird **nur**:
  - die Mitgliedschaft in den konfigurierten FZ-Gruppen: **aufnehmen nur in Stufe 3, 4, 4.1
    und 5**, **entfernen nur aus Stufe 2, 3, 4, 4.1 und 6** (beim Weiterschieben: erst
    aufnehmen, dann aus den Stufen mit niedrigerem Rang entfernen). In Stufe 6 (Schritt 4.2
    „nachfassen“) nimmt nur die Routine in CT auf. Stufe 1 wird nie geändert; aus Stufe 5 wird nur im
    Jahreslauf entfernt, und nur Personen aus Stufe 1, deren FZ spätestens im laufenden
    Jahr abläuft oder die kein FZ-Jahr haben (Stand in CT wird vorher neu gelesen),
  - das Personenfeld „Jahr letztes Führungszeugnis“,
  - der Mailversand an Mitglieder der FZ-Gruppen, inkl. Hochladen der Bescheinigung als
    Mail-Anhang (wie beim Schreiben einer Mail in der CT-Oberfläche),
  - die Mailvorlagen: Einträge im Ordner „Mailvorlagen“ (Kürzel `mailvorlagen`) des
    Datenspeichers der Extension in CT; dazu einmalig das Anlegen dieses Ordners,
  - das sofortige Starten der automatischen Gruppenmitgliedschaft (Regeln) der FZ- und KJF-Gruppen per
    Knopf „Starte alle autom. Gruppenmitgliedschaften“: nur Gruppen mit aktiver Regel, und zwar
    zuerst die Untergruppen der KJF-Gruppe (alle Ebenen, zur Laufzeit aus dem Gruppenbaum
    ermittelt, tiefste Ebene zuerst), dann die KJF-Gruppe selbst, dann die Gruppen der
    eingestellten Stufen in der Reihenfolge der Kette; je Gruppe `POST /dynamicgroups/<id>/refresh`
    ohne Pause, bei `runsNeeded > 0` dieselbe Gruppe erneut (höchstens 10-mal). CT antwortet erst,
    wenn die Gruppe fertig ist (in der Testinstanz gemessen am 10.12.2026). Danach lädt die
    Extension die Übersicht neu. Mit dem Inhaber abgestimmt am 08.12. und 10.12.2026. Nie
    `POST /dynamicgroups/refresh` (läuft für alle Gruppen der Instanz).
  Diese Grenzen sind zusätzlich im Code abgesichert (`schreibGruppe`, `entfernGruppe`,
  `jahreslaufGruppe`, `vorlagenPfad`, `regelGruppe` in `web/ct-daten.js`). Jede weitere ändernde Funktion muss vorher mit dem Inhaber besprochen
  werden.
- Vor jeder Änderung fragt die Extension mit den Namen der betroffenen Personen nach.
- Schreibende Anfragen schicken das CSRF-Token von CT (`/csrftoken`) mit.
- Die Bescheinigung (PDF) wird wie bei einer normalen Mail aus CT als Mail-Anhang in CT
  gespeichert. CT liefert dafür keine Datei-ID; die Extension kann den Anhang deshalb nicht
  löschen. Das ist mit dem Inhaber so abgestimmt (27.11.2026).
- Eine Person kommt erst nach Stufe 4, wenn CT den Mailversand mit „success“ bestätigt hat.
- Inhalte von Führungszeugnissen werden nie gespeichert. Festgehalten wird nur das Jahr
  und durch die Gruppe „FZ eingesehen“ die Einsichtnahme (§ 72a SGB VIII).
- Die Gruppen-IDs stehen in einer Einstellung, nicht fest im Code (TEST- und echte
  Gruppen sollen umschaltbar sein).
- Keine kostenpflichtigen Bestandteile.

## Zugriff auf CT während der Entwicklung
- **Tests in CT laufen zuerst in der Testinstanz `stami-test.church.tools`** (seit 03.12.2026),
  in der Regel mit vollen Rechten (Test-Admin). Dort dürfen Gruppen, Regeln, Routinen und
  Testpersonen frei angelegt, geändert und gelöscht werden; Go des Inhabers für den jeweiligen
  Test wie sonst auch. Die Gruppen-IDs der Testinstanz stehen in `web/einstellungen.js` unter
  `TESTINSTANZ`; läuft die Extension dort, nimmt sie automatisch diese IDs und zeigt
  „Testinstanz“. Dasselbe ZIP funktioniert also in beiden Instanzen. In der Testinstanz ersetzt
  „TEST KJF aktuelle Leiter+MA“ (16, dynamisch aus Untergruppen) die Gruppe 331; darin
  erfundene Testpersonen (Adressen `…@example.com`).
- **Echte Instanz `mainzer-stadtmission.church.tools`:** Die FZ-Gruppen „FZ Schritt 1
  erforderlich“ bis „FZ Schritt 5 eingesehen“ (IDs in `web/einstellungen.js`, Obergruppe
  „Verwaltung der Führungszeugnisse“) sind seit dem 03.12.2026 in Betrieb und enthalten echte
  Personen. Getestet wird in der Testinstanz und im Schein-CT (`tests/`). Der API-Benutzer
  schreibt in der echten Instanz nur für **gelegentliche Tests am Live-System**, jeweils nach
  ausdrücklichem Go des Inhabers für eine **einzelne, benannte Aktion**, nur mit den
  Testnutzern („Tim Admin S Schreibend“, „Tim Admin L Lesend“) als Testpersonen und mit
  anschließendem Aufräumen. Echte Personen werden dabei nie verändert.
- Andere echte Gruppen und echte Personendaten werden nie verändert. Lesen ist erlaubt, von
  echten Personen werden höchstens Anzahlen genannt, keine Namen (außer der Inhaber fragt
  ausdrücklich danach).
- Dass der API-Benutzer Rechte hat (auch weitgehende wie „Berechtigungen verwalten“), ist keine
  Erlaubnis zu schreiben. Der Inhaber entzieht sie regelmäßig.

## Bezeichnungen
- Produktname immer „CT“, nie „ChurchTools“ (auch nicht in Dateinamen).
  Ausnahme: der Firmenname „ChurchTools Innovations GmbH“ in einem Unabhängigkeitshinweis.
- Kürzel der Extension: `fuehrungszeugnis` (muss in CT beim Anlegen der Erweiterung genau
  so eingetragen werden).
- Kein „API“ im Programmnamen oder in Dateinamen.
- Projekt-Link: https://github.com/tihohub/ctfuehrungszeugnis

## Aufbau des Repos
- `docs/konzept.md` – fachliches Konzept (Gruppen, Regeln, Routinen, Rechte, Tests)
- `web/` – Quelltext der Extension:
  - `einstellungen.js` – Gruppen-IDs der Stufen, FZ-Feld, Fristen (TEST- oder echte Gruppen),
    Ordner der Mailvorlagen und Standardvorlage
  - `ct-daten.js` – einzige Stelle für Anfragen an CT, dazu die Datenaufbereitung
  - `app.js`, `index.html`, `style.css` – Oberfläche
- `tools/build_extension.py` – baut aus `web/` das ZIP für CT (Aufruf:
  `python3 tools/build_extension.py v0.2`, Ergebnis in `dist/`). Mit `--test` entsteht ein
  Test-ZIP mit eindeutiger Kennung (z. B. `v0.2-test20261127-152600`), damit der Browser
  nach dem Hochladen keine alten Dateien aus dem Zwischenspeicher nimmt. Test-ZIPs vor einem
  Release immer so bauen.
- `tests/` – automatische Tests, ausführen mit `npm install` und `npm test`:
  - `fake_ct.py` – Schein-CT mit Testdaten; ahmt die Einbettung der Extension, Lesen und
    Ändern (mit CSRF-Prüfung) nach, bewusst aber nicht die täglichen Gruppenregeln
  - `ct-daten.test.mjs` – Datenaufbereitung und Schutzfunktionen ohne Browser
  - `extension.test.mjs` – Browser-Tests der gebauten Extension (Playwright)
- `.github/workflows/tests.yml` – Tests bei jedem Pull Request
- `VERSION` – aktuelle Version; eine Änderung auf `main` startet das Release
- `.github/workflows/release.yml` – Release: automatisch bei geänderter `VERSION` auf
  `main` oder per „Run workflow“ mit Version; nur von `main`; gibt es die Version schon,
  passiert beim automatischen Start nichts; baut das ZIP und hängt es mit
  `.github/release-notes.md` an das Release

## Technische Hinweise zur CT-Extension
Übernommen aus dem Projekt https://github.com/tihohub/ctgruppenhierarchie (beobachtet,
nicht offiziell dokumentiert; Erweiterungen sind bei CT eine Beta-Funktion):
- CT übernimmt nur den INHALT der `index.html` in die eigene Seite und setzt
  `<base href>` auf die Startseite der Instanz. Deshalb alle Dateien absolut unter
  `/ccm/fuehrungszeugnis/assets/…` einbinden.
- `<style>`-Blöcke und eingebettete Skripte werden entfernt bzw. blockiert: Gestaltung
  und Programm liegen als Dateien in `assets/`.
- Alle CSS-Regeln auf den eigenen Bereich der Extension beschränken, sonst verändern sie
  die Oberfläche von CT.
- An jeden Verweis `?v=<Version>` hängen, damit nach einem Update keine alte Datei aus dem
  Zwischenspeicher des Browsers kommt.
- Funktioniert die Extension nach einem CT-Update nicht mehr, zuerst prüfen, ob CT die
  Einbettung geändert hat.
- **Mailversand mit Anhang** nutzt dieselbe ältere, nicht in der API-Beschreibung
  dokumentierte Schnittstelle wie die CT-Oberfläche (per Mitschnitt belegt, 27.11.2026):
  1. Anhang: `POST /api/files/attachments/<frei wählbare Zahl>` (Feld `files[]`), Antwort mit
     `filename`, ohne Datei-ID.
  2. Mail: `POST /?q=churchhome/ajax` mit `func: "sendEMailToPersonIds"`, `ids`, `betreff`,
     `inhalt`, `attachments` (der `filename`), `group_id`; Antwort `{status: "success"}`.
     Platzhalter `{{person.firstName}}` und `{{{person.firstName}}}` werden ersetzt.
  Nach einem CT-Update zuerst diesen Weg prüfen.
- **Datenspeicher der Extension** (in CT geprüft am 29.11.2026; Aufbau wie in der offiziellen
  Vorlage `churchtools/extension-boilerplate`): `GET /custommodules/fuehrungszeugnis` liefert die
  Modul-ID; Ordner unter `/custommodules/<id>/customdatacategories`, Einträge unter
  `…/customdatacategories/<Ordner>/customdatavalues` (je Eintrag ein Text, hier JSON
  `{name, betreff, text}`). Rechte vergibt CT im Modul „Führungszeugnisse“: „sehen“, „Kategorien
  …“ und „Daten in Kategorie …“, letztere je Ordner. Für das Gemeindebüro reichen: Modul sehen,
  Kategorien sehen und Daten sehen/erstellen/bearbeiten/löschen im Ordner „Mailvorlagen“.
- **Nicht verwenden:** Der Sammelauftrag `send-member-email` (`/bulkjobs/…/enqueue`) mit
  Betreff und Text verschickt **keine** Mail: CT verlangt dafür eine gespeicherte `emailId`
  (belegt im CT-Systemprotokoll, 27.11.2026).
