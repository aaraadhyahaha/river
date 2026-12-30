//! Registers the global shortcut river:talk and prints its press and release. Lab only: stdin also drives a virtual
//! keyboard with the us layout: `down CODE`, `up CODE` (evdev codes), `quit`.
use anyhow::Result;
use std::io::{BufRead, Write};
use std::os::fd::{AsFd, AsRawFd};
use std::sync::mpsc;
use std::time::Instant;
use wayland_client::protocol::{wl_registry, wl_seat};
use wayland_client::{Connection, Dispatch, QueueHandle, delegate_noop, globals};
use wayland_protocols_hyprland::global_shortcuts::v1::client::{
    hyprland_global_shortcut_v1 as sc, hyprland_global_shortcuts_manager_v1 as scm,
};
use wayland_protocols_misc::zwp_virtual_keyboard_v1::client::{
    zwp_virtual_keyboard_manager_v1 as vkm, zwp_virtual_keyboard_v1 as vk,
};

struct State(Instant);
impl Dispatch<wl_registry::WlRegistry, globals::GlobalListContents> for State {
    fn event(_: &mut Self, _: &wl_registry::WlRegistry, _: wl_registry::Event, _: &globals::GlobalListContents, _: &Connection, _: &QueueHandle<Self>) {}
}
impl Dispatch<sc::HyprlandGlobalShortcutV1, ()> for State {
    fn event(s: &mut Self, _: &sc::HyprlandGlobalShortcutV1, e: sc::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        let what = match e { sc::Event::Pressed { .. } => "PRESSED", sc::Event::Released { .. } => "RELEASED", _ => return };
        println!("{:8.1} ms   {what}", s.0.elapsed().as_secs_f64() * 1e3);
        let _ = std::io::stdout().flush();
    }
}
delegate_noop!(State: ignore wl_seat::WlSeat);
delegate_noop!(State: scm::HyprlandGlobalShortcutsManagerV1);
delegate_noop!(State: vkm::ZwpVirtualKeyboardManagerV1);
delegate_noop!(State: vk::ZwpVirtualKeyboardV1);

const MODS: [(u32, u32); 6] = [(42, 1), (54, 1), (29, 4), (56, 8), (100, 8), (125, 64)]; // evdev code, xkb mask

pub fn run() -> Result<()> {
    anyhow::ensure!(std::env::var("XDG_RUNTIME_DIR")?.contains("/dl/"), "lab only");
    let conn = Connection::connect_to_env()?;
    let (list, mut q) = globals::registry_queue_init::<State>(&conn)?;
    let qh = q.handle();
    let seat: wl_seat::WlSeat = list.bind(&qh, 1..=1, ())?;
    let m: scm::HyprlandGlobalShortcutsManagerV1 = list.bind(&qh, 1..=1, ())?;
    // PROBE_ONLY_KEYBOARD: leave the shortcut to the real service
    let _talk = std::env::var_os("PROBE_ONLY_KEYBOARD").is_none()
        .then(|| m.register_shortcut("talk".into(), "river".into(), "Hold to talk".into(), "Right Alt".into(), &qh, ()));
    let keyboards: vkm::ZwpVirtualKeyboardManagerV1 = list.bind(&qh, 1..=1, ())?;
    let kb = keyboards.create_virtual_keyboard(&seat, &qh, ());
    let map = std::process::Command::new("xkbcli").args(["compile-keymap", "--layout", "us"]).output()?.stdout;
    let path = std::path::Path::new(&std::env::var("XDG_RUNTIME_DIR")?).join("probe-keymap");
    std::fs::write(&path, [&map[..], b"\0"].concat())?;
    let file = std::fs::File::open(&path)?;
    kb.keymap(1, file.as_fd(), map.len() as u32 + 1);
    let mut s = State(Instant::now());
    q.roundtrip(&mut s)?;
    println!("ready");
    std::io::stdout().flush()?;
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        for l in std::io::stdin().lock().lines().map_while(Result::ok) { let _ = tx.send(l); }
        let _ = tx.send("quit".into());
    });
    let mut mods = 0;
    loop {
        q.flush()?;
        if let Some(guard) = q.prepare_read() {
            let mut p = libc::pollfd { fd: conn.as_fd().as_raw_fd(), events: libc::POLLIN, revents: 0 };
            if unsafe { libc::poll(&mut p, 1, 2) } > 0 { guard.read()?; }
        }
        q.dispatch_pending(&mut s)?;
        while let Ok(l) = rx.try_recv() {
            let (cmd, n) = l.split_once(' ').unwrap_or((&l, "0"));
            let code: u32 = n.parse()?;
            if cmd == "quit" { return Ok(()); }
            let down = cmd == "down";
            println!("{:8.1} ms {cmd} {code}", s.0.elapsed().as_secs_f64() * 1e3);
            kb.key(s.0.elapsed().as_millis() as u32, code, down as u32);
            if let Some((_, bit)) = MODS.iter().find(|(c, _)| *c == code) {
                mods = if down { mods | bit } else { mods & !bit };
                kb.modifiers(mods, 0, 0, 0);
            }
            q.flush()?;
        }
    }
}
