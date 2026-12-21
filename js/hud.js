// HUD + screen effects. Pure view: reads state, never changes game rules.
import { RULES } from './config.js';
import { ICONS } from './weaponArt.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Hud {
  constructor() {
    this.el = {
      shield: $('bar-shield'), hp: $('bar-hp'), vShield: $('val-shield'), vHp: $('val-hp'),
      mag: $('ammo-mag'), res: $('ammo-res'), ammo: document.querySelector('.ammo'), icon: $('weapon-icon'),
      prompt: $('reload-prompt'), rbar: $('reload-bar'), timer: $('hud-timer'), round: $('hud-round'),
      scMe: $('sc-me'), scOp: $('sc-op'), players: $('player-list'), feed: $('killfeed'),
      cross: $('crosshair'), hit: $('hitmarker'), vig: $('fx-vignette'), dmg: $('fx-damage'), crack: $('fx-crack'),
      tag: $('target-tag'), center: $('center-msg'),
    };
    this.el.crack.style.backgroundImage = `url("${crackSvg()}")`;
    this._iconKind = null;
  }

  health(h) {
    const s = h.shield / RULES.maxShield, p = h.hp / RULES.maxHp;
    this.el.shield.style.width = (s * 100) + '%';
    this.el.hp.style.width = (p * 100) + '%';
    this.el.hp.style.background = `hsl(${Math.round(p * 125)}, 80%, 52%)`;
    this.el.vShield.textContent = Math.ceil(h.shield); this.el.vHp.textContent = Math.ceil(h.hp);
    this.el.vig.classList.toggle('on', h.hp > 0 && h.hp < RULES.lowHp);
  }

  ammo(arsenal) {
    const w = arsenal.current;
    this.el.mag.textContent = w.mag; this.el.res.textContent = w.reserve;
    this.el.ammo.classList.toggle('empty', w.mag === 0);
    this.el.prompt.classList.toggle('hidden', !(w.mag === 0 && !arsenal.reloading));
    this.el.prompt.textContent = w.reserve > 0 ? 'נגמרה המחסנית · טעינה' : 'אין תחמושת · החליפו נשק';
    if (this._iconKind !== w.def.id) { this.el.icon.innerHTML = ICONS[w.def.id]; this._iconKind = w.def.id; }
  }
  reloadProgress(p) {
    this.el.rbar.classList.toggle('hidden', p == null);
    if (p != null) this.el.rbar.firstElementChild.style.width = (p * 100) + '%';
  }
  crosshair(spreadPx, onTarget) {
    this.el.cross.style.setProperty('--gap', Math.max(4, spreadPx * 0.8) + 'px');
    this.el.cross.classList.toggle('on-target', !!onTarget);
  }
  timer(sec, round) {
    sec = Math.max(0, Math.ceil(sec));
    this.el.timer.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    this.el.timer.classList.toggle('low', sec <= 20);
    this.el.round.textContent = `סיבוב ${round}`;
  }
  score(me, op) { this.el.scMe.textContent = me; this.el.scOp.textContent = op; }

  players(list) {
    this.el.players.innerHTML = list.map(p => `
      <div class="pl ${p.me ? 'me' : ''}"><i class="dot ${p.online ? '' : 'off'}"></i>
        <span class="nm">${esc(p.name)}</span>
        <span class="mini"><div class="s"><i style="width:${p.shield / RULES.maxShield * 100}%"></i></div>
          <div class="h"><i style="width:${p.hp / RULES.maxHp * 100}%"></i></div></span>
        <b class="pts">${p.score}</b></div>`).join('');
  }

  killfeed(html) {
    const d = document.createElement('div'); d.className = 'kf'; d.innerHTML = html;
    this.el.feed.prepend(d);
    while (this.el.feed.children.length > 3) this.el.feed.lastChild.remove();
    setTimeout(() => d.remove(), 6000);
  }
  kill(killer, victim, head) {
    this.killfeed(`<b><bdi>${esc(killer)}</bdi></b> חיסל את <span class="v"><bdi>${esc(victim)}</bdi></span>${head ? ' ◎' : ''}`);
  }

  hitMarker(head) {
    const h = this.el.hit; h.classList.remove('show', 'head'); void h.offsetWidth;
    h.classList.add('show'); if (head) h.classList.add('head');
  }
  damageFlash() { const d = this.el.dmg; d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash'); }
  shieldCrack() { const c = this.el.crack; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); }

  center(text, ms = 1200) {
    const c = this.el.center; c.textContent = text; c.classList.remove('hidden');
    clearTimeout(this._ct); if (ms) this._ct = setTimeout(() => c.classList.add('hidden'), ms);
  }
  hideCenter() { this.el.center.classList.add('hidden'); }

  /** floating name + bars above the detected opponent */
  targetTag(pos, name, hp, shield) {
    const t = this.el.tag;
    if (!pos) { t.classList.add('hidden'); return; }
    t.classList.remove('hidden');
    t.style.left = pos.x + 'px';
    // keep it clear of the top HUD (timer / player list)
    t.style.top = Math.max(innerHeight * 0.17 + 40, pos.y - 8) + 'px';
    const key = name + '|' + hp + '|' + shield;
    if (key !== this._tagKey) {   // only touch the DOM when something changed
      this._tagKey = key;
      t.querySelector('.tt-name').textContent = name;
      t.querySelector('.sh i').style.width = (shield / RULES.maxShield * 100) + '%';
      t.querySelector('.hp i').style.width = (hp / RULES.maxHp * 100) + '%';
    }
  }
}

/** draw corner brackets around detected people on the fx canvas */
export function drawTargets(canvas, boxes) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  for (const b of boxes) {
    const L = Math.min(26, (b.x1 - b.x0) * 0.25);
    g.strokeStyle = b.phone ? 'rgba(90,200,255,.85)' : b.hot ? 'rgba(255,70,60,.95)' : 'rgba(255,190,80,.75)';
    g.lineWidth = 3; g.beginPath();
    for (const [x, y, dx, dy] of [[b.x0, b.y0, 1, 1], [b.x1, b.y0, -1, 1], [b.x0, b.y1, 1, -1], [b.x1, b.y1, -1, -1]]) {
      g.moveTo(x + dx * L, y); g.lineTo(x, y); g.lineTo(x, y + dy * L);
    }
    g.stroke();
    if (b.head) { g.beginPath(); g.arc(b.head.x, b.head.y, b.head.r, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(255,80,80,.35)'; g.lineWidth = 1.5; g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]); }
  }
  return g;
}

function crackSvg() {
  // procedural "shield shatter" cracks radiating from the center, tinted shield-blue
  let paths = '';
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 16; i++) {
    let a = (i / 16) * Math.PI * 2 + rnd(-0.15, 0.15), r = rnd(30, 80), x = 800 + Math.cos(a) * r, y = 450 + Math.sin(a) * r;
    let d = `M${x.toFixed(0)} ${y.toFixed(0)}`;
    for (let k = 0; k < 6; k++) { a += rnd(-0.35, 0.35); r += rnd(90, 170); d += ` L${(800 + Math.cos(a) * r).toFixed(0)} ${(450 + Math.sin(a) * r * 0.75).toFixed(0)}`; }
    paths += `<path d='${d}'/>`;
  }
  for (let ring = 1; ring <= 2; ring++) {
    let d = ''; const R = ring * 170;
    for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2; d += `${i ? 'L' : 'M'}${(800 + Math.cos(a) * R * rnd(.85, 1.15)).toFixed(0)} ${(450 + Math.sin(a) * R * .75 * rnd(.85, 1.15)).toFixed(0)} `; }
    paths += `<path d='${d}'/>`;
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'>
    <rect width='1600' height='900' fill='rgba(56,182,255,0.10)'/>
    <g fill='none' stroke='rgba(190,235,255,0.85)' stroke-width='3' stroke-linejoin='round'>${paths}</g>
    <g fill='none' stroke='rgba(56,182,255,0.6)' stroke-width='9' opacity='.35'>${paths}</g></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
export { esc };
