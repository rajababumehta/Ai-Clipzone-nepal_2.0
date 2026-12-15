import type { Course, SubAdminAccount } from '../types';

type SubAdminLike = Pick<SubAdminAccount, 'courseId' | 'courseTitle' | 'courseIds' | 'courseTitles'>;

export function getSubAdminCourseIds(sub?: SubAdminLike | null): string[] {
  if (!sub) return [];
  const ids: string[] = [];
  if (Array.isArray(sub.courseIds)) {
    sub.courseIds.forEach((id) => {
      const clean = String(id || '').trim();
      if (clean && !ids.includes(clean)) ids.push(clean);
    });
  }
  if (sub.courseId) {
    const clean = String(sub.courseId).trim();
    if (clean && !ids.includes(clean)) ids.push(clean);
  }
  return ids;
}

export function getSubAdminCourseTitles(sub?: SubAdminLike | null, courses?: Course[]): string[] {
  if (!sub) return [];
  const ids = getSubAdminCourseIds(sub);
  if (courses && courses.length > 0 && ids.length > 0) {
    const resolved = ids
      .map((id) => courses.find((c) => c.id === id)?.title)
      .filter((t): t is string => Boolean(t && t.trim()));
    if (resolved.length > 0) return resolved;
  }

  const titles: string[] = [];
  if (Array.isArray(sub.courseTitles)) {
    sub.courseTitles.forEach((t) => {
      const clean = String(t || '').trim();
      if (clean && !titles.includes(clean)) titles.push(clean);
    });
  }
  if (sub.courseTitle) {
    const clean = String(sub.courseTitle).trim();
    if (clean && !titles.includes(clean)) titles.push(clean);
  }
  return titles;
}

export function subAdminHasCourse(
  sub: SubAdminLike | null | undefined,
  courseId?: string,
  courseTitle?: string,
  courses?: Course[]
): boolean {
  if (!sub) return false;
  const ids = getSubAdminCourseIds(sub);
  if (courseId) {
    const expanded = new Set<string>([courseId]);
    if (courseId === 'al-master-class-course-by-al-clipzone') {
      expanded.add('Ai master class course by Ai clipzone');
    } else if (courseId === 'Ai master class course by Ai clipzone') {
      expanded.add('al-master-class-course-by-al-clipzone');
    }
    if (ids.some((id) => expanded.has(id))) return true;
    // When explicit courseIds are assigned and none matched courseId, do not let a duplicate title hijack another course
    if (ids.length > 0) return false;
  }

  if (courseTitle) {
    const norm = (val: string) => val.replace(/\s+/g, ' ').trim().toLowerCase();
    const targetNorm = norm(courseTitle);
    if (targetNorm) {
      const titles = getSubAdminCourseTitles(sub, courses);
      if (titles.some((t) => norm(t) === targetNorm)) return true;
    }
  }
  return false;
}

/**
 * Derives an irreversible, deterministic public profile document ID for a Sub-Admin
 * so public pages and student chats never expose or embed the secret login code.
 */
export function deriveSubAdminProfileId(code: string): string {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `HAMROLMS_PUBLIC_SUBADMIN_PROFILE_2026:${clean}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) * 31);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `subprof_${p1}${p2}`;
}

export function getSubAdminPublicKey(sub?: Partial<SubAdminAccount> | null): string {
  if (!sub) return '';
  if (sub.publicProfileId) return String(sub.publicProfileId);
  if (sub.id && String(sub.id).startsWith('subprof_')) return String(sub.id);
  if (sub.code) return deriveSubAdminProfileId(sub.code);
  return String(sub.id || '');
}

export function toPublicSubAdmins(list: any[]): SubAdminAccount[] {
  if (!Array.isArray(list)) return [];
  const out: SubAdminAccount[] = [];
  for (const item of list) {
    if (!item || item.status !== 'active' || !item.name) continue;
    const rawId = String(item.id || '');
    const publicProfileId = item.publicProfileId
      ? String(item.publicProfileId)
      : rawId.startsWith('subprof_')
      ? rawId
      : item.code
      ? deriveSubAdminProfileId(String(item.code))
      : rawId;
    out.push({
      id: publicProfileId || rawId,
      publicProfileId: publicProfileId || undefined,
      code: '',
      name: String(item.name),
      courseId: String(item.courseId || ''),
      courseTitle: String(item.courseTitle || ''),
      courseIds: Array.isArray(item.courseIds) ? item.courseIds.map(String).filter(Boolean) : [],
      courseTitles: Array.isArray(item.courseTitles) ? item.courseTitles.map(String).filter(Boolean) : [],
      avatarUrl: item.avatarUrl ? String(item.avatarUrl) : undefined,
      activeUid: item.activeUid ? String(item.activeUid) : undefined,
      status: 'active',
      createdAt: 0,
    });
  }
  return out;
}


