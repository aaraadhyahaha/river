// The pill as it is in the shell today (widget/river/River.tsx, Morph.ts, _river.scss), redrawn here for comparison:
// the bead it opens from and closes into, the lit rim, the 8px rise, Hyprland's fades.
;(function () {
  const { clamp, lerp, bezier, Spring, mix } = L
  const EASE = { standard: bezier(0.25, 0.1, 0.25, 1), out: bezier(0.32, 0.72, 0, 1), in: bezier(0.4, 0, 1, 1), pop: bezier(0.34, 1.36, 0.64, 1) }
  const MOTION = { fast: 90, base: 160, enter: 320, exit: 200 }
  const PAD = 15, H = 34, BEAD = 34, RIVER = { listen: 138, spare: 104, wait: 56 }, NOTE = 138
  const SPEED = 80, PIECE = 20, HALF = 11, THREAD = 1, STEP = (SPEED * PIECE) / 1000
  const KERNEL = [1, 3, 5, 6, 5, 3, 1]
  const FONT = () => L.font(13)

  class Tween {
    constructor(x = 0) { this.from = this.to = this.x = x; this.t = 0; this.d = 0; this.ease = EASE.out }
    glide(to, d, ease) { if (to === this.to) return; this.from = this.x; this.to = to; this.t = 0; this.d = L.reduced ? 0 : d; this.ease = ease; if (!this.d) this.x = to }
    jump(x) { this.from = this.to = this.x = x; this.d = 0 }
    step(ms) { if (!this.d) return; this.t += ms; const p = clamp(this.t / this.d); this.x = lerp(this.from, this.to, this.ease(p)); if (p >= 1) this.d = 0 }
  }

  class Current {
    constructor() {
      this.width = new Tween(BEAD); this.alpha = new Tween(0); this.y = new Tween(0); this.scale = new Tween(1); this.body = new Tween(1); this.rim = new Tween(0)
      this.levels = []; this.since = 0; this.v = null; this.shown = null; this.closing = 0; this.flash = 0
    }
    get visible() { return this.alpha.x > 0.005 || this.alpha.to > 0 }
    press() {
      this.levels = []
      this.flash = L.reduced ? 0 : MOTION.fast
      this.rim.jump(L.reduced ? 0 : 1)
    }
    level(l) { this.levels.push(l); if (this.levels.length > 100) this.levels.shift(); this.since = 0 }
    size(v) {
      if (v.kind === "note") return Math.max(NOTE, 15 + 8 + L.width(v.text, FONT())) + 29
      const late = v.kind === "wait" && v.late
      let w = late ? 0 : v.kind === "wait" ? RIVER.wait : v.backup ? RIVER.spare : RIVER.listen
      if (late) w = Math.max(NOTE, L.width("Finishing", FONT()))
      if (v.backup) w += (w ? 10 : 0) + L.width("Deepgram", FONT())
      if (v.kind === "listen" && v.hands) w += 10 + Math.max(27, L.clockWidth(L.time(v.seconds), FONT()))
      return w + 2 * PAD
    }
    view(v) {
      if (!v) return
      const fresh = !this.v
      this.v = this.shown = v
      const wide = this.size(v)
      if (fresh) {
        if (this.closing > 0) { this.closing = 0; this.body.glide(1, MOTION.fast, EASE.out) }
        if (this.alpha.x < 0.005) { this.width.jump(v.kind === "listen" ? BEAD : wide * 0.75); this.body.jump(1); this.y.jump(L.reduced ? 0 : 8); this.scale.jump(1) }
        this.alpha.glide(1, MOTION.enter, EASE.out)
        this.y.glide(0, MOTION.base, EASE.out); this.scale.glide(1, MOTION.base, EASE.out)
        this.width.glide(wide, MOTION.enter * 0.8, EASE.pop)
      } else this.width.glide(wide, MOTION.base, EASE.out)
    }
    leave() {
      if (!this.v) return
      const was = this.v
      this.v = null
      if (L.reduced) { this.alpha.jump(0); return }
      if (was.kind !== "note") { this.width.glide(BEAD, MOTION.base, EASE.standard); this.body.glide(0, MOTION.base, EASE.standard) }
      this.y.glide(6, MOTION.base, EASE.standard); this.scale.glide(0.92, MOTION.base, EASE.standard)
      this.closing = MOTION.base
    }
    step(ms) {
      this.since += ms
      if (this.closing > 0 && (this.closing -= ms) <= 0) this.alpha.glide(0, MOTION.exit, EASE.in)
      if (this.flash > 0 && (this.flash -= ms) <= 0) this.rim.glide(0, MOTION.enter, EASE.out)
      // after the key no more audio comes: what was said flows on and out
      if (this.v?.kind === "wait") while (this.since > 2 * PIECE && this.levels.some((l) => l > 0.001)) { this.levels.push(0); this.levels.shift(); this.since -= PIECE }
      for (const t of [this.width, this.alpha, this.y, this.scale, this.body, this.rim]) t.step(ms)
    }
    stream(w) {
      const n = this.levels.length
      const soft = (i) => KERNEL.reduce((s, k, j) => s + k * (this.levels[Math.min(n - 1, i + j - 3)] ?? 0), 0) / 24
      const drift = clamp(this.since / PIECE) * STEP, pts = []
      for (let x = w + STEP, i = n - 1; x > -STEP; x -= STEP, i--) {
        const px = Math.min(w, x - drift), half = THREAD + (HALF - THREAD) * soft(i), cap = Math.min(1, (w - px) / half)
        pts.push([px, half * Math.sqrt(Math.max(0, 1 - (1 - cap) ** 2))])
      }
      return pts
    }
    draw(g, at) {
      this.blur = null
      const alpha = this.alpha.x, v = this.shown
      if (alpha < 0.005 || !v) return
      const w = Math.max(H, this.width.x), full = this.size(v)
      const x = at.align === "right" ? at.x - w : at.align === "left" ? at.x : at.x - w / 2
      const y = at.y - H + this.y.x, s = this.scale.x
      const cx = x + w / 2, cy = y + H / 2
      g.save()
      g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy)
      g.globalAlpha = alpha
      const d = L.capsule(x, y, w, H)
      this.blur = { x: cx - (w * s) / 2, y: cy - (H * s) / 2, w: w * s, h: H * s }
      const p = new Path2D(d)
      g.fillStyle = "rgba(34,34,40,.8)"; g.fill(p)
      g.lineWidth = 1; g.strokeStyle = `rgba(255,255,255,${lerp(0.16, 0.6, this.rim.x)})`
      g.stroke(new Path2D(L.capsule(x + 0.5, y + 0.5, w - 1, H - 1)))
      g.clip(p)
      g.globalAlpha = alpha * this.body.x
      let px = cx - full / 2 + PAD
      if (v.kind === "note") {
        const tw = L.width(v.text, FONT()), lead = Math.max(0, (full - 29 - (23 + tw)) / 2)
        px = cx - full / 2 + 13 + lead
        L.icon(g, v.icon, px + 8, cy, 16, v.alert ? "#ff8a80" : "#fff")
        L.text(g, v.text, px + 23, cy + 0.5, FONT(), "#fff")
      } else {
        const late = v.kind === "wait" && v.late
        if (late) { L.text(g, "Finishing", px, cy + 0.5, FONT(), "#fff"); px += Math.max(NOTE - (v.backup ? 0 : 0), L.width("Finishing", FONT())) + 10 }
        else {
          const rw = v.kind === "wait" ? RIVER.wait : v.backup ? RIVER.spare : RIVER.listen
          const pts = this.stream(rw), top = cy
          g.beginPath()
          pts.forEach(([a, h], i) => (i ? g.lineTo(px + a, top - h) : g.moveTo(px + a, top - h)))
          for (let i = pts.length - 1; i >= 0; i--) g.lineTo(px + pts[i][0], top + pts[i][1])
          const fade = g.createLinearGradient(px, 0, px + rw, 0), k = v.kind === "wait" ? 0.45 : 1
          fade.addColorStop(0, "rgba(255,255,255,0)"); fade.addColorStop(0.4, `rgba(255,255,255,${0.85 * k})`); fade.addColorStop(1, `rgba(255,255,255,${k})`)
          g.fillStyle = fade; g.fill()
          px += rw + 10
        }
        if (v.backup) { L.text(g, "Deepgram", px, cy + 0.5, FONT(), "#fff"); px += L.width("Deepgram", FONT()) + 10 }
        if (v.kind === "listen" && v.hands) L.clock(g, L.time(v.seconds), px, cy + 0.5, FONT(), "#fff")
      }
      g.restore()
    }
  }
  Current.title = "Today's pill"
  Current.idea = "What is in the shell now, for comparison: a line that swells with the voice, opening from a bead."
  window.Current = Current
})()
