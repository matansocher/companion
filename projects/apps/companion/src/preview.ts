import { close, open } from './main';
import { karaokeStyles, readKaraoke, restartAccent } from './page';
import styles from './variations.css?inline';

const designs = ['Original', 'Ribbon', 'Vinyl', 'Keypad', 'Bookmark', 'Duet', 'Console', 'Pocket', 'Orbit', 'Folio', 'Pop'];
const selector = document.querySelector<HTMLSelectElement>('#design')!;
const placement = document.querySelector<HTMLSelectElement>('#placement')!;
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
  if (!shadow.adoptedStyleSheets.includes(sheet)) {
    shadow.adoptedStyleSheets.push(sheet);
    shadow.addEventListener(
      'click',
      (event) => {
        if (event.target instanceof Element && event.target.closest('[aria-label="Settings"]')) {
          shadow.querySelector<HTMLDialogElement>('dialog.settings')!.dataset.placement = placement.value;
        }
      },
      { capture: true },
    );
    shadow.addEventListener('change', (event) => {
      if (event.target instanceof HTMLSelectElement && event.target.name === 'karaoke') {
        motion.value = event.target.value;
        const marker = shadow.querySelector<HTMLElement>('.sample');
        if (marker) marker.dataset.motion = motion.value;
      }
    });
  }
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
      thumbnail.append(copy);
      button.append(preview, label(index));
      gallery.append(button);
    });
    dialog.showModal();
    gallery.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
  });
}

const motion = document.querySelector<HTMLSelectElement>('#motion')!;
const sample = document.querySelector<HTMLButtonElement>('#sample')!;
motion.replaceChildren(...karaokeStyles.map((name) => new Option(name, name)));
motion.value = readKaraoke(localStorage.getItem('karaoke'));

function changeMotion(index: number) {
  motion.selectedIndex = (index + karaokeStyles.length) % karaokeStyles.length;
  const shadow = showPlayer();
  requestAnimationFrame(() => {
    const setting = shadow?.querySelector<HTMLSelectElement>('select[name="karaoke"]');
    if (!setting) return;
    setting.value = motion.value;
    setting.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

let stopSample: (() => void) | undefined;
function previewMotion() {
  if (stopSample) return stopSample();
  const shadow = showPlayer();
  if (!shadow) return;
  shadow.querySelector<HTMLButtonElement>('.transport [aria-label="Pause"]')?.click();
  const paragraph = document.querySelector('article p')!;
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const words: Range[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const match of (node.textContent ?? '').matchAll(/\p{L}+/gu)) {
      const range = new Range();
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      words.push(range);
    }
  }
  const marker = document.createElement('div');
  marker.className = 'karaoke sample';
  marker.dataset.motion = motion.value;
  marker.setAttribute('data-fill', '');
  marker.setAttribute('aria-hidden', 'true');
  const span = marker.appendChild(document.createElement('span'));
  shadow.prepend(marker);
  let timer: number;
  let index = 0;
  function position(animate: boolean) {
    const rect = words[index].getBoundingClientRect();
    const previous = span.getBoundingClientRect();
    span.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height + 2}px`;
    if (animate && motion.value !== 'Off' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      restartAccent(marker);
      const sameLine = previous.width && Math.abs(previous.top - rect.top) < rect.height / 2;
      const from = sameLine ? { transform: `translateX(${previous.left - rect.left}px) scaleX(${previous.width / rect.width})` } : { opacity: 0 };
      span.animate([from, { transform: 'none', opacity: 1 }], { duration: 150, easing: 'cubic-bezier(.2,.7,.25,1)' });
    }
  }
  function step() {
    position(true);
    const delay = index === words.length - 1 ? 750 : 200 + words[index].toString().length * 32;
    timer = window.setTimeout(() => {
      index = (index + 1) % words.length;
      step();
    }, delay);
  }
  const session = new AbortController();
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) stopSample?.();
  });
  stopSample = () => {
    clearTimeout(timer);
    session.abort();
    observer.disconnect();
    marker.remove();
    sample.textContent = 'Silent preview';
    sample.setAttribute('aria-pressed', 'false');
    stopSample = undefined;
  };
  sample.textContent = 'Stop preview';
  sample.setAttribute('aria-pressed', 'true');
  paragraph.scrollIntoView({ block: 'center', behavior: 'instant' });
  observer.observe(paragraph);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stopSample?.();
    },
    { signal: session.signal },
  );
  window.addEventListener('resize', () => position(false), { signal: session.signal });
  window.addEventListener('scroll', () => position(false), { signal: session.signal });
  step();
}

function previewSettings() {
  stopSample?.();
  const shadow = showPlayer();
  requestAnimationFrame(() => {
    shadow?.querySelector<HTMLButtonElement>('[aria-label="Expand"]')?.click();
    requestAnimationFrame(() => shadow?.querySelector<HTMLButtonElement>('[aria-label="Settings"]')?.click());
  });
}
document.querySelector('#try-settings')?.addEventListener('click', previewSettings, { signal });
placement.addEventListener('change', previewSettings, { signal });
sample.addEventListener('click', previewMotion, { signal });
motion.addEventListener('change', () => changeMotion(motion.selectedIndex), { signal });
document.querySelector('#previous-motion')?.addEventListener('click', () => changeMotion(motion.selectedIndex - 1), { signal });
document.querySelector('#next-motion')?.addEventListener('click', () => changeMotion(motion.selectedIndex + 1), { signal });
document.addEventListener(
  'click',
  (event) => {
    if (event.target instanceof Element && !event.target.closest('.motion-tools,.theme')) stopSample?.();
  },
  { signal },
);
for (const button of themeButtons) button.addEventListener('click', toggleTheme, { signal });
selector.addEventListener('change', () => choose(selector.selectedIndex), { signal });
document.querySelector('#prev')?.addEventListener('click', () => choose(selector.selectedIndex - 1), { signal });
document.querySelector('#next')?.addEventListener('click', () => choose(selector.selectedIndex + 1), { signal });
document.querySelector('#compare')?.addEventListener('click', compare, { signal });
document.querySelector('#back')?.addEventListener('click', () => dialog.close(), { signal });
document.querySelector('#toggle')?.addEventListener('click', () => (document.querySelector('companion-reader') ? close() : showPlayer()), { signal });
showPlayer();
import.meta.hot?.dispose(() => {
  stopSample?.();
  events.abort();
  close();
});
