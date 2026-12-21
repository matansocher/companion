import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readingBlocks } from './page';

describe('readingBlocks', () => {
  afterEach(cleanup);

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
