# Companion reader

Run `npm ci` and `npm run build:ui`. In `chrome://extensions`, enable Developer mode,
choose **Load unpacked**, and select `dist/apps/companion`. After rebuilding, reload the extension.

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
Select other text manually. `npm run dev:ui`
opens a sample article using the browser's local speech API. Use **Compare all** to
preview the original and ten alternative players in dark or light mode. Choosing a
design changes the test page only. The built extension uses
Chrome's TTS API instead. Run `node --test projects/apps/companion/tests/*.test.mjs`
with Node 24 to check text offsets, voice discovery and playback across tabs.

## React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
