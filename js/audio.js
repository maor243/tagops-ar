// All sounds are synthesized live with the Web Audio API: original, no samples, no licensing issues.
let ctx = null, master = null, noiseBuf = null, verb = null;
let enabled = true;

export function setSound(on) { enabled = on; if (master) master.gain.value = on ? 0.9 : 0; }
export function soundOn() { return enabled; }

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    verb = makeRoom();
  }
  if (ctx.state === 'suspended') ctx.resume();
  // iOS: play a silent buffer inside the gesture to fully unlock
  const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
}

// Short synthetic "indoor room" reverb
function makeRoom() {
  const len = ctx.sampleRate * 0.9, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const conv = ctx.createConvolver(); conv.buffer = ir;
  const g = ctx.createGain(); g.gain.value = 0.28;
  conv.connect(g).connect(master);
  return conv;
}

const ok = () => ctx && enabled;
function noise(t, dur, { type = 'lowpass', freq = 2000, q = 0.7, gain = 1, attack = 0.001, decay = dur, toVerb = false, freqEnd } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(f).connect(g).connect(master);
  if (toVerb) g.connect(verb);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(t, dur, { type = 'sine', f0 = 440, f1, gain = 0.4, attack = 0.002, toVerb = false } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); if (toVerb) g.connect(verb);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  shot(kind) {
    if (!ok()) return; const t = ctx.currentTime;
    if (kind === 'rifle') {
      noise(t, 0.22, { freq: 5200, freqEnd: 700, gain: 1.0, decay: 0.2, toVerb: true });   // crack
      noise(t, 0.09, { type: 'bandpass', freq: 1400, q: 1.2, gain: 0.7, decay: 0.08 });    // mechanism
      tone(t, 0.16, { f0: 150, f1: 42, gain: 0.9, toVerb: true });                         // body thump
    } else {
      noise(t, 0.16, { freq: 6500, freqEnd: 900, gain: 0.9, decay: 0.14, toVerb: true });
      noise(t, 0.05, { type: 'highpass', freq: 2500, gain: 0.5, decay: 0.04 });
      tone(t, 0.11, { f0: 210, f1: 60, gain: 0.7, toVerb: true });
    }
  },
  dry() { if (!ok()) return; const t = ctx.currentTime;
    noise(t, 0.03, { type: 'highpass', freq: 3000, gain: 0.5, decay: 0.025 });
    tone(t, 0.03, { type: 'square', f0: 1800, gain: 0.08 }); },
  click(t0 = 0, pitch = 1) { if (!ok()) return; const t = ctx.currentTime + t0;
    noise(t, 0.04, { type: 'bandpass', freq: 2600 * pitch, q: 3, gain: 0.6, decay: 0.035 });
    tone(t, 0.03, { type: 'triangle', f0: 900 * pitch, gain: 0.15 }); },
  reload(ms, kind) { if (!ok()) return; const s = ms / 1000;
    this.click(0.05, 0.8);                    // mag release
    noise(ctx.currentTime + 0.12, 0.18, { type: 'bandpass', freq: 900, q: 1, gain: 0.25, decay: 0.16 }); // mag out slide
    this.click(s * 0.55, 0.7); this.click(s * 0.6, 1.1);   // mag seated
    if (kind === 'rifle') { this.click(s * 0.82, 1.3); this.click(s * 0.9, 0.9); } // charging handle
    else this.click(s * 0.85, 1.4); },
  swap() { if (!ok()) return; const t = ctx.currentTime;
    noise(t, 0.2, { type: 'bandpass', freq: 600, q: 0.8, gain: 0.25, decay: 0.18 }); this.click(0.18, 1.2); },
  hit(head) { if (!ok()) return; const t = ctx.currentTime;
    if (head) { tone(t, 0.12, { type: 'triangle', f0: 1650, gain: 0.35 }); tone(t + 0.05, 0.16, { type: 'triangle', f0: 2470, gain: 0.3 }); }
    else { tone(t, 0.07, { type: 'square', f0: 1250, gain: 0.12 }); noise(t, 0.04, { type: 'highpass', freq: 4000, gain: 0.3, decay: 0.03 }); } },
  hurt() { if (!ok()) return; const t = ctx.currentTime;
    tone(t, 0.25, { f0: 110, f1: 45, gain: 0.8 }); noise(t, 0.15, { freq: 500, gain: 0.5, decay: 0.14 }); },
  shieldBreak() { if (!ok()) return; const t = ctx.currentTime;
    for (let i = 0; i < 14; i++) noise(t + Math.random() * 0.35, 0.09, { type: 'bandpass', freq: 3500 + Math.random() * 5000, q: 6, gain: 0.35, decay: 0.08, toVerb: true });
    tone(t, 0.55, { type: 'sawtooth', f0: 1300, f1: 160, gain: 0.18, toVerb: true });
    tone(t, 0.3, { f0: 90, f1: 40, gain: 0.6 }); },
  beep(hi) { if (!ok()) return; tone(ctx.currentTime, hi ? 0.35 : 0.14, { type: 'square', f0: hi ? 1320 : 660, gain: 0.12 }); },
  victory() { if (!ok()) return; const t = ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.11, 0.45, { type: 'triangle', f0: f, gain: 0.3, toVerb: true })); },
  defeat() { if (!ok()) return; const t = ctx.currentTime;
    [392, 330, 262, 196].forEach((f, i) => tone(t + i * 0.16, 0.5, { type: 'sawtooth', f0: f, gain: 0.12, toVerb: true })); },
  // ---- drone practice ----
  charge() { if (!ok()) return; tone(ctx.currentTime, 0.8, { type: 'sawtooth', f0: 220, f1: 1400, gain: 0.07 }); },
  zap() { if (!ok()) return; const t = ctx.currentTime;
    tone(t, 0.25, { type: 'square', f0: 1800, f1: 300, gain: 0.12, toVerb: true }); noise(t, 0.1, { type: 'highpass', freq: 3000, gain: 0.2, decay: 0.09 }); },
  whoosh() { if (!ok()) return; noise(ctx.currentTime, 0.35, { type: 'bandpass', freq: 1800, freqEnd: 300, q: 1.5, gain: 0.45, attack: 0.05, decay: 0.33 }); },
  boom() { if (!ok()) return; const t = ctx.currentTime;
    noise(t, 0.7, { freq: 1600, freqEnd: 120, gain: 1.0, decay: 0.65, toVerb: true }); tone(t, 0.5, { f0: 90, f1: 30, gain: 0.9 }); },
  bossAlarm() { if (!ok()) return; const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) tone(t + i * 0.32, 0.25, { type: 'square', f0: 520, f1: 380, gain: 0.12 }); },
  join() { if (!ok()) return; const t = ctx.currentTime; tone(t, 0.12, { f0: 880, gain: 0.2 }); tone(t + 0.1, 0.18, { f0: 1320, gain: 0.2 }); },
};
