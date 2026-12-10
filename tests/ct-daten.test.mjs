// Tests der Datenaufbereitung (ohne Browser und ohne CT)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// einstellungen.js und ct-daten.js sind normale Browser-Skripte; hier werden sie ohne Browser
// ausgewertet und ihre Funktionen herausgereicht.
const code = ["web/einstellungen.js", "web/ct-daten.js"]
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");
const { EINSTELLUNGEN, aufbereiten, zaehlen, filtern, fzJahrLesen, aktionMoeglich, schreibGruppe, entfernGruppe, mailVorschau } =
  new Function(
    code +
      "\nreturn { EINSTELLUNGEN, aufbereiten, zaehlen, filtern, fzJahrLesen, aktionMoeglich, schreibGruppe, entfernGruppe, mailVorschau };",
  )();

const E = EINSTELLUNGEN;
const HEUTE = "2027-01-18";

function m(personId, seit, vorname = "V" + personId, nachname = "N" + personId) {
  return {
    personId,
    groupMemberStatus: "active",
    memberStartDate: seit,
    person: { frontendUrl: "/p/" + personId, domainAttributes: { firstName: vorname, lastName: nachname } },
  };
}
const p = (id, fz) => ({ id, firstName: "V" + id, lastName: "N" + id, [E.fzFeld]: fz });

test("FZ-Jahr: Zahl, Text, zweistellig, leer, unsinnig", () => {
  assert.equal(fzJahrLesen(2023), 2023);
  assert.equal(fzJahrLesen("2023"), 2023);
  assert.equal(fzJahrLesen("22"), 2022);
  assert.equal(fzJahrLesen(null), null);
  assert.equal(fzJahrLesen(""), null);
  assert.equal(fzJahrLesen("abc"), null);
  assert.equal(fzJahrLesen(1850), null);
});

test("Stufe, seit, Tage und Gültigkeit", () => {
  const z = aufbereiten(
    E,
    { 1: [m(1, "2020-01-01")], 2: [], 3: [m(1, "2026-12-19")], 4: [], 5: [] },
    [p(1, 2021)],
    HEUTE,
  );
  assert.equal(z.length, 1);
  assert.equal(z[0].stufe, 3);
  assert.equal(z[0].seit, "2026-12-19");
  assert.equal(z[0].tage, 30);
  assert.equal(z[0].wartetLange, true); // 30 > 28 Tage in Stufe 3
  assert.equal(z[0].gueltigBis, 2026);
  assert.equal(z[0].laeuftAb, true);
  assert.equal(z[0].abgelaufen, true);
  assert.deepEqual(z[0].hinweise, []);
});

test("läuft dieses Jahr ab, aber noch nicht abgelaufen", () => {
  const z = aufbereiten(E, { 1: [m(1, "2020-01-01")], 5: [m(1, "2022-03-01")] }, [p(1, 2022)], HEUTE);
  assert.equal(z[0].gueltigBis, 2027);
  assert.equal(z[0].laeuftAb, true);
  assert.equal(z[0].abgelaufen, false);
});

test("wartet lange nur in Stufe 3 und 4", () => {
  const z = aufbereiten(E, { 1: [m(1, "2020-01-01")], 2: [m(1, "2026-01-01")] }, [p(1, null)], HEUTE);
  assert.equal(z[0].wartetLange, false);
  assert.equal(z[0].ohneJahr, true);
});

test("Hinweise: mehrere Schritte, nicht in Stufe 1; nur Stufe 1 wird als „fällig“ angezeigt", () => {
  const z = aufbereiten(
    E,
    { 1: [m(1, "2020-01-01"), m(3, "2020-01-01")], 3: [m(1, "2027-01-10")], 4: [m(1, "2027-01-15")], 5: [m(2, "2025-01-01")] },
    [p(1, null), p(2, 2025), p(3, null)],
    HEUTE,
  );
  const nach = Object.fromEntries(z.map((r) => [r.personId, r]));
  assert.equal(nach[1].stufe, 4); // höchste Stufe gilt als aktuell
  assert.match(nach[1].hinweise.join(), /mehreren Schritten: 3, 4/);
  assert.match(nach[2].hinweise.join(), /nicht in „Schritt 1 erforderlich“/);
  assert.equal(nach[3].stufe, null);
  assert.equal(nach[3].anzeigeStufe, 2); // nur in Stufe 1 → als „fällig“ angezeigt
  assert.equal(nach[3].wartetAufLauf, true);
  assert.equal(nach[1].wartetAufLauf, false);
  assert.equal(nach[2].anzeigeStufe, 5);
  // Sortierung nach angezeigtem Schritt
  assert.deepEqual(z.map((r) => r.personId), [3, 1, 2]);
});

test("nur aktive Mitgliedschaften zählen", () => {
  const anfrage = { ...m(2, "2027-01-01"), groupMemberStatus: "requested" };
  const z = aufbereiten(E, { 1: [m(1, "2020-01-01"), anfrage] }, [p(1, null), p(2, null)], HEUTE);
  assert.deepEqual(z.map((r) => r.personId), [1]);
});

test("Zähler und Filter", () => {
  const z = aufbereiten(
    E,
    { 1: [m(1, "x"), m(2, "x"), m(3, "x")], 2: [m(1, "2027-01-17")], 5: [m(2, "2022-01-01")] },
    [p(1, null), p(2, 2022), p(3, null)],
    HEUTE,
  );
  assert.deepEqual(zaehlen(E, z), { gesamt: 3, 2: 2, 3: 0, 4: 0, 41: 0, 6: 0, 5: 1 }); // Person 3 zählt zu „fällig“
  const f = { stufe: "alle", wartetLange: false, laeuftAb: false, ohneJahr: false, suche: "" };
  assert.equal(filtern(z, f).length, 3);
  assert.deepEqual(filtern(z, { ...f, stufe: "5" }).map((r) => r.personId), [2]);
  assert.deepEqual(filtern(z, { ...f, stufe: "2" }).map((r) => r.personId).sort(), [1, 3]);
  assert.deepEqual(filtern(z, { ...f, laeuftAb: true }).map((r) => r.personId), [2]);
  assert.deepEqual(filtern(z, { ...f, ohneJahr: true }).map((r) => r.personId).sort(), [1, 3]);
  assert.deepEqual(filtern(z, { ...f, suche: "n3" }).map((r) => r.personId), [3]);
});

test("Aktionen: wer kann gemeldet bzw. eingesehen werden", () => {
  const r = (stufe, inStufe1 = true) => ({ stufe, inStufe1 });
  assert.equal(aktionMoeglich("gemeldet", r(2)), true);
  assert.equal(aktionMoeglich("gemeldet", r(null)), true);
  assert.equal(aktionMoeglich("gemeldet", r(3)), false);
  assert.equal(aktionMoeglich("gemeldet", r(5)), false);
  assert.equal(aktionMoeglich("eingesehen", r(4)), true);
  assert.equal(aktionMoeglich("eingesehen", r(2)), false); // nur aus Schritt 3
  assert.equal(aktionMoeglich("eingesehen", r(3)), false);
  assert.equal(aktionMoeglich("eingesehen", r(5)), false);
  assert.equal(aktionMoeglich("eingesehen", r(null)), false);
  assert.equal(aktionMoeglich("eingesehen", r(4, false)), false);
  assert.equal(aktionMoeglich("unbekannt", r(2)), false);
});

test("Schutz: geschrieben wird nur in die Gruppen der Stufen 3–5", () => {
  assert.equal(schreibGruppe(E, 3), 2398);
  assert.equal(schreibGruppe(E, 5), 2431);
  assert.throws(() => schreibGruppe(E, 1), /nicht geschrieben/);
  assert.throws(() => schreibGruppe(E, 2), /nicht geschrieben/);
});

test("Schutz: entfernt wird nur aus den Gruppen der Stufen 2–4", () => {
  assert.equal(entfernGruppe(E, 2), 2419);
  assert.equal(entfernGruppe(E, 4), 2434);
  assert.throws(() => entfernGruppe(E, 1), /nicht entfernt/);
  assert.throws(() => entfernGruppe(E, 5), /nicht entfernt/);
});

test("Zeilen kennen alle Stufen der Person", () => {
  const z = aufbereiten(E, { 1: [m(1, "2020-01-01")], 3: [m(1, "2027-01-10")], 4: [m(1, "2027-01-15")] }, [p(1, null)], HEUTE);
  assert.deepEqual(z[0].stufenListe, [3, 4]);
});

test("Bescheinigung: nur für Personen in Stufe 3", () => {
  assert.equal(aktionMoeglich("bescheinigung", { stufe: 3, inStufe1: true }), true);
  assert.equal(aktionMoeglich("bescheinigung", { stufe: 2, inStufe1: true }), false);
  assert.equal(aktionMoeglich("bescheinigung", { stufe: 3, inStufe1: false }), false);
});

test("Mailvorschau: Vorname eingesetzt und gegen HTML geschützt", () => {
  const v = E.standardVorlage;
  assert.match(mailVorschau(v, "Anna"), /^<p>Liebe\(r\) Anna,/);
  assert.match(mailVorschau(v, "<b>X</b>"), /&#60;b&#62;X/);
  assert.doesNotMatch(mailVorschau(v, "Anna"), /\{\{\{|\{Vorname\}/);
});

test("Vorlagentext → HTML: Absätze, Zeilenumbrüche, Aufzählung, Platzhalter, Schutz", () => {
  const { textZuHtml, vorlageZuMail } = new Function(code + "\nreturn { textZuHtml, vorlageZuMail };")();
  assert.equal(
    textZuHtml("Hallo {Vorname},\n\nZeile 1\nZeile 2\n\n- a\n- b <x>\n\n\nEnde"),
    "<p>Hallo {{{person.firstName}}},</p>\n<p>Zeile 1<br />Zeile 2</p>\n<ul><li>a</li><li>b &#60;x&#62;</li></ul>\n<p>Ende</p>",
  );
  assert.equal(textZuHtml("a\r\n\r\nb"), "<p>a</p>\n<p>b</p>");
  // Aufzählung direkt unter einer Zeile, ohne Leerzeile dazwischen
  assert.equal(textZuHtml("So geht es:\n- eins\n- zwei\nDanach"), "<p>So geht es:</p>\n<ul><li>eins</li><li>zwei</li></ul>\n<p>Danach</p>");
  assert.deepEqual(vorlageZuMail({ name: "x", betreff: "B", text: "T {Vorname}" }), {
    betreff: "B",
    inhalt: "<p>T {{{person.firstName}}}</p>",
  });
  // Die Standardvorlage ergibt eine Mail mit Platzhalter und Aufzählung
  const html = textZuHtml(E.standardVorlage.text);
  assert.match(html, /^<p>Liebe\(r\) \{\{\{person\.firstName\}\}\},<\/p>/);
  assert.match(html, /<ul><li>Wohnort Mainz/);
});

test("Mailvorlagen: geschrieben wird nur in den Ordner „Mailvorlagen“", () => {
  const { vorlagenPfad, vorlagePruefen } = new Function(code + "\nreturn { vorlagenPfad, vorlagePruefen };")();
  assert.equal(vorlagenPfad(E, 13, { id: 4, shorty: "mailvorlagen" }), "/custommodules/13/customdatacategories/4/customdatavalues");
  assert.throws(() => vorlagenPfad(E, 13, { id: 5, shorty: "anderes" }), /nicht geschrieben/);
  assert.throws(() => vorlagenPfad(E, 13, null), /nicht geschrieben/);
  assert.throws(() => vorlagePruefen({ name: "", betreff: "b", text: "t" }), /Name/);
  assert.throws(() => vorlagePruefen({ name: "n", betreff: " ", text: "t" }), /Betreff/);
  vorlagePruefen({ name: "n", betreff: "b", text: "t" });
});

test("Schritt-Nummern wie in den Gruppennamen in CT: 1–5, dazu 4.1 und 4.2", () => {
  const { schrittNr } = new Function(code + "\nreturn { schrittNr };")();
  assert.deepEqual([1, 2, 3, 4, 41, 6, 5].map((n) => schrittNr(E, n)), ["1", "2", "3", "4", "4.1", "4.2", "5"]);
});

test("Jahreslauf: Liste, Vorauswahl und Schutz", () => {
  const { jahreslaufListe, jahreslaufGruppe } = new Function(
    code + "\nreturn { jahreslaufListe, jahreslaufGruppe };",
  )();
  // HEUTE ist 2027: FZ von 2022 läuft dieses Jahr ab, 2021 ist abgelaufen, 2023 noch gültig
  const z = aufbereiten(
    E,
    {
      1: [m(1, "x"), m(2, "x"), m(3, "x"), m(4, "x"), m(6, "x")],
      4: [m(6, "2027-01-01")],
      5: [m(1, "2022-01-01"), m(2, "2021-01-01"), m(3, "2023-01-01"), m(4, "2020-01-01"), m(5, "2020-01-01")],
    },
    [p(1, 2022), p(2, 2021), p(3, 2023), p(4, null), p(5, 2015), p(6, 2020)],
    HEUTE,
  );
  const liste = jahreslaufListe(z);
  // 3 noch gültig, 5 nicht in Stufe 1, 6 nicht in Stufe 5 → nicht in der Liste; ohne Jahr am Ende
  assert.deepEqual(liste.map((r) => [r.personId, r.vorausgewaehlt]), [[2, true], [1, true], [4, false]]);
  const nach = Object.fromEntries(z.map((r) => [r.personId, r]));
  assert.equal(jahreslaufGruppe(E, nach[1]), 2431);
  assert.equal(jahreslaufGruppe(E, nach[4]), 2431);
  assert.throws(() => jahreslaufGruppe(E, nach[3]), /nicht aus „Schritt 5 eingesehen“ entfernt/);
  assert.throws(() => jahreslaufGruppe(E, nach[5]), /nicht aus „Schritt 5 eingesehen“ entfernt/);
  assert.throws(() => jahreslaufGruppe(E, nach[6]), /nicht aus „Schritt 5 eingesehen“ entfernt/);
  assert.throws(() => jahreslaufGruppe(E, undefined), /nicht aus „Schritt 5 eingesehen“ entfernt/);
  // Das allgemeine Entfernen aus Stufe 5 bleibt gesperrt
  assert.throws(() => entfernGruppe(E, 5), /nicht entfernt/);
});

test("Antrag gestellt (4.1) und nachfassen (6): Anzeige, Aktionen und Schutz", () => {
  const z = aufbereiten(
    E,
    {
      1: [m(1, "x"), m(2, "x"), m(3, "x")],
      4: [m(1, "2026-12-01"), m(3, "2026-12-01")],
      6: [m(1, "2027-01-10"), m(2, "2027-01-10")],
      41: [m(2, "2027-01-15")],
    },
    [p(1, null), p(2, null), p(3, null)],
    HEUTE,
  );
  const nach = Object.fromEntries(z.map((r) => [r.personId, r]));
  // 4 + 6 ist der normale Zustand nach der Routine: gilt als „nachfassen“, ohne Hinweis
  assert.equal(nach[1].stufe, 6);
  assert.deepEqual(nach[1].hinweise, []);
  assert.equal(nach[1].wartetLange, false);
  // 6 + 4.1 wäre ungewöhnlich: „Antrag gestellt“ hat den höheren Rang, mit Hinweis
  assert.equal(nach[2].stufe, 41);
  assert.match(nach[2].hinweise.join(), /mehreren Schritten: 4.2, 4.1/);
  // Sortierung nach Ablauf: 3 vor 3b vor 3a
  assert.deepEqual(z.map((r) => r.personId), [3, 1, 2]);

  const r = (stufe) => ({ stufe, inStufe1: true });
  assert.deepEqual([2, 3, 4, 41, 6, 5].map((s) => aktionMoeglich("antrag", r(s))), [false, false, true, false, true, false]);
  assert.deepEqual([2, 3, 4, 41, 6, 5].map((s) => aktionMoeglich("eingesehen", r(s))), [false, false, true, true, true, false]);
  assert.equal(aktionMoeglich("antrag", { stufe: 4, inStufe1: false }), false);

  assert.equal(schreibGruppe(E, 41), 2428);
  assert.throws(() => schreibGruppe(E, 6), /nicht geschrieben/);
  assert.equal(entfernGruppe(E, 41), 2428);
  assert.equal(entfernGruppe(E, 6), 2425);
  assert.throws(() => entfernGruppe(E, 1), /nicht entfernt/);
});

test("Testinstanz: dort gelten deren Gruppen-IDs und der Hinweis „Testinstanz“", () => {
  const { fuerInstanz, TESTINSTANZ } = new Function(code + "\nreturn { fuerInstanz, TESTINSTANZ };")();
  const kopie = () => JSON.parse(JSON.stringify(E));
  const echt = fuerInstanz(kopie(), "mainzer-stadtmission.church.tools");
  assert.equal(echt.test, false);
  assert.equal(echt.kjfGruppeId, 331);
  assert.deepEqual(echt.stufen.map((s) => s.gruppeId), [2392, 2419, 2398, 2434, 2428, 2425, 2431]);
  const test = fuerInstanz(kopie(), "stami-test.church.tools");
  assert.equal(test.test, true);
  assert.equal(test.kjfGruppeId, 16);
  assert.deepEqual(test.stufen.map((s) => [s.nr, s.gruppeId]), [[1, 49], [2, 52], [3, 55], [4, 58], [41, 61], [6, 64], [5, 67]]);
  assert.equal(TESTINSTANZ.host, "stami-test.church.tools");
});

test("FZ erforderlich wegen: nur aktive Untergruppen der KJF-Gruppe, mit Rolle", () => {
  const { fzGruppen } = new Function(code + "\nreturn { fzGruppen };")();
  const baum = [
    { groupId: 331, children: [500, 501] },
    { groupId: 500, children: [] },
    { groupId: 501, children: [502] },
    { groupId: 502, children: [331] }, // Schleife im Baum führt nicht zu Endlosschleife
    { groupId: 600, children: [] },
  ];
  const mg = (id, title, rolle, extra = {}) => ({
    groupTypeRoleId: rolle,
    groupMemberStatus: "active",
    group: { domainIdentifier: String(id), title, frontendUrl: "/groups/" + id,
             domainAttributes: { groupStatusId: 1 } },
    ...extra,
  });
  const archiviert = mg(501, "Kinderkirche", 15);
  archiviert.group.domainAttributes.groupStatusId = 3;
  const liste = fzGruppen(331, baum, [
    mg(502, "Technik", 15),
    mg(500, "Jungschar", 16),
    mg(331, "KJF", 16), // die KJF-Gruppe selbst zählt nicht
    mg(600, "Lobpreis", 15), // fremde Gruppe
    archiviert,
    mg(500, "Jungschar (angefragt)", 15, { groupMemberStatus: "requested" }),
  ], [{ id: 15, name: "Mitarbeiter" }, { id: 16, name: "Leiter" }]);
  assert.deepEqual(liste, [
    { id: 500, name: "Jungschar", rolle: "Leiter", url: "/groups/500" },
    { id: 502, name: "Technik", rolle: "Mitarbeiter", url: "/groups/502" },
  ]);
  assert.deepEqual(fzGruppen(331, baum, [], []), []);
});

test("Autom. Mitgliedschaften: Reihenfolge von unten und Schutz der Gruppen", () => {
  const { regelReihenfolge, regelGruppe } = new Function(code + "\nreturn { regelReihenfolge, regelGruppe };")();
  const e = { ...E, kjfGruppeId: 331 };
  const baum = [
    { groupId: 331, children: [500, 501] },
    { groupId: 500, children: [] },
    { groupId: 501, children: [502] },
    { groupId: 502, children: [503] },
    { groupId: 503, children: [] },
    { groupId: 600, children: [] },
  ];
  const ids = regelReihenfolge(e, baum).map((g) => g.id);
  const stufen = [...E.stufen].sort((a, b) => a.rang - b.rang).map((s) => s.gruppeId);
  assert.deepEqual(ids, [503, 502, 500, 501, 331, ...stufen]);
  assert.equal(regelReihenfolge(e, baum).find((g) => g.id === stufen[0]).stufe, 1);
  assert.equal(regelGruppe(e, 503, baum), 503);
  assert.equal(regelGruppe(e, 331, baum), 331);
  assert.equal(regelGruppe(e, stufen[1], baum), stufen[1]);
  assert.throws(() => regelGruppe(e, 600, baum), /gehört nicht/);
  assert.throws(() => regelGruppe(e, 9999, baum), /gehört nicht/);
});
