---
name: planner
description: Plan a new Companion feature by exploring the codebase and producing a structured implementation plan that follows AGENTS.md conventions. Use before writing code for any non-trivial feature.
---

# /planner

Produce an implementation plan for a feature. Do not write implementation code.

## Phase 1 — Understand the request

1. Restate what the user wants in one or two sentences.
2. Classify the work (one or more):
   - **Side panel UI**: components, views, state in `projects/apps/companion/src/`
   - **Service worker**: background behavior in `projects/apps/companion/public/background.js`
   - **Manifest**: permissions, host permissions, commands, new extension pages in `projects/apps/companion/public/manifest.json`
   - **API**: routes in `projects/apps/companion-api/src/`
   - **Shared types**: `projects/libs/shared/src/lib/types.ts` (only for types used by both UI and API)

## Phase 2 — Explore the code

Read the real files; don't guess. Always read:

- `AGENTS.md` (conventions, extension rules)
- `projects/apps/companion/src/App.tsx` and `src/main.tsx` (how the UI is wired)
- `projects/apps/companion/public/manifest.json` (current permissions)
- `projects/apps/companion/public/background.js` (current service worker)

Then read the code closest to what's being added (similar components under `src/components/`, helpers under `src/lib/`). If there's nothing similar yet, say so; the plan then sets the pattern.

## Phase 3 — List the pieces

| Piece                          | new / modify | Path                                                     |
| ------------------------------ | ------------ | -------------------------------------------------------- |
| Component                      |              | `projects/apps/companion/src/components/{Name}.tsx`      |
| Component test                 |              | `projects/apps/companion/src/components/{Name}.test.tsx` |
| Helper / hook / chrome wrapper |              | `projects/apps/companion/src/lib/{name}.ts`              |
| Root wiring                    |              | `projects/apps/companion/src/App.tsx`                    |
| Service-worker handler         |              | `projects/apps/companion/public/background.js`           |
| Manifest                       |              | `projects/apps/companion/public/manifest.json`           |
| Shared type                    |              | `projects/libs/shared/src/lib/types.ts`                  |
| API route                      |              | `projects/apps/companion-api/src/...`                    |

Drop rows that don't apply.

## Phase 4 — Ask one round of questions

Numbered, short. Cover only what changes the plan:

- Scope (UI only, or service worker / API too?)
- Where data lives (component state, `chrome.storage.local`, `chrome.storage.sync`, API)
- New permissions the feature needs, and whether the user accepts the install warning they cause
- New npm packages (need approval per AGENTS.md)

Wait for answers.

## Phase 5 — The plan

1. **Overview**: one paragraph.
2. **Files to create**: path, purpose, main exports.
3. **Files to modify**: path, the specific change.
4. **Types**: the actual type definitions, including message request/response types.
5. **Data flow**: numbered steps from user action to UI update (panel → `chrome.runtime.sendMessage` → service worker → `chrome.*` API → response → state).
6. **Permissions & dependencies**: manifest changes and why; packages.
7. **Order**: types → service worker → helpers → components → wiring → tests.
8. **Tests**: what each test file covers and which `chrome.*` calls it stubs.
9. **Verification**: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build:ui`, then what to click in the side panel after reloading.

## Rules

- Follow AGENTS.md: `type` not `interface`, named exports, no `any`, no nested ternaries, `import type`.
- Keep permissions minimal; prefer `activeTab` over `host_permissions` when it is enough.
- Remember the service worker loses in-memory state when idle.
