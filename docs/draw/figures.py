"""Draws the README's figures, each for GitHub's dark and light theme:  python docs/draw/figures.py FONT_DIR docs [FIGURE...]

Needs numpy, fonttools and uharfbuzz. FONT_DIR holds the files named in FACES (ink.py): Alegreya, Alegreya Sans and
Material Symbols Rounded, all from Google Fonts. The text becomes outlines, so readers need no fonts.
The pill is drawn by the shell's own code: that needs Node.js and hypr-dotfiles, in ~/.config or where DOTFILES says.
The numbers in the figures are written here by hand: change them together with the README."""
import json, os, random, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from ink import *
import meander

W = 880
OUT = Path(sys.argv[2])
PILL = Path(os.environ.get("DOTFILES", Path.home() / ".config")) / ".github/readme/pill.mjs"
line = lambda x1, y1, x2, y2, c, w=1.5, extra="": f'<path d="M{n(x1)} {n(y1)}L{n(x2)} {n(y2)}" stroke="{c}" stroke-width="{w}" fill="none" stroke-linecap="round" {extra}/>'
stroke = lambda pts, c, w, extra="": f'<path d="{curve(pts)}" fill="none" stroke="{c}" stroke-width="{w}" {extra}/>'

def ease(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10)

def speech(x0, x1, y, half=10, thread=1.6, seed=0, step=5):
    """The voice as a river from x0 to x1: a thread that it widens."""
    N = int((x1 - x0) / step); r = random.Random(seed); words = []
    t = .02
    while t < .97:
        d = r.uniform(18, 44) / (x1 - x0); words.append((t, min(.985, t + d), r.uniform(.35, 1))); t += d * r.uniform(.72, 1.45)
    pts = [(x0 + (x1 - x0) * i / N, y) for i in range(N + 1)]
    return band(pts, lambda i: thread / 2 + half * voice(i / N, words))

def key(T, x, y, w, label, sub=None, h=42):
    return (f'<rect x="{n(x)}" y="{y}" width="{n(w)}" height="{h}" rx="8" fill="{T["keyedge"]}"/>'
            f'<rect x="{n(x+1.5)}" y="{y+1.5}" width="{n(w-3)}" height="{h-6.5}" rx="6.8" fill="{T["key"]}"/>'
            + text(x + w / 2, y + 25, label, 17, "medium", T["ink"], "middle"))

def caret(x, y, h, c, cls=""):
    return f'<rect{f" class={chr(34)}{cls}{chr(34)}" if cls else ""} x="{n(x)}" y="{n(y)}" width="2.4" height="{h}" rx="1.2" fill="{c}"/>'

# ---------------------------------------------------------------- hero
def hero(T):
    H, y0, x1 = 460, 304, 466
    lines, _, now = meander.run(760, 900, 17, W=6.5, ds=4, keep=100, valley=92)
    def lay(p):  # the bends die down towards the text
        p = p[:np.argmax(p[:, 0] > 690)]
        return [(x * .75 - 62, y0 + y * (1 - ease(420, 675, x)) - 0) for x, y in p]
    body = [f'<rect width="{W}" height="{H}" rx="14" fill="{T["ground"]}"/>']
    olds = [lay(l) for _, l in lines[1:]]
    g = ""
    for c, p in zip(T["old"], olds): g += stroke(p[::3] + [p[-1]], c, 13)
    fade = (f'<linearGradient id="f" x1="{x1-170}" x2="{x1+40}" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>'
            f'<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="{W}" height="{H}"><rect width="{W}" height="{H}" fill="url(#f)"/></mask>'
            f'<clipPath id="c"><rect width="{W}" height="{H}" rx="14"/></clipPath>')
    river = lay(now)[::2] + [(x1 + 30, y0)]
    river = [p for p in river if p[0] <= x1 - 10] + [(x1 + 30, y0)]
    d = curve(river)
    L = sum(math.dist(a, b) for a, b in zip(river, river[1:]))
    body.append(f'<defs>{fade}<path id="r" d="{d}" fill="none" stroke-linecap="round"/></defs><g clip-path="url(#c)"><g mask="url(#m)">{g}</g>')
    body.append(f'<use href="#r" stroke="{T["bank"]}" stroke-width="13"/><use href="#r" stroke="{T["river"]}" stroke-width="5"/>')
    # words travel down the river as swellings and come out as text
    words, size = ["Move", "the", "stand-up", "to", "Thursday"], 26
    CYCLE, first, gap, travel = 9.0, .7, .5, 3.2
    speed = L / travel; css = [f"@keyframes v{{from{{stroke-dashoffset:{n(0)}}}to{{stroke-dashoffset:{n(-speed*CYCLE)}}}}}.v{{animation:v {CYCLE}s linear infinite}}"]
    tx, ty = x1 + 34, y0 - 12; x = tx; period = speed * CYCLE
    at = [first + i * gap for i in range(len(words))]
    pulses = ""
    for i, w in enumerate(words):
        ln = 26 + 7 * len(w)
        head = L - speed * at[i]                      # where its head is at t = 0 (it can still be upstream)
        for k, sw in enumerate([7, 8.6, 10.2, 11.6, 12.6, 13.2]):
            l = ln * math.sqrt(1 - (k / 6.6) ** 2)
            s = head - ln / 2 - l / 2
            pulses += f'<use href="#r" class="v" stroke="{T["river"]}" stroke-width="{n(sw)}" stroke-dasharray="{n(l)} {n(period-l)}" style="--o:{n(-s)}px"/>'
    css[0] = f"@keyframes v{{from{{stroke-dashoffset:var(--o)}}to{{stroke-dashoffset:calc(var(--o) - {n(period)}px)}}}}.v{{stroke-dashoffset:var(--o);animation:v {CYCLE}s linear infinite}}"
    body.append(pulses)
    pc = lambda t: n(100 * t / CYCLE)
    commit = at[-1] + .9
    total = sum(width(w, size, "serif") for w in words) + 7.5 * (len(words) - 1)
    stops = []
    for i, w in enumerate(words):
        ww = width(w, size, "serif")
        css.append(f"@keyframes w{i}{{0%,{pc(at[i])}%{{opacity:0}}{pc(at[i]+.18)}%,{pc(8.3)}%{{opacity:1}}{pc(8.6)}%,to{{opacity:0}}}}.w{i}{{animation:w{i} {CYCLE}s infinite}}")
        body.append(text(x, ty, w, size, "serif", T["ink"], cls=f"w{i}"))
        stops.append((at[i], x - tx)); x += ww + 7.5
        stops.append((at[i] + .18, x - tx - 7.5 + 3))
    x -= 7.5
    move = "".join(f"{pc(t)}%{{transform:translateX({n(v)}px)}}" for t, v in stops)
    css.append(f"@keyframes c{{0%{{transform:translateX(0)}}{move}{pc(8.6)}%{{transform:translateX({n(total+3)}px)}}{pc(8.61)}%,to{{transform:translateX(0)}}}}.c{{transform:translateX({n(total+3)}px);animation:c {CYCLE}s infinite cubic-bezier(.2,.8,.2,1)}}")
    body.append(caret(tx, ty - 24, 31, T["ink"], "c"))
    # the draft's underline is the river itself; it goes when the text is final
    under = "".join(f"{pc(t)}%{{stroke-dashoffset:{n(max(0, total - v))};opacity:1}}" for t, v in stops)
    css.append(f"@keyframes u{{0%,{pc(first-.01)}%{{stroke-dashoffset:{n(total+8)};opacity:1}}{under}{pc(commit)}%{{stroke-dashoffset:0;opacity:1}}{pc(commit+.35)}%{{stroke-dashoffset:0;opacity:0}}{pc(8.7)}%,to{{stroke-dashoffset:{n(total+8)};opacity:0}}}}.u{{animation:u {CYCLE}s infinite cubic-bezier(.2,.8,.2,1)}}")
    body.append(f'<path class="u" d="M{n(x1+28)} {y0}L{n(tx+total+2)} {y0}" stroke="{T["river"]}" stroke-width="3" stroke-linecap="round" stroke-dasharray="{n(total+8)}" fill="none"/></g>')
    body.append(text(44, 126, "River", 118, "waterbold", T["ink"], track=-2))
    body.append(text(322, 88, "Push-to-talk dictation for Hyprland.", 27, "serif", T["ink"]))
    body.append(text(322, 121, "Hold Right Alt and speak; it types at your cursor.", 21, "sans", T["soft"]))
    css.append("@media(prefers-reduced-motion:reduce){*{animation:none!important}}")
    assert x < 840, x
    return svg(W, H, "River: hold Right Alt, speak, and the words are typed at your cursor", "".join(body), "".join(css))

# ---------------------------------------------------------------- the three gestures
def gestures(T):
    out = []; X0, X1 = 292, 640
    rows = [("Hold", "Talk while the key is down.", "Let go to finish."),
            ("Tap", "Hands-free. Tap again to finish,", "or stay silent for 30 seconds."),
            ("Esc", "Changed your mind? Press it", "and the words are dropped.")]
    for i, (name, a, b) in enumerate(rows):
        y = 34 + i * 142
        if i: out.append(line(0, y - 24, W, y - 24, T["faint"], 1))
        out += [text(0, y + 32, name, 36, "waterbold", T["ink"]), text(0, y + 62, a, 18, "sans", T["soft"]), text(0, y + 84, b, 18, "sans", T["soft"])]
        ry = y + 78
        end = X1 if i < 2 else 505
        if i == 0: out.append(key(T, X0, y, X1 - X0, "Right Alt, held"))
        else: out.append(key(T, X0, y, 86, "Right Alt"))
        if i == 1: out.append(key(T, X1 - 86, y, 86, "Right Alt"))
        if i == 2: out.append(key(T, end - 23, y, 46, "Esc"))
        x0 = X0
        for x in ([X0, X1] if i == 0 else [X0 + 43, X1 - 43] if i == 1 else [X0 + 43, end]):
            out.append(line(x, y + 47, x, ry + 14, T["keyedge"], 1.5, 'stroke-dasharray="1 5"'))
        s, e = (X0, X1) if i == 0 else (X0 + 43, X1 - 43) if i == 1 else (X0 + 43, end)
        col = T["main"] if i < 2 else T["stop"]
        out.append(f'<path d="{speech(s, e, ry, 12, 2.4, seed=[4, 9, 12][i])}" fill="{col}"/>')
        if i < 2:
            tail = 690
            out.append(line(e, ry, tail, ry, col, 2.4))
            out.append(text(tail + 12, ry + 7, "typed at the cursor", 21, "serif", T["ink"]))
            out.append(caret(tail + 16 + width("typed at the cursor", 21, "serif"), ry - 11, 23, T["ink"]))
        else:
            out.append(line(e, ry - 13, e, ry + 13, T["stop"], 3.5))
            out.append(text(702, ry + 7, "nothing typed", 21, "serif", T["ink"]))
    return svg(W, 432, "Hold, tap or Esc", "".join(out))

# ---------------------------------------------------------------- where the speech goes
def route(T):
    H = 470; out = [f'<rect width="{W}" height="{H}" rx="14" fill="{T["ground"]}"/><clipPath id="c"><rect width="{W}" height="{H}" rx="14"/></clipPath><g clip-path="url(#c)">']
    my = 178
    def flow(pts, w, c, k=60):
        p = np.array(pts, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], k)
        q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
        q = np.c_[meander.smooth(q[:, 0], 6), meander.smooth(q[:, 1], 6)]
        wf = w if callable(w) else (lambda u: w)
        return f'<path d="{band([tuple(a) for a in q], lambda i: wf(i / (k - 1)) / 2)}" fill="{c}"/>'
    # contour lines of the banks, then the water
    main = [(-20, 214), (60, 196), (130, 160), (210, 156), (285, 192), (350, 206), (420, 176), (500, 142), (590, 146), (660, 180), (730, 200), (838, 200)]
    back = [(332, 200), (352, 208), (400, 246), (430, 300), (490, 336), (570, 338), (630, 308), (668, 250), (715, 198), (740, 196)]
    t1 = [(122, 352), (128, 322), (112, 280), (150, 226), (190, 170), (212, 158)]
    t2 = [(270, 312), (264, 286), (280, 250), (300, 216), (322, 202)]
    for w, c in ((84, T["old"][0]), (52, T["old"][1])):  # the banks, as on a chart
        for p, k in ((back, .72), (t1, .72), (t2, .72), (main, 1)):
            q = np.array(p, float); q = np.c_[meander.smooth(np.interp(np.linspace(0, len(q) - 1, 60), range(len(q)), q[:, 0]), 6), meander.smooth(np.interp(np.linspace(0, len(q) - 1, 60), range(len(q)), q[:, 1]), 6)]
            out.append(stroke([tuple(a) for a in q[::3]] + [tuple(q[-1])], c, n(w * k), 'stroke-linecap="round" stroke-linejoin="round"'))
    out.append(flow(t1, lambda u: 5 + 4 * u, T["old"][3])); out.append(flow(t2, lambda u: 5 + 3 * u, T["old"][3]))
    out.append(flow(back, 7, T["backup"]))
    out.append(flow(main, lambda u: 7 + 24 * voice(u, [(.02, .1, .7), (.08, .17, 1), (.2, .27, .5), (.27, .37, .9)]) + 5 * ease(.33, .42, u), T["river"], 140))
    out.append(caret(841, 175, 50, T["ink"]))
    L = lambda x, y, s, z=18, f="sans", c="ink", a="start": out.append(text(x, y, s, z, f, T[c], a))
    L(36, 62, "Your voice", 30, "waterbold"); L(36, 88, "only while you dictate", 18, "sans", "soft")
    out.append(line(56, 104, 56, 176, T["soft"], 1.2))
    L(430, 62, "AssemblyAI", 30, "waterbold"); L(430, 88, "The usual engine, on its EU server.", 18, "sans", "soft"); L(430, 110, "$0.30 an hour connected, first $50 free.", 18, "sans", "soft")
    L(480, 398, "Deepgram", 30, "waterbold", "backup"); L(480, 422, "Only when AssemblyAI fails.", 18, "sans", "soft"); L(480, 443, "Has its own $200 of free credit.", 18, "sans", "soft")
    L(844, 264, "Your cursor", 30, "waterbold", "ink", "end"); L(844, 290, "the finished text", 18, "sans", "soft", "end")
    L(66, 416, "words.txt", 23, "water"); L(66, 438, "names you use often", 18, "sans", "soft")
    L(236, 372, "project and branch", 23, "water"); L(236, 394, "from a focused terminal", 18, "sans", "soft")
    return svg(W, H, "The route of your speech: to AssemblyAI, or to Deepgram when that fails, and back to your cursor", "".join(out) + "</g>")

# ---------------------------------------------------------------- where the text lands
def delta(T):
    groups = [("Typed at your cursor", "main", ["A text field, with a live draft as you speak", "An X11 app, once you let go"]),
              ("Copied to the clipboard", "backup", ["You switched to another window or launcher", "The window has no text field in focus", "The screen is locked", "The network gave out: what was heard so far"]),
              ("Nothing is typed", "stop", ["A password field: River won’t start there", "You pressed Esc"])]
    out = []; y = 30; X = 430; mouths = []
    for name, c, items in groups:
        out.append(text(X, y + 8, name, 25, "waterbold", T[c])); y += 40
        for it in items:
            out.append(text(X, y + 6, it, 19, "sans", T["ink"])); mouths.append((y, c)); y += 33
        y += 26
    H = y - 22; mid = H / 2 - 30
    N = len(mouths)
    # each mouth is a strand of the one river; they lie side by side in it and part on the way
    strands = []
    for k, (my, c) in enumerate(mouths):
        off = (k - (N - 1) / 2) * 6.2
        split = 150 + 34 * abs(k - (N - 1) / 2) * .6
        pts = []
        for i in range(61):
            x = 410 * i / 60; u = ease(split - 60, 404, x)
            wob = 26 * math.sin(x / 58) * (1 - ease(40, 300, x))
            pts.append((x, (mid + off + wob) * (1 - u) + my * u))
        strands.append((pts, c))
    for pts, c in strands: out.append(stroke(pts[::2], T[c], 6.4, 'stroke-linecap="round"'))
    for (pts, c) in strands: out.append(f'<circle cx="{n(pts[-1][0])}" cy="{n(pts[-1][1])}" r="6" fill="{T[c]}"/>')
    out.append(text(0, mid - 74, "Your words", 30, "waterbold", T["ink"])); out.append(text(0, mid - 48, "when you let go", 18, "sans", T["soft"]))
    return svg(W, int(H), "Where the text lands: typed, copied, or nothing", "".join(out))

# ---------------------------------------------------------------- the pill
GROUND, RIM, WHITE = "#10211f", "#f3f1e8", "#f7f5ee"
RUST = "#e8785a"
hexed = lambda c: "#%02x%02x%02x" % tuple(c)

def scenes():
    """What the shell's own code draws, in each of the pill's states (.github/readme/pill.mjs in hypr-dotfiles)."""
    chars = sorted(set("0:12DeepgramYou switched windows. Text copiedThe mic is muted"))
    widths = {c: width(c, 14.5, "medium", features=TNUM if c in "0:12" else None) for c in chars}
    return json.loads(subprocess.run(["node", PILL, json.dumps(widths)], capture_output=True, text=True, check=True).stdout)
TNUM = {"tnum": True, "lnum": True}

FINE = 5  # the pill's outlines are in whole fifths of a pixel, from point to point: that is a third of the size
def soft(pts, k=1, step=1):
    """A closed outline, rounded off between its points, `k` times as large. Every `step`th point."""
    P = [(x * k * FINE, y * k * FINE) for x, y in pts[::step]]; mids = [(round((a[0] + b[0]) / 2), round((a[1] + b[1]) / 2)) for a, b in zip(P[-1:] + P, P)]
    out = f"M{mids[0][0]} {mids[0][1]}q"
    for (x, y), a, b in zip(P, mids, mids[1:] + mids[:1]): out += "".join(f"{v}" if v < 0 else f" {v}" for v in (round(x) - a[0], round(y) - a[1], b[0] - a[0], b[1] - a[1]))
    return out + "z"

def shapes(q, k, step=1):
    """The pill's outlines, back to front: outline, colour, opacity, and what else belongs to the path. A pill that is
    fading fades as a whole, or its courses would show through each other."""
    yield soft(q["bank"], k, step), GROUND, .9, f'stroke="{RIM}" stroke-width="{FINE}" stroke-opacity=".15"'
    for f in q["water"]: yield soft(f["points"], k, step), hexed(f["colour"]), 1, ""
    for p in q["stem"]["parts"]: yield soft(p, k, step), hexed((q["stem"]["turn"] or q["stem"])["colour"]), 1, ""

def evened(loop, ms=20, apart=20):
    """The loop's shapes with every point's way through time rounded off a little, all the way round: the voice begins its
    syllables with a jolt, and at this size that shows."""
    parts = lambda q: [q["bank"], *(f["points"] for f in q["water"]), *q["stem"]["parts"]]
    P = np.array([[p for s in parts(q) for p in s] for q in loop]); f = np.fft.rfftfreq(len(P), apart)
    P = np.fft.irfft(np.fft.rfft(P, axis=0) * np.exp(-2 * (np.pi * f * ms) ** 2)[:, None, None], len(P), axis=0)
    for q, pts in zip(loop, P):
        ends = np.cumsum([len(s) for s in parts(q)])[:-1]; bank, *rest = (s.tolist() for s in np.split(pts, ends)); k = len(q["water"])
        yield q | dict(bank=bank, water=[w | dict(points=s) for w, s in zip(q["water"], rest)], stem=q["stem"] | dict(parts=rest[k:]))

def flow(T):
    """The large pill, running: every outline goes through its shapes and comes back to the first. It is a picture of its
    own, because a browser draws all of a moving picture again for every frame."""
    k = 2.6; frames = [list(shapes(q, k, 2)) for q in evened(scenes()["loop"])]; out = []
    def large(moving):
        return "".join(f'<path d="{d}" fill="{c}" fill-opacity="{o:.2f}" {more}>' + (f'<animate attributeName="d" dur="3.2s" repeatCount="indefinite" values="{";".join(f[i][0] for f in frames + frames[:1])}"/>' if moving else "") + "</path>"
                       for i, (d, c, o, more) in enumerate(frames[0]))
    out.append(f'<g transform="translate({n(104.5 * k)} {n(62 + 22 * k)}) scale({1 / FINE})"><g class="run">{large(True)}</g><g class="still">{large(False)}</g></g>')
    X = 588
    out.append(text(X, 44, "Listening", 30, "waterbold", T["ink"]))
    for i, l in enumerate(("The white line is your voice.", "The colours are where it was", "a moment ago.")): out.append(text(X, 72 + 22 * i, l, 18, "sans", T["soft"]))
    return svg(W, 130, "The pill while it listens: a river that winds with your voice", "".join(out),
               ".still{display:none}@media(prefers-reduced-motion:reduce){.run{display:none}.still{display:inline}}")

def pill(T):
    S = scenes(); out = []; clips = []; cw = 306
    def at(x, y, q, k=1.0):
        """a pill with its left end at x and its middle at y"""
        left = min(p[0] for p in q["bank"]) * k
        out.append(f'<g transform="translate({n(x - left)} {n(y + 22 * k)})" opacity="{q["alpha"]:.2f}"><g transform="scale({1 / FINE})">')
        for i, (d, c, o, more) in enumerate(shapes(q, k)):
            if i == 0: clips.append(d); out.append(f'<clipPath id="b{len(clips)}"><path d="{d}"/></clipPath>')
            out.append(f'<path d="{d}" fill="{c}" fill-opacity="{o:.2f}" {more or f"""clip-path="url(#b{len(clips)})\""""}/>')
        out.append("</g>")
        if c := q["cut"]: out.append(f'<rect x="{n(c["x"]*k - 1.5)}" y="{n(c["y"]*k - 3.5)}" width="3" height="7" rx="1.5" fill="{RUST}"/>')
        for d in q["drops"]: out.append(f'<ellipse cx="{n(d["x"]*k)}" cy="{n(d["y"]*k)}" rx="{n(d["rx"]*k)}" ry="{n(d["ry"]*k)}" fill="{WHITE}"/>')
        if r := q["ring"]: out.append(f'<circle cx="{n(r["x"]*k)}" cy="{n(r["y"]*k)}" r="{n(r["r"]*k)}" fill="{GROUND}" stroke="{WHITE}" stroke-width="2"/>')
        for l in q["letters"]:
            out.append(f'<g transform="translate({n(l["x"]*k)} {n(l["y"]*k)}) rotate({math.degrees(l["angle"]):.1f})">' + text(0, 4.9, l["c"], 14.5, "medium", hexed(l["colour"]), "middle", features=TNUM if l["c"] in "0:12" else None) + "</g>")
        if t := q["note"]:
            x, y = t["x"], t["y"]
            out.append(text(x + 7, y + 3.4, t["icon"], 17, "symbol", RUST if t["alert"] else "#fff", "middle") + text(x + 24, y + .3, t["text"], 14.5, "medium", "#fff"))
        out.append("</g>")
    rows = [[("hands", "Hands-free, with the time"), ("backup", "The backup has taken over"), ("wait", "The text is on its way")],
            [("copied", "Where your words went"), ("muted", "Something needs you"), ("cancel", "Esc: it draws back")]]
    for r, row in enumerate(rows):
        for c, (name, says) in enumerate(row):
            y = 46 + r * 104; at(c * cw, y, S[name]); out.append(text(c * cw + 6, y + 48, says, 18, "sans", T["soft"]))
    return svg(W, 208, "The pill: hands-free, on the backup, sending, text copied, mic muted, cancelled", "".join(out))

# ---------------------------------------------------------------- release to text
def timing(T):
    """Nine real dictations (2026-12-30), from the service's log: 0.17 to 0.26 s eight times, 0.38 s once, with the whole tail."""
    X = lambda s: 250 + s * 1400; a, b = 98, 194; out = []; F = {"lnum": True}
    def answer(x1, x2, y):
        out.append(f'<path d="M{n(X(x1) + 5)} {y}L{n(X(x2) - 5)} {y}" stroke="{T["backup"]}" stroke-width="3" stroke-dasharray="3 8" stroke-linecap="round"/>')
        out.append(text((X(x1) + X(x2)) / 2, y + 34, "AssemblyAI answers", 19, "sans", T["ink"], "middle"))
    # a pause before the key goes up: the word is over, nothing to wait for
    out.append(f'<path d="{speech(0, 168, a, 15, 3, seed=3)}" fill="{T["soft"]}" opacity=".55"/>')
    out.append(line(170, a, X(0), a, T["soft"], 3, 'opacity=".55"'))
    out.append(text(0, a + 34, "You pause first", 19, "sans", T["ink"]))
    answer(0, .17, a)
    out.append(f'<rect x="{n(X(.17))}" y="{a-17}" width="{n(X(.26)-X(.17))}" height="34" rx="6" fill="{T["ink"]}"/>')
    out += [text(X(.26) + 14, a - 1, "0.17 to 0.26 s", 21, "bold", T["ink"], features=F), text(X(.26) + 14, a + 20, "8 of 9 real dictations", 18, "sans", T["soft"], features=F)]
    # still speaking
    out.append(f'<path d="{speech(0, X(0), b, 15, 3, seed=8)}" fill="{T["soft"]}" opacity=".55"/>')
    pts = [(X(0) + (X(.22) - X(0)) * i / 60, b) for i in range(61)]
    out.append(f'<path d="{band(pts, lambda i: 1.5 + 13 * voice(i / 60, [(-.12, .3, .9), (.22, .5, .5)]))}" fill="{T["main"]}"/>')
    out.append(text(0, b + 34, "You’re still on the last word", 19, "sans", T["ink"]))
    out.append(text(X(.11), b + 34, "River listens on, up to 0.22 s", 19, "sans", T["ink"], "middle", features=F))
    answer(.22, .38, b)
    out.append(f'<rect x="{n(X(.38) - 4)}" y="{b-17}" width="8" height="34" rx="4" fill="{T["ink"]}"/>')
    out += [text(X(.38) + 14, b - 1, "0.38 s", 21, "bold", T["ink"], features=F), text(X(.38) + 14, b + 20, "1 of 9", 18, "sans", T["soft"], features=F)]
    out.append(line(X(0), 40, X(0), 256, T["ink"], 2))
    out += [text(X(0) + 10, 52, "You let go", 25, "waterbold", T["ink"]), text(X(.215), 52, "The text is there", 25, "waterbold", T["ink"], "middle")]
    out.append(line(X(0), 256, X(.4), 256, T["soft"], 1.5))
    for s in (0, .1, .2, .3, .4):
        out.append(line(X(s), 256, X(s), 263, T["soft"], 1.5)); out.append(text(X(s), 283, "0 s" if s == 0 else f"{s:.1f}", 17, "sans", T["soft"], "middle", features=F))
    return svg(W, 292, "From letting go to text: 0.17 to 0.26 seconds after a pause, 0.38 on the last word", "".join(out))

# ---------------------------------------------------------------- accuracy
def accuracy(T):
    out = []; F = {"lnum": True}
    for e, (name, pct, wrong, low, c) in enumerate([("AssemblyAI", "3.5%", 7, "2.8%", "main"), ("Deepgram, the backup", "15.0%", 30, "12.3%", "backup")]):
        x0 = e * 460; r = random.Random(21 + e); w = 420
        out.append(text(x0, 28, name, 28, "waterbold", T["ink"]))
        # 200 words in 10 lines of 20, each line filled to the measure
        bad = set(); 
        while len(bad) < wrong:
            k = r.randrange(200)
            if not {k - 1, k + 1} & bad or wrong > 20: bad.add(k)
        for row in range(10):
            ls = [r.choice([1, 1.5, 2, 2.4, 3, 3.8]) for _ in range(20)]; gap = 5; unit = (w - 19 * gap) / sum(ls); x = x0
            for k, l in enumerate(ls):
                hit = row * 20 + k in bad; h = 9 if hit else 4; y = 58 + row * 17
                out.append(f'<rect x="{n(x)}" y="{n(y-h/2)}" width="{n(l*unit)}" height="{h}" rx="{h/2}" fill="{T["stop"] if hit else T["keyedge"]}"/>'); x += l * unit + gap
        a = f"{pct} of words wrong"
        out.append(text(x0, 254, a, 21, "bold", T["ink"], features=F))
        out.append(text(x0, 278, f"{low} with the mic turned down to 46%", 18, "sans", T["soft"], features=F))
    return svg(W, 288, "Words wrong in every 200: AssemblyAI 7, Deepgram 30", "".join(out))

# ---------------------------------------------------------------- maths and chemistry
def formula(x, y, s, size, T):
    """Notation in the serif. Small digits and signs are set from the ordinary ones and arrows are drawn. Returns the drawing and its end."""
    SUB, SUP = dict(zip("₀₁₂₃₄₅₆₇₈₉", "0123456789")), dict(zip("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", "0123456789+−"))
    kind = lambda c: "sub" if c in SUB else "sup" if c in SUP else "arrow" if c == "→" else ""
    out = []; i = 0; F = {"lnum": True}
    while i < len(s):
        k = kind(s[i]); j = i
        while j < len(s) and kind(s[j]) == k: j += 1
        run = s[i:j]; i = j
        if k == "arrow":
            a, b, m = x + 1, x + size * .95, y - size * .27
            out.append(f'<path d="M{n(a)} {n(m)}L{n(b)} {n(m)}M{n(b-6)} {n(m-5)}L{n(b)} {n(m)}L{n(b-6)} {n(m+5)}" stroke="{T["ink"]}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'); x = b + 1
            continue
        z, dy = size, 0
        if k: run = "".join((SUB if k == "sub" else SUP)[c] for c in run); z = size * .64; dy = size * (.16 if k == "sub" else -.36)
        run = run.replace("-", "−"); out.append(text(x, y + dy, run, z, "serif", T["ink"], features=F)); x += width(run, z, "serif", features=F) + (.6 if k else 0)
    return "".join(out), x

def notation(T):
    """What chem.rs and maths.rs write for these words."""
    X = 500; out = [text(0, 28, "You say", 28, "waterbold", T["ink"]), text(X, 28, "River types", 28, "waterbold", T["ink"])]
    rows = [("d of x y is equal to x d y plus y d x", "d(xy) = xdy + ydx"), ("d y by d x", "dy/dx"),
            ("two H two plus O two gives two H two O", "2H₂ + O₂ → 2H₂O"), ("C r two O seven two minus", "Cr₂O₇²⁻"),
            ("delta G naught equals minus n F E naught cell", "ΔG° = -nFE°cell"), ("one point eight into ten to the power minus ten", "1.8 × 10⁻¹⁰")]
    for i, (said, typed) in enumerate(rows):
        y = 100 + i * 78; end = width(said, 20)
        assert end < X - 60, said
        out.append(text(0, y - 20, said, 20, "sans", T["soft"]))
        g, x1 = formula(X, y - 12, typed, 31, T); out.append(g)
        # the voice runs under the words said, then straightens into the line under what is typed
        out.append(f'<path d="{speech(0, end, y, 9, 2.4, seed=30 + i)}" fill="{T["main"]}"/>' + line(end, y, x1 + 3, y, T["main"], 2.4) + caret(x1 + 6, y - 36, 34, T["ink"]))
    return svg(W, 508, "Spoken maths and chemistry, and the notation River types for it", "".join(out))

FIGS = dict(hero=hero, gestures=gestures, route=route, delta=delta, flow=flow, pill=pill, timing=timing, accuracy=accuracy, notation=notation)
def make(job):
    f, t = job; (OUT / f"{f}-{t}.svg").write_text(FIGS[f](THEMES[t]))
if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); only = sys.argv[3:] or FIGS
    with ProcessPoolExecutor(4) as ex: list(ex.map(make, [(f, t) for f in only for t in THEMES]))
