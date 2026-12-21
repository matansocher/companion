# AGENTS.md

Single source of truth for AI agents (Claude Code, GitHub Copilot, Cursor, Codex, Gemini, etc.) working in this repo. `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` are symlinks to this file: edit here.

This file holds conventions and workflow. Setup and scripts for humans live in `README.md`.

---

## TL;DR for a fresh agent

- **What this is:** a Chrome extension (Manifest V3) that opens as a **side panel**. React 19 + Vite + Tailwind 4, in an Nx monorepo.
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
      src/              # side panel UI (React)
        main.tsx        # entry
        App.tsx         # root component
        *.test.tsx      # Vitest + Testing Library tests, next to the code
    companion-api/      # Express skeleton (GET /health)
  libs/
    shared/             # @companion/shared types
scripts/                # package-extension.mjs, set-version.mjs
.agents/skills/         # agent skills (.claude/skills symlinks here)
```

Put new UI code under `src/components/` (components), `src/lib/` (helpers, chrome.\* wrappers, hooks) as it appears. Don't create folders before they have a file.

---

## Chrome extension rules

- **Manifest V3, side panel only.** The panel page is `index.html` (from `projects/apps/companion/index.html`). Changes to `public/manifest.json` need a rebuild and a reload in `chrome://extensions`.
- **Minimal permissions.** The manifest currently asks only for `sidePanel`. Every new permission or `host_permissions` entry must be justified by a feature; use the `add-permission` skill.
- **`background.js` is a service worker.** No DOM, no `window`, no `localStorage`. It is killed when idle, so never keep state in module variables you can't lose; persist to `chrome.storage`. Register listeners at the top level synchronously.
- **Side panel ↔ service worker** talk with `chrome.runtime.sendMessage` / `chrome.runtime.onMessage`. Give every message a string `type`, define request/response types in TypeScript on the UI side, and return `true` from the listener when you respond asynchronously.
- **`chrome.*` isn't available in `npm run dev:ui`** (a normal browser tab). Wrap chrome calls so the UI degrades instead of crashing there.
- **Deterministic file names.** `vite.config.ts` emits `assets/[name].js`; keep it that way, since the manifest and HTML reference fixed paths.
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
- **Styling:** Tailwind utility classes. Global CSS only in `src/index.css`.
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
- Tests sit next to the code as `*.test.ts(x)`. Import `describe`/`it`/`expect` from `vitest` (no globals).
- Query by role and accessible name (`getByRole('button', { name: 'Save' })`), not by class or test id.
- Mock `chrome.*` per test with `vi.stubGlobal('chrome', …)`; never rely on a real browser API.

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
