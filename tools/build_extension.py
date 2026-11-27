#!/usr/bin/env python3
"""Baut die CT-Extension (ZIP zum Hochladen in CT unter „Erweiterungen“).

So bettet CT eine Extension ein (beobachtet, siehe AGENTS.md):
- CT übernimmt nur den INHALT der index.html in die eigene Seite (kein iframe, keine
  eigene Seite) und setzt <base href> auf die Startseite der Instanz.
- Relative Pfade zeigen deshalb ins Leere: alle Dateien werden absolut unter
  /ccm/<Kürzel>/ eingebunden.
- <style>-Blöcke und eingebettete Skripte werden entfernt bzw. blockiert: Gestaltung und
  Programm liegen als Dateien in assets/.
- Die Dateinamen bleiben über Versionen gleich. Damit der Browser nach einem Update keine
  alte Datei aus seinem Zwischenspeicher nimmt, hängt an jedem Verweis „?v=<Version>“.
- Unsere Gestaltung darf CT nicht verändern: alle CSS-Regeln werden auf den eigenen
  Bereich <div id="ctfz"> beschränkt (aus „body“ wird „#ctfz“, aus „button“ „#ctfz button“).

Aufruf: python3 tools/build_extension.py v0.1
Ergebnis: dist/extension/ (entpackt) und dist/ct-fuehrungszeugnis-extension-0.1.zip

Test-ZIP (zum Ausprobieren vor einem Release): python3 tools/build_extension.py v0.1 --test
Hängt eine eindeutige Kennung an (z. B. v0.1-test20261127-1526). Sie steht an den Verweisen
(?v=…), in der Versionsanzeige der Extension und im Dateinamen
(ct-fuehrungszeugnis-extension-0.1-test20261127-1526.zip). So lädt der Browser nach dem
Hochladen eines weiteren Test-ZIPs keine alten Dateien aus seinem Zwischenspeicher.
"""
import re, shutil, sys, zipfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KUERZEL = "fuehrungszeugnis"  # muss in CT beim Anlegen der Erweiterung genau so eingetragen werden
BASE = f"/ccm/{KUERZEL}/assets/"
SCOPE = "#ctfz"
# Reihenfolge wichtig: Einstellungen, dann Datenzugriff, dann Oberfläche
SKRIPTE = ("einstellungen.js", "ct-daten.js", "app.js")


def scope_selector(sel):
    """Beschränkt einen CSS-Selektor auf den Bereich #ctgh."""
    sel = sel.strip()
    if sel == "*":
        return f"{SCOPE}, {SCOPE} *"
    m = re.match(r"^(html|body|:root)\b(.*)$", sel)
    if m:
        return SCOPE + m.group(2)
    if sel.startswith(".extension"):  # Klasse sitzt in der Extension auf #ctgh selbst
        return SCOPE + sel
    return f"{SCOPE} {sel}"


def scope_css(css):
    """Schreibt alle Selektoren um; @media-Blöcke werden durchsucht, @keyframes nicht."""
    out, i, stack = [], 0, []  # stack: Art der offenen Blöcke ("at", "keyframes", "rule")
    while i < len(css):
        if css.startswith("/*", i):
            j = css.index("*/", i) + 2
            out.append(css[i:j])
            i = j
            continue
        j = i
        while j < len(css) and css[j] not in "{}" and not css.startswith("/*", j):
            j += 1
        if j >= len(css) or css.startswith("/*", j):
            out.append(css[i:j])
            i = j
            continue
        chunk = css[i:j]
        if css[j] == "}":
            out.append(chunk + "}")
            if stack:
                stack.pop()
            i = j + 1
            continue
        head = chunk.strip()
        inside_rule_or_kf = stack and stack[-1] in ("rule", "keyframes")
        if head.startswith("@keyframes"):
            out.append(chunk + "{")
            stack.append("keyframes")
        elif head.startswith("@"):
            out.append(chunk + "{")
            stack.append("at")
        elif inside_rule_or_kf:
            out.append(chunk + "{")
            stack.append("rule")
        else:
            lead = chunk[: len(chunk) - len(chunk.lstrip())]
            scoped = ", ".join(scope_selector(s) for s in head.split(","))
            out.append(f"{lead}{scoped} " + "{")
            stack.append("rule")
        i = j + 1
    return "".join(out)


def main(version, test=False):
    if not re.fullmatch(r"v\d+(\.\d+)*", version):
        sys.exit(f"Ungültige Version: {version!r} (erwartet z. B. v0.1)")
    if test:
        version = f"{version}-test{datetime.now().strftime('%Y%m%d-%H%M%S')}"
    web = {n: (ROOT / "web" / n).read_text(encoding="utf-8") for n in SKRIPTE + ("index.html", "style.css")}

    # Programm: alle Skripte in einer Datei
    js = "\n".join(web[n] for n in SKRIPTE).replace("__CT_VERSION__", version)

    # Element-ID „app“ umbenennen, damit sie nicht mit IDs von CT zusammenstößt
    css = scope_css(web["style.css"]).replace(f"{SCOPE} #app", f"{SCOPE} #ctfz-app")

    html = web["index.html"]
    body = html[html.index("<body>") + len("<body>") : html.index("</body>")]
    body = re.sub(r"\s*<script[^>]*></script>", "", body)
    if body.count('id="app"') != 1:
        sys.exit('index.html hat nicht den erwarteten Aufbau (id="app")')
    body = body.replace('id="app"', 'id="ctfz-app"')
    index = f"""<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <title>CT Führungszeugnis</title>
  </head>
  <body>
    <link rel="stylesheet" href="{BASE}style.css?v={version}" />
    <div id="ctfz">{body}</div>
    <script type="module" src="{BASE}app.js?v={version}"></script>
  </body>
</html>
"""

    out = ROOT / "dist" / "extension"
    shutil.rmtree(out, ignore_errors=True)
    (out / "assets").mkdir(parents=True)
    (out / "index.html").write_text(index, encoding="utf-8")
    (out / "assets" / "style.css").write_text(css, encoding="utf-8")
    (out / "assets" / "app.js").write_text(js, encoding="utf-8")
    # Dateiname ohne „v“: ct-fuehrungszeugnis-extension-0.1.zip
    zip_path = ROOT / "dist" / f"ct-fuehrungszeugnis-extension-{version.lstrip('v')}.zip"
    # Dateien direkt im Wurzelverzeichnis des ZIP (kein Unterordner), Pfade mit „/“
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(out.rglob("*")):
            if f.is_file():
                z.write(f, f.relative_to(out).as_posix())
    print(zip_path)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--test"]
    main(args[0] if args else "", test="--test" in sys.argv[1:])
