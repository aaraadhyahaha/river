//! River: hold Right Alt, speak, and the words are typed where the cursor is.
//!
//!   river            the service
//!   river wav FILE... [SPEED]   sends 16 kHz mono recordings through the engines, to test them (speed 1 is speaking speed)
//!   river tail FILE MS...    how long it would listen after a release at each of these times in a recording; nothing is sent
//!   river type TEXT  presses the keys for TEXT in the focused window, the way X11 apps get it
//!   river level      measures the microphone for 5 seconds; nothing is kept or sent
//!   river cleanup    gives Esc back, in case the service was killed while dictating
mod chem;
mod clock;
mod engine;
mod hypr;
mod maths;
mod mic;
mod pill;
mod radio;
mod typing;

use anyhow::Result;
use engine::{Cmd, Engine, Out};
use pill::Pill;
use serde_json::{Value, json};
use std::collections::VecDeque;
use std::io::Write;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};
use typing::{Key, Typing};

/// A shorter press is a tap: hands-free until the next press.
const TAP: Duration = Duration::from_millis(300);
/// Keeps listening up to this long after the release, so the last word isn't cut. Shorter when that is already over (`mic::Room`).
const TAIL: Duration = Duration::from_millis(220);
/// How often to look if it is.
const TAIL_LOOK: Duration = Duration::from_millis(10);
/// Stops by itself after this long without new words: a forgotten session would keep sending the room to the cloud.
const QUIET: Duration = Duration::from_secs(30);
/// Time for an app to answer the first live text.
const APP_REPLY: Duration = Duration::from_millis(30);
/// How long the mic stays awake after use.
const MIC_AWAKE: Duration = Duration::from_secs(120);
/// How often the pill hears where the cursor, the window and the pointer are.
const LOOK: Duration = Duration::from_millis(150);
/// A muted mic is told apart from one that is still waking up after this long.
const MUTED: Duration = Duration::from_millis(300);
/// Samples of digital silence that mean a muted mic: from the start, and once there was sound (a filter can make some too).
const MUTED_SAMPLES: [u32; 2] = [3200, 16000];
/// No audio at all for this long: the mic is gone.
const NO_SOUND: Duration = Duration::from_secs(2);
/// How often to look if the other input method is gone.
const TAKEN: Duration = Duration::from_secs(5);

#[derive(PartialEq, Clone, Copy)]
enum Phase { Listening, Tail(Instant), Waiting }

struct Dictation {
    id: u64,
    window: hypr::Window,
    /// which focused field it started in, and what else could take the keyboard then
    turn: u32,
    layers: String,
    phase: Phase,
    down: Instant,
    hands_free: bool,
    released: Instant,
    /// how long it listened after that
    tail: Duration,
    heard: Instant,
    /// its live text is on screen
    shown: bool,
    /// Deepgram does it
    backup: bool,
    /// nothing but digital silence so far
    muted: bool,
    /// how many samples there were, and since when
    samples: (u32, Instant),
    /// the user was told why there may be no text
    told: bool,
    /// a key ended the listening
    stopped: bool,
    /// an engine has heard words
    words: bool,
}

impl Dictation {
    /// The keyboard still goes where it went at the start.
    fn in_place(&self, field: &typing::Field) -> bool {
        hypr::focused().is_some_and(|w| w.address == self.window.address && !w.locked)
            && ((field.active && field.turn == self.turn) || hypr::keyboard_layers() == self.layers)
    }
}

struct River {
    typing: Typing,
    engine: mpsc::Sender<Cmd>,
    cancelled: Arc<AtomicU64>,
    mic: mic::Mic,
    mic_until: Option<Instant>,
    /// oldest first: one can still be waiting for its text while the next is being spoken
    all: VecDeque<Dictation>,
    last_id: u64,
    pill: Arc<Pill>,
    look_at: Instant,
    /// `clock::slept` the last time
    slept: Duration,
    /// the mic can't be used any more: River starts again when the last text is typed
    broken: Option<String>,
}

/// For when no shell is there to show the pill.
fn notify(msg: &str) {
    let msg = msg.to_string();
    std::thread::spawn(move || std::process::Command::new("notify-send").args(["-a", "River", "-t", "5000", "River", &msg]).status());
}

fn pipe_to(cmd: &[&str], text: &str) -> bool {
    let run = || -> std::io::Result<bool> {
        let mut c = std::process::Command::new(cmd[0]).args(&cmd[1..]).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
        c.stdin.take().unwrap().write_all(text.as_bytes())?;
        Ok(c.wait()?.success())
    };
    run().unwrap_or(false)
}

/// Never a line break: it could send a message or run a command.
fn one_line(text: &str) -> String {
    text.split(|c: char| c.is_whitespace() || c.is_control()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
}

/// What is typed: one line, with formulas in their own notation.
fn written(text: &str) -> String {
    maths::write(&chem::write(&one_line(text)))
}

/// AssemblyAI's first guesses can be in another script ("дальше."). Its final text was fine each time.
/// Such live text must not be shown: a Hindi vowel sign joined the letter before it and stayed in the field.
/// A Greek letter by itself is a symbol (ΔH, α-D-glucose), two in a row are a word.
fn latin(text: &str) -> bool {
    let greek = |c: char| ('\u{370}'..'\u{400}').contains(&c);
    let mut before = ' ';
    text.chars().all(|c| {
        let ok = c < '\u{250}' || ('\u{2000}'..'\u{2c00}').contains(&c) || greek(c) && !greek(before);
        before = c;
        ok
    })
}

/// What a failure means for the user. The log has the engine's own words.
fn failure(why: &str) -> &'static str {
    if why.contains("no connection") { "No internet" } else if why.contains("connection") || why.contains("in time") { "Connection lost" } else { "Speech engines failed" }
}

impl River {
    /// Said once: in the pill, or as a notification when there is none.
    fn say(&self, icon: &str, text: &str, alert: bool) {
        self.note(json!({"t": "note", "icon": icon, "text": text, "alert": alert}), text);
    }

    fn note(&self, note: Value, text: &str) {
        eprintln!("{text}");
        if !self.pill.send(note) { notify(text); }
    }

    /// Tells the pill about the newest dictation.
    fn update(&self) {
        self.pill.send(match self.all.back() {
            // `cancel` sets this to the newest one: no text comes from it
            None if self.cancelled.load(SeqCst) == self.last_id => json!({"t": "end", "cancelled": true}),
            None => json!({"t": "end"}),
            Some(d) if d.stopped && d.phase != Phase::Waiting => json!({"t": "stop", "words": d.words}),
            Some(d) if d.phase != Phase::Waiting => json!({"t": "listen", "ms": d.down.elapsed().as_millis() as u64, "hands": d.hands_free, "backup": d.backup, "muted": d.muted}),
            Some(d) if d.told => json!({"t": "end"}), // nothing worth waiting for
            Some(d) => json!({"t": "wait", "backup": d.backup, "words": d.words}),
        });
    }

    /// Tells the pill where not to be.
    fn look(&mut self) -> Result<()> {
        self.look_at = Instant::now() + LOOK;
        let Some(s) = hypr::screen() else { return Ok(()) };
        if s.locked { self.halt("lock", "Stopped: the screen is locked"); }
        if !self.pill.up() { return Ok(()); }
        let caret = self.typing.cursor(s.size)?;
        self.pill.send(json!({"t": "place", "screen": s.size, "win": s.window, "caret": caret, "pointer": s.pointer}));
        Ok(())
    }

    /// Stops listening because something came up. What was said until now is still typed, or copied.
    fn halt(&mut self, icon: &str, why: &str) {
        let Some(d) = self.all.back_mut().filter(|d| d.phase == Phase::Listening) else { return };
        d.told = true;
        self.say(icon, why, false);
        self.stop(Instant::now());
    }

    fn press(&mut self, at: Instant) -> Result<()> {
        self.slept = clock::slept(); // what was before this press doesn't matter to it
        match self.all.back().map(|d| d.phase) {
            Some(Phase::Listening) => return Ok(self.key_stop(at)), // the tap that ends hands-free
            Some(Phase::Tail(_)) => self.end_audio(),
            _ => {}
        }
        let field = self.typing.field()?;
        if field.secret() {
            self.look()?;
            self.say("lock", "River doesn't type passwords", false);
            return Ok(());
        }
        let window = hypr::focused().unwrap_or_default();
        if window.locked { return Ok(()); }
        self.last_id += 1;
        self.mic.open(true);
        self.mic_until = None;
        self.mic.shared.samples.store(0, SeqCst);
        self.mic.shared.peak.store(0, SeqCst);
        self.mic.shared.zeros.store(0, SeqCst);
        self.mic.shared.quiet.store(false, SeqCst);
        let _ = self.engine.send(Cmd::Start { id: self.last_id, hints: hypr::hints(&window) });
        self.mic.shared.live.store(true, SeqCst);
        if self.all.is_empty() { hypr::grab_esc(true); }
        self.all.push_back(Dictation { id: self.last_id, window, turn: field.turn, layers: hypr::keyboard_layers(), phase: Phase::Listening, down: at, hands_free: false, released: at, tail: TAIL, heard: at, shown: false, backup: false, muted: false, samples: (0, Instant::now()), told: false, stopped: false, words: false });
        self.look()?;
        self.pill.send(json!({"t": "start"}));
        self.update();
        Ok(())
    }

    fn release(&mut self, at: Instant) {
        let Some(d) = self.all.back_mut().filter(|d| d.phase == Phase::Listening && !d.hands_free) else { return };
        if at - d.down < TAP { d.hands_free = true; self.update() } else { self.key_stop(at) }
    }

    /// The pill answers the key at once, not when the audio has ended.
    fn key_stop(&mut self, at: Instant) {
        self.stop(at);
        if let Some(d) = self.all.back_mut() { d.stopped = true; }
        self.update();
    }

    fn stop(&mut self, at: Instant) {
        if let Some(d) = self.all.back_mut() {
            // from now: when River was held up, the last words are still on their way from the mic
            d.phase = Phase::Tail(Instant::now() + TAIL);
            d.released = at;
        }
    }

    fn end_audio(&mut self) {
        let Some(d) = self.all.back_mut() else { return };
        d.phase = Phase::Waiting;
        d.tail = d.released.elapsed();
        let shared = &self.mic.shared;
        shared.live.store(false, SeqCst);
        let quiet = if shared.samples.load(SeqCst) == 0 { "No sound from the mic" } else { "The mic is muted" };
        let silent = shared.peak.load(SeqCst) == 0;
        d.told |= silent;
        let _ = self.engine.send(Cmd::Finish);
        self.mic_until = Some(Instant::now() + MIC_AWAKE);
        if silent { self.say("mic_off", quiet, true); }
        self.update();
    }

    fn cancel(&mut self) -> Result<()> {
        if self.all.is_empty() { return Ok(()); }
        self.mic.shared.live.store(false, SeqCst);
        self.cancelled.store(self.last_id, SeqCst);
        let _ = self.engine.send(Cmd::Cancel);
        self.mic_until = Some(Instant::now() + MIC_AWAKE);
        while !self.all.is_empty() { self.drop_front()?; }
        eprintln!("cancelled");
        Ok(())
    }

    /// Forgets the oldest dictation and its live text.
    fn drop_front(&mut self) -> Result<()> {
        let Some(d) = self.all.pop_front() else { return Ok(()) };
        if d.shown && self.typing.field()?.active { self.typing.live("")?; }
        if self.all.is_empty() { hypr::grab_esc(false); }
        self.update();
        Ok(())
    }

    fn live(&mut self, id: u64, text: &str) -> Result<()> {
        if let Some(d) = self.all.iter_mut().find(|d| d.id == id) {
            d.heard = Instant::now();
            let first = !std::mem::replace(&mut d.words, true);
            if first && id == self.last_id && d.phase == Phase::Waiting && !d.told { self.update(); }
        }
        if !latin(text) { return Ok(()); }
        let field = self.typing.field()?;
        let Some(d) = self.all.front_mut().filter(|d| d.id == id) else { return Ok(()) };
        if !field.active || field.secret() || !d.in_place(&field) { return Ok(()); }
        let first = !std::mem::replace(&mut d.shown, true);
        let text = written(text);
        let at = if first { self.show_first(&text)? } else { field };
        self.typing.live(&format!("{}{}", at.spaces().0, at.fit(&text)))
    }

    /// Shows live text for the first time. Apps report what is before the cursor only after that: until then
    /// Chrome, Electron and Zen still report how it was before the last commit.
    fn show_first(&mut self, text: &str) -> Result<typing::Field> {
        self.typing.live(text)?;
        std::thread::sleep(APP_REPLY);
        self.typing.field()
    }

    fn done(&mut self, id: u64, text: &str, engine: &str) -> Result<()> {
        if self.all.front().is_none_or(|d| d.id != id) { return Ok(()); }
        let text = written(text);
        if text.is_empty() {
            eprintln!("{engine} heard nothing");
            if !self.all.front().unwrap().told { self.note(json!({"t": "note", "icon": "mic", "text": "No words heard", "alert": false, "empty": true}), "No words heard"); }
            return self.drop_front();
        }
        let field = self.typing.field()?;
        let d = self.all.front_mut().unwrap();
        let problem = if hypr::focused().is_some_and(|w| w.locked) {
            Some("The screen is locked")
        } else if !d.in_place(&field) {
            Some("You switched windows")
        } else if field.secret() {
            Some("This is a password field")
        } else if field.active {
            let first = !std::mem::replace(&mut d.shown, false);
            let at = if first { self.show_first(&text)? } else { field.clone() };
            let (before, after) = at.spaces();
            // a launcher can open while the checks above are made: what is typed then would go into it
            let now = self.typing.field()?;
            if (now.active && now.turn == field.turn) || self.all.front().unwrap().in_place(&now) {
                self.typing.commit(&format!("{before}{}{after}", at.fit(&text)))?;
                None
            } else {
                Some("You switched windows")
            }
        } else if d.window.xwayland {
            // X11 apps can't use an input method. Elsewhere "no field" means letters would act as shortcuts.
            (!self.typing.press_keys(&format!("{text} "))?).then_some("This can't be typed here")
        } else {
            Some("No text field here")
        };
        let d = self.all.front().unwrap();
        eprintln!("{} words by {engine}, {} ms after release, {} of them listening", text.split(' ').count(), d.released.elapsed().as_millis(), d.tail.as_millis());
        if let Some(why) = problem { self.to_clipboard("content_paste", why, "Text", false, &text); }
        self.drop_front()
    }

    fn to_clipboard(&self, icon: &str, why: &str, what: &str, alert: bool, text: &str) {
        let ok = pipe_to(&["wl-copy", "--type", "text/plain;charset=utf-8"], text);
        self.say(icon, &format!("{why}. {what} {}", if ok { "copied" } else { "couldn't be copied" }), alert || !ok);
    }

    /// Time-based steps. Returns how long to sleep, in ms.
    fn tick(&mut self) -> Result<i32> {
        let now = Instant::now();
        if clock::slept_since(self.slept) {
            self.slept = clock::slept();
            self.halt("bedtime", "Stopped: the computer slept");
            // a fresh one for the next time
            if self.all.is_empty() && self.mic_until.is_some() { self.mic_until = Some(now); }
        }
        if let Some(d) = self.all.back_mut() {
            let shared = &self.mic.shared;
            let (samples, sound) = (shared.samples.load(SeqCst), shared.peak.load(SeqCst) != 0);
            if samples != d.samples.0 { d.samples = (samples, now); }
            match d.phase {
                Phase::Tail(t) if now >= t || shared.quiet.load(SeqCst) => self.end_audio(),
                Phase::Listening if now >= d.heard + QUIET => self.halt("stop_circle", "Stopped after 30 quiet seconds"),
                // with nothing at all so far, the end says so
                Phase::Listening if now >= d.samples.1 + NO_SOUND => if samples == 0 { self.stop(now) } else { self.halt("mic_off", "The mic stopped") },
                Phase::Listening if now >= d.down + MUTED => {
                    // a mic that just opened needs a moment too
                    let muted = shared.zeros.load(SeqCst) > MUTED_SAMPLES[sound as usize];
                    if muted != d.muted { d.muted = muted; self.update(); }
                }
                _ => {}
            }
        }
        if self.mic_until.is_some_and(|t| now >= t) {
            self.mic.open(false);
            self.mic_until = None;
        }
        if !self.all.is_empty() && now >= self.look_at {
            self.look()?;
            if self.pill.is_new() { self.update(); }
        }
        let next = self.all.back().and_then(|d| match d.phase {
            Phase::Tail(t) => Some(t.min(now + TAIL_LOOK)),
            Phase::Listening => Some(d.heard + QUIET),
            Phase::Waiting => None,
        });
        let look = (!self.all.is_empty()).then_some(self.look_at);
        Ok(next.into_iter().chain(self.mic_until).chain(look).min().map_or(-1, |t| t.saturating_duration_since(now).as_millis() as i32 + 1))
    }
}

fn serve() -> Result<()> {
    let mut told = false;
    let typing = loop {
        if let Some(t) = Typing::connect()? { break t; }
        // only one program at a time can type like this
        if !std::mem::replace(&mut told, true) {
            eprintln!("another input method (IBus, Fcitx or a second River) is running; waiting for it to stop");
            notify("Another input method is running, such as IBus or Fcitx. River works again when it stops");
        }
        std::thread::sleep(TAKEN);
    };
    hypr::grab_esc(false);
    let wake = unsafe { libc::eventfd(0, libc::EFD_CLOEXEC | libc::EFD_NONBLOCK) };
    let (out, events) = mpsc::channel();
    let notify = move |o: Result<Out, String>| {
        let _ = out.send(o);
        unsafe { libc::write(wake, (&raw const *&1u64).cast(), 8) };
    };
    let (engine, commands) = mpsc::channel();
    let cancelled = Arc::new(AtomicU64::new(0));
    let (c, n) = (cancelled.clone(), notify.clone());
    std::thread::spawn(move || Engine::new(commands, c, move |o| n(Ok(o))).run());
    let pill = Arc::new(Pill::default());
    let p = pill.clone();
    let mic = mic::Mic::start(engine.clone(), move |db| p.level(db), move |e| notify(Err(e)));
    let mut r = River { typing, engine, cancelled, mic, mic_until: None, all: VecDeque::new(), last_id: 0, pill, look_at: Instant::now(), slept: clock::slept(), broken: None };
    eprintln!("ready");
    loop {
        if let Some(why) = r.broken.as_ref().filter(|_| r.all.is_empty()) { anyhow::bail!("{why}"); }
        let timeout = r.tick()?;
        for (key, at) in r.typing.wait(wake, timeout)? {
            match key {
                Key::Down => r.press(at)?,
                Key::Up => r.release(at),
                Key::Cancel => r.cancel()?,
            }
        }
        // the focus can also move to one while listening
        if r.typing.on_secret() { r.halt("lock", "Stopped: this is a password field"); }
        while let Ok(o) = events.try_recv() {
            match o {
                Ok(Out::Live { id, text }) => r.live(id, &text)?,
                Ok(Out::Done { id, text, engine }) => r.done(id, &text, engine)?,
                Ok(Out::Using { id, backup, why }) => {
                    if let Some(d) = r.all.iter_mut().find(|d| d.id == id) { d.backup = backup; }
                    r.update();
                    // the pill shows the engine's name instead
                    if let Some(why) = why && !r.pill.up() { crate::notify(&format!("{why}. Using Deepgram, which makes more mistakes.")); }
                }
                Ok(Out::Trouble { id, why }) => if let Some(d) = r.all.iter_mut().find(|d| d.id == id) {
                    d.heard = Instant::now(); // no words is not the user's doing now
                    let so = if d.phase == Phase::Listening { "Still listening" } else { "Still trying" };
                    r.say("wifi_off", &format!("{}. {so}", failure(&why)), true);
                },
                Ok(Out::Failed { id, why, text }) => if r.all.front().is_some_and(|d| d.id == id) {
                    eprintln!("failed: {why}");
                    let what = failure(&why);
                    if !text.is_empty() {
                        r.to_clipboard("wifi_off", what, "First part", true, &written(&text));
                    } else if !r.all.front().is_some_and(|d| d.told) {
                        r.say("wifi_off", &format!("{what}. Nothing was typed"), true);
                    }
                    if r.all.len() == 1 { r.mic.shared.live.store(false, SeqCst); r.mic_until = Some(Instant::now() + MIC_AWAKE); }
                    r.drop_front()?;
                },
                Err(mic) => {
                    r.halt("mic_off", "The mic stopped");
                    r.broken = Some(mic);
                }
            }
        }
    }
}

fn samples(path: &str) -> Result<Vec<u8>> {
    let file = std::fs::read(path)?;
    let start = file.windows(4).position(|w| w == b"data").ok_or_else(|| anyhow::anyhow!("not a wav file"))? + 8;
    Ok(file[start..].to_vec())
}

fn tail(path: &str, releases: &[&str]) -> Result<()> {
    let quiet = mic::quiet(&samples(path)?);
    for r in releases {
        let r: usize = r.parse()?;
        // the mic is a piece behind
        let t = (0..TAIL.as_millis() as usize).step_by(20).find(|t| ((r + t) / 20).checked_sub(2).and_then(|i| quiet.get(i)).is_some_and(|q| *q));
        println!("{r}\t{}", t.unwrap_or(TAIL.as_millis() as usize));
    }
    Ok(())
}

/// Dictates recordings, one after the other, and prints what the service would type.
fn wav(paths: &[&str], speed: f64) -> Result<()> {
    let (tx, rx) = mpsc::channel();
    let (out, events) = mpsc::channel();
    let t = std::thread::spawn(move || Engine::new(rx, Arc::new(AtomicU64::new(0)), move |o| { let _ = out.send((o, Instant::now())); }).run());
    for (n, path) in paths.iter().enumerate() {
        let pcm = samples(path)?;
        tx.send(Cmd::Start { id: n as u64 + 1, hints: hypr::hints(&Default::default()) })?;
        let t0 = Instant::now();
        for (i, c) in pcm.chunks(640).enumerate() {
            std::thread::sleep((t0 + Duration::from_secs_f64(0.02 * (i as f64 + 1.0) / speed)).saturating_duration_since(Instant::now()));
            tx.send(Cmd::Audio(c.to_vec()))?;
        }
        tx.send(Cmd::Finish)?;
        let end = Instant::now();
        loop {
            match events.recv()? {
                (Out::Live { text, .. }, at) => eprintln!("{:6} ms  {}", (at - t0).as_millis(), written(&text)),
                (Out::Using { backup, why, .. }, _) => eprintln!("{} does it: {why:?}", if backup { "Deepgram" } else { "AssemblyAI" }),
                (Out::Trouble { why, .. }, _) => eprintln!("still trying: {why}"),
                (Out::Failed { why, .. }, _) => anyhow::bail!("{why}"),
                (Out::Done { text, engine, .. }, at) => {
                    println!("{engine}\t{}\t{}", at.saturating_duration_since(end).as_millis(), written(&text));
                    break;
                }
            }
        }
    }
    drop(tx);
    let _ = t.join();
    Ok(())
}

/// Measures the microphone for a few seconds. Nothing is kept or sent.
fn level(seconds: u64) -> Result<()> {
    let (tx, rx) = mpsc::channel();
    let mic = mic::Mic::start(tx, |_| {}, |e| eprintln!("mic: {e}"));
    mic.shared.live.store(true, SeqCst);
    mic.open(true);
    for _ in 0..seconds {
        std::thread::sleep(Duration::from_secs(1));
        let s: Vec<f64> = rx.try_iter().flat_map(|c| match c {
            Cmd::Audio(b) => b.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f64 / 32768.0).collect::<Vec<_>>(),
            _ => vec![],
        }).collect();
        let db = |v: f64| 20.0 * v.max(1e-6).log10();
        let n = s.len().max(1) as f64;
        let mean = s.iter().sum::<f64>() / n;
        let rms = (s.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / n).sqrt();
        println!("{} samples, average {:.0} dB, loudest {:.0} dB", s.len(), db(rms), db(s.iter().fold(0.0, |m, v| m.max(v.abs()))));
    }
    Ok(())
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        [] => serve(),
        ["wav", ref files @ .., speed] if !files.is_empty() && let Ok(speed) = speed.parse() => wav(files, speed),
        ["wav", ref files @ ..] if !files.is_empty() => wav(files, 1.0),
        ["tail", path, ref releases @ ..] => tail(path, releases),
        ["type", text] => { let mut t = Typing::connect()?.ok_or_else(|| anyhow::anyhow!("another input method is running, maybe River itself"))?;
            anyhow::ensure!(t.press_keys(text)?, "a character has no key");
            Ok(())
        }
        ["level"] => level(5),
        ["cleanup"] => Ok(hypr::grab_esc(false)),
        _ => anyhow::bail!("usage: river | river wav FILE... [SPEED] | river tail FILE MS... | river type TEXT | river level | river cleanup"),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_latin_live_text() {
        assert!(super::latin("Naïve café, it’s “90%” — €5 → ok…"));
        assert!(super::latin("ΔG° = ΔH − TΔS, α-D-glucose, 5 μm, H₂O ⇌ H⁺ + OH⁻"));
        assert!(!super::latin("Και μετά") && !super::latin("дальше.") && !super::latin("ों ट time."));
    }

    #[test]
    fn no_line_breaks() {
        assert_eq!(super::one_line(" a\nb\r\n c\u{85}d\u{2028}e\u{7} "), "a b c d e");
    }
}
