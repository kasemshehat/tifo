# Junie session plan

Real work for AI Coding Agent Junie to do in this repo, in order. Each task is small,
verifiable, and lands as its own commit so the session can be logged honestly in
`AI_SHOWCASE.md`.

Run Junie from the repo root, one task per session, and keep the commit it produces.

## Session 1 - accessibility pass on the main button

Ask: "The chant button in `index.html` and `src/main.js` is the only control. Make it
reachable and understandable for a screen reader and a keyboard without changing how it
looks: it needs an accessible name that reflects the current state (charging, locked out,
ready), and space/enter must behave exactly like a press and hold. Do not change the
game rules in `src/engine.js`."

Check: `node tests/playtest.mjs` still passes, and the button reads correctly in the
accessibility tree.

## Session 2 - a mute toggle that survives a reload

Ask: "Add a small sound on/off control that persists in localStorage and defaults to on.
Put the audio flag handling in `src/main.js`, keep the button out of the way of the thumb
zone, and do not touch `src/engine.js`."

Check: play a round with sound off, confirm no AudioContext is created.

## Session 3 - score screen honesty

Ask: "On the results screen, show the round's average energy and the number of roars that
landed inside the gold zone, computed from what the engine already tracks. Do not invent
new engine state; if a number is not already there, add it to `src/engine.js` with a test
in `tests/sim.mjs`."

Check: `node tests/sim.mjs`, then a browser round.

## Session 4 - fix something Junie got wrong

After the sessions above, pick the weakest edit Junie made, ask it to fix the concrete
problem, and record the miss and the fix in `AI_SHOWCASE.md`. This is the section judges
read.
