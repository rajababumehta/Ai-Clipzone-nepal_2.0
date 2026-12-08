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

export interface PrivateAdminCredentials {
  salt: string;
  hash: string;
  updatedAt: number;
}

export interface PrivateCourseContentRecord {
  courseId: string;
  videos: Array<{ title: string; duration?: string; videoUrl: string; chapterTitle?: string }>;
  pdfs: Array<{ title: string; url: string; fileSize?: string; chapterTitle?: string }>;
  updatedAt: number;
}

export interface PrivateLiveSecretRecord {
  sessionId: string;
  courseId: string;
  encryptedZoomLink: string;
  updatedAt: number;
}

const PROJECT_SNAPSHOT_PATH = path.join(process.cwd(), 'data', 'site-snapshot.json');
const TMP_SNAPSHOT_PATH = '/tmp/hamrolms-site-snapshot.json';
const PROJECT_PRIVATE_SUBS_PATH = path.join(process.cwd(), 'data', 'private-subadmins.json');
const TMP_PRIVATE_SUBS_PATH = '/tmp/hamrolms-private-subadmins.json';
const PROJECT_PRIVATE_ADMIN_CREDS_PATH = path.join(process.cwd(), 'data', 'private-admin-creds.json');
const TMP_PRIVATE_ADMIN_CREDS_PATH = '/tmp/hamrolms-private-admin-creds.json';
const PROJECT_PRIVATE_CONTENT_PATH = path.join(process.cwd(), 'data', 'private-course-contents.json');
const TMP_PRIVATE_CONTENT_PATH = '/tmp/hamrolms-private-course-contents.json';
const PROJECT_PRIVATE_LIVE_SECRETS_PATH = path.join(process.cwd(), 'data', 'private-live-secrets.json');
const TMP_PRIVATE_LIVE_SECRETS_PATH = '/tmp/hamrolms-private-live-secrets.json';

let memorySnapshot: LocalCatalogSnapshot | null = null;
let memoryPrivateSubs: PrivateSubAdminRecord[] | null = null;
let memoryPrivateAdminCreds: PrivateAdminCredentials | null = null;
let memoryPrivateCourseContents: Record<string, PrivateCourseContentRecord> | null = null;
let memoryPrivateLiveSecrets: Record<string, PrivateLiveSecretRecord> | null = null;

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

function writeJsonFileSafe(projectPath: string, tmpPath: string, data: unknown): void {
  const serialized = JSON.stringify(data, null, 2);
  try {
    const dir = path.dirname(projectPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(projectPath, serialized, 'utf-8');
  } catch {
    try {
      fs.writeFileSync(tmpPath, serialized, 'utf-8');
    } catch {
      // Keep in-memory cache when filesystem is read-only
    }
  }
}

function stripPublicCourseUrls(course: any): any {
  if (!course || typeof course !== 'object') return course;
  const next = { ...course };
  if (Array.isArray(next.videos)) {
    next.videos = next.videos
      .filter((v: any) => v && typeof v === 'object' && v.title)
      .map((v: any) => ({
        title: String(v.title),
        duration: v.duration ? String(v.duration) : '',
        ...(v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}),
      }));
  }
  if (Array.isArray(next.pdfs)) {
    next.pdfs = next.pdfs
      .filter((p: any) => p && typeof p === 'object' && p.title)
      .map((p: any) => ({
        title: String(p.title),
        ...(p.fileSize ? { fileSize: String(p.fileSize) } : {}),
        ...(p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}),
      }));
  }
  return next;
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
  const sanitizedPatch = { ...patch };
  if (Array.isArray(sanitizedPatch.courses)) {
    for (const c of sanitizedPatch.courses) {
      if (!c || !c.id) continue;
      const hasSecretVideos = Array.isArray(c.videos) && c.videos.some((v: any) => v?.videoUrl);
      const hasSecretPdfs = Array.isArray(c.pdfs) && c.pdfs.some((p: any) => p?.url || p?.pdfUrl);
      if (hasSecretVideos || hasSecretPdfs) {
        const prevContent = getPrivateCourseContent(String(c.id));
        writePrivateCourseContent(String(c.id), {
          videos: hasSecretVideos
            ? c.videos
                .filter((v: any) => v && v.title && v.videoUrl)
                .map((v: any) => ({
                  title: String(v.title),
                  duration: v.duration ? String(v.duration) : '',
                  videoUrl: String(v.videoUrl),
                  ...(v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}),
                }))
            : prevContent?.videos || [],
          pdfs: hasSecretPdfs
            ? c.pdfs
                .filter((p: any) => p && p.title && (p.url || p.pdfUrl))
                .map((p: any) => ({
                  title: String(p.title),
                  url: String(p.url || p.pdfUrl),
                  ...(p.fileSize ? { fileSize: String(p.fileSize) } : {}),
                  ...(p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}),
                }))
            : prevContent?.pdfs || [],
        });
      }
    }
    sanitizedPatch.courses = sanitizedPatch.courses.map(stripPublicCourseUrls);
  }

  const next: LocalCatalogSnapshot = {
    ...existing,
    ...sanitizedPatch,
    updatedAt: Date.now(),
  };
  memorySnapshot = next;
  (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__ = next;

  writeJsonFileSafe(PROJECT_SNAPSHOT_PATH, TMP_SNAPSHOT_PATH, next);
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
  writeJsonFileSafe(PROJECT_PRIVATE_SUBS_PATH, TMP_PRIVATE_SUBS_PATH, clean);
  return clean;
}

export function readPrivateAdminCreds(): PrivateAdminCredentials | null {
  if (memoryPrivateAdminCreds) return memoryPrivateAdminCreds;
  const fromProject = readJsonFileSafe<PrivateAdminCredentials>(PROJECT_PRIVATE_ADMIN_CREDS_PATH);
  if (fromProject?.hash && fromProject?.salt) {
    memoryPrivateAdminCreds = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe<PrivateAdminCredentials>(TMP_PRIVATE_ADMIN_CREDS_PATH);
  if (fromTmp?.hash && fromTmp?.salt) {
    memoryPrivateAdminCreds = fromTmp;
    return fromTmp;
  }
  return null;
}

export function writePrivateAdminCreds(creds: PrivateAdminCredentials): PrivateAdminCredentials {
  memoryPrivateAdminCreds = creds;
  writeJsonFileSafe(PROJECT_PRIVATE_ADMIN_CREDS_PATH, TMP_PRIVATE_ADMIN_CREDS_PATH, creds);
  return creds;
}

export function readPrivateCourseContents(): Record<string, PrivateCourseContentRecord> {
  if (memoryPrivateCourseContents) return memoryPrivateCourseContents;
  const fromProject = readJsonFileSafe<Record<string, PrivateCourseContentRecord>>(PROJECT_PRIVATE_CONTENT_PATH);
  if (fromProject && typeof fromProject === 'object') {
    memoryPrivateCourseContents = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe<Record<string, PrivateCourseContentRecord>>(TMP_PRIVATE_CONTENT_PATH);
  if (fromTmp && typeof fromTmp === 'object') {
    memoryPrivateCourseContents = fromTmp;
    return fromTmp;
  }
  return {};
}

export function getPrivateCourseContent(courseId: string): PrivateCourseContentRecord | null {
  const key = String(courseId || '').trim();
  if (!key) return null;
  const map = readPrivateCourseContents();
  return map[key] || null;
}

export function writePrivateCourseContent(
  courseId: string,
  payload: { videos?: any[]; pdfs?: any[] }
): PrivateCourseContentRecord {
  const key = String(courseId || '').trim();
  const map = { ...readPrivateCourseContents() };
  const record: PrivateCourseContentRecord = {
    courseId: key,
    videos: Array.isArray(payload.videos)
      ? payload.videos
          .filter((v) => v && v.title && v.videoUrl)
          .map((v) => ({
            title: String(v.title),
            duration: v.duration ? String(v.duration) : '',
            videoUrl: String(v.videoUrl),
            ...(v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}),
          }))
      : [],
    pdfs: Array.isArray(payload.pdfs)
      ? payload.pdfs
          .filter((p) => p && p.title && (p.url || p.pdfUrl))
          .map((p) => ({
            title: String(p.title),
            url: String(p.url || p.pdfUrl),
            ...(p.fileSize ? { fileSize: String(p.fileSize) } : {}),
            ...(p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}),
          }))
      : [],
    updatedAt: Date.now(),
  };
  map[key] = record;
  memoryPrivateCourseContents = map;
  writeJsonFileSafe(PROJECT_PRIVATE_CONTENT_PATH, TMP_PRIVATE_CONTENT_PATH, map);
  return record;
}

export function deletePrivateCourseContent(courseId: string): void {
  const key = String(courseId || '').trim();
  if (!key) return;
  const map = { ...readPrivateCourseContents() };
  if (key in map) {
    delete map[key];
    memoryPrivateCourseContents = map;
    writeJsonFileSafe(PROJECT_PRIVATE_CONTENT_PATH, TMP_PRIVATE_CONTENT_PATH, map);
  }
}

export function readPrivateLiveSecrets(): Record<string, PrivateLiveSecretRecord> {
  if (memoryPrivateLiveSecrets) return memoryPrivateLiveSecrets;
  const fromProject = readJsonFileSafe<Record<string, PrivateLiveSecretRecord>>(PROJECT_PRIVATE_LIVE_SECRETS_PATH);
  if (fromProject && typeof fromProject === 'object') {
    memoryPrivateLiveSecrets = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe<Record<string, PrivateLiveSecretRecord>>(TMP_PRIVATE_LIVE_SECRETS_PATH);
  if (fromTmp && typeof fromTmp === 'object') {
    memoryPrivateLiveSecrets = fromTmp;
    return fromTmp;
  }
  return {};
}

export function getPrivateLiveSecret(sessionId: string): PrivateLiveSecretRecord | null {
  const key = String(sessionId || '').trim();
  if (!key) return null;
  const map = readPrivateLiveSecrets();
  return map[key] || null;
}

export function writePrivateLiveSecret(record: Omit<PrivateLiveSecretRecord, 'updatedAt'>): PrivateLiveSecretRecord {
  const key = String(record.sessionId || '').trim();
  const map = { ...readPrivateLiveSecrets() };
  const next: PrivateLiveSecretRecord = {
    sessionId: key,
    courseId: String(record.courseId || '').trim(),
    encryptedZoomLink: String(record.encryptedZoomLink || '').trim(),
    updatedAt: Date.now(),
  };
  map[key] = next;
  memoryPrivateLiveSecrets = map;
  writeJsonFileSafe(PROJECT_PRIVATE_LIVE_SECRETS_PATH, TMP_PRIVATE_LIVE_SECRETS_PATH, map);
  return next;
}

export function deletePrivateLiveSecret(sessionId: string): void {
  const key = String(sessionId || '').trim();
  if (!key) return;
  const map = { ...readPrivateLiveSecrets() };
  if (key in map) {
    delete map[key];
    memoryPrivateLiveSecrets = map;
    writeJsonFileSafe(PROJECT_PRIVATE_LIVE_SECRETS_PATH, TMP_PRIVATE_LIVE_SECRETS_PATH, map);
  }
}

