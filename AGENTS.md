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

### Jede Änderung als Pull Request
- Jeder Arbeitsschritt ist ein eigener, für sich funktionierender Pull Request
  gegen `main`.
- Die PR-Beschreibung erklärt in einfachen Worten, was sich ändert und wie es
  getestet wurde.
- Die automatischen Tests müssen grün sein, bevor ein PR übernommen wird.
- Wer Verhalten ändert oder ergänzt, passt die Tests in `tests/` mit an.
- Übernommen wird als ein zusammengefasster Commit („Squash“).

### Versionen und Releases
- Versionen werden **nur** über Git-Tags und GitHub Releases verwaltet, **nicht** über
  Dateinamen. Dateinamen bleiben über Versionen gleich.
- Schema `vX.Y` mit einer Nachkommastelle (`v0.1`, `v0.2`, …, `v1.0`). Keine dritte Stelle.
- Die Versionsnummer steht nicht fest im Code. Sie wird beim Release-Build aus dem
  Tag eingesetzt. Ohne Release zeigt die Extension „Entwicklungsversion“.
- Fertige Pakete (ZIP der Extension) werden **nie** ins Repo eingecheckt. Sie werden
  per GitHub Actions gebaut und an das Release gehängt.

## Feste Grundsätze der Extension
- Kommuniziert wird **nur** mit der CT-Instanz, in der die Extension läuft: keine Daten
  an Dritte, keine Telemetrie, kein Tracking, keine fremden Server oder CDNs.
- Die Extension nutzt die bestehende CT-Sitzung des angemeldeten Nutzers. Login-Tokens
  werden weder benötigt noch gespeichert.
- Geschrieben wird **nur**:
  - in die konfigurierten FZ-Gruppen (Stufen 3–5: Mitglieder aufnehmen und entfernen),
  - in das Personenfeld „Jahr letztes Führungszeugnis“,
  - über den Mailversand an Mitglieder der FZ-Gruppen (inkl. Anhang der Bescheinigung).
  Jede weitere schreibende Funktion muss vorher mit dem Inhaber besprochen werden.
- Hochgeladene Bescheinigungen (PDF) werden nach dem Versand in CT wieder gelöscht.
- Inhalte von Führungszeugnissen werden nie gespeichert. Festgehalten wird nur das Jahr
  und durch die Gruppe „FZ eingesehen“ die Einsichtnahme (§ 72a SGB VIII).
- Die Gruppen-IDs stehen in einer Einstellung, nicht fest im Code (TEST- und echte
  Gruppen sollen umschaltbar sein).
- Keine kostenpflichtigen Bestandteile.

## Zugriff auf CT während der Entwicklung
- Für Tests gibt es die Gruppen „TEST 0 KJF aktuell“ bis „TEST 5 KJF FZ eingesehen“.
- Der API-Benutzer der Entwicklungsumgebung darf nur in diesen TEST-Gruppen schreiben.
  Schreibende Anfragen an CT nur an TEST-Gruppen und nur nach Go des Inhabers; echte
  Gruppen und echte Personendaten werden nie verändert.
- Beim Testen möglichst den API-Benutzer selbst als Testperson verwenden und danach
  aufräumen.

## Bezeichnungen
- Produktname immer „CT“, nie „ChurchTools“ (auch nicht in Dateinamen).
  Ausnahme: der Firmenname „ChurchTools Innovations GmbH“ in einem Unabhängigkeitshinweis.
- Kürzel der Extension: `fuehrungszeugnis` (muss in CT beim Anlegen der Erweiterung genau
  so eingetragen werden).
- Kein „API“ im Programmnamen oder in Dateinamen.
- Projekt-Link: https://github.com/tihohub/ctfuehrungszeugnis

## Aufbau des Repos
- `docs/` – Konzept und weitere Dokumentation
- `web/` – Oberfläche (`index.html`, `style.css`, `app.js`) und CT-Zugriff
  (`ct-daten.js`, einzige Stelle für Anfragen an CT)
- `tools/` – Build-Skripte, u. a. das ZIP der Extension
- `tests/` – Schein-CT mit Testdaten und Browser-Tests
- `.github/workflows/` – Tests bei jedem Pull Request, Release-Bau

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
