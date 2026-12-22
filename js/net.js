// Networking: WebRTC data channels via PeerJS (free public signaling server, no account).
// Star layout: every phone talks to the host's phone, and the host passes messages on.
// Every message carries `from` (player id, stamped by the host) and optionally `to` (one player only).
import { Emitter } from './events.js';

const PREFIX = 'tagops-v2-';        // new number = old versions can't join by mistake
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 6;
export const makeCode = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const cleanName = (n) => String(n || 'שחקן').trim().slice(0, 12) || 'שחקן';

/** Events: roster(players), msg(m), left(id), rejoin(id), closed, error(e). players = [{ id, name, online }] */
export class PeerNet extends Emitter {
  constructor(name) {
    super(); this.name = cleanName(name); this.peer = null; this.conn = null; this.role = null; this.code = null;
    this.id = null; this.players = []; this.conns = new Map(); this.locked = false; this._next = 1;
  }

  _newPeer(id) {
    if (!window.Peer) throw new Error('רכיב הרשת לא נטען. בדקו את החיבור לאינטרנט.');
    return new window.Peer(id, { debug: 1 });
  }

  // ---------------- host ----------------
  host() {
    return new Promise((resolve, reject) => {
      this.role = 'host'; this.id = 'p0'; this.players = [{ id: 'p0', name: this.name, online: true }];
      const attempt = (n) => {
        this.code = makeCode();
        const p = this._newPeer(PREFIX + this.code);
        p.on('open', () => { if (!this.peer) { this.peer = p; resolve(this.code); this.emit('roster', this.players); } });
        p.on('error', (e) => {
          if (e.type === 'unavailable-id' && !this.peer && n < 4) { p.destroy(); attempt(n + 1); }
          else if (!this.peer) reject(e); else this.emit('error', e);
        });
        p.on('connection', (c) => this._accept(c));
        p.on('disconnected', () => { if (!p.destroyed) try { p.reconnect(); } catch {} });
      };
      attempt(0);
    });
  }
  _accept(c) {
    let id = null;
    const refuse = (text) => { try { c.send({ t: 'refused', text }); } catch {} setTimeout(() => c.close(), 400); };
    c.on('data', (m) => {
      if (!m || typeof m !== 'object') return;
      if (!id) {
        if (m.t !== 'hello') return;
        const name = cleanName(m.name), back = this.players.find(p => !p.online && p.name === name);
        if (back) id = back.id;                                             // same player came back
        else if (this.locked) return refuse('המשחק כבר התחיל. חכו למשחק הבא.');
        else if (this.players.length >= MAX_PLAYERS) return refuse('החדר מלא');
        else id = 'p' + this._next++;
        if (back) back.online = true;
        else {
          let nm = name; for (let k = 2; this.players.some(p => p.name === nm); k++) nm = name.slice(0, 10) + ' ' + k;
          this.players.push({ id, name: nm, online: true });
        }
        this.conns.set(id, c);
        c.send({ t: 'welcome', id, locked: this.locked });
        this._sendRoster(); if (back) this.emit('rejoin', id);
        return;
      }
      m.from = id;                                                          // nobody can pretend to be someone else
      if (m.to && m.to !== this.id) this._to(m.to, m);
      else {
        if (!m.to) for (const other of this.conns.keys()) if (other !== id) this._to(other, m);
        this.emit('msg', m);
      }
    });
    const gone = () => {
      if (!id || this.conns.get(id) !== c) return;
      this.conns.delete(id);
      const p = this.players.find(q => q.id === id);
      if (this.locked) p.online = false; else this.players = this.players.filter(q => q !== p);
      this._sendRoster(); this.emit('left', id);
    };
    c.on('close', gone); c.on('error', gone);
  }
  _to(id, m) { const c = this.conns.get(id); if (c?.open) try { c.send(m); } catch (e) { console.warn(e); } }
  _sendRoster() { for (const id of this.conns.keys()) this._to(id, { t: 'roster', players: this.players }); this.emit('roster', this.players); }

  // ---------------- guest ----------------
  join(code) {
    return new Promise((resolve, reject) => {
      this.role = 'guest'; this.code = code.toUpperCase();
      const p = this._newPeer();
      let done = false;
      const fail = (e) => { if (!done) { done = true; clearTimeout(timer); reject(e); } else this.emit('error', e); };
      const timer = setTimeout(() => { if (!done) fail(new Error('אי אפשר להגיע לחדר. כל הטלפונים מחוברים לאינטרנט?')); }, 15000);
      p.on('error', (e) => fail(e.type === 'peer-unavailable' ? new Error('החדר לא נמצא. בדקו את הקוד, ושכולם רעננו לגרסה החדשה.') : e));
      p.on('open', () => {
        if (this.peer) return;
        this.peer = p;
        const c = this.conn = p.connect(PREFIX + this.code, { reliable: true });
        c.on('open', () => c.send({ t: 'hello', name: this.name }));
        c.on('data', (m) => {
          if (!m || typeof m !== 'object') return;
          if (m.t === 'refused') return fail(new Error(m.text));
          if (m.t === 'welcome') { this.id = m.id; if (!done) { done = true; clearTimeout(timer); resolve(); } return; }
          if (m.t === 'roster') { this.players = m.players; this.emit('roster', this.players); return; }
          this.emit('msg', m);
        });
        c.on('close', () => { if (this.conn === c) { this.conn = null; this.emit('closed'); } });
        c.on('error', (e) => fail(e));
      });
    });
  }

  /** Send to everyone, or to one player when m.to is set. */
  send(m) {
    m = { ...m, from: this.id };
    if (this.role === 'host') { if (m.to) this._to(m.to, m); else for (const id of this.conns.keys()) this._to(id, m); }
    else if (this.conn?.open) try { this.conn.send(m); } catch (e) { console.warn(e); }
  }
  close() {
    const p = this.peer; this.peer = null; this.conn = null; this.conns.clear();
    try { p?.destroy(); } catch {}
    this._h = {};
  }
}

/** Solo practice: same interface, no network. */
export class PracticeNet extends Emitter {
  constructor(name) { super(); this.role = 'host'; this.id = 'p0'; this.code = 'SOLO'; this.players = [{ id: 'p0', name, online: true }, { id: 'p1', name: 'רחפנים', online: true }]; }
  send() {} close() {}
}
