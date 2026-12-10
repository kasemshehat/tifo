// CLUTCH - canvas shell: layout, input, sound, screens. Rules live in clutch.js.
import { ClutchGame, DEFAULTS, clamp } from './clutch.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d', { alpha: false });

const el = {
  intro: document.getElementById('intro'),
  results: document.getElementById('results'),
  start: document.getElementById('startBtn'),
  again: document.getElementById('againBtn'),
  save: document.getElementById('saveForm'),
  name: document.getElementById('arcadeName'),
  board: document.getElementById('board'),
  finalScore: document.getElementById('finalScore'),
  finalStats: document.getElementById('finalStats'),
  resultTitle: document.getElementById('resultTitle'),
  mute: document.getElementById('muteBtn'),
};

const BOARD_KEY = 'clutch.board.v1';
const NAME_KEY = 'clutch.name.v1';
const MUTE_KEY = 'clutch.mute.v1';
const FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';
const RED = '#ff3d4d';
const BLUE = '#4da0ff';
const GOLD = '#ffd23d';

let W = 0;
let H = 0;
let L = {};
let phase = 'attract'; // attract | playing | over
let game = null;
let lastFrame = 0;
let particles = [];
let pops = [];
let shake = 0;
let flash = 0; // white/gold screen flash
let flashColor = '255,255,255';
let waveT = 9; // crowd wave clock, >2 means idle
let waveAmp = 0;
let kick = 0;
let summary = null;
let muted = localStorage.getItem(MUTE_KEY) === '1';
let holdPointer = null;
let auto = null; // attract-mode autopilot

// ---------- helpers ----------

function roundRect(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, h / 2, w / 2));
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, rr);
  } else {
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const k = clamp(t, 0, 1);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * k)},${Math.round(
    A[1] + (B[1] - A[1]) * k,
  )},${Math.round(A[2] + (B[2] - A[2]) * k)})`;
}


function buzz(ms) {
  if (muted) return;
  if (navigator.vibrate) navigator.vibrate(ms);
}

// ---------- audio (synth only, no asset files) ----------

let ac = null;

function audioCtx() {
  if (!ac) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ac = new Ctx();
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

function tone(freq, dur, type = 'triangle', gain = 0.05, slideTo = null) {
  const a = audioCtx();
  if (!a || muted) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, a.currentTime);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(30, slideTo),
      a.currentTime + dur,
    );
  }
  g.gain.setValueAtTime(0.0001, a.currentTime);
  g.gain.exponentialRampToValueAtTime(gain, a.currentTime + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  osc.connect(g).connect(a.destination);
  osc.start();
  osc.stop(a.currentTime + dur + 0.02);
}

function roarSound() {
  const a = audioCtx();
  if (!a || muted) return;
  const dur = 0.5;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const p = i / data.length;
    const env = Math.sin(Math.PI * p) ** 1.5;
    data[i] = (Math.random() * 2 - 1) * env * 0.5;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, a.currentTime);
  lp.frequency.linearRampToValueAtTime(1800, a.currentTime + dur);
  const g = a.createGain();
  g.gain.value = 0.22;
  src.connect(lp).connect(g).connect(a.destination);
  src.start();
}


// Noise burst through a filter, optionally panned. The workhorse for footsteps and shots.
function noise(dur, { type = 'lowpass', freq = 800, gain = 0.2, pan = 0, q = 1, slideTo = null } = {}) {
  const a = audioCtx();
  if (!a || muted || phase === 'attract') return;
  const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, a.currentTime);
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
  const g = a.createGain();
  g.gain.value = gain;
  let node = src.connect(f).connect(g);
  if (a.createStereoPanner) {
    const p = a.createStereoPanner();
    p.pan.value = pan;
    node = node.connect(p);
  }
  node.connect(a.destination);
  src.start();
}

function sfx(kind, o = {}) {
  if (muted || phase === 'attract') return;
  const pan = (o.lane || 0) * 0.9;
  if (kind === 'step') {
    // two quick footfalls from the side the rival is on
    noise(0.09, { freq: 420, gain: 0.34, pan });
    setTimeout(() => noise(0.09, { freq: 360, gain: 0.3, pan }), 150);
  } else if (kind === 'real') {
    tone(110, 0.22, 'sawtooth', 0.07, 60);
    noise(0.12, { freq: 500, gain: 0.3, pan });
  } else if (kind === 'fake') {
    tone(880, 0.18, 'sine', 0.05, 520);
  } else if (kind === 'clear') {
    noise(0.14, { type: 'highpass', freq: 1800, gain: 0.3, pan, slideTo: 700 });
    tone(220, 0.1, 'square', 0.05, 90);
  } else if (kind === 'clutch') {
    noise(0.2, { type: 'highpass', freq: 2200, gain: 0.4, pan, slideTo: 600 });
    tone(220, 0.16, 'square', 0.06, 70);
    tone(740, 0.5, 'sine', 0.06, 1480);
    roarSound();
  } else if (kind === 'bait') {
    tone(160, 0.28, 'square', 0.06, 100);
  } else if (kind === 'whiff') {
    noise(0.07, { freq: 240, gain: 0.18, pan });
  } else if (kind === 'hit') {
    tone(90, 0.5, 'sawtooth', 0.12, 38);
    noise(0.35, { freq: 380, gain: 0.5, pan, slideTo: 90 });
  } else if (kind === 'sting') {
    tone(55, 1.2, 'sawtooth', 0.09, 36);
    tone(110, 0.9, 'square', 0.03, 220);
    noise(0.9, { freq: 200, gain: 0.35, slideTo: 3000 });
  } else if (kind === 'bell') {
    tone(1320, 0.5, 'sine', 0.05);
    tone(660, 0.6, 'triangle', 0.05);
  } else if (kind === 'win') {
    roarSound();
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'triangle', 0.05), i * 90));
  } else if (kind === 'lose') {
    tone(140, 1.1, 'sawtooth', 0.12, 30);
    noise(0.9, { freq: 300, gain: 0.4, slideTo: 60 });
  } else if (kind === 'tick') {
    tone(o.hi ? 1700 : 1200, 0.04, 'square', o.hi ? 0.05 : 0.03);
  }
}

// Rising hum while the defuse is held: pitch follows focus, so the thumb can hear it.
let hum = null;
function updateHum(on, focus) {
  const a = ac;
  if (!a || muted || phase !== 'playing') on = false;
  if (on && !hum) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'triangle';
    g.gain.value = 0.0001;
    o.connect(g).connect(a.destination);
    o.start();
    hum = { o, g };
  }
  if (hum) {
    const t = a.currentTime;
    hum.o.frequency.setTargetAtTime(150 + focus * 330, t, 0.05);
    hum.g.gain.setTargetAtTime(on ? 0.035 + focus * 0.03 : 0.0001, t, 0.04);
    if (!on && hum.g.gain.value < 0.0005) {
      hum.o.stop(t + 0.1);
      hum = null;
    }
  }
}

// ---------- layout ----------

function resize() {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  layout();
}

function layout() {
  const pad = Math.max(14, W * 0.045);
  const btnR = Math.min(W * 0.2, 80);
  const btnY = H - btnR - Math.max(24, H * 0.03);
  const barH = Math.max(14, Math.min(20, H * 0.024));
  const barY = Math.max(86, H * 0.115);
  const crowdTop = barY + barH + 66;
  const crowdBottom = btnY - btnR - 40;
  L = {
    pad,
    btnR,
    btnY,
    barH,
    barY,
    barX: pad,
    barW: W - pad * 2,
    crowdTop,
    crowdBottom,
    laneY: crowdTop + (crowdBottom - crowdTop) * 0.5,
    laneX: Math.min(W * 0.2, 90),
    beaconY: crowdTop + (crowdBottom - crowdTop) * 0.52,
    beaconR: Math.min(W * 0.2, 72),
  };
}

// ---------- drawing ----------

function drawStadium(t, st) {
  const energy = clamp(st.energy, 0, 1);
  const y0 = L.barY + L.barH + 54;
  const y1 = L.crowdTop + (L.crowdBottom - L.crowdTop) * 0.52;
  if (y1 <= y0) return;

  const sky = ctx.createLinearGradient(0, y0, 0, y1);
  sky.addColorStop(0, '#080d1c');
  sky.addColorStop(0.55, '#0b1428');
  sky.addColorStop(1, '#0c1730');
  ctx.fillStyle = sky;
  ctx.fillRect(0, y0, W, y1 - y0);

  // Stand tiers, with seat dots that light up as the arena gets louder.
  const tiers = 4;
  const tierH = (y1 - y0) / tiers;
  for (let i = 0; i < tiers; i++) {
    const p = i / (tiers - 1);
    const y = y0 + tierH * i;
    ctx.fillStyle = `rgba(26,42,74,${0.16 + p * 0.12})`;
    ctx.fillRect(0, y + tierH * 0.62, W, tierH * 0.38);
    ctx.fillStyle = 'rgba(140,170,220,0.05)';
    ctx.fillRect(0, y + tierH * 0.6, W, 1);

    const cols = 24 + i * 4;
    const sp = W / cols;
    const r = 0.7 + p * 0.8;
    for (let c = 0; c < cols; c++) {
      const lit = ((c * 7 + i * 5) % 13) / 13;
      const on = lit < 0.28 + energy * 0.4;
      ctx.fillStyle = on
        ? `rgba(120,150,210,${0.08 + energy * 0.14})`
        : 'rgba(60,78,116,0.06)';
      ctx.beginPath();
      ctx.arc(c * sp + sp / 2, y + tierH * 0.72, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Side walls that converge toward the roof, so the bowl reads as a bowl.
  ctx.fillStyle = 'rgba(10,16,32,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.lineTo(W * 0.14, y1);
  ctx.lineTo(0, y1);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, y0);
  ctx.lineTo(W * 0.86, y1);
  ctx.lineTo(W, y1);
  ctx.closePath();
  ctx.fill();

  // Floodlights in the corners, brighter when the crowd is loud.
  for (const fx of [W * 0.08, W * 0.92]) {
    const g = ctx.createRadialGradient(fx, y0 + 6, 3, fx, y0 + 6, W * 0.75);
    g.addColorStop(0, `rgba(150,190,255,${0.13 + energy * 0.09})`);
    g.addColorStop(0.4, `rgba(120,160,235,${0.05 + energy * 0.04})`);
    g.addColorStop(1, 'rgba(120,160,235,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0 - 10, W, y1 - y0 + 20);
  }

  // Railing where the stands meet the floor.
  ctx.fillStyle = 'rgba(6,10,20,0.9)';
  ctx.fillRect(0, y1 - 2, W, 4);
  ctx.fillStyle = 'rgba(150,190,255,0.12)';
  ctx.fillRect(0, y1 - 3, W, 1);
  const pitch = ctx.createLinearGradient(0, y1, 0, L.crowdBottom + 10);
  pitch.addColorStop(0, 'rgba(6,10,20,0.55)');
  pitch.addColorStop(1, 'rgba(6,10,20,0)');
  ctx.fillStyle = pitch;
  ctx.fillRect(0, y1, W, L.crowdBottom + 10 - y1);

  // Roof edge.
  ctx.fillStyle = 'rgba(8,12,24,0.85)';
  ctx.fillRect(0, y0 - 6, W, 7);
  ctx.fillStyle = 'rgba(150,190,255,0.10)';
  ctx.fillRect(0, y0 + 1, W, 1);
}

function drawHead(x, y, r, lit, burnt, arm, glow, phase) {
  const bodyTop = y + r * 0.8;
  const bodyH = r * 2.6;
  const body = burnt ? '#191d26' : mix('#111a2b', '#26405f', lit);
  const head = burnt ? '#232832' : mix('#18233c', '#8fa9e8', lit);

  if (arm > 0.02) {
    const swing = Math.sin(phase) * 0.35;
    ctx.strokeStyle = burnt ? '#191d26' : mix('#111a2b', '#3a5b86', lit);
    ctx.lineWidth = Math.max(1.6, r * 0.42);
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + dir * r * 0.9, bodyTop + r * 0.5);
      ctx.lineTo(
        x + dir * (r * 1.5 + arm * r * 1.1),
        bodyTop - arm * r * (2.2 + swing),
      );
      ctx.stroke();
    }
  }

  ctx.fillStyle = body;
  roundRect(x - r * 1.4, bodyTop, r * 2.8, bodyH, r * 0.85);
  ctx.fill();

  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  if (glow) {
    ctx.fillStyle = 'rgba(255,210,61,0.95)';
    ctx.beginPath();
    ctx.arc(x, y - r * 2.1, Math.max(1.2, r * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }
}

const ease = {
  outBack: (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
  outCubic: (x) => 1 - (1 - x) ** 3,
};
let punch = 0;

function crowdEnergy(st) {
  const base = 0.28 + st.progress * 0.42 + Math.min(st.combo, 6) * 0.03;
  return clamp(base + kick * 0.25, 0, 1);
}

function drawCrowd(t, energy, st) {
  const rows = 7;
  const top = L.crowdTop;
  const bottom = L.crowdBottom;
  const burnt = st.stun > 0 && st.nerve < DEFAULTS.nerve;
  for (let r = 0; r < rows; r++) {
    const p = r / (rows - 1);
    const y = top + (bottom - top) * Math.pow(p, 1.35);
    const scale = 0.45 + 1.05 * p;
    const count = 9 + Math.round(r * 1.7);
    const spacing = (W + 44) / count;
    const x0 = -22 + spacing / 2 + (r % 2 ? spacing * 0.32 : 0);
    const headR = 4.9 * scale * (W / 390);
    // The wave front runs from the front row to the back row.
    const front = waveT / 0.9 - (1 - p) * 0.9;
    const wv = front > 0 && front < 0.5 ? Math.sin((front / 0.5) * Math.PI) * waveAmp : 0;
    const lit = clamp(0.1 + energy * 1.1 + wv * 0.5, 0, 1);
    for (let i = 0; i < count; i++) {
      const x = x0 + i * spacing;
      const ph = i * 0.7 + r * 1.31;
      const bob = Math.sin(t * (3 + energy * 6) + ph) * (0.8 + energy * 5) * scale;
      const arm = clamp(energy > 0.45 ? (energy - 0.45) / 0.55 : 0, 0, 1) + wv;
      const glow = (i * 7 + r * 3) % 11 === 0 && (st.combo >= 3 || wv > 0.3);
      drawHead(x, y + bob * 0.4 - wv * 12 * scale, headR, lit, burnt, Math.min(1, arm), glow, ph);
    }
  }
}

function threatColor(th) {
  return th.real || !th.revealed ? RED : BLUE;
}

function drawThreat(th, t) {
  const age = game.time - th.born;
  const p = clamp(age / th.tele, 0, 1);
  const cx = th.lane < 0 ? L.laneX : W - L.laneX;
  const cy = L.laneY;
  const col = threatColor(th);
  const R0 = Math.min(W * 0.2, 86);
  const R1 = Math.min(W * 0.085, 38);
  const rr = R0 + (R1 - R0) * ease.outCubic(p);
  const rgb = col === RED ? '255,61,77' : '77,160,255';

  // Edge pulse on the side the rival comes from.
  const ex = th.lane < 0 ? 0 : W;
  const eg = ctx.createLinearGradient(ex, 0, th.lane < 0 ? W * 0.45 : W * 0.55, 0);
  eg.addColorStop(0, `rgba(${rgb},${0.1 + 0.5 * p * p})`);
  eg.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = eg;
  ctx.fillRect(0, L.crowdTop - 30, W, L.crowdBottom - L.crowdTop + 60);

  // Closing ring: act when it meets the core.
  ctx.save();
  ctx.lineWidth = 3 + p * 3;
  ctx.strokeStyle = col;
  ctx.globalAlpha = 0.9;
  if (!th.real && th.revealed) ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.arc(cx, cy, rr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Core with a rival silhouette.
  const cr = R1 * 0.82;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, cr * 1.6);
  g.addColorStop(0, `rgba(${rgb},${0.55 + 0.3 * Math.sin(t * 18)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, cr * 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a0f1c';
  ctx.beginPath();
  ctx.arc(cx, cy, cr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(cx, cy - cr * 0.22, cr * 0.26, 0, Math.PI * 2);
  ctx.fill();
  roundRect(cx - cr * 0.5, cy + cr * 0.12, cr, cr * 0.5, cr * 0.2);
  ctx.fill();
  if (!th.real && th.revealed) {
    ctx.fillStyle = '#0a0f1c';
    ctx.font = `900 ${Math.round(cr * 0.9)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy + 1);
  }
  // Tutorial label on the very first pings.
  if (phase !== 'attract' && game.round === 0 && game.clears + game.baits < 2) {
    ctx.fillStyle = 'rgba(242,246,255,0.9)';
    ctx.font = `800 ${Math.round(Math.min(15, W * 0.04))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('TAP HERE', cx, cy + R0 + 20);
  }
}

function drawBeacon(t, st) {
  const cx = W / 2;
  const cy = L.beaconY;
  const R = L.beaconR;
  const urgent = st.left < 6 && st.phase === 'play';
  const pulse = 0.5 + 0.5 * Math.sin(t * (urgent ? 14 : 6));
  const glow = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R * 2.3);
  glow.addColorStop(0, `rgba(255,61,77,${0.18 + 0.3 * pulse * (urgent ? 1.4 : 1)})`);
  glow.addColorStop(1, 'rgba(255,61,77,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 2.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0a0f1c';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(142,160,196,0.25)';
  ctx.stroke();

  // Defuse progress ring.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = st.holding ? 11 : 8;
  ctx.strokeStyle = st.progress > 0.75 ? '#7ef0a8' : GOLD;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 4, -Math.PI / 2, -Math.PI / 2 + st.progress * Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Core light: hex plate and a blinking eye.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(st.holding ? t * 1.4 : t * 0.25);
  ctx.strokeStyle = 'rgba(180,200,240,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    ctx.lineTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = `rgba(255,${80 + 90 * (1 - pulse)},90,${0.55 + 0.45 * pulse})`;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.2 + pulse * 2, 0, Math.PI * 2);
  ctx.fill();

  // Focus rays while holding.
  if (st.holding && st.focus > 0.05) {
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.5 * st.focus;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12 + t * 2;
      const r0 = R + 8;
      const r1 = R + 8 + 8 + st.focus * 16;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Combo under the beacon.
  if (st.combo >= 2) {
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${Math.round(Math.min(22, W * 0.06))}px ${FONT}`;
    ctx.fillText(`x${(1 + (st.combo - 1) * DEFAULTS.comboStep).toFixed(2).replace(/0$/, '')} STREAK`, cx, cy + R + 28);
  }
}

function drawHud(st) {
  const pad = L.pad;
  ctx.textBaseline = 'alphabetic';
  // Timer, the loudest thing on screen.
  const urgent = st.left < 6;
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.round(Math.min(58, W * 0.15))}px ${FONT}`;
  ctx.fillStyle = urgent ? RED : '#f2f6ff';
  const tt = st.left.toFixed(1);
  ctx.fillText(tt, W / 2, pad + Math.min(58, W * 0.15) * 0.82 + 6);
  // Round and score.
  ctx.textAlign = 'left';
  ctx.font = `800 ${Math.round(Math.min(13, W * 0.036))}px ${FONT}`;
  ctx.fillStyle = '#8ea0c4';
  ctx.fillText(st.roundName, pad, pad + 14);
  ctx.fillStyle = '#f2f6ff';
  ctx.font = `800 ${Math.round(Math.min(17, W * 0.046))}px ${FONT}`;
  ctx.fillText(st.score.toLocaleString('en-US'), pad, pad + 36);
  // Nerve pips.
  ctx.textAlign = 'right';
  ctx.font = `800 ${Math.round(Math.min(11, W * 0.03))}px ${FONT}`;
  ctx.fillStyle = '#8ea0c4';
  ctx.fillText('NERVE', W - pad, pad + 14);
  for (let i = 0; i < DEFAULTS.nerve; i++) {
    const on = i < st.nerve;
    ctx.fillStyle = on ? RED : 'rgba(142,160,196,0.22)';
    ctx.beginPath();
    ctx.arc(W - pad - 7 - i * 20, pad + 32, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Defuse bar.
  const { barX: x, barY: y, barW: w, barH: h } = L;
  ctx.fillStyle = 'rgba(142,160,196,0.14)';
  roundRect(x, y, w, h, h / 2);
  ctx.fill();
  if (st.progress > 0.005) {
    ctx.fillStyle = st.progress > 0.75 ? '#7ef0a8' : GOLD;
    roundRect(x, y, Math.max(h, w * st.progress), h, h / 2);
    ctx.fill();
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8ea0c4';
  ctx.font = `800 ${Math.round(Math.min(11, W * 0.03))}px ${FONT}`;
  ctx.fillText('DEFUSE', x + 2, y + h + 14);
}

function drawButton(t, st) {
  const R = L.btnR;
  const cx = W / 2;
  const cy = L.btnY;
  const stunned = st.stun > 0;
  const g = ctx.createRadialGradient(cx, cy - R * 0.35, R * 0.12, cx, cy, R);
  g.addColorStop(0, stunned ? '#2a1f27' : st.holding ? '#4a3a12' : '#1e3156');
  g.addColorStop(1, '#080e1a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R * (st.holding ? 0.96 : 1), 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = stunned ? '#6b2a35' : st.holding ? GOLD : 'rgba(142,160,196,0.35)';
  ctx.stroke();
  if (st.holding) {
    ctx.beginPath();
    ctx.arc(cx, cy, R - 8, -Math.PI / 2, -Math.PI / 2 + st.focus * Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = st.focus >= 1 ? '#7ef0a8' : GOLD;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(R * 0.28)}px ${FONT}`;
  ctx.fillStyle = stunned ? '#a0707c' : '#f2f6ff';
  ctx.fillText(stunned ? 'STUNNED' : st.holding ? (st.focus >= 1 ? 'LOCKED IN' : 'DEFUSING') : 'HOLD', cx, cy);
  if (game.round === 0 && game.clears + game.baits === 0 && st.phase === 'play' && !st.holding && !stunned) {
    ctx.fillStyle = 'rgba(242,246,255,0.85)';
    ctx.font = `800 ${Math.round(Math.min(14, W * 0.038))}px ${FONT}`;
    ctx.fillText('HOLD TO DEFUSE', cx, cy - R - 16);
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPops() {
  for (const p of pops) {
    const k = clamp(p.age / p.life, 0, 1);
    const s = p.age < 0.2 ? ease.outBack(p.age / 0.2) : 1;
    ctx.save();
    ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    ctx.translate(p.x, p.y - k * 26);
    ctx.scale(s, s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${p.size}px ${FONT}`;
    ctx.lineWidth = Math.max(3, p.size * 0.12);
    ctx.strokeStyle = 'rgba(5,7,13,0.85)';
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
}

function drawIntro(st) {
  // Opening slam: the first thing anyone sees.
  const total = DEFAULTS.introTime;
  const e = 1 - st.phaseT / total;
  ctx.fillStyle = `rgba(5,7,13,${0.55 * (1 - e)})`;
  ctx.fillRect(0, 0, W, H);
  const s1 = ease.outBack(clamp(e / 0.18, 0, 1));
  const s2 = ease.outBack(clamp((e - 0.3) / 0.18, 0, 1));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(W / 2, H * 0.4);
  ctx.scale(s1 * (1 + 0.5 * (1 - s1)), s1);
  ctx.font = `900 ${Math.round(Math.min(64, W * 0.17))}px ${FONT}`;
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(5,7,13,0.9)';
  ctx.strokeText(st.roundName, 0, 0);
  ctx.fillStyle = st.round === st.rounds - 1 ? RED : '#f2f6ff';
  ctx.fillText(st.roundName, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(W / 2, H * 0.4 + Math.min(64, W * 0.17) * 0.9);
  ctx.scale(s2, s2);
  // Fit the line inside the screen on narrow phones instead of letting it run off.
  const line = st.round === 0 ? 'LAST ONE LEFT. THE BEACON IS LIVE.' : 'THEY ARE PUSHING AGAIN.';
  let size = Math.min(22, W * 0.058);
  ctx.font = `800 ${Math.round(size)}px ${FONT}`;
  while (ctx.measureText(line).width > W - L.pad * 2 && size > 9) {
    size -= 1;
    ctx.font = `800 ${Math.round(size)}px ${FONT}`;
  }
  ctx.fillStyle = GOLD;
  ctx.fillText(line, 0, 0);
  ctx.restore();
}

function drawScene(t) {
  const st = game.snapshot();
  const energy = crowdEnergy(st);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1226');
  g.addColorStop(0.5, '#0a1020');
  g.addColorStop(1, '#05070d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  let z = 1 + punch * 0.05;
  if (st.phase === 'intro') z += 0.16 * (st.phaseT / DEFAULTS.introTime) ** 2;
  ctx.translate(W / 2, H * 0.45);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -H * 0.45);
  if (shake > 0.01) {
    const s = shake * 9;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawStadium(t, { energy });
  const cy = L.crowdBottom + 10;
  const ag = ctx.createRadialGradient(W / 2, cy, 8, W / 2, cy, W * 0.95);
  const urgent = st.left < 6 && st.phase === 'play';
  const tint = urgent ? '255,61,77' : '61,139,255';
  ag.addColorStop(0, `rgba(${tint},${0.14 + energy * 0.14})`);
  ag.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = ag;
  ctx.fillRect(0, L.crowdTop - 30, W, L.crowdBottom - L.crowdTop + 60);
  drawCrowd(t, energy, st);
  for (const th of st.threats) if (!th.done) drawThreat(th, t);
  drawBeacon(t, st);
  if (phase !== 'attract') {
    drawHud(st);
    drawButton(t, st);
  }
  drawParticles();
  drawPops();
  ctx.restore();

  if (st.phase === 'intro') drawIntro(st);
  // Danger vignette: low nerve or ticking down.
  const danger = clamp((urgent ? 0.5 : 0) + (st.nerve === 1 ? 0.5 : 0), 0, 1);
  if (danger > 0) {
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(255,40,60,0)');
    v.addColorStop(1, `rgba(255,40,60,${0.18 + 0.2 * Math.sin(t * 8) * danger})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
  if (flash > 0.01) {
    ctx.fillStyle = `rgba(${flashColor},${flash * 0.55})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---------- effects ----------

function burst(x, y, color, n, speed = 140) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random());
    particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 20,
      r: 1.6 + Math.random() * 2.6,
      life: 0.5 + Math.random() * 0.5,
      max: 1,
      color,
    });
  }
}

function confetti(n) {
  const cols = [GOLD, '#7ef0a8', BLUE, '#ff3d7f', '#f2f6ff'];
  for (let i = 0; i < n; i++) {
    particles.push({
      x: Math.random() * W,
      y: -10 - Math.random() * 60,
      vx: (Math.random() - 0.5) * 80,
      vy: 80 + Math.random() * 160,
      r: 2 + Math.random() * 2.6,
      life: 1.6 + Math.random() * 1.2,
      max: 2.8,
      color: cols[i % cols.length],
    });
  }
}

function pop(text, x, y, color, size, life = 1) {
  pops.push({ text, x, y, color, size, life, age: 0 });
}

function doFlash(color, amt) {
  flashColor = color;
  flash = Math.max(flash, amt);
}

function updateFx(dt) {
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 160 * dt;
    p.life -= dt;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const p of pops) p.age += dt;
  pops = pops.filter((p) => p.age < p.life);
  shake = Math.max(0, shake - dt * 3.2);
  flash = Math.max(0, flash - dt * 3.5);
  punch = Math.max(0, punch - dt * 4);
  kick = Math.max(0, kick - dt * 2);
  if (waveT < 3) waveT += dt;
}

function laneX(lane) {
  return lane < 0 ? L.laneX : W - L.laneX;
}

let tickClock = 0;
let lastTickSec = -1;

function handleEvents() {
  const evs = game.events.splice(0);
  for (const e of evs) {
    const cx = W / 2;
    switch (e.type) {
      case 'intro':
        sfx('sting');
        shake = 1;
        punch = 1;
        doFlash(e.round === 2 ? '255,61,77' : '255,255,255', 0.6);
        buzz(60);
        break;
      case 'bell':
        sfx('bell');
        kick = 1;
        break;
      case 'spawn':
        sfx('step', { lane: e.lane });
        buzz(14);
        break;
      case 'reveal':
        sfx('fake', { lane: e.lane });
        break;
      case 'clear':
        sfx('clear', { lane: e.lane });
        pop(`+${e.pts}`, laneX(e.lane), L.laneY, '#f2f6ff', Math.round(W * 0.07), 0.8);
        burst(laneX(e.lane), L.laneY, '#f2f6ff', 14);
        shake = Math.max(shake, 0.3);
        kick = Math.max(kick, 0.6);
        buzz(14);
        break;
      case 'clutch':
        sfx('clutch', { lane: e.lane });
        pop('CLUTCH!', cx, L.laneY - 10, GOLD, Math.round(Math.min(64, W * 0.17)), 1.1);
        pop(`+${e.pts}`, cx, L.laneY + Math.min(64, W * 0.17) * 0.6, '#f2f6ff', Math.round(W * 0.075), 1.1);
        burst(laneX(e.lane), L.laneY, GOLD, 30, 200);
        doFlash('255,210,61', 0.7);
        shake = Math.max(shake, 0.7);
        punch = 1;
        waveT = 0;
        waveAmp = 1;
        kick = 1;
        buzz([30, 40, 30]);
        break;
      case 'bait':
        sfx('bait');
        pop('FAKE!', laneX(e.lane), L.laneY, BLUE, Math.round(W * 0.09), 1);
        shake = Math.max(shake, 0.35);
        buzz(50);
        break;
      case 'whiff':
        sfx('whiff', { lane: e.lane });
        break;
      case 'hit':
        sfx('hit', { lane: e.lane });
        pop('HIT!', laneX(e.lane), L.laneY, RED, Math.round(W * 0.12), 1);
        doFlash('255,61,77', 0.8);
        shake = 1;
        punch = 0.6;
        buzz(120);
        break;
      case 'roundwin':
        sfx('win');
        pop('DEFUSED!', cx, L.laneY - 20, '#7ef0a8', Math.round(Math.min(60, W * 0.16)), 1.6);
        pop(`+${e.bonus} BONUS`, cx, L.laneY + 40, GOLD, Math.round(W * 0.07), 1.6);
        confetti(70);
        waveT = 0;
        waveAmp = 1;
        doFlash('126,240,168', 0.5);
        buzz([40, 40, 80]);
        break;
      case 'roundfail':
        sfx('lose');
        pop(e.why === 'nerve' ? 'NERVE GONE' : 'TIME!', cx, L.laneY, RED, Math.round(Math.min(60, W * 0.16)), 1.6);
        doFlash('255,61,77', 0.9);
        shake = 1;
        buzz(200);
        break;
      case 'runwin':
        confetti(120);
        break;
      default:
    }
  }
  // Ticking clock, faster as it runs out.
  if (game.phase === 'play') {
    const left = game.left;
    const step = left < 6 ? 0.5 : 1;
    const sec = Math.floor(left / step);
    if (sec !== lastTickSec) {
      lastTickSec = sec;
      sfx('tick', { hi: left < 6 });
    }
  }
  // Second cue for real rivals: a heavy thump when the fake window closes.
  for (const th of game.threats) {
    if (th.done || th.cued) continue;
    if (th.real && game.time - th.born >= th.tele * DEFAULTS.revealAt) {
      th.cued = true;
      sfx('real', { lane: th.lane });
    }
  }
}

// ---------- round flow ----------

function newGame(seed) {
  game = new ClutchGame({ seed: seed || ((Date.now() ^ (Math.random() * 1e6)) >>> 0 || 7) });
  particles = [];
  pops = [];
  shake = 0;
  flash = 0;
  punch = 0;
  kick = 0;
  waveT = 9;
  lastTickSec = -1;
  summary = null;
  overTimer = 0;
  window.__clutch = game; // test hook: headless play tests read state from here
}

let overTimer = 0;

function startRun() {
  newGame();
  phase = 'playing';
  holdPointer = null;
  audioCtx();
}

function endRun() {
  phase = 'over';
  updateHum(false, 0);
  summary = game.summary();
  el.finalScore.textContent = summary.score.toLocaleString('en-US');
  el.resultTitle.textContent =
    summary.result === 'won'
      ? 'CLUTCHED IT'
      : summary.lostWhy === 'nerve'
        ? `ROUND ${summary.round}: NERVE GONE`
        : `ROUND ${summary.round}: OUT OF TIME`;
  el.finalStats.textContent =
    `${summary.clears} clears · ${summary.clutches} clutch · best streak ${summary.bestCombo} · ${summary.baits} fake${summary.baits === 1 ? '' : 's'} bitten`;
  el.results.hidden = false;
  renderBoard(null);
  const saved = localStorage.getItem(NAME_KEY);
  if (saved && !el.name.value) el.name.value = saved;
}

// ---------- attract mode: the game plays itself behind the title ----------

function autopilot() {
  const g = game;
  if (g.phase !== 'play') return;
  for (const th of g.threats) {
    if (th.done) continue;
    const age = g.time - th.born;
    if (th.real && age >= th.tele * 0.62) {
      g.tapLane(th.lane);
      return;
    }
  }
  if (!g.holding && g.stun <= 0) g.press();
}

function loadBoard() {
  try {
    const raw = JSON.parse(localStorage.getItem(BOARD_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function renderBoard(highlight) {
  const board = loadBoard().sort((a, b) => b.score - a.score).slice(0, 8);
  el.board.innerHTML = '';
  if (!board.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No scores on this booth yet.';
    el.board.appendChild(li);
    return;
  }
  for (const row of board) {
    const li = document.createElement('li');
    if (highlight && row.ts === highlight.ts) li.className = 'me';
    const n = document.createElement('span');
    n.className = 'name';
    n.textContent = row.name;
    const s = document.createElement('span');
    s.textContent = row.score.toLocaleString('en-US');
    li.append(n, s);
    el.board.appendChild(li);
  }
}



// ---------- input ----------

function inButtonZone(y) {
  return y >= L.btnY - L.btnR * 1.35;
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (phase !== 'playing') return;
  if (inButtonZone(e.clientY)) {
    holdPointer = e.pointerId;
    game.press();
  } else {
    game.tapLane(e.clientX < W / 2 ? -1 : 1);
  }
});
function liftPointer(e) {
  if (phase !== 'playing') return;
  if (holdPointer === e.pointerId) {
    holdPointer = null;
    game.release();
  }
}
window.addEventListener('pointerup', liftPointer);
window.addEventListener('pointercancel', liftPointer);

// Keyboard: space holds, arrow keys / A and D clear the sides.
window.addEventListener('keydown', (e) => {
  if (phase !== 'playing' || e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    holdPointer = 'key';
    game.press();
  } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
    game.tapLane(-1);
  } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
    game.tapLane(1);
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && holdPointer === 'key') {
    holdPointer = null;
    if (phase === 'playing') game.release();
  }
});

// ---------- screens ----------

el.start.addEventListener('click', () => {
  el.intro.hidden = true;
  startRun();
});

el.again.addEventListener('click', () => {
  el.results.hidden = true;
  startRun();
});

el.save.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!summary) return;
  const name =
    (el.name.value || 'AAA')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3)
      .padEnd(3, 'A') || 'AAA';
  el.name.value = name;
  localStorage.setItem(NAME_KEY, name);
  const board = loadBoard();
  const entry = { name, score: summary.score, ts: Date.now() };
  board.push(entry);
  board.sort((a, b) => b.score - a.score);
  localStorage.setItem(BOARD_KEY, JSON.stringify(board.slice(0, 20)));
  renderBoard(entry);
});

el.name.addEventListener('input', () => {
  el.name.value = el.name.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});

if (el.mute) {
  const paintMute = () => {
    el.mute.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    el.mute.setAttribute('aria-pressed', String(muted));
  };
  paintMute();
  el.mute.addEventListener('click', () => {
    muted = !muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    paintMute();
    if (!muted) tone(660, 0.08, 'sine', 0.04);
  });
}

// ---------- loop ----------

function frame(ts) {
  requestAnimationFrame(frame);
  const dt = lastFrame ? Math.min(0.05, (ts - lastFrame) / 1000) : 0;
  lastFrame = ts;
  if (phase === 'attract') {
    autopilot();
    game.update(dt);
    game.events.length = 0;
    if (game.isOver) newGame(11);
  } else if (phase === 'playing') {
    // A thumb that is still down resumes defusing after a clear or a stun.
    if (holdPointer !== null && !game.holding && game.canHold) game.press();
    game.update(dt);
    handleEvents();
    updateHum(game.holding, game.focus);
    if (game.isOver) {
      overTimer += dt;
      if (overTimer > (game.result === 'won' ? 2.4 : 1.6)) endRun();
    }
  }
  updateFx(dt);
  if (game) drawScene(ts / 1000);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

newGame(11);
resize();
requestAnimationFrame(frame);

// ?demo=1 skips the title screen. Used for screenshots and the demo video.
if (new URLSearchParams(location.search).has('demo')) {
  el.intro.hidden = true;
  startRun();
}
