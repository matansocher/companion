---
name: scaffold-feature
description: Scaffold a floating reader feature in Companion following AGENTS.md. Use for a new player control, page interaction or service-worker integration.
---

# /scaffold-feature

Create the files for one feature, wired up and tested. Ask for the feature name and what it shows/does if the user didn't say.

## Steps

1. **Read first:** `AGENTS.md`, then `src/main.tsx`, `src/App.tsx`, `src/ParagraphButtons.tsx`, `public/background.js` and `public/manifest.json` under `projects/apps/companion/`.

2. **Component**: `projects/apps/companion/src/components/{Name}.tsx`
   - Named export: `export function {Name}(props: {Name}Props)`.
   - Props as a `type`. Use `src/index.css` and the existing theme variables inside the shadow root. Keep gallery-only styles out of the production player.

3. **Test**: `projects/apps/companion/src/components/{Name}.test.tsx`
   - `import { describe, expect, it, vi } from 'vitest'` and `render`/`screen` from `@testing-library/react`.
   - Query by role and name. Stub `chrome` with `vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn() } })` when the component talks to the service worker; `vi.unstubAllGlobals()` in `afterEach`.

4. **If it needs the service worker or a `chrome.*` API**:
   - Check `src/speech.ts` before adding a helper. Keep the browser preview functional without extension APIs.
   - For one-shot requests, type the request and response and register the handler in `public/background.js`. Return `true` for asynchronous `sendResponse` calls.
   - For playback, use the existing `companion-speech` port. Preserve owner checks and disconnect cleanup. Keep text and live playback state out of storage.
   - If a new permission is needed, stop and use the `add-permission` skill.

5. **Wire it** into `App.tsx` (or the parent the user names).

6. **Verify**: run the checks in `AGENTS.md`, including the standalone reader tests. Reload the unpacked extension, refresh the target page and exercise the new control.

## Don't

- Don't add npm packages without asking.
- Don't create empty folders, barrel files, or abstractions for a single use.
