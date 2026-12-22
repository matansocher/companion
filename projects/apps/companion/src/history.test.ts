import { afterEach, expect, it } from 'vitest';
import { forget, pageUrl, readHistory, remember } from './history';

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
});

it('remembers the latest word per page without storing queries or clearing preferences', async () => {
  history.replaceState(null, '', '/story?private=1#section');
  localStorage.setItem('voice', 'Heart');
  const first = { url: pageUrl(), title: 'Story', block: 2, index: 1, start: 4, length: 50, percent: 60, updated: 1 };
  expect(first.url).toBe(location.origin + '/story');
  await remember(first);
  const other = { ...first, url: location.origin + '/other', updated: 2 };
  await remember(other);
  const latest = { ...first, start: 12, updated: 3 };
  await remember(latest);
  expect(await readHistory()).toEqual([latest, other]);
  await forget(await readHistory());
  expect(await readHistory()).toEqual([]);
  expect(localStorage.getItem('voice')).toBe('Heart');
});
