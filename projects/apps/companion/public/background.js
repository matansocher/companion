chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'read-selection', contexts: ['selection'], title: 'Read with Companion' });
});

async function openReader(tab, selection) {
  if (!tab?.id) return;
  const tabId = tab.id;
  const send = () => chrome.tabs.sendMessage(tabId, { type: 'companion-open', selection }, { frameId: 0 });
  try {
    try {
      await send();
    } catch (error) {
      if (!error.message.includes('Receiving end does not exist')) throw error;
      await chrome.scripting.executeScript({ target: { tabId }, files: ['reader.js'] });
      await send();
    }
    await chrome.action.setBadgeText({ tabId, text: '' });
    await chrome.action.setTitle({ tabId, title: 'Open Companion' });
  } catch (error) {
    console.error('Could not open Companion:', error);
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: 'Cannot read this tab. Try a regular web page.' });
  }
}

chrome.action.onClicked.addListener((tab) => openReader(tab, false));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'read-selection') openReader(tab, true);
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'read-selection') openReader(tab, true);
});

async function voices() {
  // Chrome can return an empty list while macOS initializes the speech engine.
  let installed = await chrome.tts.getVoices();
  for (let attempt = 0; !installed.some((voice) => voice.remote === false) && attempt < 12; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    installed = await chrome.tts.getVoices();
  }
  return ['Karen', 'Daniel'].filter((name) => installed.some((v) => v.voiceName === name && !v.extensionId && v.remote === false && v.eventTypes?.includes('word') && v.eventTypes.includes('end')));
}

let creating;
let audioReady;
const modelCache = 'companion-kokoro-v1';
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.tab && message.type === 'selection-shortcut') {
    chrome.commands.getAll().then(
      (commands) => respond({ shortcut: commands.find(({ name }) => name === 'read-selection')?.shortcut ?? '' }),
      (error) => respond({ error: String(error) }),
    );
    return true;
  }
  if (sender.tab && message.type === 'edit-selection-shortcut') {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }).then(
      () => respond({ opened: true }),
      (error) => respond({ error: String(error) }),
    );
    return true;
  }
  if (message.type === 'kokoro-ready' && sender.url === chrome.runtime.getURL('offscreen.html')) {
    audioReady?.();
    respond(true);
    return;
  }
  if (message.type === 'kokoro-status' && sender.tab) {
    cachedFiles().then(respond, (error) => {
      console.error('Could not check Kokoro installation:', error);
      respond([]);
    });
    return true;
  }
  if (message.type === 'kokoro-remove' && sender.tab) {
    removeAI().then(
      () => respond({ removed: true }),
      (error) => respond({ error: String(error) }),
    );
    return true;
  }
  if (message.type !== 'companion-voices' || !sender.tab) return;
  voices().then(respond, (error) => {
    console.error('Cannot list voices:', error);
    respond([]);
  });
  return true;
});

async function cachedFiles() {
  if (!(await caches.has(modelCache))) return [];
  const cache = await caches.open(modelCache);
  return (await cache.keys()).map((request) => request.url);
}

async function ensureAudio() {
  if (creating) return creating;
  creating = (async () => {
    if (await chrome.offscreen.hasDocument()) return;
    const ready = new Promise((resolve) => {
      audioReady = resolve;
    });
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['AUDIO_PLAYBACK', 'WORKERS'],
      justification: 'Run Kokoro locally and play the requested text without opening a tab.',
    });
    await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(new Error('AI player did not start. Reload Companion.')), 5000))]);
  })();
  try {
    await creating;
  } finally {
    audioReady = undefined;
    creating = undefined;
  }
}

function connectAudio(port, request, complete) {
  let audio;
  let closed = false;
  let paused = false;
  function close() {
    closed = true;
    audio?.disconnect();
  }
  function finish(event) {
    if (closed) return;
    close();
    complete(event);
  }
  function fail(reason) {
    const error = String(reason);
    finish(request.action === 'speak' ? { type: 'error', errorMessage: error } : { error });
  }
  port.onDisconnect.addListener(close);
  ensureAudio()
    .then(() => {
      if (closed) return;
      audio = chrome.runtime.connect({ name: 'kokoro-audio' });
      audio.onDisconnect.addListener(() => fail(chrome.runtime.lastError?.message || 'AI audio disconnected.'));
      audio.onMessage.addListener((event) => {
        if (closed) return;
        if (event.ready || event.error || ['end', 'error', 'interrupted'].includes(event.type)) finish(event);
        else port.postMessage(event);
      });
      audio.postMessage(request);
      if (paused) audio.postMessage({ action: 'pause' });
    })
    .catch(fail);
  return {
    close,
    setRate(rate, ahead) {
      if (audio) audio.postMessage({ action: 'rate', rate, ahead });
      else Object.assign(request, { rate, ahead });
    },
    control(action) {
      paused = action === 'pause';
      audio?.postMessage({ action });
    },
  };
}

// Chrome has one speech queue across tabs. A stale player must not stop its replacement.
let owner;
let aiSession;
async function removeAI() {
  if (aiSession) {
    owner.disconnect();
    owner = undefined;
    stopOwner();
  }
  // Release the loaded model as well as the files in extension storage.
  await creating;
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
  await caches.delete(modelCache);
}

function stopOwner() {
  if (aiSession) aiSession.close();
  else chrome.tts.stop();
  aiSession = undefined;
}
chrome.runtime.onConnect.addListener((port) => {
  if ((port.name === 'kokoro-install' || port.name === 'kokoro-warm') && port.sender?.tab) {
    const action = port.name === 'kokoro-install' ? 'install' : 'warm';
    port.onMessage.addListener(({ opening }) => connectAudio(port, { action, opening }, (event) => port.postMessage(event)));
    return;
  }
  if (port.name !== 'companion-speech' || !port.sender.tab) return;
  port.onDisconnect.addListener(() => {
    if (owner !== port) return;
    owner = undefined;
    stopOwner();
  });
  port.onMessage.addListener(async ({ action, text, voice, rate, ahead, pauseMs, source }) => {
    if (action === 'speak') {
      const previous = owner;
      owner = port;
      if (previous) {
        previous.postMessage({ type: 'handoff' });
        stopOwner();
      }
      if (voice === 'Heart' || voice === 'Michael') {
        aiSession = connectAudio(port, { action, text, voice, rate, ahead, pauseMs, source }, (event) => {
          if (owner !== port) return;
          owner = undefined;
          aiSession = undefined;
          port.postMessage(event);
        });
        return;
      }
      try {
        const available = await voices();
        if (owner !== port) return;
        if (!available.includes(voice)) throw new Error('Install Karen or Daniel in macOS Accessibility settings.');
        await chrome.tts.speak(text, {
          voiceName: voice,
          rate,
          requiredEventTypes: ['word', 'end'],
          onEvent(event) {
            if (owner !== port) return;
            if (['end', 'error', 'cancelled', 'interrupted'].includes(event.type)) owner = undefined;
            port.postMessage(event);
          },
        });
      } catch (error) {
        if (owner !== port) return;
        owner = undefined;
        port.postMessage({ type: 'error', errorMessage: error.message });
      }
    } else if (owner === port && action === 'rate') {
      aiSession?.setRate(rate, ahead);
    } else if (owner === port && (action === 'pause' || action === 'resume')) {
      if (aiSession) return aiSession.control(action);
      if (action === 'pause') chrome.tts.pause();
      if (action === 'resume') chrome.tts.resume();
    }
  });
});
