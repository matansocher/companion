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

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== 'companion-voices' || !sender.tab) return;
  voices().then(respond, (error) => {
    console.error('Cannot list voices:', error);
    respond([]);
  });
  return true;
});

// Chrome has one speech queue across tabs. A stale player must not stop its replacement.
let owner;
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'companion-speech' || !port.sender.tab) return;
  port.onDisconnect.addListener(() => {
    if (owner !== port) return;
    owner = undefined;
    chrome.tts.stop();
  });
  port.onMessage.addListener(async ({ action, text, voice, rate }) => {
    if (action === 'speak') {
      const previous = owner;
      owner = port;
      if (previous) {
        previous.disconnect();
        chrome.tts.stop();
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
    } else if (owner === port) {
      if (action === 'pause') chrome.tts.pause();
      if (action === 'resume') chrome.tts.resume();
    }
  });
});
