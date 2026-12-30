//! The Wayland side: the two shortcuts, and typing as an input method.
use crate::clock;
use anyhow::{Context, Result};
use std::os::fd::{AsFd, AsRawFd, OwnedFd};
use std::time::{Duration, Instant};
use wayland_client::protocol::{wl_buffer, wl_compositor, wl_keyboard, wl_registry, wl_seat, wl_surface};
use wayland_client::{Connection, Dispatch, EventQueue, QueueHandle, WEnum, delegate_noop, globals};
use wayland_protocols::wp::single_pixel_buffer::v1::client::wp_single_pixel_buffer_manager_v1 as spb;
use wayland_protocols::wp::viewporter::client::{wp_viewport, wp_viewporter};
use wayland_protocols_hyprland::global_shortcuts::v1::client::{
    hyprland_global_shortcut_v1 as sc, hyprland_global_shortcuts_manager_v1 as scm,
};
use wayland_protocols_misc::zwp_input_method_v2::client::{
    zwp_input_method_manager_v2 as mgr, zwp_input_method_v2 as im, zwp_input_popup_surface_v2 as popup,
};
use wayland_protocols_misc::zwp_virtual_keyboard_v1::client::{zwp_virtual_keyboard_manager_v1 as vkm, zwp_virtual_keyboard_v1 as vk};

/// The largest text in one Wayland message: they end at 4096 bytes.
const MAX: usize = 3000;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Key { Down, Up, Cancel }

#[derive(Default, Clone, Debug)]
pub struct Field {
    pub active: bool,
    hint: u32,
    purpose: u32,
    before: Option<String>,
    /// a new number each time an app's field gets the focus
    pub turn: u32,
}

impl Field {
    pub fn secret(&self) -> bool {
        // purposes: 8 password, 9 pin. hints: 0x40 hidden text, 0x80 sensitive data
        self.active && (matches!(self.purpose, 8 | 9) || self.hint & 0xC0 != 0)
    }

    /// What goes before and after new text, so that it doesn't stick to its neighbours.
    pub fn spaces(&self) -> (&'static str, &'static str) {
        match self.before.as_deref().map(|b| b.chars().next_back()) {
            None => ("", " "), // the app doesn't say what is there
            Some(Some(c)) if !c.is_whitespace() && !"([{<\"'“‘/".contains(c) => (" ", ""),
            _ => ("", ""),
        }
    }

    /// The engines begin every text with a capital. In the middle of a sentence these words don't get one.
    /// Only words that are never a name; "A" can be a grade or a vitamin.
    pub fn fit(&self, text: &str) -> String {
        const SMALL: [&str; 40] = [
            "The", "An", "And", "But", "Or", "So", "If", "Then", "Than", "That", "This", "These", "Those", "It", "Its", "Is", "Are", "Was", "Were", "To",
            "Of", "On", "For", "From", "With", "By", "Because", "When", "While", "Which", "Where", "What", "How", "We", "You", "They", "There", "Not", "My", "Your",
        ];
        let before = self.before.as_deref().unwrap_or_default();
        let line = before.trim_end_matches([' ', '\u{a0}']);
        let word = text.split(|c: char| !c.is_alphanumeric()).next().unwrap_or_default();
        if line.ends_with(|c: char| c.is_alphabetic() || ",;".contains(c)) && SMALL.contains(&word) {
            text[..1].to_lowercase() + &text[1..]
        } else {
            text.to_string()
        }
    }
}

#[derive(Default)]
struct State {
    /// the text cursor, seen from our popup
    rect: Option<[i32; 4]>,
    pending: Field,
    now: Field,
    serial: u32,
    unavailable: bool,
    /// the user's own key layout: format, file and size
    layout: Option<(u32, OwnedFd, u32)>,
    keys: Vec<(Key, Instant)>,
}

impl Dispatch<wl_registry::WlRegistry, globals::GlobalListContents> for State {
    fn event(_: &mut Self, _: &wl_registry::WlRegistry, _: wl_registry::Event, _: &globals::GlobalListContents, _: &Connection, _: &QueueHandle<Self>) {}
}

impl Dispatch<sc::HyprlandGlobalShortcutV1, bool> for State {
    fn event(s: &mut Self, _: &sc::HyprlandGlobalShortcutV1, e: sc::Event, cancel: &bool, _: &Connection, _: &QueueHandle<Self>) {
        let (down, hi, lo, ns) = match e {
            sc::Event::Pressed { tv_sec_hi, tv_sec_lo, tv_nsec } => (true, tv_sec_hi, tv_sec_lo, tv_nsec),
            sc::Event::Released { tv_sec_hi, tv_sec_lo, tv_nsec } => (false, tv_sec_hi, tv_sec_lo, tv_nsec),
            _ => return,
        };
        let key = match (down, cancel) {
            (true, false) => Key::Down,
            (false, false) => Key::Up,
            (true, true) => Key::Cancel,
            _ => return,
        };
        // its own time, not the time it is read: a tap read late looked like a hold, and ended at once
        s.keys.push((key, clock::from_compositor(Duration::new((hi as u64) << 32 | lo as u64, ns))));
    }
}

impl Dispatch<im::ZwpInputMethodV2, ()> for State {
    fn event(s: &mut Self, _: &im::ZwpInputMethodV2, e: im::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        match e {
            im::Event::Activate => s.pending = Field { active: true, turn: s.pending.turn + 1, ..Default::default() },
            im::Event::Deactivate => s.pending.active = false,
            im::Event::SurroundingText { text, cursor, anchor } => {
                s.pending.before = Some(text.get(..cursor.min(anchor) as usize).unwrap_or_default().to_string());
            }
            im::Event::ContentType { hint, purpose } => {
                s.pending.hint = match hint { WEnum::Value(v) => v.bits(), WEnum::Unknown(v) => v };
                s.pending.purpose = match purpose { WEnum::Value(v) => v as u32, WEnum::Unknown(v) => v };
            }
            im::Event::Done => {
                s.serial += 1;
                s.now = s.pending.clone();
            }
            im::Event::Unavailable => s.unavailable = true,
            _ => {}
        }
    }
}

impl Dispatch<popup::ZwpInputPopupSurfaceV2, ()> for State {
    fn event(s: &mut Self, _: &popup::ZwpInputPopupSurfaceV2, e: popup::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        let popup::Event::TextInputRectangle { x, y, width, height } = e else { return };
        s.rect = Some([x, y, width, height]);
    }
}

impl Dispatch<wl_keyboard::WlKeyboard, ()> for State {
    fn event(s: &mut Self, _: &wl_keyboard::WlKeyboard, e: wl_keyboard::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        if let wl_keyboard::Event::Keymap { format, fd, size } = e {
            s.layout = Some((format.into(), fd, size));
        }
    }
}

delegate_noop!(State: ignore wl_seat::WlSeat);
delegate_noop!(State: wl_compositor::WlCompositor);
delegate_noop!(State: ignore wl_surface::WlSurface);
delegate_noop!(State: ignore wl_buffer::WlBuffer);
delegate_noop!(State: spb::WpSinglePixelBufferManagerV1);
delegate_noop!(State: wp_viewporter::WpViewporter);
delegate_noop!(State: wp_viewport::WpViewport);
delegate_noop!(State: vkm::ZwpVirtualKeyboardManagerV1);
delegate_noop!(State: vk::ZwpVirtualKeyboardV1);
delegate_noop!(State: mgr::ZwpInputMethodManagerV2);
delegate_noop!(State: scm::HyprlandGlobalShortcutsManagerV1);

pub struct Typing {
    conn: Connection,
    q: EventQueue<State>,
    s: State,
    method: im::ZwpInputMethodV2,
    seat: wl_seat::WlSeat,
    keyboards: vkm::ZwpVirtualKeyboardManagerV1,
    finder: Finder,
    _shortcuts: [sc::HyprlandGlobalShortcutV1; 2],
}

/// Finds the text cursor on screen, with an invisible input popup.
struct Finder {
    surface: wl_surface::WlSurface,
    viewport: wp_viewport::WpViewport,
    /// the room below the cursor the last time
    room: i32,
}

impl Typing {
    /// None: another input method has the place.
    pub fn connect() -> Result<Option<Self>> {
        let conn = Connection::connect_to_env()?;
        let (list, mut q) = globals::registry_queue_init::<State>(&conn)?;
        let qh = q.handle();
        let seat: wl_seat::WlSeat = list.bind(&qh, 1..=1, ())?;
        let m: mgr::ZwpInputMethodManagerV2 = list.bind(&qh, 1..=1, ()).context("the compositor has no input-method-v2")?;
        let g: scm::HyprlandGlobalShortcutsManagerV1 = list.bind(&qh, 1..=1, ()).context("River needs Hyprland's global shortcuts")?;
        let keyboards: vkm::ZwpVirtualKeyboardManagerV1 = list.bind(&qh, 1..=1, ())?;
        seat.get_keyboard(&qh, ());
        let method = m.get_input_method(&seat, &qh, ());
        let surface = list.bind::<wl_compositor::WlCompositor, _, _>(&qh, 4..=4, ())?.create_surface(&qh, ());
        let viewport = list.bind::<wp_viewporter::WpViewporter, _, _>(&qh, 1..=1, ())?.get_viewport(&surface, &qh, ());
        let buffer = list.bind::<spb::WpSinglePixelBufferManagerV1, _, _>(&qh, 1..=1, ())?.create_u32_rgba_buffer(0, 0, 0, 0, &qh, ());
        method.get_input_popup_surface(&surface, &qh, ());
        surface.attach(Some(&buffer), 0, 0);
        viewport.set_destination(1, 1);
        surface.commit();
        let finder = Finder { surface, viewport, room: 0 };
        let _shortcuts = [
            g.register_shortcut("talk".into(), "river".into(), "Hold to talk, tap for hands-free".into(), "Right Alt".into(), &qh, false),
            g.register_shortcut("cancel".into(), "river".into(), "Throw the dictation away".into(), "Esc".into(), &qh, true),
        ];
        let mut s = State::default();
        q.roundtrip(&mut s)?;
        q.roundtrip(&mut s)?;
        if s.unavailable { return Ok(None); }
        Ok(Some(Typing { conn, q, s, method, seat, keyboards, finder, _shortcuts }))
    }

    /// Sleeps until Wayland, `wake` or the timeout (ms, -1 for none) has something, and returns the keys pressed.
    pub fn wait(&mut self, wake: i32, timeout: i32) -> Result<Vec<(Key, Instant)>> {
        self.q.dispatch_pending(&mut self.s)?;
        self.q.flush()?;
        if self.s.keys.is_empty() && let Some(guard) = self.q.prepare_read() {
            let fd = |fd| libc::pollfd { fd, events: libc::POLLIN, revents: 0 };
            let mut p = [fd(self.conn.as_fd().as_raw_fd()), fd(wake)];
            unsafe { libc::poll(p.as_mut_ptr(), 2, timeout) };
            if p[0].revents != 0 { guard.read()?; }
            if p[1].revents != 0 { let mut n = 0u64; unsafe { libc::read(wake, (&raw mut n).cast(), 8) }; }
        }
        self.q.dispatch_pending(&mut self.s)?;
        anyhow::ensure!(!self.s.unavailable, "another input method took over");
        Ok(std::mem::take(&mut self.s.keys))
    }

    /// The last thing heard about the focused field is that it is a password field.
    pub fn on_secret(&self) -> bool {
        self.s.now.secret()
    }

    /// The focused text field as of right now.
    pub fn field(&mut self) -> Result<Field> {
        self.q.roundtrip(&mut self.s)?;
        Ok(self.s.now.clone())
    }

    /// Asks where the cursor is, seen from a popup of this size.
    fn cursor_from(&mut self, w: i32, h: i32) -> Result<Option<[i32; 4]>> {
        self.s.rect = None;
        self.finder.viewport.set_destination(w, h);
        self.finder.surface.commit();
        self.q.roundtrip(&mut self.s)?;
        Ok(self.s.rect)
    }

    /// The text cursor on a screen of this size: x, y, width, height. None: no text field, or the app doesn't say.
    /// The compositor only tells where the cursor is from our popup, so its place is worked out from how it moves the
    /// popup to keep it on the screen.
    pub fn cursor(&mut self, [sw, sh]: [i32; 2]) -> Result<Option<[i32; 4]>> {
        if !self.s.now.active { return Ok(None); }
        // as wide as the screen: the popup is pushed left by exactly the cursor's x
        let Some([x, _, w, h]) = self.cursor_from(sw, 1)? else { return Ok(None) };
        // Hyprland's stand-in when the app never said
        if (w, h) == (500, 500) { self.cursor_from(1, 1)?; return Ok(None); }
        // one pixel wide from here on: for a moment the popup takes the pointer where it is
        // the tallest popup that still fits below is the room there. Mostly it is what it was the last time
        let (mut lo, mut hi) = (0, sh);
        let mut guesses = [self.finder.room, self.finder.room + 1].into_iter();
        while lo < hi {
            let tall = guesses.next().map_or((lo + hi + 1) / 2, |g| g.clamp(lo + 1, hi));
            let Some([_, y, ..]) = self.cursor_from(1, tall)? else { return Ok(None) };
            if y <= 0 { lo = tall } else { hi = tall - 1 }
        }
        self.finder.room = lo;
        self.cursor_from(1, 1)?;
        Ok(Some([x, sh - lo - h, w, h]))
    }

    /// Underlined text at the cursor. A long one shows only its end.
    pub fn live(&mut self, text: &str) -> Result<()> {
        let from = (text.len().saturating_sub(MAX)..).find(|i| text.is_char_boundary(*i)).unwrap_or(0);
        let n = (text.len() - from) as i32;
        self.method.set_preedit_string(text[from..].into(), n, n);
        self.method.commit(self.s.serial);
        self.q.flush()?;
        Ok(())
    }

    /// Replaces the live text for good.
    pub fn commit(&mut self, text: &str) -> Result<()> {
        for part in pieces(text) {
            self.method.commit_string(part.into());
            self.method.commit(self.s.serial);
            self.q.roundtrip(&mut self.s)?;
        }
        Ok(())
    }
}

impl Typing {
    /// Presses the keys for `text`, for X11 apps. It uses the layout the user already has: with one of its own, X11
    /// apps can read the keys by the old layout, and then any key can come out. False if a character has no key.
    pub fn press_keys(&mut self, text: &str) -> Result<bool> {
        let text = plain(text);
        let Some(codes) = text.chars().map(us_key).collect::<Option<Vec<_>>>() else { return Ok(false) };
        let Some((format, fd, size)) = &self.s.layout else { return Ok(false) };
        let kb = self.keyboards.create_virtual_keyboard(&self.seat, &self.q.handle(), ());
        kb.keymap(*format, fd.as_fd(), *size);
        let t = Instant::now();
        for (n, (code, shift)) in codes.into_iter().enumerate() {
            let now = t.elapsed().as_millis() as u32;
            if shift { kb.key(now, SHIFT, 1); }
            kb.modifiers(shift as u32, 0, 0, 0);
            kb.key(now, code, 1);
            kb.key(now, code, 0);
            if shift { kb.key(now, SHIFT, 0); }
            kb.modifiers(0, 0, 0, 0);
            if n % 16 == 15 { self.q.roundtrip(&mut self.s)?; }
        }
        self.q.roundtrip(&mut self.s)?;
        kb.destroy();
        self.q.flush()?;
        Ok(true)
    }
}

const SHIFT: u32 = 42;

/// The way to write a sign with ordinary keys: "H₂O → H⁺" is "H2O -> H+". Others stay as they are.
fn plain(text: &str) -> String {
    const SMALL: [(&str, &str); 2] = [("₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", "0123456789+-=()"), ("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾", "0123456789+-=()")];
    const SIGNS: [(&str, &str); 25] = [
        ("‘", "'"), ("’", "'"), ("“", "\""), ("”", "\""), ("–", "-"), ("—", "-"), ("−", "-"), ("…", "..."), ("→", "->"), ("⇌", "<=>"), ("×", "x"), ("·", "."),
        ("°", " deg "), ("Δ", "delta "), ("α", "alpha"), ("β", "beta"), ("γ", "gamma"), ("δ", "delta"), ("λ", "lambda"), ("Λ", "Lambda"), ("μ", "u"), ("µ", "u"), ("π", "pi"), ("σ", "sigma"), ("ⁿ", "n"),
    ];
    text.chars().map(|c| {
        let small = SMALL.iter().find_map(|(from, to)| from.chars().zip(to.chars()).find(|p| p.0 == c)).map(|p| p.1.to_string());
        small.or_else(|| SIGNS.iter().find(|p| p.0.starts_with(c)).map(|p| p.1.to_string())).unwrap_or(c.to_string())
    }).collect()
}

/// Key code and Shift for a character on the US layout. Only printable ones: no Enter, no Tab.
fn us_key(c: char) -> Option<(u32, bool)> {
    const ROWS: [(u32, &str, &str); 5] = [
        (2, "1234567890-=", "!@#$%^&*()_+"),
        (16, "qwertyuiop[]", "QWERTYUIOP{}"),
        (30, "asdfghjkl;'`", "ASDFGHJKL:\"~"),
        (43, "\\zxcvbnm,./", "|ZXCVBNM<>?"),
        (57, " ", " "),
    ];
    ROWS.iter().find_map(|(first, plain, shifted)| {
        let at = |row: &str| row.find(c).map(|i| first + i as u32);
        at(plain).map(|k| (k, false)).or_else(|| at(shifted).map(|k| (k, true)))
    })
}

fn pieces(mut text: &str) -> Vec<&str> {
    let mut out = vec![];
    while !text.is_empty() {
        let end = (0..=text.len().min(MAX)).rev().find(|i| text.is_char_boundary(*i)).unwrap();
        out.push(&text[..end]);
        text = &text[end..];
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_cut_between_characters() {
        let t = "é’x".repeat(2000);
        assert!(pieces(&t).iter().all(|p| p.len() <= MAX && !p.is_empty()));
        assert_eq!(pieces(&t).concat(), t);
        assert!(pieces("").is_empty());
    }

    #[test]
    fn spaces_depend_on_what_is_before() {
        let f = |b: Option<&str>| Field { active: true, before: b.map(String::from), ..Default::default() }.spaces();
        assert_eq!(f(None), ("", " "));
        assert_eq!(f(Some("")), ("", ""));
        assert_eq!(f(Some("Done.")), (" ", ""));
        assert_eq!(f(Some("Done. ")), ("", ""));
        assert_eq!(f(Some("see (")), ("", ""));
    }

    #[test]
    fn no_capital_in_the_middle_of_a_sentence() {
        let f = |b: Option<&str>, t: &str| Field { active: true, before: b.map(String::from), ..Default::default() }.fit(t);
        for b in ["Open", "Open ", "If so, ", "Open\u{a0}"] { assert_eq!(f(Some(b), "The config file."), "the config file."); }
        for b in ["", "Done.", "Done. ", "Really? ", "Heading\n", "Note: ", "- ", "see ("] { assert_eq!(f(Some(b), "The config file."), "The config file."); }
        assert_eq!(f(None, "The config file."), "The config file.");
        for t in ["Todoist is open.", "I think so.", "IT support", "A", "Theo", "É", "", "ΔG"] { assert_eq!(f(Some("Open "), t), t); }
    }

    #[test]
    fn every_printable_key_and_nothing_else() {
        assert!((' '..='~').all(|c| us_key(c).is_some()));
        assert!(['\n', '\r', '\t', '\x08', '\x1b', 'é'].iter().all(|c| us_key(*c).is_none()));
        assert_eq!([us_key('a'), us_key('Z'), us_key('?'), us_key('0')], [Some((30, false)), Some((44, true)), Some((53, true)), Some((11, false))]);
    }

    #[test]
    fn signs_have_ordinary_keys() {
        assert_eq!(plain("SO₄²⁻ + 2H⁺ ⇌ x → “it’s…” é"), "SO42- + 2H+ <=> x -> \"it's...\" é");
        assert!(plain("ΔG° = −nFE°, 1.8 × 10⁻¹⁰, α-D-glucose").chars().all(|c| us_key(c).is_some()));
    }

    #[test]
    fn passwords_are_secret() {
        assert!(Field { active: true, purpose: 8, ..Default::default() }.secret());
        assert!(Field { active: true, hint: 0x80, ..Default::default() }.secret());
        assert!(!Field { active: true, purpose: 13, ..Default::default() }.secret());
    }
}
