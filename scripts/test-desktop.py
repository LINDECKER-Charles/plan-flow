"""Run against the isolated Windows test edition with Playwright for Python. No live platform access."""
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
BIN = ROOT / "artifacts/Plan Flow Test"
APP = BIN / "plan-flow-test.exe"
CLI = BIN / "plan-flow-test-cli.exe"
DB = OUT / "sample.sqlite3"
print("Test directory", OUT, flush=True)


def cli(*args, data=None, fail=False):
    result = subprocess.run(
        [CLI, "--db", DB, "--actor", "Codex", *map(str, args)],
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
    assert "frozen" not in source and source["tags"] == []
    assert source["steps"][0]["phase"] == "preparation"
    assert source["steps"][0]["dependsOn"] == []
    source["steps"][2]["fields"][1]["linkFrom"] = source["steps"][1]["id"]
    source = cli("save", data=source)
    today = date.today()
    for day, title in [(3, "Col du Nord"), (9, "Tour des brumes"), (12, "Forge solaire"),
                       (18, "Portes d’hiver"), (23, "Aube rouge"), (28, "Lueurs du soir"),
                       (0, "Sentier des cimes"), (0, "Pack de textures")]:
        doc = cli("instantiate", source["id"])
        doc["title"] = title
        doc["tags"] = ["Paysages"] if day in (3, 9, 18) else ["Textures"]
        if day:
            doc["scheduledAt"] = today.replace(day=day).isoformat() + "T18:00"
        if day and day < today.day:
            for i, step in enumerate(doc["steps"]):
                for field in step["fields"]:
                    sample = {"image": "C:/Mod/capture.jpg", "video": "C:/Mod/film.mp4",
                              "url": "https://example.org/film", "text": "Une aventure en montagne.",
                              "file": "C:/Mod/archive.zip"}[field["kind"]]
                    field["values"] = [sample] * field["min"]
                step.update(done=True, proof="" if step["phase"] == "preparation" else
                            "https://example.org/test/" + str(i) if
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
    expect(page.get_by_role("textbox", name="Couverture", exact=True)).to_have_value(str(path))
    print("Validated the native file chooser.")


def run(page, pid):
    page.set_default_timeout(6000)
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    capture = lambda name: page.screenshot(path=OUT / (name + ".png"), scale="css")
    expect(page.get_by_text("Base de test", exact=True)).to_be_visible()
    expect(page.locator(".test-badge")).to_be_visible()
    expect(button("Planifier")).to_be_visible()
    page.evaluate("document.fonts.ready")
    capture("initial")
    button("Planifier").hover()
    expect(page.get_by_role("tooltip")).to_contain_text("jour sélectionné")
    expect(page.get_by_role("tooltip")).to_be_in_viewport()
    page.wait_for_timeout(300)
    capture("tooltip")
    button("Planifier").click()
    page.locator(".choice").first.click()
    page.get_by_placeholder("Donner un titre").fill("Reflets de givre")
    expect(page.locator("#scheduled")).to_have_value(date.today().isoformat() + "T18:00")
    expect(page.locator("section.phase")).to_have_count(2)
    tags = page.locator("#tag-entry")
    tags.fill("Hiver")
    tags.press("Enter")
    tags.fill("Pays")
    page.get_by_role("option", name="Paysages").click()
    button("Valider l’étape").click()
    expect(page.locator(".notice")).to_be_visible()
    if os.environ.get("TEST_NATIVE_PICKER") == "1":
        test_picker(page, pid)
    else:
        page.get_by_role("textbox", name="Couverture", exact=True).fill(str(ROOT / "src-tauri/icons/128x128.png"))
    zoom = button("Agrandir l’image · Couverture")
    zoom.scroll_into_view_if_needed()
    expect(zoom).to_be_enabled()
    zoom.click()
    expect(page.locator("dialog[open] img")).to_have_js_property("naturalWidth", 128)
    button("Fermer l’aperçu").click()
    page.get_by_label("Captures du mod 1", exact=True).fill(str(ROOT / "src-tauri/icons/32x32.png"))
    button("Saisir un chemin").click()
    page.get_by_label("Captures du mod 2", exact=True).fill(str(ROOT / "src-tauri/icons/128x128@2x.png"))
    button("Choisir l’icône du calendrier").click()
    expect(page.locator(".gallery img").first).to_have_js_property("naturalWidth", 128)
    for _ in range(4):
        button("Choisir l’image 1").hover()
        page.wait_for_timeout(480)
        if page.locator("dialog[open] [role=tooltip]").is_visible():
            break
        page.mouse.move(10, 10)
    else:
        raise TimeoutError("Tooltip in icon picker")
    button("Choisir l’image 1").click()
    expect(button("Choisir cette image")).to_be_enabled()
    capture("picker")
    button("Choisir cette image").click()
    expect(page.locator("#proof")).to_have_count(0)
    page.locator("button.step").nth(2).click()
    expect(button("Valider l’étape")).to_be_disabled()
    expect(page.locator(".dependencies button").first).to_be_visible()
    page.locator("button.step").first.click()
    button("Valider l’étape").click()
    expect(page.get_by_label("Archive du mod", exact=True)).to_be_visible()
    first = next(d for d in cli("list") if d["title"] == "Reflets de givre")
    assert first["icon"] == str(ROOT / "src-tauri/icons/128x128.png")
    assert first["tags"] == ["Hiver", "Paysages"]
    assert first["steps"][0]["doneBy"] == "Bureau" and not first["steps"][0]["proof"]
    first["steps"][1]["fields"][0]["values"] = ["C:/Mod/Reflets.zip"]
    first["steps"][1]["fields"][1]["values"] = ["Ajoute des reflets aux lacs gelés et aux rivières de montagne."]
    doc = cli("save", data=first)
    cli("save", data=first, fail=True)
    cli("complete", doc["id"], doc["rev"], doc["steps"][1]["id"], data="", fail=True)
    button("Actualiser").click()
    expect(page.get_by_label("Archive du mod", exact=True)).to_have_value("C:/Mod/Reflets.zip")
    description = page.get_by_label("Description Nexus", exact=True)
    draft = "Les lacs gelés reflètent aussi les aurores boréales."
    description.fill(draft)
    button("Mode relecture").click()
    review = page.get_by_role("dialog", name="Mode relecture", exact=True)
    expect(review).to_contain_text(draft)
    expect(review.locator("input,textarea,select")).to_have_count(0)
    capture("review")
    page.keyboard.press("End")
    expect(review.get_by_role("button", name="Suivante")).to_be_disabled()
    page.keyboard.press("ArrowRight")
    expect(review.get_by_role("button", name="Suivante")).to_be_disabled()
    page.keyboard.press("Home")
    expect(review.get_by_role("button", name="Précédente")).to_be_disabled()
    review.get_by_role("button", name="Agrandir l’image · Couverture").click()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Escape")
    expect(review.get_by_role("button", name="Précédente")).to_be_disabled()
    review.get_by_role("button", name="Suivante").click()
    expect(review).to_contain_text(draft)
    page.keyboard.press("ArrowRight")
    expect(review).to_contain_text("YouTube")
    page.keyboard.press("ArrowLeft")
    expect(review).to_contain_text(draft)
    page.keyboard.press("Home")
    expect(review).not_to_contain_text(draft)
    page.keyboard.press("ArrowRight")
    expect(review).to_contain_text(draft)
    page.keyboard.press("Escape")
    expect(review).not_to_be_visible()
    expect(description).to_have_value(draft)
    assert next(item for item in cli("list") if item["id"] == doc["id"]) == doc
    description.fill(doc["steps"][1]["fields"][1]["values"][0])
    page.locator("#proof").fill("https://example.org/mod/reflets")
    page.wait_for_timeout(3150)
    page.locator("main").evaluate("el => el.scrollTop = 0")
    page.wait_for_timeout(250)
    capture("editor")
    button("Valider l’étape").click()
    expect(page.locator(".step-heading")).to_contain_text("YouTube")
    if os.environ.get("TEST_VIDEO") == "1":
        import imageio_ffmpeg
        movie = OUT / "Extrait vidéo.mp4"
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-f", "lavfi",
                        "-i", "testsrc2=size=320x180:rate=15", "-t", "3", "-an", "-c:v",
                        "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", movie], check=True)
        page.get_by_label("Vidéo horizontale · 16:9", exact=True).fill(str(movie))
        video = page.locator("video")
        video.scroll_into_view_if_needed()
        expect(video).to_have_js_property("videoWidth", 320)
        video.evaluate("el => el.play()")
        for _ in range(60):
            if video.evaluate("el => el.currentTime") > .25:
                break
            page.wait_for_timeout(100)
        else:
            raise TimeoutError("Video playback did not advance")
        video.evaluate("el => el.pause()")
        capture("video")
        print("Validated playback of local MP4.")
    # The Nexus proof is linked automatically, including for agent saves.
    expect(page.get_by_label("Description avec le lien Nexus", exact=True)).to_have_value("https://example.org/mod/reflets")
    button("Enregistrer").click()
    expect(page.get_by_text("Enregistré", exact=True)).to_be_visible()
    current = cli("get", doc["id"])
    assert current["steps"][1]["doneBy"] == "Bureau"
    assert current["steps"][2]["fields"][1]["values"] == ["https://example.org/mod/reflets"]
    button("Retour").click()
    expect(page.locator(".event").filter(has_text="Reflets de givre")).to_be_visible()
    page.wait_for_timeout(3200)
    expect(page.locator(".event app-thumbnail img").first).to_have_js_property("naturalWidth", 128)
    capture("calendar")
    page.get_by_label("Filtrer par tag").select_option("Hiver")
    expect(page.locator(".event")).to_have_count(1)
    button("Publications").click()
    expect(page.locator("app-library article").first).to_be_visible()
    expect(page.locator("app-library article")).to_have_count(1)
    page.get_by_label("Filtrer par tag").select_option("")
    button("Grouper par tag").click()
    expect(page.locator(".group-title")).to_have_count(3)
    expect(page.locator("app-library article")).to_have_count(10)
    expect(page.locator("app-library article app-thumbnail img").first).to_have_js_property("naturalWidth", 128)
    capture("library")
    button("Grouper par tag").click()
    button("Vue de suivi").click()
    expect(page.locator("app-tracking tbody tr")).to_have_count(9)
    page.get_by_label("Filtrer par état").select_option("Nexus publié · à compléter")
    expect(page.locator("app-tracking tbody tr")).to_have_count(1)
    expect(page.locator("app-tracking td[data-state=Validée]")).to_have_count(2)
    expect(page.locator("app-tracking td[data-state=Bloquée]").first).to_be_visible()
    button("Publication").click()
    expect(page.locator("app-tracking td[data-state=Validée]")).to_have_count(1)
    page.locator("app-tracking td[data-state=Bloquée] button").first.click()
    expect(page.locator(".step-heading")).to_contain_text("Instagram")
    expect(button("Valider l’étape")).to_be_disabled()
    button("Retour").click()
    expect(page.locator("app-tracking tbody tr")).to_have_count(1)
    button("Toutes les étapes").click()
    page.get_by_label("Filtrer par état").select_option("")
    expect(page.locator("app-tracking tbody tr")).to_have_count(9)
    page.mouse.move(50, 20)
    page.wait_for_timeout(300)
    capture("tracking")
    button("Vue de suivi").click()
    button("Modèles").click()
    expect(button("Créer un modèle")).to_be_visible()
    starter = next(d for d in cli("list") if d["kind"] == "template")
    button("Modifier le modèle").click()
    expect(page.locator(".optional-control")).to_be_visible()
    expect(button("Mode relecture")).to_have_count(0)
    expect(page.locator("#tag-entry")).to_have_count(0)
    expect(page.locator("app-icon-picker")).to_have_count(0)
    expect(page.get_by_text("Preuve requise", exact=True)).to_have_count(0)
    page.get_by_label("Étape facultative").check()
    page.locator("button.step").nth(3).click()
    prerequisites = page.locator(".dependency-picker input")
    prerequisites.first.check()
    expect(page.locator(".dependency-picker input:checked")).to_have_count(2)
    page.locator("main").evaluate("el => el.scrollTop = 265")
    page.wait_for_timeout(200)
    capture("prerequisites")
    page.get_by_placeholder("Donner un titre").fill("Lancement vidéo")
    button("Enregistrer").click()
    expect(button("Utiliser")).to_be_enabled()
    edited = cli("get", starter["id"])
    assert edited["steps"][0]["optional"] and len(edited["steps"][3]["dependsOn"]) == 2
    assert not cli("get", first["id"])["steps"][0]["optional"]
    button("Utiliser").click()
    expect(button("Passer")).to_be_visible()
    page.get_by_placeholder("Donner un titre").fill("Brouillon")
    button("Passer").click()
    expect(page.get_by_label("Archive du mod", exact=True)).to_be_visible()
    expect(page.get_by_text("Enregistré", exact=True)).to_be_visible()
    button("Retour").click()
    button("Calendrier").click()
    expect(button("Brouillon")).to_be_visible()
    target = page.locator(".cell:not(.outside)").nth(6)
    page.locator(".draft").filter(has_text="Brouillon").drag_to(target)
    expect(target.locator(".event").filter(has_text="Brouillon")).to_be_visible()
    moved = next(d for d in cli("list") if d["title"] == "Brouillon")
    assert moved["scheduledAt"] == date.today().replace(day=7).isoformat() + "T18:00"
    assert moved["steps"][0]["skipped"] and not moved["steps"][0]["done"]
    moved["scheduledAt"] = moved["scheduledAt"][:11] + "17:25"
    cli("save", data=moved)
    button("Actualiser").click()
    expect(target.locator(".event").filter(has_text="Brouillon")).to_contain_text("17:25")
    next_day = page.locator(".cell:not(.outside)").nth(7)
    target.locator(".event").filter(has_text="Brouillon").drag_to(next_day)
    expect(next_day.locator(".event").filter(has_text="Brouillon")).to_be_visible()
    moved = cli("get", moved["id"])
    assert moved["scheduledAt"] == date.today().replace(day=8).isoformat() + "T17:25"
    next_day.locator(".event").filter(has_text="Brouillon").click()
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
    assert any(d["title"] == "Lancement vidéo" and "frozen" not in d for d in cli("list"))
    print("Validated desktop, CLI, proof, order, drag and drop, templates, tags, tooltips, icon and persistence.")


def test_tray(page, process, env):
    """Drive only the native windows belonging to the dedicated test process."""
    import win32con as wc
    import win32gui as gui
    import win32process

    def windows():
        result = []
        def visit(hwnd, _):
            if win32process.GetWindowThreadProcessId(hwnd)[1] == process.pid:
                result.append(hwnd)
            return True
        gui.EnumWindows(visit, None)
        return result

    def wait_for(check, description):
        for _ in range(60):
            result = check()
            if result:
                return result
            time.sleep(.1)
        raise TimeoutError(description)

    main = next(w for w in windows() if gui.GetWindowText(w) == "Plan Flow Test")
    tray = next(w for w in windows() if gui.GetClassName(w) == "tray_icon_app")
    # Notification callback registered by tray-icon 0.27 with Shell_NotifyIcon.
    notification = 6002
    page.get_by_role("button", name="Calendrier", exact=True).click()
    page.get_by_role("button", name="Préparer un brouillon").click()
    page.locator(".choice").last.click()
    entry = page.get_by_placeholder("Donner un titre")
    entry.fill("À conserver en mémoire")
    for action in ("tray", "shortcut"):
        gui.PostMessage(main, wc.WM_CLOSE, 0, 0)
        wait_for(lambda: not gui.IsWindowVisible(main), "hide to tray")
        assert process.poll() is None
        if action == "tray":
            gui.PostMessage(tray, notification, 0, wc.WM_LBUTTONUP)
        else:
            subprocess.run([APP], env=env, check=True, timeout=8)
        wait_for(lambda: gui.IsWindowVisible(main), "restore via " + action)
        expect(entry).to_have_value("À conserver en mémoire")
    print("Validated hide, notification callback, relaunch and unsaved content.", flush=True)

    def quit_menu():
        gui.PostMessage(tray, notification, 0, wc.WM_RBUTTONUP)
        menu = wait_for(lambda: next((w for w in windows() if gui.GetClassName(w) == "#32768"
                                     and gui.IsWindowVisible(w)), None), "tray menu")
        # Resolve the command from this process's actual popup, never send global keys.
        from ctypes import windll, create_unicode_buffer, c_void_p
        handle = c_void_p(gui.SendMessage(menu, 0x01E1, 0, 0))  # MN_GETHMENU
        count = windll.user32.GetMenuItemCount(handle)
        labels = {}
        for index in range(count):
            text = create_unicode_buffer(128)
            windll.user32.GetMenuStringW(handle, index, text, 128, wc.MF_BYPOSITION)
            labels[text.value.replace("&", "")] = windll.user32.GetMenuItemID(handle, index)
        assert "Ouvrir" in labels and "Quitter" in labels, labels
        gui.PostMessage(tray, wc.WM_CANCELMODE, 0, 0)
        wait_for(lambda: not gui.IsWindowVisible(menu), "close tray menu")
        gui.PostMessage(tray, wc.WM_COMMAND, labels["Quitter"], 0)
    quit_menu()
    page.get_by_role("button", name="Continuer l’édition").click()
    expect(entry).to_have_value("À conserver en mémoire")
    quit_menu()
    page.get_by_role("button", name="Abandonner", exact=True).click(no_wait_after=True)
    assert process.wait(timeout=8) == 0
    print("Validated cancellation and full exit from the tray menu.")


def main():
    seed()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    endpoint = "http://127.0.0.1:" + str(port)
    env = dict(os.environ, PLAN_FLOW_TEST_DB=str(DB), PLAN_FLOW_DB=str(OUT / "forbidden.sqlite3"),
               WEBVIEW2_USER_DATA_FOLDER=str(OUT / "webview"),
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=" + str(port))
    process = subprocess.Popen([APP], env=env)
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
                if os.environ.get("TEST_TRAY") == "1":
                    test_tray(page, process, env)
                assert not errors, errors
                assert not (OUT / "forbidden.sqlite3").exists()
            except Exception:
                if not page.is_closed():
                    print(page.locator("body").inner_text()[:1000], errors)
                    page.screenshot(path=OUT / "failure.png", scale="css")
                raise
            finally:
                if browser.is_connected():
                    browser.close()
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(10)


if __name__ == "__main__":
    main()
