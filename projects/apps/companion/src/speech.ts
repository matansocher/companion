import { controlAI, type Opening, playAI, setPlaybackRate, unloadAI, warmAudio } from './audio.ts';
import { aiVoices, cachedFiles, clearPreviewFiles, completeInstall, download } from './kokoro.ts';

export type Sentence = { text: string; offset: number };
export type Word = { start: number; end: number };

export function splitText(text: string): Sentence[] {
  const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
  const result: Sentence[] = [];
  for (const { segment, index } of sentences.segment(text)) {
    let offset = index + segment.length - segment.trimStart().length;
    let rest = segment.trim();
    while (rest) {
      // Stay below Chrome's utterance limit without splitting a surrogate pair.
      let size = rest.length;
      if (size > 32000) {
        size = rest.lastIndexOf(' ', 32000);
        if (size <= 0) size = /[\uD800-\uDBFF]/.test(rest[31999]) ? 31999 : 32000;
      }
      result.push({ text: rest.slice(0, size), offset });
      rest = rest.slice(size).trimStart();
      offset = index + segment.trimEnd().length - rest.length;
    }
  }
  return result;
}

export function wordAt(text: string, index: number, length?: number): Word | undefined {
  if (index < 0 || index >= text.length) return;
  // macOS can include trailing punctuation in its reported word length.
  const part = new Intl.Segmenter('en', { granularity: 'word' }).segment(text).containing(index);
  if (part?.isWordLike) return { start: part.index, end: part.index + part.segment.length };
  if (length && length > 0) return { start: index, end: Math.min(text.length, index + length) };
}

export const extension = !!globalThis.chrome?.runtime?.id;

export async function hasAI() {
  const files = extension ? await chrome.runtime.sendMessage<unknown, string[]>({ type: 'kokoro-status' }) : await cachedFiles();
  return completeInstall(files);
}

export async function removeAI() {
  if (extension) {
    const result = await chrome.runtime.sendMessage<unknown, { removed?: boolean; error?: string }>({ type: 'kokoro-remove' });
    if (!result?.removed) throw new Error(result?.error ?? 'Could not remove AI voices.');
  } else {
    unloadAI();
    await clearPreviewFiles();
  }
}

function prepareAI(name: 'kokoro-install' | 'kokoro-warm', update?: (progress: number) => void, opening?: Opening) {
  return new Promise<void>((resolve, reject) => {
    const connection = chrome.runtime.connect({ name });
    connection.onDisconnect.addListener(() => reject(new Error(chrome.runtime.lastError?.message || 'Voice preparation interrupted.')));
    connection.onMessage.addListener((event: { progress?: number; ready?: boolean; error?: string }) => {
      if (event.progress !== undefined) return update?.(event.progress);
      if (event.ready) resolve();
      else reject(new Error(event.error));
      connection.disconnect();
    });
    connection.postMessage({ opening });
  });
}

export function installAI(update: (progress: number) => void) {
  return extension ? prepareAI('kokoro-install', update) : download(update);
}

export async function warmAI(opening?: Opening): Promise<void> {
  return extension ? prepareAI('kokoro-warm', undefined, opening) : warmAudio(opening);
}

export async function localVoices() {
  if (!extension) {
    return speechSynthesis
      .getVoices()
      .filter((v) => v.localService && /^en\b/i.test(v.lang))
      .map((v) => v.name);
  }
  return chrome.runtime.sendMessage<unknown, string[]>({ type: 'companion-voices' });
}

let port: chrome.runtime.Port | undefined;
let previewAI = false;

export type SpeechEvent = chrome.tts.TtsEvent | { type: 'handoff' };

export function speak(text: string, voiceName: string, rate: number, onEvent: (event: SpeechEvent) => void, ahead: string[] = [], pauseMs = 0, source?: string) {
  if (extension) {
    const connection = chrome.runtime.connect({ name: 'companion-speech' });
    port = connection;
    // A paused utterance may outlive the MV3 worker's idle timeout.
    const heartbeat = setInterval(() => connection.postMessage({ action: 'keepalive' }), 20000);
    const release = () => {
      clearInterval(heartbeat);
      if (port === connection) port = undefined;
    };
    connection.onDisconnect.addListener(() => {
      release();
      onEvent({ type: 'interrupted', errorMessage: chrome.runtime.lastError?.message });
    });
    connection.onMessage.addListener((event: SpeechEvent) => {
      if (['end', 'error', 'interrupted', 'cancelled', 'handoff'].includes(event.type)) {
        release();
        connection.disconnect();
      }
      onEvent(event);
    });
    connection.postMessage({ action: 'speak', text, voice: voiceName, rate, ahead, pauseMs, source });
    return () => {
      release();
      connection.disconnect();
    };
  }
  previewAI = aiVoices.includes(voiceName);
  if (previewAI) return playAI(text, voiceName, rate, onEvent, ahead, pauseMs, source).stop;
  const voice = speechSynthesis.getVoices().find((v) => v.localService && v.name === voiceName);
  if (!voice) return onEvent({ type: 'error', errorMessage: 'Choose an installed English voice.' });
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.rate = rate;
  utterance.onboundary = (e) => {
    if (e.name === 'word') onEvent({ type: 'word', charIndex: e.charIndex, length: e.charLength });
  };
  utterance.onend = () => onEvent({ type: 'end' });
  utterance.onerror = (e) => onEvent({ type: 'error', errorMessage: e.error });
  speechSynthesis.speak(utterance);
  return () => speechSynthesis.cancel();
}

export function setAIRate(rate: number, ahead: string[]): void {
  if (extension) port?.postMessage({ action: 'rate', rate, ahead });
  else if (previewAI) setPlaybackRate(rate, ahead);
}

export function control(action: 'pause' | 'resume') {
  if (extension) port?.postMessage({ action });
  else if (previewAI) controlAI(action);
  else speechSynthesis[action]();
}
