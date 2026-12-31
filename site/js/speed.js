// "0.23 seconds": race River's median with your own reaction, then watch that moment ten times slower.
;(function () {
  const { $, $$, clamp, ease } = R

  /* ---- the race ---- */
  const race = $("#race"), btn = $("#race-btn"), signal = $("#race-signal"), status = $("#race-status")
  const you = $("#lane-you"), riv = $("#lane-river"), tYou = $("#time-you"), tRiv = $("#time-river")
  const RIVER = 0.23, SPAN = 0.6
  let state = "idle", t0 = 0, timer = 0, doneAt = 0

  const lane = (el, s) => (el.style.transform = `scaleX(${clamp(s / SPAN)})`)
  const loop = R.loop(race, (now) => {
    if (state !== "go" || !t0) return state === "go"
    const s = (now - t0) / 1000
    if (!R.calm) { lane(you, s); lane(riv, Math.min(s, RIVER)) }
    if (s >= RIVER) tRiv.textContent = "0.23 s"
    if (s > 2.5) { end("No press.", "No press. Start again when you're ready."); return false }
  })

  function arm() {
    state = "armed"; t0 = 0
    lane(you, 0); lane(riv, 0)
    tYou.textContent = tRiv.textContent = "–"
    signal.className = "signal armed"; signal.firstElementChild.textContent = "Wait"
    btn.textContent = "Press on the signal"
    status.textContent = "Wait for it."
    R.say("Wait for the signal, then press.")
    timer = setTimeout(go, 1300 + Math.random() * 1900)
  }
  function go() {
    state = "go"
    signal.className = "signal go"; signal.firstElementChild.textContent = "Now"
    R.say("Now")
    // count from the frame that shows the signal
    requestAnimationFrame(() => requestAnimationFrame((now) => { t0 = now; loop.start() }))
  }
  function end(mine, message) {
    state = "idle"; doneAt = performance.now()
    clearTimeout(timer); loop.stop()
    signal.className = "signal"; signal.firstElementChild.textContent = mine
    btn.textContent = "Race again"
    status.textContent = message
    R.say(message)
  }
  function hit(at) {
    if (state === "armed") return end("Too soon", "Too soon. Wait for the signal to turn.")
    if (state !== "go" || !t0) return
    const s = Math.max(0, (at - t0) / 1000), shown = Number(s.toFixed(2)), d = Math.round((shown - RIVER) * 100) / 100
    lane(you, s); lane(riv, RIVER)
    tYou.textContent = `${s.toFixed(2)} s`; tRiv.textContent = "0.23 s"
    end(
      d > 0 ? "River was first" : d < 0 ? "You were first" : "A dead heat",
      d > 0 ? `You took ${shown.toFixed(2)} s. River's text was there ${d.toFixed(2)} s before you pressed.`
        : d < 0 ? `You took ${shown.toFixed(2)} s and beat River by ${(-d).toFixed(2)} s.`
        : "A dead heat: 0.23 s each."
    )
  }
  const busy = () => state !== "idle"
  btn.addEventListener("pointerdown", (e) => { if (busy() && e.button === 0) { e.preventDefault(); hit(e.timeStamp) } })
  btn.addEventListener("click", () => { if (!busy() && performance.now() - doneAt > 350) arm() })
  let swallow = null
  addEventListener("keydown", (e) => {
    if (!busy() || !(e.code === "Space" || e.key === "Enter")) return
    const a = document.activeElement
    if (a && a !== document.body && a !== btn) return
    const r = race.getBoundingClientRect()
    if (r.bottom < 0 || r.top > innerHeight) return
    e.preventDefault()
    swallow = e.code
    if (!e.repeat) hit(e.timeStamp)
  }, true)
  addEventListener("keyup", (e) => { if (e.code === swallow) { e.preventDefault(); swallow = null } }, true)

  /* ---- the slow motion ---- */
  const replay = $("#replay"), canvas = $("#replay-canvas"), clock = $("#replay-clock"), play = $("#replay-btn")
  const text = canvas.parentElement.querySelector(".replay-text"), draft = $("#replay-draft"), far = $("#replay-far")
  const why = Object.fromEntries($$("#why li").map((li) => [li.dataset.step, li]))
  const SLOW = 10
  let kind = "paused", start = 0, at = -1 // seconds of real River time

  const LISTEN = 0.22
  // the trip after listening on has no number of its own; it is drawn as long as the paused one
  const total = () => (kind === "paused" ? RIVER : LISTEN + RIVER * 0.75)

  function lit(list) { for (const [k, li] of Object.entries(why)) li.classList.toggle("on", list.includes(k)) }

  function draw() {
    const { g, w, h } = R.paint(canvas)
    const Y = 170, wait = kind === "talking" ? LISTEN : 0
    const x0 = w * (kind === "talking" ? (w < 560 ? 0.34 : 0.26) : 0.12), x1 = w * (w < 560 ? 0.88 : 0.72)
    const P = [[x0, Y], [x0 + (x1 - x0) * 0.06, 6], [x1 - (x1 - x0) * 0.06, 6], [x1, Y]]
    const bez = (u) => [0, 1].map((i) => (1 - u) ** 3 * P[0][i] + 3 * (1 - u) ** 2 * u * P[1][i] + 3 * (1 - u) * u * u * P[2][i] + u ** 3 * P[3][i])
    const t = at < 0 ? 0 : at

    // the trip out and back
    g.lineCap = "round"
    g.strokeStyle = R.color("backup"); g.lineWidth = 3; g.setLineDash([2, 10])
    g.beginPath(); g.moveTo(...P[0]); g.bezierCurveTo(...P[1], ...P[2], ...P[3]); g.stroke(); g.setLineDash([])
    // home: the line your text is on
    g.strokeStyle = R.color("river"); g.lineWidth = 5
    g.beginPath(); g.moveTo(3, Y); g.lineTo(w - 3, Y); g.stroke()

    // the voice that is left when you let go
    if (kind === "talking") {
      const pts = [], n = 40
      for (let i = 0; i <= n; i++) pts.push([3 + ((x0 - 3) * i) / n, Y])
      const listening = R.clamp(t / LISTEN)
      g.fillStyle = R.color("main")
      R.band(g, pts, (i) => {
        const u = i / n, live = listening * 1.5
        return 2.5 + (u < 1 - listening * 0.8 ? 13 * Math.abs(Math.sin(u * 19 + live * 6) * Math.sin(u * 5.2 + 1)) : 0)
      })
      g.fillStyle = R.color("ink"); g.font = '500 16px "Alegreya Sans", sans-serif'; g.textAlign = "left"
      g.fillText("listening on, up to 0.22 s", 3, Y - 28)
    }

    // how far the answer has come
    const u = R.clamp((t - wait) / (total() - wait))
    if (at >= 0 && u > 0) {
      g.strokeStyle = R.color("main"); g.lineWidth = 6
      g.beginPath()
      for (let i = 0; i <= 60; i++) { const p = bez((u * i) / 60); i ? g.lineTo(...p) : g.moveTo(...p) }
      g.stroke()
    }
    const apex = bez(0.5)
    g.fillStyle = R.color("ground"); g.strokeStyle = R.color("backup"); g.lineWidth = 4
    g.beginPath(); g.arc(apex[0], apex[1], 11, 0, 7); g.fill(); g.stroke()
    if (at >= 0 && u > 0 && u < 1) {
      const p = bez(u)
      g.fillStyle = R.color("main"); g.strokeStyle = R.color("ground"); g.lineWidth = 3
      g.beginPath(); g.arc(p[0], p[1], 10, 0, 7); g.fill(); g.stroke()
    }
    // the moments
    g.fillStyle = R.color("ink")
    ;[x0, x1].forEach((x, i) => { if (kind === "paused" || i) g.fillRect(x - 1.5, Y - 11, 3, 22) })
    g.font = '500 16px "Alegreya Sans", sans-serif'; g.textAlign = "center"; g.fillStyle = R.color("ink")
    g.fillText("you let go", kind === "paused" ? Math.max(36, x0) : 36, Y + 30)
    g.fillText("typed", x1, Y + 30)
    far.style.left = `${clamp(apex[0] / w, w < 560 ? 0.4 : 0.1, 0.6) * 100}%`
  }

  function show() {
    const t = Math.max(0, at), end = total(), over = at >= end
    text.classList.toggle("landed", over)
    draft.textContent = kind === "talking" && t < LISTEN * 0.8 ? "move the stand-up to" : "move the stand-up to thursday"
    if (kind === "paused") clock.innerHTML = `${Math.min(t, RIVER).toFixed(over ? 2 : 3)} s<small>${over ? "the median" : "since you let go"}</small>`
    else clock.innerHTML = t < LISTEN ? `${t.toFixed(3)} s<small>still listening</small>` : `0.22 s<small>at most, then the answer</small>`
    if (at < 0) lit([])
    else if (over) lit(["typed"])
    else if (kind === "talking") lit(t < LISTEN ? ["quiet"] : ["trip"])
    else lit(t < 0.04 ? ["quiet", "stream"] : ["trip"])
    draw()
  }

  const slow = R.loop(replay, (now) => {
    at = Math.min(total(), (now - start) / 1000 / SLOW)
    show()
    if (at >= total()) { play.textContent = "Play it again"; return false }
  })
  function run(byUser) {
    if (R.calm) { at = total(); show(); play.textContent = "Play it again" }
    else { start = performance.now() + 500; at = 0; show(); slow.start() }
    if (byUser) R.say(kind === "paused" ? "Ten times slower: you let go, the answer comes back from the EU server, and the text is typed at 0.23 seconds." : "Ten times slower: River listens on for up to 0.22 seconds, then waits for the answer, and types.")
  }
  play.addEventListener("click", () => run(true))
  $$("[data-case]", replay).forEach((b) => b.addEventListener("click", () => {
    kind = b.dataset.case
    $$("[data-case]", replay).forEach((o) => o.setAttribute("aria-pressed", o === b))
    run(true)
  }))
  let played = false
  R.watch(canvas, (on, ratio) => { if (on && ratio >= 0.6 && !played) { played = true; if (at < 0) run() } })
  new ResizeObserver(show).observe(canvas)
  R.onTheme(show)
  document.fonts?.ready.then(show)
})()
