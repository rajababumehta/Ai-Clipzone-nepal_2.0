import fs from 'fs';
import path from 'path';

export interface LocalCatalogSnapshot {
  courses?: any[];
  subAdmins?: any[];
  siteSettings?: Record<string, any> | null;
  paymentQr?: Record<string, any> | null;
  faqs?: any[];
  liveSessions?: any[];
  deletedCourseIds?: string[];
  hiddenCourseIds?: string[];
  coursesSeeded?: boolean;
  updatedAt?: number;
}

export interface PrivateSubAdminRecord {
  id: string;
  code: string;
  name: string;
  courseId: string;
  courseTitle?: string;
  courseIds: string[];
  courseTitles?: string[];
  avatarUrl?: string;
  status: 'active' | 'disabled';
  activeDeviceId?: string;
  publicProfileId?: string;
  updatedAt?: number;
}

const PROJECT_SNAPSHOT_PATH = path.join(process.cwd(), 'data', 'site-snapshot.json');
const TMP_SNAPSHOT_PATH = '/tmp/hamrolms-site-snapshot.json';
const PROJECT_PRIVATE_SUBS_PATH = path.join(process.cwd(), 'data', 'private-subadmins.json');
const TMP_PRIVATE_SUBS_PATH = '/tmp/hamrolms-private-subadmins.json';

let memorySnapshot: LocalCatalogSnapshot | null = null;
let memoryPrivateSubs: PrivateSubAdminRecord[] | null = null;

function readJsonFileSafe<T = any>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export function readLocalCatalogSnapshot(): LocalCatalogSnapshot | null {
  if (memorySnapshot) return memorySnapshot;
  const globalMem = (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__ as LocalCatalogSnapshot | undefined;
  if (globalMem && typeof globalMem === 'object') {
    memorySnapshot = globalMem;
    return globalMem;
  }
  const fromProject = readJsonFileSafe<LocalCatalogSnapshot>(PROJECT_SNAPSHOT_PATH);
  if (fromProject) {
    memorySnapshot = fromProject;
    (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__ = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe<LocalCatalogSnapshot>(TMP_SNAPSHOT_PATH);
  if (fromTmp) {
    memorySnapshot = fromTmp;
    (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__ = fromTmp;
    return fromTmp;
  }
  return null;
}

export function writeLocalCatalogSnapshot(patch: Partial<LocalCatalogSnapshot>): LocalCatalogSnapshot {
  const existing = readLocalCatalogSnapshot() || {};
  const next: LocalCatalogSnapshot = {
    ...existing,
    ...patch,
    updatedAt: Date.now(),
  };
  memorySnapshot = next;
  (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__ = next;

  const serialized = JSON.stringify(next, null, 2);
  try {
    const dir = path.dirname(PROJECT_SNAPSHOT_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PROJECT_SNAPSHOT_PATH, serialized, 'utf-8');
    return next;
  } catch {
    try {
      fs.writeFileSync(TMP_SNAPSHOT_PATH, serialized, 'utf-8');
    } catch {
      // Keep in-memory snapshot when filesystem is read-only
    }
  }
  return next;
}

export function readPrivateSubAdminsCache(): PrivateSubAdminRecord[] {
  if (memoryPrivateSubs) return memoryPrivateSubs;
  const fromProject = readJsonFileSafe<PrivateSubAdminRecord[]>(PROJECT_PRIVATE_SUBS_PATH);
  if (Array.isArray(fromProject)) {
    memoryPrivateSubs = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe<PrivateSubAdminRecord[]>(TMP_PRIVATE_SUBS_PATH);
  if (Array.isArray(fromTmp)) {
    memoryPrivateSubs = fromTmp;
    return fromTmp;
  }
  return [];
}

export function writePrivateSubAdminsCache(records: PrivateSubAdminRecord[]): PrivateSubAdminRecord[] {
  const clean = Array.isArray(records)
    ? records.filter((r) => r && r.code).map((r) => ({ ...r, code: String(r.code).trim().toUpperCase() }))
    : [];
  memoryPrivateSubs = clean;
  const serialized = JSON.stringify(clean, null, 2);
  try {
    const dir = path.dirname(PROJECT_PRIVATE_SUBS_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PROJECT_PRIVATE_SUBS_PATH, serialized, 'utf-8');
    return clean;
  } catch {
    try {
      fs.writeFileSync(TMP_PRIVATE_SUBS_PATH, serialized, 'utf-8');
    } catch {
      // Keep in-memory cache when filesystem is read-only
    }
  }
  return clean;
}

