import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, setLogLevel, persistentLocalCache, persistentMultipleTabManager, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Auth
export const auth = getAuth(app);

// Suppress reachability warning logs in sandboxed iframe environment
try {
  setLogLevel('silent');
} catch {
  // ignore
}

const configuredDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

// Initialize Firestore with persistent IndexedDB offline cache and reliable long-polling transport
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
    experimentalForceLongPolling: true,
    ignoreUndefinedProperties: true,
  },
  configuredDatabaseId
);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function reportFirestoreNonFatal(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo;
export function reportFirestoreNonFatal(
  contextMessage: string,
  error: unknown
): FirestoreErrorInfo;
export function reportFirestoreNonFatal(
  errorOrContext: unknown,
  operationTypeOrError: OperationType | unknown,
  path: string | null = null
): FirestoreErrorInfo {
  if (
    typeof operationTypeOrError === 'string' &&
    Object.values(OperationType).includes(operationTypeOrError as OperationType)
  ) {
    const errInfo = buildFirestoreErrorInfo(errorOrContext, operationTypeOrError as OperationType, path);
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    return errInfo;
  }
  const contextPath = typeof errorOrContext === 'string' ? errorOrContext : path;
  const errInfo = buildFirestoreErrorInfo(operationTypeOrError, OperationType.GET, contextPath);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = reportFirestoreNonFatal(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(attempt = 1) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (attempt < 2) {
        setTimeout(() => {
          void testConnection(attempt + 1);
        }, 1500);
        return;
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
) {
  try {
    const connKey = 'hamrolms_conn_checked_v1';
    if (!sessionStorage.getItem(connKey)) {
      sessionStorage.setItem(connKey, '1');
      void testConnection();
    }
  } catch {}
}

const QUOTA_COOLDOWN_KEY = 'hamrolms_quota_cooldown_until';
let quotaExceededUntil = 0;
try {
  if (typeof sessionStorage !== 'undefined') {
    const stored = Number(sessionStorage.getItem(QUOTA_COOLDOWN_KEY) || 0);
    if (stored > Date.now()) {
      quotaExceededUntil = stored;
    }
  }
} catch {}

export function isFirestoreQuotaCooldownActive(): boolean {
  if (Date.now() >= quotaExceededUntil) {
    if (quotaExceededUntil > 0) {
      quotaExceededUntil = 0;
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(QUOTA_COOLDOWN_KEY);
        }
      } catch {}
    }
    return false;
  }
  return true;
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'resource-exhausted' ||
    message.toLowerCase().includes('quota') ||
    message.includes('RESOURCE_EXHAUSTED')
  );
}

export function markFirestoreQuotaExceeded(cooldownMs = 10 * 60 * 1000): void {
  const nextUntil = Date.now() + cooldownMs;
  if (nextUntil > quotaExceededUntil) {
    quotaExceededUntil = nextUntil;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(QUOTA_COOLDOWN_KEY, String(quotaExceededUntil));
      }
    } catch {}
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(
          new CustomEvent('hamrolms:quota-cooldown', {
            detail: { until: quotaExceededUntil },
          })
        );
      } catch {}
    }
  }
}

const PUBLIC_CATALOG_CLIENT_TTL_MS = 6 * 60 * 60 * 1000;
const PUBLIC_CATALOG_STORAGE_KEY = 'hamrolms_public_catalog_cache_v2';
const LEGACY_PUBLIC_CATALOG_STORAGE_KEY = 'hamrolms_public_catalog_cache_v1';
let cachedPublicCatalogData: Record<string, any> | null = null;
let cachedPublicCatalogAt = 0;
let inflightPublicCatalogPromise: Promise<Record<string, any> | null> | null = null;

function readStoredPublicCatalog(): { data: Record<string, any>; cachedAt: number } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PUBLIC_CATALOG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.data && typeof parsed.cachedAt === 'number') {
      return { data: parsed.data as Record<string, any>, cachedAt: parsed.cachedAt };
    }
  } catch {}
  return null;
}

function writeStoredPublicCatalog(data: Record<string, any>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      PUBLIC_CATALOG_STORAGE_KEY,
      JSON.stringify({ data, cachedAt: Date.now() })
    );
  } catch {}
}

export function invalidateServerPublicCatalogCache(): void {
  cachedPublicCatalogData = null;
  cachedPublicCatalogAt = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PUBLIC_CATALOG_STORAGE_KEY);
      localStorage.removeItem(LEGACY_PUBLIC_CATALOG_STORAGE_KEY);
    }
  } catch {}
}

export async function fetchServerPublicCatalog(
  timeoutMs = 3000,
  options?: { forceFresh?: boolean }
): Promise<Record<string, any> | null> {
  if (typeof fetch !== 'function') return null;
  const forceFresh = Boolean(options?.forceFresh);
  const now = Date.now();
  if (!forceFresh && cachedPublicCatalogData && now - cachedPublicCatalogAt < PUBLIC_CATALOG_CLIENT_TTL_MS) {
    return cachedPublicCatalogData;
  }
  if (!forceFresh) {
    const stored = readStoredPublicCatalog();
    if (stored && now - stored.cachedAt < PUBLIC_CATALOG_CLIENT_TTL_MS) {
      cachedPublicCatalogData = stored.data;
      cachedPublicCatalogAt = stored.cachedAt;
      return stored.data;
    }
  }
  if (!forceFresh && inflightPublicCatalogPromise) {
    return inflightPublicCatalogPromise;
  }

  const requestPromise = (async (): Promise<Record<string, any> | null> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const url = forceFresh ? '/api/public-catalog?fresh=1' : '/api/public-catalog';
      const res = await fetch(url, {
        credentials: 'same-origin',
        ...(forceFresh ? { cache: 'no-store' } : {}),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && typeof data === 'object') {
        const record = data as Record<string, any>;
        cachedPublicCatalogData = record;
        cachedPublicCatalogAt = Date.now();
        writeStoredPublicCatalog(record);
        return record;
      }
      return null;
    } catch {
      const stored = readStoredPublicCatalog();
      if (stored) {
        cachedPublicCatalogData = stored.data;
        cachedPublicCatalogAt = stored.cachedAt;
        return stored.data;
      }
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      if (!forceFresh && inflightPublicCatalogPromise === requestPromise) {
        inflightPublicCatalogPromise = null;
      }
    }
  })();

  if (!forceFresh) {
    inflightPublicCatalogPromise = requestPromise;
  }
  return requestPromise;
}
