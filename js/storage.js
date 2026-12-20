// Small localStorage wrapper. The V2 house map uses IndexedDB through js/pickups.js.
const KEY = 'tagops.v1.';
export const store = {
  get(k, def) {
    try { const v = localStorage.getItem(KEY + k); return v === null ? def : JSON.parse(v); }
    catch { return def; }
  },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} },
};
