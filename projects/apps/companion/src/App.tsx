import { AudioLines, Check, Pause, Play, RotateCcw, ScanLine, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { control, extension, localVoices, type Sentence, speak, splitText, type Word, wordAt } from './speech';

const sample = 'By the time the train reached the coast, the fog had lifted. Beyond the glass, the sea was a sheet of silver.';
const sampleLines = splitText(sample);
const rates = [0.75, 1, 1.25, 1.5, 1.75, 2];

type Request = { type: string; windowId: number; tabId: number; documentId: string; id?: string; error?: string };

function App() {
  const [voices, setVoices] = useState<string[]>();
  const [preferred, setPreferred] = useState(() => localStorage.getItem('voice'));
  const [rate, setRate] = useState(() => Number(localStorage.getItem('speed')) || 1);
  const [lines, setLines] = useState<Sentence[]>([]);
  const [index, setIndex] = useState(0);
  const [word, setWord] = useState<Word>();
  const [paused, setPaused] = useState(false);
  const [following, setFollowing] = useState(true);
  const [error, setError] = useState('');
  const [replay, setReplay] = useState(0);
  const source = useRef<chrome.runtime.Port | null>(null);
  const current = useRef<HTMLElement>(null);
  const line = lines[index];
  const voice = voices?.find((name) => name === preferred) ?? voices?.find((name) => name.startsWith('Samantha')) ?? voices?.[0];

  function stop(message = '') {
    source.current?.disconnect();
    source.current = null;
    setLines([]);
    setIndex(0);
    setWord(undefined);
    setFollowing(true);
    setPaused(false);
    setError(message);
  }

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const names = await localVoices();
        if (active) setVoices([...new Set(names)]);
      } catch (e) {
        if (active) setError(String(e));
      }
    }
    refresh();
    speechSynthesis.addEventListener('voiceschanged', refresh);
    function receive(request: Request, sender: chrome.runtime.MessageSender, reply: (ok: boolean) => void) {
      if (sender.id !== chrome.runtime.id || request.type !== 'read-selection' || request.windowId !== windowId) return;
      reply(true);
      stop(request.error);
      if (!request.id) return;
      const port = chrome.tabs.connect(request.tabId, { documentId: request.documentId, name: request.id });
      source.current = port;
      port.onDisconnect.addListener(() => {
        const reason = chrome.runtime.lastError?.message;
        if (source.current === port) stop(reason || 'The page changed. Select the text again.');
      });
      port.onMessage.addListener((message) => {
        if (source.current !== port) return;
        if (message.text) setLines(splitText(message.text));
        if (message.following === false) setFollowing(false);
      });
    }
    let windowId: number | undefined;
    if (extension) {
      chrome.windows.getCurrent().then((win) => {
        windowId = win.id;
        if (active) chrome.runtime.onMessage.addListener(receive);
      });
    }
    return () => {
      active = false;
      speechSynthesis.removeEventListener('voiceschanged', refresh);
      if (extension) chrome.runtime.onMessage.removeListener(receive);
      source.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!line || !voice) return;
    const port = source.current;
    let active = true;
    let heardWord = false;
    function cancel() {
      if (active) control('stop');
    }
    window.addEventListener('pagehide', cancel);
    speak(line.text, voice, rate, (event) => {
      if (!active || source.current !== port) return;
      if (event.type === 'word' && event.charIndex !== undefined) {
        const cue = wordAt(line.text, event.charIndex, event.length);
        if (!cue) return;
        heardWord = true;
        setWord(cue);
        port?.postMessage({ lineStart: line.offset, lineEnd: line.offset + line.text.length, start: line.offset + cue.start, end: line.offset + cue.end });
      } else if (event.type === 'end') {
        active = false;
        if (!heardWord && /[a-z]/i.test(line.text)) stop('This voice did not report words. Choose another English voice.');
        else if (index + 1 === lines.length) stop();
        else {
          setWord(undefined);
          setIndex(index + 1);
        }
      } else if (['error', 'cancelled', 'interrupted'].includes(event.type)) {
        active = false;
        stop(event.errorMessage || 'Playback interrupted. Select text to restart.');
      }
    });
    return () => {
      window.removeEventListener('pagehide', cancel);
      const playing = active;
      active = false;
      if (playing) control('stop');
    };
  }, [line, index, lines.length, voice, rate, replay]);

  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [word]);

  function restart() {
    setWord(undefined);
    setPaused(false);
    setReplay((count) => count + 1);
  }

  function toggle() {
    if (!line) {
      setError('');
      setLines(sampleLines);
    } else {
      control(paused ? 'resume' : 'pause');
      setPaused(!paused);
    }
  }

  const sampling = lines === sampleLines;
  function chooseVoice(name: string) {
    setPreferred(name);
    localStorage.setItem('voice', name);
    if (!line || sampling) {
      setError('');
      setIndex(0);
      setLines(sampleLines);
    }
    restart();
  }

  const action = !line ? 'Play sample' : paused ? 'Resume' : 'Pause';
  const text = sampling ? sample : line?.text ?? sample;
  const highlight = sampling && word ? { start: line.offset + word.start, end: line.offset + word.end } : line ? word : wordAt(sample, sample.indexOf('coast'));
  return (
    <main className="mx-auto flex min-h-full max-w-lg flex-col px-6 py-6">
      <header className="flex items-center gap-2 font-semibold">
        <AudioLines className="text-amber-200" aria-hidden /> Companion
        <span className="ml-auto text-xs font-normal text-slate-300">On this Mac</span>
      </header>
      <section className="my-auto py-5">
        <h1 className="text-2xl font-semibold tracking-tight">{line ? (paused ? 'Paused' : 'Reading aloud') : 'Read along'}</h1>
        <p className="mt-2 text-slate-300">
          {line && !sampling ? (
            `Sentence ${index + 1} of ${lines.length}`
          ) : (
            <>
              Select text on a page, then right-click <strong>Read with Companion</strong> or press <kbd>⌥ ⇧ R</kbd>.
            </>
          )}
        </p>
        <div className="passage my-5" dir="auto">
          {highlight ? (
            <>
              {text.slice(0, highlight.start)}
              <mark ref={current}>{text.slice(highlight.start, highlight.end)}</mark>
              {text.slice(highlight.end)}
            </>
          ) : (
            text
          )}
        </div>
        <div className="flex items-center justify-center gap-4">
          {line && (
            <button aria-label="Replay sentence" title="Replay sentence" onClick={restart}>
              <RotateCcw />
            </button>
          )}
          <button className="primary" aria-label={action} title={action} onClick={toggle} disabled={!voice}>
            {line && !paused ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            {!line && action}
          </button>
          {line && (
            <button aria-label="Stop" title="Stop" onClick={() => stop()}>
              <Square fill="currentColor" size={18} />
            </button>
          )}
        </div>
        {!following && (
          <button
            className="mx-auto mt-3"
            onClick={() => {
              source.current?.postMessage({ follow: true });
              setFollowing(true);
            }}
          >
            <ScanLine size={18} /> Follow again
          </button>
        )}
        <div role="alert" className="mt-4 text-amber-200">
          {error || (voices?.length === 0 && 'No compatible local voice. Install an English voice in Mac Accessibility settings, then reopen Companion.')}
        </div>
      </section>
      <footer className="grid grid-cols-[1fr_auto] items-center gap-3 border-t border-slate-700 pt-4">
        <h2 className="font-semibold">{line && !sampling ? 'English voices' : 'Try a voice'}</h2>
        <label className="flex items-center gap-2">
          Speed
          <select
            value={rate}
            onChange={(e) => {
              setRate(Number(e.target.value));
              localStorage.setItem('speed', e.target.value);
              restart();
            }}
          >
            {rates.map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="English voices" className="voices col-span-full grid max-h-[30vh] grid-cols-2 gap-1 overflow-y-auto p-1">
          {!voices && 'Loading voices…'}
          {voices?.map((name) => (
            <button key={name} aria-pressed={voice === name} onClick={() => chooseVoice(name)}>
              {voice === name ? <Check size={16} aria-hidden /> : <Play size={14} aria-hidden />}
              {name}
            </button>
          ))}
        </div>
      </footer>
    </main>
  );
}

export default App;
