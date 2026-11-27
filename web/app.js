// CT Führungszeugnis – Anzeige und Bedienung
//
// Version 0.x zeigt nur an (keine Änderungen in CT).

const VERSION = "__CT_VERSION__";

const $ = (id) => document.getElementById(id);
let ZEILEN = [];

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

function zeigeTabelle() {
  const zeilen = filtern(ZEILEN, filterWerte());
  const tbody = $("tabelle").querySelector("tbody");
  tbody.replaceChildren();
  for (const r of zeilen) {
    const name = r.url
      ? el("a", { href: r.url, target: "_blank", rel: "noopener", text: r.name })
      : r.name;
    const seit = r.seit
      ? `${datumDeutsch(r.seit)} (${r.tage} ${r.tage === 1 ? "Tag" : "Tage"})`
      : "";
    const merkmale = [...r.hinweise];
    if (r.wartetLange) merkmale.unshift("wartet lange");
    if (r.abgelaufen) merkmale.unshift("abgelaufen");
    else if (r.laeuftAb) merkmale.unshift("läuft dieses Jahr ab");
    const tr = el(
      "tr",
      { "data-person": String(r.personId), class: r.hinweise.length ? "warnung" : "" },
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
}

function fehler(text) {
  $("status").classList.add("hidden");
  $("fehler").textContent = text;
  $("fehler").classList.remove("hidden");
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
    zeigeZaehler();
    zeigeTabelle();
    $("status").classList.add("hidden");
    $("inhalt").classList.remove("hidden");
  } catch (e) {
    fehler("Die Daten konnten nicht geladen werden. " + e.message);
  }
}

function start() {
  $("version").textContent = VERSION.startsWith("__") ? "Entwicklungsversion" : VERSION;
  $("testHinweis").classList.toggle("hidden", !EINSTELLUNGEN.test);
  const sel = $("filterStufe");
  sel.append(el("option", { value: "alle", text: "alle" }));
  for (const s of EINSTELLUNGEN.stufen)
    if (s.nr > 1) sel.append(el("option", { value: String(s.nr), text: stufenName(s.nr) }));
  sel.append(el("option", { value: "ohne", text: "ohne Stufe" }));
  for (const id of ["filterStufe", "filterWartet", "filterLaeuftAb", "filterOhneJahr"])
    $(id).addEventListener("change", zeigeTabelle);
  $("filterSuche").addEventListener("input", zeigeTabelle);
  $("aktualisieren").addEventListener("click", laden);
  laden();
}

start();
