# AI workflow story: CLUTCH

This is the case study for the "Best AI-Powered Workflow Story" bonus prize.
It has to describe what actually happened, so it is written as sessions happen.

## Tool

AI Coding Agent Junie (JetBrains), CLI. Status: no Junie sessions have been run yet; this file stays a template until they are. Nothing below describes a session that did not happen.

## The build in one paragraph

CLUTCH is a one-thumb last-round game for a booth: hold to defuse a ticking
beacon, tap the sides to clear rivals, some of them fakes, for three rounds. All
art is drawn in code, all sound is synthesised, no third-party assets.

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
`src/clutch.js` as pure logic, and `tests/sim.mjs` plays full runs with bot
players (idle, panic, casual, patient, greedy) to check the score
spread holds. See METHODOLOGY.md.
