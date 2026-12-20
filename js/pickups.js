// =====================================================================
// VERSION 2 MODULE — house map, QR/AprilTag markers, pickups and zones.
// Not active in V1 (PICKUPS.enabled = false). The game already calls the
// hooks below, so V2 only has to fill them in — no changes to game.js.
// =====================================================================
//
// Plan for V2:
//  • Markers: printable QR codes "TAGOPS:M:<id>" (works on iPhone + Android; decoded with
//    the BarcodeDetector API where available, else a small JS QR decoder on camera frames).
//  • Map setup mode: walk around, scan each marker, name it ("Kitchen", "Stairs");
//    the map is saved in IndexedDB (MapStore below) and the host sends it to the room
//    with a 'map' message.
//  • During a match the HOST spawns pickups at random markers every PICKUPS.spawnEverySeconds
//    and broadcasts {t:'pickupSpawn', marker, type}. Scanning a marker sends
//    {t:'pickupClaim', marker}; the host is the referee — first claim wins —
//    and replies {t:'pickupTaken', marker, by}. Respawn after PICKUPS.respawnSeconds.
//  • Effects use existing APIs: Health.heal(50), Health.addShield(25), Weapon.refillReserve().
//  • Zones: markers tagged 'safe' / 'capture'. King of the Hill = while the zone marker
//    is visible + recently scanned, the player scores a point per N seconds.
//  • Android-only extra: WebXR 'immersive-ar' with hit-test + anchors for marker-free placement.
//    iPhone Safari has no WebXR, so on iPhone the QR markers are the way (real room
//    scanning on iPhone would need a native ARKit app).
import { PICKUPS } from './config.js';

export const MapStore = {
  _db: null,
  async db() {
    if (this._db) return this._db;
    this._db = await new Promise((res, rej) => {
      const r = indexedDB.open('tagops-map', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('maps', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async save(map) {
    const db = await this.db();
    return new Promise((res, rej) => { const tx = db.transaction('maps', 'readwrite'); tx.objectStore('maps').put(map); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  },
  async load(id = 'house') {
    const db = await this.db();
    return new Promise((res) => { const r = db.transaction('maps').objectStore('maps').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
  },
};

/** Game-facing hooks. In V1 these are no-ops. */
export class PickupManager {
  constructor(game) { this.game = game; this.enabled = PICKUPS.enabled; this.active = new Map(); }
  onRoundStart() { if (!this.enabled) return; /* V2: host schedules spawns */ }
  onRoundEnd() { this.active.clear(); }
  onMessage(msg) { if (!this.enabled) return false; /* V2: pickupSpawn / pickupClaim / pickupTaken / map */ return false; }
  onFrame(now, video) { if (!this.enabled) return; /* V2: scan for markers in the camera feed */ }
}
