# TAG OPS AR — real-life laser tag in the browser

Open the link on 2-6 phones, create/join a room, and tag each other through the rear camera.

## Code map (Version 2 plugs into these)
| File | Role |
|---|---|
| `js/config.js` | All rules & numbers: HP/shield, weapons, rounds, V2 pickups |
| `js/weapons.js` | Weapon logic: ammo, fire rate, reload, spread, switching |
| `js/weaponView.js`, `js/weaponArt.js` | First-person weapon art, sway, recoil, flash, shells, ADS |
| `js/health.js` | Damage model (shield first, then HP), heal/addShield for pickups |
| `js/detection.js` | Finds the opponent's phone (the only target) in a crop around the crosshair; model runs in `js/detectWorker.js` |
| `js/identify.js` | 3+ players: tells phones apart by how they look (scan before the match), no stickers |
| `js/net.js` | PeerJS (WebRTC) rooms for 2-6 players; the host's phone relays messages |
| `js/hud.js` | HUD, hit markers, damage flash, shield crack, vignette, name tags |
| `js/game.js` | Match/round flow; host is referee |
| `js/pickups.js` | **V2**: house map (IndexedDB), QR markers, pickups, zones — hooks already called by the game |
| `js/camera.js` | Camera, zoom, screen↔video mapping, wake lock, fullscreen |
| `js/audio.js` | All sounds synthesized with Web Audio (no samples) |

Desktop test: tick "Desktop webcam test". Keys: Space = fire, E / right-click = aim, R = reload, Q = swap.
