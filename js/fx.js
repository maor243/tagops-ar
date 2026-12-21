// Shot effects drawn on the fx canvas: bullet tracers, impact sparks, hit bursts, explosions.
export class Fx {
  constructor() { this.items = []; }

  tracer(x0, y0, x1, y1, color = '255,214,120') {
    this.items.push({ k: 'tracer', x0, y0, x1, y1, color, t: performance.now(), life: 90 });
  }
  /** kind: 'miss' (dust), 'hit' (orange sparks), 'head' (red burst), 'shield' (blue shards) */
  impact(x, y, kind = 'miss') {
    const now = performance.now();
    const col = { miss: '230,230,220', hit: '255,150,60', head: '255,60,60', shield: '90,190,255' }[kind];
    const n = kind === 'miss' ? 6 : kind === 'head' ? 18 : 12;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = (kind === 'miss' ? 40 : 120) + Math.random() * 160;
      this.items.push({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, col, t: now, life: 220 + Math.random() * 200, r: kind === 'miss' ? 1.6 : 2.2 });
    }
    this.items.push({ k: 'ring', x, y, col, t: now, life: kind === 'miss' ? 160 : 260, r0: kind === 'head' ? 14 : 8 });
    if (kind === 'miss') this.items.push({ k: 'dot', x, y, t: now, life: 900 });
  }
  explosion(x, y, size = 40) {
    const now = performance.now();
    this.items.push({ k: 'boom', x, y, t: now, life: 420, size });
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 320;
      this.items.push({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, col: Math.random() < .5 ? '255,180,60' : '255,90,40', t: now, life: 400 + Math.random() * 400, r: 2.5 });
    }
  }

  render(g, _now, dt) {
    if (!this.items.length) return;
    const now = performance.now();   // same clock as the effects' start times
    g.save(); g.globalCompositeOperation = 'lighter';
    const s = dt / 1000;
    this.items = this.items.filter(it => {
      const p = Math.max(0, (now - it.t) / it.life);
      if (p >= 1) return false;
      const a = 1 - p;
      if (it.k === 'tracer') {
        // a short bright streak travelling from the muzzle to the impact point
        const h = Math.min(1, p * 2.2), t0 = Math.max(0, h - 0.35);
        const ax = it.x0 + (it.x1 - it.x0) * t0, ay = it.y0 + (it.y1 - it.y0) * t0;
        const bx = it.x0 + (it.x1 - it.x0) * h, by = it.y0 + (it.y1 - it.y0) * h;
        const gr = g.createLinearGradient(ax, ay, bx, by);
        gr.addColorStop(0, `rgba(${it.color},0)`); gr.addColorStop(1, `rgba(${it.color},${0.95 * a})`);
        g.strokeStyle = gr; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      } else if (it.k === 'spark') {
        it.x += it.vx * s; it.y += it.vy * s; it.vy += 500 * s;
        g.fillStyle = `rgba(${it.col},${a})`;
        g.beginPath(); g.arc(it.x, it.y, it.r * (0.5 + a), 0, 6.283); g.fill();
      } else if (it.k === 'ring') {
        g.strokeStyle = `rgba(${it.col},${a * 0.9})`; g.lineWidth = 2;
        g.beginPath(); g.arc(it.x, it.y, it.r0 + p * 22, 0, 6.283); g.stroke();
      } else if (it.k === 'dot') {
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = `rgba(20,20,20,${0.55 * a})`;
        g.beginPath(); g.arc(it.x, it.y, 2.5, 0, 6.283); g.fill();
        g.globalCompositeOperation = 'lighter';
      } else if (it.k === 'boom') {
        const r = it.size * (0.4 + p * 1.6);
        const gr = g.createRadialGradient(it.x, it.y, 0, it.x, it.y, r);
        gr.addColorStop(0, `rgba(255,250,220,${a})`); gr.addColorStop(0.35, `rgba(255,170,50,${a * 0.9})`);
        gr.addColorStop(1, 'rgba(255,60,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(it.x, it.y, r, 0, 6.283); g.fill();
      }
      return true;
    });
    g.restore();
  }
}
