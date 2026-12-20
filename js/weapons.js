// Weapon logic only (ammo, fire rate, reload, spread). Visuals live in weaponView.js.
import { WEAPONS } from './config.js';
import { Emitter } from './events.js';

export class Weapon {
  constructor(def) { this.def = def; this.resetAmmo(); this.bloom = 0; this.lastShot = 0; }
  resetAmmo() { this.mag = this.def.mag; this.reserve = this.def.reserve; }
  get interval() { return 60000 / this.def.rpm; }
  get canReload() { return this.mag < this.def.mag && this.reserve > 0; }
  refillReserve() { this.reserve = this.def.reserve; } // V2 ammo pickup
}

export class Arsenal extends Emitter {
  constructor() {
    super();
    this.weapons = { rifle: new Weapon(WEAPONS.rifle), pistol: new Weapon(WEAPONS.pistol) };
    this.current = this.weapons.rifle;
    this.reloading = null;   // { until, weapon }
    this.swapping = 0;       // timestamp when swap finishes
    this.triggerHeld = false;
    this.ads = false;
    this._semiArmed = true;
  }
  resetAll() {
    Object.values(this.weapons).forEach(w => { w.resetAmmo(); w.bloom = 0; });
    this.cancelReload(); this.current = this.weapons.rifle; this.swapping = 0;
    this.emit('change');
  }
  get busy() { return !!this.reloading || performance.now() < this.swapping; }

  /** current spread radius in screen px */
  spread() {
    const d = this.current.def;
    return (this.ads ? d.spreadAds : d.spreadHip) + this.current.bloom * (this.ads ? 0.35 : 1);
  }

  setTrigger(down) {
    this.triggerHeld = down;
    if (!down) this._semiArmed = true;
  }

  /** Called every frame. Returns true if a shot was fired this frame. */
  update(now, dt) {
    const w = this.current;
    w.bloom = Math.max(0, w.bloom - dt * 0.06);
    if (this.reloading && now >= this.reloading.until) this._finishReload();
    if (!this.triggerHeld || this.busy) return false;
    if (!w.def.auto && !this._semiArmed) return false;
    if (now - w.lastShot < w.interval) return false;
    if (w.mag <= 0) {
      if (this._semiArmed || now - w.lastShot > 400) { this.emit('dry'); w.lastShot = now; this._semiArmed = false; }
      this.emit('empty');
      return false;
    }
    w.mag--; w.lastShot = now; this._semiArmed = false;
    w.bloom = Math.min(w.def.bloomMax, w.bloom + w.def.bloomPerShot);
    this.emit('fire', w);
    this.emit('change');
    if (w.mag === 0) this.emit('empty');
    return true;
  }

  reload() {
    const w = this.current;
    if (this.busy || !w.canReload) return false;
    this.reloading = { start: performance.now(), until: performance.now() + w.def.reload, weapon: w };
    this.emit('reloadStart', w);
    return true;
  }
  _finishReload() {
    const w = this.reloading.weapon;
    const need = w.def.mag - w.mag, take = Math.min(need, w.reserve);
    w.mag += take; w.reserve -= take;
    this.reloading = null;
    this.emit('reloadEnd', w); this.emit('change');
  }
  cancelReload() { if (this.reloading) { this.reloading = null; this.emit('reloadCancel'); } }

  switchWeapon() {
    if (performance.now() < this.swapping) return;
    this.cancelReload();
    this.current = this.current === this.weapons.rifle ? this.weapons.pistol : this.weapons.rifle;
    this.swapping = performance.now() + this.current.def.swapIn;
    this.emit('switch', this.current); this.emit('change');
  }
}
