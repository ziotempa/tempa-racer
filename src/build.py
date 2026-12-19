# Unisce index.html, game.js, piste.txt e i disegni (bmp/) in un solo file: dist/index.html
import base64, datetime, json, pathlib, zoneinfo
from PIL import Image
d = pathlib.Path(__file__).parent
VERSIONE = 4   # alza di 1 a ogni nuova uscita: compare in alto a destra nel gioco


def img(name, transparent0=False):
    im = Image.open(d / "bmp" / name)
    pal = im.getpalette()
    n = len(pal) // 3
    cols = [pal[3 * i] << 16 | pal[3 * i + 1] << 8 | pal[3 * i + 2] for i in range(n)]
    return {"w": im.width, "h": im.height, "pal": cols, "t0": transparent0,
            "data": base64.b64encode(im.tobytes()).decode()}


assets = {"facce": [img("facce%d.bmp" % p) for p in range(1, 11)],
          "piloti": [img("pilota%d.bmp" % p, True) for p in range(1, 11)],
          "faccine": img("faccine.bmp")}
html = (d / "index.html").read_text()
html = html.replace("/*PISTE*/null", json.dumps((d / "piste.txt").read_text()).replace("</", "<\\/"))
ora = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Rome")).strftime("%d/%m %H:%M")
html = html.replace("/*VERSIONE*/sviluppo", "v%d · %s" % (VERSIONE, ora))
html = html.replace("/*ASSETS*/null", json.dumps(assets))
html = html.replace('<script src="game.js"></script>', "<script>\n" + (d / "game.js").read_text() + "\n</script>")
(d / "dist").mkdir(exist_ok=True)
(d / "dist" / "index.html").write_text(html)
print("ok", len(html))
