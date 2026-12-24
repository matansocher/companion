import { avoidWord } from './position';
import { type Sentence, splitText, type Word, wordAt } from './speech';

const skip = 'nav,footer,script,style,noscript,textarea,input,select,button,[aria-hidden="true"],[role="navigation"],[role="textbox"],[role="button"],[role="menu"],[role="toolbar"],[inert]';
const semantic = 'p,h1,h2,h3,h4,h5,h6,blockquote,li,dt,dd,figcaption,tr,[role="heading"],[role="paragraph"],[role="listitem"]';
const blocks = `${semantic},div`;
const nonProse = 'pre,[role="doc-noteref"],[role="doc-footnote"],[role="doc-endnotes"],.footnotes,.footnote,.reference,.references,sup a[href^="#"],[data-footnote-ref]';
const clutter =
  /\[\d+(?:\s*[,–-]\s*\d+)*\]|(?:https?:\/\/|www\.)[^\s<>]{25,}(?<![.,;:!?)])|\p{Regional_Indicator}{2}|(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*/gu;

// Leave the original UTF-16 offsets intact for word cues, clicks and bookmarks.
function prose(text: string) {
  return text.replace(clutter, (match) => ' '.repeat(match.length));
}
const noise =
  'aside,[role="complementary"],[role="banner"],[role="contentinfo"],[itemprop="author"],[rel="author"],[data-ad-slot],[aria-label="advertisement" i],.ad,.ads,.advertisement,.byline,.author-bio,.related-posts,.recommended,.recommendations,.newsletter-signup,.social-share';

export function readingBlocks() {
  return Array.from(document.querySelectorAll<HTMLElement>(blocks)).filter((element) => {
    // Prefer the paragraph inside a quote/list and never enqueue its wrapper too.
    if (element.querySelector(semantic)) return false;
    if (!element.matches(semantic)) {
      if (element.parentElement?.closest(semantic) || element.querySelector('div,button,input,select,textarea,[role="button"]')) return false;
      if (!element.textContent.trim() || element.closest('header,form,a')) return false;
    }
    if (element.isContentEditable || element.closest(`${skip},${noise},${nonProse}`) || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    if (element.querySelector(nonProse)) return !!capture(element);
    return !!prose(element.innerText)
      .trim()
      .replace(/^[.,;:!?]+$/, '');
  });
}

// Prefer the article for continuous playback, but keep manual play controls outside it.
export function articleBlocks(items: HTMLElement[]) {
  for (const selector of ['article,[role="article"]', 'main,[role="main"]']) {
    const roots = document.querySelectorAll(selector);
    if (roots.length !== 1) continue;
    const content = items.filter((item) => roots[0].contains(item));
    if (content.some((item) => item.matches('p,div,[role="paragraph"]'))) return content;
  }
  return items;
}

export function selectionRange() {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (range.commonAncestorContainer.getRootNode() === document && range.toString().trim()) return range.cloneRange();
}

export function capture(target: Range | HTMLElement) {
  const range = target instanceof Range ? target : new Range();
  if (!(target instanceof Range)) range.selectNodeContents(target);
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const spans: { node: Text; start: number; index: number; original: string }[] = [];
  let text = '';
  let block: Element | null = null;
  // Record the exact UTF-16 positions sent to the voice, including partial inline nodes.
  for (let node = root instanceof Text ? root : walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text) || !range.intersectsNode(node)) continue;
    const parent = node.parentElement;
    if (!parent || parent.isContentEditable || parent.closest(skip)) continue;
    if (!parent.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
      const probe = new Range();
      probe.selectNodeContents(node);
      if (!probe.getClientRects().length || getComputedStyle(parent).display !== 'contents') continue;
    }
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (start >= end) continue;
    const next = parent.closest(`${blocks},section,article,td,th,pre`);
    if (text && (next !== block || node.previousSibling?.nodeName === 'BR')) text += '\n';
    block = next;
    spans.push({ node, start, index: text.length, original: node.data });
    const value = node.data.slice(start, end);
    text += target instanceof HTMLElement && parent.closest(nonProse) ? ' '.repeat(value.length) : value;
  }
  const lines = target instanceof Range ? splitText(text) : splitText(prose(text)).filter((line) => !/^[.,;:!?]+$/.test(line.text));
  if (!lines.length) return;
  spans.reverse();

  function locate(start: number, end: number) {
    const first = spans.find((span) => span.index <= start);
    const last = spans.find((span) => span.index < end);
    if (!first || !last || [first, last].some(({ node, original }) => !node.isConnected || node.data !== original)) return;
    const mark = new Range();
    mark.setStart(first.node, first.start + start - first.index);
    mark.setEnd(last.node, last.start + end - last.index);
    return mark;
  }
  function point(node: Node, offset: number) {
    const span = spans.find((item) => item.node === node);
    if (!span) return;
    const absolute = span.index + offset - span.start;
    const index = lines.findIndex((line) => absolute >= line.offset && absolute <= line.offset + line.text.length);
    if (index < 0) return;
    const line = lines[index];
    const cursor = absolute - line.offset;
    const word = wordAt(line.text, cursor) ?? wordAt(line.text, cursor - 1);
    if (word) return { index, start: word.start };
  }
  return { lines, target, locate, point };
}

export type Passage = NonNullable<ReturnType<typeof capture>>;

function canPoint(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (target.isContentEditable || target.closest(`${skip},a,label,summary,[role="link"],[onclick]`) || !window.getSelection()?.isCollapsed) return;
  return target;
}

function pointedWord(event: MouseEvent, passage: Passage) {
  const caret = document.caretPositionFromPoint(event.clientX, event.clientY);
  if (!caret || !(caret.offsetNode instanceof Text)) return;
  const point = passage.point(caret.offsetNode, caret.offset);
  if (!point) return;
  const line = passage.lines[point.index];
  const word = wordAt(line.text, point.start);
  if (!word) return;
  const range = passage.locate(line.offset + word.start, line.offset + word.end);
  if (range && Array.from(range.getClientRects()).some((r) => event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom)) {
    return { point, range };
  }
}

export function clickedWord(event: MouseEvent, items: HTMLElement[]) {
  if (event.detail !== 1 || event.button) return;
  const target = canPoint(event);
  const item = target && items.find((block) => block.contains(target));
  const passage = item && capture(item);
  const hit = passage && pointedWord(event, passage);
  if (hit) return { passage, ...hit.point };
}

const animatedStyles = ['Glide', 'Firefly', 'Sound wave', 'Spotlight', 'Bouncing ball'] as const;
const staticStyles = ['Background', 'Underline', 'Bold', 'Glow'] as const;
export const highlightStyles = [...animatedStyles, ...staticStyles] as const;
export type HighlightStyle = (typeof highlightStyles)[number];

export function animated(style: HighlightStyle): style is (typeof animatedStyles)[number] {
  return animatedStyles.some((name) => name === style);
}

export function readHighlight({ highlightStyle, karaoke, highlight }: { highlightStyle?: unknown; karaoke?: unknown; highlight?: unknown }): HighlightStyle {
  const saved = highlightStyles.find((name) => name === highlightStyle);
  if (saved) return saved;
  if (karaoke === 'off' || karaoke === 'Off') return staticStyles.find((name) => name === highlight) ?? 'Background';
  return animatedStyles.find((name) => name === karaoke) ?? 'Glide';
}

export function wordRule(style: HighlightStyle, accent: string, ink: string) {
  if (animated(style)) return '';
  return {
    Background: `background-color: ${accent}; color: ${ink};`,
    Underline: `text-decoration: underline 3px ${accent};`,
    Bold: 'text-shadow: 0.6px 0 currentColor, -0.6px 0 currentColor;',
    Glow: `text-shadow: 0 0 3px ${accent}, 0 0 7px ${accent};`,
  }[style];
}

export function restartAccent(marker: HTMLElement) {
  if (marker.dataset.motion !== 'Sound wave' && marker.dataset.motion !== 'Bouncing ball') return;
  for (const animation of marker.getAnimations({ subtree: true })) {
    if (animation instanceof CSSAnimation) {
      animation.currentTime = 0;
      animation.play();
    }
  }
}

function placeMarker(marker: HTMLElement, fragments: DOMRect[]) {
  marker.hidden = !fragments.length;
  while (marker.children.length > fragments.length) marker.lastElementChild?.remove();
  fragments.forEach((part, index) => {
    const line = marker.children[index] ?? marker.appendChild(document.createElement('span'));
    if (!(line instanceof HTMLElement)) return;
    line.style.left = `${part.left}px`;
    line.style.top = `${part.top}px`;
    line.style.height = `${part.height + 2}px`;
    line.style.width = `${part.width}px`;
  });
}

export function highlights(player: HTMLElement, marker: HTMLElement) {
  const style = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, style];
  const sentence = new Highlight();
  const word = new Highlight();
  const paragraph = new Highlight();
  const start = new Highlight();
  const previewMarker = document.createElement('div');
  previewMarker.className = 'karaoke';
  previewMarker.hidden = true;
  previewMarker.setAttribute('aria-hidden', 'true');
  marker.after(previewMarker);
  let previewRange: Range | undefined;
  paragraph.priority = -2;
  start.priority = -1;
  CSS.highlights.set('companion-preview', paragraph);
  CSS.highlights.set('companion-start', start);
  let hovered: Passage | undefined;
  let pointer: HTMLElement | undefined;
  function setPointer(target?: HTMLElement) {
    if (pointer === target) return;
    pointer?.removeAttribute('data-companion-word-pointer');
    pointer = target;
    pointer?.setAttribute('data-companion-word-pointer', '');
  }
  function clearPreview() {
    setPointer();
    previewRange = undefined;
    previewMarker.hidden = true;
    hovered = undefined;
    paragraph.clear();
    start.clear();
  }
  word.priority = 1;
  CSS.highlights.set('companion-line', sentence);
  CSS.highlights.set('companion-word', word);
  let current: Range | undefined;
  let lastScroll = -Infinity;
  let karaoke = true;
  function sameWord(a?: Range, b?: Range) {
    return a && b && a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
  }
  function showPreview(range?: Range) {
    const same = sameWord(range, previewRange);
    previewRange = range;
    if (!same) {
      start.clear();
      if (range) start.add(range);
    }
    if (!range || !karaoke || sameWord(range, current)) {
      previewMarker.hidden = true;
      return;
    }
    if (same && !previewMarker.hidden) return;
    placeMarker(
      previewMarker,
      Array.from(range.getClientRects()).filter((part) => part.width > 0),
    );
    restartAccent(previewMarker);
  }
  let animation: Animation | undefined;
  let lastCue = -Infinity;
  let outgoing: HTMLElement | undefined;
  function removeOutgoing() {
    outgoing?.remove();
    outgoing = undefined;
  }
  function align(animate = false) {
    if (!current) return;
    const rect = current.getBoundingClientRect();
    avoidWord(player, rect);
    if (!karaoke) return;
    const now = performance.now();
    const duration = Math.min(150, (now - lastCue) * 0.7);
    if (animate) lastCue = now;
    const smooth = animate && duration > 16 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fragments = Array.from(current.getClientRects()).filter((part) => part.width > 0);
    // Sample the in-flight position before retargeting a fast sequence of cues.
    const previous = smooth && !marker.hidden && marker.childElementCount === 1 ? marker.firstElementChild?.getBoundingClientRect() : undefined;
    const next = fragments[0];
    const glide = previous && next && fragments.length === 1 && Math.abs(previous.bottom - next.bottom - 2) < next.height / 2;
    removeOutgoing();
    if (animate) animation?.cancel();
    if (smooth && previous && next && !glide) {
      const tail = marker.cloneNode(true);
      if (tail instanceof HTMLElement) {
        outgoing = tail;
        marker.after(tail);
        tail.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-out', fill: 'forwards' }).onfinish = () => tail.remove();
      }
    }
    placeMarker(marker, fragments);
    if (animate) restartAccent(marker);
    if (!smooth || !next) return;
    if (glide && previous) {
      const from = `translate(${previous.left - next.left}px, ${previous.top - next.top}px) scaleX(${previous.width / next.width})`;
      animation = marker.children[0].animate([{ transform: from }, { transform: 'none' }], { duration, easing: 'cubic-bezier(.2,.7,.25,1)' });
    } else {
      animation = marker.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'ease-out' });
    }
  }
  const reposition = () => align();
  window.addEventListener('scroll', reposition, true);
  window.addEventListener('resize', reposition);
  function clear() {
    animation?.cancel();
    removeOutgoing();
    lastCue = -Infinity;
    marker.hidden = true;
    sentence.clear();
    word.clear();
    current = undefined;
    if (previewRange) showPreview(previewRange);
    lastScroll = -Infinity;
  }
  function follow() {
    if (!current) return;
    const rect = current.getBoundingClientRect();
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (rect.top < innerHeight * 0.25 || rect.bottom > innerHeight * 0.7) {
      if (performance.now() - lastScroll < 400) return;
      lastScroll = performance.now();
      const parent = current.startContainer.parentElement;
      if (parent && parent.getBoundingClientRect().height < innerHeight / 2) parent.scrollIntoView({ block: 'center', behavior });
      else window.scrollBy({ top: rect.top - innerHeight * 0.45, behavior });
    }
  }
  return {
    clear,
    clearPreview,
    preview(item: HTMLElement, event: MouseEvent) {
      const target = canPoint(event);
      if (!target) return clearPreview();
      if (hovered?.target !== item) {
        clearPreview();
        hovered = capture(item);
        if (!hovered) return;
        for (const line of hovered.lines) {
          const range = hovered.locate(line.offset, line.offset + line.text.length);
          if (range) paragraph.add(range);
        }
      }
      const hit = pointedWord(event, hovered);
      setPointer(hit ? target : undefined);
      showPreview(hit?.range);
    },
    follow,
    reposition,
    configure(accent: string, ink: string, mode: HighlightStyle) {
      animation?.cancel();
      removeOutgoing();
      karaoke = animated(mode);
      for (const layer of [marker, previewMarker]) {
        layer.dataset.motion = mode;
      }
      marker.hidden = !karaoke || !current;
      const rule = wordRule(mode, accent, ink);
      style.replaceSync(`
        [data-companion-word-pointer] { cursor: pointer !important; }
        ::highlight(companion-preview) { background-color: ${accent}1a; }
        ::highlight(companion-start) { ${rule} }
        ::highlight(companion-line) { background-color: ${accent}38; }
        ::highlight(companion-word) { ${rule} }
      `);
      align();
      showPreview(previewRange);
    },
    paint(passage: Passage, line: Sentence, cue: Word) {
      const full = passage.locate(line.offset, line.offset + line.text.length);
      current = passage.locate(line.offset + cue.start, line.offset + cue.end);
      if (!full || !current) return false;
      sentence.clear();
      sentence.add(full);
      word.clear();
      word.add(current);
      if (previewRange) showPreview(previewRange);
      align(true);
      return true;
    },
    dispose() {
      clear();
      clearPreview();
      previewMarker.remove();
      CSS.highlights.delete('companion-preview');
      CSS.highlights.delete('companion-start');
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      CSS.highlights.delete('companion-line');
      CSS.highlights.delete('companion-word');
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== style);
    },
  };
}
