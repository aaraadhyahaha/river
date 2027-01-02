"""A line that loses packets: name lookup, TLS and both engines, all stand-ins in networks of their own. Nothing is sent out or billed, no root needed.

    python3 lab/lossy.py RIVER [LINE...]     how 24 dictations of 3 s end on each line, in 6 networks at once"""
import base64, hashlib, json, os, random, re, socket, ssl, struct, subprocess, sys, tempfile, threading, time, wave
NAMES = ["streaming.eu.assemblyai.com", "api.deepgram.com"]; IPS = ["127.0.0.2", "127.0.0.3", "127.0.0.4"]
# what netem does to each packet, and seconds of nothing at all after seconds of that
LINES = {"good": ("delay 75ms", None), "loses 10%": ("delay 75ms 20ms loss 10%", None), "loses 30%": ("delay 75ms 20ms loss 30%", None),
         "gaps": ("delay 75ms 20ms loss 5%", (2.0, 1.5)), "AssemblyAI down": ("delay 75ms", "down")}
EACH, NETS, MS = 4, 6, 3000

def names():
    u = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); u.bind(("127.0.0.1", 53))
    while True:
        q, a = u.recvfrom(4096); end = q.index(b"\0", 12) + 5; v4 = q[end - 4:end - 2] == b"\0\1"
        name = ".".join(re.findall(r"[\w-]+", "".join(chr(c) if c > 32 else " " for c in q[12:end - 5]))); ips = IPS if name == NAMES[0] else ["127.0.0.5"]
        ans = b"".join(b"\xc0\x0c\0\1\0\1\0\0\0\x05\0\4" + socket.inet_aton(i) for i in ips) if v4 else b""
        u.sendto(q[:2] + b"\x81\x80\0\1" + struct.pack(">H", len(ips) if v4 else 0) + b"\0\0\0\0" + q[12:end] + ans, a)

def engine(c, ctx):
    """says how many ms of sound it got"""
    try:
        c.settimeout(60); c = ctx.wrap_socket(c, server_side=True); f = c.makefile("rb"); first = f.readline(); key = b""; aai = b"/v3/ws" in first
        while (h := f.readline().strip()): key = h.split(b": ")[1] if h.lower().startswith(b"sec-websocket-key") else key
        c.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + base64.b64encode(hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest()) + b"\r\n\r\n")
        def send(op, d): c.sendall(bytes([128 | op]) + (bytes([len(d)]) if len(d) < 126 else b"\x7e" + struct.pack(">H", len(d))) + d)
        def say(end):
            t = f"got {(got - done) // 32}"
            send(1, json.dumps({"type": "Turn", "transcript": t, "end_of_turn": end, "words": [{"end": got // 32}]} if aai else
                               {"type": "Results", "start": 0, "duration": got / 32000, "is_final": end, "channel": {"alternatives": [{"transcript": t}]}}).encode())
        got = done = 0
        if aai: send(1, b'{"type": "Begin", "configuration": {"model": "assemblyai-stt-3-7-realtime"}}')
        while (h := f.read(2)):
            n = h[1] & 127; n = struct.unpack(">H", f.read(2))[0] if n == 126 else struct.unpack(">Q", f.read(8))[0] if n == 127 else n
            mask = f.read(4); d = f.read(n); op = h[0] & 15
            if op == 2:
                old = got; got += n
                if got // 32000 > old // 32000: say(False)
                continue
            d = bytes(x ^ mask[i % 4] for i, x in enumerate(d))
            if op == 9: send(10, d)
            elif op == 8: return
            elif b"ForceEndpoint" in d: say(True); done = got
            elif b"CloseStream" in d: say(True); send(1, b'{"type": "Metadata"}')
            elif b"Terminate" in d: send(1, b'{"type": "Termination", "session_duration_seconds": 0}')
    except OSError: pass

def inside(river, line, d, seed):
    random.seed(seed); netem, gaps = LINES[line]; sh = lambda c: subprocess.run(c, shell=True, check=True)
    sh(f"mount --bind {d}/resolv.conf /etc/resolv.conf; ip link set lo mtu 1500; ip link set lo up; tc qdisc add dev lo root netem {netem} seed {seed}; nft 'add table inet t; add chain inet t c {{ type filter hook input priority 0; }}'")
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(d + "/cert.pem", d + "/key.pem")
    def take(ip):
        l = socket.create_server((ip, 443), backlog=64)
        while True: threading.Thread(target=engine, args=(l.accept()[0], ctx), daemon=True).start()
    threading.Thread(target=names, daemon=True).start()
    for ip in IPS + ["127.0.0.5"]: threading.Thread(target=take, args=(ip,), daemon=True).start()
    if gaps == "down": sh("nft add rule inet t c ip daddr 127.0.0.2-127.0.0.4 tcp dport 443 drop")
    def gap():
        while True: time.sleep(random.uniform(.5, 1.5) * gaps[0]); sh("nft add rule inet t c drop"); time.sleep(random.uniform(.5, 1.5) * gaps[1]); sh("nft flush chain inet t c")
    if gaps and gaps != "down": threading.Thread(target=gap, daemon=True).start()
    env = {**os.environ, "PATH": d + ":" + os.environ["PATH"], "SSL_CERT_FILE": d + "/cert.pem"}; left = EACH
    while left:
        p = subprocess.run([river, "wav", *[d + "/a.wav"] * left], env=env, capture_output=True, text=True); rows = p.stdout.splitlines()
        for r in rows: e, ms, text = r.split("\t"); print(f"{e}\t{ms}\t{text}", flush=True)
        if p.returncode: print("FAILED\t0\t" + p.stderr.strip().splitlines()[-1], flush=True); left -= 1
        left -= len(rows); open(f"{d}/err-{line.replace(' ', '-')}-{seed}", "a").write(p.stderr)

if sys.argv[1] == "--inside": inside(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5])); os._exit(0)
river = os.path.abspath(sys.argv[1]); d = tempfile.mkdtemp(); print("logs in", d)
subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=lab", "-addext", "subjectAltName=" + ",".join("DNS:" + n for n in NAMES), "-keyout", d + "/key.pem", "-out", d + "/cert.pem"], check=True, capture_output=True)
open(d + "/resolv.conf", "w").write("nameserver 127.0.0.1\n"); open(d + "/secret-tool", "w").write("#!/bin/sh\necho lab\n"); os.chmod(d + "/secret-tool", 0o755)
with wave.open(d + "/a.wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(random.Random(1).randbytes(MS * 32))
def run(line):
    ps = [subprocess.Popen(["unshare", "--map-current-user", "--keep-caps", "-n", "-m", sys.executable, __file__, "--inside", river, line, d, str(s)], stdout=subprocess.PIPE, text=True) for s in range(1, NETS + 1)]
    rows = [r.split("\t") for p in ps for r in p.communicate()[0].splitlines()]; ok = [r for r in rows if r[0] != "FAILED"]
    whole = sum(int(m[1]) >= MS for r in ok if (m := re.search(r"got (\d+)$", r[2], re.I))); ms = sorted(int(r[1]) for r in ok) or [0]
    print(f"{line:16} {len(rows)} dictations: AssemblyAI {sum(r[0] == 'AssemblyAI' for r in ok)}, Deepgram {sum(r[0] == 'Deepgram' for r in ok)}, nothing {len(rows) - len(ok)}; all sound heard {whole}; answer median {ms[len(ms) // 2]} ms, worst {ms[-1]} ms", flush=True)
ts = [threading.Thread(target=run, args=(l,)) for l in sys.argv[2:] or LINES]
for t in ts: t.start()
for t in ts: t.join()
