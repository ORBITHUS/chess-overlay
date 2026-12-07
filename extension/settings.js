// Settings shared by the popup, the content script and the engine host. Every number has a default and a reset.
globalThis.CHO_DEFAULTS = {
  on: true,              // arrows shown
  engine: 'stockfish',   // stockfish | pawn
  movetime: 1000,        // ms Stockfish thinks about each position
  lines: 3,              // moves shown: the best bold, the next ones faint
  minBoard: 160,         // smallest board (px across) that gets arrows
  maxBoards: 4,          // boards on one page that get arrows, largest first
  label: true,           // the score label above the board
};
