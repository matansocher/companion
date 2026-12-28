import {
  ArrowLeft,
  AudioLines,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  GripVertical,
  History,
  Info,
  Keyboard,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { type MouseEvent as ReactMouseEvent, type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import daniel from './daniel.svg';
import { type Bookmark, forget, listeningClock, listeningTime, pageUrl, readHistory, remember } from './history';
import karen from './karen.svg';
import { aiVoices } from './kokoro';
import Moonbeam from './Moonbeam';
import { animated, articleBlocks, capture, clickedWord, highlights, type HighlightStyle, highlightStyles, type Passage, readHighlight, readingBlocks, selectionRange } from './page';
import ParagraphButtons from './ParagraphButtons';
import { move, placeSettings, readAnchor, restore, snap } from './position';
import { type Bindings, defaults as defaultBindings, playbackAction as matchShortcut, readBindings } from './shortcuts';
import ShortcutSettings from './ShortcutSettings';
import { control, extension, hasAI, installAI, localVoices, removeAI, setAIRate, speak, type SpeechEvent, warmAI, wordAt } from './speech';
import { type Colors, defaults, foreground, readColors, themeStyle } from './theme';

const speedRange = { min: 0.5, max: 3, step: 0.05 };
const settingsSections = ['Voice', 'Reading', 'Player'] as const;
const sample = 'By the time the train reached the coast, the fog had lifted. Beyond the glass, the sea was a sheet of silver.';
type Props = { close: () => void; request: number; range?: Range };
type Reading = { passage?: Passage; index: number; start?: number; preview?: string };

function ReadingOption({ id, label, hint, children }: { id: string; label: string; hint: string; children: ReactNode }) {
  const [dismissed, setDismissed] = useState(false);
  return (
    <div className="reading-option">
      <label htmlFor={id}>{label}</label>
      <button
        className="setting-info"
        aria-label={`About ${label}`}
        aria-describedby={`${id}-hint`}
        onPointerEnter={() => setDismissed(false)}
        onFocus={() => setDismissed(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !dismissed) {
            event.preventDefault();
            setDismissed(true);
          }
        }}
      >
        <Info size={13} />
      </button>
      <span role="tooltip" id={`${id}-hint`} hidden={dismissed}>
        {hint}
      </span>
      <span className="reading-picker">
        {children}
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </div>
  );
}

function dismissBackdrop(event: ReactMouseEvent<HTMLDialogElement>) {
  const dialog = event.currentTarget;
  if (event.target !== dialog || 'closedBy' in HTMLDialogElement.prototype) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
}

export default function App({ close, request, range }: Props) {
  const [items, setItems] = useState(readingBlocks);
  const article = useMemo(() => articleBlocks(items), [items]);
  const [selection, setSelection] = useState(range);
  const [voices, setVoices] = useState<string[]>();
  const [download, setDownload] = useState<number>();
  const [removing, setRemoving] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voice, setVoice] = useState('');
  const preferredVoice = useRef<string | undefined>(undefined);
  const [colors, setColors] = useState(defaults);
  const settings = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState<(typeof settingsSections)[number]>('Voice');
  const [detail, setDetail] = useState<'history' | 'shortcuts'>();
  const [bindings, setBindings] = useState(defaultBindings);
  const activeSection = detail ?? section;
  const [historyError, setHistoryError] = useState('');
  const [history, setHistory] = useState<Bookmark[]>();
  const [bookmark, setBookmark] = useState<Bookmark>();
  const pending = useRef<Bookmark | undefined>(undefined);
  const lastSaved = useRef<Bookmark | undefined>(undefined);
  const [clock] = useState(listeningClock);
  const [finished, setFinished] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [highlight, setHighlight] = useState<HighlightStyle>('Glide');
  const [sleep, setSleep] = useState<{ value: string; until?: number; last?: HTMLElement }>();
  const marker = useRef<HTMLDivElement>(null);
  const anchor = useRef<ReturnType<typeof readAnchor>>(undefined);
  const shade = useRef<HTMLDivElement>(null);
  const [selectionBlock, setSelectionBlock] = useState<HTMLElement>();
  const [minimize, setMinimize] = useState(true);
  const [idle, setIdle] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const hoverTimer = useRef<number | undefined>(undefined);
  const trail = useRef<{ time: number; reading: Reading }[]>([]);
  const pausedAt = useRef(0);
  const restartOnResume = useRef(false);
  const [rate, setRate] = useState(1);
  const [draftRate, setDraftRate] = useState<number>();
  const [reading, setReading] = useState<Reading>();
  const [paused, setPaused] = useState(false);
  const [manualCollapse, setCollapsed] = useState(false);
  const [following, setFollowing] = useState(true);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const marks = useRef<ReturnType<typeof highlights> | null>(null);
  const [spoken, setSpoken] = useState<Reading>();
  const drag = useRef<{ x: number; y: number } | null>(null);
  const passage = reading?.passage;
  const active = passage?.target instanceof HTMLElement ? passage.target : undefined;
  const flow = active && !article.includes(active) ? items : article;
  const position = active ? flow.indexOf(active) : -1;
  const line = reading && passage?.lines[reading.index];
  const playing = !!reading && !paused;
  const quiet = idle && playing && !!passage && !engaged;
  const collapsed = manualCollapse || (quiet && minimize);
  const speaker = reading?.preview ?? voice;
  const StatusIcon = finished ? Check : AudioLines;
  const rateForSpeech = useEffectEvent(() => rate);

  const flushBookmark = useCallback(() => {
    const entry = pending.current;
    if (!entry) return;
    const elapsed = clock.take();
    if (!elapsed && entry === lastSaved.current) return;
    lastSaved.current = entry;
    setBookmark(entry);
    void remember(entry, elapsed).catch((reason: unknown) => setError(String(reason)));
  }, [clock]);

  useEffect(() => {
    const timer = window.setInterval(flushBookmark, 2000);
    return () => {
      clearInterval(timer);
      clearTimeout(hoverTimer.current);
      flushBookmark();
    };
  }, [flushBookmark]);

  useEffect(() => {
    if (!playing || engaged) return;
    const timer = window.setTimeout(() => setIdle(true), 4500);
    return () => clearTimeout(timer);
  }, [playing, engaged]);

  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => setFinished(false), 3000);
    return () => clearTimeout(timer);
  }, [finished]);

  useEffect(() => {
    const mask = shade.current;
    if (!focusMode || !passage || !mask) return;
    const block = active ?? selectionBlock ?? passage.target;
    function fit() {
      const rect = block.getBoundingClientRect();
      Object.assign(mask!.style, { left: `${rect.left - 8}px`, top: `${rect.top - 5}px`, width: `${rect.width + 16}px`, height: `${rect.height + 10}px` });
    }
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(active ?? selectionBlock ?? document.body);
    window.addEventListener('scroll', fit, true);
    window.addEventListener('resize', fit);
    return () => {
      resize.disconnect();
      window.removeEventListener('scroll', fit, true);
      window.removeEventListener('resize', fit);
    };
  }, [focusMode, passage, active, selectionBlock]);

  function save(key: string, value: string | number) {
    if (extension) {
      chrome.storage.local.set({ [key]: value }).catch((reason: unknown) => setError(String(reason)));
    } else {
      localStorage.setItem(key, String(value));
    }
  }

  function stop(message = '') {
    clock.end();
    flushBookmark();
    pending.current = undefined;
    restartOnResume.current = false;
    setFinished(false);
    setSelectionBlock(undefined);
    trail.current = [];
    setIdle(false);
    setReading(undefined);
    setSpoken(undefined);
    setPaused(false);
    setFollowing(true);
    setError(message);
    marks.current?.clear();
  }

  const expire = useEffectEvent(() => {
    setSleep(undefined);
    stop();
  });
  useEffect(() => {
    if (!sleep?.until) return;
    const deadline = sleep.until;
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now()));
    const check = () => {
      if (Date.now() >= deadline) expire();
    };
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [sleep]);
  useEffect(() => {
    if (!passage && panel.current && !drag.current) restore(panel.current, anchor.current);
  }, [passage]);

  function locateBookmark(entry: Bookmark): Reading | undefined {
    const target = article[entry.block];
    const next = target && capture(target);
    if (!next || next.lines[entry.index]?.text.length !== entry.length || entry.start >= entry.length) return;
    return { passage: next, index: entry.index, start: entry.start };
  }

  function resume(entry: Bookmark) {
    const next = locateBookmark(entry);
    if (!next) {
      setBookmark(undefined);
      return stop('This page changed. Choose a paragraph to restart.');
    }
    stop();
    setReading(next);
  }

  // What Play would read now. Preloading uses the same choice.
  const resumable = !selection && bookmark && bookmark.percent < 100 && bookmark.url === pageUrl() ? bookmark : undefined;
  function startTarget() {
    return selection ?? article.find((item) => item.getBoundingClientRect().bottom > 0) ?? article[0];
  }

  function start(target: HTMLElement | Range) {
    const next = capture(target);
    if (!next) return stop('Choose visible text outside a form or editor.');
    stop();
    window.getSelection()?.removeAllRanges();
    setReading({ passage: next, index: 0 });
  }

  function syncPause(next: boolean) {
    if (next === paused) return;
    if (!next) {
      const elapsed = performance.now() - pausedAt.current;
      for (const point of trail.current) point.time += elapsed;
      if (restartOnResume.current) return continueFromWord();
      clock.resume();
    } else {
      pausedAt.current = performance.now();
      clock.pause();
      flushBookmark();
    }
    setIdle(false);
    setPaused(next);
  }
  const mediaPause = useEffectEvent(syncPause);
  function toggle() {
    if (reading) {
      if (!paused || !restartOnResume.current) control(paused ? 'resume' : 'pause');
      syncPause(!paused);
    } else if (resumable) {
      resume(resumable);
    } else if (selection || items.length) {
      start(startTarget());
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
        const preferences: Record<string, unknown> = extension
          ? await chrome.storage.local.get(['voice', 'speed', 'background', 'accent', 'focusMode', 'minimize', 'highlightStyle', 'karaoke', 'highlight', 'playerAnchor'])
          : localStorage;
        if (!mounted) return;
        const available = ['Karen', 'Daniel'].filter((name) => installed.includes(name));
        if (ready) available.unshift(...aiVoices);
        setVoices(available);
        preferredVoice.current = available.find((name) => name === preferences.voice);
        setVoice(preferredVoice.current ?? available[0] ?? '');
        setColors(readColors(preferences.background, preferences.accent));
        setFocusMode(preferences.focusMode === 'on');
        setHighlight(readHighlight(preferences));
        anchor.current = readAnchor(preferences.playerAnchor);
        if (panel.current && !drag.current) restore(panel.current, anchor.current);
        setMinimize(preferences.minimize !== 'off');
        const speed = Number(preferences.speed);
        if (speed >= speedRange.min && speed <= speedRange.max) setRate(Number((Math.round(speed / speedRange.step) * speedRange.step).toFixed(2)));
      } catch (reason) {
        if (mounted) setError(String(reason));
      }
    }
    const refreshVoices = () => void load();
    refreshVoices();
    void readHistory()
      .then((entries) => {
        if (!mounted) return;
        setBookmark(entries.find((entry) => entry.url === pageUrl()));
        if (entries.length > 30) return forget(entries.slice(30));
      })
      .catch((reason: unknown) => setError(String(reason)));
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
  const findWord = useEffectEvent((event: MouseEvent) => (voice && !settings.current?.open ? clickedWord(event, items) : undefined));
  const jump = useEffectEvent((next: Reading) => {
    if (!window.getSelection()?.isCollapsed) return;
    stop();
    setReading(next);
  });
  useEffect(() => {
    function restoreBindings(value: unknown) {
      try {
        setBindings(readBindings(value));
      } catch (reason) {
        setError(String(reason));
      }
    }
    if (!extension) {
      restoreBindings(localStorage.getItem('playbackShortcuts'));
      return;
    }
    let current = true;
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.playbackShortcuts) {
        current = false;
        restoreBindings(changes.playbackShortcuts.newValue);
      }
    };
    chrome.storage.local.onChanged.addListener(changed);
    void chrome.storage.local.get('playbackShortcuts').then(
      (data) => {
        if (current) restoreBindings(data.playbackShortcuts);
      },
      (reason: unknown) => setError(String(reason)),
    );
    return () => {
      current = false;
      chrome.storage.local.onChanged.removeListener(changed);
    };
  }, []);

  async function saveBindings(next: Bindings) {
    const playbackShortcuts = JSON.stringify(next);
    if (extension) await chrome.storage.local.set({ playbackShortcuts });
    else localStorage.setItem('playbackShortcuts', playbackShortcuts);
    setBindings(next);
  }

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!voice || settings.current?.open) return;
    const action = matchShortcut(event, bindings);
    if (action === 'Play or pause') {
      if (!event.repeat) toggle();
    } else if (action === 'Back 5 seconds' && trail.current.length) {
      const cutoff = (paused ? pausedAt.current : performance.now()) - 5000;
      const points = trail.current;
      while (points.length > 1 && points[points.length - 1].time > cutoff) points.pop();
      const point = points[points.length - 1];
      const delta = performance.now() - point.time;
      for (const item of points) item.time += delta;
      setReading(point.reading);
      setPaused(false);
      setFollowing(true);
    } else if (action === 'Increase speed' || action === 'Decrease speed') {
      changeRate(Math.min(3, Math.max(0.5, Number((rate + (action === 'Increase speed' ? 0.05 : -0.05)).toFixed(2)))));
    } else return;
    event.preventDefault();
  });
  useEffect(() => {
    const element = panel.current!;
    const decoration = highlights(element, marker.current!);
    marks.current = decoration;
    const events = new AbortController();
    const { signal } = events;
    let timer: number | undefined;
    function refresh() {
      decoration.clearPreview();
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
    let clickTimer: number | undefined;
    document.addEventListener(
      'click',
      (event) => {
        clearTimeout(clickTimer);
        // Give double-click word selection priority over a playback jump.
        const next = findWord(event);
        if (next) {
          clickTimer = window.setTimeout(() => {
            decoration.clearPreview();
            jump(next);
          }, 220);
        }
      },
      { signal },
    );
    window.addEventListener('keydown', (event) => shortcut(event), { signal, capture: true });
    for (const type of ['wheel', 'touchmove']) window.addEventListener(type, () => detach(), { signal, passive: true });
    window.addEventListener(
      'keydown',
      (event) => {
        if (!event.defaultPrevented && ['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(event.key)) detach();
      },
      { signal },
    );
    function fit() {
      if (!drag.current) {
        restore(element, anchor.current);
        decoration.reposition();
      }
      refresh();
    }
    const resize = new ResizeObserver(fit);
    resize.observe(element);
    const dialog = settings.current!;
    const dock = () => placeSettings(element, dialog);
    const settingsResize = new ResizeObserver(dock);
    settingsResize.observe(dialog);
    settingsResize.observe(element);
    const movement = new MutationObserver(dock);
    movement.observe(element, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', fit, { signal });
    window.addEventListener('resize', dock, { signal });
    return () => {
      events.abort();
      clearTimeout(clickTimer);
      clearTimeout(timer);
      resize.disconnect();
      settingsResize.disconnect();
      movement.disconnect();
      observer.disconnect();
      decoration.dispose();
    };
  }, []);

  useEffect(() => {
    marks.current?.configure(colors.accent, foreground(colors.accent), highlight);
  }, [colors.accent, highlight]);

  const advance = useEffectEvent(() => {
    if (reading && passage && reading.index + 1 < passage.lines.length) {
      setReading({ passage, index: reading.index + 1 });
    } else if (active && active !== sleep?.last && position >= 0 && flow[position + 1]) {
      const next = capture(flow[position + 1]);
      if (!next) return stop('This paragraph is no longer available.');
      setReading({ passage: next, index: 0 });
    } else {
      if (passage && sleep?.value === 'article') setSleep(undefined);
      if (position === article.length - 1 && flow === article && active) {
        const entry = pending.current ?? bookmark;
        if (entry && entry.url === pageUrl()) pending.current = { ...entry, percent: 100 };
      }
      stop();
      if (active) setFinished(true);
    }
  });
  const followWord = useEffectEvent((start: number, end: number) => {
    if (following) marks.current?.follow();
    if (!reading || !passage || !line) return;
    if (!active) {
      const node = passage.locate(line.offset + start, line.offset + end)?.startContainer;
      if (node && !selectionBlock?.contains(node)) setSelectionBlock(items.find((item) => item.contains(node)));
    }
    const points = trail.current;
    points.push({ time: performance.now(), reading: { passage, index: reading.index, start } });
    if (points.length > 300) points.shift();
    const url = pageUrl();
    if (!url || flow !== article || position < 0) return;
    if (!paused) clock.word();
    const fraction = (reading.index + end / line.text.length) / passage.lines.length;
    const percent = Math.min(99, Math.round(((position + fraction) / article.length) * 100));
    pending.current = { url, title: document.title.slice(0, 160) || location.hostname, block: position, index: reading.index, start, length: line.text.length, percent, updated: Date.now() };
  });
  function lookAhead(speed: number, from = reading) {
    if (!from?.passage || !aiVoices.includes(voice)) return [];
    const { target, lines } = from.passage;
    // A selection ends at its own boundary, even if more blocks follow it.
    const block = target instanceof HTMLElement ? target : undefined;
    const sequence = block && !article.includes(block) ? items : article;
    const place = block ? sequence.indexOf(block) : -1;
    const following = place >= 0 ? sequence.slice(place + 1) : [];
    // Faster speech drains the buffer sooner, so buffer by listening time: about 40 seconds at 15 characters per second.
    const budget = 600 * speed;
    const ahead: string[] = [];
    let size = 0;
    let queue = lines.slice(from.index + 1);
    for (;;) {
      for (const { text } of queue) {
        // Avoid buffering minutes of audio for unpunctuated text.
        if (text.length > 1000 || ahead.length >= 30 || (ahead.length >= 2 && size >= budget)) return ahead;
        ahead.push(text);
        size += text.length;
      }
      const next = following.shift();
      const captured = next && capture(next);
      if (!captured) return ahead;
      queue = captured.lines;
    }
  }
  const upcoming = useEffectEvent((speed: number) => lookAhead(speed));
  function findOpening() {
    let next: Reading | undefined;
    if (resumable) next = locateBookmark(resumable);
    else {
      const target = startTarget();
      if (target) next = { passage: capture(target), index: 0 };
    }
    const first = next?.passage?.lines[next.index];
    if (!first) return;
    const offset = next?.start ?? 0;
    const text = first.text.slice(offset);
    if (text.length > 1000) return;
    return { texts: [text, ...lookAhead(rate, next)], voice, source: offset ? first.text : undefined };
  }
  const preload = useEffectEvent(() => {
    // Preloading is speculative; actual playback retries and surfaces any persistent failure.
    void warmAI(findOpening()).catch((reason: unknown) => console.warn('Could not preload Kokoro:', reason));
  });
  const stopped = !reading;
  useEffect(() => {
    if (!stopped || !aiVoices.includes(voice)) return;
    // Let history load and a dragged selection settle first.
    const timer = window.setTimeout(preload, 300);
    return () => clearTimeout(timer);
  }, [stopped, voice, items, selection, bookmark]);
  const pauseAfter = useEffectEvent(() => {
    if (!reading || !passage) return 0;
    if (reading.index + 1 < passage.lines.length) return 60;
    if (!active || !flow[position + 1]) return 0;
    return active.matches('h1,h2,h3,h4,h5,h6,[role="heading"]') ? 360 : 180;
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
  const playbackError = useEffectEvent((message: string) => stop(message));
  const handoff = useEffectEvent(() => {
    if (!passage) return stop();
    restartOnResume.current = true;
    syncPause(true);
  });
  useEffect(() => {
    if (!reading || !speaker) return;
    restartOnResume.current = false;
    let live = true;
    let heard = false;
    const offset = reading.start ?? 0;
    const text = line?.text.slice(offset) ?? (aiVoices.includes(speaker) ? 'The sea was a sheet of silver.' : sample);
    marks.current?.clear();
    const onEvent = (event: SpeechEvent) => {
      if (!live) return;
      if (event.type === 'handoff') {
        live = false;
        clock.end();
        return handoff();
      }
      if (event.type === 'pause' || event.type === 'resume') return mediaPause(event.type === 'pause');
      if (event.type === 'word' && event.charIndex !== undefined) {
        const cue = aiVoices.includes(speaker) && event.length ? { start: event.charIndex, end: event.charIndex + event.length } : wordAt(text, event.charIndex, event.length);
        if (!cue) return;
        if (!heard && aiVoices.includes(speaker)) setSpoken(reading);
        heard = true;
        cue.start += offset;
        cue.end += offset;
        if (passage && line) {
          if (!marks.current?.paint(passage, line, cue)) return playbackError('The page changed. Select the text again.');
          followWord(cue.start, cue.end);
        }
      } else if (event.type === 'end') {
        live = false;
        clock.end();
        if (!heard && /[a-z]/i.test(text)) playbackError('No word timing. Try the other voice.');
        else advance();
      } else if (['error', 'cancelled', 'interrupted'].includes(event.type)) {
        live = false;
        if (event.type === 'error' && aiVoices.includes(speaker)) void checkVoiceFiles();
        playbackError(event.errorMessage || 'Playback interrupted. Press play to restart.');
      }
    };
    const speed = rateForSpeech();
    const cancel = speak(text, speaker, speed, onEvent, upcoming(speed), pauseAfter(), offset ? line?.text : undefined);
    return () => {
      clock.end();
      if (!live) return;
      live = false;
      cancel?.();
    };
  }, [reading, line, passage, speaker, clock]);

  function restart() {
    restartOnResume.current = false;
    setPaused(false);
    if (reading) setReading({ ...reading, start: 0 });
  }
  function choose(name: string) {
    clearTimeout(hoverTimer.current);
    preferredVoice.current = name;
    setVoice(name);
    save('voice', name);
    if (passage) restart();
    else if (reading?.preview !== name) {
      stop();
      setReading({ index: 0 });
    }
  }
  function continueFromWord() {
    restartOnResume.current = false;
    if (!reading) return;
    const last = trail.current.at(-1)?.reading;
    setReading(last?.passage === passage && last?.index === reading.index ? { ...last } : { ...reading });
    setPaused(false);
  }
  function changeRate(speed: number) {
    setDraftRate(undefined);
    if (speed === rate) return;
    setRate(speed);
    save('speed', speed);
    if (aiVoices.includes(speaker)) setAIRate(speed, lookAhead(speed));
    else if (paused) restartOnResume.current = true;
    else continueFromWord();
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
      setVoices((current) => [...new Set([...aiVoices, ...(current ?? [])])]);
    } catch (reason) {
      setVoiceError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDownload(undefined);
    }
  }
  const aiReady = !!voices?.includes(aiVoices[0]);
  const macVoices = voices?.filter((name) => !aiVoices.includes(name)) ?? [];
  useEffect(() => {
    if (aiReady && !reading && !preferredVoice.current) setVoice(aiVoices[0]);
  }, [aiReady, reading]);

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
        preferredVoice.current = undefined;
        save('voice', '');
      }
    } catch (reason) {
      setVoiceError(`Could not remove voices. ${String(reason)}`);
    } finally {
      setRemoving(false);
    }
  }
  function preview(name: string) {
    clearTimeout(hoverTimer.current);
    if (passage || removing || reading?.preview === name) return;
    hoverTimer.current = window.setTimeout(() => {
      stop();
      setReading({ index: 0, preview: name });
    }, 450);
  }
  function cancelPreview() {
    clearTimeout(hoverTimer.current);
    if (reading?.preview) stop();
  }
  async function showHistory() {
    setHistory(undefined);
    setHistoryError('');
    try {
      flushBookmark();
      const entries = await readHistory();
      setHistory(entries);
      setBookmark(entries.find((entry) => entry.url === pageUrl()));
    } catch (reason) {
      setHistoryError(String(reason));
    }
  }
  async function clearHistory() {
    setHistoryError('');
    try {
      await forget(history ?? []);
      clock.take();
      pending.current = undefined;
      setHistory([]);
      setBookmark(undefined);
    } catch (reason) {
      setHistoryError(String(reason));
    }
  }
  const canResume = bookmark && bookmark.percent < 100 && bookmark.url === pageUrl();
  const pageAction = canResume ? 'Resume reading' : 'Read from here';
  const idleAction = selection ? 'Read selection' : pageAction;
  const playbackAction = paused ? 'Resume' : 'Pause';
  const action = reading ? playbackAction : idleAction;
  const speed = draftRate ?? rate;
  const emptyMessage = !reading && !selection && !items.length ? 'Select text to start reading.' : '';
  const message = error || (voices?.length === 0 ? 'Open Settings to download Kokoro AI voices.' : emptyMessage);
  function voiceButton(name: string) {
    return (
      <button
        key={name}
        aria-pressed={name === voice}
        disabled={removing}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') preview(name);
        }}
        onPointerLeave={cancelPreview}
        onClick={() => choose(name)}
      >
        {aiVoices.includes(name) && <img src={name === 'Heart' ? karen : daniel} alt="" draggable={false} />}
        {name}
        {name === voice && <Check aria-hidden="true" />}
      </button>
    );
  }
  return (
    <div style={themeStyle(colors)}>
      {focusMode && passage && <div aria-hidden="true" className="shade" ref={shade} />}
      <div ref={marker} className="karaoke" hidden aria-hidden="true" />
      {voice && (
        <ParagraphButtons
          items={items}
          active={active}
          playing={playing}
          onPlay={(item) => (item === active ? toggle() : start(item))}
          onPreview={(item, event) => (item && event && !settings.current?.open ? marks.current?.preview(item, event) : marks.current?.clearPreview())}
        />
      )}
      <div
        className="player"
        data-quiet={quiet}
        role="region"
        aria-label="Companion reader"
        ref={panel}
        onPointerEnter={() => {
          setIdle(false);
          setEngaged(true);
        }}
        onPointerLeave={() => setEngaged(false)}
        onFocus={() => {
          setIdle(false);
          setEngaged(true);
        }}
        onBlur={() => setEngaged(false)}
        onMouseDown={(event) => {
          if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') close();
        }}
      >
        {!collapsed && <Moonbeam />}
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
              if (drag.current) move(panel.current!, event.clientX - drag.current.x, event.clientY - drag.current.y);
            }}
            onPointerUp={() => {
              if (!drag.current) return;
              const point = snap(panel.current!);
              anchor.current = point;
              restore(panel.current!, point);
              save('playerAnchor', `${point.x},${point.y}`);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <GripVertical size={15} />
            {playing && aiVoices.includes(speaker) && spoken !== reading ? (
              <LoaderCircle className="preparing" size={17} role="status" aria-label="Preparing speech" />
            ) : (
              <StatusIcon className="waveform" size={17} />
            )}
            <strong role="status">{finished ? 'Finished' : 'Companion'}</strong>
          </div>
          {collapsed && (
            <button className="primary" aria-label={action} onClick={toggle} disabled={!voice || (!reading && !selection && !items.length)}>
              {playing ? <Pause /> : <Play />}
            </button>
          )}
          {!collapsed && (
            <button
              title="Settings"
              aria-label="Settings"
              aria-haspopup="dialog"
              onClick={() => {
                const dialog = settings.current!;
                dialog.showModal();
                placeSettings(panel.current!, dialog);
              }}
            >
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
              aria-label="Follow"
              aria-pressed={following}
              disabled={!passage}
              title={following ? 'Stop following spoken words' : 'Return to the current word'}
              onClick={() => {
                if (!following) marks.current?.follow();
                setFollowing(!following);
              }}
            >
              <Crosshair />
            </button>
            <label>
              <input
                type="range"
                aria-label="Reading speed"
                aria-valuetext={`${speed}×`}
                {...speedRange}
                value={speed}
                onPointerDown={() => {
                  if (!aiVoices.includes(speaker)) setDraftRate(rate);
                }}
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
      <dialog
        className="settings"
        ref={settings}
        closedby="any"
        onClick={dismissBackdrop}
        aria-labelledby="settings-title"
        onClose={() => {
          cancelPreview();
          setDetail(undefined);
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="settings-title">
          <strong id="settings-title">Settings</strong>
          <button title="Close settings" aria-label="Close settings" onClick={() => settings.current?.close()}>
            <X />
          </button>
        </div>
        <div className="settings-nav" role="group" aria-label="Settings section">
          {settingsSections.map((name) => (
            <button
              key={name}
              aria-pressed={activeSection === name}
              onClick={() => {
                cancelPreview();
                setDetail(undefined);
                setSection(name);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="settings-pages">
          <section className="voice-page" inert={activeSection !== 'Voice'} aria-label="Voices">
            {!voices && 'Loading voices…'}
            {voices && (
              <div className="ai-heading">
                <AudioLines size={18} aria-hidden="true" />
                <strong>Kokoro AI</strong>
                <span>Recommended</span>
              </div>
            )}
            {voices && !aiReady && (
              <div className="ai-install">
                <p>Listen offline with Heart or Michael. Change speed without restarting the sentence.</p>
                <button disabled={download !== undefined} aria-live="polite" onClick={() => void addVoices()}>
                  {download === undefined && <Download aria-hidden="true" />}
                  {download === undefined ? 'Download voices · 94 MB' : `Downloading… ${download}%`}
                </button>
              </div>
            )}
            {aiReady && (
              <>
                <div className="voices" role="group" aria-label="Kokoro AI">
                  {aiVoices.map(voiceButton)}
                </div>
                {!aiVoices.includes(voice) ? <p>Pick a Kokoro voice to switch.</p> : !passage && <p>Hover over a voice to hear it.</p>}
              </>
            )}
            {!!macVoices.length && (
              <div className="mac-voices" role="group" aria-label="Mac voices">
                <span>Mac voices</span>
                {macVoices.map(voiceButton)}
              </div>
            )}
            {aiReady && (
              <button className="ai-remove" disabled={removing} onClick={() => void removeVoices()}>
                {removing ? 'Removing…' : 'Remove AI voices · 94 MB'}
              </button>
            )}
          </section>
          <section inert={activeSection !== 'Reading'} aria-label="Reading">
            <ReadingOption id="sleep" label="Sleep timer" hint="Stop after a set time or when the article ends. Pauses count.">
              <select
                id="sleep"
                value={sleep?.value ?? 'off'}
                onChange={({ target: { value } }) => {
                  if (value === 'off') setSleep(undefined);
                  else if (value === 'article') setSleep({ value, last: flow.at(-1) });
                  else setSleep({ value, until: Date.now() + Number(value) * 60000 });
                }}
              >
                <option value="off">Off</option>
                {[15, 30, 60].map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutes
                  </option>
                ))}
                <option value="article">End of article</option>
              </select>
            </ReadingOption>
            <ReadingOption id="highlight" label="Highlight style" hint="Choose a moving marker or a static highlight for the word being read.">
              <select
                id="highlight"
                name="highlight"
                value={highlight}
                onChange={({ target }) => {
                  const style = highlightStyles[target.selectedIndex];
                  setHighlight(style);
                  save('highlightStyle', style);
                }}
              >
                {highlightStyles.map((style) => (
                  <option key={style} data-highlight={style} data-motion={animated(style) ? style : undefined}>
                    {style}
                  </option>
                ))}
              </select>
            </ReadingOption>
            <label>
              Focus mode
              <input
                type="checkbox"
                checked={focusMode}
                onChange={({ target }) => {
                  setFocusMode(target.checked);
                  save('focusMode', target.checked ? 'on' : 'off');
                }}
              />
            </label>
            <p>Focus mode dims the page around the current paragraph.</p>
          </section>
          <section inert={activeSection !== 'Player'} aria-label="Player">
            <label>
              Auto-minimize
              <input
                type="checkbox"
                checked={minimize}
                onChange={({ target }) => {
                  setMinimize(target.checked);
                  save('minimize', target.checked ? 'on' : 'off');
                }}
              />
            </label>
            <p>Collapse the player while listening. Hover to bring it back.</p>
            {(['background', 'accent'] as const).map((key) => (
              <label key={key}>
                {key === 'background' ? 'Background' : 'Accent'}
                <input type="color" value={colors[key]} onChange={(event) => changeColors({ ...colors, [key]: event.target.value })} />
              </label>
            ))}
            <button className="reset" onClick={() => changeColors(defaults)}>
              Reset colors
            </button>
          </section>
          {detail === 'shortcuts' && <ShortcutSettings bindings={bindings} onSave={saveBindings} />}
          {detail === 'history' && (
            <section id="history" aria-labelledby="history-title">
              <strong id="history-title">Reading history</strong>
              {historyError && <p role="alert">{historyError}</p>}
              {!history && !historyError && <p role="status">Loading history…</p>}
              {history?.length === 0 && <p>{pageUrl() ? 'Pages you listen to will appear here. Selected text stays private.' : 'History is off for this page.'}</p>}
              {history?.map((entry) => (
                <a key={entry.url} className="entry" title={entry.title} href={entry.url} target="_blank" rel="noreferrer">
                  <span>{entry.title}</span>
                  {entry.listenedMs !== undefined && <small title="Time read">{listeningTime(entry.listenedMs)}</small>}
                </a>
              ))}
              {!!history?.length && (
                <button className="reset" onClick={() => void clearHistory()}>
                  Clear history
                </button>
              )}
            </section>
          )}
        </div>
        {voiceError && <div role="alert">{voiceError}</div>}
        {(
          [
            { id: 'history', label: 'Reading history', icon: History },
            { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className="settings-action"
            aria-expanded={detail === id}
            aria-controls={id}
            onClick={() => {
              cancelPreview();
              setDetail(detail === id ? undefined : id);
              if (id === 'history' && detail !== id) void showHistory();
            }}
          >
            {detail === id ? <ArrowLeft /> : <Icon />}
            {detail === id ? `Back to ${section}` : label}
          </button>
        ))}
      </dialog>
    </div>
  );
}
