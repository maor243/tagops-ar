// Camera, zoom, screen<->video coordinate mapping, wake lock, fullscreen/orientation.
export class Camera {
  constructor(video) { this.video = video; this.stream = null; this.mirror = false; this.zoom = 1; }

  async start(desktopTest) {
    this.stop();
    // On a phone/tablet we ALWAYS use the rear camera, whatever the desktop-test setting says.
    const useRear = !desktopTest || isMobile();
    const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };   // full HD: a far phone needs every pixel
    const tries = useRear
      ? [
          { video: { facingMode: { exact: 'environment' }, ...size } },
          { video: { facingMode: 'environment', ...size } },
          { video: size },
        ]
      : [{ video: size }];
    let err;
    for (const c of tries) {
      try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, ...c }); break; }
      catch (e) { err = e; }
    }
    if (!this.stream) throw err || new Error('No camera');

    // Some phones still hand us the selfie camera: look for a rear camera by name and switch to it.
    if (useRear && isFront(this.stream)) {
      try {
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        const rear = cams.filter(d => REAR_RE.test(d.label));
        const pick = rear.find(d => !/ultra|tele|wide|macro|depth/i.test(d.label)) || rear[0];
        if (pick) {
          const s2 = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: pick.deviceId }, ...size } });
          this.stop(); this.stream = s2;
        }
      } catch (e) { console.warn('rear camera switch failed', e); }
    }
    this.front = isFront(this.stream);
    // Only a selfie camera is mirrored (like a mirror); the rear camera shows the world as it is.
    this.mirror = this.front;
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

/** true when the browser bars are already gone (real fullscreen, or opened from the home-screen icon) */
export function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement) || navigator.standalone === true ||
    matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
}
/** can this browser hide its bars from a web page? (Android Chrome yes; iPhone no: use "Add to Home Screen") */
export function canFullscreen() {
  const el = document.documentElement;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}
export async function goLandscapeFullscreen() {
  try {
    const el = document.documentElement;
    if (!isFullscreen()) {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    }
  } catch {}
  try { if (screen.orientation?.lock) await screen.orientation.lock('landscape'); } catch {}
  document.body.classList.toggle('is-fs', isFullscreen());
}
export function exitFullscreen() { try { if (document.fullscreenElement) document.exitFullscreen(); } catch {} }
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => document.body.classList.toggle('is-fs', isFullscreen()));

const REAR_RE = /back|rear|environment|אחורי/i;
const FRONT_RE = /front|user|facetime|selfie|קדמי/i;
export function isMobile() {
  return (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches) || /Android|iPhone|iPad/i.test(navigator.userAgent);
}
function isFront(stream) {
  const t = stream.getVideoTracks()[0]; if (!t) return false;
  const s = t.getSettings?.() || {};
  if (s.facingMode) return s.facingMode === 'user';
  return FRONT_RE.test(t.label) && !REAR_RE.test(t.label);
}
