# How CLUTCH was designed and balanced

## The idea

The most watched moment in esports is the clutch: one player left, a ticking
objective, the crowd on its feet. CLUTCH puts that moment in a phone browser for
a booth. The first three seconds are a ticking beacon and a rival closing in; the
rules are learned by doing.

The core decision is a real trade, not a reflex test. Defusing is faster the
longer you hold, but every rival you clear makes you let go. Some rivals are
fakes. Waiting to see whether a ping is real leaves less time to react, and a
last-instant clear is worth triple. Safe play and greedy play both work, and
they score differently.

## How it was balanced

The rules are in `src/clutch.js` as pure logic with no DOM, so full runs can be
played by bots in Node in milliseconds. `tests/sim.mjs` plays 40 seeded runs for
each of five bots, with human-like reaction delay:

```
idle (holds, never clears)         wins  0/40  avg score   336  avg round 1.30  clutches 0.0  baits 0.0
casual (slow, misses 15% of pings) wins 22/40  avg score  3996  avg round 2.95  clutches 0.3  baits 0.0
panic (taps every ping)            wins  7/40  avg score  4502  avg round 2.83  clutches 0.0  baits 10.0
patient (waits for the reveal)     wins 40/40  avg score  5922  avg round 3.00  clutches 0.9  baits 0.0
greedy (waits for the clutch)      wins 40/40  avg score  7194  avg round 3.00  clutches 5.8  baits 0.0
```

What this showed, and what was changed because of it:

- A first version let a bot that only held the button win almost every run, because
  the speed bonus made defusing too quick. The defuse time was roughly doubled.
- A bot that taps every ping on sight now loses most runs, because fakes cost it
  progress and stun it.
- The clutch window was first 0.3 s of the ring; the patient bot hit it by accident
  on most clears, so it was cut to 0.18 s. Now only a bot that deliberately waits
  scores clutches, and it earns about 20% more for the risk.

The bots are stand-ins. They show the spread is sensible, not how real players
feel; a real phone playtest is a separate check, run with `tests/playtest.mjs`.
