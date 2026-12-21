import { createRoot, type Root } from 'react-dom/client';
import App from './App';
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
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
    document.documentElement.append(host);
    root = createRoot(shadow);
    window.addEventListener('pagehide', close);
  }
  root?.render(<App close={close} request={selection ? ++request : 0} range={selectionRange()} />);
}

if (extension) {
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id === chrome.runtime.id && message.type === 'companion-open') {
      open(message.selection);
      reply(true);
    }
  });
} else if (import.meta.env.DEV) {
  const toggle = document.querySelector('#toggle');
  const onClick = () => open();
  toggle?.addEventListener('click', onClick);
  open();
  import.meta.hot?.dispose(() => {
    toggle?.removeEventListener('click', onClick);
    close();
  });
}
