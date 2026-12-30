//! The microphone, on its own PipeWire thread: 16 kHz mono in 20 ms pieces. It is opened on the first key press and
//! stays open for a while after use, because a cold mic needs about 0.2 s to reach full level. Audio that arrives
//! while nobody is dictating is dropped here.
use crate::engine::Cmd;
use anyhow::Result;
use pipewire as pw;
use pw::{properties::properties, spa};
use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::SeqCst};
use std::sync::{Arc, mpsc};

#[derive(Default)]
pub struct Shared {
    /// pass audio on
    pub live: AtomicBool,
    /// samples and loudest sample since the last reset
    pub samples: AtomicU32,
    pub peak: AtomicU32,
    /// how many samples of digital silence came last
    pub zeros: AtomicU32,
    /// nobody has been speaking for `HUSH`
    pub quiet: AtomicBool,
}

/// How loud a piece of audio is, in dB below full scale. None is digital silence.
type Level = Arc<dyn Fn(Option<f64>) + Send + Sync>;
const PIECE: u32 = 320; // samples in 20 ms

/// Loudness in pieces of 20 ms, whatever size PipeWire hands the audio over in.
#[derive(Default)]
struct Meter { n: u32, sum: f64, squares: f64, last: [f64; 2], sharp: f64, room: Room }

impl Meter {
    fn push(&mut self, bytes: &[u8], out: &dyn Fn(Option<f64>)) {
        for c in bytes.chunks_exact(2) {
            let v = i16::from_le_bytes([c[0], c[1]]) as f64 / 32768.0;
            // the high sounds alone: a fan hums low, and an "s" or a "t" at the end of a word hardly shows in the whole
            let high = v - 2.0 * self.last[0] + self.last[1];
            self.last = [v, self.last[0]];
            (self.n, self.sum, self.squares, self.sharp) = (self.n + 1, self.sum + v, self.squares + v * v, self.sharp + high * high);
            if self.n == PIECE {
                let mean = self.sum / PIECE as f64;
                let power = self.squares / PIECE as f64 - mean * mean;
                out((power > 1e-12).then(|| (100.0 * power.log10()).round() / 10.0));
                self.room.push([power, self.sharp / PIECE as f64].map(|p| 10.0 * p.max(1e-12).log10()));
                (self.n, self.sum, self.squares, self.sharp) = (0, 0.0, 0.0, 0.0);
            }
        }
    }
}

/// Tells the room's own noise from a voice in it, to know when the last word is over. The room is the quietest 100 ms
/// of the last 10 s: every sentence has such a gap. When in doubt it isn't quiet, and the whole tail is kept.
#[derive(Default)]
struct Room { seen: usize, last: VecDeque<[f64; 2]>, floors: VecDeque<[f64; 2]> }

const HUSH: usize = 6; // pieces, 120 ms. Inside a word it can be quiet for 80 ms, before the "t" of "request"
const OVER: f64 = 3.0; // dB above the room that count as a voice
const WAKING: usize = 15; // pieces at the start that say nothing about the room: a cold mic is too quiet

/// Whether the voice was over, after each 20 ms of a recording.
pub fn quiet(pcm: &[u8]) -> Vec<bool> {
    let mut m = Meter::default();
    pcm.chunks_exact(PIECE as usize * 2).map(|c| { m.push(c, &|_| {}); m.room.quiet() }).collect()
}

fn mean(of: impl ExactSizeIterator<Item = [f64; 2]>) -> [f64; 2] {
    let n = of.len() as f64;
    of.fold([0.0; 2], |a, b| [a[0] + b[0] / n, a[1] + b[1] / n])
}

impl Room {
    fn push(&mut self, level: [f64; 2]) {
        self.seen += 1;
        if self.seen <= WAKING { return; }
        self.last.push_back(level);
        if self.last.len() > HUSH { self.last.pop_front(); }
        if self.last.len() >= 5 { self.floors.push_back(mean(self.last.range(self.last.len() - 5..).copied())); }
        if self.floors.len() > 500 { self.floors.pop_front(); }
    }

    fn quiet(&self) -> bool {
        if self.floors.len() < 25 { return false; }
        let floor = self.floors.iter().fold([f64::MAX; 2], |a, b| [a[0].min(b[0]), a[1].min(b[1])]);
        (0..=HUSH - 3).all(|i| { let m = mean(self.last.range(i..i + 3).copied()); (0..2).all(|b| m[b] <= floor[b] + OVER) })
    }
}

pub struct Mic {
    pub shared: Arc<Shared>,
    open: pw::channel::Sender<bool>,
}

impl Mic {
    pub fn start(audio: mpsc::Sender<Cmd>, level: impl Fn(Option<f64>) + Send + Sync + 'static, broke: impl Fn(String) + Send + 'static) -> Mic {
        let shared = Arc::new(Shared::default());
        let (open, rx) = pw::channel::channel();
        let sh = shared.clone();
        std::thread::spawn(move || {
            if let Err(e) = run(rx, sh, audio, Arc::new(level)) { broke(e.to_string()); }
        });
        Mic { shared, open }
    }

    pub fn open(&self, yes: bool) {
        let _ = self.open.send(yes);
    }
}

fn run(rx: pw::channel::Receiver<bool>, sh: Arc<Shared>, audio: mpsc::Sender<Cmd>, level: Level) -> Result<()> {
    pw::init();
    let mainloop = pw::main_loop::MainLoopRc::new(None)?;
    let context = pw::context::ContextRc::new(&mainloop, None)?;
    let core = context.connect_rc(None)?;
    let gone = Rc::new(RefCell::new(None));
    let (seen, quit) = (gone.clone(), mainloop.clone());
    let _errors = core
        .add_listener_local()
        .error(move |id, _, _, msg| {
            if id == pw::core::PW_ID_CORE {
                *seen.borrow_mut() = Some(msg.to_string());
                quit.quit();
            }
        })
        .register();
    let current = RefCell::new(None);
    let _rx = rx.attach(mainloop.loop_(), move |open| {
        let mut c = current.borrow_mut();
        if !open {
            *c = None;
        } else if c.is_none() {
            match connect(&core, sh.clone(), audio.clone(), level.clone()) {
                Ok(s) => *c = Some(s),
                Err(e) => eprintln!("mic: {e}"),
            }
        }
    });
    mainloop.run();
    let why = gone.borrow_mut().take();
    anyhow::bail!("PipeWire went away: {}", why.unwrap_or_default())
}

type Open = (pw::stream::StreamListener<Meter>, pw::stream::StreamRc);

fn connect(core: &pw::core::CoreRc, sh: Arc<Shared>, audio: mpsc::Sender<Cmd>, level: Level) -> Result<Open> {
    let mut props = properties! {
        *pw::keys::MEDIA_TYPE => "Audio", *pw::keys::MEDIA_CATEGORY => "Capture",
        *pw::keys::MEDIA_ROLE => "Communication", *pw::keys::NODE_LATENCY => "320/16000",
    };
    // tests record a virtual device instead of the default mic
    if let Ok(t) = std::env::var("RIVER_MIC") {
        props.insert(*pw::keys::TARGET_OBJECT, t);
        props.insert(*pw::keys::STREAM_CAPTURE_SINK, "true");
    }
    let stream = pw::stream::StreamRc::new(core.clone(), "river", props)?;
    let listener = stream
        .add_local_listener_with_user_data(Meter::default())
        .process(move |stream, meter| {
            let Some(mut b) = stream.dequeue_buffer() else { return };
            let Some(d) = b.datas_mut().first_mut() else { return };
            let (from, n) = (d.chunk().offset() as usize, d.chunk().size() as usize);
            let Some(bytes) = d.data().and_then(|b| b.get(from..from + n)) else { return };
            if !sh.live.load(SeqCst) { *meter = Meter::default(); sh.quiet.store(false, SeqCst); return; }
            let peak = bytes.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]).unsigned_abs()).max().unwrap_or(0);
            sh.samples.fetch_add(n as u32 / 2, SeqCst);
            sh.peak.fetch_max(peak as u32, SeqCst);
            let quiet = bytes.chunks_exact(2).rev().take_while(|c| **c == [0, 0]).count() as u32;
            sh.zeros.store(if peak == 0 { sh.zeros.load(SeqCst).saturating_add(quiet) } else { quiet }, SeqCst);
            let _ = audio.send(Cmd::Audio(bytes.to_vec()));
            meter.push(bytes, &*level);
            sh.quiet.store(meter.room.quiet(), SeqCst);
        })
        .register()?;
    let mut info = spa::param::audio::AudioInfoRaw::new();
    info.set_format(spa::param::audio::AudioFormat::S16LE);
    info.set_rate(16000);
    info.set_channels(1);
    let obj = spa::pod::Object {
        type_: spa::utils::SpaTypes::ObjectParamFormat.as_raw(),
        id: spa::param::ParamType::EnumFormat.as_raw(),
        properties: info.into(),
    };
    let bytes = spa::pod::serialize::PodSerializer::serialize(std::io::Cursor::new(Vec::new()), &spa::pod::Value::Object(obj))?.0.into_inner();
    let mut params = [spa::pod::Pod::from_bytes(&bytes).unwrap()];
    // no RT_PROCESS: the callback runs on this thread, where allocating is fine
    stream.connect(spa::utils::Direction::Input, None, pw::stream::StreamFlags::AUTOCONNECT | pw::stream::StreamFlags::MAP_BUFFERS, &mut params)?;
    Ok((listener, stream))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loudness_of_20_ms() {
        let out = RefCell::new(vec![]);
        let mut m = Meter::default();
        let wave: Vec<u8> = (0..960).flat_map(|i| (if i >= 640 { 0i16 } else if i % 2 == 0 { 8192 } else { -8192 }).to_le_bytes()).collect();
        for part in wave.chunks(500) { m.push(part, &|db| out.borrow_mut().push(db)); }
        assert_eq!(*out.borrow(), [Some(-12.0), Some(-12.0), None]);
    }

    /// After a second of the room: these levels (dB over it), one per 20 ms.
    fn quiet_after(over: &[[f64; 2]]) -> bool {
        let mut r = Room::default();
        for i in 0..60 { r.push([-36.0 + (i % 3) as f64, -50.0 + (i % 2) as f64]); }
        for o in over { r.push([-35.0 + o[0], -49.5 + o[1]]); }
        r.quiet()
    }

    #[test]
    fn when_the_last_word_is_over() {
        let (voice, room, hiss) = ([10.0, 9.0], [0.0; 2], [0.0, 8.0]);
        assert!(quiet_after(&[]));
        assert!(!quiet_after(&[voice; 10]));
        assert!(!quiet_after(&[[voice; 4], [room; 4]].concat()), "the gap before a t");
        assert!(quiet_after(&[[voice; 6], [room; 6]].concat()));
        assert!(!quiet_after(&[hiss; 6]), "an s, only heard up high");
        // a dictation too short to know the room, or without a gap
        let mut r = Room::default();
        for _ in 0..30 { r.push([-36.0, -50.0]); }
        assert!(!r.quiet());
    }
}
