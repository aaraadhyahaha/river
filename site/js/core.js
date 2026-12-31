// Shared pieces: the theme switch, loops that stop when out of view, a made-up voice, and River's pill.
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

  /* ---- the pill (after prototype/pill.js) ---- */
  const ICONS = {
    muted: '<svg viewBox="0 0 24 24" class="alert" aria-hidden="true"><path d="M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 3.5l16 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H6v16h12V5h-3M9 3h6v4H9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    stop: '<svg viewBox="0 0 24 24" class="alert" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.5 6.5l11 11" stroke="currentColor" stroke-width="2"/></svg>',
    lock: '<svg viewBox="0 0 24 24" class="alert" aria-hidden="true"><path d="M5.5 10.5h13v10h-13zM8 10V8a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    net: '<svg viewBox="0 0 24 24" class="alert" aria-hidden="true"><path d="M3 9q9-7 18 0M7 13.5q5-4 10 0M12 18.5v.1M4 3.5l16 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  }
  const KERNEL = [1, 3, 5, 6, 5, 3, 1]
  const soft = (l, i) => KERNEL.reduce((n, k, j) => n + k * (l[R.clamp(i + j - 3, 0, l.length - 1)] || 0), 0) / 24

  R.Pill = class {
    constructor(el) {
      this.el = el
      el.innerHTML = '<span class="icon"></span><canvas aria-hidden="true"></canvas><span class="text"></span><span class="engine">Deepgram</span><span class="time"></span>'
      ;[this.icon, this.canvas, this.text, this.engine, this.time] = el.children
      this.icon.style.display = "contents"
      this.levels = []
      this.at = 0
      this.listen({})
    }
    up(on = true) { this.el.classList.toggle("up", on) }
    listen({ hands = false, seconds = 0, backup = false, waiting = false }) {
      this.el.classList.remove("note", "wrapping")
      this.el.classList.toggle("waiting", waiting)
      this.icon.innerHTML = ""
      this.canvas.hidden = false
      this.text.hidden = true
      this.engine.hidden = !backup
      this.time.hidden = !hands
      this.seconds(seconds)
    }
    seconds(s) { this.time.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}` }
    note(text, icon, wrap = false) {
      this.el.classList.add("note")
      this.el.classList.toggle("wrapping", wrap)
      this.el.classList.remove("waiting")
      this.icon.innerHTML = ICONS[icon] || ""
      this.canvas.hidden = this.engine.hidden = this.time.hidden = true
      this.text.hidden = false
      this.text.textContent = text
    }
    clear() { this.levels = [] }
    /** Feed the level at `now` (ms) and redraw: one piece every 20 ms, running right to left. */
    draw(now, level) {
      if (!this.at || now - this.at > 600) this.at = now - 20
      while (now - this.at >= 20) { this.at += 20; this.levels.push(level); if (this.levels.length > 90) this.levels.shift() }
      this.render(Math.min(1, (now - this.at) / 20))
    }
    render(drift = 0) {
      if (this.canvas.hidden || !this.canvas.clientWidth) return
      const { g, w, h } = R.paint(this.canvas)
      const l = this.levels, mid = h / 2, step = 1.6, pts = []
      for (let x = w + step; x > -step; x -= step) {
        const px = Math.min(w, x - drift * step), a = 1 + 10 * soft(l, l.length - 1 - pts.length)
        const cap = Math.min(1, (w - px) / a)
        pts.push([px, a * Math.sqrt(Math.max(0, 1 - (1 - cap) ** 2))])
      }
      g.beginPath()
      pts.forEach(([x, a], i) => (i ? g.lineTo(x, mid - a) : g.moveTo(x, mid - a)))
      pts.reverse().forEach(([x, a]) => g.lineTo(x, mid + a))
      const fade = g.createLinearGradient(0, 0, w, 0)
      fade.addColorStop(0, "rgba(255,255,255,0)"); fade.addColorStop(0.4, "rgba(255,255,255,.85)"); fade.addColorStop(1, "#fff")
      g.fillStyle = fade
      g.fill()
    }
    /** A still picture of a voice, for pills that aren't moving. */
    still(seed = 1) {
      const words = R.speak(["a", "quiet", "little", "stream", "of", "words"], 0)
      this.levels = []
      for (let i = 0; i < 90; i++) this.levels.push(R.level(seed * 0.37 + i * 0.022, words))
      this.render()
    }
  }
})()
