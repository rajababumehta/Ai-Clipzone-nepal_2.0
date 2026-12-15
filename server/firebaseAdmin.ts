import type { App } from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import type { Messaging } from 'firebase-admin/messaging';
import { readAppletConfig } from './appletConfig.ts';

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;
let cachedMessaging: Messaging | null = null;
let initAttempted = false;
let initPromise: Promise<App | null> | null = null;
let initError: string | null = null;

function isValidFirestoreDatabaseId(val?: string): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) return false;
  return true;
}

export function getConfiguredDatabaseId(): string {
  const appletCfg = readAppletConfig();
  if (isValidFirestoreDatabaseId(appletCfg.firestoreDatabaseId)) {
    return appletCfg.firestoreDatabaseId.trim();
  }
  if (isValidFirestoreDatabaseId(process.env.FIREBASE_DATABASE_ID)) {
    return process.env.FIREBASE_DATABASE_ID!.trim();
  }
  return '(default)';
}

export function getConfiguredProjectId(): string {
  const appletCfg = readAppletConfig();
  if (appletCfg.projectId?.trim()) {
    return appletCfg.projectId.trim();
  }
  return process.env.FIREBASE_PROJECT_ID?.trim() || '';
}

function parseServiceAccountFromEnv(): Record<string, any> | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const jsonStr = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf-8');
      const parsed = JSON.parse(jsonStr);
      if (parsed && parsed.client_email && parsed.private_key) {
        parsed.private_key = String(parsed.private_key).replace(/\\n/g, '\n');
        return parsed;
      }
    } catch (err) {
      console.error('[FirebaseAdmin] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:', err);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  const projectId = getConfiguredProjectId();
  if (clientEmail && privateKey && projectId) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

export function hasAdminSdkCredentialsConfigured(): boolean {
  return Boolean(
    parseServiceAccountFromEnv() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.FUNCTION_TARGET?.trim()
  );
}

export async function ensureFirebaseAdminReady(): Promise<App | null> {
  if (cachedApp) return cachedApp;
  if (initAttempted) return cachedApp;
  if (initPromise) return initPromise;

  const projectId = getConfiguredProjectId();
  const serviceAccount = parseServiceAccountFromEnv();
  const hasAdc = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || process.env.FUNCTION_TARGET?.trim()
  );

  if (!serviceAccount && !hasAdc) {
    initAttempted = true;
    initError =
      'Using Firestore REST adapter (set FIREBASE_SERVICE_ACCOUNT_JSON for full Admin SDK privileges).';
    return null;
  }

  if (serviceAccount && projectId && serviceAccount.project_id && serviceAccount.project_id !== projectId) {
    initAttempted = true;
    initError = `Service account project_id (${serviceAccount.project_id}) does not match configured Firebase project (${projectId}). Using Firestore REST adapter.`;
    console.warn(`[FirebaseAdmin] ${initError}`);
    return null;
  }

  initPromise = (async () => {
    try {
      const [appMod, fsMod, authMod, msgMod] = await Promise.all([
        import('firebase-admin/app'),
        import('firebase-admin/firestore'),
        import('firebase-admin/auth'),
        import('firebase-admin/messaging'),
      ]);

      if (appMod.getApps().length > 0) {
        cachedApp = appMod.getApps()[0];
      } else if (serviceAccount) {
        cachedApp = appMod.initializeApp({
          credential: appMod.cert(serviceAccount as any),
          projectId: projectId || serviceAccount.project_id || undefined,
        });
      } else {
        cachedApp = appMod.initializeApp({
          credential: appMod.applicationDefault(),
          projectId: projectId || undefined,
        });
      }

      if (cachedApp) {
        const databaseId = getConfiguredDatabaseId();
        cachedDb =
          databaseId && databaseId !== '(default)'
            ? fsMod.getFirestore(cachedApp, databaseId)
            : fsMod.getFirestore(cachedApp);
        cachedAuth = authMod.getAuth(cachedApp);
        cachedMessaging = msgMod.getMessaging(cachedApp);
      }

      initError = null;
      return cachedApp;
    } catch (err: any) {
      initError = err?.message || 'Failed to initialize Firebase Admin SDK';
      console.error('[FirebaseAdmin] Initialization error:', initError);
      return null;
    } finally {
      initAttempted = true;
      initPromise = null;
    }
  })();

  return initPromise;
}

export function initializeFirebaseAdmin(): App | null {
  if (!initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedApp;
}

export function markAdminSdkUnusable(reason: string): void {
  cachedDb = null;
  cachedAuth = null;
  cachedMessaging = null;
  cachedApp = null;
  initAttempted = true;
  initError = reason;
}

export function getAdminDb(): Firestore | null {
  if (!cachedDb && !initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedDb;
}

export function getAdminAuth(): Auth | null {
  if (!cachedAuth && !initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedAuth;
}

export function getAdminMessaging(): Messaging | null {
  if (!cachedMessaging && !initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedMessaging;
}

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(cachedDb || hasAdminSdkCredentialsConfigured());
}

export function getFirebaseAdminInitError(): string | null {
  if (!initAttempted) {
    initializeFirebaseAdmin();
  }
  return initError;
}
