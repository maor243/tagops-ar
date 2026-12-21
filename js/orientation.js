// Where is the phone pointing? Uses the gyroscope (DeviceOrientation) so virtual objects stay
// fixed in the room while you turn. On a computer, drag the mouse or use the arrow keys instead.
// World frame: x = east, y = north, z = up. Vectors are unit length.
const D2R = Math.PI / 180;

export class ViewTracker {
  constructor() {
    this.forward = [0, 1, 0]; this.up = [0, 0, 1]; this.right = [1, 0, 0];
    this.hasGyro = false; this.yaw = 0; this.pitch = 0;
    this.motion = 0;          // how much the player is moving/turning right now (0..1+)
    this._prevF = null;
    this._onOri = (e) => {
      if (e.alpha == null && e.beta == null) return;
      this.hasGyro = true;
      this._fromEuler(e.alpha || 0, e.beta || 0, e.gamma || 0);
    };
    this._onMotion = (e) => {
      const a = e.acceleration; if (!a || a.x == null) return;
      const m = Math.hypot(a.x, a.y, a.z);              // linear acceleration without gravity
      this.motion = Math.max(this.motion * 0.9, Math.min(2, m / 3));
    };
    addEventListener('deviceorientation', this._onOri);
    addEventListener('devicemotion', this._onMotion);
    this._initDesktop();
  }

  /** iPhone needs an explicit "Motion & Orientation" permission, asked from a tap.
   *  Both requests are fired synchronously in the same tap (an await in between loses the tap on iOS). */
  static requestPermission() {
    const ps = [];
    try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) ps.push(DeviceOrientationEvent.requestPermission()); } catch {}
    try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) ps.push(DeviceMotionEvent.requestPermission()); } catch {}
    return Promise.all(ps.map(p => p.catch(() => 'denied'))).then(r => (ViewTracker.permission = r.includes('denied') ? 'denied' : 'granted'));
  }

  _fromEuler(alpha, beta, gamma) {
    const cA = Math.cos(alpha * D2R), sA = Math.sin(alpha * D2R);
    const cB = Math.cos(beta * D2R), sB = Math.sin(beta * D2R);
    const cG = Math.cos(gamma * D2R), sG = Math.sin(gamma * D2R);
    // R = Rz(alpha) * Rx(beta) * Ry(gamma)
    const R = [
      [cA * cG - sA * sB * sG, -sA * cB, cA * sG + sA * sB * cG],
      [sA * cG + cA * sB * sG, cA * cB, sA * sG - cA * sB * cG],
      [-cB * sG, sB, cB * cG],
    ];
    const mul = (v) => [0, 1, 2].map(i => R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]);
    const ang = (screen.orientation?.angle ?? window.orientation ?? 0) | 0;
    // "up" of the screen in device coordinates, for the current screen rotation.
    // angle 90 = phone turned counter-clockwise: its right edge (+X) is now the top of the screen.
    const upDev = ang === 90 ? [1, 0, 0] : (ang === -90 || ang === 270) ? [-1, 0, 0] : ang === 180 ? [0, -1, 0] : [0, 1, 0];
    this._set(mul([0, 0, -1]), mul(upDev));   // the rear camera looks along -Z of the device
  }

  _set(f, u) {
    if (this._prevF) {
      const d = Math.acos(Math.min(1, dot(f, this._prevF)));      // turning speed also counts as "moving"
      this.motion = Math.max(this.motion, Math.min(2, d * 12));
    }
    this._prevF = f;
    this.forward = norm(f); this.up = norm(u); this.right = norm(cross(this.forward, this.up));
    this.up = cross(this.right, this.forward);
    this.yaw = Math.atan2(this.forward[0], this.forward[1]); this.pitch = Math.asin(this.forward[2]);
  }

  _fromYawPitch() {
    const y = this.yaw, p = this.pitch;
    const f = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
    const r = [Math.cos(y), -Math.sin(y), 0];
    this._set(f, cross(r, f));
  }

  _initDesktop() {
    let drag = null;
    this._keys = {};
    addEventListener('keydown', (e) => { this._keys[e.code] = true; });
    addEventListener('keyup', (e) => { this._keys[e.code] = false; });
    addEventListener('pointerdown', (e) => {
      if (this.hasGyro || e.pointerType === 'touch' || e.button !== 0 || e.target.closest('button,.overlay,input')) return;
      if (!document.body.classList.contains('drone-mode')) return;
      drag = { x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.yaw += (e.clientX - drag.x) * 0.005; this.pitch = clamp(this.pitch - (e.clientY - drag.y) * 0.005, -1.2, 1.2);
      drag = { x: e.clientX, y: e.clientY }; this._fromYawPitch();
    });
    addEventListener('pointerup', () => (drag = null));
  }

  update(dt) {
    this.motion *= Math.pow(0.5, dt / 250);
    if (this.hasGyro) return;
    const k = this._keys, sp = dt * 0.0016;
    let ch = false;
    if (k.ArrowLeft || k.KeyA) { this.yaw -= sp; ch = true; }
    if (k.ArrowRight || k.KeyD) { this.yaw += sp; ch = true; }
    if (k.ArrowUp || k.KeyW) { this.pitch = clamp(this.pitch + sp, -1.2, 1.2); ch = true; }
    if (k.ArrowDown || k.KeyS) { this.pitch = clamp(this.pitch - sp, -1.2, 1.2); ch = true; }
    if (ch) this._fromYawPitch();
  }

  /** Project a world direction (unit vector) to the screen. Returns {x, y, z} or null when behind you. */
  project(dir, fovDeg, zoom = 1) {
    const z = dot(dir, this.forward);
    const x = dot(dir, this.right), y = dot(dir, this.up);
    const W = innerWidth, H = innerHeight;
    const f = (W / 2) / Math.tan((fovDeg * D2R) / 2) * zoom;
    if (z <= 0.05) return { x: W / 2 + x * 1e4, y: H / 2 - y * 1e4, z, behind: true, f };
    return { x: W / 2 + (x / z) * f, y: H / 2 - (y / z) * f, z, behind: false, f };
  }

  destroy() {
    removeEventListener('deviceorientation', this._onOri);
    removeEventListener('devicemotion', this._onMotion);
  }
}

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
