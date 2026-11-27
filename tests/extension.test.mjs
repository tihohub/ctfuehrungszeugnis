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
  const ctx = await browser.newContext();
  if (angemeldet) await ctx.addCookies([{ name: "ct_session", value: "angemeldet", url: CT }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(EXT);
  return { page, errors };
}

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

test("Übersicht: Zähler, Zeilen, Hinweise; nur lesende Anfragen", async () => {
  const { page, errors } = await oeffnen();
  await page.locator("#ctfz #inhalt:not(.hidden)").waitFor();
  assert.equal(await page.locator("#ctfz #version").textContent(), "v0.1");
  assert.equal(await page.locator("#ctfz #testHinweis").isVisible(), true);

  const zaehler = await page
    .locator("#ctfz .zaehler-knopf")
    .evaluateAll((bs) => bs.map((b) => b.innerText.replace(/\s+/g, " ").trim()));
  assert.deepEqual(zaehler, [
    "8 FZ erforderlich (gesamt)",
    "1 FZ fällig",
    "1 Bei EC West gemeldet",
    "2 Bescheinigung an MA gesendet",
    "4 FZ eingesehen",
    "1 ohne Stufe",
  ]);

  assert.equal(await page.locator("#ctfz #anzahl").textContent(), "9 von 9 Personen");
  const text = (await zeilenText(page)).join("\n");
  assert.match(text, /Ohne, Felix\tohne Stufe/);
  assert.match(text, /Wartet, David\t3 · Bei EC West gemeldet\t.*\(30 Tage\).*wartet lange/);
  assert.match(text, /Doppelt, Greta\t4 · Bescheinigung an MA gesendet.*mehreren Stufen: 3, 4/);
  assert.match(text, /Weg, Hans\t5 · FZ eingesehen.*abgelaufen.*nicht in „FZ erforderlich“/);
  const J = new Date().getFullYear();
  assert.match(text, new RegExp(`Alt, Ina\t5 · FZ eingesehen\t.*\t${J - 3}\t${J + 2}`));
  assert.match(text, /Bald, Ben.*läuft dieses Jahr ab/);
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
  const namen = async () =>
    (await zeilenText(page)).map((t) => t.split("\t")[0]).sort();

  await page.selectOption("#ctfz #filterStufe", "5");
  assert.deepEqual(await namen(), ["Aktuell, Anna", "Alt, Ina", "Bald, Ben", "Weg, Hans"]);
  await page.check("#ctfz #filterLaeuftAb");
  assert.deepEqual(await namen(), ["Bald, Ben", "Weg, Hans"]);
  await page.uncheck("#ctfz #filterLaeuftAb");

  await page.selectOption("#ctfz #filterStufe", "alle");
  await page.check("#ctfz #filterWartet");
  assert.deepEqual(await namen(), ["Wartet, David"]);
  await page.uncheck("#ctfz #filterWartet");

  await page.check("#ctfz #filterOhneJahr");
  assert.deepEqual(await namen(), ["Doppelt, Greta", "Neu, Clara", "Ohne, Felix", "Post, Eva"]);
  await page.uncheck("#ctfz #filterOhneJahr");

  await page.fill("#ctfz #filterSuche", "eva");
  assert.deepEqual(await namen(), ["Post, Eva"]);
  await page.fill("#ctfz #filterSuche", "");

  await page.click('#ctfz .zaehler-knopf[data-stufe="2"]');
  assert.equal(await page.locator("#ctfz #filterStufe").inputValue(), "2");
  assert.deepEqual(await namen(), ["Neu, Clara"]);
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
