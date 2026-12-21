// Open the side panel when the extension icon is clicked
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'read-selection',
    contexts: ['selection'],
    title: 'Read with Companion',
  });
});

const requests = new Map();

async function readSelection(tab) {
  if (!tab?.id) return;
  const { windowId, id: tabId } = tab;
  const request = crypto.randomUUID();
  requests.set(windowId, request);
  const capture = chrome.scripting
    .executeScript({ target: { tabId }, files: ['reader.js'] })
    .then(([frame]) => {
      if (!frame?.result) return { error: 'Could not capture text. Select a passage and try again.' };
      return { documentId: frame.documentId, ...frame.result };
    })
    .catch(() => ({ error: 'Cannot read this page. Select text on a regular web page.' }));
  try {
    // Opening must happen in the user gesture, before awaiting capture.
    await chrome.sidePanel.open({ windowId });
    const message = { type: 'read-selection', windowId, tabId, ...(await capture) };
    // The panel may still be mounting on first use.
    for (let attempt = 0; attempt < 40; attempt++) {
      if (requests.get(windowId) !== request) return;
      try {
        if (await chrome.runtime.sendMessage(message)) return;
      } catch (error) {
        if (!error.message.includes('Receiving end does not exist')) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
    throw new Error('Companion reader did not open.');
  } finally {
    if (requests.get(windowId) === request) requests.delete(windowId);
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'read-selection') readSelection(tab);
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'read-selection') readSelection(tab);
});
