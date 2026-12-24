import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { articleBlocks, capture, readHighlight, readingBlocks } from './page';
import { avoidWord, placeSettings, restore, snap } from './position';

it('anchors settings to the player, flips near the top and uses the side when vertical space runs out', () => {
  const player = document.createElement('div');
  const dialog = document.createElement('dialog');
  dialog.open = true;
  Object.defineProperties(dialog, { offsetWidth: { value: 256 }, offsetHeight: { value: 460 } });
  player.getBoundingClientRect = () => new DOMRect(innerWidth - 244, innerHeight - 148, 236, 140);
  placeSettings(player, dialog);
  expect(dialog.style.left).toBe(`${innerWidth - 264}px`);
  expect(dialog.style.top).toBe(`${innerHeight - 608}px`);
  player.getBoundingClientRect = () => new DOMRect(8, 8, 236, 140);
  placeSettings(player, dialog);
  expect(dialog.style.top).toBe('148px');
  player.getBoundingClientRect = () => new DOMRect(8, innerHeight / 2 - 70, 236, 140);
  placeSettings(player, dialog);
  expect(dialog.style.left).toBe('244px');
});

it('restores one highlight style, using the previous word style when karaoke was off', () => {
  expect(readHighlight({ karaoke: 'off', highlight: 'Glow' })).toBe('Glow');
  expect(readHighlight({ karaoke: 'Off' })).toBe('Background');
  expect(readHighlight({ karaoke: 'on' })).toBe('Glide');
  expect(readHighlight({ karaoke: 'Sound wave', highlight: 'Bold' })).toBe('Sound wave');
  expect(readHighlight({ highlightStyle: 'Underline', karaoke: 'Firefly' })).toBe('Underline');
  expect(readHighlight({ highlightStyle: 'unknown' })).toBe('Glide');
});

it('snaps to a corner, moves away from speech and restores the chosen corner', () => {
  const player = document.createElement('div');
  Object.defineProperties(player, {
    offsetWidth: { value: 252 },
    offsetHeight: { value: 140 },
    offsetLeft: { value: 16 },
    offsetTop: { value: 18 },
  });
  player.getBoundingClientRect = () => new DOMRect(8, 8, 252, 140);
  const anchor = snap(player);
  restore(player, anchor);
  expect(player.style.left).toBe('8px');
  expect(player.style.top).toBe('8px');
  avoidWord(player, new DOMRect(50, 80, 34, 20));
  expect(player.style.top).toBe(`${innerHeight - 148}px`);
  restore(player, anchor);
  expect(player.style.top).toBe('8px');
});

describe('readingBlocks', () => {
  afterEach(cleanup);

  it('omits reading clutter without shifting later words or filtering an explicit selection', () => {
    const { container } = render(
      <article>
        <p>
          Read [1, 2] 👩‍💻{' '}
          <sup>
            <a href="#fn">3</a>
          </sup>{' '}
          https://example.org/long/query/with/parameters <em>later</em>.
        </p>
        <pre>
          <code>sample()</code>
        </pre>
        <p className="footnote">Footnote</p>
        <p>🌊</p>
      </article>,
    );
    for (const node of container.querySelectorAll('*')) Object.assign(node, { checkVisibility: () => true, innerText: node.textContent });
    const paragraph = container.querySelector('p')!;
    expect(readingBlocks()).toEqual([paragraph]);
    const passage = capture(paragraph)!;
    const line = passage.lines[0];
    expect(line.text.replace(/\s+/g, ' ')).toBe('Read later.');
    const index = line.text.indexOf('later');
    expect(passage.locate(index, index + 5)?.toString()).toBe('later');
    const selection = new Range();
    selection.selectNodeContents(paragraph);
    expect(capture(selection)?.lines[0].text).toContain('[1, 2] 👩‍💻');
  });

  it('prefers the article without adding recommendations or losing manual controls outside it', () => {
    const { container } = render(
      <main>
        <p>Other content</p>
        <article>
          <h1>Title</h1>
          <div className="byline">Author</div>
          <p>Story</p>
          <aside>
            <p>Advertisement</p>
          </aside>
          <section className="related-posts">
            <p>More stories</p>
          </section>
        </article>
      </main>,
    );
    for (const node of container.querySelectorAll('*')) Object.assign(node, { checkVisibility: () => true, innerText: node.textContent });
    const items = readingBlocks();
    expect(items.map((item) => item.textContent)).toEqual(['Other content', 'Title', 'Story']);
    expect(articleBlocks(items).map((item) => item.textContent)).toEqual(['Title', 'Story']);
  });

  it('maps a click inside a repeated inline word back to its sentence and full DOM range', () => {
    const { container } = render(
      <p>
        First coast. Second 🌊 <em>coast</em>.
      </p>,
    );
    for (const node of container.querySelectorAll('*')) Object.assign(node, { checkVisibility: () => true });
    const passage = capture(container.querySelector('p')!)!;
    const point = passage.point(container.querySelector('em')!.firstChild!, 5)!;
    expect(point).toEqual({ index: 1, start: 'Second 🌊 '.length });
    const start = passage.lines[point.index].offset + point.start;
    expect(passage.locate(start, start + 5)?.toString()).toBe('coast');
  });

  it('keeps headings and plain text in order without repeating nested paragraphs', () => {
    const { container } = render(
      <main>
        <nav>
          <p>Skip</p>
        </nav>
        <h2>First</h2>
        <div>Second</div>
        <blockquote>
          <p>Third</p>
        </blockquote>
      </main>,
    );
    // jsdom doesn't implement layout-dependent text and visibility APIs.
    for (const node of container.querySelectorAll('*')) {
      Object.assign(node, { checkVisibility: () => true, innerText: node.textContent });
    }
    expect(readingBlocks().map((block) => block.textContent)).toEqual(['First', 'Second', 'Third']);
  });
});
