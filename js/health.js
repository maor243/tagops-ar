// Damage / health model: shield absorbs damage first, then HP.
import { RULES } from './config.js';
import { Emitter } from './events.js';

export class Health extends Emitter {
  constructor() { super(); this.reset(); }
  reset() {
    this.hp = RULES.maxHp; this.shield = RULES.maxShield;
    this.emit('change', this);
  }
  get alive() { return this.hp > 0; }
  get lowHp() { return this.hp > 0 && this.hp < RULES.lowHp; }

  /** Apply damage. Returns { absorbed, hpLoss, shieldBroke, died } */
  damage(amount) {
    if (!this.alive) return { absorbed: 0, hpLoss: 0, shieldBroke: false, died: false };
    const hadShield = this.shield > 0;
    const absorbed = Math.min(this.shield, amount);
    this.shield -= absorbed;
    const hpLoss = Math.min(this.hp, amount - absorbed);
    this.hp -= hpLoss;
    const res = { absorbed, hpLoss, shieldBroke: hadShield && this.shield === 0, died: this.hp <= 0 };
    this.emit('change', this);
    this.emit('damaged', res);
    return res;
  }
  // Used by V2 pickups
  heal(n) { this.hp = Math.min(RULES.maxHp, this.hp + n); this.emit('change', this); }
  addShield(n) { this.shield = Math.min(RULES.maxShield, this.shield + n); this.emit('change', this); }
  snapshot() { return { hp: this.hp, shield: this.shield }; }
}
