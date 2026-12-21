import { AudioLines, ChevronDown, ChevronUp, Crosshair, GripVertical, Pause, Play, RotateCcw, SkipBack, SkipForward, Square, X } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { capture, highlights, paragraphs, type Passage, selectionRange } from './page';
import ParagraphButtons from './ParagraphButtons';
import { control, extension, localVoices, speak, wordAt } from './speech';

const rates = [0.75, 1, 1.25, 1.5, 1.75, 2];
const sample = 'By the time the train reached the coast, the fog had lifted. Beyond the glass, the sea was a sheet of silver.';
type Props = { close: () => void; request: number; range?: Range };
type Reading = { passage?: Passage; index: number };

function save(key: string, value: string | number) {
  if (extension) return chrome.storage.local.set({ [key]: value });
  localStorage.setItem(key, String(value));
}

function clamp(element: HTMLElement, x: number, y: number) {
  element.style.left = `${Math.max(8, Math.min(x, innerWidth - element.offsetWidth - 8))}px`;
  element.style.top = `${Math.max(8, Math.min(y, innerHeight - element.offsetHeight - 8))}px`;
}

export default function App({ close, request, range }: Props) {
  const [items, setItems] = useState(paragraphs);
  const [selection, setSelection] = useState(range);
  const [voices, setVoices] = useState<string[]>();
  const [voice, setVoice] = useState('');
  const [rate, setRate] = useState(1);
  const [reading, setReading] = useState<Reading>();
  const [paused, setPaused] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [following, setFollowing] = useState(true);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const marks = useRef<ReturnType<typeof highlights> | null>(null);
  const progress = useRef<HTMLProgressElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const passage = reading?.passage;
  const active = passage?.target instanceof HTMLElement ? passage.target : undefined;
  const position = active ? items.indexOf(active) : -1;
  const line = reading && passage?.lines[reading.index];
  const playing = !!reading && !paused;

  function stop(message = '') {
    setReading(undefined);
    setPaused(false);
    setFollowing(true);
    setError(message);
    marks.current?.clear();
  }

  function start(target: HTMLElement | Range) {
    const next = capture(target);
    if (!next) return stop('Choose visible text outside a form or editor.');
    stop();
    window.getSelection()?.removeAllRanges();
    setReading({ passage: next, index: 0 });
  }

  function toggle() {
    if (reading) {
      control(paused ? 'resume' : 'pause');
      setPaused(!paused);
    } else if (selection || items.length) {
      start(selection ?? items.find((item) => item.getBoundingClientRect().bottom > 0) ?? items[0]);
    }
  }

  const receiveSelection = useEffectEvent(() => {
    setCollapsed(false);
    if (range) start(range);
    else stop('Select some text on this page first.');
  });
  useEffect(() => {
    if (request) receiveSelection();
  }, [request]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const installed = await localVoices();
        const preferences = extension ? await chrome.storage.local.get(['voice', 'speed']) : localStorage;
        if (!mounted) return;
        const available = ['Karen', 'Daniel'].filter((name) => installed.includes(name));
        setVoices(available);
        setVoice(available.includes(preferences.voice) ? preferences.voice : (available[0] ?? ''));
        const speed = Number(preferences.speed);
        if (rates.includes(speed)) setRate(speed);
      } catch (reason) {
        if (mounted) setError(String(reason));
      }
    }
    load();
    if (!extension) speechSynthesis.addEventListener('voiceschanged', load);
    return () => {
      mounted = false;
      speechSynthesis.removeEventListener('voiceschanged', load);
    };
  }, []);

  const checkSource = useEffectEvent(() => {
    if (line && !passage?.locate(line.offset, line.offset + line.text.length)) stop('The page changed. Choose a paragraph to restart.');
  });
  const detach = useEffectEvent(() => {
    if (passage) setFollowing(false);
  });
  useEffect(() => {
    const element = panel.current!;
    const decoration = highlights(element);
    marks.current = decoration;
    const events = new AbortController();
    const { signal } = events;
    let timer: number | undefined;
    function refresh() {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        checkSource();
        const next = paragraphs();
        setItems((old) => (old.length === next.length && old.every((item, i) => item === next[i]) ? old : next));
      }, 120);
    }
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'aria-hidden', 'class', 'style'] });
    document.addEventListener('selectionchange', () => setSelection(selectionRange()), { signal });
    for (const type of ['wheel', 'touchmove']) window.addEventListener(type, () => detach(), { signal, passive: true });
    window.addEventListener(
      'keydown',
      (event) => {
        if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(event.key)) detach();
      },
      { signal },
    );
    function fit() {
      if (element.style.top) clamp(element, element.offsetLeft, element.offsetTop);
      refresh();
    }
    const resize = new ResizeObserver(fit);
    resize.observe(element);
    window.addEventListener('resize', fit, { signal });
    return () => {
      events.abort();
      clearTimeout(timer);
      resize.disconnect();
      observer.disconnect();
      decoration.dispose();
    };
  }, []);

  const advance = useEffectEvent(() => {
    if (reading && passage && reading.index + 1 < passage.lines.length) {
      setReading({ passage, index: reading.index + 1 });
    } else if (active && position >= 0 && items[position + 1]) {
      const next = capture(items[position + 1]);
      if (!next) return stop('This paragraph is no longer available.');
      setReading({ passage: next, index: 0 });
    } else stop();
  });
  const followWord = useEffectEvent(() => {
    if (following) marks.current?.follow();
  });
  useEffect(() => {
    if (!reading || !voice) return;
    let live = true;
    let heard = false;
    const text = line?.text ?? sample;
    if (progress.current) progress.current.value = reading.index / (passage?.lines.length ?? 1);
    marks.current?.clear();
    const cancel = speak(text, voice, rate, (event) => {
      if (!live) return;
      if (event.type === 'word' && event.charIndex !== undefined) {
        const cue = wordAt(text, event.charIndex, event.length);
        if (!cue) return;
        heard = true;
        if (progress.current) progress.current.value = (reading.index + cue.end / text.length) / (passage?.lines.length ?? 1);
        if (passage && line) {
          if (!marks.current?.paint(passage, line, cue)) return stop('The page changed. Select the text again.');
          followWord();
        }
      } else if (event.type === 'end') {
        live = false;
        if (!heard && /[a-z]/i.test(text)) stop('No word timing. Try the other voice.');
        else advance();
      } else if (['error', 'cancelled', 'interrupted'].includes(event.type)) {
        live = false;
        stop(event.errorMessage || 'Playback interrupted. Press play to restart.');
      }
    });
    return () => {
      if (!live) return;
      live = false;
      cancel?.();
    };
  }, [reading, line, passage, voice, rate]);

  function restart() {
    setPaused(false);
    if (reading) setReading({ ...reading });
  }
  function choose(name: string) {
    setVoice(name);
    save('voice', name);
    if (passage) restart();
    else {
      stop();
      setReading({ index: 0 });
    }
  }
  let title = selection ? 'Read selection' : 'Read from here';
  if (reading) {
    title = passage ? 'Selected text' : `${voice} preview`;
    if (active) title = `Paragraph ${position + 1} of ${items.length}`;
  }
  const detail = reading && passage ? `Sentence ${reading.index + 1} of ${passage.lines.length}` : !reading && !selection && `${items.length} ${items.length === 1 ? 'paragraph' : 'paragraphs'}`;
  const action = reading ? (paused ? 'Resume' : 'Pause') : title;
  const message = error || (voices?.length === 0 ? 'Install Karen or Daniel in macOS Accessibility settings.' : !reading && !selection && !items.length ? 'Select text to start reading.' : '');
  return (
    <>
      {voice && <ParagraphButtons items={items} active={active} playing={playing} onPlay={(item) => (item === active ? toggle() : start(item))} />}
      <div
        className="player"
        role="region"
        aria-label="Companion reader"
        ref={panel}
        onMouseDown={(event) => {
          if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') close();
        }}
      >
        <header>
          <div
            className="handle"
            title="Drag to move"
            onPointerDown={(event) => {
              const rect = panel.current!.getBoundingClientRect();
              drag.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (drag.current) clamp(panel.current!, event.clientX - drag.current.x, event.clientY - drag.current.y);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <GripVertical size={15} />
            <AudioLines size={20} />
            <strong>Companion</strong>
          </div>
          {collapsed && (
            <button className="primary" aria-label={action} onClick={toggle} disabled={!voice || (!reading && !selection && !items.length)}>
              {playing ? <Pause /> : <Play />}
            </button>
          )}
          <button title={collapsed ? 'Expand' : 'Minimize'} aria-label={collapsed ? 'Expand' : 'Minimize'} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <ChevronUp /> : <ChevronDown />}
          </button>
          <button title="Close reader" aria-label="Close reader" onClick={close}>
            <X />
          </button>
        </header>
        <div hidden={collapsed}>
          <div className="status" aria-live="polite">
            <span>
              {paused ? 'Paused · ' : ''}
              {title}
            </span>
            {!following ? (
              <button
                className="follow"
                onClick={() => {
                  setFollowing(true);
                  marks.current?.follow();
                }}
              >
                <Crosshair size={14} /> Follow
              </button>
            ) : (
              <span>{detail}</span>
            )}
          </div>
          {reading && <progress ref={progress} aria-label="Passage progress" max={1} />}
          <div className="transport">
            <button aria-label="Previous paragraph" title="Previous paragraph" disabled={position <= 0} onClick={() => start(items[position - 1])}>
              <SkipBack />
            </button>
            <button aria-label="Replay sentence" title="Replay sentence" disabled={!reading} onClick={restart}>
              <RotateCcw />
            </button>
            <button className="primary" title={action} aria-label={action} onClick={toggle} disabled={!voice || (!reading && !selection && !items.length)}>
              {playing ? <Pause /> : <Play />}
            </button>
            <button aria-label="Stop" title="Stop" disabled={!reading} onClick={() => stop()}>
              <Square />
            </button>
            <button aria-label="Next paragraph" title="Next paragraph" disabled={position < 0 || !items[position + 1]} onClick={() => start(items[position + 1])}>
              <SkipForward />
            </button>
          </div>
          <footer>
            <div className="voices" role="group" aria-label="English voices">
              {voices?.map((name) => (
                <button key={name} aria-pressed={name === voice} onClick={() => choose(name)}>
                  {name}
                </button>
              ))}
              {!voices && 'Loading voices…'}
            </div>
            <label>
              <select
                aria-label="Reading speed"
                value={rate}
                onChange={(event) => {
                  const speed = Number(event.target.value);
                  setRate(speed);
                  save('speed', speed);
                  restart();
                }}
              >
                {rates.map((speed) => (
                  <option value={speed} key={speed}>
                    {speed}×
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </label>
          </footer>
        </div>
        {message && <div role="alert">{message}</div>}
      </div>
    </>
  );
}
