//! Turns audio into text: AssemblyAI first, Deepgram when that fails. One thread takes the dictations in order.
//! It keeps all audio of the current dictation, so either engine can start again from the last finished sentence.
//! When the network is gone it keeps listening and trying for a while.
use crate::{chem, clock, radio};
use serde_json::{Value, json};
use std::collections::{BTreeMap, VecDeque};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::os::fd::AsRawFd;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex, OnceLock, mpsc};
use std::time::{Duration, Instant};
use tungstenite::client::IntoClientRequest;
use tungstenite::{Message, WebSocket, stream::MaybeTlsStream};

const BYTES_PER_MS: usize = 32; // 16 kHz, 16 bit, mono
const FRESH: usize = 200 * BYTES_PER_MS; // see where it is used
const STREAMS_A_MINUTE: usize = 5; // AssemblyAI free plan
const MODEL: &str = "assemblyai-stt-3-7-realtime";
/// When nothing sent was confirmed for this long, River tries if the server can be reached another way. If a new connection
/// gets through and the old one still doesn't after this long again, the old one is dead. If neither does, the network
/// is gone, and waiting for it is better than starting again: that sends the whole dictation once more, 0.4 to 0.7 s for each second.
const STUCK: Duration = Duration::from_secs(2);
/// The user is told after this long.
const TELL: Duration = Duration::from_secs(4);
/// A connection that has worked this long ends the trouble before it. Not sooner: some engines answer and break off.
const STEADY: Duration = Duration::from_secs(4);
/// How much may wait inside a connection. More is kept back here, or its buffer fills up when the network stops, which ends it.
const UNSENT: u32 = 16_000;
/// A lost packet is sent again after 1 s when connecting, and only after 5 s when looking up a name. So River doesn't wait
/// for that: it tries once more after this long, beside the tries before, and takes the first that gets through.
const AGAIN: Duration = Duration::from_millis(400);
/// When none got through in this time, the server or the network is gone.
const REACH: Duration = Duration::from_secs(4);
/// How long to wait for a new answer to a name lookup when there is an old one.
const LOOKUP: Duration = Duration::from_millis(250);
/// The last answer for each server. A later answer replaces it also while River is already connecting.
static KNOWN: Mutex<BTreeMap<String, Vec<SocketAddr>>> = Mutex::new(BTreeMap::new());
/// How long to go on without any engine: while listening, and once the user waits for the text.
const TRY_LISTENING: Duration = Duration::from_secs(25);
const TRY_WAITING: Duration = Duration::from_secs(10);

pub enum Cmd {
    Start { id: u64, hints: Vec<String> },
    Audio(Vec<u8>),
    Finish,
    Cancel,
}

pub enum Out {
    Live { id: u64, text: String },
    Done { id: u64, text: String, engine: &'static str },
    /// Which engine does it from here on. `why`: what went wrong with AssemblyAI just now.
    Using { id: u64, backup: bool, why: Option<String> },
    /// No engine can be reached. It goes on listening and trying.
    Trouble { id: u64, why: String },
    /// Both failed. `text` is what was heard before that.
    Failed { id: u64, why: String, text: String },
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind { Assembly, Deepgram }

impl Kind {
    fn name(self) -> &'static str {
        match self { Kind::Assembly => "AssemblyAI", Kind::Deepgram => "Deepgram" }
    }
}

struct Fail {
    why: String,
    /// how long to go straight to the backup
    avoid: Duration,
    /// it may be the network, so trying again can help
    net: bool,
    /// only this connection was dead: a new one to the same engine works
    again: bool,
}

fn fail<T>(why: impl ToString, avoid_s: u64) -> Result<T, Fail> {
    Err(Fail { why: why.to_string(), avoid: Duration::from_secs(avoid_s), net: false, again: false })
}

fn lost(why: impl ToString) -> Fail {
    // not long: the network comes back sooner than an engine, and AssemblyAI is the better one
    Fail { why: why.to_string(), avoid: Duration::from_secs(20), net: true, again: false }
}

struct Session {
    kind: Kind,
    ws: WebSocket<MaybeTlsStream<TcpStream>>,
    /// the same connection, to ask the kernel about it
    tcp: TcpStream,
    /// when something last got through, or nothing was waiting to
    moved: Instant,
    /// a try to reach the same server while this one is stuck, and when that worked
    probe: Option<Arc<OnceLock<Instant>>>,
    hints: Vec<String>,
    /// audio sent over this connection, all dictations together
    sent: usize,
    /// `clock::slept` when it was opened: no connection outlives a sleep
    slept: Duration,
}

/// The dictation being worked on.
struct Job {
    id: u64,
    hints: Vec<String>,
    pcm: Vec<u8>,
    /// when the audio ended
    finished: Option<Instant>,
    /// finished sentences, and where in `pcm` they end
    text: String,
    text_end: usize,
    /// what was heard after that, not final yet
    partial: String,
    /// the last guesses with a plus in them: the final text can lack it, see `chem::restore`
    plus: Vec<String>,
    /// AssemblyAI answered, but without a word
    empty: bool,
    /// since when no engine could be reached
    down: Option<Instant>,
    /// the user was told that Deepgram does it
    backup: bool,
    /// what went wrong with AssemblyAI, until the user is told
    why: Option<String>,
    /// when it began to look for an engine
    looking: Instant,
}

pub struct Engine<F: Fn(Out)> {
    rx: mpsc::Receiver<Cmd>,
    out: F,
    /// dictations up to this id are cancelled
    cancelled: Arc<AtomicU64>,
    /// read when first needed: River starts before the lock screen has opened the keyring, and asking then shows a password dialog
    keys: [Option<String>; 2],
    starts: VecDeque<Instant>,
    avoid_until: Option<Instant>,
    /// that was for something the network can have done
    avoid_net: bool,
    spare: Option<(Session, Instant)>,
}

fn key(kind: Kind) -> Option<String> {
    let name = match kind { Kind::Assembly => "assemblyai", Kind::Deepgram => "deepgram" };
    let o = std::process::Command::new("secret-tool").args(["lookup", "service", "river", "engine", name]).output().ok()?;
    Some(String::from_utf8(o.stdout).ok()?.trim().to_string()).filter(|k| !k.is_empty())
}

fn encode(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

fn url(kind: Kind, hints: &[String]) -> String {
    match kind {
        // the EU server: its docs say this audio is not used for training
        Kind::Assembly => {
            let base = std::env::var("RIVER_ASSEMBLYAI_URL").unwrap_or("wss://streaming.eu.assemblyai.com/v3/ws".into());
            format!(
                "{base}?speech_model={MODEL}&sample_rate=16000&encoding=pcm_s16le&language_codes={}&previous_context_n_turns=0&mode=max_accuracy\
                 &min_turn_silence=10000&max_turn_silence=10000&inactivity_timeout=90&keyterms_prompt={}",
                encode("[\"en\"]"), encode(&json!(hints).to_string())
            )
        }
        Kind::Deepgram => {
            let base = std::env::var("RIVER_DEEPGRAM_URL").unwrap_or("wss://api.deepgram.com/v1/listen".into());
            let terms: String = hints.iter().map(|h| format!("&keyterm={}", encode(h))).collect();
            format!(
                "{base}?model=nova-3&language=en&encoding=linear16&sample_rate=16000&channels=1&interim_results=true&smart_format=true\
                 &endpointing=300&mip_opt_out=true{terms}"
            )
        }
    }
}

/// Does `what` again every `AGAIN`, beside the ones still running, until one works, `within` is over or `stop` is set.
/// It ends early when all have failed: then it isn't a lost packet.
fn first<T: Send + 'static>(within: Duration, stop: &AtomicBool, what: impl Fn(usize) -> Result<T, String> + Send + Sync + 'static) -> Result<T, String> {
    let (tx, rx) = mpsc::channel();
    let (what, start) = (Arc::new(what), Instant::now());
    let (mut tries, mut failed) = (0, 0);
    while start.elapsed() < within && !stop.load(SeqCst) {
        if start.elapsed() >= AGAIN * tries {
            let (tx, what, n) = (tx.clone(), what.clone(), tries as usize);
            std::thread::spawn(move || tx.send(what(n)));
            tries += 1;
        }
        match rx.recv_timeout(Duration::from_millis(20)) {
            Ok(Ok(t)) => return Ok(t),
            Ok(Err(e)) => {
                failed += 1;
                if failed == tries { return Err(e); }
            }
            Err(_) => {}
        }
    }
    Err("timed out".into())
}

/// Finds out the addresses of a server, for `KNOWN`. Old ones will do when there is no answer.
fn lookup(host: &str, port: u16, stop: &AtomicBool) -> Result<(), String> {
    let known = KNOWN.lock().unwrap().contains_key(host);
    let h = host.to_string();
    let r = first(if known { LOOKUP } else { REACH }, stop, move |_| {
        let a: Vec<_> = (h.as_str(), port).to_socket_addrs().map_err(|e| e.to_string())?.take(4).collect();
        if a.is_empty() { return Err("name not found".into()); }
        KNOWN.lock().unwrap().insert(h.clone(), a);
        Ok(())
    });
    if known { Ok(()) } else { r.map_err(|e| if e == "timed out" { "no answer to the name lookup".into() } else { e }) }
}

/// A connection to a server, ready for the websocket, and the same one to ask the kernel about it.
fn reach(host: &str, port: u16, plain: bool, stop: &AtomicBool) -> Result<(MaybeTlsStream<TcpStream>, TcpStream), String> {
    lookup(host, port, stop)?;
    let h = host.to_string();
    first(REACH, stop, move |n| {
        let to = KNOWN.lock().unwrap().get(&h).map(|a| a[n % a.len()]).ok_or("name not found")?;
        let io = |e: std::io::Error| e.to_string();
        let tcp = TcpStream::connect_timeout(&to, REACH).map_err(io)?;
        tcp.set_nodelay(true).map_err(io)?;
        retry_often(&tcp);
        tcp.set_read_timeout(Some(Duration::from_millis(2500))).map_err(io)?;
        tcp.set_write_timeout(Some(Duration::from_millis(2500))).map_err(io)?;
        let control = tcp.try_clone().map_err(io)?;
        if plain { return Ok((MaybeTlsStream::Plain(tcp), control)); }
        // not tungstenite's `client_tls`: that panics when the other side goes silent during the TLS handshake
        let tls = native_tls::TlsConnector::new().map_err(|e| e.to_string())?;
        let tls = tls.connect(&h, tcp).map_err(|e| match e {
            native_tls::HandshakeError::Failure(e) => {
                KNOWN.lock().unwrap().remove(&h); // perhaps the address is somebody else's by now
                e.to_string()
            }
            native_tls::HandshakeError::WouldBlock(_) => "timed out".into(),
        })?;
        Ok((MaybeTlsStream::NativeTls(tls), control))
    })
}

/// Sends unconfirmed data again at least once a second. By itself the kernel waits twice as long each time, so after an
/// outage of 7 s nothing moved for another 6. Linux before 6.15 can't; then it only takes longer.
/// At that pace it would also give up after 13 s. `stuck` decides that here.
fn retry_often(tcp: &TcpStream) {
    const TCP_RTO_MAX_MS: libc::c_int = 44;
    for (what, ms) in [(TCP_RTO_MAX_MS, 1000), (libc::TCP_USER_TIMEOUT, 60_000)] {
        let ms: libc::c_int = ms;
        unsafe { libc::setsockopt(tcp.as_raw_fd(), libc::IPPROTO_TCP, what, (&raw const ms).cast(), size_of_val(&ms) as _) };
    }
}

impl Session {
    fn open(kind: Kind, key: &str, hints: &[String], stop: &AtomicBool) -> Result<Self, Fail> {
        let lost = |e: &dyn std::fmt::Display| lost(format!("no connection ({e})"));
        let mut req = url(kind, hints).into_client_request().map_err(|e| lost(&e))?;
        let auth = if kind == Kind::Assembly { key.to_string() } else { format!("Token {key}") };
        req.headers_mut().insert("Authorization", auth.parse().or_else(|_| fail("has a malformed API key", 3600))?);
        let host = req.uri().host().unwrap_or_default().to_string();
        let port = req.uri().port_u16().unwrap_or(if req.uri().scheme_str() == Some("ws") { 80 } else { 443 });
        let (stream, control) = reach(&host, port, req.uri().scheme_str() == Some("ws"), stop).map_err(|e| lost(&e))?;
        if stop.load(SeqCst) { return Err(lost(&"cancelled")); }
        // only the one that got through asks for a session: AssemblyAI counts and bills those.
        // The server is there, so if this goes wrong a new connection can work
        let lost = |e: &dyn std::fmt::Display| Fail { again: true, ..lost(e) };
        let ws = match tungstenite::client(req, stream) {
            Ok((ws, _)) => ws,
            Err(tungstenite::HandshakeError::Failure(tungstenite::Error::Http(r))) => {
                return fail(format!("refused the connection (HTTP {})", r.status().as_u16()), if r.status().is_client_error() { 3600 } else { 60 });
            }
            Err(tungstenite::HandshakeError::Failure(e)) => return Err(lost(&e)),
            Err(_) => return Err(lost(&"timed out")),
        };
        // from here a read is also the pause between two rounds of sending
        control.set_read_timeout(Some(Duration::from_millis(10))).map_err(|e| lost(&e))?;
        Ok(Session { kind, ws, tcp: control, moved: Instant::now(), probe: None, hints: hints.to_vec(), sent: 0, slept: clock::slept() })
    }

    /// How long nothing got through, and how much isn't on its way yet. An error when the connection is surely dead.
    fn stuck(&mut self) -> Result<(Duration, u32), Fail> {
        let mut i: libc::tcp_info = unsafe { std::mem::zeroed() };
        let mut len = size_of_val(&i) as libc::socklen_t;
        let r = unsafe { libc::getsockopt(self.tcp.as_raw_fd(), libc::IPPROTO_TCP, libc::TCP_INFO, (&raw mut i).cast(), &mut len) };
        let now = Instant::now();
        let waiting = r == 0 && i.tcpi_unacked > 0;
        let heard = if waiting { now.checked_sub(Duration::from_millis(i.tcpi_last_ack_recv as u64)) } else { Some(now) };
        self.moved = self.moved.max(heard.unwrap_or(self.moved));
        let stuck = now - self.moved;
        if stuck < STUCK {
            self.probe = None;
        } else if self.probe.is_none() && let Ok(to) = self.tcp.peer_addr() {
            let works = Arc::new(OnceLock::new());
            self.probe = Some(works.clone());
            // until it works, or nobody asks any more
            std::thread::spawn(move || while Arc::strong_count(&works) > 1 {
                if TcpStream::connect_timeout(&to, Duration::from_millis(1500)).is_ok() { let _ = works.set(Instant::now()); return; }
                std::thread::sleep(Duration::from_millis(300));
            });
        }
        if self.probe.as_ref().and_then(|p| p.get()).is_some_and(|t| t.elapsed() > STUCK) {
            return Err(Fail { again: true, ..lost("connection lost (a new one gets through)") });
        }
        Ok((stuck, i.tcpi_notsent_bytes))
    }

    fn send(&mut self, m: Message) -> Result<(), Fail> {
        self.ws.send(m).or_else(|e| self.gone(&e))
    }

    fn gone<T>(&mut self, e: &tungstenite::Error) -> Result<T, Fail> {
        Err(lost(format!("connection lost ({e})")))
    }

    fn read(&mut self) -> Result<Option<Value>, Fail> {
        match self.ws.read() {
            Ok(Message::Text(t)) => Ok(serde_json::from_str(&t).ok()),
            Ok(Message::Pong(_)) => Ok(Some(json!({"type": "Pong"}))),
            Ok(Message::Close(c)) => Err(lost(format!("closed the connection ({})", c.map(|c| u16::from(c.code)).unwrap_or(0)))),
            Ok(_) => Ok(None),
            // not TimedOut: that is the connection itself, given up by the kernel
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::Interrupted) => Ok(None),
            Err(e) => self.gone(&e),
        }
    }

    /// Ends it politely on the side: AssemblyAI bills until the session is closed.
    fn close(mut self) {
        std::thread::spawn(move || {
            let bye = if self.kind == Kind::Assembly { "Terminate" } else { "CloseStream" };
            let t = Instant::now();
            if self.send(Message::text(json!({"type": bye}).to_string())).is_ok() {
                while t.elapsed() < Duration::from_secs(3) {
                    match self.read() {
                        Ok(Some(v)) if v["type"] == "Termination" => { eprintln!("AssemblyAI session closed, {} s billed", v["session_duration_seconds"]); break }
                        Ok(_) => {}
                        Err(_) => break,
                    }
                }
            }
            let _ = self.ws.close(None);
            let _ = self.ws.flush();
        });
    }
}

fn join(a: &str, b: &str) -> String {
    let (a, b) = (a.trim(), b.trim());
    if a.is_empty() || b.is_empty() { format!("{a}{b}") } else { format!("{a} {b}") }
}

/// No engine could be reached for too long.
fn give_up(job: &Job) -> bool {
    let left = Duration::from_millis(((job.pcm.len() - job.text_end) / BYTES_PER_MS) as u64);
    let Some(down) = job.down else { return false };
    match job.finished {
        None => down.elapsed() > TRY_LISTENING,
        // the second one is for engines that answer and break off, again and again
        Some(end) => down.max(end).elapsed() > TRY_WAITING || end.elapsed() > TRY_WAITING * 2 + left,
    }
}

impl<F: Fn(Out)> Engine<F> {
    pub fn new(rx: mpsc::Receiver<Cmd>, cancelled: Arc<AtomicU64>, out: F) -> Self {
        Engine { rx, out, cancelled, keys: [None, None], starts: VecDeque::new(), avoid_until: None, avoid_net: false, spare: None }
    }

    /// Runs until the other side of the channel is dropped.
    pub fn run(mut self) {
        loop {
            let cmd = match &self.spare {
                None => self.rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected),
                Some((_, until)) => self.rx.recv_timeout(until.saturating_duration_since(Instant::now())),
            };
            match cmd {
                Ok(Cmd::Start { id, hints }) => self.dictate(Job {
                    id, hints, pcm: vec![], finished: None, text: String::new(), text_end: 0, partial: String::new(), plus: vec![], empty: false, down: None, backup: false, why: None, looking: Instant::now(),
                }),
                Ok(_) => {} // left over from a cancelled dictation
                Err(e) => {
                    if let Some((s, _)) = self.spare.take() { s.close(); }
                    if e == mpsc::RecvTimeoutError::Disconnected { return std::thread::sleep(Duration::from_millis(500)); }
                }
            }
        }
    }

    /// Takes in what was said meanwhile. False: the dictation is over, nobody wants its text.
    fn listen(&self, job: &mut Job) -> bool {
        while job.finished.is_none() {
            match self.rx.try_recv() {
                Ok(Cmd::Audio(a)) => job.pcm.extend(a),
                Ok(Cmd::Finish) => job.finished = Some(Instant::now()),
                Ok(Cmd::Start { .. }) | Err(mpsc::TryRecvError::Empty) => break,
                Ok(Cmd::Cancel) | Err(mpsc::TryRecvError::Disconnected) => return false,
            }
        }
        self.cancelled.load(SeqCst) < job.id
    }

    fn dictate(&mut self, mut job: Job) {
        let _awake = radio::awake();
        loop {
            let Some((why, net)) = self.round(&mut job) else { return };
            let new = job.down.is_none();
            job.down.get_or_insert(Instant::now());
            if !net || give_up(&job) {
                return (self.out)(Out::Failed { id: job.id, why, text: join(&job.text, &job.partial) });
            }
            if new { (self.out)(Out::Trouble { id: job.id, why }); }
            for _ in 0..10 {
                std::thread::sleep(Duration::from_millis(50));
                if !self.listen(&mut job) { return; }
            }
        }
    }

    /// Tries both engines. None: done or cancelled. Otherwise what went wrong last, and if trying again can help.
    fn round(&mut self, job: &mut Job) -> Option<(String, bool)> {
        let (mut last, mut again) = (None, true);
        job.looking = Instant::now();
        for kind in [Kind::Assembly, Kind::Assembly, Kind::Deepgram] {
            if kind == Kind::Assembly && (!again || self.avoid_until.is_some_and(|t| t > Instant::now())) { continue; }
            match self.attempt(kind, job) {
                Ok(true) => {
                    (self.out)(Out::Done { id: job.id, text: std::mem::take(&mut job.text), engine: kind.name() });
                    return None;
                }
                Ok(false) => return None, // cancelled
                Err(f) => {
                    eprintln!("{} {}", kind.name(), f.why);
                    let why = format!("{} {}", kind.name(), f.why);
                    // while the user still speaks there is time for a second try, rather than the engine that makes more mistakes
                    again = (f.again || f.net && job.finished.is_none()) && again && last.is_none();
                    // zero: only a second opinion
                    if kind == Kind::Assembly && !again && !f.avoid.is_zero() {
                        (self.avoid_until, self.avoid_net) = (Some(Instant::now() + f.avoid), f.net);
                        job.why = Some(why.clone());
                    }
                    // with both unreachable it was the network, so AssemblyAI is as good as before once that is back
                    if kind == Kind::Deepgram && f.net && self.avoid_net { self.avoid_until = None; }
                    last = Some((why, f.net));
                }
            }
        }
        // no second opinion to be had
        if job.empty && job.text.is_empty() && job.partial.is_empty() {
            (self.out)(Out::Done { id: job.id, text: String::new(), engine: Kind::Assembly.name() });
            return None;
        }
        last
    }

    /// None: cancelled.
    fn session(&mut self, kind: Kind, job: &mut Job) -> Result<Option<Session>, Fail> {
        let hints = &job.hints.clone()[..];
        if kind == Kind::Assembly {
            if let Some((mut s, _)) = self.spare.take() {
                let same = s.hints == hints;
                if clock::slept_since(s.slept) {
                    s.close();
                } else if same || s.send(Message::text(json!({"type": "UpdateConfiguration", "keyterms_prompt": hints}).to_string())).is_ok() {
                    s.hints = hints.to_vec();
                    return Ok(Some(s));
                }
            }
            let now = Instant::now();
            self.starts.retain(|t| now - *t < Duration::from_secs(61));
            if self.starts.len() >= STREAMS_A_MINUTE {
                let wait = 61 - (now - self.starts[0]).as_secs();
                return fail("is at its limit of new connections for this minute", wait);
            }
            self.starts.push_back(now);
        }
        let slot = &mut self.keys[kind as usize];
        if slot.is_none() { *slot = key(kind); }
        let Some(k) = slot.clone() else { return fail("has no API key in the keyring", 60) };
        let t = Instant::now();
        // on the side, so that Esc ends it at once and the next dictation doesn't wait for it
        let (tx, rx) = mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let (stopped, h) = (stop.clone(), hints.to_vec());
        std::thread::spawn(move || if let Err(mpsc::SendError(Ok(s))) = tx.send(Session::open(kind, &k, &h, &stopped)) { s.close() });
        let s = loop {
            match rx.recv_timeout(Duration::from_millis(20)) {
                Ok(r) => break r.inspect_err(|f| {
                    // one that never got there doesn't count for the limit
                    if kind == Kind::Assembly && f.net { self.starts.pop_back(); }
                })?,
                Err(_) if !self.listen(job) => {
                    stop.store(true, SeqCst);
                    return Ok(None);
                }
                Err(_) => if job.looking.elapsed() > TELL && job.down.is_none() {
                    job.down = Some(Instant::now());
                    (self.out)(Out::Trouble { id: job.id, why: format!("{} no connection yet", kind.name()) });
                }
            }
        };
        eprintln!("{} connected in {} ms", kind.name(), t.elapsed().as_millis());
        Ok(Some(s))
    }

    /// Ok(true): `job.text` is the full text. Ok(false): cancelled.
    fn attempt(&mut self, kind: Kind, job: &mut Job) -> Result<bool, Fail> {
        let Some(mut s) = self.session(kind, job)? else { return Ok(false) };
        if (kind == Kind::Deepgram) != job.backup || job.why.is_some() {
            job.backup = kind == Kind::Deepgram;
            (self.out)(Out::Using { id: job.id, backup: job.backup, why: job.why.take().filter(|_| job.backup) });
        }
        let from = job.text_end;
        let (mut at, before) = (from, s.sent);
        let mut asked: Option<Instant> = None;
        let mut alive: Option<Instant> = None;
        let open = Instant::now();
        // when an engine that is no faster than speech is through what it got, and the longest time nothing got through
        let (mut through, mut worst) = (open, Duration::ZERO);
        // when the wait for the answer began
        let mut since = open;
        // when it last took audio, or there was none to give
        let mut fed = open;
        s.moved = open;
        loop {
            job.looking = Instant::now(); // found one: when this breaks off, the search starts anew
            if !self.listen(job) {
                self.park(s, asked.is_none());
                return Ok(false);
            }
            if clock::slept_since(s.slept) { return Err(lost("connection lost (the computer slept)")); }
            let (stuck, mut unsent) = s.stuck()?;
            if stuck > TELL && job.down.is_none() {
                job.down = Some(Instant::now());
                (self.out)(Out::Trouble { id: job.id, why: format!("{} connection stuck", kind.name()) });
            }
            if stuck < STUCK {
                // what gets through counts, not words: AssemblyAI says nothing while nobody speaks
                if open.elapsed() > STEADY { job.down = None; }
            } else {
                (worst, since, fed) = (worst.max(stuck), Instant::now(), Instant::now());
                if give_up(job) { return Err(lost("connection lost (nothing gets through)")); }
            }
            // 50 ms at a time as it is spoken, up to a second at a time when catching up
            if unsent < UNSENT { fed = Instant::now(); }
            // it is there, but doesn't read
            if fed.elapsed() > TRY_WAITING { return Err(lost("connection lost (it takes no more audio)")); }
            while unsent < UNSENT && (job.pcm.len() - at >= 50 * BYTES_PER_MS || (job.finished.is_some() && at < job.pcm.len())) {
                let end = job.pcm.len().min(at + 1000 * BYTES_PER_MS);
                // never leave a rest too short to send
                let end = if job.pcm.len() - end < 20 * BYTES_PER_MS && job.pcm.len() > end { end - 20 * BYTES_PER_MS } else { end };
                let mut chunk = job.pcm[at..end].to_vec();
                if chunk.len() < 20 * BYTES_PER_MS { chunk.resize(20 * BYTES_PER_MS, 0); }
                through = through.max(Instant::now()) + Duration::from_millis((chunk.len() / BYTES_PER_MS) as u64);
                at = end;
                s.sent += chunk.len();
                s.send(Message::binary(chunk))?;
                unsent = s.stuck()?.1;
            }
            if job.finished.is_some() && at == job.pcm.len() && asked.is_none() {
                // not Deepgram's Finalize: when it is behind, that answers for the first bit and leaves out the rest
                let end = if kind == Kind::Assembly { "ForceEndpoint" } else { "CloseStream" };
                // on a kept connection AssemblyAI sometimes answers with its last live guess, without the end.
                // It doesn't after new settings and a little digital silence; either alone doesn't help
                if kind == Kind::Assembly && before > 0 {
                    s.send(Message::text(json!({"type": "UpdateConfiguration", "keyterms_prompt": s.hints}).to_string()))?;
                    s.sent += FRESH;
                    s.send(Message::binary(vec![0; FRESH]))?;
                }
                s.send(Message::text(json!({"type": end}).to_string()))?;
                // proves that silence means "nothing heard" and not a dead connection
                s.send(Message::Ping(Default::default()))?;
                since = Instant::now();
                asked = Some(since);
            }

            let mut last = false;
            if let Some(m) = s.read()? {
                let kind_of = m["type"].as_str().unwrap_or_default();
                let mut new = None;
                match kind_of {
                    "Metadata" => last = asked.is_some(), // Deepgram is through all the audio
                    "Pong" => alive = Some(Instant::now()),
                    "Begin" if m["configuration"]["model"] != MODEL => return fail("chose another speech model", 3600),
                    "Error" => {
                        let e = m["error"].as_str().or(m["description"].as_str()).unwrap_or("an unknown error").to_string();
                        let avoid = if e.contains("Too many") { 60 } else if m["error_code"] == 1008 { 3600 } else { 60 };
                        return fail(format!("reports: {e}"), avoid);
                    }
                    "Turn" => {
                        let end = m["words"].as_array().and_then(|w| w.last()).and_then(|w| w["end"].as_u64()).unwrap_or(0) as usize;
                        new = Some((m["transcript"].as_str().unwrap_or_default(), m["end_of_turn"] == true, from + (end * BYTES_PER_MS).saturating_sub(before)));
                        last = asked.is_some() && m["end_of_turn"] == true;
                    }
                    "Results" => {
                        let end = (m["start"].as_f64().unwrap_or(0.0) + m["duration"].as_f64().unwrap_or(0.0)) * 1000.0;
                        new = Some((m["channel"]["alternatives"][0]["transcript"].as_str().unwrap_or_default(), m["is_final"] == true, from + end as usize * BYTES_PER_MS));
                    }
                    _ => {}
                }
                if let Some((text, is_final, end)) = new {
                    job.down = None;
                    let changed = !text.is_empty() && text != job.partial;
                    if is_final {
                        job.text = join(&job.text, &chem::restore(text, &std::mem::take(&mut job.plus)));
                        job.text_end = end.clamp(job.text_end, job.pcm.len());
                        job.partial.clear();
                    } else {
                        job.partial = text.to_string();
                        if changed && (text.contains('+') || text.to_lowercase().contains("plus")) {
                            if job.plus.len() == 3 { job.plus.remove(0); }
                            job.plus.push(text.to_string());
                        }
                    }
                    if changed && !last { (self.out)(Out::Live { id: job.id, text: join(&job.text, &job.partial) }); }
                }
            }
            if last {
                // a kept connection once went deaf: no guess, an empty answer, and the next dictation lost its start
                if kind == Kind::Assembly && job.text.is_empty() && job.pcm.iter().any(|b| *b != 0) {
                    (job.empty, job.text_end) = (true, 0);
                    self.park(s, false);
                    return fail("heard nothing", 0);
                }
                self.park(s, true);
                return Ok(true);
            }
            if asked.is_some() {
                // an engine that got the audio late is still catching up
                let behind = through.saturating_duration_since(since);
                // with nothing left to finish, AssemblyAI doesn't have to answer. If it never said a word, it may
                // also be stuck: on a slow line that looked the same and lost what was said. Deepgram always answers.
                if kind == Kind::Assembly && job.partial.is_empty() && alive.is_some_and(|t| t.max(since).elapsed() > Duration::from_millis(1200) + behind) {
                    self.park(s, false);
                    if job.text.is_empty() { return fail("heard nothing", 0); }
                    return Ok(true);
                }
                // after an outage the other side also takes about as long again to send what it couldn't
                if since.elapsed() > Duration::from_secs(3) + behind + worst { return Err(lost("did not answer in time")); }
            }
        }
    }

    /// Close the session, or keep it for the next dictation when new ones are running out for this minute.
    fn park(&mut self, s: Session, clean: bool) {
        let now = Instant::now();
        self.starts.retain(|t| now - *t < Duration::from_secs(61));
        if s.kind == Kind::Assembly && clean && self.starts.len() >= STREAMS_A_MINUTE - 1 {
            self.spare = Some((s, self.starts[0] + Duration::from_secs(61)));
        } else {
            s.close();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn esc_ends_a_connection_that_hangs() {
        // takes connections and never says a word
        let deaf = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        unsafe { std::env::set_var("RIVER_ASSEMBLYAI_URL", format!("ws://{}/", deaf.local_addr().unwrap())) };
        let (tx, rx) = mpsc::channel();
        let mut e = Engine::new(rx, Arc::new(AtomicU64::new(0)), |_| {});
        e.keys = [Some("lab".into()), Some("lab".into())];
        let t = std::thread::spawn(move || e.run());
        let start = Instant::now();
        tx.send(Cmd::Start { id: 1, hints: vec![] }).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        tx.send(Cmd::Cancel).unwrap();
        drop(tx);
        t.join().unwrap(); // `run` itself waits half a second at the end
        assert!(start.elapsed() < Duration::from_millis(1100), "{:?}", start.elapsed());
    }

    #[test]
    fn a_lost_try_is_made_up_for_by_the_next() {
        let go = AtomicBool::new(false);
        let t = Instant::now();
        // the first two never answer in time
        let r = first(REACH, &go, |n| { if n < 2 { std::thread::sleep(Duration::from_secs(3)); } Ok::<_, String>(n) });
        assert_eq!(r, Ok(2));
        assert!(t.elapsed() < AGAIN * 2 + Duration::from_millis(200), "{:?}", t.elapsed());
        // a clear no isn't waited for
        let t = Instant::now();
        assert_eq!(first(REACH, &go, |_| Err::<(), _>("no".to_string())), Err("no".into()));
        assert!(t.elapsed() < Duration::from_millis(200));
    }
}
