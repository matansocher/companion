import { extension } from './speech';

const prefix = 'companion:reading:';
export type Bookmark = { url: string; title: string; block: number; index: number; start: number; length: number; percent: number; updated: number };

function valid(entry: unknown): entry is Bookmark {
  if (!entry || typeof entry !== 'object' || !('url' in entry) || typeof entry.url !== 'string' || !('title' in entry) || typeof entry.title !== 'string') return false;
  if (!URL.canParse(entry.url) || !/^https?:\/\//.test(entry.url)) return false;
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
  const keys = entries.map(({ url }) => prefix + url);
  if (extension) await chrome.storage.local.remove(keys);
  else for (const key of keys) localStorage.removeItem(key);
}

export async function remember(entry: Bookmark) {
  const key = prefix + entry.url;
  if (extension) await chrome.storage.local.set({ [key]: entry });
  else localStorage.setItem(key, JSON.stringify(entry));
}
