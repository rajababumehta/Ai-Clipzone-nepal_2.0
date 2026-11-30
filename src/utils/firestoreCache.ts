/**
 * Centralized Cache, Request Deduplication, and Firestore Resilience Utilities
 *
 * Security & Separation Policy:
 * - Public caches (course catalog, course detail metadata, public site branding,
 *   FAQs, public sub-admin display profiles) live in `hlms_pub:*` (localStorage + memory).
 *   They MUST NEVER store passwords, auth tokens, activation keys, secret admin/sub-admin
 *   codes, or private student/payment proof records.
 * - Private user/session caches live in `hlms_priv:*` (sessionStorage + memory) and are
 *   wiped cleanly on logout/session clear.
 */

export type CacheScope = 'public' | 'private';

export const CACHE_TTLS = {
  COURSE_LIST_MS: 15 * 60 * 1000,        // 15 minutes fresh
  COURSE_LIST_STALE_MS: 60 * 60 * 1000,  // 60 minutes stale-while-revalidate window
  COURSE_DETAIL_MS: 15 * 60 * 1000,
  SYSTEM_CONFIG_MS: 30 * 60 * 1000,      // 30 minutes fresh for branding/QR/FAQs
  SYSTEM_CONFIG_STALE_MS: 4 * 60 * 60 * 1000,
  SUBADMIN_PROFILES_MS: 15 * 60 * 1000,
  NOTIFICATIONS_MS: 5 * 60 * 1000,       // 5 minutes fresh
  LIVE_SESSIONS_MS: 2 * 60 * 1000,       // 2 minutes fresh when inactive
  PRIVATE_KEYS_MS: 5 * 60 * 1000,        // 5 minutes fresh for student key validation
} as const;

export const CACHE_KEYS = {
  COURSES_ALL: 'courses:catalog:v2',
  COURSES_DELETED_IDS: 'courses:deleted_ids:v2',
  COURSE_DETAIL_PREFIX: 'courses:detail:v2:',
  CATALOG_VERSION: 'courses:version:v2',
  SYSTEM_DOC_PREFIX: 'system:doc:v2:',
  PUBLIC_SUBADMINS: 'subadmins:public_profiles:v2',
  NOTIFICATIONS_PAGE_1: 'notifications:page1:v2',
  PRIVATE_ACTIVE_KEYS: 'student:active_keys:v2',
  PRIVATE_LAST_KEY_CHECK: 'student:last_key_check:v2',
} as const;

interface CacheEnvelope<T> {
  data: T;
  cachedAt: number;
  version?: number;
}

const memoryPublicCache = new Map<string, CacheEnvelope<unknown>>();
const memoryPrivateCache = new Map<string, CacheEnvelope<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const lastRevalidateTimestamp = new Map<string, number>();

const PUBLIC_PREFIX = 'hlms_pub:';
const PRIVATE_PREFIX = 'hlms_priv:';

function getStorage(scope: CacheScope): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return scope === 'public' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function getMemoryMap(scope: CacheScope): Map<string, CacheEnvelope<unknown>> {
  return scope === 'public' ? memoryPublicCache : memoryPrivateCache;
}

function prefixedKey(key: string, scope: CacheScope): string {
  return `${scope === 'public' ? PUBLIC_PREFIX : PRIVATE_PREFIX}${key}`;
}

export function readCacheEntry<T>(
  key: string,
  scope: CacheScope = 'public'
): CacheEnvelope<T> | null {
  const mem = getMemoryMap(scope).get(key) as CacheEnvelope<T> | undefined;
  if (mem && typeof mem.cachedAt === 'number') {
    return mem;
  }
  const storage = getStorage(scope);
  if (!storage) return null;
  try {
    const raw = storage.getItem(prefixedKey(key, scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.cachedAt !== 'number' || !('data' in parsed)) {
      return null;
    }
    getMemoryMap(scope).set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCacheEntry<T>(
  key: string,
  data: T,
  scope: CacheScope = 'public',
  version?: number
): CacheEnvelope<T> {
  const envelope: CacheEnvelope<T> = {
    data,
    cachedAt: Date.now(),
    ...(typeof version === 'number' ? { version } : {}),
  };
  getMemoryMap(scope).set(key, envelope);
  const storage = getStorage(scope);
  if (storage) {
    try {
      storage.setItem(prefixedKey(key, scope), JSON.stringify(envelope));
    } catch {
      // Ignore QuotaExceededError gracefully; memory cache still works
    }
  }
  return envelope;
}

export function removeCacheEntry(key: string, scope: CacheScope = 'public'): void {
  getMemoryMap(scope).delete(key);
  lastRevalidateTimestamp.delete(`${scope}:${key}`);
  const storage = getStorage(scope);
  if (storage) {
    try {
      storage.removeItem(prefixedKey(key, scope));
    } catch {}
  }
}

export function removeCacheByPrefix(prefix: string, scope: CacheScope = 'public'): void {
  const mem = getMemoryMap(scope);
  for (const k of Array.from(mem.keys())) {
    if (k.startsWith(prefix)) {
      mem.delete(k);
    }
  }
  for (const k of Array.from(lastRevalidateTimestamp.keys())) {
    if (k.startsWith(`${scope}:${prefix}`)) {
      lastRevalidateTimestamp.delete(k);
    }
  }
  const storage = getStorage(scope);
  if (storage) {
    try {
      const fullPrefix = prefixedKey(prefix, scope);
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && key.startsWith(fullPrefix)) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => storage.removeItem(k));
    } catch {}
  }
}

export function clearPrivateSessionCaches(): void {
  memoryPrivateCache.clear();
  for (const k of Array.from(lastRevalidateTimestamp.keys())) {
    if (k.startsWith('private:')) {
      lastRevalidateTimestamp.delete(k);
    }
  }
  const storage = getStorage('private');
  if (storage) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && key.startsWith(PRIVATE_PREFIX)) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => storage.removeItem(k));
    } catch {}
  }
}

/**
 * Deduplicate simultaneous identical async requests across components/StrictMode.
 */
export function dedupeInFlight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const promise = Promise.resolve()
    .then(() => fetcher())
    .finally(() => {
      if (inFlightRequests.get(key) === promise) {
        inFlightRequests.delete(key);
      }
    });
  inFlightRequests.set(key, promise);
  return promise;
}

export interface CachedFetchOptions<T> {
  key: string;
  scope?: CacheScope;
  ttlMs: number;
  staleTtlMs?: number;
  forceRefresh?: boolean;
  version?: number;
  fetcher: () => Promise<T>;
  onBackgroundUpdate?: (freshData: T) => void;
}

export interface CachedFetchResult<T> {
  data: T;
  fromCache: boolean;
  stale: boolean;
}

/**
 * Stale-while-revalidate + in-flight deduplication cache reader.
 * - Fresh hit (age < ttlMs): returns immediately with 0 Firestore reads.
 * - Stale hit (ttlMs <= age < staleTtlMs): returns cached data immediately and refreshes once in background.
 * - Miss or forceRefresh: executes deduplicated network fetch and persists result.
 */
export async function getCachedOrFetch<T>(
  options: CachedFetchOptions<T>
): Promise<CachedFetchResult<T>> {
  const {
    key,
    scope = 'public',
    ttlMs,
    staleTtlMs = ttlMs * 4,
    forceRefresh = false,
    version,
    fetcher,
    onBackgroundUpdate,
  } = options;

  const entry = readCacheEntry<T>(key, scope);
  const now = Date.now();
  const versionMatches =
    version === undefined || entry?.version === undefined || entry.version === version;

  if (!forceRefresh && entry && versionMatches) {
    const age = now - entry.cachedAt;
    if (age < ttlMs) {
      return { data: entry.data, fromCache: true, stale: false };
    }
    if (age < staleTtlMs) {
      const throttleKey = `${scope}:${key}`;
      const lastBg = lastRevalidateTimestamp.get(throttleKey) || 0;
      if (now - lastBg > 30_000) {
        lastRevalidateTimestamp.set(throttleKey, now);
        void dedupeInFlight(`bg:${throttleKey}`, async () => {
          const fresh = await fetcher();
          writeCacheEntry(key, fresh, scope, version);
          if (onBackgroundUpdate) {
            onBackgroundUpdate(fresh);
          }
          return fresh;
        }).catch(() => {
          // Swallow background refresh errors silently; caller already has valid stale cache
        });
      }
      return { data: entry.data, fromCache: true, stale: true };
    }
  }

  try {
    const fresh = await dedupeInFlight(`fg:${scope}:${key}`, async () => {
      const data = await fetcher();
      writeCacheEntry(key, data, scope, version);
      return data;
    });
    return { data: fresh, fromCache: false, stale: false };
  } catch (err) {
    // Graceful quota/offline fallback: return stale cache if available
    if (entry) {
      return { data: entry.data, fromCache: true, stale: true };
    }
    throw err;
  }
}

// ============================================================================
// COURSE & SYSTEM CACHE INVALIDATION HELPERS
// ============================================================================

export function getCachedCatalogVersion(): number {
  const entry = readCacheEntry<number>(CACHE_KEYS.CATALOG_VERSION, 'public');
  return typeof entry?.data === 'number' ? entry.data : 0;
}

export function setCachedCatalogVersion(version: number): void {
  if (typeof version === 'number' && version > 0) {
    writeCacheEntry(CACHE_KEYS.CATALOG_VERSION, version, 'public');
  }
}

export function invalidateCourseCache(courseId?: string): void {
  removeCacheEntry(CACHE_KEYS.COURSES_ALL, 'public');
  if (courseId) {
    removeCacheEntry(`${CACHE_KEYS.COURSE_DETAIL_PREFIX}${courseId}`, 'public');
  } else {
    removeCacheByPrefix(CACHE_KEYS.COURSE_DETAIL_PREFIX, 'public');
  }
}

export function patchCourseInCache<T extends { id: string }>(updatedCourse: T): void {
  writeCacheEntry(`${CACHE_KEYS.COURSE_DETAIL_PREFIX}${updatedCourse.id}`, updatedCourse, 'public');
  const existingList = readCacheEntry<T[]>(CACHE_KEYS.COURSES_ALL, 'public');
  if (existingList && Array.isArray(existingList.data)) {
    const idx = existingList.data.findIndex((c) => c.id === updatedCourse.id);
    const nextList =
      idx >= 0
        ? existingList.data.map((c, i) => (i === idx ? updatedCourse : c))
        : [...existingList.data, updatedCourse];
    writeCacheEntry(CACHE_KEYS.COURSES_ALL, nextList, 'public', existingList.version);
  }
  try {
    if (typeof window !== 'undefined' && existingList) {
      // Keep legacy key synchronized for instant warm boot compatibility
      window.localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(readCacheEntry<T[]>(CACHE_KEYS.COURSES_ALL, 'public')?.data || []));
    }
  } catch {}
}

export function removeCourseFromCache<T extends { id: string }>(courseId: string): void {
  removeCacheEntry(`${CACHE_KEYS.COURSE_DETAIL_PREFIX}${courseId}`, 'public');
  const existingList = readCacheEntry<T[]>(CACHE_KEYS.COURSES_ALL, 'public');
  if (existingList && Array.isArray(existingList.data)) {
    const nextList = existingList.data.filter((c) => c.id !== courseId);
    writeCacheEntry(CACHE_KEYS.COURSES_ALL, nextList, 'public', existingList.version);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(nextList));
      }
    } catch {}
  }
}

export function invalidateSystemCache(docId?: string): void {
  if (docId) {
    removeCacheEntry(`${CACHE_KEYS.SYSTEM_DOC_PREFIX}${docId}`, 'public');
  } else {
    removeCacheByPrefix(CACHE_KEYS.SYSTEM_DOC_PREFIX, 'public');
  }
}

export function invalidatePublicSubAdminsCache(): void {
  removeCacheEntry(CACHE_KEYS.PUBLIC_SUBADMINS, 'public');
}

export function invalidateNotificationsCache(): void {
  removeCacheEntry(CACHE_KEYS.NOTIFICATIONS_PAGE_1, 'public');
}

// ============================================================================
// FIRESTORE ERROR CLASSIFICATION (QUOTA, PERMISSIONS, OFFLINE)
// ============================================================================

export type FirestoreErrorCategory = 'quota' | 'permission' | 'offline' | 'unauthenticated' | 'unknown';

export function extractErrorMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || '';
  if (typeof err === 'object' && 'message' in err) {
    return String((err as { message?: unknown }).message || '');
  }
  return String(err);
}

export function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code || '').toLowerCase();
  }
  return '';
}

export function isQuotaExceededError(err: unknown): boolean {
  const code = extractErrorCode(err);
  const msg = extractErrorMessage(err).toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('daily usage limit')
  );
}

export function isPermissionDeniedError(err: unknown): boolean {
  const code = extractErrorCode(err);
  const msg = extractErrorMessage(err).toLowerCase();
  return (
    code.includes('permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

export function isOfflineError(err: unknown): boolean {
  const code = extractErrorCode(err);
  const msg = extractErrorMessage(err).toLowerCase();
  return (
    code.includes('unavailable') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to get document because the client is offline') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
}

export function classifyFirestoreError(err: unknown): {
  category: FirestoreErrorCategory;
  userMessage: string;
  retryable: boolean;
} {
  if (isQuotaExceededError(err)) {
    return {
      category: 'quota',
      userMessage: 'Service is temporarily busy due to high traffic. Showing cached data where available — please retry shortly.',
      retryable: true,
    };
  }
  if (isPermissionDeniedError(err)) {
    return {
      category: 'permission',
      userMessage: 'You do not have permission to access this resource. Please sign in again or contact support.',
      retryable: false,
    };
  }
  if (isOfflineError(err)) {
    return {
      category: 'offline',
      userMessage: 'You appear to be offline. Showing saved data until your connection returns.',
      retryable: true,
    };
  }
  const code = extractErrorCode(err);
  if (code.includes('unauthenticated')) {
    return {
      category: 'unauthenticated',
      userMessage: 'Session expired. Refreshing authentication...',
      retryable: true,
    };
  }
  return {
    category: 'unknown',
    userMessage: 'Could not load the latest data right now. Please try again.',
    retryable: true,
  };
}
