// CT Führungszeugnis – Anzeige und Bedienung

const VERSION = "__CT_VERSION__";

const $ = (id) => document.getElementById(id);
let ZEILEN = [];
let AUFGERAEUMT = false; // alte Bescheinigungen einmal pro Aufruf löschen
let B_ZEILE = null; // Person, an die gerade eine Bescheinigung gesendet wird
let B_DATEI = null; // ausgewählte Bescheinigung (PDF)
const AUSWAHL = new Set(); // ausgewählte Personen (IDs)

function heuteText() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

function datumDeutsch(iso) {
  if (!iso) return "";
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

function stufenName(nr) {
  if (nr === null) return "ohne Stufe";
  const s = EINSTELLUNGEN.stufen.find((x) => x.nr === nr);
  return s ? `${nr} · ${s.name}` : String(nr);
}

function el(tag, attrs = {}, ...kinder) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const k of kinder) if (k) e.append(k);
  return e;
}

function filterWerte() {
  return {
    stufe: $("filterStufe").value,
    wartetLange: $("filterWartet").checked,
    laeuftAb: $("filterLaeuftAb").checked,
    ohneJahr: $("filterOhneJahr").checked,
    suche: $("filterSuche").value,
  };
}

function zeigeZaehler() {
  const z = zaehlen(EINSTELLUNGEN, ZEILEN);
  const box = $("zaehler");
  box.replaceChildren();
  const knopf = (wert, text, anzahl) => {
    const b = el("button", { type: "button", class: "zaehler-knopf", "data-stufe": wert });
    b.append(el("span", { class: "zahl", text: String(anzahl) }), el("span", { text }));
    b.addEventListener("click", () => {
      $("filterStufe").value = wert;
      zeigeTabelle();
    });
    box.append(b);
  };
  knopf("alle", "FZ erforderlich (gesamt)", z.gesamt);
  for (const s of EINSTELLUNGEN.stufen) if (s.nr > 1) knopf(String(s.nr), s.name, z[s.nr]);
  if (z.ohne) knopf("ohne", "ohne Stufe", z.ohne);
}

function ausgewaehlteZeilen() {
  return ZEILEN.filter((r) => AUSWAHL.has(r.personId));
}

function zeigeAuswahl() {
  const gewaehlt = ausgewaehlteZeilen();
  $("auswahl").textContent = `${gewaehlt.length} ausgewählt`;
  $("btnGemeldet").disabled = !gewaehlt.some((r) => aktionMoeglich("gemeldet", r));
  $("btnEingesehen").disabled = !gewaehlt.some((r) => aktionMoeglich("eingesehen", r));
  $("btnBescheinigung").disabled = !(
    gewaehlt.length === 1 && aktionMoeglich("bescheinigung", gewaehlt[0])
  );
  const sichtbar = filtern(ZEILEN, filterWerte());
  const alle = $("alleAuswaehlen");
  alle.checked = sichtbar.length > 0 && sichtbar.every((r) => AUSWAHL.has(r.personId));
}

function zeigeTabelle() {
  const zeilen = filtern(ZEILEN, filterWerte());
  const tbody = $("tabelle").querySelector("tbody");
  tbody.replaceChildren();
  for (const r of zeilen) {
    const wahl = el("input", { type: "checkbox", class: "wahl", title: "auswählen" });
    wahl.checked = AUSWAHL.has(r.personId);
    wahl.addEventListener("change", () => {
      if (wahl.checked) AUSWAHL.add(r.personId);
      else AUSWAHL.delete(r.personId);
      zeigeAuswahl();
    });
    const name = r.url
      ? el("a", { href: r.url, target: "_blank", rel: "noopener", text: r.name })
      : r.name;
    const seit = r.seit
      ? `${datumDeutsch(r.seit)} (${r.tage === 0 ? "heute" : `${r.tage} ${r.tage === 1 ? "Tag" : "Tage"}`})`
      : "";
    const merkmale = [...r.hinweise];
    if (r.wartetLange) merkmale.unshift("wartet lange");
    if (r.abgelaufen) merkmale.unshift("abgelaufen");
    else if (r.laeuftAb) merkmale.unshift("läuft dieses Jahr ab");
    const tr = el(
      "tr",
      { "data-person": String(r.personId), class: r.hinweise.length ? "warnung" : "" },
      el("td", {}, wahl),
      el("td", {}, name),
      el("td", { text: stufenName(r.stufe) }),
      el("td", { text: seit }),
      el("td", { text: r.fzJahr ? String(r.fzJahr) : "–" }),
      el("td", { text: r.gueltigBis ? String(r.gueltigBis) : "–" }),
      el("td", { text: merkmale.join(" · ") }),
    );
    tbody.append(tr);
  }
  $("anzahl").textContent = `${zeilen.length} von ${ZEILEN.length} Personen`;
  zeigeAuswahl();
}

function fehler(text) {
  $("status").classList.add("hidden");
  $("fehler").textContent = text;
  $("fehler").classList.remove("hidden");
}

function meldung(text, fehlerhaft = false) {
  const m = $("meldung");
  m.textContent = text;
  m.classList.toggle("fehlerhaft", fehlerhaft);
  m.classList.toggle("hidden", !text);
}

async function laden() {
  $("fehler").classList.add("hidden");
  $("status").textContent = "Daten werden geladen …";
  $("status").classList.remove("hidden");
  try {
    const nutzer = await ladeNutzer();
    if (!nutzer || nutzer.id === -1) {
      fehler("Bitte zuerst in CT anmelden.");
      return;
    }
    const { mitglieder, personen } = await ladeDaten(EINSTELLUNGEN);
    ZEILEN = aufbereiten(EINSTELLUNGEN, mitglieder, personen, heuteText());
    for (const id of [...AUSWAHL]) if (!ZEILEN.some((r) => r.personId === id)) AUSWAHL.delete(id);
    zeigeZaehler();
    zeigeTabelle();
    $("status").classList.add("hidden");
    $("inhalt").classList.remove("hidden");
    if (!AUFGERAEUMT) {
      AUFGERAEUMT = true;
      // Im Hintergrund: versendete Bescheinigungen der letzten Wochen aus CT löschen
      const ids = ZEILEN.filter((r) => [4, 5].includes(r.stufe) && r.tage !== null && r.tage <= 30)
        .map((r) => r.personId);
      anhaengeAufraeumen(EINSTELLUNGEN, ids).catch(() => {});
    }
  } catch (e) {
    fehler("Die Daten konnten nicht geladen werden. " + e.message);
  }
}

// Führt eine Aktion für alle passenden ausgewählten Personen aus, nach Rückfrage
async function ausfuehren(aktion, frage, schritt) {
  const betroffen = ausgewaehlteZeilen().filter((r) => aktionMoeglich(aktion, r));
  if (!betroffen.length) return;
  const namen = betroffen.slice(0, 10).map((r) => "• " + r.name);
  if (betroffen.length > 10) namen.push(`… und ${betroffen.length - 10} weitere`);
  if (!confirm(`${frage}\n\n${namen.join("\n")}`)) return;

  $("btnGemeldet").disabled = $("btnEingesehen").disabled = true;
  meldung("Wird gespeichert …");
  const fehlerListe = [];
  const hinweise = [];
  let ok = 0;
  for (const r of betroffen) {
    try {
      const offen = (await schritt(r)) || [];
      ok += 1;
      AUSWAHL.delete(r.personId);
      if (offen.length)
        hinweise.push(`${r.name}: aus Stufe ${offen.join(", ")} nicht entfernt (wird beim täglichen Lauf bereinigt)`);
    } catch (e) {
      fehlerListe.push(`${r.name}: ${e.message}`);
    }
  }
  await laden();
  let text = `${ok} von ${betroffen.length} Personen gespeichert.`;
  if (fehlerListe.length) text += ` Fehler: ${fehlerListe.join(" · ")}`;
  if (hinweise.length) text += ` Hinweis: ${hinweise.join(" · ")}`;
  meldung(text, fehlerListe.length > 0);
}

function gemeldet() {
  return ausfuehren(
    "gemeldet",
    "Diese Personen als „bei EC West gemeldet“ eintragen (Stufe 3)?",
    (r) => weiterschieben(EINSTELLUNGEN, r, 3),
  );
}

function eingesehen() {
  const jahr = Number($("fzJahr").value);
  if (!Number.isInteger(jahr) || jahr < 1990 || jahr > new Date().getFullYear()) {
    meldung("Bitte ein gültiges Jahr des Führungszeugnisses eingeben.", true);
    return;
  }
  return ausfuehren(
    "eingesehen",
    `Für diese Personen „FZ eingesehen“ mit Jahr ${jahr} eintragen (Stufe 5)?`,
    async (r) => {
      // Erst das Jahr, dann die Stufe: Scheitert das Jahr, bleibt die Stufe unverändert
      await fzJahrSetzen(EINSTELLUNGEN, r.personId, jahr);
      return weiterschieben(EINSTELLUNGEN, r, 5);
    },
  );
}

function bescheinigungOeffnen() {
  const r = ausgewaehlteZeilen()[0];
  if (!r || !aktionMoeglich("bescheinigung", r)) return;
  B_ZEILE = r;
  $("bEmpfaenger").textContent = r.name;
  $("bBetreff").textContent = EINSTELLUNGEN.mail.betreff;
  $("bVorschau").innerHTML = mailVorschau(EINSTELLUNGEN, r.vorname);
  dateiSetzen(null);
  $("bescheinigung").classList.remove("hidden");
}

// Ausgewählte Datei merken und anzeigen (über den Knopf oder per Drag & Drop)
function dateiSetzen(datei) {
  if (datei && !/\.pdf$/i.test(datei.name || "") && datei.type !== "application/pdf") {
    meldung(`„${datei.name}“ ist kein PDF. Bitte die Bescheinigung als PDF auswählen.`, true);
    return;
  }
  B_DATEI = datei || null;
  $("bDateiname").textContent = B_DATEI ? B_DATEI.name : "noch keine Datei ausgewählt";
  if (!B_DATEI) $("bDatei").value = "";
}

function bescheinigungSchliessen() {
  B_ZEILE = null;
  $("bescheinigung").classList.add("hidden");
}

async function bescheinigungAbschicken() {
  const r = B_ZEILE;
  const datei = B_DATEI;
  if (!r) return;
  if (!datei) {
    meldung("Bitte zuerst die Bescheinigung (PDF) auswählen.", true);
    return;
  }
  if (!confirm(`Mail mit der Bescheinigung „${datei.name}“ an ${r.name} senden?`)) return;
  $("bSenden").disabled = true;
  meldung("Wird gesendet …");
  try {
    const offen = (await bescheinigungSenden(EINSTELLUNGEN, r, datei)) || [];
    AUSWAHL.delete(r.personId);
    bescheinigungSchliessen();
    await laden();
    let text = `Bescheinigung an ${r.name} gesendet. CT verschickt die Mail in den nächsten Minuten.`;
    if (offen.length)
      text += ` Hinweis: aus Stufe ${offen.join(", ")} nicht entfernt (wird beim täglichen Lauf bereinigt)`;
    meldung(text);
  } catch (e) {
    meldung(`Nicht gesendet: ${e.message}`, true);
  } finally {
    $("bSenden").disabled = false;
  }
}

function start() {
  $("version").textContent = VERSION.startsWith("__") ? "Entwicklungsversion" : VERSION;
  $("testHinweis").classList.toggle("hidden", !EINSTELLUNGEN.test);
  $("fzJahr").value = String(new Date().getFullYear());
  const sel = $("filterStufe");
  sel.append(el("option", { value: "alle", text: "alle" }));
  for (const s of EINSTELLUNGEN.stufen)
    if (s.nr > 1) sel.append(el("option", { value: String(s.nr), text: stufenName(s.nr) }));
  sel.append(el("option", { value: "ohne", text: "ohne Stufe" }));
  for (const id of ["filterStufe", "filterWartet", "filterLaeuftAb", "filterOhneJahr"])
    $(id).addEventListener("change", zeigeTabelle);
  $("filterSuche").addEventListener("input", zeigeTabelle);
  $("alleAuswaehlen").addEventListener("change", () => {
    for (const r of filtern(ZEILEN, filterWerte())) {
      if ($("alleAuswaehlen").checked) AUSWAHL.add(r.personId);
      else AUSWAHL.delete(r.personId);
    }
    zeigeTabelle();
  });
  $("aktualisieren").addEventListener("click", () => {
    meldung("");
    laden();
  });
  $("btnGemeldet").addEventListener("click", gemeldet);
  $("btnEingesehen").addEventListener("click", eingesehen);
  $("btnBescheinigung").addEventListener("click", bescheinigungOeffnen);
  $("bAbbrechen").addEventListener("click", bescheinigungSchliessen);
  $("bSenden").addEventListener("click", bescheinigungAbschicken);
  $("bWaehlen").addEventListener("click", () => $("bDatei").click());
  $("bDatei").addEventListener("change", () => dateiSetzen($("bDatei").files[0] || null));
  const ablage = $("bAblage");
  ablage.addEventListener("dragover", (e) => {
    e.preventDefault();
    ablage.classList.add("ziehen");
  });
  ablage.addEventListener("dragleave", () => ablage.classList.remove("ziehen"));
  ablage.addEventListener("drop", (e) => {
    e.preventDefault();
    ablage.classList.remove("ziehen");
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) dateiSetzen(f);
  });
  laden();
}

start();
