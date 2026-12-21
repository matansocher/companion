# Companion reader

A Manifest V3 Chrome extension that reads pages aloud with local Mac voices and highlights each spoken word. See [Setup](#setup) to install it.

## Using the reader

Click the Companion toolbar icon on a regular web page to open or close the floating player.
Drag its header to move it, minimize to keep listening, or close to stop and remove the controls.
Hover over a heading or paragraph and click its play button, or focus it with Tab and press Enter.
Reading continues in page order, including dynamically added text.
Scroll manually to suspend automatic following, then press **Follow** beside the speed
slider to return to the spoken word. Press it again to turn following off.

To hear only a passage, select it and choose **Read with Companion** from the context
menu or press **Option+Shift+R** on Mac. Change conflicting shortcuts at
`chrome://extensions/shortcuts`. Open **Settings** using the gear to choose a voice by
portrait, preview it while idle, or change the background and accent colors. The accent
also highlights the current word. **Reset colors** restores navy and yellow.
Drag the speed slider from 0.5× to 3× in 0.05× steps. Changing voice or speed restarts the sentence.
Only voice, speed and color preferences are saved locally.

The reader uses only Karen and Daniel. No API server or keys are
needed. Install either voice in macOS Accessibility settings. PDFs, editors,
embedded frames and Chrome internal pages aren't supported. For local HTML files, enable
**Allow access to file URLs** in Companion's extension details. Automatic reading includes
headings, paragraphs, quotes, list items, table rows, captions and plain text blocks.
Select other text manually.

## Repo layout

| Path                          | What it is                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `projects/apps/companion`     | The extension: floating reader (`src/`), manifest and service worker (`public/`) |
| `projects/apps/companion-api` | Express API skeleton (`/health` only)                                            |
| `projects/libs/shared`        | Types shared by the UI and the API (`@companion/shared`)                         |
| `scripts/`                    | Packaging and release helpers                                                    |
| `.agents/skills/`             | Skills for AI coding agents (`.claude/skills` points here)                       |

## Setup

Requires Node 24 (see `.nvmrc`).

```bash
npm install
npm run build:ui
```

Then load the extension in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `dist/apps/companion`.
3. Click the Companion icon on a regular web page to open the reader.

## Development

```bash
npm run dev:ext   # rebuild the extension into dist/apps/companion on every change
npm run dev:ui    # run the UI in a normal browser tab at http://localhost:4200 (no chrome.* APIs)
npm run dev:api   # run the API at http://localhost:3000
```

After a rebuild, reload the extension in `chrome://extensions`, refresh the page and reopen the reader.

`npm run dev:ui` opens a sample article using the browser's Web Speech API. Use **Compare all** to
preview the original and ten alternative players in dark or light mode. Choosing a design changes
the test page only. Use the unpacked extension to test Chrome TTS, toolbar injection and shortcuts.

## Scripts

| Script                                                 | Does                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `npm run build`                                        | Build every project                                                               |
| `npm run typecheck`                                    | Type-check every project                                                          |
| `npm run lint`                                         | ESLint (type-aware) over the repo                                                 |
| `npm run format`                                       | Prettier over the repo (`format:check` to only check)                             |
| `npm test`                                             | Vitest + Testing Library                                                          |
| `node --test projects/apps/companion/tests/*.test.mjs` | Separate Node tests for speech offsets, voice discovery, tab ownership and colors |
| `npm run package:ext`                                  | Zip the built extension into `dist/companion-extension.zip`                       |

## Conventions

- Commits and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/); commitlint enforces this on commit.
- A pre-commit hook runs ESLint and Prettier on staged files and checks that `package-lock.json` matches `package.json`.
- CI runs type-check, lint, format check, tests and build on every PR and uploads the packaged extension as an artifact.
- Merges to `main` are released by semantic-release: it bumps the version in `package.json` and `manifest.json`, tags, and attaches the extension zip to a GitHub release.

See [`AGENTS.md`](AGENTS.md) for code style and the rules AI agents follow in this repo.
