// The opening: a stand-in for River. Hold Space (or the key on screen), a scripted voice runs down the
// meanders, a draft grows at the cursor, and 230 ms after you let go the final text replaces it.
;(function () {
  const { $ } = R
  const talk = $("#talk"), escKey = $("#esc"), status = $("#hero-status"), water = $("#hero-water")
  const typed = $("#hero-typed"), done = $("#hero-done"), draft = $("#hero-draft"), canvas = $("#hero-voice")
  const label = talk.querySelector(".key-label")
  const pill = new R.Pill($("#hero-pill"))
  const RELEASE = 230, TAP = 300, QUIET = 30

  // [what the live draft shows, what the final text says]
  const same = (s) => s.split(" ").map((w) => [w.replace(/[.,?]$/, ""), w])
  const LINES = [
    same("Move the stand-up to Thursday."),
    [["lets", "Let's"], ["meet", "meet"], ["at", "at"], ["three thirty", "3:30"], ["by", "by"], ["the", "the"], ["old", "old"], ["peer", "pier."]],
    same("The dock should hide when a window covers it."),
    same("Can you check why the button does nothing?"),
    same("Commit this, but don't push it until I've looked."),
  ]

  const touch = matchMedia("(pointer: coarse)").matches
  const yourTurn = touch ? "Your turn: hold the key." : "Your turn: hold Space, or the key."
  if (touch) status.textContent = "Hold the key and watch the river."

  let mode = "idle" // idle · hold · hands · finishing
  let quiet = 0 // stops hands-free after 30 quiet seconds, whether or not the demo is on screen
  let t0 = 0, words = [], segs = [], line = 0, auto = false, touched = false, timer = 0, released = 0, lastDrawn = ""

  /* ---- the river carries the voice ---- */
  let pts = [], lens = [], origin = [0, 0]
  function measure() {
    const h = R.river.hero
    if (!h) return
    const o = $("#page").getBoundingClientRect(), c = canvas.getBoundingClientRect()
    origin = [c.left - o.left, c.top - o.top]
    // even steps along the water, so the swellings stay smooth round the bends
    pts = []; lens = []
    let s = 0, next = 0
    for (let i = 1; i < h.pts.length; i++) {
      const a = h.pts[i - 1], b = h.pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1])
      while (d && next <= s + d) {
        const f = (next - s) / d
        pts.push([a[0] + (b[0] - a[0]) * f - origin[0], a[1] + (b[1] - a[1]) * f - origin[1]]); lens.push(next)
        next += 5
      }
      s += d
    }
  }
  R.river.onDraw(() => { measure(); if (mode === "idle") clearRiver() })
  const clearRiver = () => R.paint(canvas)

  function river(t) {
    if (!pts.length) return
    const { g } = R.paint(canvas)
    g.fillStyle = R.color("river")
    const L = lens[lens.length - 1]
    if (R.calm) { // no travelling water: the channel just lights while River listens
      if (mode === "idle") return
      g.fillStyle = R.color("main")
      R.flow(g, pts, () => 3.5)
      return
    }
    const speed = L / 0.85, big = innerWidth < 760 ? 4.5 : 8
    const until = released ? (released - t0) / 1000 : 1e9
    R.flow(g, pts, (i) => {
      const at = t - lens[i] / speed
      const v = at > until ? 0 : R.level(at, words)
      const taper = R.clamp((L - lens[i]) / 140) // near the text, the voice has become a line
      return (innerWidth < 760 ? 2 : 3) + big * v * taper
    })
  }

  /* ---- one dictation ---- */
  const loop = R.loop(water, (now) => {
    const t = (now - t0) / 1000
    if (mode === "hold" || mode === "hands") {
      grow(t)
      pill.draw(now, R.level(t, words))
      if (mode === "hands") pill.seconds(t)
      if (auto && t > words[words.length - 1].b + 0.3) release()
    }
    river(t)
    if (mode === "idle" && (!released || now - released > 1100)) { clearRiver(); return false }
  })

  function grow(t) {
    // the live draft trails the voice by a moment
    const shown = []
    let k = 0
    for (const [live] of segs) {
      const n = live.split(" ").length
      if (words[k + n - 1].b + 0.18 > t) break
      shown.push(live); k += n
    }
    const text = shown.join(" ")
    if (text !== lastDrawn) draft.textContent = lastDrawn = text
  }

  function start() {
    segs = LINES[auto ? 0 : line]
    words = R.speak(segs.map(([live]) => live).join(" ").split(" "))
    t0 = performance.now(); released = 0; lastDrawn = ""
    clearTimeout(timer)
    done.textContent = draft.textContent = ""
    mode = "hold"
    typed.classList.add("busy")
    pill.clear(); pill.listen({}); pill.up()
    escKey.disabled = false
    label.textContent = "Let go to type"
    status.textContent = auto ? "Playing itself once. Then it's your turn." : "Listening. Let go to type it."
    measure()
    loop.start()
  }

  function press() {
    if (auto) stopAuto()
    if (mode === "hands") return finish()
    if (mode !== "idle") return
    start()
    if (!auto) R.say("Listening")
  }

  function release() {
    if (mode !== "hold") return
    if (!auto && performance.now() - t0 < TAP) {
      mode = "hands"
      quiet = setTimeout(() => finish("quiet"), (words[words.length - 1].b + QUIET) * 1000 - (performance.now() - t0))
      pill.listen({ hands: true })
      label.textContent = "Tap to finish"
      status.textContent = "Hands-free. Tap again to finish."
      R.say("Hands-free. Tap again to finish.")
      return
    }
    finish()
  }

  function finish(why) {
    clearTimeout(quiet)
    released = performance.now()
    const t = (released - t0) / 1000
    mode = "finishing"
    talk.classList.remove("down")
    label.textContent = "Hold to talk"
    // River listens on to the end of the word you are on
    const said = []
    let k = 0
    for (const s of segs) {
      if (words[k].a > t) break
      said.push(s); k += s[0].split(" ").length
    }
    draft.textContent = said.map((s) => s[0]).join(" ")
    pill.listen({ waiting: true })
    timer = setTimeout(() => commit(said, why), RELEASE)
  }

  function commit(said, why) {
    mode = "idle"
    typed.classList.remove("busy")
    draft.textContent = ""
    pill.up(false)
    escKey.disabled = true
    const byAuto = auto
    auto = false
    if (!said.length) {
      status.textContent = "Nothing heard. Hold a little longer."
      return
    }
    let fixed = 0
    const parts = said.map(([live, final], i) => {
      if (i === said.length - 1) final = final.replace(/,$/, "") // cut off mid-sentence: no comma left hanging
      const changed = live !== final.replace(/[.,?]$/, "")
      fixed += changed
      const span = document.createElement("span")
      span.textContent = final
      if (changed && !byAuto) span.className = "fixed"
      return span
    })
    done.replaceChildren(...parts.flatMap((p, i) => (i ? [" ", p] : [p])))
    const text = parts.map((p) => p.textContent).join(" ")
    const note = why === "quiet" ? "Stopped after 30 quiet seconds. " : ""
    status.textContent = byAuto ? yourTurn : `${note}Typed 0.23 s after you let go.${fixed ? " The final text fixed the draft." : ""}`
    if (!byAuto) { R.say(`${note}Typed: ${text}`); line = (line + 1) % LINES.length || 1 }
    else line = 1
  }

  function cancel(quietly) {
    if (mode === "idle") return
    clearTimeout(timer); clearTimeout(quiet)
    mode = "idle"; released = 0
    typed.classList.remove("busy")
    draft.textContent = done.textContent = ""
    pill.up(false)
    talk.classList.remove("down")
    escKey.disabled = true
    label.textContent = "Hold to talk"
    clearRiver()
    if (quietly === true) return
    status.textContent = "Thrown away. Nothing was typed."
    R.say("Thrown away. Nothing was typed.")
  }
  function stopAuto() { auto = false; cancel(true); line = 1 }

  /* ---- keys ---- */
  const inView = () => { const r = typed.getBoundingClientRect(); return r.bottom > 40 && r.top < innerHeight - 20 }
  const focusFree = () => !document.activeElement || document.activeElement === document.body || document.activeElement === talk
  let keyHeld = null

  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mode !== "idle" && inView()) { e.preventDefault(); touched = true; cancel(); return }
    const space = e.code === "Space", enter = e.key === "Enter" && document.activeElement === talk
    if (!(space || enter) || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    if (keyHeld) { e.preventDefault(); return } // the key repeating must not scroll the page
    if (e.defaultPrevented || !focusFree() || !(inView() || document.activeElement === talk)) return
    e.preventDefault()
    if (e.repeat) return
    touched = true
    keyHeld = e.code
    talk.classList.add("down")
    press()
  })
  addEventListener("keyup", (e) => {
    if (keyHeld !== e.code) return
    e.preventDefault()
    keyHeld = null
    talk.classList.remove("down")
    release()
  })

  /* ---- mouse and touch ---- */
  let pointer = null
  talk.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || pointer !== null) return
    e.preventDefault()
    touched = true
    pointer = e.pointerId
    try { talk.setPointerCapture(pointer) } catch (err) {}
    talk.classList.add("down")
    press()
  })
  const up = (e) => {
    if (e.pointerId !== pointer) return
    pointer = null
    talk.classList.remove("down")
    release()
  }
  talk.addEventListener("pointerup", up)
  talk.addEventListener("lostpointercapture", up)
  talk.addEventListener("pointercancel", (e) => { if (e.pointerId === pointer) { pointer = null; cancel() } })
  talk.addEventListener("contextmenu", (e) => e.preventDefault())
  // a screen reader's "activate" sends a click and nothing else: that is a tap
  talk.addEventListener("click", (e) => { if (e.detail === 0 && !keyHeld) { touched = true; press(); release() } })
  escKey.addEventListener("click", () => cancel())
  // "back up to try it again" lands with the key ready
  $('footer a[href="#try"]').addEventListener("click", () => talk.focus({ preventScroll: true }))
  addEventListener("blur", () => { keyHeld = null; pointer = null; talk.classList.remove("down"); release() })

  /* ---- it plays itself once, if nobody has touched it ---- */
  const first = () => { touched = true }
  addEventListener("pointerdown", first, { once: true, capture: true })
  addEventListener("wheel", first, { once: true, passive: true })
  Promise.resolve(document.fonts?.ready).then(() => {
    if (R.calm) { done.textContent = "Move the stand-up to Thursday."; line = 1; return } // the still is the first line
    setTimeout(() => {
      if (touched || document.hidden || !inView() || mode !== "idle" || scrollY > 40) return
      auto = true
      talk.classList.add("down")
      start()
    }, 1100)
  })
  R.onTheme(() => mode === "idle" && clearRiver())
})()
