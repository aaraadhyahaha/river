// What the three indicators share: easing, springs, text and icons. Plain 2D only, all of it available in cairo/Gsk.
;(function () {
  const L = (window.L = {})
  L.reduced = false

  const clamp = (L.clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)))
  L.lerp = (a, b, t) => a + (b - a) * t
  /** 0 at a, 1 at b, soft at both; a may be above b */
  L.smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

  /** A damped spring: it always starts from where it is and how fast it is going, so anything can interrupt it.
   *  In the shell this is a tick callback. `w` is its speed (rad/s), `z` its damping (1: no overshoot). */
  L.Spring = class {
    constructor(x = 0) { this.x = this.t = x; this.v = 0; this.w = 20; this.z = 1 }
    to(t, w, z = 1) { this.t = t; if (w) this.w = w; this.z = z; return this }
    jump(x) { this.x = this.t = x; this.v = 0; return this }
    step(s) {
      for (let n = Math.ceil(s / 0.004), h = s / n; n > 0; n--) {
        this.v += (this.w * this.w * (this.t - this.x) - 2 * this.z * this.w * this.v) * h
        this.x += this.v * h
      }
      return this.x
    }
  }

  /** cubic-bezier easing, as in the shell's motion tokens */
  L.bezier = (x1, y1, x2, y2) => (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
    let lo = 0, hi = 1
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; at(x1, x2, m) < p ? (lo = m) : (hi = m) }
    return at(y1, y2, lo)
  }

  /* ---- colour ---- */
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  L.mix = (a, b, t, alpha = 1) => {
    const x = rgb(a), y = rgb(b)
    return `rgba(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")},${alpha})`
  }

  /* ---- text: the shell's face ---- */
  L.font = (size, weight = 500) => `${weight} ${size}px "SF Pro Text", -apple-system, system-ui, sans-serif`
  const measure = document.createElement("canvas").getContext("2d")
  const widths = new Map()
  L.width = (text, font) => {
    const key = font + "|" + text
    let w = widths.get(key)
    if (w === undefined) { measure.font = font; widths.set(key, (w = measure.measureText(text).width)) }
    return w
  }
  document.fonts.ready.then(() => widths.clear())
  L.text = (g, text, x, y, font, colour) => {
    g.font = font; g.fillStyle = colour; g.textAlign = "left"; g.textBaseline = "middle"
    g.fillText(text, x, y)
  }
  /** digits in equal slots, so a running time holds still */
  L.clockWidth = (text, font) => [...text].reduce((n, c) => n + L.width(c === ":" ? ":" : "0", font), 0)
  L.clock = (g, text, x, y, font, colour) => {
    for (const c of text) { L.text(g, c, x, y, font, colour); x += L.width(c === ":" ? ":" : "0", font) }
  }
  L.time = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, "0")}`

  /* ---- icons, 24 x 24, stroked (the shell has these as font glyphs) ---- */
  const ICONS = {
    content_paste: "M9 5H6v16h12V5h-3M9 3h6v4H9z",
    lock: "M5.5 10.5h13v10h-13zM8 10.5V8a4 4 0 0 1 8 0v2.5",
    mic_off: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 3.5l16 17",
    wifi_off: "M3 9q9-7 18 0M7 13.5q5-4 10 0M12 18.5v.1M4 3.5l16 17",
    mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  }
  const paths = {}
  L.icon = (g, name, cx, cy, size, colour) => {
    const p = (paths[name] ||= new Path2D(ICONS[name] || ICONS.mic))
    g.save()
    g.translate(cx - size / 2, cy - size / 2); g.scale(size / 24, size / 24)
    g.strokeStyle = colour; g.lineWidth = 2; g.lineCap = g.lineJoin = "round"
    g.stroke(p)
    g.restore()
  }

  /** a closed outline from [x, y] points, as SVG path data */
  L.outline = (pts) => "M" + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L") + "Z"
  L.capsule = (x, y, w, h) => {
    const r = Math.min(w, h) / 2
    return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  }
})()
