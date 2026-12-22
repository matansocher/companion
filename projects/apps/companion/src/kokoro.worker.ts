import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { phonemize } from 'phonemizer';
import { type assets, readAsset, trimPadding, wordTimes } from './kokoro.ts';
import { pronunciation } from './pronunciation.ts';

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
  let continuation = false;
  async function flush(boundary: 'word' | 'clause' | 'end') {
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
    const cues = wordTimes(words, pred_dur.data, samples.length);
    self.postMessage({ id, ...trimPadding({ samples, cues }, continuation, boundary) });
    continuation = true;
    tokens = [0];
    words = [];
    // Let a stop or replacement request run between synchronous WASM calls.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const encode = (value: string) => Array.from(value, (c) => vocab[c]).filter((n) => n > 0);
  const segments = pronunciation(text);
  // Keep sentence stress and weak forms, but never distribute an expansion over adjacent cues.
  const plain = segments.every(({ spoken, charIndex, length, isWord }) => !isWord || spoken === text.slice(charIndex, charIndex + length));
  const phrase = plain && text.length <= 500 ? (await phonemize(text, 'en-us')).join(' ').trim().split(/\s+/) : [];
  const aligned = phrase.length === segments.filter((part) => part.isWord).length;
  let position = 0;
  let pause = false;
  for (const { spoken, charIndex, length, isWord } of segments) {
    if (id !== revision) return;
    if (!isWord) {
      if (/[,;:.!?]/.test(spoken)) pause = true;
      if (tokens.length < 480) tokens.push(...encode(spoken).slice(0, 8));
      continue;
    }
    const phonemes = aligned ? phrase[position++] : (await phonemize(spoken, 'en-us')).join(' ');
    const phones = phonemes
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
    // Prefer a complete clause to a mid-phrase cut; let the model voice short pauses itself.
    if (tokens.length + part.length > 96 || (tokens.length > 40 && pause)) await flush(pause ? 'clause' : 'word');
    if (id !== revision) return;
    if (!words.length && tokens.length + part.length > 511) tokens = [0];
    pause = false;
    // Long URLs can exceed one model input. Continue highlighting the same source span.
    while (part.length > 510) {
      const boundary = part.lastIndexOf(vocab[' '], 509);
      if (boundary <= 0) throw new Error('This word is too long for Kokoro.');
      words.push({ token: tokens.length, charIndex, length });
      tokens.push(...part.splice(0, boundary + 1));
      await flush('word');
      if (id !== revision) return;
    }
    words.push({ token: tokens.length, charIndex, length });
    tokens.push(...part);
  }
  await flush('end');
  if (id === revision) self.postMessage({ id, end: true });
}

let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<{ id?: number; action: string; text: string; voice: 'Heart' | 'Michael' }>) => {
  const id = data.id ?? 0;
  const warm = data.action === 'warm';
  if (!warm) revision = id;
  queue = queue
    .then(async () => {
      if (warm) {
        model ??= await load();
        self.postMessage({ id, ready: true });
        return;
      }
      if (id !== revision) return;
      if (data.action === 'speak') await synthesize(data.text, data.voice, id);
    })
    .catch((error: unknown) => {
      if (warm || id === revision) self.postMessage({ id, error: String(error) });
    });
};
