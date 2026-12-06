import { fetchPublicCatalogSnapshot } from '../server/seoCatalog.js';

function sanitizeSubAdminItem(item) {
  if (!item || item.status !== 'active' || !item.name) return null;
  const courseIds = Array.isArray(item.courseIds)
    ? item.courseIds.map(String).filter(Boolean)
    : item.courseId
    ? [String(item.courseId)]
    : [];
  const courseTitles = Array.isArray(item.courseTitles)
    ? item.courseTitles.map(String).filter(Boolean)
    : item.courseTitle
    ? [String(item.courseTitle)]
    : [];
  return {
    id: String(item.publicProfileId || item.id || ''),
    name: String(item.name).trim(),
    courseId: String(item.courseId || courseIds[0] || ''),
    courseTitle: String(item.courseTitle || courseTitles[0] || ''),
    courseIds,
    courseTitles,
    ...(item.avatarUrl ? { avatarUrl: String(item.avatarUrl) } : {}),
    status: 'active',
  };
}

export default async function handler(_req, res) {
  try {
    const catalog = await fetchPublicCatalogSnapshot();
    const publicSubAdmins = (catalog.subAdmins || [])
      .map(sanitizeSubAdminItem)
      .filter(Boolean);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.end(
      JSON.stringify({
        courses: catalog.courses || [],
        instructors: catalog.instructors || [],
        subAdmins: publicSubAdmins,
        subAdminsResolved: Boolean(catalog.subAdminsResolved),
        siteSettings: catalog.siteSettings || null,
        paymentQr: catalog.paymentQr || null,
        faqs: Array.isArray(catalog.faqs) ? catalog.faqs : null,
        liveSessions: Array.isArray(catalog.liveSessions) ? catalog.liveSessions : null,
        deletedCourseIds: catalog.deletedCourseIds || [],
        hiddenCourseIds: catalog.hiddenCourseIds || [],
        coursesSeeded: Boolean(catalog.coursesSeeded),
        liveFetched: Boolean(catalog.liveFetched),
        quotaCooldownActive: Boolean(catalog.quotaCooldownActive),
      })
    );
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Unable to load public catalog' }));
  }
}
