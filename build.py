"""Build the single-file browser game from its local source files."""

from pathlib import Path
import sys


root = Path(__file__).resolve().parent
shell = (root / "page.html").read_text(encoding="utf-8")
style = (root / "style.css").read_text(encoding="utf-8")
scripts = [(root / name).read_text(encoding="utf-8") for name in ("engine.js", "view.js", "app.js")]

if any(shell.count(marker) != 1 for marker in ("<!-- STYLE -->", "<!-- SCRIPTS -->")):
    raise SystemExit("The page needs one style marker and one scripts marker.")
if "</style" in style.lower() or any("</script" in script.lower() for script in scripts):
    raise SystemExit("An inline source file contains a closing tag.")

page = shell.replace("<!-- STYLE -->", "<style>\n" + style + "\n</style>")
page = page.replace("<!-- SCRIPTS -->", "\n".join("<script>\n" + script + "\n</script>" for script in scripts))
target = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "index.html"
temporary = target.with_suffix(".tmp")
temporary.write_text(page, encoding="utf-8")
temporary.replace(target)
