// Finds the opponent's PHONE in the camera picture. Only a phone can be hit: no faces, no bodies.
//
// A phone 3 m away is only ~50 px wide, far too small for the model when it gets the whole picture.
// So we feed it a full-resolution crop around the crosshair (the only place a shot can land).
// The crop size cycles until a phone is found, then follows that phone.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

const IN = 320;                      // model input size; always the same (changing sizes can crash the model)
const SCAN = [0.125, 0.22, 0.4];     // crop sizes to try, as a part of the picture width: far, middle, near
const SURE = 0.35;                   // one look is enough
const MAYBE = 0.25;                  // needs a second look in the same place
const HOLD = 0.2;                    // enough to keep following a phone we already found
const KEEP_MS = 350;                 // forget the phone this long after it was last seen
const PAD = 0.25;                    // hit area = phone box + this part of its long side

export class Detector {
  constructor(video) {
    this.video = video; this.ready = false; this.failed = false;
    this.phone = null;               // { x0,y0,x1,y1 (0..1 of the video), score, seen }
    this._maybe = null; this._scan = 0; this._busy = false; this._id = 0; this._errors = 0;
    this.interval = 60; this.lastRun = 0; this.cost = 0;
    this.input = document.createElement('canvas'); this.input.width = this.input.height = IN;
    this.ctx = this.input.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingQuality = 'high';
  }

  init() {
    return new Promise((resolve) => {
      const done = (ok) => { clearTimeout(timer); this.ready = ok; this.failed = !ok; resolve(ok); };
      const timer = setTimeout(() => done(false), 60000);
      try {
        this.worker = new Worker(new URL('./detectWorker.js', import.meta.url));
        this.worker.onerror = (e) => { console.error('detector worker', e.message); if (!this.ready) done(false); };
        this.worker.onmessage = ({ data }) => {
          if (data.t === 'ready') done(true);
          else if (data.t === 'fail') { console.error('detector init', data.msg); done(false); }
          else this._onResult(data);
        };
        this.worker.postMessage({ t: 'init', mp: MP, model: MODEL });
      } catch (e) { console.error(e); done(false); }
    });
  }

  /** Call every frame. `aim` = crosshair position in the video (0..1). Returns the phone or null. */
  tick(now, aim) {
    if (this.phone && performance.now() - this.phone.seen > clamp(this.cost * 2.5, KEEP_MS, 900)) this.phone = null;
    if (this.ready && !this._busy && now - this.lastRun >= this.interval && this.video.readyState >= 2) this._look(aim);
    return this.phone;
  }

  async _look(aim) {
    const vw = this.video.videoWidth, vh = this.video.videoHeight;
    if (!vw) return;
    this._busy = true; this.lastRun = performance.now();
    const p = this.phone;
    let size, cx = aim.x * vw, cy = aim.y * vh;
    if (p) {                                   // follow: crop about 3x the phone, centered on it
      size = Math.max((p.x1 - p.x0) * vw, (p.y1 - p.y0) * vh) * 3;
      cx = (p.x0 + p.x1) / 2 * vw; cy = (p.y0 + p.y1) / 2 * vh;
    } else if (this._maybe) size = this._maybe.size;                   // second look, same crop
    else size = SCAN[this._scan++ % SCAN.length] * vw;
    size = Math.round(Math.min(Math.max(size, vw * SCAN[0]), vw * 0.6, vh));
    const sx = clamp(cx - size / 2, 0, vw - size), sy = clamp(cy - size / 2, 0, vh - size);
    this.ctx.drawImage(this.video, sx, sy, size, size, 0, 0, IN, IN);
    this._job = { id: ++this._id, sx, sy, size, vw, vh, t: this.lastRun };
    try {
      const bmp = await createImageBitmap(this.input);
      this.worker.postMessage({ t: 'detect', id: this._id, bmp }, [bmp]);
    } catch (e) { console.warn('detect', e); this._busy = false; }
  }

  _onResult(m) {
    const j = this._job; this._busy = false;
    if (m.t === 'err') {
      console.warn('detect error', m.msg);
      if (++this._errors >= 3) { this._errors = 0; this.ready = false; this.phone = null; this.worker.terminate(); this.init(); }  // model crashed: start it again
      return;
    }
    this._errors = 0;
    this.cost = performance.now() - j.t;
    this.interval = clamp(this.cost * 1.15, 60, 400);         // small pause between looks, so the phone stays cool
    const f = j.size / IN;
    const boxes = m.boxes.map(b => ({
      score: b.score, size: j.size,
      x0: (j.sx + b.x * f) / j.vw, y0: (j.sy + b.y * f) / j.vh,
      x1: (j.sx + (b.x + b.w) * f) / j.vw, y1: (j.sy + (b.y + b.h) * f) / j.vh,
    })).filter(b => (b.x1 - b.x0) * j.vw < j.size * 0.95).sort((a, b) => b.score - a.score);

    let hit = null;
    if (this.phone) hit = boxes.find(b => b.score >= HOLD && near(b, this.phone));
    hit ||= boxes.find(b => b.score >= SURE);
    if (!hit) {
      const again = this._maybe && boxes.find(b => b.score >= MAYBE && near(b, this._maybe));
      if (again) hit = again;
      else this._maybe = this._maybe ? null : boxes.find(b => b.score >= MAYBE) || null;
    }
    if (hit) { this._maybe = null; this.phone = { ...hit, seen: j.t }; }
  }

  /** Is this point of the video (0..1) on the phone? */
  hit(p) {
    const b = this.phone; if (!b) return false;
    const vw = this.video.videoWidth || 1280, vh = this.video.videoHeight || 720;
    const pad = Math.max((b.x1 - b.x0) * vw, (b.y1 - b.y0) * vh) * PAD;
    return p.x >= b.x0 - pad / vw && p.x <= b.x1 + pad / vw && p.y >= b.y0 - pad / vh && p.y <= b.y1 + pad / vh;
  }

  destroy() { this.ready = false; this.phone = null; this.worker?.terminate(); this.worker = null; }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** same phone? (centers closer than 1.5 box lengths) */
function near(a, b) {
  const L = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.5;
  return Math.abs(a.x0 + a.x1 - b.x0 - b.x1) / 2 < L && Math.abs(a.y0 + a.y1 - b.y0 - b.y1) / 2 < L;
}
