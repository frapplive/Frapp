"""
Makes Figtree-Letters.ttf: the letters on a chapter's flag where a picture is
put together by a server (`apps/web/app/join-card`), as the house itself draws
them in a browser. That is Figtree at its heaviest, and since Figtree has no
Greek, the ten Greek capitals that aren't also Latin ones from Inter, made as
tall as Figtree's. Both are under the SIL Open Font License, kept beside this.

Run by hand, and only to change which letters it holds:

    pip install fonttools brotli
    python3 figtree-letters.py Inter-Black.otf

with the Inter-Black.otf of https://github.com/rsms/inter/releases/tag/v4.0
"""

import sys
from pathlib import Path

from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).parent
NAME = "Figtree Letters"
SAME_AS_LATIN = dict(zip("ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ", "ABEZHIKMNOPTYX"))
FROM_INTER = "ΓΔΘΛΞΠΣΦΨΩ"

figtree = instantiateVariableFont(TTFont(HERE / "FigtreeVF.woff2"), {"wght": 900})
figtree.flavor = None
options = Options(hinting=False, layout_features=["kern"], notdef_outline=True)
subsetter = Subsetter(options)
subsetter.populate(unicodes=[*range(0x20, 0x7F), *range(0xC0, 0x100)])
subsetter.subset(figtree)

inter = TTFont(sys.argv[1])
scale = figtree["OS/2"].sCapHeight / inter["OS/2"].sCapHeight
drawn = inter.getGlyphSet()
names = inter.getBestCmap()
for letter in FROM_INTER:
    source, name = names[ord(letter)], f"uni{ord(letter):04X}"
    pen = TTGlyphPen(None)
    flat = Cu2QuPen(pen, max_err=1, reverse_direction=True)
    drawn[source].draw(TransformPen(flat, (scale, 0, 0, scale, 0, 0)))
    glyph = pen.glyph()
    figtree["glyf"][name] = glyph
    glyph.recalcBounds(figtree["glyf"])
    figtree["hmtx"][name] = (round(drawn[source].width * scale), glyph.xMin)
figtree.setGlyphOrder(figtree["glyf"].glyphOrder)

for table in figtree["cmap"].tables:
    if not table.isUnicode():
        continue
    for greek, latin in SAME_AS_LATIN.items():
        table.cmap[ord(greek)] = table.cmap[ord(latin)]
    for letter in FROM_INTER:
        table.cmap[ord(letter)] = f"uni{ord(letter):04X}"

license_ = figtree["name"].getDebugName(13)
figtree["name"].names = []
for id_, text in {
    0: "Copyright 2022 The Figtree Project Authors. "
    "Greek copyright 2016 The Inter Project Authors.",
    1: NAME,
    2: "Regular",
    4: NAME,
    6: NAME.replace(" ", ""),
    13: license_ or "Licensed under the SIL Open Font License, Version 1.1.",
}.items():
    figtree["name"].setName(text, id_, 3, 1, 0x409)
figtree.save(HERE / "Figtree-Letters.ttf")
