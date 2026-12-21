---
name: scaffold-feature
description: Scaffold a side panel feature in the Companion extension (component, test, optional chrome.* helper and service-worker message handler) following AGENTS.md. Use when adding a new UI piece or a panel-to-background interaction.
---

# /scaffold-feature

Create the files for one feature, wired up and tested. Ask for the feature name and what it shows/does if the user didn't say.

## Steps

1. **Read first:** `AGENTS.md`, `projects/apps/companion/src/App.tsx`, `public/background.js`, `public/manifest.json`, and any existing component under `src/components/` to match its style.

2. **Component**: `projects/apps/companion/src/components/{Name}.tsx`
   - Named export: `export function {Name}(props: {Name}Props)`.
   - Props as a `type`. Tailwind classes for styling.

3. **Test**: `projects/apps/companion/src/components/{Name}.test.tsx`
   - `import { describe, expect, it, vi } from 'vitest'` and `render`/`screen` from `@testing-library/react`.
   - Query by role and name. Stub `chrome` with `vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn() } })` when the component talks to the service worker; `vi.unstubAllGlobals()` in `afterEach`.

4. **If it needs the service worker or a `chrome.*` API**:
   - Helper in `projects/apps/companion/src/lib/{name}.ts` that sends one message type and returns a typed promise:

     ```ts
     export type GetThingResponse = { things: Thing[] };

     export async function getThing(): Promise<GetThingResponse> {
       if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
         return { things: [] }; // dev:ui runs outside the extension
       }
       return chrome.runtime.sendMessage({ type: 'GET_THING' });
     }
     ```

   - Handler in `public/background.js` inside a single top-level `chrome.runtime.onMessage` listener (create it if missing). Return `true` when responding asynchronously. Persist state in `chrome.storage`, never in module variables.
   - If a new permission is needed, stop and use the `add-permission` skill.

5. **Wire it** into `App.tsx` (or the parent the user names).

6. **Verify**: `npm run typecheck && npm run lint && npm test`, then `npm run build:ui` and tell the user to reload the extension.

## Don't

- Don't add npm packages without asking.
- Don't create empty folders, barrel files, or abstractions for a single use.
