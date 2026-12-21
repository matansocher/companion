import { Pause, Play } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';

type Props = {
  items: HTMLElement[];
  active?: HTMLElement;
  playing: boolean;
  onPlay: (item: HTMLElement) => void;
};

function position(item: HTMLElement) {
  const rect = item.getBoundingClientRect();
  const left = rect.left >= 42 ? rect.left - 40 : Math.min(innerWidth - 34, rect.right + 6);
  const top = Math.min(rect.bottom - 26, Math.max(rect.top - 2, 8));
  return { left: Math.max(2, left), top };
}

export default function ParagraphButtons({ items, active, playing, onPlay }: Props) {
  const [hover, setHover] = useState<HTMLElement>();
  const [positions, setPositions] = useState(new Map<HTMLElement, ReturnType<typeof position>>());
  const playFocused = useEffectEvent(onPlay);

  useEffect(() => {
    const events = new AbortController();
    const readable = new Set(items);
    const added = items.filter((item) => !item.hasAttribute('tabindex'));
    for (const item of added) item.tabIndex = 0;
    let hide: number | undefined;
    function show(item?: HTMLElement) {
      clearTimeout(hide);
      if (item) setHover(item);
      else hide = window.setTimeout(() => setHover(undefined), 180);
    }
    function enter(event: Event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (event.composedPath().some((node) => node instanceof Element && node.matches('button.paragraph'))) {
        clearTimeout(hide);
        return;
      }
      const item = event.composedPath().find((node): node is HTMLElement => node instanceof HTMLElement && readable.has(node));
      show(item);
    }
    const { signal } = events;
    document.addEventListener('pointermove', enter, { signal });
    document.addEventListener('focusin', enter, { signal });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Enter' && !event.repeat && event.target instanceof HTMLElement && readable.has(event.target)) {
          event.preventDefault();
          playFocused(event.target);
        }
      },
      { signal },
    );
    return () => {
      events.abort();
      clearTimeout(hide);
      for (const item of added) if (item.tabIndex === 0) item.removeAttribute('tabindex');
    };
  }, [items]);

  useEffect(() => {
    const events = new AbortController();
    const { signal } = events;
    let frame = 0;
    function update() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const next = new Map<HTMLElement, ReturnType<typeof position>>();
        for (const item of [hover, active]) {
          if (item && items.includes(item)) next.set(item, position(item));
        }
        setPositions(next);
      });
    }
    const resize = new ResizeObserver(update);
    resize.observe(document.documentElement);
    if (hover) resize.observe(hover);
    if (active) resize.observe(active);
    window.addEventListener('scroll', update, { capture: true, signal });
    window.addEventListener('resize', update, { signal });
    update();
    return () => {
      events.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [items, active, hover]);

  return Array.from(positions, ([item, style]) => {
    const index = items.indexOf(item);
    const pause = active === item && playing;
    const label = `${pause ? 'Pause' : 'Play'} paragraph ${index + 1}`;
    return (
      <button key={index} className="paragraph" data-active={item === active} style={style} title={label} aria-label={label} onClick={() => onPlay(item)} onPointerLeave={() => setHover(undefined)}>
        {pause ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
      </button>
    );
  });
}
