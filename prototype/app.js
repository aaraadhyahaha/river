// The stage: plays River's own rules (src/main.rs) with recorded loudness, and moves the pill with model.js.
const $ = (s) => document.querySelector(s), M = Model
const TAP = 300, TAIL = 220, REPLY = 240, QUIET = 30000 // ms; REPLY makes text land 0.46 s after release, as measured
const LATE = 800 // ms after which waiting gets a word
const NOTE = (text) => 1400 + 45 * text.length // ms a note stays
const FADE = 90, RISE = 8

// ---- choices ------------------------------------------------------------------------------------------
const OPTIONS = {
  look: { name: "Level", values: {
    river: ["River", "Recommended. The last second and a half of your voice runs through the pill, so you can see that every word was heard. Silence is a still thread."],
    rest: ["Rest", "Tacet's own mark: the rest between the two lines widens with your voice. Smallest and quietest, but it only shows this moment."],
    meter: ["Meter", "The volume display's bar with a mic. The most familiar, and the easiest to mistake for the volume."] } },
  home: { name: "Home", values: {
    bottom: ["Bottom", "Recommended. Starts at the bottom centre. At a terminal's prompt that is where you write, so it goes to the top there."],
    top: ["Top", "Starts under the menu bar. It moves less with terminals and chats, but sits over browser tabs."] } },
  move: { name: "Moving", values: {
    fade: ["Fade", "Recommended. Leaves one place and appears in the next, so nothing crosses the text you're reading."],
    glide: ["Glide", "Travels across the screen. You can follow it, but it passes over your work."] } },
  wall: { name: "Wallpaper", values: { dark: ["Yours", "The current one."], light: ["Light", "A pale one, to check that it stays readable."] } },
}
const pick = { look: "river", home: "bottom", move: "fade", wall: "dark" }
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.riverPill || "{}"))) if (OPTIONS[k]?.values[v]) pick[k] = v } catch {}

const button = (label, on) => {
  const b = Object.assign(document.createElement("button"), { type: "button", textContent: label })
  b.addEventListener("click", on)
  return b
}
for (const [key, o] of Object.entries(OPTIONS)) {
  const row = Object.assign(document.createElement("div"), { className: "opt" })
  const group = Object.assign(document.createElement("span"), { className: "group" }), says = document.createElement("p")
  group.setAttribute("role", "group"); group.setAttribute("aria-label", o.name)
  for (const [v, [name]] of Object.entries(o.values)) {
    const b = button(name, () => { pick[key] = v; applyChoices() })
    b.dataset.v = v
    group.append(b)
  }
  row.append(Object.assign(document.createElement("span"), { textContent: o.name }), group, says)
  o.sync = () => {
    for (const b of group.children) b.setAttribute("aria-pressed", b.dataset.v === pick[key])
    says.textContent = o.values[pick[key]][1]
  }
  $("#opts").append(row)
}
function applyChoices() {
  Object.values(OPTIONS).forEach((o) => o.sync())
  $("#stage").classList.toggle("light", pick.wall === "light")
  pill.look = pick.look
  if (view) pill.show(view)
  sheet()
  try { localStorage.riverPill = JSON.stringify(pick) } catch {}
}

// ---- time: everything on the stage runs on T, so quarter speed slows all of it --------------------------
let T = 0, plan = []
const after = (ms, fn, tag = "") => plan.push({ at: T + ms, fn, tag })
const drop = (tag) => (plan = plan.filter((p) => p.tag !== tag))

// ---- the screen ----------------------------------------------------------------------------------------
let scale = 1, scene = "terminal", wins = [], focus = null, pointer = null, menu = null, dockOn = false, dockPinned = false
const stage = $("#stage")
const toStage = (r) => { const s = stage.getBoundingClientRect(); return { x: (r.left - s.left) / scale, y: (r.top - s.top) / scale, w: r.width / scale, h: r.height / scale } }
function fit() { scale = $("#frame").clientWidth / 1536; stage.style.transform = `scale(${scale})`; sheetDraw() }

function setScene(name) {
  if (dictation) cancel()
  scene = name
  wins = SCENES[name].wins.map(([kind, rect]) => new Win(kind, rect))
  $("#wins").replaceChildren(...wins.map((w) => w.el))
  setFocus(wins[0] || null)
  for (const b of $("#scene").children) b.setAttribute("aria-pressed", b.dataset.v === name)
}
function setFocus(w) {
  focus = w
  wins.forEach((x) => x.el.classList.toggle("on", x === w))
  $("#app").textContent = w?.app || "Files"
}
for (const [v, s] of Object.entries(SCENES)) { const b = button(s.name, () => setScene(v)); b.dataset.v = v; $("#scene").append(b) }

const ICONS = ["org.gnome.Nautilus", "google-chrome", "firefox", "zen", "org.gnome.clocks", "continuum", "vaultite", "todoist", "kitty", "folder-downloads", "user-trash"]
$("#dock").append(...ICONS.map((n) => Object.assign(new Image(), { src: `icons/${n}.svg`, alt: "", draggable: false })))
const inset = () => (dockOn ? 66 : 0)

const ITEMS = ["Copy", "Paste", "Select All", "", "Look Up"]
$("#menu").append(...ITEMS.map((t) => (t ? Object.assign(document.createElement("div"), { textContent: t }) : document.createElement("hr"))))
function openMenu(x, y) {
  menu = { x: Math.min(x, 1536 - 214), y: Math.min(y, 864 - 121), w: 210, h: 117 }
  Object.assign($("#menu").style, { left: `${menu.x}px`, top: `${menu.y}px` })
  $("#menu").hidden = false
}
const closeMenu = () => { menu = null; $("#menu").hidden = true }
const flash = (id, ms) => { drop(id); $(id).hidden = false; after(ms, () => ($(id).hidden = true), id) }

const DO = {
  osd: () => flash("#osd", 1600),
  toast: () => flash("#toast", 5000),
  menu: () => { const p = place && shown ? place : M.spots({ w: 1536, h: 864 }, 168, inset())[pick.home]; openMenu(p.x + p.w / 2 - 60, p.y - 40) },
  dock: (b) => { dockPinned = !dockPinned; b.setAttribute("aria-pressed", dockPinned) },
}
document.querySelectorAll("[data-do]").forEach((b) => b.addEventListener("click", () => DO[b.dataset.do](b)))

stage.addEventListener("pointermove", (e) => { const p = toStage({ left: e.clientX, top: e.clientY, width: 0, height: 0 }); pointer = p })
stage.addEventListener("pointerleave", () => (pointer = null))
stage.addEventListener("contextmenu", (e) => { e.preventDefault(); const p = toStage({ left: e.clientX, top: e.clientY, width: 0, height: 0 }); openMenu(p.x, p.y) })
stage.addEventListener("pointerdown", (e) => {
  if (e.button) return
  if (menu) return closeMenu()
  const w = wins.find((x) => x.el.contains(e.target))
  if (!w) return
  setFocus(w)
  const line = e.target.closest("[data-line]")
  if (line && !(dictation && dictation.win === w)) w.put(line)
})

// ---- the pill ------------------------------------------------------------------------------------------
const pill = new Pill(pick.look)
stage.append(pill.el)
let view = null, shown = false, moving = false, spot = "", place = null, movedAt = 0

/** what must not be covered, in screen px */
function things() {
  const t = []
  if (focus) t.push(...M.writing(focus.rect, toStage(focus.caret.getBoundingClientRect())))
  if (menu) t.push({ kind: "menu", ...menu })
  if (!$("#toast").hidden) t.push({ kind: "toast", x: 1164, y: 36, w: 360, h: $("#toast").offsetHeight })
  if (!$("#osd").hidden) t.push({ kind: "osd", x: 643, y: 864 - inset() - 142, w: 250, h: 42 })
  if (pointer) t.push({ kind: "pointer", x: pointer.x, y: pointer.y, w: 1, h: 1 })
  return t
}

let last = null // the latest scores, for "Show what it avoids"
function decide(now) {
  const places = M.spots({ w: 1536, h: 864 }, pill.el.offsetWidth, inset()), t = things()
  const r = M.place({ now, since: T - movedAt, home: pick.home, places, things: t })
  last = { places, things: t, costs: r.costs, spot: r.spot }
  return [r.spot, places[r.spot]]
}
function put(p) { place = p; pill.el.style.left = `${p.x}px`; pill.el.style.top = `${p.y}px` }
function step(dx, dy) { // where a move starts from, without a transition
  pill.el.style.transition = "none"
  pill.el.style.translate = `${dx}px ${dy}px`
  void pill.el.offsetWidth
  pill.el.style.transition = ""
}
function arrive(s, p) {
  spot = s; movedAt = T; put(p)
  pill.el.classList.remove("glide")
  step(0, s.startsWith("top") ? -RISE : RISE)
  pill.el.classList.add("up")
  pill.el.style.translate = "0 0"
}
function glide(p) {
  const at = toStage(pill.el.getBoundingClientRect())
  put(p); step(at.x - p.x, at.y - p.y)
  pill.el.classList.add("glide")
  pill.el.style.translate = "0 0"
}
function show(v) {
  view = v
  pill.show(v)
  drop("leave")
  if (shown) return follow()
  shown = true; moving = false; drop("move")
  arrive(...decide(""))
}
function hide() { // it fades with what it last showed
  if (!shown) return
  shown = moving = false; view = null; drop("move"); drop("leave")
  pill.el.classList.remove("up", "glide")
}
/** a note: said once, then gone */
function note(icon, text, alert = false, stay = NOTE(text)) {
  show({ kind: "note", icon, text, alert })
  if (stay) after(stay, hide, "leave")
}
/** each frame: keep the pill clear of everything */
function follow() {
  if (!shown || moving) return
  const [s, p] = decide(spot)
  if (s === spot) {
    if (p.y !== place.y) glide(p) // it rides up with the dock
    else if (p.x !== place.x || p.w !== place.w) put(p) // its words changed: one step
    return
  }
  if (pick.move === "glide") { spot = s; movedAt = T; return glide(p) }
  moving = true
  pill.el.classList.remove("up", "glide")
  after(FADE, () => { moving = false; arrive(...decide("")) }, "move")
}

// ---- the voice -----------------------------------------------------------------------------------------
let floor = null, mic = null
for (const v of VOICES) { // how much of it is voiced, to spread its words over
  const m = M.meter()
  v.words = v.text.split(" ")
  v.voiced = v.db.reduce((n, db) => n + (m.push(db) > 0.25), 0)
}
let turn = 0
function hear(d) {
  if (d.sc === "muted") return -Infinity
  if (mic) return mic.read()
  const quiet = d.voice.noise + Math.sin(d.i * 1.7) * 0.8 + Math.sin(d.i * 0.61) * 0.7
  if (d.sc === "nowords" || d.sc === "quiet") { d.i++; return quiet }
  if (d.i < d.voice.db.length) return d.voice.db[d.i++]
  if (d.i++ < d.voice.db.length + 40) return quiet
  d.text.push(...d.voice.words); d.voiced = 0; d.i = 0; d.voice = VOICES[++turn % VOICES.length]
  return quiet
}
const spoken = (d, lag = 12) => { // lag: live words come about a quarter second late
  const per = mic ? 14 : d.voice.voiced / d.voice.words.length
  return [...d.text, ...d.voice.words.slice(0, Math.max(0, Math.round((d.voiced - lag) / per)))]
}

// ---- dictation: press, release, tail, waiting, done, as in src/main.rs -----------------------------------
let dictation = null, sc = "normal", nextPiece = 0

function press() {
  const d = dictation
  if (d?.phase === "listen") return stop()
  if (d) finish()
  if (sc === "password") return note("lock", "River doesn't type passwords")
  pill.clear()
  dictation = { sc, win: focus, line: focus?.caret.parentNode, phase: "listen", down: T, hands: false, backup: sc === "slow", heard: T, i: 0, voiced: 0, text: [],
    voice: VOICES[turn++ % VOICES.length], meter: M.meter(floor), pieces: 0 }
  nextPiece = T
  listen()
}
function release() {
  const d = dictation
  if (d?.phase !== "listen" || d.hands) return
  if (T - d.down < TAP) { d.hands = true; listen() } else stop()
}
function listen() {
  const d = dictation, speed = d.sc === "quiet" ? 8 : 1
  if (d.muted) return
  show({ kind: "listen", hands: d.hands, seconds: ((T - d.down) * speed) / 1000, backup: d.backup, waiting: d.phase === "wait", late: d.late })
}
function stop() {
  const d = dictation
  d.phase = "tail"
  after(TAIL, () => {
    d.phase = "wait"
    floor = d.meter.floor
    if (!d.muted) listen()
    if (d.sc !== "slow") return after(REPLY, finish, "talk")
    after(LATE - TAIL, () => { d.late = true; listen() }, "talk")
    after(3400, finish, "talk")
  }, "talk")
}
function end() { drop("talk"); dictation?.win?.clear(); dictation = null }
function cancel() { if (dictation) { end(); hide() } }

function finish() {
  const d = dictation
  if (!d) return
  if (d.muted) { end(); return after(900, hide, "leave") }
  const all = !mic && d.i > d.voice.db.length - 25
  const text = (all ? [...d.text, ...d.voice.words] : spoken(d, 0)).join(" ")
  const line = d.line
  end()
  if (!text || d.sc === "nowords") return note("mic", "No words heard")
  if (d.win !== focus) return note("content_paste", "You switched windows. Text copied")
  if (!d.win) return note("content_paste", "No text field here. Text copied")
  if (d.win.caret.parentNode === line) d.win.commit(text)
  hide()
}
function fail(text, icon = "wifi_off") { end(); note(icon, text, true) }

function piece() {
  const d = dictation
  if (!d || d.phase === "wait") return
  const level = d.meter.push(hear(d)), age = T - d.down
  pill.push(level, T)
  if (level > 0.25) { d.voiced++; d.heard = T }
  if (d.phase !== "listen") return
  if (d.sc === "muted" && age > 300 && !d.muted) { d.muted = true; return note("mic_off", "The mic is muted", true, 0) }
  if (d.sc === "backup" && age > 1500) d.backup = true
  if (d.sc === "offline" && age > 1500) return fail("No internet. Nothing was typed")
  if (d.sc === "partial" && age > 3500) return fail("Connection lost. First part copied")
  if (d.sc === "quiet" && age > QUIET / 8) { end(); return note("stop_circle", "Stopped after 30 quiet seconds") }
  listen()
  if (d.win && d.win === focus && !["nowords", "quiet"].includes(d.sc)) d.win.speak(spoken(d).join(" "))
}

// ---- situations ----------------------------------------------------------------------------------------
const hold = (ms) => () => { press(); after(ms, release, "play") }
const tap = (ms) => () => { press(); after(120, release, "play"); if (ms) after(ms, () => dictation?.phase === "listen" && stop(), "play") }
const PLAYS = {
  normal: ["Hold and speak", hold(6300)],
  hands: ["Tap for hands-free", tap(9000)],
  backup: ["Deepgram takes over", hold(6000)],
  slow: ["Slow to finish", hold(4500)],
  switch: ["You switch windows", () => { press(); after(2600, () => setFocus(wins[1]), "play"); after(5000, release, "play") }, "both"],
  nofield: ["No text field", hold(3500), "desktop"],
  password: ["Password field", press],
  muted: ["Muted mic", hold(2600)],
  offline: ["No internet", hold(4000)],
  partial: ["Connection lost midway", hold(5000)],
  nowords: ["Nothing said", hold(2200)],
  quiet: ["30 quiet seconds (sped up)", tap()],
}
for (const [key, [name, run, needs]] of Object.entries(PLAYS))
  $("#plays").append(button(name, () => {
    drop("play"); cancel(); hide()
    if (needs || !wins.length) setScene(needs || "terminal")
    if (key === "switch") setFocus(wins[0])
    if (key === "normal" || key === "backup") turn = 0
    if (!document.fullscreenElement) $("#frame").scrollIntoView({ block: "nearest", behavior: "smooth" })
    after(250, () => { sc = key; run(); sc = "normal" }, "play")
  }))

// ---- keys ----------------------------------------------------------------------------------------------
const byHand = (down) => { if (down) { drop("play"); press() } else release() }
addEventListener("keydown", (e) => {
  if (e.key === "Escape" || e.key === "x") { closeMenu(); drop("play"); return cancel() }
  if (e.code !== "Space" || e.ctrlKey || e.metaKey) return
  const a = document.activeElement
  if (a !== $("#talk") && a?.matches("button:focus-visible,input:focus-visible")) return
  e.preventDefault()
  if (!e.repeat) { spaceDown = true; byHand(true) }
})
let spaceDown = false
addEventListener("keyup", (e) => { if (e.code === "Space" && spaceDown) { e.preventDefault(); spaceDown = false; byHand(false) } })
addEventListener("blur", () => { if (spaceDown) { spaceDown = false; byHand(false) } })
$("#talk").addEventListener("pointerdown", (e) => { if (!e.button) { $("#talk").setPointerCapture(e.pointerId); byHand(true) } })
for (const n of ["pointerup", "pointercancel"]) $("#talk").addEventListener(n, () => byHand(false))
// after a click the button keeps the focus, and Space has to talk again
document.addEventListener("click", (e) => { if (e.detail) document.activeElement?.blur?.() })
$("#full").addEventListener("click", () => $("#frame").requestFullscreen())
$("#slow").addEventListener("change", (e) => stage.style.setProperty("--slow", e.target.checked ? 4 : 1))
$("#show").addEventListener("change", (e) => ($("#seen").hidden = !e.target.checked))
$("#copy").addEventListener("click", async () => {
  const text = Object.keys(OPTIONS).filter((k) => k !== "wall").map((k) => `${OPTIONS[k].name}: ${OPTIONS[k].values[pick[k]][0]}`).join(", ")
  try { await navigator.clipboard.writeText(text); $("#copied").textContent = `Copied: ${text}` } catch { $("#copied").textContent = text }
})

$("#mic").addEventListener("click", async () => {
  if (mic) { mic.close(); mic = null; floor = null }
  else try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    const ctx = new AudioContext(), a = ctx.createAnalyser(), b = new Float32Array(a.fftSize = 1024)
    ctx.createMediaStreamSource(s).connect(a)
    floor = null
    mic = { close: () => { s.getTracks().forEach((t) => t.stop()); ctx.close() },
      read: () => { a.getFloatTimeDomainData(b); const m = b.reduce((x, y) => x + y) / b.length; const p = b.reduce((x, y) => x + (y - m) ** 2, 0) / b.length; return p ? 10 * Math.log10(p) : -Infinity } }
  } catch { $("#micnote").textContent = "Chrome didn't get the microphone. Allow it for this page and try again."; return }
  $("#mic").setAttribute("aria-pressed", !!mic)
  $("#micnote").textContent = mic ? "Hold Space and speak. Only the loudness is read, on this page; nothing is recorded or sent, and the words are samples." : "The pill now follows the loudness of your own bench recordings, fan included."
})

// ---- every state ---------------------------------------------------------------------------------------
const STATES = [
  [{ kind: "listen" }, "Listening. No engine name, because everything is normal"],
  [{ kind: "listen", hands: true, seconds: 12 }, "Hands-free. The time says it keeps going without the key"],
  [{ kind: "listen", quiet: true }, "Listening, nobody speaking. Fan noise stays flat"],
  [{ kind: "listen", backup: true }, "Deepgram has taken over"],
  [{ kind: "listen", backup: true, hands: true, seconds: 74 }, "Deepgram, hands-free"],
  [{ kind: "listen", waiting: true }, "Key released, text on its way (about half a second)"],
  [{ kind: "listen", waiting: true, late: true, backup: true }, "Still waiting after 0.8 s"],
  [{ kind: "note", icon: "content_paste", text: "You switched windows. Text copied" }, "The text is on the clipboard"],
  [{ kind: "note", icon: "content_paste", text: "No text field here. Text copied" }, "Nothing to type into"],
  [{ kind: "note", icon: "lock", text: "River doesn't type passwords" }, "In a password field"],
  [{ kind: "note", icon: "mic", text: "No words heard" }, "New: today this is only in the log"],
  [{ kind: "note", icon: "stop_circle", text: "Stopped after 30 quiet seconds" }, "A forgotten hands-free session"],
  [{ kind: "note", icon: "mic_off", text: "The mic is muted", alert: true }, "While you hold the key, not after"],
  [{ kind: "note", icon: "wifi_off", text: "No internet. Nothing was typed", alert: true }, "Words were lost, so it takes the warning colour"],
  [{ kind: "note", icon: "wifi_off", text: "Connection lost. First part copied", alert: true }, "Some words were lost"],
]
let specimens = []
const frozen = (() => { const m = M.meter(); return VOICES[2].db.slice(0, 178).map((db) => m.push(db)) })()
function sheet() {
  specimens = STATES.map(([v, caption]) => {
    const p = new Pill(pick.look), f = document.createElement("figure"), s = document.createElement("div")
    s.className = "spot"; p.show(v); p.text.classList.remove("in"); s.append(p.el)
    p.levels = v.quiet ? [0] : frozen
    f.append(s, Object.assign(document.createElement("figcaption"), { textContent: caption }))
    return [p, f]
  })
  $("#sheet").replaceChildren(...specimens.map(([, f]) => f))
  sheetDraw()
}
const sheetDraw = () => specimens.forEach(([p]) => p.draw(0, devicePixelRatio))

// ---- the clock -----------------------------------------------------------------------------------------
let seenKey = ""
function drawSeen() {
  if ($("#seen").hidden) return
  decide(spot)
  const box = (r, cls, text) => `<div class="${cls}" style="left:${r.x}px;top:${r.y}px;width:${Math.max(r.w, 8)}px;height:${Math.max(r.h, 8)}px">${text}</div>`
  const html = last.things.map((t) => box(t, "thing", t.kind === "pointer" ? "" : { text: "where you write", menu: "menu", toast: "notification", osd: "volume" }[t.kind])).join("") +
    Object.entries(last.places).map(([k, p]) => (shown && k === spot ? "" : box(p, "place", last.costs[k] ? `${k}: blocked` : k))).join("")
  if (html !== seenKey) $("#seen").innerHTML = seenKey = html
}
let before = performance.now()
function frame(now) {
  const dt = Math.min(100, now - before) * ($("#slow").checked ? 0.25 : 1)
  before = now
  const until = T + dt
  // timers and pieces in order, so a slow frame changes nothing
  for (;;) {
    const p = plan.length ? plan.reduce((a, b) => (b.at < a.at ? b : a)) : null
    const nextP = dictation && dictation.phase !== "wait" ? nextPiece : Infinity
    if (p && p.at <= until && p.at <= nextP) { T = Math.max(T, p.at); plan.splice(plan.indexOf(p), 1); p.fn() }
    else if (nextP <= until) { T = Math.max(T, nextP); nextPiece += 20; piece() }
    else break
  }
  T = until
  const near = pointer && (pointer.y > 856 || (dockOn && pointer.y > 790 && pointer.x > 460 && pointer.x < 1076))
  dockOn = dockPinned || !wins.length || !!near
  $("#dock").classList.toggle("away", !dockOn)
  $("#osd").style.top = `${864 - inset() - 142}px`
  follow()
  pill.draw(T, scale * devicePixelRatio)
  drawSeen()
  requestAnimationFrame(frame)
}
const tick = () => ($("#clock").textContent = new Date().toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", ""))
tick(); setInterval(tick, 5000)
addEventListener("resize", fit)
document.addEventListener("fullscreenchange", fit)
setScene("terminal")
applyChoices()
fit()
document.fonts.ready.then(sheetDraw)
requestAnimationFrame(frame)
