![Chess Overlay](store/images/marquee-1400x560.png)

# Chess Overlay

A Chrome extension that draws the engine's best move on the chess board you are looking at on lichess.org or chess.com. The engine runs inside your browser: Stockfish 19 (WebAssembly) or [Pawn](https://github.com/d3xvn/pawn), a tiny neural network that plays without search. Nothing is sent anywhere.

| | |
|---|---|
| ![The best move, on the board](store/images/shot-1.png) | ![Know their best reply](store/images/shot-2.png) |
| ![Find the only move](store/images/shot-3.png) | ![lichess.org and chess.com](store/images/shot-4.png) |
| ![Runs in your browser](store/images/shot-5.png) | ![Chess Overlay](store/images/promo-440x280.png) |

## Install

From the Chrome Web Store (link once published), or from the [latest release](https://github.com/ORBITHUS/chess-overlay/releases/latest): download the zip, unzip it into a folder, open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick that folder. Or from source:

1. Download this repository (Code, Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click Load unpacked and pick the `extension` folder.

It works in Chrome, Edge and Brave. Firefox has no offscreen documents, which the engines need.

## Use

- The best move is a bold arrow and the next best moves are faint ones. The arrows are green when the side at the bottom of the board is to move and blue when the side at the top is. The best arrow has a dashed outline when the side to move had to be guessed.
- The label above the board gives side, move and score, for example `White: Nf3 +0.31`. Scores are from white's point of view, as both sites show them; `#3` means mate in 3. Hover the label for every line.
- A faint move that gives up more than 15 points of win chance against the best move is weak: hidden by default, or drawn in red, or shown as normal. When every other move is weak, only the best arrow shows and the label adds `only move`.
- **Alt+Shift+C** hides or shows the arrows. The toolbar button opens the settings: on or off, engine, think time, moves shown, smallest board, boards per page, weak moves and their threshold, score label.

Please respect fair play: lichess and chess.com do not allow engine help in games against other people.

## How it works

- `extension/content.js` reads each board from the page:
  - lichess: chessground's `piece` elements, `last-move` and `check` squares, and the board's orientation;
  - chess.com: `.piece.wp.square-52` style classes, `.highlight` squares and `flipped`.
- It ignores a read taken while a piece is moving, dragged or fading after a capture, and acts only when two reads 70 ms apart agree.
- **Side to move**, in order:
  1. The one legal move that turns the last position into this one.
  2. The starting position: white.
  3. The last move's highlighted squares.
  4. A king in check.
  5. Otherwise the side at the bottom.
- `extension/background.js` passes positions to `extension/offscreen.js`, an offscreen document that runs the engines in web workers. A newer position stops a search still running.
- **Stockfish:** `extension/engines/stockfish/` is Stockfish 19's lite single-threaded WebAssembly build ([stockfish.js](https://github.com/nmrugg/stockfish.js) 19.0.1).
- **Pawn:** `extension/engines/pawn/pawn.js` is Pawn's network in plain JavaScript. It reads Pawn's own `pawn-1m.safetensors` and rounds to bfloat16 where MLX does. It picks the same best move as Pawn's MLX code on 300 of 300 test positions, at about 70 ms a position.

## Development

```
node tools/test_pawn.js ref.json      # the JavaScript Pawn against Pawn's MLX code (make ref.json with tools/pawn_ref.py)
xvfb-run -a python3 tools/e2e.py      # loads the extension in Chromium, plays moves on lichess.org, checks every position
xvfb-run -a python3 tools/e2e.py --site chesscom --black
python3 tools/art.py                  # icons
python3 tools/promo.py                # promo tile and marquee (store/art/promo.html, a 3D board drawn in Chromium)
xvfb-run -a python3 tools/store_shots.py   # store screenshots
```

`tools/e2e.py` and `tools/store_shots.py` need `pip install playwright chess` and `playwright install chromium`.

## License

GPL-3.0 (`LICENSE`), because it includes Stockfish. Pawn is MIT and chess.js is BSD-2-Clause; see `THIRD_PARTY.md`. Privacy: `PRIVACY.md`.
