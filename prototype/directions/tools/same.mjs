// the port against the prototype: the same events, the same clock, every drawn point compared
import { readFileSync } from "node:fs"
import vm from "node:vm"
import { Meander as Port } from "/home/aaraadhya/Projects/config-meander/ags/widget/river/meanderModel.ts"
const D = "/home/aaraadhya/Projects/river/prototype/directions/"
const wOf = (t) => [...t].reduce((n, c) => n + 4 + (c.charCodeAt(0) % 7) * 0.93, 0)
class P2 { constructor(d) { this.pts = d ? [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]) : [] } }
const measure = { measureText: (t) => ({ width: wOf(t) }) }
globalThis.window = globalThis
Object.assign(globalThis, { Path2D: P2, document: { createElement: () => ({ getContext: () => measure }), fonts: { ready: Promise.resolve() } } })
for (const f of ["../voices.js", "../model.js", "lib.js", "meander.js", "engine.js"]) vm.runInThisContext(readFileSync(D + f, "utf8"))
const toRgb = (s) => (s[0] === "#" ? (s.length === 4 ? [...s.slice(1)].map((c) => c + c) : [1, 3, 5].map((i) => s.slice(i, i + 2))).map((h) => parseInt(h, 16)) : s.match(/[\d.]+/g).slice(0, 3).map(Number))
function recorder() {
  const ops = []; let st = { a: 1 }, stack = [], path = []
  const g = { ops, save() { stack.push({ ...st }) }, restore() { st = stack.pop() }, beginPath() { path = [] }, moveTo(x, y) { path.push([x, y]) }, lineTo(x, y) { path.push([x, y]) }, closePath() {}, clip() { ops.push({ k: "clip", r: st.rect }) },
    rect(...r) { st.rect = r }, roundRect(...r) { path = [r] }, arc(x, y, r) { path = { x, y, rx: r, ry: r } }, ellipse(x, y, rx, ry) { path = { x, y, rx, ry } },
    translate(x, y) { st.t = [x, y] }, rotate(a) { st.r = a }, scale() {}, stroke() {},
    fill(p) { ops.push({ k: "fill", p: p ? p.pts : path, c: st.fill, a: st.a }) },
    fillText(c, x, y) { ops.push({ k: "text", c, x: (st.t?.[0] ?? 0) + x, y: (st.t?.[1] ?? 0) + y, r: st.r, a: st.a, col: st.fill }) },
    createLinearGradient: (x, _y, x2) => ({ x, x2, s: [], addColorStop(o, c) { this.s.push([o, c]) } }) }
  for (const [k, to] of [["fillStyle", "fill"], ["globalAlpha", "a"]]) Object.defineProperty(g, k, { set(v) { st[to] = v }, get: () => st[to] })
  return g
}
let worst = 0, frames = 0, letters = 0
const near = (a, b, what, tol = 0.002) => { const d = Math.abs(a - b); if (what !== "bank") worst = Math.max(worst, d); if (!(d <= tol)) throw new Error(`${what}: prototype ${a}, port ${b}`) }
const pts = (a, b, what, tol) => { near(a.length, b.length, what + " count"); a.forEach((p, i) => { near(p[0], b[i][0], what, tol); near(p[1], b[i][1], what, tol) }) }
const col = (a, b, what) => toRgb(a).forEach((v, i) => near(v, b[i], what + " colour", 0.01))
const screen = { target: () => scr, speak() {}, commit() {}, clear() {}, switch() { scr = "other" }, reset() { scr = "w" } }; let scr = "w"
for (const reduced of [false, true]) for (const align of ["center", "left", "right"]) for (const [name, T] of Object.entries({ speak: 6500, pause: 8000, hands: 9500, backup: 7500, slow: 9000, cancel: 4000, nowords: 4000, again: 6500, switch: 9000, password: 5500, muted: 7500, offline: 7000 })) {
  L.reduced = reduced
  const A = new Meander(), B = new Port(wOf, () => reduced)
  const both = { press() { A.press(); B.press() }, level(l) { A.level(l); B.level(l) }, step(ms) { A.step(ms); B.step(ms) }, leave(r) { A.leave(r); B.leave(r) },
    view(v) { A.view(v); if (v) B.show(v.kind === "listen" ? { kind: "listen", time: v.hands ? L.time(v.seconds) : "", backup: v.backup } : v.kind === "wait" ? { kind: "wait", text: v.late ? "Finishing" : "", backup: v.backup } : v) } }
  const E = new Engine([both], screen); E.play(name)
  const at = { x: 300, y: 90, align }
  try { for (let t = 0; t < T; t += 1000 / 60) {
    E.advance(1000 / 60)
    const g = recorder(); A.draw(g, at); const s = B.scene(at)
    if (!s) { near(g.ops.length, 0, "nothing"); continue }
    frames++
    const fills = g.ops.filter((o) => o.k === "fill"), next = (w) => { const o = fills.shift(); if (!o) throw new Error("missing " + w); return o }
    let o = next("bank"); near(o.a, s.alpha, "life"); pts(o.p, s.bank, "bank", 0.051)
    for (const f of s.water) { o = next("water"); pts(o.p, f.points, "water"); col(o.c, f.colour, "water"); near(o.a, f.alpha, "water alpha") }
    for (const p of s.stem.parts) { o = next("stem"); pts(o.p, p, "stem"); if (typeof o.c === "string") { if (s.stem.turn) throw new Error("turn"); col(o.c, s.stem.colour, "stem") } else { near(o.c.x, s.stem.turn.from, "turn"); near(o.c.x2, s.stem.turn.to, "turn"); col(o.c.s[0][1], s.stem.turn.colour, "turn"); near(o.c.s[2][0], Math.min(1, s.stem.turn.edge), "edge") } }
    if (s.cut) { o = next("cut"); near(o.p[0][0] + 1.5, s.cut.x, "cut"); near(o.p[0][1] + 3.5, s.cut.y, "cut") }
    for (const d of s.drops) { o = next("drop"); for (const k in d) near(o.p[k], d[k], "drop " + k) }
    if (s.ring) { o = next("ring"); near(o.p.x, s.ring.x, "ring"); near(o.p.y, s.ring.y, "ring"); near(o.p.rx, s.ring.r, "ring"); near(o.a, s.ring.alpha, "ring") }
    near(fills.length, 0, "left over")
    const text = g.ops.filter((o) => o.k === "text"), words = text.filter((o) => o.r !== undefined), rest = text.filter((o) => o.r === undefined)
    near(words.length, s.letters.length, "letters"); letters += words.length
    words.forEach((o, i) => { const l = s.letters[i]; if (l.c !== o.c) throw new Error("letter"); near(o.x, l.x, "letter x"); near(o.y, l.y, "letter y"); near(o.r, l.angle, "lean"); near(o.a, l.alpha, "letter alpha"); col(o.col, l.colour, "letter") })
    near(rest.length, s.note ? 1 : 0, "note"); if (s.note) { near(rest[0].x, s.note.x + 24, "note x"); near(rest[0].y, s.note.y - 4.5, "note y"); near(rest[0].a, s.note.alpha, "note alpha") }
  } } catch (e) { console.log("FAIL", name, align, reduced ? "reduced" : "", e.message); process.exitCode = 1 }
}
console.log(`${frames} frames, ${letters} letters, largest difference ${worst.toExponential(1)} (the bank is rounded to 0.1 px in the prototype)`)
