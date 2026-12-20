// Camera, zoom, screen<->video coordinate mapping, wake lock, fullscreen/orientation.
export class Camera {
  constructor(video) { this.video = video; this.stream = null; this.mirror = false; this.zoom = 1; }

  async start(desktopTest) {
    this.stop();
    this.mirror = !!desktopTest;
    const tries = desktopTest
      ? [{ video: { width: { ideal: 1280 }, height: { ideal: 720 } } }]
      : [
          { video: { facingMode: { exact: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          { video: { facingMode: 'environment' } },
          { video: true },
        ];
    let err;
    for (const c of tries) {
      try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, ...c }); break; }
      catch (e) { err = e; }
    }
    if (!this.stream) throw err || new Error('No camera');
    // If we ended up on a front camera, mirror it so it feels natural.
    const s = this.stream.getVideoTracks()[0]?.getSettings?.() || {};
    if (s.facingMode === 'user') this.mirror = true;
    this.video.srcObject = this.stream;
    this.video.setAttribute('playsinline', ''); this.video.muted = true;
    await this.video.play().catch(() => {});
    await new Promise(r => this.video.readyState >= 2 ? r() : this.video.addEventListener('loadeddata', r, { once: true }));
    this.applyTransform();
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; }

  setZoom(z) { this.zoom = z; this.applyTransform(); }
  applyTransform() { this.video.style.transform = `scale(${this.mirror ? -this.zoom : this.zoom}, ${this.zoom})`; }

  /** layout of the displayed (object-fit:cover + zoom) video in screen px */
  layout() {
    const vw = this.video.videoWidth || 1280, vh = this.video.videoHeight || 720;
    const cw = this.video.clientWidth || innerWidth, ch = this.video.clientHeight || innerHeight;
    const s = Math.max(cw / vw, ch / vh) * this.zoom;
    const dw = vw * s, dh = vh * s;
    return { vw, vh, cw, ch, dw, dh, ox: (cw - dw) / 2, oy: (ch - dh) / 2 };
  }
  /** screen px -> normalized video coords (0..1, as MediaPipe returns them) */
  toVideo(sx, sy) {
    const L = this.layout();
    let x = (sx - L.ox) / L.dw; const y = (sy - L.oy) / L.dh;
    if (this.mirror) x = 1 - x;
    return { x, y };
  }
  /** normalized video coords -> screen px */
  toScreen(nx, ny) {
    const L = this.layout();
    const x = this.mirror ? 1 - nx : nx;
    return { x: L.ox + x * L.dw, y: L.oy + ny * L.dh };
  }
  /** px per normalized unit on screen (for converting a pixel spread to video units) */
  scale() { const L = this.layout(); return { sx: L.dw, sy: L.dh }; }
}

let wakeLock = null;
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wakeLock) keepAwake(true);
});

export async function goLandscapeFullscreen() {
  try {
    const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) await el.requestFullscreen({ navigationUI: 'hide' });
    if (screen.orientation?.lock) await screen.orientation.lock('landscape');
  } catch {} // iPhone Safari: not supported, we show a "rotate your phone" hint instead
}
export function exitFullscreen() { try { if (document.fullscreenElement) document.exitFullscreen(); } catch {} }
