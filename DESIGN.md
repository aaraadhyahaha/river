---
name: River showcase site
description: One river on a meander map, from your voice to a typed line.
colors:
  ground: "#10211f"
  ink: "#f3f1e8"
  soft: "#a9bab1"
  faint: "#38504b"
  river: "#f7f5ee"
  key: "#1d3532"
  keyedge: "#5b7a72"
  wash: "#17302c"
  main: "#7fc4b5"
  backup: "#d9b04c"
  stop: "#e07f5e"
  old0: "#193532"
  old1: "#214743"
  old2: "#2f5f58"
  old3: "#5d7a52"
  old4: "#a98a3d"
  old5: "#b3593b"
  old6: "#c98f86"
  old7: "#6f6480"
  ground-light: "#dce8e2"
  ink-light: "#12302d"
  soft-light: "#3f5853"
  river-light: "#0f4b4b"
  main-light: "#1d7a70"
  pill: "#10211f"
typography:
  display:
    fontFamily: "Alegreya, serif"
    fontSize: "clamp(4.4rem, 3rem + 6vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Alegreya, serif"
    fontSize: "clamp(2.7rem, 1.6rem + 4.6vw, 5.25rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Alegreya, serif"
    fontSize: "clamp(1.55rem, 1.3rem + 1vw, 2.1rem)"
    fontWeight: 700
    lineHeight: 1.12
  typed:
    fontFamily: "Alegreya, serif"
    fontSize: "clamp(1.3rem, .9rem + 1.5vw, 2.15rem)"
    fontWeight: 500
    lineHeight: 1.38
  lead:
    fontFamily: "Alegreya Sans, sans-serif"
    fontSize: "clamp(1.25rem, 1.05rem + .7vw, 1.6rem)"
    fontWeight: 400
    lineHeight: 1.4
  body:
    fontFamily: "Alegreya Sans, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  field: "5px"
  cap: "10px"
  panel: "12px"
  buoy: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "18px"
  lg: "24px"
  xl: "56px"
components:
  key:
    backgroundColor: "{colors.key}"
    textColor: "{colors.ink}"
    rounded: "{rounded.cap}"
    padding: "8px 20px"
    height: "48px"
  key-held:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.cap}"
  buoy:
    textColor: "{colors.ink}"
    rounded: "{rounded.buoy}"
    padding: "8px 18px 8px 14px"
    height: "44px"
  buoy-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.buoy}"
  pill:
    backgroundColor: "{colors.pill}"
    textColor: "#ffffff"
    height: "44px"
---

# Design System: River showcase site

## Overview

**Creative North Star: "The meander map"**

The page is a survey map of one river. It starts as the meanders of `docs/hero-dark.svg`, straightens into the line
under typed text, runs down the margins, crosses between sections with its old courses behind it, and ends straight
under the last sentence. Text sits directly on the ground. There are no section cards, and the river is the structure.

The water changes shape to do each section's job. A shape is chosen for a reason, so the same crossing never comes
round twice in a row and the page does not turn into wallpaper.

**Key Characteristics:**
- One continuous white stem (dark teal in the light theme) with a bank of ground colour on both sides.
- Old courses as wide opaque ribbons that lie edge to edge and fade out where they rejoin.
- Alegreya italic names things on the map; Alegreya Sans explains them.
- Controls are keycaps and buoys drawn in the map's own line. River's dark pill is the only dark chip.
- Flat: no gradients as fills, no glass, no shadows.

## Colors

Two palettes taken from `docs/draw/ink.py`: a deep water-green ground (dark) and a pale survey green (light), each
with eight course colours. The frontmatter carries the dark set and the light set's main roles; `site/style.css`
holds every value.

### Primary
- **Current** (`river`): the stem, the lines under typed text, station rings.
- **Shallows** (`main`): live drafts, focus rings, what worked, link underlines.

### Secondary
- **Side channel ochre** (`backup`): Deepgram and anything belonging to the backup.
- **Stop rust** (`stop`): refusals, errors, words the engine got wrong.

### Tertiary
- **Old courses** (`old0` to `old7`): oldest is closest to the ground, newest is mauve. Quiet crossings use only the
  first three; loud ones use six.

### Neutral
- **Ground, ink, soft, faint**: page, text, secondary text, rules.
- **Key, keyedge, wash**: control faces, control borders, hover and channel fills.

### Named Rules
**The Age Rule.** A course's colour says how old it is. Don't recolour a ribbon for decoration.

## Typography

**Display Font:** Alegreya (serif fallback), upright 500 to 700 and italic 500 to 800.
**Body Font:** Alegreya Sans (sans-serif fallback), 400, 500, 700.
**Minus:** "River Minus", one glyph (U+207B) that neither family has; it leads every notation stack.

All are self-hosted subsets. `font-feature-settings: "lnum"` is forced on every element because Alegreya's default
figures are old-style and the `font` shorthand resets the setting.

### Hierarchy
- **Display** (italic 800): the word "River".
- **Headline** (italic 800): section names.
- **Title** (italic 700): parts of a section, station names on the route.
- **Typed** (500): dictated text and notation, always with lining figures.
- **Lead and body** (Alegreya Sans 400): explanation, capped near 34em to 62ch.

Sentence case everywhere. No uppercase labels and no labels above headings.

## Layout

One column of at most 1100px with side margins of `clamp(30px, 8vw, 128px)`; the margins belong to the river.
Sections alternate the side the stem runs down. Between them sits a crossing whose height matches its kind:

| kind | height | used before |
|---|---|---|
| cut | clamp(180px, 17vw, 240px) | 0.23 seconds: a straight channel across old loops |
| bends | clamp(190px, 21vw, 300px) | Say it, see it |
| calm | clamp(130px, 10vw, 160px) | the plug, the route's own turns, the engines |
| braid | clamp(180px, 19vw, 270px) | Where it won't type: the water splits and rejoins |
| grand | clamp(250px, 30vw, 410px) | Follow your voice, The pill |

Below 760px the hero folds: meanders cross the top and come back as the line under the text, and the ending's
meanders run down the page. A phone on its side (landscape, under 520px tall) keeps the wide hero and puts the key
beside its notes. Below 900px the route is one column and its two inner gaps shrink to 40px.

## Elevation & Depth

Flat. Depth is order of drawing: older courses under newer, all of them under the stem, and the stem's bank of
ground colour separating it from what it crosses. There are no
shadows: River's pill, which floats over the desktop, has a dark bank and a hairline rim instead.

## Shapes

Round lines everywhere: round caps and joins on water, 999px buoys, keycaps at 10px with a 5px bottom edge that
drops to 1.5px when held. Water never has a corner. Crossings are sine-generated meanders (the heading swings, the
loops follow) or flat-ended waves, so they start and finish tangent to the line. The hero and the ending use the
simulated river baked in `js/meander.js`.

## Components

### Keycap (`.key`)
The page's button. Sits on a 5px edge and travels 3.5px down when pressed or when its keyboard key is held. The talk
key inverts to ink while held.

### Buoy (`.buoy`)
A choice among a few. A ring bead on the left; selected, the whole buoy inverts to ink.

### Pill (`.pill`)
River's own indicator, drawn on a canvas by `js/pill.js` with the code of `prototype/directions/meander.js`: a short
stretch of river. The white stem is the voice, the colours are where it was a moment ago; time and engine name ride on
the water, a message lies in a still pool. It pours out when the text is typed, and turns rust and draws back on Esc.
It fades to its new place when a cursor comes; it never slides. Its look is the shell's: don't restyle it here.

### Station
A ring on the stem with a title and a short paragraph beside it; fills with `main` once scrolled past.

### Links
Ink with a 2px `main` underline. The closing link is set in Alegreya with a drawn arrow.

### Motion
One authored moment: a held key sends the voice down the meanders into the text. Elsewhere motion shows cause and
effect (a gate drops, the voice runs down the water and each word surfaces as notation where it
passes, at its own size). Release to text is a plain 230ms timer with
no easing. A swelling travels down the margin with the scroll, growing out of the line after the first screen. Its core is the voice's colour, `--voice`: `#7fc4b5` in the dark theme, a brighter `#56c3b1` in the light one, where `--main` is too close to the river. Frame
loops run only in view. With reduced motion every demo reaches the same end state without travel.

## Do's and Don'ts

### Do:
- **Do** let a new section choose a water shape that says something about it.
- **Do** keep ribbons wider than the gaps between them, and no wider than about twice the stem's bank.
- **Do** meet the margin line tangentially. A visible corner or hook is a bug.
- **Do** say the limit next to the claim, in the same type size as the data.

### Don't:
- **Don't** repeat one crossing shape down the page.
- **Don't** put text on the water. `#river` is measured from the layout; keep its gaps empty.
- **Don't** add cards, eyebrows, gradient text or decorative glows.
- **Don't** ease, delay or dress up the 230ms landing of the text.
