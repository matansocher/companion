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
  assert.deepEqual(events, [{ type: 'word', charIndex: 0 }]);
  assert.equal(stops, 1);
  second.onDisconnect.emit();
  assert.equal(stops, 2);
});
