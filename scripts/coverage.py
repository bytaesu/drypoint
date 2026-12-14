"""Measures how much of each region of a terminal cell every printable ASCII character inks,
averaged over the monospace fonts found on this machine, and writes convert/coverage.ts.

    python3 scripts/coverage.py        (needs Pillow)
"""

import json
import os

from PIL import Image, ImageDraw, ImageFont

FONTS = [
    "/System/Library/Fonts/Menlo.ttc",
    "/System/Library/Fonts/SFNSMono.ttf",
    "/System/Library/Fonts/Monaco.ttf",
    os.path.expanduser("~/Library/Fonts/JetBrainsMono[wght].ttf"),
]
# The grid of convert/shape.ts, and how many pixels of the rendered glyph feed each region.
COLUMNS, ROWS, SCALE = 3, 6, 8
OUTPUT = os.path.join(os.path.dirname(__file__), "..", "convert", "coverage.ts")


def coverage(character, font):
    ascent, descent = font.getmetrics()
    cell = Image.new("L", (round(font.getlength("M")), ascent + descent), 0)
    ImageDraw.Draw(cell).text((0, 0), character, font=font, fill=255)
    small = cell.resize((COLUMNS * SCALE, ROWS * SCALE), Image.BOX)
    regions = small.resize((COLUMNS, ROWS), Image.BOX)
    return [value / 255 for value in regions.tobytes()]


fonts = [ImageFont.truetype(path, 48) for path in FONTS if os.path.exists(path)]
lines = []
for character in map(chr, range(32, 127)):
    measured = [coverage(character, font) for font in fonts]
    mean = [round(sum(values) / len(fonts), 3) for values in zip(*measured)]
    lines.append(f"  {json.dumps(character)}: {json.dumps(mean)},")

with open(OUTPUT, "w") as file:
    file.write("// Written by scripts/coverage.py: how much of each of a cell's regions a character inks,\n")
    file.write("// left to right and top to bottom, averaged over common terminal fonts.\n")
    file.write("export const COVERAGE: Record<string, number[]> = {\n")
    file.write("\n".join(lines))
    file.write("\n}\n")
