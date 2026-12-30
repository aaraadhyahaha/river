//! What River asks Hyprland: the focused window, and Esc while dictating. Also the word hints.
use serde_json::Value;
use std::io::{Read, Write};
use std::os::unix::{fs::MetadataExt, net::UnixStream};
use std::path::{Path, PathBuf};
use std::time::Duration;

fn ask(what: &str) -> Option<String> {
    let dir = std::env::var("XDG_RUNTIME_DIR").ok()?;
    let id = std::env::var("HYPRLAND_INSTANCE_SIGNATURE").ok()?;
    let mut s = UnixStream::connect(format!("{dir}/hypr/{id}/.socket.sock")).ok()?;
    s.set_read_timeout(Some(Duration::from_millis(300))).ok()?;
    s.write_all(what.as_bytes()).ok()?;
    let mut out = String::new();
    s.read_to_string(&mut out).ok()?;
    Some(out)
}

#[derive(Clone, Default, Debug)]
pub struct Window {
    pub address: String,
    pub class: String,
    pub pid: i32,
    pub xwayland: bool,
    /// the lock screen is over it. Hyprland still calls it the active window
    pub locked: bool,
}

/// The focused window. Its title is never read. None: Hyprland did not answer.
pub fn focused() -> Option<Window> {
    let [v, lock] = parts(&ask("[[BATCH]]j/activewindow;j/locked")?)?;
    let text = |k: &str| v[k].as_str().unwrap_or_default().to_string();
    Some(Window { address: text("address"), class: text("class"), pid: v["pid"].as_i64().unwrap_or(0) as i32, xwayland: v["xwayland"] == true, locked: lock["locked"] == true })
}

/// The answers to a batch of questions.
fn parts<const N: usize>(answer: &str) -> Option<[Value; N]> {
    serde_json::Deserializer::from_str(answer).into_iter::<Value>().collect::<Result<Vec<_>, _>>().ok()?.try_into().ok()
}

/// The screen in use, in logical pixels, and what is where on it.
pub struct Screen {
    pub size: [i32; 2],
    pub window: Option<[i32; 4]>,
    pub pointer: [i32; 2],
    pub locked: bool,
}

pub fn screen() -> Option<Screen> {
    let [window, monitors, pointer, lock] = parts(&ask("[[BATCH]]j/activewindow;j/monitors;j/cursorpos;j/locked")?)?;
    Some(Screen { locked: lock["locked"] == true, ..look(window, monitors, pointer)? })
}

fn look(window: Value, monitors: Value, pointer: Value) -> Option<Screen> {
    let int = |v: &Value| Some(v.as_f64()?.round() as i32);
    let m = monitors.as_array()?.iter().find(|m| m["focused"] == true)?;
    let (x, y) = (int(&m["x"])?, int(&m["y"])?);
    let mut size = [&m["width"], &m["height"]].map(|v| (v.as_f64().unwrap_or(0.0) / m["scale"].as_f64().unwrap_or(1.0)).round() as i32);
    if m["transform"].as_i64()? % 2 == 1 { size.reverse(); } // it stands on its side
    let window = || Some([int(&window["at"][0])? - x, int(&window["at"][1])? - y, int(&window["size"][0])?, int(&window["size"][1])?]);
    Some(Screen { size, window: window(), pointer: [int(&pointer["x"])? - x, int(&pointer["y"])? - y], locked: false })
}

/// Launchers, menus and the like that can take the keyboard. Hyprland's focused window stays the same under them.
pub fn keyboard_layers() -> String {
    let lua = "local n = {} for _, l in ipairs(hl.get_layers({})) do if l.mapped and l.keyboard_interactivity ~= 0 then n[#n + 1] = l.address end end \
               table.sort(n) return table.concat(n, ' ')";
    ask(&format!("repl {lua}")).unwrap_or_default()
}

/// Esc belongs to River only while it is dictating. This removes just its own bind, never the user's.
pub fn grab_esc(yes: bool) {
    let free = "if river_esc then pcall(function() river_esc:remove() end) river_esc = nil end";
    let bind = r#"river_esc = hl.bind("Escape", hl.dsp.global("river:cancel"), { ignore_mods = true })"#;
    let r = ask(&if yes { format!("eval {free} {bind}") } else { format!("eval {free}") });
    if r.as_deref().map(str::trim) != Some("ok") { eprintln!("Esc bind: {r:?}"); }
}

const TERMINALS: [&str; 6] = ["kitty", "foot", "alacritty", "com.mitchellh.ghostty", "org.wezfurlong.wezterm", "org.gnome.ptyxis"];

/// The user's own word list, plus project and branch when a terminal is focused.
pub fn hints(w: &Window) -> Vec<String> {
    // read each time, so an edit counts at once. Tests use a list of their own: this one is live
    let list = std::env::var("RIVER_WORDS").unwrap_or(concat!(env!("CARGO_MANIFEST_DIR"), "/words.txt").into());
    let list = std::fs::read_to_string(list).unwrap_or_default();
    let mut words: Vec<String> = list.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty() && !l.starts_with('#')).collect();
    if TERMINALS.contains(&w.class.to_lowercase().as_str()) && let Some(dir) = terminal_dir(w.pid) {
        words.splice(0..0, project(&dir));
    }
    let mut seen = std::collections::HashSet::new();
    words.retain(|h| h.chars().count() <= 50 && seen.insert(h.clone()));
    words.truncate(100); // AssemblyAI's limits
    words
}

/// The folder of the program in front, in the tab that was typed in last.
fn terminal_dir(pid: i32) -> Option<PathBuf> {
    let children = std::fs::read_to_string(format!("/proc/{pid}/task/{pid}/children")).ok()?;
    let shell = children
        .split_whitespace()
        .filter_map(|c| {
            let tty = std::fs::read_link(format!("/proc/{c}/fd/0")).ok().filter(|t| t.starts_with("/dev/pts"))?;
            Some((std::fs::metadata(tty).ok()?.atime(), c))
        })
        .max()?
        .1;
    let stat = std::fs::read_to_string(format!("/proc/{shell}/stat")).ok()?;
    let front = stat.rsplit_once(')')?.1.split_whitespace().nth(5)?.to_string(); // tpgid
    std::fs::read_link(format!("/proc/{front}/cwd")).or_else(|_| std::fs::read_link(format!("/proc/{shell}/cwd"))).ok()
}

fn project(dir: &Path) -> Vec<String> {
    let Some(root) = dir.ancestors().find(|d| d.join(".git").exists()) else { return vec![] };
    let mut git = root.join(".git");
    if let Ok(link) = std::fs::read_to_string(&git) { // a worktree has a file here
        git = root.join(link.trim().trim_start_matches("gitdir:").trim());
    }
    let head = std::fs::read_to_string(git.join("HEAD")).unwrap_or_default();
    let branch = head.trim().strip_prefix("ref: refs/heads/").filter(|b| !["main", "master"].contains(b));
    root.file_name().map(|n| n.to_string_lossy().into_owned()).into_iter().chain(branch.map(String::from)).collect()
}

#[cfg(test)]
mod tests {
    #[test]
    fn places_are_relative_to_the_screen_in_use() {
        use serde_json::json;
        let m = json!([{"x": 0, "y": 0, "width": 1920, "height": 1080, "scale": 1.25, "transform": 0, "focused": false},
            {"x": 1536, "y": 0, "width": 2560, "height": 1440, "scale": 1.0, "transform": 1, "focused": true}]);
        let s = super::look(json!({"at": [1548, 40], "size": [700, 800]}), m.clone(), json!({"x": 1600, "y": 5})).unwrap();
        assert_eq!((s.size, s.window, s.pointer), ([1440, 2560], Some([12, 40, 700, 800]), [64, 5]));
        assert_eq!(super::look(json!({}), m, json!({"x": 0, "y": 0})).unwrap().window, None);
    }

    #[test]
    fn project_and_branch() {
        let d = std::env::temp_dir().join(format!("river-test-{}", std::process::id()));
        std::fs::create_dir_all(d.join("proj/.git")).unwrap();
        std::fs::create_dir_all(d.join("proj/src/deep")).unwrap();
        std::fs::write(d.join("proj/.git/HEAD"), "ref: refs/heads/feat/pill\n").unwrap();
        assert_eq!(super::project(&d.join("proj/src/deep")), ["proj", "feat/pill"]);
        std::fs::write(d.join("proj/.git/HEAD"), "ref: refs/heads/main\n").unwrap();
        assert_eq!(super::project(&d.join("proj")), ["proj"]);
        std::fs::create_dir_all(d.join("tree")).unwrap();
        std::fs::create_dir_all(d.join("proj/.git/worktrees/tree")).unwrap();
        std::fs::write(d.join("tree/.git"), "gitdir: ../proj/.git/worktrees/tree\n").unwrap();
        std::fs::write(d.join("proj/.git/worktrees/tree/HEAD"), "ref: refs/heads/fix-x\n").unwrap();
        assert_eq!(super::project(&d.join("tree")), ["tree", "fix-x"]);
        std::fs::remove_dir_all(d).unwrap();
    }
}
