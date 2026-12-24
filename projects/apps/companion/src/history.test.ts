import { afterEach, expect, it, vi } from 'vitest';
import { forget, listeningClock, listeningTime, pageUrl, readHistory, remember } from './history';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

it('counts partial words across flushes but not pauses or sentence preparation', () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const clock = listeningClock();
  clock.resume();
  now = 3000;
  clock.word();
  now += 800;
  expect(clock.take()).toBe(800);
  now += 200;
  clock.pause();
  now += 5000;
  clock.resume();
  now += 600;
  clock.end();
  now += 4000;
  expect(clock.take()).toBe(800);
});

it('adds listening time to legacy bookmarks and retains the total on completion', async () => {
  const entry = { url: pageUrl(), title: 'Story', block: 0, index: 0, start: 0, length: 40, percent: 5, updated: 1 };
  await remember(entry);
  await remember(entry, 32000);
  await remember({ ...entry, percent: 100 }, 1500);
  const [saved] = await readHistory();
  expect(saved.listenedMs).toBe(33500);
  expect([33500, 60000, 840000, 4680000].map(listeningTime)).toEqual(['33s', '1m', '14m', '1.3h']);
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
