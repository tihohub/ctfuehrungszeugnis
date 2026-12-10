// CT Führungszeugnis – Datenabruf, Änderungen und Datenaufbereitung
//
// Einzige Stelle mit Anfragen an CT. Die Extension läuft innerhalb von CT (Adresse /ccm/…)
// und nutzt die Anmeldung des Nutzers in CT. Ein Login-Token ist nicht nötig.
// Geändert werden nur: Aufnahme in die Stufen 3, 4, 4.1 und 5, Entfernen aus den Stufen 2, 3, 4,
// 4.1 und 6 beim Weiterschieben, Entfernen aus Stufe 5 im Jahreslauf, das FZ-Personenfeld, der Mailversand mit Bescheinigung und die Mailvorlagen
// im Ordner „Mailvorlagen“ des Datenspeichers der Extension (siehe AGENTS.md). Außerdem startet
// die Extension auf Knopfdruck die automatischen Gruppenmitgliedschaften der Stufen-Gruppen, der
// KJF-Gruppe und ihrer Untergruppen.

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

// Gruppenbaum und Rollen werden nur einmal je Aufruf der Extension geladen
let GRUPPENBAUM = null;
let ROLLEN = null;

// Liest (nur lesend) die Gruppen einer Person, die das FZ erforderlich machen: Untergruppen der
// KJF-Gruppe (beliebige Ebene), in denen die Person Mitglied ist.
async function ladeFzGruppen(einstellungen, personId) {
  if (!GRUPPENBAUM) GRUPPENBAUM = (await ctGet("/groups/hierarchies")).data || [];
  if (!ROLLEN) ROLLEN = (await ctGet("/group/roles")).data || [];
  const mitgliedschaften = await ctGetAll(`/persons/${personId}/groups`);
  return fzGruppen(einstellungen.kjfGruppeId, GRUPPENBAUM, mitgliedschaften, ROLLEN);
}

// IDs aller Untergruppen (ohne die Gruppe selbst) aus der Liste von /groups/hierarchies
function untergruppen(gruppeId, baum) {
  const kinder = new Map(baum.map((g) => [Number(g.groupId), (g.children || []).map(Number)]));
  const ergebnis = new Set();
  const offen = [...(kinder.get(Number(gruppeId)) || [])];
  while (offen.length) {
    const id = offen.pop();
    if (ergebnis.has(id) || id === Number(gruppeId)) continue;
    ergebnis.add(id);
    offen.push(...(kinder.get(id) || []));
  }
  return ergebnis;
}

// Aktive Mitgliedschaften in Untergruppen der KJF-Gruppe, sortiert nach Gruppenname.
// Wie in der Regel von Stufe 1 zählen nur Gruppen im Status „aktiv“ (1) oder „geplant“ (2).
function fzGruppen(kjfGruppeId, baum, mitgliedschaften, rollen) {
  const unter = untergruppen(kjfGruppeId, baum);
  const rolle = new Map(rollen.map((r) => [r.id, r.name]));
  return mitgliedschaften
    .filter((m) => {
      const g = m.group || {};
      const status = g.domainAttributes?.groupStatusId;
      return (
        unter.has(Number(g.domainIdentifier)) &&
        (!m.groupMemberStatus || m.groupMemberStatus === "active") &&
        (status === undefined || [1, 2].includes(status))
      );
    })
    .map((m) => ({
      id: Number(m.group.domainIdentifier),
      name: m.group.title,
      rolle: rolle.get(m.groupTypeRoleId) || "",
      url: m.group.frontendUrl || null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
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

// Eine ändernde Anfrage (POST, PUT, PATCH, DELETE) an die CT-API
async function ctSchreiben(method, path, body) {
  const headers = { Accept: "application/json" };
  if (method !== "DELETE") headers["Content-Type"] = "application/json";
  const token = await csrfToken();
  if (token) headers["CSRF-Token"] = token;
  let r;
  try {
    r = await fetch("/api" + path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      body: method === "DELETE" ? undefined : JSON.stringify(body ?? {}),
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

// Bescheinigung als Mail-Anhang hochladen, wie es die CT-Oberfläche beim Schreiben einer Mail
// tut: POST /api/files/attachments/<Zahl>. Die Zahl ist frei wählbar (in CT geprüft). CT
// antwortet mit einem Dateinamen, aber ohne Datei-ID; der Anhang lässt sich daher später
// nicht löschen (vom Inhaber so akzeptiert, siehe AGENTS.md).
async function anhangHochladen(datei) {
  const headers = { Accept: "application/json" };
  const token = await csrfToken();
  if (token) headers["CSRF-Token"] = token;
  const form = new FormData();
  form.append("files[]", datei, datei.name);
  const zahl = Math.floor(100000 + Math.random() * 900000);
  let r;
  try {
    r = await fetch(`/api/files/attachments/${zahl}`, {
      method: "POST",
      headers,
      credentials: "same-origin",
      cache: "no-store",
      body: form,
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
    throw new Error(`Hochladen fehlgeschlagen (HTTP ${r.status}${text ? ": " + text : ""})`);
  }
  const d = await r.json();
  const f = Array.isArray(d.data) ? d.data[0] : d.data;
  if (!f || !f.filename) throw new Error("CT hat keinen Dateinamen für den Anhang zurückgegeben");
  return f.filename;
}

// ---- Bescheinigung senden (Stufe 3 → 4) ----

// Mail mit Anhang an eine Person. Nutzt dieselbe (ältere, nicht dokumentierte) Schnittstelle
// wie die CT-Oberfläche: POST /?q=churchhome/ajax mit func „sendEMailToPersonIds“. CT
// antwortet sofort mit {status: "success"} oder {status: "error", message}.
async function mailMitAnhang(einstellungen, stufe, personId, anhangDateiname, mail) {
  const gid = schreibGruppe(einstellungen, stufe);
  const headers = { Accept: "application/json", "Content-Type": "application/json" };
  const token = await csrfToken();
  if (token) headers["CSRF-Token"] = token;
  let r;
  try {
    r = await fetch("/?q=churchhome/ajax", {
      method: "POST",
      headers,
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({
        func: "sendEMailToPersonIds",
        ids: String(personId),
        betreff: mail.betreff,
        inhalt: mail.inhalt,
        attachments: anhangDateiname,
        domain_id: null,
        group_id: gid,
        template_id: null,
      }),
    });
  } catch (e) {
    throw new Error("Verbindungsfehler: CT nicht erreichbar");
  }
  let d = null;
  try {
    d = await r.json();
  } catch {}
  if (!r.ok || !d || d.status !== "success") {
    const text = (d && (d.message || d.translatedMessage)) || `HTTP ${r.status}`;
    throw new Error(`Mail nicht gesendet (${text})`);
  }
}

// Ablauf „Bescheinigung senden“: PDF als Mail-Anhang hochladen → Mail an die Person →
// erst wenn CT den Versand bestätigt, nach Stufe 4 weiterschieben.
// mail: {betreff, inhalt} – aus der gewählten Vorlage (vorlageZuMail)
async function bescheinigungSenden(einstellungen, zeile, datei, mail) {
  if (!mail || !mail.betreff || !mail.inhalt) throw new Error("Bitte eine Mailvorlage auswählen");
  if (zeile.stufe !== 3) throw new Error("Person ist nicht in Stufe 3");
  if (!datei || !/\.pdf$/i.test(datei.name || "")) throw new Error("Bitte eine PDF-Datei auswählen");
  const anhang = await anhangHochladen(datei);
  await mailMitAnhang(einstellungen, 3, zeile.personId, anhang, mail);
  return weiterschieben(einstellungen, zeile, 4);
}

// ---- Mailvorlagen (Datenspeicher der Extension in CT) ----
//
// CT stellt jeder Extension einen eigenen Datenspeicher bereit: /custommodules/<id>, darin
// Ordner („customdatacategories“) mit Einträgen („customdatavalues“, ein Text je Eintrag).
// Jede Vorlage ist ein Eintrag mit JSON {name, betreff, text} im Ordner „Mailvorlagen“.

let MODUL_ID;

async function modulId(einstellungen) {
  if (MODUL_ID === undefined) {
    const d = (await ctGet(`/custommodules/${einstellungen.extensionKuerzel}`)).data;
    if (!d || !d.id) throw new Error("Datenspeicher der Extension nicht gefunden");
    MODUL_ID = d.id;
  }
  return MODUL_ID;
}

// Lädt den Ordner „Mailvorlagen“ und seine Vorlagen. ordner ist null, wenn er fehlt.
async function ladeVorlagen(einstellungen) {
  const mid = await modulId(einstellungen);
  const ordnerListe = (await ctGet(`/custommodules/${mid}/customdatacategories`)).data || [];
  const ordner = ordnerListe.find((o) => o.shorty === einstellungen.vorlagenOrdner.kuerzel) || null;
  if (!ordner) return { ordner: null, vorlagen: [] };
  const werte =
    (await ctGet(`/custommodules/${mid}/customdatacategories/${ordner.id}/customdatavalues`)).data || [];
  const vorlagen = [];
  for (const w of werte) {
    let v = {};
    try {
      v = JSON.parse(w.value);
    } catch {
      continue; // kein gültiger Eintrag
    }
    vorlagen.push({ id: w.id, name: v.name || "(ohne Name)", betreff: v.betreff || "", text: v.text || "" });
  }
  vorlagen.sort((a, b) => a.name.localeCompare(b.name, "de"));
  return { ordner, vorlagen };
}

// Schutz: geschrieben wird nur in den Ordner „Mailvorlagen“
function vorlagenPfad(einstellungen, mid, ordner) {
  if (!ordner || ordner.shorty !== einstellungen.vorlagenOrdner.kuerzel)
    throw new Error("In diesen Ordner wird nicht geschrieben");
  return `/custommodules/${mid}/customdatacategories/${ordner.id}/customdatavalues`;
}

// Legt den Ordner „Mailvorlagen“ einmalig an (braucht das Recht „Kategorien erstellen“)
async function vorlagenOrdnerAnlegen(einstellungen) {
  const mid = await modulId(einstellungen);
  const o = einstellungen.vorlagenOrdner;
  const d = await ctSchreiben("POST", `/custommodules/${mid}/customdatacategories`, {
    customModuleId: mid,
    name: o.name,
    shorty: o.kuerzel,
    description: "Mailvorlagen der Extension Führungszeugnisse",
  });
  return d && d.data ? d.data : d;
}

function vorlagePruefen(v) {
  for (const [feld, text] of [["name", "Name"], ["betreff", "Betreff"], ["text", "Text"]])
    if (!String(v[feld] || "").trim()) throw new Error(`Bitte einen ${text} eingeben`);
}

// Neue Vorlage anlegen (ohne id) oder bestehende ändern (mit id)
async function vorlageSpeichern(einstellungen, ordner, vorlage) {
  vorlagePruefen(vorlage);
  const mid = await modulId(einstellungen);
  const pfad = vorlagenPfad(einstellungen, mid, ordner);
  const daten = {
    dataCategoryId: ordner.id,
    value: JSON.stringify({ name: vorlage.name.trim(), betreff: vorlage.betreff.trim(), text: vorlage.text }),
  };
  if (vorlage.id) return ctSchreiben("PUT", `${pfad}/${vorlage.id}`, daten);
  return ctSchreiben("POST", pfad, daten);
}

async function vorlageLoeschen(einstellungen, ordner, vorlageId) {
  const mid = await modulId(einstellungen);
  return ctSchreiben("DELETE", `${vorlagenPfad(einstellungen, mid, ordner)}/${vorlageId}`);
}

// Normaler Text der Vorlage → HTML für die Mail. Leerzeile = neuer Absatz, Zeilen mit „- “ =
// Aufzählung, {Vorname} = Platzhalter, den CT beim Versand ersetzt.
function textZuHtml(text) {
  const esc = (t) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const zeile = (t) => esc(t).replaceAll("{Vorname}", "{{{person.firstName}}}");
  const teile = [];
  for (const block of String(text || "").replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    // Innerhalb eines Absatzes: aufeinanderfolgende „- “-Zeilen werden eine Aufzählung,
    // die übrigen Zeilen ein Absatz mit Zeilenumbrüchen
    let gruppe = null;
    for (const z of block.split("\n").filter((x) => x.trim() !== "")) {
      const liste = /^\s*- /.test(z);
      if (!gruppe || gruppe.liste !== liste) teile.push((gruppe = { liste, zeilen: [] }));
      gruppe.zeilen.push(liste ? z.replace(/^\s*- /, "") : z);
    }
  }
  return teile
    .map((g) =>
      g.liste
        ? "<ul>" + g.zeilen.map((z) => `<li>${zeile(z)}</li>`).join("") + "</ul>"
        : "<p>" + g.zeilen.map(zeile).join("<br />") + "</p>",
    )
    .join("\n");
}

function vorlageZuMail(vorlage) {
  return { betreff: vorlage.betreff, inhalt: textZuHtml(vorlage.text) };
}

// Vorschau des Mailtextes mit Vornamen (nur zur Anzeige in der Extension)
function mailVorschau(vorlage, vorname) {
  const sicher = String(vorname || "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return textZuHtml(vorlage.text).replaceAll("{{{person.firstName}}}", sicher);
}

// Schutz: Nur in die Gruppen der Stufen 3, 4, 4.1 und 5 darf aufgenommen werden
// (in Stufe 6 „FZ nachfassen“ nimmt nur die Routine in CT auf)
function schreibGruppe(einstellungen, stufe) {
  if (![3, 4, 41, 5].includes(stufe)) throw new Error(`In Stufe ${stufe} wird nicht geschrieben`);
  const s = einstellungen.stufen.find((x) => x.nr === stufe);
  if (!s) throw new Error(`Stufe ${stufe} ist nicht eingestellt`);
  return s.gruppeId;
}

// Schutz: Entfernt wird nur aus den Gruppen der Stufen 2, 3, 4, 4.1 und 6 (beim Weiterschieben)
function entfernGruppe(einstellungen, stufe) {
  if (![2, 3, 4, 41, 6].includes(stufe)) throw new Error(`Aus Stufe ${stufe} wird nicht entfernt`);
  const s = einstellungen.stufen.find((x) => x.nr === stufe);
  if (!s) throw new Error(`Stufe ${stufe} ist nicht eingestellt`);
  return s.gruppeId;
}

// Person aus der Gruppe einer Stufe entfernen (siehe entfernGruppe)
async function ausStufeEntfernen(einstellungen, stufe, personId) {
  const gid = entfernGruppe(einstellungen, stufe);
  return ctSchreiben("DELETE", `/groups/${gid}/members/${personId}`);
}

// Person in eine höhere Stufe schieben: zuerst aufnehmen, dann aus allen Stufen mit
// niedrigerem Rang entfernen, in denen sie noch steht (außer Stufe 1). Die Gruppenregeln in CT würden das sonst
// erst beim nächsten täglichen Lauf erledigen. Scheitert das Entfernen, ist die Person
// trotzdem weitergeschoben; zurückgegeben werden die Stufen, aus denen sie nicht entfernt
// werden konnte (der tägliche Lauf räumt sie auf).
async function weiterschieben(einstellungen, zeile, ziel) {
  if (!zeile.stufenListe.includes(ziel)) await inStufeAufnehmen(einstellungen, ziel, zeile.personId);
  const offen = [];
  const zielRang = rangVon(einstellungen, ziel);
  for (const nr of zeile.stufenListe.filter((n) => n !== 1 && rangVon(einstellungen, n) < zielRang)) {
    try {
      await ausStufeEntfernen(einstellungen, nr, zeile.personId);
    } catch {
      offen.push(nr);
    }
  }
  return offen;
}

// Person als aktives Mitglied in die Gruppe einer Stufe aufnehmen (siehe schreibGruppe)
async function inStufeAufnehmen(einstellungen, stufe, personId) {
  const gid = schreibGruppe(einstellungen, stufe);
  return ctSchreiben("PUT", `/groups/${gid}/members/${personId}`, {
    groupMemberStatus: "active",
  });
}

// ---- Automatische Gruppenmitgliedschaften (Regeln) sofort starten ----
// CT wendet die Regeln sonst nur nachts an. POST /dynamicgroups/<id>/refresh startet sie für eine
// Gruppe (CT verlangt dafür das Recht „Berechtigungen verwalten“). Nie POST /dynamicgroups/refresh
// verwenden: das läuft für alle Gruppen der Instanz.
// In der Testinstanz gemessen (10.12.2026): CT antwortet erst, wenn die Gruppe fertig ist, mit
// {data: [{groupId, created, updated, deleted, unprocessed, runsNeeded}]}. Eine Pause zwischen den
// Gruppen ist deshalb nicht nötig. Meldet CT runsNeeded > 0 (große Gruppen in Portionen), wird die
// Gruppe noch einmal gestartet, höchstens regelMaxLaeufe-mal.

// Reihenfolge: zuerst die Untergruppen der KJF-Gruppe von „unten“ (tiefste Ebene zuerst), dann die
// KJF-Gruppe selbst, dann die Stufen-Gruppen in der Reihenfolge der Kette (nach Rang).
function regelReihenfolge(einstellungen, baum) {
  const kinder = new Map(baum.map((g) => [Number(g.groupId), (g.children || []).map(Number)]));
  const kjf = Number(einstellungen.kjfGruppeId);
  const tiefe = new Map([[kjf, 0]]);
  const offen = [kjf];
  while (offen.length) {
    const id = offen.shift();
    for (const k of kinder.get(id) || [])
      if (!tiefe.has(k)) {
        tiefe.set(k, tiefe.get(id) + 1);
        offen.push(k);
      }
  }
  const kjfGruppen = [...tiefe.keys()]
    .sort((a, b) => tiefe.get(b) - tiefe.get(a) || a - b)
    .map((id) => ({ id, stufe: null }));
  const stufen = [...einstellungen.stufen]
    .sort((a, b) => a.rang - b.rang)
    .map((s) => ({ id: s.gruppeId, stufe: s.nr }));
  return [...kjfGruppen, ...stufen.filter((s) => !tiefe.has(s.id))];
}

// Schutz: Regeln werden nur für die Stufen-Gruppen, die KJF-Gruppe und deren Untergruppen gestartet
function regelGruppe(einstellungen, gruppeId, baum) {
  const id = Number(gruppeId);
  const erlaubt =
    einstellungen.stufen.some((s) => s.gruppeId === id) ||
    id === Number(einstellungen.kjfGruppeId) ||
    untergruppen(einstellungen.kjfGruppeId, baum).has(id);
  if (!erlaubt) throw new Error(`Gruppe ${gruppeId} gehört nicht zu den FZ- oder KJF-Gruppen`);
  return id;
}

// Gruppen mit aktiver automatischer Mitgliedschaft in der Reihenfolge von regelReihenfolge, je
// {id, name, stufe} (stufe nur bei Stufen-Gruppen). Nicht lesbare Gruppen stehen in „fehler“.
// Der Gruppenbaum wird dafür neu gelesen.
async function regelGruppenLaden(einstellungen) {
  const baum = (await ctGet("/groups/hierarchies")).data || [];
  GRUPPENBAUM = baum;
  const gruppen = [];
  const fehler = [];
  for (const g of regelReihenfolge(einstellungen, baum)) {
    try {
      const d = (await ctGet(`/groups/${regelGruppe(einstellungen, g.id, baum)}`)).data;
      if (d?.settings?.dynamicGroupStatus === "active")
        gruppen.push({ ...g, name: d.name || `Gruppe ${g.id}` });
    } catch (e) {
      fehler.push({ ...g, name: `Gruppe ${g.id}`, text: e.message });
    }
  }
  return { gruppen, baum, fehler };
}

// Startet die Regeln der Gruppen nacheinander, ohne Pause. Fehlt die Berechtigung, wird
// abgebrochen (gilt für alle Gruppen). fortschritt(gruppe, i) meldet, welche Gruppe dran ist.
// Ergebnis: gestartete Gruppen, Fehler, nach regelMaxLaeufe noch nicht fertige Gruppen und die
// Summen aus den Antworten von CT.
async function regelnStarten(einstellungen, gruppen, baum, fortschritt = () => {}) {
  const gestartet = [];
  const fehler = [];
  const unfertig = [];
  const summe = { created: 0, updated: 0, deleted: 0 };
  for (let i = 0; i < gruppen.length; i++) {
    const g = gruppen[i];
    fortschritt(g, i);
    try {
      const id = regelGruppe(einstellungen, g.id, baum);
      let weiter = true;
      for (let lauf = 1; weiter && lauf <= einstellungen.regelMaxLaeufe; lauf++) {
        const a = await ctSchreiben("POST", `/dynamicgroups/${id}/refresh`, {});
        const e = (a?.data || [])[0] || {};
        for (const k of Object.keys(summe)) summe[k] += Number(e[k]) || 0;
        weiter = Number(e.runsNeeded) > 0;
      }
      gestartet.push(g);
      if (weiter) unfertig.push(g);
    } catch (e) {
      fehler.push({ ...g, text: e.message });
      if (e.message.startsWith("keine Berechtigung")) break;
    }
  }
  return { gestartet, fehler, unfertig, summe };
}

// Jahr des letzten Führungszeugnisses im Personenfeld setzen
async function fzJahrSetzen(einstellungen, personId, jahr) {
  if (!Number.isInteger(jahr) || jahr < 1990 || jahr > 2100) throw new Error("ungültiges Jahr");
  return ctSchreiben("PATCH", `/persons/${personId}`, { [einstellungen.fzFeld]: jahr });
}

// ---- Jahreslauf (Januar) ----

// Wer kommt in die Liste des Jahreslaufs? Personen aus „FZ erforderlich“, die in Stufe 5
// („FZ eingesehen“) stehen und deren FZ spätestens in diesem Jahr abläuft oder bei denen kein
// Jahr eingetragen ist. Vorausgewählt sind nur die mit ablaufendem FZ.
function jahreslaufKandidat(r) {
  return !!r && r.inStufe1 && r.stufenListe.includes(5) && (r.laeuftAb || r.ohneJahr);
}

function jahreslaufListe(zeilen) {
  return zeilen
    .filter(jahreslaufKandidat)
    .map((r) => ({ ...r, vorausgewaehlt: r.laeuftAb }))
    .sort((a, b) => (a.fzJahr ?? 9999) - (b.fzJahr ?? 9999) || a.name.localeCompare(b.name, "de"));
}

// Schutz: Aus Stufe 5 wird nur im Jahreslauf entfernt, und nur, wer die Bedingung erfüllt
function jahreslaufGruppe(einstellungen, r) {
  if (!jahreslaufKandidat(r))
    throw new Error(`${r?.name || "Person"}: wird nicht aus „Schritt 5 eingesehen“ entfernt (FZ noch gültig)`);
  const s = einstellungen.stufen.find((x) => x.nr === 5);
  if (!s) throw new Error("Stufe 5 ist nicht eingestellt");
  return s.gruppeId;
}

// Jahreslauf ausführen: Stand in CT neu lesen und die gewählten Personen aus Stufe 5
// entfernen. Die Gruppenregel in CT nimmt sie danach in Stufe 2 („FZ fällig“) auf. Das FZ-Jahr
// bleibt stehen. Ergebnis: entfernt (IDs), nicht mehr passend (Namen/IDs), Fehler.
async function jahreslaufAusfuehren(einstellungen, personIds, heute) {
  const { mitglieder, personen } = await ladeDaten(einstellungen);
  const aktuell = new Map(aufbereiten(einstellungen, mitglieder, personen, heute).map((r) => [r.personId, r]));
  const ergebnis = { entfernt: [], uebersprungen: [], fehler: [] };
  for (const id of personIds) {
    const r = aktuell.get(id);
    if (!jahreslaufKandidat(r)) {
      ergebnis.uebersprungen.push(r ? r.name : `Person ${id}`);
      continue;
    }
    try {
      await ctSchreiben("DELETE", `/groups/${jahreslaufGruppe(einstellungen, r)}/members/${id}`);
      ergebnis.entfernt.push(id);
    } catch (e) {
      ergebnis.fehler.push(`${r.name}: ${e.message}`);
    }
  }
  return ergebnis;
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
        mitgliedschaft: {},
        stufen: [],
        fzJahr: fzJahrLesen(p[einstellungen.fzFeld]),
      });
    }
    return zeilen.get(m.personId);
  };
  const rang = (nr) => rangVon(einstellungen, nr);

  for (const s of einstellungen.stufen) {
    for (const m of mitglieder[s.nr] || []) {
      if (m.groupMemberStatus && m.groupMemberStatus !== "active") continue;
      const z = zeile(m);
      if (s.nr === 1) z.inStufe1 = true;
      else z.stufen.push({ nr: s.nr, seit: m.memberStartDate || null });
      z.mitgliedschaft[s.nr] = m.id;
    }
  }

  return [...zeilen.values()]
    .map((z) => {
      z.stufen.sort((a, b) => rang(a.nr) - rang(b.nr));
      const aktuell = z.stufen.length ? z.stufen[z.stufen.length - 1] : null;
      const hinweise = [];
      if (!z.inStufe1) hinweise.push("nicht in „Schritt 1 erforderlich“");
      // „Bescheinigung gesendet“ + „nachfassen“ ist normal: Die Routine entfernt nicht aus Stufe 4
      const nachfassen = z.stufen.some((s) => s.nr === 6);
      const auffaellig = z.stufen.filter((s) => !(nachfassen && s.nr === 4));
      if (auffaellig.length > 1)
        hinweise.push(
          "in mehreren Schritten: " + auffaellig.map((s) => schrittNr(einstellungen, s.nr)).join(", "),
        );
      const tage = aktuell?.seit ? tageZwischen(aktuell.seit, heute) : null;
      const gueltigBis = z.fzJahr ? z.fzJahr + einstellungen.gueltigJahre : null;
      return {
        personId: z.personId,
        name: `${z.nachname}, ${z.vorname}`.replace(/^, |, $/g, ""),
        vorname: z.vorname,
        mitgliedschaft: z.mitgliedschaft,
        url: z.url,
        stufe: aktuell ? aktuell.nr : null,
        // Angezeigt wird Stufe 2 („fällig“) auch für Personen, die nur in Stufe 1 stehen: Die
        // Gruppenregel trägt sie erst beim nächsten täglichen Lauf in Stufe 2 ein.
        anzeigeStufe: aktuell ? aktuell.nr : z.inStufe1 ? 2 : null,
        wartetAufLauf: !aktuell && z.inStufe1,
        stufenListe: z.stufen.map((s) => s.nr),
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
        (a.anzeigeStufe ? rang(a.anzeigeStufe) : 0) - (b.anzeigeStufe ? rang(b.anzeigeStufe) : 0) ||
        a.name.localeCompare(b.name, "de"),
    );
}

// Zähler pro Stufe (Stufe 1 = Gesamtbestand, null = noch keiner Stufe 2–5 zugeordnet)
function zaehlen(einstellungen, zeilen) {
  const z = { gesamt: zeilen.filter((r) => r.inStufe1).length };
  for (const s of einstellungen.stufen) if (s.nr > 1) z[s.nr] = 0;
  for (const r of zeilen) if (r.anzeigeStufe !== null) z[r.anzeigeStufe] += 1;
  return z;
}

// In der Oberfläche tragen die Stufen dieselbe Nummer wie im Gruppennamen in CT:
// „Schritt 1“ (Gesamtbestand) bis „Schritt 5“, dazu „4.1“ und „4.2“
function schrittNr(einstellungen, stufe) {
  return einstellungen.stufen.find((s) => s.nr === stufe)?.schritt ?? null;
}

// Rang einer Stufe (Fortschritt im Ablauf)
function rangVon(einstellungen, stufe) {
  const s = einstellungen.stufen.find((x) => x.nr === stufe);
  if (!s) throw new Error(`Stufe ${stufe} ist nicht eingestellt`);
  return s.rang;
}

// Filter der Übersicht anwenden
function filtern(zeilen, f) {
  const suche = (f.suche || "").trim().toLowerCase();
  return zeilen.filter(
    (r) =>
      (f.stufe === "alle" || r.anzeigeStufe === Number(f.stufe)) &&
      (!f.wartetLange || r.wartetLange) &&
      (!f.laeuftAb || r.laeuftAb) &&
      (!f.ohneJahr || r.ohneJahr) &&
      (!suche || r.name.toLowerCase().includes(suche)),
  );
}

// Welche Aktion ist für eine Zeile möglich? Nur für Personen aus „FZ erforderlich“ und nur
// in der Reihenfolge der Schritte: jede Aktion nur aus den Schritten unmittelbar davor,
// außer „eingesehen“ (aus jedem Schritt außer Schritt 5).
// (Ausnahmen wie ein ohne Bescheinigung vorgelegtes FZ werden direkt in CT erfasst.)
function aktionMoeglich(aktion, r) {
  if (!r.inStufe1) return false;
  if (aktion === "gemeldet") return r.stufe === 2 || r.stufe === null; // Schritt 1
  if (aktion === "bescheinigung") return r.stufe === 3; // Schritt 2
  if (aktion === "antrag") return r.stufe === 4 || r.stufe === 6; // Schritt 3 oder 3b
  // „eingesehen“ geht aus jedem Schritt vor Schritt 5 (Wunsch des Inhabers, 10.12.2026)
  if (aktion === "eingesehen") return r.stufe !== 5;
  return false;
}
