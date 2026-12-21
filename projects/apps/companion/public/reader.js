(() => {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {
    return { error: 'Select some text in the page, then try again.' };
  }
  const range = selection.getRangeAt(0).cloneRange();
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const spans = [];
  let text = '';
  let block;
  // Keep UTF-16 offsets in the exact string submitted to the voice.
  for (let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent) continue;
    if (!parent.checkVisibility({ visibilityProperty: true })) {
      const probe = document.createRange();
      probe.selectNodeContents(node);
      if (!probe.getClientRects().length || getComputedStyle(parent).visibility !== 'visible') continue;
    }
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (start >= end) continue;
    const nextBlock = parent.closest('p,li,div,section,article,h1,h2,h3,h4,h5,h6,td,blockquote,pre');
    if (text && (block !== nextBlock || node.previousSibling?.nodeName === 'BR')) text += '\n';
    block = nextBlock;
    spans.push({ node, start, index: text.length, original: node.data });
    text += node.data.slice(start, end);
  }
  if (!text.trim()) return { error: 'Select visible article text, outside an editor or form.' };

  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const timeout = setTimeout(() => chrome.runtime.onConnect.removeListener(connect), 10000);
  function connect(port) {
    if (port.name !== id) return;
    clearTimeout(timeout);
    chrome.runtime.onConnect.removeListener(connect);
    const style = document.createElement('style');
    style.textContent = `
      ::highlight(companion-line) { background-color: #e8ae3438; }
      ::highlight(companion-word) { background-color: #ffda82; color: #171b24; }
    `;
    document.documentElement.append(style);
    if (selection.rangeCount && selection.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, range) === 0 && selection.getRangeAt(0).compareBoundaryPoints(Range.END_TO_END, range) === 0)
      selection.removeAllRanges();
    const sentence = new Highlight();
    const word = new Highlight();
    word.priority = 1;
    CSS.highlights.set('companion-line', sentence);
    CSS.highlights.set('companion-word', word);
    const events = new AbortController();
    let following = true;
    function detach() {
      if (following) port.postMessage({ following: false });
      following = false;
    }
    for (const type of ['wheel', 'touchmove']) {
      window.addEventListener(type, detach, { passive: true, signal: events.signal });
    }
    window.addEventListener(
      'keydown',
      (event) => {
        if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) detach();
      },
      { signal: events.signal },
    );
    function cleanup() {
      events.abort();
      style.remove();
      if (CSS.highlights.get('companion-word') === word) {
        CSS.highlights.delete('companion-word');
        CSS.highlights.delete('companion-line');
      }
    }
    port.onDisconnect.addListener(cleanup);
    function paint(target, from, to) {
      target.clear();
      if (from === to) return;
      const first = spans.findLast((span) => span.index <= from);
      const last = spans.findLast((span) => span.index < to);
      if (!first || !last || [first, last].some(({ node, original }) => !node.isConnected || node.data !== original)) {
        cleanup();
        port.disconnect();
        return;
      }
      const mark = new Range();
      mark.setStart(first.node, Math.min(first.node.length, first.start + from - first.index));
      mark.setEnd(last.node, Math.min(last.node.length, last.start + to - last.index));
      target.add(mark);
    }
    function follow() {
      const rect = word.values().next().value?.getBoundingClientRect();
      if (rect && (rect.top < 50 || rect.bottom > innerHeight - 50)) {
        window.scrollBy({ top: rect.top - innerHeight / 3, behavior: 'instant' });
      }
    }
    port.onMessage.addListener((cue) => {
      if (cue.follow) following = true;
      else {
        paint(sentence, cue.lineStart, cue.lineEnd);
        if (events.signal.aborted) return;
        paint(word, cue.start, cue.end);
      }
      if (following) follow();
    });
    port.postMessage({ text });
  }
  chrome.runtime.onConnect.addListener(connect);
  return { id };
})();
