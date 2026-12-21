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

export async function localVoices() {
  if (!extension) {
    return speechSynthesis
      .getVoices()
      .filter((v) => v.localService && /^en\b/i.test(v.lang))
      .map((v) => v.name);
  }
  const voices = await chrome.tts.getVoices();
  return voices.flatMap((v) =>
    v.voiceName && !v.extensionId && v.remote === false && /^en\b/i.test(v.lang ?? '') && v.eventTypes?.includes('word') && v.eventTypes.includes('end') ? [v.voiceName] : [],
  );
}

export function speak(text: string, voiceName: string, rate: number, onEvent: (event: chrome.tts.TtsEvent) => void) {
  if (extension) {
    chrome.tts.speak(text, { voiceName, rate, requiredEventTypes: ['word', 'end'], onEvent }, () => {
      if (chrome.runtime.lastError) onEvent({ type: 'error', errorMessage: chrome.runtime.lastError.message });
    });
    return;
  }
  // The development page has no extension APIs. Use a local browser voice for the sample.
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
}

export function control(action: 'pause' | 'resume' | 'stop') {
  if (extension) chrome.tts[action]();
  else speechSynthesis[action === 'stop' ? 'cancel' : action]();
}
