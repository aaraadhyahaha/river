// "Say it, see it": the spoken words go into the river and come out as notation.
;(function () {
  const { $ } = R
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
    "Upload it to S3 and press F5.".split(" ").map((w) => [w, w]),
  ]
  const spokenOf = (l) => l.map((c) => c[0]).join(" ")
  const typedOf = (l) => l.map(([, t], i) => (t[0] === "_" ? t.slice(1) : (i ? " " : "") + t)).join("")
  const plain = (l) => l.every(([s, t]) => s === t)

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
  const line = typed.parentElement, caret = line.querySelector(".caret")
  const PACE = 0.8 // a brisk speaker
  const AHEAD = 0.1, FINAL = 0.23 // s: the draft trails the voice by a moment; the final text comes after the last word
  let current = 2, play = null, from = [], to = []

  /** the whole line, as it is when everything is typed */
  function fill(l) {
    from = l.map(([s]) => chunk(s))
    // a word's space belongs to it, so the draft's underline runs through
    to = l.map(([, t], i) => {
      const c = chunk(""), word = document.createElement("span")
      word.textContent = t.replace(/^_/, "") + (l[i + 1] && l[i + 1][1][0] !== "_" ? " " : "")
      c.append(word)
      return c
    })
    said.replaceChildren(...from.flatMap((c, i) => (i ? [" ", c] : [c])))
    typed.replaceChildren(...to, caret)
    line.classList.toggle("plain", plain(l))
    line.classList.remove("drafting")
    alone.hidden = !plain(l)
  }

  /** the same line before a word of it is said: everything has its place already, so nothing moves later */
  function empty(l) {
    fill(l)
    from.forEach((c) => c.classList.add("unsaid"))
    to.forEach((c) => c.classList.add("waiting"))
    line.classList.add("drafting")
    typed.prepend(caret)
  }

  function show(i, byUser) {
    current = i
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", k === i))
    const l = LINES[i]
    if (byUser) R.say(plain(l) ? `Left as it is: ${typedOf(l)}` : `River types: ${typedOf(l)}`)
    if (R.calm) { play = null; fill(l); return draw(0) }
    empty(l)
    // the voice enters at the source and runs down the river; each word surfaces where its swelling passes over it
    const words = R.speak(spokenOf(l).split(" "), 0.05).map((w) => ({ ...w, a: w.a * PACE, b: w.b * PACE })), box = canvas.getBoundingClientRect(), speed = box.width / 0.8
    let k = 0, before = 0
    const chunks = l.map(([s], c) => {
      const mine = words.slice(k, (k += s.split(" ").length)), r = to[c].getBoundingClientRect()
      const passes = (mine[0].a + mine[mine.length - 1].b) / 2 + (r.left + r.width / 2 - box.left) / speed
      before = Math.max(passes, mine[mine.length - 1].b + AHEAD, before + 0.09)
      return { said: mine[0].a, lands: before }
    })
    play = { t0: performance.now(), words, speed, chunks, heard: 0, landed: 0, ends: Math.max(before + FINAL, words[words.length - 1].b + 1) }
    loop.start()
  }

  /** a word comes up out of the water, at its own size, and the caret moves on behind it */
  function land(c) {
    c.classList.remove("waiting")
    c.after(caret)
    c.firstChild.animate([{ transform: "translateY(-.3em)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.16, 1, .3, 1)" })
  }

  /* ---- the water between: meanders on the way in, straight on the way out ---- */
  function draw(t) {
    const { g, w, h } = R.paint(canvas)
    if (!w) return
    const y = h / 2, n = Math.ceil(w / 4), pts = []
    for (let i = 0; i <= n; i++) {
      const x = (w * i) / n, u = x / w
      pts.push([x, y + Math.sin(u * 15) * h * 0.2 * (1 - R.ease(0.05, 0.62, u))])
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
    R.band(g, pts, (i) => 2.5 + (play ? 8.5 * R.level(t - pts[i][0] / play.speed, play.words) : 0))
  }

  const loop = R.loop(stage, (now) => {
    if (!play) return false
    const t = Math.max(0, (now - play.t0) / 1000), c = play.chunks
    while (play.heard < c.length && t >= c[play.heard].said) from[play.heard++].classList.remove("unsaid")
    while (play.landed < c.length && t >= c[play.landed].lands) land(to[play.landed++])
    if (play.landed === c.length && t >= c[c.length - 1].lands + FINAL) line.classList.remove("drafting")
    draw(t)
    if (t > play.ends) { play = null; draw(0); return false }
  })

  // it waits, unsaid, until it is looked at
  let played = false
  const rest = () => { play = null; played || R.calm ? fill(LINES[current]) : empty(LINES[current]); draw(0) }
  rest()
  buttons[current].setAttribute("aria-pressed", "true")
  R.watch(stage, (on, ratio) => { if (ratio >= 0.6 && !played) { played = true; if (!R.calm) show(current) } })
  let width = canvas.clientWidth
  new ResizeObserver(() => { if (canvas.clientWidth !== width) { width = canvas.clientWidth; rest() } else if (!play) draw(0) }).observe(canvas)
  R.onTheme(() => play || draw(0))
})()
