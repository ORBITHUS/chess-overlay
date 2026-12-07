"""The extension's icons: a dark tile, a corner of a board and a green arrow (the promo images come from tools/promo.py).

    python3 tools/art.py      -> extension/icons/{16,32,48,128}.png
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
DARK, LIGHT_SQ, DARK_SQ, GREEN, BLUE = (14, 17, 22), (238, 238, 210), (118, 150, 86), (76, 195, 138), (90, 169, 255)


def arrow(d, x0, y0, x1, y1, w, color, outline=None):
    dx, dy = x1 - x0, y1 - y0
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    nx, ny = -uy, ux
    head, hw = w * 2.5, w * 1.8
    bx, by = x1 - ux * head, y1 - uy * head
    pts = [(x0 + nx * w / 2, y0 + ny * w / 2), (bx + nx * w / 2, by + ny * w / 2), (bx + nx * hw, by + ny * hw), (x1, y1),
           (bx - nx * hw, by - ny * hw), (bx - nx * w / 2, by - ny * w / 2), (x0 - nx * w / 2, y0 - ny * w / 2)]
    d.polygon(pts, fill=color, outline=outline)


def board_icon(S=1024, pad=0):
    """Rounded dark tile, a 4 x 4 board, a green arrow across it. pad: transparent margin (share of S)."""
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(S * pad)
    inner = S - 2 * p
    d.rounded_rectangle([p, p, p + inner - 1, p + inner - 1], radius=int(inner * 0.18), fill=DARK + (255,))
    m = int(inner * 0.095)
    q = (inner - 2 * m) / 4
    for r in range(4):
        for c in range(4):
            x, y = p + m + c * q, p + m + r * q
            d.rectangle([x, y, x + q - 1, y + q - 1], fill=(LIGHT_SQ if (r + c) % 2 == 0 else DARK_SQ) + (255,))
    o = p + m
    arrow(d, o + 0.5 * q, o + 3.5 * q, o + 3.3 * q, o + 0.7 * q, q * 0.42, GREEN + (255,), DARK + (255,))
    return im


def icons():
    out = ROOT / "extension" / "icons"
    big = board_icon(1024, pad=16 / 128)           # the store icon: 96 x 96 artwork in 128 x 128
    big.resize((128, 128), Image.LANCZOS).save(out / "128.png")
    small = board_icon(1024, pad=0)                # toolbar sizes fill their square
    for n in (16, 32, 48):
        small.resize((n, n), Image.LANCZOS).save(out / f"{n}.png")


if __name__ == "__main__":
    icons()
