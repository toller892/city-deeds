"""Build a self-contained Melaka edition; the regular game remains independent."""
from pathlib import Path
import base64, re, sys
here = Path(__file__).resolve().parent
root = here.parent
def read(path):
    return path.read_text(encoding="utf-8")
def jpeg(match):
    data = (root / match.group(1)).read_bytes()
    assert data.startswith(b"\xff\xd8\xff")
    return 'url("data:image/jpeg;base64,' + base64.b64encode(data).decode() + '")'
def script(match):
    name = match[1]
    source = read(here / name)
    assert '</script' not in source.lower(), name
    return '<script>\n' + source + '\n</script>'
voyage = '--atlas' in sys.argv
targets = [x for x in sys.argv[1:] if x != '--atlas']
html = read(here / 'template.html')
if voyage:
    html = html.replace('马六甲河畔实战','南洋八景').replace('正在翻开马六甲河畔','正在翻开南洋八景').replace('马六甲河畔立体书','南洋商路立体书')
    html = html.replace('src="map.js"', 'src="trading.js"></script><script src="atlas-map.js"').replace('<!-- ART -->','<script src="architecture.js"></script><script src="scenery.js"></script><script src="markets.js"></script>').replace('<!-- WORLD -->','<script src="voyage.js"></script>')
    html = html.replace('<!-- REPLAY -->','<script>const codexRun=null;</script>').replace('<!-- DESIGN -->','<style>'+read(here/'atlas.css')+'</style>')
    html = html.replace('原版全图 ↗','全图 · 80 格').replace('对照 8 个街区的原版棋盘','查看全体商号和资产分布').replace('回放 Codex 通过 MCP 下过的一局','自动巡游八大街区').replace('实战回放','巡游八景')
    html = html.replace('>钟楼<','>地标<').replace('>骑楼<','>商铺<').replace('>游船<','>街景<')
html = html.replace('<!-- EDITION -->','<script>const voyage=' + ('true' if voyage else 'false') + ';</script>')
css = re.sub(r'url\("(art/[^"]+\.jpg)"\)', jpeg, read(root / 'comic.css'))
html = html.replace('<!-- STYLE -->', '<style>' + css + '\n' + read(here/'game.css') + '</style>')
html = html.replace('<!-- REPLAY -->', '<script>const codexRun=' + read(here / 'codex-run.json').replace('<','\\u003c') + ';</script>')
html = re.sub(r'<script src="([^"]+)"></script>', script, html)
licenses = '\n'.join(read(root / f) for f in ['vendor/THREE-LICENSE','node_modules/hls.js/LICENSE','LICENSE'])
html = html.replace('</head>', '<!--\n'+licenses+'\n-->\n</head>')
out = Path(targets[0]) if targets else here/('atlas.html' if voyage else 'index.html')
temp = out.with_suffix('.tmp')
temp.write_text(html, encoding="utf-8")
temp.replace(out)
print(out, out.stat().st_size)
