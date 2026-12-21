// Zips the built extension (dist/apps/companion) into dist/companion-extension.zip
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const extensionDir = resolve(root, 'dist/apps/companion');
const zipPath = resolve(root, 'dist/companion-extension.zip');

if (!existsSync(resolve(extensionDir, 'manifest.json'))) {
  console.error('No built extension found. Run `npm run build:ui` first.');
  process.exit(1);
}

rmSync(zipPath, { force: true });
execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: extensionDir, stdio: 'inherit' });
console.log(`Packaged extension: ${zipPath}`);
