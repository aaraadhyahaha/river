"""Draws the README's section headings into docs/headings/, each for both themes:  python docs/draw/headers.py FONT_DIR docs

Needs what figures.py needs. A heading's file is named after its anchor. Each is drawn at its own size and the README
gives it no width, so the words stay the same size on a phone: keep every one narrower than FITS."""
import math
from figures import *

H2 = ["Usage", "Maths and chemistry", "Privacy and cost", "Text output", "Installation", "Status pill",
      "Speed and accuracy", "Error handling", "Commands", "Development", "Limitations"]
H3 = ["Requirements", "1. Build", "2. Store the API keys", "3. Set the keybind", "4. Start the service"]
COLUMN = 50  # where a section's words begin; the river runs in the room to their left
END = 42     # where the river stops, just short of the words
FITS = 310   # within what a README has to itself on a 350 px phone

slug = lambda s: "".join(c for c in s.lower() if c.isalnum() or c in " -").replace(" ", "-")

def course(y, amp, phase, end):
    """One course of the river: it bends on the left and has straightened by the time it reaches the words."""
    xs = [2 + (end - 2) * i / 24 for i in range(25)]
    return [(x, y + amp * (1 - ease(END * .25, END * .88, x)) * math.sin(2 * math.pi * x / (END * .76) + phase)) for x in xs]

def river(T, y):
    """The river over its old courses, as in the banner."""
    how = 'stroke-linecap="round" stroke-linejoin="round"'
    old = "".join(stroke(course(y, amp, phase, END * .8), T["old"][i], 3.4, how)
                  for i, amp, phase in ((7, 9.5, 4.3), (5, 9, 3.7), (4, 8.5, 3.15)))
    return old + stroke(course(y, 8, 2.6, END), T["river"], 2.6, how)

def heading(T, label, level):
    """A section has the river and is set as the figures' names are; a part of one is smaller, lighter and words only."""
    size, face, height, base, x = {2: (31, "waterbold", 40, 29, COLUMN), 3: (23, "water", 30, 22, 1)}[level]
    F = {"lnum": True}
    w = math.ceil(x + width(label, size, face, features=F) + 4)
    assert w <= FITS, (label, w)
    body = river(T, base - 7) if level == 2 else ""
    return svg(w, height, label, body + text(x, base, label, size, face, T["ink"], features=F))

def main():
    out = OUT / "headings"; out.mkdir(parents=True, exist_ok=True)
    for level, labels in ((2, H2), (3, H3)):
        for label in labels:
            for theme, T in THEMES.items():
                (out / f"{slug(label)}-{theme}.svg").write_text(heading(T, label, level))

if __name__ == "__main__":
    main()
