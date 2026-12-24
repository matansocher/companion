# Companion reader

A Manifest V3 Chrome extension that reads pages aloud with on-device voices and highlights each spoken word. See [Setup](#setup) to install it.

## Using the reader

Click the Companion toolbar icon on a regular web page to open or close the floating player.
Drag its header to move it. Release near an edge to snap into place. Companion remembers your relative position across pages and temporarily moves aside if it covers a spoken word. Minimize to keep listening, or close to stop and remove the controls.
Hover over a heading or paragraph to tint its text. A hand cursor and your selected playback highlight show the exact word where a click will start reading. To read from the beginning, click the paragraph’s play button or focus it with Tab and press Enter.
Continuous reading prefers a single article or main region and skips common ads, bylines and recommendation blocks. Unusual page layouts can still include unrelated text.
Automatic reading also skips numeric citations, marked footnotes, preformatted code blocks, emoji and long web addresses. Explicit selections bypass those filters.
Scroll manually to suspend automatic following, then press the **Follow** crosshair beside the speed
slider to return to the spoken word. Press it again to turn following off.

To hear only a passage, select it and choose **Read with Companion** from the context
menu or press **Option+Shift+R** on Mac. Change conflicting shortcuts at
`chrome://extensions/shortcuts`. The gear opens **Settings** next to the player, where you can choose a voice by
portrait, hover over a portrait to preview it while idle, or change the background and accent colors. The accent
also highlights the current word. **Reset colors** restores navy and yellow.
Drag the speed slider from 0.5× to 3× in 0.05× steps. Kokoro changes speed live; Mac voices restart at the current word. Changing voices restarts the sentence.

In **Settings**, choose Background, Underline, Bold or Glow for the current word. **Karaoke** offers Glide (default), Firefly, Sound wave, Spotlight and Bouncing ball. Choose Off for static word highlighting. Your choice is saved locally and respects reduced motion. **Focus mode** dims the page around the current paragraph. **Auto-minimize** collapses the player after a few seconds of listening away from the controls. Hover over it to expand. Click outside Settings to dismiss it.

**Sleep timer** stops reading 15, 30 or 60 minutes after you set it, including time paused. Choose **End of article** to stop at the current article boundary even if the page appends more content. Choose **Off** to cancel. Timers apply only to the open player.

Kokoro supports play/pause through Chrome's Media Session API. Mac media keys, headset buttons and Control Center depend on which session Chrome and macOS select. Companion supplies only “Companion” as media metadata, not the page title or text.

While the reader is open, hold **Option+Shift** (Alt+Shift) and press **P** to play or pause, **←** to rewind about five seconds, or **↑ / ↓** to change speed. Shortcuts leave text fields and editors alone.

Kokoro keeps up to five previous sentences plus the current one in memory for replay, capped at 16 MiB. Rewinding to a cached word reuses the audio at your current speed. The cache clears after a minute of inactivity or when the audio engine unloads. No replay audio is saved to disk.

### Reading history

Press Play when returning to an unfinished page to resume at the saved word. **Settings → Reading history** shows recent pages and approximate progress by block. Select the current entry to resume, or open another page and click the Companion toolbar icon there. Use **Clear history** to remove saved entries.

History stays local and records the page title, origin and path, position, progress and timestamp, not the article body or selected text. Pages differing only by query or fragment share an entry. Selections, local files and incognito extension sessions are excluded. The preview uses separate browser storage.

### Choosing a voice

- **Kokoro AI:** Open **Settings → Download voices** while online. The first download (~94 MB) includes the [timestamped Kokoro model](https://huggingface.co/shawnahmed/Kokoro-82M-v1.0-ONNX-timestamped), tokenizer and two English voices. Choose the left portrait for Heart or the right for Michael. Companion starts loading the selected AI model when the player opens. The first words can still take a few seconds. Kokoro prepares up to four sentences ahead at faster speeds, varies pauses at sentence, paragraph and heading boundaries, and expands common English acronyms, numbers, currencies, ISO and US dates, and web addresses.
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
preview the original and ten alternative players in dark or light mode. Use **Karaoke** to compare the five styles during playback or run **Silent preview** without a voice. Choosing a design changes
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
