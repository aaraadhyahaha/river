// The engines, the pill, and the last sentence.
;(function () {
  const { $, $$, sleep } = R

  /* ---- a hundred words ---- */
  const words = $("#words"), label = $("#hundred-label"), rows = $$(".row")
  const marks = Array.from({ length: 100 }, (_, i) => {
    const m = document.createElement("i")
    m.style.setProperty("--w", `${14 + ((i * 37 + (i % 7) * 11) % 34)}px`)
    words.append(m)
    return m
  })
  // a fixed shuffle: the same words stay wrong as the engines get worse
  const order = Array.from({ length: 100 }, (_, i) => (i * 37 + 17) % 100)
  function hundred(row, byUser) {
    const lo = +row.dataset.lo, hi = +row.dataset.hi
    rows.forEach((r) => r.setAttribute("aria-pressed", r === row))
    marks.forEach((m) => m.classList.remove("bad", "maybe"))
    order.slice(0, hi).forEach((n, i) => marks[n].classList.add(i < lo ? "bad" : "maybe"))
    const text = `In 100 words, ${lo === hi ? `about ${lo}` : `${lo} to ${hi}`} wrong.`
    label.textContent = text
    if (byUser) R.say(`${row.querySelector(".name").textContent}. ${text}`)
  }
  rows.forEach((r) => r.addEventListener("click", () => hundred(r, true)))
  hundred(rows[0])

  /* ---- the pill, at its real size ---- */
  const speech = R.speak("listening to a short line of quiet speech, then another one after it.".split(" "), 0)
  const length = speech[speech.length - 1].b + 0.5
  const gallery = [...$$("#pills .pill"), $("#dodge-pill")].map((el, i) => {
    const p = new R.Pill(el), state = el.dataset.state, offset = i * 1.7
    if (state === "muted") p.note("The mic is muted", "mic_off", true)
    else if (state === "switched") p.note("You switched windows. Text copied", "content_paste")
    else p.listen({ hands: state === "hands", seconds: 12, backup: state === "backup" })
    p.settle((ms) => R.level((ms / 1000 + offset) % length, speech))
    return { p, live: p.v.kind === "listen", offset }
  })
  const sway = (x) => R.loop(x.p.el, (now) => x.p.level(R.level((now / 1000 + x.offset) % length, speech)))
  if (!R.calm) gallery.filter((x) => x.live).forEach((x) => sway(x).start())

  /* ---- it dodges your cursor ---- */
  const pen = $("#dodge-stage"), pillEl = $("#dodge-pill"), cursor = $("#fake-cursor"), under = $("#under"), count = $("#under-count")
  let dx = 0, up = 0, moving = 0, clicks = 0
  function dodge(px, py) {
    const r = pen.getBoundingClientRect()
    const homeX = r.width / 2, homeY = r.height - 31 - 22, half = pillEl.offsetWidth / 2
    const near = (cx) => Math.abs(px - cx) < half + 26 && Math.abs(py - homeY) < 22 + 25
    const side = Math.min(half + 110, r.width / 2 - half - 2)
    let next = dx, dy = 0
    if (near(homeX + dx)) {
      next = px > homeX ? -side : side
      // no room to step aside: step over
      if (near(homeX + next)) { next = 0; dy = -88 }
    } else if (!near(homeX)) next = 0
    else return
    if (next === dx && dy === up) return
    dx = next; up = dy
    // it fades out where it is and comes back where it goes: it never travels across the screen
    pillEl.classList.add("veiled")
    clearTimeout(moving)
    moving = setTimeout(() => {
      pillEl.style.setProperty("--dx", `${dx}px`)
      pillEl.style.setProperty("--dy", `${up}px`)
      pillEl.classList.remove("veiled")
    }, R.calm ? 0 : 110)
  }
  const at = (e) => { const r = pen.getBoundingClientRect(); dodge(e.clientX - r.left, e.clientY - r.top) }
  pen.addEventListener("pointermove", at)
  pen.addEventListener("pointerdown", at)
  pen.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") dodge(-999, -999) })
  under.addEventListener("click", () => (count.textContent = ++clicks))
  let visiting = false
  $("#dodge-btn").addEventListener("click", async () => {
    if (visiting) return
    visiting = true
    const r = pen.getBoundingClientRect(), steps = 46
    const from = [r.width - 30, 40], to = [r.width / 2, r.height - 31 - 22]
    R.say("A cursor comes over. The pill moves out of its way, and the click reaches the button under it.")
    cursor.style.opacity = 1
    for (let i = R.calm ? steps : 0; i <= steps; i++) {
      const u = R.ease(0, 1, i / steps), x = from[0] + (to[0] - from[0]) * u, y = from[1] + (to[1] - from[1]) * u
      cursor.style.transform = `translate(${x}px, ${y}px)`
      dodge(x, y)
      await new Promise(requestAnimationFrame)
    }
    await sleep(400)
    under.classList.add("down"); under.click()
    await sleep(140)
    under.classList.remove("down")
    await sleep(900)
    cursor.style.opacity = 0
    dodge(-999, -999)
    visiting = false
  })

  /* ---- River types the last line ---- */
  const last = $("#last-text"), end = $("#last")
  let typed = false
  R.watch(end, async (on, ratio) => {
    if (typed || ratio < 0.9 || R.calm) return
    typed = true
    const text = last.textContent, parts = text.split(" ")
    // the words keep their places (and the river its end); they only wait to be said
    const spans = parts.map((w) => { const s = document.createElement("span"); s.textContent = w; s.style.visibility = "hidden"; return s })
    const draft = document.createElement("span")
    draft.className = "draft"
    draft.append(...spans.flatMap((s, i) => (i ? [" ", s] : [s])))
    last.replaceChildren(draft)
    end.classList.add("busy")
    for (const s of spans) { await sleep(95); s.style.visibility = "" }
    await sleep(230)
    last.textContent = text
    end.classList.remove("busy")
  })
})()
