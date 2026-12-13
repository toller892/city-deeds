"""Build the single-file browser game from its local source files.

The hand-painted panorama is embedded as a base64 data URL in the CSS variable
``--panorama`` so the offline HTML needs no neighbouring files.
"""

from pathlib import Path
import base64
import sys


root = Path(__file__).resolve().parent
# three.js (official npm build, bundled offline by `npm run vendor`) goes first; the optional
# building pack (three-buildings.js, CityThreeBuildings) loads before the WebGL harbour, which
# wraps CityHarbour.mount and falls back to the canvas harbour without WebGL or with ?render=2d.
VENDOR = "vendor/three.iife.js"
VENDOR_LICENSE = "vendor/THREE-LICENSE"
OPTIONAL = ("three-buildings.js",)
SCRIPTS = ("world.js", "engine.js", "sprites.js", "audio.js", "harbour.js", "three-buildings.js", "harbour-scenery.js", "harbour-merchants.js", "harbour3d.js", "comic.js", "show.js", "observer.js", "view.js", "rooms-ui.js", "app.js", "kraken-dashboard.js")
PANORAMA = "straits-panorama.jpg"
TOKEN = 'url("straits-panorama.jpg")'

shell = (root / "page.html").read_text(encoding="utf-8")
style = "\n".join((root / name).read_text(encoding="utf-8") for name in ("style.css", "rooms.css", "comic.css"))
missing = [name for name in SCRIPTS if not (root / name).exists() and name not in OPTIONAL]
if missing or not (root / VENDOR).exists():
    raise SystemExit("Missing sources: " + ", ".join(missing + ([] if (root / VENDOR).exists() else [VENDOR + " (run npm install && npm run vendor)"])))
scripts = [(root / name).read_text(encoding="utf-8") for name in SCRIPTS if (root / name).exists()]
licence = (root / VENDOR_LICENSE).read_text(encoding="utf-8").replace("*/", "* /")
scripts.insert(0, "/* three.js — " + licence.strip() + " */\n" + (root / VENDOR).read_text(encoding="utf-8"))
assets = "with three-buildings.js" if (root / "three-buildings.js").exists() else "without three-buildings.js (local models)"

if any(shell.count(marker) != 1 for marker in ("<!-- STYLE -->", "<!-- SCRIPTS -->")):
    raise SystemExit("The page needs one style marker and one scripts marker.")
if "</style" in style.lower() or any("</script" in script.lower() for script in scripts):
    raise SystemExit("An inline source file contains a closing tag.")
if style.count(TOKEN) != 1:
    raise SystemExit(f"style.css must reference {TOKEN} exactly once (the --panorama variable).")

image = (root / PANORAMA).read_bytes()
if image[:3] != b"\xff\xd8\xff":
    raise SystemExit(f"{PANORAMA} is not a JPEG file.")
style = style.replace(TOKEN, 'url("data:image/jpeg;base64,' + base64.b64encode(image).decode("ascii") + '")')

for name in ("drum", "fine", "storm", "trade", "finale", "boat", "tea", "honors", "festival", "market", "fortune", "marketday"):
    asset = f"art/{name}.jpg"
    token = f'url("{asset}")'
    data = (root / asset).read_bytes()
    if style.count(token) != 1 or not data.startswith(b"\xff\xd8\xff"):
        raise SystemExit(f"Expected one reference to JPEG {asset}.")
    style = style.replace(token, 'url("data:image/jpeg;base64,' + base64.b64encode(data).decode("ascii") + '")')

page = shell.replace("<!-- STYLE -->", "<style>\n" + style + "\n</style>")
page = page.replace("<!-- SCRIPTS -->", "\n".join("<script>\n" + script + "\n</script>" for script in scripts))
target = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "index.html"
temporary = target.with_suffix(".tmp")
temporary.write_text(page, encoding="utf-8")
temporary.replace(target)
print(f"built {target.name}: {len(page.encode('utf-8')) / 1024:.0f} KiB (panorama {len(image) / 1024:.0f} KiB embedded, {assets})")
