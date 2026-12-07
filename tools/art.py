"""Icons and store promo images (no text, as the store asks): a corner of a board with a green arrow.

    python3 tools/art.py      -> extension/icons/{16,32,48,128}.png, store/images/{promo-440x280,marquee-1400x560}.png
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


def scene(W, H, sq, ox, oy, arrows):
    """A board running off the edges, two-tone, with arrows: green best, faint green and blue others."""
    im = Image.new("RGB", (W, H), (22, 21, 18))
    d = ImageDraw.Draw(im, "RGBA")
    cols, rows = W // sq + 3, H // sq + 3
    for r in range(-1, rows):
        for c in range(-1, cols):
            x, y = ox + c * sq, oy + r * sq
            d.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(240, 217, 181) if (r + c) % 2 == 0 else (181, 136, 99))
    for (c0, r0, c1, r1, w, col, a) in arrows:
        cx = lambda c: ox + (c + 0.5) * sq
        cy = lambda r: oy + (r + 0.5) * sq
        arrow(d, cx(c0), cy(r0), cx(c1), cy(r1), sq * w, col + (a,), DARK + (90,))
    return im


def promo():
    imgs = ROOT / "store" / "images"
    imgs.mkdir(parents=True, exist_ok=True)
    scene(440, 280, 70, -20, -45, [(1, 3, 3, 1, 0.22, GREEN, 235), (4, 3, 4, 1, 0.13, GREEN, 140),
                                   (5, 0, 3, 2, 0.13, BLUE, 150)]).save(imgs / "promo-440x280.png")
    scene(1400, 560, 112, -40, -60, [(3, 4, 5, 2, 0.22, GREEN, 235), (6, 4, 6, 2, 0.13, GREEN, 140), (8, 1, 6, 3, 0.13, BLUE, 150),
                                     (10, 3, 11, 1, 0.13, GREEN, 120)]).save(imgs / "marquee-1400x560.png")


if __name__ == "__main__":
    icons()
    promo()
