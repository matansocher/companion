---
name: release-extension
description: Check that the Companion extension is ready to release and package it locally (typecheck, lint, test, build, manifest sanity, zip). Use before merging a release-worthy change or when the user wants a zip to install or share.
disable-model-invocation: true
---

# /release-extension

Releases are automatic: on push to `main`, semantic-release (`release.config.cjs`) picks the version from Conventional Commits, writes it to `package.json` and `manifest.json` via `scripts/set-version.mjs`, builds, zips and publishes a GitHub release. This skill is the local pre-flight check and manual packaging.

## Steps

1. **Clean tree**: `git status` must be clean, or tell the user what is uncommitted.

2. **Checks**, stop on the first failure and report it:

   ```bash
   npm run typecheck
   npm run lint
   npm run format:check
   npm test
   node --test projects/apps/companion/tests/*.test.mjs
   npm run build:ui
   ```

3. **Manifest sanity** on `dist/apps/companion/manifest.json`:
   - `manifest_version` is 3; `version` matches `package.json`.
   - Check the icons and service worker referenced by the manifest. Also verify `dist/apps/companion/reader.js` exists: `background.js` injects it by filename, so checking manifest paths alone misses it.
   - List the permissions and host permissions so the user sees what installs will ask for.

4. **Package**: `npm run package:ext` → `dist/companion-extension.zip`.

5. **Report**: the version, the permission list, the zip path and size, and what the next release will be given the commits since the last tag (`git log $(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)..HEAD --oneline`).

Never bump versions by hand, tag, or push. semantic-release does that on `main`.
