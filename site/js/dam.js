// "Pull the plug": the network is a gate across the river. Shut it and the voice pools behind it; nothing is lost.
;(function () {
  const { $, clamp, ease } = R
  const root = $("#dam"), canvas = $("#dam-canvas"), done = $("#dam-done"), draft = $("#dam-draft"), field = root.querySelector(".dam-field")
  const talk = $("#dam-talk"), cut = $("#dam-cut"), fail = $("#dam-fail"), status = $("#dam-status")
  const secs = $("#dam-secs"), gauge = $("#dam-gauge"), clip = $("#dam-clip"), server = $("#dam-server")
  const pill = new R.Pill($("#dam-pill"))
  const WORDS = "Move the stand-up to Thursday, and tell the others why. The build machine is slow this week, so give it an extra hour before the demo. I'll send the notes after lunch.".split(" ")
  const FAST = 4, WHILE_TALKING = 25, AFTER = 10

  let state = "idle" // idle · talking · released · typing
  let words = [], ts = 0, heard = 0, down = false, backup = false, out = 0, since = 0, lag = 0
  let gate = 0, last = 0, pend = null, timer = 0, phase = 0, hadOutage = false, shownN = -1

  const heardWords = () => words.filter((w) => w.b <= heard)

  function say(text) { status.textContent = text; R.say(text) }

  function start() {
    words = R.speak(WORDS)
    ts = heard = out = since = 0; backup = down = hadOutage = false; gate = 0; shownN = -1
    state = "talking"; last = 0; pend = null
    clearTimeout(timer)
    done.textContent = draft.textContent = ""
    clip.hidden = true
    field.classList.add("busy")
    server.textContent = "AssemblyAI"
    talk.textContent = "Let go"
    fail.disabled = false
    cutLabel()
    pill.clear(); pill.listen({}); pill.up()
    say("River is listening.")
    loop.start()
  }

  function cutLabel() {
    cut.setAttribute("aria-pressed", down)
    cut.textContent = down ? "Restore the network" : "Cut the network"
  }

  function setNet(isDown) {
    down = isDown
    cutLabel()
    if (down) {
      hadOutage = true; out = 0
      if (state === "talking") { pill.note("Connection lost. Still listening", "net"); say("Connection lost. River is still listening.") }
      else say("Network cut.")
    } else {
      if (state === "talking") pill.listen({ backup })
      else if (state === "released") pill.listen({ backup, waiting: true })
      say("Network back. River sends what it kept.")
    }
  }

  function release() {
    if (state !== "talking") return
    state = "released"; since = 0
    ts = Math.min(ts, words[words.length - 1].b + 0.2)
    talk.textContent = "Start talking"
    talk.disabled = true
    if (down) { pill.listen({ waiting: true }); say("You let go. Without a network, River waits up to 10 s.") }
    else pill.listen({ backup, waiting: true })
  }

  function finish() {
    state = "typing"
    timer = setTimeout(() => {
      const said = words.filter((w) => w.a <= ts).map((w) => w.w).join(" ")
      draft.textContent = ""
      done.textContent = said.replace(/,$/, "")
      rest()
      say(!said ? "Nothing heard." : hadOutage ? "The network dropped, and the text still arrived whole." : backup ? "Deepgram had it all. Typed." : "Typed.")
    }, 230)
  }

  function giveUp() {
    const first = heardWords().map((w) => w.w).join(" ")
    draft.textContent = ""
    rest(true) // the network is still cut
    pill.note("Connection lost. First part copied", "net"); pill.up()
    clip.hidden = false
    clip.lastElementChild.textContent = first || "(nothing had arrived yet)"
    say("Connection lost. First part copied.")
    timer = setTimeout(() => pill.up(false), 4200)
  }

  function rest(keepDown = false) {
    state = "idle"
    field.classList.remove("busy")
    pill.up(false)
    down = down && keepDown; cutLabel()
    talk.textContent = "Start talking"; talk.disabled = false
    fail.disabled = false
    draw()
  }

  /* ---- the drawing ---- */
  const lakeOf = () => clamp((ts - heard - 0.25) / 8)
  let lake = 0

  function draw() {
    const { g, w, h } = R.paint(canvas)
    if (!w) return
    const y = h * 0.52, gx = w * 0.55, narrow = w < 560
    const xs = 4, xe = w - 16
    const n = Math.ceil((xe - xs) / 4)
    const yAt = (u) => {
      const v = 0.72 * Math.sin(u * 17 + 0.3) + 0.34 * Math.sin(u * 7.1 + 1.6)
      const calm = ease(0, 0.08, u) * (1 - ease(0.3, gx / w, u)) + 0.7 * ease(gx / w + 0.04, gx / w + 0.16, u) * (1 - ease(0.8, 1, u))
      return y + v * h * 0.17 * calm
    }
    const pts = []
    for (let i = 0; i <= n; i++) { const x = xs + ((xe - xs) * i) / n; pts.push([x, yAt(x / w)]) }
    const line = (from, to, colour, width, dash, dy = 0) => {
      g.strokeStyle = R.color(colour); g.lineWidth = width; g.setLineDash(dash || [])
      g.beginPath()
      let first = true
      // old courses run beside the river and rejoin it before the gate
      for (const [x, yy] of pts) {
        if (x < from || x > to) continue
        const at = yy + dy * (1 - ease(to - 90, to, x))
        first ? g.moveTo(x, at) : g.lineTo(x, at); first = false
      }
      g.stroke(); g.setLineDash([])
    }
    g.lineCap = "round"; g.lineJoin = "round"
    line(0, gx - 20, "old3", 8, null, 17); line(0, gx - 34, "old5", 8, null, -20)

    // the pool behind the gate: everything said and not yet sent
    if (lake > 0.005) {
      const rx = 30 + lake * Math.min(gx * 0.5, 230), ry = 8 + lake * h * 0.34
      g.fillStyle = R.color("main")
      g.beginPath()
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
        const wob = 1 + 0.07 * Math.sin(a * 5 + phase * 2) + 0.05 * Math.sin(a * 3 - phase)
        const px = gx - 6 + Math.min(c, 0.02) * rx * wob, py = y + s * ry * wob * (c > 0 ? 1 : Math.sqrt(1 - 0.35 * c * c))
        i ? g.lineTo(px, py) : g.moveTo(px, py)
      }
      g.fill()
    }

    // upstream carries the voice; downstream is dry while the gate is shut
    const speaking = state === "talking" && ts <= words[words.length - 1]?.b + 0.2
    const before = pts.filter((p) => p[0] <= gx)
    g.fillStyle = R.color("river")
    R.band(g, before, (i) => {
      if (state === "idle" || R.calm) return 2.5
      const d = (gx - before[i][0]) / (w * 0.6)
      return 2.5 + 11 * R.level(ts - (before[i][0] / w) * 1.2, words) * (speaking ? 1 : 0.4) * clamp(d * 4)
    })
    if (backup) {
      line(gx, xe, "faint", 4, [1, 11])
      g.strokeStyle = R.color(down ? "faint" : "backup"); g.lineWidth = 5
      g.beginPath(); g.moveTo(gx, y)
      g.bezierCurveTo(gx + (xe - gx) * 0.3, y, gx + (xe - gx) * 0.22, h * 0.9, gx + (xe - gx) * 0.55, h * 0.9)
      g.bezierCurveTo(gx + (xe - gx) * 0.86, h * 0.9, xe - 30, y, xe, y)
      g.stroke()
    } else line(gx, xe, down ? "faint" : "river", 5, down ? [1, 11] : null)

    // the server
    const sy = pts[pts.length - 1][1]
    g.fillStyle = R.color("ground"); g.strokeStyle = R.color(backup ? "backup" : "river"); g.lineWidth = 4
    g.beginPath(); g.arc(xe, sy, 11, 0, 7); g.fill(); g.stroke()

    // the gate: two posts and a board that drops
    const top = y - h * 0.36, fall = (y + 24 - (top + 26)) * gate
    g.fillStyle = R.color("keyedge")
    g.fillRect(gx - 13, top, 4, h * 0.36 + 30); g.fillRect(gx + 9, top, 4, h * 0.36 + 30); g.fillRect(gx - 18, top, 36, 5)
    g.fillStyle = R.color(gate > 0.5 ? "stop" : "keyedge")
    g.beginPath(); g.roundRect ? g.roundRect(gx - 9, top + 2 + fall, 18, 40, 5) : g.rect(gx - 9, top + 2 + fall, 18, 40); g.fill()
    g.fillStyle = R.color("ink"); g.font = '500 15px "Alegreya Sans", sans-serif'; g.textAlign = "center"
    g.fillText(down ? "no network" : "network", gx, top - 8)
    if (lake > 0.12) g.fillText("kept", gx - (narrow ? 50 : 80), y - (8 + lake * h * 0.34) - 6)
    server.style.color = down ? "var(--soft)" : backup ? "var(--backup-text)" : ""
  }

  function showText() {
    const n = heardWords().length
    if (n !== shownN && (state === "talking" || state === "released")) {
      shownN = n
      draft.textContent = words.slice(0, n).map((w) => w.w).join(" ")
    }
  }

  const loop = R.loop(root, (now) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
    last = now; phase += dt
    const end = words.length ? words[words.length - 1].b : 0
    if (state === "talking") ts += dt
    if (state === "talking" || state === "released") {
      const target = state === "talking" ? ts - 0.25 : ts + 0.2
      if (!down) heard = heard < target ? Math.min(target, heard + dt * (target - heard > 0.4 ? 9 : 1.2)) : target
      showText()
      if (down) {
        if (state === "talking") { out += dt * FAST; if (out >= WHILE_TALKING) { out = WHILE_TALKING; giveUp() } }
        else { since += dt * FAST; out += dt * FAST; if (since >= AFTER) giveUp() }
      }
      if (pend && ts > pend.at) { const k = pend.kind; pend = null; k === "cut" ? setNet(true) : failOver() }
      if (state === "talking" && !down && ts > end + 2.5 && heard >= end) release()
      else if (state === "released" && !down && heard >= ts) finish()
    }
    if (state !== "idle") pill.draw(now, state === "talking" ? R.level(ts, words) : 0)
    // the gate slides, the pool fills and drains
    const g1 = down ? 1 : 0
    gate = R.calm ? g1 : gate + (g1 - gate) * Math.min(1, dt * 14)
    const l1 = state === "idle" ? 0 : lakeOf()
    lake = R.calm ? l1 : lake + (l1 - lake) * Math.min(1, dt * 7)
    secs.textContent = `${Math.floor(out)} s`
    gauge.style.transform = `scaleX(${out / WHILE_TALKING})`
    draw()
    if (state === "idle" && lake < 0.01 && gate < 0.01) { lake = gate = 0; last = 0; draw(); return false }
  })

  function failOver() {
    backup = true; fail.disabled = true
    server.textContent = "Deepgram"
    heard = 0; shownN = -1
    pill.listen({ backup: true, waiting: state === "released" })
    say("AssemblyAI failed. Deepgram takes over, and River sends it what you already said.")
  }

  talk.addEventListener("click", () => (state === "idle" ? start() : release()))
  cut.addEventListener("click", () => {
    if (state === "idle" && down) { down = false; cutLabel(); status.textContent = "Network back."; loop.start(); return }
    if (state === "idle") { start(); pend = { kind: "cut", at: 2 }; cut.setAttribute("aria-pressed", "true"); status.textContent = "Talking. The network goes in a moment."; return }
    if (pend) return
    if (state === "talking" || state === "released") setNet(!down)
  })
  fail.addEventListener("click", () => {
    if (state === "idle") { start(); pend = { kind: "fail", at: 2.4 }; fail.disabled = true; status.textContent = "Talking. AssemblyAI fails in a moment."; return }
    if (state === "talking" && !backup && !pend) failOver()
  })

  new ResizeObserver(draw).observe(canvas)
  R.onTheme(draw)
  document.fonts?.ready.then(draw)
})()
