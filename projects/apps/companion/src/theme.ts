import type { CSSProperties } from 'react';

export const defaults = { background: '#101726', accent: '#ffda82' };
export type Colors = typeof defaults;

export function readColors(background: unknown, accent: unknown): Colors {
  const valid = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  return {
    background: valid(background) ? background : defaults.background,
    accent: valid(accent) ? accent : defaults.accent,
  };
}

// Pick the higher-contrast foreground independently for the panel and play button.
export function foreground(color: string) {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}

export function themeStyle({ background, accent }: Colors): CSSProperties & Record<`--${string}`, string> {
  const style: CSSProperties & Record<`--${string}`, string> = { display: 'contents' };
  if (background !== defaults.background) {
    style['--surface'] = background;
    style['--ink'] = foreground(background);
    style['--well'] = 'color-mix(in srgb, var(--ink) 12%, var(--surface))';
    style['--rule'] = 'color-mix(in srgb, var(--ink) 25%, var(--surface))';
    style['--subtle'] = 'color-mix(in srgb, var(--ink) 58%, var(--surface))';
  }
  if (accent !== defaults.accent) {
    style['--accent'] = accent;
    style['--on-accent'] = foreground(accent);
  }
  return style;
}
