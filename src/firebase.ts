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
} catch (e) {
  // ignore
}

// Initialize Firestore with persistent IndexedDB offline cache and auto-detected fast streaming transport
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  },
  firebaseConfig.firestoreDatabaseId
);

function decodeFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const values = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return values.map(decodeFirestoreRestValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const key of Object.keys(fields)) {
      out[key] = decodeFirestoreRestValue(fields[key]);
    }
    return out;
  }
  return undefined;
}

export interface CoreCatalogSnapshot {
  courses: any[] | null;
  config: Record<string, any> | null;
  subAdmins: any[] | null;
  subAdminsResolved?: boolean;
  hiddenCourseIds?: string[];
  liveFetched?: boolean;
  coursesSeeded?: boolean;
}

export interface SecondarySettingsSnapshot {
  siteSettings: Record<string, any> | null;
  paymentQr: Record<string, any> | null;
  faqs: any[] | null;
  liveSessions: any[] | null;
}

export interface PublicBootstrapSnapshot extends CoreCatalogSnapshot, SecondarySettingsSnapshot {}

function decodeFirestoreDocItem(docItem: any): Record<string, any> {
  const obj: Record<string, any> = {};
  const fields = docItem?.fields || {};
  for (const k of Object.keys(fields)) {
    obj[k] = decodeFirestoreRestValue(fields[k]);
  }
  const docId = String(docItem?.name?.split('/').pop() || obj.id || '');
  return { ...obj, id: docId };
}

const REST_BOOTSTRAP_CACHE_KEY = 'clipzone_rest_bootstrap_cache_v1';
const REST_BOOTSTRAP_CACHE_TTL_MS = 180_000;
const QUOTA_COOLDOWN_KEY = 'clipzone_firestore_quota_until';
const QUOTA_COOLDOWN_MS = 180_000;

let quotaBlockedUntilMem = 0;

export function isFirestoreQuotaError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  const status = Number((err as { status?: unknown })?.status || 0);
  const message = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    status === 429 ||
    code === 'resource-exhausted' ||
    code.includes('resource-exhausted') ||
    message.includes('quota exceeded') ||
    message.includes('resource_exhausted') ||
    message.includes('resource-exhausted') ||
    message.includes('free daily read units') ||
    message.includes('429')
  );
}

export function markFirestoreQuotaExceeded(): void {
  const until = Date.now() + QUOTA_COOLDOWN_MS;
  quotaBlockedUntilMem = until;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(QUOTA_COOLDOWN_KEY, String(until));
    }
  } catch {}
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hamrolms:quota-cooldown', { detail: { until } }));
    }
  } catch {}
}

export function isFirestoreQuotaCooldownActive(): boolean {
  const now = Date.now();
  if (now < quotaBlockedUntilMem) return true;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = Number(localStorage.getItem(QUOTA_COOLDOWN_KEY) || 0);
      if (stored > now) {
        quotaBlockedUntilMem = stored;
        return true;
      }
    }
  } catch {}
  return false;
}

function getSsrBootstrapClient(): Record<string, any> | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as any).__HAMROLMS_BOOTSTRAP__;
  return raw && typeof raw === 'object' ? (raw as Record<string, any>) : null;
}

function readCachedRestBootstrap(): PublicBootstrapSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(REST_BOOTSTRAP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.ts || !parsed.data) return null;
    if (Date.now() - Number(parsed.ts) > REST_BOOTSTRAP_CACHE_TTL_MS) return null;
    return parsed.data as PublicBootstrapSnapshot;
  } catch {
    return null;
  }
}

function writeCachedRestBootstrap(patch: Partial<PublicBootstrapSnapshot>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const existing = readCachedRestBootstrap() || {
      courses: null,
      config: null,
      subAdmins: null,
      siteSettings: null,
      paymentQr: null,
      faqs: null,
      liveSessions: null,
    };
    const merged: PublicBootstrapSnapshot = {
      ...existing,
      ...patch,
    };
    localStorage.setItem(
      REST_BOOTSTRAP_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), data: merged })
    );
  } catch {}
}

export function clearCachedRestBootstrap(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(REST_BOOTSTRAP_CACHE_KEY);
    }
  } catch {}
}

export async function fetchServerPublicCatalog(
  timeoutMs = 5000,
  forceFresh = false
): Promise<PublicBootstrapSnapshot | null> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = forceFresh ? '/api/public-catalog?fresh=1' : '/api/public-catalog';
    const res = await fetch(endpoint, {
      signal: controller.signal,
      ...(forceFresh ? { cache: 'no-store' as RequestCache } : {}),
    });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || typeof json !== 'object') return null;
    if (json.quotaCooldownActive) {
      markFirestoreQuotaExceeded();
    }
    const snap: PublicBootstrapSnapshot = {
      courses: Array.isArray(json.courses) ? json.courses : null,
      config: {
        deletedCourseIds: Array.isArray(json.deletedCourseIds) ? json.deletedCourseIds : [],
        courses_seeded: Boolean(json.coursesSeeded),
      },
      subAdmins: Array.isArray(json.subAdmins) ? json.subAdmins : null,
      subAdminsResolved: Boolean(json.subAdminsResolved),
      hiddenCourseIds: Array.isArray(json.hiddenCourseIds) ? json.hiddenCourseIds.map(String) : [],
      liveFetched: Boolean(json.liveFetched),
      coursesSeeded: Boolean(json.coursesSeeded),
      siteSettings: json.siteSettings || null,
      paymentQr: json.paymentQr || null,
      faqs: Array.isArray(json.faqs) ? json.faqs : null,
      liveSessions: Array.isArray(json.liveSessions) ? json.liveSessions : null,
    };
    if (snap.liveFetched) {
      writeCachedRestBootstrap(snap);
    }
    return snap;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function canUseFirestoreRest(): boolean {
  return Boolean(
    typeof fetch !== 'undefined' &&
      firebaseConfig?.projectId &&
      firebaseConfig?.firestoreDatabaseId &&
      !isFirestoreQuotaCooldownActive()
  );
}

function getFirestoreRestBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
}

async function fetchRestDocSafe(
  baseUrl: string,
  docPath: string,
  signal: AbortSignal
): Promise<Record<string, any> | null> {
  try {
    const res = await fetch(`${baseUrl}/${docPath}`, { signal, cache: 'no-store' });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.fields) return null;
    return decodeFirestoreDocItem(json);
  } catch {
    return null;
  }
}

async function fetchRestCollectionSafe(
  baseUrl: string,
  colPath: string,
  pageSize: number,
  signal: AbortSignal
): Promise<any[] | null> {
  try {
    const res = await fetch(`${baseUrl}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      cache: 'no-store',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: colPath }],
          limit: pageSize,
        },
      }),
    });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    const items: any[] = [];
    for (const row of rows) {
      if (!row?.document?.fields) continue;
      items.push(decodeFirestoreDocItem(row.document));
    }
    return items;
  } catch {
    return null;
  }
}

function deriveClientSubAdminProfileId(code: string): string {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `HAMROLMS_PUBLIC_SUBADMIN_PROFILE_2026:${clean}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i + 1) * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `subprof_${p1}${p2}`;
}

async function fetchRestActiveSubAdminsSafe(
  baseUrl: string,
  signal: AbortSignal
): Promise<any[] | null> {
  try {
    const res = await fetch(`${baseUrl}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      cache: 'no-store',
      body: JSON.stringify({
        structuredQuery: {
          select: {
            fields: [
              { fieldPath: 'name' },
              { fieldPath: 'courseId' },
              { fieldPath: 'courseTitle' },
              { fieldPath: 'courseIds' },
              { fieldPath: 'courseTitles' },
              { fieldPath: 'avatarUrl' },
              { fieldPath: 'status' },
              { fieldPath: 'publicProfileId' },
              { fieldPath: 'updatedAt' },
              { fieldPath: 'createdAt' },
            ],
          },
          from: [{ collectionId: 'sub_admin_profiles' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'active' },
            },
          },
          limit: 100,
        },
      }),
    });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    const subs: any[] = [];
    for (const row of rows) {
      if (!row?.document?.fields) continue;
      const d = decodeFirestoreDocItem(row.document);
      if (d.status !== 'active' || !d.name) continue;
      const rawDocId = String(d.id || '').trim();
      const safeId = String(
        d.publicProfileId ||
          (rawDocId.startsWith('subprof_') ? rawDocId : deriveClientSubAdminProfileId(rawDocId)) ||
          String(d.name).trim()
      );
      // Public-safe fields only (never expose secret `code` or `activeDeviceId` from public bootstrap)
      subs.push({
        id: safeId,
        publicProfileId: safeId,
        name: String(d.name).trim(),
        courseId: String(d.courseId || ''),
        courseTitle: String(d.courseTitle || ''),
        courseIds: Array.isArray(d.courseIds) ? d.courseIds.map(String).filter(Boolean) : [],
        courseTitles: Array.isArray(d.courseTitles) ? d.courseTitles.map(String).filter(Boolean) : [],
        avatarUrl: d.avatarUrl ? String(d.avatarUrl) : undefined,
        status: 'active',
        createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
        updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
      });
    }
    subs.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    return subs;
  } catch {
    return null;
  }
}

export async function fetchCoursesViaRest(timeoutMs = 3500): Promise<any[] | null> {
  if (!canUseFirestoreRest()) {
    const srv = await fetchServerPublicCatalog(timeoutMs);
    return srv?.courses ?? null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const courses = await fetchRestCollectionSafe(getFirestoreRestBaseUrl(), 'courses', 100, controller.signal);
    if (courses !== null) return courses;
    const srv = await fetchServerPublicCatalog(timeoutMs);
    return srv?.courses ?? null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchCoreCatalogViaRest(timeoutMs = 5000, forceFresh = false): Promise<CoreCatalogSnapshot> {
  const boot = getSsrBootstrapClient();
  if (!forceFresh && boot && boot.liveFetched === true && boot.subAdminsResolved === true) {
    return {
      courses: Array.isArray(boot.courses) ? boot.courses : null,
      config: {
        deletedCourseIds: Array.isArray(boot.deletedCourseIds) ? boot.deletedCourseIds : [],
        courses_seeded: Boolean(boot.coursesSeeded),
      },
      subAdmins: Array.isArray(boot.subAdmins) ? boot.subAdmins : null,
      subAdminsResolved: true,
      hiddenCourseIds: Array.isArray(boot.hiddenCourseIds) ? boot.hiddenCourseIds.map(String) : [],
      liveFetched: true,
      coursesSeeded: Boolean(boot.coursesSeeded),
    };
  }

  const cached = !forceFresh ? readCachedRestBootstrap() : null;
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (!forceFresh && cached && cached.courses && (isOffline || cached.liveFetched === true)) {
    return {
      courses: cached.courses,
      config: cached.config,
      subAdmins: cached.subAdmins,
      subAdminsResolved: Boolean(cached.subAdminsResolved ?? (Array.isArray(cached.subAdmins) && cached.subAdmins.length > 0)),
      hiddenCourseIds: cached.hiddenCourseIds || [],
      liveFetched: Boolean(cached.liveFetched),
      coursesSeeded: Boolean(cached.coursesSeeded || cached.config?.courses_seeded),
    };
  }

  // Prefer server/CDN-cached /api/public-catalog before hitting Firestore REST directly from every client
  const srvFirst = await fetchServerPublicCatalog(timeoutMs, forceFresh);
  if (srvFirst && (srvFirst.liveFetched || !canUseFirestoreRest())) {
    return {
      courses: srvFirst.courses ?? (Array.isArray(boot?.courses) ? boot.courses : null),
      config: srvFirst.config ?? null,
      subAdmins: srvFirst.subAdmins ?? (Array.isArray(boot?.subAdmins) ? boot.subAdmins : null),
      subAdminsResolved: Boolean(srvFirst.subAdminsResolved || (boot?.subAdminsResolved && boot?.liveFetched)),
      hiddenCourseIds: srvFirst.hiddenCourseIds ?? (Array.isArray(boot?.hiddenCourseIds) ? boot.hiddenCourseIds.map(String) : []),
      liveFetched: Boolean(srvFirst.liveFetched),
      coursesSeeded: Boolean(srvFirst.coursesSeeded || srvFirst.config?.courses_seeded || boot?.coursesSeeded),
    };
  }

  if (!canUseFirestoreRest()) {
    return {
      courses: srvFirst?.courses ?? (Array.isArray(boot?.courses) ? boot.courses : null),
      config: srvFirst?.config ?? null,
      subAdmins: srvFirst?.subAdmins ?? (Array.isArray(boot?.subAdmins) ? boot.subAdmins : null),
      subAdminsResolved: Boolean(srvFirst?.subAdminsResolved || (boot?.subAdminsResolved && boot?.liveFetched)),
      hiddenCourseIds: srvFirst?.hiddenCourseIds ?? (Array.isArray(boot?.hiddenCourseIds) ? boot.hiddenCourseIds.map(String) : []),
      liveFetched: Boolean(srvFirst?.liveFetched),
      coursesSeeded: Boolean(srvFirst?.coursesSeeded || srvFirst?.config?.courses_seeded || boot?.coursesSeeded),
    };
  }

  const baseUrl = getFirestoreRestBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const [courses, config, subAdmins] = await Promise.all([
      fetchRestCollectionSafe(baseUrl, 'courses', 100, controller.signal),
      fetchRestDocSafe(baseUrl, 'system/config', controller.signal),
      fetchRestActiveSubAdminsSafe(baseUrl, controller.signal),
    ]);

    if (courses !== null || subAdmins !== null) {
      const hiddenCourseIds = Array.isArray(courses)
        ? courses
            .filter((c: any) => c && c.id && (c.isHidden === true || String(c.isHidden || '').toLowerCase() === 'true'))
            .map((c: any) => String(c.id))
        : [];
      const coursesSeeded = Boolean(config?.courses_seeded === true || (Array.isArray(courses) && courses.length > 0));
      const bothLive = courses !== null && subAdmins !== null;
      const subAdminsResolved = subAdmins !== null;
      if (bothLive) {
        writeCachedRestBootstrap({ courses, config, subAdmins, subAdminsResolved, hiddenCourseIds, liveFetched: true, coursesSeeded });
      }
      return { courses, config, subAdmins, subAdminsResolved, hiddenCourseIds, liveFetched: bothLive, coursesSeeded };
    }

    if (srvFirst) {
      return {
        courses: srvFirst.courses ?? courses,
        config: srvFirst.config ?? config,
        subAdmins: srvFirst.subAdmins ?? subAdmins,
        subAdminsResolved: Boolean(srvFirst.subAdminsResolved),
        hiddenCourseIds: srvFirst.hiddenCourseIds ?? (Array.isArray(boot?.hiddenCourseIds) ? boot.hiddenCourseIds.map(String) : []),
        liveFetched: Boolean(srvFirst.liveFetched),
        coursesSeeded: Boolean(srvFirst.coursesSeeded || srvFirst.config?.courses_seeded || config?.courses_seeded),
      };
    }
    return {
      courses: courses ?? null,
      config: config ?? null,
      subAdmins: subAdmins ?? null,
      subAdminsResolved: Boolean(subAdmins !== null),
      hiddenCourseIds: Array.isArray(boot?.hiddenCourseIds) ? boot.hiddenCourseIds.map(String) : [],
      liveFetched: false,
      coursesSeeded: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveProxyMediaToDataUrl(rawUrl?: string): Promise<string> {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!clean) return '';
  if (!clean.startsWith('/api/media/') || typeof fetch === 'undefined' || typeof FileReader === 'undefined') {
    return clean;
  }
  try {
    const res = await fetch(clean, { credentials: 'same-origin', cache: 'force-cache' });
    if (!res.ok) return clean;
    const blob = await res.blob();
    if (!blob || !blob.size || !blob.type.startsWith('image/')) {
      return clean;
    }
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' && reader.result.startsWith('data:image/') ? reader.result : clean);
      };
      reader.onerror = () => resolve(clean);
      reader.readAsDataURL(blob);
    });
  } catch {
    return clean;
  }
}

export async function fetchSecondarySettingsViaRest(timeoutMs = 2500, forceFresh = false): Promise<SecondarySettingsSnapshot> {
  const boot = getSsrBootstrapClient();
  if (
    !forceFresh &&
    boot?.liveFetched === true &&
    boot.siteSettings &&
    typeof boot.siteSettings === 'object'
  ) {
    return {
      siteSettings: boot.siteSettings || null,
      paymentQr: boot.paymentQr || null,
      faqs: Array.isArray(boot.faqs) ? boot.faqs : null,
      liveSessions: Array.isArray(boot.liveSessions) ? boot.liveSessions : null,
    };
  }

  const cached = !forceFresh ? readCachedRestBootstrap() : null;
  if (!forceFresh && cached && (cached.siteSettings || cached.paymentQr || cached.faqs || cached.liveSessions)) {
    return {
      siteSettings: cached.siteSettings,
      paymentQr: cached.paymentQr,
      faqs: cached.faqs,
      liveSessions: cached.liveSessions,
    };
  }

  const srvFirst = await fetchServerPublicCatalog(timeoutMs, forceFresh);
  if (srvFirst && (srvFirst.liveFetched || !canUseFirestoreRest())) {
    return {
      siteSettings: srvFirst.siteSettings ?? (boot?.liveFetched ? boot.siteSettings ?? null : null),
      paymentQr: srvFirst.paymentQr ?? (boot?.liveFetched ? boot.paymentQr ?? null : null),
      faqs: srvFirst.faqs ?? null,
      liveSessions: srvFirst.liveSessions ?? null,
    };
  }

  if (!canUseFirestoreRest()) {
    return {
      siteSettings: srvFirst?.siteSettings ?? (boot?.liveFetched ? boot.siteSettings ?? null : null),
      paymentQr: srvFirst?.paymentQr ?? (boot?.liveFetched ? boot.paymentQr ?? null : null),
      faqs: srvFirst?.faqs ?? null,
      liveSessions: srvFirst?.liveSessions ?? null,
    };
  }

  const baseUrl = getFirestoreRestBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const ssrHasSiteSettings = Boolean(
      !forceFresh &&
      boot?.liveFetched === true &&
      boot.siteSettings &&
      typeof boot.siteSettings === 'object'
    );
    const ssrHasPaymentQr = Boolean(
      !forceFresh &&
      boot?.liveFetched === true &&
      boot.paymentQr &&
      typeof boot.paymentQr === 'object'
    );
    const ssrHasFaqs = Boolean(
      !forceFresh &&
      boot?.liveFetched === true &&
      Array.isArray(boot.faqs)
    );
    const ssrHasLiveSessions = Boolean(
      !forceFresh &&
      boot?.liveFetched === true &&
      Array.isArray(boot.liveSessions)
    );

    const [siteSettings, paymentQr, faqsDoc, liveSessionsRaw] = await Promise.all([
      ssrHasSiteSettings ? Promise.resolve(boot!.siteSettings || null) : fetchRestDocSafe(baseUrl, 'system/site_settings', controller.signal),
      ssrHasPaymentQr ? Promise.resolve(boot!.paymentQr || null) : fetchRestDocSafe(baseUrl, 'system/payment_qr', controller.signal),
      ssrHasFaqs ? Promise.resolve({ items: boot!.faqs }) : fetchRestDocSafe(baseUrl, 'system/faqs', controller.signal),
      ssrHasLiveSessions ? Promise.resolve(boot!.liveSessions || []) : fetchRestCollectionSafe(baseUrl, 'live_sessions', 50, controller.signal),
    ]);
    const liveSessions = Array.isArray(liveSessionsRaw)
      ? [...liveSessionsRaw].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      : null;
    const result: SecondarySettingsSnapshot = {
      siteSettings: siteSettings ?? (boot?.liveFetched ? boot.siteSettings ?? null : null),
      paymentQr: paymentQr ?? (boot?.liveFetched ? boot.paymentQr ?? null : null),
      faqs: Array.isArray(faqsDoc?.items) ? faqsDoc.items : null,
      liveSessions,
    };
    if (siteSettings || paymentQr || liveSessions || result.faqs) {
      writeCachedRestBootstrap(result);
    } else if (srvFirst) {
      return {
        siteSettings: srvFirst.siteSettings ?? result.siteSettings,
        paymentQr: srvFirst.paymentQr ?? result.paymentQr,
        faqs: srvFirst.faqs ?? result.faqs,
        liveSessions: srvFirst.liveSessions ?? result.liveSessions,
      };
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

let earlyCoreBootstrapPromise: Promise<CoreCatalogSnapshot> | null = null;
let earlyCoreConsumed = false;
let earlySecondaryBootstrapPromise: Promise<SecondarySettingsSnapshot> | null = null;
let earlySecondaryConsumed = false;

export function consumeEarlyCoreBootstrap(timeoutMs = 2200, forceFresh = false): Promise<CoreCatalogSnapshot> {
  if (!forceFresh && earlyCoreBootstrapPromise && !earlyCoreConsumed) {
    earlyCoreConsumed = true;
    return earlyCoreBootstrapPromise;
  }
  return fetchCoreCatalogViaRest(timeoutMs, forceFresh);
}

export function consumeEarlySecondaryBootstrap(timeoutMs = 2500, forceFresh = false): Promise<SecondarySettingsSnapshot> {
  if (!forceFresh && earlySecondaryBootstrapPromise && !earlySecondaryConsumed) {
    earlySecondaryConsumed = true;
    return earlySecondaryBootstrapPromise;
  }
  return fetchSecondarySettingsViaRest(timeoutMs, forceFresh);
}

export async function fetchPublicBootstrapViaRest(timeoutMs = 3500): Promise<PublicBootstrapSnapshot> {
  const [core, secondary] = await Promise.all([
    fetchCoreCatalogViaRest(timeoutMs),
    fetchSecondarySettingsViaRest(timeoutMs),
  ]);
  return { ...core, ...secondary };
}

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
): FirestoreErrorInfo {
  if (isFirestoreQuotaError(error)) {
    markFirestoreQuotaExceeded();
  }
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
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

let connectionTestedOnce = false;
export async function testConnection(): Promise<void> {
  if (connectionTestedOnce) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (isFirestoreQuotaCooldownActive()) return;
  if (getSsrBootstrapClient()?.liveFetched === true) {
    connectionTestedOnce = true;
    return;
  }
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('clipzone_conn_tested') === '1') {
      connectionTestedOnce = true;
      return;
    }
  } catch {}
  connectionTestedOnce = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('clipzone_conn_tested', '1');
      }
    } catch {}
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    } else if (isFirestoreQuotaError(error)) {
      markFirestoreQuotaExceeded();
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
