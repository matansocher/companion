import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { articleBlocks, capture, readingBlocks } from './page';

describe('readingBlocks', () => {
  afterEach(cleanup);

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
