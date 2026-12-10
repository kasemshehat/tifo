# TIFO

A one-thumb crowd game for an esports booth. You do not play the competitor: you
play the crowd. Keep the arena inside the gold zone for ninety seconds while the
match swings under you.

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 3
(Event Mini Game).

## Play it

The game is a static site with no build step and no dependencies.

```bash
python3 -m http.server 8080
# then open http://localhost:8080 on your phone
```

On a phone, open the page in a portrait browser and use one thumb. On desktop,
click and hold with the mouse, or use the space bar.

## How it plays

- **Tap** to chant. Each tap lifts crowd energy a little, and repeated taps give
  less each time, so mashing burns you out.
- **Hold and release** to roar. A full charge is a big jump in energy, which is
  the only way to follow the biggest match swings in time.
- **Stay in the gold zone.** Energy inside the zone scores and builds a
  multiplier. Energy above it burns the crowd out: the arena goes red, the
  multiplier resets and the button locks for a moment.
- Ninety seconds, then a three-letter booth name goes on the leaderboard.

The match line at the top is not decoration: the scripted swings are the goals,
so the score on screen follows the run.

## Structure

```
index.html        markup, intro and results screens
src/engine.js     all game rules, pure logic, no DOM (importable from Node)
src/main.js       canvas rendering, input, sound, screens
src/style.css     overlay styling
tests/sim.mjs     headless balance tests: four bot players, five seeds
tests/playtest.mjs  real browser play test with real input, plus screenshots
```

The engine is deliberately separate from the renderer so the balance can be
measured without a screen. `tests/sim.mjs` runs full ninety-second rounds with
bots that do nothing, mash, tap steadily, play competently, and play well, and
prints the score spread.

```bash
node tests/sim.mjs
```

## Art and audio

All art is drawn in code: no image files, no fonts to license, no third-party
assets. Sound is synthesised with the Web Audio API. Team names (VANTA,
KESTREL) and every label are original.

## Licence

MIT, see LICENSE.
