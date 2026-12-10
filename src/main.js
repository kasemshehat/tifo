// Hype Meter - canvas shell: layout, input, sound, screens.
import { HypeGame, DEFAULTS, clamp } from './engine.js';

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
  mute: document.getElementById('muteBtn'),
};

const BOARD_KEY = 'tifo.board.v1';
const NAME_KEY = 'tifo.name.v1';
const MUTE_KEY = 'tifo.mute.v1';
const FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';

let W = 0;
let H = 0;
let L = {};
let phase = 'intro';
let game = null;
let lastFrame = 0;
let particles = [];
let ripples = [];
let shake = 0;
let emberClock = 0;
let summary = null;
let muted = localStorage.getItem(MUTE_KEY) === '1';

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

function fmtTime(secondsLeft) {
  const s = Math.max(0, Math.ceil(secondsLeft));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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

function playSound(ev) {
  if (muted) return;
  if (ev.type === 'tap') tone(150 + ev.gain * 14, 0.07, 'triangle', 0.045);
  else if (ev.type === 'roar') roarSound();
  else if (ev.type === 'burnout') tone(240, 0.32, 'square', 0.05, 70);
  else if (ev.type === 'swing') tone(ev.kind === 'up' ? 540 : 320, 0.12, 'sine', 0.035);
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
  const btnR = Math.min(W * 0.185, 74);
  const btnY = H - btnR - Math.max(24, H * 0.032);
  const barH = Math.max(22, Math.min(30, H * 0.036));
  const barY = Math.max(96, H * 0.125);
  L = {
    pad,
    btnR,
    btnY,
    barH,
    barY,
    barX: pad,
    barW: W - pad * 2,
    crowdTop: barY + barH + 26,
    crowdBottom: btnY - btnR - 34,
  };
}

// ---------- drawing ----------

function drawScene(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1226');
  g.addColorStop(0.5, '#0a1020');
  g.addColorStop(1, '#05070d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const st = game.snapshot();

  ctx.save();
  if (shake > 0.01) {
    const s = shake * 7;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawStadium(t, st);
  drawArenaGlow(st);
  drawCrowd(t, st);
  drawBar(st);
  drawHud(st);
  drawButton(t, st);
  drawParticles();
  drawRipples();
  drawEventLabel();
  ctx.restore();

  if (st.lock > 0) {
    ctx.fillStyle = `rgba(255,61,127,${0.12 * clamp(st.lock / DEFAULTS.burnoutLock, 0, 1)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawStadium(t, st) {
  const energy = clamp(st.hype / 100, 0, 1);
  const y0 = L.barY + L.barH + 30;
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

function drawArenaGlow(st) {
  const energy = st.hype / 100;
  const cy = L.crowdBottom + 10;
  const g = ctx.createRadialGradient(W / 2, cy, 8, W / 2, cy, W * 0.95);
  g.addColorStop(0, `rgba(61,139,255,${0.14 + energy * 0.16})`);
  g.addColorStop(0.55, `rgba(61,139,255,${0.04 + energy * 0.06})`);
  g.addColorStop(1, 'rgba(61,139,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, L.crowdTop - 30, W, L.crowdBottom - L.crowdTop + 60);
}

function drawCrowd(t, st) {
  const rows = 7;
  const top = L.crowdTop;
  const bottom = L.crowdBottom;
  const energy = clamp(st.hype / 100, 0, 1);
  const burnt = st.lock > 0;
  for (let r = 0; r < rows; r++) {
    const p = r / (rows - 1);
    const y = top + (bottom - top) * Math.pow(p, 1.35);
    const scale = 0.45 + 1.05 * p;
    const count = 9 + Math.round(r * 1.7);
    const spacing = (W + 44) / count;
    const x0 = -22 + spacing / 2 + (r % 2 ? spacing * 0.32 : 0);
    const headR = 4.9 * scale * (W / 390);
    const lit = clamp(0.08 + energy * 1.15, 0, 1);
    for (let i = 0; i < count; i++) {
      const x = x0 + i * spacing;
      const phase = i * 0.7 + r * 1.31;
      const bob =
        Math.sin(t * (3.4 + energy * 6.5) + phase) * (0.8 + energy * 6) * scale;
      const arm = energy > 0.45 ? (energy - 0.45) / 0.55 : 0;
      const glow = st.inBand && (i * 7 + r * 3) % 11 === 0;
      drawHead(x, y + bob * 0.4, headR, lit, burnt, arm, glow, phase);
    }
  }
  ctx.strokeStyle = 'rgba(142,160,196,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, bottom + L.btnR * 0.1);
  ctx.lineTo(W, bottom + L.btnR * 0.1);
  ctx.stroke();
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

function drawBar(st) {
  const { barX: x, barY: y, barW: w, barH: h } = L;
  const r = h / 2;

  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(142,160,196,0.22)';
  ctx.lineWidth = 1;
  roundRect(x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.stroke();

  const col = st.lock > 0
    ? '#ff3d7f'
    : st.inBand
      ? '#7ef0a8'
      : st.hype > st.bandTop
        ? '#ff3d7f'
        : '#3d8bff';
  const fw = Math.max(h * 0.7, w * (st.hype / 100));
  const fg = ctx.createLinearGradient(x, 0, x + w, 0);
  fg.addColorStop(0, `${col}88`);
  fg.addColorStop(1, col);
  ctx.fillStyle = fg;
  roundRect(x, y, fw, h, r);
  ctx.fill();

  // The gold zone sits on top of the fill so it always reads.
  const bx = x + w * (st.bandBottom / 100);
  const bw = Math.max(8, w * ((st.bandTop - st.bandBottom) / 100));
  const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  bg.addColorStop(0, 'rgba(255,210,61,0.14)');
  bg.addColorStop(0.5, 'rgba(255,210,61,0.34)');
  bg.addColorStop(1, 'rgba(255,210,61,0.14)');
  ctx.fillStyle = bg;
  roundRect(bx, y, bw, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,61,0.95)';
  ctx.lineWidth = 2;
  roundRect(bx + 1, y + 1, bw - 2, h - 2, Math.max(2, r - 1));
  ctx.stroke();

  const mx = x + w * (st.hype / 100);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(mx, y - 6);
  ctx.lineTo(mx, y + h + 6);
  ctx.stroke();

  ctx.font = `700 10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = st.inBand
    ? 'rgba(126,240,168,0.95)'
    : st.lock > 0
      ? 'rgba(255,61,127,0.95)'
      : 'rgba(142,160,196,0.85)';
  const status = st.lock > 0
    ? 'BURNT OUT'
    : st.inBand
      ? 'IN THE ZONE'
      : st.hype > st.bandTop
        ? 'TOO HOT'
        : 'TOO QUIET';
  ctx.fillText(status, x + 2, y + h + 13);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,210,61,0.85)';
  ctx.fillText('GOLD ZONE', x + w - 2, y + h + 13);
}

function drawHud(st) {
  const left = DEFAULTS.roundSeconds - st.time;
  ctx.textBaseline = 'middle';

  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(142,160,196,0.9)';
  ctx.fillText(fmtTime(left), L.barX, 24);

  // Match line: the scripted swings are the goals, so the score is real.
  let home = 0;
  let away = 0;
  for (const s of game.swings) {
    if (s.t > game.time) break;
    if (s.kind === 'up') home += 1;
    else away += 1;
  }
  ctx.textAlign = 'center';
  ctx.font = `700 10px ${FONT}`;
  ctx.fillStyle = 'rgba(142,160,196,0.75)';
  ctx.fillText(`VANTA ${home} - ${away} KESTREL`, W / 2, 24);

  ctx.textAlign = 'right';
  const mult = `x${st.mult.toFixed(1)}`;
  const tw = ctx.measureText(mult).width + 20;
  ctx.fillStyle = 'rgba(255,210,61,0.14)';
  roundRect(W - L.barX - tw, 13, tw, 22, 11);
  ctx.fill();
  ctx.fillStyle = '#ffd23d';
  ctx.fillText(mult, W - L.barX - 10, 24);

  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(Math.min(44, W * 0.115))}px ${FONT}`;
  ctx.fillStyle = '#f2f6ff';
  ctx.fillText(Math.round(st.score).toLocaleString('en-US'), W / 2, L.barY - 30);

  const frac = 1 - st.time / DEFAULTS.roundSeconds;
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, 0, W, 3);
  ctx.fillStyle = '#ffd23d';
  ctx.fillRect(0, 0, W * frac, 3);
}

function drawButton(t, st) {
  const R = L.btnR;
  const cx = W / 2;
  const cy = L.btnY;

  if (st.inBand) {
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.15 * Math.sin(t * 5);
    ctx.strokeStyle = '#7ef0a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const g = ctx.createRadialGradient(cx, cy - R * 0.35, R * 0.12, cx, cy, R);
  g.addColorStop(0, st.lock > 0 ? '#2a1f27' : '#1e3156');
  g.addColorStop(1, '#080e1a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = st.lock > 0 ? '#4a2a35' : 'rgba(142,160,196,0.3)';
  ctx.stroke();

  if (st.holding) {
    const frac = clamp(st.charge / DEFAULTS.roarFullHold, 0, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, R - 7, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = frac >= 1 ? '#ffd23d' : '#3d8bff';
    ctx.stroke();
  }

  const label = st.lock > 0
    ? 'BURNT'
    : st.holding
      ? st.charge >= DEFAULTS.roarFullHold
        ? 'ROAR!'
        : 'HOLD'
      : 'TAP';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(R * 0.3)}px ${FONT}`;
  ctx.fillStyle = st.lock > 0 ? '#8a6b78' : '#f2f6ff';
  ctx.fillText(label, cx, cy);
}

function drawEventLabel() {
  const ev = game.lastEvent;
  const age = game.time - game.eventAt;
  if (!ev || age > 1.9) return;
  const alpha = age < 0.25 ? age / 0.25 : clamp((1.9 - age) / 0.9, 0, 1);
  const y = L.crowdTop + (L.crowdBottom - L.crowdTop) * 0.45;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(Math.min(21, W * 0.055))}px ${FONT}`;
  ctx.fillStyle = ev.kind === 'up' ? '#ffd23d' : '#8fb6ff';
  ctx.fillText(ev.label, W / 2, y);
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * (p.dim ? 0.5 : 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawRipples() {
  for (const r of ripples) {
    ctx.globalAlpha = clamp(r.life / r.max, 0, 1) * 0.55;
    ctx.strokeStyle = '#ffd23d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---------- effects ----------

function spawnRoar(ev) {
  for (let i = 0; i < 16; i++) {
    particles.push({
      x: L.pad + Math.random() * (W - L.pad * 2),
      y: L.crowdBottom - Math.random() * (L.crowdBottom - L.crowdTop),
      vx: (Math.random() - 0.5) * 40,
      vy: -60 - Math.random() * 90,
      r: 1.5 + Math.random() * 2.5,
      life: 0.7 + Math.random() * 0.5,
      max: 1.2,
      color: ev.perfect ? '#ffd23d' : '#8fb6ff',
    });
  }
}

function spawnBurnout() {
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: W / 2,
      y: L.btnY,
      vx: Math.cos(a) * (60 + Math.random() * 90),
      vy: Math.sin(a) * (60 + Math.random() * 90),
      r: 1.5 + Math.random() * 2,
      life: 0.5 + Math.random() * 0.4,
      max: 0.9,
      color: '#ff3d7f',
    });
  }
  shake = 1;
}

function updateFx(dt) {
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 140 * dt;
    p.life -= dt;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const r of ripples) {
    r.r += 90 * dt;
    r.life -= dt;
  }
  ripples = ripples.filter((r) => r.life > 0);
  shake = Math.max(0, shake - dt * 3);

  // Ambient embers when the arena is hot.
  if (phase === 'playing' && game && !game.isOver && game.hype > 58) {
    emberClock += dt;
    const rate = 0.06;
    if (emberClock > rate) {
      emberClock = 0;
      particles.push({
        x: Math.random() * W,
        y: L.crowdBottom - Math.random() * 20,
        vx: (Math.random() - 0.5) * 14,
        vy: -18 - Math.random() * 26,
        r: 0.9 + Math.random() * 1.4,
        life: 1.4 + Math.random(),
        max: 2.4,
        color: '#ffd23d',
        dim: true,
      });
    }
  }
}

function drainSounds() {
  const events = game.sound.splice(0);
  for (const ev of events) {
    playSound(ev);
    if (ev.type === 'roar') spawnRoar(ev);
    if (ev.type === 'burnout') spawnBurnout();
    if (ev.type === 'swing') buzz(10);
  }
}

// ---------- round flow ----------

function newGame() {
  game = new HypeGame({ seed: (Date.now() ^ (Math.random() * 1e6)) >>> 0 || 7 });
  particles = [];
  ripples = [];
  shake = 0;
  emberClock = 0;
  summary = null;
  window.__hype = game; // test hook: headless play tests read state from here
}

function startRound() {
  newGame();
  phase = 'playing';
  lastFrame = performance.now();
  audioCtx();
}

function endRound() {
  phase = 'over';
  summary = game.summary();
  el.finalScore.textContent = summary.score.toLocaleString('en-US');
  el.finalStats.textContent =
    `${summary.inBandPct}% in the zone · best streak x${(1 + summary.longestCombo * DEFAULTS.multPerCombo).toFixed(1)} · ${summary.perfectRoars} perfect roar${summary.perfectRoars === 1 ? '' : 's'}`;
  el.name.value = localStorage.getItem(NAME_KEY) || '';
  renderBoard(null);
  el.results.hidden = false;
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

function press() {
  if (phase !== 'playing') return;
  const res = game.press();
  if (res === 'tap') {
    ripples.push({ x: W / 2, y: L.btnY, r: L.btnR * 0.85, life: 0.3, max: 0.3 });
    buzz(8);
  }
}

function release() {
  if (phase !== 'playing') return;
  const res = game.release();
  if (res && res.type === 'roar') buzz(res.perfect ? 40 : 22);
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  press();
});
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    press();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    release();
  }
});

// ---------- screens ----------

el.start.addEventListener('click', () => {
  el.intro.hidden = true;
  startRound();
});

el.again.addEventListener('click', () => {
  el.results.hidden = true;
  startRound();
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
  if (phase === 'playing') {
    game.update(dt);
    drainSounds();
    if (game.isOver) endRound();
  }
  updateFx(dt);
  if (game) drawScene(ts / 1000);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

newGame();
resize();
requestAnimationFrame(frame);

// ?demo=1 skips the intro. Used for screenshots and the demo video.
if (new URLSearchParams(location.search).has('demo')) {
  el.intro.hidden = true;
  startRound();
    }
