# Junie session plan

Real work for AI Coding Agent Junie to do in this repo, in order. Each task is small,
verifiable, and lands as its own commit so the session can be logged honestly in
`AI_SHOWCASE.md`. Run Junie from the repo root, one task per session.

## Session 1 - sound toggle that survives a reload
Ask: "The mute button in `index.html` and `src/main.js` already saves its state. Check it
works: after muting and reloading, no AudioContext should be created until sound is on.
Fix it if not. Do not touch `src/clutch.js`."
Check: play with sound off and confirm no audio starts.

## Session 2 - accessibility for the button
Ask: "The hold button is drawn on a canvas. Add a visually hidden live region that announces
state changes (round start, hit, clutch, defused) so a screen reader user gets the same
beats. Do not change how it looks."
Check: `node tests/playtest.mjs` still passes.

## Session 3 - results screen honesty
Ask: "On the results screen show the average defuse time per round, computed from what the
engine already tracks. If a number is not already there, add it to `src/clutch.js` with a
check in `tests/sim.mjs`."
Check: `node tests/sim.mjs`, then a browser run.

## Session 4 - fix something Junie got wrong
Pick the weakest edit from the sessions above, ask Junie to fix the concrete problem, and
record the miss and the fix in `AI_SHOWCASE.md`. This is the section judges read.
