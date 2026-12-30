"""Drives one app in the nested lab: python drive.py <kitty|chrome|zen|electron>. Run with dock-lab/env.sh sourced."""
import json, os, queue, shutil, subprocess, sys, tempfile, threading, time
HERE = os.path.dirname(os.path.abspath(__file__)); PROBE = HERE + "/../target/release/probe"
app = sys.argv[1]; assert "/dl/" in os.environ["XDG_RUNTIME_DIR"], "not in the lab"
tmp = tempfile.mkdtemp(prefix="rp-" + app, dir=os.environ.get("RP_TMP")); page = f"file://{HERE}/page.html"
sock = os.environ["XDG_RUNTIME_DIR"] + "/" + os.path.basename(os.environ["WAYLAND_DISPLAY"])
cmd = {
    "kitty": ["kitty", "--config", "NONE", "-o", "font_size=12", "sh", "-c", f"stty raw -echo; exec tee {tmp}/out"],
    "chrome": ["google-chrome-stable", f"--user-data-dir={tmp}/p", "--no-first-run", "--no-default-browser-check", "--password-store=basic", f"--app={page}"],
    "zen": ["zen-browser", "--no-remote", "--profile", f"{tmp}/p", page],
    "electron": ["electron45", f"--user-data-dir={tmp}/p", HERE],
}[app]
os.makedirs(tmp + "/p")
env = {k: v for k, v in os.environ.items() if k != "DISPLAY"}
if app == "zen": open(tmp + "/p/user.js", "w").write('user_pref("browser.aboutwelcome.enabled",false);user_pref("zen.welcome-screen.seen",true);user_pref("datareporting.policy.dataSubmissionEnabled",false);user_pref("browser.shell.checkDefaultBrowser",false);')
def hy(*a): return subprocess.run(["hyprctl", *a], capture_output=True, text=True).stdout
def clients(): return json.loads(hy("clients", "-j") or "[]")
mon = json.loads(hy("monitors", "-j"))[0]; MW, MH = round(mon["width"] / mon["scale"]), round(mon["height"] / mon["scale"])
A = subprocess.Popen(cmd, env=env, stdout=open(tmp + "/log", "w"), stderr=subprocess.STDOUT, start_new_session=True)
P = None
def title():
    for c in clients():
        if "RP{" in c["title"]:
            t = c["title"]; return json.JSONDecoder().raw_decode(t[t.index("RP{") + 2:])[0], c
    return None, None
def wait(f, s):
    end = time.time() + s
    while time.time() < end:
        r = f()
        if r: return r
        time.sleep(.05)
try:
    ready = (lambda: clients()) if app == "kitty" else (lambda: title()[0])
    if not wait(ready, 30): print("FAIL no window", [c["title"] for c in clients()], open(tmp + "/log").read()[-600:]); sys.exit(1)
    time.sleep(.7)
    P = subprocess.Popen([PROBE, "type"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    Q = queue.Queue(); threading.Thread(target=lambda: [Q.put(json.loads(l)) for l in P.stdout], daemon=True).start()
    def drain(s=.25):
        out = []; end = time.time() + s
        while time.time() < end:
            try: out.append(Q.get(timeout=.05))
            except queue.Empty: pass
        return out
    def do(c):
        P.stdin.write(c + "\n"); P.stdin.flush(); return drain()
    print("start", drain(1.0))
    got = (lambda: open(tmp + "/out", "rb").read().decode()) if app == "kitty" else (lambda: title()[0])
    c = clients()[0]; print("window", c["class"], c["at"], c["size"], "xwayland", c["xwayland"], "monitor", MW, MH)
    print("pre", do("pre hel"), do("pre hello wor")); print(" app sees", got())
    print("caret in live text", do(f"caret {MW} {MH}"))
    subprocess.run(["grim", f"{tmp}/pre.png"]); 
    t1 = "Hello world, it’s 100% “fine” — ok. "
    print("commit", do("commit " + t1)); g = got(); print(" app sees", g, "EXACT" if (g if app == "kitty" else g["v"]) == t1 else "DIFFERENT")
    print("caret", do(f"caret {MW} {MH}"))
    big = "word " * 700
    do("commit " + big); time.sleep(.4); g = got(); n = len(g) if app == "kitty" else g["n"]
    print("3500 chars at once:", n, "expected", len(t1) + len(big)); print("caret after", do(f"caret {MW} {MH}")); do("pre more"); print("caret after more live text", do(f"caret {MW} {MH}")); do("pre "); do("commit end")
    if app != "kitty":
        for f in "rich-text", "password":
            print("next field:", do("commit NEXT")); time.sleep(.3)
            print(f, do("state")[-1:]); print(" caret", do(f"caret {MW} {MH}"))
            if f == "rich-text": do("pre abc"); do("commit " + t1); print(" app sees", got())
    print("shot", f"{tmp}/pre.png")
finally:
    if P: P.terminate()
    import signal
    try: os.killpg(A.pid, signal.SIGTERM)
    except ProcessLookupError: pass
    try: A.wait(5)
    except subprocess.TimeoutExpired: os.killpg(A.pid, signal.SIGKILL)
