# How TIFO was built and balanced

## The design problem

A booth mini game has three constraints that decide everything else: a stranger
picks it up with no instructions, they play it with one thumb while standing
up, and ninety seconds has to be long enough to feel like a match and short
enough that a queue keeps moving.

So the game is not about the competitor. The player is the crowd. The only
thing they control is the arena's energy, shown as one bar with a gold zone
that moves with the match. Two inputs, one thumb, no tutorial beyond one line.

## Why these two inputs

Tap and hold-and-release are the two gestures a phone already has. They also
carry different risks, which is what makes the game a game:

- Tapping is safe and small, and it decays: each tap is weaker than the last
  until the crowd recovers. Mashing is punished by design, not by a cooldown
  timer the player cannot see.
- Holding is strong and slow. A full charge is the only way to follow a big
  swing in time, but the crowd loses energy while it builds, and releasing at
  the wrong moment overshoots the zone and burns everyone out.

That gives one axis of skill (timing the burst) and one of restraint (knowing
when to stop), which is more interesting than a reflex test and much easier to
read on a screen the size of a palm.

## How the balance was measured

The rules live in `src/engine.js` as pure logic with no DOM, so rounds can be
played by bots in Node in milliseconds. `tests/sim.mjs` runs five seeded
ninety-second rounds for each of five players:

| player | what it does | average score |
| --- | --- | --- |
| idle | nothing | 6 |
| masher | presses as fast as the cooldown allows | 577 |
| cruiser | taps every half second, ignores the zone | 1,361 |
| decent | taps toward the zone with a slow reaction, never roars | 3,687 |
| skilled | tracks the zone and times roars on big swings | 6,212 |

The spread is the point. Doing nothing scores nothing, the obvious degenerate
strategy (mash the button) scores worse than calm tapping, and watching the
zone beats not watching it by more than 2x. The tuning loop was: change
constants, run the table, check that the ordering held and that a perfect
player could not sit at 100% of the zone time without ever roaring.

Two things were fixed by measurement rather than taste:

- The zone's resting position was raised above the crowd's idle energy, so a
  player who does nothing cannot coast inside it by accident.
- The zone's easing speed was raised until tapping alone could not follow the
  biggest swings, which is what makes the roar mechanic necessary instead of
  decorative.

## How it was tested in a browser

`tests/playtest.mjs` serves the site, opens it in Chrome at 390x844 with touch
input, plays a full round with real mouse input against the live game state,
and captures screenshots. A test round: 3,192 points, 80.7% of the time in the
zone, no page errors, name saved to the leaderboard, replay verified.

## Performance and fit

One canvas, drawn with 2D primitives, no images and no network requests after
load. It holds frame rate on a mid-range phone and starts instantly from a
cold cache, which matters when someone is standing in front of a booth screen.
