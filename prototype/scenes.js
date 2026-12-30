// Stand-in windows for the stage: a terminal, a document, both, or an empty desktop. All text here is made up.
;(function () {
  const H = (html) => Object.assign(document.createElement("div"), { innerHTML: html })
  const TERM = `<div class="dim">~/Projects/notes main</div><div>$ cargo test --release</div>
<div>running 14 tests</div><div class="ok">test sync::keeps_order ... ok</div><div class="ok">test sync::skips_empty ... ok</div><div class="ok">test store::saves_once ... ok</div>
<div>&nbsp;</div><div>test result: ok. 14 passed; 0 failed; finished in 0.42s</div><div>&nbsp;</div><div>● The tests pass. The slow start came from reading the index twice,</div><div>&nbsp;&nbsp;so I kept the first read and dropped the second.</div>
<div class="ask"><span class="dim">&gt; </span><span class="line" data-line></span></div><div class="foot">notes · main</div>`
  const DOC = `<div class="top">Untitled document</div><div class="page"><h3>Weekend plan</h3>
<p class="line" data-line>Saturday morning is for the garden, before it gets too warm.</p><p class="line" data-line></p>
<p class="line" data-line>Call the library about the two books that are due.</p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p><p class="line" data-line></p></div>`
  const FULL = { x: 12, y: 40, w: 1512, h: 812 }
  const LEFT = { x: 12, y: 40, w: 750, h: 812 }, RIGHT = { x: 774, y: 40, w: 750, h: 812 }

  const SCENES = {
    terminal: { name: "Terminal", wins: [["term", FULL]] },
    document: { name: "Document", wins: [["doc", FULL]] },
    both: { name: "Side by side", wins: [["term", LEFT], ["doc", RIGHT]] },
    desktop: { name: "Empty desktop", wins: [] },
  }

  class Win {
    constructor(kind, rect) {
      this.kind = kind; this.rect = rect; this.app = kind === "term" ? "kitty" : "Chrome"
      this.el = H(kind === "term" ? TERM : DOC)
      this.el.className = `win ${kind}`
      Object.assign(this.el.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` })
      this.caret = Object.assign(document.createElement("span"), { className: "caret" })
      this.live = Object.assign(document.createElement("span"), { className: "live" })
      const lines = [...this.el.querySelectorAll("[data-line]")]
      this.put(lines[Math.min(3, lines.length - 1)])
    }
    put(line) { line.append(this.live, this.caret) }
    /** the text being spoken, underlined at the caret */
    speak(text) { this.live.textContent = text && this.gap() + text }
    commit(text) {
      this.live.textContent = ""
      this.live.before(this.gap() + text)
    }
    gap() { const t = this.live.previousSibling; return t && /\S$/.test(t.textContent) ? " " : "" }
    clear() { this.live.textContent = "" }
  }
  Object.assign(globalThis, { SCENES, Win })
})()
