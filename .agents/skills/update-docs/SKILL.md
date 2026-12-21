---
name: update-docs
description: Drift sweep that syncs README.md and AGENTS.md with the current code (layout, scripts, permissions, tooling). Run on demand, not as part of feature work.
disable-model-invocation: true
---

# /update-docs

## One-source rule

- Conventions and agent workflow → `AGENTS.md` (`CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md` are symlinks; edit `AGENTS.md` only).
- Setup, scripts and the human dev loop → `README.md`.
- Implementation details stay in code.

## Steps

1. **Range**: changes since the docs were last touched:
   `git diff --name-only $(git log -1 --format=%H -- README.md AGENTS.md)..HEAD`
   Use the user's range if given.

2. **Check these facts against the code**, not memory:
   - Scripts: `package.json` `scripts` vs the tables in both files.
   - Repo layout: `ls projects/apps projects/libs scripts .agents/skills` vs the layout sections.
   - Permissions: `projects/apps/companion/public/manifest.json` vs "Chrome extension rules".
   - Reader entry points: compare `public/background.js`, `vite.config.ts` and `src/main.tsx` under `projects/apps/companion/` with the documented injection and packaging steps.
   - Preview vs extension: check `src/preview.ts`, `src/speech.ts` and the standalone `tests/*.test.mjs` suite before describing development and verification.
   - API routes: `projects/apps/companion-api/src/main.ts` vs the TL;DR.
   - Tooling: `.husky/`, `.github/workflows/`, `release.config.cjs` vs "Tooling and CI".
   - Skills: `.agents/skills/*/SKILL.md` names vs the skills table. Check their examples and release checks for stale entry points or test commands.

3. **Edit only what drifted.** Keep each file's structure and tone. Don't add speculative docs for features that don't exist yet.

4. **Format**: `npx prettier --write README.md AGENTS.md`.

5. **Report** what changed and why, in a short list.
