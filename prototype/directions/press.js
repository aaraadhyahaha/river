// Press: the twin of Right Alt on screen. A key that stays down while you hold it, stamping your voice onto a slip of
// paper as you say it; when you let go it pops up and the line goes into the key. Rounded boxes and one torn edge.
;(function () {
  const { clamp, lerp, smooth, Spring, mix } = L

  const PAPER = "#f3efe3", INK = "#211f26", RED = "#d4502f", OCHRE = "#9d6c06", CREAM = "#f6f2e8"
  const FACE = "#2d2c34", SIDE = "#121116"
  const KEY = 38, FACE_H = 32, DEPTH = 5, PAPER_H = 26
  const LEAST = 40, MOST = 164 // px of paper showing
  const QUIET = 0.17 // below this nothing is set
  const TEETH = [0, 2.6, 0.6, 3.2, 1.1, 2.2, 0.2, 2.9, 0]
  const FONT = () => L.font(13)

  class Press {
    constructor() {
      for (const k of ["life", "down", "len", "keyW", "eat", "fall", "strike", "set", "words", "rise", "hands", "tag", "alert", "icon"]) this[k] = new Spring(0)
      this.tiles = []; this.fed = 0; this.shown = 0; this.open = null; this.quiet = 99; this.lvl = 0; this.live = 0
      this.sent = null; this.v = null; this.note = null; this.out = null; this.t = 0; this.waited = 0; this.outAt = 0; this.backup = false; this.time = ""; this.word = ""
    }
    get visible() { return this.life.x > 0.01 || this.life.t > 0 }

    clearType() { this.tiles = []; this.fed = this.shown = 0; this.open = null; this.quiet = 99; this.space = false }

    press() {
      if (this.life.x < 0.05) {
        for (const k of ["eat", "fall", "strike", "set", "words", "hands", "tag", "alert", "icon"]) this[k].jump(0)
        this.len.jump(14); this.keyW.jump(KEY); this.rise.jump(L.reduced ? 0 : 6)
        this.clearType(); this.live = 0; this.v = null; this.sent = null
        this.down.jump(0.25) // it is seen going down, under your finger
      } else {
        // pressed again before the last line was in: it goes into the key while the next begins
        const going = !this.out || (this.out === "done" && this.eat.x < 0.9)
        if (this.tiles.length && going && !L.reduced) this.sent = { tiles: this.tiles, shown: this.shown, at: this.t, from: this.eat.x * (this.len.x + 10) }
        this.clearType()
      }
      this.revive()
      this.down.to(1, 70)
    }
    revive() {
      this.out = null
      this.life.jump(Math.max(this.life.x, 0.999)); this.life.to(1, 45)
      this.rise.to(0, 30, 0.8); this.eat.to(0, 30); this.fall.jump(0); this.strike.jump(0)
    }

    level(l) {
      this.lvl = l
      if (this.v?.kind !== "listen") return
      if (l < QUIET) {
        if (++this.quiet === 7 && this.open) { this.open = null; this.space = true }
        return
      }
      this.quiet = 0
      if (!this.open) {
        if (this.tiles.length) this.fed += this.space ? 5.5 : 1.7
        this.space = false
        this.count = (this.count || 0) + 1
        this.open = { at: this.fed, w: 2.6, peak: l, born: this.t, backup: this.backup, n: this.count }
        this.fed += 2.6
        this.tiles.push(this.open)
        if (this.tiles.length > 60) this.tiles.shift()
        return
      }
      const o = this.open
      o.w += 0.95; this.fed += 0.95
      // a dip in the voice ends a letter
      if ((l < o.peak * 0.66 && o.w > 4) || o.w >= [8.5, 6.5, 7.5, 5.5][o.n % 4]) this.open = null
      o.peak = Math.max(o.peak, l)
    }

    view(v) {
      if (!v) return
      if (this.life.x < 0.05) this.press()
      if (this.out) this.revive()
      if (v.kind === "wait" && this.v?.kind !== "wait") { this.waited = 0; this.open = null }
      if (v.kind === "note") { this.note = v; this.open = null }
      this.v = v
    }

    leave(reason) {
      if (!this.v) return
      this.out = reason; this.outAt = this.t
      this.v = null; this.open = null; this.sent = null
      this.down.to(0, 40, 0.6)
      if (L.reduced) {
        if (reason === "cancel") this.strike.jump(1)
        return void this.life.to(0, reason === "cancel" ? 14 : 30)
      }
      if (reason === "done") {
        this.eat.to(1, 20); this.hands.to(0, 30) // the line is drawn into the key
      } else if (reason === "cancel") {
        this.strike.to(1, 45)
      } else if (reason === "empty") {
        this.eat.to(1, 13); this.hands.to(0, 30)
      } else {
        this.rise.to(7, 18); this.life.to(0, 16)
      }
    }

    step(ms) {
      if (!this.visible) return
      const s = ms / 1000, v = this.v
      this.t += ms
      const hear = v?.kind === "listen" ? this.lvl : 0
      this.live += (hear - this.live) * (1 - Math.exp(-s / (hear > this.live ? 0.028 : 0.12)))
      this.shown += (this.fed - this.shown) * (1 - Math.exp(-s / 0.035))

      if (v) {
        const listen = v.kind === "listen", note = v.kind === "note", wait = v.kind === "wait"
        if (wait) this.waited += ms
        const held = (listen && !v.hands) || (listen && v.hands) // latched when hands-free
        this.down.to(held || (note && v.holding) ? (listen && v.hands ? 0.65 : 1) : 0, held ? 60 : 30, held ? 1 : 0.55)
        this.hands.to(listen && v.hands ? 1 : 0, 24, 0.75)
        if (listen) { this.backup = v.backup; this.time = v.hands ? L.time(v.seconds) : "" }
        this.backup = v.backup ?? this.backup
        this.tag.to(!note && v.backup ? 1 : 0, 20)
        this.set.to(wait ? 1 : 0, 26)
        this.word = note ? v.text : wait && v.late ? "Finishing" : ""
        this.words.to(this.word ? 1 : 0, 26)
        this.alert.to(note && v.alert ? 1 : 0, 26)
        this.icon.to(note ? 1 : 0, 30)
        const keyW = listen && v.hands ? Math.max(KEY, L.clockWidth(this.time, FONT()) + 16) : KEY
        this.keyW.to(keyW, 24)
        let len = 0
        if (this.word) len = L.width(this.word, FONT()) + 30
        else {
          const ink = this.tiles.length ? this.fed - this.tiles[0].at : 0
          len = L.reduced ? MOST : clamp(ink + 26 + (v.backup ? 66 : 0), LEAST + (v.backup ? 66 : 0), MOST)
        }
        this.len.to(len, 24)
      }
      // cancelled: the line is struck out first, then it drops
      if (this.out === "cancel" && !L.reduced && this.t - this.outAt > 110) { this.fall.to(1, 14); this.life.to(0, 10) }
      if ((this.out === "done" || this.out === "empty") && this.eat.x > (this.out === "done" ? 0.82 : 0.7)) this.life.to(0, this.out === "done" ? 24 : 15)
      for (const k of ["life", "down", "len", "keyW", "eat", "fall", "strike", "set", "words", "rise", "hands", "tag", "alert", "icon"]) this[k].step(s)
      if (L.reduced) for (const k of ["down", "len", "keyW", "eat", "fall", "set", "words", "rise", "hands", "tag", "alert", "icon"]) this[k].jump(this[k].t)
    }

    draw(g, at) {
      const life = clamp(this.life.x)
      if (life < 0.01) return
      const down = clamp(this.down.x, -0.3, 1), keyW = this.keyW.x, eat = clamp(this.eat.x), fall = clamp(this.fall.x)
      const len = Math.max(0, this.len.x)
      // the key holds still; the paper grows away from it
      const kx = at.align === "right" ? at.x - keyW : at.align === "left" ? at.x + Math.max(MOST, this.len.x) - 6 : at.x + (Math.max(MOST, this.len.x) + KEY) / 2 - KEY
      const base = at.y - 2 + this.rise.x
      const py = base - PAPER_H - 6, mouth = kx + 6
      const shown = len * (1 - eat)

      g.save()
      g.globalAlpha = life

      // ---- the slip ----
      if (shown > 2) {
        g.save()
        g.beginPath(); g.rect(kx - 520, py - 30, 528, 90); g.clip() // what is past the key is inside it
        if (fall > 0) {
          // torn off and dropped
          g.translate(mouth, py + PAPER_H / 2); g.rotate(-0.1 * fall); g.translate(-mouth - 12 * fall, -(py + PAPER_H / 2) + 11 * fall)
          g.globalAlpha = life * (1 - smooth(0.45, 1, fall))
        }
        const left = mouth - 6 - shown
        const slip = new Path2D()
        const teeth = (dx, dy) => TEETH.forEach((t, i) => slip[i ? "lineTo" : "moveTo"](left + t + dx, py + (PAPER_H * i) / (TEETH.length - 1) + dy))
        teeth(0, 0)
        slip.lineTo(mouth, py + PAPER_H); slip.lineTo(mouth, py); slip.closePath()
        g.save(); g.translate(0, 2); g.fillStyle = "rgba(0,0,0,.09)"; g.fill(slip); g.restore()
        g.fillStyle = PAPER; g.fill(slip)
        g.lineWidth = 1; g.strokeStyle = "rgba(20,18,24,.34)"; g.stroke(slip)
        g.clip(slip)
        this.type(g, kx, py, left, eat)
        g.restore()
      }

      // ---- the key ----
      const gone = this.out && !L.reduced ? smooth(1, 0.25, life) : 0
      g.save()
      g.globalAlpha = smooth(0, 0.7, life)
      g.translate(kx + keyW / 2, base - FACE_H / 2); g.scale(1 - 0.25 * gone, 1 - 0.25 * gone); g.translate(-(kx + keyW / 2), -(base - FACE_H / 2))
      const top = base - FACE_H - DEPTH + 4 * down
      const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill() }
      box(kx - 1, base - FACE_H + 1, keyW + 2, FACE_H + 1, 10, "rgba(0,0,0,.09)")
      box(kx, top, keyW, base - top, 9, SIDE)
      const alert = clamp(this.alert.x)
      box(kx, top, keyW, FACE_H, 9, mix(FACE, RED, alert))
      g.beginPath(); g.roundRect(kx + 0.5, top + 0.5, keyW - 1, base - top - 1, 8.5)
      g.lineWidth = 1; g.strokeStyle = "rgba(255,255,255,.26)"; g.stroke()

      const cx = kx + keyW / 2, cy = top + FACE_H / 2, icon = clamp(this.icon.x), hands = clamp(this.hands.x)
      const full = g.globalAlpha
      if (icon < 0.99 && hands < 0.99) {
        // the voice, on the key itself
        g.globalAlpha = full * (1 - icon) * (1 - hands)
        const quiet = this.live < 0.08, breathe = quiet && !L.reduced && this.v?.kind === "listen" ? 0.45 * Math.sin(this.t / 260) : 0
        const waiting = this.v?.kind === "wait" || !!this.out
        const r = waiting ? 2.6 : 3.2 + 6.2 * this.live + breathe
        if (!waiting && this.live > 0.05) {
          g.beginPath(); g.arc(cx, cy, r + 3.4 * this.live + 1.5, 0, 6.284); g.strokeStyle = mix(RED, RED, 0, 0.45 * smooth(0.05, 0.4, this.live)); g.lineWidth = 1.2; g.stroke()
        }
        g.beginPath(); g.arc(cx, cy, r, 0, 6.284); g.fillStyle = mix(CREAM, RED, smooth(0.04, 0.22, this.live)); g.fill()
      }
      if (hands > 0.01 && icon < 0.99) {
        g.globalAlpha = full * hands * (1 - icon)
        const w = L.clockWidth(this.time, FONT())
        L.clock(g, this.time, cx - w / 2, cy + 2.5, FONT(), "#fff")
        // latched: a lamp on the key, as wide as the voice is loud
        const lw = 8 + (keyW - 22) * this.live
        box(cx - lw / 2, top + 4, lw, 3, 1.5, RED)
      }
      if (icon > 0.01 && this.note) { g.globalAlpha = full * icon; L.icon(g, this.note.icon, cx, cy, 17, "#fff") }
      g.restore()
      g.restore()
    }

    /** one mark: a block with an ascender or a tail now and then, so a run of them has the shape of words (not letters:
     *  River doesn't know the words yet, and must not look as if it does) */
    sort(g, t, x, w, base, loud, stamp, colour) {
      // stamped: it comes down bigger than it stays
      const h = (4.6 + 4.6 * loud) * (1 + 0.6 * stamp)
      g.fillStyle = colour
      g.beginPath(); g.roundRect(x - stamp, base - h, w + 2 * stamp, h, Math.min(1.8, w / 2)); g.fill()
      if (loud > 0.55 && t.n % 3 === 1) { g.beginPath(); g.roundRect(x, base - h - 4.2, 2.1, 6, 1); g.fill() } // b, d, l
      if (t.n % 7 === 3) { g.beginPath(); g.roundRect(x + w - 2.1, base - 2, 2.1, 5.5, 1); g.fill() } // p, y
    }

    type(g, kx, py, left, eat) {
      const base = py + PAPER_H - 8, caret = kx - 7, words = clamp(this.words.x), set = clamp(this.set.x)
      const slide = eat * (this.len.x + 10) // going into the key
      // reduced motion: nothing scrolls. Marks are set from the left like a typed line, and a full line clears
      const start = this.tiles[0]?.at ?? 0, room = MOST - 36 - (this.backup ? 66 : 0)
      const page = start + Math.floor(Math.max(0, this.fed - start) / room) * room
      const origin = left + 14 + (this.backup ? 66 : 0)
      const alpha = g.globalAlpha
      // the line the type stands on
      g.fillStyle = "rgba(33,31,38,.16)"
      g.fillRect(left, base + 1.5, caret - left, 1)

      if (words < 0.4) {
        g.globalAlpha = alpha * (1 - smooth(0, 0.4, words))
        const squeeze = 1 - 0.14 * set, right = caret - 4
        const sweep = this.v?.kind === "wait" && !L.reduced ? ((this.waited % 620) / 620) * 1.5 - 0.1 : -1
        let first = right
        for (let i = this.tiles.length - 1; i >= 0; i--) {
          const t = this.tiles[i]
          const x = L.reduced ? origin + t.at - page : right - (this.shown - t.at) * squeeze + slide, w = Math.max(2.5, t.w * squeeze - 0.4)
          if (x + w < left || (L.reduced && t.at < page)) break
          first = x
          const open = t === this.open
          const age = L.reduced ? 1 : clamp((this.t - t.born) / 120)
          let colour = t.backup ? OCHRE : INK
          if (open) colour = t.backup ? OCHRE : RED
          else if (this.t - t.born < 340) colour = mix(t.backup ? OCHRE : INK, RED, smooth(340, 100, this.t - t.born))
          if (sweep > -1) {
            const p = (x - left) / Math.max(1, caret - left)
            colour = mix(t.backup ? OCHRE : INK, RED, Math.max(0, 1 - Math.abs(p - sweep) / 0.16))
          }
          this.sort(g, t, x, w, base, open ? Math.max(this.live, t.peak * 0.55) : t.peak, (1 - age) ** 2, colour)
        }
        // the line that was still being set when you pressed again
        if (this.sent) {
          const q = clamp((this.t - this.sent.at) / 150)
          if (q >= 1) this.sent = null
          else for (const t of this.sent.tiles) {
            const x = right - (this.sent.shown - t.at) * squeeze + this.sent.from + q * q * (this.len.x + 10 - this.sent.from)
            g.globalAlpha = alpha * (1 - smooth(0, 0.4, words)) * (1 - q)
            this.sort(g, t, x, Math.max(2.5, t.w - 0.4), base, t.peak, 0, INK)
          }
          g.globalAlpha = alpha * (1 - smooth(0, 0.4, words))
        }
        // struck out
        const strike = clamp(this.strike.x)
        if (strike > 0.01) {
          g.fillStyle = RED
          g.beginPath(); g.roundRect(first - 4, base - 8, (caret - first + 2) * strike, 3, 1.5); g.fill()
        }
        // the caret waits where the next mark will go
        if (this.v?.kind === "listen") {
          const blink = this.live > 0.1 || L.reduced ? 1 : smooth(-0.35, 0.35, Math.cos(this.t / 170))
          g.globalAlpha = alpha * (1 - smooth(0, 0.4, words)) * blink * (this.sent ? smooth(60, 150, this.t - this.sent.at) : 1)
          g.fillStyle = RED
          const at = L.reduced ? origin + this.fed - page + 2.5 : caret
          g.beginPath(); g.roundRect(at - 1, base - 14, 2.4, 16, 1.2); g.fill()
        }
      }

      // a label on the slip: this part came from the backup
      const tag = clamp(this.tag.x) * (1 - words)
      if (tag > 0.02) {
        const f = L.font(11, 600), w = L.width("Deepgram", f)
        g.globalAlpha = alpha
        g.fillStyle = PAPER; g.fillRect(left, py + 2, (w + 14) * smooth(0, 0.5, tag), PAPER_H - 4)
        g.globalAlpha = alpha * smooth(0.5, 1, tag)
        L.text(g, "Deepgram", left + 9, py + PAPER_H / 2 + 0.5, f, OCHRE)
      }
      if (words > 0.01 && this.word) {
        g.globalAlpha = alpha * smooth(0.45, 1, words)
        const w = L.width(this.word, FONT())
        const red = this.v?.kind === "note" ? this.v.alert : this.note?.alert && !this.v
        const x = left + Math.max(12, (kx - left - w) / 2 + 2) + slide
        L.text(g, this.word, x, py + PAPER_H / 2 - 0.5, FONT(), red ? "#a8321a" : INK)
        // still working: a stroke goes over the rule under the word
        if (this.v?.kind === "wait" && !L.reduced) {
          const q = (this.waited % 900) / 900
          g.fillStyle = RED
          g.beginPath(); g.roundRect(x - 2 + (w - 14) * smooth(0, 1, q < 0.5 ? q * 2 : 2 - q * 2), py + PAPER_H - 5.5, 18, 2, 1); g.fill()
        }
      }
      g.globalAlpha = alpha
    }
  }
  Press.title = "Press"
  Press.idea = "Right Alt's twin on screen: a key that stays down while you hold it, stamping your voice onto a slip of paper. Let go and the line goes into the key."
  window.Press = Press
})()
