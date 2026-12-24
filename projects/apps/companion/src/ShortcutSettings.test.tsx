import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { chromeBinding, defaults, playbackAction, readBindings } from './shortcuts';
import ShortcutSettings from './ShortcutSettings';

afterEach(cleanup);

it('rejects duplicates and reserved keys, then requires two distinct presses to save', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<ShortcutSettings bindings={defaults} onSave={save} />);
  fireEvent.click(screen.getByRole('button', { name: /Increase speed/ }));
  const recorder = screen.getByRole('button', { name: 'Press shortcut' });
  fireEvent.keyDown(recorder, { code: 'KeyP', altKey: true, shiftKey: true });
  expect(screen.getByRole('alert')).toHaveTextContent('Play or pause');
  fireEvent.keyDown(recorder, { code: 'KeyT', ctrlKey: true, shiftKey: true });
  expect(screen.getByRole('alert')).toHaveTextContent('Reserved');
  const keys = { code: 'KeyS', altKey: true, shiftKey: true };
  fireEvent.keyDown(recorder, keys);
  fireEvent.keyDown(recorder, { ...keys, repeat: true });
  expect(save).not.toHaveBeenCalled();
  fireEvent.keyDown(recorder, keys);
  expect(save).toHaveBeenCalledWith({ ...defaults, 'Increase speed': 'Alt+Shift+S' });
  await waitFor(() => expect(screen.getByRole('button', { name: /Increase speed/ })).toHaveFocus());
});

it('matches restored bindings by physical key and ignores disabled actions and editors', () => {
  const bindings = readBindings(JSON.stringify({ ...defaults, 'Increase speed': 'Alt+Shift+S', 'Play or pause': '' }));
  const { container } = render(<input />);
  const matched = vi.fn();
  container.addEventListener('keydown', (event) => {
    matched(playbackAction(event, bindings));
  });
  const keys = { code: 'KeyS', key: 'Í', altKey: true, shiftKey: true };
  fireEvent.keyDown(container, keys);
  fireEvent.keyDown(container, { ...keys, code: 'KeyP' });
  fireEvent.keyDown(container, { ...keys, code: 'ArrowUp' });
  fireEvent.keyDown(screen.getByRole('textbox'), keys);
  expect(matched.mock.calls).toEqual([['Increase speed'], [undefined], [undefined], [undefined]]);
});

it('recognizes Chrome command conflicts across Mac and Chrome modifier formats', () => {
  expect(chromeBinding('⇧⌥R')).toBe('Alt+Shift+R');
  expect(chromeBinding('Shift+Alt+Left')).toBe('Alt+Shift+Left');
  expect(chromeBinding('⌃⇧↑')).toBe('Ctrl+Shift+Up');
  expect(chromeBinding('')).toBe('');
});
