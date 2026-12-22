import assert from 'node:assert/strict';
import test from 'node:test';
import { playAI, unloadAI } from '../src/audio.ts';
import { assets, base, completeInstall, wordTimes } from '../src/kokoro.ts';
import { control, setAIRate, speak, splitText, warmAI, wordAt } from '../src/speech.ts';

function mockAudio(t) {
  const requests = [];
  const players = [];
  let worker;
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(performance, 'now', () => Date.now());
  globalThis.window = globalThis;
  globalThis.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage(message) {
      requests.push(message);
    }
    terminate() {}
  };
  globalThis.Audio = class {
    constructor(src) {
      this.src = src;
      players.push(this);
    }
    async play() {}
    pause() {}
  };
  t.after(() => {
    unloadAI();
    delete globalThis.Audio;
    delete globalThis.Worker;
    delete globalThis.window;
  });
  return { requests, players, reply: (data) => worker.onmessage({ data }) };
}

test('Kokoro buffers two sentences without playing early or regenerating them on advance', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const events = [];
  const read = (text, ahead) => playAI(text, 'Heart', 1, (event) => events.push(event.type), ahead);
  read('One', ['Two', 'Three']);
  t.mock.timers.tick(160);
  assert.deepEqual(
    requests.map((r) => r.text),
    ['One', 'Two', 'Three'],
  );
  for (const { id } of requests) {
    reply({ id, samples: Float32Array.of(0), cues: [] });
    reply({ id, end: true });
  }
  assert.equal(players.length, 1);
  assert.deepEqual(events, []);
  players[0].onended();
  assert.deepEqual(events, ['end']);
  const second = read('Two', ['Three', 'Four']);
  await Promise.resolve();
  assert.equal(players.length, 2);
  assert.deepEqual(
    requests.map((r) => r.text),
    ['One', 'Two', 'Three', 'Four'],
  );
  second.stop();
  read('Three', []);
  await Promise.resolve();
  assert.equal(players.length, 2);
});

test('warmup replies never interrupt live rate changes or replace the queued revision', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const events = [];
  const warm = warmAI();
  assert.equal(requests[0].action, 'warm');
  speak('One', 'Heart', 1, (event) => events.push(event.type), ['Two']);
  setAIRate(1.5, ['Two', 'Three']);
  t.mock.timers.tick(150);
  const { id } = requests[1];
  reply({ id, samples: Float32Array.of(0), cues: [] });
  assert.equal(players[0].playbackRate, 1.5);
  reply({ id: requests[0].id, ready: true });
  await warm;
  const retry = warmAI();
  reply({ id: requests.at(-1).id, error: 'Model unavailable' });
  await assert.rejects(retry, /Model unavailable/);
  setAIRate(2, ['Two', 'Three', 'Four', 'Five']);
  assert.equal(players[0].playbackRate, 2);
  assert.equal(players.length, 1);
  assert.deepEqual(
    requests.filter((r) => r.id === id).map((r) => r.text),
    ['One', 'Two', 'Three', 'Four', 'Five'],
  );
  reply({ id, samples: Float32Array.of(0), cues: [] });
  reply({ id, end: true });
  players[0].onended();
  assert.equal(players[1].playbackRate, 2);
  setAIRate(1, ['Two', 'Three']);
  players[1].onended();
  assert.deepEqual(events, ['end']);
  speak('Two', 'Heart', 1, () => {}, ['Three', 'Four']);
  await Promise.resolve();
  assert.equal(requests.length, 7);
});

test('sentence pauses retain only the unelapsed delay on resume and cancel on stop', (t) => {
  const { requests, players, reply } = mockAudio(t);
  const events = [];
  function finishAudio() {
    const stop = speak('Hi', 'Heart', 1, (event) => events.push(event.type), [], 300);
    t.mock.timers.tick(150);
    const { id } = requests.at(-1);
    reply({ id, samples: Float32Array.of(0), cues: [] });
    reply({ id, end: true });
    players.at(-1).onended();
    return stop;
  }
  finishAudio();
  t.mock.timers.tick(100);
  control('pause');
  t.mock.timers.tick(500);
  control('resume');
  t.mock.timers.tick(199);
  assert.deepEqual(events, []);
  t.mock.timers.tick(1);
  assert.deepEqual(events, ['end']);
  const stop = finishAudio();
  stop();
  t.mock.timers.tick(500);
  assert.deepEqual(events, ['end']);
});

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
