// The pill's pure logic, no DOM: it moves to a *Model.ts in the shell when the pill is built.
// `node --test prototype/` checks it.
;(function (out) {
  // ---- level: how far the voice is above the room, 0..1 -------------------------------------------
  // The fan is only about 11 dB below the user's voice, so a plain meter would sit half full all the time.
  // The floor follows the quiet gaps: down fast, up slowly, and quickly once it is clearly wrong (a fan came on,
  // the mic was turned up). The top follows the voice, so a quiet room or
  // another mic volume fills the pill the same way.
  const LEVEL = { gate: 5, span: 8, floorDown: 0.12, floorUp: 0.03, lost: 75, catchUp: 0.3, topDown: 0.04, rise: 0.6, fall: 0.3, curve: 0.55 }

  function meter(floor = null) {
    let top = null, shown = 0, above = 0
    return {
      /** one 20 ms piece of audio, as dB below full scale; -Infinity is digital silence */
      push(db) {
        if (!Number.isFinite(db)) return (shown = 0)
        if (floor === null) floor = db
        above = db < floor + LEVEL.gate ? 0 : above + 1
        floor += db < floor ? (db - floor) * LEVEL.floorDown : above > LEVEL.lost ? LEVEL.catchUp : LEVEL.floorUp
        const from = floor + LEVEL.gate
        top = Math.max(top === null ? from + LEVEL.span : top - LEVEL.topDown, db, from + LEVEL.span)
        const v = Math.min(1, Math.max(0, (db - from) / (top - from))) ** LEVEL.curve
        return (shown += (v - shown) * (v > shown ? LEVEL.rise : LEVEL.fall))
      },
      /** kept for the next dictation, so its first word is measured against the right room */
      get floor() { return floor },
    }
  }

  // ---- dodging ------------------------------------------------------------------------------------
  const SIZE = { h: 34, edge: 24, bar: 28, side: 24 }
  // what covering it costs. The text being written matters most; the pointer only breaks ties
  const COST = { text: 100, menu: 90, toast: 80, osd: 80, pointer: 40 }
  const NEAR = 10 // px kept free around each of them
  const REST = 700 // ms the pill stays put after a move, whatever happens

  const ORDER = {
    bottom: ["bottom", "top", "bottom-right", "bottom-left", "top-left", "top-right"],
    top: ["top", "bottom", "top-left", "bottom-left", "bottom-right", "top-right"],
  }

  /** the six places, for a pill `w` wide. The bottom ones ride above the dock, like the volume display */
  function spots(screen, w, dockInset = 0) {
    const top = SIZE.bar + SIZE.edge, bottom = screen.h - dockInset - SIZE.edge - SIZE.h
    const x = { left: SIZE.side, mid: Math.round((screen.w - w) / 2), right: screen.w - SIZE.side - w }
    const at = (x, y) => ({ x, y, w, h: SIZE.h })
    return {
      bottom: at(x.mid, bottom), top: at(x.mid, top),
      "bottom-left": at(x.left, bottom), "bottom-right": at(x.right, bottom),
      "top-left": at(x.left, top), "top-right": at(x.right, top),
    }
  }

  const hits = (a, b, pad = NEAR) =>
    a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad

  const cost = (spot, things) => things.reduce((n, t) => n + (hits(spot, t) ? COST[t.kind] : 0), 0)

  /**
   * Where the pill goes. `now` is its spot ("" when it isn't shown yet), `since` how long it has been there (ms).
   * It leaves only when something reaches it and another spot is better, and never goes back by itself:
   * the order only counts when it appears.
   */
  function place({ now = "", since = Infinity, home = "bottom", places, things }) {
    const order = ORDER[home]
    const costs = Object.fromEntries(order.map((s) => [s, cost(places[s], things)]))
    if (now && (costs[now] === 0 || since < REST)) return { spot: now, costs }
    const best = order.reduce((a, b) => (costs[b] < costs[a] ? b : a))
    return { spot: now && costs[best] >= costs[now] ? now : best, costs }
  }

  /**
   * What the text being written covers: its line across the window and the two below it, because it grows that way.
   * An unknown caret (a new Chrome or Electron field) counts as the bottom of the window, where chat fields and prompts are.
   */
  function writing(win, caret) {
    if (!win) return []
    if (!caret) return [{ kind: "text", x: win.x, y: win.y + win.h * 0.7, w: win.w, h: win.h * 0.3 }]
    return [{ kind: "text", x: win.x, y: caret.y, w: win.w, h: Math.min(caret.h * 3, win.y + win.h - caret.y) }]
  }

  Object.assign(out, { LEVEL, SIZE, COST, REST, ORDER, meter, spots, hits, cost, place, writing })
})(typeof module === "object" ? module.exports : (globalThis.Model = {}))
