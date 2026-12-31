"""Drives River in the nested lab (dock-lab/start.sh, env.sh sourced), with recordings played into a null sink as the mic.

    python3 lab/drive.py apps|safety|edge|feed   needs: Alt_R bound in the lab, a null sink `river_test`, RP_TMP with bin/ and short.wav
    RIVER_BIN: another binary to test. Only `feed` listens like the shell's pill does; the others get River's notifications."""
import fcntl, json, os, random, signal, socket, struct, subprocess, sys, tempfile, termios, threading, time, wave
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); PAGE = ROOT + "/spikes/probe/lab"
assert "/dl/" in os.environ["XDG_RUNTIME_DIR"], "not in the lab"
# without it pw-play uses the real speakers, and River hears whatever is there: it happened on 2026-12-29
assert "\triver_test\t" in subprocess.run(["pactl", "list", "short", "sinks"], capture_output=True, text=True, env={**os.environ, "XDG_RUNTIME_DIR": "/run/user/%d" % os.getuid()}).stdout, "no silent sink: pactl load-module module-null-sink sink_name=river_test"
TMP = os.environ["RP_TMP"]; SHORT = TMP + "/short.wav"; REC = ROOT + "/bench/recordings/"
REAL = "/run/user/%d" % os.getuid(); tmp = tempfile.mkdtemp(prefix="drive-", dir=TMP); os.environ.pop("DISPLAY", None)
procs, bad = [], []
def start(cmd, **kw):
    log = open(f"{tmp}/{os.path.basename(cmd[0])}.log", "w"); p = subprocess.Popen(cmd, stdout=log, stderr=log, start_new_session=True, **kw); procs.append(p); return p
def hy(*a): return subprocess.run(["hyprctl", *a], capture_output=True, text=True).stdout
def clients(): return json.loads(hy("clients", "-j") or "[]")
def wait(f, s=30):
    end = time.time() + s
    while time.time() < end:
        r = f()
        if r: return r
        time.sleep(.05)
def new_window(cmd, title=""):
    old = {c["address"] for c in clients()}; start(cmd)
    c = wait(lambda: [c for c in clients() if c["address"] not in old and c["mapped"] and title in c["title"]]); assert c, f"no window from {cmd[0]}"
    return c[0]["address"]
def focus(a): hy("dispatch", f'hl.dsp.focus({{ window = "address:{a}" }})'); time.sleep(.35); assert json.loads(hy("activewindow", "-j")).get("address") == a, "focus"
def page(a):
    t = next(c["title"] for c in clients() if c["address"] == a); return json.JSONDecoder().raw_decode(t[t.index("RP{") + 2:])[0] if "RP{" in t else None
KB = None; CODES = {"Alt_R": 100, "Escape": 1, "LeftShift": 42, "N": 49, "E": 18, "X": 45, "T": 20}
class keys:
    """keys("-P", key, "-s", ms, "-p", key, "-k", key): press, sleep, release, tap, in the background on one us keyboard"""
    def __init__(self, *a):
        global KB
        if not KB: KB = subprocess.Popen([PAGE + "/../target/release/probe", "keys"], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, text=True, env={**os.environ, "PROBE_ONLY_KEYBOARD": "1"}, start_new_session=True); procs.append(KB); time.sleep(.4)
        self.t = threading.Thread(target=self.run, args=(a,)); self.t.start()
    def run(self, a):
        for flag, v in zip(a[::2], a[1::2]):
            if flag == "-s": time.sleep(v / 1000); continue
            for what in {"-P": ["down"], "-p": ["up"], "-k": ["down", "up"]}[flag]: KB.stdin.write(f"{what} {CODES[v]}\n"); KB.stdin.flush(); time.sleep(.02)
    def wait(self): self.t.join()
def letters(t): keys("-P", "LeftShift", *[x for c in t for x in ("-k", c)], "-p", "LeftShift").wait()  # not wtype: its first key counts as Esc
def play(f): return subprocess.Popen(["pw-play", "--target", "river_test", f], env={**os.environ, "XDG_RUNTIME_DIR": REAL})
def river_log(): return open(tmp + "/river.log").read()
def settled(n): return wait(lambda: river_log().count("after release") + river_log().count("cancelled") + river_log().count("heard nothing") > n, 15)
def count(): return river_log().count("after release") + river_log().count("cancelled") + river_log().count("heard nothing")
def notes():
    try: return open(TMP + "/notes").read()
    except FileNotFoundError: return ""
def clip(): return subprocess.run(["wl-paste", "-n"], capture_output=True, text=True, timeout=3).stdout
def speak(f=SHORT, secs=2.1):
    """hold, speak, release, wait for the text"""
    n = count(); k = keys("-P", "Alt_R", "-s", int(secs * 1000 + 150), "-p", "Alt_R"); time.sleep(.1); p = play(f); k.wait(); p.wait(); ok = settled(n); time.sleep(.6); return ok
def check(name, ok, *info):
    print("ok  " if ok else "BAD ", name, *info, flush=True); ok or bad.append(name)
def river(**env):
    p = start([os.environ.get("RIVER_BIN", ROOT + "/target/release/river")], env={**os.environ, "PIPEWIRE_REMOTE": REAL + "/pipewire-0", "RIVER_MIC": "river_test", **env, "PATH": TMP + "/bin:" + os.environ["PATH"]})
    assert wait(lambda: "ready" in river_log(), 5), river_log(); return p
def app(name):
    d = f"{tmp}/{name}"; os.makedirs(d); url = f"file://{PAGE}/page.html"
    if name == "zen": open(d + "/user.js", "w").write('user_pref("browser.aboutwelcome.enabled",false);user_pref("zen.welcome-screen.seen",true);user_pref("datareporting.policy.dataSubmissionEnabled",false);user_pref("browser.shell.checkDefaultBrowser",false);')
    a = new_window({"kitty": ["kitty", "--config", "NONE", "sh", "-c", f"stty raw -echo; exec tee {d}/out"],
        "chrome": ["google-chrome-stable", f"--user-data-dir={d}", "--no-first-run", "--no-default-browser-check", "--password-store=basic", f"--app={url}"],
        "zen": ["zen-browser", "--no-remote", "--profile", d, url], "electron": ["electron45", f"--user-data-dir={d}", PAGE]}[name], "" if name == "kitty" else "RP{")
    if name == "kitty": time.sleep(.5); return a, lambda: open(d + "/out").read()
    assert wait(lambda: page(a)), "page not up"; time.sleep(.8); return a, lambda: page(a)["v"]
class shell:
    """the pill's end of the feed: keeps every message with the time it came"""
    def __init__(self): self.got = []; self.path = os.environ["XDG_RUNTIME_DIR"] + "/river-pill.sock"; self.open()
    def open(self):
        if os.path.exists(self.path): os.unlink(self.path)
        self.conns = []; self.l = socket.socket(socket.AF_UNIX); self.l.bind(self.path); self.l.listen(); threading.Thread(target=self.take, args=(self.l,), daemon=True).start()
    def take(self, l):
        while True:
            try: c = l.accept()[0]
            except OSError: return
            self.conns.append(c); threading.Thread(target=lambda c=c: [self.got.append((time.time(), json.loads(x))) for x in c.makefile()], daemon=True).start()
    def close(self):
        for s in self.l, *self.conns:
            try: s.shutdown(socket.SHUT_RDWR)
            except OSError: pass
            s.close()
        os.unlink(self.path)
class since:
    """the messages from now on"""
    def __init__(self, sh): self.sh, self.n, self.t = sh, len(sh.got), time.time()
    def all(self, *kinds): return [(round((t - self.t) * 1000), m) for t, m in self.sh.got[self.n:] if m["t"] in kinds]
    def first(self, f, s=3): return wait(lambda: next(((ms, m) for ms, m in self.all("start", "listen", "stop", "wait", "end", "place", "note", "level") if f(m)), None), s) or (None, {})
    def steps(self): k = [m["t"] for _, m in self.all("start", "listen", "stop", "wait", "end", "note")]; return [x for i, x in enumerate(k) if [x] != k[i - 1:i]]
    def notes(self): return [(m["icon"], m["text"]) for _, m in self.all("note")]
def cell(d):
    """kitty's cells: columns, rows, width and height in pixels, asked from the terminal of the tee writing to d/out"""
    for p in filter(str.isdigit, os.listdir("/proc")):
        try:
            if open(f"/proc/{p}/cmdline").read() == f"tee\0{d}/out\0":
                with open(f"/proc/{p}/fd/0") as f: return struct.unpack("4H", fcntl.ioctl(f, termios.TIOCGWINSZ, bytes(8)))
        except OSError: pass
def caret(name, a, text):
    """where the text cursor has to be, worked out from the app's own numbers: x, y"""
    c = next(c for c in clients() if c["address"] == a); (x, y), (w, h) = c["at"], c["size"]
    if name == "kitty": rows, cols, pw, ph = cell(f"{tmp}/kitty"); return x + (w - pw) / 2 + pw / cols * len(text), y + (h - ph) / 2
    assert w >= 800, "the window is too narrow: the page scrolls sideways. Is another window open in the lab?"
    return x + 300 + 9.6 * len(text), y + h - page(a)["ih"] + 200  # page.html: 16 px monospace
def near(m, name, a):
    """the carets while live text comes: on the first line, and not left of its start (kitty tells where the live text begins)"""
    x, y = caret(name, a, ""); got = [p["caret"] for _, p in m.all("place") if p["caret"]]; check(name + ": carets in the live text", got and all(c[0] > x - 5 and abs(c[1] - y) < 8 for c in got), len(got), "x", sorted({c[0] for c in got}), "y", {c[1] for c in got})
def ticks(p): f = open(f"/proc/{p.pid}/stat").read().rsplit(")", 1)[1].split(); return int(f[11]) + int(f[12])

def apps():
    river(); wins = {n: app(n) for n in ["kitty", "chrome", "zen", "electron"]}
    for n, (a, text) in wins.items():
        focus(a); speak(); one = text(); check(n, "latency" in one.lower(), repr(one))
        if n != "kitty": check(n + " live text and no leaked keys", page(a)["pre"] > 0 and page(a)["wrong"] == 0, page(a)["pre"], page(a)["keys"])
    for n in "electron", "chrome", "zen":  # AssemblyAI's first live guesses for this one are in other scripts
        a, text = wins[n]; focus(a); before = text(); speak(REC + "low-17.wav", 5.8); check(n + ": second one is spaced and clean", text().startswith(before + " No") and all(c < "ɐ" or c == "’" for c in text()), repr(text()))

def safety():
    river(); a, text = app("electron"); k, ktext = app("kitty"); wait(lambda: True)
    focus(a); n = count(); key = keys("-P", "Alt_R", "-s", 2300, "-p", "Alt_R"); play(SHORT); time.sleep(1.2); focus(k); key.wait(); settled(n); time.sleep(.4)
    check("switched window: nothing typed, on the clipboard", text() == "" and ktext() == "" and "latency" in clip().lower() and notes().endswith("You switched windows. Text copied\n"), repr(text()), repr(ktext()), repr(clip()), notes().splitlines()[-1:])
    focus(a); n = count(); key = keys("-P", "Alt_R", "-s", 1900, "-k", "Escape", "-s", 300, "-p", "Alt_R"); play(SHORT); key.wait(); time.sleep(1.5)
    check("Esc cancels, app never sees it", text() == "" and "cancelled" in river_log() and page(a)["wrong"] == 0, repr(text()), page(a)["keys"])
    keys("-k", "Escape").wait(); time.sleep(.3); check("Esc reaches the app afterwards", page(a)["keys"][-1:] == ["Escape"], page(a)["keys"])
    n = count(); keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R").wait(); play(SHORT).wait(); time.sleep(.2); keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R").wait(); settled(n); time.sleep(.3)
    check("tap for hands-free, tap to stop", "latency" in text().lower(), repr(text()))
    n = count(); key = keys("-P", "Alt_R", "-s", 2200, "-p", "Alt_R", "-s", 60, "-P", "Alt_R", "-s", 2200, "-p", "Alt_R"); play(SHORT).wait(); time.sleep(.3); play(SHORT).wait(); key.wait(); settled(n + 1); time.sleep(.3)
    check("two right after each other", text().lower().count("latency") == 3, repr(text()))
    letters("NEXT"); time.sleep(.2); letters("NEXT"); time.sleep(.4); old = notes(); at = page(a)["f"]; keys("-P", "Alt_R", "-s", 600, "-p", "Alt_R").wait(); time.sleep(.3)
    check("password field refused", page(a)["f"] == "c" and notes()[len(old):] == "River doesn't type passwords\n" and page(a)["n"] == 0, "field at press:", at, notes()[len(old):].strip())
    letters("NEXT"); time.sleep(.3); letters("NEXT"); time.sleep(.4); old = notes(); subprocess.run(["wl-copy", "old"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); n = count()
    at = page(a)["f"]; key = keys("-P", "Alt_R", "-s", 4500, "-p", "Alt_R"); play(SHORT).wait(); time.sleep(.3); letters("NEXT"); time.sleep(.5); stopped = notes()[len(old):].startswith("Stopped: this is a password field\n"); key.wait(); settled(n); time.sleep(.4)
    check("moved to a password field while listening: stops, text on the clipboard", at == "b" and stopped and page(a)["f"] == "c" and page(a)["n"] == 4 and "latency" in clip().lower(), at, page(a)["f"], page(a)["n"], repr(clip()), notes()[len(old):].splitlines())

def edge():
    r = river(RIVER_ASSEMBLYAI_URL="ws://127.0.0.1:1/")  # so Deepgram has to take over
    a, text = app("electron"); focus(a); old = {c["address"] for c in clients()}
    speak(); check("Deepgram takes over", "latency" in text().lower() and "by Deepgram" in river_log() and "Using Deepgram" in notes(), repr(text()))
    out = tmp + "/x11"; hy("dispatch", f"hl.dsp.exec_cmd([[env -u WAYLAND_DISPLAY kitty --config NONE -o linux_display_server=x11 sh -c 'stty raw -echo; exec tee {out}']])")
    w = wait(lambda: [c for c in clients() if c["address"] not in old and c["mapped"]], 10)[0]; time.sleep(.6); focus(w["address"]); speak(); time.sleep(.3)
    check("X11 app gets simulated typing", w["xwayland"] and "latency" in open(out).read().lower(), w["xwayland"], repr(open(out).read())); os.kill(w["pid"], signal.SIGTERM)
    d = tmp + "/plain"; plain = tmp + "/plain.html"; open(plain, "w").write("<title>PLAIN</title><body>none<script>onkeydown=e=>document.title='PLAIN LEAK '+e.key</script>")
    b = new_window(["google-chrome-stable", f"--user-data-dir={d}", "--no-first-run", "--no-default-browser-check", "--password-store=basic", f"--app=file://{plain}"], "PLAIN")
    time.sleep(.8); focus(b); subprocess.run(["wl-copy", "old"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); speak(); t = next(c["title"] for c in clients() if c["address"] == b)
    check("no text field: clipboard, no keys sent", "LEAK" not in t and "latency" in clip().lower() and notes().endswith("No text field here. Text copied\n"), t, repr(clip()), notes().splitlines()[-1:])
    focus(a); before = text(); n = count(); lay = tmp + "/layer"; open(lay, "w").close(); subprocess.run(["wl-copy", "old"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); keys("-P", "Alt_R").wait(); play(SHORT).wait()
    start(["python3", HERE + "/layer.py", lay]); up = wait(lambda: "river.lab.layer" in hy("layers") or "gtk4-layer-shell" in hy("layers"), 10); time.sleep(.3); keys("-p", "Alt_R").wait(); settled(n)  # it takes 2 s to start; time.sleep(.4)
    check("launcher opened midway: nothing typed into it", up and open(lay).read() == "" and "latency" in clip().lower(), repr(open(lay).read()), repr(clip()), json.loads(hy("activewindow", "-j")).get("title", "")[:8])

def feed():
    sh = shell(); r = river(); wins = {n: app(n) for n in ["kitty", "chrome", "electron"]}; a, text = wins["electron"]; focus(a); keys().wait(); told = notes()
    m = since(sh); speak(); ms, _ = m.first(lambda x: x["t"] == "start"); check("start soon after the key", ms is not None and ms < 100, ms, "ms")
    check("start, listen, stop, wait, end", m.steps() == ["start", "listen", "stop", "wait", "end"] and "cancelled" not in m.all("end")[0][1], m.steps(), [(ms, {k: v for k, v in x.items() if k != "t"}) for ms, x in m.all("listen", "stop", "wait", "end")])
    tail = m.all("wait")[0][0] - m.all("stop")[0][0]; check("stop at the release, wait knows of the words", 0 <= tail < 300 and m.all("wait")[-1][1]["words"] is True, tail, "ms")
    check("the release says that words were heard already", m.all("stop")[0][1].get("words") is True, m.all("stop")[0][1])
    lv = m.all("level"); db = [x["db"] if x["db"] is not None else -99 for _, x in lv]; rate = (len(lv) - 1) / (lv[-1][0] - lv[0][0]) * 1000; gaps = sorted(y[0] - x[0] for x, y in zip(lv, lv[1:]))
    check("about 50 levels a second, and speech raises them", 47 < rate < 53 and max(db[:4]) < -60 and sorted(db)[-20] > -35, round(rate, 1), "a second, longest gap", gaps[-1], "ms, first", db[:4], "loudest", max(db))
    check("AssemblyAI is not the backup", "by AssemblyAI" in river_log() and not any(x["backup"] for _, x in m.all("listen", "wait")))
    first = m.all("place")[0][1]["caret"]; x, y = caret("electron", a, ""); check("electron: caret in the empty field, or unknown", first is None or abs(first[0] - x) < 5 and abs(first[1] - y) < 8, first); near(m, "electron", a)
    os.killpg(r.pid, signal.SIGTERM); r.wait(); r = river(RIVER_ASSEMBLYAI_URL="ws://127.0.0.1:1/")
    for n in "kitty", "chrome":
        focus(wins[n][0]); m = since(sh); speak(); first = m.all("place")[0][1]["caret"]; check(n + ": backup, and no notification", m.all("wait")[-1][1]["backup"] and notes() == told and m.notes() == [] and "latency" in wins[n][1]().lower(), m.all("listen", "wait")); near(m, n, wins[n][0])
        x, y = caret(n, wins[n][0], ""); check(n + ": caret in the empty field, or unknown", first is None or abs(first[0] - x) < 5 and abs(first[1] - y) < 8, first)
    for n, (w, t) in wins.items():
        focus(w); x, y = caret(n, w, t()); m = since(sh); keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R").wait(); hands, _ = m.first(lambda x: x.get("hands")); time.sleep(.5); esc = since(sh); keys("-k", "Escape").wait(); end, _ = esc.first(lambda x: x["t"] == "end")
        got = [x["caret"] for _, x in m.all("place")]; c = got[0] or [-1] * 4; check(n + ": caret after the text", abs(c[0] - x) < 5 and abs(c[1] - y) < 8 and got.count(got[0]) == len(got), c, "expected", (round(x), round(y)), repr(t()))
        check(n + ": a tap is hands-free, Esc ends at once", hands is not None and end is not None and end < 100 and esc.steps() == ["end"] and esc.all("end")[0][1].get("cancelled") is True, hands, end, "ms", esc.all("end"))
    keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R").wait(); time.sleep(1); m = since(sh); keys("-P", "Alt_R", "-s", 400, "-p", "Alt_R").wait(); ms, _ = m.first(lambda x: x["t"] == "stop"); wait(lambda: m.all("end"), 8); check("the second tap is answered as the key goes down", ms is not None and ms < 100 and len(m.all("stop")) == 1, ms, "ms", m.steps()); time.sleep(3)
    m = since(sh); keys("-P", "Alt_R", "-s", 1200, "-p", "Alt_R").wait(); wait(lambda: m.all("end"), 8); time.sleep(3); ms, _ = m.first(lambda x: x.get("muted"))
    check("muted: said while listening and once at the end", ms is not None and 250 < ms < 600 and m.notes() == [("mic_off", "The mic is muted")] and "empty" not in m.all("note")[0][1] and m.steps()[-1] == "end" and "wait" not in m.steps(), ms, "ms", m.steps(), m.notes(), [x["db"] for _, x in m.all("level")][:3])
    hum = tmp + "/hum.wav"; f = wave.open(hum, "w"); f.setparams((1, 2, 16000, 0, "NONE", "")); f.writeframes(b"".join(struct.pack("<h", random.randint(-40, 40)) for _ in range(24000))); f.close()
    m = since(sh); speak(hum, 1.6); check("only noise: no words heard", m.notes() == [("mic", "No words heard")] and m.all("note")[0][1].get("empty") is True and m.all("wait")[-1][1]["words"] is False and m.steps()[-1] == "end" and not any(x["muted"] for _, x in m.all("listen")[-1:]), m.steps(), m.notes())
    old = page(a)["n"]; keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R").wait(); p = play(SHORT); time.sleep(.8); sh.close(); time.sleep(.4); sh.open(); t = since(sh); p.wait(); back, _ = t.first(lambda x: True); state, _ = t.first(lambda x: x["t"] == "listen", 1); n = count(); keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R").wait(); settled(n); time.sleep(.4)
    check("shell restarted meanwhile", back is not None and back < 300 and state is not None and t.steps() == ["listen", "stop", "wait", "end"] and t.all("level") and page(a)["n"] > old and r.poll() is None, "feed back after", back, "ms, state after", state, t.steps(), page(a)["n"] - old, "letters")
    letters("NEXT"); time.sleep(.2); letters("NEXT"); time.sleep(.4); m = since(sh); keys("-P", "Alt_R", "-s", 500, "-p", "Alt_R").wait(); time.sleep(.3)
    check("password field: a note only", page(a)["f"] == "c" and m.steps() == ["note"] and m.notes() == [("lock", "River doesn't type passwords")] and notes() == told, page(a)["f"], m.steps(), m.notes())
    sh.close(); keys("-P", "Alt_R", "-s", 500, "-p", "Alt_R").wait(); time.sleep(.3); check("shell gone: a notification", notes() == told + "River doesn't type passwords\n", notes()[len(told):].strip()); told = notes(); sh.open()
    plain = tmp + "/plain.html"; open(plain, "w").write("<title>PLAIN</title><body>none")
    b = new_window(["google-chrome-stable", f"--user-data-dir={tmp}/plain", "--no-first-run", "--no-default-browser-check", "--password-store=basic", f"--app=file://{plain}"], "PLAIN"); time.sleep(.8); focus(b); m = since(sh); speak()
    check("no text field: a note, text copied", m.notes() == [("content_paste", "No text field here. Text copied")] and "latency" in clip().lower() and notes() == told, m.steps(), m.notes(), m.all("place")[0][1])
    focus(wins["chrome"][0])
    typed = wins["chrome"][1]; before = typed(); m = since(sh); k = keys("-P", "Alt_R", "-s", 2250, "-p", "Alt_R"); time.sleep(.1); p = play(SHORT); k.wait(); wait(lambda: m.all("wait"), 2); keys("-k", "Escape").wait(); p.wait(); wait(lambda: m.all("end"), 3); time.sleep(1.5)
    check("Esc while the text is on its way: cancelled, nothing typed", m.steps() == ["start", "listen", "stop", "wait", "end"] and m.all("end")[0][1].get("cancelled") is True and typed() == before, m.steps(), m.all("end"), repr(typed()[len(before):]))
    m = since(sh); n = count(); k = keys("-P", "Alt_R", "-s", 1300, "-p", "Alt_R"); time.sleep(.1); p = play(SHORT); k.wait(); p.wait(); settled(n); wait(lambda: m.all("end"), 8); tail = m.all("wait")[0][0] - m.all("stop")[0][0]; check("released in the middle of a word: the whole tail", 180 < tail < 300, tail, "ms")
    m = since(sh); speak(secs=2.6); tail = m.all("wait")[0][0] - m.all("stop")[0][0]; check("released after a pause: no tail", tail < 60, tail, "ms")
    use = []
    for on in True, False:
        if not on: sh.close()
        t, t0 = ticks(r), time.time(); speak(REC + "low-17.wav", 5.8); use.append((ticks(r) - t, round(time.time() - t0, 1)))
    print("     CPU (10 ms ticks, seconds) with the pill and without:", use)

def run(suites):
    signal.signal(signal.SIGTERM, lambda *_: sys.exit("stopped"))  # so what it started is stopped too
    try: suites[sys.argv[1]]()
    finally:
        for p in reversed(procs):
            try: os.killpg(p.pid, signal.SIGCONT); os.killpg(p.pid, signal.SIGTERM)
            except ProcessLookupError: pass
        if os.path.exists(tmp + "/river.log"): print(river_log())
    print("FAILED:" if bad else "all ok", *bad, sep="\n  " if bad else " ")

if __name__ == "__main__": run({"apps": apps, "safety": safety, "edge": edge, "feed": feed})
