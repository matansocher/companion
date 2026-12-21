import { close, open } from './main';
import styles from './variations.css?inline';

const designs = ['Original', 'Ribbon', 'Vinyl', 'Keypad', 'Bookmark', 'Duet', 'Console', 'Pocket', 'Orbit', 'Folio', 'Pop'];
const selector = document.querySelector<HTMLSelectElement>('#design')!;
const dialog = document.querySelector('dialog')!;
const gallery = document.querySelector<HTMLElement>('#gallery')!;
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);
const events = new AbortController();
const { signal } = events;
const themeButtons = document.querySelectorAll<HTMLButtonElement>('.theme');
const label = (index: number) => `${String(index).padStart(2, '0')} · ${designs[index]}`;
selector.replaceChildren(...designs.map((_, index) => new Option(label(index), String(index))));
const saved = designs.indexOf(localStorage.getItem('previewDesign') ?? '');
selector.selectedIndex = Math.max(saved, 0);

function showPlayer() {
  const host = document.querySelector<HTMLElement>('companion-reader') ?? open();
  if (!host?.shadowRoot) return;
  const shadow = host.shadowRoot;
  if (!shadow.adoptedStyleSheets.includes(sheet)) shadow.adoptedStyleSheets.push(sheet);
  host.dataset.design = selector.value;
  return shadow;
}

function choose(index: number) {
  selector.selectedIndex = (index + designs.length) % designs.length;
  localStorage.setItem('previewDesign', designs[selector.selectedIndex]);
  dialog.close();
  showPlayer()?.querySelector('.player')?.removeAttribute('style');
}

function toggleTheme() {
  const light = document.documentElement.classList.toggle('light');
  for (const button of themeButtons) button.textContent = light ? 'Dark mode' : 'Light mode';
}

// Inert copies share the real controls and styles without mounting eleven speech sessions.
function compare() {
  const shadow = showPlayer();
  requestAnimationFrame(() => {
    const player = shadow?.querySelector<HTMLElement>('.player');
    if (!shadow || !player) return;
    gallery.replaceChildren();
    designs.forEach((_, index) => {
      const button = document.createElement('button');
      button.setAttribute('aria-pressed', String(index === selector.selectedIndex));
      button.addEventListener('click', () => choose(index));
      const preview = document.createElement('span');
      preview.dataset.design = String(index);
      preview.setAttribute('aria-hidden', 'true');
      const thumbnail = preview.attachShadow({ mode: 'open' });
      thumbnail.adoptedStyleSheets = [...shadow.adoptedStyleSheets];
      const copy = player.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.removeAttribute('style');
      copy.querySelector('div[hidden]')?.removeAttribute('hidden');
      copy.querySelector('header .primary')?.remove();
      copy.querySelector('.follow')?.remove();
      thumbnail.append(copy);
      button.append(preview, label(index));
      gallery.append(button);
    });
    dialog.showModal();
    gallery.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
  });
}

for (const button of themeButtons) button.addEventListener('click', toggleTheme, { signal });
selector.addEventListener('change', () => choose(selector.selectedIndex), { signal });
document.querySelector('#prev')?.addEventListener('click', () => choose(selector.selectedIndex - 1), { signal });
document.querySelector('#next')?.addEventListener('click', () => choose(selector.selectedIndex + 1), { signal });
document.querySelector('#compare')?.addEventListener('click', compare, { signal });
document.querySelector('#back')?.addEventListener('click', () => dialog.close(), { signal });
document.querySelector('#toggle')?.addEventListener('click', () => (document.querySelector('companion-reader') ? close() : showPlayer()), { signal });
showPlayer();
import.meta.hot?.dispose(() => {
  events.abort();
  close();
});
