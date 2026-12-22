import { AudioLines, Check, ChevronDown, ChevronUp, Crosshair, GripVertical, Pause, Play, RotateCcw, Settings, Square, X } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import daniel from './daniel.svg';
import karen from './karen.svg';
import { aiVoices } from './kokoro';
import { capture, highlights, type Passage, readingBlocks, selectionRange } from './page';
import ParagraphButtons from './ParagraphButtons';
import { control, extension, hasAI, installAI, localVoices, removeAI, speak, wordAt } from './speech';
import { type Colors, defaults, foreground, readColors, themeStyle } from './theme';

const speedRange = { min: 0.5, max: 3, step: 0.05 };
const sample = 'By the time the train reached the coast, the fog had lifted. Beyond the glass, the sea was a sheet of silver.';
type Props = { close: () => void; request: number; range?: Range };
type Reading = { passage?: Passage; index: number };

function clamp(element: HTMLElement, x: number, y: number) {
  element.style.left = `${Math.max(8, Math.min(x, innerWidth - element.offsetWidth - 8))}px`;
  element.style.top = `${Math.max(8, Math.min(y, innerHeight - element.offsetHeight - 8))}px`;
}

export default function App({ close, request, range }: Props) {
  const [items, setItems] = useState(readingBlocks);
  const [selection, setSelection] = useState(range);
  const [voices, setVoices] = useState<string[]>();
  const [download, setDownload] = useState<number>();
  const [removing, setRemoving] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voice, setVoice] = useState('');
  const [colors, setColors] = useState(defaults);
  const settings = useRef<HTMLDialogElement>(null);
  const [rate, setRate] = useState(1);
  const [draftRate, setDraftRate] = useState<number>();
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

  function save(key: string, value: string | number) {
    if (extension) {
      chrome.storage.local.set({ [key]: value }).catch((reason: unknown) => setError(String(reason)));
    } else {
      localStorage.setItem(key, String(value));
    }
  }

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
        const [installed, ready] = await Promise.all([localVoices(), hasAI()]);
        const preferences: Record<string, unknown> = extension ? await chrome.storage.local.get(['voice', 'speed', 'background', 'accent']) : localStorage;
        if (!mounted) return;
        const available = ['Karen', 'Daniel'].filter((name) => installed.includes(name));
        if (ready) available.push(...aiVoices);
        setVoices(available);
        setVoice(available.find((name) => name === preferences.voice) ?? available[0] ?? '');
        setColors(readColors(preferences.background, preferences.accent));
        const speed = Number(preferences.speed);
        if (speed >= speedRange.min && speed <= speedRange.max) setRate(Number((Math.round(speed / speedRange.step) * speedRange.step).toFixed(2)));
      } catch (reason) {
        if (mounted) setError(String(reason));
      }
    }
    const refreshVoices = () => void load();
    refreshVoices();
    if (!extension) speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    return () => {
      mounted = false;
      if (!extension) speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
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
        const next = readingBlocks();
        setItems((old) => (old.length === next.length && old.every((item, i) => item === next[i]) ? old : next));
      }, 120);
    }
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'aria-hidden', 'class', 'style', 'open', 'role', 'inert', 'contenteditable'],
    });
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

  useEffect(() => {
    marks.current?.setAccent(colors.accent, foreground(colors.accent));
  }, [colors.accent]);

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
  const upcoming = useEffectEvent(() => {
    if (!reading || !passage || !aiVoices.includes(voice)) return [];
    const lines = passage.lines.slice(reading.index + 1, reading.index + 3);
    // A selection ends at its own boundary, even if more blocks follow it.
    for (let i = position + 1; position >= 0 && lines.length < 2 && i < items.length; i++) {
      const next = capture(items[i]);
      if (!next) break;
      lines.push(...next.lines.slice(0, 2 - lines.length));
    }
    const ahead: string[] = [];
    for (const { text } of lines) {
      // Avoid buffering minutes of audio for unpunctuated text.
      if (text.length > 1000) break;
      ahead.push(text);
    }
    return ahead;
  });
  const checkVoiceFiles = useEffectEvent(async () => {
    try {
      if (!(await hasAI())) {
        const remaining = voices?.filter((name) => !aiVoices.includes(name)) ?? [];
        setVoices(remaining);
        setVoice((current) => (aiVoices.includes(current) ? (remaining[0] ?? '') : current));
      }
    } catch (reason) {
      setError(String(reason));
    }
  });
  useEffect(() => {
    if (!reading || !voice) return;
    let live = true;
    let heard = false;
    const text = line?.text ?? (aiVoices.includes(voice) ? 'The sea was a sheet of silver.' : sample);
    if (progress.current) {
      if (aiVoices.includes(voice)) progress.current.removeAttribute('value');
      else progress.current.value = reading.index / (passage?.lines.length ?? 1);
    }
    marks.current?.clear();
    const onEvent = (event: chrome.tts.TtsEvent) => {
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
        if (event.type === 'error' && aiVoices.includes(voice)) void checkVoiceFiles();
        stop(event.errorMessage || 'Playback interrupted. Press play to restart.');
      }
    };
    const cancel = speak(text, voice, rate, onEvent, upcoming());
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
  function changeRate(speed: number) {
    setDraftRate(undefined);
    if (speed === rate) return;
    setRate(speed);
    save('speed', speed);
    restart();
  }
  function changeColors(next: Colors) {
    setColors(next);
    for (const key of ['background', 'accent'] as const) {
      if (colors[key] !== next[key]) save(key, next[key]);
    }
  }
  async function addVoices() {
    setVoiceError('');
    setDownload(0);
    try {
      await installAI(setDownload);
      setError('');
      setVoices((current) => [...new Set([...(current ?? []), ...aiVoices])]);
      if (!voice) setVoice(aiVoices[0]);
    } catch (reason) {
      setVoiceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDownload(undefined);
    }
  }
  async function removeVoices() {
    setVoiceError('');
    setRemoving(true);
    if (aiVoices.includes(voice)) stop();
    try {
      await removeAI();
      const remaining = voices?.filter((name) => !aiVoices.includes(name)) ?? [];
      setVoices(remaining);
      if (aiVoices.includes(voice)) {
        const fallback = remaining[0] ?? '';
        setVoice(fallback);
        save('voice', fallback);
      }
    } catch (reason) {
      setVoiceError(`Could not remove voices. ${String(reason)}`);
    } finally {
      setRemoving(false);
    }
  }
  const idleAction = selection ? 'Read selection' : 'Read from here';
  const playbackAction = paused ? 'Resume' : 'Pause';
  const action = reading ? playbackAction : idleAction;
  const speed = draftRate ?? rate;
  const emptyMessage = !reading && !selection && !items.length ? 'Select text to start reading.' : '';
  const message = error || (voices?.length === 0 ? 'Open Settings to download AI voices or install Karen or Daniel on your Mac.' : emptyMessage);
  return (
    <div style={themeStyle(colors)}>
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
          {!collapsed && (
            <button title="Settings" aria-label="Settings" aria-haspopup="dialog" onClick={() => settings.current?.showModal()}>
              <Settings />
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
          {reading && <progress ref={progress} aria-label="Passage progress" max={1} />}
          {reading && !paused && aiVoices.includes(voice) && (
            <div className="preparing" role="status">
              Preparing speech…
            </div>
          )}
          <div className="transport">
            <button aria-label="Replay sentence" title="Replay sentence" disabled={!reading} onClick={restart}>
              <RotateCcw />
            </button>
            <button className="primary" title={action} aria-label={action} onClick={toggle} disabled={!voice || (!reading && !selection && !items.length)}>
              {playing ? <Pause /> : <Play />}
            </button>
            <button aria-label="Stop" title="Stop" disabled={!reading} onClick={() => stop()}>
              <Square />
            </button>
          </div>
          <footer>
            <button
              className="follow"
              aria-pressed={following}
              disabled={!passage}
              title={following ? 'Stop following spoken words' : 'Return to the current word'}
              onClick={() => {
                if (!following) marks.current?.follow();
                setFollowing(!following);
              }}
            >
              <Crosshair /> Follow
            </button>
            <label>
              <input
                type="range"
                aria-label="Reading speed"
                aria-valuetext={`${speed}×`}
                {...speedRange}
                value={speed}
                onPointerDown={() => setDraftRate(rate)}
                onChange={(event) => (draftRate === undefined ? changeRate : setDraftRate)(event.target.valueAsNumber)}
                onPointerUp={(event) => changeRate(event.currentTarget.valueAsNumber)}
                onPointerCancel={() => setDraftRate(undefined)}
              />
              <output>{speed}×</output>
            </label>
          </footer>
        </div>
        {message && <div role="alert">{message}</div>}
      </div>
      <dialog ref={settings} aria-labelledby="settings-title" onKeyDown={(event) => event.stopPropagation()}>
        <div className="settings-title">
          <strong id="settings-title">Settings</strong>
          <button title="Close settings" aria-label="Close settings" onClick={() => settings.current?.close()}>
            <X />
          </button>
        </div>
        {!voices && 'Loading voices…'}
        {['Mac voices', 'Kokoro AI'].map((group) => {
          const names = voices?.filter((name) => aiVoices.includes(name) === (group === 'Kokoro AI'));
          if (!names?.length) return null;
          return (
            <div key={group} className="voices" role="group" aria-label={group}>
              <span>{group}</span>
              {names.map((name) => (
                <button key={name} title={name} aria-label={name} aria-pressed={name === voice} disabled={removing} onClick={() => choose(name)}>
                  <img src={name === 'Karen' || name === 'Heart' ? karen : daniel} alt="" draggable={false} />
                  {name === voice && <Check size={12} />}
                </button>
              ))}
            </div>
          );
        })}
        {voices?.includes(aiVoices[0]) && (
          <div className="ai-storage">
            <span>~94 MB</span>
            <button disabled={removing} onClick={() => void removeVoices()}>
              {removing ? 'Removing…' : 'Remove AI voices'}
            </button>
          </div>
        )}
        {voices && !voices.includes(aiVoices[0]) && (
          <div className="ai-install">
            <strong>Kokoro AI</strong>
            <span>Two English voices. Works offline.</span>
            <button disabled={download !== undefined} aria-live="polite" onClick={() => void addVoices()}>
              {download === undefined ? 'Download voices · 94 MB' : `Downloading… ${download}%`}
            </button>
          </div>
        )}
        {voiceError && <div role="alert">{voiceError}</div>}
        {(['background', 'accent'] as const).map((key) => (
          <label key={key}>
            {key === 'background' ? 'Background' : 'Accent'}
            <input type="color" value={colors[key]} onChange={(event) => changeColors({ ...colors, [key]: event.target.value })} />
          </label>
        ))}
        <button className="reset" onClick={() => changeColors(defaults)}>
          Reset colors
        </button>
      </dialog>
    </div>
  );
}
