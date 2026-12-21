// Sets the version in package.json and the extension manifest. Used by semantic-release.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error(`Expected a version like 1.2.3, got: ${version}`);
  process.exit(1);
}

const root = resolve(import.meta.dirname, '..');
for (const file of ['package.json', 'projects/apps/companion/public/manifest.json']) {
  const path = resolve(root, file);
  const json = JSON.parse(readFileSync(path, 'utf8'));
  json.version = version;
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
  console.log(`Set ${file} version to ${version}`);
}
