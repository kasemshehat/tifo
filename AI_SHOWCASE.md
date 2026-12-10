# AI workflow story: Hype Meter

This is the case study for the "Best AI-Powered Workflow Story" bonus prize.
It has to describe what actually happened, so it is written as sessions happen.

## Tool

AI Coding Agent Junie (JetBrains), CLI, run on the phone in Termux.

## The build in one paragraph

TIFO is a one-thumb crowd game for a booth: you do not play the
competitor, you play the crowd. Ninety seconds, tap to chant, hold and release
to roar, keep the arena's energy inside a moving gold zone while the match
swings under you. All art is drawn in code, all sound is synthesised, no
third-party assets.

## Sessions

> Fill this table as sessions happen. One row per session, same day. Do not
> backfill it from memory at the end.

| date | what was asked | what Junie produced | kept / changed / rejected |
| --- | --- | --- | --- |
| 2026-12-__ | | | |

## What the AI was good at

> Write this from the sessions above once there are a few.

## What the AI got wrong, and how it was caught

> The honest section, and the one judges actually read. Keep concrete examples
> with the commit or file that shows the fix.

## Where the design decisions came from

The game's balance was tuned by measurement, not by taste: the rules live in
`src/engine.js` as pure logic, and `tests/sim.mjs` plays full rounds with bot
players (idle, masher, steady tapper, competent, skilled) to check the score
spread holds. See METHODOLOGY.md.
