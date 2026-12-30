# /// script
# dependencies = ["websockets>=14"]
# ///
"""Streams bench/recordings to one engine at real speed, the way River will, and times the final text.

    uv run compare.py <deepgram|scribe2|scribe3|assembly|assembly-agent> [--hints] [--only now-01] [--jobs N]

Times count from the last audio sent (the key released) to the last final text. Keys come from the keyring."""
import argparse, asyncio, base64, json, os, subprocess, time, urllib.parse, wave
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
CHUNK = 0.1  # seconds of audio per message


def secret(engine):
    return subprocess.run(["secret-tool", "lookup", "service", "river", "engine", engine], capture_output=True, text=True, check=True).stdout.strip()


async def pace(ws, pcm, wrap, t0):
    n = int(16000 * CHUNK) * 2
    for k, i in enumerate(range(0, len(pcm), n)):
        await asyncio.sleep(max(0, t0 + (k + 1) * CHUNK - time.perf_counter()))  # a chunk exists only once it was spoken
        await ws.send(wrap(pcm[i:i + n]))


async def deepgram(pcm, key, hints):
    q = [("model", "nova-3"), ("language", "en"), ("encoding", "linear16"), ("sample_rate", 16000), ("channels", 1), ("interim_results", "true"),
         ("smart_format", "true"), ("endpointing", 300), ("mip_opt_out", "true")] + [("keyterm", h) for h in hints]
    t = time.perf_counter()
    async with websockets.connect("wss://api.deepgram.com/v1/listen?" + urllib.parse.urlencode(q), additional_headers={"Authorization": f"Token {key}"}) as ws:
        r = {"connect": time.perf_counter() - t}
        t0, parts, end = time.perf_counter(), [], None

        async def send():
            nonlocal end
            await pace(ws, pcm, bytes, t0)
            await ws.send(json.dumps({"type": "Finalize"}))
            end = time.perf_counter()
        task = asyncio.create_task(send())
        async for m in ws:
            m = json.loads(m)
            if m["type"] != "Results":
                continue
            text = m["channel"]["alternatives"][0]["transcript"]
            if text and "first" not in r:
                r["first"] = time.perf_counter() - t0
            if m["is_final"] and text:
                parts.append(text)
            if m.get("from_finalize"):
                r["final"] = time.perf_counter() - end
                break
        await task
        await ws.send(json.dumps({"type": "CloseStream"}))
        return {**r, "text": " ".join(parts)}


async def scribe(model, pcm, key, hints, extra=()):
    q = [("model_id", model), ("audio_format", "pcm_16000"), ("language_code", "en"), ("commit_strategy", "manual"), *extra] + [("keyterms", h) for h in hints]
    msg = lambda b, commit=False: json.dumps({"message_type": "input_audio_chunk", "audio_base_64": base64.b64encode(b).decode(), "commit": commit, "sample_rate": 16000})
    t = time.perf_counter()
    async with websockets.connect("wss://api.elevenlabs.io/v1/speech-to-text/realtime?" + urllib.parse.urlencode(q), additional_headers={"xi-api-key": key}) as ws:
        r, end, task = {"connect": time.perf_counter() - t}, None, None
        t0 = time.perf_counter()

        async def send():
            nonlocal end
            await pace(ws, pcm, msg, t0)
            await ws.send(msg(b"", True))
            end = time.perf_counter()
        task = asyncio.create_task(send())
        async for m in ws:
            m = json.loads(m)
            kind = m["message_type"]
            if kind == "partial_transcript" and m["text"] and "first" not in r:
                r["first"] = time.perf_counter() - t0
            elif kind == "committed_transcript":
                r["final"] = time.perf_counter() - (end or time.perf_counter())
                return {**r, "text": m["text"].strip()}
            elif "error" in m:
                task.cancel()
                raise RuntimeError(f"{kind}: {m['error']}")
        raise RuntimeError("closed early")


async def assembly(names, load, key, hints, model, focus, out):
    """Several recordings over one connection, each its own turn: the free plan allows 5 new streams a minute. EU server: not used for training."""
    q = {"speech_model": model, "sample_rate": 16000, "encoding": "pcm_s16le", "language_codes": '["en"]', "previous_context_n_turns": 0}
    q |= {"mode": "manual"} if model.endswith("agent") else {"mode": "max_accuracy", "min_turn_silence": 10000, "max_turn_silence": 10000}
    if hints: q["keyterms_prompt"] = json.dumps(hints)
    if focus: q["voice_focus"] = "near-field"
    t = time.perf_counter()
    async with websockets.connect("wss://streaming.eu.assemblyai.com/v3/ws?" + urllib.parse.urlencode(q), additional_headers={"Authorization": key}) as ws:
        begin = json.loads(await ws.recv())
        if begin["type"] != "Begin": raise RuntimeError(str(begin)[:300])
        connect = time.perf_counter() - t
        assert begin["configuration"]["model"] == model, begin
        for name in names:
            pcm = load(name)
            pcm += bytes(max(0, 640 - len(pcm) % 3200) if len(pcm) % 3200 else 0)  # no chunk under 20 ms
            r, end, parts, t0 = {"connect": connect, "attempts": 1}, None, [], time.perf_counter()

            async def send():
                nonlocal end
                await pace(ws, pcm, bytes, t0)
                await ws.send(json.dumps({"type": "ForceEndpoint"}))
                end = time.perf_counter()
            task = asyncio.create_task(send())
            while True:
                m = json.loads(await asyncio.wait_for(ws.recv(), 20))
                if m["type"] == "Error": raise RuntimeError(m["error"])
                if m["type"] != "Turn": continue
                if m["transcript"]: r.setdefault("first", time.perf_counter() - t0)
                if m["end_of_turn"]:
                    parts.append(m["transcript"])
                    if end:
                        r["final"] = time.perf_counter() - end
                        break
            await task
            out[name] = {**r, "text": " ".join(p for p in parts if p)}
        await ws.send(json.dumps({"type": "Terminate"}))
        async for m in ws:
            if (m := json.loads(m))["type"] == "Termination": return m["session_duration_seconds"]


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("engine", choices=["deepgram", "scribe2", "scribe3", "assembly", "assembly-agent"])
    ap.add_argument("--hints", action="store_true")
    ap.add_argument("--only")
    ap.add_argument("--audio", default="recordings", help="folder with the wav files, for filtered copies")
    ap.add_argument("--filter", action="store_true", help="the engine's own noise filter (ElevenLabs, AssemblyAI agent)")
    ap.add_argument("--jobs", type=int, default=4)
    o = ap.parse_args()
    index = json.load(open(HERE + "/recordings/index.json"))
    hints = open(HERE + "/hints.txt").read().split("\n")[:-1] if o.hints else []
    key = secret({"d": "deepgram", "s": "elevenlabs", "a": "assemblyai"}[o.engine[0]])
    gate, out = asyncio.Semaphore(o.jobs), {}

    async def one(name):
        with wave.open(f"{HERE}/{o.audio}/{name}.wav") as w:
            pcm = w.readframes(w.getnframes())
        async with gate:
            for attempt in range(3):
                try:
                    f = deepgram(pcm, key, hints) if o.engine == "deepgram" else scribe({"scribe2": "scribe_v2_realtime", "scribe3": "scribe_v3_live"}[o.engine], pcm, key, hints, [("filter_background_audio", "true")] if o.filter else ())
                    out[name] = {**await asyncio.wait_for(f, 40), "attempts": attempt + 1}
                    return
                except Exception as e:
                    detail = getattr(getattr(e, "response", None), "body", b"") or b""
                    out[name] = {"error": f"{type(e).__name__}: {e} {detail[:300].decode(errors='ignore')}"}
                    await asyncio.sleep(1 + attempt)
    if o.engine.startswith("assembly"):
        def load(name):
            with wave.open(f"{HERE}/{o.audio}/{name}.wav") as w:
                return w.readframes(w.getnframes())
        names = [n for n in index if not o.only or n == o.only]
        model = "assemblyai-stt-3-7-realtime" + ("-agent" if o.engine.endswith("agent") else "")
        done = await asyncio.gather(*(assembly(names[k::5], load, key, hints, model, o.filter, out) for k in range(5) if names[k::5]), return_exceptions=True)
        for n in names: out.setdefault(n, {"error": "; ".join(repr(d)[:300] for d in done if isinstance(d, Exception))})
        print("billed seconds", [d for d in done if not isinstance(d, Exception)])
    else: await asyncio.gather(*(one(n) for n in index if not o.only or n == o.only))
    tag = o.engine + ("-hints" if o.hints else "") + (f"-{os.path.basename(o.audio)}" if o.audio != "recordings" else "") + ("-filter" if o.filter else "")
    if not o.only:
        json.dump(out, open(f"{HERE}/results/{tag}.json", "w"), indent=1)
    bad = [f"{n}: {r['error']}" for n, r in out.items() if "error" in r]
    print(tag, len(out) - len(bad), "ok", len(bad), "failed", *bad[:3], sep="\n  " if bad else " ")
    if o.only:
        print(json.dumps(out, indent=1))

asyncio.run(main())
