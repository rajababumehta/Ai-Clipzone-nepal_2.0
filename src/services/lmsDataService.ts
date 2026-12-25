import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  db,
  fetchServerPublicCatalog,
  invalidateServerPublicCatalogCache,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  markFirestoreQuotaExceeded,
  OperationType,
  reportFirestoreNonFatal,
} from '../firebase';
import { BUILTIN_SUB_ADMIN_INSTRUCTORS } from '../data/instructors';
import type {
  ActivationKey,
  Course,
  CourseRequest,
  LiveSession,
  PushNotificationItem,
  SubAdminPublicProfile,
} from '../types';

export const CACHE_TTLS = {
  PUBLIC_CATALOG_MS: 60 * 60 * 1000,
  SUB_ADMINS_MS: 2 * 60 * 60 * 1000,
  NOTIFICATIONS_MS: 6 * 60 * 60 * 1000,
  LIVE_SESSIONS_MS: 30 * 60 * 1000,
  ADMIN_STATS_MS: 60 * 60 * 1000,
  COURSE_DETAIL_MS: 6 * 60 * 60 * 1000,
} as const;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function getCachedValue<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedValue<T>(key: string, value: T, ttlMs: number): void {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export async function runCachedRequest<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  forceRefresh = false
): Promise<T> {
  if (!forceRefresh) {
    const cached = getCachedValue<T>(key);
    if (cached !== null) return cached;
    const inflight = inflightRequests.get(key);
    if (inflight) return inflight as Promise<T>;
  }

  const promise = (async () => {
    try {
      const result = await fetcher();
      setCachedValue(key, result, ttlMs);
      return result;
    } finally {
      if (inflightRequests.get(key) === promise) {
        inflightRequests.delete(key);
      }
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}

const NOTIFICATIONS_STORAGE_KEY = 'clipzone_notifications_cache_v1';

export function readCachedNotificationsFromStorage(): PushNotificationItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as PushNotificationItem[];
    if (parsed && Array.isArray(parsed.items)) return parsed.items as PushNotificationItem[];
  } catch {}
  return [];
}

function writeNotificationsToStorage(items: PushNotificationItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify({ items, cachedAt: Date.now() }));
  } catch {}
}

function readFreshNotificationsFromStorage(): PushNotificationItem[] | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.items) &&
      typeof parsed.cachedAt === 'number' &&
      Date.now() - parsed.cachedAt < CACHE_TTLS.NOTIFICATIONS_MS
    ) {
      return parsed.items as PushNotificationItem[];
    }
  } catch {}
  return null;
}

export function invalidateNotificationsCache(): void {
  invalidateCachePrefix('notifications:latest');
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(NOTIFICATIONS_STORAGE_KEY);
    }
  } catch {}
}

export function invalidateLiveSessionsCache(): void {
  memoryCache.delete('live_sessions:latest');
  invalidateServerPublicCatalogCache();
}

export function invalidatePublicSubAdminsCache(): void {
  memoryCache.delete('sub_admin_profiles:active');
  invalidateServerPublicCatalogCache();
}

export function invalidateAdminStatsCache(): void {
  invalidateCachePrefix('admin_key_stats:');
}

export function invalidatePublicCatalogCaches(): void {
  invalidateServerPublicCatalogCache();
  memoryCache.delete('public_catalog');
  memoryCache.delete('sub_admin_profiles:active');
  memoryCache.delete('live_sessions:latest');
  invalidateCachePrefix('course_detail:');
}

const COURSE_DETAIL_STORAGE_PREFIX = 'hamrolms_course_detail_v1:';

export function invalidateCourseDetailCache(courseId?: string): void {
  if (courseId) {
    memoryCache.delete(`course_detail:${courseId}`);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`${COURSE_DETAIL_STORAGE_PREFIX}${courseId}`);
      }
    } catch {}
    return;
  }
  invalidateCachePrefix('course_detail:');
  try {
    if (typeof localStorage !== 'undefined') {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(COURSE_DETAIL_STORAGE_PREFIX)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    }
  } catch {}
}

export function readCachedCourseDetailFromStorage(courseId: string): Course | null {
  const cleanId = String(courseId || '').trim();
  if (!cleanId) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${COURSE_DETAIL_STORAGE_PREFIX}${cleanId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.course && typeof parsed.course === 'object') {
      return parsed.course as Course;
    }
  } catch {}
  return null;
}

export async function getCourseDetailCached(
  courseId: string,
  forceRefresh = false
): Promise<Course | null> {
  const cleanId = String(courseId || '').trim();
  if (!cleanId) return null;
  const cacheKey = `course_detail:${cleanId}`;

  if (!forceRefresh) {
    const mem = getCachedValue<Course>(cacheKey);
    if (mem) return mem;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(`${COURSE_DETAIL_STORAGE_PREFIX}${cleanId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed &&
            parsed.course &&
            typeof parsed.cachedAt === 'number' &&
            Date.now() - parsed.cachedAt < CACHE_TTLS.COURSE_DETAIL_MS
          ) {
            setCachedValue(cacheKey, parsed.course as Course, CACHE_TTLS.COURSE_DETAIL_MS);
            return parsed.course as Course;
          }
        }
      }
    } catch {}
  }

  if (isFirestoreQuotaCooldownActive()) {
    return null;
  }

  return runCachedRequest(
    cacheKey,
    CACHE_TTLS.COURSE_DETAIL_MS,
    async () => {
      try {
        const snap = await getDoc(doc(db, 'courses', cleanId));
        if (!snap.exists()) return null;
        const data = { ...(snap.data() as Course), id: snap.id };
        const hasUrls = Boolean(
          (Array.isArray(data.videos) && data.videos.some((v: any) => v && (v.videoUrl || v.youtubeUrl || v.url))) ||
            (Array.isArray(data.pdfs) && data.pdfs.some((p: any) => p && (p.pdfUrl || p.url)))
        );
        try {
          if (typeof localStorage !== 'undefined') {
            const storageKey = `${COURSE_DETAIL_STORAGE_PREFIX}${cleanId}`;
            const prevRaw = localStorage.getItem(storageKey);
            let prevHasUrls = false;
            if (prevRaw) {
              try {
                const prevParsed = JSON.parse(prevRaw)?.course;
                prevHasUrls = Boolean(
                  (Array.isArray(prevParsed?.videos) && prevParsed.videos.some((v: any) => v && (v.videoUrl || v.youtubeUrl || v.url))) ||
                    (Array.isArray(prevParsed?.pdfs) && prevParsed.pdfs.some((p: any) => p && (p.pdfUrl || p.url)))
                );
              } catch {}
            }
            if (hasUrls || !prevHasUrls) {
              localStorage.setItem(storageKey, JSON.stringify({ course: data, cachedAt: Date.now() }));
            }
          }
        } catch {}
        return data;
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
        return null;
      }
    },
    forceRefresh
  );
}

export async function getPublicCatalogCached(params?: {
  timeoutMs?: number;
  forceRefresh?: boolean;
}): Promise<Record<string, any> | null> {
  const timeoutMs = params?.timeoutMs ?? 3500;
  const forceRefresh = Boolean(params?.forceRefresh);
  return runCachedRequest(
    'public_catalog',
    CACHE_TTLS.PUBLIC_CATALOG_MS,
    () => fetchServerPublicCatalog(timeoutMs, { forceFresh: forceRefresh }),
    forceRefresh
  );
}

export async function getNotificationsCached(params?: {
  pageSize?: number;
  forceRefresh?: boolean;
}): Promise<PushNotificationItem[]> {
  const pageSize = Math.max(1, Math.min(50, params?.pageSize ?? 30));
  const forceRefresh = Boolean(params?.forceRefresh);
  const cacheKey = `notifications:latest:${pageSize}`;

  if (isFirestoreQuotaCooldownActive()) {
    return getCachedValue<PushNotificationItem[]>(cacheKey) ?? readCachedNotificationsFromStorage();
  }

  if (!forceRefresh) {
    const freshLocal = readFreshNotificationsFromStorage();
    if (freshLocal !== null) {
      setCachedValue(cacheKey, freshLocal, CACHE_TTLS.NOTIFICATIONS_MS);
      return freshLocal;
    }
  }

  return runCachedRequest(
    cacheKey,
    CACHE_TTLS.NOTIFICATIONS_MS,
    async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(pageSize))
        );
        const list: PushNotificationItem[] = snap.docs.map((d) => ({
          ...(d.data() as PushNotificationItem),
          id: d.id,
        }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        writeNotificationsToStorage(list);
        return list;
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
        return readCachedNotificationsFromStorage();
      }
    },
    forceRefresh
  );
}

export async function getLiveSessionsCached(params?: {
  pageSize?: number;
  forceRefresh?: boolean;
}): Promise<LiveSession[]> {
  const pageSize = Math.max(1, Math.min(100, params?.pageSize ?? 50));
  const forceRefresh = Boolean(params?.forceRefresh);

  return runCachedRequest(
    'live_sessions:latest',
    CACHE_TTLS.LIVE_SESSIONS_MS,
    async () => {
      // 1. Prefer edge-cached CDN public catalog (0 Firestore reads)
      const srv = await fetchServerPublicCatalog(2500, { forceFresh: forceRefresh }).catch(() => null);
      if (srv && Array.isArray(srv.liveSessions)) {
        return srv.liveSessions as LiveSession[];
      }
      if (isFirestoreQuotaCooldownActive()) {
        return [];
      }
      try {
        const snap = await getDocs(
          query(collection(db, 'live_sessions'), orderBy('createdAt', 'desc'), limit(pageSize))
        );
        return snap.docs.map((d) => ({
          ...(d.data() as LiveSession),
          id: d.id,
        }));
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
        return [];
      }
    },
    forceRefresh
  );
}

export interface ActivationKeyStats {
  total: number;
  used: number;
  unused: number;
  expired: number;
}

export interface NotificationDeliveryLog {
  id: string;
  deliveryKey?: string;
  reminderType?: string;
  liveClassId?: string;
  courseId?: string;
  createdAt?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export type CourseRequestListItem = CourseRequest & {
  studentName?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  paymentMethod?: string;
  esewaTransactionId?: string;
  amount?: number;
  transactionId?: string;
  createdAt?: number;
};

function isMissingIndexError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: string } | null)?.code || '';
  return (
    code === 'failed-precondition' ||
    message.toLowerCase().includes('requires an index') ||
    message.toLowerCase().includes('failed-precondition')
  );
}

export function mergeUniqueById<T extends { id: string }>(prev: T[], incoming: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of prev) {
    if (item && item.id) {
      merged.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (item && item.id) {
      merged.set(item.id, item);
    }
  }
  return Array.from(merged.values());
}

function mapCourseRequestDoc(d: QueryDocumentSnapshot<DocumentData>): CourseRequestListItem {
  const data = d.data() || {};
  const createdAt = Number(data.createdAt ?? data.requestedAt ?? 0);
  const requestedAt = Number(data.requestedAt ?? data.createdAt ?? 0);
  return {
    id: d.id,
    userId: data.userId ? String(data.userId) : undefined,
    userEmail: String(data.userEmail || data.email || ''),
    email: data.email ? String(data.email) : undefined,
    fullName: data.fullName ? String(data.fullName) : undefined,
    studentName: data.studentName ? String(data.studentName) : data.fullName ? String(data.fullName) : undefined,
    phone: data.phone ? String(data.phone) : undefined,
    courseId: String(data.courseId || ''),
    courseTitle: String(data.courseTitle || ''),
    status: (data.status as CourseRequest['status']) || 'pending',
    requestedAt,
    createdAt,
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
    duration: data.duration === '1month' || data.duration === '1year' ? data.duration : undefined,
    paymentMethod: data.paymentMethod ? String(data.paymentMethod) : undefined,
    esewaTransactionId: data.esewaTransactionId ? String(data.esewaTransactionId) : undefined,
    transactionId: data.transactionId ? String(data.transactionId) : undefined,
    amount: typeof data.amount === 'number' ? data.amount : undefined,
  };
}

export async function fetchCourseRequestsPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  statusFilter?: 'all' | 'pending' | 'accepted' | 'declined';
}): Promise<PaginatedResult<CourseRequestListItem>> {
  const pageSize = Math.max(1, params?.pageSize ?? 15);
  const cursor = params?.cursor ?? null;
  const statusFilter = params?.statusFilter ?? 'all';
  const colRef = collection(db, 'course_requests');

  const runQuery = async (withOrderBy: boolean) => {
    const constraints: QueryConstraint[] = [];
    if (statusFilter !== 'all') {
      constraints.push(where('status', '==', statusFilter));
    }
    if (withOrderBy) {
      constraints.push(orderBy('createdAt', 'desc'));
    }
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize + 1));
    return getDocs(query(colRef, ...constraints));
  };

  try {
    let snap;
    try {
      snap = await runQuery(true);
    } catch (err) {
      if (isMissingIndexError(err)) {
        snap = await runQuery(false);
      } else {
        throw err;
      }
    }

    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const items = pageDocs.map(mapCourseRequestDoc).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
    return { items, nextCursor, hasMore };
  } catch (err) {
    reportFirestoreNonFatal(err, OperationType.LIST, 'course_requests');
    throw err;
  }
}

export async function fetchCertificatesPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  courseIds?: string[];
}): Promise<PaginatedResult<ActivationKey>> {
  const pageSize = Math.max(1, params?.pageSize ?? 15);
  const cursor = params?.cursor ?? null;
  const courseIds = Array.isArray(params?.courseIds) ? params.courseIds.filter(Boolean) : [];
  const colRef = collection(db, 'activation_keys');

  const runOrderedQuery = async () => {
    const constraints: QueryConstraint[] = [where('status', '==', 'used')];
    if (courseIds.length === 1) {
      constraints.push(where('courseId', '==', courseIds[0]));
    }
    constraints.push(orderBy('claimedAt', 'desc'));
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize + 1));
    return getDocs(query(colRef, ...constraints));
  };

  const runFallbackQuery = async () => {
    const constraints: QueryConstraint[] = [where('status', '==', 'used')];
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    const fetchLimit = courseIds.length > 0 ? Math.max(pageSize * 3, 45) : pageSize + 1;
    constraints.push(limit(fetchLimit));
    return getDocs(query(colRef, ...constraints));
  };

  try {
    let snap;
    let usedFallback = false;
    try {
      snap = await runOrderedQuery();
    } catch (err) {
      if (isMissingIndexError(err)) {
        usedFallback = true;
        snap = await runFallbackQuery();
      } else {
        throw err;
      }
    }

    const rawDocs = snap.docs;
    const mappedDocs = rawDocs.map((d) => {
      const data = d.data() || {};
      return {
        docSnap: d,
        item: {
          ...data,
          id: d.id,
          code: String(data.code || d.id),
        } as ActivationKey,
      };
    });

    const filtered = courseIds.length > 0
      ? mappedDocs.filter(({ item }) => !item.courseId || item.courseId === 'all' || courseIds.includes(item.courseId))
      : mappedDocs;

    const hasMore = usedFallback
      ? rawDocs.length >= (courseIds.length > 0 ? Math.max(pageSize * 3, 45) : pageSize + 1)
      : filtered.length > pageSize;

    const sliced = hasMore && filtered.length > pageSize ? filtered.slice(0, pageSize) : filtered;
    const items = sliced
      .map((entry) => entry.item)
      .sort((a, b) => Number(b.claimedAt || b.createdAt || 0) - Number(a.claimedAt || a.createdAt || 0));

    const lastDoc = sliced.length > 0 ? sliced[sliced.length - 1].docSnap : null;
    const nextCursor = hasMore ? lastDoc : null;
    return { items, nextCursor, hasMore };
  } catch (err) {
    reportFirestoreNonFatal(err, OperationType.LIST, 'activation_keys');
    throw err;
  }
}

export async function fetchNotificationLogsPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<PaginatedResult<NotificationDeliveryLog>> {
  const pageSize = Math.max(1, params?.pageSize ?? 15);
  const cursor = params?.cursor ?? null;
  const colRef = collection(db, 'notificationDeliveries');

  try {
    const constraints: QueryConstraint[] = [orderBy('createdAt', 'desc')];
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize + 1));

    const snap = await getDocs(query(colRef, ...constraints));
    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;

    const items: NotificationDeliveryLog[] = pageDocs.map((d) => {
      const data = d.data() || {};
      return {
        id: d.id,
        deliveryKey: data.deliveryKey ? String(data.deliveryKey) : d.id,
        reminderType: data.reminderType ? String(data.reminderType) : undefined,
        liveClassId: data.liveClassId ? String(data.liveClassId) : undefined,
        courseId: data.courseId ? String(data.courseId) : undefined,
        createdAt: typeof data.createdAt === 'number' ? data.createdAt : undefined,
      };
    });

    const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
    return { items, nextCursor, hasMore };
  } catch (err) {
    reportFirestoreNonFatal(err, OperationType.LIST, 'notificationDeliveries');
    throw err;
  }
}

function mapPublicSubAdminProfile(d: QueryDocumentSnapshot<DocumentData>): SubAdminPublicProfile | null {
  const data = d.data() || {};
  if (data.status !== 'active' || !data.name) return null;
  const courseIds = Array.isArray(data.courseIds)
    ? data.courseIds.map(String).filter(Boolean)
    : data.courseId
    ? [String(data.courseId)]
    : [];
  const courseTitles = Array.isArray(data.courseTitles)
    ? data.courseTitles.map(String).filter(Boolean)
    : data.courseTitle
    ? [String(data.courseTitle)]
    : [];
  const id = data.publicProfileId ? String(data.publicProfileId) : d.id;
  return {
    id,
    name: String(data.name),
    courseId: String(data.courseId || courseIds[0] || ''),
    courseTitle: String(data.courseTitle || courseTitles[0] || ''),
    courseIds,
    courseTitles,
    avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
    ...(data.paymentConfig && typeof data.paymentConfig === 'object' ? { paymentConfig: data.paymentConfig } : {}),
    status: 'active',
    activeUid: data.activeUid ? String(data.activeUid) : undefined,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

function readLocalFallbackPublicSubAdmins(): SubAdminPublicProfile[] {
  const byId = new Map<string, SubAdminPublicProfile>();
  for (const item of BUILTIN_SUB_ADMIN_INSTRUCTORS) {
    if (item && item.status === 'active' && item.name) {
      byId.set(item.id || item.name, item);
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('clipzone_public_sub_admins_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && item.status === 'active' && item.name) {
              const id = String(item.publicProfileId || item.id || item.name);
              byId.set(id, {
                id,
                name: String(item.name),
                courseId: String(item.courseId || ''),
                courseTitle: String(item.courseTitle || ''),
                courseIds: Array.isArray(item.courseIds) ? item.courseIds.map(String).filter(Boolean) : [],
                courseTitles: Array.isArray(item.courseTitles) ? item.courseTitles.map(String).filter(Boolean) : [],
                avatarUrl: item.avatarUrl ? String(item.avatarUrl) : undefined,
                status: 'active',
                activeUid: item.activeUid ? String(item.activeUid) : undefined,
              });
            }
          }
        }
      }
    }
  } catch {}
  return Array.from(byId.values());
}

export async function getPublicSubAdminsCached(forceRefresh = false): Promise<SubAdminPublicProfile[]> {
  return runCachedRequest(
    'sub_admin_profiles:active',
    CACHE_TTLS.SUB_ADMINS_MS,
    async () => {
      // 1. Prefer CDN-cached /api/public-catalog (0 client Firestore reads)
      const srv = await fetchServerPublicCatalog(2200, { forceFresh: forceRefresh }).catch(() => null);
      const srvSubs = Array.isArray(srv?.subAdmins) ? (srv.subAdmins as SubAdminPublicProfile[]) : [];
      if (srv && (srv.subAdminsResolved || srvSubs.length > 0)) {
        return srvSubs.length > 0 ? srvSubs : readLocalFallbackPublicSubAdmins();
      }

      if (isFirestoreQuotaCooldownActive()) {
        return readLocalFallbackPublicSubAdmins();
      }

      try {
        const profilesSnap = await getDocs(
          query(collection(db, 'sub_admin_profiles'), where('status', '==', 'active'), limit(100))
        );
        const list = profilesSnap.docs
          .map(mapPublicSubAdminProfile)
          .filter((item): item is SubAdminPublicProfile => item !== null);
        return list.length > 0 ? list : readLocalFallbackPublicSubAdmins();
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
        reportFirestoreNonFatal(err, OperationType.LIST, 'sub_admin_profiles');
        return readLocalFallbackPublicSubAdmins();
      }
    },
    forceRefresh
  );
}

export async function fetchActivationKeysPage(params?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  statusFilter?: 'all' | 'unused' | 'used' | 'expired';
  courseId?: string;
  courseIds?: string[];
}): Promise<PaginatedResult<ActivationKey>> {
  const pageSize = Math.max(1, Math.min(200, params?.pageSize ?? 50));
  const cursor = params?.cursor ?? null;
  const statusFilter = params?.statusFilter ?? 'all';
  const courseId = params?.courseId && params.courseId !== 'all' ? params.courseId.trim() : '';
  const courseIds = Array.isArray(params?.courseIds) ? params.courseIds.filter(Boolean) : [];
  const colRef = collection(db, 'activation_keys');

  const buildConstraints = (withOrderBy: boolean): QueryConstraint[] => {
    const constraints: QueryConstraint[] = [];
    if (courseId) {
      constraints.push(where('courseId', '==', courseId));
    } else if (courseIds.length === 1) {
      constraints.push(where('courseId', '==', courseIds[0]));
    } else if (courseIds.length > 1 && courseIds.length <= 10) {
      constraints.push(where('courseId', 'in', courseIds));
    }
    if (statusFilter !== 'all') {
      constraints.push(where('status', '==', statusFilter));
    }
    if (withOrderBy) {
      constraints.push(orderBy('createdAt', 'desc'));
      if (cursor) {
        constraints.push(startAfter(cursor));
      }
      constraints.push(limit(pageSize + 1));
    } else {
      if (cursor) {
        constraints.push(startAfter(cursor));
      }
      constraints.push(limit(Math.max(pageSize * 3, 150)));
    }
    return constraints;
  };

  try {
    let snap;
    let usedFallback = false;
    try {
      snap = await getDocs(query(colRef, ...buildConstraints(true)));
    } catch (err) {
      if (isMissingIndexError(err)) {
        usedFallback = true;
        snap = await getDocs(query(colRef, ...buildConstraints(false)));
      } else {
        throw err;
      }
    }

    const mapped = snap.docs.map((d) => {
      const data = d.data() || {};
      return {
        docSnap: d,
        item: {
          ...data,
          id: d.id,
          code: String(data.code || d.id),
        } as ActivationKey,
      };
    });

    const scoped =
      !courseId && courseIds.length > 10
        ? mapped.filter(({ item }) => Boolean(item.courseId && courseIds.includes(item.courseId)))
        : mapped;

    const sorted = usedFallback
      ? [...scoped].sort((a, b) => Number(b.item.createdAt || 0) - Number(a.item.createdAt || 0))
      : scoped;

    const hasMore = sorted.length > pageSize;
    const sliced = hasMore ? sorted.slice(0, pageSize) : sorted;
    const items = sliced.map((s) => s.item);
    const nextCursor = hasMore && sliced.length > 0 ? sliced[sliced.length - 1].docSnap : null;
    return { items, nextCursor, hasMore };
  } catch (err) {
    reportFirestoreNonFatal(err, OperationType.LIST, 'activation_keys');
    throw err;
  }
}

export async function fetchActivationKeyStats(params?: {
  courseId?: string;
  courseIds?: string[];
  forceRefresh?: boolean;
}): Promise<ActivationKeyStats | null> {
  if (isFirestoreQuotaCooldownActive()) return null;
  const courseId = params?.courseId && params.courseId !== 'all' ? params.courseId.trim() : '';
  const courseIds = Array.isArray(params?.courseIds) ? params.courseIds.filter(Boolean).sort() : [];
  const cacheKey = `admin_key_stats:${courseId || courseIds.join('|') || 'all'}`;
  const forceRefresh = Boolean(params?.forceRefresh);

  if (!forceRefresh) {
    const cached = getCachedValue<ActivationKeyStats>(cacheKey);
    if (cached) return cached;
  }

  const colRef = collection(db, 'activation_keys');
  const scopeConstraints: QueryConstraint[] = [];
  if (courseId) {
    scopeConstraints.push(where('courseId', '==', courseId));
  } else if (courseIds.length === 1) {
    scopeConstraints.push(where('courseId', '==', courseIds[0]));
  } else if (courseIds.length > 1 && courseIds.length <= 10) {
    scopeConstraints.push(where('courseId', 'in', courseIds));
  }

  try {
    const stats = await runCachedRequest(
      cacheKey,
      CACHE_TTLS.ADMIN_STATS_MS,
      async () => {
        const [totSnap, usedSnap, unusedSnap, expiredSnap] = await Promise.all([
          getCountFromServer(query(colRef, ...scopeConstraints)),
          getCountFromServer(query(colRef, ...scopeConstraints, where('status', '==', 'used'))),
          getCountFromServer(query(colRef, ...scopeConstraints, where('status', '==', 'unused'))),
          getCountFromServer(query(colRef, ...scopeConstraints, where('status', '==', 'expired'))),
        ]);
        return {
          total: Number(totSnap.data().count || 0),
          used: Number(usedSnap.data().count || 0),
          unused: Number(unusedSnap.data().count || 0),
          expired: Number(expiredSnap.data().count || 0),
        };
      },
      forceRefresh
    );
    return stats;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    return null;
  }
}

export async function findActivationKeyByCode(code: string): Promise<ActivationKey | null> {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return null;
  try {
    const docSnap = await getDoc(doc(db, 'activation_keys', cleanCode));
    if (!docSnap.exists()) return null;
    const data = docSnap.data() || {};
    return {
      ...data,
      id: docSnap.id,
      code: String(data.code || docSnap.id),
    } as ActivationKey;
  } catch (err) {
    reportFirestoreNonFatal(err, OperationType.GET, `activation_keys/${cleanCode}`);
    throw err;
  }
}
