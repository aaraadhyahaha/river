# Product

<!-- impeccable:product-schema 1 -->

<!-- Written from the site brief by an agent working without an interview: nobody was available to answer
questions. Facts come from the brief; lines marked (inferred) are the agent's reading of it. -->

## Platform

web

## Stack

Static HTML, CSS and JavaScript in `site/`. No framework, no build step, relative URLs only, so it runs from any
static host and under a sub-path.

## Users

Visitors to a showcase page. The source is public at https://github.com/aaraadhyahaha/river, so some will go on to
install River, but showing the work comes first. (inferred) People who use Linux desktops, and people the maker wants
to show the work to.

## Product Purpose

River is a push-to-talk dictation tool for Linux desktops running Hyprland. Hold Right Alt, speak, let go: the text
is typed at the cursor. The website shows off what was built. It succeeds when a visitor plays with the demos and
thinks it is fast, careful and beautifully made.

## Positioning

The text is there about 0.23 s after you let go (median of nine real dictations), with a live underlined draft at
the cursor while you talk, and explicit behaviour for every place it will not type.

## Operating Context

Hyprland with a Lua config, PipeWire, a keyring, and the user's own API keys. AssemblyAI (EU server) recognises the
speech; Deepgram only when AssemblyAI fails.

## Capabilities and Constraints

English only, no offline mode. X11 apps get no live draft. River never presses Enter and never types passwords.
Facts and numbers on the site come only from the site brief; prices are dated December 2026.

## Brand Commitments

The name River. The meander-map drawings in `docs/`, their two palettes (`THEMES` in `docs/draw/ink.py`), and the
faces Alegreya (italic for names of water) and Alegreya Sans.

## Evidence on Hand

Latency over nine real dictations, outage tests on one minute of speech, words-wrong figures for four engines
(30 recordings, one speaker, one room), and a test of the launcher fix. No testimonials, users or logos exist; none
may be invented.

## Product Principles

- Show the thing working before describing it.
- Say the limits next to the claim.
- Never invent a number, a user or a message.

## Accessibility & Inclusion

Keyboard and touch for every demo, visible focus, screen-reader text for drawings, quiet announcements of state
changes, contrast of at least 4.5:1 for text, a reduced-motion path for every demo, and all content readable with
JavaScript off.
