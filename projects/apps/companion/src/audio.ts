import type { AudioChunk, Result } from './kokoro.ts';

function createWorker() {
  return new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
}

export function download(update: (progress: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const worker = createWorker();
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'Voice installer failed to start.'));
    };
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      if ('progress' in data) return update(data.progress);
      worker.terminate();
      if ('ready' in data) resolve();
      else reject(new Error('error' in data ? data.error : 'Voice installation failed.'));
    };
    worker.postMessage({ action: 'install' });
  });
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
function playback(worker: Worker, id: number, rate: number, emit: (event: chrome.tts.TtsEvent) => void) {
  const pending: AudioChunk[] = [];
  let audio: HTMLAudioElement | undefined;
  let timer: number | undefined;
  let paused = false;
  let finished = false;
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
    worker.onmessage = null;
    worker.postMessage({ action: 'stop' });
    if (event) emit(event);
  }
  const fail = (error: unknown) => stop({ type: 'error', errorMessage: String(error) });
  function next() {
    if (stopped || audio || paused) return;
    const chunk = pending.shift();
    if (!chunk) {
      if (finished) stop({ type: 'end' });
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
  worker.onerror = (event) => {
    worker.terminate();
    engine = undefined;
    fail(event.message || 'Kokoro failed to start.');
  };
  worker.onmessage = ({ data }: MessageEvent<Result & { id: number }>) => {
    if (data.id !== id) return;
    if ('error' in data) return fail(data.error);
    if ('samples' in data) pending.push(data);
    if ('end' in data) finished = true;
    next();
  };
  return {
    stop,
    control(action: 'pause' | 'resume') {
      paused = action === 'pause';
      if (paused) audio?.pause();
      else if (audio) void audio.play().catch(fail);
      else next();
    },
  };
}

export function playAI(text: string, voice: string, rate: number, emit: (event: chrome.tts.TtsEvent) => void) {
  active?.stop({ type: 'interrupted' });
  engine ??= createWorker();
  active = playback(engine, ++requestId, rate, emit);
  const worker = engine;
  const id = requestId;
  // Coalesce rapid voice and sentence changes before entering synchronous WASM inference.
  const session = active;
  window.setTimeout(() => {
    if (active === session) worker.postMessage({ action: 'speak', text, voice, id });
  }, 150);
  return active;
}

export function controlAI(action: 'pause' | 'resume') {
  active?.control(action);
}

export function unloadAI() {
  active?.stop();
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
    port.onMessage.addListener(({ action, text, voice, rate }: { action: string; text: string; voice: string; rate: number }) => {
      if (action === 'install') {
        void download((progress) => send({ progress })).then(
          () => send({ ready: true }),
          (error: unknown) => send({ error: String(error) }),
        );
      } else if (action === 'speak') session = playAI(text, voice, rate, send);
      else if (action === 'pause' || action === 'resume') session?.control(action);
    });
  });
}
