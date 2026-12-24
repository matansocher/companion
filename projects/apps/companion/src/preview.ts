import { close, open } from './main';
import { animated, highlightStyles, readHighlight, restartAccent, wordRule } from './page';
import styles from './preview-player.css?inline';

const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);
const events = new AbortController();
const { signal } = events;
const themeButtons = document.querySelectorAll<HTMLButtonElement>('.theme');

function showPlayer() {
  const host = document.querySelector<HTMLElement>('companion-reader') ?? open();
  if (!host?.shadowRoot) return;
  const shadow = host.shadowRoot;
  if (!shadow.adoptedStyleSheets.includes(sheet)) {
    shadow.adoptedStyleSheets.push(sheet);
    shadow.addEventListener('change', (event) => {
      if (event.target instanceof HTMLSelectElement && event.target.name === 'highlight') {
        motion.value = event.target.value;
        refreshSample?.();
      }
    });
  }
  return shadow;
}

function toggleTheme() {
  const light = document.documentElement.classList.toggle('light');
  for (const button of themeButtons) button.textContent = light ? 'Dark mode' : 'Light mode';
}

const motion = document.querySelector<HTMLSelectElement>('#motion')!;
const sample = document.querySelector<HTMLButtonElement>('#sample')!;
motion.replaceChildren(...highlightStyles.map((name) => new Option(name, name)));
motion.value = readHighlight({ highlightStyle: localStorage.highlightStyle, karaoke: localStorage.karaoke, highlight: localStorage.highlight });

function changeMotion(index: number) {
  motion.selectedIndex = (index + highlightStyles.length) % highlightStyles.length;
  const shadow = showPlayer();
  requestAnimationFrame(() => {
    const setting = shadow?.querySelector<HTMLSelectElement>('select[name="highlight"]');
    if (!setting) return;
    setting.value = motion.value;
    setting.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

let stopSample: (() => void) | undefined;
let refreshSample: (() => void) | undefined;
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
  marker.setAttribute('aria-hidden', 'true');
  const span = marker.appendChild(document.createElement('span'));
  shadow.prepend(marker);
  const highlight = new Highlight();
  const rules = new CSSStyleSheet();
  CSS.highlights.set('companion-sample', highlight);
  document.adoptedStyleSheets.push(rules);
  let timer: number;
  let index = 0;
  refreshSample = () => {
    const style = highlightStyles[motion.selectedIndex];
    marker.dataset.motion = style;
    marker.hidden = !animated(style);
    rules.replaceSync(`::highlight(companion-sample) { ${wordRule(style, 'var(--selected)', 'var(--paper)')} }`);
    position(false);
  };
  function position(animate: boolean) {
    highlight.clear();
    if (marker.hidden) {
      highlight.add(words[index]);
      return;
    }
    const rect = words[index].getBoundingClientRect();
    const previous = span.getBoundingClientRect();
    span.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height + 2}px`;
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
    CSS.highlights.delete('companion-sample');
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== rules);
    refreshSample = undefined;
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
  refreshSample();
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
document.querySelector('#toggle')?.addEventListener('click', () => (document.querySelector('companion-reader') ? close() : showPlayer()), { signal });
showPlayer();
import.meta.hot?.dispose(() => {
  stopSample?.();
  events.abort();
  close();
});
