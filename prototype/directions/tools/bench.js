// The prototype's own drawing code on real cairo (offscreen image, no window), in the shell's JS engine.
import Cairo from "cairo"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import PangoCairo from "gi://PangoCairo"
const D = "/home/aaraadhya/Projects/river/prototype/directions/"
const SCALE = 1.5, W = 640, H = 110
const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, W * SCALE, H * SCALE)

const colour = (s) => {
  if (s.startsWith("#")) { const h = s.length === 4 ? [...s.slice(1)].map((c) => c + c).join("") : s.slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).concat(1) }
  const n = s.match(/[\d.]+/g).map(Number)
  return [n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1]
}
class Path2D {
  constructor(d) {
    this.ops = []
    if (!d) return
    let x = 0, y = 0
    for (const [, c, rest] of d.matchAll(/([MLHVAZmlhvazqt])([^MLHVAZmlhvazqt]*)/g)) {
      const n = (rest.match(/-?\d*\.?\d+/g) || []).map(Number)
      if (c === "M") { [x, y] = n; this.ops.push(["moveTo", x, y]) }
      else if (c === "L") { [x, y] = n; this.ops.push(["lineTo", x, y]) }
      else if (c === "H") { x = n[0]; this.ops.push(["lineTo", x, y]) }
      else if (c === "V") { y = n[0]; this.ops.push(["lineTo", x, y]) }
      else if (c === "Z") this.ops.push(["closePath"])
      else if (c === "A") { const r = n[0], ex = n[5], ey = n[6], cx = (x + ex) / 2, cy = (y + ey) / 2, a = Math.atan2(y - cy, x - cx); this.ops.push(["arc", cx, cy, r, a, a + Math.PI]); x = ex; y = ey }
    }
  }
  moveTo(x, y) { this.ops.push(["moveTo", x, y]) }
  lineTo(x, y) { this.ops.push(["lineTo", x, y]) }
  closePath() { this.ops.push(["closePath"]) }
}
const layoutFont = (font) => { const [, weight, size] = font.match(/^(\d+) ([\d.]+)px/); const f = Pango.FontDescription.from_string("SF Pro Text"); f.set_absolute_size(size * Pango.SCALE); f.set_weight(Number(weight)); return f }

class Ctx {
  constructor(cr) { this.cr = cr; this.s = { fill: "#000", stroke: "#000", alpha: 1, width: 1, font: "500 13px x" }; this.stack = [] }
  set fillStyle(v) { this.s.fill = v } set strokeStyle(v) { this.s.stroke = v } set lineWidth(v) { this.s.width = v }
  set globalAlpha(v) { this.s.alpha = v } get globalAlpha() { return this.s.alpha }
  set font(v) { this.s.font = v } get font() { return this.s.font }
  set textAlign(v) {} set textBaseline(v) {} set lineCap(v) {} set lineJoin(v) {}
  save() { this.cr.save(); this.stack.push({ ...this.s }) } restore() { this.cr.restore(); this.s = this.stack.pop() }
  translate(x, y) { this.cr.translate(x, y) } rotate(a) { this.cr.rotate(a) } scale(x, y) { this.cr.scale(x, y) }
  beginPath() { this.cr.newPath() } moveTo(x, y) { this.cr.moveTo(x, y) } lineTo(x, y) { this.cr.lineTo(x, y) } closePath() { this.cr.closePath() }
  arc(x, y, r, a, b, ccw) { if (ccw) this.cr.arcNegative(x, y, r, a, b); else this.cr.arc(x, y, r, a, b) }
  ellipse(x, y, rx, ry, rot, a, b) { this.cr.save(); this.cr.translate(x, y); this.cr.scale(rx, ry); this.cr.arc(0, 0, 1, a, b); this.cr.restore() }
  rect(x, y, w, h) { this.cr.rectangle(x, y, w, h) }
  roundRect(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2))
    this.cr.newSubPath(); this.cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0); this.cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2)
    this.cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI); this.cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI); this.cr.closePath()
  }
  path(p) { this.cr.newPath(); for (const [op, ...a] of p.ops) if (op === "arc") this.cr.arc(...a); else this.cr[op](...a) }
  source(style) {
    if (typeof style === "string") { const [r, g, b, a] = colour(style); this.cr.setSourceRGBA(r, g, b, a * this.s.alpha) }
    else { const p = new Cairo.LinearGradient(...style.line); for (const [o, c] of style.stops) { const [r, g, b, a] = colour(c); p.addColorStopRGBA(o, r, g, b, a * this.s.alpha) } this.cr.setSource(p) }
  }
  fill(p) { if (p) this.path(p); this.source(this.s.fill); this.cr.fillPreserve() }
  stroke(p) { if (p) this.path(p); this.source(this.s.stroke); this.cr.setLineWidth(this.s.width); this.cr.strokePreserve() }
  clip(p) { if (p) this.path(p); this.cr.clip() }
  fillRect(x, y, w, h) { this.cr.newPath(); this.cr.rectangle(x, y, w, h); this.source(this.s.fill); this.cr.fill() }
  fillText(t, x, y) {
    const l = PangoCairo.create_layout(this.cr); l.set_font_description(layoutFont(this.s.font)); l.set_text(t, -1)
    this.source(this.s.fill); this.cr.moveTo(x, y - l.get_pixel_size()[1] / 2); PangoCairo.show_layout(this.cr, l); this.cr.newPath()
  }
  createLinearGradient(...line) { const stops = []; return { line, stops, addColorStop: (o, c) => stops.push([o, c]) } }
}
const measure = new Ctx(new Cairo.Context(surface))
measure.measureText = (t) => { const l = PangoCairo.create_layout(measure.cr); l.set_font_description(layoutFont(measure.s.font)); l.set_text(t, -1); return { width: l.get_pixel_size()[0] } }

if (!("window" in globalThis)) globalThis.window = globalThis
Object.assign(globalThis, { Path2D, document: { createElement: () => ({ getContext: () => measure }), fonts: { ready: Promise.resolve() } } })
const read = (f) => new TextDecoder().decode(GLib.file_get_contents(D + f)[1])
for (const f of ["../voices.js", "../model.js", "lib.js", "meander.js", "press.js", "current.js", "engine.js"]) (0, eval)(read(f))

const screen = { target: () => "w", speak() {}, commit() {}, clear() {}, switch() {}, reset() {} }
const now = () => GLib.get_monotonic_time() / 1000
const stats = (a) => { a.sort((x, y) => x - y); return `mean ${(a.reduce((x, y) => x + y) / a.length).toFixed(2)}  p95 ${a[Math.floor(a.length * 0.95)].toFixed(2)}  max ${a.at(-1).toFixed(2)}` }
for (const Kind of [Meander, Press, Current]) {
  for (const [what, hands, from, to] of [["speaking", false, 1500, 5500], ["hands-free", true, 1500, 9000]]) {
    const step = [], draw = []
    for (let run = 0; run < 3; run++) {
      const r = new Kind(), E = new Engine([r], screen)
      E.press(); if (hands) { E.advance(100); E.release() }
      for (let t = 0; t < to; t += 1000 / 60) {
        const a = now(); E.advance(1000 / 60); const b = now()
        const cr = new Cairo.Context(surface)
        cr.setOperator(Cairo.Operator.CLEAR); cr.paint(); cr.setOperator(Cairo.Operator.OVER); cr.scale(SCALE, SCALE)
        r.draw(new Ctx(cr), { x: 320, y: 86, align: "center" })
        surface.flush()
        const c = now()
        cr.$dispose()
        if (run > 0 && t > from) { step.push(b - a); draw.push(c - b) }
      }
    }
    const total = draw.map((d, i) => d + step[i])
    print(`${Kind.name.padEnd(8)} ${what.padEnd(11)} ms/frame: logic ${stats(step)} | cairo draw ${stats(draw)} | total mean ${(total.reduce((x, y) => x + y) / total.length).toFixed(2)} = ${((total.reduce((x, y) => x + y) / total.length) * 6).toFixed(1)}% of a core at 60 fps`)
  }
}
