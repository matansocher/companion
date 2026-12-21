import { type Sentence, splitText, type Word } from './speech';

const skip = 'nav,footer,script,style,noscript,textarea,input,select,button,[aria-hidden="true"],[role="navigation"],[role="textbox"],[role="button"],[role="menu"],[role="toolbar"],[inert]';
const semantic = 'p,h1,h2,h3,h4,h5,h6,blockquote,li,dt,dd,figcaption,tr,[role="heading"],[role="paragraph"],[role="listitem"]';
const blocks = `${semantic},div`;

export function readingBlocks() {
  return Array.from(document.querySelectorAll<HTMLElement>(blocks)).filter((element) => {
    // Prefer the paragraph inside a quote/list and never enqueue its wrapper too.
    if (element.querySelector(semantic)) return false;
    if (!element.matches(semantic)) {
      if (element.parentElement?.closest(semantic) || element.querySelector('div,button,input,select,textarea,[role="button"]')) return false;
      if (!element.textContent.trim() || element.closest('header,form,a')) return false;
    }
    return !element.isContentEditable && !element.closest(skip) && element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !!element.innerText.trim();
  });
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
    text += node.data.slice(start, end);
  }
  const lines = splitText(text);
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
  return { lines, target, locate };
}

export type Passage = NonNullable<ReturnType<typeof capture>>;

export function highlights(player: HTMLElement) {
  const style = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, style];
  const sentence = new Highlight();
  const word = new Highlight();
  word.priority = 1;
  CSS.highlights.set('companion-line', sentence);
  CSS.highlights.set('companion-word', word);
  let current: Range | undefined;
  function clear() {
    sentence.clear();
    word.clear();
    current = undefined;
  }
  function follow() {
    if (!current) return;
    const rect = current.getBoundingClientRect();
    const bubble = player.getBoundingClientRect();
    if (rect.top < 55 || rect.bottom > innerHeight - 65) {
      current.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'instant' });
      const top = current.getBoundingClientRect().top;
      if (top < 55 || top > innerHeight - 65) window.scrollBy({ top: top - innerHeight / 3, behavior: 'instant' });
    }
    const wordRect = current.getBoundingClientRect();
    if (wordRect.left < bubble.right && wordRect.right > bubble.left && wordRect.bottom > bubble.top && wordRect.top < bubble.bottom) {
      // Leave the user's chosen position intact unless scrolling can't uncover the word.
      const upper = bubble.top > innerHeight - bubble.bottom;
      const target = upper ? bubble.top / 2 : (innerHeight + bubble.bottom) / 2;
      window.scrollBy({ top: wordRect.top - target, behavior: 'instant' });
      const moved = current.getBoundingClientRect();
      if (moved.bottom > bubble.top && moved.top < bubble.bottom) {
        player.style.top = `${upper ? 8 : Math.max(8, innerHeight - bubble.height - 8)}px`;
      }
    }
  }
  return {
    clear,
    follow,
    setAccent(accent: string, ink: string) {
      style.replaceSync(`
        ::highlight(companion-line) { background-color: ${accent}38; }
        ::highlight(companion-word) { background-color: ${accent}; color: ${ink}; }
      `);
    },
    paint(passage: Passage, line: Sentence, cue: Word) {
      const full = passage.locate(line.offset, line.offset + line.text.length);
      current = passage.locate(line.offset + cue.start, line.offset + cue.end);
      if (!full || !current) return false;
      sentence.clear();
      sentence.add(full);
      word.clear();
      word.add(current);
      return true;
    },
    dispose() {
      CSS.highlights.delete('companion-line');
      CSS.highlights.delete('companion-word');
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== style);
    },
  };
}
