"""Generate the Spanish WOFF2 assets from the Flutter fonts (fonttools[woff])."""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


app = Path(__file__).resolve().parents[1]
source = app.parents[1] / "assets/fonts"
target = app / "src/assets/fonts"
characters = (
    "U+0020-007E,U+00A0-00A1,U+00AA-00AB,U+00B0,U+00B7,U+00BA-00BB,U+00BF,"
    "U+00C1,U+00C9,U+00CD,U+00D1,U+00D3,U+00DA,U+00DC,U+00E1,U+00E9,U+00ED,"
    "U+00F1,U+00F3,U+00FA,U+00FC,U+0301,U+0303,U+0308,U+2010-2014,U+2018-201D,"
    "U+2022,U+2026,U+2212"
)

for filename, family, style in (
    ("Lora-Medium", "Expresiones Serif", "Medium"),
    ("Lora-Italic", "Expresiones Serif", "Italic"),
    ("Montserrat-Regular", "Expresiones Sans", "Regular"),
    ("Montserrat-SemiBold", "Expresiones Sans", "SemiBold"),
):
    font = TTFont(source / f"{filename}.ttf", recalcTimestamp=False)
    postscript = f"{family.replace(' ', '')}-{style}"
    names = {
        1: family,
        2: style,
        3: postscript,
        4: f"{family} {style}",
        6: postscript,
        16: family,
        17: style,
    }
    for entry in font["name"].names:
        if entry.nameID in names:
            entry.string = names[entry.nameID]

    options = subset.Options()
    options.name_IDs = ["*"]
    options.layout_features = ["kern", "liga", "locl", "mark", "mkmk"]
    options.hinting = False
    converter = subset.Subsetter(options=options)
    converter.populate(unicodes=subset.parse_unicodes(characters))
    converter.subset(font)
    font.flavor = "woff2"
    font.save(target / f"{filename.lower()}.woff2")
