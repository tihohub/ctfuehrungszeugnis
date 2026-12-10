// CT Führungszeugnis – Anzeige und Bedienung

const VERSION = "__CT_VERSION__";

const $ = (id) => document.getElementById(id);
let ZEILEN = [];
let B_ZEILE = null; // Person, an die gerade eine Bescheinigung gesendet wird
let B_DATEI = null; // ausgewählte Bescheinigung (PDF)
let VORLAGEN = { ordner: null, vorlagen: [], fehler: null }; // Mailvorlagen aus CT
let VORLAGEN_GELADEN = Promise.resolve(); // läuft gerade ein Laden der Vorlagen?
let V_BEARBEITET = null; // Vorlage, die gerade bearbeitet wird (null = neue)
const VORLAGE_MERKEN = "ctfz-letzte-vorlage"; // zuletzt benutzte Vorlage (nur in diesem Browser)
const AUSWAHL = new Set(); // ausgewählte Personen (IDs)
const AUFGEKLAPPT = new Set(); // Personen, deren KJF-Gruppen gerade angezeigt werden (IDs)
const FZ_GRUPPEN = new Map(); // geladene KJF-Gruppen je Person (ID → Liste)
let ANSICHT = "uebersicht"; // "uebersicht", "vorlagen" oder "jahreslauf"
let GELADEN = false; // wurden die Daten der Übersicht schon geladen?
let SCHRITT = "alle"; // angezeigter Schritt (Kennung der Stufe oder "alle"), gewählt über die Kästen

// Mailvorlagen und Jahreslauf sind eigene Ansichten: Solange eine offen ist, ist die
// Übersicht (Dashboard) ausgeblendet.
function ansichtZeigen(name) {
  ANSICHT = name;
  $("inhalt").classList.toggle("hidden", name !== "uebersicht" || !GELADEN);
  $("vorlagen").classList.toggle("hidden", name !== "vorlagen");
  $("jahreslauf").classList.toggle("hidden", name !== "jahreslauf");
  $("btnUebersicht").classList.toggle("hidden", name === "uebersicht");
  $("btnVorlagen").classList.toggle("aktiv", name === "vorlagen");
  $("btnJahreslauf").classList.toggle("aktiv", name === "jahreslauf");
}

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

// Anzeige „Schritt 2 · fällig“ für Stufe 2 usw. (Nummer wie im Gruppennamen in CT)
function schrittName(stufe) {
  const s = EINSTELLUNGEN.stufen.find((x) => x.nr === stufe);
  return s && s.schritt ? `Schritt ${s.schritt} · ${s.name}` : "–";
}

function schritteText(stufen) {
  return stufen.map((nr) => `Schritt ${schrittNr(EINSTELLUNGEN, nr)}`).join(", ");
}

// Wechsel des angezeigten Schritts: Auswahl aufheben, damit keine Personen aus anderen
// Schritten ausgewählt bleiben
function schrittWaehlen(wert) {
  SCHRITT = wert;
  zeigeSchritt();
  AUSWAHL.clear();
  zeigeZaehler();
  zeigeTabelle();
}

// Text „Angezeigt wird: …“ in der Filterzeile
function zeigeSchritt() {
  $("angezeigterSchritt").textContent =
    SCHRITT === "alle" ? `alle (${schrittName(1)})` : schrittName(Number(SCHRITT));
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
    stufe: SCHRITT,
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
  const gewaehlt = SCHRITT;
  const knopf = (wert, gruppeId, zeile1, zeile2, anzahl) => {
    // „fällig“ (Stufe 2) und „nachfassen“ (Stufe 6, Schritt 4.2) sind rot hinterlegt, sobald dort
    // jemand steht (wie im Präventionstraining)
    const rot = (wert === "2" || wert === "6") && anzahl > 0;
    const b = el("button", {
      type: "button",
      class: "zaehler-knopf" + (rot ? " rot" : "") + (wert === gewaehlt ? " aktiv" : ""),
      "data-stufe": wert,
    });
    b.append(
      el("span", { class: "oben", text: zeile1 }),
      el("span", { class: "name", text: zeile2 }),
      el("span", { class: "zahl", text: String(anzahl) }),
    );
    b.addEventListener("click", () => schrittWaehlen(wert));
    // Link zur Gruppe in CT (Adresse wie CT sie selbst als frontendUrl liefert)
    const link = el("a", {
      class: "ct-link",
      href: `/groups/${gruppeId}`,
      target: "_blank",
      rel: "noopener",
      text: "Gruppe in CT öffnen",
    });
    box.append(el("div", { class: "zaehler-feld" }, b, link));
  };
  const gruppe = (nr) => EINSTELLUNGEN.stufen.find((s) => s.nr === nr).gruppeId;
  knopf("alle", gruppe(1), "Schritt 1: alle anzeigen", EINSTELLUNGEN.stufen[0].name, z.gesamt);
  for (const s of EINSTELLUNGEN.stufen)
    if (s.nr > 1) knopf(String(s.nr), s.gruppeId, `Schritt ${s.schritt}:`, s.name, z[s.nr]);
}

function ausgewaehlteZeilen() {
  return ZEILEN.filter((r) => AUSWAHL.has(r.personId));
}

function zeigeAuswahl() {
  const gewaehlt = ausgewaehlteZeilen();
  $("auswahl").textContent = `${gewaehlt.length} ausgewählt`;
  $("btnGemeldet").disabled = !gewaehlt.some((r) => aktionMoeglich("gemeldet", r));
  $("btnEingesehen").disabled = !gewaehlt.some((r) => aktionMoeglich("eingesehen", r));
  $("btnAntrag").disabled = !gewaehlt.some((r) => aktionMoeglich("antrag", r));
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
    if (r.wartetAufLauf)
      merkmale.push(
        "Neu – CT trägt die Person bis morgen automatisch in „Schritt 2 fällig“ ein. " +
          "Nächster Schritt wie üblich: bei EC West melden.",
      );
    if (r.wartetLange) merkmale.unshift("wartet lange");
    if (r.abgelaufen) merkmale.unshift("abgelaufen");
    else if (r.laeuftAb) merkmale.unshift("läuft dieses Jahr ab");
    const offen = AUFGEKLAPPT.has(r.personId);
    const pfeil = el("button", {
      type: "button",
      class: "pfeil" + (offen ? " offen" : ""),
      title: "Gruppen anzeigen, die das FZ erforderlich machen",
      "aria-label": "Gruppen anzeigen, die das FZ erforderlich machen",
      "aria-expanded": String(offen),
    });
    pfeil.addEventListener("click", () => {
      if (AUFGEKLAPPT.has(r.personId)) AUFGEKLAPPT.delete(r.personId);
      else AUFGEKLAPPT.add(r.personId);
      zeigeTabelle();
    });
    const tr = el(
      "tr",
      { "data-person": String(r.personId), class: r.hinweise.length ? "warnung" : "" },
      el("td", {}, wahl),
      el("td", { class: "pfeilzelle" }, pfeil),
      el("td", {}, name),
      el("td", { text: schrittName(r.anzeigeStufe) }),
      el("td", { text: seit }),
      el("td", { text: r.fzJahr ? String(r.fzJahr) : "–" }),
      el("td", { text: r.gueltigBis ? String(r.gueltigBis) : "–" }),
      el("td", { text: merkmale.join(" · ") }),
    );
    tbody.append(tr);
    if (offen) tbody.append(fzGruppenZeile(r));
  }
  $("anzahl").textContent = `${zeilen.length} von ${ZEILEN.length} Personen`;
  zeigeAuswahl();
}

// Aufgeklappte Zeile unter einer Person: Gruppen, die das FZ erforderlich machen.
// Gelesen wird erst beim ersten Aufklappen (nur lesend).
function fzGruppenZeile(r) {
  const inhalt = el("td", { colspan: "8", class: "fzgruppen" });
  const tr = el("tr", { class: "details", "data-details": String(r.personId) }, inhalt);
  const zeigen = (liste) => {
    if (!liste.length) {
      inhalt.replaceChildren("FZ erforderlich wegen: keine Gruppe in „KJF aktuelle Leiter+MA“ gefunden");
      return;
    }
    const ul = el("ul", {});
    for (const g of liste) {
      const name = g.url
        ? el("a", { href: g.url, target: "_blank", rel: "noopener", text: g.name })
        : g.name;
      ul.append(el("li", {}, name, g.rolle ? ` (${g.rolle})` : ""));
    }
    inhalt.replaceChildren("FZ erforderlich wegen:", ul);
  };
  if (FZ_GRUPPEN.has(r.personId)) {
    zeigen(FZ_GRUPPEN.get(r.personId));
  } else {
    inhalt.textContent = "Gruppen werden geladen …";
    ladeFzGruppen(EINSTELLUNGEN, r.personId)
      .then((liste) => {
        FZ_GRUPPEN.set(r.personId, liste);
        zeigen(liste);
      })
      .catch((e) => {
        inhalt.textContent = "Die Gruppen konnten nicht geladen werden. " + e.message;
      });
  }
  return tr;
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

// Lädt die Übersicht neu; true, wenn das geklappt hat
async function laden() {
  $("fehler").classList.add("hidden");
  $("status").textContent = "Daten werden geladen …";
  $("status").classList.remove("hidden");
  try {
    const nutzer = await ladeNutzer();
    if (!nutzer || nutzer.id === -1) {
      fehler("Bitte zuerst in CT anmelden.");
      return false;
    }
    const { mitglieder, personen } = await ladeDaten(EINSTELLUNGEN);
    FZ_GRUPPEN.clear();
    ZEILEN = aufbereiten(EINSTELLUNGEN, mitglieder, personen, heuteText());
    for (const id of [...AUSWAHL]) if (!ZEILEN.some((r) => r.personId === id)) AUSWAHL.delete(id);
    zeigeZaehler();
    zeigeTabelle();
    $("status").classList.add("hidden");
    GELADEN = true;
    ansichtZeigen(ANSICHT);
    return true;
  } catch (e) {
    fehler("Die Daten konnten nicht geladen werden. " + e.message);
    return false;
  }
}

// Führt eine Aktion für alle passenden ausgewählten Personen aus, nach Rückfrage
async function ausfuehren(aktion, frage, schritt) {
  const betroffen = ausgewaehlteZeilen().filter((r) => aktionMoeglich(aktion, r));
  if (!betroffen.length) return;
  const namen = betroffen.slice(0, 10).map((r) => "• " + r.name);
  if (betroffen.length > 10) namen.push(`… und ${betroffen.length - 10} weitere`);
  if (!confirm(`${frage}\n\n${namen.join("\n")}`)) return;

  $("btnGemeldet").disabled = $("btnEingesehen").disabled = $("btnAntrag").disabled = true;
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
        hinweise.push(`${r.name}: aus ${schritteText(offen)} nicht entfernt (wird beim täglichen Lauf bereinigt)`);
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
    "Diese Personen als „bei EC West gemeldet“ eintragen (Schritt 3)?",
    (r) => weiterschieben(EINSTELLUNGEN, r, 3),
  );
}

function antrag() {
  return ausfuehren(
    "antrag",
    "Für diese Personen „Antrag gestellt“ eintragen (Schritt 4.1)? Sie erhalten danach keine Erinnerungen mehr.",
    (r) => weiterschieben(EINSTELLUNGEN, r, 41),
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
    `Für diese Personen „FZ eingesehen“ mit Jahr ${jahr} eintragen (Schritt 5)?`,
    async (r) => {
      // Erst das Jahr, dann die Stufe: Scheitert das Jahr, bleibt die Stufe unverändert
      await fzJahrSetzen(EINSTELLUNGEN, r.personId, jahr);
      return weiterschieben(EINSTELLUNGEN, r, 5);
    },
  );
}

async function bescheinigungOeffnen() {
  await VORLAGEN_GELADEN; // Vorlagen werden beim Start im Hintergrund geladen
  const r = ausgewaehlteZeilen()[0];
  if (!r || !aktionMoeglich("bescheinigung", r)) return;
  B_ZEILE = r;
  $("bEmpfaenger").textContent = r.name;
  vorlagenAuswahlFuellen();
  vorlageAnzeigen();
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

// ---- Vorlagen-Auswahl beim Senden ----

function gemerkteVorlage() {
  try {
    return localStorage.getItem(VORLAGE_MERKEN);
  } catch {
    return null;
  }
}

function vorlageMerken(id) {
  try {
    localStorage.setItem(VORLAGE_MERKEN, String(id));
  } catch {}
}

function vorlagenAuswahlFuellen() {
  const sel = $("bVorlage");
  sel.replaceChildren();
  for (const v of VORLAGEN.vorlagen) sel.append(el("option", { value: String(v.id), text: v.name }));
  const gemerkt = gemerkteVorlage();
  if (gemerkt && VORLAGEN.vorlagen.some((v) => String(v.id) === gemerkt)) sel.value = gemerkt;
  const keine = VORLAGEN.vorlagen.length === 0;
  $("bKeineVorlage").classList.toggle("hidden", !keine);
  if (VORLAGEN.fehler) $("bKeineVorlage").textContent = "Mailvorlagen nicht verfügbar: " + VORLAGEN.fehler;
  sel.disabled = keine;
  $("bSenden").disabled = keine;
}

function gewaehlteVorlage() {
  return VORLAGEN.vorlagen.find((v) => String(v.id) === $("bVorlage").value) || null;
}

function vorlageAnzeigen() {
  const v = gewaehlteVorlage();
  $("bBetreff").textContent = v ? v.betreff : "";
  $("bVorschau").innerHTML = v && B_ZEILE ? mailVorschau(v, B_ZEILE.vorname) : "";
}

// ---- Bereich „Mailvorlagen“ ----

function vorlagenLaden() {
  VORLAGEN_GELADEN = vorlagenHolen();
  return VORLAGEN_GELADEN;
}

async function vorlagenHolen() {
  try {
    VORLAGEN = { ...(await ladeVorlagen(EINSTELLUNGEN)), fehler: null };
  } catch (e) {
    VORLAGEN = { ordner: null, vorlagen: [], fehler: e.message };
  }
  vorlagenZeigen();
  if (B_ZEILE) {
    vorlagenAuswahlFuellen();
    vorlageAnzeigen();
  }
}

function vorlagenZeigen() {
  const hinweis = $("vHinweis");
  const { ordner, vorlagen, fehler } = VORLAGEN;
  let text = "";
  if (fehler) text = `Die Mailvorlagen konnten nicht geladen werden: ${fehler}`;
  else if (!ordner)
    text =
      "Der Ordner „Mailvorlagen“ fehlt noch im Datenspeicher der Extension. Er wird einmalig angelegt " +
      "(dafür ist das Recht „Kategorien erstellen“ nötig).";
  else if (!vorlagen.length) text = "Noch keine Vorlage vorhanden.";
  hinweis.textContent = text;
  hinweis.classList.toggle("hidden", !text);
  $("vOrdnerAnlegen").classList.toggle("hidden", !!fehler || !!ordner);
  $("vStandard").classList.toggle("hidden", !ordner || vorlagen.length > 0);
  $("vNeu").classList.toggle("hidden", !ordner);
  const liste = $("vListe");
  liste.replaceChildren();
  for (const v of vorlagen) {
    const bearbeiten = el("button", { type: "button", class: "zweitrangig", text: "Bearbeiten" });
    bearbeiten.addEventListener("click", () => vorlageBearbeiten(v));
    const loeschen = el("button", { type: "button", class: "zweitrangig", text: "Löschen" });
    loeschen.addEventListener("click", () => vorlageEntfernen(v));
    liste.append(
      el("li", { "data-vorlage": String(v.id) }, el("span", { class: "vname", text: v.name }), bearbeiten, loeschen),
    );
  }
}

function vorlageBearbeiten(v) {
  V_BEARBEITET = v || null;
  $("vName").value = v ? v.name : "";
  $("vBetreff").value = v ? v.betreff : "";
  $("vText").value = v ? v.text : "";
  $("vForm").classList.remove("hidden");
  formVorschau();
}

function formVorschau() {
  $("vVorschau").innerHTML = mailVorschau({ text: $("vText").value }, "Anna");
}

async function vorlageFormSpeichern() {
  const vorlage = {
    id: V_BEARBEITET ? V_BEARBEITET.id : undefined,
    name: $("vName").value,
    betreff: $("vBetreff").value,
    text: $("vText").value,
  };
  try {
    await vorlageSpeichern(EINSTELLUNGEN, VORLAGEN.ordner, vorlage);
  } catch (e) {
    meldung(`Vorlage nicht gespeichert: ${e.message}`, true);
    return;
  }
  $("vForm").classList.add("hidden");
  meldung(`Vorlage „${vorlage.name.trim()}“ gespeichert.`);
  await vorlagenLaden();
}

async function vorlageEntfernen(v) {
  if (!confirm(`Vorlage „${v.name}“ löschen?`)) return;
  try {
    await vorlageLoeschen(EINSTELLUNGEN, VORLAGEN.ordner, v.id);
  } catch (e) {
    meldung(`Vorlage nicht gelöscht: ${e.message}`, true);
    return;
  }
  meldung(`Vorlage „${v.name}“ gelöscht.`);
  await vorlagenLaden();
}

async function ordnerAnlegen() {
  try {
    await vorlagenOrdnerAnlegen(EINSTELLUNGEN);
  } catch (e) {
    meldung(`Ordner nicht angelegt: ${e.message}`, true);
    return;
  }
  await vorlagenLaden();
}

async function standardUebernehmen() {
  try {
    await vorlageSpeichern(EINSTELLUNGEN, VORLAGEN.ordner, { ...EINSTELLUNGEN.standardVorlage });
  } catch (e) {
    meldung(`Vorlage nicht gespeichert: ${e.message}`, true);
    return;
  }
  await vorlagenLaden();
}

function vornameEinfuegen() {
  const t = $("vText");
  const start = t.selectionStart ?? t.value.length;
  const ende = t.selectionEnd ?? t.value.length;
  t.value = t.value.slice(0, start) + "{Vorname}" + t.value.slice(ende);
  t.focus();
  t.selectionStart = t.selectionEnd = start + "{Vorname}".length;
  formVorschau();
}

function bescheinigungSchliessen() {
  B_ZEILE = null;
  $("bescheinigung").classList.add("hidden");
}

async function bescheinigungAbschicken() {
  const r = B_ZEILE;
  const datei = B_DATEI;
  const vorlage = gewaehlteVorlage();
  if (!r) return;
  if (!vorlage) {
    meldung("Bitte zuerst eine Mailvorlage auswählen.", true);
    return;
  }
  if (!datei) {
    meldung("Bitte zuerst die Bescheinigung (PDF) auswählen.", true);
    return;
  }
  if (!confirm(`Mail mit der Bescheinigung „${datei.name}“ an ${r.name} senden?`)) return;
  $("bSenden").disabled = true;
  meldung("Wird gesendet …");
  try {
    const offen = (await bescheinigungSenden(EINSTELLUNGEN, r, datei, vorlageZuMail(vorlage))) || [];
    vorlageMerken(vorlage.id);
    AUSWAHL.delete(r.personId);
    bescheinigungSchliessen();
    await laden();
    let text = `Bescheinigung an ${r.name} gesendet.`;
    if (offen.length)
      text += ` Hinweis: aus ${schritteText(offen)} nicht entfernt (wird beim täglichen Lauf bereinigt)`;
    meldung(text);
  } catch (e) {
    meldung(`Nicht gesendet: ${e.message}`, true);
  } finally {
    $("bSenden").disabled = VORLAGEN.vorlagen.length === 0;
  }
}

// ---- Jahreslauf ----

const J_AUSWAHL = new Set(); // im Jahreslauf ausgewählte Personen (IDs)

// Lädt vor dem Anzeigen immer frisch aus CT, damit die Liste den aktuellen Stand zeigt
async function jahreslaufOeffnen() {
  $("btnJahreslauf").disabled = true;
  const geladen = await laden();
  $("btnJahreslauf").disabled = false;
  if (!geladen) return;
  const liste = jahreslaufListe(ZEILEN);
  J_AUSWAHL.clear();
  for (const r of liste) if (r.vorausgewaehlt) J_AUSWAHL.add(r.personId);
  $("jHinweisMonat").classList.toggle("hidden", new Date().getMonth() === 0);
  const tbody = $("jTabelle").querySelector("tbody");
  tbody.replaceChildren();
  for (const r of liste) {
    const wahl = el("input", { type: "checkbox", class: "wahl", title: "auswählen" });
    wahl.checked = J_AUSWAHL.has(r.personId);
    wahl.addEventListener("change", () => {
      if (wahl.checked) J_AUSWAHL.add(r.personId);
      else J_AUSWAHL.delete(r.personId);
      jahreslaufKnopf();
    });
    tbody.append(
      el(
        "tr",
        { "data-jahreslauf": String(r.personId) },
        el("td", {}, wahl),
        el("td", { text: r.name }),
        el("td", { text: r.fzJahr ? String(r.fzJahr) : "kein Jahr eingetragen" }),
        el("td", { text: r.gueltigBis ? String(r.gueltigBis) : "–" }),
      ),
    );
  }
  $("jLeer").classList.toggle("hidden", liste.length > 0);
  $("jTabelle").classList.toggle("hidden", liste.length === 0);
  jahreslaufKnopf();
  ansichtZeigen("jahreslauf");
}

function jahreslaufKnopf() {
  $("jAusfuehren").disabled = J_AUSWAHL.size === 0;
  $("jAusfuehren").textContent = `${J_AUSWAHL.size} ausgewählte als fällig setzen`;
}

async function jahreslaufStarten() {
  const betroffen = jahreslaufListe(ZEILEN).filter((r) => J_AUSWAHL.has(r.personId));
  if (!betroffen.length) return;
  const namen = betroffen.slice(0, 15).map((r) => `• ${r.name} (${r.fzJahr || "kein Jahr"})`);
  if (betroffen.length > 15) namen.push(`… und ${betroffen.length - 15} weitere`);
  const frage =
    "Diese Personen aus „Schritt 5 eingesehen“ entfernen? CT trägt sie danach automatisch in " +
    "„Schritt 2 fällig“ ein.";
  if (!confirm(`${frage}\n\n${namen.join("\n")}`)) return;
  $("jAusfuehren").disabled = true;
  meldung("Jahreslauf wird ausgeführt …");
  let e;
  try {
    e = await jahreslaufAusfuehren(EINSTELLUNGEN, betroffen.map((r) => r.personId), heuteText());
  } catch (err) {
    meldung("Der Jahreslauf konnte nicht ausgeführt werden. " + err.message, true);
    jahreslaufKnopf();
    return;
  }
  ansichtZeigen("uebersicht");
  await laden();
  let text = `Jahreslauf: ${e.entfernt.length} von ${betroffen.length} Personen sind jetzt fällig.`;
  if (e.uebersprungen.length)
    text += ` Nicht geändert, weil der Stand in CT inzwischen anders ist: ${e.uebersprungen.join(", ")}.`;
  if (e.fehler.length) text += ` Fehler: ${e.fehler.join(" · ")}`;
  meldung(text, e.fehler.length > 0 || e.uebersprungen.length > 0);
}

// Automatische Gruppenmitgliedschaften sofort starten (sonst erst nachts): zuerst die Untergruppen
// der KJF-Gruppe von unten, dann die KJF-Gruppe, dann die FZ-Gruppen. Danach wird die Übersicht
// immer neu geladen, auch wenn einzelne Gruppen Fehler melden.
async function regelnAusfuehren() {
  meldung("Gruppen werden geprüft …");
  $("btnRegeln").disabled = true;
  const name = (g) => (g.stufe ? schrittName(g.stufe) : g.name);
  let e = null;
  let gruppen = [];
  let nichtLesbar = [];
  try {
    const geladen = await regelGruppenLaden(EINSTELLUNGEN);
    gruppen = geladen.gruppen;
    nichtLesbar = geladen.fehler.map((f) => `${name(f)}: ${f.text}`);
    if (!gruppen.length) {
      meldung(
        "Keine der Gruppen hat eine aktive automatische Mitgliedschaft." +
          (nichtLesbar.length ? ` Nicht lesbar: ${nichtLesbar.join(" · ")}` : ""),
        nichtLesbar.length > 0,
      );
      return;
    }
    const frage =
      "Automatische Gruppenmitgliedschaften jetzt starten? CT wendet die Regeln dieser Gruppen " +
      "sofort an (sonst nachts) und nimmt dabei Personen auf oder entfernt sie.";
    if (!confirm(`${frage}\n\n${gruppen.map((g) => "• " + name(g)).join("\n")}`)) {
      meldung("");
      return;
    }
    e = await regelnStarten(EINSTELLUNGEN, gruppen, geladen.baum, (g, i) =>
      meldung(`Automatische Mitgliedschaft läuft: ${name(g)} (${i + 1} von ${gruppen.length}) …`),
    );
  } catch (err) {
    meldung("Die automatischen Mitgliedschaften konnten nicht gestartet werden. " + err.message, true);
    return;
  } finally {
    if (!e) $("btnRegeln").disabled = false;
  }
  ansichtZeigen("uebersicht");
  const neuGeladen = await laden();
  $("btnRegeln").disabled = false;
  const s = e.summe;
  let text =
    `Automatische Mitgliedschaften gestartet: ${e.gestartet.length} von ${gruppen.length} Gruppen. ` +
    `CT hat ${s.created} Personen aufgenommen, ${s.updated} geändert und ${s.deleted} entfernt. ` +
    (neuGeladen ? "Die Übersicht ist auf dem neuen Stand." : "Die Übersicht konnte nicht neu geladen werden.");
  if (e.unfertig.length)
    text += ` Noch nicht fertig (bitte später noch einmal starten): ${e.unfertig.map(name).join(", ")}.`;
  if (e.fehler.length) text += ` Fehler: ${e.fehler.map((f) => `${name(f)}: ${f.text}`).join(" · ")}`;
  if (e.fehler.some((f) => f.text.startsWith("keine Berechtigung")))
    text += " Meist fehlt dann in CT das Recht „Berechtigungen verwalten“ (CT nennt den Grund in der Meldung davor).";
  if (nichtLesbar.length) text += ` Nicht lesbar: ${nichtLesbar.join(" · ")}`;
  meldung(text, !neuGeladen || e.fehler.length > 0 || e.unfertig.length > 0 || nichtLesbar.length > 0);
}

function start() {
  $("version").textContent = VERSION.startsWith("__") ? "Entwicklungsversion" : VERSION;
  $("testHinweis").classList.toggle("hidden", !EINSTELLUNGEN.test);
  $("fzJahr").value = String(new Date().getFullYear());
  zeigeSchritt();
  for (const id of ["filterWartet", "filterLaeuftAb", "filterOhneJahr"])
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
    ansichtZeigen("uebersicht");
    laden();
  });
  const zurUebersicht = () => {
    meldung("");
    ansichtZeigen("uebersicht");
  };
  $("btnUebersicht").addEventListener("click", zurUebersicht);
  $("btnRegeln").addEventListener("click", regelnAusfuehren);
  $("btnGemeldet").addEventListener("click", gemeldet);
  $("btnEingesehen").addEventListener("click", eingesehen);
  $("btnAntrag").addEventListener("click", antrag);
  $("btnBescheinigung").addEventListener("click", bescheinigungOeffnen);
  $("bAbbrechen").addEventListener("click", bescheinigungSchliessen);
  $("bSenden").addEventListener("click", bescheinigungAbschicken);
  $("bVorlage").addEventListener("change", vorlageAnzeigen);
  $("btnVorlagen").addEventListener("click", () => {
    meldung("");
    ansichtZeigen("vorlagen");
    vorlagenLaden();
  });
  $("btnJahreslauf").addEventListener("click", () => {
    meldung("");
    jahreslaufOeffnen();
  });
  $("jSchliessen").addEventListener("click", zurUebersicht);
  $("jAusfuehren").addEventListener("click", jahreslaufStarten);
  $("vSchliessen").addEventListener("click", zurUebersicht);
  $("vNeu").addEventListener("click", () => vorlageBearbeiten(null));
  $("vAbbrechen").addEventListener("click", () => $("vForm").classList.add("hidden"));
  $("vSpeichern").addEventListener("click", vorlageFormSpeichern);
  $("vVorname").addEventListener("click", vornameEinfuegen);
  $("vText").addEventListener("input", formVorschau);
  $("vOrdnerAnlegen").addEventListener("click", ordnerAnlegen);
  $("vStandard").addEventListener("click", standardUebernehmen);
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
  vorlagenLaden();
}

start();
