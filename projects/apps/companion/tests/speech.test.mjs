import assert from 'node:assert/strict';
import test from 'node:test';
import { listenForAudio, playAI, unloadAI } from '../src/audio.ts';
import { assets, base, completeInstall, trimPadding, wordTimes } from '../src/kokoro.ts';
import { control, setAIRate, speak, splitText, warmAI, wordAt } from '../src/speech.ts';

test('removes padding at a forced word split while keeping the spoken samples and cue offsets aligned', () => {
  const samples = new Float32Array(24000);
  samples.fill(0.25, 7200, 14400);
  const cues = [
    { time: 0.3, charIndex: 12, length: 5 },
    { time: 0.5, charIndex: 18, length: 3 },
  ];
  const first = trimPadding({ samples, cues }, false, 'word');
  const next = trimPadding({ samples, cues }, true, 'end');
  const gap = first.samples.length - 14400 + next.samples.indexOf(0.25);
  assert.ok(gap >= 0 && gap < 0.05 * 24000);
  assert.deepEqual(first.samples.slice(0, 14400), samples.slice(0, 14400));
  assert.deepEqual(next.samples.slice(480), samples.slice(7200));
  assert.deepEqual(
    next.cues.map(({ time, charIndex }) => [Math.round(time * 24000), charIndex]),
    [
      [480, 12],
      [5280, 18],
    ],
  );
  const clause = trimPadding({ samples, cues }, false, 'clause');
  assert.ok(clause.samples.length > first.samples.length + 2000);
});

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
    async play() {
      this.paused = false;
    }
    pause() {
      this.paused = true;
    }
  };
  t.after(() => {
    unloadAI();
    delete globalThis.Audio;
    delete globalThis.Worker;
    delete globalThis.window;
  });
  return { requests, players, reply: (data) => worker.onmessage({ data }) };
}

function mockMedia(t) {
  const handlers = {};
  const media = {
    setActionHandler(action, handler) {
      handlers[action] = handler;
    },
  };
  navigator.mediaSession = media;
  globalThis.MediaMetadata = class {
    constructor(data) {
      this.data = data;
    }
  };
  t.after(() => {
    delete navigator.mediaSession;
    delete globalThis.MediaMetadata;
  });
  return { media, handlers };
}

test('preview media keys control Kokoro without echoing reader controls or exposing text', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const { media, handlers } = mockMedia(t);
  const warm = warmAI();
  reply({ id: requests[0].id, ready: true });
  await warm;
  assert.deepEqual(handlers, {});
  const events = [];
  const stop = speak('Private passage', 'Heart', 1, (event) => events.push(event));
  t.mock.timers.tick(150);
  reply({ id: requests[1].id, samples: Float32Array.of(0), cues: [] });
  assert.deepEqual(media.metadata.data, { title: 'Companion' });
  assert.equal(media.playbackState, 'playing');
  handlers.pause();
  handlers.pause();
  assert.equal(players[0].paused, true);
  assert.equal(media.playbackState, 'paused');
  handlers.play();
  assert.equal(players[0].paused, false);
  assert.equal(media.playbackState, 'playing');
  control('pause');
  assert.equal(media.playbackState, 'paused');
  control('resume');
  assert.equal(media.playbackState, 'playing');
  assert.deepEqual(events, [{ type: 'pause' }, { type: 'resume' }]);
  stop();
  assert.equal(media.playbackState, 'none');
  assert.equal(media.metadata, null);
  assert.deepEqual(handlers, { play: null, pause: null });
});

test('offscreen media controls follow buffered sentences and release on owner disconnect', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const { media, handlers } = mockMedia(t);
  let connect;
  globalThis.chrome = { runtime: { onConnect: { addListener: (fn) => (connect = fn) } } };
  t.after(() => delete globalThis.chrome);
  listenForAudio();
  function read(text, ahead) {
    const events = [];
    const port = {
      name: 'kokoro-audio',
      onMessage: { addListener: (fn) => (port.receive = fn) },
      onDisconnect: { addListener: (fn) => (port.disconnect = fn) },
      postMessage: (event) => events.push(event),
    };
    connect(port);
    port.receive({ action: 'speak', text, voice: 'Heart', rate: 1, ahead });
    return { events, disconnect: port.disconnect };
  }
  const first = read('One', ['Two']);
  t.mock.timers.tick(150);
  for (const { id } of requests) {
    reply({ id, samples: Float32Array.of(0), cues: [] });
    reply({ id, end: true });
  }
  const stalePause = handlers.pause;
  players[0].onended();
  assert.equal(media.playbackState, 'playing');
  handlers.pause();
  assert.equal(media.playbackState, 'paused');
  const second = read('Two', []);
  await Promise.resolve();
  assert.equal(players.length, 1);
  handlers.play();
  first.disconnect();
  stalePause();
  assert.equal(players[1].paused, false);
  assert.deepEqual(first.events, [{ type: 'end' }]);
  handlers.pause();
  handlers.play();
  assert.deepEqual(second.events, [{ type: 'pause' }, { type: 'resume' }, { type: 'pause' }, { type: 'resume' }]);
  second.disconnect();
  assert.equal(players[1].paused, true);
  assert.equal(media.playbackState, 'none');
  assert.deepEqual(handlers, { play: null, pause: null });
});

test('an aborted play attempt cannot end playback after a quick media pause and resume', async (t) => {
  const { requests, reply } = mockAudio(t);
  const { media, handlers } = mockMedia(t);
  const pending = Promise.withResolvers();
  t.mock.method(Audio.prototype, 'play', () => pending.promise, { times: 1 });
  const events = [];
  playAI('One', 'Heart', 1, (event) => events.push(event.type));
  t.mock.timers.tick(150);
  reply({ id: requests[0].id, samples: Float32Array.of(0), cues: [] });
  handlers.pause();
  pending.reject(new DOMException('Playback paused', 'AbortError'));
  handlers.play();
  await Promise.resolve();
  assert.deepEqual(events, ['pause', 'resume']);
  assert.equal(media.playbackState, 'playing');
});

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
  assert.equal(players.length, 3);
  assert.equal(requests.filter((r) => r.text === 'Three').length, 1);
});

// Closing the engine rejects a warmup that never finished loading.
const preload = (opening) => void warmAI(opening).catch(() => {});

test('a preloaded opening stays silent, then plays at once and keeps extending', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const spoken = () => requests.filter((r) => r.action === 'speak').map((r) => r.text);
  const opening = { texts: ['One', 'Two'], voice: 'Heart' };
  preload(opening);
  preload(opening);
  assert.deepEqual(spoken(), ['One', 'Two']);
  const { id } = requests.find((r) => r.action === 'speak');
  reply({ id, samples: Float32Array.of(0), cues: [] });
  reply({ id, end: true });
  assert.equal(players.length, 0);
  playAI('One', 'Heart', 2, () => {}, ['Two', 'Three']);
  await Promise.resolve();
  assert.equal(players.length, 1);
  assert.equal(players[0].playbackRate, 2);
  assert.deepEqual(spoken(), ['One', 'Two', 'Three']);
  // Another reader opening must not take the buffer from live playback.
  preload({ texts: ['Other'], voice: 'Heart' });
  assert.deepEqual(spoken(), ['One', 'Two', 'Three']);
});

test('a failed, expired or different opening never leaks into playback', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const events = [];
  const speaks = () => requests.filter((r) => r.action === 'speak');
  function read(text) {
    playAI(text, 'Heart', 1, (event) => events.push(event));
    t.mock.timers.tick(150);
    const { id } = speaks().at(-1);
    reply({ id, samples: Float32Array.of(0), cues: [] });
    reply({ id, end: true });
    players.at(-1).onended();
  }
  preload({ texts: ['One'], voice: 'Heart' });
  reply({ id: speaks()[0].id, error: 'Model unavailable' });
  read('One');
  assert.deepEqual(events, [{ type: 'end' }]);
  preload({ texts: ['Two'], voice: 'Heart' });
  const stale = speaks().at(-1).id;
  read('Three');
  reply({ id: stale, samples: Float32Array.of(0), cues: [] });
  assert.equal(players.length, 2);
  preload({ texts: ['Four'], voice: 'Heart' });
  t.mock.timers.tick(5 * 60000);
  assert.equal(requests.at(-1).action, 'stop');
  read('Four');
  assert.equal(speaks().filter((r) => r.text === 'Four').length, 2);
});

test('rewinding to a word reuses earlier audio and realigns cues across chunks and the next sentence', async (t) => {
  const { requests, players, reply } = mockAudio(t);
  const source = 'First word here';
  playAI(source, 'Heart', 1, () => {}, ['Next']);
  t.mock.timers.tick(150);
  const { id } = requests[0];
  reply({
    id,
    samples: new Float32Array(24000),
    cues: [
      { time: 0, charIndex: 0, length: 5 },
      { time: 0.5, charIndex: 6, length: 4 },
    ],
  });
  reply({ id, samples: new Float32Array(24000), cues: [{ time: 0.1, charIndex: 11, length: 4 }] });
  reply({ id, end: true });
  reply({ id, samples: new Float32Array(24000), cues: [] });
  reply({ id, end: true });
  players[0].onended();
  players[1].onended();
  playAI('Next', 'Heart', 1, () => {});
  await Promise.resolve();
  t.mock.timers.tick(8000);
  const events = [];
  playAI('word here', 'Heart', 1.5, (event) => events.push(event), ['Next'], 0, source);
  await Promise.resolve();
  assert.equal(players[3].playbackRate, 1.5);
  const wav = await (await fetch(players[3].src)).arrayBuffer();
  assert.equal(wav.byteLength, 44 + 12000 * 2);
  players[3].currentTime = 0;
  players[3].onended();
  players[4].currentTime = 0.2;
  players[4].onended();
  assert.deepEqual(events, [{ type: 'word', charIndex: 0, length: 4 }, { type: 'word', charIndex: 5, length: 4 }, { type: 'end' }]);
  playAI('Next', 'Heart', 1, () => {});
  await Promise.resolve();
  assert.equal(players.length, 6);
  assert.equal(requests.filter((r) => r.action === 'speak').length, 2);
});

function replayReader(t) {
  const audio = mockAudio(t);
  const { requests, players, reply } = audio;
  const spoken = () => requests.filter((r) => r.action === 'speak').map((r) => r.text);
  // Read one sentence to its end, generating audio only if the player asks for it.
  async function read(text, { voice = 'Heart', samples = Float32Array.of(0) } = {}) {
    const before = spoken().length;
    playAI(text, voice, 1, () => {});
    await Promise.resolve();
    t.mock.timers.tick(150);
    const generated = spoken().length > before;
    if (generated) {
      const { id } = requests.at(-1);
      reply({ id, samples, cues: [] });
      reply({ id, end: true });
    }
    players.at(-1).onended();
    return generated;
  }
  return { ...audio, spoken, read };
}

test('replay keeps a whole article per voice until ten minutes without playback', async (t) => {
  const { read } = replayReader(t);
  for (let i = 0; i < 50; i++) assert.equal(await read(String(i)), true);
  assert.equal(await read('0'), false);
  assert.equal(await read('0', { voice: 'Michael' }), true);
  t.mock.timers.tick(9 * 60000);
  assert.equal(await read('1'), false);
  t.mock.timers.tick(9 * 60000);
  assert.equal(await read('2'), false);
  t.mock.timers.tick(10 * 60000);
  assert.equal(await read('2'), true);
});

test('replay drops the least recently used audio past 100 MB', async (t) => {
  const { read } = replayReader(t);
  // Each sentence takes 7.5 MB as 16-bit audio, so 13 fit.
  const samples = new Float32Array((7.5 * 1024 * 1024) / 2);
  for (let i = 0; i < 13; i++) await read(String(i), { samples });
  assert.equal(await read('0'), false);
  await read('13', { samples });
  assert.equal(await read('0'), false);
  assert.equal(await read('2'), false);
  assert.equal(await read('1', { samples }), true);
});

test('a long pause frees replay audio but keeps the current sentence', async (t) => {
  const { players, reply, requests, read } = replayReader(t);
  await read('One');
  playAI('Two', 'Heart', 1, () => {});
  t.mock.timers.tick(150);
  const { id } = requests.at(-1);
  reply({ id, samples: Float32Array.of(0), cues: [] });
  reply({ id, end: true });
  control('pause');
  t.mock.timers.tick(10 * 60000);
  control('resume');
  assert.equal(players.at(-1).paused, false);
  players.at(-1).onended();
  assert.equal(await read('Two'), false);
  assert.equal(await read('One'), true);
});

test('jumping back keeps sentences that were generated ahead but not played', async (t) => {
  const { requests, reply, spoken } = replayReader(t);
  playAI('Two', 'Heart', 1, () => {}, ['Three', 'Four']);
  t.mock.timers.tick(150);
  const { id } = requests[0];
  for (let i = 0; i < 2; i++) {
    reply({ id, samples: Float32Array.of(0), cues: [] });
    reply({ id, end: true });
  }
  playAI('One', 'Heart', 1, () => {}, ['Two', 'Three', 'Four']);
  t.mock.timers.tick(150);
  // Only the new sentence and the one that never finished are generated.
  assert.deepEqual(spoken(), ['Two', 'Three', 'Four', 'One', 'Four']);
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
