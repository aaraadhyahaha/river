import { spawn } from "node:child_process"
import { writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from "node:fs"
// pictures go to $OUT/sheets; set OUT to your scratch folder
const DIR = process.env.OUT
if (!DIR) throw new Error("set OUT to a scratch folder")
mkdirSync(`${DIR}/sheets`, { recursive: true })
export const PAGE = new URL("../index.html", import.meta.url).href
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function open({ reduced = false, width = 1200, height = 1150 } = {}) {
  const profile = `${DIR}/profile/p${process.pid}-${Math.random().toString(36).slice(2, 7)}`
  const chrome = spawn("google-chrome-stable", ["--headless=new", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--mute-audio", "--no-first-run",
    "--hide-scrollbars", ...(reduced ? ["--force-prefers-reduced-motion"] : []), `--window-size=${width},${height}`, "about:blank"], { stdio: "ignore" })
  for (let i = 0; i < 100 && !existsSync(`${profile}/DevToolsActivePort`); i++) await sleep(100)
  await sleep(200)
  const port = readFileSync(`${profile}/DevToolsActivePort`, "utf8").split("\n")[0]
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const waiting = new Map(), errors = [], requests = []
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result) }
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
    else if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "))
    else if (m.method === "Log.entryAdded" && ["error", "warning"].includes(m.params.entry.level)) errors.push(m.params.entry.text + " " + (m.params.entry.url || ""))
    else if (m.method === "Network.requestWillBeSent") requests.push(m.params.request.url)
  }
  ws.onclose = () => { for (const [ok] of waiting.values()) ok({}); waiting.clear() }
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })) })
  for (const d of ["Page", "Runtime", "Log", "Network"]) await send(`${d}.enable`)
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false })
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
    return r.result.value
  }
  const go = async (query = "?manual") => {
    await send("Page.navigate", { url: PAGE + query })
    for (let i = 0; i < 100; i++) { await sleep(60); try { if (await evaluate("document.readyState === 'complete' && !!window.stage")) break } catch {} }
    await evaluate("document.fonts.ready.then(() => true)")
    await sleep(150)
  }
  const shot = async (path, clip) => {
    const r = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: clip.scale || 1 } } : {}) })
    writeFileSync(path, Buffer.from(r.data, "base64"))
  }
  const close = async () => { try { await send("Browser.close") } catch {} await sleep(300); chrome.kill(); await sleep(200); rmSync(profile, { recursive: true, force: true }) }
  return { send, evaluate, go, shot, close, errors, requests, DIR }
}

/* In the page: run a script of events on the manual clock and film one indicator into a contact sheet. */
export const FILM = `
window.film = ({ ri, events, frames, light = false, title = "", cols = 4, k = 3, w = 310, h = 74 }) => {
  const S = window.stage, E = S.engine
  const list = events.slice().sort((a, b) => a[0] - b[0])
  let now = 0
  const shots = []
  const doit = (name) => {
    if (name === "press") E.press(); else if (name === "release") E.release(); else if (name === "cancel") E.cancel()
    else if (name.startsWith("play:")) E.play(name.slice(5))
    else if (name.startsWith("sc:")) E.sc = name.slice(3)
    else if (name === "switch") { document.querySelector(".win").style.filter = "brightness(.6)"; E.screen.switch() }
    else eval(name)
  }
  const stepTo = (t) => {
    while (list.length && list[0][0] <= t) { const [at, name] = list.shift(); if (at > now) { S.run(at - now); now = at } doit(name) }
    if (t > now) { S.run(t - now); now = t }
  }
  const cell = document.createElement("canvas"), rows = Math.ceil(frames.length / cols)
  cell.width = w * k; cell.height = h * k
  const sheet = document.createElement("canvas")
  const head = 34, gap = 6
  sheet.width = cols * (w * k + gap) + gap; sheet.height = head + rows * (h * k + gap) + gap
  const s = sheet.getContext("2d")
  s.fillStyle = "#3a1d4d"; s.fillRect(0, 0, sheet.width, sheet.height)
  s.fillStyle = "#fff"; s.font = "600 18px 'SF Pro Text'"; s.textBaseline = "middle"; s.fillText(title, 10, head / 2 + 2)
  frames.forEach((t, i) => {
    stepTo(t)
    const g = cell.getContext("2d")
    g.setTransform(k, 0, 0, k, 0, 0)
    g.fillStyle = light ? "#ffffff" : "#12171a"; g.fillRect(0, 0, w, h)
    g.fillStyle = light ? "#1d1d1f" : "#aeb4bb"; g.font = L.font(8, 400); g.textAlign = "left"; g.textBaseline = "middle"
    g.fillText("Saturday morning is for the garden, before it gets too warm. Call the library", 6, 20)
    g.fillText("about the two books that are due, and ask whether they can be renewed once.", 6, 56)
    S.renderers[ri].draw(g, { x: w / 2, y: h - 14, align: "center" })
    const x = gap + (i % cols) * (w * k + gap), y = head + Math.floor(i / cols) * (h * k + gap)
    s.drawImage(cell, x, y)
    s.fillStyle = "rgba(0,0,0,.75)"; s.fillRect(x, y, 74, 20); s.fillStyle = "#ffd76a"; s.font = "600 13px 'SF Pro Text'"; s.fillText(t + " ms", x + 6, y + 10)
  })
  return sheet.toDataURL("image/png")
}
true`
export const save = (path, dataUrl) => writeFileSync(path, Buffer.from(dataUrl.split(",")[1], "base64"))
