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
import { PhoneBook, Identity, SCAN_SAMPLES } from './identify.js';

const $ = (id) => document.getElementById(id);
const newStats = () => ({ shots: 0, hits: 0, heads: 0, dmg: 0, kills: 0 });

export class Game {
  constructor({ camera, net, onExit, viewTracker }) {
    this.cam = camera; this.net = net; this.role = net.role; this.id = net.id; this.onExit = onExit;
    this.me = { name: net.players.find(p => p.id === net.id)?.name || 'אני', health: new Health(), stats: newStats() };
    this.ops = new Map();                     // the other players: id -> { id, name, hp, shield, online, stats }
    this.scores = {};                         // id -> rounds won
    this.book = new PhoneBook(); this.identity = new Identity(this.book); this.pending = [];
    this.scanned = new Set(); this.inRound = new Set();   // host only: who finished scanning / who is still alive
    this.round = 0; this.state = 'idle'; this.roundEndsAt = 0;
    $('hud-score').innerHTML = '<span id="sc-me">0</span><em>:</em><span id="sc-op">0</span>';
    this.arsenal = new Arsenal(); this.view = new WeaponView(); this.hud = new Hud();
    this.fx = new Fx();
    // solo practice = drone waves that live in the room (tracked with the gyroscope)
    this.drones = viewTracker ? new DroneMode(this, viewTracker, this.fx) : null;
    document.body.classList.toggle('drone-mode', !!this.drones);
    this.detector = new Detector(camera.video);
    this.pickups = new PickupManager(this);   // V2 hook
    this.lastFrame = performance.now(); this.running = true;
    this._syncRoster(net.players);
    this._wire();
    this.view.setWeapon('rifle');
    this.hud.health(this.me.health); this.hud.ammo(this.arsenal); this._players();
    if (!this.drones) {                       // drone practice needs no phone detection
      this.detector.onSig = (sig, phone) => this._onSig(sig, phone);
      this._initDetector();
      if (this.ops.size > 1) this.startScan();
    }
    requestAnimationFrame(this._loop);
  }

  get isHost() { return this.role === 'host'; }
  get op() { return this.ops.values().next().value || {}; }          // the only opponent (1v1 and practice)
  get opIds() { return [...this.ops.keys()]; }
  get many() { return this.ops.size > 1; }                             // 3+ players: we must know whose phone it is
  _name(id) { return id === this.id ? this.me.name : this.ops.get(id)?.name || 'שחקן'; }
  _online() { return [this.id, ...[...this.ops.values()].filter(o => o.online).map(o => o.id)]; }

  _syncRoster(players) {
    const seen = new Set();
    for (const p of players) {
      if (p.id === this.id) continue;
      seen.add(p.id);
      const o = this.ops.get(p.id);
      if (o) { o.name = p.name; o.online = p.online; }
      else this.ops.set(p.id, { id: p.id, name: p.name, hp: RULES.maxHp, shield: RULES.maxShield, online: p.online, stats: null });
    }
    for (const id of this.opIds) if (!seen.has(id)) this.ops.delete(id);
  }

  async _initDetector() {
    $('loading-ai').classList.remove('hidden');
    const ok = await this.detector.init();
    $('loading-ai').classList.add('hidden');
    if (this.scan) this._scanUi();
    if (!ok && this.running) this.hud.center('זיהוי הטלפונים לא נטען. בדקו את האינטרנט ונסו שוב', 4000);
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
    this.net.on('roster', (players) => { this._syncRoster(players); this._players(); });
    this.net.on('left', (id) => this._onLeft(id));
    this.net.on('rejoin', (id) => {
      this.scanned.delete(id);
      const o = this.ops.get(id); if (o) { o.hp = 0; o.shield = 0; }      // back in the game from the next round
      this.net.send({ t: 'go', to: id });
      if (this.state === 'alone') { this.hud.hideCenter(); this.state = 'roundover'; setTimeout(() => this._hostNext(), 3000); }
    });
    this.net.on('closed', () => {
      for (const o of this.ops.values()) o.online = false;
      this._players(); this._setFireOff();
      if (this.state !== 'over') { this.state = 'alone'; this.hud.center('החיבור למארח נותק. צאו והצטרפו שוב עם הקוד', 0); }
    });
    this._bindControls();
  }

  _bindControls() {
    // fresh buttons each match, so listeners from a previous match never stack up
    ['btn-fire-l', 'btn-fire-r', 'btn-reload', 'btn-switch', 'btn-aim'].forEach(id => { const b = $(id); b.replaceWith(b.cloneNode(true)); });
    const fireBtns = [$('btn-fire-l'), $('btn-fire-r')];
    const held = new Set();
    const setFire = () => this.arsenal.setTrigger(held.size > 0 && !this.scan && this.state === 'live' && this.me.health.alive);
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
    if (this.drones) {
      const zone = this.drones.shoot(sx, sy, w);
      this.fx.impact(sx, sy, zone === 'head' ? 'head' : zone ? 'hit' : 'miss');
      if (!zone) return;
      const head = zone === 'head';
      this.me.stats.hits++; if (head) this.me.stats.heads++;
      this.hud.hitMarker(head); sfx.hit(head); navigator.vibrate?.(head ? 35 : 18);
      return;
    }
    const onPhone = this.detector.hit(this.cam.toVideo(sx, sy)), who = onPhone ? this._target() : null;
    if (who && !(this.ops.get(who)?.hp > 0)) { this.fx.impact(sx, sy, 'miss'); return; }        // already out
    this.fx.impact(sx, sy, onPhone ? 'hit' : 'miss');
    if (who) this._land(who, w.def);
    // right on a phone, but we don't know yet whose it is: decide in a moment
    else if (onPhone) this.pending.push({ track: this.detector.phone.track, def: w.def, t: performance.now() });
  }
  /** id of the player whose phone we are looking at, or null while we are not sure */
  _target() {
    if (!this.many) return this.op.id || null;
    return this.detector.phone && this.identity.track === this.detector.phone.track ? this.identity.id : null;
  }
  _land(id, def) {
    const o = this.ops.get(id); if (!o || o.hp <= 0) return;
    const dmg = def.dmgBody;
    this.me.stats.hits++; this.me.stats.dmg += Math.min(dmg, o.hp + o.shield);
    this.hud.hitMarker(false); sfx.hit(false); navigator.vibrate?.(18);
    this.net.send({ t: 'hit', to: id, dmg, w: def.id });
  }

  // ---------------- whose phone is it? (3+ players) ----------------
  startScan() {
    this.scan = { queue: this.opIds, list: null, target: null };
    document.body.classList.add('scanning'); this._setFireOff(); this.setAds(false);
    this.detector.enableSigs(); this.detector.sigAlways = true;
    $('scan-box').classList.remove('hidden');
    $('btn-scan').onclick = () => { if (this.scan?.target) { this.scan.list = []; this._scanUi(); } };
    $('btn-scan-skip').onclick = () => this._scanNext();
    this._scanNext();
  }
  _scanNext() {
    const S = this.scan; if (!S) return;
    do S.target = S.queue.shift(); while (S.target && !this.ops.get(S.target)?.online);
    S.list = null;
    if (S.target) return this._scanUi();
    // all done
    this.scan = null; this.detector.sigAlways = false; this.identity.reset();
    document.body.classList.remove('scanning'); $('scan-box').classList.add('hidden');
    const bad = this.book.lookalikes(this.opIds);
    if (bad.length) this.hud.center(`הטלפונים של ${this._name(bad[0][0])} ושל ${this._name(bad[0][1])} נראים כמעט אותו דבר. כיסוי בצבע אחר יעזור`, 7000);
    else if (this.state === 'idle') this.hud.center('הסריקה הסתיימה · ממתינים לשאר', 0);
    this.net.send({ t: 'scanned' }); this._markScanned(this.id);
  }
  _scanUi() {
    const S = this.scan; if (!S) return;
    const st = this.detector.sigState, name = this._name(S.target), n = S.list ? S.list.length : 0;
    const wait = !this.detector.ready || st === 'loading' || st === 'off';
    $('scan-title').textContent = st === 'failed' || this.detector.failed ? 'הזיהוי לא נטען. בדקו את האינטרנט, צאו והיכנסו שוב'
      : wait ? 'טוען את הזיהוי…' : S.list ? `סורק את הטלפון של ${name}` : `כוונו אל גב הטלפון של ${name}`;
    $('scan-hint').textContent = S.list ? 'החזיקו את הכוונת על הטלפון, והתקרבו והתרחקו קצת' : `${name} מחזיק/ה את הטלפון כמו במשחק. אחר כך לחצו סריקה`;
    $('scan-bar').firstElementChild.style.width = (n / SCAN_SAMPLES * 100) + '%';
    $('btn-scan').disabled = wait || !!S.list;
  }
  _onWaiting(m) {
    if (this.scan || !m.ids.length) return;            // still scanning ourselves
    this.hud.center(`ממתינים לסריקה של ${m.ids.map(id => this._name(id)).join(', ')}`, 0);
  }
  _onSig(sig, phone) {
    const S = this.scan;
    if (S) {
      if (!S.list || !this.detector.hit(this.cam.toVideo(innerWidth / 2, innerHeight / 2))) return;
      S.list.push(sig); this._scanUi();
      if (S.list.length >= SCAN_SAMPLES) { this.book.set(S.target, S.list); sfx.join(); navigator.vibrate?.(40); this._scanNext(); }
      return;
    }
    if (!this.many) return;
    const id = this.identity.add(sig, phone.track, this.opIds);
    const now = performance.now();
    this.pending = this.pending.filter(h => {
      if (now - h.t > Math.max(900, this.detector.cost * 6) || h.track !== phone.track) return false;
      if (!id) return true;
      if (this.state === 'live' && this.me.health.alive) this._land(id, h.def);
      return false;
    });
  }
  _markScanned(id) {
    if (!this.isHost) return;
    this.scanned.add(id); this._checkScan();
  }
  _checkScan() {
    if (this.waitScan && this._online().length > 1 && this._online().every(x => this.scanned.has(x))) { this.waitScan = false; clearTimeout(this._scanTimer); this._hostBeginRound(); }
    else if (this.waitScan) {
      const m = { t: 'waiting', ids: this._online().filter(x => !this.scanned.has(x)) };
      this.net.send(m); this._onWaiting(m);
      clearTimeout(this._scanTimer);
      this._scanTimer = setTimeout(() => { if (this.running && this.waitScan && this._online().length > 1) { this.waitScan = false; this._hostBeginRound(); } }, 60000);
    }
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
      case 'waiting': this._onWaiting(m); break;
      case 'scanned': this._markScanned(m.from); break;
      case 'state': { const o = this.ops.get(m.from); if (o) { o.hp = m.hp; o.shield = m.shield; this._players(); } break; }
      case 'hit': {
        if (this.state !== 'live' || !this.me.health.alive) return;
        const res = this.me.health.damage(m.dmg);
        this.net.send({ t: 'state', ...this.me.health.snapshot() });
        if (res.died) {
          this._setFireOff(); this.setAds(false);
          if (this.isHost) this._hostDeath(this.id, m.from); else this.net.send({ t: 'dead', to: 'p0', by: m.from });
          if (this.state === 'live') this.hud.center(`${this._name(m.from)} חיסל אותך · מחכים לסוף הסיבוב`, 0);
        }
        break;
      }
      case 'dead': if (this.isHost) this._hostDeath(m.from, m.by); break;
      case 'kill': this._onKill(m); break;
      case 'matchStart': this._onMatchStart(); break;
      case 'roundStart': this._onRoundStart(m.n, m.scores); break;
      case 'roundEnd': this._onRoundEnd(m); break;
      case 'alone': this._onAlone(); break;
      case 'stats': { const o = this.ops.get(m.from); if (o) o.stats = m.stats; if (this.state === 'over') this._renderFinal(); break; }
      case 'rematch': if (this.isHost && this.state === 'over') this.startMatch(); break;
    }
  }
  _setFireOff() { this._releaseAll?.(); }

  // ---------------- host referee ----------------
  startMatch() {
    if (this.drones) { this.drones.start(); return; }
    if (!this.isHost) { this.net.send({ t: 'rematch', to: 'p0' }); $('fin-msg').textContent = 'ממתינים למארח…'; return; }
    if (this._online().length < 2) { $('fin-msg').textContent = 'אין עוד שחקנים בחדר'; return; }
    this.round = 0; this.net.send({ t: 'matchStart' }); this._onMatchStart();
    if (this.many && !this._online().every(id => this.scanned.has(id))) {                 // starts when everybody finished scanning (or a minute after the last one did)
      this.waitScan = true; this._checkScan();
    }
    else this._hostBeginRound();
  }
  _hostBeginRound() {
    this.waitScan = false; clearTimeout(this._scanTimer);     // never start the same match twice
    this.round++; this.inRound = new Set(this._online());
    const msg = { t: 'roundStart', n: this.round, scores: this.scores };
    this.net.send(msg); this._onRoundStart(msg.n, msg.scores);
  }
  _hostDeath(victim, killer) {
    if (this.state !== 'live' || !this.inRound.delete(victim)) return;
    const o = this.ops.get(victim); if (o) { o.hp = 0; o.shield = 0; }
    const m = { t: 'kill', killer, victim }; this.net.send(m); this._onKill(m);
    if (this.inRound.size <= 1) this._hostResolve([...this.inRound][0] || null, 'kill', m);   // last one standing wins the round
  }
  _hostResolve(winner, reason, last = null) {
    if (this.state !== 'live' && this.state !== 'countdown') return;
    if (winner) this.scores[winner] = (this.scores[winner] || 0) + 1;
    const msg = { t: 'roundEnd', winner, reason, killer: last?.killer, victim: last?.victim, scores: { ...this.scores },
      over: Object.values(this.scores).some(s => s >= RULES.roundsToWin) };
    this.net.send(msg); this._onRoundEnd(msg);
    if (!msg.over) { clearTimeout(this._next); this._next = setTimeout(() => this._hostNext(), RULES.respawnSeconds * 1000); }
  }
  _hostNext() {
    if (!this.running || this.state !== 'roundover') return;
    if (this._online().length < 2) { this._onAlone(); return; }
    this._hostBeginRound();
  }
  _hostTimeout() {
    const life = (id) => id === this.id ? this.me.health.hp + this.me.health.shield : this.ops.get(id).hp + this.ops.get(id).shield;
    const r = [...this.inRound].filter(id => id === this.id || this.ops.has(id)).map(id => [id, life(id)]).sort((a, b) => b[1] - a[1]);
    this._hostResolve(r[0] && (!r[1] || r[0][1] > r[1][1]) ? r[0][0] : null, 'time');
  }
  _onLeft(id) {        // host only: a phone disconnected
    this._players(); this.scanned.delete(id);
    this.hud.killfeed(`<bdi>${esc(this._name(id))}</bdi> התנתק/ה`);
    if (this.scan?.target === id) this._scanNext();
    this._checkScan();
    if (this._online().length < 2) { if (this.state !== 'over') { this._onAlone(); } return; }
    if (this.inRound.delete(id) && this.inRound.size <= 1) this._hostResolve([...this.inRound][0] || null, 'left');
  }
  _onAlone() { this.state = 'alone'; this._setFireOff(); $('round-overlay').classList.add('hidden'); this.hud.center('כל שאר השחקנים התנתקו. אפשר לחזור לחדר עם אותו קוד', 0); }
  _onKill(m) {
    const o = this.ops.get(m.victim); if (o) { o.hp = 0; o.shield = 0; }
    if (m.killer === this.id) this.me.stats.kills++;
    this.hud.kill(this._name(m.killer), this._name(m.victim)); this._players();
  }

  // ---------------- round flow (both phones) ----------------
  _onMatchStart() {
    this.state = 'idle'; this.hud.hideCenter();
    this.scores = {}; this.me.stats = newStats(); for (const o of this.ops.values()) o.stats = null;
    $('final-overlay').classList.add('hidden'); $('fin-msg').textContent = '';
    this._score(); this._players();
  }
  _onRoundStart(n, scores) {
    this.round = n; this.scores = { ...scores };
    $('round-overlay').classList.add('hidden'); $('final-overlay').classList.add('hidden');
    clearInterval(this._roTimer);
    this.me.health.reset(); this.arsenal.resetAll(); this.view.setWeapon('rifle'); this.setAds(false);
    for (const o of this.ops.values()) { o.hp = o.online ? RULES.maxHp : 0; o.shield = o.online ? RULES.maxShield : 0; }
    this.pending = []; this.identity.reset(); this.hud.hideCenter();
    this.net.send({ t: 'state', ...this.me.health.snapshot() });
    this._score(); this._players();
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
    this._score(); this._players();
    const won = m.winner === this.id, draw = !m.winner;
    this.hud.hideCenter();
    const t = $('ro-title');
    t.textContent = draw ? 'תיקו' : won ? 'ניצחון' : 'הפסד';
    t.className = 'ro-title ' + (draw ? '' : won ? 'win' : 'lose');
    const nm = (id) => `<b><bdi>${esc(this._name(id))}</bdi></b>`;
    $('ro-sub').innerHTML = draw ? 'הזמן נגמר — תיקו'
      : m.reason === 'time' ? `הזמן נגמר — ל${nm(m.winner)} נשארו הכי הרבה חיים`
      : m.reason === 'left' ? `${nm(m.winner)} נשאר/ה אחרון/ה`
      : `${nm(m.killer)} חיסל את ${nm(m.victim)}` + (m.winner !== m.killer ? ` · ${nm(m.winner)} ניצח/ה בסיבוב` : '');
    $('ro-score').innerHTML = `<span class="sc-line">${[this.id, ...this.opIds].map(id =>
      `<span class="sc-p"><bdi>${esc(this._name(id))}</bdi> <b${id === this.id ? ' style="color:var(--amber)"' : ''}>${this.scores[id] || 0}</b></span>`).join('')}</span>`;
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
    const all = [this.id, ...this.opIds].sort((a, b) => (this.scores[b] || 0) - (this.scores[a] || 0));
    const won = all[0] === this.id;
    const t = $('fin-title'); t.textContent = won ? 'ניצחת במשחק' : 'הפסדת במשחק'; t.className = 'ro-title ' + (won ? 'win' : 'lose');
    const row = (name, score, s, me) => {
      const acc = s && s.shots ? Math.round(s.hits / s.shots * 100) + '%' : '—';
      return `<tr class="${me ? 'me' : ''}"><td><bdi>${esc(name)}</bdi></td><td>${score}</td><td>${s ? s.kills : '—'}</td><td>${s ? s.dmg : '—'}</td><td>${acc}</td></tr>`;
    };
    $('fin-table').innerHTML = `<tr><th>שחקן</th><th>סיבובים</th><th>חיסולים</th><th>נזק</th><th>דיוק</th></tr>` +
      all.map(id => row(this._name(id), this.scores[id] || 0, id === this.id ? this.me.stats : this.ops.get(id)?.stats, id === this.id)).join('');
    ov.classList.remove('hidden');
  }

  _score() { this.hud.score(this.scores[this.id] || 0, Math.max(0, ...this.opIds.map(id => this.scores[id] || 0))); }
  _players() {
    const me = this.me.health;
    this.hud.players([
      { name: this.me.name, hp: me.hp, shield: me.shield, score: this.scores[this.id] || 0, me: true, online: true },
      ...[...this.ops.values()].map(o => ({ name: o.name, hp: o.hp, shield: o.shield, score: this.scores[o.id] || 0, online: o.online })),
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

    // the only target in a match is the opponent's phone
    const canvas = $('fx-canvas'), playing = this.state === 'live' || this.state === 'countdown' || !!this.scan;
    let box = null, onTgt = false;
    if (!this.drones) {
      const aim = this.cam.toVideo(innerWidth / 2, innerHeight / 2);
      const ph = this.detector.tick(now, aim);
      onTgt = this.detector.hit(aim);
      if (ph && playing) {
        const a = this.cam.toScreen(ph.x0, ph.y0), b = this.cam.toScreen(ph.x1, ph.y1);
        box = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: a.y, y1: b.y, hot: onTgt };
      }
    }
    const g = drawTargets(canvas, box ? [box] : []);
    if (this.drones) { this.drones.update(dt, now); this.drones.render(g, now); onTgt = this.drones.aimed(); }
    this.fx.render(g, now, dt);
    const who = box && !this.scan ? this.ops.get(this._target()) : null;
    this.hud.targetTag(box && !this.scan ? { x: (box.x0 + box.x1) / 2, y: box.y0 } : null, who ? who.name : 'מזהה…', who ? who.hp : 0, who ? who.shield : 0);
    if (this.scan && !this.scan.list && this.detector.sigState !== this._sigSt) { this._sigSt = this.detector.sigState; this._scanUi(); }
    this.hud.crosshair(this.arsenal.spread(), onTgt);

    if (this.state === 'live' && !this.drones) {
      const left = (this.roundEndsAt - now) / 1000;
      this.hud.timer(left, this.round);
      if (left <= 0 && this.isHost) this._hostTimeout();
    }
    this.pickups.onFrame(now, this.cam.video);
  }

  destroy() {
    this.running = false; this.state = 'idle';
    clearInterval(this._roTimer); clearTimeout(this._autoR); clearTimeout(this._next); clearTimeout(this._scanTimer);
    this.scan = null; document.body.classList.remove('scanning'); $('scan-box').classList.add('hidden');
    removeEventListener('keydown', this._keydown); removeEventListener('keyup', this._keyup);
    const scr = $('screen-game');
    scr.removeEventListener('mousedown', this._mouse);
    for (const [ev, fn] of Object.entries(this._scrH || {})) scr.removeEventListener(ev, fn);
    this.hud.targetTag(null); drawTargets($('fx-canvas'), []);
    ['round-overlay', 'final-overlay', 'menu-overlay'].forEach(id => $(id).classList.add('hidden'));
    this.hud.hideCenter(); clearInterval(this.drones?._t);
    document.body.classList.remove('drone-mode');
    this.detector.destroy(); $('loading-ai').classList.add('hidden');
    this.net.close(); this.setAds(false);
  }
}
