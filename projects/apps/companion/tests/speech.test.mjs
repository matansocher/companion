import assert from 'node:assert/strict';
import test from 'node:test';
import { assets, base, completeInstall, wordTimes } from '../src/kokoro.ts';
import { splitText, wordAt } from '../src/speech.ts';

test('an old ready marker cannot hide a missing model, voice or tokenizer', () => {
  const files = Object.keys(assets).map((path) => base + path);
  assert.equal(completeInstall(files), true);
  for (const missing of files) {
    assert.equal(completeInstall(['https://companion.invalid/kokoro-ready', ...files.filter((file) => file !== missing)]), false);
  }
});

test('Kokoro word cues account for padding and punctuation without shifting UTF-16 offsets', () => {
  const text = '🌊 sea, sea';
  const cues = wordTimes(
    [
      { token: 1, charIndex: text.indexOf('sea'), length: 3 },
      { token: 5, charIndex: text.lastIndexOf('sea'), length: 3 },
    ],
    Float32Array.of(2, 3, 3, 1, 1, 8, 2),
    24000,
  );
  assert.deepEqual(cues, [
    { time: 0.1, charIndex: 3, length: 3 },
    { time: 0.5, charIndex: 8, length: 3 },
  ]);
});

test('rejects missing token durations instead of guessing a highlight position', () => {
  assert.throws(() => wordTimes([{ token: 2, charIndex: 0, length: 1 }], Float32Array.of(1, 2), 1200), /timing/);
});

test('maps repeated words back to the selection after emoji and whitespace', () => {
  const selection = '  First sentence.\n  🌊 coast, coast.  ';
  const [, line] = splitText(selection);
  const word = wordAt(line.text, line.text.lastIndexOf('coast'), 6);
  assert.equal(line.offset + word.start, selection.lastIndexOf('coast'));
  assert.equal(selection.slice(line.offset + word.start, line.offset + word.end), 'coast');
});

test('recovers a whole word when a voice omits the length', () => {
  assert.deepEqual(wordAt("Don't stop.", 0, -1), { start: 0, end: 5 });
  assert.equal(wordAt('End', 3), undefined);
});

test('splits oversized utterances without breaking a surrogate pair or losing offsets', () => {
  const selection = 'a'.repeat(31999) + '🌊' + 'b'.repeat(1000);
  const lines = splitText(selection);
  assert.equal(lines[1].offset, 31999);
  assert.ok(lines[1].text.startsWith('🌊'));
  assert.equal(lines.map((line) => line.text).join(''), selection);
});
