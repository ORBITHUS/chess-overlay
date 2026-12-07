"""Load the extension into Chromium, play moves on lichess.org and chess.com, and check what it draws after each one:
the position (from the site, through DevTools) against the overlay's own record, the side to move, a legal best move.

    xvfb-run -a python3 tools/e2e.py [--site lichess|chesscom] [--engine stockfish|pawn] [--black] [--moves e2e4,...]
                                     [--shot out.png]
"""
from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
import time
from pathlib import Path

import chess

EXT = Path(__file__).resolve().parents[1] / "extension"
MOVES = "e2e4,e7e5,g1f3,b8c6,f1c4,f8c5,c2c3,g8f6,d2d4,e5d4,e1g1"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="lichess")
    ap.add_argument("--engine", default="stockfish")
    ap.add_argument("--black", action="store_true")
    ap.add_argument("--moves", default=MOVES)
    ap.add_argument("--start", default="", help="moves already played when the page opens (lichess only)")
    ap.add_argument("--shot", default=None)
    ap.add_argument("--timeout", type=float, default=15)
    a = ap.parse_args()
    from playwright.sync_api import sync_playwright
    prof = tempfile.mkdtemp(prefix="cho-")
    pw = sync_playwright().start()
    ctx = pw.chromium.launch_persistent_context(prof, headless=False, viewport={"width": 1500, "height": 950},
                                                args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
    try:
        # settings through the extension's own storage, from its service worker
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
        sw.evaluate(f"chrome.storage.sync.set({{engine: '{a.engine}'}})")
        page = ctx.new_page()
        truth = chess.Board()
        for m in [m for m in a.start.split(",") if m]:
            truth.push_uci(m)
        if a.site == "lichess":
            url = "https://lichess.org/analysis"
            if truth.move_stack:
                url += "/pgn/" + chess.Board().variation_san(truth.move_stack).replace(" ", "_")
            url += "?color=black" if a.black else ""
            sel = "cg-board"
        else:
            url = "https://www.chess.com/analysis" + ("?flip=true" if a.black else "")
            sel = "wc-chess-board"
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_selector(sel, timeout=30000)
        time.sleep(2)
        page.keyboard.press("Escape")

        def rect():
            for _ in range(20):
                try:
                    r = page.evaluate("(s) => { const e = document.querySelector(s); if (!e) return null;"
                                      " const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }", sel)
                    if r:
                        return r
                except Exception:
                    pass
                time.sleep(0.5)
            raise RuntimeError("no board")

        def click(sq):
            x, y, w, h = rect()
            f, r = "abcdefgh".index(sq[0]), int(sq[1]) - 1
            c, row = (7 - f, r) if a.black else (f, 7 - r)
            page.mouse.click(x + (c + 0.5) * w / 8, y + (row + 0.5) * h / 8)

        def drawn():
            return page.evaluate("""() => [...document.documentElement.children].filter(e => e.dataset && 'fen' in e.dataset)
                                     .map(e => ({...e.dataset}))""")

        def wait(board, t0):
            want = board.fen().split()[:2]
            last = None
            while time.time() - t0 < a.timeout:
                for d in drawn():
                    last = d
                    if d.get("state") == "done" and d["fen"].split()[:2] == want and d.get("best"):
                        return d, time.time() - t0
                time.sleep(0.1)
            return last, None

        results = []
        d, dt = wait(truth, time.time())
        print("start ->", f"{d['best']} ({d['how']}) {dt:.1f}s" if dt else f"not seen {d}")
        results.append(dt is not None and chess.Move.from_uci(d["best"][:4]) in [chess.Move(m.from_square, m.to_square) for m in truth.legal_moves])
        for mv in [m for m in a.moves.split(",") if m]:
            click(mv[:2])
            time.sleep(0.15)
            click(mv[2:4])
            truth.push_uci(mv)
            d, dt = wait(truth, time.time())
            ok = dt is not None and any(m.uci()[:4] == d["best"][:4] for m in truth.legal_moves)
            print(f"{mv:6s} ->", f"{d['best']:6s} {d['how']:6s} {dt:.1f}s" if dt else f"NOT SEEN {d}")
            results.append(ok)
        if a.shot:
            page.screenshot(path=a.shot)
            print("screenshot", a.shot)
        print(f"right {sum(results)}/{len(results)}")
    finally:
        ctx.close()
        pw.stop()
        shutil.rmtree(prof, ignore_errors=True)


if __name__ == "__main__":
    main()
