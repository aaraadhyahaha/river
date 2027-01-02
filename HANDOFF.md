# River: handoff (2026-12-30)

System-wide push-to-talk dictation for this Hyprland laptop. The plan is `PLAN.md`. Steps 1 to 5 and the polished pill are **live since
2026-12-30, 16:04**. The user saw the before/after video (`preview/pill-before-after.mp4`), liked it and asked for it to go live.
The live binary is `src` as committed. The older builds in `target` were deleted on 2026-12-30, at the user's
request: to go back, build an older commit.

Job 2 (speed) went live that day at 17:20.
**Chemistry, job 3 and two safety fixes went live on 2026-12-30 at 19:33**, after the user saw the numbers and said yes. The code and word list before that: commit `6aadcbc`.
Open: chemistry in the user's own voice, and more of their terms, when they send some.
- **`words.txt` is live the moment it is saved:** the running River reads it at every dictation. For tests set `RIVER_WORDS` (`hypr.rs`).
- `B` below is `~/.claude/jobs/3118331b/tmp/chem`.

## The logo (2027-01-02)
- In `logo/`, drawn by a Sonnet subagent, approved by the user: `mark.svg` (symbol), `mark-small.svg` (32 px and below), `logo-dark.svg` and `logo-light.svg` (with the word).
- The README's top and the site's bar use the symbol alone, because the title "River" stands right below. `site/mark.svg` and `site/icon.svg` are copies of `mark.svg` and `mark-small.svg`.

## The Wi-Fi that dozes (live since 2027-01-02)
- **The user:** dictations fail or go to Deepgram "most of the times", also after that morning's fix. Connections took about 3 s (0.6-0.9 s the days before), names weren't found.
- **The cause, measured:** the laptop's Wi-Fi (ath10k, power saving on) sleeps between packets, and answers from far servers wait until it sends again. Connections to AssemblyAI, in turns:
  left alone, median 1005 ms and 15 of 27 over 900 ms; with a byte to the router every 40 ms, median 158 ms and 0 of 27. It comes in spells; why it began that day isn't known.
  Not the cause: `focus` (it happened with the block paused too).
- **Made worse by River:** a lost name lookup is sent again after 5 s but River waited 2; one address at a time; 60 s of Deepgram after one failure; Esc didn't end a connection attempt.
- **Fix:** `radio.rs` keeps the radio awake during a dictation, only on Wi-Fi. `first`, `lookup` and `reach` in `engine.rs`: another try every 400 ms beside the earlier ones, old addresses
  when no answer comes. A second try with AssemblyAI while the user still speaks, and 20 s of Deepgram instead of 60. Connecting happens on the side, so Esc ends it at once.
- **Wi-Fi power saving is off** for the home network since 2027-01-02, 11:14, on the user's yes. Connections left alone: 5 of 16 over 900 ms just before, 0 of 19 after, median 157 ms.
  Back: `nmcli connection modify NAME 802-11-wireless.powersave 0`, then `nmcli connection up NAME`. On other networks it is still on, and there `radio.rs` does it.
- **Tested with this build:** `cargo test` 25, `harden.py net|tap`, `drive.py feed|safety`, all passed.
- **`lab/lossy.py RIVER`:** lines that lose packets, with stand-ins for names, TLS and both engines. 24 dictations each, before -> after: 10% lost: AssemblyAI 14 -> 24;
  gaps of 1.5 s: 16 and two with nothing -> 23 or 24 (three runs), none with nothing, the slowest answer still 24 s; 30% lost: 16 -> 10 with nothing, still bad.

## The pill that never went away (fix live since 2027-01-02)
- **What happened:** a server went silent during the TLS handshake. tungstenite's `client_tls` panics then ("TLS handshake not blocked"), the engine's thread died and the rest of
  River ran on: every dictation waited for an answer until Esc.
- **Fix:** `Session::open` in `engine.rs` does the TLS handshake itself, so this is a timeout and Deepgram takes over. `panic = "abort"` in `Cargo.toml`: a crash in any thread ends River, and systemd starts it again.
- **Tested** with `river wav` and a local server that accepts and never answers (`RIVER_ASSEMBLYAI_URL`, `RIVER_DEEPGRAM_URL`). Not tested: systemd's restart after such a crash, and the pill on screen then.

## The website's pill and words, and a smooth README pill (2027-01-01, live)
The user: the words in "Say it, see it" appear badly, the site still shows the old pill, the README's large pill is jittery.
- **Words:** the flying copies took `getComputedStyle().font`, which is empty here, so they flew at body size and snapped to three times that. Now each word surfaces in its
  place, at its size, where its swelling passes (`site/js/say.js`).
- **Pill:** `site/js/pill.js` is the prototype's Meander; 5880 frames, every canvas call the same. All places use it, with the real icons; it fades to its new place, as in the shell.
  `site/fonts/figures.woff2`: digits of one width for the canvas.
- **README:** the large pill had a shape every 100 ms with straight lines between: up to 14 px off. Now every 20 ms, slightly rounded off in time (`evened`), and in a picture of its own
  (`docs/flow-*.svg`): headless Firefox spent 368% of a core on the old one, 88% on the two new ones. This needs the changed `.github/readme/pill.mjs` in hypr-dotfiles.

## The Esc fix and the README pictures (live since 2026-12-31, 18:23)
- **Esc while the text is on its way:** the end that a cancel causes carries `"cancelled":true` (`update` in `main.rs`); `riverModel.ts` keeps it and `parting` reads it.
  Lab: `drive.py feed` 30 of 30 (with a new check for this), `safety` 7 of 7; `pill.py esc` and `pill.py sent` filmed in the lab's shell: rust and drawn back, against poured out.
- **README pictures:** `docs/pill-*.svg` here, `.github/assets/river.svg` there. Both take the pill's shapes from the shell's own `meanderModel.ts`, through
  `.github/readme/pill.mjs` in hypr-dotfiles, so `figures.py` needs that repository (`DOTFILES`). The large one moves, and stands still with reduced motion.
- hypr-dotfiles said River wasn't public; its pictures and alt texts now name this repository, and the picture of River links to it.
- `.impeccable/review/` (2.7 MB of website screenshots) was left out of the commit.

## Meander, the new pill (live since 2026-12-31, 17:32)
The user dislikes the live pill ("underwhelming") and chose **Meander** from two prototypes; they called it "absolutely perfect", so **the prototype
is the spec**: don't redesign it. They like the website: leave it alone.
- **Built:** commit `569cc26` on branch `meander` of `~/.config`, worktree `~/Projects/config-meander`. Merged into `main` there and live, on the user's yes. Not pushed.
  Code: `ags/widget/river/` (`meanderModel.ts` moves it, `Water.ts` draws it, `River.tsx` is window, clock and place). `src` here didn't change.
- **Video from the lab:** `preview/meander.mp4` (hold, Deepgram, note, press again, say nothing, Esc). Lab: `lab/pill.py`.
- **Back to the old pill:** in `~/.config`, `git revert 569cc26`, `hyprctl reload`, Super+Shift+R.
- **Same as the prototype:** `node prototype/directions/tools/same.mjs` compares every drawn point (22449 frames, all situations, three alignments, reduced motion): no difference.
  One addition: after Esc in hands-free the ring goes with the water. The icons are the shell's own.
- **CPU** (lab, scale 1.5, shell plus Hyprland, % of a core; noisy, about 5 points; the lab's idle itself went from 27 to 4 between runs):

  | | live pill | Meander |
  |---|---|---|
  | speaking | 38-42 | 39-44 |
  | Deepgram and the time | 41-42 | 48 |
  | silence | 29-31 | 22 |

  In silence it draws 30 frames a second, for a note at rest none. Letters drawn once and reused cost the same as text and were blurrier: not used.
  All shapes on one cairo surface: the same cost. **No shader was built:** a flat rectangle at 60 fps against the whole drawing says it could save about 10 points while
  speaking (the shapes) and perhaps some of the path writing; an estimate, not a measurement.
- Lab: don't run `hyprctl reload` in it. That turns its hidden output on again and `grim` hangs.

### Capital "The" in the middle of a sentence (live since 2026-12-30, 21:11)
- The user reported "a certain capital The" when dictating. The engines begin every text with a capital, also when a sentence is continued. `Field::fit` in `typing.rs` now
  lowercases 40 common words after a letter, comma or semicolon on the same line. Names keep theirs, and "A" does too (a grade, a vitamin).
- **Not covered:** apps that don't say what is before the cursor: kitty (so also Claude Code in it) and X11 apps.
- **Open: is that the "The" they meant?** They haven't said if it was a word they spoke, or an extra one, or in which app. AssemblyAI does put a false "The" into live guesses
  after a long pause ("The the was function"); in the final texts searched there was none.
- Tested in the lab: `B/e2e/mid.py` (Electron, Chrome, Zen), `drive.py apps|safety|edge|feed`. The first run had three failures (password field refused; Esc took 549 ms in kitty;
  no caret in Electron). `feed` and `safety` were run again on a quiet machine: all passed, with this build and with the one before. Don't draw figures or build while the lab runs.
- The code before this: commit `9dac293`.

### The test of the whole binary (2026-12-30, evening)
Tools, answers and the tested build: `B/e2e` (`score.py DIR` scores; the build is deleted).
- **100 recordings in a row through `river wav`**, the 11 that went to Deepgram sent again: notations right 83 of 90, and 35 of 39 on the sentences `chem.rs` wasn't built with
  (one synthetic voice for each). The user's 30: 19 of 526 words wrong (3.6%), with no ending lost. Answer: median 271 ms, p90 385.
- **Found: AssemblyAI can go deaf on a kept connection.** Once: no guess and an empty answer to a clear sentence, and the next one lost its start. Sent again, all three were right.
  It came right after the connection's first dictation, before `FRESH` had sent anything, so job 3 isn't the cause and the builds before have it too. No empty answer in about 1100 earlier ones.
  **Fix (`engine.rs`, `empty`):** an empty answer to sound that isn't digital silence closes the connection and goes to Deepgram. Checked with a deaf stand-in. It takes about 4-5 s for 4-5 s
  of speech; when really nothing was said, "No words heard" comes after about 1.9 s. With Deepgram out of reach it is believed at once.
- **Found: text could go into a launcher that opens in the few ms between River's check and the typing** (also in the builds before). `drive.py edge` caught it once. **Fix (`done` in `main.rs`):** the field is
  asked for once more right before typing. With that gap held open for 80 ms: 4 of 6 went into the launcher without the fix, 0 of 6 with it.
- `edge` opened its launcher just as the text came (it takes 2 s to start). It now waits until the launcher is there.
- **All suites passed with this build**, except one check once: `feed`, "password field: a note only". River began to listen, then stopped with the right note; nothing was typed.
  Not seen again in 12 tries each with this and the live build (`pw.py`). `feed` needs a lab of its own: after other suites a window can be left and it stops ("too narrow").
- The user dictating uses up the same 5 connections a minute, and a test can push them to Deepgram: `quiet.sh` waits for a pause.

### Chemistry (`src/chem.rs`, live since 2026-12-30, 19:33)
- **The fault behind it:** AssemblyAI knows formulas, but its final text drops a plus between two of them: "Zn plus CuSO4" -> "Zn CuSO4", "H2 plus O2" -> "H2O2".
  No setting helps (`prompt`, hints, `mode`). The live guesses have it, so `restore` puts it back from the last three with a plus. A lost arrow is found by balancing atoms.
- `write` then makes H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O, SO₄²⁻, [Co(NH₃)₆]³⁺, ΔG = ΔH - TΔS, sp³, 3d⁵ 4s¹, 1.8 × 10⁻¹⁰, 25°C, α-D-glucose. Unicode was my choice, not asked.
- **Two faults that the builds before also have:** live text froze at the first Greek letter (`latin` in `main.rs`), and X11 apps refused a text with any symbol
  (`plain` in `typing.rs` now writes "H2O -> H+").
- **Numbers** (synthetic voices with the fan's noise, notations right): 85 of 90 on the sentences it was built with, 71 of 78 on 24 new ones. Not tested with the user's voice.
  The first set with the live hints, before some later fixes to the code: 73 of 90. 3381 ordinary texts: none changed.
- **34 chemistry names as hints** (`words.new.txt`): they fixed Reimer-Tiemann, 2-methylpropan-2-ol, ozonolysis and others. The user's 30 recordings, words wrong: 25 of 1052 with
  them, 21 of 526 without, in the runs side by side and just before. No worse, within the noise.
- **Still wrong:** a spoken "arrow" or "double arrow" is often misheard ("gives" works), Zn, Pb and NaOH in some accents. Deepgram's chemistry was not looked at.
- Tools in `B`: `pool.py` (send recordings, keep the guesses), `rw.py chem|held FILE` (score), `ord.py` (ordinary texts), `cw.rs` (the module alone: `rustc --edition 2024 -O -o cw cw.rs`).

### Job 3: lost endings when dictating many times in a row (fix live, not proven)
- **What happens:** on a kept connection the final is sometimes the last live guess, word for word, without the end.
- **The old test misleads:** low-01 failed nearly always when it came right after itself. After another recording it was mostly fine. So don't repeat a recording in a test.
  It isn't only short ones: now-14 and now-15 together (15 s) lost 8 of 36 words once in the present way.
- **Didn't help:** new settings between turns or at the end, 400 ms of silence, `Terminate`, a natural pause, two `ForceEndpoint`, no partial turns. Sending the audio again: 6.4 s for 8.8 s
  of speech, and it can fail again.
- **The fix in `engine.rs` (`FRESH`):** on a kept connection, `UpdateConfiguration` plus 200 ms of digital silence just before `ForceEndpoint`. low-01 after itself: 14 of 14 right with 40 or 100 ms.
  now-14 lost its end in 2 of 8 turns with 40 ms and 1 of 9 with 100 ms, so less silence is not safe. 200 ms: 5 of 5, 320 ms: 5 of 5, but the present way also got 5 of 5 there.
  It costs about 20 ms (median 239 against 216 in that run). The engine sends the same hints again; most tests toggled one hint. Check that this is enough.
- **The realistic measurement** (`real.py`: pairs of the user's recordings, never repeated, 4 connections each way): 44 later turns each, 12-20 s long.
  The fault came 0 times in either. Words wrong 2.0% now, 1.4% with the fix; median answer 250 and 268 ms, p90 296 and 329. So it is rare with varied speech, the fix does no harm
  to the words, costs about 18 ms, and whether it helps there isn't shown. The user was told, and it went live.
- **A sure sign of the fault:** the final equals the last guess on a later turn. In 497 older later turns that was so 4 times, 1 or 2 of them real faults.
- **Limits:** `gate.py` in `B` allows 3 new connections in 62 s, because the user dictates meanwhile.

### Lab, with an earlier build (stand-in engine; since repeated, see above)
`harden.py tap|sleep|lock|ime|mic|long`: all ok, with a build from just before `[H⁺]`, `CH₃-CH₂-OH` and `(aq)` were added to `chem.rs`. `cargo test`: 21 of 21 with
the last code. The silent sink was unloaded afterwards: load it again before any lab test.

### The user's terms and maths (live since 2026-12-30, evening)
- `words.txt` had only starter words; 12 of the user's terms were added. Synthetic voices with the fan's noise: 30 -> 36 of 36 terms right. The 30 recordings: the same
  words wrong (2.3% / 1.1%). Not tested with the user's voice saying them. They may send more terms.
- `src/maths.rs` rewrites calculus in the live and the final text: "d(x, y) is equal to x dy plus y dx" -> "d(xy) = xdy + ydx", "dy by dx" -> "dy/dx". Only next to a
  differential, or a d(...) of two letters. 552 transcripts of ordinary sentences stayed as they were. No powers, roots, fractions or trig yet.
- Don't put formulas in `words.txt`: the engine then dropped "plus" and "is equal to". AssemblyAI's `prompt` (context) added nothing over the names.

### Job 1: the README (done, pushed 2026-12-30 as `1b61f42`)
- The user disliked the first version (plain text with two screen recordings). They wanted drawn SVGs for most of the information, guided by impeccable.
- Eight figures in `docs/`, each dark and light, drawn by `docs/draw/figures.py` (its top says how to run it and which fonts it needs), and the README's headings in
  `docs/headings/`, drawn by `docs/draw/headers.py`. The numbers in the figures are written by hand: change them there, in the alt text and in the README together.
- Labels are small on a phone. There is still no licence: ask the user before adding one.
- **Found on the way, in the code, not tested or fixed (X11 apps only):** River can't recognise a password field there and types into it; with no text field in
  focus the keys can act as shortcuts; `us_key` in `typing.rs` assumes a US layout. The README says so; `PLAN.md` doesn't.

### Job 2: speed (live since 2026-12-30, 17:20, after the user saw the numbers)
- **What changed:** the tail ends as soon as the room has been quiet for 120 ms, counting from before the release (`Room` in `mic.rs`); 220 ms is still the most.
  It compares with the quietest 100 ms of the last 10 s, in the whole sound and in the high sounds alone (a final "s" or "t" under the fan). In doubt: the whole tail.
  The log now says how much of the time was listening. `river tail FILE MS...` prints the tail for a release at that moment, offline.
- **Release to answer** (simulated, 30 recordings, key click mixed in): released 120-200 ms after the last word 0.45 -> 0.23 s; 50 ms after it or sooner still about 0.44 s,
  because the key's click hides the quiet. Live before the change: 7 dictations, median 420 ms. How early the user lets go isn't known; the log will show it.
- **Accuracy:** 90 releases: words wrong 2.7% old, 3.0% new. The 8 sentences that waver, 12 times each: 7.8% old, 5.9% new; last word wrong 39 and 34 of 96. No worse.
  A cut inside the last word gets it wrong in about 30%, from its end on in about 7%, the same up to 220 ms. Adding 0.2 s of room noise didn't clearly help; left out.
- **The other 0.2 s** is AssemblyAI's: 0.10-0.15 s of it is the way to the EU server and back. Not ours to shorten.
- **Found, not fixed (also in the live build):** on a reused connection (more than 4 dictations in a minute) AssemblyAI sometimes returns its last live guess as the final text
  and loses the end. Nearly every time with low-01, the longest recording, when the guess came less than 0.4 s before the end; once in about 490
  later turns with the others (now-14). Never in 34 first turns on a new connection. `vad_threshold` doesn't help.
- Tests: `cargo test`, `drive.py feed|safety|apps|edge`, `harden.py tap|mic|sleep|long|ime|lock` passed. `harden.py net` was not run (`engine.rs` is unchanged).
- AssemblyAI also limits connections at the same time: the 12th was refused.
- **Real use** (9 dictations, 2026-12-30): median 232 ms after the release; 168-261 ms eight times, 382 ms once with the whole tail. The user: "it's perfect".
  The README's timing figure, its text and `PLAN.md` have these numbers. The accuracy figures are still those of 12-29.

Dropped by the user on 2026-12-30: trying a real sleep and wake (too tedious; only a faked clock was tested), and the question about the first four tries that heard
nothing (they don't remember). The laptop has no mute key.

## The bad build (live from 2026-12-29 22:48 to 2026-12-30 15:48)
- The user ran the command given for going live 16 s before the turn splitting was taken out of `src`. That build ended the turn about every 20 s and lost words
  there: 5.1% wrong in 3.5 min instead of 1.5%, 9.8% with a 9 s outage. The build is deleted.
- Only run `cargo build --release` here to go live: the service runs `target/release/river`. For tests use another `CARGO_TARGET_DIR`.
- `python3 ~/.claude/jobs/3118331b/tmp/s5/splits.py` [BUILD]... shows if a build splits, by default the live one (half a minute, nothing is sent or played). More than one time in the list: it splits.

The pill went live on 2026-12-29, the polished one (commit `d841720`) on 2026-12-30: branch `river` is merged into `main` of `~/.config`
(pushed on 2026-12-30; the worktree `~/Projects/config-river` still exists), and the shell and River were restarted.

## Live since 2026-12-29
- The user tried it with the real key and mic: "It works!" They asked for it to start at login.
- `~/.config/systemd/user/river.service` (a copy of `river.service` here) is enabled. The Right Alt line is in `~/.config/hypr/conf/binds.lua`.
- It runs `target/release/river`: after a rebuild, `systemctl --user restart river`. Never `cargo clean` without rebuilding. Log: `journalctl --user -u river -o cat`.
- Before lab tests nothing has to stop: the lab has its own compositor.
- `river level` measures the real mic; nothing is kept or sent. A tap turns on hands-free, which is easy to do by accident while testing.

## Agreed
AssemblyAI is the default, Deepgram the automatic backup, ElevenLabs is dropped. Right Alt is the talk key: hold, or tap for hands-free.
English only. Speech may go to these two. The pill goes on a separate branch of `~/.config`; the user restarts the live shell.

## The service (`src`, one process, no async)
- `main.rs`: main loop and the rules (tap, tail, 30 s quiet stop, where the text may go). Several dictations can be in flight; the oldest types first.
- `engine.rs`: one thread, dictations in order. Keeps the audio and replays it to Deepgram from the last finished sentence.
  Skips AssemblyAI for a while after a failure. At 4 new connections in a minute it keeps the open one until that eases (billed meanwhile).
- `typing.rs`: input method, shortcuts, simulated keys. `mic.rs`: PipeWire. `hypr.rs`: focused window, Esc bind, word hints (`words.txt`, plus project and branch).
- `pill.rs`: the feed to the shell, JSON lines over `$XDG_RUNTIME_DIR/river-pill.sock` (messages listed at its top). The shell listens, River
  connects at a key press. Nobody there: the same short notes come as notifications. It never waits for the shell. The log has timings and
  errors, never the text.
- `Typing::cursor` finds the text cursor on screen, every 150 ms while dictating (1.6 ms each time).
- `river wav FILE [SPEED]` sends a recording through the engines. `RIVER_ASSEMBLYAI_URL=ws://127.0.0.1:1/` forces the backup.

## Learned in step 3
- Deepgram: end with `CloseStream`, not `Finalize`. When it is behind, `Finalize` answers for the first bit only and the rest is lost.
  A backlog takes it about 0.7 s per second of speech.
- AssemblyAI handled a backlog correctly. Connecting takes 0.5-1.1 s. Audio is counted from the connection, so a hold of 2 s bills 2 s.
- Chrome, Electron and Zen report the text before the cursor one commit late. It is right once live text shows, so spacing is decided then.
- AssemblyAI's first live guesses can be in Russian or Hindi script (low-17 does it every time); the final text was fine. River doesn't show those:
  a Hindi vowel sign once stayed behind in Electron.
- If AssemblyAI never says a word, River asks Deepgram before deciding nothing was said. On a slow line (3.9 s to connect) that lost speech before.
- `wtype` typed garbage into X11 apps. River now uses the user's own layout on a virtual keyboard; every printable character came out right.
- Hyprland's active window stays the same under a launcher. River compares the layers that can take the keyboard (`hyprctl repl`).

## Tests
- `cargo test --release`. In the lab: `lab/drive.py feed|apps|safety|edge`, with the lab at scale 1 and its shell stopped (they check the notifications; `feed` plays the shell).
  `RIVER_BIN` picks another binary. It needs `dock-lab/start.sh`, the bind above (in the lab),
  `pactl load-module module-null-sink sink_name=river_test`, and a folder `RP_TMP` with `short.wav` (now-11, 0.6-2.6 s) and `bin/`:
  a `secret-tool` that uses the real D-Bus, and a `notify-send` that appends to `$RP_TMP/notes`.
- Leave a minute between suites, or AssemblyAI's connection limit makes Deepgram answer (still a valid run).
- `wtype` can't trigger the Right Alt bind, and its first key counts as Esc; the probe's keyboard (`probe keys` with `PROBE_ONLY_KEYBOARD=1`) can.

- Last run: all suites passed. Idle: 0% CPU, 16 MB, mic closed 2 minutes after use (0.6% CPU until then).

## Step 4: the pill (built 2026-12-29)
- In the shell: `river.pill` and `svc.river` in `FEATURE_MAP.md`. `widget/river/riverModel.ts` has the logic (level, places, states), with tests.
  `prototype/` stays as the visual reference. The user's choices: level River, home Bottom, moving Fade.
- `lab/pill.py SCENE` plays any state into the lab's shell without speaking; `all DIR` captures each one.
- Differs from the prototype: it fades in over 320 ms and out over 200 (Hyprland's one speed for all layers; the blur can't fade otherwise),
  so a move takes 0.2 s plus the new fade. It jumps with the dock instead of gliding, like the volume display.
- Measured in the lab: on screen 11-15 ms after the key press, also the first time (the window is prepared 2 s after the shell starts; before
  that the first took 157 ms). While someone speaks: shell about 14% of a core (3% is its idle), Hyprland 8%, GPU 15%. Silence: 6% and 1%.
- Not known to the pill: other apps' own menus (Hyprland doesn't tell). kitty reports its caret where the live text begins.
- While River looks for the text cursor, its invisible popup can take the pointer for a moment. It is 1 px thin now; when it was as wide as the
  screen, 1 click in about 400 was lost at 15 times the normal rate.

## Step 5: hardening (live)
To put a new `src` live: `cargo build --release && systemctl --user restart river`. The code before 2026-12-30 is in `s5/before-dec30` (`s5` is
`~/.claude/jobs/3118331b/tmp/s5`, gone if that job is deleted).
- **Network (changed 2026-12-30, `engine.rs`):** `DEAD` is gone. When nothing sent is confirmed for 2 s (`STUCK`), River tries a second connection to the same
  server. If that gets through and the old one still doesn't 2 s later, the old one is dead and AssemblyAI is tried once more. If neither does,
  the network is gone and River waits for it, because starting again sends the whole dictation once more. The kernel resends every second
  (`TCP_RTO_MAX_MS`, Linux 6.15), and little audio waits inside the connection (`UNSENT`). The pill says "Still listening" after 4 s. River gives up
  after 25 s while listening, 10 s after the release. If it gives up, the words heard so far are copied.
- **New messages to the pill (2026-12-30):** `stop` at the key that ends the listening, `words` in `stop` and `wait`, `empty` in the note "No words heard".
  Listed at the top of `src/pill.rs`. Old and new versions of River and the pill are meant to work together.
- **Tap that ended by itself:** solved. River took the time when it read the key, so a tap read late looked like a hold. It now uses the compositor's time.
- **Locked screen:** stops listening, types nothing, copies the text. The key does nothing while locked.
- **Sleep:** stops listening on waking and doesn't reuse old connections. Only tested with a faked clock (`lab/sleep.c`).
- **Mic:** muting halfway shows after 1 s; no audio at all for 2 s stops it. If PipeWire goes away, the text is finished before River restarts.
  An unplugged mic with no other one gives digital silence, not "no audio", so River says "The mic is muted" then too.
- **Another input method (IBus):** River waits for it to stop, says so once, and then works, instead of restarting every 2 s.
- **Long dictation (3.5 min):** words wrong: old build 1.5%, also with a 9 s outage at 170 s (its connection survived that); Deepgram alone 10%.
  Ending AssemblyAI's turn at a pause every 20 s was tried and taken out: it lost the words at each join (5.1%).
- Without the splitting (1 minute, AssemblyAI): 1.4% wrong, and the same words with a 9 s outage at 40 s. So the lost sentence came from the splitting.
- **Outages, settled 2026-12-30** (one minute of speech; text after the release, words wrong):

  | What happens | Build of 12-29 without splitting | Now |
  |---|---|---|
  | 9 s outage at 40 s | 23 s, 1.4% | 0.6 s, 1.4% (v1) |
  | 15 s outage at 40 s | 44 s, 16.4% (Deepgram) | 4.0 s, 1.4% (v2) |
  | gone from 60 to 68 s, over the release | not measured | 5.8 s, 1.4% (v2) |
  | only the connection dies at 58 s | 51 s, 16.4% (Deepgram) | 42 s, 1.4% (v1) |
  | 3.5 min, 9 s outage at 170 s | not measured | 0.3 s, 1.5% (v1) |

  v2 is `src` as it was then (both builds are deleted). v1 is 11 minutes older and gave up by itself after 13 s without the network; its runs were not repeated with v2.
  The 42 s are the price of sending a minute again: AssemblyAI takes about 0.7 s for each second.

### Tests (2026-12-30, all passed)
- To run them: load the silent sink, then `s5/lab.sh "drive apps" "harden sleep"...` takes the lab, runs the suites and stops it. `RIVER_BIN` picks the binary; its
  file has to be called `river`. `GAP=5` is enough between suites with the stand-in engine (`harden.py` except `net`). `s5/one.sh` runs one recording with an outage.
- With v2: `drive.py apps|safety|edge|feed`, `harden.py net|long|sleep|tap|ime|lock`. With the live build (v2 plus `words` in `stop`): `drive.py feed`,
  `harden.py mic|sleep`, `cargo test`.
- The four failures of `harden.py mic` were the test's: `set-mute` does nothing to a virtual mic, and the stand-in engine heard words in silence.
- **The tests once played the user's recordings out loud** (2026-12-29): the sink `river_test` wasn't loaded, so `pw-play` used the speakers and River
  heard the speakers or the room, and `safety` sent that to AssemblyAI. `drive.py` now refuses to start without the sink. Never remove that check.

## Polishing the pill (live since 2026-12-30)
The user found the pill "not very smooth or polished". Their two complaints:
- **It appears** without feeling connected to Right Alt: "there's just something that it misses".
- **Hands-free stopped without saying anything**: "the way it stops and goes away is just unsatisfactory".
What changed:
- **At the key:** the rim lights up in the first frame and dies down, and the pill opens from a small bead to its full width.
- **Nothing said:** it closes at the second tap, and "No words heard" isn't shown. If words come after all, it comes back. "Nothing said" is judged by the
  loudness of the voice (`voiced` in `riverModel.ts`), so a very quiet voice could be taken for silence. Checked with the user's 30 recordings: all
  count as speech, also 20 dB quieter, and the fan alone never does. A single word of 0.2-0.3 s is missed in 1 of 4; the text is still typed.
- **The end:** it closes back into a bead in 160 ms before Hyprland fades it. After the key the river flows out. Widths glide instead of jumping.
- `DESIGN.md` and `FEATURE_MAP.md` are updated. Hyprland's rules are not touched.
Checked: 623 of 623 shell tests; the "bedtime" note is drawn with a real icon (a moon). By the subagent, in the lab: fine over a fullscreen window and in both corners; CPU about the same as before
(speaking 28-29% against 28% in the lab, silence 19-20% against 19%).
- Reviewed on 2026-12-30: the diff, the move to the top, and animations off (then it appears and goes at once).
- Tools and recordings: `~/.claude/jobs/3118331b/tmp/ui`: `before/`, `after/` (new messages), `after/today/` (messages of the live River), `keys.py FLOW [--new]`
  plays a flow, `rec.sh` records it, `scratch/` has `sheet.py`, `fs.py`, `move.py` and `cpu.sh` (its `S=` path is gone).
- Keep: level River, home Bottom, moving Fade. Nothing goes live before the user has seen it. No audio in these tests.
- The user's real shell crashed once during this work (gjs, 07:52:36, a second after the lab was stopped) and restarted by itself. The trace ends in
  `libastal-hyprland` telling the shell that a window changed, so probably the lab's window closing. It did not happen again in 5 lab runs.

## Step 2 result (`bench`, 30 recordings of the user, fan running)
Words wrong at 100% / 46% mic level: AssemblyAI 3.5 / 2.8%, Deepgram 15.0 / 12.3%. `python3 bench/score.py -v` lists every error.

## Keys
In the keyring: `secret-tool lookup service river engine <assemblyai|deepgram>`. Never print them.

## Don't
- Auto mode blocked running a downloaded noise-filter binary (DeepFilterNet); don't retry it without the user's OK.
- `bench/recordings` is the user's voice: git-ignored, never commit it. River has its own repo, `aaraadhyahaha/river` on GitHub, since 2026-12-30. It is public.
