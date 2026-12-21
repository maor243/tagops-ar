// Match / round logic. The HOST is the referee for rounds and score; each phone owns its own HP.
import { RULES, ADS_ZOOM } from './config.js';
import { Health } from './health.js';
import { Arsenal } from './weapons.js';
import { WeaponView } from './weaponView.js';
import { Hud, drawTargets, esc } from './hud.js';
import { Detector } from './detection.js';
import { PickupManager } from './pickups.js';
import { sfx } from './audio.js';
import { Fx } from './fx.js';
import { DroneMode } from './drones.js';

const $ = (id) => document.getElementById(id);
const newStats = () => ({ shots: 0, hits: 0, heads: 0, dmg: 0, kills: 0 });

export class Game {
  constructor({ camera, net, myName, opName, onExit, viewTracker }) {
    this.cam = camera; this.net = net; this.role = net.role; this.onExit = onExit;
    this.me = { name: myName, health: new Health(), stats: newStats() };
    this.op = { name: opName || 'יריב', hp: RULES.maxHp, shield: RULES.maxShield, online: true, stats: null };
    this.scores = { host: 0, guest: 0 };
    this.round = 0; this.state = 'idle'; this.roundEndsAt = 0;
    $('hud-score').innerHTML = '<span id="sc-me">0</span><em>:</em><span id="sc-op">0</span>';
    this.arsenal = new Arsenal(); this.view = new WeaponView(); this.hud = new Hud();
    this.fx = new Fx();
    // solo practice = drone waves that live in the room (tracked with the gyroscope)
    this.drones = viewTracker ? new DroneMode(this, viewTracker, this.fx) : null;
    document.body.classList.toggle('drone-mode', !!this.drones);
    this.detector = new Detector(camera.video);
    this.pickups = new PickupManager(this);   // V2 hook
    this.people = []; this.lastFrame = performance.now(); this.running = true;
    this._wire();
    this.view.setWeapon('rifle');
    this.hud.health(this.me.health); this.hud.ammo(this.arsenal); this._players();
    if (!this.drones) this._initDetector();   // drone practice needs no person detection
    requestAnimationFrame(this._loop);
  }

  get opRole() { return this.role === 'host' ? 'guest' : 'host'; }
  get isHost() { return this.role === 'host'; }

  async _initDetector() {
    $('loading-ai').classList.remove('hidden');
    const ok = await this.detector.init();
    $('loading-ai').classList.add('hidden');
    if (!ok) this.hud.center('זיהוי השחקנים לא נטען', 4000);
  }

  // ---------------- wiring ----------------
  _wire() {
    const A = this.arsenal, H = this.me.health;
    H.on('change', (h) => { this.hud.health(h); this._players(); });
    H.on('damaged', (r) => {
      this.hud.damageFlash(); sfx.hurt(); navigator.vibrate?.(r.died ? [80, 40, 200] : 60);
      if (r.shieldBroke) { this.hud.shieldCrack(); sfx.shieldBreak(); navigator.vibrate?.([30, 30, 30]); }
      if (r.died && this.drones) this.drones.onPlayerDeath();
    });
    A.on('change', () => this.hud.ammo(A));
    A.on('fire', (w) => { this.view.fire(w.def); sfx.shot(w.def.id); this._shoot(w); });
    A.on('dry', () => sfx.dry());
    A.on('empty', () => {
      this.hud.ammo(A);
      clearTimeout(this._autoR);
      if (A.current.reserve > 0) this._autoR = setTimeout(() => { if (A.current.mag === 0) this.reload(); }, 450);
    });
    A.on('reloadStart', (w) => { this.setAds(false); this.view.startReload(w.def.reload); sfx.reload(w.def.reload, w.def.id); this.hud.ammo(A); });
    A.on('reloadEnd', () => { this.view.stopReload(); this.hud.reloadProgress(null); });
    A.on('reloadCancel', () => { this.view.stopReload(); this.hud.reloadProgress(null); });
    A.on('switch', (w) => { this.setAds(false); this.view.swapTo(w.def.id, w.def.swapIn); sfx.swap(); });

    this.net.on('msg', (m) => this._onMsg(m));
    this.net.on('peerLeft', () => {
      this.op.online = false; this._players();
      if (this.state !== 'over') this.hud.center('היריב התנתק…', 0);
    });
    this.net.on('open', () => { this.op.online = true; this._players(); this.hud.hideCenter(); this.net.send({ t: 'hello', name: this.me.name }); });
    this._bindControls();
  }

  _bindControls() {
    // fresh buttons each match, so listeners from a previous match never stack up
    ['btn-fire-l', 'btn-fire-r', 'btn-reload', 'btn-switch', 'btn-aim'].forEach(id => { const b = $(id); b.replaceWith(b.cloneNode(true)); });
    const fireBtns = [$('btn-fire-l'), $('btn-fire-r')];
    const held = new Set();
    const setFire = () => this.arsenal.setTrigger(held.size > 0 && this.state === 'live' && this.me.health.alive);
    const press = (el, id) => { held.add(id); el?.classList.add('pressed'); setFire(); };
    const release = (id) => { held.delete(id); fireBtns.forEach(b => !held.size && b.classList.remove('pressed')); setFire(); };
    this._releaseAll = () => { held.clear(); fireBtns.forEach(b => b.classList.remove('pressed')); setFire(); };

    fireBtns.forEach(b => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} press(b, e.pointerId); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => b.addEventListener(ev, (e) => release(e.pointerId)));
    });
    const tapBtn = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
    tapBtn('btn-reload', () => this.reload());
    tapBtn('btn-switch', () => { if (this.state === 'live' || this.state === 'countdown') this.arsenal.switchWeapon(); });
    tapBtn('btn-aim', () => this.setAds(!this.arsenal.ads));

    // tap-anywhere-to-fire (optional)
    const scr = $('screen-game');
    this._scrH = {
      pointerdown: (e) => {
        if (!document.body.classList.contains('tapfire')) return;
        if (e.target.closest('button,.overlay')) return;
        press(null, 'tap' + e.pointerId);
      },
      pointerup: (e) => release('tap' + e.pointerId),
      pointercancel: (e) => release('tap' + e.pointerId),
      contextmenu: (e) => e.preventDefault(),
    };
    for (const [ev, fn] of Object.entries(this._scrH)) scr.addEventListener(ev, fn);

    // desktop test keys: Space/F fire, R reload, Q swap, E or right mouse = aim
    this._keydown = (e) => {
      if (e.repeat || e.target.tagName === 'INPUT') return;
      if (e.code === 'Space' || e.code === 'KeyF') { press(null, 'key'); e.preventDefault(); }
      if (e.code === 'KeyR') this.reload();
      if (e.code === 'KeyQ') this.arsenal.switchWeapon();
      if (e.code === 'KeyE') this.setAds(!this.arsenal.ads);
    };
    this._keyup = (e) => { if (e.code === 'Space' || e.code === 'KeyF') release('key'); };
    this._mouse = (e) => { if (e.button === 2 && !e.target.closest('button')) this.setAds(!this.arsenal.ads); };
    addEventListener('keydown', this._keydown); addEventListener('keyup', this._keyup); scr.addEventListener('mousedown', this._mouse);
    this._setFire = setFire;
  }

  reload() { if (this.state === 'live' || this.state === 'countdown') this.arsenal.reload(); }
  setAds(on) {
    if (on && (this.arsenal.busy)) return;
    this.arsenal.ads = on;
    document.body.classList.toggle('ads', on);
    $('btn-aim').classList.toggle('on', on);
    this.cam.setZoom(on ? ADS_ZOOM : 1);
    this.view.setAds(on);
  }

  // ---------------- shooting ----------------
  _shoot(w) {
    if (this.state !== 'live') return;
    this.me.stats.shots++;
    const spread = this.arsenal.spread();
    const a = Math.random() * Math.PI * 2, r = spread * Math.sqrt(Math.random());
    const sx = innerWidth / 2 + Math.cos(a) * r, sy = innerHeight / 2 + Math.sin(a) * r;
    // tracer from the muzzle to where the bullet lands
    const m = this._muzzle();
    this.fx.tracer(m.x, m.y, sx, sy);
    let zone = null;
    if (this.drones) zone = this.drones.shoot(sx, sy, w);
    else {
      this.detector.forShot();
      const L = this.cam.layout();
      zone = this.detector.hitTestAll(this.cam.toVideo(sx, sy), L.vw / L.vh)?.zone || null;
    }
    this.fx.impact(sx, sy, zone === 'head' ? 'head' : zone ? 'hit' : 'miss');
    if (!zone) return;
    const head = zone === 'head';
    const dmg = head ? w.def.dmgHead : w.def.dmgBody;
    this.me.stats.hits++; if (head) this.me.stats.heads++;
    this.me.stats.dmg += Math.min(dmg, this.op.hp + this.op.shield);
    this.hud.hitMarker(head); sfx.hit(head); navigator.vibrate?.(head ? 35 : 18);
    if (!this.drones) this.net.send({ t: 'hit', dmg, head, w: w.def.id, by: this.me.name });
  }
  _muzzle() {
    if (this.arsenal.ads) return { x: innerWidth / 2, y: innerHeight / 2 + 26 };
    const b = document.getElementById('weapon-rig').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height * (this.arsenal.current.def.id === 'rifle' ? 0.04 : 0.07) };
  }

  // ---------------- messages ----------------
  _onMsg(m) {
    if (this.pickups.onMessage(m)) return;
    switch (m.t) {
      case 'hello':
        this.op.name = String(m.name || 'יריב').slice(0, 12); this.op.online = true; this._players();
        if (this.isHost && this.round > 0 && this.state !== 'over') this._hostBeginRound(); // re-sync after reconnect
        break;
      case 'state': this.op.hp = m.hp; this.op.shield = m.shield; this._players(); break;
      case 'hit': {
        if (this.state !== 'live' || !this.me.health.alive) return;
        const res = this.me.health.damage(m.dmg);
        this.net.send({ t: 'state', ...this.me.health.snapshot() });
        if (res.died) {
          this._setFireOff();
          const dead = { t: 'dead', by: m.by, head: !!m.head };
          if (this.isHost) this._hostResolve(this.opRole, 'kill', !!m.head);
          else this.net.send(dead);
        }
        break;
      }
      case 'dead': if (this.isHost) { this.op.hp = 0; this._hostResolve(this.role, 'kill', !!m.head); } break;
      case 'matchStart': this._onMatchStart(); break;
      case 'roundStart': this._onRoundStart(m.n, m.scores); break;
      case 'roundEnd': this._onRoundEnd(m); break;
      case 'stats': this.op.stats = m.stats; if (this.state === 'over') this._renderFinal(); break;
      case 'rematch': if (this.isHost) this.startMatch(); else $('fin-msg').textContent = 'היריב רוצה משחק חוזר!'; break;
    }
  }
  _setFireOff() { this._releaseAll?.(); }

  // ---------------- host referee ----------------
  startMatch() {
    if (this.drones) { this.drones.start(); return; }
    if (!this.isHost) { this.net.send({ t: 'rematch' }); $('fin-msg').textContent = 'ממתינים למארח…'; return; }
    this.scores = { host: 0, guest: 0 }; this.round = 0;
    this.net.send({ t: 'matchStart' }); this._onMatchStart();
    this._hostBeginRound();
  }
  _hostBeginRound() {
    this.round++;
    const msg = { t: 'roundStart', n: this.round, scores: this.scores };
    this.net.send(msg); this._onRoundStart(msg.n, msg.scores);
  }
  _hostResolve(winnerRole, reason, head) {
    if (this.state !== 'live' && this.state !== 'countdown') return;
    if (winnerRole) this.scores[winnerRole]++;
    const name = (r) => r === this.role ? this.me.name : this.op.name;
    const msg = {
      t: 'roundEnd', winner: winnerRole, reason, head, scores: { ...this.scores },
      killer: winnerRole ? name(winnerRole) : null, victim: winnerRole ? name(winnerRole === 'host' ? 'guest' : 'host') : null,
      over: Object.values(this.scores).some(s => s >= RULES.roundsToWin),
    };
    this.net.send(msg); this._onRoundEnd(msg);
    if (!msg.over) setTimeout(() => this.running && this._hostBeginRound(), RULES.respawnSeconds * 1000);
  }
  _hostTimeout() {
    const mine = this.me.health.hp + this.me.health.shield, theirs = this.op.hp + this.op.shield;
    const w = mine === theirs ? null : (mine > theirs ? this.role : this.opRole);
    this._hostResolve(w, 'time', false);
  }

  // ---------------- round flow (both phones) ----------------
  _onMatchStart() {
    this.scores = { host: 0, guest: 0 }; this.me.stats = newStats(); this.op.stats = null;
    $('final-overlay').classList.add('hidden'); $('fin-msg').textContent = '';
    this.hud.score(0, 0); this._players();
  }
  _onRoundStart(n, scores) {
    this.round = n; this.scores = { ...scores };
    $('round-overlay').classList.add('hidden'); $('final-overlay').classList.add('hidden');
    clearInterval(this._roTimer);
    this.me.health.reset(); this.arsenal.resetAll(); this.view.setWeapon('rifle'); this.setAds(false);
    this.op.hp = RULES.maxHp; this.op.shield = RULES.maxShield;
    this.net.send({ t: 'state', ...this.me.health.snapshot() });
    this.hud.score(this.scores[this.role], this.scores[this.opRole]); this._players();
    this.hud.timer(RULES.roundSeconds, n);
    this.state = 'countdown';
    this.pickups.onRoundStart();
    let c = RULES.startCountdown;
    const step = () => {
      if (!this.running || this.round !== n) return;
      if (c > 0) { this.hud.center(`סיבוב ${n} · ${c}`, 900); sfx.beep(false); c--; setTimeout(step, 1000); }
      else {
        this.hud.center('קדימה!', 900); sfx.beep(true);
        this.state = 'live'; this.roundEndsAt = performance.now() + RULES.roundSeconds * 1000; this._setFire?.();
      }
    };
    step();
  }
  _onRoundEnd(m) {
    this.state = m.over ? 'over' : 'roundover';
    this._setFireOff(); this.setAds(false); this.arsenal.cancelReload();
    this.pickups.onRoundEnd();
    this.scores = { ...m.scores };
    this.hud.score(this.scores[this.role], this.scores[this.opRole]); this._players();
    const won = m.winner === this.role, draw = !m.winner;
    if (m.reason === 'kill') {
      this.hud.kill(m.killer, m.victim, m.head);
      if (won) this.me.stats.kills++;
    }
    const t = $('ro-title');
    t.textContent = draw ? 'תיקו' : won ? 'ניצחון' : 'הפסד';
    t.className = 'ro-title ' + (draw ? '' : won ? 'win' : 'lose');
    $('ro-sub').innerHTML = m.reason === 'kill'
      ? `<b><bdi>${esc(m.killer)}</bdi></b> חיסל את <b><bdi>${esc(m.victim)}</bdi></b>${m.head ? ' בירייה לראש' : ''}`
      : (draw ? 'הזמן נגמר — תיקו' : `הזמן נגמר — ל<b><bdi>${esc(won ? this.me.name : this.op.name)}</bdi></b> נשארו יותר חיים`);
    $('ro-score').innerHTML = `<span class="sc-line"><bdi>${esc(this.me.name)}</bdi><b style="color:var(--amber)">${this.scores[this.role]}</b><em>:</em><b>${this.scores[this.opRole]}</b><bdi>${esc(this.op.name)}</bdi></span>`;
    $('round-overlay').classList.remove('hidden');
    draw ? sfx.beep(false) : won ? sfx.victory() : sfx.defeat();
    navigator.vibrate?.(won ? [40, 60, 40] : 300);

    let n = RULES.respawnSeconds;
    const cnt = $('ro-count');
    const tick = () => { cnt.textContent = m.over ? 'המשחק נגמר' : `חוזרים לחיים בעוד ${n}…`; n--; };
    clearInterval(this._roTimer); tick(); this._roTimer = setInterval(tick, 1000);
    if (m.over) {
      this.net.send({ t: 'stats', stats: this.me.stats });
      setTimeout(() => { clearInterval(this._roTimer); $('round-overlay').classList.add('hidden'); this._renderFinal(); }, 3200);
    }
  }

  _renderFinal() {
    const ov = $('final-overlay');
    const won = this.scores[this.role] > this.scores[this.opRole];
    const t = $('fin-title'); t.textContent = won ? 'ניצחת במשחק' : 'הפסדת במשחק'; t.className = 'ro-title ' + (won ? 'win' : 'lose');
    const row = (name, score, s, me) => {
      const acc = s && s.shots ? Math.round(s.hits / s.shots * 100) + '%' : '—';
      return `<tr class="${me ? 'me' : ''}"><td><bdi>${esc(name)}</bdi></td><td>${score}</td><td>${s ? s.kills : '—'}</td><td>${s ? s.dmg : '—'}</td><td>${acc}</td><td>${s ? s.heads : '—'}</td></tr>`;
    };
    $('fin-table').innerHTML = `<tr><th>שחקן</th><th>סיבובים</th><th>חיסולים</th><th>נזק</th><th>דיוק</th><th>פגיעות ראש</th></tr>` +
      row(this.me.name, this.scores[this.role], this.me.stats, true) +
      row(this.op.name, this.scores[this.opRole], this.op.stats, false);
    ov.classList.remove('hidden');
  }

  _players() {
    const op = this.op, me = this.me.health;
    this.hud.players([
      { name: this.me.name, hp: me.hp, shield: me.shield, score: this.scores[this.role] || 0, me: true, online: true },
      { name: op.name, hp: op.hp, shield: op.shield, score: this.scores[this.opRole] || 0, online: op.online },
    ]);
  }

  // ---------------- frame loop ----------------
  _loop = (now) => {
    if (!this.running) return;
    // never let one bad frame stop the game: always schedule the next frame first
    requestAnimationFrame(this._loop);
    try { this._frame(now); } catch (e) { console.error('frame error', e); }
  };

  _frame(now) {
    const dt = Math.min(100, now - this.lastFrame); this.lastFrame = now;

    if (this.state !== 'live' || !this.me.health.alive) this.arsenal.triggerHeld = false;
    this.arsenal.update(now, dt);
    this.view.update(dt, now);
    const R = this.arsenal.reloading;
    this.hud.reloadProgress(R ? (now - R.start) / (R.until - R.start) : null);

    // target highlight (light detection loop)
    this.people = this.detector.ready ? this.detector.tick(now) : [];
    const L = this.cam.layout(), aspect = L.vw / L.vh;
    const center = this.cam.toVideo(innerWidth / 2, innerHeight / 2);
    const onTgt = this.detector.hitTestAll(center, aspect);
    const phones = (this.detector.objects || []).filter(o => o.label === 'cell phone').map(o => {
      const a = this.cam.toScreen(o.x0, o.y0), b = this.cam.toScreen(o.x1, o.y1);
      return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: a.y, y1: b.y, phone: true };
    });
    const boxes = this.people.map(p => {
      const a = this.cam.toScreen(p.box.x0, p.box.y0), b = this.cam.toScreen(p.box.x1, p.box.y1);
      const hc = p.head.r ? this.cam.toScreen(p.head.x, p.head.y) : null;
      const hr = p.head.r * L.dh;
      return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: a.y, y1: b.y,
        head: hc ? { x: hc.x, y: hc.y, r: hr } : null, hot: onTgt && onTgt.person === p, p };
    });
    const canvas = $('fx-canvas');
    const g = drawTargets(canvas, this.state === 'live' || this.state === 'countdown' ? boxes.concat(phones) : []);
    if (this.drones) { this.drones.update(dt, now); this.drones.render(g, now); }
    this.fx.render(g, now, dt);
    // name tag over the most central person
    let best = null, bd = 1e9;
    for (const b of boxes) { const d = Math.abs((b.x0 + b.x1) / 2 - innerWidth / 2); if (d < bd) { bd = d; best = b; } }
    this.hud.targetTag(best && this.state !== 'idle' ? { x: (best.x0 + best.x1) / 2, y: best.y0 } : null, this.op.name, this.op.hp, this.op.shield);
    this.hud.crosshair(this.arsenal.spread(), onTgt || (this.drones && this.drones.aimed(now)));

    if (this.state === 'live' && !this.drones) {
      const left = (this.roundEndsAt - now) / 1000;
      this.hud.timer(left, this.round);
      if (left <= 0 && this.isHost) this._hostTimeout();
    }
    this.pickups.onFrame(now, this.cam.video);
  }

  destroy() {
    this.running = false; this.state = 'idle';
    clearInterval(this._roTimer); clearTimeout(this._autoR);
    removeEventListener('keydown', this._keydown); removeEventListener('keyup', this._keyup);
    const scr = $('screen-game');
    scr.removeEventListener('mousedown', this._mouse);
    for (const [ev, fn] of Object.entries(this._scrH || {})) scr.removeEventListener(ev, fn);
    this.hud.targetTag(null); drawTargets($('fx-canvas'), []);
    ['round-overlay', 'final-overlay', 'menu-overlay'].forEach(id => $(id).classList.add('hidden'));
    this.hud.hideCenter(); clearInterval(this.drones?._t);
    document.body.classList.remove('drone-mode');
    this.net.close(); this.setAds(false);
  }
}
