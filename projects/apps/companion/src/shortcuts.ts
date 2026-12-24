export const actions = ['Play or pause', 'Back 5 seconds', 'Increase speed', 'Decrease speed'] as const;
export type Action = (typeof actions)[number];
export type Bindings = Record<Action, string>;
export const defaults: Bindings = {
  'Play or pause': 'Alt+Shift+P',
  'Back 5 seconds': 'Alt+Shift+Left',
  'Increase speed': 'Alt+Shift+Up',
  'Decrease speed': 'Alt+Shift+Down',
};

const mac = navigator.platform.startsWith('Mac');
export const optionKey = mac ? 'Option' : 'Alt';
const symbols: Record<string, string> = { Left: '←', Right: '→', Up: '↑', Down: '↓' };
if (mac) Object.assign(symbols, { Alt: '⌥', Ctrl: '⌃', Shift: '⇧', Command: '⌘' });

export function display(binding: string) {
  return binding
    .split('+')
    .map((key) => symbols[key] ?? key)
    .join(mac ? ' ' : '+');
}

// Chrome reports localized Mac glyphs, while keydown uses physical key codes.
export function chromeBinding(value: string) {
  const keys = value
    .replaceAll(' ', '')
    .replaceAll('⌘', 'Command+')
    .replaceAll('⌥', 'Alt+')
    .replaceAll('⇧', 'Shift+')
    .replaceAll('⌃', 'Ctrl+')
    .replace('Option', 'Alt')
    .replace('MacCtrl', 'Ctrl')
    .replace('←', 'Left')
    .replace('→', 'Right')
    .replace('↑', 'Up')
    .replace('↓', 'Down')
    .split('+')
    .filter(Boolean);
  const key = keys.pop();
  if (!key) return '';
  return [...keys.sort(), key].join('+');
}

export function bindingFor(event: KeyboardEvent) {
  if (event.metaKey || !event.shiftKey || event.altKey === event.ctrlKey || event.isComposing || event.getModifierState('AltGraph')) return;
  if (!/^(Key[A-Z]|Digit[0-9]|Arrow(Left|Right|Up|Down))$/.test(event.code)) return;
  return `${event.altKey ? 'Alt' : 'Ctrl'}+Shift+${event.code.replace(/^(Key|Digit|Arrow)/, '')}`;
}

export function reserved(binding: string) {
  // Keep browser commands and text selection/navigation out of playback.
  return /^Ctrl\+Shift\+(?:[ABCDGIJKMNOQRTVW]|Left|Right|Up|Down)$/.test(binding) || /^Alt\+Shift\+[BIT]$/.test(binding);
}

export function readBindings(value: unknown): Bindings {
  if (value == null) return defaults;
  if (typeof value !== 'string') throw new Error('Invalid keyboard shortcuts.');
  const saved: unknown = JSON.parse(value);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid keyboard shortcuts.');
  const entries = new Map<string, unknown>(Object.entries(saved));
  const result = { ...defaults };
  const used = new Set<string>();
  for (const action of actions) {
    const binding = entries.get(action);
    if (typeof binding !== 'string' || (binding && (!/^(Alt|Ctrl)\+Shift\+([A-Z0-9]|Left|Right|Up|Down)$/.test(binding) || reserved(binding) || used.has(binding)))) {
      throw new Error(`Invalid shortcut for ${action}.`);
    }
    used.add(binding);
    result[action] = binding;
  }
  return result;
}

export function playbackAction(event: KeyboardEvent, bindings: Bindings) {
  const binding = bindingFor(event);
  if (!binding || event.defaultPrevented) return;
  if (event.composedPath().some((item) => item instanceof HTMLElement && (item.isContentEditable || item.matches('input,textarea,select,[role="textbox"],[role="searchbox"],[role="combobox"]'))))
    return;
  return actions.find((action) => bindings[action] === binding);
}
