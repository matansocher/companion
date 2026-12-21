---
name: add-permission
description: Add a Chrome extension permission, optional permission or host permission to the Companion manifest, with a justification and the least-privileged choice. Use whenever a feature needs a chrome.* API that isn't permitted yet.
---

# /add-permission

## Steps

1. **Read** `projects/apps/companion/public/manifest.json` and the code that needs the API.

2. **Name the exact API** the feature calls (e.g. `chrome.storage.local.get`, `chrome.tabs.query`, `chrome.scripting.executeScript`) and look up which permission it requires in the Chrome extensions API reference.

3. **Pick the least privilege that works**:
   - `activeTab` (granted on user gesture, no install warning) before `tabs` or `host_permissions`.
   - Specific host patterns (`https://example.com/*`) before `<all_urls>`.
   - `optional_permissions` / `optional_host_permissions` requested at runtime with `chrome.permissions.request` for features the user turns on, instead of install-time permissions.
   - `storage` has no warning; `tabs`, `history`, `<all_urls>` and similar show install warnings and can disable the extension on update until the user accepts.

4. **Tell the user before editing**: the permission, the API that needs it, the install warning it adds (if any), and the alternative you rejected. Wait for a yes.

5. **Edit the manifest**: keep the arrays sorted and add nothing else.

6. **Add the matching types/usage** if needed (`@types/chrome` is installed; the UI tsconfig already includes `chrome` types).

7. **Verify**: `npm run build:ui`, then tell the user to reload the extension in `chrome://extensions` and to check the card for errors.

## Removing permissions

When a feature is removed, search for every `chrome.<api>` use; if none remain, remove the permission in the same change.
