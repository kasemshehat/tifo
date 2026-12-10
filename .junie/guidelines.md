# Project guidelines for Junie

TIFO is a static, dependency-free browser game: `index.html`, `src/*.js`, `src/style.css`.
No build step, no frameworks, no third-party assets, no network calls at runtime.

## Rules of the codebase

- `src/engine.js` holds all game rules as pure logic and must stay importable from Node
  (no DOM, no `window`, no `performance`, no timers). Anything that touches the screen,
  input or audio belongs in `src/main.js`.
- Balance changes go in `src/engine.js` only, and must be checked with `node tests/sim.mjs`.
  The five bot players (idle, masher, steady, competent, skilled) must stay clearly separated:
  a masher must not beat a competent player, and an idle run must stay near zero.
- Keep the game playable one-handed on a portrait phone at 360x640 and up.
- All art is drawn in code and all sound is synthesised with Web Audio. Do not add image,
  font or audio files, and do not add npm dependencies.
- Never add analytics, trackers, cookies or remote requests.
- Comments explain why, not what. Keep the existing plain-English voice.

## Checks before saying a change is done

```bash
node tests/sim.mjs                 # balance spread, no DOM needed
node tests/playtest.mjs            # real browser round + screenshots (needs Chrome)
```

If a change touches input or rendering, run the browser test and look at the screenshots
in `/downloads/shots` before reporting the change as finished.

## Style

- ES modules, two-space indent, single quotes, semicolons.
- Small pure helpers over long functions; no classes unless state demands it.
- User-visible copy: short sentences, no exclamation marks, no marketing language.
