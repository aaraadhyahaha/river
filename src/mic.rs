//! The microphone, on its own PipeWire thread: 16 kHz mono in 20 ms pieces. It is opened on the first key press and
//! stays open for a while after use, because a cold mic needs about 0.2 s to reach full level. Audio that arrives
//! while nobody is dictating is dropped here.
use crate::engine::Cmd;
use anyhow::Result;
use pipewire as pw;
use pw::{properties::properties, spa};
use std::cell::RefCell;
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
}

/// How loud a piece of audio is, in dB below full scale. None is digital silence.
type Level = Arc<dyn Fn(Option<f64>) + Send + Sync>;
const PIECE: u32 = 320; // samples in 20 ms

/// Loudness in pieces of 20 ms, whatever size PipeWire hands the audio over in.
#[derive(Default)]
struct Meter { n: u32, sum: f64, squares: f64 }

impl Meter {
    fn push(&mut self, bytes: &[u8], out: &dyn Fn(Option<f64>)) {
        for c in bytes.chunks_exact(2) {
            let v = i16::from_le_bytes([c[0], c[1]]) as f64 / 32768.0;
            (self.n, self.sum, self.squares) = (self.n + 1, self.sum + v, self.squares + v * v);
            if self.n == PIECE {
                let mean = self.sum / PIECE as f64;
                let power = self.squares / PIECE as f64 - mean * mean;
                out((power > 1e-12).then(|| (100.0 * power.log10()).round() / 10.0));
                *self = Meter::default();
            }
        }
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
            if !sh.live.load(SeqCst) { *meter = Meter::default(); return; }
            let peak = bytes.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]).unsigned_abs()).max().unwrap_or(0);
            sh.samples.fetch_add(n as u32 / 2, SeqCst);
            sh.peak.fetch_max(peak as u32, SeqCst);
            let quiet = bytes.chunks_exact(2).rev().take_while(|c| **c == [0, 0]).count() as u32;
            sh.zeros.store(if peak == 0 { sh.zeros.load(SeqCst).saturating_add(quiet) } else { quiet }, SeqCst);
            let _ = audio.send(Cmd::Audio(bytes.to_vec()));
            meter.push(bytes, &*level);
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
}
