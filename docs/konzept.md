# Konzept: Führungszeugnisse in ChurchTools

Stand: 26.11.2026 · Status: **abgestimmt, Umsetzung läuft**

## 1. Ziel

Der Prozess für erweiterte Führungszeugnisse (FZ) der Mitarbeitenden im Bereich Kinder, Jugend und Familie (KJF) soll künftig

- **transparent** sein: Für jede Person ist in ChurchTools (CT) sichtbar, in welchem Schritt sie steht.
- **möglichst wenig Handarbeit** erfordern: Neue Mitarbeitende werden automatisch erkannt, Standardmails und Erinnerungen laufen automatisch.
- **mit CT-Bordmitteln** funktionieren: Gruppen, dynamische Gruppen und Routinen. Ergänzt wird das durch eine CT-Erweiterung („Extension“) als komfortable Oberfläche für das Gemeindebüro.

Grundlage ist die Abstimmung mit Annette (Gemeindebüro) am 26.11.2026.

## 2. Ausgangslage

### Anforderungen
- Ein FZ brauchen **alle ab 14 Jahren**, die im KJF-Bereich mitarbeiten und Kontakt zu Kindern haben, auch bei einmaligem Einsatz (z. B. Kinderwoche).
- Ein FZ ist **5 Jahre** gültig.
- Der Antrag ist **kostenfrei** mit einer Bescheinigung vom **EC West**. Die Bescheinigung kommt ca. 14 Tage nach der Meldung als PDF, **eine pro Person**.
- Antragsweg:
  - Mainz/RLP: online beim Bürgeramt
  - Hessen: online über das Bundesamt (Online-Ausweis nötig), sonst persönlich beim Bürgeramt
  - Bearbeitungsdauer ca. 2 Wochen
- Das **Original** geht an das Gemeindebüro. Annette sieht es ein und vermerkt „kein Eintrag“ sowie das Jahr. Danach schickt sie es per Post an den EC West. Dort wird es erfasst und vernichtet.
- Der EC West erinnert die Mitarbeitenden selbst, wenn ein FZ ausläuft.

### Probleme heute
- Annette erfährt nicht zuverlässig, wenn neue Mitarbeitende dazukommen.
- Das Nachfassen läuft über eine private Papierliste.
- Die Daten sind verstreut: Tags „Führungszeugnis 13“ bis „Führungszeugnis 26“, das Personenfeld „Jahr letztes Führungszeugnis“ (bei 36 von 67 Pflichtigen befüllt) und Bemerkungen in der Gruppe „Mitarbeiter mit Führungszeugnis“.
- In der Gruppe „Mitarbeiter mit Führungszeugnis“ sind auch ehemalige Mitarbeitende.

### Bereits vorhanden (bleibt unverändert als Archiv)
| Gruppe | ID | Art |
|---|---|---|
| Kinder Jugend und Familie – aktuelle Leiter+MA („KJF aktuell“) | 331 | dynamisch aus den Untergruppen |
| Führungszeugnis notwendig aufgrund Dienstzugehörigkeit | 2319 | dynamisch aus 331 |
| Mitarbeiter mit Führungszeugnis | 2308 | manuell |
| KJF Präventionstraining erforderlich / fällig / Frist verstrichen / gültig | 2249 / 2085 / 2264 / 2088 | Vorbild für die neue Kette |

## 3. Entscheidungen

| Thema | Entscheidung |
|---|---|
| Struktur | **Neue Gruppen**, eine pro Prozessschritt (wie beim Präventionstraining). Die alten Gruppen bleiben vorerst als Archiv. |
| Gesamtbestand | Stufe 1 „FZ erforderlich“ enthält **immer** alle Pflichtigen. Die Stufen 2–5 bilden den Prozessschritt ab. |
| Prozessstufen | In den Stufen 2–5 ist jede Person in **genau einer** Gruppe. |
| Ausscheiden | Wer aus „KJF aktuell“ ausscheidet, wird aus allen FZ-Gruppen entfernt. |
| Datum | Gespeichert wird nur das **Jahr** im vorhandenen Personenfeld „Jahr letztes Führungszeugnis“. |
| Jahreslauf | Einmal im Jahr an einem **Montag Mitte Januar**, zusammen mit dem Präventionstraining (mit Marius abgestimmt). Zeugnisse, die im laufenden Jahr ablaufen, werden vorgezogen. |
| Altersgrenze 14 | Die Regel von Stufe 1 filtert die Mitglieder von 331 mit **„Geburtsdatum ist früher als heute vor 14 Jahren“**. CT prüft das bei jedem Regellauf, also täglich: Wer 14 wird, kommt am nächsten Tag in Stufe 1 und damit in „fällig“ (abgestimmt am 03.12.2026). Gespeichert wird das als `person.birthday < "-14 years"`. **Achtung:** Personen ohne Geburtsdatum erfüllen die Bedingung nicht und landen nicht in Stufe 1. |
| Mailtext | **Ein** Text für alle, mit Hinweisen für RLP **und** Hessen sowie dem Hinweis, dass auch der EC West an die Erneuerung erinnert. |
| Bescheinigung | Die Extension verschickt die Mail **mit dem passenden PDF**. Annette wählt das PDF aus. |

## 4. Prozess im Überblick

```mermaid
flowchart LR
    KJF["KJF aktuell (331)"] -->|automatisch| S1["1 · FZ erforderlich<br/>(Gesamtbestand)"]
    S1 -->|automatisch, wenn in keiner Stufe 2–5| S2["2 · FZ fällig"]
    S2 -->|Annette: bei EC West gemeldet| S3["3 · FZ bei EC West gemeldet"]
    S3 -->|Annette: PDF + Mail über Extension| S4["4 · FZ Bescheinigung an MA gesendet"]
    S4 -->|Annette: MA hat Antrag bestätigt| S41["4.1 · FZ wurde beantragt"]
    S4 -->|Routine: nach 2 Erinnerungen ohne Reaktion| S6["6 · FZ nachfassen"]
    S6 -->|Annette: MA hat Antrag bestätigt| S41
    S4 -->|Annette: Original eingesehen, Jahr eingetragen| S5["5 · FZ eingesehen"]
    S41 -->|Annette: Original eingesehen, Jahr eingetragen| S5
    S6 -->|Annette: Original eingesehen, Jahr eingetragen| S5
    S5 -->|Jahreslauf im Januar: Jahr ≤ aktuelles Jahr − 5| S2
```

## 5. Gruppen

Alle Gruppen heißen **„FZ Schritt <Nummer> …“**, die Nummer entspricht dem Schritt in der Extension. Gruppentyp und Sichtbarkeit wie bei den Präventionsgruppen: versteckt, nur für Berechtigte sichtbar.

| Stufe | Gruppe | Befüllung | Entfernung |
|---|---|---|---|
| 1 | **FZ Schritt 1 erforderlich** (2392) | dynamisch: Mitglied in 331 „Kinder Jugend und Familie – aktuelle Leiter+MA“ **und** Geburtsdatum früher als „heute vor 14 Jahren“ (siehe 3, Altersgrenze) | dynamisch: nicht mehr in 331 oder noch nicht 14 |
| 2 | **FZ Schritt 2 fällig** (2419) | dynamisch: in Stufe 1 **und nicht** in Stufe 3, 4, 4.1, 4.2 oder 5 | dynamisch: sobald die Bedingung nicht mehr erfüllt ist |
| 3 | **FZ Schritt 3 bei EC West gemeldet** (2398) | manuell (Annette bzw. Extension) | dynamisch: wenn in Stufe 4, 4.1, 4.2 oder 5 **oder** nicht mehr in Stufe 1 |
| 4 | **FZ Schritt 4 Bescheinigung gesendet** (2434) | manuell (Extension nach Mailversand) | dynamisch: wenn in Stufe 4.1 oder 5 **oder** nicht mehr in Stufe 1 |
| 4.1 | **FZ Schritt 4.1 beantragt** (2428) | manuell (Extension: „Antrag gestellt“, wenn der MA den Antrag bestätigt hat) | dynamisch: wenn in Stufe 5 **oder** nicht mehr in Stufe 1 |
| 4.2 | **FZ Schritt 4.2 nachfassen** (2425) | Routine in Stufe 4 nach der 2. Erinnerung (die Person bleibt zusätzlich in Stufe 4) | dynamisch: wenn in Stufe 4.1 oder 5 **oder** nicht mehr in Stufe 1 |
| 5 | **FZ Schritt 5 eingesehen** (2431) | manuell (Annette bzw. Extension) | dynamisch: nicht mehr in Stufe 1; im Jahreslauf über die Extension |

Die Gruppen sind die früheren TEST-Gruppen, am 03.12.2026 umbenannt (IDs unverändert). Die Extension zeigt dieselben Nummern wie die Gruppennamen („Schritt 4.1 · beantragt“). Intern heißt Stufe 4.2 in der Extension weiterhin `6`. Steht jemand in 4 und 4.2, zeigt die Extension „4.2 nachfassen“.

Technische Hinweise zu den Gruppenregeln (automatische Mitgliedschaft):
- Das automatische Entfernen in den Stufen 3–5 nutzt dasselbe Muster wie die bestehende Gruppe „KJF Präventionstraining Frist verstrichen“ (2264). Die Gruppe ist dynamisch, entfernt aber nur vorhandene Mitglieder, auf die die Regel zutrifft, und fügt niemanden hinzu.
- **„Nicht in Gruppe X“ muss ein eigener Block „Mitgliedschaft in einer Gruppe“ sein, der als Ganzes negiert wird.** Eine negierte Zeile *innerhalb* eines Blocks wirkt nicht: Der Block fragt „gibt es eine Mitgliedschaft, die alle Zeilen erfüllt?“, und die Mitgliedschaft in Stufe 1 erfüllt „nicht Stufe 3/4/5“ immer.
- „Oder“-Bedingungen (z. B. Stufe 3: „in Stufe 4 **oder** in Stufe 5 **oder nicht** in Stufe 1“) sind ebenfalls eigene Blöcke, verbunden mit „oder“.
- **Ein verneinter Block braucht in der gespeicherten Regel das Kennzeichen `groupmembership`** (`"! dterm": [{"title": "Mitgliedschaft in einer Gruppe", "stereotype": ["groupmembership"]}, …]`). Fehlt es, wirkt das „nicht“ trotz richtiger Anzeige in der Oberfläche wie an einer Zeile, und die Gruppe entfernt alle Mitglieder. Am 02.12.2026 bei TEST 3, 4, 4.1 und 6 gefunden (belegt über das CT-Protokoll und einen Kettentest), über die Schnittstelle nachgerüstet und mit einem zweiten Kettentest bestätigt. Beim Anlegen der echten Gruppen die Regeln deshalb lesend prüfen lassen (`GET /dynamicgroups/{id}/ruleset`, braucht „Berechtigungen verwalten“).
- **Regeln zum Testen sofort ausführen:** je Gruppe `POST /dynamicgroups/{id}/refresh`, in der Reihenfolge der Kette (ebenfalls „Berechtigungen verwalten“). Nicht den Lauf für alle Gruppen der Instanz verwenden.
- **Die Regeln laufen nur einmal täglich** von selbst, zu einem Zeitpunkt, den CT bestimmt. Ein Admin kann sie in jeder Gruppe jederzeit von Hand auslösen. Ohne Auslösen dauert es also bis zu einem Tag, bis neue Mitarbeitende in Stufe 1/2 erscheinen oder jemand aus einer Stufe herausfällt.
- Damit beim Weiterschieben niemand bis zum nächsten Lauf in zwei Stufen steht, entfernt die Extension die Person sofort aus der bisherigen Stufe (siehe 8.2). Die Regeln bleiben als Sicherheitsnetz, etwa wenn direkt in CT verschoben wird.

## 6. Personenfeld

- **„Jahr letztes Führungszeugnis“** (`jahr_letztes_f_hrungszeugnis`) existiert bereits. Annette trägt das **Ausstellungsjahr** ein, wenn sie das Original eingesehen hat.
- „Kein Eintrag vorhanden“ wird nicht gesondert gespeichert. Die Aufnahme in Stufe 5 bedeutet: eingesehen, ohne relevanten Eintrag. Hat jemand einen relevanten Eintrag, ist das ein Einzelfall außerhalb des Tools.
- Sichtbarkeit des Feldes: nur für Gemeindebüro und Bereichsleitung KJF (prüfen und ggf. einschränken).

## 7. Routinen (CT-Bordmittel)

| Gruppe | Auslöser | Schritte |
|---|---|---|
| 2 · FZ fällig | Person wird aufgenommen | **Folgeaufgabe** für Annette: „Bei EC West melden: {Name}“. Sie erledigt sich automatisch, sobald die Person in Stufe 3 ist. |
| 4 · Bescheinigung an MA gesendet | Person wird aufgenommen | **Wiederholen 2×**: Warten 28 Tage → Erinnerungsmail an die Person; danach **Aufnahme in Stufe 6** „FZ nachfassen“. Verlässt die Person Stufe 4 (z. B. „Antrag gestellt“), endet die Routine: Ihr Lauf wird sofort beendet (in CT belegt am 03.12.2026). |
| 5 · FZ eingesehen | Person wird aufgenommen | **Danke-Mail**: „Dein Führungszeugnis ist dokumentiert“ |

Die erste Mail in Stufe 4 (mit PDF) verschickt die **Extension**, nicht die Routine. Routinen können keine personenbezogenen Anhänge auswählen.

Benachrichtigung an Annette bei neuen Mitarbeitenden: über die Folgeaufgabe in Stufe 2. **Zu prüfen:** Benachrichtigt CT die verantwortliche Person bei neuen Folgeaufgaben per Mail? Wenn nicht, wird Annette Leiterin von Stufe 2 und aktiviert „Über neue Teilnehmer informieren“.

## 8. Extension „FZ-Übersicht“

Die Extension läuft **in CT** (Kürzel `fuehrungszeugnis`, technischer Aufbau wie bei der Extension „CT Gruppenhierarchie“) mit den Rechten der angemeldeten Person (Annette). Sie braucht keinen eigenen Server, keine externen Dienste und kein Tracking. Annette muss sie nicht benutzen: Alles geht auch direkt in den Gruppen. Die Extension macht es aber einfacher.

### 8.1 Übersicht
- Tabelle aller Personen aus Stufe 1 mit Name, KJF-Bereich (z. B. Jungschar), aktueller Stufe, **seit wann** in dieser Stufe, Jahr letztes FZ und „gültig bis“
- Filter: Stufe · „wartet länger als 4 Wochen“ · „läuft dieses Jahr ab“ · „ohne Jahr“
- Zähler pro Stufe (z. B. „5 fällig · 3 gemeldet · 7 verschickt · 52 eingesehen“)

### 8.2 Aktionen
| Aktion | Wirkung in CT |
|---|---|
| **Bei EC West gemeldet** (auch für mehrere Personen auf einmal) | Person in Stufe 3 aufnehmen → aus Stufe 2 entfernen |
| **Bescheinigung senden** | PDF auswählen → Mail mit Anhang über CT senden → Person in Stufe 4 aufnehmen → aus Stufe 2/3 entfernen → PDF in CT wieder löschen |
| **Erneut senden** | wie oben, ohne Stufenwechsel |
| **Antrag gestellt** (aus Stufe 4 oder 6) | Person in Stufe 4.1 aufnehmen → aus Stufe 4 und 6 entfernen; damit enden die Erinnerungen |
| **FZ eingesehen** (aus jedem Schritt vor Stufe 5, seit 10.12.2026; vorher nur aus Stufe 4, 4.1 oder 6) | Jahr abfragen (Vorschlag: aktuelles Jahr) → Personenfeld setzen → Person in Stufe 5 aufnehmen → aus Stufe 2, 3, 4, 4.1 und 6 entfernen, soweit die Person dort steht |

Grundregel beim Weiterschieben: **zuerst** in die neue Stufe aufnehmen, **dann** aus den niedrigeren Stufen entfernen. Scheitert das Aufnehmen, ändert sich nichts. Scheitert nur das Entfernen, ist die Person trotzdem weitergeschoben; die Extension meldet es, und der tägliche Lauf räumt auf. Aus Stufe 1 wird nie entfernt, aus Stufe 5 nur im Jahreslauf (8.3).

### 8.3 Jahreslauf (Januar)
1. Knopf **„Jahreslauf“**: Die Extension listet alle aus Stufe 5 (und Stufe 1) mit *Jahr letztes FZ ≤ aktuelles Jahr − 5*. Das sind die Zeugnisse, die spätestens im laufenden Jahr ablaufen. Sie sind vorausgewählt.
2. Personen in Stufe 5 **ohne** eingetragenes Jahr stehen ebenfalls in der Liste, sind aber nicht vorausgewählt; Annette entscheidet einzeln.
3. Der Jahreslauf ist jederzeit möglich; außerhalb von Januar zeigt die Extension einen Hinweis.
4. Annette prüft die Liste und bestätigt (Rückfrage mit Namen). Die Extension liest den Stand in CT neu und entfernt nur Personen, die die Bedingung dann noch erfüllen.
5. Die Personen werden aus Stufe 5 entfernt und landen automatisch in Stufe 2 („fällig“), spätestens beim nächsten täglichen Lauf; die Extension zeigt sie sofort als fällig. Damit startet die normale Kette. Das FZ-Jahr bleibt stehen, bis das neue Zeugnis eingesehen ist.

### 8.4 Übernahme der Altdaten (einmalig) – erledigt am 03.12.2026
- Mit v0.6 über die Ansicht „Altdaten“ der Extension: Für jede Person aus Stufe 1/2 wurde das neueste Jahr aus Personenfeld, Tags „Führungszeugnis 13“ bis „26“ und den Bemerkungen in „Mitarbeiter mit Führungszeugnis“ vorgeschlagen und nach Bestätigung eingetragen; gültige kamen nach Stufe 5.
- Ergebnis: 65 Personen in Stufe 1, davon **62 in Stufe 5 „eingesehen“** und **3 in Stufe 2 „fällig“** (kein Jahr gefunden). Eine Person fehlte wegen eines fehlenden Geburtsdatums.
- Die Ansicht wurde danach mit v0.7 wieder entfernt; der Code steht im Repo-Verlauf (PR #27).

### 8.5 Datenschutz-Hilfe
- Liste „ausgeschieden“: Personen, die nicht mehr in Stufe 1 sind, aber noch ein FZ-Jahr eingetragen haben. Nach 3 Monaten schlägt die Extension vor, das Feld zu leeren.

### 8.6 Mailvorlage
- Ein Text für alle mit:
  - Platzhaltern (Vorname)
  - Antragslinks für RLP und Hessen mit Kurzanleitung
  - Hinweis zur Erinnerung vom EC West
  - Rücksendeadresse für das Original
- Der Text wird in der Extension gepflegt, damit Annette ihn selbst anpassen kann. Der genaue Wortlaut wird mit Annette abgestimmt.

## 9. Rechte

| Wer | Braucht |
|---|---|
| **Annette** | alle FZ-Gruppen sehen; **„Teilnehmer dieser Gruppe bearbeiten“** (`edit group memberships of group`) für die Stufen **2, 3, 4, 4.1, 5 und 6** (Stufe 2 und 6 zum sofortigen Entfernen beim Weiterschieben); Personenfeld „Jahr letztes FZ“ sehen und bearbeiten; Mails an Gruppenmitglieder senden; Dateien hochladen; Extension nutzen |
| **Tim (Admin)** | einmalige Einrichtung der Gruppen, Regeln und Routinen |
| **API-Benutzer „Tim Admin Schreibend“** | für Entwicklung und Tests: Lesen; Schreiben **nur** in den TEST-Gruppen 0–5 (`edit group memberships of group`). Keine globalen Rechte wie „Gruppenteilnehmer bearbeiten“, „Teilnehmer aller Gruppen eines Gruppentyps bearbeiten“ oder „Berechtigungen verwalten“. |

Getestet am 26.11.2026: Das gruppenbezogene Recht „Teilnehmer dieser Gruppe bearbeiten“ reicht, um Mitglieder per API aufzunehmen und zu entfernen. „Gruppe bearbeiten“ allein reicht nicht (am 27.11.2026 bei TEST 2 erneut bestätigt).

Das Personenfeld „Jahr letztes FZ“ hat Sicherheitsstufe 3. Wer es per Extension setzen soll, braucht das Bearbeitungsrecht für Personendaten mindestens dieser Stufe.

## 10. Offene Punkte

1. ~~**Altersgrenze 14**~~ – entschieden (siehe 3 und 8.3).
2. **Benachrichtigung an Annette:** Folgeaufgabe oder Leiterbenachrichtigung (siehe 7), testen.
3. ~~**Erinnerungen**~~ – entschieden und getestet: alle 28 Tage, höchstens 2 Erinnerungen, danach „FZ nachfassen“ (Stufe 6); die Routine endet, sobald die Person Stufe 4 verlässt (03.12.2026).
4. **Mailtexte** mit Annette formulieren: Bescheinigung, Erinnerung, Danke.
5. **Mail mit Anhang über die API** testen (CT-Aktion `send-member-email` mit `attachmentIds`). Außerdem prüfen, ob schreibende Anfragen aus der CT-Sitzung ein CSRF-Token brauchen.
6. **Präventionstraining:** Später prüfen, ob die Extension auch dessen Stufen anzeigt (gemeinsamer Januar-Lauf).

## 11. Einführung und Test

**Testinstanz `stami-test.church.tools`** (aufgebaut am 03.12.2026 über die Schnittstelle, wie die echte Instanz):
- Personenfeld „Jahr letztes Führungszeugnis“ (Zahl, Sicherheitsstufe 3).
- „Verwaltung der Führungszeugnisse“ mit den 7 Gruppen „FZ Schritt 1 erforderlich“ (49) bis „FZ Schritt 5 eingesehen“ (67); Regeln wie in der echten Instanz, Quelle für Schritt 1 ist „TEST KJF aktuelle Leiter+MA“ (16), wie 331 dynamisch aus den Untergruppen „TEST Jungschar-MA“ (73), „TEST Kindergottesdienst-MA“ (70), „TEST Kinderwoche 2025-MA“ (79, archiviert) und „TEST Kinderwoche 2026-MA“ (76). Bis 08.12.2026 war es die manuelle Gruppe „TEST KJF Mitarbeitende für FZ“ (46, gelöscht). Automatische Mitgliedschaft seit 08.12.2026 auf „aktiv“ wie in der echten Instanz (Regeln am 08.12.2026 verglichen: identisch); zum Testen ohne Warten lassen sich die Regeln zusätzlich von Hand auslösen.
- Routinen: Erinnerungen in Schritt 4 (2× 28 Tage, danach Schritt 4.2), Danke-Mail in Schritt 5.
- Testpersonen (erfunden, `…@example.com`): Anna (FZ 2024), Ben (FZ 2019), Clara (ohne FZ), David (13 Jahre), Emil (ohne Geburtsdatum), Fiona (seit gestern 14). Belegt: Schritt 1 enthält Anna, Ben, Clara und Fiona – David und Emil nicht (Altersregel). Seit 08.12.2026 sind sie Mitarbeiter in Jungschar (Anna, Ben), Kindergottesdienst (Clara, David) und Kinderwoche 2026 (Emil, Fiona).
- Die Testpersonen des Präventionstrainings („Test-Aktuell“ usw.) haben seit 08.12.2026 Geburtsdaten und stehen über 16 ebenfalls in Schritt 1.


1. **Testgruppen anlegen** ✅ (26.11.2026). Die Routinen sind zunächst ausgeschaltet.

   | Gruppe | ID | Rolle im Test |
   |---|---|---|
   | TEST 0 KJF aktuell | 2410 | manuell, ersetzt „KJF aktuell“ (331), enthält die Testpersonen |
   | TEST 1 KJF FZ erforderlich | 2392 | dynamisch aus TEST 0 |
   | TEST 2 KJF FZ fällig | 2419 | dynamisch (ersetzt die archivierte Gruppe 2395, deren Regel falsch aufgebaut war) |
   | TEST 3 KJF FZ bei EC West gemeldet | 2398 | manuell, entfernt dynamisch |
   | TEST 4 KJF FZ Bescheinigung an MA gesendet | 2434 | manuell, entfernt dynamisch (ersetzt 2401, am 02.12.2026 neu angelegt) |
   | TEST 4.1 FZ wurde beantragt | 2428 | manuell, entfernt dynamisch |
   | TEST 6 FZ nachfassen | 2425 | durch Routine in TEST 4, entfernt dynamisch |
   | TEST 5 KJF FZ eingesehen | 2431 | manuell, entfernt dynamisch (ersetzt 2404, am 02.12.2026 neu angelegt) |

   Am 03.12.2026 wurden diese Gruppen in die endgültigen Namen „FZ Schritt 1 erforderlich“ bis „FZ Schritt 5 eingesehen“ umbenannt (siehe 5); ihre automatische Mitgliedschaft steht bis zum Start auf „manuell“. TEST 0 entfällt, Stufe 1 zieht künftig aus 331.

   Die dynamischen Regeln entsprechen Abschnitt 5, nur mit TEST 0 statt 331.

   **Test der Gruppenkette ✅ (27.11.2026)** mit einer Testperson, jeweils mit manuellem Auslösen der Regeln:

   | Schritt | Ergebnis |
   |---|---|
   | neu in TEST 0 → in TEST 1 und TEST 2 („fällig“) | ✅ |
   | in TEST 3 aufgenommen → aus TEST 2 entfernt | ✅ |
   | in TEST 4 aufgenommen → aus TEST 3 entfernt | ✅ |
   | in TEST 5 aufgenommen → aus TEST 4 entfernt | ✅ |
   | aus TEST 0 entfernt → aus TEST 1 und TEST 5 entfernt | ✅ |
   | wieder in TEST 0 → wieder in TEST 1 und TEST 2 | ✅ |
2. **Extension entwickeln** und gegen die Testgruppen testen: Übersicht, Stufenwechsel, Mailversand mit PDF an eine eigene Testadresse.
3. **Routinen einzeln einschalten** und testen.
4. **Echte Gruppen anlegen.** Die Routine in Stufe 2 bleibt **ausgeschaltet**.
5. **Altdaten übernehmen** (8.4). Erst danach ist Stufe 2 klein und aussagekräftig. **Während der Übernahme muss die Danke-Mail-Routine in Stufe 5 ausgeschaltet sein**, sonst bekommen alle übernommenen Personen auf einmal eine Danke-Mail.
6. **Routinen aktivieren** und mit Annette den ersten echten Fall begleiten.
7. **Jahreslauf** im Januar mit der Extension, alternativ noch nach dem bisherigen Verfahren.
8. Nach einer Übergangszeit die alten Gruppen 2308 und 2319 archivieren und die Tags „Führungszeugnis XX“ entfernen.
