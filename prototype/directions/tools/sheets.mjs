import { open, FILM, save } from "./cdp.mjs"
const arg = process.argv.slice(2)
const range = (a, b, n) => Array.from({ length: n }, (_, i) => Math.round(a + ((b - a) * i) / (n - 1)))
const P = [0, "press"]
export const SCENES = {
  arrive: { events: [P], frames: [0, 17, 34, 50, 67, 100, 133, 167, 200, 250, 300, 400] },
  speech: { events: [P], frames: range(600, 3900, 16) },
  pause: { events: [[0, "sc:pause"], P], frames: [1700, 1900, 2000, 2100, 2200, 2400, 2700, 3200, 3700, 4350, 4450, 4700] },
  release: { events: [P, [2600, "release"]], frames: [2590, 2617, 2650, 2700, 2750, 2830, 2900, 3000, 3050, 3067, 3100, 3130, 3160, 3200, 3240, 3300] },
  cancel: { events: [P, [2400, "cancel"]], frames: [2390, 2417, 2434, 2460, 2500, 2540, 2580, 2620, 2660, 2700, 2760, 2850] },
  empty: { events: [[0, "sc:nowords"], P, [100, "release"], [2000, "press"]], frames: [500, 1200, 1900, 1995, 2017, 2050, 2100, 2150, 2200, 2250, 2300, 2400] },
  note: { events: [P, [1800, "switch"], [2000, "release"]], frames: [2000, 2100, 2440, 2477, 2500, 2530, 2560, 2600, 2700, 3000, 5300, 5450] },
  alert: { events: [[0, "sc:offline"], P], frames: [2000, 2180, 2217, 2250, 2284, 2320, 2400, 2700] },
  muted: { events: [[0, "sc:muted"], P], frames: [0, 200, 440, 480, 520, 560, 650, 900] },
  hands: { events: [P, [100, "release"]], frames: [0, 90, 117, 140, 180, 240, 500, 1500, 3000, 4000, 6000, 7000] },
  backup: { events: [[0, "sc:backup"], P], frames: [1600, 1720, 1780, 1850, 1950, 2100, 2400, 3200] },
  slow: { events: [[0, "sc:slow"], P, [1800, "release"]], frames: [1790, 1850, 2000, 2200, 2400, 2580, 2650, 2800, 3400, 4200, 5200, 5300] },
  again: { events: [P, [1200, "release"], [1300, "press"], [2400, "release"], [2460, "press"]], frames: [1190, 1217, 1280, 1300, 1317, 1350, 1400, 1500, 2420, 2460, 2500, 2600] },
  interrupt: { events: [P, [1500, "release"], [1980, "press"]], frames: [1940, 1960, 1975, 1980, 1997, 2014, 2030, 2060, 2100, 2150, 2250, 2400] },
  password: { events: [[0, "sc:password"], P], frames: [0, 17, 50, 100, 200, 400, 1600, 2900] },
}
const names = ["meander", "press", "current"]
if (import.meta.url === `file://${process.argv[1]}`) {
  const which = (arg[0] || "meander,press").split(",")
  const scenes = arg[1] && arg[1] !== "all" ? arg[1].split(",") : Object.keys(SCENES)
  const light = arg.includes("light"), reduced = arg.includes("reduced")
  const c = await open({ reduced })
  for (const n of which) for (const sc of scenes) {
    await c.go("?manual" + (light ? "&light" : ""))
    await c.evaluate(FILM)
    const url = await c.evaluate(`film(${JSON.stringify({ ri: names.indexOf(n), ...SCENES[sc], light, title: `${n}: ${sc}${light ? " (light)" : ""}${reduced ? " (reduced motion)" : ""}` })})`)
    save(`${c.DIR}/sheets/${n}-${sc}${light ? "-light" : ""}${reduced ? "-reduced" : ""}.png`, url)
  }
  console.log("errors:", c.errors)
  console.log("non-file requests:", c.requests.filter((u) => !u.startsWith("file:") && !u.startsWith("data:") && u !== "about:blank"))
  await c.close()
}
