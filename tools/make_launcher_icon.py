#!/usr/bin/env python3
"""Draws the launcher icons into app/src/main/res.

The mark is the one in the interface (design/mockup/index.html): a circle, a horizontal line and
a meridian arc, on the dark background of the theme. The adaptive icon used from Android 8 on is
a vector in res/drawable; this script writes the PNG fallbacks in res/mipmap-<density>.

Usage: python3 tools/make_launcher_icon.py
Requires Pillow.
"""
import math
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "app", "src", "main", "res")
BG = (27, 26, 25, 255)          # #1b1a19
INK = (232, 228, 222, 255)      # #e8e4de
SS = 4                          # supersampling factor
SIZES = (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192))


def mark(draw, cx, cy, scale, ink, width):
    """Draws the mark centred on (cx, cy). Geometry of the 24x24 viewBox: circle r=9 at (12,12);
    line from x=3.6 to 20.4 at y=12; arc r=13.5 from (12,3) to (12,21) through the right side."""
    w = max(1, round(width))
    r = 9 * scale
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ink, width=w)
    x0, x1 = cx - 8.4 * scale, cx + 8.4 * scale
    draw.line([x0, cy, x1, cy], fill=ink, width=w)
    for x in (x0, x1):
        draw.ellipse([x - w / 2, cy - w / 2, x + w / 2, cy + w / 2], fill=ink)
    # The arc's circle is centred at (1.938, 12): 12 - sqrt(13.5^2 - 9^2).
    acx = cx - 10.062 * scale
    ar = 13.5 * scale
    a = math.degrees(math.atan2(9, 10.062))
    draw.arc([acx - ar, cy - ar, acx + ar, cy + ar], start=-a, end=a, fill=ink, width=w)


def square(size):
    n = size * SS
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, n - 1, n - 1], radius=round(n * 0.22), fill=BG)
    s = n * 0.72 / 24
    mark(d, n / 2, n / 2, s, INK, 1.8 * s)
    return im.resize((size, size), Image.LANCZOS)


def circle(size):
    n = size * SS
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([0, 0, n - 1, n - 1], fill=BG)
    s = n * 0.62 / 24
    mark(d, n / 2, n / 2, s, INK, 1.8 * s)
    return im.resize((size, size), Image.LANCZOS)


def main():
    for density, size in SIZES:
        folder = os.path.join(RES, "mipmap-" + density)
        os.makedirs(folder, exist_ok=True)
        square(size).save(os.path.join(folder, "ic_launcher.png"))
        circle(size).save(os.path.join(folder, "ic_launcher_round.png"))
    print("launcher icons written to", RES)


if __name__ == "__main__":
    main()
