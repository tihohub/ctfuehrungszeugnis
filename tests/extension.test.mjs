// Tests der CT-Extension: Der Schein-CT bettet die gebaute index.html so ein wie CT
// (nur der Inhalt, <base href="/">, eigene Menüleiste); Anmeldung über ein Sitzungs-Cookie.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const CT_PORT = 8795;
const CT = `http://127.0.0.1:${CT_PORT}`;
const EXT = CT + "/ccm/fuehrungszeugnis/";
let ct, browser;

before(async () => {
  execFileSync("python3", ["tools/build_extension.py", "v0.1"]);
  ct = spawn("python3", ["tests/fake_ct.py", String(CT_PORT)], {
    env: { ...process.env, CTFZ_EXT_DIR: "dist/extension" },
    stdio: "pipe",
  });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(CT + "/_test/requests");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  ct?.kill();
});

async function oeffnen(angemeldet = true) {
  await fetch(CT + "/_test/reset"); // frische Testdaten für jeden Test
  const ctx = await browser.newContext();
  if (angemeldet) await ctx.addCookies([{ name: "ct_session", value: "angemeldet", url: CT }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    // erwartete Ablehnungen des Schein-CT (403) erscheinen als Browser-Fehler, nicht als Programmfehler
    if (m.type() === "error" && !/status of 403/.test(m.text())) errors.push(m.text());
  });
  await page.goto(EXT);
  return { page, errors };
}

const nameAus = (zeile) => zeile.split("\t").map((t) => t.trim()).filter(Boolean)[0];
const zeilenText = (page) =>
  page.locator("#ctfz tbody tr").evaluateAll((trs) => trs.map((tr) => tr.innerText));

test("ZIP enthält index.html und assets/ direkt im Wurzelverzeichnis, mit absoluten Pfaden", () => {
  const names = execFileSync("python3", [
    "-c",
    "import zipfile,sys;print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))",
    "dist/ct-fuehrungszeugnis-extension-0.1.zip",
  ])
    .toString()
    .trim()
    .split("\n");
  assert.deepEqual(names.sort(), ["assets/app.js", "assets/style.css", "index.html"]);
  const index = readFileSync("dist/extension/index.html", "utf8");
  assert.match(index, /href="\/ccm\/fuehrungszeugnis\/assets\/style\.css\?v=v0\.1"/);
  assert.match(index, /src="\/ccm\/fuehrungszeugnis\/assets\/app\.js\?v=v0\.1"/);
  assert.doesNotMatch(index, /<iframe|<style/);
  const js = readFileSync("dist/extension/assets/app.js", "utf8");
  assert.match(js, /"v0\.1"/);
  assert.doesNotMatch(js, /__CT_VERSION__/);
  // Alle CSS-Regeln sind auf den Bereich der Extension beschränkt
  const css = readFileSync("dist/extension/assets/style.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const sel of css.match(/[^{}]+(?=\{)/g)) {
    for (const s of sel.split(",")) assert.match(s.trim(), /^#ctfz\b/, `nicht beschränkt: ${s}`);
  }
});

test("Test-ZIP: eindeutige Kennung an Verweisen, Versionsanzeige und Dateiname", () => {
  const out = execFileSync("python3", ["tools/build_extension.py", "v0.9", "--test"]).toString().trim();
  const m = out.match(/ct-fuehrungszeugnis-extension-0\.9-test(\d{8}-\d{6})\.zip$/);
  assert.ok(m, out);
  const kennung = `v0.9-test${m[1]}`;
  const index = readFileSync("dist/extension/index.html", "utf8");
  assert.ok(index.includes(`style.css?v=${kennung}"`));
  assert.ok(index.includes(`app.js?v=${kennung}"`));
  assert.ok(readFileSync("dist/extension/assets/app.js", "utf8").includes(`"${kennung}"`));
  // danach wieder den normalen Stand für die übrigen Tests bauen
  execFileSync("python3", ["tools/build_extension.py", "v0.1"]);
});

test("Übersicht: Zähler, Zeilen, Hinweise; nur lesende Anfragen", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  assert.equal(await page.locator("#ctfz #version").textContent(), "v0.1");
  assert.equal(await page.locator("#ctfz #testHinweis").isVisible(), false); // echte Gruppen

  const zaehler = await page
    .locator("#ctfz .zaehler-knopf")
    .evaluateAll((bs) => bs.map((b) => b.innerText.replace(/\s+/g, " ").trim()));
  assert.deepEqual(zaehler, [
    "Schritt 1: alle anzeigen erforderlich 10",
    "Schritt 2: fällig 2",
    "Schritt 3: bei EC West gemeldet 1",
    "Schritt 4: Bescheinigung gesendet 2",
    "Schritt 4.1: beantragt 1",
    "Schritt 4.2: nachfassen 1",
    "Schritt 5: eingesehen 4",
  ]);
  // Im Feld „FZ erforderlich“ steht wie bei den anderen Feldern der Name fett in der Mitte
  assert.equal(
    await page.locator('#ctfz .zaehler-knopf[data-stufe="alle"] .name').textContent(),
    "erforderlich",
  );
  // Unter jedem Feld ein Link zur Gruppe in CT
  const links = await page
    .locator("#ctfz .zaehler-feld .ct-link")
    .evaluateAll((as) => as.map((a) => [a.getAttribute("href"), a.target, a.textContent]));
  assert.deepEqual(
    links,
    [2392, 2419, 2398, 2434, 2428, 2425, 2431].map((id) => [`/groups/${id}`, "_blank", "Gruppe in CT öffnen"]),
  );
  // „fällig“ und „nachfassen“ sind rot hinterlegt, weil dort Personen stehen; die anderen Felder nicht
  assert.deepEqual(
    await page.locator("#ctfz .zaehler-knopf.rot").evaluateAll((bs) => bs.map((b) => b.dataset.stufe)),
    ["2", "6"],
  );
  for (const stufe of ["2", "6"]) {
    const knopf = page.locator(`#ctfz .zaehler-knopf[data-stufe="${stufe}"]`);
    assert.equal(await knopf.evaluate((b) => getComputedStyle(b).backgroundColor), "rgb(255, 235, 233)");
    assert.equal(await knopf.evaluate((b) => getComputedStyle(b).borderTopColor), "rgb(207, 34, 46)");
  }
  // „alle anzeigen“ ist gewählt und hervorgehoben
  assert.deepEqual(
    await page.locator("#ctfz .zaehler-knopf.aktiv").evaluateAll((bs) => bs.map((b) => b.dataset.stufe)),
    ["alle"],
  );
  // Die fünf Schaltflächen sind gleich breit und zusammen so breit wie die Tabelle
  const breiten = await page.locator("#ctfz .zaehler-knopf").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().width));
  assert.ok(Math.max(...breiten) - Math.min(...breiten) < 1, String(breiten));
  const [leiste, tabelle] = await Promise.all(
    ["#ctfz #zaehler", "#ctfz #tabelle"].map((s) => page.locator(s).evaluate((e) => e.getBoundingClientRect().width)),
  );
  assert.ok(Math.abs(leiste - tabelle) < 1, `${leiste} / ${tabelle}`);
  // Erklärung der Spalte „Auffälligkeiten“
  assert.match(
    await page.locator("#ctfz th[title]").getAttribute("title"),
    /automatisch ermittelt/,
  );

  assert.equal(await page.locator("#ctfz #anzahl").textContent(), "11 von 11 Personen");
  const text = (await zeilenText(page)).join("\n");
  assert.match(text, /Ohne, Felix\tSchritt 2 · fällig\t.*Neu – CT trägt die Person bis morgen automatisch in „Schritt 2 fällig“ ein\. Nächster Schritt wie üblich: bei EC West melden\./);
  assert.match(text, /Wartet, David\tSchritt 3 · bei EC West gemeldet\t.*\(30 Tage\).*wartet lange/);
  assert.match(text, /Doppelt, Greta\tSchritt 4 · Bescheinigung gesendet.*mehreren Schritten: 3, 4/);
  assert.match(text, /Weg, Hans\tSchritt 5 · eingesehen.*abgelaufen.*nicht in „Schritt 1 erforderlich“/);
  const J = new Date().getFullYear();
  assert.match(text, new RegExp(`Alt, Ina\tSchritt 5 · eingesehen\t.*\t${J - 3}\t${J + 2}`));
  assert.match(text, /Bald, Ben.*läuft dieses Jahr ab/);
  // In „Bescheinigung gesendet“ und „nachfassen“: normal nach der Routine, kein Hinweis
  assert.match(text, /Nach, Jonas\tSchritt 4.2 · nachfassen\t[^\n]*$/m);
  assert.doesNotMatch(text, /Nach, Jonas[^\n]*mehreren Schritten/);
  assert.match(text, /Antrag, Lena\tSchritt 4.1 · beantragt/);
  // Name verlinkt auf die Person in CT
  assert.match(
    await page.locator('#ctfz tr[data-person="4"] a').getAttribute("href"),
    /PersonView\/searchEntry:#4/,
  );
  assert.deepEqual(errors, []);

  const reqs = await (await fetch(CT + "/_test/requests")).json();
  assert.ok(reqs.length > 0);
  assert.deepEqual([...new Set(reqs.map((r) => r.method))], ["GET"]);
  // Personen wurden seitenweise geladen (Schein-CT liefert höchstens 3 je Seite)
  assert.ok(reqs.filter((r) => r.path === "/api/groups/2392/members").length >= 3);
});

test("Filter: Stufe, wartet lange, läuft ab, ohne Jahr, Suche, Zählerknopf", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const namen = async () => (await zeilenText(page)).map(nameAus).sort();

  // Der Schritt wird nur über die Kästen gewählt; die Filterzeile zeigt ihn als Text
  assert.equal(await page.locator("#ctfz #angezeigterSchritt").textContent(), "alle (Schritt 1 · erforderlich)");
  assert.equal(await page.locator("#ctfz .filter select").count(), 0);
  assert.match(await page.locator("#ctfz .filter .angezeigt").innerText(), /^Angezeigt wird: /);
  await page.click('#ctfz .zaehler-knopf[data-stufe="5"]');
  assert.equal(await page.locator("#ctfz #angezeigterSchritt").textContent(), "Schritt 5 · eingesehen");
  assert.deepEqual(await namen(), ["Aktuell, Anna", "Alt, Ina", "Bald, Ben", "Weg, Hans"]);
  await page.check("#ctfz #filterLaeuftAb");
  assert.deepEqual(await namen(), ["Bald, Ben", "Weg, Hans"]);
  await page.uncheck("#ctfz #filterLaeuftAb");

  await page.click('#ctfz .zaehler-knopf[data-stufe="alle"]');
  await page.check("#ctfz #filterWartet");
  assert.deepEqual(await namen(), ["Wartet, David"]);
  await page.uncheck("#ctfz #filterWartet");

  await page.check("#ctfz #filterOhneJahr");
  assert.deepEqual(await namen(), ["Antrag, Lena", "Doppelt, Greta", "Nach, Jonas", "Neu, Clara", "Ohne, Felix", "Post, Eva"]);
  await page.uncheck("#ctfz #filterOhneJahr");

  await page.fill("#ctfz #filterSuche", "eva");
  assert.deepEqual(await namen(), ["Post, Eva"]);
  await page.fill("#ctfz #filterSuche", "");

  await page.click('#ctfz .zaehler-knopf[data-stufe="2"]');
  assert.equal(await page.locator("#ctfz #angezeigterSchritt").textContent(), "Schritt 2 · fällig");
  // Felix steht nur in Stufe 1 und wird deshalb unter „fällig“ angezeigt
  assert.deepEqual(await namen(), ["Neu, Clara", "Ohne, Felix"]);
  assert.equal(await page.locator('#ctfz .zaehler-knopf.aktiv').getAttribute("data-stufe"), "2");
  // Ausgewählt bleibt „fällig“ rot hinterlegt, der Rahmen wird blau
  const faellig = page.locator('#ctfz .zaehler-knopf[data-stufe="2"]');
  assert.equal(await faellig.evaluate((b) => getComputedStyle(b).backgroundColor), "rgb(255, 235, 233)");
  assert.equal(await faellig.evaluate((b) => getComputedStyle(b).borderTopColor), "rgb(9, 105, 218)");
});

test("Wechsel des Schritts hebt die Auswahl auf", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.check("#ctfz #alleAuswaehlen");
  assert.equal(await page.locator("#ctfz #auswahl").textContent(), "11 ausgewählt");
  await page.click('#ctfz .zaehler-knopf[data-stufe="3"]');
  assert.equal(await page.locator("#ctfz #auswahl").textContent(), "0 ausgewählt");
  await page.check('#ctfz tr[data-person="4"] .wahl');
  await page.click('#ctfz .zaehler-knopf[data-stufe="alle"]');
  assert.equal(await page.locator("#ctfz #auswahl").textContent(), "0 ausgewählt");
  assert.equal(await page.locator('#ctfz .zaehler-knopf.aktiv').getAttribute("data-stufe"), "alle");
});

test("Aktionsleiste: Reihenfolge der Schritte", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const knoepfe = await page.locator("#ctfz #aktionen button").evaluateAll((bs) => bs.map((b) => b.id));
  assert.deepEqual(knoepfe, ["btnGemeldet", "btnBescheinigung", "btnAntrag", "btnEingesehen"]);
});

test("ohne Anmeldung in CT: verständlicher Hinweis", async () => {
  const { page } = await oeffnen(false);
  await page.locator("#ctfz #fehler:not(.hidden)").waitFor();
  assert.match(await page.locator("#ctfz #fehler").textContent(), /in CT anmelden/);
});

test("Gestaltung der Extension verändert CT nicht", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  // Knöpfe der Extension sind blau, der Knopf in der CT-Menüleiste bleibt unverändert
  const farbe = (sel) => page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.equal(await farbe("#ctfz #aktualisieren"), "rgb(9, 105, 218)");
  assert.notEqual(await farbe("#ct-nav .ct-btn"), "rgb(9, 105, 218)");
  const rahmen = await page
    .locator("#ct-nav .ct-table td")
    .evaluate((e) => getComputedStyle(e).borderBottomStyle);
  assert.equal(rahmen, "none");
});

// ---- Änderungen (v0.2) ----

const schreibAnfragen = async () =>
  (await (await fetch(CT + "/_test/requests")).json()).filter((r) => r.method !== "GET");
const waehle = (page, id) => page.check(`#ctfz tr[data-person="${id}"] .wahl`);
const zeileVon = (page, id) => page.locator(`#ctfz tr[data-person="${id}"]`).innerText();

test("Knöpfe sind nur aktiv, wenn passende Personen ausgewählt sind", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  assert.equal(await page.locator("#ctfz #btnGemeldet").isDisabled(), true);
  assert.equal(await page.locator("#ctfz #btnEingesehen").isDisabled(), true);
  const aktiv = async () => ({
    gemeldet: !(await page.locator("#ctfz #btnGemeldet").isDisabled()),
    bescheinigung: !(await page.locator("#ctfz #btnBescheinigung").isDisabled()),
    eingesehen: !(await page.locator("#ctfz #btnEingesehen").isDisabled()),
  });
  const nur = async (id) => {
    for (const cb of await page.locator("#ctfz .wahl:checked").all()) await cb.uncheck();
    await waehle(page, id);
  };
  // Jeder Knopf nur für den unmittelbar vorherigen Schritt, „eingesehen“ aus jedem Schritt vor 5
  await nur(3); // Clara, Schritt 1
  assert.equal(await page.locator("#ctfz #auswahl").textContent(), "1 ausgewählt");
  assert.deepEqual(await aktiv(), { gemeldet: true, bescheinigung: false, eingesehen: true });
  await nur(6); // Felix, nur Stufe 1 (als Schritt 1 angezeigt)
  assert.deepEqual(await aktiv(), { gemeldet: true, bescheinigung: false, eingesehen: true });
  await nur(4); // David, Schritt 2
  assert.deepEqual(await aktiv(), { gemeldet: false, bescheinigung: true, eingesehen: true });
  await nur(5); // Eva, Schritt 3
  assert.deepEqual(await aktiv(), { gemeldet: false, bescheinigung: false, eingesehen: true });
  await nur(1); // Anna, Schritt 4: nichts mehr zu tun
  assert.deepEqual(await aktiv(), { gemeldet: false, bescheinigung: false, eingesehen: false });
  await nur(8); // Hans, nicht in Stufe 1: keine Aktion
  assert.deepEqual(await aktiv(), { gemeldet: false, bescheinigung: false, eingesehen: false });
});

test("Bei EC West gemeldet: nur passende Personen, mit Rückfrage und CSRF-Token", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await waehle(page, 3); // Clara, Stufe 2
  await waehle(page, 6); // Felix, ohne Stufe
  await waehle(page, 1); // Anna, Stufe 5 → nicht betroffen
  let frage = "";
  page.once("dialog", (d) => {
    frage = d.message();
    d.accept();
  });
  await page.click("#ctfz #btnGemeldet");
  await page.locator("#ctfz #meldung:not(.hidden)", { hasText: /Personen gespeichert/ }).waitFor();
  assert.match(frage, /Neu, Clara/);
  assert.match(frage, /Ohne, Felix/);
  assert.doesNotMatch(frage, /Aktuell, Anna/);
  assert.equal(await page.locator("#ctfz #meldung").textContent(), "2 von 2 Personen gespeichert.");
  assert.match(await zeileVon(page, 3), /Schritt 3 · bei EC West gemeldet/);
  assert.match(await zeileVon(page, 6), /Schritt 3 · bei EC West gemeldet/);
  assert.match(await zeileVon(page, 6), /\(heute\)/);
  // Anna bleibt ausgewählt, die gespeicherten nicht mehr
  assert.equal(await page.locator("#ctfz #auswahl").textContent(), "1 ausgewählt");

  const w = await schreibAnfragen();
  // Clara wird sofort aus Stufe 2 entfernt; Felix war in keiner Stufe
  assert.deepEqual(
    w.map((r) => `${r.method} ${r.path}`),
    [
      "PUT /api/groups/2398/members/3",
      "DELETE /api/groups/2419/members/3",
      "PUT /api/groups/2398/members/6",
    ],
  );
  assert.ok(w.every((r) => r.csrf === "csrf-test-token"));
  assert.deepEqual(w[0].body, { groupMemberStatus: "active" });
  assert.equal(await page.locator('#ctfz .zaehler-knopf[data-stufe="2"] .zahl').textContent(), "0");
  assert.deepEqual(errors, []);
});

test("FZ eingesehen: Jahr setzen, Stufe 5; Fehler einzelner Personen werden gemeldet", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const J = new Date().getFullYear();
  assert.equal(await page.locator("#ctfz #fzJahr").inputValue(), String(J));
  await page.fill("#ctfz #fzJahr", String(J - 1));
  await waehle(page, 5); // Eva, Stufe 4
  await waehle(page, 7); // Greta: Schein-CT verweigert das Feld
  await waehle(page, 1); // Anna, schon Schritt 4: wird nicht geändert
  let frage = "";
  page.once("dialog", (d) => {
    frage = d.message();
    d.accept();
  });
  await page.click("#ctfz #btnEingesehen");
  const m = page.locator("#ctfz #meldung.fehlerhaft:not(.hidden)");
  await m.waitFor();
  assert.doesNotMatch(frage, /Aktuell, Anna/);
  assert.match(await m.textContent(), /^1 von 2 Personen gespeichert\. Fehler: Doppelt, Greta: keine Berechtigung/);

  assert.match(await zeileVon(page, 5), new RegExp(`Schritt 5 · eingesehen\\t.*\\t${J - 1}\\t${J + 4}`));
  assert.match(await zeileVon(page, 1), new RegExp(`Schritt 5 · eingesehen\\t.*\\t${J - 1}\\t`));
  // Greta bleibt unverändert in Stufe 4 und ausgewählt
  assert.match(await zeileVon(page, 7), /Schritt 4 · Bescheinigung gesendet/);
  assert.equal(await page.locator('#ctfz tr[data-person="7"] .wahl').isChecked(), true);

  const w = (await schreibAnfragen()).map((r) => `${r.method} ${r.path} ${JSON.stringify(r.body)}`);
  // Reihenfolge wie in der Tabelle; bei Greta scheitert das Jahr, daher keine weiteren
  // Schritte. Eva kommt in Stufe 5 und wird sofort aus Stufe 4 entfernt.
  assert.deepEqual(w, [
    `PATCH /api/persons/7 {"jahr_letztes_f_hrungszeugnis":${J - 1}}`,
    `PATCH /api/persons/5 {"jahr_letztes_f_hrungszeugnis":${J - 1}}`,
    `PUT /api/groups/2431/members/5 {"groupMemberStatus":"active"}`,
    `DELETE /api/groups/2434/members/5 null`,
  ]);
  // Eva steht nur noch in Stufe 5 (kein Hinweis „mehrere Stufen“)
  assert.doesNotMatch(await zeileVon(page, 5), /mehreren Schritten/);
});

test("„eingesehen“ aus Schritt 1 („fällig“ und nur Stufe 1): aufnehmen in 5, entfernen aus 2", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await waehle(page, 3); // Clara, Stufe 2
  await waehle(page, 6); // Felix, nur Stufe 1
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #btnEingesehen");
  await page.locator("#ctfz #meldung:not(.hidden)", { hasText: /Personen gespeichert/ }).waitFor();
  const w = (await schreibAnfragen()).map((r) => [r.method, r.path]);
  assert.deepEqual(w.filter((x) => x[1].endsWith("/3")), [
    ["PATCH", "/api/persons/3"],
    ["PUT", "/api/groups/2431/members/3"],
    ["DELETE", "/api/groups/2419/members/3"],
  ]);
  assert.deepEqual(w.filter((x) => x[1].endsWith("/6")), [
    ["PATCH", "/api/persons/6"],
    ["PUT", "/api/groups/2431/members/6"],
  ]);
  assert.deepEqual(errors, []);
});

test("Abbrechen der Rückfrage und ungültiges Jahr ändern nichts", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await waehle(page, 3);
  page.once("dialog", (d) => d.dismiss());
  await page.click("#ctfz #btnGemeldet");
  await page.uncheck('#ctfz tr[data-person="3"] .wahl');
  await waehle(page, 5); // Eva, Schritt 3
  await page.fill("#ctfz #fzJahr", "1800");
  await page.click("#ctfz #btnEingesehen");
  assert.match(await page.locator("#ctfz #meldung").textContent(), /gültiges Jahr/);
  assert.deepEqual(await schreibAnfragen(), []);
});

test("Weiterschieben: scheitert das Entfernen der alten Stufe, gibt es einen Hinweis", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await fetch(CT + "/_test/entfernensperre?person=5"); // Eva lässt sich nicht entfernen
  await waehle(page, 5); // Eva, Schritt 3
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #btnEingesehen");
  const m = page.locator("#ctfz #meldung:not(.hidden)", { hasText: /Personen gespeichert/ });
  await m.waitFor();
  assert.equal(
    await m.textContent(),
    "1 von 1 Personen gespeichert. Hinweis: Post, Eva: aus Schritt 4 nicht entfernt (wird beim täglichen Lauf bereinigt)",
  );
  assert.equal(await m.evaluate((e) => e.classList.contains("fehlerhaft")), false);
  assert.match(await zeileVon(page, 5), /Schritt 5 · eingesehen.*mehreren Schritten: 4, 5/);
});

// ---- Bescheinigung senden (v0.3) ----

const PDF = { name: "Bescheinigung David.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 Test") };
const mails = async () => (await fetch(CT + "/_test/mails")).json();
const MAILPFAD = "/?q=churchhome/ajax";

async function bescheinigungOeffnen(page, personId) {
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await waehle(page, personId);
  await page.click("#ctfz #btnBescheinigung");
  await page.locator("#ctfz #bescheinigung:not(.hidden)").waitFor();
}

test("Bescheinigung senden: Knopf nur bei genau einer Person in Stufe 3", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const knopf = page.locator("#ctfz #btnBescheinigung");
  assert.equal(await knopf.isDisabled(), true);
  await waehle(page, 4); // David, Stufe 3
  assert.equal(await knopf.isDisabled(), false);
  await waehle(page, 1); // zusätzlich Anna → zwei Personen
  assert.equal(await knopf.isDisabled(), true);
  await page.uncheck('#ctfz tr[data-person="4"] .wahl');
  assert.equal(await knopf.isDisabled(), true); // nur Anna, Stufe 5
});

test("Bescheinigung senden: Anhang hochladen, Mail über CT, weiter nach Stufe 4", async () => {
  const { page, errors } = await oeffnen();
  await bescheinigungOeffnen(page, 4); // David, Stufe 3
  assert.equal(await page.locator("#ctfz #bEmpfaenger").textContent(), "Wartet, David");
  // Vorlagen aus dem Datenspeicher der Extension, alphabetisch
  assert.deepEqual(
    await page.locator("#ctfz #bVorlage option").evaluateAll((os) => os.map((o) => o.textContent)),
    ["Andere Vorlage", "Bescheinigung"],
  );
  assert.match(await page.locator("#ctfz #bVorschau").innerText(), /^Hallo David,/);
  await page.selectOption("#ctfz #bVorlage", { label: "Bescheinigung" });
  assert.equal(await page.locator("#ctfz #bBetreff").textContent(), "Dein erweitertes Führungszeugnis");
  assert.match(await page.locator("#ctfz #bVorschau").innerText(), /^Liebe\(r\) David,/);
  assert.match(await page.locator("#ctfz #bVorschau").innerText(), /Wohnort Hessen/);

  // Auswahl über den eigenen Knopf (das Dateifeld selbst ist wie in CT nicht bedienbar)
  const [auswahl] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.click("#ctfz #bWaehlen"),
  ]);
  await auswahl.setFiles(PDF);
  assert.equal(await page.locator("#ctfz #bDateiname").textContent(), "Bescheinigung David.pdf");
  let frage = "";
  page.once("dialog", (d) => {
    frage = d.message();
    d.accept();
  });
  await page.click("#ctfz #bSenden");
  const m = page.locator("#ctfz #meldung:not(.hidden)", { hasText: /^Bescheinigung an / });
  await m.waitFor();
  assert.match(frage, /Bescheinigung David\.pdf.*Wartet, David/);
  // Bei David verweigert der Schein-CT das Entfernen aus Stufe 3 → Hinweis
  assert.match(await m.textContent(), /^Bescheinigung an Wartet, David gesendet\..*aus Schritt 3 nicht entfernt/);
  assert.equal(await page.locator("#ctfz #bescheinigung").isVisible(), false);
  assert.match(await zeileVon(page, 4), /Schritt 4 · Bescheinigung gesendet/);

  const w = await schreibAnfragen();
  assert.deepEqual(
    w.map((r) => `${r.method} ${r.path.replace(/attachments\/\d+$/, "attachments/#")}`),
    [
      "POST /api/files/attachments/#",
      `POST ${MAILPFAD}`,
      "PUT /api/groups/2434/members/4",
      "DELETE /api/groups/2398/members/4",
    ],
  );
  assert.ok(w.every((r) => r.csrf === "csrf-test-token"));
  assert.equal(w[0].body.datei, "Bescheinigung David.pdf");
  const [mail] = await mails();
  assert.equal(mail.func, "sendEMailToPersonIds");
  assert.equal(mail.ids, "4"); // nur diese Person, keine Kopie an andere
  assert.equal(mail.group_id, 2398); // Gruppe der Stufe 3
  assert.match(mail.attachments, /-Bescheinigung David\.pdf$/);
  assert.equal(mail.betreff, "Dein erweitertes Führungszeugnis");
  assert.match(mail.inhalt, /^<p>Liebe\(r\) \{\{\{person\.firstName\}\}\},<\/p>/); // Platzhalter setzt CT ein
  assert.match(mail.inhalt, /<ul><li>Wohnort Mainz: online<\/li>/);
  assert.deepEqual(errors, []);
});

test("Bescheinigung senden: ohne PDF, Abbrechen und Fehler von CT ändern nichts", async () => {
  const { page } = await oeffnen();
  await bescheinigungOeffnen(page, 4);
  await page.click("#ctfz #bSenden"); // ohne Datei
  assert.match(await page.locator("#ctfz #meldung").textContent(), /PDF\) auswählen/);
  await page.setInputFiles("#ctfz #bDatei", PDF);
  page.once("dialog", (d) => d.dismiss());
  await page.click("#ctfz #bSenden");
  assert.deepEqual(await schreibAnfragen(), []);

  await fetch(CT + "/_test/mailfehler");
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #bSenden");
  const m = page.locator("#ctfz #meldung.fehlerhaft", { hasText: /Nicht gesendet/ });
  await m.waitFor();
  assert.match(await m.textContent(), /Mail nicht gesendet \(Mailversand gestört\)/);
  // Keine Mail, keine Änderung der Stufe; Bereich bleibt offen
  assert.deepEqual(await mails(), []);
  assert.deepEqual(
    (await schreibAnfragen()).map((r) => `${r.method} ${r.path.replace(/attachments\/\d+$/, "attachments/#")}`),
    ["POST /api/files/attachments/#", `POST ${MAILPFAD}`],
  );
  assert.equal(await page.locator("#ctfz #bescheinigung").isVisible(), true);
  assert.match(await zeileVon(page, 4), /Schritt 3 · bei EC West gemeldet/);
});

test("Bescheinigung senden: abgelaufene CT-Sitzung wird gemeldet", async () => {
  const { page } = await oeffnen();
  await bescheinigungOeffnen(page, 4);
  await page.setInputFiles("#ctfz #bDatei", PDF);
  await page.context().clearCookies(); // Sitzung weg, wie nach einer Abmeldung
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #bSenden");
  const m = page.locator("#ctfz #meldung.fehlerhaft", { hasText: /Nicht gesendet/ });
  await m.waitFor();
  assert.deepEqual(await mails(), []);
});

test("Bescheinigung senden: PDF per Drag & Drop, kein PDF wird abgelehnt", async () => {
  const { page } = await oeffnen();
  await bescheinigungOeffnen(page, 4);
  const ziehen = (name, typ) =>
    page.evaluate(([n, t]) => {
      const dt = new DataTransfer();
      dt.items.add(new File(["%PDF-1.4"], n, { type: t }));
      const ziel = document.querySelector("#ctfz #bAblage");
      ziel.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
      ziel.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, [name, typ]);
  await ziehen("Foto.jpg", "image/jpeg");
  assert.match(await page.locator("#ctfz #meldung").textContent(), /kein PDF/);
  assert.equal(await page.locator("#ctfz #bDateiname").textContent(), "noch keine Datei ausgewählt");
  await ziehen("Bescheinigung.pdf", "application/pdf");
  assert.equal(await page.locator("#ctfz #bDateiname").textContent(), "Bescheinigung.pdf");
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #bSenden");
  await page.locator("#ctfz #meldung:not(.hidden)", { hasText: /^Bescheinigung an / }).waitFor();
  assert.equal((await mails()).length, 1);
});

// ---- Mailvorlagen ----

const speicher = async () => (await fetch(CT + "/_test/speicherinhalt")).json();

async function vorlagenOeffnen(page) {
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.click("#ctfz #btnVorlagen");
  await page.locator("#ctfz #vorlagen:not(.hidden) #vListe li").first().waitFor();
}

test("Mailvorlagen: anlegen, bearbeiten, löschen; nur im Ordner „Mailvorlagen“", async () => {
  const { page, errors } = await oeffnen();
  await vorlagenOeffnen(page);
  const namen = () => page.locator("#ctfz #vListe .vname").evaluateAll((s) => s.map((x) => x.textContent));
  assert.deepEqual(await namen(), ["Andere Vorlage", "Bescheinigung"]);

  // Neue Vorlage mit Platzhalter über den Knopf
  await page.click("#ctfz #vNeu");
  await page.fill("#ctfz #vName", "Erinnerung");
  await page.fill("#ctfz #vBetreff", "Bitte denk an dein Führungszeugnis");
  await page.fill("#ctfz #vText", "Hallo ,\n\nbitte denk daran.");
  await page.locator("#ctfz #vText").evaluate((t) => t.setSelectionRange(6, 6));
  await page.click("#ctfz #vVorname");
  assert.equal(await page.locator("#ctfz #vText").inputValue(), "Hallo {Vorname},\n\nbitte denk daran.");
  assert.match(await page.locator("#ctfz #vVorschau").innerText(), /^Hallo Anna,/);
  await page.click("#ctfz #vSpeichern");
  await page.locator("#ctfz #meldung", { hasText: "gespeichert" }).waitFor();
  await page.locator('#ctfz #vListe .vname:text("Erinnerung")').waitFor();
  let s = await speicher();
  const neu = s.werte.find((w) => JSON.parse(w.value).name === "Erinnerung");
  assert.equal(neu.dataCategoryId, 4);
  assert.deepEqual(JSON.parse(neu.value), {
    name: "Erinnerung",
    betreff: "Bitte denk an dein Führungszeugnis",
    text: "Hallo {Vorname},\n\nbitte denk daran.",
  });

  // Bearbeiten
  await page.click('#ctfz #vListe li[data-vorlage="8"] button:text("Bearbeiten")');
  assert.equal(await page.locator("#ctfz #vName").inputValue(), "Andere Vorlage");
  await page.fill("#ctfz #vName", "Andere Vorlage (neu)");
  await page.click("#ctfz #vSpeichern");
  await page.locator('#ctfz #vListe .vname:text("Andere Vorlage (neu)")').waitFor();

  // Ohne Betreff wird nicht gespeichert
  await page.click("#ctfz #vNeu");
  await page.fill("#ctfz #vName", "Unvollständig");
  await page.fill("#ctfz #vText", "Text");
  await page.click("#ctfz #vSpeichern");
  assert.match(await page.locator("#ctfz #meldung").textContent(), /nicht gespeichert: Bitte einen Betreff/);
  await page.click("#ctfz #vAbbrechen");

  // Löschen mit Rückfrage
  page.once("dialog", (d) => d.accept());
  await page.click('#ctfz #vListe li[data-vorlage="7"] button:text("Löschen")');
  await page.locator('#ctfz #vListe li[data-vorlage="7"]').waitFor({ state: "detached" });
  s = await speicher();
  assert.equal(s.werte.some((w) => w.id === 7), false);

  // Alle Änderungen gingen nur in den Ordner 4 („mailvorlagen“), mit CSRF-Token
  const w = await schreibAnfragen();
  assert.ok(w.length >= 3);
  assert.ok(w.every((r) => r.path.startsWith("/api/custommodules/13/customdatacategories/4/customdatavalues")));
  assert.ok(w.every((r) => r.csrf === "csrf-test-token"));
  assert.deepEqual(errors, []);
});

test("Mailvorlagen: Ordner fehlt → anlegen, dann Standardvorlage übernehmen", async () => {
  const { page } = await oeffnen();
  await fetch(CT + "/_test/speicher?zustand=ohneordner");
  await page.reload();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.click("#ctfz #btnVorlagen");
  await page.locator("#ctfz #vOrdnerAnlegen:not(.hidden)").waitFor();
  assert.match(await page.locator("#ctfz #vHinweis").textContent(), /Ordner „Mailvorlagen“ fehlt/);
  await page.click("#ctfz #vOrdnerAnlegen");
  await page.locator("#ctfz #vStandard:not(.hidden)").waitFor();
  assert.match(await page.locator("#ctfz #vHinweis").textContent(), /Noch keine Vorlage/);
  await page.click("#ctfz #vStandard");
  await page.locator('#ctfz #vListe .vname:text("Bescheinigung (Standard)")').waitFor();
  const s = await speicher();
  assert.deepEqual(s.ordner.map((o) => o.shorty), ["mailvorlagen"]);
  assert.match(JSON.parse(s.werte[0].value).text, /^Liebe\(r\) \{Vorname\},/);
});

test("Mailvorlagen: ohne Rechte verständlicher Hinweis, Senden nicht möglich", async () => {
  const { page } = await oeffnen();
  await fetch(CT + "/_test/speicher?zustand=keinrecht");
  await page.reload();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.click("#ctfz #btnVorlagen");
  await page.locator("#ctfz #vHinweis:not(.hidden)").waitFor();
  assert.match(await page.locator("#ctfz #vHinweis").textContent(), /konnten nicht geladen werden: HTTP 403/);
  assert.equal(await page.locator("#ctfz #vNeu").isVisible(), false);
  await page.click("#ctfz #vSchliessen");
  await waehle(page, 4);
  await page.click("#ctfz #btnBescheinigung");
  await page.locator("#ctfz #bKeineVorlage:not(.hidden)").waitFor();
  assert.match(await page.locator("#ctfz #bKeineVorlage").textContent(), /nicht verfügbar/);
  assert.equal(await page.locator("#ctfz #bSenden").isDisabled(), true);
});

test("Bescheinigung senden: zuletzt benutzte Vorlage ist vorausgewählt", async () => {
  const { page } = await oeffnen();
  await bescheinigungOeffnen(page, 4);
  await page.selectOption("#ctfz #bVorlage", { label: "Andere Vorlage" });
  await page.setInputFiles("#ctfz #bDatei", PDF);
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #bSenden");
  await page.locator("#ctfz #meldung:not(.hidden)", { hasText: /^Bescheinigung an / }).waitFor();
  assert.equal((await mails())[0].betreff, "Anderer Betreff");
  // Nächste Person in Schritt 2: Clara erst melden, dann öffnen
  await waehle(page, 3);
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #btnGemeldet");
  await page.locator("#ctfz #meldung", { hasText: /Personen gespeichert/ }).waitFor();
  await page.check('#ctfz tr[data-person="3"] .wahl');
  await page.click("#ctfz #btnBescheinigung");
  await page.locator("#ctfz #bescheinigung:not(.hidden)").waitFor();
  assert.equal(await page.locator("#ctfz #bVorlage option:checked").textContent(), "Andere Vorlage");
});

// ---- Jahreslauf ----

const jZeilen = (page) =>
  page.locator("#ctfz #jTabelle tbody tr").evaluateAll((trs) =>
    trs.map((tr) => [tr.dataset.jahreslauf, tr.querySelector(".wahl").checked, tr.innerText.split("\t").map((t) => t.trim()).filter(Boolean)]),
  );

test("Jahreslauf: Liste mit Vorauswahl, Rückfrage, Entfernen nur aus Stufe 5", async () => {
  await fetch(CT + "/_test/reset");
  const { page, errors } = await (async () => {
    const o = await oeffnen();
    await fetch(CT + "/_test/fzjahr?person=1"); // Anna ohne Jahr
    await o.page.click("#ctfz #aktualisieren");
    return o;
  })();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.locator('#ctfz tr[data-person="1"]', { hasText: "–" }).waitFor();
  const J = new Date().getFullYear();
  await page.click("#ctfz #btnJahreslauf");
  await page.locator("#ctfz #jahreslauf:not(.hidden)").waitFor();
  // Hinweis außerhalb von Januar
  assert.equal(await page.locator("#ctfz #jHinweisMonat").isVisible(), new Date().getMonth() !== 0);
  // Ben (FZ läuft dieses Jahr ab) vorausgewählt, Anna (ohne Jahr) nicht; Ina (gültig) und
  // Hans (nicht in „FZ erforderlich“) fehlen
  assert.deepEqual(await jZeilen(page), [
    ["2", true, ["Bald, Ben", String(J - 5), String(J)]],
    ["1", false, ["Aktuell, Anna", "kein Jahr eingetragen", "–"]],
  ]);
  assert.equal(await page.locator("#ctfz #jAusfuehren").textContent(), "1 ausgewählte als fällig setzen");

  let frage = "";
  page.once("dialog", (d) => {
    frage = d.message();
    d.accept();
  });
  await page.click("#ctfz #jAusfuehren");
  const m = page.locator("#ctfz #meldung:not(.hidden)", { hasText: /^Jahreslauf:/ });
  await m.waitFor();
  assert.match(frage, /aus „Schritt 5 eingesehen“ entfernen/);
  assert.match(frage, /Bald, Ben \(\d{4}\)/);
  assert.doesNotMatch(frage, /Anna/);
  assert.equal(await m.textContent(), "Jahreslauf: 1 von 1 Personen sind jetzt fällig.");
  assert.equal(await page.locator("#ctfz #jahreslauf").isVisible(), false);

  const w = await schreibAnfragen();
  assert.deepEqual(w.map((r) => [r.method, r.path]), [["DELETE", "/api/groups/2431/members/2"]]);
  assert.equal(w[0].csrf, "csrf-test-token");
  // Ben wird sofort als fällig angezeigt, das FZ-Jahr bleibt stehen
  assert.match(await zeileVon(page, 2), new RegExp(`Schritt 2 · fällig\\t.*${J - 5}`));
  assert.deepEqual(errors, []);
});

test("Jahreslauf: Stand in CT wird vor dem Entfernen neu geprüft", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.click("#ctfz #btnJahreslauf");
  await page.locator("#ctfz #jahreslauf:not(.hidden)").waitFor();
  // Inzwischen wurde in CT ein neues FZ für Ben eingetragen
  await fetch(CT + `/_test/fzjahr?person=2&jahr=${new Date().getFullYear()}`);
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #jAusfuehren");
  const m = page.locator("#ctfz #meldung.fehlerhaft:not(.hidden)", { hasText: /^Jahreslauf:/ });
  await m.waitFor();
  assert.equal(
    await m.textContent(),
    "Jahreslauf: 0 von 1 Personen sind jetzt fällig. Nicht geändert, weil der Stand in CT inzwischen anders ist: Bald, Ben.",
  );
  assert.deepEqual(await schreibAnfragen(), []);
  assert.deepEqual(errors, []);
});

test("Jahreslauf: abbrechen ändert nichts; leere Liste wird erklärt", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await page.click("#ctfz #btnJahreslauf");
  page.once("dialog", (d) => d.dismiss());
  await page.click("#ctfz #jAusfuehren");
  await page.click("#ctfz #jSchliessen");
  assert.deepEqual(await schreibAnfragen(), []);
  // Ohne ablaufende FZ: Hinweis statt Liste, Knopf gesperrt
  await page.click("#ctfz #btnJahreslauf");
  await page.uncheck('#ctfz #jTabelle tr[data-jahreslauf="2"] .wahl');
  assert.equal(await page.locator("#ctfz #jAusfuehren").isDisabled(), true);
  await fetch(CT + `/_test/fzjahr?person=2&jahr=${new Date().getFullYear()}`);
  await page.click("#ctfz #aktualisieren");
  await page.locator("#ctfz #status.hidden").waitFor({ state: "attached" });
  await page.click("#ctfz #btnJahreslauf");
  await page.locator("#ctfz #jLeer:not(.hidden)").waitFor();
  assert.equal(await page.locator("#ctfz #jTabelle").isVisible(), false);
  assert.equal(await page.locator("#ctfz #jAusfuehren").isDisabled(), true);
});

test("Jahreslauf lädt beim Öffnen frisch aus CT, ohne „Aktualisieren“", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  // In CT wurde inzwischen ein neues FZ für Ben eingetragen; die Übersicht kennt das noch nicht
  await fetch(CT + `/_test/fzjahr?person=2&jahr=${new Date().getFullYear()}`);
  await page.click("#ctfz #btnJahreslauf");
  await page.locator("#ctfz #jLeer:not(.hidden)").waitFor();
  assert.equal(await page.locator("#ctfz #jTabelle").isVisible(), false);
  assert.deepEqual(errors, []);
});

test("Mailvorlagen und Jahreslauf sind eigene Ansichten ohne Übersicht", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const sichtbar = async () =>
    Object.fromEntries(
      await Promise.all(
        ["inhalt", "vorlagen", "jahreslauf", "btnUebersicht"].map(async (id) => [id, await page.locator(`#ctfz #${id}`).isVisible()]),
      ),
    );
  assert.deepEqual(await sichtbar(), { inhalt: true, vorlagen: false, jahreslauf: false, btnUebersicht: false });
  // Die beiden Knöpfe stehen rechtsbündig mit dem Feld „Schritt 4“
  const rechts = (sel) => page.locator(sel).evaluate((e) => e.getBoundingClientRect().right);
  assert.ok(Math.abs((await rechts("#ctfz #btnJahreslauf")) - (await rechts("#ctfz .zaehler-feld:last-child"))) < 1);
  assert.ok((await rechts("#ctfz #aktualisieren")) < (await rechts("#ctfz #btnVorlagen")) - 200);

  await page.click("#ctfz #btnJahreslauf");
  await page.locator("#ctfz #jahreslauf:not(.hidden)").waitFor(); // lädt vorher frisch aus CT
  assert.deepEqual(await sichtbar(), { inhalt: false, vorlagen: false, jahreslauf: true, btnUebersicht: true });
  // Ben steht nur einmal auf der Seite (in der Liste des Jahreslaufs)
  assert.equal(await page.locator("#ctfz", { hasText: "Bald, Ben" }).locator("text=Bald, Ben").filter({ visible: true }).count(), 1);
  await page.click("#ctfz #jSchliessen");
  assert.deepEqual(await sichtbar(), { inhalt: true, vorlagen: false, jahreslauf: false, btnUebersicht: false });

  await page.click("#ctfz #btnVorlagen");
  assert.deepEqual(await sichtbar(), { inhalt: false, vorlagen: true, jahreslauf: false, btnUebersicht: true });
  assert.equal(await page.locator("#ctfz #btnVorlagen.aktiv").count(), 1);
  // direkt zur anderen Ansicht wechseln
  await page.click("#ctfz #btnJahreslauf");
  await page.locator("#ctfz #jahreslauf:not(.hidden)").waitFor(); // lädt vorher frisch aus CT
  assert.deepEqual(await sichtbar(), { inhalt: false, vorlagen: false, jahreslauf: true, btnUebersicht: true });
  await page.click("#ctfz #btnUebersicht");
  assert.deepEqual(await sichtbar(), { inhalt: true, vorlagen: false, jahreslauf: false, btnUebersicht: false });

  // „Aktualisieren“ führt aus einer Ansicht zurück zur Übersicht
  await page.click("#ctfz #btnVorlagen");
  await page.click("#ctfz #aktualisieren");
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  assert.deepEqual(await sichtbar(), { inhalt: true, vorlagen: false, jahreslauf: false, btnUebersicht: false });
  assert.deepEqual(errors, []);
});

// ---- Antrag gestellt (4.1) und nachfassen (6) ----

test("Antrag gestellt: aus Schritt 3 und 3b nach 3a, Entfernen aus 4 und 6", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await waehle(page, 10); // Jonas: Schritt 3 + 3b
  await waehle(page, 5); // Eva: Schritt 3
  await waehle(page, 11); // Lena: schon Schritt 3a, wird nicht geändert
  assert.equal(await page.locator("#ctfz #btnAntrag").isDisabled(), false);
  let frage = "";
  page.once("dialog", (d) => {
    frage = d.message();
    d.accept();
  });
  await page.click("#ctfz #btnAntrag");
  const m = page.locator("#ctfz #meldung:not(.hidden)", { hasText: /Personen gespeichert/ });
  await m.waitFor();
  assert.match(frage, /„Antrag gestellt“.*Schritt 4.1/);
  assert.match(frage, /Nach, Jonas/);
  assert.match(frage, /Post, Eva/);
  assert.doesNotMatch(frage, /Antrag, Lena/);
  assert.equal(await m.textContent(), "2 von 2 Personen gespeichert.");
  const w = await schreibAnfragen();
  assert.deepEqual(w.map((r) => [r.method, r.path]).sort(), [
    ["DELETE", "/api/groups/2425/members/10"],
    ["DELETE", "/api/groups/2434/members/10"],
    ["DELETE", "/api/groups/2434/members/5"],
    ["PUT", "/api/groups/2428/members/10"],
    ["PUT", "/api/groups/2428/members/5"],
  ]);
  // erst aufnehmen, dann entfernen
  assert.ok(w.findIndex((r) => r.path.endsWith("/2428/members/10")) < w.findIndex((r) => r.path.endsWith("/2434/members/10")));
  assert.match(await zeileVon(page, 10), /Schritt 4.1 · beantragt/);
  assert.match(await zeileVon(page, 5), /Schritt 4.1 · beantragt/);
  assert.deepEqual(errors, []);
});

test("FZ eingesehen aus Schritt 3a: Jahr setzen, nach 4, aus 4.1 entfernen", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const J = new Date().getFullYear();
  await waehle(page, 11); // Lena: Schritt 3a
  assert.equal(await page.locator("#ctfz #btnAntrag").isDisabled(), true);
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #btnEingesehen");
  await page.locator("#ctfz #meldung:not(.hidden)", { hasText: /Personen gespeichert/ }).waitFor();
  const w = await schreibAnfragen();
  assert.deepEqual(w.map((r) => [r.method, r.path]), [
    ["PATCH", "/api/persons/11"],
    ["PUT", "/api/groups/2431/members/11"],
    ["DELETE", "/api/groups/2428/members/11"],
  ]);
  assert.match(await zeileVon(page, 11), new RegExp(`Schritt 5 · eingesehen\\t.*\\t${J}\\t`));
  assert.deepEqual(errors, []);
});

test("Pfeil: Gruppen, die das FZ erforderlich machen; erst beim Aufklappen gelesen", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  let reqs = await (await fetch(CT + "/_test/requests")).json();
  assert.ok(!reqs.some((r) => /\/persons\/\d+\/groups|hierarchies/.test(r.path)));

  // Der Pfeil steht zwischen Auswahlhäkchen und Name
  const anna = page.locator('#ctfz tr[data-person="1"]');
  assert.equal(await anna.locator("td:nth-child(1) input.wahl").count(), 1);
  assert.equal(await anna.locator("td:nth-child(2) button.pfeil").count(), 1);
  // Größe wie in der Extension Präventionstraining
  assert.equal(await anna.locator("button.pfeil").evaluate((b) => getComputedStyle(b).fontSize), "22px");
  assert.equal(await anna.locator("td:nth-child(3)").innerText(), "Aktuell, Anna");

  await anna.locator("button.pfeil").click();
  const details = page.locator('#ctfz tr[data-details="1"]');
  await details.locator("li").first().waitFor();
  assert.equal(await anna.locator("button.pfeil").getAttribute("aria-expanded"), "true");
  assert.deepEqual(await details.locator("li").allInnerTexts(), [
    "Jungschar-MA (Leiter)",
    "Kinderkirche Technik (Mitarbeiter)",
  ]);
  assert.equal(await details.locator("a").first().getAttribute("href"), "/groups/500");

  // Person ohne KJF-Gruppe
  await page.locator('#ctfz tr[data-person="6"] button.pfeil').click();
  await page.locator('#ctfz tr[data-details="6"]').filter({ hasText: "keine Gruppe" }).waitFor();

  // Zuklappen; erneutes Aufklappen liest nicht noch einmal (Schein-CT: 3 je Seite → 2 Seiten)
  const annaGruppen = () =>
    fetch(CT + "/_test/requests").then((r) => r.json()).then((rs) => rs.filter((r) => r.path === "/api/persons/1/groups").length);
  assert.equal(await annaGruppen(), 2);
  await anna.locator("button.pfeil").click();
  assert.equal(await details.count(), 0);
  await anna.locator("button.pfeil").click();
  await details.locator("li").first().waitFor();
  reqs = await (await fetch(CT + "/_test/requests")).json();
  assert.deepEqual([...new Set(reqs.map((r) => r.method))], ["GET"]);
  assert.equal(await annaGruppen(), 2);
  assert.equal(reqs.filter((r) => r.path === "/api/groups/hierarchies").length, 1);
  assert.deepEqual(errors, []);
});

// ---- Automatische Gruppenmitgliedschaften starten ----

test("Autom. Gruppenmitgliedschaften: KJF-Untergruppen von unten, dann KJF- und FZ-Gruppen, ohne Pause, danach neu laden", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  await fetch(CT + "/_test/reset"); // Anfragen des ersten Ladens vergessen
  let frage = "";
  page.once("dialog", (d) => {
    frage = d.message();
    d.accept();
  });
  const beginn = Date.now();
  await page.click("#ctfz #btnRegeln");
  const m = page.locator("#ctfz #meldung:not(.hidden)", { hasText: /^Automatische Mitgliedschaften gestartet/ });
  await m.waitFor();
  assert.ok(Date.now() - beginn < 3000, "keine Pause zwischen den Gruppen");
  assert.equal(
    await m.textContent(),
    "Automatische Mitgliedschaften gestartet: 5 von 5 Gruppen. CT hat 2 Personen aufgenommen, 0 geändert " +
      "und 1 entfernt. Die Übersicht ist auf dem neuen Stand.",
  );
  assert.match(
    frage,
    /\n\n• Kinderkirche Technik\n• Jungschar-MA\n• KJF aktuelle Leiter\+MA\n• Schritt 1 · erforderlich\n• Schritt 2 · fällig$/,
  );
  assert.doesNotMatch(frage, /Sekunden/);

  const alle = await (await fetch(CT + "/_test/requests")).json();
  const w = alle.filter((r) => r.method !== "GET");
  // 502 meldet beim ersten Start runsNeeded und wird deshalb noch einmal gestartet
  assert.deepEqual(w.map((r) => [r.method, r.path]), [
    ["POST", "/api/dynamicgroups/502/refresh"],
    ["POST", "/api/dynamicgroups/502/refresh"],
    ["POST", "/api/dynamicgroups/500/refresh"],
    ["POST", "/api/dynamicgroups/331/refresh"],
    ["POST", "/api/dynamicgroups/2392/refresh"],
    ["POST", "/api/dynamicgroups/2419/refresh"],
  ]);
  assert.ok(w.every((r) => r.csrf === "csrf-test-token"));
  // erst Gruppenbaum und alle Gruppen geprüft (fremde Gruppe 600 nie), danach die Übersicht neu geladen
  const iRefresh = alle.findIndex((r) => r.method === "POST");
  assert.ok(alle.slice(0, iRefresh).every((r) => /^\/api\/(groups\/\d+|groups\/hierarchies|csrftoken)$/.test(r.path)));
  assert.ok(!alle.some((r) => r.path.includes("/600")));
  assert.ok(alle.slice(alle.findLastIndex((r) => r.method === "POST")).some((r) => r.path.endsWith("/members")));
  assert.equal(await page.locator("#ctfz #btnRegeln").isDisabled(), false);
  assert.deepEqual(errors, []);
});

test("Autom. Gruppenmitgliedschaften: Abbrechen ändert nichts, fehlendes Recht wird erklärt", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  page.once("dialog", (d) => d.dismiss());
  await page.click("#ctfz #btnRegeln");
  await page.locator("#ctfz #meldung.hidden").waitFor({ state: "attached" });
  assert.deepEqual(await schreibAnfragen(), []);

  await fetch(CT + "/_test/regelrecht?an=0");
  page.once("dialog", (d) => d.accept());
  await page.click("#ctfz #btnRegeln");
  const m = page.locator("#ctfz #meldung.fehlerhaft:not(.hidden)", { hasText: /gestartet/ });
  await m.waitFor();
  assert.match(await m.textContent(), /^Automatische Mitgliedschaften gestartet: 0 von 5 Gruppen\..* Fehler: Kinderkirche Technik: keine Berechtigung/);
  assert.match(await m.textContent(), /Recht „Berechtigungen verwalten“/);
  // nach dem ersten „keine Berechtigung“ wird abgebrochen, die Übersicht trotzdem neu geladen
  assert.deepEqual((await schreibAnfragen()).map((r) => r.path), ["/api/dynamicgroups/502/refresh"]);
});

test("Kopfzeile: „Starte alle …“ vor „Aktualisieren“, beide blau mit weißer Schrift", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const ids = await page.locator("#ctfz button").evaluateAll((bs) => bs.map((b) => b.id));
  assert.equal(ids.indexOf("btnRegeln") + 1, ids.indexOf("aktualisieren"));
  for (const id of ["btnRegeln", "aktualisieren"]) {
    const farben = await page.locator(`#ctfz #${id}`).evaluate((b) => {
      const c = getComputedStyle(b);
      return [c.backgroundColor, c.color];
    });
    assert.deepEqual(farben, ["rgb(9, 105, 218)", "rgb(255, 255, 255)"]);
  }
});

test("Abstand zwischen „Gruppe in CT öffnen“ und der Filterzeile", async () => {
  const { page } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  const linkUnten = await page.locator("#ctfz .zaehler-feld .ct-link").first().evaluate((e) => e.getBoundingClientRect().bottom);
  const filterOben = await page.locator("#ctfz .filter").evaluate((e) => e.getBoundingClientRect().top);
  assert.ok(filterOben - linkUnten >= 20, `Abstand ${filterOben - linkUnten}px`);
});
