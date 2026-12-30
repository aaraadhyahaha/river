// The pill itself: three looks for the level, and notes. Sizes are logical px, as in the shell.
;(function () {
  const SPEED = 80 // px a second the river runs: the pill shows the last second and a half
  const PIECE = 20 // ms of audio per level
  const HALF = 11 // px, half the river at full voice
  const THREAD = 1 // px, half of it in silence

  const make = (tag, cls, text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text })
  const MARK = `<svg viewBox="0 0 100 100" width="24" height="24" aria-hidden="true"><path d="M6.25 18.75h87.5v12.5H6.25zM6.25 68.75h87.5v12.5H6.25z"/><rect class="rest"/></svg>`

  // syllables flow into each other instead of making beads
  const KERNEL = [1, 3, 5, 6, 5, 3, 1]
  const soft = (l, i) => KERNEL.reduce((n, k, j) => n + k * (l[Math.min(l.length - 1, i + j - 3)] || 0), 0) / 24

  class Pill {
    constructor(look = "river") {
      this.el = make("div", "pill")
      this.icon = make("i", "sym")
      this.canvas = make("canvas", "river")
      this.mark = make("div", "mark")
      this.mark.innerHTML = MARK
      this.track = make("div", "track")
      this.track.append(make("b", ""))
      this.text = make("span", "text")
      this.engine = make("span", "engine", "Deepgram")
      this.time = make("span", "time")
      this.el.append(this.icon, this.canvas, this.mark, this.track, this.text, this.engine, this.time)
      this.levels = [] // newest last
      this.look = look
      this.show({ kind: "listen" })
    }

    /**
     * listen: { hands, seconds, backup, waiting } · note: { icon, text, alert }
     * Every change is one step; only the words of a note fade in.
     */
    show(v) {
      const key = v.kind === "note" ? v.text : `${v.kind}${v.waiting}${v.late}`
      const listen = v.kind === "listen", bare = listen && !v.late
      this.view = v
      this.el.dataset.look = this.look
      this.el.classList.toggle("note", !listen)
      this.el.classList.toggle("alert", !!v.alert)
      this.el.classList.toggle("waiting", !!v.waiting)
      const icon = listen ? "mic" : v.icon
      if (this.icon.textContent !== icon) this.icon.textContent = icon
      this.icon.hidden = listen && !(this.look === "meter" && bare)
      this.canvas.hidden = !(bare && this.look === "river")
      this.mark.hidden = !(bare && this.look === "rest")
      this.track.hidden = !(bare && this.look === "meter")
      this.text.hidden = bare
      this.text.textContent = listen ? "Finishing" : v.text
      this.engine.hidden = !(listen && v.backup)
      this.time.hidden = !(listen && v.hands && !v.waiting)
      this.time.textContent = `${Math.floor((v.seconds || 0) / 60)}:${String(Math.floor(v.seconds || 0) % 60).padStart(2, "0")}`
      if (key !== this.key && !bare) {
        this.text.classList.remove("in")
        void this.text.offsetWidth
        this.text.classList.add("in")
      }
      this.key = key
    }

    push(level, at) {
      this.levels.push(level)
      if (this.levels.length > 200) this.levels.shift()
      this.at = at
    }

    clear() { this.levels = [] }

    /** `scale`: device pixels per logical px, the stage's zoom included */
    draw(now, scale) {
      const l = this.levels, level = l.at(-1) || 0
      if (!this.mark.hidden) {
        // the rest hangs from the upper line; the voice widens it until it fills the staff
        const w = 50 + 37.5 * level, r = this.mark.querySelector(".rest")
        r.setAttribute("x", 50 - w / 2); r.setAttribute("width", w)
        r.setAttribute("y", 31.25); r.setAttribute("height", 25 + 12.5 * level)
      }
      if (!this.track.hidden) this.track.firstChild.style.transform = `translateX(${(level - 1) * 100}%)`
      if (this.canvas.hidden) return
      const c = this.canvas, w = c.clientWidth, h = c.clientHeight, W = Math.round(w * scale), H = Math.round(h * scale)
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
      const g = c.getContext("2d"), mid = h / 2, step = (SPEED * PIECE) / 1000
      // between two pieces the river keeps running, so it doesn't step at 50 Hz
      const drift = Math.min(1, Math.max(0, (now - (this.at || now)) / PIECE)) * step
      g.setTransform(W / w, 0, 0, H / h, 0, 0)
      g.clearRect(0, 0, w, h)
      const pts = []
      for (let x = w + step; x > -step; x -= step) {
        const px = Math.min(w, x - drift), a = THREAD + (HALF - THREAD) * soft(l, l.length - 1 - pts.length)
        const cap = Math.min(1, (w - px) / a) // the running end is a half circle
        pts.push([px, a * Math.sqrt(1 - (1 - cap) ** 2)])
      }
      g.beginPath()
      pts.forEach(([x, a], i) => (i ? g.lineTo(x, mid - a) : g.moveTo(x, mid - a)))
      pts.reverse().forEach(([x, a]) => g.lineTo(x, mid + a))
      const fade = g.createLinearGradient(0, 0, w, 0)
      const ink = (a) => `rgba(255,255,255,${a})`
      fade.addColorStop(0, ink(0)); fade.addColorStop(0.4, ink(0.85)); fade.addColorStop(1, ink(1))
      g.fillStyle = fade
      g.fill()
    }
  }
  globalThis.Pill = Pill
})()
