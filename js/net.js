// Networking: WebRTC data channel via PeerJS (free public signaling server, no account).
// Phones talk directly to each other; the PeerJS cloud is used only to introduce them.
import { Emitter } from './events.js';
import { Health } from './health.js';
import { RULES } from './config.js';

const PREFIX = 'tagops-v1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const makeCode = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

/** Common interface: role ('host'|'guest'), send(msg), events: open, msg, peerLeft, error */
export class PeerNet extends Emitter {
  constructor() { super(); this.peer = null; this.conn = null; this.role = null; this.code = null; }

  _newPeer(id) {
    if (!window.Peer) throw new Error('Network library failed to load. Check your internet.');
    return new window.Peer(id, { debug: 1 });
  }

  host() {
    return new Promise((resolve, reject) => {
      this.role = 'host';
      const attempt = (n) => {
        this.code = makeCode();
        const p = this._newPeer(PREFIX + this.code);
        p.on('open', () => { this.peer = p; resolve(this.code); });
        p.on('error', (e) => {
          if (e.type === 'unavailable-id' && n < 4) { p.destroy(); attempt(n + 1); }
          else if (!this.peer) reject(e); else this.emit('error', e);
        });
        p.on('connection', (c) => {
          if (this.conn && this.conn.open) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); }); return; }
          this._bind(c);
        });
        p.on('disconnected', () => { try { p.reconnect(); } catch {} });
      };
      attempt(0);
    });
  }

  join(code) {
    return new Promise((resolve, reject) => {
      this.role = 'guest'; this.code = code.toUpperCase();
      const p = this._newPeer();
      let done = false;
      const fail = (e) => { if (!done) { done = true; reject(e); } else this.emit('error', e); };
      p.on('error', (e) => fail(e.type === 'peer-unavailable' ? new Error('Room not found. Check the code.') : e));
      p.on('open', () => {
        this.peer = p;
        const c = p.connect(PREFIX + this.code, { reliable: true });
        this._bind(c);
        c.on('open', () => { if (!done) { done = true; resolve(); } });
        setTimeout(() => fail(new Error('Could not reach the room. Are both phones online?')), 15000);
      });
    });
  }

  _bind(c) {
    this.conn = c;
    c.on('open', () => this.emit('open'));
    c.on('data', (m) => { if (m && m.t === 'full') { this.emit('error', new Error('Room is full')); return; } this.emit('msg', m); });
    c.on('close', () => { if (this.conn === c) { this.conn = null; this.emit('peerLeft'); } });
    c.on('error', (e) => this.emit('error', e));
  }

  get connected() { return !!(this.conn && this.conn.open); }
  send(m) { if (this.connected) try { this.conn.send(m); } catch (e) { console.warn(e); } }
  close() { try { this.conn?.close(); } catch {} try { this.peer?.destroy(); } catch {} this.conn = this.peer = null; }
}

/**
 * Practice mode: a local "bot" opponent that behaves like a remote player.
 * It speaks the same message protocol, so the game code has a single path.
 */
export class PracticeNet extends Emitter {
  constructor() {
    super(); this.role = 'host'; this.code = 'SOLO';
    this.bot = new Health();
  }
  get connected() { return true; }
  start() { setTimeout(() => { this.emit('open'); this.emit('msg', { t: 'hello', name: 'TARGET', bot: true }); }, 50); }
  send(m) {
    setTimeout(() => {
      if (m.t === 'hit') {
        const r = this.bot.damage(m.dmg);
        this.emit('msg', { t: 'state', ...this.bot.snapshot() });
        if (r.died) this.emit('msg', { t: 'dead', by: m.by });
      } else if (m.t === 'roundStart' || m.t === 'matchStart') {
        this.bot.reset(); this.emit('msg', { t: 'state', ...this.bot.snapshot() });
      } else if (m.t === 'rematch') { /* host handles locally */ }
    }, 30);
  }
  close() {}
}
export { RULES };
