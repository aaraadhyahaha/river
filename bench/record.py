#!/usr/bin/env python3
"""Record the test sentences for River's engine comparison.

    python3 record.py            records 20 sentences at your current mic level, then 10 again at a lower one
    python3 record.py --list     shows what is recorded so far

Everything stays in bench/recordings on this computer. Quit any time and run it again to carry on.
The mic level is put back when it ends.
"""
import argparse, array, json, math, os, re, signal, subprocess, sys, termios, time, tty, wave

HERE = os.path.dirname(os.path.abspath(__file__))
REPEATED = 10  # sentences read a second time at the lower level
B, D, R, G, Y, X = "\033[1m", "\033[2m", "\033[31m", "\033[32m", "\033[33m", "\033[0m"


def pactl(*a):
    return subprocess.run(["pactl", *a], capture_output=True, text=True, check=True, env={**os.environ, "LC_ALL": "C"}).stdout


def base_volume(source):
    """The mic's level without extra gain, as pactl's raw number; None when it doesn't say."""
    for block in pactl("list", "sources").split("Source #")[1:]:
        if f"Name: {source}\n" in block:
            m = re.search(r"Base Volume: (\d+)", block)
            return int(m[1]) if m else None


def volumes(source):
    return re.findall(r": (\d+) /", pactl("get-source-volume", source))


def key():
    fd = sys.stdin.fileno()
    old = termios.tcgetattr(fd)
    try:
        tty.setcbreak(fd)
        c = os.read(fd, 1).decode(errors="ignore").lower()
    finally:
        termios.tcsetattr(fd, termios.TCSADRAIN, old)
    if c in ("", "\x04"):
        raise KeyboardInterrupt
    return c


def recorder(source, out):
    return subprocess.Popen(
        ["pw-record", "--target", source, "--rate", "16000", "--channels", "1", "--format", "s16", "--latency", "20ms", out],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def stop(p):
    p.send_signal(signal.SIGINT)  # pw-record finishes the WAV header on SIGINT
    try:
        p.wait(3)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()


def measure(path):
    with wave.open(path) as w:
        a = array.array("h", w.readframes(w.getnframes()))
        rate = w.getframerate()
    n = rate // 20  # 50 ms windows
    rms = sorted(math.sqrt(sum(v * v for v in a[i:i + n]) / n) for i in range(0, len(a) - n + 1, n)) or [0]
    db = lambda v: 20 * math.log10(max(v, 1) / 32768)
    return {"seconds": round(len(a) / rate, 2), "speech_db": round(db(rms[int(len(rms) * .9)]), 1),
            "noise_db": round(db(rms[int(len(rms) * .1)]), 1),
            "clipped": round(100 * sum(abs(v) >= 32700 for v in a) / max(len(a), 1), 3)}


def main():
    ap = argparse.ArgumentParser(description="Record the test sentences for River's engine comparison.")
    ap.add_argument("--list", action="store_true", help="show what is recorded so far")
    ap.add_argument("--dir", default=HERE + "/recordings", help=argparse.SUPPRESS)
    ap.add_argument("--source", help=argparse.SUPPRESS)
    o = ap.parse_args()
    os.makedirs(o.dir, mode=0o700, exist_ok=True)
    index = o.dir + "/index.json"
    done = json.load(open(index)) if os.path.exists(index) else {}
    sentences = [l.strip() for l in open(HERE + "/sentences.txt") if l.strip()]
    todo = [("now", i) for i in range(len(sentences))] + [("low", i) for i in range(0, len(sentences), len(sentences) // REPEATED)]
    name = lambda level, i: f"{level}-{i + 1:02}"
    if o.list:
        for t in todo:
            d = done.get(name(*t))
            print(name(*t), f"{d['seconds']:5.1f} s  speech {d['speech_db']:6.1f} dB  noise {d['noise_db']:6.1f} dB  clipped {d['clipped']}%" if d else "  not recorded")
        return
    if not sys.stdin.isatty():
        sys.exit("Run this in a terminal window: it needs your keyboard.")

    left = [t for t in todo if name(*t) not in done]
    if not left:
        sys.exit("All recorded. Delete bench/recordings to start over.")
    source = o.source or pactl("get-default-source").strip()
    if "yes" in pactl("get-source-mute", source):
        sys.exit("Your mic is muted. Unmute it, then run this again.")
    before, low = volumes(source), base_volume(source)
    if low is None or low >= int(before[0]) * .95:
        low = int(int(before[0]) * .5)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    signal.signal(signal.SIGHUP, lambda *_: sys.exit(1))
    warm = part = p = None
    try:
        # keeps the mic awake, so no first word is lost; nothing from it is saved
        warm = recorder(source, "/dev/null")
        print(f"\n{B}River recorder{X}: {len(left)} short recordings to go. Speak the way you normally would.\n"
              f"{D}Enter starts and stops. Then Enter keeps it, r records it again, q quits (it carries on next time).{X}")
        level = None
        for count, (lv, i) in enumerate(left, 1):
            if lv != level:
                level = lv
                pactl("set-source-volume", source, *(before if lv == "now" else [str(low)]))
                if lv == "low":
                    print(f"\n{Y}Now some sentences again, with the mic turned down to {round(low / 655.36)}%. Same distance, same voice.{X}")
                time.sleep(.3)
            while True:
                print(f"\n{D}{count}/{len(left)}{X}  {B}{sentences[i]}{X}\n{D}Enter to start{X}", end="", flush=True)
                while (c := key()) not in "\r\nq":
                    pass
                if c == "q":
                    return
                part = f"{o.dir}/part.wav"
                p = recorder(source, part)
                time.sleep(.15)
                print(f"\r\033[K{R}●{X} recording, Enter to stop", end="", flush=True)
                while key() not in "\r\n":
                    pass
                time.sleep(.25)  # keep the end of the last word
                stop(p)
                p = None
                try:
                    m = measure(part)
                except (OSError, EOFError, wave.Error):
                    m = {"seconds": 0, "speech_db": -99, "noise_db": -99, "clipped": 0}
                words = len(sentences[i].split())
                warn = ("too short, was the whole sentence read?" if m["seconds"] < words * .16 else
                        "very quiet, check the mic" if m["speech_db"] < -50 else
                        "too loud in places" if m["clipped"] > .5 else "")
                note = f"{Y}{warn}{X}" if warn else f"{G}good{X}"
                print(f"\r\033[K{m['seconds']:.1f} s, {note}  {D}Enter keep · r again · q quit{X} ", end="", flush=True)
                while (c := key()) not in "\r\nrq":
                    pass
                if c == "r":
                    print()
                    continue
                if m["seconds"] and not (c == "q" and warn):  # quitting drops a take that went wrong
                    os.replace(part, f"{o.dir}/{name(lv, i)}.wav")
                    done[name(lv, i)] = {**m, "text": sentences[i], "volume": low if lv == "low" else int(before[0])}
                    with open(index + ".new", "w") as f:
                        json.dump(done, f, indent=1)
                    os.replace(index + ".new", index)
                if c == "q":
                    return
                break
        print(f"\n\n{G}All done, thank you.{X} Tell Claude the recordings are ready.")
    except KeyboardInterrupt:
        pass
    finally:
        for r in (p, warm):
            if r:
                stop(r)
        if part and os.path.exists(part):
            os.remove(part)
        pactl("set-source-volume", source, *before)
        print(f"\n{D}{len(done)} of {len(todo)} recorded. Mic level is back at {round(int(before[0]) / 655.36)}%.{X}")


if __name__ == "__main__":
    main()
