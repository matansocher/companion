import { Pause, Play } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';

type Props = {
  items: HTMLElement[];
  active?: HTMLElement;
  playing: boolean;
  onPlay: (item: HTMLElement) => void;
  onPreview: (item?: HTMLElement, event?: PointerEvent) => void;
};

function position(item: HTMLElement) {
  const rect = item.getBoundingClientRect();
  const left = rect.left >= 42 ? rect.left - 42 : Math.min(innerWidth - 38, rect.right + 6);
  const lineHeight = parseFloat(getComputedStyle(item).lineHeight) || 28;
  const top = Math.max(0, rect.top + Math.min(rect.height, lineHeight) / 2 - 18);
  return { left: Math.max(2, left), top };
}

export default function ParagraphButtons({ items, active, playing, onPlay, onPreview }: Props) {
  const [hover, setHover] = useState<HTMLElement>();
  const [positions, setPositions] = useState(new Map<HTMLElement, ReturnType<typeof position>>());
  const playFocused = useEffectEvent(onPlay);
  const preview = useEffectEvent(onPreview);

  useEffect(() => {
    const events = new AbortController();
    const readable = new Set(items);
    const added = items.filter((item) => !item.hasAttribute('tabindex'));
    for (const item of added) item.tabIndex = 0;
    let hide: number | undefined;
    let frame = 0;
    function clearPreview() {
      cancelAnimationFrame(frame);
      preview();
    }
    function show(item?: HTMLElement) {
      clearTimeout(hide);
      if (item) setHover(item);
      else hide = window.setTimeout(() => setHover(undefined), 180);
    }
    function enter(event: Event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.matches('companion-reader')) {
        clearPreview();
        clearTimeout(hide);
        return;
      }
      const item = event.composedPath().find((node): node is HTMLElement => node instanceof HTMLElement && readable.has(node));
      if (event instanceof PointerEvent) {
        cancelAnimationFrame(frame);
        if (item && !event.buttons && event.pointerType !== 'touch') frame = requestAnimationFrame(() => preview(item, event));
        else clearPreview();
      }
      show(item);
    }
    const { signal } = events;
    document.addEventListener('pointermove', enter, { signal });
    for (const type of ['pointerleave', 'pointercancel']) document.addEventListener(type, clearPreview, { signal });
    document.addEventListener(
      'selectionchange',
      () => {
        if (!window.getSelection()?.isCollapsed) clearPreview();
      },
      { signal },
    );
    window.addEventListener('resize', clearPreview, { signal });
    window.addEventListener('scroll', clearPreview, { signal, capture: true });
    window.addEventListener('blur', clearPreview, { signal });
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
      clearPreview();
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
      <button key={index} className="paragraph" style={style} title={label} aria-label={label} onClick={() => onPlay(item)} onPointerLeave={() => setHover(undefined)}>
        {pause ? <Pause /> : <Play />}
      </button>
    );
  });
}
