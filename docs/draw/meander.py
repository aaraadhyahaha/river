"""A river that really meanders: bends grow by curvature (Howard and Knutson, 1984) and are cut off when they touch."""
import numpy as np
def resample(p, ds):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, s[-1], max(8, int(s[-1] / ds)))
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
def smooth(a, k):
    w = np.hanning(2 * k + 3)[1:-1]; w /= w.sum()
    return np.convolve(np.pad(a, k, mode="edge"), w, "valid")
def run(length, steps, seed, W=11.0, rate=.9, ds=5.0, keep=100, start=-160, valley=90, cf=5.0):
    r = np.random.default_rng(seed)
    x = np.arange(start, length, ds); y = smooth(r.normal(0, 14, len(x)), 6)
    p = np.c_[x, y]; lines, lakes = [], []
    for step in range(steps):
        p = resample(p, ds)
        d = np.gradient(p, axis=0); dd = np.gradient(d, axis=0); L = np.hypot(*d.T)
        c = smooth((d[:, 0] * dd[:, 1] - d[:, 1] * dd[:, 0]) / L ** 3, 3)
        r0 = np.clip(c * W, -.5, .5)
        G = np.exp(-np.arange(0, 40) * ds / (W * cf))
        r1 = -r0 + 2.5 * np.convolve(r0, G)[:len(r0)] / G.sum()
        edge = np.minimum(1, np.minimum(np.arange(len(p)), np.arange(len(p))[::-1]) / 24)
        nrm = np.c_[-d[:, 1], d[:, 0]] / L[:, None]
        p = p - nrm * (r1 * rate * W * edge * .35)[:, None]
        far = np.abs(p[:, 1]) - valley
        p[:, 1] -= np.sign(p[:, 1]) * np.maximum(0, far) * .035
        i = 0
        while i < len(p) - 12:
            q = np.hypot(*(p[i + 10:] - p[i]).T); hit = np.flatnonzero(q < W * 1.15)
            if len(hit):
                j = i + 10 + hit[-1]; lakes.append((step, p[i:j + 1].copy())); p = np.r_[p[:i + 1], p[j:]]
            i += 1
        if step % keep == 0: lines.append((step, p.copy()))
    return lines, lakes, p
