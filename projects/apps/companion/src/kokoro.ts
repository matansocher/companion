export const aiVoices = ['Heart', 'Michael'];
export const modelCache = 'companion-kokoro-v1';
export const base = 'https://huggingface.co/shawnahmed/Kokoro-82M-v1.0-ONNX-timestamped/resolve/02ff6fe940737afa4ecac05273a1633ba0bfda33/';
export const assets = {
  'onnx/model_quantized.onnx': 'f26ee4bb4e77f02282dfd3b135282b47a89fa60d6839dd42aa596dace4686d5b',
  'voices/af_heart.bin': 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b',
  'voices/am_michael.bin': '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1',
  'tokenizer.json': '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
};

export function completeInstall(urls: string[]) {
  return Object.keys(assets).every((path) => urls.includes(base + path));
}

// The embedded WebKit preview can report successful CacheStorage writes but
// return no files on reopen. IndexedDB commits survive across worker contexts.
const preview = () => location.protocol !== 'chrome-extension:';

function previewStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(modelCache, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(new Error('Could not open voice storage.', { cause: open.error }));
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('files', mode);
      const request = operation(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(new Error('Voice storage operation failed. Check available space.', { cause: transaction.error }));
      db.close();
    };
  });
}

export async function cachedFiles() {
  const urls = preview() ? (await previewStore('readonly', (store) => store.getAllKeys())).map(String) : [];
  if (await caches.has(modelCache)) {
    const cache = await caches.open(modelCache);
    urls.push(...(await cache.keys()).map((request) => request.url));
  }
  return urls;
}

export async function readAsset(path: keyof typeof assets) {
  const url = base + path;
  if (preview()) {
    const data: unknown = await previewStore('readonly', (store) => store.get(url));
    if (data instanceof ArrayBuffer) return new Response(data);
  }
  // Also accept downloads from earlier Chrome previews.
  const file = await caches.match(url, { cacheName: modelCache });
  if (!file) throw new Error('Voice data missing. Download the AI voices again.');
  return file;
}

export async function clearPreviewFiles() {
  await previewStore('readwrite', (store) => store.clear());
  await caches.delete(modelCache);
}

export async function download(update: (progress: number) => void) {
  const existing = await cachedFiles();
  let bytes = 0;
  for (const [path, hash] of Object.entries(assets)) {
    if (existing.includes(base + path)) continue;
    const response = await fetch(base + path, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}).`);
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let last = -1;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      bytes += value.length;
      const progress = Math.min(99, Math.floor(bytes / 934100));
      if (progress !== last) update(progress);
      last = progress;
    }
    const data = await new Blob(chunks).arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', data);
    if (Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') !== hash) throw new Error('Voice download failed verification.');
    if (preview()) await previewStore('readwrite', (store) => store.put(data, base + path));
    else {
      const cache = await caches.open(modelCache);
      await cache.put(base + path, new Response(data));
    }
  }
  if (!completeInstall(await cachedFiles())) throw new Error('The browser could not save the voice files. Check available storage.');
}
export type Cue = { time: number; charIndex: number; length: number };
export type AudioChunk = { samples: Float32Array; cues: Cue[] };
export type Result = AudioChunk | { error: string } | { end: true };

// Keep 20 ms around quiet consonants at internal joins, or 120 ms after punctuation.
export function trimPadding(chunk: AudioChunk, continuation: boolean, boundary: 'word' | 'clause' | 'end'): AudioChunk {
  if (!continuation && boundary === 'end') return chunk;
  const { samples, cues } = chunk;
  const first = samples.findIndex((sample) => Math.abs(sample) >= 0.003);
  if (first < 0) return chunk;
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]) < 0.003) last--;
  const start = continuation ? Math.max(0, first - 480) : 0;
  const guard = boundary === 'word' ? 480 : 2880;
  const end = boundary === 'end' ? samples.length : Math.max(last + 1 + guard, Math.ceil(cues[cues.length - 1].time * 24000) + 240);
  return {
    samples: samples.slice(start, end),
    cues: cues.map((cue) => ({ ...cue, time: Math.max(0, cue.time - start / 24000) })),
  };
}

// The duration head includes leading/trailing padding and punctuation, not just spoken tokens.
export function wordTimes(words: { token: number; charIndex: number; length: number }[], durations: Float32Array, samples: number): Cue[] {
  const total = durations.reduce((sum, frames) => sum + frames, 0);
  if (!total || words.some(({ token }) => token >= durations.length)) throw new Error('Missing Kokoro word timing.');
  let frame = 0;
  let index = 0;
  return words.map(({ token, charIndex, length }) => {
    while (index < token) frame += durations[index++];
    return { time: (frame * samples) / total / 24000, charIndex, length };
  });
}
