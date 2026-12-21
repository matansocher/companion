module.exports = {
  branches: ['main'],
  plugins: [
    '@semantic-release/commit-analyzer',
    '@semantic-release/release-notes-generator',
    [
      '@semantic-release/exec',
      {
        prepareCmd: 'node scripts/set-version.mjs ${nextRelease.version} && npm run build:ui && npm run package:ext',
      },
    ],
    [
      '@semantic-release/git',
      {
        assets: ['package.json', 'projects/apps/companion/public/manifest.json'],
        message: 'chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}',
      },
    ],
    [
      '@semantic-release/github',
      {
        assets: [{ path: 'dist/companion-extension.zip', label: 'Companion extension (unpacked zip)' }],
      },
    ],
  ],
};
