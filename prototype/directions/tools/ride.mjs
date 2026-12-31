import { open, FILM, save } from "./cdp.mjs"
const c=await open(), P=[0,"press"], rg=(a,b,n)=>Array.from({length:n},(_,i)=>Math.round(a+(b-a)*i/(n-1)))
const S={backup:{events:[[0,"sc:backup"],P],frames:[1700,1760,1820,1880,1950,2050,...rg(2200,4300,10)]},
slow:{events:[[0,"sc:slow"],P,[1800,"release"]],frames:[1850,2100,2580,2660,2720,2800,2900,3000,...rg(3200,4800,5),5220,5270,5320]},
hands:{events:[P,[100,"release"]],frames:[60,120,180,260,400,...rg(900,3900,7)]},
both:{events:[[0,"sc:backup"],P,[100,"release"],[3000,"press"]],frames:[1600,1760,1840,1950,2300,2900,3100,3440,3480,3510,3540,3580]},
cancel:{events:[[0,"sc:backup"],P,[2800,"cancel"]],frames:[2790,2817,2840,2870,2900,2930,2960,3000]}}
for(const l of process.argv.includes("light")?[1]:[0])for(const n in S){await c.go("?manual"+(l?"&light":""));await c.evaluate(FILM);if(process.argv.includes("reduced"))await c.evaluate("stage.setReduced(true)");save(`${c.DIR}/sheets/ride-${n}.png`,await c.evaluate(`film(${JSON.stringify({ri:0,light:!!l,title:n,...S[n]})})`))}
console.log(c.errors);await c.close()
