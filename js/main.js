// App shell: screens, start menu, permission, lobby. Creates a Game when the match starts.
import { store } from './storage.js';
import { unlockAudio, setSound, sfx } from './audio.js';
import { Camera, keepAwake, goLandscapeFullscreen, exitFullscreen, isMobile, isFullscreen, canFullscreen } from './camera.js';
import { PeerNet, PracticeNet } from './net.js';
import { Game } from './game.js';
import { esc } from './hud.js';
import { ViewTracker } from './orientation.js';

const $ = (id) => document.getElementById(id);
const camera = new Camera($('cam'));
let viewTracker = null;
let net = null, game = null, pendingAction = null, playerName = '';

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
  sound: store.get('sound', true), tapfire: store.get('tapfire', false), desktop: isMobile() ? false : store.get('desktop', true),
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
// The desktop webcam test is for computers only: phones always use the rear camera.
if (isMobile()) $('opt-desktop').closest('label').classList.add('hidden');

function myName() {
  const n = nameIn.value.trim().slice(0, 12);
  if (!n) { $('start-msg').textContent = 'קודם בחרו שם שחקן.'; nameIn.focus(); return null; }
  store.set('name', n); playerName = n; return n;
}

// ---------- start actions ----------
$('btn-join-open').onclick = () => { $('join-box').classList.toggle('hidden'); $('in-code').focus(); };
$('in-code').addEventListener('input', (e) => (e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
$('btn-create').onclick = () => begin('create');
$('btn-join').onclick = () => {
  const c = $('in-code').value.trim();
  if (c.length !== 5) { $('start-msg').textContent = 'לקוד החדר יש 5 תווים.'; return; }
  begin('join', c);
};
$('btn-practice').onclick = () => begin('practice');

function begin(action, code) {
  if (!myName()) return;
  unlockAudio();
  // iOS motion permission (for weapon sway) must be asked from a tap
  // iPhone: motion + orientation permission must be asked from this tap (used for sway and the drone mode)
  ViewTracker.requestPermission();
  pendingAction = { action, code };
  if (camera.stream) return afterCamera();
  $('perm-msg').textContent = '';
  show('screen-perm');
}

$('btn-perm').onclick = async () => {
  unlockAudio();
  if (!ViewTracker.permission) ViewTracker.requestPermission();
  $('perm-msg').textContent = 'מפעיל מצלמה…';
  if (!navigator.mediaDevices?.getUserMedia) {
    $('perm-msg').textContent = 'הדפדפן הזה לא יכול להשתמש במצלמה. פתחו את הקישור בספארי (אייפון) או בכרום (אנדרואיד).';
    return;
  }
  try { await camera.start(opts.desktop); afterCamera(); }
  catch (e) {
    console.error(e);
    $('perm-msg').textContent = e.name === 'NotAllowedError'
      ? 'המצלמה חסומה. אשרו גישה למצלמה לאתר הזה בהגדרות הדפדפן ונסו שוב.'
      : 'לא הצלחנו להפעיל את המצלמה: ' + (e.message || e.name);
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
  net?.close(); net = new PeerNet(playerName);
  renderLobby();
  let count = 0;
  net.on('roster', (players) => { if (!game) { if (players.length > count && count) sfx.join(); count = players.length; renderLobby(); } });
  net.on('msg', (m) => { if (m.t === 'go' && !game) startGame(); });
  net.on('closed', () => { if (!game) $('lobby-status').textContent = 'המארח סגר את החדר.'; });
  net.on('error', (e) => { if (!game) $('lobby-status').textContent = e.message || String(e.type || e); });
  try {
    if (action === 'create') {
      const c = await net.host();
      $('lobby-code').textContent = c; renderQR(c);
      $('lobby-status').textContent = 'ממתינים לשחקנים…';
    } else {
      $('lobby-code').textContent = code.toUpperCase(); renderQR(code.toUpperCase());
      $('lobby-status').textContent = 'מצטרף לחדר…';
      await net.join(code);
      $('lobby-status').textContent = 'מחובר! ממתינים שהמארח יתחיל.';
    }
  } catch (e) { $('lobby-status').textContent = e.message || 'החיבור נכשל.'; }
}

function renderLobby() {
  const host = net?.role === 'host', list = net?.players.length ? net.players : [{ id: null, name: playerName }];
  $('lobby-players').innerHTML = list.map(p => {
    const notes = [p.id === 'p0' ? 'מארח' : '', p.id === net?.id ? 'אתה' : ''].filter(Boolean).join(' · ');
    return `<li><bdi>${esc(p.name)}</bdi> <em>${notes}</em></li>`;
  }).join('') + (list.length < 2 ? `<li style="opacity:.5">ממתינים לשחקנים…</li>` : '');
  const canStart = host && list.length > 1;
  $('btn-start-match').classList.toggle('hidden', !canStart);
  if (canStart) $('lobby-status').textContent = list.length > 2
    ? `${list.length} שחקנים. עמדו יחד: אחרי ההתחלה כל אחד סורק את הטלפונים של האחרים.`
    : 'מוכנים! אפשר להתחיל, או לחכות לעוד שחקנים.';
  else if (host) $('lobby-status').textContent = 'ממתינים לשחקנים…';
}

function renderQR(code) {
  const url = location.origin + location.pathname + '?room=' + code;
  if (!window.qrcode) { $('lobby-qr').textContent = url; return; }
  const q = window.qrcode(0, 'M'); q.addData(url); q.make();
  $('lobby-qr').innerHTML = q.createImgTag(5, 0);
}

$('btn-start-match').onclick = () => { unlockAudio(); net.locked = true; net.send({ t: 'go' }); startGame(); };
$('btn-leave-lobby').onclick = () => { net?.close(); net = null; exitFullscreen(); show('screen-start'); };

// ---------- game ----------
function startGame() {
  show('screen-game');
  goLandscapeFullscreen(); keepAwake(true);
  camera.video.play().catch(() => {});
  game = new Game({ camera, net, onExit: exitGame });
  if (net.role === 'host') setTimeout(() => game && game.startMatch(), 400);
}

function startPractice() {
  net?.close(); net = new PracticeNet(playerName);
  show('screen-game');
  goLandscapeFullscreen(); keepAwake(true);
  camera.video.play().catch(() => {});
  viewTracker ||= new ViewTracker();
  game = new Game({ camera, net, onExit: exitGame, viewTracker });
  setTimeout(() => game && game.startMatch(), 300);
}

function exitGame() {
  game?.destroy(); game = null; net = null;
  keepAwake(false); exitFullscreen();
  show('screen-start');
}

$('btn-menu').onclick = () => { $('btn-rescan').classList.toggle('hidden', !game?.many || !!game?.drones); $('menu-overlay').classList.remove('hidden'); };
// full screen: a real tap is needed, so it's a button (and also the first tap in the game)
$('btn-fs').onclick = (e) => {
  e.stopPropagation();
  if (canFullscreen()) goLandscapeFullscreen();
  else $('fs-help').classList.remove('hidden');      // iPhone: explain "Add to Home Screen"
};
$('btn-fs-ok').onclick = () => $('fs-help').classList.add('hidden');
$('screen-game').addEventListener('pointerdown', () => { if (canFullscreen() && !isFullscreen() && isMobile()) goLandscapeFullscreen(); }, { capture: true });
document.body.classList.toggle('is-fs', isFullscreen());
$('btn-resume').onclick = () => $('menu-overlay').classList.add('hidden');
$('btn-rescan').onclick = () => { $('menu-overlay').classList.add('hidden'); if (game?.many && !game.drones) game.startScan(); };
$('btn-quit').onclick = exitGame;
$('btn-exit').onclick = exitGame;
$('btn-rematch').onclick = () => game?.startMatch();

window.__tagops = () => game; // debug handle

// ---------- deep link: ?room=CODE ----------
const qp = new URLSearchParams(location.search).get('room');
if (qp) {
  $('join-box').classList.remove('hidden'); $('in-code').value = qp.toUpperCase().slice(0, 5);
  $('start-msg').textContent = nameIn.value ? 'לחצו הצטרף כדי להיכנס לחדר.' : 'כתבו שם שחקן ולחצו הצטרף.';
}

// ---------- PWA ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
