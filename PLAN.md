# River: hold a key, speak, and it types in any app

**What Claude Code does:** it [streams your mic to Anthropic's servers](https://code.claude.com/docs/en/voice-dictation), shows dimmed live text, finalizes on release, and hints the recognizer with project and branch names. The docs give no speech model name and no public API, so River copies the method with its own speech engine.

## How it works
- **Key:** hold Right Alt to talk, release to finish. A quick tap starts hands-free mode, and another tap stops it. Esc cancels. Hyprland reports the real press and release, so there is no "keep holding" warmup.
- **Audio:** the mic opens only on key press. Speech is buffered while the connection opens, and a short tail is kept after release, so words aren't clipped. After about 5 s unused, the mic needs about 0.2 s to reach full level, so River keeps it awake for 2 minutes after each use and throws that audio away. It also stops by itself after 30 s without new words, so a forgotten session doesn't keep sending.
- **Typing:** River acts as a Wayland input method. Live text appears underlined at your cursor, then is committed in one step. It never touches your clipboard in normal use, and a held key can't trigger shortcuts.
- **App support:** tested and working in Chrome, Zen, kitty and Electron 45 (what Todoist runs on). X11 apps get simulated typing on release, with no live text. If a Wayland window has no text field focused, the text goes to the clipboard, because typed letters would act as shortcuts there.
- **Safety:** it refuses password fields, never presses Enter, and never types into a window or launcher you switched to midway. That text goes to the clipboard, and the overlay says so.
- **Accuracy hints:** your own word list, plus project and branch name when a terminal is focused. Window titles are never sent.

## Speech engine
- **Default: AssemblyAI 3.7 Realtime**, on its EU server. It got about 3% of your words wrong with the fan on, the best of the five tested. Its docs say audio sent to the EU server isn't used for training.
- **Backup: Deepgram Nova-3**, used by itself when AssemblyAI can't be reached, refuses, stops answering or hits its limit of 5 new connections a minute. River resends what you said, so nothing is lost. It got 12–15% wrong, so River tells you when it takes over.
- **Cost:** AssemblyAI's $50 free credit is $0.30 an hour while connected: about 11 months at 30 minutes a day. River connects only while you dictate. Deepgram has its own $200 credit. River never buys credit.
- **Offline:** nothing is typed, and River says so. No local model (the user, 2026-12-29).

## Overlay
- A small glass pill in your AGS shell: mic level, state, engine and errors only, since the words appear at your cursor. Clicks pass through it, and it never takes focus.
- **Dodging:** it scores a few fixed spots (bottom centre, top centre, corners) against your text cursor, pointer, dock, volume display, notifications and open menus, then takes the clearest. It moves only when something is about to cover it or be covered, and never flickers between spots.

## Build order
1. **Prove the risky parts (done, code in `spikes/probe`):** typing into Chrome, Zen, kitty and Todoist, finding the text cursor's position, and mic start time. If the cursor can't be located, dodging uses the focused window and pointer.
2. **Compare engines (done with the fan on, code in `bench`):** words wrong were about 3% for AssemblyAI 3.7 Realtime, 6–8% for Scribe v3 Live, 7–12% for Scribe v2 and 12–15% for Deepgram. Final text took 0.2 s after the audio ended with AssemblyAI and about 0.3 s with the others. The mic does better at 46% than at 100%. AssemblyAI is the default and Deepgram the backup; ElevenLabs and its daily limit are dropped (agreed).
3. **Build the River service (done, code in `src`):** key, audio, both engines, typing. Tested in the hidden lab with your recordings in Chrome, Zen, kitty, Electron and an X11 app. Text lands about 0.23 s after release (median of 9 real dictations, 2026-12-30), or about 0.4 s when the key goes up on the last word. The user has tried it with the real key and mic, and it starts at login.
4. **Design the pill** as a browser prototype for your approval (done, in `prototype`: River level, home at the bottom, moves by fading), then build it on a separate branch of `~/.config` (done, branch `river`, tested in your dock lab). Live since 2026-12-29.
5. **Harden:** dropped network, muted mic, sleep, very long dictation, fullscreen, and an input method such as IBus starting up.

**Done when:** the pill shows within 100 ms, final text lands within about 300 ms of release on a good connection, idle CPU is near zero, and all four apps pass.

## Decided
- **Your speech goes to AssemblyAI, or to Deepgram when AssemblyAI fails.** Agreed.
- **Right Alt is the talk key, and dictation is English only.** Agreed.
