// Headless play tests. Four bots play real 90 second rounds through the same
// engine the browser uses, so the difficulty curve can be checked without a
// screen. Run: node tests/sim.mjs
import { HypeGame, DEFAULTS } from '../src/engine.js';

const DT = 1 / 60;

function play(bot, seed = 7, opts = {}) {
  const g = new HypeGame({ seed, ...opts });
  let held = 0;
  const log = [];
  const st = {};
  while (!g.isOver) {
    bot(g, DT, st);
    g.update(DT);
    st.held = g.holding ? (st.held || 0) + DT : 0;
    if (g.sound.length) log.push(...g.sound.splice(0));
  }
  return { ...g.summary(), log };
}

// Mashes the button as fast as the cooldown allows, never lets go.
function masher(g) {
  if (g.isOver) return;
  g.press();
  g.release();
}

// Taps at a steady human-ish rate, ignores the zone entirely.
function cruiser(g, dt, st) {
  st.acc = (st.acc || 0) + dt;
  if (st.acc >= 0.5) {
    st.acc = 0;
    g.press();
    g.release();
  }
}

// Tracks the zone: taps to climb, holds a roar when far below, holds fire when
// the crowd is running hot.
function skilled(g, dt, st) {
  const gap = g.bandCenter - g.hype;
  if (g.holding) {
    if (st.held >= DEFAULTS.roarFullHold && gap > 4) {
      g.release();
      st.held = 0;
    } else if (st.held > DEFAULTS.roarFullHold + 0.4) {
      g.release();
      st.held = 0;
    }
    st.held = g.holding ? st.held + dt : 0;
    return;
  }
  st.held = 0;
  if (g.lock > 0 || g.cooldown > 0) return;
  if (gap > 16 && g.hype < g.bandBottom - 2) {
    g.press();
    st.held = 0;
    return;
  }
  if (gap > 2.5) {
    g.press();
    g.release();
  }
}

// A competent but imperfect player: reacts late and overshoots sometimes.
function decent(g, dt, st) {
  st.t = (st.t || 0) + dt;
  const gap = g.bandCenter - g.hype;
  if (g.holding) {
    if (st.held >= DEFAULTS.roarFullHold * 1.15) {
      g.release();
      st.held = 0;
    }
    st.held = g.holding ? st.held + dt : 0;
    return;
  }
  st.held = 0;
  if (g.lock > 0) return;
  if (st.t > 0.42) {
    st.t = 0;
    if (gap > 3) {
      g.press();
      g.release();
    }
  }
}

function idle(g) {}

const runs = [
  ['idle', idle],
  ['masher', masher],
  ['cruiser (tap every 0.5s)', cruiser],
  ['decent', decent],
  ['skilled', skilled],
];

const rows = [];
for (const [name, bot] of runs) {
  const scores = [];
  const detail = [];
  for (const seed of [1, 7, 13, 42, 99]) {
    const r = play(bot, seed);
    scores.push(r.score);
    detail.push(r);
  }
  const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  rows.push({
    bot: name,
    avgScore: avg,
    scores,
    inBandPct: detail.map((d) => d.inBandPct).join(','),
    combo: detail.map((d) => d.longestCombo).join(','),
    burnouts: detail.map((d) => d.burnouts).join(','),
    perfect: detail.map((d) => d.perfectRoars).join(','),
  });
}
console.table(rows);

// Reachability check: the zone must never demand more than a full roar plus a
// tap from a settled crowd, and never below what decay alone can reach.
const g = new HypeGame({ seed: 3 });
let worstUp = 0;
let worstDown = 0;
let prev = g.bandCenter;
while (!g.isOver) {
  g.update(DT);
  const jump = g.bandTarget - prev;
  if (jump > 0) worstUp = Math.max(worstUp, jump);
  if (jump < 0) worstDown = Math.min(worstDown, jump);
  prev = g.bandTarget;
}
console.log('largest upward zone jump', worstUp.toFixed(1), 'points (full roar =', DEFAULTS.roarMaxGain, ')');
console.log('largest downward zone drop', worstDown.toFixed(1), 'points');

const s = play(skilled, 7);
const m = play(masher, 7);
console.log('\nseed 7 skilled', { ...s, log: s.log.length + ' events' });
console.log('seed 7 masher', { ...m, log: m.log.length + ' events' });
