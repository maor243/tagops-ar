// Solo practice: waves of drones that live in your room. They stay fixed in space while you turn
// (gyroscope), fly around you, charge up and fire at you. Move/turn while a shot is incoming to dodge.
// Every 5th wave is a boss.
import { sfx } from './audio.js';
import { store } from './storage.js';
import { esc } from './hud.js';

const $ = (id) => document.getElementById(id);
const FOV = 66;                 // approximate horizontal field of view of a phone camera (degrees)
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));   // angle to -PI..PI
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SIDE = 0.42;   // drones stay within ~24° left/right of where you point the phone
const LEASH = 0.5;   // further than this (~29°) from your view and they fly back in front of you

export class DroneMode {
  constructor(game, view, fx) {
    this.g = game; this.view = view; this.fx = fx;
    this.drones = []; this.bolts = []; this.wave = 0; this.kills = 0; this.toSpawn = 0;
    this.spawnAt = 0; this.nextWaveAt = 0; this.startedAt = 0; this.dead = false;
    this.best = store.get('bestWave', 0);
  }

  start() {
    const G = this.g;
    this.drones = []; this.bolts = []; this.wave = 0; this.kills = 0; this.dead = false;
    G.me.health.reset(); G.arsenal.resetAll(); G.view.setWeapon('rifle'); G.setAds(false);
    $('round-overlay').classList.add('hidden');
    G.state = 'countdown';
    let c = 3;
    const step = () => {
      if (!G.running) return;
      if (c > 0) { G.hud.center(`רחפנים בדרך · ${c}`, 900); sfx.beep(false); c--; setTimeout(step, 1000); }
      else {
        G.hud.center('קדימה!', 900); sfx.beep(true);
        G.state = 'live'; G._setFire?.(); this.startedAt = performance.now();
        this._nextWave();
        // phone without working motion sensors: tell the player how to fix it
        const touch = matchMedia('(pointer:coarse)').matches;
        if (touch && !this.view.hasGyro) G.hud.center(this.view.constructor.permission === 'denied'
          ? 'אין גישה לחיישני תנועה. באייפון: הגדרות ← ספארי ← מתקדם ← נתוני אתרים, מחקו את האתר ונסו שוב'
          : 'חיישני התנועה לא עונים: הרחפנים יופיעו תמיד מולך', 6000);
      }
    };
    step();
    this._hud();
  }

  _nextWave() {
    this.wave++;
    const boss = this.wave % 5 === 0;
    this.toSpawn = boss ? 1 + Math.floor(this.wave / 3) : Math.min(2 + this.wave, 9);
    this.bossPending = boss;
    this.spawnAt = performance.now() + 800;
    this.g.hud.center(boss ? `גל ${this.wave} · בוס!` : `גל ${this.wave}`, 1600);
    if (boss) sfx.bossAlarm?.();
    this._hud();
  }

  _spawn(now) {
    const v = this.view, boss = this.bossPending;
    this.bossPending = false;
    // drones always arrive in front of the screen, from where you are pointing the phone
    const az = v.yaw + rnd(-SIDE, SIDE) * 0.8;
    const el = clamp(v.pitch + rnd(-0.04, 0.16), -0.5, 0.6);
    const lvl = this.wave;
    this.drones.push({
      az, el, baseEl: el, dist: rnd(10, 13), target: rnd(3.2, 5.5),
      orbit: rnd(0.12, 0.22) * (Math.random() < .5 ? -1 : 1) * (1 + lvl * 0.04),
      bob: rnd(0, TAU), size: boss ? 1.5 : 0.62,
      hp: boss ? 500 + lvl * 40 : 50 + lvl * 4, max: boss ? 500 + lvl * 40 : 50 + lvl * 4,
      boss, state: 'fly', nextShot: now + rnd(2200, 3800) / (1 + lvl * 0.08), chargeStart: 0,
      hitFlash: 0, spin: rnd(0, TAU), born: now,
    });
    this._hud();
  }

  _dir(d) {
    const ce = Math.cos(d.el);
    return [ce * Math.sin(d.az), ce * Math.cos(d.az), Math.sin(d.el)];
  }

  update(dt, now) {
    const G = this.g; this.view.update(dt);
    if (G.state !== 'live' || this.dead) return;
    const s = dt / 1000;
    if (this.toSpawn > 0 && now >= this.spawnAt) { this._spawn(now); this.toSpawn--; this.spawnAt = now + rnd(900, 1600); }

    for (const d of this.drones) {
      d.spin += s * 40;
      d.dist += (d.target - d.dist) * Math.min(1, s * 0.6);
      // strafe left/right a little in front of you, never wandering off behind you
      const v = this.view;
      d.az += d.orbit * s;
      const off = wrap(d.az - v.yaw);
      if ((off > SIDE && d.orbit > 0) || (off < -SIDE && d.orbit < 0)) d.orbit = -d.orbit;
      d.el = d.baseEl + Math.sin(now / 900 + d.bob) * 0.04;
      // leash: if you turned away, the drone follows and flies back in front of the screen
      const offEl = d.el - v.pitch;
      if (Math.abs(off) > LEASH || Math.abs(offEl) > LEASH * 0.8) {
        const k = Math.min(1, s * 1.6);
        d.az = v.yaw + wrap(d.az - v.yaw) * (1 - k);
        d.baseEl += (clamp(v.pitch + 0.06, -0.5, 0.6) - d.baseEl) * k;
      }
      if (d.state === 'fly' && now >= d.nextShot) { d.state = 'charge'; d.chargeStart = now; sfx.charge?.(); }
      if (d.state === 'charge' && now - d.chargeStart >= (d.boss ? 1100 : 850)) {
        d.state = 'fly';
        const burst = d.boss ? 3 : 1;
        for (let i = 0; i < burst; i++) this.bolts.push({ from: this._dir(d), dist: d.dist, t0: now + i * 220, dur: 800, dmg: d.boss ? 14 : 9, motion: 0, ox: rnd(-0.25, 0.25) });
        d.nextShot = now + rnd(2600, 4200) / (1 + this.wave * 0.07);
      }
    }
    // incoming bolts: moving / turning while they fly makes them miss
    for (const b of this.bolts) {
      if (now < b.t0) continue;
      if (!b.fired) { b.fired = true; sfx.zap?.(); }
      b.motion = Math.max(b.motion, this.view.motion);
      if (now - b.t0 >= b.dur) {
        b.done = true;
        const dodge = Math.min(0.85, 0.12 + b.motion * 0.55);
        if (Math.random() < dodge) { G.hud.center('התחמקת!', 600); sfx.whoosh?.(); }
        else G.me.health.damage(b.dmg);
      }
    }
    this.bolts = this.bolts.filter(b => !b.done);

    if (!this.toSpawn && !this.drones.length && !this.nextWaveAt) {
      this.nextWaveAt = now + 2600;
      G.hud.center(`גל ${this.wave} הושלם!`, 1800); sfx.victory();
      G.me.health.addShield(25);   // reward: some shield back between waves
      // ammo refill: full magazines + 60 spare rounds for both weapons, so you can keep playing
      for (const w of Object.values(G.arsenal.weapons)) { w.mag = w.def.mag; w.reserve = Math.max(w.reserve, 60); }
      G.arsenal.emit('change');
      setTimeout(() => G.hud.center('תחמושת חודשה: 60 כדורים לכל נשק', 1600), 1900);
    }
    if (this.nextWaveAt && now >= this.nextWaveAt) { this.nextWaveAt = 0; this._nextWave(); }

    const t = Math.floor((now - this.startedAt) / 1000);
    $('hud-timer').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }

  /** shot at screen point (sx, sy). Returns 'head' | 'body' | null */
  shoot(sx, sy, w) {
    const zoom = this.g.cam.zoom;
    let best = null;
    for (const d of this.drones) {
      const p = this.view.project(this._dir(d), FOV, zoom);
      if (p.behind) continue;
      const r = (d.size / 2) / d.dist * p.f;
      const dd = Math.hypot(sx - p.x, sy - p.y);
      if (dd <= r * 1.1 && (!best || d.dist < best.d.dist)) best = { d, p, r, core: dd <= r * 0.38 };
    }
    if (!best) return null;
    const d = best.d, dmg = best.core ? w.def.dmgHead : w.def.dmgBody;
    d.hp -= dmg; d.hitFlash = performance.now();
    if (d.hp <= 0) {
      this.drones.splice(this.drones.indexOf(d), 1);
      this.kills++; this.fx.explosion(best.p.x, best.p.y, best.r * 2.2); sfx.boom?.();
      navigator.vibrate?.(40);
      this.g.hud.killfeed(`<b>${esc(this.g.me.name)}</b> הפיל ${d.boss ? 'את <span class="v">הבוס</span>' : 'רחפן'}`);
      this._hud();
    }
    return best.core ? 'head' : 'body';
  }

  /** is the crosshair on a drone right now? (for the red crosshair) */
  aimed() {
    const zoom = this.g.cam.zoom, cx = innerWidth / 2, cy = innerHeight / 2;
    return this.drones.some(d => { const p = this.view.project(this._dir(d), FOV, zoom); if (p.behind) return false;
      return Math.hypot(p.x - cx, p.y - cy) <= (d.size / 2) / d.dist * p.f; });
  }

  onPlayerDeath() {
    const G = this.g; this.dead = true; G.state = 'over'; G._setFireOff();
    if (this.wave > this.best) { this.best = this.wave; store.set('bestWave', this.best); }
    sfx.defeat();
    const t = $('ro-title'); t.textContent = 'הפסד'; t.className = 'ro-title lose';
    $('ro-sub').innerHTML = `הגעת ל<b>גל ${this.wave}</b> והפלת <b>${this.kills}</b> רחפנים`;
    $('ro-score').innerHTML = `השיא שלך: גל ${this.best}`;
    $('round-overlay').classList.remove('hidden');
    let n = 5; const cnt = $('ro-count');
    const tick = () => { cnt.textContent = `מתחילים מחדש בעוד ${n}…`; if (n-- <= 0) { clearInterval(this._t); if (G.running) this.start(); } };
    clearInterval(this._t); tick(); this._t = setInterval(tick, 1000);
  }

  _hud() {
    $('hud-round').textContent = `גל ${Math.max(1, this.wave)}`;
    $('hud-score').innerHTML = `<span style="font-size:14px;color:var(--muted)">הופלו</span> <span id="sc-me">${this.kills}</span>`;
    this.g.op.name = 'רחפנים';
    this.g._players?.();
  }

  // ---------------- drawing ----------------
  render(g, now) {
    if (this.g.state === 'idle') return;
    const zoom = this.g.cam.zoom, W = innerWidth, H = innerHeight;
    const list = this.drones.map(d => ({ d, p: this.view.project(this._dir(d), FOV, zoom) }))
      .sort((a, b) => b.d.dist - a.d.dist);
    for (const { d, p } of list) {
      const r = (d.size / 2) / d.dist * p.f;
      const on = !p.behind && p.x > -r && p.x < W + r && p.y > -r && p.y < H + r;
      if (on) drawDrone(g, p.x, p.y + Math.sin(now / 400 + d.bob) * r * 0.08, r, d, now);
      else drawArrow(g, p, W, H, d);
    }
    // incoming bolts fly from the drone toward you and grow
    for (const b of this.bolts) {
      if (now < b.t0) continue;
      const k = Math.min(1, (now - b.t0) / b.dur);
      const src = this.view.project(b.from, FOV, zoom);
      let sx = src.x, sy = src.y;
      if (src.behind || sx < 0 || sx > W || sy < 0 || sy > H) { // comes in from the edge
        const a = Math.atan2(src.y - H / 2, src.x - W / 2);
        sx = W / 2 + Math.cos(a) * W * 0.6; sy = H / 2 + Math.sin(a) * H * 0.6;
      }
      const tx = W / 2 + b.ox * W, ty = H * 0.92;
      const e = k * k;
      const x = sx + (tx - sx) * e, y = sy + (ty - sy) * e, rad = 4 + e * 46;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,240,240,.95)'); gr.addColorStop(.3, 'rgba(255,60,60,.85)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
    // red warning tint when a shot is about to land
    const danger = this.bolts.some(b => now >= b.t0 && (now - b.t0) / b.dur > 0.6);
    if (danger) { g.fillStyle = 'rgba(255,0,0,.08)'; g.fillRect(0, 0, W, H); }
  }
}

function drawDrone(g, x, y, r, d, now) {
  g.save(); g.translate(x, y);
  const charging = d.state === 'charge';
  const accent = d.boss ? '#b57cff' : '#ff4a3d';
  // soft glow / shadow
  const sh = g.createRadialGradient(0, r * 0.35, 0, 0, r * 0.35, r * 1.2);
  sh.addColorStop(0, 'rgba(0,0,0,.18)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.beginPath(); g.ellipse(0, r * 0.45, r * 1.2, r * 0.35, 0, 0, TAU); g.fill();
  // arms
  g.strokeStyle = '#23282e'; g.lineWidth = Math.max(2, r * 0.12); g.lineCap = 'round';
  const arms = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const [ax, ay] of arms) { g.beginPath(); g.moveTo(0, 0); g.lineTo(ax * r * 0.78, ay * r * 0.32); g.stroke(); }
  // rotors (blurred discs + spinning blade)
  for (const [ax, ay] of arms) {
    const rx = ax * r * 0.78, ry = ay * r * 0.32 - r * 0.08;
    g.fillStyle = 'rgba(200,210,220,.22)'; g.beginPath(); g.ellipse(rx, ry, r * 0.42, r * 0.11, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(30,30,30,.7)'; g.lineWidth = Math.max(1, r * 0.04);
    const a = d.spin * (ax > 0 ? 1 : -1);
    g.beginPath(); g.moveTo(rx - Math.cos(a) * r * 0.4, ry - Math.sin(a) * r * 0.1); g.lineTo(rx + Math.cos(a) * r * 0.4, ry + Math.sin(a) * r * 0.1); g.stroke();
    g.fillStyle = '#15181b'; g.beginPath(); g.arc(rx, ry + r * 0.04, r * 0.07, 0, TAU); g.fill();
  }
  // body
  const bw = r * 0.95, bh = r * 0.46;
  const body = g.createLinearGradient(0, -bh / 2, 0, bh / 2);
  body.addColorStop(0, '#6c747d'); body.addColorStop(0.35, '#353b42'); body.addColorStop(1, '#121417');
  g.fillStyle = body; roundRect(g, -bw / 2, -bh / 2, bw, bh, bh * 0.45); g.fill();
  g.fillStyle = accent; roundRect(g, -bw * 0.3, -bh / 2, bw * 0.6, bh * 0.22, bh * 0.1); g.fill();
  // eye / emitter
  const pulse = charging ? Math.min(1, (now - d.chargeStart) / 850) : 0.25 + 0.15 * Math.sin(now / 200);
  const er = r * (0.12 + pulse * 0.12);
  const eg = g.createRadialGradient(0, bh * 0.08, 0, 0, bh * 0.08, er * 3.2);
  eg.addColorStop(0, `rgba(255,230,230,${0.6 + pulse * 0.4})`); eg.addColorStop(0.3, `rgba(255,40,40,${0.5 + pulse * 0.5})`); eg.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = eg; g.beginPath(); g.arc(0, bh * 0.08, er * 3.2, 0, TAU); g.fill();
  g.fillStyle = '#ff2b2b'; g.beginPath(); g.arc(0, bh * 0.08, er * 0.6, 0, TAU); g.fill();
  // hit flash
  if (now - d.hitFlash < 90) { g.fillStyle = 'rgba(255,255,255,.55)'; roundRect(g, -bw / 2, -bh / 2, bw, bh, bh * 0.45); g.fill(); }
  // health bar
  if (d.hp < d.max) {
    const w = r * 1.4; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(-w / 2, -r * 0.62, w, 5);
    g.fillStyle = d.boss ? '#b57cff' : '#ff5a4a'; g.fillRect(-w / 2, -r * 0.62, w * Math.max(0, d.hp / d.max), 5);
  }
  g.restore();
}

function drawArrow(g, p, W, H, d) {
  // edge indicator pointing to an off-screen drone
  const a = Math.atan2(p.y - H / 2, p.x - W / 2);
  const m = 34, x = Math.max(m, Math.min(W - m, W / 2 + Math.cos(a) * W)), y = Math.max(m + 40, Math.min(H - m, H / 2 + Math.sin(a) * H));
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = d.state === 'charge' ? 'rgba(255,60,60,.95)' : (d.boss ? 'rgba(181,124,255,.9)' : 'rgba(255,190,80,.85)');
  g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -10); g.lineTo(-3, 0); g.lineTo(-8, 10); g.closePath(); g.fill();
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
