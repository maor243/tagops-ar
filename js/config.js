// Central game rules. Tweak numbers here; every module reads from this file.
export const RULES = {
  maxHp: 100,
  maxShield: 50,
  lowHp: 30,
  roundsToWin: 3,          // best of 5
  roundSeconds: 180,
  respawnSeconds: 5,
  startCountdown: 3,
};

export const WEAPONS = {
  rifle: {
    id: 'rifle', name: 'AR-7 CARBINE',
    mag: 30, reserve: 60, auto: true, rpm: 480,          // ~8 shots/sec
    reload: 2500, swapIn: 520,
    dmgBody: 20, dmgHead: 40,
    spreadHip: 30, spreadAds: 5, bloomPerShot: 5, bloomMax: 26,  // px (screen)
    recoil: { kick: 16, rise: 9, rot: 3.2 },
  },
  pistol: {
    id: 'pistol', name: 'P-15 SIDEARM',
    mag: 15, reserve: 45, auto: false, rpm: 400,
    reload: 1500, swapIn: 300,
    dmgBody: 15, dmgHead: 30,
    spreadHip: 22, spreadAds: 4, bloomPerShot: 7, bloomMax: 18,
    recoil: { kick: 10, rise: 14, rot: 6 },
  },
};

export const ADS_ZOOM = 1.5;

// Version 2 (not active in V1): pickup and zone definitions consumed by js/pickups.js
export const PICKUPS = {
  enabled: false,
  respawnSeconds: 45,
  spawnEverySeconds: 20,
  types: {
    ammo:   { label: 'AMMO',   apply: 'refillReserve' },
    health: { label: 'HEALTH', apply: 'heal', amount: 50 },
    shield: { label: 'SHIELD', apply: 'addShield', amount: 25 },
  },
};
