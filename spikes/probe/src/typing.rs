//! Commands on stdin, one per line: `pre TEXT` (live text), `commit TEXT`, `caret W H` (monitor size,
//! logical px), `state`, `quit`. One JSON line per answer on stdout.
use anyhow::{Context, Result};
use serde_json::json;
use std::io::{BufRead, Write};
use std::os::fd::{AsFd, AsRawFd};
use std::sync::mpsc;
use std::time::Instant;
use wayland_client::protocol::{wl_buffer, wl_compositor, wl_region, wl_registry, wl_seat, wl_surface};
use wayland_client::{Connection, Dispatch, EventQueue, QueueHandle, WEnum, delegate_noop, globals};
use wayland_protocols::wp::single_pixel_buffer::v1::client::wp_single_pixel_buffer_manager_v1 as spb;
use wayland_protocols::wp::viewporter::client::{wp_viewport, wp_viewporter};
use wayland_protocols_misc::zwp_input_method_v2::client::{
    zwp_input_method_manager_v2 as mgr, zwp_input_method_v2 as im, zwp_input_popup_surface_v2 as popup,
};

#[derive(Default, Clone, Debug)]
struct Field {
    active: bool,
    hint: u32,
    purpose: u32,
    surrounding: Option<(String, u32, u32)>,
}

#[derive(Default)]
struct State {
    pending: Field,
    now: Field,
    serial: u32,
    unavailable: bool,
    rect: Option<(i32, i32, i32, i32)>,
}

impl Dispatch<wl_registry::WlRegistry, globals::GlobalListContents> for State {
    fn event(_: &mut Self, _: &wl_registry::WlRegistry, _: wl_registry::Event, _: &globals::GlobalListContents, _: &Connection, _: &QueueHandle<Self>) {}
}

impl Dispatch<im::ZwpInputMethodV2, ()> for State {
    fn event(s: &mut Self, _: &im::ZwpInputMethodV2, e: im::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        match e {
            im::Event::Activate => s.pending = Field { active: true, ..Default::default() },
            im::Event::Deactivate => s.pending.active = false,
            im::Event::SurroundingText { text, cursor, anchor } => s.pending.surrounding = Some((text, cursor, anchor)),
            im::Event::ContentType { hint, purpose } => {
                s.pending.hint = match hint { WEnum::Value(v) => v.bits(), WEnum::Unknown(v) => v };
                s.pending.purpose = match purpose { WEnum::Value(v) => v as u32, WEnum::Unknown(v) => v };
            }
            im::Event::Done => {
                s.serial += 1;
                let was = s.now.active;
                s.now = s.pending.clone();
                if was != s.now.active {
                    say(json!({"event": if s.now.active { "activate" } else { "deactivate" }, "purpose": s.now.purpose, "hint": s.now.hint}));
                }
            }
            im::Event::Unavailable => s.unavailable = true,
            _ => {}
        }
    }
}

impl Dispatch<popup::ZwpInputPopupSurfaceV2, ()> for State {
    fn event(s: &mut Self, _: &popup::ZwpInputPopupSurfaceV2, e: popup::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        if let popup::Event::TextInputRectangle { x, y, width, height } = e {
            s.rect = Some((x, y, width, height));
        }
    }
}

delegate_noop!(State: ignore wl_seat::WlSeat);
delegate_noop!(State: wl_compositor::WlCompositor);
delegate_noop!(State: ignore wl_surface::WlSurface);
delegate_noop!(State: wl_region::WlRegion);
delegate_noop!(State: ignore wl_buffer::WlBuffer);
delegate_noop!(State: spb::WpSinglePixelBufferManagerV1);
delegate_noop!(State: wp_viewporter::WpViewporter);
delegate_noop!(State: wp_viewport::WpViewport);
delegate_noop!(State: mgr::ZwpInputMethodManagerV2);

fn say(v: serde_json::Value) {
    let mut o = std::io::stdout().lock();
    let _ = writeln!(o, "{v}");
    let _ = o.flush();
}

struct Finder {
    surface: wl_surface::WlSurface,
    viewport: wp_viewport::WpViewport,
}

impl Finder {
    /// The rectangle is relative to our popup, so its place on screen has to be worked out from how the
    /// compositor moves the popup to keep it on the monitor.
    fn ask(&self, q: &mut EventQueue<State>, s: &mut State, w: i32, h: i32) -> Result<Option<(i32, i32, i32, i32)>> {
        s.rect = None;
        self.viewport.set_destination(w, h);
        self.surface.commit();
        q.roundtrip(s)?;
        Ok(s.rect)
    }

    fn caret(&self, q: &mut EventQueue<State>, s: &mut State, mw: i32, mh: i32) -> Result<serde_json::Value> {
        let t = Instant::now();
        // as wide as the monitor: the popup is pushed left by exactly the caret's x
        let Some((x, _, w, h)) = self.ask(q, s, mw, 1)? else { return Ok(json!({"caret": null})) };
        // the tallest popup that still fits below the caret gives the caret's bottom edge
        let (mut lo, mut hi, mut asks) = (0, mh, 1);
        while lo < hi {
            let mid = (lo + hi + 1) / 2;
            let Some((_, y, ..)) = self.ask(q, s, mw, mid)? else { break };
            asks += 1;
            if y <= 0 { lo = mid } else { hi = mid - 1 }
        }
        self.ask(q, s, 1, 1)?;
        Ok(json!({"caret": {"x": x, "y": mh - lo - h, "w": w, "h": h}, "asks": asks, "ms": t.elapsed().as_secs_f64() * 1e3}))
    }
}

pub fn run() -> Result<()> {
    let conn = Connection::connect_to_env()?;
    let (list, mut q) = globals::registry_queue_init::<State>(&conn)?;
    let qh = q.handle();
    let seat: wl_seat::WlSeat = list.bind(&qh, 1..=1, ())?;
    let comp: wl_compositor::WlCompositor = list.bind(&qh, 4..=4, ())?;
    let vp: wp_viewporter::WpViewporter = list.bind(&qh, 1..=1, ())?;
    let px: spb::WpSinglePixelBufferManagerV1 = list.bind(&qh, 1..=1, ())?;
    let m: mgr::ZwpInputMethodManagerV2 = list.bind(&qh, 1..=1, ()).context("no input-method-v2")?;
    let mut s = State::default();
    let method = m.get_input_method(&seat, &qh, ());

    let surface = comp.create_surface(&qh, ());
    let region = comp.create_region(&qh, ());
    surface.set_input_region(Some(&region));
    let viewport = vp.get_viewport(&surface, &qh, ());
    let _popup = method.get_input_popup_surface(&surface, &qh, ());
    let buffer = px.create_u32_rgba_buffer(0, 0, 0, 0, &qh, ());
    surface.attach(Some(&buffer), 0, 0);
    viewport.set_destination(1, 1);
    surface.commit();
    let finder = Finder { surface, viewport };
    q.roundtrip(&mut s)?;
    q.roundtrip(&mut s)?;
    say(json!({"event": "ready", "unavailable": s.unavailable}));

    let (tx, rx) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for l in std::io::stdin().lock().lines().map_while(Result::ok) {
            let _ = tx.send(l);
        }
        let _ = tx.send("quit".into());
    });

    loop {
        q.flush()?;
        q.dispatch_pending(&mut s)?;
        if let Some(guard) = q.prepare_read() {
            let mut p = libc::pollfd { fd: conn.as_fd().as_raw_fd(), events: libc::POLLIN, revents: 0 };
            if unsafe { libc::poll(&mut p, 1, 5) } > 0 { guard.read()?; }
        }
        q.dispatch_pending(&mut s)?;
        while let Ok(line) = rx.try_recv() {
            let (cmd, arg) = line.split_once(' ').unwrap_or((&line, ""));
            match cmd {
                "pre" => {
                    let n = arg.len() as i32;
                    method.set_preedit_string(arg.into(), n, n);
                    method.commit(s.serial);
                    q.roundtrip(&mut s)?;
                    say(json!({"pre": arg, "active": s.now.active}));
                }
                "commit" => {
                    method.commit_string(arg.into());
                    method.commit(s.serial);
                    q.roundtrip(&mut s)?;
                    say(json!({"commit": arg, "active": s.now.active}));
                }
                "caret" => {
                    let mut n = arg.split(' ').filter_map(|v| v.parse::<i32>().ok());
                    let (w, h) = (n.next().unwrap_or(1920), n.next().unwrap_or(1080));
                    say(finder.caret(&mut q, &mut s, w, h)?);
                }
                "state" => say(json!({"active": s.now.active, "purpose": s.now.purpose, "hint": s.now.hint, "surrounding": s.now.surrounding})),
                "quit" => return Ok(()),
                _ => say(json!({"error": line})),
            }
        }
    }
}
