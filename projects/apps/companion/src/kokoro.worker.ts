import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { phonemize } from 'phonemizer';
import { type assets, readAsset, wordTimes } from './kokoro';

env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1;
env.wasm.wasmPaths = new URL('/', self.location.href).href;

async function load() {
  const tokenizer = (await (await readAsset('tokenizer.json')).json()) as { model: { vocab: Record<string, number> } };
  const style = async (path: keyof typeof assets) => new Float32Array(await (await readAsset(path)).arrayBuffer());
  return {
    vocab: tokenizer.model.vocab,
    Heart: await style('voices/af_heart.bin'),
    Michael: await style('voices/am_michael.bin'),
    session: await InferenceSession.create(await (await readAsset('onnx/model_quantized.onnx')).arrayBuffer()),
  };
}

let model: Awaited<ReturnType<typeof load>> | undefined;
let revision = 0;
async function synthesize(text: string, voice: 'Heart' | 'Michael', id: number) {
  model ??= await load();
  const { session, vocab } = model;
  const styles = model[voice];
  let tokens = [0];
  let words: { token: number; charIndex: number; length: number }[] = [];
  async function flush() {
    if (!words.length || id !== revision) return;
    const start = (tokens.length - 2) * 256;
    const ids = BigInt64Array.from([...tokens, 0], BigInt);
    const { waveform, pred_dur } = await session.run({
      input_ids: new Tensor('int64', ids, [1, ids.length]),
      style: new Tensor('float32', styles.subarray(start, start + 256), [1, 256]),
      speed: new Tensor('float32', [1], [1]),
    });
    if (id !== revision) return;
    const samples = waveform.data;
    if (!(samples instanceof Float32Array) || !(pred_dur.data instanceof Float32Array)) throw new Error('Invalid Kokoro audio or timing.');
    self.postMessage({ id, samples, cues: wordTimes(words, pred_dur.data, samples.length) });
    tokens = [0];
    words = [];
    // Let a stop or replacement request run between synchronous WASM calls.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const encode = (value: string) => Array.from(value, (c) => vocab[c]).filter((n) => n > 0);
  const segmenter = new Intl.Segmenter('en', { granularity: 'word' });
  const segments = [...segmenter.segment(text)];
  // Keep sentence stress and weak forms when eSpeak preserves word boundaries.
  // Numbers and abbreviations can expand to several words, so align those individually.
  const phrase = text.length <= 500 ? (await phonemize(text, 'en-us')).join(' ').trim().split(/\s+/) : [];
  const aligned = phrase.length === segments.filter((part) => part.isWordLike).length;
  let position = 0;
  for (const { segment, index, isWordLike } of segments) {
    if (id !== revision) return;
    if (!isWordLike) {
      if (tokens.length < 480) tokens.push(...encode(segment.replace(/\s+/g, ' ')).slice(0, 8));
      continue;
    }
    const pronunciation = aligned ? phrase[position++] : (await phonemize(segment, 'en-us')).join(' ');
    const phones = pronunciation
      .replace(/ɚ/g, 'əɹ')
      .replace(/ɝ/g, 'ɜɹ')
      .replace(/oʊ/g, 'O')
      .replace(/eɪ/g, 'A')
      .replace(/aɪ/g, 'I')
      .replace(/aʊ/g, 'W')
      .replace(/ɔɪ/g, 'Y')
      .replace(/tʃ/g, 'ʧ')
      .replace(/dʒ/g, 'ʤ');
    const part = encode(phones);
    if (!part.length) continue;
    if (part.length > 510) throw new Error('This word is too long for Kokoro.');
    if (tokens.length + part.length > 64 || (tokens.length > 28 && /[,;:]\s*$/.test(text.slice(Math.max(0, index - 4), index)))) await flush();
    words.push({ token: tokens.length, charIndex: index, length: segment.length });
    tokens.push(...part);
  }
  await flush();
  if (id === revision) self.postMessage({ id, end: true });
}

let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<{ id?: number; action: string; text: string; voice: 'Heart' | 'Michael' }>) => {
  const id = data.id ?? 0;
  revision = id;
  queue = queue
    .then(async () => {
      if (id !== revision) return;
      if (data.action === 'speak') await synthesize(data.text, data.voice, id);
    })
    .catch((error: unknown) => {
      if (id === revision) self.postMessage({ id, error: String(error) });
    });
};
