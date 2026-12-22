// Whose phone is it? Before a match with 3+ players everybody "scans" the other phones once.
// We remember how each phone looks (colors + a small neural fingerprint of the case/cameras) and
// compare every phone the camera finds later. Only the phone itself is used: no faces, no bodies.
const MIN_SIM = 1.0;        // total likeness (0..2) below this = nobody we know
const MIN_MARGIN = 0.05;    // the best match must beat the runner-up by this, otherwise "not sure"
const CLEAR = 0.2;          // so different that one look is enough
export const SCAN_SAMPLES = 8;

export class PhoneBook {
  constructor() { this.sigs = new Map(); }        // player id -> [{ color, shape }]
  has(id) { return (this.sigs.get(id)?.length || 0) >= SCAN_SAMPLES; }
  set(id, list) { this.sigs.set(id, list); }
  scores(sig, ids) {
    const out = {};
    for (const id of ids) if (this.has(id)) out[id] = Math.max(...this.sigs.get(id).map(s => sim(s, sig)));
    return out;
  }
  /** pairs of players whose phones look too much alike to tell apart */
  lookalikes(ids) {
    const known = ids.filter(id => this.has(id)), bad = [];
    for (let i = 0; i < known.length; i++) for (let j = i + 1; j < known.length; j++) {
      const gap = (a, b) => { const A = this.sigs.get(a), B = this.sigs.get(b);
        return avg(A.map((s, k) => Math.max(...A.filter((_, n) => n !== k).map(o => sim(o, s))) - Math.max(...B.map(o => sim(o, s))))); };
      if (Math.min(gap(known[i], known[j]), gap(known[j], known[i])) < 0.1) bad.push([known[i], known[j]]);
    }
    return bad;
  }
}

/** Adds up several looks at the same phone before deciding who it is. */
export class Identity {
  constructor(book) { this.book = book; this.reset(); }
  reset(track = null) { this.track = track; this.avg = {}; this.n = 0; this.id = null; }
  add(sig, track, ids) {
    if (track !== this.track) this.reset(track);
    const s = this.book.scores(sig, ids), now = Object.entries(s).sort((a, b) => b[1] - a[1]);
    // this look clearly shows somebody else (phones crossed in front of each other): start over
    if (this.id && now.length > 1 && now[0][0] !== this.id && now[0][1] - (s[this.id] ?? 0) >= MIN_MARGIN) this.reset(track);
    this.n++;
    const k = Math.max(0.35, 1 / this.n);
    for (const id in s) this.avg[id] = (this.avg[id] ?? s[id]) * (1 - k) + s[id] * k;
    const rank = Object.entries(this.avg).sort((a, b) => b[1] - a[1]);
    const [best, second] = rank;
    const gap = best && second ? best[1] - second[1] : 1;
    if (best && best[1] >= MIN_SIM && gap >= MIN_MARGIN) this.id = this.n >= 2 || (second && gap >= CLEAR) ? best[0] : null;
    else {
      const unknown = ids.filter(id => !this.book.has(id));       // exactly one phone was not scanned: it must be that one
      this.id = this.n >= 2 && unknown.length === 1 && (!best || best[1] < MIN_SIM) ? unknown[0] : null;
    }
    return this.id;
  }
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sim = (a, b) => dot(a.color, b.color) + dot(a.shape, b.shape);

const S = 24, G = 8;
let hc = null;
/** color fingerprint: soft histogram of hue-like values (mostly independent of brightness) + a little brightness */
export function colorSig(src, x, y, w, h) {
  if (!hc) { const c = document.createElement('canvas'); c.width = c.height = S; hc = c.getContext('2d', { willReadFrequently: true }); }
  hc.drawImage(src, x + w * 0.12, y + h * 0.12, w * 0.76, h * 0.76, 0, 0, S, S);   // skip the edges (background)
  const d = hc.getImageData(0, 0, S, S).data, v = new Float32Array(G * G + 6);
  const bin = (t) => Math.min(6.99, Math.max(0, (t * 1.6 + 0.5) * 7));
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], s = r + g + b + 30;
    const a = bin((r - g) / s), c = bin(((r + g) / 2 - b) / s), a0 = a | 0, c0 = c | 0, fa = a - a0, fc = c - c0;
    v[a0 * G + c0] += (1 - fa) * (1 - fc); v[(a0 + 1) * G + c0] += fa * (1 - fc);
    v[a0 * G + c0 + 1] += (1 - fa) * fc; v[(a0 + 1) * G + c0 + 1] += fa * fc;
    const l = Math.min(4.99, (s - 30) / 765 * 5), l0 = l | 0;
    v[G * G + l0] += (1 - l + l0) * 0.6; v[G * G + l0 + 1] += (l - l0) * 0.6;
  }
  let n = 0; for (let i = 0; i < v.length; i++) { v[i] = Math.sqrt(v[i]); n += v[i] * v[i]; }
  n = Math.sqrt(n) || 1;
  return v.map(z => z / n);
}
