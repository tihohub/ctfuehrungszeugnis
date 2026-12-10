#!/usr/bin/env python3
"""Schein-CT-Server für automatische Tests.

Beantwortet die API-Anfragen der Extension mit festen Testdaten und bettet die gebaute
Extension so ein, wie CT es tut (nur der Inhalt der index.html, <base href="/">, eigene
Menüleiste). Merkt sich alle Anfragen (abrufbar unter /_test/requests), damit die Tests
prüfen können, was die Extension liest und schreibt. /_test/reset stellt die Testdaten
wieder her.

Änderungen wie in CT: Aufnahme in eine Gruppe (PUT …/members/{id}), Entfernen
(DELETE …/members/{id}) und Personenfeld setzen (PATCH /persons/{id}), jeweils nur mit
CSRF-Token aus /csrftoken. Aufnehmen nur in die Stufen 3–5, entfernen nur aus den Stufen
2–4. Die täglichen Gruppenregeln von CT werden bewusst NICHT nachgeahmt: So zeigen die
Tests, dass die Extension die alte Stufe selbst entfernt. Bei Greta (7) lehnt der Schein-CT
das Setzen des Personenfelds ab, bei David (4) das Entfernen aus einer Gruppe.

Bescheinigung senden wie in CT (per Mitschnitt der CT-Oberfläche belegt): Anhang hochladen
(POST /api/files/attachments/<Zahl>, Antwort mit Dateiname, ohne ID) und Mail senden
(POST /?q=churchhome/ajax, func „sendEMailToPersonIds“, Antwort {status: "success"}).
/_test/fzjahr?person=…&jahr=… ändert das FZ-Jahr einer Person (ohne jahr: leer).
Automatische Mitgliedschaft: GET /api/groups/{id} liefert settings.dynamicGroupStatus (aktiv bei
den Stufen 1 und 2 sowie bei 331, 500 und 502 aus dem Gruppenbaum). POST
/api/dynamicgroups/{id}/refresh antwortet wie CT (in der Testinstanz gemessen am 10.12.2026) mit
created/updated/deleted/unprocessed/runsNeeded, ändert aber nichts (die Regeln werden nicht
nachgeahmt). Gruppe 502 meldet beim ersten Start runsNeeded 1 (wie eine große Gruppe, die CT in
Portionen abarbeitet); feste Zahlen: 500 „created 2“, 2419 „deleted 1“.
/_test/regelrecht?an=0 lässt den Start mit 403 scheitern.
/_test/mails zeigt die gesendeten Mails, /_test/mailfehler lässt den nächsten Versand
scheitern (wie CT mit {status: "error"}).

Datenspeicher der Extension (Modul 13) wie in CT (in CT geprüft am 29.11.2026): Ordner
(/custommodules/13/customdatacategories) mit Einträgen (…/customdatavalues). Anfangs gibt es
den Ordner „mailvorlagen“ mit zwei Vorlagen. /_test/speicher?zustand=leer|ohneordner|keinrecht
ändert das für einen Test.

Die Daten hängen vom heutigen Datum ab, damit „seit“, „wartet lange“ und „läuft dieses
Jahr ab“ in jedem Jahr gleich ausfallen:

  1 Anna Aktuell    Stufe 5, FZ vor 1 Jahr
  2 Ben Bald        Stufe 5, FZ vor 5 Jahren      → läuft dieses Jahr ab
  3 Clara Neu       Stufe 2 seit 2 Tagen, kein FZ
  4 David Wartet    Stufe 3 seit 30 Tagen         → wartet lange
  5 Eva Post        Stufe 4 seit 5 Tagen
  6 Felix Ohne      nur Stufe 1                   → ohne Stufe
  7 Greta Doppelt   Stufe 3 und 4                 → Hinweis „mehrere Stufen“
  8 Hans Weg        Stufe 5, nicht in Stufe 1     → Hinweis; FZ vor 7 Jahren (abgelaufen)
  9 Ina Alt         Stufe 5, FZ vor 3 Jahren, zweistellig gespeichert (z. B. „23“)
 10 Jonas Nach      Stufe 4 seit 45 Tagen und Stufe 6 seit 3 Tagen (Routine: nachfassen)
 11 Lena Antrag     Stufe 4.1 (Kennung 41) seit 7 Tagen

Gruppen der Personen (/persons/{id}/groups) für den Pfeil „FZ erforderlich wegen“: KJF-Gruppe
331 mit Untergruppen; Anna ist in zwei davon (eine tiefer), in einer archivierten, in 331
selbst und in einer fremden Gruppe; Clara in einer; alle anderen in keiner.
"""
import copy, json, os, re, sys
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SESSION_COOKIE = "ct_session=angemeldet"
EXT_DIR = os.environ.get("CTFZ_EXT_DIR")
KUERZEL = "fuehrungszeugnis"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css"}
# Wie in web/einstellungen.js
STUFE_GRUPPE = {1: 2392, 2: 2419, 3: 2398, 4: 2434, 41: 2428, 6: 2425, 5: 2431}
REGEL_AKTIV = {2392, 2419, 331, 500, 502}  # Gruppen mit aktiver automatischer Mitgliedschaft
SEITENGROESSE = 3  # klein, damit das seitenweise Laden getestet wird
CSRF = "csrf-test-token"
FELD = "jahr_letztes_f_hrungszeugnis"
FELD_GESPERRT = {7}  # Personen, deren FZ-Feld nicht bearbeitet werden darf
ENTFERNEN_GESPERRT = {4}  # Personen, die nicht aus einer Gruppe entfernt werden können
# (/_test/entfernensperre?person=… sperrt zusätzlich eine Person, bis zum nächsten Reset)

HEUTE = date.today()
J = HEUTE.year


def tage_her(n):
    return (HEUTE - timedelta(days=n)).isoformat()


PERSONEN = {
    1: ("Anna", "Aktuell", J - 1),
    2: ("Ben", "Bald", J - 5),
    3: ("Clara", "Neu", None),
    4: ("David", "Wartet", J - 2),
    5: ("Eva", "Post", None),
    6: ("Felix", "Ohne", None),
    7: ("Greta", "Doppelt", None),
    8: ("Hans", "Weg", J - 7),
    9: ("Ina", "Alt", f"{(J - 3) % 100:02d}"),  # zweistellig gespeichert
    10: ("Jonas", "Nach", None),
    11: ("Lena", "Antrag", None),
}
# Stufe → [(Person, seit)]
MITGLIEDER = {
    1: [(p, tage_her(400)) for p in (1, 2, 3, 4, 5, 6, 7, 9, 10, 11)],
    2: [(3, tage_her(2))],
    3: [(4, tage_her(30)), (7, tage_her(10))],
    4: [(5, tage_her(5)), (7, tage_her(3)), (10, tage_her(45))],
    41: [(11, tage_her(7))],
    6: [(10, tage_her(3))],
    5: [(1, tage_her(300)), (2, tage_her(1500)), (8, tage_her(2000)), (9, tage_her(900))],
}
# Gruppenbaum: KJF-Gruppe 331 mit Untergruppen (auch tiefer), dazu eine fremde Gruppe
GRUPPEN = {
    331: ("KJF aktuelle Leiter+MA", [500, 501]),
    500: ("Jungschar-MA", []),
    501: ("Kinderkirche", [502]),
    502: ("Kinderkirche Technik", []),
    503: ("Kinderwoche 2019 (archiviert)", []),
    600: ("Lobpreisteam", []),
}
GRUPPEN[331][1].append(503)
ARCHIVIERT = {503}
ROLLEN = [{"id": 15, "groupTypeId": 2, "name": "Mitarbeiter"},
          {"id": 16, "groupTypeId": 2, "name": "Leiter"}]
# Person → [(Gruppe, Rolle)]
PERSON_GRUPPEN = {
    1: [(500, 16), (502, 15), (600, 15), (331, 16), (503, 15)],
    3: [(501, 15)],
}
REQUESTS = []
ANHAENGE = {}  # Dateiname → Originalname
MAILS = []
MODUL = 13


def speicher_anfang():
    return {
        "zustand": "normal",
        "naechste": 100,
        "ordner": {4: {"id": 4, "customModuleId": MODUL, "shorty": "mailvorlagen",
                       "name": "Mailvorlagen", "description": "", "data": None}},
        "werte": {
            7: {"id": 7, "dataCategoryId": 4, "value": json.dumps({
                "name": "Bescheinigung", "betreff": "Dein erweitertes Führungszeugnis",
                "text": "Liebe(r) {Vorname},\n\nim Anhang die Bescheinigung.\n\n"
                        "- Wohnort Mainz: online\n- Wohnort Hessen: Bundesamt\n\nViele Grüße"})},
            8: {"id": 8, "dataCategoryId": 4, "value": json.dumps({
                "name": "Andere Vorlage", "betreff": "Anderer Betreff",
                "text": "Hallo {Vorname},\n\nanderer Text."})},
        },
    }


SPEICHER = speicher_anfang()
STATUS = {"mailfehler": False, "naechste_id": 500, "regelrecht": True}
REGEL_LAEUFE = {}  # Gruppe → Anzahl der Starts
ANFANG = copy.deepcopy((PERSONEN, MITGLIEDER))


def zuruecksetzen():
    p, m = copy.deepcopy(ANFANG)
    PERSONEN.clear(); PERSONEN.update(p)
    MITGLIEDER.clear(); MITGLIEDER.update(m)
    REQUESTS.clear()
    ANHAENGE.clear()
    MAILS.clear()
    SPEICHER.clear()
    SPEICHER.update(speicher_anfang())
    ENTFERNEN_GESPERRT.clear()
    ENTFERNEN_GESPERRT.add(4)
    STATUS.update({"mailfehler": False, "naechste_id": 500, "regelrecht": True})
    REGEL_LAEUFE.clear()


def mitglied(pid, seit, gid):
    vn, nn, _ = PERSONEN[pid]
    return {
        "id": pid * 1000 + gid,
        "personId": pid,
        "groupMemberStatus": "active",
        "groupTypeRoleId": 29,
        "memberStartDate": seit,
        "person": {
            "domainType": "person",
            "domainIdentifier": str(pid),
            "title": f"{vn} {nn}",
            "frontendUrl": f"/?q=churchdb#/PersonView/searchEntry:#{pid}",
            "domainAttributes": {"firstName": vn, "lastName": nn},
        },
    }


def person(pid):
    vn, nn, fz = PERSONEN[pid]
    return {"id": pid, "firstName": vn, "lastName": nn, "jahr_letztes_f_hrungszeugnis": fz}


def seite(daten, qs):
    groesse = min(int(qs.get("limit", ["10"])[0]), SEITENGROESSE)
    nr = int(qs.get("page", ["1"])[0])
    letzte = max(1, -(-len(daten) // groesse))
    return {
        "data": daten[(nr - 1) * groesse : nr * groesse],
        "meta": {"pagination": {"total": len(daten), "current": nr, "lastPage": letzte}},
    }


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _record(self):
        u = urlparse(self.path)
        body = None
        if self.command in ("POST", "PUT", "PATCH"):
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n) if n else b""
            if "multipart/form-data" in (self.headers.get("Content-Type") or ""):
                m = re.search(rb'name="files\[\]"; filename="([^"]*)"', raw)
                body = {"datei": m.group(1).decode() if m else None, "groesse": len(raw)}
            else:
                try:
                    body = json.loads(raw or b"null")
                except ValueError:
                    body = None
        if not u.path.startswith("/_test"):
            pfad = u.path + ("?" + u.query if u.path == "/" and u.query else "")
            REQUESTS.append({"method": self.command, "path": pfad, "body": body,
                             "csrf": self.headers.get("CSRF-Token")})
        return u.path, parse_qs(u.query), body

    def do_GET(self):
        path, qs, _ = self._record()
        if path == "/_test/requests":
            return self._send(200, REQUESTS)
        if path == "/_test/reset":
            zuruecksetzen()
            return self._send(200, {"ok": True})
        if path == "/_test/speicher":
            z = qs["zustand"][0]
            if z == "leer":
                SPEICHER["werte"].clear()
            elif z == "ohneordner":
                SPEICHER["werte"].clear()
                SPEICHER["ordner"].clear()
            SPEICHER["zustand"] = z
            return self._send(200, {"ok": True})
        if path == "/_test/speicherinhalt":
            return self._send(200, {"ordner": list(SPEICHER["ordner"].values()),
                                    "werte": list(SPEICHER["werte"].values())})
        if path == "/_test/mails":
            return self._send(200, MAILS)
        if path == "/_test/entfernensperre":
            ENTFERNEN_GESPERRT.add(int(qs["person"][0]))
            return self._send(200, {"ok": True})
        if path == "/_test/fzjahr":  # FZ-Jahr einer Person für einen Test ändern (leer = keins)
            vn, nn, _ = PERSONEN[int(qs["person"][0])]
            jahr = qs.get("jahr", [""])[0]
            PERSONEN[int(qs["person"][0])] = (vn, nn, int(jahr) if jahr else None)
            return self._send(200, {"ok": True})
        if path == "/_test/regelrecht":
            STATUS["regelrecht"] = qs.get("an", ["1"])[0] == "1"
            return self._send(200, {"ok": True})
        if path == "/_test/mailfehler":
            STATUS["mailfehler"] = True
            return self._send(200, {"ok": True})
        if EXT_DIR and path.startswith(f"/ccm/{KUERZEL}/assets/"):
            return self._file(path[len(f"/ccm/{KUERZEL}/") :])
        if EXT_DIR and path.startswith(f"/ccm/{KUERZEL}"):
            return self._ct_page()
        angemeldet = SESSION_COOKIE in (self.headers.get("Cookie") or "")
        if path == "/api/whoami":
            if not angemeldet:  # wie CT: ohne Anmeldung ein anonymer Benutzer
                return self._send(200, {"data": {"id": -1, "lastName": "Anonymous"}})
            return self._send(200, {"data": {"id": 99, "firstName": "Test", "lastName": "Nutzer"}})
        if not angemeldet:
            return self._send(401, {"message": "Unauthorized"})
        if path == "/api/csrftoken":
            return self._send(200, {"data": CSRF})
        m = re.fullmatch(r"/api/groups/(\d+)", path)
        if m and (int(m.group(1)) in STUFE_GRUPPE.values() or int(m.group(1)) in GRUPPEN):
            gid = int(m.group(1))
            status = "active" if gid in REGEL_AKTIV else "manual"
            name = GRUPPEN[gid][0] if gid in GRUPPEN else f"Gruppe {gid}"
            return self._send(200, {"data": {"id": gid, "name": name,
                                             "settings": {"dynamicGroupStatus": status}}})
        m = re.fullmatch(r"/api/groups/(\d+)/members", path)
        if m:
            gid = int(m.group(1))
            stufe = next((s for s, g in STUFE_GRUPPE.items() if g == gid), None)
            if stufe is None:
                return self._send(404, {"message": "Not found"})
            return self._send(200, seite([mitglied(p, s, gid) for p, s in MITGLIEDER[stufe]], qs))
        if path == "/api/groups/hierarchies":
            return self._send(200, {"data": [{"groupId": g, "group": {"title": t}, "parents": [],
                                              "children": k} for g, (t, k) in GRUPPEN.items()]})
        if path == "/api/group/roles":
            return self._send(200, {"data": ROLLEN})
        m = re.fullmatch(r"/api/persons/(\d+)/groups", path)
        if m:
            daten = [{"id": i, "personId": int(m.group(1)), "groupMemberStatus": "active",
                      "groupTypeRoleId": r,
                      "group": {"title": GRUPPEN[g][0], "domainIdentifier": str(g),
                                "frontendUrl": f"/groups/{g}",
                                "domainAttributes": {"groupStatusId": 3 if g in ARCHIVIERT else 1}}}
                     for i, (g, r) in enumerate(PERSON_GRUPPEN.get(int(m.group(1)), []))]
            return self._send(200, seite(daten, qs))
        if self._speicher("GET", path, None):
            return
        if path == "/api/persons":
            ids = [int(i) for i in qs.get("ids[]", [])]
            return self._send(200, seite([person(i) for i in ids if i in PERSONEN], qs))
        self._send(404, {"message": "Not found"})

    def _ct_page(self):
        """Ahmt nach, wie CT eine Extension einbettet."""
        html = (Path(EXT_DIR) / "index.html").read_text(encoding="utf-8")
        body = html[html.index("<body>") + 6 : html.index("</body>")]
        body = re.sub(r"<style.*?</style>", "", body, flags=re.S)
        page = (
            '<!doctype html><html lang="de"><head><meta charset="utf-8"><base href="/">'
            "<title>CT</title>"
            # wie in CT beobachtet: das Dateifeld des Browsers ist nicht bedienbar
            "<style>input[type=file]{opacity:0;pointer-events:none}</style></head><body>"
            '<nav id="ct-nav"><h1 class="ct-title">Gemeinde</h1>'
            '<button class="ct-btn">Personen</button><table class="ct-table"><tr><td>x</td></tr></table></nav>'
            '<div id="app">' + body + "</div></body></html>"
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def _file(self, rel):
        base = Path(EXT_DIR).resolve()
        f = (base / rel).resolve()
        if base not in f.parents or not f.is_file():
            return self._send(404, {"message": "Not found"})
        b = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(f.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _schreib_pruefung(self):
        if SESSION_COOKIE not in (self.headers.get("Cookie") or ""):
            self._send(401, {"message": "Unauthorized"})
            return False
        if self.headers.get("CSRF-Token") != CSRF:
            self._send(403, {"message": "CSRF-Token fehlt oder ist falsch"})
            return False
        return True

    def _speicher(self, methode, path, body):
        """Datenspeicher der Extension. Gibt True zurück, wenn die Anfrage dazu gehörte."""
        if path == "/api/custommodules/fuehrungszeugnis" and methode == "GET":
            if SPEICHER["zustand"] == "keinrecht":
                self._send(403, {"message": "Keine ausreichende Berechtigung"})
            else:
                self._send(200, {"data": {"id": MODUL, "shorty": "fuehrungszeugnis", "name": "Führungszeugnisse"}})
            return True
        m = re.fullmatch(rf"/api/custommodules/{MODUL}/customdatacategories(?:/(\d+)(/customdatavalues(?:/(\d+))?)?)?", path)
        if not m:
            return False
        if SPEICHER["zustand"] == "keinrecht":
            self._send(403, {"message": "Keine ausreichende Berechtigung"})
            return True
        cid, werte, wid = m.group(1), m.group(2), m.group(3)
        if cid is None:
            if methode == "GET":
                self._send(200, {"data": list(SPEICHER["ordner"].values())})
            elif methode == "POST":
                SPEICHER["naechste"] += 1
                o = {"id": SPEICHER["naechste"], "customModuleId": MODUL, "shorty": body["shorty"],
                     "name": body["name"], "description": body.get("description", ""), "data": None}
                SPEICHER["ordner"][o["id"]] = o
                self._send(201, {"data": o})
            else:
                self._send(405, {"message": "nicht erlaubt"})
            return True
        cid = int(cid)
        if cid not in SPEICHER["ordner"] or not werte:
            self._send(404, {"message": "Not found"})
            return True
        if wid is None:
            if methode == "GET":
                self._send(200, {"data": [w for w in SPEICHER["werte"].values() if w["dataCategoryId"] == cid]})
            elif methode == "POST":
                SPEICHER["naechste"] += 1
                w = {"id": SPEICHER["naechste"], "dataCategoryId": cid, "value": body["value"]}
                SPEICHER["werte"][w["id"]] = w
                self._send(201, {"data": w})
            else:
                self._send(405, {"message": "nicht erlaubt"})
            return True
        wid = int(wid)
        if wid not in SPEICHER["werte"]:
            self._send(404, {"message": "Not found"})
        elif methode == "PUT":
            SPEICHER["werte"][wid]["value"] = body["value"]
            self._send(200, {"data": SPEICHER["werte"][wid]})
        elif methode == "DELETE":
            del SPEICHER["werte"][wid]
            self.send_response(204)
            self.end_headers()
        else:
            self._send(405, {"message": "nicht erlaubt"})
        return True

    def do_PUT(self):
        path, _, body = self._record()
        if not self._schreib_pruefung():
            return
        if self._speicher("PUT", path, body):
            return
        m = re.fullmatch(r"/api/groups/(\d+)/members/(\d+)", path)
        if not m:
            return self._send(404, {"message": "Not found"})
        gid, pid = int(m.group(1)), int(m.group(2))
        stufe = next((s for s, g in STUFE_GRUPPE.items() if g == gid), None)
        if stufe not in (3, 4, 41, 5):
            return self._send(403, {"message": "Forbidden to add a group member"})
        if pid not in PERSONEN:
            return self._send(404, {"message": "Person not found"})
        if all(p != pid for p, _ in MITGLIEDER[stufe]):
            MITGLIEDER[stufe].append((pid, HEUTE.isoformat()))
        self._send(200, {"data": mitglied(pid, HEUTE.isoformat(), gid)})

    def do_PATCH(self):
        path, _, body = self._record()
        if not self._schreib_pruefung():
            return
        m = re.fullmatch(r"/api/persons/(\d+)", path)
        if not m or int(m.group(1)) not in PERSONEN:
            return self._send(404, {"message": "Not found"})
        pid = int(m.group(1))
        if not isinstance(body, dict) or set(body) != {FELD}:
            return self._send(400, {"message": "unerwartete Felder"})
        if pid in FELD_GESPERRT:
            return self._send(403, {"message": f"Forbidden to edit the field {FELD}"})
        vn, nn, _ = PERSONEN[pid]
        PERSONEN[pid] = (vn, nn, body[FELD])
        self._send(200, {"data": person(pid)})

    def do_DELETE(self):
        path, _, _ = self._record()
        if not self._schreib_pruefung():
            return
        if self._speicher("DELETE", path, None):
            return
        m = re.fullmatch(r"/api/groups/(\d+)/members/(\d+)", path)
        if not m:
            return self._send(404, {"message": "Not found"})
        gid, pid = int(m.group(1)), int(m.group(2))
        stufe = next((s for s, g in STUFE_GRUPPE.items() if g == gid), None)
        if stufe not in (2, 3, 4, 41, 6, 5) or pid in ENTFERNEN_GESPERRT:
            return self._send(403, {"message": "Forbidden to delete a group member"})
        MITGLIEDER[stufe] = [(p, s) for p, s in MITGLIEDER[stufe] if p != pid]
        self.send_response(204)
        self.end_headers()

    def do_POST(self):
        path, qs, body = self._record()
        if path == "/" and qs.get("q") == ["churchhome/ajax"]:
            return self._ajax(body or {})
        if not self._schreib_pruefung():
            return
        if self._speicher("POST", path, body):
            return
        m = re.fullmatch(r"/api/dynamicgroups/(\d+)/refresh", path)
        if m:
            if not STATUS["regelrecht"]:
                return self._send(403, {"message": "Keine ausreichende Berechtigung",
                                        "translatedMessage": "Berechtigungen verwalten fehlt"})
            gid = int(m.group(1))
            if gid not in REGEL_AKTIV:
                return self._send(400, {"message": "keine automatische Gruppe"})
            REGEL_LAEUFE[gid] = REGEL_LAEUFE.get(gid, 0) + 1
            erster = REGEL_LAEUFE[gid] == 1
            return self._send(200, {"data": [{
                "groupId": gid, "created": 2 if gid == 500 and erster else 0, "updated": 0,
                "deleted": 1 if gid == 2419 and erster else 0, "unprocessed": 0,
                "runsNeeded": 1 if gid == 502 and erster else 0}], "meta": {"count": 1}})
        m = re.fullmatch(r"/api/files/attachments/(\d+)", path)
        if m:
            if not body or not body.get("datei"):
                return self._send(400, {"message": "Upload fehlerhaft"})
            STATUS["naechste_id"] += 1
            name = f"abc{STATUS['naechste_id']}-1795792218-{body['datei']}"
            ANHAENGE[name] = body["datei"]
            return self._send(200, {"data": [{"id": None, "domainType": "attachments",
                                              "domainId": m.group(1), "name": body["datei"],
                                              "filename": name}]})
        self._send(405, {"message": "nicht erlaubt"})

    def _ajax(self, body):
        """Ältere CT-Schnittstelle: antwortet immer mit HTTP 200 und status success/error."""
        if SESSION_COOKIE not in (self.headers.get("Cookie") or ""):
            return self._send(200, {"status": "error", "message": "Session expired!"})
        if self.headers.get("CSRF-Token") != CSRF:
            return self._send(200, {"status": "error", "message": "CSRF-Token fehlt"})
        if body.get("func") != "sendEMailToPersonIds":
            return self._send(200, {"status": "error", "message": "unbekannte Funktion"})
        if STATUS["mailfehler"]:
            STATUS["mailfehler"] = False
            return self._send(200, {"status": "error", "message": "Mailversand gestört"})
        if body.get("attachments") and body["attachments"] not in ANHAENGE:
            return self._send(200, {"status": "error", "message": "Anhang unbekannt"})
        MAILS.append(body)
        return self._send(200, {"status": "success", "data": None})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8799
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Schein-CT läuft auf http://127.0.0.1:{port}", flush=True)
    srv.serve_forever()
