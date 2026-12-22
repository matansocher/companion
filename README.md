# Companion reader

A Manifest V3 Chrome extension that reads pages aloud with on-device voices and highlights each spoken word. See [Setup](#setup) to install it.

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
Voice, speed and color preferences are saved locally.

### Choosing a voice

- **Kokoro AI:** Open **Settings → Download voices** while online. The first download (~94 MB) includes the [timestamped Kokoro model](https://huggingface.co/shawnahmed/Kokoro-82M-v1.0-ONNX-timestamped), tokenizer and two English voices. Choose the left portrait for Heart or the right for Michael. The first words can take a few seconds to prepare. While reading, Kokoro prepares up to two sentences ahead in memory to reduce pauses, including between paragraphs.
- **Mac voices:** Install Karen or Daniel in macOS Accessibility settings. No Kokoro download is needed.

Choose **Settings → Remove AI voices** to delete the downloaded files and free about 94 MB. This stops Kokoro playback and switches to an available Mac voice if needed. You can download the voices again from Settings.

Kokoro runs in Chrome using bundled WebAssembly. The download fetches model data from Hugging Face, not executable code. Reading text stays on the device. No helper app, account, API key or server is required. The preview and extension have separate caches; clearing their storage requires a new download.

### Supported pages

PDFs, editors,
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

`npm run dev:ui` opens a sample article using Kokoro or the browser's Web Speech API. Use **Compare all** to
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
