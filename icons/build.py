"""Render the icon SVGs into src-tauri. Needs Pillow and Microsoft Edge. Run: python icons/build.py"""
import subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "src-tauri"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
BADGES = ["code", "txt", "log"]
SMALL = 32  # badge text needs a bigger badge at this size and below


def render(name, tmp):
    page, png = Path(tmp) / f"{name}.html", Path(tmp) / f"{name}.png"
    svg = (HERE / f"{name}.svg").read_text("utf-8")
    # The badges lie over the finished app icon, so that Jazz wears his hat there too.
    svg = svg.replace("jazz.png", (HERE / "jazz.png").as_uri()).replace("app.png", (Path(tmp) / "app.png").as_uri())
    page.write_text(f"<style>body{{margin:0}}svg{{display:block;width:512px}}</style>{svg}", "utf-8")
    subprocess.run([EDGE, "--headless", "--disable-gpu", f"--user-data-dir={tmp}/edge-{name}", "--hide-scrollbars",
                    "--allow-file-access-from-files", "--default-background-color=00000000",
                    "--force-device-scale-factor=2", "--window-size=512,512",
                    f"--screenshot={png}", page.as_uri()], check=True, capture_output=True, timeout=60)
    return Image.open(png).convert("RGBA")


def fit(img, size):
    return img.resize((size, size), Image.LANCZOS)


def ico(path, big, small):
    frames = [fit(small if s <= SMALL else big, s) for s in SIZES]
    frames[-1].save(path, format="ICO", sizes=[(s, s) for s in SIZES], append_images=frames[:-1])


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    app = render("app", tmp)
    names = [n for b in BADGES for n in (b, f"{b}-small")]
    with ThreadPoolExecutor(max_workers=4) as pool:
        images = dict(zip(names, pool.map(lambda n: render(n, tmp), names)))
    fit(app, 512).save(OUT / "icons/icon.png")
    for name, size in [("32x32", 32), ("128x128", 128), ("128x128@2x", 256)]:
        fit(app, size).save(OUT / f"icons/{name}.png")
    ico(OUT / "icons/icon.ico", app, app)
    for name in BADGES:
        ico(OUT / f"resources/jazz-{name}.ico", images[name], images[f"{name}-small"])
