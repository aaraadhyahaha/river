"""Step 5: what goes wrong around River. Same needs as drive.py, which has the helpers. `sleep` needs SLEEP_SO: sleep.c, built.

    python3 lab/harden.py tap|net|ime|lock|sleep|mic|long"""
from drive import *
import base64, hashlib

def deaf():
    """an engine that never answers: nothing is sent anywhere, nothing is billed"""
    l = socket.create_server(("127.0.0.1", 0)); url = f"ws://127.0.0.1:{l.getsockname()[1]}/"; globals().setdefault("held", []).append(l)
    return {"RIVER_ASSEMBLYAI_URL": "ws://127.0.0.1:1/", "RIVER_DEEPGRAM_URL": url}

def tap():
    """a tap stays a tap while River is busy or the machine is slow"""
    sh = shell(); r = river(**deaf()); a, _ = app("kitty"); focus(a); keys().wait(); ended = 0
    for ms in 0, 5, 10, 20, 50, 100, 200:
        m = since(sh); k = keys("-P", "Alt_R", "-s", 60, "-p", "Alt_R"); time.sleep(ms / 1000); os.kill(r.pid, signal.SIGSTOP); time.sleep(.5); os.kill(r.pid, signal.SIGCONT); k.wait(); time.sleep(.6)
        hands = [x["hands"] for _, x in m.all("listen")]; ok = hands[-1:] == [True] and "wait" not in m.steps(); ended += not ok
        print("    ", ms, "ms after the press:", hands, m.steps()); keys("-k", "Escape").wait(); time.sleep(.4)
    check("a tap is hands-free when River is held up", not ended, ended, "of 7 ended by themselves")
    m = since(sh); k = keys("-P", "Alt_R", "-s", 1000, "-p", "Alt_R"); time.sleep(.02); os.kill(r.pid, signal.SIGSTOP); time.sleep(1.2); os.kill(r.pid, signal.SIGCONT); k.wait(); time.sleep(.6)
    check("a hold stays a hold when River is held up", "end" in m.steps(), m.steps(), [x["hands"] for _, x in m.all("listen")]); keys("-k", "Escape").wait()

# what happens to the network, at which second of a recording of 8 s; and what has to come out
LAST = "which is a big improvement"
NET = {"gone for 2 s": ([(3, "drop"), (5, "ok")], LAST), "gone for 6 s": ([(3, "drop"), (9, "ok")], LAST), "no route for 4 s": ([(3, "off"), (7, "on")], LAST),
       "offline at first": ([(0, "off"), (3, "on")], LAST), "back after the release": ([(5, "drop"), (14, "ok")], LAST), "gone at the release": ([(7, "drop"), (12, "ok")], LAST), "only the connection dies": ([(4, "cut")], LAST), "gone for good": ([(4, "drop")], None), "offline": ([(0, "off")], None)}
def net():
    """a network that comes and goes, with the real engines. No lab needed: `river wav` in a network of its own"""
    def one(name, steps, want):
        d = tempfile.mkdtemp(dir=tmp); ctl = d + "/ctl"; os.mkfifo(ctl); out, err = open(d + "/out", "w"), open(d + "/err", "w")
        def now(do): open(ctl, "w").write(do + "\n")
        early = steps[0][0] == 0; cmd = ["sh", "-c", "sleep 1; exec \"$@\"", "-", RIVER, "wav", REC + "now-11.wav"]
        p = subprocess.Popen([sys.executable, HERE + "/net.py", ctl, *cmd], stdout=out, stderr=err, env={**os.environ, "XDG_RUNTIME_DIR": REAL, "DBUS_SESSION_BUS_ADDRESS": f"unix:path={REAL}/bus"}); t0 = time.time() + 1.1
        for at, do in steps: time.sleep(max(0, t0 + at - time.time() - (.8 if at == 0 else 0))); now(do)
        p.wait(); took = time.time() - t0 - 8.03; got = open(d + "/out").read().strip(); log = [l.strip() for l in open(d + "/err") if " ms  " not in l]
        results[name] = ((want in got) if want else not got, repr(got), f"{took:.1f} s after the release", *("\n         " + l for l in log))
    results = {}; ts = [threading.Thread(target=one, args=(n, *c)) for n, c in NET.items()]
    for i in range(0, len(ts), 4):  # AssemblyAI takes 5 new ones a minute and 5 at a time
        i and time.sleep(50)
        for t in ts[i:i + 4]: t.start(); time.sleep(.3)
        for t in ts[i:i + 4]: t.join()
    for n in NET: check(n, *results[n])

class fake:
    """an AssemblyAI that hears one word a second, so nothing is sent anywhere. The websocket is done by hand: python has none here"""
    def __init__(self, a_second=None, silence=True):
        self.many = a_second  # that many words a second instead, all different
        self.silence = silence  # hears words in digital silence too: the other suites play nothing
        self.l = socket.create_server(("127.0.0.1", 0)); self.url = f"ws://127.0.0.1:{self.l.getsockname()[1]}/"; threading.Thread(target=self.take, daemon=True).start()
    def env(self): return {"RIVER_ASSEMBLYAI_URL": self.url, "RIVER_DEEPGRAM_URL": "ws://127.0.0.1:1/"}
    def take(self):
        while True: threading.Thread(target=self.serve, args=(self.l.accept()[0],), daemon=True).start()
    def serve(self, c):
        f = c.makefile("rb"); key = ""
        while (h := f.readline().strip()): key = h.split(b": ")[1] if h.lower().startswith(b"sec-websocket-key") else key
        c.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + base64.b64encode(hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest()) + b"\r\n\r\n")
        def send(op, d): c.sendall(bytes([128 | op]) + (bytes([len(d)]) if len(d) < 126 else b"\x7e" + struct.pack(">H", len(d))) + d)
        def say(end): t = " ".join(["word"] * ((got - done) // 32000)) if not self.many else words(got // 32000 * self.many); send(1, json.dumps({"type": "Turn", "transcript": t, "end_of_turn": end, "words": [{"end": got // 32}]}).encode())
        send(1, json.dumps({"type": "Begin", "configuration": {"model": "assemblyai-stt-3-7-realtime"}}).encode()); got = done = 0
        while (h := f.read(2)):
            n = h[1] & 127; n = struct.unpack(">H", f.read(2))[0] if n == 126 else struct.unpack(">Q", f.read(8))[0] if n == 127 else n
            mask = f.read(4); d = bytes(x ^ mask[i % 4] for i, x in enumerate(f.read(n))) if h[0] & 15 != 2 else f.read(n); op = h[0] & 15
            if op == 2: old = got; got += n if self.silence or d != (mask * (n // 4 + 1))[:n] else 0; got // 32000 > old // 32000 and say(False)
            elif op == 9: send(10, d)
            elif op == 8: return
            elif b"ForceEndpoint" in d: say(True); done = done if self.silence else got  # each dictation starts from nothing, also on a kept connection
            elif b"Terminate" in d: send(1, b'{"type": "Termination", "session_duration_seconds": 0}')
def words(n): return " ".join(f"it’s{i}" for i in range(n))
def x11_kitty():
    out = tmp + "/x11"; old = {c["address"] for c in clients()}
    hy("dispatch", f"hl.dsp.exec_cmd([[env -u WAYLAND_DISPLAY kitty --config NONE -o linux_display_server=x11 sh -c 'stty raw -echo; exec tee {out}']])"); x = wait(lambda: [c for c in clients() if c["address"] not in old and c["mapped"]], 10)[0]; time.sleep(.6); return x["address"], lambda: open(out).read()
def hold(ms): return keys("-P", "Alt_R", "-s", ms, "-p", "Alt_R")
def old_clip(): subprocess.run(["wl-copy", "old"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def ime():
    """another input method was there first, or comes later"""
    first = start([PAGE + "/../target/release/probe", "type"], stdin=subprocess.PIPE); time.sleep(.5); before = notes(); f = fake()
    r = start([RIVER], env={**os.environ, "PIPEWIRE_REMOTE": REAL + "/pipewire-0", "RIVER_MIC": "river_test", **f.env(), "PATH": TMP + "/bin:" + os.environ["PATH"]}); time.sleep(6.5)
    check("waits, and says so once", r.poll() is None and "ready" not in river_log() and notes()[len(before):].count("input method") == 1, notes()[len(before):].strip())
    first.terminate(); first.wait(); check("works as soon as the other is gone", wait(lambda: "ready" in river_log(), 7), river_log().strip())
    a, text = app("kitty"); focus(a); n = count(); hold(1800).wait(); settled(n); time.sleep(.3); check("types", "word" in text(), repr(text()))
    ib = start(["ibus-daemon", "--panel=disable", "--config=disable", "--xim=no"]); time.sleep(1.5); w = start(["/usr/lib/ibus/ibus-wayland"]); time.sleep(1.5); n = count(); was = text(); hold(1800).wait(); settled(n); time.sleep(.3)
    check("IBus started later: River still types", r.poll() is None and text() != was, repr(text()), "ibus-daemon", ib.poll(), "ibus-wayland", w.poll(), open(tmp + "/ibus-wayland.log").read().strip()[:200])

def lock():
    """the screen is locked while listening, in a Wayland and in an X11 window"""
    f = fake(); r = river(**f.env()); sh = shell(); a, text = app("kitty"); x, xtext = x11_kitty()
    conf = tmp + "/lock.conf"; open(conf, "w").write("background {\n color = rgb(222222)\n}\ninput-field {\n size = 400, 60\n fade_on_empty = false\n}\n")
    for name, w, got in ("Wayland", a, text), ("X11", x, xtext):
        focus(w); old_clip(); m = since(sh); n = count(); k = hold(4000); time.sleep(1.8); l = start(["hyprlock", "-c", conf, "--immediate-render", "--no-fade-in"]); up = wait(lambda: "true" in hy("locked"), 3); t = time.time(); m.first(lambda x: x["t"] == "note"); took = time.time() - t; settled(n); k.wait(); time.sleep(.4)
        subprocess.run(["grim", f"{TMP}/lock-{name}.png"]); check(name + ": stops, types nothing, copies", up and m.notes()[-1:] == [("content_paste", "The screen is locked. Text copied")] and ("lock", "Stopped: the screen is locked") in m.notes() and got() == "" and "word" in clip(), m.notes(), f"{took:.2f} s", repr(got()), repr(clip()))
        m = since(sh); hold(700).wait(); time.sleep(.3); check(name + ": the key does nothing while locked", m.steps() == [], m.steps())
        os.kill(l.pid, signal.SIGUSR1); wait(lambda: "false" in hy("locked"), 4); time.sleep(.5); focus(w); n = count(); hold(1800).wait(); settled(n); time.sleep(.3); check(name + ": works again after", "word" in got(), repr(got()))

def sleep():
    """the computer sleeps while listening; and between two dictations that share a connection"""
    f = fake(); file = tmp + "/slept"; r = river(**f.env(), LD_PRELOAD=os.environ["SLEEP_SO"], FAKE_SLEEP=file); sh = shell(); a, text = app("kitty"); focus(a)
    m = since(sh); n = count(); k = hold(4000); time.sleep(1.8); open(file, "w").write("3600"); note = m.first(lambda x: x.get("text") == "Stopped: the computer slept"); k.wait(); settled(n); time.sleep(.5)
    check("stops listening, and types what was said", note[1].get("text") == "Stopped: the computer slept" and "word" in text() and note[0] < 2500, note, m.steps(), repr(text()))
    check("the old connection is not used", river_log().count("AssemblyAI connected") == 2 and "the computer slept" in river_log())
    m = since(sh); n = count(); was = text(); hold(1800).wait(); settled(n); time.sleep(.3); check("the next one is as always", text() != was and m.notes() in ([], [("mic_off", "The mic is muted")]), m.steps(), m.notes())

class sound:
    """a PipeWire of its own, that knows no real microphone or speakers: `mic(name)` makes one that hears noise"""
    def __init__(self):
        self.d = tempfile.mkdtemp(dir=tmp); self.env = {**os.environ, "XDG_CONFIG_HOME": self.d, "XDG_STATE_HOME": self.d, "PIPEWIRE_RUNTIME_DIR": self.d}; self.env.pop("PIPEWIRE_REMOTE", None); self.up()
    def do(self, *a): return subprocess.run(a, env=self.env, capture_output=True, text=True).stdout
    def up(self):
        self.pw = start(["pipewire"], env=self.env); assert wait(lambda: os.path.exists(self.d + "/pipewire-0"), 5); self.wp = start(["wireplumber", "-p", "policy"], env=self.env); time.sleep(1.5)
        assert "alsa" not in self.do("pw-cli", "ls", "Node"), "it sees real hardware"
        self.node("feed", "Audio/Sink"); hum = tmp + "/loud.wav"; f = wave.open(hum, "w"); f.setparams((1, 2, 48000, 0, "NONE", "")); f.writeframes(struct.pack("<h", 0) + b"".join(struct.pack("<h", random.randint(-3000, 3000)) for _ in range(48000 * 120))); f.close()
        start(["pw-play", "--target", "feed", hum], env=self.env); time.sleep(.5)
    def node(self, name, kind): self.do("pw-cli", "create-node", "adapter", f"{{ factory.name=support.null-audio-sink node.name={name} media.class={kind} object.linger=true audio.position=[MONO] }}"); time.sleep(.4)
    def mic(self, name): self.node(name, "Audio/Source/Virtual"); self.do("pw-link", "feed:monitor_MONO", name + ":input_MONO"); time.sleep(.3)
    def id(self, name): return next(str(o["id"]) for o in json.loads(self.do("pw-dump")) if o["type"].endswith("Node") and o["info"]["props"].get("node.name") == name)
    def gone(self, name): self.do("pw-cli", "destroy", self.id(name))
    def mute(self, name, on): self.do("pw-link", *["-d"] * on, "feed:monitor_MONO", name + ":input_MONO")  # digital silence, as a muted mic gives. set-mute does nothing to a virtual one
    def down(self):
        for p in self.wp, self.pw: p.terminate(); p.wait()

def mic():
    """the mic is muted, unplugged or taken away while listening"""
    f = fake(silence=False); s = sound(); s.mic("one"); sh = shell(); a, text = app("kitty"); focus(a)
    def serve(): e = {**os.environ, **f.env(), "PIPEWIRE_REMOTE": s.d + "/pipewire-0", "PATH": TMP + "/bin:" + os.environ["PATH"]}; e.pop("RIVER_MIC", None); p = start([RIVER], env=e); assert wait(lambda: "ready" in river_log(), 5), river_log(); return p
    def go(ms, *steps):
        """holds the key, and does things at some ms. What came, and what was typed"""
        m = since(sh); n = count(); was = text(); k = hold(ms); t = time.time()
        for at, do in steps: time.sleep(max(0, t + at / 1000 - time.time())); do()
        k.wait(); settled(n); time.sleep(.4); return m, text()[len(was):]
    r = serve(); m, got = go(2000); check("works", "word" in got and m.notes() == [], repr(got), m.notes(), m.steps())
    m, got = go(6000, (2000, lambda: s.mute("one", True)), (4500, lambda: s.mute("one", False))); mute = [(ms, x["muted"]) for ms, x in m.all("listen")]; on = next((ms for ms, x in mute if x), 0); off = next((ms for ms, x in mute if ms > on and not x), 0)
    check("muted halfway and back: the pill shows both, the text is typed", 2800 < on < 3800 and 4400 < off < 5200 and "word" in got and m.notes() == [], mute, repr(got), m.notes())
    m, got = go(5000, (2000, lambda: s.mute("one", True))); check("muted until the end: what was said before is typed", "word" in got and m.steps()[-1] == "end", repr(got), m.steps(), m.notes())
    m, got = go(2000); check("muted from the start: says so", got == "" and m.notes() == [("mic_off", "The mic is muted")], repr(got), m.notes()); s.mute("one", False)
    s.mic("two"); m, got = go(5000, (2000, lambda: s.gone("one"))); check("unplugged, with another one there: goes on with that", got.count("word") >= 4 and m.notes() == [], repr(got), m.notes())
    m, got = go(6000, (2000, lambda: s.gone("two"))); ms, _ = m.first(lambda x: x.get("muted")); check("unplugged, no other: the pill shows it, what was said is typed", ms is not None and 2800 < ms < 3800 and "word" in got and m.notes() == [], ms, repr(got), m.notes(), m.steps())  # PipeWire goes on with silence
    m, got = go(3500); check("no mic at all: says so", got == "" and m.notes() == [("mic_off", "The mic is muted")], repr(got), m.notes(), m.steps())
    s.mic("one"); time.sleep(.5); m, got = go(2500); check("plugged in again: works", "word" in got and m.notes() == [], repr(got), m.notes())
    m, got = go(4000, (2000, s.down)); check("PipeWire ends: types what was said, then starts again", "word" in got and ("mic_off", "The mic stopped") in m.notes() and wait(lambda: r.poll() is not None, 3) and r.returncode == 1, repr(got), m.notes(), r.poll())
    r = serve(); time.sleep(1); print("     started without PipeWire:", r.poll(), river_log().strip().splitlines()[-1:])
    s.up(); s.mic("one"); r.poll() is None or serve(); m, got = go(2500); check("works again when PipeWire is back", "word" in got, repr(got), m.notes())

def long():
    """more text than fits in one Wayland message (4096 bytes), in every kind of app"""
    f = fake(300); river(**f.env()); hash_ = lambda t: __import__("functools").reduce(lambda h, c: (h * 31 + ord(c)) % 1000003, t, 0)
    for name in "kitty", "chrome", "zen", "electron", "X11":
        a, text = x11_kitty() if name == "X11" else app(name); focus(a); n = count(); p = play(SHORT); hold(3500).wait(); p.wait(); settled(n); time.sleep(1.5)
        if name in ("kitty", "X11"): got = text().strip(); k = len(got.split()); check(name, k >= 600 and got.replace("'", "’") == words(k), k, "words,", len(got.encode()), "bytes", repr(got[-30:]))
        else: g = page(a); k = next((k for k in (300, 600, 900, 1200) for e in ("", " ") if g["h"] == hash_(words(k) + e)), 0); check(name, k >= 600 and g["wrong"] == 0, k, "words,", g["n"], "letters", repr(g["tail"]), "live texts:", g["pre"], g["keys"])

RIVER = os.environ.get("RIVER_BIN", ROOT + "/target/release/river")
if __name__ == "__main__": run({"tap": tap, "net": net, "ime": ime, "lock": lock, "sleep": sleep, "mic": mic, "long": long})
