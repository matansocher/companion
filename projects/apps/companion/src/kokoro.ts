export const aiVoices = ['Heart', 'Michael'];
export const modelCache = 'companion-kokoro-v1';
export const readyKey = 'https://companion.invalid/kokoro-ready';
export type Cue = { time: number; charIndex: number; length: number };
export type AudioChunk = { samples: Float32Array; cues: Cue[] };
export type Result = AudioChunk | { error: string } | { progress: number } | { ready: true } | { end: true };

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
