"""Build the وَسم presentation into one self-contained, offline HTML file.

Usage:  python build.py            -> dist/wasm_presentation.html
Needs:  npm install  (three, gsap, @fontsource/*, esbuild)
"""
import base64, io, json, pathlib, re, subprocess
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent
NM = ROOT / "node_modules"
PROJ = ROOT.parent

def b64(data, mime):
    return f"data:{mime};base64," + base64.b64encode(data).decode()

def img(path, max_side, fmt="WEBP", q=86):
    im = Image.open(path)
    im.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    if fmt == "WEBP":
        im.save(buf, "WEBP", quality=q, method=6)
        return b64(buf.getvalue(), "image/webp")
    im.convert("RGB").save(buf, "JPEG", quality=q)
    return b64(buf.getvalue(), "image/jpeg")

def fonts():
    css = []
    for pkg, weights in [("readex-pro", [400, 500, 600]), ("ibm-plex-sans-arabic", [400, 600])]:
        for w in weights:
            src = (NM / f"@fontsource/{pkg}/{w}.css").read_text()
            for block in re.findall(r"@font-face\s*{[^}]*}", src):
                if "arabic" not in block and "latin-normal" not in block and "-latin-" not in block:
                    continue
                if "-latin-ext-" in block:
                    continue
                m = re.search(r"url\(\./files/([^)]+\.woff2)\)", block)
                data = (NM / f"@fontsource/{pkg}/files/{m.group(1)}").read_bytes()
                block = re.sub(r"src:[^;]+;", f"src:url({b64(data, 'font/woff2')}) format('woff2');", block)
                block = block.replace("font-display: swap;", "font-display: block;")
                css.append(block)
    return "\n".join(css)

def main():
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    subprocess.run([str(NM / ".bin/esbuild"), str(ROOT / "src/main.js"), "--bundle", "--minify",
                    "--format=iife", "--target=es2020", f"--outfile={out / 'app.js'}"], check=True)
    deck = PROJ / "presentation" / "assets"
    assets = {
        "logo": img(deck / "wasm-logo-white.png", 900),
        "symbol": img(PROJ / "assets/brand/wasm-symbol.png", 160),
    }
    html = (ROOT / "src/index.html").read_text()
    html = html.replace("/*FONTS*/", fonts())
    html = html.replace("/*ASSETS*/", "window.WASM_ASSETS=" + json.dumps(assets) + ";")
    html = html.replace("<script>/*APP*/</script>", "<script>" + (out / "app.js").read_text().replace("</script", "<\\/script") + "</script>")
    (out / "wasm_presentation.html").write_text(html)
    (out / "app.js").unlink()
    print("built", out / "wasm_presentation.html", round(len(html) / 1e6, 2), "MB")

if __name__ == "__main__":
    main()
