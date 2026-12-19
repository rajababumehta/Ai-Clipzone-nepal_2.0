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
  void testConnection();
}

let quotaExceededUntil = 0;

export function isFirestoreQuotaCooldownActive(): boolean {
  return Date.now() < quotaExceededUntil;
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

export function markFirestoreQuotaExceeded(cooldownMs = 5 * 60 * 1000): void {
  quotaExceededUntil = Date.now() + cooldownMs;
}

export async function fetchServerPublicCatalog(timeoutMs = 3000): Promise<Record<string, any> | null> {
  if (typeof fetch !== 'function') return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch('/api/public-catalog', {
      credentials: 'same-origin',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? (data as Record<string, any>) : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
