"""Store screenshots (1280 x 800): the extension on the real sites, each framed with a headline in a browser window.

    xvfb-run -a python3 tools/store_shots.py      -> store/images/shot-{1..5}.png (raw captures in dist/raw/)

1. chess.com, a game against the beginner bot Martin: your move, green.
2. The same game on Martin's turn: his best reply, blue.
3. lichess.org, a 1933-rated lichess puzzle (black to move): the queen sacrifice Qxd1+ mates in 2; the other moves in red.
4. lichess.org, a Najdorf with white to move.
5. The settings, open over a board.

Pages are captured at 1280 x 650 (the window's shape, so the sites size their boards to fit) at twice the pixels.
"""
import base64
import tempfile
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extension"
RAW = ROOT / "dist" / "raw"
OUT = ROOT / "store" / "images"
VIEW = {"width": 1280, "height": 650}

SHOTS = [
    ("The best move, on the board", "Arrows on any lichess.org or chess.com board, as you play or study.", "chess.com/play/computer", "cc-mine"),
    ("Know their best reply", "On your opponent's turn, their strongest move is drawn in blue.", "chess.com/play/computer", "cc-opp"),
    ("Find the only move", "When one move holds, it says so. Moves that lose can be hidden or shown in red.", "lichess.org/analysis", "li-only"),
    ("lichess.org and chess.com", "Analysis boards, puzzles and bot games, with either side at the bottom.", "lichess.org/analysis", "li-white"),
    ("Runs in your browser", "Stockfish 19 or Pawn, a tiny neural network. Nothing is sent anywhere.", "lichess.org/analysis", "li-settings"),
]


def overlay(page):
    return page.evaluate("[...document.documentElement.children].filter(e => e.dataset && e.dataset.state)"
                         ".map(e => ({...e.dataset}))")


def wait_done(page, fen_turn=None, timeout=25):
    t = time.time()
    while time.time() - t < timeout:
        d = overlay(page)
        if d and d[0].get("state") == "done" and d[0].get("best") and (fen_turn is None or d[0]["fen"].split()[1] == fen_turn):
            return d[0]
        time.sleep(0.1)
    return None


def click_square(page, sel, sq, black=False):
    x, y, w, h = page.evaluate("(s) => { const b = document.querySelector(s).getBoundingClientRect();"
                               " return [b.x, b.y, b.width, b.height]; }", sel)
    f, r = "abcdefgh".index(sq[0]), int(sq[1]) - 1
    c, row = (7 - f, r) if black else (f, 7 - r)
    page.mouse.click(x + (c + 0.5) * w / 8, y + (row + 0.5) * h / 8)


HIDE_ADS = """(() => {
  // the guest ad column: hide the narrow box at the right edge that holds it
  for (const x of [1180, 1200]) for (const y of [200, 400]) {
    let e = document.elementFromPoint(x, y);
    while (e && e.parentElement && e.parentElement.getBoundingClientRect().width < 260) e = e.parentElement;
    if (e && e.getBoundingClientRect().left > 1050) e.style.visibility = 'hidden';
  }
})()"""


def chesscom_game(ctx, sw):
    sw.evaluate("chrome.storage.sync.set({movetime: 250, lines: 3, weak: 'hide'})")
    p = ctx.new_page()
    p.set_viewport_size(VIEW)
    p.goto("https://www.chess.com/play/computer", wait_until="domcontentloaded")
    time.sleep(5)
    p.get_by_role("button", name="Start").click()
    time.sleep(1.5)
    p.get_by_text("Beginner", exact=True).first.click(force=True)
    time.sleep(1)
    p.locator('[data-bot-selection-name="Martin"]').first.click(force=True)
    time.sleep(1.5)
    try:
        p.get_by_role("button", name="Got it!").click(timeout=4000)
        time.sleep(1)
    except Exception:
        pass
    p.get_by_role("button", name="Play", exact=True).last.click()
    time.sleep(4)
    sel = "wc-chess-board"
    black = p.evaluate("!!document.querySelector('wc-chess-board.flipped')")
    me, opp = ("b", "w") if black else ("w", "b")
    got, played = {}, 0
    while played < 30 and len(got) < 2:
        p.mouse.move(5, 640)
        d = wait_done(p, me, timeout=20)
        if not d:
            break
        if played >= 3 and "cc-mine" not in got:
            p.evaluate(HIDE_ADS)
            time.sleep(0.6)
            p.screenshot(path=str(RAW / "cc-mine.png"))
            got["cc-mine"] = d["fen"]
            continue
        mv = d["best"]
        click_square(p, sel, mv[:2], black)
        time.sleep(0.15)
        click_square(p, sel, mv[2:4], black)
        played += 1
        if played >= 2 and "cc-opp" not in got:
            # Martin's turn: catch his best reply in blue before he plays it
            o = wait_done(p, opp, timeout=4)
            if o:
                p.evaluate(HIDE_ADS)
                p.screenshot(path=str(RAW / "cc-opp.png"))
                got["cc-opp"] = o["fen"]
    p.close()
    return got


def lichess(ctx, sw, url, name, settings, then=None, black=False):
    """then: a move to play on the board first (uci), so the position comes from a move, as in a game."""
    sw.evaluate(f"chrome.storage.sync.set({settings})")
    p = ctx.new_page()
    p.set_viewport_size(VIEW)
    p.goto(url, wait_until="domcontentloaded")
    p.wait_for_selector("cg-board", timeout=30000)
    time.sleep(2.5)
    if then:
        wait_done(p)
        click_square(p, "cg-board", then[:2], black)
        time.sleep(0.2)
        click_square(p, "cg-board", then[2:4], black)
        time.sleep(1.0)
    p.mouse.move(5, 640)
    d = wait_done(p, "b" if then and black else None)
    time.sleep(0.6)
    p.screenshot(path=str(RAW / f"{name}.png"))
    p.close()
    return d


def popup_shot(ctx, sw, eid):
    p = ctx.new_page()
    p.set_viewport_size({"width": 280, "height": 400})
    p.goto(f"chrome-extension://{eid}/popup.html")
    time.sleep(0.8)
    h = p.evaluate("document.documentElement.scrollHeight")
    p.set_viewport_size({"width": 280, "height": h})
    p.screenshot(path=str(RAW / "popup.png"))
    p.close()


def frame(browser):
    uri = lambda f: "data:image/png;base64," + base64.b64encode(Path(f).read_bytes()).decode()
    icon = uri(EXT / "icons" / "32.png")
    for i, (title, sub, host, raw) in enumerate(SHOTS, 1):
        page = browser.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
        shot = {"title": title, "sub": sub, "host": host, "img": uri(RAW / f"{raw}.png"), "icon": icon}
        if raw == "li-settings":
            shot["popup"] = uri(RAW / "popup.png")
        page.add_init_script("window.SHOT = " + __import__("json").dumps(shot) + ";")
        page.goto((ROOT / "store" / "art" / "shot.html").as_uri())
        page.wait_for_function("window.READY === true")
        page.wait_for_timeout(300)
        tmp = RAW / f"framed-{i}.png"
        page.locator("#c").screenshot(path=str(tmp))
        Image.open(tmp).convert("RGB").resize((1280, 800), Image.LANCZOS).save(OUT / f"shot-{i}.png")
        page.close()
        print(f"shot-{i}.png", title)


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    pw = sync_playwright().start()
    ctx = pw.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=False, viewport=VIEW, device_scale_factor=2,
                                                args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
    eid = sw.url.split("/")[2]
    print("chess.com", chesscom_game(ctx, sw))
    # a lichess puzzle (rated 1933): white plays Kb1, then black's only good move is the queen sacrifice Qxd1+ (mate in 2);
    # weak moves in red for the picture
    print("only", lichess(ctx, sw, "https://lichess.org/analysis/standard/3r2r1/1kpq1p1B/pp2b3/4P3/8/2B5/nPP2QPP/2KRR3_w_-_-_0_22?color=black",
                          "li-only", "{movetime: 2000, lines: 3, weak: 'red'}", then="c1b1", black=True))
    print("white", lichess(ctx, sw, "https://lichess.org/analysis/pgn/e4_c5_Nf3_d6_d4_cxd4_Nxd4_Nf6_Nc3_a6_Be3_e5",
                           "li-white", "{movetime: 1000, lines: 3, weak: 'hide'}"))
    print("settings", lichess(ctx, sw, "https://lichess.org/analysis/pgn/e4_e5_Nf3_Nc6_Bc4_Bc5_c3_Nf6_d4_exd4_cxd4_Bb4",
                              "li-settings", "{movetime: 1000, lines: 3, weak: 'hide'}"))
    sw.evaluate("chrome.storage.sync.clear()")
    popup_shot(ctx, sw, eid)
    ctx.close()
    b = pw.chromium.launch()
    frame(b)
    b.close()
    pw.stop()


if __name__ == "__main__":
    main()
