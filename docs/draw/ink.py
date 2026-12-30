"""Shared drawing: outlined text, smooth lines, the voice, the two themes."""
import io, math, sys
from functools import lru_cache
from pathlib import Path
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

FONTS = Path(sys.argv[1])
FACES = {
    "water": ("Alegreya-Italic.ttf", 500),   # names of water, as on a map
    "waterbold": ("Alegreya-Italic.ttf", 700),
    "serif": ("Alegreya.ttf", 500),
    "sans": ("AlegreyaSans-Regular.ttf", None),
    "medium": ("AlegreyaSans-Medium.ttf", None),
    "bold": ("AlegreyaSans-Bold.ttf", None),
    "symbol": ("MaterialSymbolsRounded.ttf", 400),
    "italic": ("AlegreyaSans-Italic.ttf", None),
}
THEMES = {
    "dark": dict(ground="#10211f", ink="#f3f1e8", soft="#a9bab1", faint="#38504b", river="#f7f5ee", bank="#10211f",
                 old=["#193532", "#214743", "#2f5f58", "#5d7a52", "#a98a3d", "#b3593b", "#c98f86", "#6f6480"],
                 main="#7fc4b5", backup="#d9b04c", stop="#e07f5e", key="#1d3532", keyedge="#5b7a72", page="#0d1117"),
    "light": dict(ground="#dce8e2", ink="#12302d", soft="#48625c", faint="#b4c8bf", river="#0f4b4b", bank="#dce8e2",
                  old=["#cbdcd4", "#b9d2c9", "#9fc3b9", "#a9bd8b", "#dfbb68", "#d58a6a", "#e6b6aa", "#b5a8bf"],
                  main="#1d7a70", backup="#8f6508", stop="#b8482a", key="#f7faf7", keyedge="#8aa59c", page="#ffffff"),
}

@lru_cache(None)
def face(name):
    file, weight = FACES[name]
    f = TTFont(FONTS / file)
    if weight: f = instantiateVariableFont(f, {"wght": weight, **({"FILL": 1, "GRAD": 0, "opsz": 24} if name == "symbol" else {})})
    buf = io.BytesIO(); f.save(buf)
    return f, f.getGlyphSet(), hb.Font(hb.Face(buf.getvalue())), f["head"].unitsPerEm

def shape(s, name, features=None):
    b = hb.Buffer(); b.add_str(s); b.guess_segment_properties()
    hb.shape(face(name)[2], b, features or {})
    return b.glyph_infos, b.glyph_positions

def width(s, size, name="sans", track=0, features=None):
    return sum(p.x_advance for p in shape(s, name, features)[1]) * size / face(name)[3] + track * len(s)

def text(x, y, s, size=17, name="sans", fill=None, anchor="start", track=0, features=None, cls=None):
    """A line of text as one path."""
    f, glyphs, _, upm = face(name)
    k = size / upm
    if anchor != "start": x -= width(s, size, name, track, features) / (2 if anchor == "middle" else 1)
    pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    order = f.getGlyphOrder()
    for i, p in zip(*shape(s, name, features)):
        glyphs[order[i.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, x + p.x_offset * k, y - p.y_offset * k)))
        x += p.x_advance * k + track
    return f'<path{f" class={chr(34)}{cls}{chr(34)}" if cls else ""} fill="{fill}" d="{pen.getCommands()}"/>'

n = lambda v: f"{v:.1f}".rstrip("0").rstrip(".") or "0"

def curve(pts, closed=False, move=True):
    """A smooth line through the points."""
    P = list(pts); out = [f"M{n(P[0][0])} {n(P[0][1])}"] if move else [f"L{n(P[0][0])} {n(P[0][1])}"]
    for i in range(len(P) - 1):
        a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        out.append(f"C{n(b[0]+(c[0]-a[0])/6)} {n(b[1]+(c[1]-a[1])/6)} {n(c[0]-(d[0]-b[0])/6)} {n(c[1]-(d[1]-b[1])/6)} {n(c[0])} {n(c[1])}")
    return "".join(out) + ("Z" if closed else "")

def band(line, half):
    """The outline of a river along `line`, `half(i)` wide to each side."""
    L, R = [], []
    for i, (x, y) in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]; d = math.hypot(dx, dy) or 1
        w = half(i)
        L.append((x - dy / d * w, y + dx / d * w)); R.append((x + dy / d * w, y - dx / d * w))
    return curve(L) + curve(R[::-1], move=False) + "Z"

def voice(t, words):
    """Loudness 0..1 at t: a made-up voice. `words`: (start, end, loudness)."""
    v = 0
    for a, b, k in words:
        if a < t < b: v = max(v, k * math.sin(math.pi * (t - a) / (b - a)) ** 1.3)
    return v

def svg(w, h, title, body, css=""):
    style = f"<style>{css}</style>" if css else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img"><title>{title}</title>{style}{body}</svg>'
