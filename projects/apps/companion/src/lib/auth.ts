import type { AuthUser } from '@companion/shared';
import { isExtensionContext } from './chrome';

const AUTH_TOKEN_KEY = 'auth_token';
const AUTH_USER_KEY = 'auth_user';

const AUTH_BASE_URL = import.meta.env.VITE_AUTH_URL || 'https://mmps-a9baabab2459.herokuapp.com';

export async function getAuthToken(): Promise<string | null> {
  if (!isExtensionContext()) {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  }

  return new Promise((resolve) => {
    chrome.storage.local.get(AUTH_TOKEN_KEY, (result) => {
      resolve(result[AUTH_TOKEN_KEY] || null);
    });
  });
}

export async function getAuthUser(): Promise<AuthUser | null> {
  if (!isExtensionContext()) {
    const stored = localStorage.getItem(AUTH_USER_KEY);
    return stored ? JSON.parse(stored) : null;
  }

  return new Promise((resolve) => {
    chrome.storage.local.get(AUTH_USER_KEY, (result) => {
      resolve(result[AUTH_USER_KEY] || null);
    });
  });
}

async function saveAuth(token: string, user: AuthUser): Promise<void> {
  if (!isExtensionContext()) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    return;
  }

  return new Promise((resolve) => {
    chrome.storage.local.set({ [AUTH_TOKEN_KEY]: token, [AUTH_USER_KEY]: user }, resolve);
  });
}

async function clearAuth(): Promise<void> {
  if (!isExtensionContext()) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    return;
  }

  return new Promise((resolve) => {
    chrome.storage.local.remove([AUTH_TOKEN_KEY, AUTH_USER_KEY], resolve);
  });
}

async function fetchAndSaveUser(token: string): Promise<AuthUser> {
  const response = await fetch(`${AUTH_BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const result = await response.json();
  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to get user profile');
  }

  const user: AuthUser = result.data;
  await saveAuth(token, user);
  return user;
}

export async function login(): Promise<AuthUser | null> {
  if (!isExtensionContext()) {
    window.open(`${AUTH_BASE_URL}/api/auth/telegram?app=companion`, '_blank');
    return null;
  }

  const extensionId = chrome.runtime.id;
  const authUrl = `${AUTH_BASE_URL}/api/auth/telegram?app=companion&callback_url=${encodeURIComponent(extensionId)}`;

  // Open auth in a new browser tab
  const tab = await chrome.tabs.create({ url: authUrl });

  // Wait for the success page to send us the token via chrome.runtime.sendMessage
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Login timed out'));
    }, 120000); // 2 minute timeout

    const onTabClosed = (tabId: number) => {
      if (tabId === tab.id) {
        cleanup();
        reject(new Error('Auth tab was closed'));
      }
    };

    const cleanup = () => {
      clearTimeout(timeout);
      chrome.tabs.onRemoved.removeListener(onTabClosed);
    };

    chrome.tabs.onRemoved.addListener(onTabClosed);

    // The AUTH_CALLBACK message is handled by the background script,
    // which forwards it to us via storage change
    const onStorageChange = (changes: { [key: string]: chrome.storage.StorageChange }) => {
      if (changes[AUTH_TOKEN_KEY]?.newValue) {
        chrome.storage.onChanged.removeListener(onStorageChange);
        cleanup();
        // Close the auth tab
        if (tab.id) chrome.tabs.remove(tab.id).catch(() => {});
        getAuthUser().then(resolve).catch(reject);
      }
    };

    chrome.storage.onChanged.addListener(onStorageChange);
  });
}

export async function logout(): Promise<void> {
  const token = await getAuthToken();

  if (token) {
    try {
      await fetch(`${AUTH_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Best effort — clear local state regardless
    }
  }

  await clearAuth();
}

// Exported for use by background script
export { AUTH_BASE_URL, fetchAndSaveUser };
