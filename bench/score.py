"""Scores results/*.json. Punctuation, capitals and number style don't count; spoken.json holds what was really said where it differs."""
import json, os, re, statistics as st, sys
H = os.path.dirname(os.path.abspath(__file__)); idx = json.load(open(H + "/recordings/index.json"))
fix = json.load(open(H + "/results/spoken.json")) if os.path.exists(H + "/results/spoken.json") else {}
W = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())}
RULES = [(r"half past (?:four|4(?::00)?)|4:30(?: ?p\.?m\.?)?|four thirty", "4h30"), (r"quarter to nine|8:45|quarter to 9(?::00)?", "8h45"), (r"eight fifteen|0?8:15(?: ?a\.?m\.?)?", "8h15"),
         (r"(?:the )?ninth of january|(?:the )?9th of january|january (?:9th|9|ninth)|9 january", "jan9"),
         (r"three hundred (?:and )?forty|340", "n340"), (r"three hundred to (?:forty|40)|300 to 40", "n340"), (r"milliseconds|ms\b", "ms"), (r"ninety", "90"), (r"colour", "color"), (r"\b(what|there)'s\b", r"\1 is"), (r"\b300\b", "three hundred"), (r"\b40\b", "forty"), (r"i've", "i have"), (r"i'm", "i am"), (r"\bjason\b", "json-wrong")]
def norm(t):
    t = t.lower().replace("’", "'").replace("-", " ")
    for a, b in RULES: t = re.sub(a, b, t)
    return [str(W.get(w, w)) for w in re.findall(r"[a-z0-9']+", t)]
def align(r, h):
    d = [[(i + j) if 0 in (i, j) else 0 for j in range(len(h) + 1)] for i in range(len(r) + 1)]
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1): d[i][j] = min(d[i-1][j-1] + (r[i-1] != h[j-1]), d[i-1][j] + 1, d[i][j-1] + 1)
    i, j, e = len(r), len(h), []
    while i or j:
        if i and j and d[i][j] == d[i-1][j-1] + (r[i-1] != h[j-1]):
            if r[i-1] != h[j-1]: e.append(f"{r[i-1]}→{h[j-1]}")
            i, j = i - 1, j - 1
        elif i and d[i][j] == d[i-1][j] + 1: e.append(f"-{r[i-1]}"); i -= 1
        else: e.append(f"+{h[j-1]}"); j -= 1
    return e[::-1]
show = "-v" in sys.argv
for f in sorted(os.listdir(H + "/results")):
    if f == "spoken.json": continue
    res = json.load(open(f"{H}/results/{f}")); tot = {}
    if show: print("==", f)
    low = {n[-2:] for n in idx if n.startswith("low")}
    for n in sorted(idx, reverse=True):
        r = res[n]
        if "text" not in r: print(f, n, r); continue
        ref = norm(fix.get(n, idx[n]["text"])); e = align(ref, norm(r["text"]))
        for g in [n[:3]] + (["same"] if n.startswith("now") and n[-2:] in low else []):
            a = tot.setdefault(g, [0, 0, 0, 0]); a[0] += len(e); a[1] += len(ref); a[2] += not e; a[3] += 1
        if show and e: print("  ", n, " ".join(e))
    fin = sorted(r["final"] for r in res.values() if "final" in r); first = st.median(r["first"] for r in res.values() if "first" in r)
    pc = lambda g: f"{100 * tot[g][0] / tot[g][1]:4.1f}% ({tot[g][2]}/{tot[g][3]} perfect)"
    print(f"{f[:-5]:16} at 100% {pc('now')} | same ten at 100% {pc('same')} | at 46% {pc('low')} | final median {st.median(fin)*1e3:.0f} ms, slowest {fin[-1]*1e3:.0f} | first words {first:.1f} s | retried {sum(r.get('attempts', 1) > 1 for r in res.values())}")
