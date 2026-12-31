//! What the pill in the shell is told: one JSON object per line, over a socket the shell listens on
//! (`service/river.ts` in ~/.config/ags has the other end). With no shell there, `send` says so.
//!
//!   {"t":"start"}                                      a new dictation
//!   {"t":"listen","ms":1200,"hands":false,"backup":false,"muted":false}
//!   {"t":"stop","words":true}                          a key ended the listening; `wait` follows within 0.2 s. Can come twice.
//!                                                      `words`: some were heard already
//!   {"t":"wait","backup":false,"words":true}           the audio has ended, the text is on its way. `words`: some were heard
//!                                                      so far. It comes again when that or `backup` changes
//!   {"t":"end"}                                        no dictation is going on any more. With "cancelled":true: Esc ended it
//!   {"t":"level","db":-31.5}                           20 ms of audio; null is digital silence
//!   {"t":"place","screen":[w,h],"win":[x,y,w,h],"caret":[x,y,w,h],"pointer":[x,y]}   win and caret can be null
//!   {"t":"note","icon":"lock","text":"...","alert":false}   said once. With "empty":true: nothing was said
use serde_json::{Value, json};
use std::io::Write;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::net::UnixStream;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};

#[derive(Default)]
pub struct Pill {
    s: Mutex<Option<UnixStream>>,
    /// connected since `is_new` was last asked
    new: AtomicBool,
}

/// Never waits: a stuck shell must not hold up the typing. `UnixStream::connect` would, once the shell's queue is full.
fn connect(path: &str) -> Option<UnixStream> {
    let mut a: libc::sockaddr_un = unsafe { std::mem::zeroed() };
    if path.len() >= a.sun_path.len() { return None; }
    a.sun_family = libc::AF_UNIX as _;
    for (to, from) in a.sun_path.iter_mut().zip(path.bytes()) { *to = from as _; }
    let fd = unsafe { libc::socket(libc::AF_UNIX, libc::SOCK_STREAM | libc::SOCK_NONBLOCK | libc::SOCK_CLOEXEC, 0) };
    if fd < 0 { return None; }
    let fd = unsafe { OwnedFd::from_raw_fd(fd) };
    let ok = unsafe { libc::connect(fd.as_raw_fd(), (&raw const a).cast(), size_of_val(&a) as _) } == 0;
    ok.then(|| fd.into())
}

impl Pill {
    fn connect(&self) -> Option<UnixStream> {
        let s = connect(&format!("{}/river-pill.sock", std::env::var("XDG_RUNTIME_DIR").ok()?))?;
        self.new.store(true, SeqCst);
        Some(s)
    }

    /// Someone new is listening, who doesn't know yet what is going on.
    pub fn is_new(&self) -> bool {
        self.new.swap(false, SeqCst)
    }

    /// False: nobody is showing it. A line that doesn't fit drops the connection, so half a line is never followed by another.
    pub fn send(&self, v: Value) -> bool {
        let line = format!("{v}\n");
        let mut s = self.s.lock().unwrap();
        // the second try is for a shell that was restarted since
        for _ in 0..2 {
            if s.is_none() { *s = self.connect(); }
            let Some(c) = s.as_mut() else { return false };
            if c.write_all(line.as_bytes()).is_ok() { return true; }
            *s = None;
        }
        false
    }

    /// Someone is there to show it.
    pub fn up(&self) -> bool {
        let mut s = self.s.lock().unwrap();
        if s.is_none() { *s = self.connect(); }
        s.is_some()
    }

    /// Called from the audio thread 50 times a second: it never connects.
    pub fn level(&self, db: Option<f64>) {
        let mut s = self.s.lock().unwrap();
        if let Some(c) = s.as_mut() && c.write_all(format!("{}\n", json!({"t": "level", "db": db})).as_bytes()).is_err() { *s = None; }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_shell_that_takes_no_calls_is_not_waited_for() {
        let path = format!("{}/river-pill-{}.sock", std::env::temp_dir().display(), std::process::id());
        assert!(super::connect(&path).is_none());
        let l = std::os::unix::net::UnixListener::bind(&path).unwrap();
        unsafe { libc::listen(std::os::fd::AsRawFd::as_raw_fd(&l), 1) };
        let calls: Vec<_> = (0..5).map(|_| super::connect(&path)).collect();
        std::fs::remove_file(&path).unwrap();
        assert!(calls[0].is_some() && calls[4].is_none());
    }
}
