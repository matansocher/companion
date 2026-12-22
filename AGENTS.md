# AGENTS.md

Single source of truth for AI agents (Claude Code, GitHub Copilot, Cursor, Codex, Gemini, etc.) working in this repo. `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` are symlinks to this file: edit here.

This file holds conventions and workflow. Setup and scripts for humans live in `README.md`.

---

## TL;DR for a fresh agent

- **What this is:** a Manifest V3 Chrome extension that reads selected text or page blocks aloud with local macOS or Kokoro voices and highlights the current word. The floating React player runs in a closed Shadow DOM on the active page (open for the preview).
- **Extension source:** `projects/apps/companion`. UI code in `src/`; `public/` holds `manifest.json`, the service worker `background.js` and icons, copied as-is into the build.
- **Build output:** `dist/apps/companion`. This is the folder Chrome loads with "Load unpacked".
- **API:** `projects/apps/companion-api` is an Express skeleton with only `GET /health`. The extension does not call it today.
- **Shared types:** `projects/libs/shared`, imported as `@companion/shared`.
- **Node 24** (`.nvmrc`). npm, not pnpm/yarn.

---

## Behavioral Guidelines

### 1. Think before coding

- State assumptions. If the request has more than one reasonable reading, ask.
- If a simpler approach exists, say so.

### 2. Simplicity first

- No features, abstractions or configurability beyond what was asked.
- If you write 200 lines and it could be 50, rewrite it.

### 3. Surgical changes

- Touch only what the task needs. Match the existing style.
- Remove imports, variables and files that your change made unused. Mention other dead code instead of deleting it.

### 4. Verify, then report

- After a code change run `npm run typecheck`, `npm run lint` and `npm test`, and fix what your change broke.
- After a change to the extension, run `npm run build:ui` so the user can reload it in Chrome.
- For reader changes, also run `node --test projects/apps/companion/tests/*.test.mjs`. This suite is separate from `npm test`.

### 5. Never commit unless asked

- Do not commit, push, tag, amend or rewrite history unless the user asks.
- Never commit to `main`. Use a branch per change.
- Commit messages and PR titles follow Conventional Commits: `type(scope): description` (commitlint enforces it).

### 6. Ask before adding dependencies

- Do not add npm packages without the user's approval.

---

## Repo layout

```
projects/
  apps/
    companion/          # the extension
      public/           # manifest.json, background.js (service worker), icons
      index.html        # development article and design gallery, not an extension page
      src/
        main.tsx        # create and remove the Shadow DOM host
        App.tsx         # player, settings and playback state
        ParagraphButtons.tsx # hover and keyboard controls for page blocks
        page.ts         # block discovery, selection, DOM ranges and highlights
        speech.ts       # text segmentation, voice discovery and speech transport
        history.ts      # local page metadata and resume positions
        audio.ts        # Kokoro playback, timing and lookahead
        pronunciation.ts # spoken forms with original UTF-16 ranges
        theme.ts        # preference validation and contrast
        preview.ts      # development gallery only
        *.test.tsx      # Vitest + Testing Library tests, next to the code
      tests/            # Node tests for speech, service worker and theme
    companion-api/      # Express skeleton (GET /health)
  libs/
    shared/             # @companion/shared types
scripts/                # package-extension.mjs, set-version.mjs
.agents/skills/         # agent skills (.claude/skills symlinks here)
```

Put new UI code under `src/components/` (components), `src/lib/` (helpers, chrome.\* wrappers, hooks) as it appears. Don't create folders before they have a file.

---

## Chrome extension rules

- **Inject on demand.** Toolbar clicks, the selection menu and the `read-selection` command reach `background.js`. It sends `companion-open` to the top frame, injecting `reader.js` only if no listener exists. Keep the Vite IIFE filename stable and reuse the existing player.
- **Minimal permissions.** `activeTab` and `scripting` enable user-initiated injection, `contextMenus` adds the selection action, `tts` provides Mac speech, `offscreen` hosts Kokoro and `storage` saves preferences and reading history. There are no persistent host permissions. Use `add-permission` before expanding access.
- **`background.js` is a service worker.** No DOM, no `window`, no `localStorage`. It is killed when idle, so never keep state in module variables you can't lose; persist to `chrome.storage`. Register listeners at the top level synchronously.
- **Speech ownership.** `companion-voices` is a one-shot runtime message. Playback uses a `companion-speech` port for commands and TTS events. Only the current owner may control Chrome's shared speech queue; ignore stale events and disconnects from other tabs.
- **Keep reading local.** Use Karen or Daniel with word and end events, or Kokoro in the local worker. Save preferences and limited resume metadata in `chrome.storage.local`, not article bodies, selections or generated audio. Exclude incognito and file pages from history. The development preview uses Web Speech, `localStorage` and IndexedDB.
- **Protect the host page.** Map UTF-16 speech offsets back to the original text nodes with ranges and CSS Custom Highlights. Don't wrap words or rewrite page markup. Clean up highlights, listeners and temporary tab stops on close.
- **CSP:** MV3 forbids remote code and `eval`. Bundle everything; don't load scripts from CDNs.

---

## Code style

- **TypeScript strict** everywhere. Never use `any` (ESLint errors on it); use `unknown` and narrow.
- **`type`, not `interface`**, for object shapes.
- **Named exports**, except where a tool requires a default (e.g. `App` for the entry, config files).
- **Type-only imports** use `import type` (ESLint enforces it; `verbatimModuleSyntax` is on).
- **No nested ternaries** (ESLint enforces it). Use early returns or a lookup.
- **async/await**, not `.then` chains. Handle errors explicitly; don't swallow them.
- **React:** function components and hooks. Follow the rules-of-hooks lint rules; don't call `setState` synchronously inside an effect.
- **Styling:** `src/index.css` is adopted inside the reader's shadow root. Keep sample-page styles in `preview.css` and gallery variants in `variations.css`; neither ships in the injected player.
- **Imports** are sorted by Prettier (third-party, then `@companion/*`, then relative). Don't hand-order them.
- Unused variables/params are errors; prefix with `_` if one must stay.

---

## Commands

| Command                           | Does                                                        |
| --------------------------------- | ----------------------------------------------------------- |
| `npm run build:ui`                | Build the extension into `dist/apps/companion`              |
| `npm run dev:ext`                 | Rebuild the extension on every change                       |
| `npm run dev:ui`                  | UI in a normal tab at http://localhost:4200 (no `chrome.*`) |
| `npm run dev:api`                 | API at http://localhost:3000                                |
| `npm run typecheck`               | `tsc --noEmit` for every project                            |
| `npm run lint` / `lint:fix`       | ESLint (type-aware) over the repo                           |
| `npm run format` / `format:check` | Prettier over the repo                                      |
| `npm test`                        | Vitest for every project with tests                         |
| `npm run package:ext`             | Zip the build into `dist/companion-extension.zip`           |

Single project: `npx nx <target> <project>`, e.g. `npx nx test companion`.

---

## Testing

- Vitest + Testing Library + jsdom, configured in `projects/apps/companion/vite.config.ts`. `src/test-setup.ts` loads the jest-dom matchers.
- Vitest tests sit next to the code as `*.test.ts(x)`. Import `describe`/`it`/`expect` from `vitest` (no globals). The standalone `tests/*.test.mjs` files use `node:test`.
- Query by role and accessible name (`getByRole('button', { name: 'Save' })`), not by class or test id.
- Mock `chrome.*` per test with `vi.stubGlobal('chrome', …)`; never rely on a real browser API.
- Verify injection, speech timing and highlights in the unpacked extension on a regular page. The preview cannot validate Chrome permissions, service-worker messaging or cross-tab playback.

---

## Tooling and CI

- **Hooks (husky):** pre-commit runs lint-staged (ESLint + Prettier on staged files) and checks the lockfile is in sync; commit-msg runs commitlint.
- **CI** (`.github/workflows/ci.yml`): typecheck, lint, format check, test, build, then uploads the packaged extension as an artifact.
- **Release:** on push to `main`, semantic-release bumps the version in `package.json` and `manifest.json`, commits it, tags, and attaches the extension zip to a GitHub release. `feat` → minor, `fix`/`perf` → patch, `!` → major.
- Don't edit `.github/`, `.husky/` or release config unless the task is about them.

---

## Project skills

Skills live in `.agents/skills/` (`.claude/skills` is a symlink to it):

| Skill               | Use for                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `planner`           | Plan a feature before writing code                                      |
| `scaffold-feature`  | Add a UI feature: component, test, and service-worker message if needed |
| `add-permission`    | Add a manifest permission or host permission, with justification        |
| `release-extension` | Build, package and check the extension locally before a release         |
| `update-docs`       | Sync `README.md` and `AGENTS.md` with the code                          |

---

## Documentation policy

Don't edit `README.md` or `AGENTS.md` as a side effect of feature work unless the user asks; use `update-docs` for that. Each fact has one home: conventions here, setup in the README, implementation details in the code.
