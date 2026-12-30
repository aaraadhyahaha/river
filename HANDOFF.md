# River: handoff (2026-12-30)

System-wide push-to-talk dictation for this Hyprland laptop. The plan is `PLAN.md`. Steps 1 to 5 and the polished pill are **live since
2026-12-30, 16:04**. The user saw the before/after video (`preview/pill-before-after.mp4`), liked it and asked for it to go live.
The live binary is the current `src`. The one before (step 4) is `target/river.step4`.

**Next, in this order. The user clears the conversation between the two (agreed 2026-12-30).**

### Job 1: a README for GitHub
- The user asked for a **Sonnet subagent** (Agent tool, `model: "sonnet"`) that writes a professional `README.md`, guided by the impeccable plugin (skill
  `impeccable:impeccable`). Review what it writes, show the user, and push once they are happy.
- Give it the facts: `PLAN.md` (how it works, the engines, accuracy, cost), this file, `src/main.rs` (the commands), `river.service`, `words.txt`. Every claim and
  number has to come from there. The keys live in the keyring: `secret-tool store` with `service river engine assemblyai|deepgram`.
- The pill is in the public `hypr-dotfiles` (`ags/widget/river`), and so is the Right Alt bind (`hypr/conf/binds.lua`). Without that shell River uses notifications.
- For pictures: `preview/pill-before-after.mp4`, or play any state in the lab with `lab/pill.py`. GitHub doesn't play an mp4 from the repo inside a README; a GIF or
  WebP works. Nothing from `bench/recordings`.
- There is no licence. Ask the user before adding one. The repo is private.

### Job 2: speed
- **Now:** the text comes 0.40-0.45 s after the release (three real dictations, 2026-12-30). The plan's target is about 0.3 s.
- **Where it goes:** 0.22 s is `TAIL` (`src/main.rs`: it keeps listening so the last word isn't cut), and about 0.2 s is AssemblyAI's answer after the audio ends.
- **Ideas, none tried:** end the tail early when it is already quiet (`mic.rs` knows the loudness every 20 ms, but the fan is only about 11 dB below the voice, so
  compare with the room's level, as `meter` in the shell's `riverModel.ts` does); ask for the final text before the tail is over and ask again if speech followed;
  see where the 0.2 s goes (`river wav FILE` prints the time after the end).
- **Must not get worse:** words wrong (3.5% / 2.8%, `bench/score.py`), above all the last word. Measure that first, with recordings cut at the moment of release.
  The recordings are 20 plus 10 sentences and end with silence, so a release right on the last word has to be simulated.
- Afterwards run `drive.py feed|apps|safety|edge` and `harden.py tap|mic|long`. The pill counts on `TAIL` too: `const TAIL` in `riverModel.ts`.
- The user sees the numbers before it goes live.

Dropped by the user on 2026-12-30: trying a real sleep and wake (too tedious; only a faked clock was tested), and the question about the first four tries that heard
nothing (they don't remember). The laptop has no mute key.

## The bad build (live from 2026-12-29 22:48 to 2026-12-30 15:48)
- The user ran the command given for going live 16 s before the turn splitting was taken out of `src`. That build ended the turn about every 20 s and lost words
  there: 5.1% wrong in 3.5 min instead of 1.5%, 9.8% with a 9 s outage. Kept as `s5/bin/river.bad-dec29`; never put it back.
- Only run `cargo build --release` here to go live: the service runs `target/release/river`. For tests use another `CARGO_TARGET_DIR`.
- `python3 ~/.claude/jobs/3118331b/tmp/s5/splits.py` shows which builds split (half a minute, nothing is sent or played). More than one time in the list: it splits.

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

  v2 (`s5/bin/v2`) is `src` as it is. v1 is 11 minutes older and gave up by itself after 13 s without the network; its runs were not repeated with v2.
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
- `bench/recordings` is the user's voice: git-ignored, never commit it. River has its own private repo: `aaraadhyahaha/river` on GitHub (since 2026-12-30).
