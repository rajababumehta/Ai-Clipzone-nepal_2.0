import {
  collection,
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
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  markFirestoreQuotaExceeded,
  OperationType,
  reportFirestoreNonFatal,
} from '../firebase';
import { BUILTIN_SUB_ADMIN_INSTRUCTORS } from '../data/instructors';
import type { ActivationKey, CourseRequest, SubAdminPublicProfile } from '../types';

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

const SUB_ADMIN_CACHE_TTL_MS = 60_000;
let cachedPublicSubAdmins: SubAdminPublicProfile[] | null = null;
let cachedPublicSubAdminsAt = 0;
let inflightPublicSubAdmins: Promise<SubAdminPublicProfile[]> | null = null;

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
  const now = Date.now();
  if (!forceRefresh && cachedPublicSubAdmins && now - cachedPublicSubAdminsAt < SUB_ADMIN_CACHE_TTL_MS) {
    return cachedPublicSubAdmins;
  }
  if (!forceRefresh && inflightPublicSubAdmins) {
    return inflightPublicSubAdmins;
  }

  inflightPublicSubAdmins = (async () => {
    try {
      if (isFirestoreQuotaCooldownActive()) {
        const srv = await fetchServerPublicCatalog(2200);
        const srvSubs = Array.isArray(srv?.subAdmins) ? (srv.subAdmins as SubAdminPublicProfile[]) : [];
        const fallback = srvSubs.length > 0 ? srvSubs : readLocalFallbackPublicSubAdmins();
        cachedPublicSubAdmins = fallback;
        cachedPublicSubAdminsAt = Date.now();
        return fallback;
      }

      const profilesSnap = await getDocs(
        query(collection(db, 'sub_admin_profiles'), where('status', '==', 'active'))
      );
      let list = profilesSnap.docs
        .map(mapPublicSubAdminProfile)
        .filter((item): item is SubAdminPublicProfile => item !== null);

      if (list.length === 0) {
        const legacySnap = await getDocs(
          query(collection(db, 'sub_admins'), where('status', '==', 'active'))
        );
        list = legacySnap.docs
          .map(mapPublicSubAdminProfile)
          .filter((item): item is SubAdminPublicProfile => item !== null);
      }

      if (list.length === 0) {
        const localSubs = readLocalFallbackPublicSubAdmins();
        if (localSubs.length > 0) {
          list = localSubs;
        }
      }

      cachedPublicSubAdmins = list;
      cachedPublicSubAdminsAt = Date.now();
      return list;
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExceeded();
      }
      reportFirestoreNonFatal(err, OperationType.LIST, 'sub_admin_profiles');
      const srv = await fetchServerPublicCatalog(2200).catch(() => null);
      const srvSubs = Array.isArray(srv?.subAdmins) ? (srv.subAdmins as SubAdminPublicProfile[]) : [];
      const fallback = srvSubs.length > 0 ? srvSubs : readLocalFallbackPublicSubAdmins();
      cachedPublicSubAdmins = fallback;
      cachedPublicSubAdminsAt = Date.now();
      return fallback;
    } finally {
      inflightPublicSubAdmins = null;
    }
  })();

  return inflightPublicSubAdmins;
}
