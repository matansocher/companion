import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, foreground, readColors, themeStyle } from '../src/theme.ts';

test('restores only valid color values before applying them to page highlights', () => {
  assert.deepEqual(readColors('#162434', 'red; color: blue'), { background: '#162434', accent: defaults.accent });
  assert.deepEqual(readColors(null, '#123'), defaults);
});

test('a light panel and dark accent get independently readable controls', () => {
  const colors = readColors('#fafaf0', '#521730');
  const style = themeStyle(colors);
  assert.equal(style['--ink'], '#000000');
  assert.equal(style['--on-accent'], '#ffffff');
  assert.equal(foreground(colors.accent), style['--on-accent']);
});
