// Shared pieces: the theme switch, loops that stop when out of view, and a made-up voice.
;(function () {
  const R = (window.R = {})
  R.$ = (s, el = document) => el.querySelector(s)
  R.$$ = (s, el = document) => [...el.querySelectorAll(s)]
  R.clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  R.ease = (a, b, x) => { const t = R.clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10) }
  R.sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  const calm = matchMedia("(prefers-reduced-motion: reduce)")
  R.calm = calm.matches
  calm.addEventListener("change", () => (R.calm = calm.matches))

  /* ---- announcements: one polite voice, only for what the visitor did ---- */
  const live = R.$("#live")
  R.say = (text) => { live.textContent = ""; setTimeout(() => (live.textContent = text), 30) }

  /* ---- colours, read from the stylesheet so canvases follow the theme ---- */
  let colours = {}
  const themed = []
  R.color = (name) => colours[name] || (colours[name] = getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim())
  R.onTheme = (fn) => themed.push(fn)
  const dark = matchMedia("(prefers-color-scheme: dark)")
  const button = R.$("#theme")
  const isDark = () => (document.documentElement.dataset.theme || (dark.matches ? "dark" : "light")) === "dark"
  function repaint() { colours = {}; button.setAttribute("aria-pressed", isDark()); themed.forEach((f) => f()) }
  button.addEventListener("click", (e) => {
    if (e.detail) button.blur() // a mouse or finger click shouldn't leave Space pointed at the switch
    const next = isDark() ? "light" : "dark"
    // choosing what the system already shows hands the page back to the system
    if (next === (dark.matches ? "dark" : "light")) delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = next
    try { document.documentElement.dataset.theme ? localStorage.setItem("river-theme", next) : localStorage.removeItem("river-theme") } catch (e) {}
    repaint()
  })
  dark.addEventListener("change", repaint)
  button.setAttribute("aria-pressed", isDark())

  /* ---- in view, and frame loops that only run there ---- */
  const watched = new Map()
  const io = new IntersectionObserver((list) => list.forEach((e) => watched.get(e.target)?.forEach((f) => f(e.isIntersecting, e.intersectionRatio))), { threshold: [0, 0.2, 0.4, 0.6, 0.9] })
  R.watch = (el, fn) => { if (!watched.has(el)) { watched.set(el, []); io.observe(el) } watched.get(el).push(fn) }

  /** frame(now) runs while wanted and `el` is on screen; return false to stop. */
  R.loop = (el, frame) => {
    let want = false, seen = false, id = 0
    const tick = (now) => { id = 0; if (frame(now) === false) want = false; run() }
    const run = () => { if (want && seen && !document.hidden && !id) id = requestAnimationFrame(tick) }
    R.watch(el, (on) => { seen = on; run() })
    document.addEventListener("visibilitychange", run)
    return { start() { want = true; run() }, stop() { want = false; cancelAnimationFrame(id); id = 0 } }
  }

  /** A canvas at device resolution, drawn in CSS pixels. */
  R.paint = (canvas) => {
    const r = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight
    const W = Math.round(w * r), H = Math.round(h * r)
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
    const g = canvas.getContext("2d")
    g.setTransform(r, 0, 0, r, 0, 0)
    g.clearRect(0, 0, w, h)
    return { g, w, h }
  }

  /* ---- a voice without a microphone ---- */
  /** Times for a list of spoken words, in seconds. */
  R.speak = (words, from = 0.15) => {
    let t = from
    return words.map((w) => {
      const d = 0.11 + 0.043 * w.length
      const word = { w, a: t, b: t + d, k: 0.55 + 0.45 * Math.abs(Math.sin(t * 7.3 + w.length)) }
      t += d + (/[,.?]$/.test(w) ? 0.34 : 0.07)
      return word
    })
  }
  /** Loudness 0..1 at time t: each word swells once per syllable or so. */
  R.level = (t, words) => {
    for (const w of words) {
      if (t < w.a || t > w.b) continue
      const n = Math.max(1, Math.round((w.b - w.a) / 0.17)), u = ((t - w.a) / (w.b - w.a)) * n
      return w.k * Math.pow(Math.sin(Math.PI * (u - Math.floor(u))), 1.1) * 0.85 + w.k * 0.15 * Math.sin((Math.PI * u) / n)
    }
    return 0
  }

  /** The river between two sides: a thread that the voice widens. pts: [x, y], half: (i) => px */
  R.band = (g, pts, half) => {
    const L = [], Rt = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, w = half(i)
      L.push([pts[i][0] - (dy / d) * w, pts[i][1] + (dx / d) * w])
      Rt.push([pts[i][0] + (dy / d) * w, pts[i][1] - (dx / d) * w])
    }
    g.beginPath()
    L.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    for (let i = Rt.length - 1; i >= 0; i--) g.lineTo(Rt[i][0], Rt[i][1])
    g.closePath()
    g.fill()
  }

  /** The same, for water that turns tight: built piece by piece, so the inner bank of a bend can't fold over. */
  R.flow = (g, pts, half) => {
    g.beginPath()
    let a, wa, nx = 0, ny = 0
    pts.forEach((b, i) => {
      const wb = half(i)
      if (a) {
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        nx = -(b[1] - a[1]) / d; ny = (b[0] - a[0]) / d
        g.moveTo(a[0] + nx * wa, a[1] + ny * wa)
        g.lineTo(b[0] + nx * wb, b[1] + ny * wb)
        g.lineTo(b[0] - nx * wb, b[1] - ny * wb)
        g.lineTo(a[0] - nx * wa, a[1] - ny * wa)
        g.closePath()
      }
      g.moveTo(b[0] + wb, b[1])
      g.arc(b[0], b[1], wb, 0, Math.PI * 2, true)
      a = b; wa = wb
    })
    g.fill()
  }
})()
