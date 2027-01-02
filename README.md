<p align="center"><img src="logo/mark.svg" width="112" alt="River's logo: a river that winds and straightens into a line under a text cursor"></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.svg">
  <img src="docs/hero-light.svg" width="100%" alt="River: push-to-talk dictation for Hyprland. Hold Right Alt and speak; it types at your cursor. A winding river carries the voice in from the left and straightens into the line under the words being typed.">
</picture>

River types what you say into the app you are using. **Your speech is recognised in the cloud**, by AssemblyAI or Deepgram; there is no offline mode.

[Usage](#usage) · [Maths and chemistry](#maths-and-chemistry) · [Privacy and cost](#privacy-and-cost) · [Text output](#text-output) · [Installation](#installation) · [Speed and accuracy](#speed-and-accuracy) · [Limitations](#limitations)

<h2><a name="usage"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/usage-dark.svg"><img
  src="docs/headings/usage-light.svg" alt="Usage"></picture></h2>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/gestures-dark.svg">
  <img src="docs/gestures-light.svg" width="100%" alt="Hold Right Alt to talk and let go to finish: the text is typed at the cursor. Tap Right Alt to talk hands-free, and tap again to finish or stay silent for 30 seconds. Press Esc and nothing is typed.">
</picture>

A live draft appears underlined at your cursor while you speak, and the final text replaces it. River never presses Enter, and it takes over Esc only while you dictate. Tested in Chrome, Zen, kitty and Electron 45.

<h2><a name="maths-and-chemistry"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/maths-and-chemistry-dark.svg"><img
  src="docs/headings/maths-and-chemistry-light.svg" alt="Maths and chemistry"></picture></h2>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/notation-dark.svg">
  <img src="docs/notation-light.svg" width="100%" alt="Say it in words and River types the notation. &quot;d of x y is equal to x d y plus y d x&quot; becomes d(xy) = xdy + ydx. &quot;d y by d x&quot; becomes dy/dx. &quot;two H two plus O two gives two H two O&quot; becomes 2H₂ + O₂ → 2H₂O. &quot;C r two O seven two minus&quot; becomes Cr₂O₇²⁻. &quot;delta G naught equals minus n F E naught cell&quot; becomes ΔG° = -nFE°cell. &quot;one point eight into ten to the power minus ten&quot; becomes 1.8 × 10⁻¹⁰.">
</picture>

Say "gives" for the arrow, because the engine often mishears "arrow". "Double arrow" writes ⇌ when it is heard right. Orbitals work too: "s p three" becomes sp³, and "three d five four s one" becomes 3d⁵ 4s¹.

Names that only look like formulas, such as S3, F5 or an h2 heading, stay as they are unless there is other chemistry around them. X11 apps get plain keys instead, such as `H2O -> H+`.

<h2><a name="privacy-and-cost"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/privacy-and-cost-dark.svg"><img
  src="docs/headings/privacy-and-cost-light.svg" alt="Privacy and cost"></picture></h2>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/route-dark.svg">
  <img src="docs/route-light.svg" width="100%" alt="Your voice, only while you dictate, goes to AssemblyAI's EU server, which costs $0.30 for each hour connected with the first $50 free. When AssemblyAI fails it goes to Deepgram, which has its own $200 of free credit. The words in words.txt, and the project and branch of a focused terminal, go along as hints. The finished text comes back to your cursor.">
</picture>

- **Cost:** the $50 lasts about 11 months at 30 minutes a day. Prices are from when this was written, so check the current ones. River never buys credit. Near AssemblyAI's limit of 5 new connections a minute it keeps one open until that eases, and that time is billed.
- **Training:** AssemblyAI's documentation says audio sent to its EU server isn't used for training. River asks Deepgram to leave yours out too (`mip_opt_out`).
- **Never sent:** window titles. The log holds timings and errors, never your text.
- **Microphone:** it stays open for 2 minutes after you dictate, because a cold one needs about 0.2 s to reach full level. River throws that audio away, but a mic-in-use light will stay on.

<h2><a name="text-output"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/text-output-dark.svg"><img
  src="docs/headings/text-output-light.svg" alt="Text output"></picture></h2>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/delta-dark.svg">
  <img src="docs/delta-light.svg" width="100%" alt="Typed at your cursor: in a text field, with a live draft as you speak, or in an X11 app once you let go. Copied to the clipboard: when you switched to another window or launcher, the window has no text field in focus, the screen is locked, or the network gave out, in which case you get what was heard so far. Nothing is typed: in a password field, where River won't start, or when you pressed Esc.">
</picture>

X11 apps are the exception. River can't tell whether one has a text field in focus, or whether that field is for a password. So **don't dictate into an X11 password field**, and click into a text field first: otherwise the keys River presses can act as shortcuts.

<h2><a name="installation"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/installation-dark.svg"><img
  src="docs/headings/installation-light.svg" alt="Installation"></picture></h2>

<h3><a name="requirements"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/requirements-dark.svg"><img
  src="docs/headings/requirements-light.svg" alt="Requirements"></picture></h3>

- **Hyprland with a Lua config.** River adds and removes its Esc bind through Lua. Tested with Hyprland 0.57.2.
- **PipeWire** (tested with 1.6.12).
- **A keyring** that `secret-tool` can use (tested with GNOME Keyring).
- **`wl-copy` and `notify-send`**, from wl-clipboard and libnotify.
- **API keys:** one from AssemblyAI, and one from Deepgram for the backup.
- **To build:** Rust (tested with 1.99), a C compiler and linker, clang, pkg-config, and the PipeWire and OpenSSL development files.
- **No other input method** running, such as IBus or Fcitx.

River is tested on Arch Linux, where these packages cover the build and the tools (the keyring is separate):

```sh
sudo pacman -S --needed base-devel rustup clang libpipewire openssl \
  libsecret wl-clipboard libnotify
rustup default stable
```

<h3><a name="1-build"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/1-build-dark.svg"><img
  src="docs/headings/1-build-light.svg" alt="1. Build"></picture></h3>

```sh
git clone https://github.com/aaraadhyahaha/river ~/Projects/river
cd ~/Projects/river
cargo build --release
```

Keep the source folder after building: the binary reads `words.txt` from there. If you clone somewhere other than `~/Projects/river`, change both paths in [`river.service`](river.service) in step 4.

Edit `words.txt` to hold the names and terms you say often, one per line. The file in the repo is only a starting list. Changes apply from your next dictation, with no rebuild. River sends at most 100 entries of up to 50 characters. Leave out common words and formulas: they cause mistakes.

<h3><a name="2-store-the-api-keys"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/2-store-the-api-keys-dark.svg"><img
  src="docs/headings/2-store-the-api-keys-light.svg" alt="2. Store the API keys"></picture></h3>

Each command asks for the key and saves it in your keyring.

```sh
secret-tool store --label="River AssemblyAI" service river engine assemblyai
secret-tool store --label="River Deepgram" service river engine deepgram
```

<h3><a name="3-set-the-keybind"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/3-set-the-keybind-dark.svg"><img
  src="docs/headings/3-set-the-keybind-light.svg" alt="3. Set the keybind"></picture></h3>

Add this to your Hyprland Lua config and reload it:

```lua
hl.bind("Alt_R", hl.dsp.global("river:talk"), { ignore_mods = true })
```

To talk with a different key, change `Alt_R`.

<h3><a name="4-start-the-service"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/4-start-the-service-dark.svg"><img
  src="docs/headings/4-start-the-service-light.svg" alt="4. Start the service"></picture></h3>

```sh
mkdir -p ~/.config/systemd/user
cp river.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now river
journalctl --user -u river -o cat    # should say "ready"
```

The service starts with `graphical-session.target`. If it doesn't start, check that your session activates that target: `systemctl --user is-active graphical-session.target`.

To check the microphone, run `target/release/river level`. It measures for 5 seconds and keeps and sends nothing.

After changing the code, run `cargo build --release && systemctl --user restart river`.

<h2><a name="status-pill"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/status-pill-dark.svg"><img
  src="docs/headings/status-pill-light.svg" alt="Status pill"></picture></h2>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/flow-dark.svg">
  <img src="docs/flow-light.svg" width="100%" alt="The pill while it listens, a short stretch of river: a white line winds with your voice, over coloured courses that show where it was a moment ago.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pill-dark.svg">
  <img src="docs/pill-light.svg" width="100%" alt="The pill's other states. Hands-free: a ring at its source, and the time riding on the water. On the backup: the line turns ochre and carries the name Deepgram. The text on its way: the water runs straight. Notes in a still pool: You switched windows. Text copied, over a white line, and The mic is muted, over a broken red one. Esc: the river turns rust and draws back.">
</picture>

The pill shows that River is listening and tells you when something needs attention. Clicks pass through it, and it moves out of the way of your cursor. It isn't in this repository: it belongs to the AGS shell in [hypr-dotfiles](https://github.com/aaraadhyahaha/hypr-dotfiles/tree/main/ags/widget/river).

Without that shell you get the same notes as ordinary notifications. To build your own, listen on the socket described at the top of [`src/pill.rs`](src/pill.rs).

<h2><a name="speed-and-accuracy"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/speed-and-accuracy-dark.svg"><img
  src="docs/headings/speed-and-accuracy-light.svg" alt="Speed and accuracy"></picture></h2>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/timing-dark.svg">
  <img src="docs/timing-light.svg" width="100%" alt="If you pause before you let go, only AssemblyAI's answer is left to wait for: the text was there after 0.17 to 0.26 seconds in 8 of 9 real dictations. If you're still on the last word, River first listens on for up to 0.22 seconds so it isn't cut off: 0.38 seconds in 1 of 9.">
</picture>

Half of these nine dictations had their text within 0.23 seconds. More than half of that was the trip to AssemblyAI's EU server and back, so your times depend on how far away you are.

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/accuracy-dark.svg">
  <img src="docs/accuracy-light.svg" width="100%" alt="Each dash is a word, and the wrong ones are marked. AssemblyAI: 3.5% of words wrong, or 7 in 200; 2.8% with the mic turned down to 46%. Deepgram, the backup: 15.0% wrong, or 30 in 200; 12.3% with the mic turned down to 46%.">
</picture>

Each dash is one word in 200, and the marked ones came out wrong. Which ones are marked is only an illustration. The shares come from 30 recordings of one speaker with a fan running, so expect different numbers with your voice.

At rest River used 0% CPU and 16 MB of memory, and 0.6% CPU while the mic was still open.

<h2><a name="error-handling"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/error-handling-dark.svg"><img
  src="docs/headings/error-handling-light.svg" alt="Error handling"></picture></h2>

- **The network drops.** River keeps listening and retries. It gives up after 25 seconds while you talk, or 10 seconds after you let go, and copies what it had heard.
- **AssemblyAI fails.** Deepgram takes over, and River sends it what you already said.
- **The mic is muted or goes silent.** River tells you. If no audio arrives for 2 seconds, it stops.
- **The computer slept.** River stops listening when it wakes. This has only been tested with a simulated clock.
- **IBus or Fcitx is running.** River says so once, waits for it to stop, and then works.

<h2><a name="commands"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/commands-dark.svg"><img
  src="docs/headings/commands-light.svg" alt="Commands"></picture></h2>

| Command | What it does |
|---|---|
| `river` | Runs the service. |
| `river wav FILE [SPEED]` | Sends a 16 kHz, 16-bit mono WAV file through the engines and prints the result. Speed 1 is real time. This uses credit. |
| `river type TEXT` | Types `TEXT` into the focused window the way X11 apps get it. Stop the service first: only one input method can run. |
| `river level` | Measures the microphone for 5 seconds. Nothing is kept or sent. |
| `river cleanup` | Gives Esc back if the service was killed while dictating. The service file runs this for you. |

The binary is `target/release/river`; nothing puts it on your `PATH`.

<h2><a name="development"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/development-dark.svg"><img
  src="docs/headings/development-light.svg" alt="Development"></picture></h2>

`cargo test --release` runs the unit tests. If the service runs from `target/release`, set `CARGO_TARGET_DIR` to another folder for test builds.

River is one Rust process: PipeWire for the audio, a WebSocket to the engine, and a Wayland input method for the typing. [`lab/`](lab) has end-to-end tests that need a separate test compositor, which isn't included. [`bench/`](bench) compares the engines, without the voice recordings. [`docs/draw/`](docs/draw) draws the pictures on this page.

<h2><a name="limitations"></a><picture><source
  media="(prefers-color-scheme: dark)" srcset="docs/headings/limitations-dark.svg"><img
  src="docs/headings/limitations-light.svg" alt="Limitations"></picture></h2>

- English only.
- No offline mode.
- Hyprland only, with a Lua config.
- X11 apps get no live draft, only the finished text as simulated key presses. These assume a US keyboard layout; with another layout, characters can come out wrong. If the text has a character that isn't on a US keyboard, it is copied instead.
- In X11 apps River can't see text fields. It can't tell a password field apart, so don't dictate into one, and with no text field focused the key presses can act as shortcuts.
- It can't run beside another input method (IBus, Fcitx).
