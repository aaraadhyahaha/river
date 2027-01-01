// River's pill: a short stretch of river. The white stem is the voice; the coloured courses behind it are where it was a
// moment ago. Spring and Meander are the approved prototype's (prototype/directions/meander.js), which the shell's own
// code is held to as well: change a number only there and in the shell too. R.Pill, below, puts it on the page.
;(function () {
  const { clamp } = R
  const lerp = (a, b, t) => a + (b - a) * t
  /** 0 at a, 1 at b, soft at both; a may be above b */
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})` }
  const outline = (pts) => "M" + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L") + "Z"

  /* ---- its words. "River Figures": digits of one width and height, which a canvas can't ask the text face for ---- */
  const FONT = '500 14.5px "River Figures", "Alegreya Sans", sans-serif'
  const ruler = document.createElement("canvas").getContext("2d"), widths = new Map()
  const width = (text) => {
    let w = widths.get(text)
    if (w === undefined) { ruler.font = FONT; widths.set(text, (w = ruler.measureText(text).width)) }
    return w
  }
  const digit = (c) => width(c === ":" ? ":" : "0") // so a running time holds still
  const clockWidth = (text) => [...text].reduce((n, c) => n + digit(c), 0)
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`

  const ICONS = {
    content_paste: "M9 5H6v16h12V5h-3M9 3h6v4H9z",
    lock: "M5.5 10.5h13v10h-13zM8 10.5V8a4 4 0 0 1 8 0v2.5",
    mic_off: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 3.5l16 17",
    wifi_off: "M3 9q9-7 18 0M7 13.5q5-4 10 0M12 18.5v.1M4 3.5l16 17",
  }
  const icon = (g, name, cx, cy, size, colour) => {
    g.save()
    g.translate(cx - size / 2, cy - size / 2); g.scale(size / 24, size / 24)
    g.strokeStyle = colour; g.lineWidth = 2; g.lineCap = g.lineJoin = "round"
    g.stroke(new Path2D(ICONS[name]))
    g.restore()
  }

  /** A damped spring: it always starts from where it is and how fast it is going, so anything can interrupt it.
   *  `w` is its speed (rad/s), `z` its damping (1: no overshoot). */
  class Spring {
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

  const LEN = 196 // px, the river while it listens
  const N = 48 // points along it
  const AMP = 10.5 // px, how far the stem swings at full voice
  const TRAVEL = 850 // ms for the voice to run from the source to the mouth
  const IDLE = 0.17 // the swing that is left in silence: calm water, never a dead line
  const MOUTH = 20 // px of river after the last word, so the water visibly runs on past it
  const GROUND = "#10211f", WHITE = "#f7f5ee", OCHRE = "#e6b64c", RUST = "#e8785a"
  // newest old course first. The site's age rule: oldest is closest to the ground
  const OLD = ["#d59a90", "#c4603e", "#c29c3f", "#6c915c", "#2f7567"]

  class Meander {
    constructor() {
      this.life = new Spring(0)
      for (const k of ["head", "tail", "amp", "old", "pool", "noteW", "ext", "hands", "backup", "rust", "shift", "sink", "thick", "late"]) this[k] = new Spring(0)
      this.len = LEN; this.hist = []; this.soft = []; this.since = 0; this.live = 0; this.lvl = 0; this.phase = 0; this.age = 9; this.waited = 0
      this.v = null; this.note = null; this.out = null; this.words = new Map()
    }
    get visible() { return this.life.x > 0.01 || this.life.t > 0 }

    press() {
      const gone = this.life.x < 0.05
      if (gone) {
        // the first frame already shows water: a drop at the source
        this.head.jump(0.2); this.tail.jump(0); this.amp.jump(1); this.old.jump(1); this.thick.jump(1)
        for (const k of ["pool", "ext", "hands", "backup", "rust", "shift", "sink", "late"]) this[k].jump(0)
        this.words.clear()
        this.life.jump(1); this.hist = []; this.soft = []; this.live = 0; this.v = null; this.phase = 3.9
      }
      this.age = 0 // the key flicks the water
      this.revive()
    }
    revive() {
      this.out = null; this.exit = 0
      this.life.to(1, 45)
      this.head.to(1, 19); this.tail.to(0, 26); this.thick.to(1, 30)
      this.rust.to(0, 30); this.shift.to(0, 30); this.sink.to(0, 30)
    }

    level(l) {
      this.hist.push(l)
      if (this.hist.length > 120) this.hist.shift()
      // smoothed once as each piece comes in (50 a second), not for every point of every frame
      const h = this.hist, get = (i) => h[Math.max(0, Math.min(h.length - 1, i))]
      this.soft = h.map((_, i) => (get(i - 3) + 2 * get(i - 2) + 3 * get(i) + 2 * get(i + 2) + get(i + 3)) / 9)
      this.since = 0; this.lvl = l
    }

    view(v) {
      if (!v) return
      if (this.life.x < 0.05) this.press()
      if (this.out) this.revive()
      if (v.kind === "wait" && this.v?.kind !== "wait") this.waited = 0
      if (v.kind === "note") {
        // it came with the key (a password field): it arrives as the pool it is, not as a river that has to turn into one
        if (this.age === 0 && !this.v) {
          this.head.jump(1); this.amp.jump(0); this.old.jump(0); this.pool.jump(0.6); this.noteW.jump(width(v.text) + 56)
        }
        this.note = v
      }
      this.v = v
    }

    leave(reason) {
      if (!this.v) return
      this.out = reason
      this.v = null
      if (R.calm) {
        if (reason === "cancel") this.rust.jump(1)
        return void this.life.to(0, reason === "cancel" ? 16 : 30)
      }
      this.exit = 0
      if (reason === "done") {
        // it pours out of its mouth: the source end runs after the other, the white first and the colours behind
        this.amp.to(0, 30); this.late.to(0, 30); this.hands.to(0, 30)
      } else if (reason === "cancel") {
        // it is sucked back into the source and turns rust
        this.head.to(0, 15); this.rust.to(1, 60); this.shift.to(-10, 14); this.sink.to(5, 16); this.life.to(0, 9); this.hands.to(0, 30)
      } else if (reason === "empty") {
        // nothing was said: the water settles and draws together
        this.head.to(0.5, 13); this.tail.to(0.5, 13); this.thick.to(0, 14); this.amp.to(0, 20); this.old.to(0, 20); this.life.to(0, 12)
        this.hands.to(0, 30)
      } else {
        this.sink.to(6, 18); this.life.to(0, 16)
      }
    }

    /** the level `ago` ms back, a little smoothed, so syllables flow into each other */
    past(ago) {
      const h = this.soft, n = h.length, at = n - 1 - (ago - this.since) / 20
      if (at <= -1 || n === 0) return 0
      if (at >= n - 1) return this.since < 70 ? h[n - 1] : 0
      const i = Math.floor(at), a = i < 0 ? 0 : h[i]
      return a + (h[i + 1] - a) * (at - i)
    }

    step(ms) {
      if (!this.visible) return
      const s = ms / 1000, v = this.v
      this.age += s; this.since += ms
      const hear = v?.kind === "listen" ? this.lvl : 0
      this.live += (hear - this.live) * (1 - Math.exp(-s / (hear > this.live ? 0.03 : 0.14)))
      if (!R.calm) this.phase += s * 6.283 * (0.42 + 1.25 * this.live + (v?.kind === "wait" ? 1.4 : 0))

      if (v) {
        const listen = v.kind === "listen", note = v.kind === "note", wait = v.kind === "wait"
        if (wait) this.waited += ms
        this.amp.to(listen ? 1 : 0, wait ? 22 : 18)
        this.old.to(listen ? 1 : 0, wait ? 8 : 18) // the old loops linger while the new channel cuts straight
        this.pool.to(note ? 1 : 0, 24)
        if (note) {
          const w = width(v.text) + 56
          if (this.pool.x < 0.05) this.noteW.jump(w)
          this.noteW.to(w, 24)
        }
        // still no text: the water starts to move again under the word
        this.late.to(wait && v.late ? 1 : 0, 9)
        const words = []
        if (wait && v.late) words.push(["Finishing", "#ffffff"])
        else if (!note && v.backup) words.push(["Deepgram", OCHRE])
        if (listen && v.hands) words.push(["time", "#ffffff", clock(v.seconds)])
        this.say(words)
        this.hands.to(listen && v.hands ? 1 : 0, 22, 0.8)
        this.backup.to(v.backup ? 1 : 0, 9)
      }
      if (this.out === "done" && !R.calm) {
        this.exit += s; this.waited += ms
        const gone = this.pourAt(0)
        this.tail.jump(gone); this.shift.jump(24 * gone)
        if (this.exit > 0.17) this.life.to(0, 30)
      }
      for (const k of ["life", "head", "tail", "amp", "old", "pool", "noteW", "ext", "hands", "backup", "rust", "shift", "sink", "thick", "late"]) this[k].step(s)
      for (const [key, o] of this.words) if (o.on.step(s) < 0.01 && !o.on.t) this.words.delete(key); else o.off.step(s)
      if (R.calm) for (const k of ["head", "tail", "amp", "old", "pool", "noteW", "ext", "hands", "backup", "shift", "sink", "thick", "late"]) this[k].jump(this[k].t)
      if (R.calm) for (const o of this.words.values()) { o.on.jump(o.on.t); o.off.jump(o.off.t) }
    }

    /** the words on the water, upstream first. Each has its place from the mouth; a new one is carried in, an old one off */
    say(list) {
      let off = MOUTH
      const keep = new Set()
      for (const [key, colour, time] of list.slice().reverse()) {
        off += time ? clockWidth(time) : width(key)
        let o = this.words.get(key)
        if (!o) { this.words.set(key, (o = { on: new Spring(0), off: new Spring(off) })) }
        o.colour = colour; o.text = time || key; o.clock = !!time
        o.on.to(1, 9); o.off.to(off, 22)
        keep.add(key); off += 10
      }
      for (const [key, o] of this.words) if (!keep.has(key)) o.on.to(0, 45)
      this.ext.to(list.length ? off - 10 : 0, 22)
    }

    /** how much the water at `d` px carries words (0..1): there it runs lower, with the letters on its surface */
    carries(d) {
      const ext = Math.max(0, this.ext.x), from = this.len - ext
      return smooth(8, 40, ext) * smooth(from - 44, from - 8, d) * smooth(this.len + 14, this.len - MOUTH - 6, d)
    }

    /** how much of course `k` has poured out, 0..1 */
    pourAt(k) { return clamp((this.exit - 0.008 - 0.018 * k) / 0.17) ** 1.5 }

    /** where the swelling is that shoots down the straightened channel while River types */
    surge() { return R.calm ? 0.5 : ((this.waited / 1000) * 2.5 + 0.12) % 1.4 - 0.12 }

    /** the six courses as y and width at N points; 0 is the live one */
    courses(x0, cy) {
      const calm = R.calm, head = this.head.x, tail = this.tail.x
      const amp = clamp(this.amp.x, 0, 1.2), old = clamp(this.old.x), thick = clamp(this.thick.x)
      const flick = calm ? 0 : Math.exp(-this.age / 0.3)
      const out = [], room = smooth(8, 40, this.ext.x), late = clamp(this.late.x)
      const pouring = this.out === "done" && !calm, surging = !calm && (this.v?.kind === "wait" || pouring)
      for (let k = 0; k <= 5; k++) {
        const pts = [], w = [], gone = pouring ? this.pourAt(k) : tail, back = pouring ? this.pourAt(0) : tail
        for (let j = 0; j < N; j++) {
          const u = j / (N - 1), d = u * this.len, along = d / LEN, end = (this.len - d) / LEN, ago = along * TRAVEL + k * 75
          let lv = this.live
          if (!calm) {
            lv = this.past(ago)
            if (k) lv = Math.max(lv, 0.8 * this.past(ago + 150), 0.55 * this.past(ago + 320))
            else lv = 0.6 * lv + 0.4 * this.live * (1 - 0.7 * u)
          }
          // a pulse from the key runs down the river, each older course a little behind
          const pulse = flick * Math.exp(-((u - (this.age - k * 0.022) * 3.4) ** 2) / 0.05)
          const swing = Math.min(1.3, (IDLE * (1 + 0.12 * k) + lv * (1 + 0.11 * k)) * (k ? old : amp) + 0.34 * late * (1 + 0.12 * k) + 1.05 * pulse)
          const th = 6.283 * 1.6 * along - this.phase + 0.46 * k
          const env = smooth(0, 0.15, along) * smooth(0, lerp(0.34, 0.12, room), end)
          const wave = Math.sin(th + 0.45 * Math.sin(th)), q = this.carries(d)
          // under words it swings less but never stops, and the colours open downwards, away from the letters
          const under = 7 + (calm ? 0 : (1.7 + 2.2 * swing) * wave) + k * (0.5 + 1.1 * Math.min(1, swing))
          pts.push([x0 + d, cy + lerp(AMP * env * swing * wave, under, q)])
          // sharp at the source and the mouth, and wherever the water has not reached or has left
          const ends = smooth(0, 0.1, along) * smooth(0, lerp(0.2, 0.08, room), end) * smooth(gone - 0.001, gone + 0.12, u) * smooth(head + 0.001, head - 0.12, u)
          const size = k ? (pouring ? 0 : (0.7 + 3.9 * Math.min(1, swing)) * (0.35 + 0.65 * Math.max(old, flick, 0.8 * late))) : 2.7 + 2.7 * Math.min(1, lv * amp + pulse)
          let width = size * ends * thick
          // the colours ride the surge, each a little behind: white leads, teal trails
          if (surging) width = Math.max(width, (k ? 7.4 - 0.35 * k : 6.4) * Math.exp(-((u - (this.surge() - 0.06 * k)) ** 2) / (k ? 0.004 : 0.007)) * smooth(back, back + 0.06, u) * smooth(0, 0.06, u) * smooth(1, 0.9, u))
          w.push(width)
        }
        out.push({ pts, w })
      }
      return out
    }

    ribbon(g, pts, w, colour, from = 0, to = pts.length - 1) {
      const up = [], down = []
      for (let i = from; i <= to; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
        const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, h = w[i] / 2
        up.push([pts[i][0] - (dy / d) * h, pts[i][1] + (dx / d) * h])
        down.push([pts[i][0] + (dy / d) * h, pts[i][1] - (dx / d) * h])
      }
      g.beginPath()
      up.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      for (let i = down.length - 1; i >= 0; i--) g.lineTo(down[i][0], down[i][1])
      g.closePath()
      g.fillStyle = colour
      g.fill()
    }

    noteX(at) { return at.align === "right" ? at.x - this.noteW.x : at.align === "left" ? at.x : at.x - this.noteW.x / 2 }

    /** the dark ground under the water, as on the website: it hugs what is there and ends in points */
    bank(courses, x0, cy, at) {
      const M = 64, head = this.head.x, tail = this.tail.x, shift = this.shift.x
      const pool = clamp(this.pool.x), thick = clamp(this.thick.x)
      const last = this.out === "done" && !R.calm ? this.pourAt(1) : tail
      const a = x0 + Math.min(last, head) * this.len - 6, b = Math.max(a + 12, x0 + head * this.len + 6)
      const top = [], bot = []
      for (let j = 0; j < M; j++) {
        const x = lerp(a, b, j / (M - 1)), f = clamp((x - x0) / this.len) * (N - 1), i = Math.min(N - 2, Math.floor(f)), t = f - i
        let lo = 1e9, hi = -1e9
        courses.forEach((c, k) => {
          const y = lerp(c.pts[i][1], c.pts[i + 1][1], t), h = lerp(c.w[i], c.w[i + 1], t) / 2
          const pad = k ? 4.6 * Math.min(1, h) : 5.6 * (0.4 + 0.6 * thick)
          if (k && h < 0.2) return
          lo = Math.min(lo, y - h - pad); hi = Math.max(hi, y + h + pad)
        })
        // it rises over the letters that ride on it
        const y = lerp(courses[0].pts[i][1], courses[0].pts[i + 1][1], t)
        top.push(lerp(lo, Math.min(lo, y - 20), this.carries(clamp(x - x0, 0, this.len)))); bot.push(hi)
      }
      for (let pass = 0; pass < 3; pass++)
        for (const arr of [top, bot]) {
          const was = arr.slice()
          for (let j = 0; j < M; j++) arr[j] = (was[Math.max(0, j - 2)] + was[Math.max(0, j - 1)] + was[j] + was[Math.min(M - 1, j + 1)] + was[Math.min(M - 1, j + 2)]) / 5
        }
      // a note: the water spreads into a still pool that fits the words, its banks not quite straight
      const nw = this.noteW.x, na = this.noteX(at) - shift, nb = na + nw
      const x1 = lerp(a, na, pool), x2 = lerp(b, nb, pool), up = [], down = []
      for (let j = 0; j < M; j++) {
        const q = j / (M - 1)
        // more points where the ends curve
        const x = lerp(x1, x2, q < 0.2 ? q * q * 2.5 : q > 0.8 ? 1 - (1 - q) * (1 - q) * 2.5 : 0.1 + ((q - 0.2) / 0.6) * 0.8)
        const s = clamp((x - x1) / Math.max(1, x2 - x1)) * (M - 1), i = Math.min(M - 2, Math.floor(s)), t = s - i
        const lo = lerp(lerp(top[i], top[i + 1], t), cy - 19 + 1.5 * Math.sin(q * 8.2 + 0.6), pool)
        const hi = lerp(lerp(bot[i], bot[i + 1], t), cy + 17 + 1.5 * Math.sin(q * 7.1 + 3.4), pool)
        const mid = (lo + hi) / 2, half = (hi - lo) / 2
        // a point at each end of the river; round where the words are
        const tip = 0.12 + 0.88 * Math.sin(1.5708 * clamp((x - x1) / 24)) ** 0.85
        const tip2 = 0.12 + 0.88 * Math.sin(1.5708 * clamp((x2 - x) / 24)) ** 0.85
        const round = (d, r) => 1 - (r / Math.max(1, half)) * (1 - Math.sqrt(1 - (1 - clamp(d / r)) ** 2))
        const left = lerp(tip, round(x - x1, 16), pool)
        const right = lerp(tip2, round(x2 - x, 16), pool)
        const k = half * Math.max(0, Math.min(left, right))
        up.push([x + shift, mid - k]); down.push([x + shift, mid + k])
      }
      return { d: outline(up.concat(down.reverse())), x1: x1 + shift, x2: x2 + shift }
    }

    /** a word on the water: every letter floats at its own height and leans with the surface under it */
    ride(g, o, x0, stem, alpha, rust) {
      const calm = R.calm, on = clamp(o.on.x), coming = o.on.t > 0
      const head = this.head.x, gone = this.out === "done" && !calm ? this.pourAt(0) : this.tail.x
      const at = (d, i) => { const f = clamp(d / this.len) * (N - 1), n = Math.min(N - 2, Math.floor(f)), a = i(n); return a + (i(n + 1) - a) * (f - n) }
      const y = (d) => at(d, (n) => stem.pts[n][1])
      const colour = rust > 0.01 ? mix(o.colour, RUST, rust) : o.colour
      const start = this.len - o.off.x
      let slot = 0
      g.font = FONT; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = colour
      for (let i = 0; i < o.text.length; i++) {
        const c = o.text[i], w = o.clock ? digit(c) : width(c)
        const left = o.clock ? slot : width(o.text.slice(0, i + 1)) - w
        slot += w
        // one letter after the other surfaces a little upstream and drifts into place; going, they drift on
        const here = calm ? on : coming ? smooth(0.12 + 0.045 * i, 0.12 + 0.045 * i + 0.5, on) : on
        const d = start + left + w / 2 + (coming ? -9 : 12) * (1 - here), u = d / this.len
        // the water takes them along when it pours out or is pulled back
        const wet = smooth(gone - 0.02, gone + 0.05, u) * smooth(head * 1.15 + 0.02, head * 1.15 - 0.08, u)
        const a = alpha * here * wet
        if (a < 0.01) continue
        const lift = calm ? 1.6 : at(d, (n) => stem.w[n]) / 2
        g.save()
        g.globalAlpha = a
        g.translate(x0 + d, y(d) - lift - 7.8 + 5 * (1 - here))
        g.rotate(Math.atan((y(d + 5) - y(d - 5)) / 10) * 0.9)
        g.fillText(c, 0, 0)
        g.restore()
      }
    }

    draw(g, at) {
      const life = clamp(this.life.x)
      if (life < 0.01) return
      const ext = Math.max(0, this.ext.x), pool = clamp(this.pool.x), rust = clamp(this.rust.x), thick = clamp(this.thick.x)
      // with words on it there is less open water, so the whole stays small
      this.len = LEN - Math.min(56, ext * 0.45) + ext
      const x0 = at.align === "right" ? at.x - this.len - 10 : at.align === "left" ? at.x + 10 : at.x - this.len / 2
      const cy = at.y - 22 + this.sink.x, shift = this.shift.x
      const courses = this.courses(x0 + shift, cy)
      const bank = this.bank(courses, x0, cy, at)

      g.save()
      g.globalAlpha = life
      const path = new Path2D(bank.d)
      g.fillStyle = "rgba(16,33,31,.9)"; g.fill(path)
      g.lineWidth = 1; g.strokeStyle = "rgba(243,241,232,.15)"; g.stroke(path)

      // ---- the water ----
      const water = 1 - smooth(0, 0.55, pool)
      if (water > 0.01) {
        g.globalAlpha = life * water
        for (let k = 5; k >= 1; k--) this.ribbon(g, courses[k].pts, courses[k].w, mix(OLD[k - 1], "#5a3a32", rust))
      }

      // the live course; in a note it straightens into the line under the words
      g.globalAlpha = life
      const stem = courses[0], alert = this.note?.alert
      const nw = this.noteW.x, na = this.noteX(at) + 15, nb = this.noteX(at) + nw - 15
      const pts = stem.pts.map(([x, y], j) => [lerp(x, lerp(na, nb, j / (N - 1)), pool), lerp(y, cy + 9.5, pool)])
      const w = stem.w.map((v, j) => lerp(v, 1.8 * smooth(0, 0.08, j / (N - 1)) * smooth(1, 0.92, j / (N - 1)), pool))
      let ink = mix(WHITE, alert && pool > 0 ? RUST : WHITE, pool)
      if (rust > 0.01) ink = mix(WHITE, RUST, rust)
      // Deepgram: the water changes colour from upstream down
      const b = clamp(this.backup.x)
      if (b > 0.01 && pool < 0.5) {
        const grad = g.createLinearGradient(x0, 0, x0 + this.len, 0), edge = b * 1.25
        grad.addColorStop(0, mix(OCHRE, RUST, rust))
        grad.addColorStop(clamp(edge - 0.2), mix(OCHRE, RUST, rust))
        grad.addColorStop(clamp(edge), edge >= 1.2 ? mix(OCHRE, RUST, rust) : mix(WHITE, RUST, rust))
        ink = grad
      }
      if (alert && pool > 0.5) {
        // words were lost: the line is broken
        const gap = 9 * smooth(0.5, 1, pool), mid = N / 2
        const cut = Math.round(gap / ((nb - na) / N))
        this.ribbon(g, pts, w, ink, 0, Math.floor(mid - cut))
        this.ribbon(g, pts, w, ink, Math.ceil(mid + cut), N - 1)
        g.fillStyle = RUST
        g.beginPath(); g.roundRect((na + nb) / 2 - 1.5, cy + 6, 3, 7, 1.5); g.fill()
      } else this.ribbon(g, pts, w, ink)

      // the drop that leads the water in
      const head = this.head.x
      if (!this.out && head < 0.93 && pool < 0.1) {
        const f = clamp(head - 0.07) * (N - 1), i = Math.min(N - 2, Math.floor(f))
        const x = lerp(stem.pts[i][0], stem.pts[i + 1][0], f - i), y = lerp(stem.pts[i][1], stem.pts[i + 1][1], f - i)
        g.fillStyle = WHITE
        g.beginPath(); g.arc(x, y, 2.8 * (1 - smooth(0.55, 0.93, head)) + 0.5, 0, 6.284); g.fill()
      }
      // sent: a last drop flies on from the mouth
      if (this.out === "done" && !R.calm) {
        const q = clamp((this.exit - 0.09) / 0.2)
        if (q > 0 && q < 1) {
          g.fillStyle = WHITE
          g.beginPath(); g.ellipse(x0 + this.len - 8 + 46 * (1 - (1 - q) ** 2), stem.pts[N - 1][1], 5.5 * (1 - q) + 0.5, 2.6 * (1 - q) + 0.3, 0, 0, 6.284); g.fill()
        }
      }

      // hands-free: a station ring on the river, the key held for you
      const hands = this.hands.x
      if (hands > 0.02 && pool < 0.5) {
        const j = Math.round(0.1 * (N - 1)), [x, y] = stem.pts[j]
        g.globalAlpha = life * clamp(hands) * clamp(thick) * (1 - smooth(0, 0.12, this.tail.x))
        g.beginPath(); g.arc(x, y, 4.6 * hands, 0, 6.284)
        g.fillStyle = GROUND; g.fill()
        g.lineWidth = 2; g.strokeStyle = WHITE; g.stroke()
      }

      // ---- words ----
      g.save()
      g.beginPath(); g.rect(bank.x1, cy - 22, Math.max(0, bank.x2 - bank.x1 - 3), 44); g.clip()
      if (pool < 0.5) for (const o of this.words.values()) this.ride(g, o, x0 + shift, stem, life * (1 - pool * 2) * clamp(thick), rust)
      if (pool > 0.3 && this.note) {
        g.globalAlpha = life * smooth(0.4, 0.95, pool)
        const x = this.noteX(at) + 16
        icon(g, this.note.icon, x + 7, cy - 5, 15, this.note.alert ? RUST : "#fff")
        g.font = FONT; g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(this.note.text, x + 24, cy - 4.5)
      }
      g.restore()
      g.restore()
    }
  }

  /* ---- on the page ---- */
  const PIECE = 20 // ms of voice per level
  const all = []

  R.Pill = class {
    constructor(el) {
      this.el = el
      this.canvas = document.createElement("canvas")
      this.canvas.setAttribute("aria-hidden", "true")
      el.append(this.canvas)
      this.m = new Meander()
      this.v = null
      this.last = this.heard = this.changed = this.piece = 0
      this.lvl = 0
      this.fit({ kind: "listen" })
      this.loop = R.loop(el, (now) => this.frame(now))
      all.push(this)
    }

    /** the key goes down: it flicks the water */
    press() { this.v = null; this.m.press(); this.wake() }
    listen({ hands = false, seconds = 0, backup = false } = {}) { this.show({ kind: "listen", hands, seconds, backup }) }
    seconds(s) { if (this.v?.kind === "listen") this.show({ ...this.v, seconds: s }) }
    /** the key is up and the text is on its way */
    wait({ backup = false, late = false } = {}) { this.show({ kind: "wait", backup, late }) }
    /** `alert`: words may have been lost, or something needs you */
    note(text, icon, alert = false) { this.show({ kind: "note", text, icon, alert }) }
    /** why it goes: "done", "cancel" (Esc), "empty" (nobody spoke) or "note" (it has been read) */
    leave(why = "done") { if (!this.v) return; this.v = null; this.m.leave(why); this.wake() }
    /** how loud the voice is now, 0..1 */
    level(l) { this.lvl = l; this.heard = performance.now(); this.loop.start() }

    show(v) {
      const moved = v.kind !== this.v?.kind || v.hands !== this.v.hands || v.backup !== this.v.backup || v.text !== this.v.text || v.late !== this.v.late
      this.v = v
      this.m.view(v)
      if (moved) { this.fit(v); this.wake() }
    }
    wake() { this.changed = performance.now(); this.loop.start() }

    /** the box it takes on the page; a pill that is wider than its place is drawn smaller */
    fit(v) {
      let w = 0
      if (v.kind === "note") w = width(v.text) + 56
      else {
        const words = [v.kind === "wait" && v.late ? width("Finishing") : v.backup ? width("Deepgram") : 0, v.hands ? clockWidth(clock(v.seconds)) : 0].filter(Boolean)
        const ext = words.length ? words.reduce((a, b) => a + b + 10, MOUTH - 10) : 0
        w = LEN - Math.min(56, ext * 0.45) + ext + 20
      }
      const at = this.el.parentElement, free = (at.matches("li") ? at.parentElement : at).clientWidth || w // a list item is as wide as its pill
      this.scale = Math.min(1, free / w)
      this.el.style.width = `${Math.ceil(w * this.scale)}px`
    }

    frame(now) {
      const ms = this.last ? Math.min(50, now - this.last) : 1000 / 60
      this.last = now
      if (this.v?.kind === "listen") {
        this.piece += ms
        // no one feeds it any more: silence
        const l = now - this.heard < 250 ? this.lvl : 0
        while (this.piece >= PIECE) { this.piece -= PIECE; this.m.level(l) }
      }
      this.m.step(ms)
      this.draw()
      // a note lies still once it is there, and with reduced motion everything does
      const rest = this.v ? (this.v.kind === "note" || R.calm) && now - this.changed > 1600 && now - this.heard > 250 : !this.m.visible
      if (rest) { this.last = 0; return false }
    }

    draw() {
      const { g, w, h } = R.paint(this.canvas)
      if (!w) return
      g.translate(w / 2, h / 2 + 22 * this.scale)
      g.scale(this.scale, this.scale)
      this.m.draw(g, { x: 0, y: 0, align: "center" })
    }

    /** as it looks after it has listened for a while, without playing it: `level(ms)` is the voice */
    settle(level = () => 0) {
      for (let t = 0; t < 2600; t += PIECE) { if (this.v?.kind === "listen") this.m.level(level(t)); this.m.step(PIECE) }
      this.draw()
    }
  }

  // widths measured before the fonts are in are wrong
  Promise.all([document.fonts.load(FONT, "0:12"), document.fonts.load(FONT, "Deepgram")]).then(() => {
    widths.clear()
    all.forEach((p) => { if (p.v) { p.fit(p.v); p.m.view(p.v); p.wake() } })
  }, () => {})
  addEventListener("resize", () => all.forEach((p) => { if (p.v) { p.fit(p.v); p.draw() } }))
})()
