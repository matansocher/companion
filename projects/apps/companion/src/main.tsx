import { createRoot, type Root } from 'react-dom/client';
import App from './App';
import { listenForAudio } from './audio';
import css from './index.css?inline';
import { selectionRange } from './page';
import { extension } from './speech';

let host: HTMLElement | undefined;
let root: Root | undefined;
let request = 0;

function close() {
  root?.unmount();
  host?.remove();
  root = undefined;
  host = undefined;
  window.removeEventListener('pagehide', close);
}

function open(selection = false) {
  if (root && host?.isConnected && !selection) {
    close();
    return;
  }
  if (!host?.isConnected) {
    close();
    host = document.createElement('companion-reader');
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important';
    // Keep cross-site reading history out of the host page's DOM.
    const shadow = host.attachShadow({ mode: extension ? 'closed' : 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
    document.documentElement.append(host);
    root = createRoot(shadow);
    window.addEventListener('pagehide', close);
  }
  root?.render(<App close={close} request={selection ? ++request : 0} range={selectionRange()} />);
  return host;
}

if (extension && location.protocol === 'chrome-extension:') {
  listenForAudio();
  void chrome.runtime.sendMessage({ type: 'kokoro-ready' });
} else if (extension) {
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (sender.id === chrome.runtime.id && message && typeof message === 'object' && 'type' in message && message.type === 'companion-open') {
      open('selection' in message && message.selection === true);
      reply(true);
    }
  });
}

export { open, close };
