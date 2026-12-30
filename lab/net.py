"""A network of its own for River, where packets can really be dropped. No root needed.

    python3 lab/net.py CONTROL CMD...     runs CMD there. Write to the fifo CONTROL: drop | ok | off (no route at all) | on | cut (only the connections open now die)
Inside, River talks plain to 127.0.0.1:8801 (AssemblyAI) and :8802 (Deepgram). A relay hands that through a unix socket
to this side, which talks TLS to the real servers."""
import os, socket, ssl, subprocess, sys, tempfile, threading
HOSTS = {8801: "streaming.eu.assemblyai.com", 8802: "api.deepgram.com"}
def pump(a, b):
    try:
        while d := a.recv(65536): b.sendall(d)
    except OSError: pass
    for s in a, b:
        try: s.shutdown(socket.SHUT_RDWR)
        except OSError: pass
def both(a, b): threading.Thread(target=pump, args=(a, b), daemon=True).start(); threading.Thread(target=pump, args=(b, a), daemon=True).start()
def outside(path):
    l = socket.socket(socket.AF_UNIX); l.bind(path); l.listen()
    def one(c):
        port = int.from_bytes(c.recv(2), "big"); head = b""
        while b"\r\n\r\n" not in head: head += c.recv(4096)
        head = head.replace(b"127.0.0.1:%d" % port, HOSTS[port].encode(), 1)
        s = ssl.create_default_context().wrap_socket(socket.create_connection((HOSTS[port], 443)), server_hostname=HOSTS[port]); s.sendall(head)
        both(c, s)
    def take():
        while True: threading.Thread(target=one, args=(l.accept()[0],), daemon=True).start()
    threading.Thread(target=take, daemon=True).start()
def inside(path, control, cmd):
    sh = lambda c: subprocess.run(c, shell=True, check=True)
    # like a real line: loopback's huge packets hide how little fits into a connection that stands still
    sh("ip link set lo mtu 1500; ip link set lo up; tc qdisc add dev lo root netem delay 20ms; nft 'add table inet t; add chain inet t c { type filter hook input priority 0; }'")
    def take(port):
        l = socket.create_server(("127.0.0.1", port))
        while True:
            c = l.accept()[0]; u = socket.socket(socket.AF_UNIX); u.connect(path); u.sendall(port.to_bytes(2, "big")); both(c, u)
    for p in HOSTS: threading.Thread(target=take, args=(p,), daemon=True).start()
    def listen():
        while True:
            for line in open(control):
                sh({"drop": "nft add rule inet t c drop", "ok": "nft flush chain inet t c", "off": "ip link set lo down", "on": "ip link set lo up",
                    "cut": "for p in $(ss -Htn state established | awk '{print $3}' | grep -v ':880[12]$' | sed 's/.*://'); do nft \"add rule inet t c tcp sport $p drop; add rule inet t c tcp dport $p drop\"; done"}[line.strip()])
    threading.Thread(target=listen, daemon=True).start()
    sys.exit(subprocess.run(cmd, env={**os.environ, "RIVER_ASSEMBLYAI_URL": "ws://127.0.0.1:8801/v3/ws", "RIVER_DEEPGRAM_URL": "ws://127.0.0.1:8802/v1/listen"}).returncode)
if sys.argv[1] == "--inside": inside(sys.argv[2], sys.argv[3], sys.argv[4:])
else:
    path = tempfile.mkdtemp() + "/s"; outside(path); os.path.exists(sys.argv[1]) or os.mkfifo(sys.argv[1])
    sys.exit(subprocess.run(["unshare", "--map-current-user", "--keep-caps", "-n", sys.executable, __file__, "--inside", path, *sys.argv[1:]]).returncode)
