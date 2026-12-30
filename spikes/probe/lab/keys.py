"""Right Alt as a held key, in the lab, with an Electron page focused and live text going in."""
import json, os, subprocess, sys, time, threading, signal
H = os.path.dirname(os.path.abspath(__file__)); PROBE = H + "/../target/release/probe"
assert "/dl/" in os.environ["XDG_RUNTIME_DIR"]
def hy(*a): return subprocess.run(["hyprctl", *a], capture_output=True, text=True).stdout.strip()
def title():
    for c in json.loads(hy("clients", "-j")):
        if "RP{" in c["title"]: return json.JSONDecoder().raw_decode(c["title"][c["title"].index("RP{") + 2:])[0]
env = {k: v for k, v in os.environ.items() if k != "DISPLAY"}; prof = os.environ["RP_TMP"] + "/keys-prof"
A = subprocess.Popen(["electron45", f"--user-data-dir={prof}", H], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
procs = []
try:
    for _ in range(200):
        if title(): break
        time.sleep(.1)
    K = subprocess.Popen([PROBE, "keys"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True); T = subprocess.Popen([PROBE, "type"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True); procs = [K, T]
    lines = []; threading.Thread(target=lambda: [lines.append(l.rstrip()) for l in K.stdout], daemon=True).start()
    said = []; threading.Thread(target=lambda: [said.append(l.rstrip()) for l in T.stdout], daemon=True).start()
    time.sleep(.8)
    def send(p, *cs):
        for c in cs:
            if isinstance(c, (int, float)): time.sleep(c)
            else: p.stdin.write(c + "\n"); p.stdin.flush()
    ALT, SH, SUP, A_ = 100, 54, 125, 30
    tests = {
        "plain hold": lambda: send(K, f"down {ALT}", .4, f"up {ALT}", .15),
        "quick tap": lambda: send(K, f"down {ALT}", .06, f"up {ALT}", .15),
        "Shift tapped during hold": lambda: send(K, f"down {ALT}", .1, f"down {SH}", .1, f"up {SH}", .1, f"up {ALT}", .15),
        "Shift still down at release": lambda: send(K, f"down {ALT}", .1, f"down {SH}", .1, f"up {ALT}", .1, f"up {SH}", .15),
        "letter typed during hold": lambda: send(K, f"down {ALT}", .1, f"down {A_}", .05, f"up {A_}", .1, f"up {ALT}", .15),
        "Super already held": lambda: send(K, f"down {SUP}", .1, f"down {ALT}", .1, f"up {ALT}", .1, f"up {SUP}", .15),
    }
    def live(tag):
        said.clear(); b = title(); send(K, f"down {ALT}", .1); send(T, "pre hello", .1, "pre hello there", .15); m = title(); send(T, "commit Hello there. ", .15); send(K, f"up {ALT}", .2); e = title()
        ok = m["tail"].endswith("hello there") and e["n"] == b["n"] + 13
        print("ok  " if ok else "BAD ", "live text while held,", tag, "|", m["tail"][-11:], "|", e["tail"], "| keys seen by app", e["keys"], "field", e["act"], "focus", e["ok"], "" if ok else said)
    for flags in sys.argv[1:]:
        hy("eval", 'hl.unbind("Alt_R")'); print("==== flags", flags, hy("eval", f'hl.bind("Alt_R", hl.dsp.global("river:talk"), {flags})'))
        live('before')
        for name, run in tests.items():
            time.sleep(.05); lines.clear(); w = title()["wrong"]; run(); p = sum("PRESSED" in l for l in lines); r = sum("RELEASED" in l for l in lines)
            print(f"{'ok  ' if p == r == 1 else 'BAD '} {name}: pressed {p} released {r}, keydowns leaked to app {title()['wrong'] - w}")
            live("after " + name)
finally:
    for p in procs: p.terminate()
    os.killpg(A.pid, signal.SIGTERM)
