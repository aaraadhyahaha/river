const test = require("node:test"), assert = require("node:assert")
const M = require("./model.js"), VOICES = require("./voices.js")

const screen = { w: 1536, h: 864 }, win = { x: 12, y: 40, w: 1512, h: 812 }
const at = (things, more = {}) => M.place({ places: M.spots(screen, 168), things, ...more }).spot
const last = (a) => a[a.length - 1]

test("fan noise stays flat, speech fills the pill, at either mic level", () => {
  for (const shift of [0, -20]) {
    const noise = [], speech = []
    for (const v of VOICES) {
      const m = M.meter()
      v.db.forEach((db, i) => { const l = m.push(db + shift); if (i > 15) { if (db < v.noise + 3) noise.push(l); else if (db > v.noise + 5) speech.push(l) } })
    }
    const q = (a, p) => a.sort((x, y) => x - y)[Math.floor(a.length * p)]
    assert.ok(q(noise, 0.5) < 0.05 && q(noise, 0.9) < 0.3, `noise ${q(noise, 0.5)} ${q(noise, 0.9)}`)
    assert.ok(q(speech, 0.5) > 0.3 && q(speech, 0.95) > 0.7, `speech ${q(speech, 0.5)} ${q(speech, 0.95)}`)
  }
})

test("a remembered floor that is far too low is corrected within 4 s", () => {
  const m = M.meter(-38), out = []
  for (let i = 0; i < 200; i++) out.push(m.push(-17 + (i % 3) - 1))
  assert.ok(last(out) < 0.05, String(last(out)))
})

test("digital silence is zero", () => assert.equal(M.meter(-30).push(-Infinity), 0))

test("it appears at home when nothing is in the way", () => {
  assert.equal(at([]), "bottom")
  assert.equal(at([], { home: "top" }), "top")
})

test("a prompt at the bottom of a terminal sends it to the top", () =>
  assert.equal(at(M.writing(win, { x: 60, y: 800, w: 2, h: 22 })), "top"))

test("an unknown caret counts as the bottom of the window", () => assert.equal(at(M.writing(win, null)), "top"))

test("a caret in the middle leaves it at home", () => assert.equal(at(M.writing(win, { x: 60, y: 400, w: 2, h: 22 })), "bottom"))

test("the dock lifts the bottom spots, and the volume display never meets them", () => {
  for (const inset of [0, 66]) {
    const s = M.spots(screen, 420, inset).bottom
    assert.equal(s.y + s.h + M.SIZE.edge + inset, 864)
    assert.ok(!M.hits(s, { x: 643, y: 864 - inset - 142, w: 250, h: 42 }))
  }
})

test("it doesn't go back when the way is clear, and rests after a move", () => {
  const menu = { kind: "menu", x: 700, y: 700, w: 200, h: 160 }
  assert.equal(at([menu], { now: "bottom" }), "top")
  assert.equal(at([], { now: "top" }), "top")
  assert.equal(at([menu], { now: "bottom", since: 200 }), "bottom")
})

test("nowhere clear: the least bad spot, and no moving between equals", () => {
  const everywhere = { kind: "menu", x: 0, y: 0, w: 1536, h: 864 }
  assert.equal(at([everywhere], { now: "top-left" }), "top-left")
  assert.equal(at([everywhere, ...M.writing(win, { x: 60, y: 800, w: 2, h: 22 })]), "top")
})
