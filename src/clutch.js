// CLUTCH rules. Pure logic: no DOM, no timers, no audio. main.js draws and plays it.
//
// The story: last round, you are the one left, a beacon is ticking, and rivals
// push in from the left and right. One thumb does everything:
//   HOLD the big button  -> defuse (the longer you hold unbroken, the faster it goes)
//   TAP the left/right   -> clear a rival coming from that side (this lets go of the button)
// Rivals telegraph with a closing ring. Some are fakes: they look real, then
// turn blue partway through. Tapping a fake costs progress. Waiting to find out
// costs reaction time, and a clear in the last instant is worth triple.

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROUNDS = [
  { name: 'ROUND 1', timer: 24, need: 11, tele: 1.25, gap: [1.5, 2.5], decoy: 0.28, double: 0 },
  { name: 'ROUND 2', timer: 23, need: 12, tele: 1.05, gap: [1.3, 2.2], decoy: 0.34, double: 0.18 },
  { name: 'FINAL ROUND', timer: 22, need: 13, tele: 0.8, gap: [1.0, 1.9], decoy: 0.4, double: 0.35 },
];

export const DEFAULTS = {
  nerve: 3,
  introTime: 1.7,
  breakTime: 2.2,
  grace: 1.1, // seconds after the bell before the first rival
  focusRamp: 1.5, // seconds of unbroken hold to reach full defuse speed
  focusBoost: 1.0, // +100% speed at full focus
  revealAt: 0.55, // fraction of the telegraph at which a fake turns blue
  clutchWindow: 0.18, // clearing with this much telegraph left is a CLUTCH
  hitPenalty: 0.15,
  baitPenalty: 0.18,
  hitStun: 0.5,
  baitStun: 0.6,
  whiffStun: 0.22,
  clearScore: 100,
  clutchMult: 3,
  comboStep: 0.25,
};

export class ClutchGame {
  constructor(opts = {}) {
    this.cfg = { ...DEFAULTS, ...(opts.cfg || {}) };
    this.rounds = opts.rounds || ROUNDS;
    this.rand = rng(opts.seed || 7);
    this.round = 0;
    this.score = 0;
    this.nerve = this.cfg.nerve;
    this.combo = 0;
    this.bestCombo = 0;
    this.clears = 0;
    this.clutches = 0;
    this.baits = 0;
    this.hits = 0;
    this.time = 0; // wall clock for the run
    this.events = [];
    this.nextId = 1;
    this.phase = 'intro'; // intro | play | break | over
    this.phaseT = 0;
    this.result = null; // 'won' | 'lost' once over
    this.lostWhy = null;
    this.beginRound();
  }

  get rc() {
    return this.rounds[this.round];
  }

  get isOver() {
    return this.phase === 'over';
  }

  beginRound() {
    this.phase = 'intro';
    this.phaseT = this.cfg.introTime;
    this.left = this.rc.timer;
    this.progress = 0;
    this.holding = false;
    this.holdTime = 0;
    this.stun = 0;
    this.threats = [];
    this.spawnIn = this.cfg.grace + this.rc.tele * 0.5;
    this.events.push({ type: 'intro', round: this.round });
  }

  emit(e) {
    this.events.push(e);
  }

  get focus() {
    return clamp(this.holdTime / this.cfg.focusRamp, 0, 1);
  }

  get canHold() {
    return this.phase === 'play' && this.stun <= 0;
  }

  press() {
    if (this.phase !== 'play') return 'idle';
    if (this.stun > 0) return 'stunned';
    this.holding = true;
    this.emit({ type: 'hold' });
    return 'hold';
  }

  release() {
    if (!this.holding) return;
    this.holding = false;
    this.holdTime = 0;
    this.emit({ type: 'unhold' });
  }

  // lane: -1 left, +1 right
  tapLane(lane) {
    if (this.phase !== 'play') return null;
    const c = this.cfg;
    // Taking your thumb off the button is part of the cost of acting.
    if (this.holding) this.release();
    const cand = this.threats
      .filter((t) => !t.done && t.lane === lane)
      .sort((a, b) => a.born + a.tele - (b.born + b.tele))[0];
    if (!cand) {
      this.stun = Math.max(this.stun, c.whiffStun);
      this.emit({ type: 'whiff', lane });
      return 'whiff';
    }
    cand.done = true;
    if (!cand.real) {
      this.baits += 1;
      this.combo = 0;
      this.progress = Math.max(0, this.progress - c.baitPenalty);
      this.stun = Math.max(this.stun, c.baitStun);
      this.emit({ type: 'bait', lane, id: cand.id });
      return 'bait';
    }
    const remaining = cand.born + cand.tele - this.time;
    const clutch = remaining <= c.clutchWindow;
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.clears += 1;
    const pts = Math.round(c.clearScore * (1 + (this.combo - 1) * c.comboStep) * (clutch ? c.clutchMult : 1));
    this.score += pts;
    if (clutch) this.clutches += 1;
    this.emit({ type: clutch ? 'clutch' : 'clear', lane, id: cand.id, pts });
    return clutch ? 'clutch' : 'clear';
  }

  spawn() {
    const rc = this.rc;
    const lane = this.rand() < 0.5 ? -1 : 1;
    const dbl = this.rand() < rc.double;
    const mk = (ln) => {
      const real = this.rand() >= rc.decoy;
      const t = { id: this.nextId++, lane: ln, born: this.time, tele: rc.tele, real, revealed: false, done: false };
      this.threats.push(t);
      this.emit({ type: 'spawn', lane: ln, id: t.id });
    };
    mk(lane);
    if (dbl) mk(-lane);
  }

  update(dt) {
    this.time += dt;
    const c = this.cfg;
    if (this.phase === 'intro') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        this.phase = 'play';
        this.emit({ type: 'bell', round: this.round });
      }
      return;
    }
    if (this.phase === 'break') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        this.round += 1;
        this.beginRound();
      }
      return;
    }
    if (this.phase !== 'play') return;

    this.left -= dt;
    if (this.stun > 0) this.stun = Math.max(0, this.stun - dt);

    if (this.holding && this.stun <= 0) {
      this.holdTime += dt;
      const speed = 1 + c.focusBoost * this.focus;
      this.progress += (dt / this.rc.need) * speed;
    }

    // Threat lifecycle.
    for (const t of this.threats) {
      if (t.done) continue;
      const age = this.time - t.born;
      if (!t.real && !t.revealed && age >= t.tele * c.revealAt) {
        t.revealed = true;
        this.emit({ type: 'reveal', lane: t.lane, id: t.id });
      }
      if (age >= t.tele) {
        t.done = true;
        if (t.real) {
          this.nerve -= 1;
          this.hits += 1;
          this.combo = 0;
          this.progress = Math.max(0, this.progress - c.hitPenalty);
          this.stun = Math.max(this.stun, c.hitStun);
          if (this.holding) this.release();
          this.emit({ type: 'hit', lane: t.lane, id: t.id });
        } else {
          this.emit({ type: 'fade', lane: t.lane, id: t.id });
        }
      }
    }
    this.threats = this.threats.filter((t) => !t.done || this.time - t.born < t.tele + 0.6);

    // Spawning.
    this.spawnIn -= dt;
    const live = this.threats.filter((t) => !t.done).length;
    if (this.spawnIn <= 0 && live < 2 && this.left > 1.2) {
      this.spawn();
      const [lo, hi] = this.rc.gap;
      this.spawnIn = lo + this.rand() * (hi - lo);
    }

    if (this.progress >= 1) {
      this.progress = 1;
      const bonus = Math.round(this.left * 50 + this.nerve * 150);
      this.score += bonus;
      this.holding = false;
      this.emit({ type: 'roundwin', round: this.round, bonus });
      if (this.round >= this.rounds.length - 1) {
        this.phase = 'over';
        this.result = 'won';
        this.emit({ type: 'runwin' });
      } else {
        this.phase = 'break';
        this.phaseT = c.breakTime;
      }
      return;
    }
    if (this.nerve <= 0 || this.left <= 0) {
      this.holding = false;
      this.phase = 'over';
      this.result = 'lost';
      this.lostWhy = this.nerve <= 0 ? 'nerve' : 'time';
      this.emit({ type: 'roundfail', why: this.lostWhy, round: this.round });
    }
  }

  snapshot() {
    return {
      time: this.time,
      phase: this.phase,
      phaseT: this.phaseT,
      round: this.round,
      roundName: this.rc.name,
      rounds: this.rounds.length,
      left: Math.max(0, this.left),
      progress: this.progress,
      holding: this.holding,
      focus: this.focus,
      stun: this.stun,
      nerve: this.nerve,
      score: this.score,
      combo: this.combo,
      threats: this.threats,
      result: this.result,
    };
  }

  summary() {
    return {
      score: this.score,
      result: this.result,
      round: this.round + 1,
      rounds: this.rounds.length,
      clears: this.clears,
      clutches: this.clutches,
      baits: this.baits,
      hits: this.hits,
      bestCombo: this.bestCombo,
      lostWhy: this.lostWhy,
    };
  }
}
