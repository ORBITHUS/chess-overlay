"""Reference outputs from Pawn's own MLX code, for checking extension/engines/pawn/pawn.js (tools/test_pawn.js).

    <pawn venv>/bin/python tools/pawn_ref.py <pawn repo> <puzzles.csv> <n> > ref.json
"""
import csv
import json
import sys

import chess
import numpy as np

sys.path.insert(0, sys.argv[1])
from pawn.engine import Engine, legal_moves  # noqa: E402
from pawn.model import load  # noqa: E402

eng = Engine(load(sys.argv[1] + "/weights/pawn-1m"))
rows = list(csv.DictReader(open(sys.argv[2])))[: int(sys.argv[3])]
out = []
for r in rows:
    b = chess.Board(r["FEN"])
    b.push_uci(r["Moves"].split()[0])
    pol, val, flips = eng.logits([b])
    legal = legal_moves(b, flips[0])
    sc = [(float(pol[0][i]), m.uci()) for i, m in legal]
    sc.sort(reverse=True)
    out.append({"fen": b.fen(), "top": [m for _, m in sc[:3]], "logits": [s for s, _ in sc[:3]], "value": float(val[0])})
json.dump(out, sys.stdout)
