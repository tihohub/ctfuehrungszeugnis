// CT Führungszeugnis – Datenabruf, Änderungen und Datenaufbereitung
//
// Einzige Stelle mit Anfragen an CT. Die Extension läuft innerhalb von CT (Adresse /ccm/…)
// und nutzt die Anmeldung des Nutzers in CT. Ein Login-Token ist nicht nötig.
// Geschrieben wird nur in die Stufen 3–5 und in das FZ-Personenfeld (siehe AGENTS.md).

// ---- Anfragen an CT ----

// Eine GET-Anfrage an die CT-API. path beginnt mit "/", z. B. "/whoami".
async function ctGet(path) {
  let r;
  try {
    r = await fetch("/api" + path, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch (e) {
    throw new Error("Verbindungsfehler: CT nicht erreichbar");
  }
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`HTTP ${r.status} ${r.statusText}: ${t.slice(0, 300)}`);
  }
  return r.json();
}

// Alle Seiten einer Liste abrufen (CT liefert große Listen seitenweise)
async function ctGetAll(path) {
  const sep = path.includes("?") ? "&" : "?";
  const all = [];
  for (let page = 1; page <= 100; page++) {
    const d = await ctGet(`${path}${sep}limit=100&page=${page}`);
    all.push(...(d.data || []));
    const last = d.meta?.pagination?.lastPage ?? 1;
    if (page >= last) break;
  }
  return all;
}

// Angemeldeter Nutzer; id -1 bedeutet „nicht angemeldet“
async function ladeNutzer() {
  return (await ctGet("/whoami")).data;
}

// Lädt die Mitglieder aller Stufen-Gruppen und die zugehörigen Personen
async function ladeDaten(einstellungen) {
  const mitglieder = {};
  for (const s of einstellungen.stufen) {
    mitglieder[s.nr] = await ctGetAll(`/groups/${s.gruppeId}/members`);
  }
  const ids = new Set();
  for (const liste of Object.values(mitglieder)) for (const m of liste) ids.add(m.personId);
  const personen = [];
  const alle = [...ids];
  for (let i = 0; i < alle.length; i += 50) {
    const teil = alle.slice(i, i + 50);
    const q = teil.map((id) => "ids[]=" + id).join("&");
    personen.push(...(await ctGetAll(`/persons?${q}`)));
  }
  return { mitglieder, personen };
}

// ---- Änderungen in CT ----

// CT verlangt bei Änderungen aus der angemeldeten Sitzung ggf. ein Sicherheits-Token
// (CSRF). Es wird einmal abgerufen und bei jeder Änderung mitgeschickt.
let CSRF_TOKEN;

async function csrfToken() {
  if (CSRF_TOKEN === undefined) {
    try {
      CSRF_TOKEN = (await ctGet("/csrftoken")).data || null;
    } catch {
      CSRF_TOKEN = null;
    }
  }
  return CSRF_TOKEN;
}

// Eine ändernde Anfrage (PUT, PATCH) an die CT-API
async function ctSchreiben(method, path, body) {
  const headers = { Accept: "application/json", "Content-Type": "application/json" };
  const token = await csrfToken();
  if (token) headers["CSRF-Token"] = token;
  let r;
  try {
    r = await fetch("/api" + path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(body ?? {}),
    });
  } catch (e) {
    throw new Error("Verbindungsfehler: CT nicht erreichbar");
  }
  if (!r.ok) {
    let text = "";
    try {
      const d = await r.json();
      text = d.translatedMessage || d.message || "";
    } catch {}
    if (r.status === 403) throw new Error("keine Berechtigung" + (text ? ` (${text})` : ""));
    throw new Error(`HTTP ${r.status}${text ? ": " + text : ""}`);
  }
  return r.status === 204 ? null : r.json().catch(() => null);
}

// Schutz: Nur in die Gruppen der Stufen 3–5 darf geschrieben werden
function schreibGruppe(einstellungen, stufe) {
  if (![3, 4, 5].includes(stufe)) throw new Error(`In Stufe ${stufe} wird nicht geschrieben`);
  const s = einstellungen.stufen.find((x) => x.nr === stufe);
  if (!s) throw new Error(`Stufe ${stufe} ist nicht eingestellt`);
  return s.gruppeId;
}

// Person als aktives Mitglied in die Gruppe einer Stufe (3–5) aufnehmen
async function inStufeAufnehmen(einstellungen, stufe, personId) {
  const gid = schreibGruppe(einstellungen, stufe);
  return ctSchreiben("PUT", `/groups/${gid}/members/${personId}`, {
    groupMemberStatus: "active",
  });
}

// Jahr des letzten Führungszeugnisses im Personenfeld setzen
async function fzJahrSetzen(einstellungen, personId, jahr) {
  if (!Number.isInteger(jahr) || jahr < 1990 || jahr > 2100) throw new Error("ungültiges Jahr");
  return ctSchreiben("PATCH", `/persons/${personId}`, { [einstellungen.fzFeld]: jahr });
}

// ---- Datenaufbereitung (ohne Zugriff auf CT, automatisch getestet) ----

// FZ-Jahr aus dem Personenfeld lesen: Zahl oder Text, zweistellig („22“) wird zu 2022
function fzJahrLesen(wert) {
  if (wert === null || wert === undefined || wert === "") return null;
  const n = parseInt(String(wert).trim(), 10);
  if (!Number.isFinite(n)) return null;
  if (n >= 0 && n < 100) return 2000 + n;
  return n >= 1990 && n <= 2100 ? n : null;
}

// Ganze Tage zwischen zwei Daten im Format JJJJ-MM-TT
function tageZwischen(von, bis) {
  const a = Date.UTC(...von.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0)));
  const b = Date.UTC(...bis.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0)));
  return Math.round((b - a) / 86400000);
}

// Baut aus Gruppenmitgliedern und Personen die Zeilen der Übersicht.
// heute: Datum im Format JJJJ-MM-TT
function aufbereiten(einstellungen, mitglieder, personen, heute) {
  const jahr = Number(heute.slice(0, 4));
  const personNach = new Map(personen.map((p) => [p.id, p]));
  const zeilen = new Map();

  const zeile = (m) => {
    if (!zeilen.has(m.personId)) {
      const p = personNach.get(m.personId) || {};
      const da = m.person?.domainAttributes || {};
      zeilen.set(m.personId, {
        personId: m.personId,
        vorname: p.firstName ?? da.firstName ?? "",
        nachname: p.lastName ?? da.lastName ?? "",
        url: m.person?.frontendUrl || null,
        inStufe1: false,
        stufen: [],
        fzJahr: fzJahrLesen(p[einstellungen.fzFeld]),
      });
    }
    return zeilen.get(m.personId);
  };

  for (const s of einstellungen.stufen) {
    for (const m of mitglieder[s.nr] || []) {
      if (m.groupMemberStatus && m.groupMemberStatus !== "active") continue;
      const z = zeile(m);
      if (s.nr === 1) z.inStufe1 = true;
      else z.stufen.push({ nr: s.nr, seit: m.memberStartDate || null });
    }
  }

  return [...zeilen.values()]
    .map((z) => {
      z.stufen.sort((a, b) => a.nr - b.nr);
      const aktuell = z.stufen.length ? z.stufen[z.stufen.length - 1] : null;
      const hinweise = [];
      if (!z.inStufe1) hinweise.push("nicht in „FZ erforderlich“");
      if (z.stufen.length > 1)
        hinweise.push("in mehreren Stufen: " + z.stufen.map((s) => s.nr).join(", "));
      const tage = aktuell?.seit ? tageZwischen(aktuell.seit, heute) : null;
      const gueltigBis = z.fzJahr ? z.fzJahr + einstellungen.gueltigJahre : null;
      return {
        personId: z.personId,
        name: `${z.nachname}, ${z.vorname}`.replace(/^, |, $/g, ""),
        url: z.url,
        stufe: aktuell ? aktuell.nr : null,
        seit: aktuell?.seit || null,
        tage,
        fzJahr: z.fzJahr,
        gueltigBis,
        inStufe1: z.inStufe1,
        wartetLange: !!aktuell && [3, 4].includes(aktuell.nr) && tage !== null &&
          tage > einstellungen.warteTage,
        // Gilt im Jahreslauf als fällig: läuft spätestens in diesem Jahr ab
        laeuftAb: gueltigBis !== null && gueltigBis <= jahr,
        abgelaufen: gueltigBis !== null && gueltigBis < jahr,
        ohneJahr: z.fzJahr === null,
        hinweise,
      };
    })
    .sort(
      (a, b) =>
        (a.stufe ?? 0) - (b.stufe ?? 0) || a.name.localeCompare(b.name, "de"),
    );
}

// Zähler pro Stufe (Stufe 1 = Gesamtbestand, null = noch keiner Stufe 2–5 zugeordnet)
function zaehlen(einstellungen, zeilen) {
  const z = { gesamt: zeilen.filter((r) => r.inStufe1).length, ohne: 0 };
  for (const s of einstellungen.stufen) if (s.nr > 1) z[s.nr] = 0;
  for (const r of zeilen) {
    if (r.stufe === null) z.ohne += 1;
    else z[r.stufe] += 1;
  }
  return z;
}

// Filter der Übersicht anwenden
function filtern(zeilen, f) {
  const suche = (f.suche || "").trim().toLowerCase();
  return zeilen.filter(
    (r) =>
      (f.stufe === "alle" ||
        (f.stufe === "ohne" ? r.stufe === null : r.stufe === Number(f.stufe))) &&
      (!f.wartetLange || r.wartetLange) &&
      (!f.laeuftAb || r.laeuftAb) &&
      (!f.ohneJahr || r.ohneJahr) &&
      (!suche || r.name.toLowerCase().includes(suche)),
  );
}

// Welche Aktion ist für eine Zeile möglich? (nur für Personen aus „FZ erforderlich“)
function aktionMoeglich(aktion, r) {
  if (!r.inStufe1) return false;
  if (aktion === "gemeldet") return r.stufe === 2 || r.stufe === null;
  if (aktion === "eingesehen") return true;
  return false;
}
