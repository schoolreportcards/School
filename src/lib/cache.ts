const CACHE_PREFIX = 'src-cache-v1:';

export function readCache<T>(uid: string, key: string): T | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}:${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeCache<T>(uid: string, key: string, value: T): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${CACHE_PREFIX}${uid}:${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function removeCacheKey(uid: string, key: string): void {
  if (!uid) return;
  try {
    localStorage.removeItem(`${CACHE_PREFIX}${uid}:${key}`);
  } catch {
    // Ignore
  }
}

export function clearUserCache(uid: string): void {
  if (!uid) return;
  try {
    const prefix = `${CACHE_PREFIX}${uid}:`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
