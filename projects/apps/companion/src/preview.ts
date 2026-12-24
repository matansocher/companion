import { close, open } from './main';
import motions from './motions.css?inline';
import styles from './variations.css?inline';

const designs = ['Original', 'Ribbon', 'Vinyl', 'Keypad', 'Bookmark', 'Duet', 'Console', 'Pocket', 'Orbit', 'Folio', 'Pop'];
const selector = document.querySelector<HTMLSelectElement>('#design')!;
const dialog = document.querySelector('dialog')!;
const gallery = document.querySelector<HTMLElement>('#gallery')!;
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles + motions);
const events = new AbortController();
const { signal } = events;
const themeButtons = document.querySelectorAll<HTMLButtonElement>('.theme');
const label = (index: number) => `${String(index).padStart(2, '0')} · ${designs[index]}`;
selector.replaceChildren(...designs.map((_, index) => new Option(label(index), String(index))));
const saved = designs.indexOf(localStorage.getItem('previewDesign') ?? '');
selector.selectedIndex = Math.max(saved, 0);

// Restart the accent on each new word, not on an unrelated looping timer.
const cues = new MutationObserver((records) => {
  for (const node of new Set(records.map((record) => record.target))) {
    if (!(node instanceof HTMLElement) || !node.matches('.karaoke > span')) continue;
    for (const animation of node.getAnimations({ subtree: true })) {
      if (animation instanceof CSSAnimation) {
        animation.currentTime = 0;
        animation.play();
      }
    }
  }
});

function showPlayer() {
  const host = document.querySelector<HTMLElement>('companion-reader') ?? open();
  if (!host?.shadowRoot) return;
  const shadow = host.shadowRoot;
  if (!shadow.adoptedStyleSheets.includes(sheet)) {
    shadow.adoptedStyleSheets.push(sheet);
    cues.disconnect();
    cues.observe(shadow, { subtree: true, attributes: true, attributeFilter: ['style'] });
  }
  host.dataset.design = selector.value;
  host.dataset.motion = motion.value;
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
const highlights = ['Glide', 'Brushstroke', 'Bookends', 'Firefly', 'Tide', 'Focus frame', 'Comet', 'Sound wave', 'Ribbon', 'Spotlight', 'Bouncing ball'];
motion.replaceChildren(...highlights.map((name, i) => new Option(`${String(i).padStart(2, '0')} · ${name}`, String(i))));
motion.value = localStorage.getItem('previewMotion') ?? '0';
if (motion.selectedIndex < 0) motion.selectedIndex = 0;

function changeMotion(index: number) {
  motion.selectedIndex = (index + highlights.length) % highlights.length;
  localStorage.setItem('previewMotion', motion.value);
  showPlayer();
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
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
  cues.disconnect();
  stopSample?.();
  events.abort();
  close();
});
