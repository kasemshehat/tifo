# CLUTCH

A one-thumb last-round game for an esports booth. You are the last player alive,
a beacon is ticking, and rivals push in from the left and right. Defuse it
before the clock runs out without losing your nerve.

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 3
(Event Mini Game).

Play it: https://kasemshehat.github.io/tifo/

## How it plays

- **Hold** the big button to defuse. The longer you hold without letting go, the
  faster it goes ("locked in" doubles the speed).
- **Tap the left or right side** to clear a rival coming from that side. Doing so
  takes your thumb off the button, so every clear costs defuse time.
- Each rival shows a closing ring. Some are **fakes**: they look real, then turn
  blue partway through. Tapping a fake costs progress and stuns you.
- Waiting to find out whether a ping is real leaves less time to react. A clear in
  the last instant is a **CLUTCH** and scores triple.
- Three rounds, each faster than the last. Three nerve for the whole run. A rival
  that reaches you takes a nerve and some progress.

Controls: one thumb on a phone. On desktop, hold Space and use the left and right
arrow keys (or A and D).

## Run it locally

No build step and no dependencies.

```bash
python3 -m http.server 8080
# open http://localhost:8080 on your phone or desktop
```

## Structure

```
index.html          title screen and results markup
src/clutch.js       all rules, pure logic, no DOM (importable from Node)
src/main.js         canvas rendering, input, synthesised sound, screens
src/style.css       overlay styling
tests/sim.mjs       headless balance test: bot players of different skill
tests/playtest.mjs  real-browser play test with touch input and screenshots
```

The rules are separate from the renderer so balance can be measured without a
screen, see METHODOLOGY.md.

```bash
node tests/sim.mjs
```

## Art and audio

All art is drawn in code, all sound is synthesised with the Web Audio API.
No image, font or audio files, no third-party assets, no trackers. Every name and
label is original.

## Licence

MIT, see LICENSE.
