// First-person weapon rendering: sway, recoil, muzzle flash, shell ejection, swap/reload/ADS animation.
import { RIFLE_HIP, PISTOL_HIP, RIFLE_ADS, PISTOL_ADS } from './weaponArt.js';

const ART = { rifle: { hip: RIFLE_HIP, ads: RIFLE_ADS }, pistol: { hip: PISTOL_HIP, ads: PISTOL_ADS } };

export class WeaponView {
  constructor() {
    this.rig = document.getElementById('weapon-rig');
    this.model = document.getElementById('weapon-model');
    this.adsModel = document.getElementById('ads-model');
    this.kind = null;
    this.rec = { x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0 };
    this.walk = 0; this.t = 0; this.swap = null; this.reloadUntil = 0; this.reloadStart = 0; this.ads = false;
    this._initMotion();
  }

  setWeapon(kind) {
    this.kind = kind;
    this.model.innerHTML = ART[kind].hip;
    this.adsModel.innerHTML = ART[kind].ads;
    document.body.classList.toggle('w-rifle', kind === 'rifle');
    document.body.classList.toggle('w-pistol', kind === 'pistol');
  }
  /** animated swap: lower, change model, raise */
  swapTo(kind, ms) {
    this.swap = { start: performance.now(), dur: ms, to: kind, changed: false };
  }
  setAds(on) { this.ads = on; }
  startReload(ms) { this.reloadStart = performance.now(); this.reloadUntil = this.reloadStart + ms; }
  stopReload() { this.reloadUntil = 0; }

  fire(def) {
    const r = def.recoil, k = this.ads ? 0.45 : 1;
    this.rec.vx += r.kick * 30 * k; this.rec.vy -= r.rise * 30 * k; this.rec.vr -= r.rot * 30 * k;
    const svg = (this.ads ? this.adsModel : this.model);
    svg.querySelectorAll('.mflash').forEach(f => {
      f.style.opacity = 1;
      f.style.transformBox = 'fill-box'; f.style.transformOrigin = 'center';
      setTimeout(() => (f.style.opacity = 0), 45);
    });
    this._ejectShell();
  }

  _ejectShell() {
    const port = this.model.querySelector('#eject');
    if (!port) return;
    const b = port.getBoundingClientRect();
    let x = b.left + b.width * 0.6, y = b.top + b.height * 0.4;
    if (this.ads) { x = innerWidth * 0.5 + 40; y = innerHeight * 0.75; }
    const s = document.createElement('div');
    s.className = 'shell';
    s.style.left = x + 'px'; s.style.top = y + 'px';
    document.getElementById('screen-game').appendChild(s);
    const dx = 120 + Math.random() * 90, up = 90 + Math.random() * 60, spin = 540 + Math.random() * 540;
    s.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px,${-up}px) rotate(${spin * 0.5}deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${dx}px,${innerHeight * 0.4}px) rotate(${spin}deg)`, opacity: 0.0 },
    ], { duration: 650, easing: 'cubic-bezier(.2,.6,.6,1)' }).onfinish = () => s.remove();
  }

  _initMotion() {
    this._accPrev = null;
    window.addEventListener('devicemotion', (e) => {
      const a = e.acceleration || e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      const m = Math.hypot(a.x, a.y, a.z);
      if (this._accPrev != null) {
        const d = Math.abs(m - this._accPrev);
        this.walk = Math.min(1, this.walk * 0.92 + d * 0.06);
      }
      this._accPrev = m;
    });
  }

  update(dt, now) {
    this.t += dt / 1000;
    // spring recoil back to rest
    const R = this.rec, dts = Math.min(dt, 50) / 1000, damp = Math.exp(-20 * dts);
    for (const [p, v] of [['x', 'vx'], ['y', 'vy'], ['r', 'vr']]) {
      R[v] = (R[v] - R[p] * 900 * dts) * damp; R[p] += R[v] * dts;
    }
    this.walk *= Math.pow(0.995, dt / 16);
    // sway: breathing + walking bob
    const w = this.walk, t = this.t;
    let sx = Math.sin(t * 1.3) * 4 + Math.sin(t * 7.5) * 14 * w;
    let sy = Math.sin(t * 2.1) * 3 + Math.abs(Math.cos(t * 7.5)) * 16 * w;
    let rot = Math.sin(t * 1.1) * 0.6 + Math.sin(t * 7.5) * 1.6 * w;

    // swap animation
    let drop = 0;
    if (this.swap) {
      const p = (now - this.swap.start) / this.swap.dur;
      if (p >= 0.5 && !this.swap.changed) { this.setWeapon(this.swap.to); this.swap.changed = true; }
      if (p >= 1) this.swap = null; else drop = Math.sin(Math.min(1, p) * Math.PI) * 70;
    }
    // reload tilt
    let tilt = 0;
    if (now < this.reloadUntil) {
      const p = (now - this.reloadStart) / (this.reloadUntil - this.reloadStart);
      tilt = Math.sin(Math.min(1, p) * Math.PI);
      document.body.classList.add('reloading');
    } else document.body.classList.remove('reloading');

    // gun held forward: recoil pushes it back/down toward you and the muzzle climbs a little
    const tx = sx * 0.8 + R.r * 0.8;
    const ty = sy + R.x * 0.9 - R.y * 0.15 + tilt * 60;
    const sc = 1 + R.x * 0.004;
    this.rig.style.transform = `translate(${tx}px, calc(${ty}px + ${drop}%)) rotate(${rot * 0.6 + R.r * 0.25 - tilt * 16}deg) scale(${sc})`;
    // ADS: much steadier
    this.adsModel.style.transform = `translate(${sx * 0.15}px, ${sy * 0.15 - R.y * 0.25 + R.x * 0.3}px) rotate(${R.r * 0.15}deg)`;
  }
}
