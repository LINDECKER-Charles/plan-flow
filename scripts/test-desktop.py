"""Run against the Windows release with Playwright for Python. No live platform access."""
import json
import os
import socket
import subprocess
import time
import uuid
from datetime import date
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts" / ("smoke-" + uuid.uuid4().hex[:8])
OUT.mkdir(parents=True)
BIN = Path(os.environ.get("PLAN_FLOW_BIN", ROOT / "target/release"))
DB = OUT / "sample.sqlite3"
print("Test directory", OUT, flush=True)


def cli(*args, data=None, fail=False):
    result = subprocess.run(
        [BIN / "plan-flow-cli.exe", "--db", DB, "--actor", "Codex", *map(str, args)],
        input=json.dumps(data, ensure_ascii=False) if data is not None else "",
        capture_output=True, encoding="utf-8",
    )
    if fail:
        assert result.returncode == 1, result.stdout
        return json.loads(result.stderr)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def seed():
    source, = cli("list")
    assert source["frozen"]
    today = date.today()
    for day, title in [(3, "Col du Nord"), (9, "Tour des brumes"), (12, "Forge solaire"),
                       (18, "Portes d’hiver"), (23, "Aube rouge"), (28, "Lueurs du soir"),
                       (0, "Sentier des cimes"), (0, "Pack de textures")]:
        doc = cli("instantiate", source["id"])
        doc["title"] = title
        if day:
            doc["scheduledAt"] = today.replace(day=day).isoformat() + "T18:00"
        if day and day < today.day:
            for i, step in enumerate(doc["steps"]):
                for field in step["fields"]:
                    sample = {"image": "C:/Mod/capture.jpg", "video": "C:/Mod/film.mp4",
                              "url": "https://example.org/film", "text": "Une aventure en montagne.",
                              "file": "C:/Mod/archive.zip"}[field["kind"]]
                    field["values"] = [sample] * field["min"]
                step.update(done=True, proof="https://example.org/test/" + str(i) if
                            step["proofKind"] == "url" else "Contrôle de démonstration")
        cli("save", data=doc)


def test_picker(page, pid):
    from pywinauto import Application

    page.get_by_role("button", name="Parcourir les fichiers", exact=True).first.click()
    app = Application(backend="win32").connect(process=pid)
    picker = app.window(class_name="#32770", title="Choisir les fichiers de la publication")
    picker.wait("visible", timeout=8)
    path = ROOT / "src-tauri/icons/128x128.png"
    picker.child_window(class_name="Edit", found_index=0).set_edit_text(str(path))
    picker.child_window(control_id=1, class_name="Button").click()
    expect(page.get_by_label("Couverture", exact=True)).to_have_value(str(path))
    print("Validated the native file chooser.")


def run(page, pid):
    page.set_default_timeout(6000)
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    capture = lambda name: page.screenshot(path=OUT / (name + ".png"))
    expect(page.get_by_text("Base locale", exact=True)).to_be_visible()
    expect(button("Planifier")).to_be_visible()
    page.evaluate("document.fonts.ready")
    capture("initial")
    button("Planifier").click()
    page.locator(".choice").first.click()
    page.get_by_placeholder("Donner un titre").fill("Reflets de givre")
    expect(page.locator("#scheduled")).to_have_value(date.today().isoformat() + "T18:00")
    button("Valider l’étape").click()
    expect(page.locator(".notice")).to_be_visible()
    if os.environ.get("TEST_NATIVE_PICKER") == "1":
        test_picker(page, pid)
    else:
        page.get_by_label("Couverture", exact=True).fill("C:/Mod/couverture.webp")
    page.get_by_label("Captures du mod 1", exact=True).fill("C:/Mod/capture1.png")
    button("Saisir un chemin").click()
    page.get_by_label("Captures du mod 2", exact=True).fill("C:/Mod/capture2.png")
    page.locator("#proof").fill("Couverture et deux captures vérifiées")
    button("Valider l’étape").click()
    expect(page.get_by_label("Archive du mod", exact=True)).to_be_visible()
    first = next(d for d in cli("list") if d["title"] == "Reflets de givre")
    assert first["steps"][0]["doneBy"] == "Bureau"
    first["steps"][1]["fields"][0]["values"] = ["C:/Mod/Reflets.zip"]
    first["steps"][1]["fields"][1]["values"] = ["Ajoute des reflets aux lacs gelés et aux rivières de montagne."]
    doc = cli("save", data=first)
    cli("save", data=first, fail=True)
    cli("complete", doc["id"], doc["rev"], doc["steps"][1]["id"], data="", fail=True)
    button("Actualiser").click()
    expect(page.get_by_label("Archive du mod", exact=True)).to_have_value("C:/Mod/Reflets.zip")
    page.locator("#proof").fill("https://example.org/mod/reflets")
    page.wait_for_timeout(3150)
    capture("editor")
    button("Valider l’étape").click()
    expect(page.locator(".step-heading")).to_contain_text("YouTube")
    page.locator(".suggestions button").first.click()
    expect(page.get_by_label("Description avec le lien Nexus", exact=True)).to_have_value("https://example.org/mod/reflets")
    button("Enregistrer").click()
    expect(page.get_by_text("Enregistré", exact=True)).to_be_visible()
    current = cli("get", doc["id"])
    assert current["steps"][1]["doneBy"] == "Bureau"
    assert current["steps"][2]["fields"][1]["values"] == ["https://example.org/mod/reflets"]
    button("Retour").click()
    expect(page.locator(".event").filter(has_text="Reflets de givre")).to_be_visible()
    page.wait_for_timeout(3200)
    capture("calendar")
    button("Publications").click()
    expect(page.locator("app-library article").first).to_be_visible()
    capture("library")
    button("Modèles").click()
    expect(button("Créer un modèle")).to_be_visible()
    button("Dupliquer").click()
    page.get_by_placeholder("Donner un titre").fill("Lancement vidéo")
    button("Figer").click()
    button("Figer le modèle").click()
    expect(button("Utiliser")).to_be_visible()
    button("Utiliser").click()
    page.get_by_placeholder("Donner un titre").fill("Brouillon")
    button("Enregistrer").click()
    expect(page.get_by_text("Enregistré", exact=True)).to_be_visible()
    button("Retour").click()
    button("Calendrier").click()
    expect(button("Brouillon")).to_be_visible()
    target = page.locator(".cell:not(.outside)").nth(6)
    page.locator(".draft").filter(has_text="Brouillon").drag_to(target)
    expect(target.locator(".event").filter(has_text="Brouillon")).to_be_visible()
    moved = next(d for d in cli("list") if d["title"] == "Brouillon")
    assert moved["scheduledAt"] == date.today().replace(day=7).isoformat() + "T18:00"
    target.locator(".event").filter(has_text="Brouillon").click()
    page.get_by_placeholder("Donner un titre").fill("Édition en attente")
    moved["title"] = "Changement externe"
    cli("save", data=moved)
    button("Actualiser").click()
    expect(button("Recharger")).to_be_visible()
    button("Enregistrer").click()
    expect(page.locator(".notice")).to_contain_text("Conflit de révision")
    expect(page.get_by_placeholder("Donner un titre")).to_have_value("Édition en attente")
    button("Recharger").click()
    button("Abandonner").click()
    expect(page.get_by_placeholder("Donner un titre")).to_have_value("Changement externe")
    button("Historique").click()
    expect(page.locator("dialog[open] li").first).to_contain_text("Codex")
    button("Fermer").click()
    button("Agents").click()
    expect(page.get_by_text(str(DB), exact=True)).to_be_visible()
    assert any(d["title"] == "Lancement vidéo" and d["frozen"] for d in cli("list"))
    print("Validated desktop, CLI, proof, order, dates, freeze, duplication and persistence.")


def main():
    seed()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    endpoint = "http://127.0.0.1:" + str(port)
    env = dict(os.environ, PLAN_FLOW_DB=str(DB), WEBVIEW2_USER_DATA_FOLDER=str(OUT / "webview"),
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=" + str(port))
    process = subprocess.Popen([BIN / "plan-flow.exe"], env=env)
    try:
        for i in range(100):
            if process.poll() is not None:
                raise RuntimeError("Plan Flow exited: " + str(process.returncode))
            try:
                with urlopen(endpoint + "/json/list", timeout=1) as response:
                    if any("tauri.localhost" in item["url"] for item in json.load(response)):
                        break
            except OSError:
                pass
            time.sleep(.15)
        else:
            raise TimeoutError("WebView2 unavailable")
        with sync_playwright() as pw:
            browser = pw.chromium.connect_over_cdp(endpoint)
            page = next(p for ctx in browser.contexts for p in ctx.pages if "tauri.localhost" in p.url)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                run(page, process.pid)
                assert not errors, errors
            except Exception:
                print(page.locator("body").inner_text()[:1000], errors)
                page.screenshot(path=OUT / "failure.png")
                raise
            finally:
                browser.close()
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(10)


if __name__ == "__main__":
    main()
