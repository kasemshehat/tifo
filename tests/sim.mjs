// Headless balance test for CLUTCH: bot players of different skill play full runs.
// A good design shows clear separation: idle loses, panic struggles, patient wins,
// greedy trades safety for points.
import { ClutchGame } from '../src/clutch.js';

const DT = 1 / 60;

// reaction: seconds between seeing a ping and acting. mode decides when to clear.
function bot(kind, rt) {
  return (g, st, memo) => {
    const now = g.time;
    // Act on a threat?
    for (const t of st.threats) {
      if (t.done) continue;
      const age = now - t.born;
      const remaining = t.tele - age;
      if (kind === 'idle') continue;
      let go = false;
      if (kind === 'panic') go = age >= rt; // taps everything the moment it can
      else if (kind === 'patient') {
        // waits for the fake to reveal itself, then clears what is still red
        const revealT = t.tele * g.cfg.revealAt;
        go = t.real && age >= Math.max(rt, revealT + rt * 0.5);
        if (!t.real && t.revealed) go = false;
      } else if (kind === 'casual') {
        // a distracted human: slow, and sometimes misses a ping entirely
        if (!memo.miss.has(t.id)) memo.miss.set(t.id, Math.random() < 0.15);
        if (memo.miss.get(t.id)) continue;
        const r = rt + memo.jitter(t.id) * 2;
        const revealT = t.tele * g.cfg.revealAt;
        go = t.real && age >= Math.max(r, revealT + 0.1);
        if (!t.real && t.revealed) go = false;
      } else if (kind === 'greedy') {
        const revealT = t.tele * g.cfg.revealAt;
        go = t.real && age > revealT + 0.1 && remaining <= g.cfg.clutchWindow * 0.8 + memo.jitter(t.id);
      }
      if (go && memo.cool <= 0) {
        g.tapLane(t.lane);
        memo.cool = rt * 0.6;
        return;
      }
    }
    if (!g.holding && g.stun <= 0 && g.phase === 'play' && memo.cool <= 0) {
      g.press();
    }
  };
}

function run(kind, seed, rt) {
  const g = new ClutchGame({ seed });
  const act = bot(kind, rt);
  const jit = new Map();
  const memo = {
    cool: 0,
    miss: new Map(),
    jitter: (id) => {
      if (!jit.has(id)) jit.set(id, (Math.random() - 0.5) * 0.18);
      return jit.get(id);
    },
  };
  let steps = 0;
  while (!g.isOver && steps < 60 * 200) {
    memo.cool = Math.max(0, memo.cool - DT);
    act(g, g.snapshot(), memo);
    g.update(DT);
    g.events.length = 0;
    steps++;
  }
  return g.summary();
}

const bots = [
  ['idle (holds, never clears)', 'idle', 0.3],
  ['casual (slow, misses 15% of pings)', 'casual', 0.42],
  ['panic (taps every ping)', 'panic', 0.25],
  ['patient (waits for the reveal)', 'patient', 0.28],
  ['greedy (waits for the clutch)', 'greedy', 0.25],
];
const SEEDS = 40;
for (const [label, kind, rt] of bots) {
  let wins = 0, score = 0, round = 0, clutch = 0, baits = 0;
  for (let s = 1; s <= SEEDS; s++) {
    const r = run(kind, s * 97 + 11, rt);
    if (r.result === 'won') wins++;
    score += r.score;
    round += r.round;
    clutch += r.clutches;
    baits += r.baits;
  }
  console.log(
    `${label.padEnd(34)} wins ${String(wins).padStart(2)}/${SEEDS}  avg score ${String(Math.round(score / SEEDS)).padStart(5)}  avg round ${(round / SEEDS).toFixed(2)}  clutches ${(clutch / SEEDS).toFixed(1)}  baits ${(baits / SEEDS).toFixed(1)}`,
  );
}
