import assert from 'node:assert/strict';
import test from 'node:test';
import { InferenceSession } from 'onnxruntime-web/wasm';
import { pronunciation } from '../src/pronunciation.ts';

function words(text) {
  return pronunciation(text)
    .filter((part) => part.isWord)
    .map((part) => part.spoken);
}

test('English initialisms, amounts and precise decimals retain natural spoken forms', () => {
  assert.deepEqual(words('NASA API CPU AI HTTP'), ['NASA', 'A.P.I', 'C.P.U', 'A.I', 'H.T.T.P']);
  assert.deepEqual(words('$1,234.56 £1.01 €0.50 $3.00'), ['1234 dollars and 56 cents', '1 pound and 1 penny', '50 cents', '3 dollars']);
  assert.deepEqual(words('-12.50% 1,234 007 12th'), ['minus 12 point 5 0 percent', '1234', '0 0 7', '12th']);
});

test('ISO and US dates use ordinals without rolling impossible dates forward', () => {
  assert.deepEqual(words('2024-02-29 3/1/2025 12/22/2026'), ['February 29th 20 24', 'March 1st 20 25', 'December 22nd 20 26']);
  assert.deepEqual(words('2025-02-29'), ['2025', '02', '29']);
});

test('URL expansion excludes surrounding punctuation and keeps phrase breaks outside the cue', () => {
  const text = 'Try (https://example.org/a-b?q=2), then — example.com!';
  const parts = pronunciation(text);
  assert.deepEqual(words(text), ['Try', 'example dot org slash a dash b question mark q equals 2', 'then', 'example dot com']);
  assert.deepEqual(
    parts.filter((part) => part.isWord).map(({ charIndex, length }) => text.slice(charIndex, charIndex + length)),
    ['Try', 'https://example.org/a-b?q=2', 'then', 'example.com'],
  );
  assert.equal(parts.filter((part) => part.spoken === ',').length, 2);
});

test('warm requests serialize with speech without replacing its original UTF-16 cues', async (t) => {
  const messages = [];
  const done = Promise.withResolvers();
  const spoken = Promise.withResolvers();
  globalThis.self = {
    location: new URL('chrome-extension://test/worker.js'),
    postMessage(message) {
      messages.push(message);
      if (message.id === 3) done.resolve();
      if (message.id === 4 && (message.end || message.error)) spoken.resolve();
    },
  };
  globalThis.location = self.location;
  let missing = true;
  const vocab = new Proxy({}, { get: (_, key) => key.codePointAt(0) });
  globalThis.caches = {
    async match() {
      if (missing) {
        missing = false;
        return;
      }
      return { json: () => ({ model: { vocab } }), arrayBuffer: () => new ArrayBuffer(512 * 256 * 4) };
    },
  };
  t.after(() => {
    delete globalThis.self;
    delete globalThis.location;
    delete globalThis.caches;
  });
  const create = t.mock.method(InferenceSession, 'create', async () => ({
    run: ({ input_ids }) => {
      assert.ok(input_ids.size <= 512);
      return { waveform: { data: new Float32Array(24000) }, pred_dur: { data: new Float32Array(input_ids.size).fill(1) } };
    },
  }));
  await import('../src/kokoro.worker.ts');
  const longURL = `https://example.org/${'docs/'.repeat(70)}`;
  const text = `🎧 AI, $1.25 — 2026-05-01 and ${longURL}.`;
  self.onmessage({ data: { id: 1, action: 'warm' } });
  self.onmessage({ data: { id: 2, action: 'speak', text, voice: 'Heart' } });
  self.onmessage({ data: { id: 3, action: 'warm' } });
  await done.promise;
  assert.match(messages[0].error, /Voice data missing/);
  assert.deepEqual(messages.slice(-2), [
    { id: 2, end: true },
    { id: 3, ready: true },
  ]);
  assert.equal(create.mock.callCount(), 1);
  const cues = messages.flatMap((message) => message.cues ?? []);
  const ranges = cues.map(({ charIndex, length }) => text.slice(charIndex, charIndex + length));
  assert.deepEqual(ranges.slice(0, 4), ['AI', '$1.25', '2026-05-01', 'and']);
  assert.ok(ranges.length > 5 && ranges.slice(4).every((range) => range === longURL));
  const sentence = "Explain what goes into the context window and what you'd leave out, how you'd get a response your application can check, and where the request spends time and money";
  self.onmessage({ data: { id: 4, action: 'speak', text: sentence, voice: 'Heart' } });
  await spoken.promise;
  const chunks = messages.filter((message) => message.id === 4 && message.cues);
  assert.ok(
    chunks.some(({ cues }) =>
      cues
        .map(({ charIndex, length }) => sentence.slice(charIndex, charIndex + length))
        .join(' ')
        .includes('leave out'),
    ),
  );
});
