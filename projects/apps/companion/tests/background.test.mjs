import assert from 'node:assert/strict';
import { after, test } from 'node:test';

function event() {
  return {
    addListener(listener) {
      this.emit = listener;
    },
  };
}

const runtime = { onInstalled: event(), onConnect: event(), onMessage: event() };
const tts = {};
globalThis.chrome = { runtime, tts, action: { onClicked: event() }, contextMenus: { onClicked: event() }, commands: { onCommand: event() } };
after(() => delete globalThis.chrome);
await import('../public/background.js');

const karen = { voiceName: 'Karen', remote: false, eventTypes: ['word', 'end'] };

test('reports the Chrome selection binding and opens only the extension shortcut manager', async (t) => {
  chrome.commands.getAll = async () => [
    { name: 'other', shortcut: 'Alt+Q' },
    { name: 'read-selection', shortcut: 'Alt+Shift+Y' },
  ];
  const create = t.mock.fn(async () => ({}));
  chrome.tabs = { create };
  t.after(() => {
    delete chrome.commands.getAll;
    delete chrome.tabs;
  });
  const request = (type) => new Promise((resolve) => runtime.onMessage.emit({ type }, { tab: {} }, resolve));
  assert.deepEqual(await request('selection-shortcut'), { shortcut: 'Alt+Shift+Y' });
  assert.deepEqual(await request('edit-selection-shortcut'), { opened: true });
  assert.deepEqual(create.mock.calls[0].arguments, [{ url: 'chrome://extensions/shortcuts' }]);
});

test('warmup leaves the AI owner connected and only that owner can update the live rate', async (t) => {
  const audio = [];
  function port(name) {
    return {
      name,
      sender: { tab: {} },
      onMessage: event(),
      onDisconnect: event(),
      messages: [],
      disconnect() {
        this.closed = true;
      },
      postMessage(message) {
        this.messages.push(message);
      },
    };
  }
  runtime.connect = ({ name }) => {
    const connection = port(name);
    audio.push(connection);
    return connection;
  };
  chrome.offscreen = { hasDocument: async () => true };
  t.after(() => {
    delete chrome.offscreen;
    delete runtime.connect;
  });
  const reader = port('companion-speech');
  runtime.onConnect.emit(reader);
  const request = { action: 'speak', voice: 'Heart', text: 'One', source: 'Start One', rate: 1, ahead: [], pauseMs: 250 };
  reader.onMessage.emit(request);
  const rate = { action: 'rate', rate: 2, ahead: ['Two', 'Three'] };
  reader.onMessage.emit(rate);
  await new Promise(setImmediate);
  assert.deepEqual(audio[0].messages, [{ ...request, rate: 2, ahead: rate.ahead }]);
  const warm = port('kokoro-warm');
  runtime.onConnect.emit(warm);
  const opening = { texts: ['One', 'Two'], voice: 'Heart' };
  warm.onMessage.emit({ opening });
  await new Promise(setImmediate);
  assert.deepEqual(audio[1].messages, [{ action: 'warm', opening }]);
  audio[1].onMessage.emit({ ready: true });
  assert.deepEqual(warm.messages, [{ ready: true }]);
  assert.ok(!reader.closed && !audio[0].closed);
  const other = port('companion-speech');
  runtime.onConnect.emit(other);
  other.onMessage.emit(rate);
  reader.onMessage.emit({ action: 'rate', rate: 1, ahead: [] });
  assert.deepEqual(audio[0].messages.slice(1), [{ action: 'rate', rate: 1, ahead: [] }]);
  audio[0].onMessage.emit({ type: 'end' });
  assert.deepEqual(reader.messages, [{ type: 'end' }]);
});

test('removing AI voices releases the offscreen model and deletes only the Kokoro cache', async (t) => {
  const deleted = [];
  let open = true;
  chrome.offscreen = {
    hasDocument: async () => open,
    closeDocument: async () => {
      open = false;
    },
  };
  globalThis.caches = { delete: async (key) => deleted.push(key) };
  t.after(() => {
    delete globalThis.caches;
    delete chrome.offscreen;
  });
  const remove = () => new Promise((resolve) => runtime.onMessage.emit({ type: 'kokoro-remove' }, { tab: {} }, resolve));
  assert.deepEqual(await remove(), { removed: true });
  assert.equal(open, false);
  assert.deepEqual(deleted, ['companion-kokoro-v1']);
  caches.delete = async () => {
    throw new Error('Storage unavailable');
  };
  assert.match((await remove()).error, /Storage unavailable/);
});

test('waits for macOS voices on cold start and excludes remote or untimed voices', async () => {
  let cold = true;
  tts.getVoices = async () => {
    if (cold) {
      cold = false;
      return [];
    }
    return [karen, { ...karen, voiceName: 'Daniel', remote: true }, { ...karen, voiceName: 'Daniel', eventTypes: ['end'] }];
  };
  const names = await new Promise((resolve) => runtime.onMessage.emit({ type: 'companion-voices' }, { tab: {} }, resolve));
  assert.deepEqual(names, ['Karen']);
});

test('closing an old bubble cannot stop the new tab or deliver stale word events', async () => {
  const events = [];
  const spoken = [];
  let stops = 0;
  tts.getVoices = async () => [karen];
  tts.speak = (text, options) => spoken.push(options);
  tts.stop = () => stops++;
  async function start() {
    const port = { name: 'companion-speech', sender: { tab: {} }, onMessage: event(), onDisconnect: event(), disconnect() {}, postMessage: (cue) => events.push(cue) };
    runtime.onConnect.emit(port);
    await port.onMessage.emit({ action: 'speak', text: 'Hello', voice: 'Karen', rate: 1 });
    return port;
  }
  const first = await start();
  const second = await start();
  first.onDisconnect.emit();
  spoken[0].onEvent({ type: 'word', charIndex: 3 });
  spoken[1].onEvent({ type: 'word', charIndex: 0 });
  assert.deepEqual(events, [{ type: 'handoff' }, { type: 'word', charIndex: 0 }]);
  assert.equal(stops, 1);
  second.onDisconnect.emit();
  assert.equal(stops, 2);
});
