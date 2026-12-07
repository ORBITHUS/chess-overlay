# Chrome Web Store listing

Everything the developer dashboard asks for, ready to paste. Images are in `store/images/`.

## Package

Upload `chess-overlay-1.0.1.zip`: the `extension` folder zipped with `manifest.json` at the zip's root.

## Store listing tab

**Name** (from the manifest): Chess Overlay

**Summary** (from the manifest, 132 characters at most): Best move arrows on lichess.org and chess.com boards, from Stockfish 19 or Pawn running in your browser.

**Description:**

```
See the engine's best move right on the board.

Chess Overlay draws arrows on the chess board you are looking at on lichess.org or chess.com: the best move bold, the next best moves faint. A small label above the board gives the move and the score. It works on analysis boards, puzzles, games and games against bots, with either side at the bottom.

How it works
• It reads the position from the page itself, so every piece is exact.
• It works out whose turn it is from the move just played, the highlighted last move, or a check.
• The engine runs inside your browser. Nothing is sent anywhere.

Two engines
• Stockfish 19 (WebAssembly), far stronger than any human player.
• Pawn, a tiny neural network that picks its move without searching, about 2000 strength. Interesting to compare with Stockfish.

Settings
• On or off, also with Alt+Shift+C
• Engine
• Think time
• Number of moves shown
• Weak moves hidden, shown in red, or shown as normal, and how much worse a move must be to count as weak
• Smallest board and boards per page
• Score label on or off

Arrow colours
• Green: the side at the bottom of the board is to move.
• Blue: the side at the top is to move.
• Dashed outline: the side to move had to be guessed (a position opened with no last move shown).
• Red (if you choose it): a move that is much worse than the best one.
When only one move holds the position, only its arrow is drawn and the label says "only move".

Private by design: no data collected, no accounts, no network requests.

Please respect fair play: lichess and chess.com do not allow engine help in games against other people. Use it for analysis, puzzles, studying and games against bots.

Open source (GPL-3.0). Stockfish is GPL-3.0; Pawn by Deven Joshi is MIT; chess.js is BSD-2-Clause.
```

**Category:** Games

**Language:** English

**Graphic assets:**
- Store icon: comes from the package (`extension/icons/128.png`).
- Screenshots (1280 x 800), in this order: `shot-1.png` (chess.com bot game, your move), `shot-2.png` (the bot's turn: its best reply in blue), `shot-3.png` (a lichess puzzle: the only move, the losing ones in red), `shot-4.png` (lichess analysis), `shot-5.png` (settings).
- Small promo tile (440 x 280): `promo-440x280.png`
- Marquee promo tile (1400 x 560): `marquee-1400x560.png`

**Official URL:** none. **Homepage URL:** `https://github.com/ORBITHUS/chess-overlay`. **Support URL:** `https://github.com/ORBITHUS/chess-overlay/issues`.

## Privacy tab

**Single purpose:**

```
Shows a chess engine's best moves as arrows on the chess board the user is viewing on lichess.org or chess.com.
```

**Permission justifications:**

- `storage`:
```
Saves the user's settings: on or off, which engine, think time, how many moves to show, how weak moves are shown, board size limits and whether the score label is shown.
```
- `offscreen`:
```
The chess engines (Stockfish compiled to WebAssembly, and Pawn) run in web workers. A Manifest V3 service worker cannot start web workers, so the extension runs them in an offscreen document (reason: WORKERS). Nothing is shown to the user from it.
```
- Host permissions (the content script on `https://lichess.org/*`, `https://www.chess.com/*` and `https://chess.com/*`):
```
The content script reads where the pieces stand on the chess board on these two sites, so it can work out the position, and draws the engine's arrows over that board. It runs on no other site and reads nothing else on the page.
```

**Are you using remote code?** No, I am not using remote code. (Everything, including the WebAssembly engine, is in the package.)

**Data usage:** tick **Website content** only (the extension reads the chess board from lichess and chess.com pages; Google's user data FAQ counts data handled only on the device, so it is disclosed; it never leaves the browser). Tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** `https://github.com/ORBITHUS/chess-overlay/blob/main/PRIVACY.md`

## Distribution tab

Free. Visibility: Public (or Unlisted to try it first with a link). Regions: all.

## Test instructions tab

```
No account needed. Open https://lichess.org/analysis and make a move on the board (click a piece, then its destination). Arrows appear over the board within about two seconds, with a label above its top right corner. The toolbar button opens the settings; Alt+Shift+C hides or shows the arrows. chess.com works the same at https://www.chess.com/analysis.
```
