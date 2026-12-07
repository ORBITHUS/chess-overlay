"""Render the store promo images from store/art/promo.html: drawn at twice the size, then scaled down for clean edges.

    python3 tools/promo.py     -> store/images/promo-440x280.png, store/images/marquee-1400x560.png
"""
import base64
import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "store" / "art"
OUT = ROOT / "store" / "images"
SIZES = {"marquee": (1400, 560, "marquee-1400x560.png"), "promo": (440, 280, "promo-440x280.png")}


def main():
    pieces = {f.stem: "data:image/svg+xml;base64," + base64.b64encode(f.read_bytes()).decode()
              for f in sorted((ART / "pieces").glob("*.svg"))}
    init = "window.PIECES = " + str(pieces).replace("'", '"') + ";"
    pw = sync_playwright().start()
    b = pw.chromium.launch()
    for layout, (w, h, name) in SIZES.items():
        page = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=2)
        page.add_init_script(init)
        page.goto((ART / "promo.html").as_uri() + f"?layout={layout}")
        page.wait_for_function("window.READY === true")
        page.wait_for_timeout(400)
        png = page.locator("#stage").screenshot()
        Image.open(io.BytesIO(png)).convert("RGB").resize((w, h), Image.LANCZOS).save(OUT / name)
        print(name)
    b.close()
    pw.stop()


if __name__ == "__main__":
    main()
