// "Where it won't type": a small desk. Pick a spot; watch where the words end up.
;(function () {
  const { $, $$, sleep } = R
  const root = $("#deskdemo"), screen = $("#screen"), status = $("#desk-status"), clipboard = $("#clipboard")
  const notes = $('[data-win="notes"]'), done = $(".done", notes), draft = $(".draft", notes)
  const wins = Object.fromEntries($$(".win", screen).map((w) => [w.dataset.win, w]))
  const pill = new R.Pill($("#desk-pill"))
  const WORDS = "Send me the notes after lunch.".split(" ")
  const SENTENCE = WORDS.join(" ")

  let run = 0, running = false, talking = false, words = [], t0 = 0, userRun = false

  const loop = R.loop(screen, (now) => {
    if (!talking) return false
    pill.level(R.level((now - t0) / 1000, words))
  })

  const focus = (name) => Object.entries(wins).forEach(([k, w]) => w.classList.toggle("focus", k === name))
  function mouth(which) {
    $$(".mouth", root).forEach((m) => m.classList.toggle("on", m.classList.contains(`to-${which}`)))
    $$(".mouths .m", root).forEach((p) => p.classList.toggle("on", p.classList.contains(`m-${which}`)))
  }
  function reset() {
    talking = running = false
    done.textContent = draft.textContent = ""
    pill.leave("note")
    screen.classList.remove("locked", "escaping")
    clipboard.textContent = "to the clipboard"
    mouth("none")
    focus("notes")
  }
  function tell(text, which) {
    status.textContent = text
    if (which) mouth(which)
    if (userRun) R.say(text)
  }

  const listen = () => {
    words = R.speak(WORDS, 0.05); t0 = performance.now(); talking = true
    pill.press(); pill.listen(); loop.start()
  }
  const note = (text, icon) => { talking = false; pill.note(text, icon) }

  /** speak the first n words into the draft (or nowhere); false if another run took over */
  async function speak(me, n, show) {
    for (let i = 0; i < n; i++) {
      await sleep(i ? 270 : 420)
      if (me !== run) return false
      if (show) draft.textContent = WORDS.slice(0, i + 1).join(" ")
    }
    await sleep(320)
    return me === run
  }

  const copy = (text) => (clipboard.textContent = `"${text}"`)

  const scenes = {
    async text(me) {
      listen(); tell("Listening in Notes.")
      if (!(await speak(me, WORDS.length, true))) return
      talking = false; pill.wait()
      await sleep(230); if (me !== run) return
      draft.textContent = ""; done.textContent = SENTENCE; pill.leave()
      tell("Typed at your cursor.", "typed")
    },
    async password(me) {
      focus("signin")
      await sleep(350); if (me !== run) return
      note("River doesn't type passwords", "lock")
      tell("River won't start in a password field. It says: River doesn't type passwords.", "nothing")
    },
    async switch(me) {
      listen(); tell("Listening in Notes.")
      if (!(await speak(me, 3, true))) return
      focus("photo"); tell("You moved to another window, still talking.")
      if (!(await speak(me, 3, false))) return
      draft.textContent = ""; copy(SENTENCE)
      note("You switched windows. Text copied", "content_paste")
      tell("You switched windows. Text copied.", "copied")
    },
    async nofield(me) {
      focus("photo")
      listen(); tell("Listening, with no text field in focus.")
      if (!(await speak(me, WORDS.length, false))) return
      copy(SENTENCE)
      note("No text field here. Text copied", "content_paste")
      tell("No text field here. Text copied.", "copied")
    },
    async lock(me) {
      listen(); tell("Listening in Notes.")
      if (!(await speak(me, 4, true))) return
      screen.classList.add("locked")
      draft.textContent = ""; copy(WORDS.slice(0, 4).join(" "))
      note("Stopped: the screen is locked", "lock")
      tell("Stopped: the screen is locked. The text is copied.", "copied")
      await sleep(3400); if (me !== run) return
      screen.classList.remove("locked"); pill.leave("note")
    },
    async esc(me) {
      listen(); tell("Listening in Notes.")
      if (!(await speak(me, 4, true))) return
      escape()
    },
  }

  function escape() {
    run++
    talking = running = false
    draft.textContent = ""; pill.leave("cancel")
    screen.classList.add("escaping")
    setTimeout(() => screen.classList.remove("escaping"), 900)
    tell("Esc. Nothing is typed, nothing is copied, and there's no message.", "nothing")
  }

  async function go(kind, byUser) {
    const me = ++run
    userRun = byUser
    reset()
    running = true
    $$("[data-go]", root).forEach((b) => b.setAttribute("aria-pressed", b.dataset.go === kind))
    await scenes[kind](me)
    if (me === run) running = talking = false
  }

  $$("[data-go]", root).forEach((b) => b.addEventListener("click", () => {
    go(b.dataset.go, true)
    // on a narrow screen the desk is below the choices
    const r = screen.getBoundingClientRect()
    if (r.bottom > innerHeight) screen.scrollIntoView({ block: "center", behavior: R.calm ? "auto" : "smooth" })
  }))
  // a real Esc does here what it does in River
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !running || !talking) return
    const r = screen.getBoundingClientRect()
    if (r.bottom > 0 && r.top < innerHeight) { e.preventDefault(); userRun = true; escape() }
  })

  focus("notes")
  let played = false
  R.watch(screen, (on, ratio) => {
    if (!played && ratio >= 0.6 && !R.calm && !run) { played = true; go("text", false) }
  })
})()
