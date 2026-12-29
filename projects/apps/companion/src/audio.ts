import { type Cue, download, type Result } from './kokoro.ts';

function createWorker() {
  const worker = new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = (event) => {
    const errorMessage = event.message || 'Kokoro failed to start.';
    active?.stop({ type: 'error', errorMessage });
    unloadAI(errorMessage);
  };
  worker.onmessage = ({ data }: MessageEvent<(Result | { ready: true }) & { id: number }>) => {
    const warm = warming.get(data.id);
    if (warm) {
      warming.delete(data.id);
      if ('error' in data) warm.reject(new Error(data.error));
      else warm.resolve();
      return;
    }
    if (data.id !== revision || 'ready' in data) return;
    // A speculative failure must not reach playback, which retries from scratch.
    if (preloaded && 'error' in data) return discard(worker);
    const entry = buffer.find((item) => !item.finished);
    if (!entry) return;
    if ('samples' in data) entry.chunks.push({ samples: toPcm(data.samples), cues: data.cues });
    else {
      entry.finished = true;
      if ('error' in data) entry.error = data.error;
    }
    if (entry === buffer[0]) active?.next();
  };
  return worker;
}

// Playback uses 16-bit audio, so keep only that: half the size of the model's output.
function toPcm(samples: Float32Array) {
  const pcm = new Int16Array(samples.length);
  samples.forEach((value, i) => (pcm[i] = Math.max(-1, Math.min(1, value)) * 32767));
  return pcm;
}

// HTMLAudioElement preserves pitch when playback speed changes.
function audioUrl(pcm: PcmChunk['samples']) {
  const header = new DataView(new ArrayBuffer(44));
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, pcm.byteLength + 36, true);
  header.setUint32(8, 0x57415645); // WAVE
  header.setUint32(12, 0x666d7420); // fmt
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, 24000, true);
  header.setUint32(28, 48000, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(36, 0x64617461); // data
  header.setUint32(40, pcm.byteLength, true);
  return URL.createObjectURL(new Blob([header, pcm], { type: 'audio/wav' }));
}

let engine: Worker | undefined;
let requestId = 0;
let revision = 0;
const warming = new Map<number, { resolve: () => void; reject: (error: Error) => void }>();
let active: ReturnType<typeof playback> | undefined;
type PcmChunk = { samples: Int16Array<ArrayBuffer>; cues: Cue[] };
type SentenceAudio = { text: string; voice: string; chunks: PcmChunk[]; finished: boolean; error?: string; source?: string; skipCache?: boolean };
const buffer: SentenceAudio[] = [];
// The buffer holds an opening that nobody has played yet.
let preloaded = false;
// Generated sentences for replay, most recently used first. About 35 minutes of speech.
const recent: SentenceAudio[] = [];
const maxReplayBytes = 100 * 1024 * 1024;
// Unpunctuated pages can produce one huge sentence. Stream it instead of keeping it.
const maxSentenceBytes = 8 * 1024 * 1024;
let replayExpiry: number | undefined;
function audioBytes(sentence: SentenceAudio) {
  return sentence.chunks.reduce((total, chunk) => total + chunk.samples.byteLength, 0);
}

// Free the replay audio after 10 minutes without playback.
function expireReplay() {
  clearTimeout(replayExpiry);
  replayExpiry = window.setTimeout(() => {
    recent.length = 0;
  }, 10 * 60000);
}

function remember(sentence: SentenceAudio) {
  if (sentence.skipCache || !sentence.finished || sentence.error !== undefined || !sentence.chunks.length || audioBytes(sentence) > maxSentenceBytes) return;
  const previous = recent.findIndex((entry) => entry.text === sentence.text && entry.voice === sentence.voice);
  if (previous >= 0) recent.splice(previous, 1);
  recent.unshift(sentence);
  while (recent.reduce((total, entry) => total + audioBytes(entry), 0) > maxReplayBytes) recent.pop();
  expireReplay();
}

// Keep sentences that were generated but not reached, so skipping back and forth reuses them.
function clearBuffer() {
  for (const entry of buffer.splice(0).reverse()) remember(entry);
}

function queuedSentence(text: string, voice: string, source = text): SentenceAudio {
  const cached = recent.find((entry) => entry.voice === voice && (entry.text === text || (entry.source === source && entry.text.endsWith(text))));
  if (cached) {
    const offset = cached.text.length - text.length;
    if (!offset) return cached;
    for (const [index, chunk] of cached.chunks.entries()) {
      const cue = chunk.cues.find((word) => word.charIndex === offset);
      if (!cue) continue;
      // The reader adds the starting offset back when painting each word.
      const chunks = cached.chunks.slice(index).map(({ samples, cues }, i) => {
        const skip = i === 0 ? Math.floor(cue.time * 24000) : 0;
        return {
          samples: samples.subarray(skip),
          cues: cues.filter((word) => word.charIndex >= offset).map((word) => ({ ...word, charIndex: word.charIndex - offset, time: Math.max(0, word.time - skip / 24000) })),
        };
      });
      return { text, voice, chunks, finished: true, skipCache: true };
    }
  }
  return { text, voice, source, chunks: [], finished: false };
}
let expiry: number | undefined;
let handoff: { media: NonNullable<ReturnType<typeof mediaControls>>; paused: boolean } | undefined;

export type Opening = { texts: string[]; voice: string; source?: string };

// Fill the playback buffer before Play, so playAI continues from it like a sentence transition.
function preload(worker: Worker, { texts, voice, source }: Opening) {
  // Never take the buffer from a reader that is playing, paused or between sentences.
  if (active || (buffer.length && !preloaded)) return;
  clearTimeout(expiry);
  expiry = window.setTimeout(() => {
    // Nobody played this opening, so don't keep it for replay.
    buffer.length = 0;
    discard(worker);
  }, 5 * 60000);
  if (buffer.length === texts.length && buffer.every((entry, i) => entry.voice === voice && entry.text === texts[i])) return;
  clearBuffer();
  revision = ++requestId;
  preloaded = true;
  for (const [i, text] of texts.entries()) {
    const entry = queuedSentence(text, voice, i === 0 ? source : text);
    buffer.push(entry);
    if (!entry.finished) worker.postMessage({ action: 'speak', text, voice, id: revision });
  }
}

export function warmAudio(opening?: Opening) {
  return new Promise<void>((resolve, reject) => {
    engine ??= createWorker();
    const id = ++requestId;
    warming.set(id, { resolve, reject });
    engine.postMessage({ action: 'warm', id });
    if (opening?.texts.length) preload(engine, opening);
  });
}

function discard(worker: Worker) {
  clearTimeout(expiry);
  handoff?.media.release();
  handoff = undefined;
  preloaded = false;
  clearBuffer();
  worker.postMessage({ action: 'stop' });
}

function mediaControls(onAction: (action: 'pause' | 'resume') => void) {
  const media = navigator.mediaSession;
  if (!media?.setActionHandler) return;
  const actions: MediaSessionAction[] = [];
  for (const action of ['play', 'pause'] as const) {
    try {
      media.setActionHandler(action, () => onAction(action === 'play' ? 'resume' : 'pause'));
      actions.push(action);
    } catch (error) {
      console.debug(`Media action ${action} unavailable`, error);
    }
  }
  if (!actions.length) return;
  if (typeof MediaMetadata !== 'undefined') media.metadata = new MediaMetadata({ title: 'Companion' });
  media.playbackState = 'playing';
  return {
    update(paused: boolean) {
      media.playbackState = paused ? 'paused' : 'playing';
    },
    release() {
      for (const action of actions) media.setActionHandler(action, null);
      media.playbackState = 'none';
      media.metadata = null;
    },
  };
}

function playback(worker: Worker, sentence: SentenceAudio, rate: number, emit: (event: chrome.tts.TtsEvent) => void, ahead: string[], pauseMs: number) {
  let audio: HTMLAudioElement | undefined;
  let timer: number | undefined;
  let gapTimer: number | undefined;
  let gapStart = 0;
  let started = false;
  let paused = handoff?.paused ?? false;
  handoff = undefined;
  let stopped = false;
  let playAttempt = 0;
  let chunkIndex = 0;
  let playedBytes = 0;
  const media = mediaControls((action) => {
    if (stopped && handoff && handoff.media === media) {
      handoff.paused = action === 'pause';
      media.update(handoff.paused);
      return;
    }
    if (stopped || paused === (action === 'pause')) return;
    control(action);
    if (!stopped) emit({ type: action });
  });
  function extendQueue() {
    const { voice } = sentence;
    for (const text of ahead.slice(buffer.length - 1)) {
      const entry = queuedSentence(text, voice);
      buffer.push(entry);
      if (!entry.finished) worker.postMessage({ action: 'speak', text, voice, id: revision });
    }
  }
  function clear() {
    clearInterval(timer);
    if (!audio) return;
    audio.pause();
    URL.revokeObjectURL(audio.src);
    audio = undefined;
  }
  function stop(event?: chrome.tts.TtsEvent) {
    if (stopped) return;
    stopped = true;
    active = undefined;
    clearTimeout(gapTimer);
    clear();
    if (event?.type === 'error') sentence.skipCache = true;
    remember(sentence);
    expireReplay();
    if (event?.type === 'end' && buffer.length > 1) {
      // Keep system controls live while React switches sentence ports.
      if (media) handoff = { media, paused: false };
      buffer.shift();
      // Allow the reader to advance through React and the extension ports.
      expiry = window.setTimeout(() => discard(worker), 5000);
    } else {
      media?.release();
      discard(worker);
    }
    if (event) emit(event);
  }
  const fail = (error: unknown) => stop({ type: 'error', errorMessage: String(error) });
  async function play(player: HTMLAudioElement) {
    const attempt = ++playAttempt;
    try {
      await player.play();
    } catch (error) {
      // Pausing before play() settles aborts the pending start.
      if (audio === player && !paused && attempt === playAttempt) fail(error);
    }
  }
  function next() {
    if (stopped || !started || audio || paused || gapTimer !== undefined) return;
    if (sentence.error !== undefined) return fail(sentence.error);
    const chunk = sentence.chunks[chunkIndex];
    if (!chunk) {
      if (!sentence.finished) return;
      if (pauseMs <= 0) return stop({ type: 'end' });
      gapStart = performance.now();
      gapTimer = window.setTimeout(() => stop({ type: 'end' }), pauseMs);
      return;
    }
    chunkIndex++;
    playedBytes += chunk.samples.byteLength;
    if (playedBytes > maxSentenceBytes && !sentence.finished) {
      sentence.chunks.splice(0, chunkIndex);
      chunkIndex = 0;
      sentence.skipCache = true;
    }
    const player = new Audio(audioUrl(chunk.samples));
    audio = player;
    player.playbackRate = rate;
    let i = 0;
    const { cues } = chunk;
    function tick() {
      while (i < cues.length && player.currentTime >= cues[i].time) {
        const { charIndex, length } = cues[i++];
        emit({ type: 'word', charIndex, length });
      }
    }
    player.onended = () => {
      if (stopped) return;
      tick();
      clear();
      next();
    };
    timer = window.setInterval(tick, 20);
    void play(player);
  }
  function control(action: 'pause' | 'resume') {
    if (stopped) return;
    paused = action === 'pause';
    media?.update(paused);
    if (paused) expireReplay();
    else clearTimeout(replayExpiry);
    if (paused) {
      audio?.pause();
      if (gapTimer !== undefined) {
        clearTimeout(gapTimer);
        gapTimer = undefined;
        pauseMs -= performance.now() - gapStart;
      }
    } else if (audio) void play(audio);
    else next();
  }
  return {
    stop,
    next,
    control,
    start() {
      if (stopped) return;
      if (paused) {
        expireReplay();
        media?.update(true);
        emit({ type: 'pause' });
      }
      started = true;
      extendQueue();
      next();
    },
    setRate(speed: number, upcoming: string[]) {
      if (stopped) return;
      rate = speed;
      if (audio) audio.playbackRate = speed;
      ahead = upcoming;
      if (started) extendQueue();
    },
  };
}

export function playAI(text: string, voice: string, rate: number, emit: (event: chrome.tts.TtsEvent) => void, ahead: string[] = [], pauseMs = 0, source = text) {
  active?.stop({ type: 'interrupted' });
  engine ??= createWorker();
  const worker = engine;
  clearTimeout(expiry);
  const texts = [text, ...ahead];
  // Slowing down can shrink the requested window; let already queued audio drain.
  if (buffer.some((entry, i) => entry.voice !== voice || (i < texts.length && entry.text !== texts[i]))) discard(worker);
  clearTimeout(replayExpiry);
  const continuing = buffer.length > 0;
  preloaded = false;
  if (!continuing) {
    revision = ++requestId;
    buffer.push(queuedSentence(text, voice, source));
  }
  const session = playback(worker, buffer[0], rate, emit, ahead, pauseMs);
  active = session;
  function enqueue() {
    if (active !== session) return;
    if (!continuing && !buffer[0].finished) worker.postMessage({ action: 'speak', text, voice, id: revision });
    session.start();
  }
  // Debounce manual changes, never a buffered sentence transition.
  if (continuing || buffer[0].finished) queueMicrotask(enqueue);
  else window.setTimeout(enqueue, 150);
  return session;
}

export function controlAI(action: 'pause' | 'resume') {
  active?.control(action);
}

export function setPlaybackRate(rate: number, ahead: string[]) {
  active?.setRate(rate, ahead);
}

export function unloadAI(reason = 'AI voices unloaded.') {
  for (const warm of warming.values()) warm.reject(new Error(reason));
  warming.clear();
  active?.stop();
  if (engine && buffer.length) discard(engine);
  clearTimeout(replayExpiry);
  recent.length = 0;
  engine?.terminate();
  engine = undefined;
}

export function listenForAudio() {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'kokoro-audio' || port.sender?.tab) return;
    let session: ReturnType<typeof playback> | undefined;
    let connected = true;
    const send = (event: unknown) => {
      if (connected) port.postMessage(event);
    };
    port.onDisconnect.addListener(() => {
      connected = false;
      session?.stop();
    });
    async function prepare(action: 'warm' | 'install', opening?: Opening) {
      try {
        if (action === 'warm') await warmAudio(opening);
        else await download((progress) => send({ progress }));
        send({ ready: true });
      } catch (error) {
        send({ error: String(error) });
      }
    }
    port.onMessage.addListener(
      ({
        action,
        text,
        voice,
        rate,
        ahead,
        pauseMs,
        source,
        opening,
      }: {
        action: string;
        text: string;
        voice: string;
        rate: number;
        ahead?: string[];
        pauseMs?: number;
        source?: string;
        opening?: Opening;
      }) => {
        if (action === 'install' || action === 'warm') void prepare(action, opening);
        else if (action === 'speak') session = playAI(text, voice, rate, send, ahead, pauseMs, source);
        else if (action === 'rate') session?.setRate(rate, ahead ?? []);
        else if (action === 'pause' || action === 'resume') session?.control(action);
      },
    );
  });
}
