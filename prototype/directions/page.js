// The page: the desktop at real size, the same drawing enlarged, the keys and the buttons.
// `?manual` leaves the clock still, for a script to step with stage.run(ms).
;(function () {
  const $ = (s) => document.querySelector(s)
  const make = (tag, props) => Object.assign(document.createElement(tag), props)
  const query = new URLSearchParams(location.search)
  const manual = query.has("manual")

  const renderers = [new Meander(), new Press(), new Current()]
  const TABS = [...renderers.map((r) => ({ name: r.constructor.title, idea: r.constructor.idea, show: [r] })),
    { name: "All three", idea: "The same moment in all three.", show: renderers }]
  let tab = 0, light = false, slow = false

  /* ---- the desktop ---- */
  let win = null, away = false
  const line = () => win.caret.parentNode
  function desk() {
    $("#desk").classList.toggle("light", light)
    win = new Win(light ? "doc" : "term", { x: 318, y: 864 - 390, w: 900, h: 400 })
    $("#wins").replaceChildren(win.el)
    away = false
  }
  const screen = {
    target: () => (away ? "other" : win),
    speak: (text) => !away && win.speak(text),
    commit: (text) => {
      win.commit(text)
      // keep the line short enough for the next one
      while (line().textContent.length > 150) line().firstChild.remove()
    },
    clear: () => win.clear(),
    switch: () => { away = true; win.el.style.filter = "brightness(.6)" },
    reset: () => { away = false; win.el.style.filter = "" },
  }
  desk()
  const engine = new Engine(renderers, screen)

  /* ---- drawing ---- */
  const real = $("#real"), zoom = $("#zoom")
  const size = (c, w, h) => {
    const dpr = devicePixelRatio || 1, W = Math.round(w * dpr), H = Math.round(h * dpr)
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
    const g = c.getContext("2d")
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, W, H)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    return g
  }
  const blurs = renderers.map(() => $("#blurs").appendChild(make("div", { hidden: true })))

  const VIEW_W = 310, ROW = 74 // logical px shown enlarged
  const behind = (g, y) => {
    g.fillStyle = light ? "#ffffff" : "#12171a"
    g.fillRect(0, y, VIEW_W, ROW)
    // writing behind, to judge it over real content
    g.fillStyle = light ? "#1d1d1f" : "#aeb4bb"
    g.font = L.font(8, 400); g.textBaseline = "middle"; g.textAlign = "left"
    g.fillText("Saturday morning is for the garden, before it gets too warm. Call the library", 6, y + 20)
    g.fillText("about the two books that are due, and ask whether they can be renewed once.", 6, y + 56)
  }
  let idle = false
  function draw() {
    const shown = TABS[tab].show
    const busy = shown.some((r) => r.visible)
    // draw nothing while hidden
    if (!busy && idle) return
    idle = !busy

    const g = size(real, 640, 110)
    renderers.forEach((r, i) => {
      const k = shown.indexOf(r)
      blurs[i].hidden = true
      if (k < 0) return
      const x = shown.length > 1 ? 320 + (k - 1) * 215 : 320
      r.draw(g, { x, y: 110 - 24, align: "center" })
      if (r.blur) {
        blurs[i].hidden = false
        const { x, y, w, h } = r.blur
        Object.assign(blurs[i].style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, opacity: r.alpha.x })
      }
    })

    const cssW = zoom.parentNode.clientWidth, k = cssW / VIEW_W, cssH = Math.round(ROW * shown.length * k)
    zoom.style.height = `${cssH}px`
    const z = size(zoom, cssW, cssH)
    z.scale(k, k)
    shown.forEach((r, i) => {
      behind(z, i * ROW)
      r.draw(z, { x: VIEW_W / 2, y: i * ROW + ROW - 14, align: "center" })
    })
    $("#zoomnote").textContent = `Enlarged ${k.toFixed(1)} times${shown.length > 1 ? ": " + shown.map((r) => r.constructor.title).join(", ") : ""}.`
  }
  const redraw = () => { idle = false; draw() }

  let before = performance.now()
  function frame(now) {
    const dt = Math.min(64, now - before) * (slow ? 0.25 : 1)
    before = now
    engine.advance(dt)
    draw()
    requestAnimationFrame(frame)
  }

  /* ---- controls ---- */
  const choose = (i) => {
    tab = i
    for (const [k, b] of [...$("#tabs").children].entries()) b.setAttribute("aria-pressed", k === i)
    $("#idea").textContent = TABS[i].idea
    redraw()
  }
  TABS.forEach((t, i) => {
    const b = make("button", { type: "button", textContent: t.name })
    b.addEventListener("click", () => choose(i))
    $("#tabs").append(b)
  })

  const PLAYS = { speak: "Hold and speak", pause: "Pause mid-sentence", hands: "Hands-free", backup: "Deepgram takes over", slow: "Slow to finish",
    cancel: "Cancel with Esc", nowords: "Say nothing", again: "Press again quickly", switch: "Switch windows", password: "Password field",
    muted: "Muted mic", offline: "No internet" }
  for (const [key, name] of Object.entries(PLAYS)) {
    const b = make("button", { type: "button", textContent: name })
    b.addEventListener("click", () => engine.play(key))
    $("#plays").append(b)
  }

  function setLight(v) {
    engine.drop("play"); engine.cancel()
    light = v
    desk()
    for (const b of $("#bg").children) b.setAttribute("aria-pressed", (b.dataset.v === "light") === v)
    redraw()
  }
  for (const b of $("#bg").children) b.addEventListener("click", () => setLight(b.dataset.v === "light"))
  $("#slow").addEventListener("change", (e) => (slow = e.target.checked))

  const media = matchMedia("(prefers-reduced-motion: reduce)")
  const setReduced = (v) => { L.reduced = v; $("#reduced").checked = v; redraw() }
  media.addEventListener("change", () => setReduced(media.matches))
  $("#reduced").addEventListener("change", (e) => setReduced(e.target.checked))

  let held = false
  const down = () => { if (held) return; held = true; $("#talk").classList.add("down"); engine.drop("play"); engine.press(); if (!manual) redraw() }
  const up = () => { if (!held) return; held = false; $("#talk").classList.remove("down"); engine.release() }
  const escape = () => { engine.drop("play"); engine.cancel() }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") return escape()
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key >= "1" && e.key <= "4") return choose(e.key - 1)
    if (e.code !== "Space") return
    if (e.target !== $("#talk") && e.target.matches?.("button:focus-visible, input:focus-visible")) return
    e.preventDefault()
    if (!e.repeat) down()
  })
  addEventListener("keyup", (e) => { if (e.code === "Space" && held) { e.preventDefault(); up() } })
  addEventListener("blur", up)
  $("#talk").addEventListener("pointerdown", (e) => { if (!e.button) { $("#talk").setPointerCapture(e.pointerId); down() } })
  for (const n of ["pointerup", "pointercancel"]) $("#talk").addEventListener(n, up)
  $("#esc").addEventListener("click", escape)
  // after a click the button keeps the focus, and Space has to talk again
  document.addEventListener("click", (e) => { if (e.detail) document.activeElement?.blur?.() })

  $("#mic").addEventListener("click", async () => {
    if (engine.mic) { engine.mic.close(); engine.mic = null; engine.floor = null }
    else try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      const ctx = new AudioContext(), a = ctx.createAnalyser(), buf = new Float32Array((a.fftSize = 1024))
      ctx.createMediaStreamSource(stream).connect(a)
      engine.floor = null
      engine.mic = {
        close: () => { stream.getTracks().forEach((t) => t.stop()); ctx.close() },
        read: () => {
          a.getFloatTimeDomainData(buf)
          const mean = buf.reduce((x, y) => x + y) / buf.length
          const power = buf.reduce((x, y) => x + (y - mean) ** 2, 0) / buf.length
          return power ? 10 * Math.log10(power) : -Infinity
        },
      }
    } catch { $("#micnote").textContent = "Chrome didn't get the microphone. Allow it for this page and try again."; return }
    $("#mic").setAttribute("aria-pressed", !!engine.mic)
    $("#micnote").textContent = engine.mic ? "Following your microphone: only its loudness, on this page. The words are samples." : "Without the microphone it follows your bench recordings, fan included."
  })

  setLight(query.has("light"))
  setReduced(media.matches)
  choose(Number(query.get("tab") || 0))
  addEventListener("resize", redraw)
  document.fonts.ready.then(redraw)

  // for a script: step the clock by hand
  window.stage = {
    engine, renderers, choose, setLight, setReduced,
    run(ms, step = 1000 / 60) { for (let t = 0; t < ms - 0.01; t += step) engine.advance(Math.min(step, ms - t)); draw() },
    draw: redraw,
  }
  if (!manual) requestAnimationFrame(frame)
})()
