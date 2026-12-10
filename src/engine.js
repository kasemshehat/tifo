// Hype Meter - game engine.
// Pure logic: no DOM, no timers, no globals. Imported by the browser build and
// by the headless tests in tests/sim.mjs.

export const DEFAULTS = {
  roundSeconds: 90,

  hypeStart: 50,
  hypeMax: 100,
  baseline: 26, // crowd energy the arena settles toward when nobody chants
  decay: 0.42, // per second pull of hype toward baseline

  bandHalfWidth: 8, // gold zone is bandCenter +/- this
  bandEase: 1.9, // per second easing of the zone toward its scripted target
  bandWanderAmp: 3,
  bandWanderHz: 0.11,

  tapGain: 7,
  tapCooldown: 0.17,
  fatigueStep: 0.9, // each tap weakens the next
  fatigueFloor: 0.3,
  fatigueRecover: 0.45, // per second back toward 1.0

  holdDrain: 1.0, // hype lost per second while charging a roar
  roarMinHold: 0.22,
  roarFullHold: 1.0,
  roarMinGain: 5,
  roarMaxGain: 32,

  overDrain: 26, // per second while burnt out
  burnoutLock: 1.3,

  scorePerSec: 22,
  comboStep: 1.1, // seconds in the zone per combo level
  comboMax: 6,
  multPerCombo: 0.5,
  outBandGrace: 2.5, // seconds outside the zone before the combo resets
  perfectBonus: 150,
};

// A 90 second match. Home side is VANTA, visitors are KESTREL.
// "up" swings are moments the crowd wants to erupt; "down" swings are deflating
// moments where holding a roar back is the right call.
const SWING_SCRIPT = [
  { t: 7, label: 'VANTA BREAKS THROUGH', kind: 'up', target: 74 },
  { t: 15, label: 'KESTREL ANSWERS', kind: 'down', target: 40 },
  { t: 23, label: 'CLUTCH DEFENSE', kind: 'up', target: 62 },
  { t: 31, label: 'STALLED PUSH', kind: 'down', target: 36 },
  { t: 39, label: 'VANTA ACE', kind: 'up', target: 80 },
  { t: 48, label: 'KESTREL TIMEOUT', kind: 'down', target: 44 },
  { t: 56, label: 'OVERTIME ROAR', kind: 'up', target: 72 },
  { t: 65, label: 'NERVES', kind: 'down', target: 38 },
  { t: 73, label: 'FINAL PUSH', kind: 'up', target: 68 },
  { t: 82, label: 'LAST ROUND', kind: 'up', target: 58 },
];

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class HypeGame {
  constructor(opts = {}) {
    this.cfg = { ...DEFAULTS, ...opts };
    this.seed = opts.seed == null ? 1 : opts.seed;
    const rand = mulberry32(this.seed);
    this.swings = SWING_SCRIPT.map((s) => ({
      ...s,
      t: s.t + (rand() - 0.5) * 0.6,
      target: clamp(s.target + (rand() - 0.5) * 6, 34, 84),
    }));
    this.reset();
  }

  reset() {
    const c = this.cfg;
    this.time = 0;
    this.hype = c.hypeStart;
    this.bandCenter = 55;
    this.bandTarget = 55;
    this.swingIndex = 0;
    this.holding = false;
    this.charge = 0;
    this.cooldown = 0;
    this.fatigue = 1;
    this.lock = 0;
    this.combo = 0;
    this.comboAcc = 0;
    this.mult = 1;
    this.outTimer = 0;
    this.score = 0;
    this.inBandTime = 0;
    this.taps = 0;
    this.roars = 0;
    this.perfectRoars = 0;
    this.burnouts = 0;
    this.longestCombo = 0;
    this.lastEvent = null;
    this.eventAt = -99;
    this.sound = [];
    this.ended = false;
  }

  get bandTop() {
    return clamp(this.bandCenter + this.cfg.bandHalfWidth, 0, this.cfg.hypeMax);
  }

  get bandBottom() {
    return clamp(this.bandCenter - this.cfg.bandHalfWidth, 0, this.cfg.hypeMax);
  }

  get inBand() {
    return this.lock <= 0 && this.hype >= this.bandBottom && this.hype <= this.bandTop;
  }

  // True once the ninety seconds are up.
  get isOver() {
    return this.ended;
  }

  press() {
    const c = this.cfg;
    if (this.ended) return 'over';
    if (this.lock > 0) return 'locked';
    this.holding = true;
    this.charge = 0;
    if (this.cooldown > 0) return 'cooldown';
    const gain = c.tapGain * this.fatigue;
    this.fatigue = Math.max(c.fatigueFloor, this.fatigue * c.fatigueStep);
    this.hype = Math.min(c.hypeMax, this.hype + gain);
    this.cooldown = c.tapCooldown;
    this.taps += 1;
    this.sound.push({ type: 'tap', at: this.time, gain });
    return 'tap';
  }

  release() {
    const c = this.cfg;
    if (!this.holding) return null;
    const held = this.charge;
    this.holding = false;
    this.charge = 0;
    if (this.ended || held < c.roarMinHold) return 'short';
    const before = this.hype;
    const t = clamp(held / c.roarFullHold, 0, 1);
    const gain = c.roarMinGain + (c.roarMaxGain - c.roarMinGain) * t;
    this.hype = Math.min(c.hypeMax, this.hype + gain);
    this.roars += 1;
    let perfect = false;
    if (before < this.bandBottom && this.hype >= this.bandBottom && this.hype <= this.bandTop) {
      this.score += c.perfectBonus;
      this.perfectRoars += 1;
      perfect = true;
    }
    this.sound.push({ type: 'roar', at: this.time, gain, perfect });
    return { type: 'roar', gain, perfect };
  }

  update(dt) {
    const c = this.cfg;
    if (this.ended) return;
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);

    this.time += dt;

    // Scripted match swings.
    while (this.swingIndex < this.swings.length && this.time >= this.swings[this.swingIndex].t) {
      const s = this.swings[this.swingIndex];
      this.bandTarget = s.target;
      this.lastEvent = s;
      this.eventAt = this.time;
      this.sound.push({ type: 'swing', at: this.time, kind: s.kind });
      this.swingIndex += 1;
    }

    // Zone drifts toward the swing target, with a slow wander so it is alive.
    const wander = Math.sin(this.time * Math.PI * 2 * c.bandWanderHz) * c.bandWanderAmp;
    const want = this.bandTarget + wander;
    this.bandCenter += (want - this.bandCenter) * Math.min(1, c.bandEase * dt);
    this.bandCenter = clamp(this.bandCenter, 46, 86);

    // Crowd energy.
    if (this.lock > 0) {
      this.lock -= dt;
      this.hype -= c.overDrain * dt;
    } else {
      this.hype -= (this.hype - c.baseline) * c.decay * dt;
      if (this.holding) {
        this.charge += dt;
        this.hype -= c.holdDrain * dt;
      }
    }
    this.hype = clamp(this.hype, 0, c.hypeMax);
    if (this.cooldown > 0) this.cooldown -= dt;
    this.fatigue = Math.min(1, this.fatigue + c.fatigueRecover * dt);

    // Blowing past the zone burns the crowd out.
    if (this.lock <= 0 && this.hype > this.bandTop) {
      this.lock = c.burnoutLock;
      this.combo = 0;
      this.comboAcc = 0;
      this.mult = 1;
      this.outTimer = 0;
      this.burnouts += 1;
      this.sound.push({ type: 'burnout', at: this.time });
    }

    // Scoring.
    if (this.lock <= 0 && this.hype >= this.bandBottom && this.hype <= this.bandTop) {
      this.inBandTime += dt;
      if (this.combo < c.comboMax) {
        this.comboAcc += dt;
        while (this.comboAcc >= c.comboStep && this.combo < c.comboMax) {
          this.combo += 1;
          this.comboAcc -= c.comboStep;
        }
      }
      this.mult = 1 + this.combo * c.multPerCombo;
      this.score += c.scorePerSec * this.mult * dt;
      this.outTimer = 0;
      this.longestCombo = Math.max(this.longestCombo, this.combo);
    } else {
      this.outTimer += dt;
      if (this.outTimer > c.outBandGrace) {
        this.combo = 0;
        this.comboAcc = 0;
        this.mult = 1;
      }
    }

    if (this.time >= c.roundSeconds) {
      this.time = c.roundSeconds;
      this.ended = true;
      this.holding = false;
      this.charge = 0;
    }
  }

  snapshot() {
    return {
      time: this.time,
      hype: this.hype,
      bandCenter: this.bandCenter,
      bandTop: this.bandTop,
      bandBottom: this.bandBottom,
      inBand: this.inBand,
      score: Math.round(this.score),
      mult: this.mult,
      combo: this.combo,
      lock: this.lock,
      holding: this.holding,
      charge: this.charge,
      over: this.ended,
    };
  }

  summary() {
    return {
      score: Math.round(this.score),
      inBandPct: Math.round((this.inBandTime / this.cfg.roundSeconds) * 1000) / 10,
      longestCombo: this.longestCombo,
      taps: this.taps,
      roars: this.roars,
      perfectRoars: this.perfectRoars,
      burnouts: this.burnouts,
    };
  }
}
