import { type AudioChunk, download, type Result } from './kokoro.ts';

function createWorker() {
  return new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
}

// HTMLAudioElement preserves pitch when playback speed changes.
function audioUrl(samples: Float32Array) {
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const header = new DataView(wav);
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, wav.byteLength - 8, true);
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
  header.setUint32(40, wav.byteLength - 44, true);
  const pcm = new Int16Array(wav, 44);
  samples.forEach((value, i) => (pcm[i] = Math.max(-1, Math.min(1, value)) * 32767));
  return URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
}

let engine: Worker | undefined;
let requestId = 0;
let active: ReturnType<typeof playback> | undefined;
type SentenceAudio = { text: string; voice: string; chunks: AudioChunk[]; finished: boolean; error?: string };
const buffer: SentenceAudio[] = [];
let expiry: number | undefined;

function discard(worker: Worker) {
  clearTimeout(expiry);
  buffer.length = 0;
  worker.onmessage = null;
  worker.postMessage({ action: 'stop' });
}

function playback(worker: Worker, sentence: SentenceAudio, rate: number, emit: (event: chrome.tts.TtsEvent) => void) {
  let audio: HTMLAudioElement | undefined;
  let timer: number | undefined;
  let paused = false;
  let stopped = false;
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
    clear();
    if (event?.type === 'end' && buffer.length > 1) {
      buffer.shift();
      // Allow the reader to advance through React and the extension ports.
      expiry = window.setTimeout(() => discard(worker), 5000);
    } else discard(worker);
    if (event) emit(event);
  }
  const fail = (error: unknown) => stop({ type: 'error', errorMessage: String(error) });
  function next() {
    if (stopped || audio || paused) return;
    if (sentence.error !== undefined) return fail(sentence.error);
    const chunk = sentence.chunks.shift();
    if (!chunk) {
      if (sentence.finished) stop({ type: 'end' });
      return;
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
    void player.play().catch(fail);
  }
  return {
    stop,
    next,
    control(action: 'pause' | 'resume') {
      paused = action === 'pause';
      if (paused) audio?.pause();
      else if (audio) void audio.play().catch(fail);
      else next();
    },
  };
}

export function playAI(text: string, voice: string, rate: number, emit: (event: chrome.tts.TtsEvent) => void, ahead: string[] = []) {
  active?.stop({ type: 'interrupted' });
  engine ??= createWorker();
  const worker = engine;
  clearTimeout(expiry);
  const texts = [text, ...ahead];
  if (buffer.some((entry, i) => entry.voice !== voice || entry.text !== texts[i])) discard(worker);
  const continuing = buffer.length > 0;
  if (!continuing) requestId++;
  const id = requestId;
  const additions = texts.slice(buffer.length);
  for (const text of additions) buffer.push({ text, voice, chunks: [], finished: false });
  const session = playback(worker, buffer[0], rate, emit);
  active = session;
  worker.onerror = (event) => {
    if (active) active.stop({ type: 'error', errorMessage: event.message || 'Kokoro failed to start.' });
    else discard(worker);
    worker.terminate();
    engine = undefined;
  };
  // The worker serializes sentences with the same revision; a stop invalidates the whole queue.
  worker.onmessage = ({ data }: MessageEvent<Result & { id: number }>) => {
    if (data.id !== id) return;
    const entry = buffer.find((item) => !item.finished);
    if (!entry) return;
    if ('samples' in data) entry.chunks.push(data);
    else {
      entry.finished = true;
      if ('error' in data) entry.error = data.error;
    }
    if (entry === buffer[0]) active?.next();
  };
  function enqueue() {
    if (active !== session) return;
    for (const text of additions) worker.postMessage({ action: 'speak', text, voice, id });
    session.next();
  }
  // Debounce manual changes, never a buffered sentence transition.
  if (continuing) queueMicrotask(enqueue);
  else window.setTimeout(enqueue, 150);
  return session;
}

export function controlAI(action: 'pause' | 'resume') {
  active?.control(action);
}

export function unloadAI() {
  active?.stop();
  if (engine && buffer.length) discard(engine);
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
    port.onMessage.addListener(({ action, text, voice, rate, ahead }: { action: string; text: string; voice: string; rate: number; ahead?: string[] }) => {
      if (action === 'install') {
        void download((progress) => send({ progress })).then(
          () => send({ ready: true }),
          (error: unknown) => send({ error: String(error) }),
        );
      } else if (action === 'speak') session = playAI(text, voice, rate, send, ahead);
      else if (action === 'pause' || action === 'resume') session?.control(action);
    });
  });
}
