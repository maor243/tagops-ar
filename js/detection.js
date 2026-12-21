// On-device person detection with MediaPipe Tasks Vision (Pose Landmarker, lite model).
// Runs a light loop (~10 fps) for the target highlight, plus a fresh check when you fire.
const MP_VER = '0.10.14';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
// Backup model: finds whole people and phones (the opponent is always holding one).
const OBJ_MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

const HEAD_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const BODY_IDS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export class Detector {
  constructor(video) {
    this.video = video; this.landmarker = null; this.people = []; this.lastTs = 0; this.lastRun = 0;
    this.ready = false; this.failed = false; this.busy = false; this.interval = 100;
    this.objDet = null; this.objects = []; this.lastObj = 0; this._n = 0;
  }

  async init() {
    try {
      const { PoseLandmarker, FilesetResolver } = await import(`${MP_URL}/vision_bundle.mjs`);
      const fileset = await FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
      const make = (delegate) => PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO', numPoses: 2,
        minPoseDetectionConfidence: 0.45, minPosePresenceConfidence: 0.45, minTrackingConfidence: 0.4,
      });
      try { this.landmarker = await make('GPU'); }
      catch (e) { console.warn('GPU delegate failed, using CPU', e); this.landmarker = await make('CPU'); }
      this.ready = true;
      // load the phone/person detector in the background; the game works without it
      {
        const { ObjectDetector } = await import(`${MP_URL}/vision_bundle.mjs`);
        const mk = (delegate) => ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: OBJ_MODEL, delegate }, runningMode: 'VIDEO',
          scoreThreshold: 0.3, maxResults: 6, categoryAllowlist: ['person', 'cell phone'],
        });
        (async () => {
          try { this.objDet = await mk('GPU'); } catch { try { this.objDet = await mk('CPU'); } catch (e) { console.warn('object detector unavailable', e); } }
        })();
      }
    } catch (e) { console.error('Detector init failed', e); this.failed = true; }
    return this.ready;
  }

  /** Run detection now (if the video has a new frame). Returns array of people. */
  detect() {
    if (!this.ready || this.video.readyState < 2 || this.busy) return this.people;
    let ts = performance.now(); if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.busy = true;
    try {
      const vw = this.video.videoWidth, vh = this.video.videoHeight;
      // Feed a small copy of the frame: the pose model works at 256px anyway, and this is much cheaper.
      const w = 384, h = Math.round(w * vh / vw);
      if (!this.small) { this.small = document.createElement('canvas'); this.sctx = this.small.getContext('2d', { alpha: false }); }
      if (this.small.width !== w || this.small.height !== h) { this.small.width = w; this.small.height = h; }
      this.sctx.drawImage(this.video, 0, 0, w, h);
      const res = this.landmarker.detectForVideo(this.small, ts);
      this.lastTs = ts; this.lastRun = ts;
      this.people = (res.landmarks || []).map(lm => buildPerson(lm, vw / vh)).filter(Boolean);
      // every 3rd run (or when no body was found) also look for people/phones with the backup model
      this._n++;
      if (this.objDet && (this._n % 3 === 0 || !this.people.length) && ts - this.lastObj > 150) {
        const r2 = this.objDet.detectForVideo(this.small, ts + 0.5);
        this.lastObj = ts;
        this.objects = (r2.detections || []).map(d => {
          const b = d.boundingBox, c = d.categories?.[0];
          return { label: c?.categoryName, score: c?.score, x0: b.originX / w, y0: b.originY / h, x1: (b.originX + b.width) / w, y1: (b.originY + b.height) / h };
        });
      }
    } catch (e) { console.warn('detect error', e); }
    finally { this.busy = false; }
    return this.people;
  }

  /** Light loop tick — call every frame. Detection runs right AFTER the frame is drawn, so the screen stays smooth. */
  tick(now) {
    if (!this._queued && now - this.lastRun >= this.interval) {
      this._queued = true;
      setTimeout(() => {
        this._queued = false;
        const t0 = performance.now(); this.detect();
        const cost = performance.now() - t0;
        // adapt: slow phones get a slower loop so the game stays smooth
        this.interval = Math.min(250, Math.max(90, cost * 3));
      }, 0);
    }
    return this.people;
  }

  /**
   * Full hit test: body/head from the pose model first; if that misses, a person box or a
   * phone box (enlarged, because the phone is held in front of the body) counts as a body hit.
   */
  hitTestAll(p, aspect) {
    const h = Detector.hitTest(this.people, p, aspect);
    if (h) return h;
    if (performance.now() - this.lastObj > 600) return null;   // stale backup data: ignore
    for (const o of this.objects) {
      let { x0, y0, x1, y1 } = o;
      if (o.label === 'cell phone') { const w = x1 - x0, hh = y1 - y0; x0 -= w * 0.8; x1 += w * 0.8; y0 -= hh * 0.5; y1 += hh * 1.2; }
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) return { person: o, zone: 'body', via: o.label };
    }
    return null;
  }

  /** Fresh result for a shot (re-use if very recent) */
  forShot() { return performance.now() - this.lastRun < 80 ? this.people : this.detect(); }

  /**
   * Hit test a normalized video point against detected people.
   * Returns { person, zone: 'head'|'body' } or null.
   */
  static hitTest(people, p, aspect) {
    let best = null;
    for (const person of people) {
      const dx = (p.x - person.head.x) * aspect, dy = p.y - person.head.y;
      if (person.head.r && Math.hypot(dx, dy) <= person.head.r) return { person, zone: 'head' };
      const b = person.box;
      if (p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1) best = best || { person, zone: 'body' };
    }
    return best;
  }
}

function buildPerson(lm, aspect) {
  const vis = (i) => lm[i] && (lm[i].visibility ?? 1) > 0.35 && lm[i].x > -0.2 && lm[i].x < 1.2;
  const body = BODY_IDS.filter(vis).map(i => lm[i]);
  const head = HEAD_IDS.filter(vis).map(i => lm[i]);
  if (body.length < 2 && head.length < 3) return null;

  // Head circle (radius in "y-normalized" units, x is scaled by aspect in hitTest)
  let hc = null;
  if (head.length) {
    const cx = avg(head.map(p => p.x)), cy = avg(head.map(p => p.y));
    const d = (a, b) => (vis(a) && vis(b)) ? Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y) : 0;
    const ear = d(7, 8), eye = d(2, 5), sh = d(11, 12);
    let r = Math.max(ear * 0.85, eye * 2.0, sh * 0.32, 0.03);
    hc = { x: cx, y: cy - r * 0.15, r: r * 1.1 };
  }
  // Body box: visible body landmarks + head, padded
  const pts = body.concat(head);
  let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
  let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const w = x1 - x0, h = y1 - y0;
  const padX = Math.max(w * 0.18, 0.025);
  x0 -= padX; x1 += padX;
  if (hc) y0 = Math.min(y0, hc.y - hc.r);
  // If legs are not visible, the body continues below the frame / below the hips
  if (!vis(25) && !vis(26)) y1 = Math.max(y1 + h * 0.25, vis(23) || vis(24) ? y1 + h * 0.4 : 1.05);
  else y1 += h * 0.04;
  return { head: hc || { x: -9, y: -9, r: 0 }, box: { x0, x1, y0, y1 }, lm };
}
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
