// River's side of it, played: press, hold or tap, tail, wait, text, notes (src/main.rs and riverModel.ts).
// Loudness comes from voices.js or the microphone, through the prototype's own meter. Time is virtual, so it can
// be slowed down or stepped by hand.
;(function () {
  const TAP = 300, TAIL = 220, REPLY = 240, LATE = 580 // ms, as in River and riverModel.ts
  const noteTime = (text) => 1400 + 45 * text.length

  class Engine {
    /** `renderers` hear everything; `screen` is where the words go: speak, commit, clear, target, switch */
    constructor(renderers, screen) {
      this.r = renderers; this.screen = screen
      this.T = 0; this.plan = []; this.d = null; this.note = null; this.nextPiece = 0; this.turn = 0; this.floor = null; this.mic = null
      this.shown = false; this.reason = "done"; this.sc = "normal"
      for (const v of VOICES) {
        const m = Model.meter()
        v.words = v.text.split(" ")
        v.voiced = v.db.reduce((n, db) => n + (m.push(db) > 0.25), 0)
      }
    }
    after(ms, fn, tag = "") { this.plan.push({ at: this.T + ms, fn, tag }) }
    drop(tag) { this.plan = this.plan.filter((p) => p.tag !== tag) }

    press() {
      const d = this.d
      if (d?.phase === "listen") return this.stop()
      if (d) this.finish(true)
      this.note = null; this.drop("note")
      this.r.forEach((r) => r.press())
      if (this.sc === "password") return this.say("lock", "River doesn't type passwords")
      const sc = this.sc
      this.d = { sc, phase: "listen", down: this.T, hands: false, backup: sc === "slowbackup", muted: false, i: 0, voiced: 0, loud: 0,
        voice: VOICES[this.turn++ % VOICES.length], meter: Model.meter(this.floor), text: [], win: this.screen.target() }
      this.screen.clear()
      this.nextPiece = this.T
      this.sync()
    }
    release() {
      const d = this.d
      if (d?.phase !== "listen" || d.hands) return
      if (this.T - d.down < TAP) { d.hands = true; this.sync() } else this.stop()
    }
    stop() {
      const d = this.d
      this.floor = d.meter.floor
      // without a voice there is nothing to wait for: it goes at the key, with no note
      if (d.loud < 8 && !d.muted) { this.d = null; this.screen.clear(); this.reason = "empty"; return this.sync() }
      d.phase = "wait"; d.waitFrom = this.T + TAIL
      if (d.sc === "slow" || d.sc === "slowbackup") this.after(3400, () => this.finish(), "talk")
      else this.after(TAIL + REPLY, () => this.finish(), "talk")
      this.sync()
    }
    finish(quiet) {
      const d = this.d
      if (!d) return
      this.drop("talk"); this.d = null
      if (d.muted) { this.reason = "note"; return this.sync() }
      const text = this.words(d, 0).join(" ")
      this.screen.clear()
      if (d.win !== this.screen.target()) { if (!quiet) return this.say("content_paste", "You switched windows. Text copied") }
      else if (text) this.screen.commit(text)
      this.reason = "done"
      if (!quiet) this.sync()
    }
    cancel() {
      this.drop("talk")
      if (!this.d && !this.shown) return
      this.d = null; this.note = null; this.drop("note"); this.screen.clear()
      this.reason = "cancel"
      this.sync()
    }
    /** a note: said once, then gone */
    say(icon, text, alert = false) {
      this.note = { kind: "note", icon, text, alert }
      this.drop("note")
      this.after(noteTime(text), () => { this.note = null; this.reason = "note"; this.sync() }, "note")
      this.sync()
    }
    fail(icon, text) { this.d = null; this.drop("talk"); this.screen.clear(); this.say(icon, text, true) }

    view() {
      const d = this.d
      if (this.note) return this.note
      if (!d) return null
      if (d.muted) return { kind: "note", icon: "mic_off", text: "The mic is muted", alert: true, holding: d.phase === "listen" }
      if (d.phase === "listen") return { kind: "listen", hands: d.hands, seconds: (this.T - d.down) / 1000, backup: d.backup }
      return { kind: "wait", late: this.T - d.waitFrom >= LATE, backup: d.backup }
    }
    sync() {
      const v = this.view()
      if (v) { this.shown = true; this.r.forEach((r) => r.view(v)) }
      else if (this.shown) { this.shown = false; this.r.forEach((r) => r.leave(this.reason)) }
    }

    hear(d) {
      if (d.sc === "muted") return -Infinity
      if (this.mic) return this.mic.read()
      const quiet = d.voice.noise + Math.sin(d.i * 1.7) * 0.8 + Math.sin(d.i * 0.61) * 0.7
      const age = this.T - d.down
      if (d.sc === "nowords" || (d.sc === "pause" && age > 1900 && age < 4300)) return quiet
      if (d.i < d.voice.db.length) return d.voice.db[d.i++]
      if (d.i++ < d.voice.db.length + 35) return quiet
      d.text.push(...d.voice.words); d.voiced = 0; d.i = 0; d.voice = VOICES[this.turn++ % VOICES.length]
      return quiet
    }
    words(d, lag) {
      const per = this.mic ? 14 : d.voice.voiced / d.voice.words.length
      return [...d.text, ...d.voice.words.slice(0, Math.max(0, Math.round((d.voiced - lag) / per)))]
    }
    piece() {
      const d = this.d
      if (!d || d.phase !== "listen") return
      const level = d.meter.push(this.hear(d)), age = this.T - d.down
      this.r.forEach((r) => r.level(level))
      if (level > 0.25) d.voiced++
      if (level > 0.4) d.loud++
      if (d.sc === "muted" && age > 450) d.muted = true
      if (d.sc === "backup" && age > 1700) d.backup = true
      if (d.sc === "offline" && age > 2200) return this.fail("wifi_off", "No internet. Nothing was typed")
      this.sync()
      if (d.win === this.screen.target() && d.sc !== "nowords") this.screen.speak(this.words(d, 12).join(" "))
    }

    /** move time on: what is planned and the 20 ms pieces in order, then the drawing's own clock */
    advance(ms) {
      const until = this.T + ms
      for (;;) {
        const p = this.plan.length ? this.plan.reduce((a, b) => (b.at < a.at ? b : a)) : null
        const next = this.d?.phase === "listen" ? this.nextPiece : Infinity
        if (p && p.at <= until && p.at <= next) { this.T = Math.max(this.T, p.at); this.plan.splice(this.plan.indexOf(p), 1); p.fn() }
        else if (next <= until) { this.T = Math.max(this.T, next); this.nextPiece += 20; this.piece() }
        else break
      }
      this.T = until
      this.sync() // the timer and "Finishing"
      this.r.forEach((r) => r.step(ms))
    }

    /** the situations on the page, each by name */
    play(name) {
      this.drop("play"); this.cancel()
      this.screen.reset()
      const hold = (ms) => { this.press(); this.after(ms, () => this.release(), "play") }
      const tap = (ms) => { this.press(); this.after(120, () => this.release(), "play"); this.after(ms, () => this.d?.phase === "listen" && this.press(), "play") }
      const run = {
        speak: () => hold(4600),
        pause: () => hold(6200),
        hands: () => tap(7500),
        backup: () => hold(5200),
        slow: () => hold(2800),
        cancel: () => { this.press(); this.after(2400, () => this.cancel(), "play") },
        nowords: () => tap(2400),
        again: () => { hold(1500); this.after(1620, () => this.press(), "play"); this.after(2900, () => this.release(), "play"); this.after(3000, () => this.press(), "play"); this.after(4400, () => this.release(), "play") },
        switch: () => { this.press(); this.after(1600, () => this.screen.switch(), "play"); this.after(3000, () => this.release(), "play") },
        password: () => this.press(),
        muted: () => hold(2600),
        offline: () => hold(4000),
      }
      const sc = { pause: "pause", backup: "backup", slow: "slow", nowords: "nowords", password: "password", muted: "muted", offline: "offline" }[name] || "normal"
      this.turn = 0
      this.after(350, () => { this.sc = sc; run[name](); this.sc = "normal" }, "play")
    }
  }
  window.Engine = Engine
})()
