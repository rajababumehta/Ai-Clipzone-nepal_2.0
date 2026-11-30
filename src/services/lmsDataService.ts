import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db, fetchCoursesViaRest } from '../firebase';
import type {
  ActivationKey,
  Course,
  CourseRequest,
  FAQItem,
  LiveSession,
  PaymentQrConfig,
  PushNotificationItem,
  SiteSettingsConfig,
  SubAdminAccount,
  SubAdminPublicProfile,
} from '../types';
import {
  CACHE_KEYS,
  CACHE_TTLS,
  dedupeInFlight,
  getCachedCatalogVersion,
  getCachedOrFetch,
  invalidateCourseCache,
  invalidateNotificationsCache,
  invalidatePublicSubAdminsCache,
  invalidateSystemCache,
  readCacheEntry,
  setCachedCatalogVersion,
  writeCacheEntry,
} from '../utils/firestoreCache';

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export interface ActivationKeyStats {
  total: number;
  used: number;
  unused: number;
  expired: number;
}

export function mergeUniqueById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  if (!existing || existing.length === 0) return incoming;
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Generic cursor-based Firestore pagination helper.
 * Uses `limit(pageSize + 1)` so `hasMore` is exact without extra `count()` queries.
 */
export async function fetchCursorPage<T extends { id: string }>(params: {
  collectionPath: string;
  constraints?: QueryConstraint[];
  orderByField: string;
  orderDirection?: 'asc' | 'desc';
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  pageSize?: number;
  dedupeKey?: string;
  mapDoc?: (snap: QueryDocumentSnapshot<DocumentData>) => T;
}): Promise<PaginatedResult<T>> {
  const {
    collectionPath,
    constraints = [],
    orderByField,
    orderDirection = 'desc',
    cursor = null,
    pageSize = 20,
    dedupeKey,
    mapDoc,
  } = params;

  const run = async (): Promise<PaginatedResult<T>> => {
    const queryParts: QueryConstraint[] = [
      ...constraints,
      orderBy(orderByField, orderDirection),
    ];
    if (cursor) {
      queryParts.push(startAfter(cursor));
    }
    queryParts.push(limit(pageSize + 1));

    const q = query(collection(db, collectionPath), ...queryParts);
    try {
      const snap = await getDocs(q);
      const docs = snap.docs;
      const hasMore = docs.length > pageSize;
      const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;

      const items: T[] = [];
      const seenIds = new Set<string>();
      for (const d of pageDocs) {
        if (seenIds.has(d.id)) continue;
        seenIds.add(d.id);
        if (mapDoc) {
          items.push(mapDoc(d));
        } else {
          items.push({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T);
        }
      }

      const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
      return { items, nextCursor, hasMore };
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || '').toLowerCase();
      if (
        (code === 'failed-precondition' || msg.includes('requires an index')) &&
        constraints.length > 0 &&
        !cursor
      ) {
        // Fallback if composite index is not yet deployed: query first equality constraint without orderBy
        const fallbackQ = query(
          collection(db, collectionPath),
          constraints[0],
          limit(Math.min(pageSize * 3, 60))
        );
        const snap = await getDocs(fallbackQ);
        const items: T[] = [];
        const seenIds = new Set<string>();
        snap.docs.forEach((d) => {
          if (seenIds.has(d.id)) return;
          seenIds.add(d.id);
          const item = mapDoc ? mapDoc(d) : ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T);
          items.push(item);
        });
        items.sort((a: any, b: any) => {
          const av = Number(a?.[orderByField] || 0);
          const bv = Number(b?.[orderByField] || 0);
          return orderDirection === 'desc' ? bv - av : av - bv;
        });
        return {
          items: items.slice(0, pageSize),
          nextCursor: null,
          hasMore: false,
        };
      }
      throw err;
    }
  };

  if (dedupeKey && !cursor) {
    return dedupeInFlight(dedupeKey, run);
  }
  return run();
}

// ============================================================================
// SYSTEM CONFIG / BRANDING / PAYMENT / FAQS (CACHED, NO REALTIME LISTENERS)
// ============================================================================

export async function getSystemDocCached<T extends Record<string, unknown>>(
  docId: string,
  options?: { forceRefresh?: boolean; ttlMs?: number; onBackgroundUpdate?: (data: T | null) => void }
): Promise<{ data: T | null; fromCache: boolean }> {
  const result = await getCachedOrFetch<T | null>({
    key: `${CACHE_KEYS.SYSTEM_DOC_PREFIX}${docId}`,
    scope: 'public',
    ttlMs: options?.ttlMs ?? CACHE_TTLS.SYSTEM_CONFIG_MS,
    staleTtlMs: CACHE_TTLS.SYSTEM_CONFIG_STALE_MS,
    forceRefresh: options?.forceRefresh,
    onBackgroundUpdate: options?.onBackgroundUpdate,
    fetcher: async () => {
      const snap = await getDoc(doc(db, 'system', docId));
      return snap.exists() ? (snap.data() as T) : null;
    },
  });
  return { data: result.data, fromCache: result.fromCache };
}

export async function getSystemConfigCached(forceRefresh = false): Promise<Record<string, any> | null> {
  const res = await getSystemDocCached<Record<string, any>>('config', { forceRefresh });
  return res.data;
}

export async function getPaymentQrCached(forceRefresh = false): Promise<PaymentQrConfig | null> {
  const res = await getSystemDocCached<PaymentQrConfig & Record<string, unknown>>('payment_qr', {
    forceRefresh,
  });
  return res.data as PaymentQrConfig | null;
}

export async function getFaqsCached(forceRefresh = false): Promise<FAQItem[] | null> {
  const res = await getSystemDocCached<{ items?: FAQItem[] }>('faqs', { forceRefresh });
  return Array.isArray(res.data?.items) ? res.data.items : null;
}

export async function getSiteSettingsCached(forceRefresh = false): Promise<SiteSettingsConfig | null> {
  const res = await getSystemDocCached<SiteSettingsConfig & Record<string, unknown>>('site_settings', {
    forceRefresh,
  });
  return res.data as SiteSettingsConfig | null;
}

export function updateSystemDocCache<T>(docId: string, data: T): void {
  writeCacheEntry(`${CACHE_KEYS.SYSTEM_DOC_PREFIX}${docId}`, data, 'public');
}

export async function bumpCatalogVersionInFirestore(extraFields?: Record<string, unknown>): Promise<number> {
  const version = Date.now();
  setCachedCatalogVersion(version);
  invalidateSystemCache('config');
  try {
    await setDoc(
      doc(db, 'system', 'config'),
      {
        coursesUpdatedAt: version,
        ...(extraFields || {}),
      },
      { merge: true }
    );
  } catch {
    // Best effort; local cache is already invalidated/patched
  }
  return version;
}

// ============================================================================
// PUBLIC COURSE CATALOG & DETAIL CACHING (STALE-WHILE-REVALIDATE + VERSION)
// ============================================================================

export async function getPublicCoursesCached(options?: {
  forceRefresh?: boolean;
  deletedCourseIds?: string[];
  sanitize?: (course: Course, index: number) => Course;
  onBackgroundUpdate?: (courses: Course[]) => void;
}): Promise<{ courses: Course[]; fromCache: boolean; stale: boolean }> {
  const deletedSet = new Set(options?.deletedCourseIds || []);
  const sanitize = options?.sanitize || ((c: Course) => c);

  // Check remote catalog version only if our cached version metadata is missing/stale (>15m)
  let remoteVersion = getCachedCatalogVersion();
  const cachedConfigEntry = readCacheEntry<{ coursesUpdatedAt?: number }>(
    `${CACHE_KEYS.SYSTEM_DOC_PREFIX}config`,
    'public'
  );
  const configAge = cachedConfigEntry ? Date.now() - cachedConfigEntry.cachedAt : Infinity;
  if (!options?.forceRefresh && configAge >= CACHE_TTLS.COURSE_LIST_MS) {
    try {
      const configData = await getSystemConfigCached(true);
      const remoteUpdatedAt = Number(configData?.coursesUpdatedAt || 0);
      if (remoteUpdatedAt > 0 && remoteUpdatedAt > remoteVersion) {
        remoteVersion = remoteUpdatedAt;
        setCachedCatalogVersion(remoteUpdatedAt);
        invalidateCourseCache();
      }
    } catch {
      // Keep existing cache if version check fails (offline/quota)
    }
  }

  const result = await getCachedOrFetch<Course[]>({
    key: CACHE_KEYS.COURSES_ALL,
    scope: 'public',
    ttlMs: CACHE_TTLS.COURSE_LIST_MS,
    staleTtlMs: CACHE_TTLS.COURSE_LIST_STALE_MS,
    forceRefresh: options?.forceRefresh,
    version: remoteVersion || undefined,
    onBackgroundUpdate: (fresh) => {
      const cleaned = fresh.filter((c) => c?.id && !deletedSet.has(c.id));
      options?.onBackgroundUpdate?.(cleaned);
    },
    fetcher: async () => {
      let rawCourses: Course[] = [];
      try {
        // Bounded fetch (up to 100 catalog courses; avoids missing docs without `order` field)
        const snap = await getDocs(query(collection(db, 'courses'), limit(100)));
        if (!snap.empty) {
          snap.forEach((docSnap) => {
            const data = docSnap.data() as Course;
            if (!data) return;
            rawCourses.push({ ...data, id: docSnap.id });
          });
        }
      } catch (sdkErr) {
        // Fallback to REST only when Firestore SDK fails
        const restDocs = await fetchCoursesViaRest(2800).catch(() => null);
        if (Array.isArray(restDocs) && restDocs.length > 0) {
          rawCourses = restDocs as Course[];
        } else {
          throw sdkErr;
        }
      }

      const processed = rawCourses
        .filter((c) => Boolean(c && c.id && !deletedSet.has(c.id)))
        .map((c, idx) => sanitize(c, idx))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

      // Keep individual course detail cache warm too
      processed.forEach((c) => {
        writeCacheEntry(`${CACHE_KEYS.COURSE_DETAIL_PREFIX}${c.id}`, c, 'public', remoteVersion || undefined);
      });
      try {
        if (typeof window !== 'undefined' && processed.length > 0) {
          window.localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(processed));
          window.localStorage.setItem('clipzone_courses_initialized', 'true');
        }
      } catch {}

      return processed;
    },
  });

  return {
    courses: result.data.filter((c) => c?.id && !deletedSet.has(c.id)),
    fromCache: result.fromCache,
    stale: result.stale,
  };
}

export async function getCourseDetailCached(
  courseId: string,
  forceRefresh = false
): Promise<Course | null> {
  if (!courseId) return null;
  if (!forceRefresh) {
    const catalog = readCacheEntry<Course[]>(CACHE_KEYS.COURSES_ALL, 'public');
    if (catalog && Date.now() - catalog.cachedAt < CACHE_TTLS.COURSE_LIST_MS) {
      const hit = catalog.data.find((c) => c.id === courseId);
      if (hit) return hit;
    }
  }
  const result = await getCachedOrFetch<Course | null>({
    key: `${CACHE_KEYS.COURSE_DETAIL_PREFIX}${courseId}`,
    scope: 'public',
    ttlMs: CACHE_TTLS.COURSE_DETAIL_MS,
    forceRefresh,
    fetcher: async () => {
      const snap = await getDoc(doc(db, 'courses', courseId));
      return snap.exists() ? ({ ...(snap.data() as Course), id: snap.id } as Course) : null;
    },
  });
  return result.data;
}

// ============================================================================
// PUBLIC SUB-ADMIN PROFILES (NO SECRET CODES EXPOSED IN PUBLIC CACHE)
// ============================================================================

export function buildOpaqueSubAdminProfileId(code: string): string {
  // Deterministic non-reversible-looking slug/hash so secret SUB-XXXXXX code is never stored as public doc ID
  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `inst_${hex}_${code.length}`;
}

export function sanitizeSubAdminPublicProfile(sub: Partial<SubAdminAccount>): SubAdminPublicProfile {
  const id = sub.publicProfileId || (sub.code ? buildOpaqueSubAdminProfileId(sub.code) : String(sub.id || ''));
  return {
    id,
    courseId: sub.courseId || '',
    courseTitle: sub.courseTitle || '',
    courseIds: Array.isArray(sub.courseIds) ? sub.courseIds : (sub.courseId ? [sub.courseId] : []),
    courseTitles: Array.isArray(sub.courseTitles) ? sub.courseTitles : (sub.courseTitle ? [sub.courseTitle] : []),
    name: sub.name || 'Course Instructor',
    avatarUrl: sub.avatarUrl || '',
    status: sub.status === 'disabled' ? 'disabled' : 'active',
    activeUid: sub.activeUid || '',
    updatedAt: sub.updatedAt || sub.createdAt || Date.now(),
  };
}

export async function syncSubAdminPublicProfile(sub: SubAdminAccount): Promise<void> {
  const profile = sanitizeSubAdminPublicProfile(sub);
  if (!profile.id) return;
  try {
    await setDoc(doc(db, 'sub_admin_profiles', profile.id), profile, { merge: true });
    invalidatePublicSubAdminsCache();
  } catch {
    // Non-fatal if rules prevent non-admin write
  }
}

export async function getPublicSubAdminsCached(forceRefresh = false): Promise<SubAdminPublicProfile[]> {
  const res = await getCachedOrFetch<SubAdminPublicProfile[]>({
    key: CACHE_KEYS.PUBLIC_SUBADMINS,
    scope: 'public',
    ttlMs: CACHE_TTLS.SUBADMIN_PROFILES_MS,
    forceRefresh,
    fetcher: async () => {
      const q = query(
        collection(db, 'sub_admin_profiles'),
        where('status', '==', 'active'),
        limit(50)
      );
      const snap = await getDocs(q);
      const profiles: SubAdminPublicProfile[] = [];
      snap.forEach((d) => {
        const data = d.data() as SubAdminPublicProfile;
        // Strip any accidental `code` field before storing in public cache
        const { code: _omit, ...safe } = data as SubAdminPublicProfile & { code?: string };
        profiles.push({ ...safe, id: d.id });
      });
      return profiles;
    },
  });
  return res.data;
}

// ============================================================================
// PAGINATED ADMIN / STUDENT DATA LOADERS (startAfter + limit)
// ============================================================================

export async function fetchActivationKeysPage(params: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  courseId?: string;
  courseIds?: string[];
  statusFilter?: 'all' | 'unused' | 'used' | 'expired';
}): Promise<PaginatedResult<ActivationKey>> {
  const { pageSize = 20, cursor = null, courseId, courseIds, statusFilter = 'all' } = params;
  const constraints: QueryConstraint[] = [];

  if (courseId && courseId !== 'all') {
    constraints.push(where('courseId', '==', courseId));
  } else if (Array.isArray(courseIds) && courseIds.length === 1) {
    constraints.push(where('courseId', '==', courseIds[0]));
  } else if (Array.isArray(courseIds) && courseIds.length > 1 && courseIds.length <= 30) {
    constraints.push(where('courseId', 'in', courseIds));
  }

  if (statusFilter !== 'all') {
    constraints.push(where('status', '==', statusFilter));
  }

  return fetchCursorPage<ActivationKey>({
    collectionPath: 'activation_keys',
    constraints,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    cursor,
    pageSize,
    dedupeKey:
      !cursor
        ? `keys:${courseId || courseIds?.join(',') || 'all'}:${statusFilter}:${pageSize}`
        : undefined,
  });
}

export async function lookupActivationKeyByCode(code: string): Promise<ActivationKey | null> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return null;
  return dedupeInFlight(`key_lookup:${cleanCode}`, async () => {
    const snap = await getDoc(doc(db, 'activation_keys', cleanCode));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<ActivationKey, 'id'>) };
  });
}

export async function getActivationKeyStats(courseIds?: string[]): Promise<ActivationKeyStats> {
  const cacheScopeKey =
    Array.isArray(courseIds) && courseIds.length > 0 ? courseIds.join(',') : 'all';
  return dedupeInFlight(`keys_stats:${cacheScopeKey}`, async () => {
    const baseConstraints: QueryConstraint[] = [];
    if (Array.isArray(courseIds) && courseIds.length === 1) {
      baseConstraints.push(where('courseId', '==', courseIds[0]));
    } else if (Array.isArray(courseIds) && courseIds.length > 1 && courseIds.length <= 30) {
      baseConstraints.push(where('courseId', 'in', courseIds));
    }

    const colRef = collection(db, 'activation_keys');
    const [totalSnap, usedSnap, unusedSnap, expiredSnap] = await Promise.all([
      getCountFromServer(query(colRef, ...baseConstraints)),
      getCountFromServer(query(colRef, ...baseConstraints, where('status', '==', 'used'))),
      getCountFromServer(query(colRef, ...baseConstraints, where('status', '==', 'unused'))),
      getCountFromServer(query(colRef, ...baseConstraints, where('status', '==', 'expired'))),
    ]);

    return {
      total: totalSnap.data().count,
      used: usedSnap.data().count,
      unused: unusedSnap.data().count,
      expired: expiredSnap.data().count,
    };
  });
}

export async function fetchCourseRequestsPage(params: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  statusFilter?: 'all' | 'pending' | 'accepted' | 'declined';
  courseId?: string;
}): Promise<PaginatedResult<CourseRequest & { studentName?: string; paymentMethod?: string; esewaTransactionId?: string; amount?: number }>> {
  const { pageSize = 15, cursor = null, statusFilter = 'all', courseId } = params;
  const constraints: QueryConstraint[] = [];
  if (statusFilter !== 'all') {
    constraints.push(where('status', '==', statusFilter));
  }
  if (courseId && courseId !== 'all') {
    constraints.push(where('courseId', '==', courseId));
  }

  return fetchCursorPage({
    collectionPath: 'course_requests',
    constraints,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    cursor,
    pageSize,
    dedupeKey: !cursor ? `course_requests:${statusFilter}:${courseId || 'all'}:${pageSize}` : undefined,
  });
}

export async function fetchNotificationsPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  forceRefresh?: boolean;
}): Promise<PaginatedResult<PushNotificationItem>> {
  const pageSize = params?.pageSize ?? 20;
  const cursor = params?.cursor ?? null;

  if (!cursor && pageSize === 20) {
    const cached = await getCachedOrFetch<{ items: PushNotificationItem[]; hasMore: boolean }>({
      key: CACHE_KEYS.NOTIFICATIONS_PAGE_1,
      scope: 'public',
      ttlMs: CACHE_TTLS.NOTIFICATIONS_MS,
      forceRefresh: params?.forceRefresh,
      fetcher: async () => {
        const res = await fetchCursorPage<PushNotificationItem>({
          collectionPath: 'notifications',
          orderByField: 'createdAt',
          orderDirection: 'desc',
          pageSize,
          dedupeKey: `notifications:p1:${pageSize}`,
        });
        return { items: res.items, hasMore: res.hasMore };
      },
    });
    // Note: cursor cannot be serialized in JSON storage; if user clicks Load More after cache hit,
    // we load cursor from last item timestamp / fresh page 1 silently if needed.
    return { items: cached.data.items, nextCursor: null, hasMore: cached.data.hasMore };
  }

  return fetchCursorPage<PushNotificationItem>({
    collectionPath: 'notifications',
    orderByField: 'createdAt',
    orderDirection: 'desc',
    cursor,
    pageSize,
  });
}

export async function fetchLiveSessionsPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  courseId?: string;
  courseIds?: string[];
}): Promise<PaginatedResult<LiveSession>> {
  const pageSize = params?.pageSize ?? 15;
  const cursor = params?.cursor ?? null;
  const constraints: QueryConstraint[] = [];

  if (params?.courseId) {
    constraints.push(where('courseId', '==', params.courseId));
  } else if (Array.isArray(params?.courseIds) && params.courseIds.length === 1) {
    constraints.push(where('courseId', '==', params.courseIds[0]));
  } else if (
    Array.isArray(params?.courseIds) &&
    params.courseIds.length > 1 &&
    params.courseIds.length <= 30
  ) {
    constraints.push(where('courseId', 'in', params.courseIds));
  }

  return fetchCursorPage<LiveSession>({
    collectionPath: 'live_sessions',
    constraints,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    cursor,
    pageSize,
    dedupeKey:
      !cursor
        ? `live_sessions:${params?.courseId || params?.courseIds?.join(',') || 'all'}:${pageSize}`
        : undefined,
  });
}

export async function fetchSubAdminsPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<PaginatedResult<SubAdminAccount>> {
  const pageSize = params?.pageSize ?? 20;
  return fetchCursorPage<SubAdminAccount>({
    collectionPath: 'sub_admins',
    orderByField: 'createdAt',
    orderDirection: 'desc',
    cursor: params?.cursor ?? null,
    pageSize,
    dedupeKey: !params?.cursor ? `sub_admins:p1:${pageSize}` : undefined,
  });
}

export async function fetchCertificatesPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  courseIds?: string[];
}): Promise<PaginatedResult<ActivationKey>> {
  const pageSize = params?.pageSize ?? 20;
  const constraints: QueryConstraint[] = [where('status', '==', 'used')];
  if (Array.isArray(params?.courseIds) && params.courseIds.length === 1) {
    constraints.push(where('courseId', '==', params.courseIds[0]));
  } else if (
    Array.isArray(params?.courseIds) &&
    params.courseIds.length > 1 &&
    params.courseIds.length <= 30
  ) {
    constraints.push(where('courseId', 'in', params.courseIds));
  }

  return fetchCursorPage<ActivationKey>({
    collectionPath: 'activation_keys',
    constraints,
    orderByField: 'claimedAt',
    orderDirection: 'desc',
    cursor: params?.cursor ?? null,
    pageSize,
    dedupeKey: !params?.cursor ? `certificates:${params?.courseIds?.join(',') || 'all'}:${pageSize}` : undefined,
  });
}

export interface NotificationDeliveryLog {
  id: string;
  deliveryKey?: string;
  reminderType?: string;
  liveClassId?: string;
  courseId?: string;
  createdAt?: number;
  [key: string]: unknown;
}

export async function fetchNotificationLogsPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<PaginatedResult<NotificationDeliveryLog>> {
  const pageSize = params?.pageSize ?? 20;
  return fetchCursorPage<NotificationDeliveryLog>({
    collectionPath: 'notificationDeliveries',
    orderByField: 'createdAt',
    orderDirection: 'desc',
    cursor: params?.cursor ?? null,
    pageSize,
    dedupeKey: !params?.cursor ? `notif_deliveries:p1:${pageSize}` : undefined,
  });
}

// ============================================================================
// BATCHED WRITES (PREVENT N+1 INDIVIDUAL UPDATE/DELETE CALLS)
// ============================================================================

export type BatchWriteOp =
  | { type: 'set'; path: [string, string]; data: Record<string, unknown>; merge?: boolean }
  | { type: 'update'; path: [string, string]; data: Record<string, unknown> }
  | { type: 'delete'; path: [string, string] };

export async function commitBatchedOperations(ops: BatchWriteOp[]): Promise<number> {
  if (!ops || ops.length === 0) return 0;
  const CHUNK_SIZE = 450; // Safely below Firestore 500 ops per WriteBatch limit
  let committed = 0;

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.path[0], op.path[1]);
      if (op.type === 'set') {
        batch.set(ref, op.data, op.merge ? { merge: true } : undefined);
      } else if (op.type === 'update') {
        batch.update(ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(ref);
      }
    }
    await batch.commit();
    committed += chunk.length;
  }
  return committed;
}

export { invalidateNotificationsCache, invalidatePublicSubAdminsCache };
