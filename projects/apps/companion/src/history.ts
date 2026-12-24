import { extension } from './speech';

const prefix = 'companion:reading:';
export type Bookmark = { url: string; title: string; block: number; index: number; start: number; length: number; percent: number; updated: number; listenedMs?: number };

export function listeningTime(ms: number) {
  if (ms < 60000) return `${Math.floor(ms / 1000)}s`;
  if (ms < 3600000) return `${Math.floor(ms / 60000)}m`;
  return `${Number((ms / 3600000).toFixed(1))}h`;
}

// Start only at a spoken word; sentence preparation and pauses are not listening time.
export function listeningClock() {
  let since: number | undefined;
  let elapsed = 0;
  let resumable = false;
  function pause() {
    if (since !== undefined) elapsed += performance.now() - since;
    since = undefined;
  }
  return {
    word() {
      resumable = true;
      since ??= performance.now();
    },
    pause,
    resume() {
      if (resumable) since ??= performance.now();
    },
    end() {
      pause();
      resumable = false;
    },
    take() {
      const running = since !== undefined;
      pause();
      if (running) since = performance.now();
      const ms = Math.floor(elapsed);
      elapsed -= ms;
      return ms;
    },
  };
}

function valid(entry: unknown): entry is Bookmark {
  if (!entry || typeof entry !== 'object' || !('url' in entry) || typeof entry.url !== 'string' || !('title' in entry) || typeof entry.title !== 'string') return false;
  if (!URL.canParse(entry.url) || !/^https?:\/\//.test(entry.url)) return false;
  if ('listenedMs' in entry && (typeof entry.listenedMs !== 'number' || !Number.isSafeInteger(entry.listenedMs) || entry.listenedMs < 0)) return false;
  return ['block', 'index', 'start', 'length', 'percent', 'updated'].every((key) => {
    const value: unknown = Reflect.get(entry, key);
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  });
}

export function pageUrl() {
  if (!/^https?:$/.test(location.protocol) || (extension && chrome.extension.inIncognitoContext)) return '';
  return location.origin + location.pathname;
}

export async function readHistory(): Promise<Bookmark[]> {
  if (!pageUrl()) return [];
  await writing;
  const data: Record<string, unknown> = extension ? await chrome.storage.local.get() : localStorage;
  const entries: Bookmark[] = [];
  for (const key of Object.keys(data)) {
    if (!key.startsWith(prefix)) continue;
    const raw = data[key];
    const entry: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (valid(entry) && prefix + entry.url === key) entries.push(entry);
  }
  return entries.sort((a, b) => b.updated - a.updated);
}

export async function forget(entries: Bookmark[]) {
  await writing;
  const keys = entries.map(({ url }) => prefix + url);
  if (extension) await chrome.storage.local.remove(keys);
  else for (const key of keys) localStorage.removeItem(key);
}

let writing: Promise<void> | undefined;

export async function remember(entry: Bookmark, elapsed = 0) {
  const key = prefix + entry.url;
  function merge(previous: unknown) {
    const total = (valid(previous) ? (previous.listenedMs ?? 0) : 0) + elapsed;
    return total ? { ...entry, listenedMs: total } : entry;
  }
  if (!extension) {
    const previous = localStorage.getItem(key);
    localStorage.setItem(key, JSON.stringify(merge(previous && JSON.parse(previous))));
    return;
  }
  // Serialize periodic and final flushes so both contribute to the page total.
  const previous = writing;
  async function write() {
    if (previous) await previous;
    const data = await chrome.storage.local.get(key);
    await chrome.storage.local.set({ [key]: merge(data[key]) });
  }
  const current = write();
  writing = current;
  try {
    await current;
  } finally {
    if (writing === current) writing = undefined;
  }
}
