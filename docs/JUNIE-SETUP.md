# Getting Junie into the build (Termux, Android)

The rules require at least one JetBrains tool to have been used, and the entry
is stronger if the evidence is real and inspectable: a `.junie` folder in the
repo and an `AI_SHOWCASE.md` that describes actual sessions.

Facts below are from the Junie CLI docs (junie.jetbrains.com/docs/junie-cli.html),
checked 10 Dec 2026. Anything marked UNVERIFIED has not been tried on this phone
yet.

## 1. Install

```bash
pkg update && pkg install -y curl git nodejs
curl -fsSL https://junie.jetbrains.com/install.sh | bash
junie --version
```

UNVERIFIED: whether the installer ships an Android/Termux (aarch64) build. Run
`junie --version` straight after; if the launcher refuses to start, stop there
and tell me rather than working around it, because the workaround changes what
tool is doing the work.

## 2. Authenticate

`junie` opens a welcome screen with these options:

- **Continue with JetBrains account** - this is the one the hackathon licence
  is for (All Products Pack + AI Ultimate codes arrive by email after
  registering, up to 5 working days).
- **Junie API key** - usage-based billing, not needed.
- **Your own API key** (OpenAI, Anthropic, Google, ...) - works but means the
  JetBrains tool is only the wrapper, which weakens the story.

## 3. Run it on the real repo, not a toy

```bash
git clone https://github.com/<his-account>/tifo.git
cd hype-meter
junie
```

Then give it work that leaves a trace in the code:

- `@src/engine.js explain the scoring loop and find any state that can go
  inconsistent between update() and release()`
- `@src/main.js the tap ripple grows past the button on small screens - fix it
  and keep the code style`
- `add a mute toggle that persists in localStorage and does not touch the game
  engine`
- `--review` on a commit: `junie --review` (headless review of the latest commit)

Keep the session transcripts and the `.junie` folder, commit them, and write the
session rows in AI_SHOWCASE.md while it is fresh.

## 4. What "done" looks like

- `.junie/` in the repo root, committed.
- `AI_SHOWCASE.md` with dated sessions: what was asked, what Junie produced,
  what was kept, changed or rejected.
- At least one commit whose diff a reader can match to a session in that file.

## Honest note

If Junie turns out not to run on the phone, the entry needs a different
JetBrains tool or a different machine. What it must not do is ship a `.junie`
folder or a write-up describing sessions that did not happen: the gate is
"reasonably applies the required JetBrains tools", and a fake trail is the one
thing that turns a good entry into a disqualification.
