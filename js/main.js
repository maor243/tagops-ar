// App shell: screens, start menu, permission, lobby. Creates a Game when the match starts.
import { store } from './storage.js';
import { unlockAudio, setSound, sfx } from './audio.js';
import { Camera, keepAwake, goLandscapeFullscreen, exitFullscreen } from './camera.js';
import { PeerNet, PracticeNet } from './net.js';
import { Game } from './game.js';
import { esc } from './hud.js';

const $ = (id) => document.getElementById(id);
const camera = new Camera($('cam'));
let net = null, game = null, pendingAction = null, opName = null, playerName = '';

// ---------- screens ----------
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  document.body.classList.toggle('in-game', id === 'screen-game' || id === 'screen-lobby');
}

// ---------- settings ----------
const nameIn = $('in-name');
nameIn.value = store.get('name', '');
nameIn.addEventListener('input', () => store.set('name', nameIn.value.trim()));
const opts = {
  sound: store.get('sound', true), tapfire: store.get('tapfire', false), desktop: store.get('desktop', !('ontouchstart' in window)),
};
function applyOpts() {
  setSound(opts.sound);
  document.body.classList.toggle('tapfire', opts.tapfire);
  $('opt-sound').checked = $('opt-sound-2').checked = opts.sound;
  $('opt-tapfire').checked = $('opt-tapfire-2').checked = opts.tapfire;
  $('opt-desktop').checked = opts.desktop;
  Object.entries(opts).forEach(([k, v]) => store.set(k, v));
}
[['opt-sound', 'sound'], ['opt-sound-2', 'sound'], ['opt-tapfire', 'tapfire'], ['opt-tapfire-2', 'tapfire'], ['opt-desktop', 'desktop']]
  .forEach(([id, k]) => $(id).addEventListener('change', (e) => { opts[k] = e.target.checked; applyOpts(); }));
applyOpts();

function myName() {
  const n = nameIn.value.trim().slice(0, 12);
  if (!n) { $('start-msg').textContent = 'Pick a tag name first.'; nameIn.focus(); return null; }
  store.set('name', n); playerName = n; return n;
}

// ---------- start actions ----------
$('btn-join-open').onclick = () => { $('join-box').classList.toggle('hidden'); $('in-code').focus(); };
$('in-code').addEventListener('input', (e) => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
$('btn-create').onclick = () => begin('create');
$('btn-join').onclick = () => {
  const c = $('in-code').value.trim();
  if (c.length !== 5) { $('start-msg').textContent = 'Room codes have 5 characters.'; return; }
  begin('join', c);
};
$('btn-practice').onclick = () => begin('practice');

function begin(action, code) {
  if (!myName()) return;
  unlockAudio();
  // iOS motion permission (for weapon sway) must be asked from a tap
  try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => {}); } catch {}
  pendingAction = { action, code };
  if (camera.stream) return afterCamera();
  $('perm-msg').textContent = '';
  show('screen-perm');
}

$('btn-perm').onclick = async () => {
  unlockAudio();
  $('perm-msg').textContent = 'Starting camera…';
  if (!navigator.mediaDevices?.getUserMedia) {
    $('perm-msg').textContent = 'This browser cannot use the camera here. Open the link in Safari (iPhone) or Chrome (Android).';
    return;
  }
  try { await camera.start(opts.desktop); afterCamera(); }
  catch (e) {
    console.error(e);
    $('perm-msg').textContent = e.name === 'NotAllowedError'
      ? 'Camera blocked. Allow camera access for this site in your browser settings, then try again.'
      : 'Could not start the camera: ' + (e.message || e.name);
  }
};
$('btn-perm-cancel').onclick = () => show('screen-start');

async function afterCamera() {
  const { action, code } = pendingAction;
  if (action === 'practice') return startPractice();
  show('screen-lobby');
  goLandscapeFullscreen();
  $('btn-start-match').classList.add('hidden');
  $('lobby-qr').innerHTML = ''; $('lobby-code').textContent = '·····';
  net?.close(); net = new PeerNet(); opName = null;
  renderLobby();
  net.on('msg', lobbyMsg);
  net.on('open', () => net.send({ t: 'hello', name: playerName }));
  net.on('peerLeft', () => { if (!game) { opName = null; renderLobby(); $('lobby-status').textContent = 'Opponent left. Waiting…'; } });
  net.on('error', (e) => { if (!game) $('lobby-status').textContent = e.message || String(e.type || e); });
  try {
    if (action === 'create') {
      const c = await net.host();
      $('lobby-code').textContent = c; renderQR(c);
      $('lobby-status').textContent = 'Waiting for opponent to join…';
    } else {
      $('lobby-code').textContent = code.toUpperCase(); renderQR(code.toUpperCase());
      $('lobby-status').textContent = 'Joining room…';
      await net.join(code);
      $('lobby-status').textContent = 'Connected! Waiting for the host to start.';
    }
  } catch (e) { $('lobby-status').textContent = e.message || 'Connection failed.'; }
}

function lobbyMsg(m) {
  if (m.t === 'hello') { opName = String(m.name || 'Opponent').slice(0, 12); sfx.join(); renderLobby(); }
  if (m.t === 'go' && !game) startGame();
}

function renderLobby() {
  const me = playerName;
  const rows = [`<li>${esc(me)} <em>${net?.role === 'host' ? 'HOST · YOU' : 'YOU'}</em></li>`];
  rows.push(opName ? `<li>${esc(opName)} <em>${net?.role === 'host' ? 'JOINED' : 'HOST'}</em></li>` : `<li style="opacity:.5">Waiting for player… <em></em></li>`);
  $('lobby-players').innerHTML = rows.join('');
  const canStart = net?.role === 'host' && opName;
  $('btn-start-match').classList.toggle('hidden', !canStart);
  if (canStart) $('lobby-status').textContent = 'Ready! Spread out, then tap Start match.';
}

function renderQR(code) {
  const url = location.origin + location.pathname + '?room=' + code;
  if (!window.qrcode) { $('lobby-qr').textContent = url; return; }
  const q = window.qrcode(0, 'M'); q.addData(url); q.make();
  $('lobby-qr').innerHTML = q.createImgTag(5, 0);
}

$('btn-start-match').onclick = () => { unlockAudio(); net.send({ t: 'go' }); startGame(); };
$('btn-leave-lobby').onclick = () => { net?.close(); net = null; exitFullscreen(); show('screen-start'); };

// ---------- game ----------
function startGame() {
  show('screen-game');
  goLandscapeFullscreen(); keepAwake(true);
  camera.video.play().catch(() => {});
  net.off('msg', lobbyMsg);
  game = new Game({ camera, net, myName: playerName, opName, onExit: exitGame });
  if (net.role === 'host') setTimeout(() => game && game.startMatch(), 400);
}

function startPractice() {
  net?.close(); net = new PracticeNet(); opName = 'TARGET';
  show('screen-game');
  goLandscapeFullscreen(); keepAwake(true);
  camera.video.play().catch(() => {});
  game = new Game({ camera, net, myName: playerName, opName, onExit: exitGame });
  net.start();
  setTimeout(() => game && game.startMatch(), 300);
}

function exitGame() {
  game?.destroy(); game = null; net = null;
  keepAwake(false); exitFullscreen();
  show('screen-start');
}

$('btn-menu').onclick = () => $('menu-overlay').classList.remove('hidden');
$('btn-resume').onclick = () => $('menu-overlay').classList.add('hidden');
$('btn-quit').onclick = exitGame;
$('btn-exit').onclick = exitGame;
$('btn-rematch').onclick = () => game?.startMatch();

window.__tagops = () => game; // debug handle

// ---------- deep link: ?room=CODE ----------
const qp = new URLSearchParams(location.search).get('room');
if (qp) {
  $('join-box').classList.remove('hidden'); $('in-code').value = qp.toUpperCase().slice(0, 5);
  $('start-msg').textContent = nameIn.value ? 'Tap Join to enter the room.' : 'Enter your tag name, then tap Join.';
}

// ---------- PWA ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
