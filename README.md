# Companion

A Chrome extension (Manifest V3) that opens as a side panel. The UI is React + Vite + Tailwind, organized as an Nx monorepo with a small Express API alongside it.

## Repo layout

| Path                          | What it is                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `projects/apps/companion`     | The extension: side panel UI (`src/`), manifest and service worker (`public/`) |
| `projects/apps/companion-api` | Express API skeleton (`/health` only)                                          |
| `projects/libs/shared`        | Types shared by the UI and the API (`@companion/shared`)                       |
| `scripts/`                    | Packaging and release helpers                                                  |
| `.agents/skills/`             | Skills for AI coding agents (`.claude/skills` points here)                     |

## Setup

Requires Node 24 (see `.nvmrc`).

```bash
npm install
npm run build:ui
```

Then load the extension in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `dist/apps/companion`.
3. Click the Companion icon in the toolbar to open the side panel.

## Development

```bash
npm run dev:ext   # rebuild the extension into dist/apps/companion on every change
npm run dev:ui    # run the UI in a normal browser tab at http://localhost:4200 (no chrome.* APIs)
npm run dev:api   # run the API at http://localhost:3000
```

After a rebuild, click the reload icon on the extension's card in `chrome://extensions` and reopen the side panel.

## Scripts

| Script                | Does                                                        |
| --------------------- | ----------------------------------------------------------- |
| `npm run build`       | Build every project                                         |
| `npm run typecheck`   | Type-check every project                                    |
| `npm run lint`        | ESLint (type-aware) over the repo                           |
| `npm run format`      | Prettier over the repo (`format:check` to only check)       |
| `npm test`            | Vitest + Testing Library                                    |
| `npm run package:ext` | Zip the built extension into `dist/companion-extension.zip` |

## Conventions

- Commits and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/); commitlint enforces this on commit.
- A pre-commit hook runs ESLint and Prettier on staged files and checks that `package-lock.json` matches `package.json`.
- CI runs type-check, lint, format check, tests and build on every PR and uploads the packaged extension as an artifact.
- Merges to `main` are released by semantic-release: it bumps the version in `package.json` and `manifest.json`, tags, and attaches the extension zip to a GitHub release.

See [`AGENTS.md`](AGENTS.md) for code style and the rules AI agents follow in this repo.
