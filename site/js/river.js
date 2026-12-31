// One river from the first line of the page to the last: it swings across the gaps between sections,
// runs down a margin beside each of them, and straightens under typed text at the start and the end.
;(function () {
  const { $, $$, clamp, ease } = R
  const page = $("#page"), svg = $("#river")
  const COURSES = window.MEANDER
  const listeners = []
  const River = (R.river = { hero: null, onDraw: (fn) => listeners.push(fn) })

  const r1 = (v) => Math.round(v * 10) / 10
  /** points are close enough together everywhere that plain segments read as a curve, with no overshoot */
  const curve = (p) => "M" + p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")
  /** Catmull-Rom through evenly spaced points, to thicken up the baked courses */
  const dense = (p, each = 4) => {
    const out = [p[0]]
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)]
      for (let k = 1; k <= each; k++) {
        const t = k / each, t2 = t * t, t3 = t2 * t
        out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t3)))
      }
    }
    return out
  }
  const SIM = COURSES.map((c) => dense(c)), SIM_NOW = SIM[SIM.length - 1], SIM_PAST = SIM.slice(0, -1)
  /** a simulated course laid on the page: `px` places its x, `env` says how much of each bend survives there */
  const lay = (course, px, y, sy, env, keep) => {
    const out = course.map(([x, v]) => { const p = px(x), e = env(p); return [p, y + v * sy * e * ease(0, 0.15, e), e] })
    let from = 0
    for (let i = 0; i < out.length; i++) if (!keep(out[i][0])) from = i + 1
    // where the bends have died down, a loop that doubles back would leave a hook: keep only the way forward
    const dir = Math.sign(px(100) - px(0))
    let lead = -Infinity
    return out.slice(from).filter(([x, , e]) => {
      if (e < 0.22 && (x - lead) * dir <= 0 && lead > -Infinity) return false
      lead = x * 1
      return true
    }).map(([x, y]) => [x, y])
  }
  /** an old course without the ends that lie flat under the river, where they would show as hairlines */
  const trim = (p, y) => {
    let i = 0, j = p.length - 1
    while (i < j && Math.abs(p[i][1] - y) < 2.5) i++
    while (j > i && Math.abs(p[j][1] - y) < 2.5) j--
    return p.slice(i, j + 1)
  }
  const straight = (a, b, step = 8) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)), out = []
    for (let i = 0; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
    return out
  }
  /** a quarter of a circle around (cx, cy), from angle a0 to a1 in degrees */
  const arc = (cx, cy, r, a0, a1) => {
    const out = [], n = Math.max(4, Math.ceil((Math.abs(a1 - a0) / 90) * 7))
    for (let i = 0; i <= n; i++) { const t = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]) }
    return out
  }
  /** down a margin, wandering a little, ending where it started sideways */
  const run = (x, y0, y1, amp) => {
    const L = y1 - y0, n = Math.max(2, Math.ceil(L / 8)), waves = Math.max(1, Math.round(L / 420)), out = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      out.push([x + amp * Math.sin(t * Math.PI * 2 * waves) * Math.sin(Math.PI * t) ** 0.4, y0 + L * t])
    }
    return out
  }
  /** a turn from p0 to p1 round a corner, easing into and out of it */
  const turn = (p0, c, p1) => {
    const out = [], k = 0.64
    const a = [p0[0] + (c[0] - p0[0]) * k, p0[1] + (c[1] - p0[1]) * k], b = [p1[0] + (c[0] - p1[0]) * k, p1[1] + (c[1] - p1[1]) * k]
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, u = 1 - t
      out.push([0, 1].map((j) => u * u * u * p0[j] + 3 * u * u * t * a[j] + 3 * u * t * t * b[j] + t * t * t * p1[j]))
    }
    return out
  }

  /* ---- shapes for the crossings. All start and end flat, so they meet the line without a corner. ---- */
  /** A sine-generated meander (Langbein and Leopold): the heading swings and the loops follow. x runs 0 to 1. */
  const sine = (waves, swing, phase, seed, odd = 1) => {
    const steps = Math.max(80, Math.round(waves * 56)), rise = Math.min(0.3, 0.75 / waves), pts = [[0, 0]]
    let x = 0, y = 0
    for (let i = 1; i <= steps; i++) {
      const u = (i - 0.5) / steps
      // no two bends alike: some swing wider, some come sooner
      const a = swing * ease(0, rise, u) * (1 - ease(1 - rise, 1, u)) * (1 + odd * 0.2 * Math.sin(u * 9.4 + seed * 2.1))
      const th = a * Math.sin(u * Math.PI * 2 * waves + phase + odd * 0.55 * Math.sin(u * 7.1 + seed))
      x += Math.cos(th) / steps
      y -= Math.sin(th) / steps
      pts.push([x, y])
    }
    return pts.map(([px, py], i) => [px / x, (py - y * ease(0, 1, i / steps)) / x])
  }
  /** y as a function of x, flat at both ends */
  const wave = (f, n = 90) => Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    return [u, f(u) * ease(0, 0.22, u) * (1 - ease(0.78, 1, u))]
  })

  /** One crossing from x = a to x = z around height y: the live course, and the ones it left behind. */
  function crossing(kind, a, z, y, amp, i, narrow) {
    const len = Math.abs(z - a), olds = [], flip = i % 2 ? -1 : 1
    const put = (pts, sy = 1) => pts.map(([u, v]) => [a + (z - a) * u, y + v * sy * flip])
    let now
    if (kind === "grand" || kind === "bends") {
      const grand = kind === "grand"
      const swing = grand ? 1.68 : 1.35
      // as many bends as give loops of the height asked for, in their own natural shape
      const waves = clamp(Math.round(((grand ? 0.52 : 0.36) * len) / amp), 2, grand ? 5 : 3)
      const live = sine(waves, swing, 0, i)
      const fit = clamp(amp / (Math.max(...live.map(([, v]) => Math.abs(v))) * len), 0.6, 1.5) * len
      now = put(live, fit)
      const K = grand ? (narrow ? 4 : 6) : 3
      const width = clamp(amp * (grand ? 0.125 : 0.11), 7, 19)
      for (let k = 0; k < K; k++) {
        const age = (K - k) / K // 1 is the oldest: straighter, and further upstream
        const pts = sine(waves, swing * (1 - 0.72 * age), age * 1.25, i)
        olds.push({ k: 8 - K + k - (grand ? 0 : 1), w: width, pts: put(pts, fit) })
      }
    } else if (kind === "braid") {
      // the water splits three ways and comes back together
      const side = (s, seed) => (u) => s * amp * ease(0.04, 0.34, u) * (1 - ease(0.66, 0.96, u)) * (1 + 0.2 * Math.sin(u * 11 + seed))
      now = put(wave((u) => amp * 0.3 * Math.sin(u * Math.PI * 4)))
      const width = clamp(amp * 0.16, 7, 15)
      ;[[3, side(0.95, 1)], [4, side(-0.95, 4)], [2, (u) => -amp * 0.62 * Math.sin(u * Math.PI * 3)], [5, side(0.5, 2.5)], [6, side(-0.52, 0.5)]]
        .forEach(([k, f]) => olds.push({ k, w: width, pts: put(wave(f)) }))
    } else if (kind === "cut") {
      // the fast water: the river has cut straight across, and the long way round is left behind it
      now = put(wave((u) => amp * 0.1 * Math.sin(u * Math.PI * 2)))
      const waves = narrow ? 2 : 3
      const long = sine(waves, 1.7, 0, i, 0.6)
      const fit = clamp(amp / (Math.max(...long.map(([, v]) => Math.abs(v))) * len), 0.6, 1.5) * len
      const width = clamp(amp * 0.15, 7, 14)
      ;[[1.0, 3], [1.35, 4], [1.7, 5]].forEach(([swing, k]) => olds.push({ k, w: width, pts: put(sine(waves, swing, (1.7 - swing) * 0.9, i, 0.6), fit) }))
    } else {
      // calm water: one long easy swing, and a faint memory of another
      now = put(wave((u) => amp * Math.sin(u * Math.PI * 2)))
      const width = narrow ? 6 : 10
      olds.push({ k: 1, w: width, pts: put(wave((u) => amp * 1.7 * Math.sin(u * Math.PI * 2 + 1.1))) })
      olds.push({ k: 2, w: width, pts: put(wave((u) => amp * 1.35 * Math.sin(u * Math.PI * 2 + 0.55))) })
    }
    return { now, olds, span: [a, z] }
  }

  function box(el) {
    const r = el.getBoundingClientRect(), o = page.getBoundingClientRect()
    return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, r: r.right - o.left, b: r.bottom - o.top }
  }

  let main = [], lens = [], reachY = [], buoys = [], W = 0

  function build() {
    W = page.clientWidth
    const H = page.offsetHeight
    if (!W) return
    const narrow = W < 760
    const content = box($("#speed .wrap"))
    const gap = content.x // the margin beside the text
    const side = (s) => (s === "c" ? (W < 900 ? Math.max(11, gap * 0.36) : W / 2) : s === "l" ? Math.max(11, Math.min(gap * 0.5, gap - 16)) : W - Math.max(11, Math.min(gap * 0.5, gap - 16)))
    const wiggle = clamp(gap * 0.16, 2.5, 22)
    const r = narrow ? Math.min(18, gap * 0.55) : clamp(gap * 0.4, 22, 56)

    main = []
    const olds = [], extra = [], history = []
    const add = (pts) => {
      for (const p of pts) {
        const q = main[main.length - 1]
        if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) main.push(p)
      }
    }

    /* ---- the opening: meanders, then the straight reach under the typed text ---- */
    const water = box($("#hero-water"))
    const cx = side("r")
    let heroEnd
    const root = $("#hero-water").style
    // a phone on its side has no height for the folded layout, so it gets the wide one
    const folded = narrow && !matchMedia("(orientation: landscape) and (max-height: 520px)").matches
    if (!folded) {
      const y = water.y + water.h * 0.6
      const sy = Math.min(water.h * 0.4, 236) / 92
      const xs = W * 0.47
      // wide enough, on a short screen too, for the baked river to reach the left edge
      const sx = Math.max(sy / 1.45, (xs + 100) / 735)
      // meanders fill the left, die down into the line, and the line runs on to the margin
      const map = (c) => lay(c, (x) => xs + 24 - (690 - x) * sx, y, sy, (p) => 1 - ease(xs * 0.56, xs + 10, p), (p) => p > -60)
      const now = map(SIM_NOW)
      add(now)
      add(straight(now[now.length - 1], [cx - r, y]))
      const width = clamp(14 * sx, 11, 27)
      SIM_PAST.forEach((c, k) => olds.push({ k, w: width, pts: map(c), hero: true }))
      heroEnd = y
      root.setProperty("--text-left", `${Math.round(xs + 18)}px`)
      root.setProperty("--text-right", `${Math.round(Math.max(gap * 0.7, 36))}px`)
      root.setProperty("--text-bottom", `${Math.round(water.b - y + 14)}px`)
      River.hero = { pts: now.concat(straight(now[now.length - 1], [xs + 40, y]).slice(1)), y, xs, fade: [xs * 0.66, xs] }
    } else {
      // narrow: the meanders cross the top right to left, turn, and come back as the line under the text
      const top = water.y + water.h * 0.29, amp = Math.min(water.h * 0.25, 76), y = water.b - 16
      const x1 = 52, sy = amp / 92, sx = sy / 1.2
      const map = (c) => lay(c, (x) => x1 + (690 - x) * sx, top, sy, (p) => ease(x1 + 6, x1 + 130, p), (p) => p < W + 40)
      const now = map(SIM_NOW)
      const u = 24
      add(now)
      add(straight(now[now.length - 1], [x1 - 14, top]))
      add(arc(x1 - 14, top + u, u, -90, -180))
      add(straight([x1 - 14 - u, top + u], [x1 - 14 - u, y - u]))
      add(arc(x1 - 14, y - u, u, 180, 90))
      add(straight([x1 - 14, y], [cx - r, y]))
      const width = clamp(15 * sx, 6, 12)
      SIM_PAST.slice(2).forEach((c, k) => olds.push({ k: k + 2, w: width, pts: trim(map(c), top), hero: true }))
      heroEnd = y
      root.setProperty("--text-left", `${Math.round(Math.max(gap, 30))}px`)
      root.setProperty("--text-right", "22px")
      root.setProperty("--text-bottom", "28px")
      River.hero = { pts: main.slice(), y, xs: W, fade: null }
    }

    /* ---- the crossings, and the margins between them ---- */
    // how tall each kind of water runs, as a share of its gap, and at most
    const HEIGHT = { grand: [0.4, 164], bends: [0.34, 112], braid: [0.34, 90], cut: [0.34, 86], calm: [0.13, 22] }
    let x = cx, y = heroEnd
    add(arc(x - r, y + r, r, -90, 0))
    y += r
    $$(".bend").forEach((bend, i) => {
      const b = box(bend), to = side(bend.dataset.to), kind = bend.dataset.kind || "calm"
      const enter = b.y + 4
      const centre = W >= 900 && Math.abs(x - W / 2) < 2
      if (enter > y) { add(run(x, y, enter, centre ? 30 : Math.min(wiggle, (enter - y) / 8))); y = enter }
      // across the gap: turn, meander, turn down
      if (Math.abs(to - x) < 8) return // already on that side: the margin run carries on
      const dir = Math.sign(to - x) || 1
      const mid = b.y + b.h * 0.5
      const [share, most] = HEIGHT[kind]
      const amp = Math.min(b.h * share, narrow ? Math.min(most, 52) : most)
      const R0 = Math.max(4, Math.min(r * 1.9, Math.abs(to - x) / 4, mid - y - 2))
      add(straight([x, y], [x, mid - R0]))
      add(turn([x, mid - R0], [x, mid], [x + dir * R0, mid]))
      const c = crossing(kind, x + dir * R0, to - dir * R0, mid, amp, i, narrow)
      add(c.now)
      history.push(c)
      add(turn([to - dir * R0, mid], [to, mid], [to, mid + R0]))
      x = to
      y = mid + R0
    })

    /* ---- the end: the same water as the start, straightening into the line under the last sentence ---- */
    const endw = box($(".end-water")), last = $("#last-text"), rects = [...last.getClientRects()]
    const lastBox = box(last), o = page.getBoundingClientRect()
    const lineY = lastBox.b + (narrow ? 8 : 10)
    const caretX = box($("#last-caret")).r
    const textLeft = Math.min(...rects.map((q) => q.left - o.left))
    add(run(x, y, endw.y + 6, wiggle / 2)); y = endw.y + 6
    const R1 = Math.min(r * 1.3, 48)
    if (W >= 700) {
      const x0 = x + R1, x1 = textLeft - 8, len = x1 - x0
      // the water comes in where the baked course runs straight across (no loop to be pinched by the margin)
      const sx = (len + 30) / (690 - 172), sy = Math.min(sx * 1.4, Math.min(150, W * 0.13) / 92)
      const env = (p) => ease(x0, x0 + len * 0.2, p) * (1 - ease(x0 + len * 0.52, x1, p))
      const map = (c) => lay(c, (v) => x1 + 30 - (690 - v) * sx, lineY, sy, env, (p) => p >= x0)
      add(straight([x, y], [x, lineY - R1]))
      add(turn([x, lineY - R1], [x, lineY], [x0, lineY]))
      const now = map(SIM_NOW)
      add(straight([x0, lineY], now[0]))
      add(now)
      SIM_PAST.forEach((c, k) => olds.push({ k, w: clamp(14 * sx, 9, 17), pts: trim(map(c), lineY) }))
      add(straight(now[now.length - 1], [caretX, lineY]))
    } else {
      // on a phone the last meanders run down the page, swinging wide before they settle under the sentence
      // (they settle above the first line of the sentence, however large its text is set)
      const y1 = lineY - R1, x0 = x, H = Math.min(y1, lastBox.y - 6) - y
      const c = crossing("grand", 0, H, 0, Math.min(W * 0.3, 136), 2, false)
      const turned = (pts) => pts.map(([s, off]) => {
        const t = clamp(s / H), swell = ease(0, 0.34, t) * (1 - ease(0.64, 1, t))
        return [clamp(x0 + (W * 0.5 - x0) * swell + off, 8, W - 8), y + s]
      })
      const now = turned(c.now)
      add(now)
      c.olds.forEach((o) => olds.push({ k: o.k, w: Math.min(o.w, narrow ? 8 : 12), pts: turned(o.pts) }))
      add(straight(now[now.length - 1], [x0, Math.max(y1, now[now.length - 1][1])]))
      add(turn([x0, y1], [x0, lineY], [x0 + R1, lineY]))
      add(straight([x0 + R1, lineY], [caretX, lineY]))
    }

    /* ---- the side streams of "follow your voice" ---- */
    buoys = []
    const stations = $$(".station")
    if (stations.length) {
      const sec = box($("#route"))
      stations.forEach((st) => {
        const yy = box(st).y + (W < 900 ? 16 : 22)
        buoys.push({ x: atRange(yy, sec), y: yy, el: st })
      })
      const wide = W >= 900
      const reachW = wide ? Math.min(W * 0.085, 120) : Math.max(10, gap * 0.5)
      const hint = box(stations[1]), hy = hint.y + 40
      // two small streams that grow from a spring as they come in, and join the river from the side away from their words
      const stream = (x0, y0, y1) => {
        const x1 = atRange(y1, sec), n = 48, L = [], Rt = []
        const at = (t) => {
          const u = 1 - t
          // out sideways from the spring, down into the river
          const x = u * u * u * x0 + 3 * u * u * t * (x0 + (x1 - x0) * 0.75) + 3 * u * t * t * x1 + t * t * t * x1
          const y = u * u * u * y0 + 3 * u * u * t * (y0 + (y1 - y0) * 0.05) + 3 * u * t * t * (y1 - (y1 - y0) * 0.6) + t * t * t * y1
          return [x + Math.sin(t * Math.PI * 3) * (wide ? 9 : 2) * u, y]
        }
        for (let i = 0; i <= n; i++) {
          const t = i / n, p = at(t), a = at(Math.max(0, t - 0.01)), b = at(Math.min(1, t + 0.01))
          const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = 0.7 + (narrow ? 2 : 4.4) * t
          L.push([p[0] - ((b[1] - a[1]) / d) * w, p[1] + ((b[0] - a[0]) / d) * w])
          Rt.push([p[0] + ((b[1] - a[1]) / d) * w, p[1] - ((b[0] - a[0]) / d) * w])
        }
        extra.push({ cls: "trib", d: curve(L.concat(Rt.reverse())) + "Z" })
      }
      if (wide) {
        stream(atRange(hy + 40, sec) - reachW * 1.9, hy - 40, hy + 62)
        stream(atRange(hy + 120, sec) - reachW * 1.6, hy + 66, hy + 150)
      } else {
        stream(-4, hy - 6, hy + 62)
        stream(-4, hy + 52, hy + 112)
      }
      // the side channel: out after AssemblyAI, back before the cursor
      const dg = box(stations[3]), y0 = dg.y - 70, y1 = dg.b + 20
      const bow = (wide ? -1 : 1) * reachW
      const a0 = atRange(y0, sec), a1 = atRange(y1, sec), h = y1 - y0
      extra.push({ cls: "braid", d: `M${r1(a0)} ${r1(y0)}C${r1(a0)} ${r1(y0 + h * 0.2)} ${r1(a0 + bow)} ${r1(y0 + h * 0.14)} ${r1(a0 + bow)} ${r1(y0 + h * 0.36)}L${r1(a1 + bow)} ${r1(y1 - h * 0.36)}C${r1(a1 + bow)} ${r1(y1 - h * 0.14)} ${r1(a1)} ${r1(y1 - h * 0.2)} ${r1(a1)} ${r1(y1)}` })
    }

    /* ---- draw ---- */
    lens = [0]
    reachY = [main[0][1]]
    for (let i = 1; i < main.length; i++) {
      lens.push(lens[i - 1] + Math.hypot(main[i][0] - main[i - 1][0], main[i][1] - main[i - 1][1]))
      reachY.push(Math.max(reachY[i - 1], main[i][1]))
    }
    const d = curve(main)
    const fade = River.hero.fade
    const oldPath = (o) => `<path class="old" stroke="var(--old${o.k})" style="stroke-width:${r1(o.w)}px" d="${curve(o.pts)}"/>`
    // a crossing's old courses come out of the river and go back into it, not to a blunt end
    const faded = (c, i) => {
      const [x1, x2] = c.span, paths = c.olds.map(oldPath).join("")
      const ys = c.olds.flatMap((o) => o.pts.map((p) => p[1])), top = Math.min(...ys) - 24, high = Math.max(...ys) - top + 24
      const left = Math.min(x1, x2) - 60, wide = Math.abs(x2 - x1) + 120
      return `<linearGradient id="ends${i}" gradientUnits="userSpaceOnUse" x1="${r1(x1)}" x2="${r1(x2)}" y1="0" y2="0"><stop offset=".02" stop-color="#000"/><stop offset=".17" stop-color="#fff"/><stop offset=".83" stop-color="#fff"/><stop offset=".98" stop-color="#000"/></linearGradient>` +
        `<mask id="in${i}" maskUnits="userSpaceOnUse" x="${r1(left)}" y="${r1(top)}" width="${r1(wide)}" height="${r1(high)}"><rect x="${r1(left)}" y="${r1(top)}" width="${r1(wide)}" height="${r1(high)}" fill="url(#ends${i})"/></mask>` +
        `<g class="olds" mask="url(#in${i})">${paths}</g>`
    }
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`)
    svg.setAttribute("height", H)
    svg.innerHTML =
      (fade ? `<defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="${fade[0] - 120}" x2="${fade[1]}" y1="0" y2="0"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="die" maskUnits="userSpaceOnUse" x="-60" y="0" width="${W + 120}" height="${water.b + 200}"><rect x="-60" y="0" width="${W + 120}" height="${water.b + 200}" fill="url(#fade)"/></mask></defs>` : "") +
      `<g class="olds"${fade ? ' mask="url(#die)"' : ""}>${olds.filter((o) => o.hero).map(oldPath).join("")}</g>` +
      `<g class="olds">${olds.filter((o) => !o.hero).map(oldPath).join("")}</g>` +
      history.map(faded).join("") +
      extra.filter((e) => e.cls === "braid").map((e) => `<path class="braid-bank" d="${e.d}"/><path class="braid" d="${e.d}"/>`).join("") +
      `<path class="bank" d="${d}"/>` + extra.filter((e) => e.cls === "trib").map((e) => `<path class="trib" d="${e.d}"/>`).join("") + `<path class="stem" d="${d}"/>` +
      `<path class="swell" d=""/><path class="swell-core" d=""/>` +
      buoys.map((b) => `<circle class="buoy-dot" cx="${r1(b.x)}" cy="${r1(b.y)}" r="${narrow ? 6 : 9}"/>`).join("") +
      `<circle class="spring" cx="${r1(caretX)}" cy="${r1(lineY)}" r="${narrow ? 2 : 3}"/>`
    swell = svg.querySelector(".swell")
    core = svg.querySelector(".swell-core")
    dots = [...svg.querySelectorAll(".buoy-dot")]
    flow()
    listeners.forEach((f) => f())
  }

  /** x of the main stem at height y, looking only inside one section */
  function atRange(y, sec) {
    let best = main[0], d = 1e9
    for (const p of main) {
      if (p[1] < sec.y || p[1] > sec.b) continue
      const e = Math.abs(p[1] - y)
      if (e < d) { d = e; best = p }
    }
    return best[0]
  }

  /* ---- your place on the page is where the voice is: a swelling that travels as you scroll ---- */
  let swell, core, dots = [], queued = false
  function flow() {
    queued = false
    if (!swell) return
    const o = page.getBoundingClientRect()
    const y = -o.top + innerHeight * 0.56
    buoys.forEach((b, i) => {
      const passed = b.y <= y || R.calm
      dots[i]?.classList.toggle("passed", passed)
      b.el.classList.toggle("passed", passed)
    })
    // it grows out of the line as you leave the top, so it never pops into being
    const grown = ease(60, 420, -o.top)
    if (R.calm || !grown) { swell.setAttribute("d", ""); core.setAttribute("d", ""); return }
    // the first point at which the river has come this far down
    let lo = 0, hi = reachY.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; reachY[m] < y ? (lo = m + 1) : (hi = m) }
    const i0 = lo
    // interpolate along flat stretches so the voice crosses the page instead of jumping
    const s = i0 > 0 && reachY[i0] > reachY[i0 - 1] ? lens[i0 - 1] + (lens[i0] - lens[i0 - 1]) * ((y - reachY[i0 - 1]) / (reachY[i0] - reachY[i0 - 1])) : lens[i0]
    const LEN = W < 760 ? 120 : 210, half = W < 760 ? 4.6 : 8.4, L = [], Rt = [], cL = [], cR = []
    // the point `t` along the river
    const at = (t) => {
      let lo = 0, hi = lens.length - 1
      while (lo < hi - 1) { const m = (lo + hi) >> 1; lens[m] <= t ? (lo = m) : (hi = m) }
      const a = main[lo], b = main[hi], f = clamp((t - lens[lo]) / (lens[hi] - lens[lo] || 1))
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
    }
    for (let k = -LEN; k <= LEN; k += 4) {
      const t = s + k
      if (t < 0 || t > lens[lens.length - 1]) continue
      // the normal is read over a longer step than the line's own, so the banks of the swelling stay round
      const [px, py] = at(t), a = at(t - 9), b = at(t + 9), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const dx = (b[0] - a[0]) / d, dy = (b[1] - a[1]) / d
      // one soft swelling, like the voice in the pill, with a ripple fixed to the water so it reads as moving
      const env = Math.cos((k / LEN) * (Math.PI / 2)) ** 3
      const w = (W < 760 ? 1.7 : 2.95) + half * grown * env * (0.85 + 0.15 * Math.sin(t / 13))
      L.push(`${r1(px - dy * w)} ${r1(py + dx * w)}`)
      Rt.push(`${r1(px + dy * w)} ${r1(py - dx * w)}`)
      // the voice's own colour runs inside it, and thins out before the swelling does
      const c = (w - (W < 760 ? 1.7 : 2.95)) * 0.72 - 0.4
      if (c > 0) {
        cL.push(`${r1(px - dy * c)} ${r1(py + dx * c)}`)
        cR.push(`${r1(px + dy * c)} ${r1(py - dx * c)}`)
      }
    }
    core.setAttribute("d", cL.length > 1 ? `M${cL.join("L")}L${cR.reverse().join("L")}Z` : "")
    swell.setAttribute("d", L.length ? `M${L.join("L")}L${Rt.reverse().join("L")}Z` : "")
  }
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(flow) } }, { passive: true })

  let timer = 0, key = ""
  const redraw = () => {
    const k = `${page.clientWidth}x${page.offsetHeight}x${innerWidth < 760}`
    if (k === key) return
    key = k
    build()
  }
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(redraw, 80) }).observe(page)
  ;(document.fonts?.ready || Promise.resolve()).then(() => { key = ""; redraw() })
  redraw()
})()
