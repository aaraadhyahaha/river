"""Plays pill states into the shell of the dock lab (env.sh sourced), as River would. No audio, no engines.

    python3 lab/pill.py SCENE [SECONDS]     scenes: see SCENES; `python3 lab/pill.py all DIR` captures each with grim"""
import json, math, os, random, socket, subprocess, sys, time
RUN = os.environ["XDG_RUNTIME_DIR"]; assert "/dl/" in RUN, "not in the lab"
mon = next(m for m in json.loads(subprocess.run(["hyprctl", "monitors", "-j"], capture_output=True, text=True).stdout) if m["focused"])
SCREEN = [round(mon["width"] / mon["scale"]), round(mon["height"] / mon["scale"])]; W, H = SCREEN; WIN = [12, 40, W - 24, H - 52]
sock = socket.socket(socket.AF_UNIX); sock.connect(RUN + "/river-pill.sock")
def send(t, **kw): sock.sendall((json.dumps({"t": t, **kw}) + "\n").encode())
def place(caret=(60, 300, 2, 20), win=WIN, pointer=(5, 500)): send("place", screen=SCREEN, win=win, caret=caret and list(caret), pointer=list(pointer))
def listen(ms=0, hands=False, backup=False, muted=False): send("listen", ms=ms, hands=hands, backup=backup, muted=muted)
def note(icon, text, alert=False): send("note", icon=icon, text=text, alert=alert)
def voice(secs, silent=False):
    """syllables over fan noise, in real time"""
    t0 = time.time()
    for i in range(int(secs * 50)):
        s = max(0, math.sin(i / 5.5)) * max(0, math.sin(i / 31) + .5); send("level", db=round(-17 + random.uniform(-1, 1) + (0 if silent else 11 * s), 1)); time.sleep(max(0, t0 + (i + 1) / 50 - time.time()))
def start(**kw): send("start"); listen(**kw)
def wait(late=False, backup=False): start(backup=backup); voice(2); send("wait", backup=backup); time.sleep(.75 if late else 0)
SCENES = {
    "listen": lambda s: (place(), start(), voice(s)),
    "hands": lambda s: (place(), start(ms=12000, hands=True), voice(s)),
    "silent": lambda s: (place(), start(), voice(s, True)),
    "backup": lambda s: (place(), start(ms=74000, hands=True, backup=True), voice(s)),
    "wait": lambda s: (place(), wait()), "late": lambda s: (place(), wait(True, True)),
    "esc": lambda s: (place(), wait(), time.sleep(.25), send("end", cancelled=True)),
    "sent": lambda s: (place(), wait(), time.sleep(.25), send("end")),
    "muted": lambda s: (place(), start(muted=True)),
    "switched": lambda s: (place(), send("start"), note("content_paste", "You switched windows. Text copied")),
    "password": lambda s: (place(), send("start"), note("lock", "River doesn't type passwords")),
    "quiet": lambda s: (place(), send("start"), note("stop_circle", "Stopped after 30 quiet seconds")),
    "nowords": lambda s: (place(), send("start"), note("mic", "No words heard")),
    "offline": lambda s: (place(), send("start"), note("wifi_off", "No internet. Nothing was typed", True)),
    "prompt": lambda s: (place((60, H - 70, 2, 22)), start(), voice(s)),
    "move": lambda s: (place(), start(), voice(1), place((60, H - 70, 2, 22)), voice(s)),
}
def end(): send("end"); send("start"); send("end")  # the second one also ends a note
if sys.argv[1] == "all":
    for name, play in SCENES.items():
        play(2.2); time.sleep(.45 if name not in ("late", "wait", "listen", "hands", "backup", "prompt", "move", "silent") else .05)
        subprocess.run(["grim", f"{sys.argv[2]}/{name}.png"]); end(); time.sleep(.4)
else:
    secs = float(sys.argv[2]) if len(sys.argv) > 2 else 5; t = time.time(); SCENES[sys.argv[1]](secs); time.sleep(max(.3, t + secs - time.time())); end()
