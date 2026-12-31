// "Say it, see it": the spoken words go into the river and come out as notation.
;(function () {
  const { $, $$, clamp } = R
  const stage = $("#say-stage"), said = $("#said"), typed = $("#typedn"), canvas = $("#say-canvas"), alone = $("#alone")
  // chunks of [spoken, typed]; a leading "_" on the typed side means no space before it
  const LINES = [
    [["d of x y", "d(xy)"], ["is equal to", "="], ["x d y", "xdy"], ["plus", "+"], ["y d x", "ydx"]],
    [["d y", "dy"], ["by", "_/"], ["d x", "_dx"]],
    [["two H two", "2H₂"], ["plus", "+"], ["O two", "O₂"], ["gives", "→"], ["two H two O", "2H₂O"]],
    [["C r two", "Cr₂"], ["O seven", "_O₇"], ["two minus", "_²⁻"]],
    [["delta G naught", "ΔG°"], ["equals", "="], ["minus n F", "-nF"], ["E naught", "_E°"], ["cell", "_cell"]],
    [["one point eight", "1.8"], ["into", "×"], ["ten to the power minus ten", "10⁻¹⁰"]],
    [["s p", "sp"], ["three", "_³"]],
    [["three d five", "3d⁵"], ["four s one", "4s¹"]],
    [["Upload it to S3 and press F5.", "Upload it to S3 and press F5."]],
  ]
  const spokenOf = (l) => l.map((c) => c[0]).join(" ")
  const typedOf = (l) => l.map(([, t], i) => (t[0] === "_" ? t.slice(1) : (i ? " " : "") + t)).join("")
  const plain = (l) => l.length === 1

  const choices = $("#say-choices")
  const buttons = LINES.map((l, i) => {
    const b = document.createElement("button")
    b.type = "button"; b.className = "buoy"; b.textContent = spokenOf(l)
    b.setAttribute("aria-pressed", "false")
    b.addEventListener("click", () => show(i, true))
    choices.append(b)
    return b
  })

  const chunk = (text) => { const s = document.createElement("span"); s.className = "chunk"; s.textContent = text; return s }
  let current = 2, run = 0, pulses = [], animations = []

  function fill(l) {
    const from = l.map(([s]) => chunk(s)), to = l.map(([, t]) => chunk(t.replace(/^_/, "")))
    said.replaceChildren(...from.flatMap((c, i) => (i ? [" ", c] : [c])))
    typed.replaceChildren(...to.flatMap((c, i) => (i && l[i][1][0] !== "_" ? [" ", c] : [c])))
    typed.parentElement.classList.toggle("plain", plain(l))
    return [from, to]
  }

  function clear() {
    run++
    animations.forEach((a) => a.cancel()); animations = []
    $$(".ghost", stage).forEach((g) => g.remove())
    pulses = []
  }

  function show(i, byUser) {
    clear()
    current = i
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", k === i))
    const l = LINES[i], [from, to] = fill(l)
    alone.hidden = !plain(l)
    if (byUser) R.say(plain(l) ? `Left as it is: ${typedOf(l)}` : `River types: ${typedOf(l)}`)
    draw(performance.now())
    if (R.calm) return
    const me = run, box = stage.getBoundingClientRect(), river = canvas.getBoundingClientRect()
    const midY = river.top - box.top + river.height / 2
    const ghost = (el, text) => {
      const g = document.createElement("span"), s = getComputedStyle(el), r = el.getClientRects()[0] || el.getBoundingClientRect()
      g.className = "ghost"; g.textContent = text; g.setAttribute("aria-hidden", "true")
      g.style.font = s.font; g.style.lineHeight = s.lineHeight; g.style.color = s.color
      stage.append(g)
      return { g, x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }
    }
    to.forEach((t) => t.classList.add("waiting"))
    l.forEach(([s], k) => {
      const delay = k * 190
      const a = ghost(from[k], s), b = ghost(to[k], to[k].textContent)
      // where this chunk crosses the water: under the place it will land
      const mx = clamp(b.x + b.w / 2, a.w / 2 * 0.5, box.width - 10)
      animations.push(a.g.animate(
        [
          // unseen until it lifts off, so the line you said never reads double
          { transform: `translate(${a.x}px, ${a.y}px) scale(1)`, opacity: 0 },
          { transform: `translate(${a.x}px, ${a.y + 9}px) scale(.96)`, opacity: .9, offset: 0.2 },
          { transform: `translate(${mx - a.w / 2}px, ${midY - a.h / 2}px) scale(.55)`, opacity: 0 },
        ],
        { duration: 520, delay, easing: "cubic-bezier(.5,0,.75,0)", fill: "both" }
      ))
      const land = b.g.animate(
        [
          { transform: `translate(${mx - b.w / 2}px, ${midY - b.h / 2}px) scale(.3)`, opacity: 0 },
          { transform: `translate(${b.x}px, ${b.y}px) scale(1)`, opacity: 1 },
        ],
        { duration: 620, delay: delay + 500, easing: "cubic-bezier(.16,1,.3,1)", fill: "both" }
      )
      animations.push(land)
      pulses.push({ x: mx, at: performance.now() + delay + 500, big: plain(l) ? 4 : 10 })
      land.onfinish = () => { if (me !== run) return; to[k].classList.remove("waiting"); a.g.remove(); b.g.remove() }
    })
    loop.start()
  }

  /* ---- the water between: meanders on the way in, straight on the way out ---- */
  function draw(now) {
    const { g, w, h } = R.paint(canvas)
    if (!w) return
    const y = h / 2, n = Math.ceil(w / 5), pts = []
    for (let i = 0; i <= n; i++) {
      const x = (w * i) / n, u = x / w
      pts.push([x, y + Math.sin(u * 15) * h * 0.2 * (1 - R.ease(0.05, 0.62, u))])
    }
    const half = (i) => {
      let v = 0
      for (const p of pulses) {
        const age = (now - p.at) / 1000
        if (age < -0.3 || age > 0.6) continue
        const d = (pts[i][0] - p.x - age * 60) / 34
        // the loudest wins: chunks that cross together must not pile into one blot
        v = Math.max(v, p.big * Math.exp(-d * d) * (age < 0 ? 1 + age / 0.3 : 1 - age / 0.6))
      }
      return 2.5 + v
    }
    g.lineCap = "round"; g.lineWidth = 6
    ;[["old2", 0.34], ["old4", -0.3], ["old5", 0.2]].forEach(([c, k], j) => {
      g.strokeStyle = R.color(c)
      g.beginPath()
      pts.forEach(([x], i) => {
        const u = x / w, yy = y + Math.sin(u * 15 - (j + 1) * 0.7) * h * Math.abs(k) * (1 - R.ease(0.05, 0.62, u))
        i ? g.lineTo(x, yy) : g.moveTo(x, yy)
      })
      g.stroke()
    })
    g.fillStyle = R.color("river")
    R.band(g, pts, half)
  }
  const loop = R.loop(stage, (now) => {
    draw(now)
    if (!pulses.some((p) => now - p.at < 650)) return false
  })

  fill(LINES[current])
  buttons[current].setAttribute("aria-pressed", "true")
  let played = false
  R.watch(stage, (on, ratio) => { if (ratio >= 0.6 && !played) { played = true; show(current) } })
  new ResizeObserver(() => { clear(); fill(LINES[current]); draw(0) }).observe(canvas)
  R.onTheme(() => draw(0))
})()
