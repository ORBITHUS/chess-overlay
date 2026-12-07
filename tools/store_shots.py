"""Store screenshots (1280 x 800) of the extension on the real sites, and the settings over one of them.

    xvfb-run -a python3 tools/store_shots.py      -> store/images/shot-{1..5}.png
"""
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extension"
OUT = ROOT / "store" / "images"


def done(page, timeout=20):
    t = time.time()
    while time.time() - t < timeout:
        st = page.evaluate("[...document.documentElement.children].filter(e => e.dataset && e.dataset.state)"
                           ".map(e => e.dataset.state)")
        if st and all(s == "done" for s in st):
            time.sleep(0.6)
            return True
        time.sleep(0.2)
    return False


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pw = sync_playwright().start()
    ctx = pw.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=False, viewport={"width": 1280, "height": 800},
                                                args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
    eid = sw.url.split("/")[2]
    page = ctx.new_page()
    shots = [
        ("https://lichess.org/analysis/pgn/e4_e5_Nf3_Nc6_Bc4_Bc5", None),
        ("https://www.chess.com/analysis", "e2e4,c7c5,g1f3,d7d6,d2d4,c5d4,f3d4,g8f6"),
        ("https://lichess.org/analysis/pgn/e4_e5_Nf3_Nc6_Bb5_a6?color=black", None),
        ("https://lichess.org/analysis/standard/r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR_w_KQkq_-_4_4", None),
    ]
    for i, (url, moves) in enumerate(shots, 1):
        page.goto(url, wait_until="domcontentloaded")
        sel = "cg-board" if "lichess" in url else "wc-chess-board"
        page.wait_for_selector(sel, timeout=30000)
        time.sleep(2.5)
        page.keyboard.press("Escape")
        if moves:
            for mv in moves.split(","):
                for sq in (mv[:2], mv[2:4]):
                    x, y, w, h = page.evaluate("(s) => { const b = document.querySelector(s).getBoundingClientRect();"
                                               " return [b.x, b.y, b.width, b.height]; }", sel)
                    f, r = "abcdefgh".index(sq[0]), int(sq[1]) - 1
                    page.mouse.click(x + (f + 0.5) * w / 8, y + (7 - r + 0.5) * h / 8)
                    time.sleep(0.15)
                time.sleep(1.6)
        page.mouse.move(5, 795)
        print(url, "done" if done(page) else "TIMEOUT")
        page.screenshot(path=str(OUT / f"shot-{i}.png"))
    # the settings, over the first picture
    pop = ctx.new_page()
    pop.set_viewport_size({"width": 280, "height": 290})
    pop.goto(f"chrome-extension://{eid}/popup.html")
    time.sleep(0.8)
    h = pop.evaluate("document.documentElement.scrollHeight")
    pop.set_viewport_size({"width": 280, "height": h})
    pop.screenshot(path="/tmp/cho-popup-shot.png")
    ctx.close()
    pw.stop()
    base = Image.open(OUT / "shot-1.png").convert("RGB")
    p = Image.open("/tmp/cho-popup-shot.png").convert("RGB")
    p = p.resize((int(p.width * 1.4), int(p.height * 1.4)), Image.LANCZOS)
    x, y = base.width - p.width - 40, 70
    shadow = Image.new("L", (p.width + 60, p.height + 60), 0)
    ImageDraw.Draw(shadow).rounded_rectangle([30, 34, 30 + p.width, 34 + p.height], 10, fill=150)
    base.paste((0, 0, 0), (x - 30, y - 30), shadow.filter(ImageFilter.GaussianBlur(14)))
    mask = Image.new("L", p.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, p.width - 1, p.height - 1], 10, fill=255)
    base.paste(p, (x, y), mask)
    base.save(OUT / "shot-5.png")


if __name__ == "__main__":
    main()
