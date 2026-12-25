// Pure-ESM, zero-external-dependency SEO catalog, sitemap XML, robots.txt, and HTML meta injector.
// Designed to execute safely in Vercel Node serverless functions AND Express without firebase-admin/gRPC/express overhead.

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_PUBLIC_ORIGIN = 'https://hamrolms.vercel.app';
export const SUPPORTED_LOCALES = ['en'];
const KNOWN_LOCALE_PREFIXES = ['ne', 'hi'];

let appletConfigSafe = {};
try {
  const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    appletConfigSafe = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) || {};
  }
} catch {
  appletConfigSafe = {};
}

const FIREBASE_PROJECT_ID =
  (typeof appletConfigSafe?.projectId === 'string' && appletConfigSafe.projectId.trim()) ||
  'gen-lang-client-0360487518';

const RAW_DB_ID =
  (typeof appletConfigSafe?.firestoreDatabaseId === 'string' && appletConfigSafe.firestoreDatabaseId.trim()) ||
  (typeof process !== 'undefined' ? process.env?.FIREBASE_DATABASE_ID?.trim() : '');
const FIREBASE_DATABASE_ID =
  RAW_DB_ID && !/^https?:\/\//i.test(RAW_DB_ID) && !RAW_DB_ID.includes('/')
    ? RAW_DB_ID
    : 'ai-studio-aiclipzonenepal-13e41d9c-1db8-4842-a387-8c950c1f5b2a';

export const SEED_COURSES = [
  {
    id: 'Ai master class course by Ai clipzone',
    slug: 'ai-master-class-course-by-hamrolms',
    title: 'AI Master Class Course by Hamro LMS',
    seoTitle: 'AI Master Class Course in Nepal – AI Training | Hamro LMS',
    seoDescription:
      'Join the AI Master Class Course on Hamro LMS Nepal. Learn 30+ AI tools for video creation, image generation, AI music, presentations, and web design.',
    overview:
      'A practical AI training course in Nepal covering 30+ generative AI tools for AI video creation, image generation, AI song production, presentation design, and website building.',
    category: 'AI Training Nepal',
    level: 'All Levels',
    price: 'Rs. 449',
    amount: 449,
    isFree: false,
    order: 0,
    language: 'English',
    instructorSlug: 'rajababu-mehta',
    instructorName: 'Rajababu Mehta',
    includeCertificate: true,
    includeLive: false,
    learn: [
      '30+ AI Tools Mastery',
      'AI Video & Image Generation',
      'AI Songs Creation',
      'Presentation & Website Design',
    ],
    image:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiMBjnyDK0lXwuSXOriM05OQPKeCOWsX3jnnrZUrQMK-RlYRTM91s3c-tpEwRCOzGlyUUS3c3fpqMmQRtMiVweJRI2x1W7IW_7rwTv5D5cDK4h_jHUKOG2chJQEMkJA2rEoH60zX9vsZZqJlB53bn7n9DYa2_cdL67FbtC3qjzbH1EQEbjJdaigkzFgL2Zn/s1685/37585.png',
    updatedAt: '2026-11-20',
  },
];

export const CORE_INSTRUCTORS = [
  {
    slug: 'rajababu-mehta',
    name: 'Rajababu Mehta',
    role: 'Founder & Lead AI Instructor',
    headline: 'AI Website Developer, AI Educator & Digital Skills Trainer in Nepal',
    bio: 'Rajababu Mehta is the Founder of Hamro LMS and an AI Website Developer from Nepal specializing in practical generative AI workflows, educational explainer production, web development, and creator growth strategies.',
    expertise: [
      'Generative AI Tools',
      'Prompt Engineering',
      'AI Website Development',
      'Visual Storytelling & Explainers',
      'Digital Product Architecture',
    ],
    avatarUrl: '/institute-logo-512.webp',
    location: 'Birgunj, Nepal',
    languages: ['English'],
    courseIds: [
      'Ai master class course by Ai clipzone',
    ],
    isFounder: true,
    socialLinks: {
      website: 'https://rajababumehta.com.np',
      facebook: 'https://www.facebook.com/profile.php?id=61583901232576',
    },
  },
];

export const BUILTIN_SUB_ADMIN_INSTRUCTORS = [];

const SEO_EN_TEXT = {
  htmlLang: 'en',
  homeTitle: 'HamroLms – Online Learning & Digital Skill Courses',
  homeDescription:
    'Learn AI tools, video editing, graphic design, and web development from verified instructors on HamroLms with structured lessons and certificates.',
  coursesTitle: 'Course Catalog – Online Digital Skill Courses | HamroLms',
  coursesDescription:
    'Explore all structured online courses on HamroLms including AI tools, video editing, graphic design, and web development with certificates.',
  aboutTitle: 'About Us – HamroLms Online Learning Platform',
  aboutDescription:
    'Learn about HamroLms, our verified instructors, structured video modules, study notes, and digital skill certificates for learners in Nepal and beyond.',
  learnTitle: 'Learn. Apply. Grow. – Skill Learning Pathway | HamroLms',
  learnDescription:
    'Learn practical digital skills, apply them on real creative projects, and grow your career with verified certificates on HamroLms.',
  instructorsTitle: 'Instructors & Teachers Directory | HamroLms',
  instructorsDescription:
    'Meet the teachers, trainers, and mentors teaching online courses in AI tools, video editing, graphic design, and web development on HamroLms.',
  notFoundTitle: 'Page Not Found (404) | HamroLms',
  notFoundDescription:
    'The requested page could not be found. Browse online courses, instructors, and AI training guides on HamroLms.',
};

const SEO_LOCALE_TEXT = {
  en: SEO_EN_TEXT,
  ne: SEO_EN_TEXT,
  hi: SEO_EN_TEXT,
};

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtmlAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function slugifyText(input) {
  const raw = String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return raw || 'item';
}

export function normalizeLegacyBrandText(val) {
  if (!val || typeof val !== 'string') return '';
  return val
    .replace(/AI\s*CLIPZONE\s*NEPAL/g, 'Hamro LMS')
    .replace(/AI\s*CLIPZONE/g, 'Hamro LMS')
    .replace(/a[il]\s*clipzone\s*nepal/gi, 'Hamro LMS')
    .replace(/a[il]\s*clipzone/gi, 'Hamro LMS')
    .replace(/clipzone\s*nepal/gi, 'Hamro LMS')
    .replace(/clipzone/gi, 'Hamro LMS')
    .replace(/\bHamroLms\b/g, 'Hamro LMS');
}

export function normalizeLegacyContactText(val) {
  if (!val || typeof val !== 'string') return '';
  return val
    .replace(/976[-.\s]?332[-.\s]?3268/g, '9816689232')
    .replace(/९७६[-.\s]?३३२[-.\s]?३२६८/g, '9816689232')
    .replace(/ayush\s+chaurasiya/gi, 'Rajababu Mehta');
}

export function normalizeLegacyContactDeep(input) {
  if (typeof input === 'string') {
    return normalizeLegacyContactText(input);
  }
  if (Array.isArray(input)) {
    return input.map((item) => normalizeLegacyContactDeep(item));
  }
  if (input && typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      out[k] = normalizeLegacyContactDeep(v);
    }
    return out;
  }
  return input;
}

export function getCourseSlug(course) {
  if (course?.slug && String(course.slug).trim()) {
    return slugifyText(course.slug);
  }
  const normalizedTitle = normalizeLegacyBrandText(course?.title || course?.id || 'course');
  return slugifyText(normalizedTitle || 'course');
}

export function findCourseBySlug(courses, slug) {
  if (!slug || !Array.isArray(courses) || courses.length === 0) return undefined;
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    decoded = slug;
  }
  const target = slugifyText(decoded);
  return courses.find(
    (c) =>
      getCourseSlug(c) === target ||
      slugifyText(c.title || '') === target ||
      slugifyText(c.id || '') === target ||
      String(c.id || '').toLowerCase() === String(slug).toLowerCase()
  );
}

export function buildLocalizedPath(cleanPath, locale = 'en') {
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  const trimmed = normalized === '/' ? '/' : normalized.replace(/\/+$/, '');
  if (locale === 'en') {
    return trimmed;
  }
  return trimmed === '/' ? `/${locale}` : `/${locale}${trimmed}`;
}

export function parsePathnameToRoute(pathname) {
  const raw = String(pathname || '/').split('?')[0].split('#')[0] || '/';
  const normalized = raw === '/index.html' ? '/' : raw.replace(/\/+$/, '') || '/';
  const segments = normalized.split('/').filter(Boolean);

  let locale = 'en';
  if (segments.length > 0 && KNOWN_LOCALE_PREFIXES.includes(segments[0])) {
    locale = segments.shift();
  }

  const cleanPathWithoutLocale = segments.length === 0 ? '/' : `/${segments.join('/')}`;
  if (segments.length === 0) {
    return { locale, view: 'home', isPublicIndexable: true, cleanPathWithoutLocale: '/' };
  }

  const [first, second, third] = segments;
  const safeDecode = (val) => {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  if (first === 'courses') {
    if (!second) {
      return { locale, view: 'courses', isPublicIndexable: true, cleanPathWithoutLocale: '/courses' };
    }
    if (!third) {
      return {
        locale,
        view: 'course-detail',
        slug: safeDecode(second),
        isPublicIndexable: true,
        cleanPathWithoutLocale,
      };
    }
  }

  if ((first === 'about-us' || first === 'about') && !second) {
    return { locale, view: 'about-us', isPublicIndexable: true, cleanPathWithoutLocale: '/about-us' };
  }
  if ((first === 'learn' || first === 'learn-apply-grow') && !second) {
    return { locale, view: 'learn', isPublicIndexable: true, cleanPathWithoutLocale: '/learn' };
  }

  if (first === 'instructors') {
    if (!second) {
      return { locale, view: 'instructors', isPublicIndexable: true, cleanPathWithoutLocale: '/instructors' };
    }
    if (!third) {
      return {
        locale,
        view: 'instructor-detail',
        slug: safeDecode(second),
        isPublicIndexable: true,
        cleanPathWithoutLocale,
      };
    }
  }

  if (first === 'privacy-policy' && !second) {
    return { locale, view: 'privacy-policy', isPublicIndexable: true, cleanPathWithoutLocale: '/privacy-policy' };
  }
  if ((first === 'terms' || first === 'terms-of-use') && !second) {
    return { locale, view: 'terms', isPublicIndexable: true, cleanPathWithoutLocale: '/terms' };
  }
  if (first === 'delete-account' && !second) {
    return { locale, view: 'delete-account', isPublicIndexable: false, cleanPathWithoutLocale: '/delete-account' };
  }
  if (first === 'classroom' && !second) {
    return { locale, view: 'classroom', isPublicIndexable: false, cleanPathWithoutLocale: '/classroom' };
  }
  if (first === 'account' && !second) {
    return { locale, view: 'account', isPublicIndexable: false, cleanPathWithoutLocale: '/account' };
  }
  if (first === 'ask' && !second) {
    return { locale, view: 'ask', isPublicIndexable: false, cleanPathWithoutLocale: '/ask' };
  }
  if (first === 'live' && !second) {
    return { locale, view: 'live', isPublicIndexable: false, cleanPathWithoutLocale: '/live' };
  }
  if (first === 'admin') {
    return { locale, view: 'account', isPublicIndexable: false, cleanPathWithoutLocale: '/account' };
  }

  return {
    locale,
    view: 'not-found',
    isPublicIndexable: false,
    cleanPathWithoutLocale,
  };
}

export function resolvePublicOrigin(req) {
  if (!req || !req.headers) return DEFAULT_PUBLIC_ORIGIN;
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const host = String(Array.isArray(rawHost) ? rawHost[0] : rawHost).split(',')[0].trim();
  if (
    !host ||
    host.includes('localhost') ||
    host.includes('127.0.0.1') ||
    host.includes('0.0.0.0') ||
    host.includes('aiclipzone.vercel.app')
  ) {
    return DEFAULT_PUBLIC_ORIGIN;
  }
  const rawProto = req.headers['x-forwarded-proto'] || 'https';
  const proto = String(Array.isArray(rawProto) ? rawProto[0] : rawProto).split(',')[0].trim() || 'https';
  return `${proto === 'http' ? 'https' : proto}://${host}`;
}

export function toIsoDateStr(val, fallback) {
  const safeFallback = /^\d{4}-\d{2}-\d{2}$/.test(String(fallback || ''))
    ? String(fallback)
    : new Date().toISOString().slice(0, 10);
  if (val === undefined || val === null || val === '') return safeFallback;
  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = val < 1e12 ? val * 1000 : val;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    const ms = num < 1e12 ? num * 1000 : num;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const parsed = Date.parse(str);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return safeFallback;
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const vals = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return vals.map(fromFirestoreValue);
  }
  if ('mapValue' in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return null;
}

function fromFirestoreDoc(docJson) {
  const out = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function expandServerCourseIdAliases(cid) {
  if (cid === 'al-master-class-course-by-al-clipzone') {
    return [cid, 'Ai master class course by Ai clipzone'];
  }
  if (cid === 'Ai master class course by Ai clipzone') {
    return [cid, 'al-master-class-course-by-al-clipzone'];
  }
  return [cid];
}

function normServerTitle(val) {
  return String(val || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function deriveServerSubAdminProfileId(code) {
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

function findServerCourseInstructor(course, instructors) {
  const safeList = Array.isArray(instructors) && instructors.length > 0 ? instructors : CORE_INSTRUCTORS;
  const aliases = expandServerCourseIdAliases(course.id);
  const hasCourse = (inst) =>
    Array.isArray(inst?.courseIds) && aliases.some((id) => inst.courseIds.includes(id));

  const explicitSlug = course.instructorSlug
    ? slugifyText(course.instructorSlug)
    : course.instructorName && String(course.instructorName).trim()
    ? slugifyText(course.instructorName)
    : '';

  const byAssignedMatchedSlug = explicitSlug
    ? safeList.find((i) => !i.isFounder && hasCourse(i) && i.slug === explicitSlug)
    : undefined;
  if (byAssignedMatchedSlug) return byAssignedMatchedSlug;

  const byAssignedSubAdmin = safeList.find((i) => !i.isFounder && hasCourse(i));
  if (byAssignedSubAdmin) return byAssignedSubAdmin;

  const byExplicitSlug = explicitSlug
    ? safeList.find((i) => i.slug === explicitSlug)
    : undefined;
  if (byExplicitSlug) return byExplicitSlug;

  const byCourseId = safeList.find(hasCourse);
  if (byCourseId) return byCourseId;

  return null;
}

function resolveServerExplicitCourseInstructor(course, instructors) {
  const matched = findServerCourseInstructor(course, instructors);
  if (matched) return matched;
  if (course.instructorName && String(course.instructorName).trim()) {
    const cleanName = String(course.instructorName).trim();
    return {
      slug: slugifyText(course.instructorSlug || cleanName) || 'instructor',
      name: cleanName,
      role: 'Course Instructor',
      headline: `Instructor for ${course.title}`,
      bio: `${cleanName} teaches ${course.title} on Hamro LMS.`,
      avatarUrl: '/institute-logo-512.webp',
      languages: ['English'],
      courseIds: [course.id],
      expertise: Array.isArray(course.learn) ? course.learn.slice(0, 4) : ['Online Education'],
      isFounder: false,
    };
  }
  return null;
}

function resolveServerCourseInstructor(course, instructors) {
  const explicit = resolveServerExplicitCourseInstructor(course, instructors);
  if (explicit) return explicit;
  return {
    slug: 'hamro-lms',
    name: 'Hamro LMS',
    role: 'Course Instructor Team',
    headline: `Instructor for ${course.title}`,
    bio: `Verified instructors at Hamro LMS teach ${course.title}.`,
    avatarUrl: '/institute-logo-512.webp',
    languages: ['English'],
    courseIds: [course.id],
    expertise: Array.isArray(course.learn) ? course.learn.slice(0, 4) : ['Online Education'],
    isFounder: false,
  };
}

function mergePublicInstructors(courses, subAdmins) {
  const bySlug = new Map();
  const BRAND_ALIAS_SLUGS = new Set([
    'ai-clipzone',
    'ai-clipzone-nepal',
    'al-clipzone',
    'hamro-lms',
    'hamrolms',
    'hamro-lms-nepal',
  ]);
  const subAdminOwnedCourseIds = new Set();
  const resolvedSubEntries = [];

  const mergedSubsMap = new Map();
  for (const b of BUILTIN_SUB_ADMIN_INSTRUCTORS) {
    if (b && b.status === 'active' && b.name) {
      mergedSubsMap.set(b.id || slugifyText(b.name), b);
    }
  }
  for (const s of subAdmins || []) {
    if (s && s.status === 'active' && s.name) {
      mergedSubsMap.set(s.publicProfileId || s.id || slugifyText(s.name), s);
    }
  }

  for (const sub of mergedSubsMap.values()) {
    if (!sub || sub.status !== 'active' || !sub.name) continue;
    const cleanName = String(sub.name).trim();
    const rawSlug = slugifyText(cleanName);
    if (!rawSlug || rawSlug === 'item') continue;

    const isBrandAlias = BRAND_ALIAS_SLUGS.has(rawSlug) || rawSlug === 'rajababu-mehta';
    const slug = isBrandAlias ? 'rajababu-mehta' : rawSlug;

    const rawIds = Array.from(
      new Set([
        ...(Array.isArray(sub.courseIds) ? sub.courseIds.map(String).filter(Boolean) : []),
        ...(sub.courseId ? [String(sub.courseId)] : []),
      ])
    );
    const expandedIds = new Set(rawIds.flatMap(expandServerCourseIdAliases));
    const rawTitles = new Set(
      [
        ...(Array.isArray(sub.courseTitles) ? sub.courseTitles : []),
        ...(sub.courseTitle ? [sub.courseTitle] : []),
      ]
        .map(normServerTitle)
        .filter(Boolean)
    );
    const idMatchedCourses = courses.filter((c) => expandedIds.has(c.id));
    const assignedCourses =
      idMatchedCourses.length > 0 || rawIds.length > 0
        ? idMatchedCourses
        : courses.filter((c) => rawTitles.size > 0 && rawTitles.has(normServerTitle(c.title)));
    const resolvedIds = Array.from(
      new Set(courses.length > 0 ? assignedCourses.map((c) => c.id) : rawIds)
    );

    if (!isBrandAlias) {
      for (const cid of resolvedIds) {
        for (const aliasId of expandServerCourseIdAliases(cid)) {
          subAdminOwnedCourseIds.add(aliasId);
        }
      }
    }

    resolvedSubEntries.push({
      sub,
      slug,
      cleanName,
      assignedCourses,
      courseIds: resolvedIds,
    });
  }

  for (const inst of CORE_INSTRUCTORS) {
    const matchedIds =
      courses.length > 0
        ? courses
            .filter(
              (c) =>
                !subAdminOwnedCourseIds.has(c.id) &&
                (c.instructorSlug === inst.slug ||
                  inst.courseIds.some((id) => expandServerCourseIdAliases(id).includes(c.id)))
            )
            .map((c) => c.id)
        : inst.courseIds.filter((id) => !subAdminOwnedCourseIds.has(id));
    bySlug.set(inst.slug, {
      ...inst,
      courseIds: Array.from(new Set(matchedIds)),
    });
  }

  for (const { sub, slug, cleanName, assignedCourses, courseIds } of resolvedSubEntries) {
    const existing = bySlug.get(slug);
    if (existing) {
      for (const cid of courseIds) {
        if (!existing.courseIds.includes(cid)) {
          existing.courseIds.push(cid);
        }
      }
      continue;
    }
    const primaryCourse = assignedCourses[0];
    const combinedLearn = Array.from(
      new Set(
        assignedCourses
          .flatMap((c) => (Array.isArray(c.learn) ? c.learn : []))
          .map((item) => String(item).trim())
          .filter(Boolean)
      )
    ).slice(0, 6);

    bySlug.set(slug, {
      slug,
      name: cleanName,
      role: 'Course Instructor & Mentor',
      headline:
        assignedCourses.length > 1
          ? `Course Instructor for ${assignedCourses.length} Courses on Hamro LMS Nepal`
          : primaryCourse
          ? `Course Instructor for ${primaryCourse.title}`
          : sub.courseTitle
          ? `Course Instructor for ${sub.courseTitle}`
          : 'Verified Course Instructor on Hamro LMS Nepal',
      bio:
        assignedCourses.length > 1
          ? `${cleanName} is the Course Instructor for ${assignedCourses.length} courses on Hamro LMS Nepal, supporting students with practical feedback, project reviews, and course guidance.`
          : primaryCourse
          ? `${cleanName} is the Course Instructor for ${primaryCourse.title} on Hamro LMS Nepal, supporting students with practical feedback, project reviews, and course guidance.`
          : `${cleanName} teaches practical lessons and mentors students on Hamro LMS Nepal.`,
      avatarUrl: sub.avatarUrl || '/institute-logo-512.webp',
      languages: ['English'],
      courseIds,
      expertise: combinedLearn.length > 0 ? combinedLearn : ['Online Education', 'Digital Skills'],
      isFounder: false,
    });
  }

  for (const c of courses) {
    if (subAdminOwnedCourseIds.has(c.id)) continue;
    if (c.instructorName && String(c.instructorName).trim()) {
      const slug = slugifyText(c.instructorSlug || c.instructorName);
      if (!slug || slug === 'item') continue;
      const existing = bySlug.get(slug);
      if (existing) {
        if (!existing.courseIds.includes(c.id)) existing.courseIds.push(c.id);
      } else {
        bySlug.set(slug, {
          slug,
          name: String(c.instructorName).trim(),
          role: 'Course Instructor',
          headline: `Instructor for ${c.title}`,
          bio: `${String(c.instructorName).trim()} teaches ${c.title} on Hamro LMS.`,
          avatarUrl: '/institute-logo-512.webp',
          languages:
            c.language && !/nepali|hindi/i.test(c.language) ? [c.language] : ['English'],
          courseIds: [c.id],
          expertise: Array.isArray(c.learn) ? c.learn.slice(0, 4) : ['Online Education'],
          isFounder: false,
        });
      }
    }
  }
  return Array.from(bySlug.values());
}

const CATALOG_CACHE_TTL_MS = 21_600_000;
const QUOTA_COOLDOWN_MS = 1_800_000;
let cachedCatalogSnapshot = null;
let cachedCatalogAt = 0;
let inflightCatalogPromise = null;
let quotaBlockedUntil = 0;

function createEmptyMediaRegistry() {
  return {
    logo: '',
    siteCert: {},
    coursesById: new Map(),
    courseQrById: new Map(),
    subAdminsById: new Map(),
  };
}

let cachedMediaRegistry = createEmptyMediaRegistry();

export function invalidateCatalogCache() {
  cachedCatalogSnapshot = null;
  cachedCatalogAt = 0;
  cachedMediaRegistry = createEmptyMediaRegistry();
}

function isDataImageUri(val) {
  return typeof val === 'string' && /^data:image\//i.test(val.trim());
}

function compactMediaField(val, proxyPath) {
  const raw = typeof val === 'string' ? val.trim() : '';
  if (!raw) return '';
  if (isDataImageUri(raw)) return proxyPath;
  return raw;
}

function registerCourseMediaAssets(registry, rawCourse, docIdOverride) {
  if (!rawCourse || typeof rawCourse !== 'object') return;
  const cid = String(docIdOverride || rawCourse.id || '').trim();
  if (!cid) return;
  const aliases = expandServerCourseIdAliases(cid);
  const rawImage = typeof rawCourse.image === 'string' ? rawCourse.image.trim() : '';
  if (rawImage && !rawImage.startsWith('/api/media/')) {
    for (const a of aliases) registry.coursesById.set(a, rawImage);
  }
  const rawQr = typeof rawCourse.paymentConfig?.qrImageUrl === 'string'
    ? rawCourse.paymentConfig.qrImageUrl.trim()
    : '';
  if (rawQr && !rawQr.startsWith('/api/media/')) {
    for (const a of aliases) registry.courseQrById.set(a, rawQr);
  }
}

function registerSubAdminMediaAssets(registry, rawSub) {
  if (!rawSub || typeof rawSub !== 'object') return;
  const rawAvatar = typeof rawSub.avatarUrl === 'string' ? rawSub.avatarUrl.trim() : '';
  if (!rawAvatar || rawAvatar.startsWith('/api/media/')) return;
  const keys = [
    rawSub.id,
    rawSub.publicProfileId,
    rawSub.name ? slugifyText(rawSub.name) : '',
  ]
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  for (const k of keys) {
    registry.subAdminsById.set(k, rawAvatar);
  }
}

function registerSiteSettingsMediaAssets(registry, siteSettings) {
  if (!siteSettings || typeof siteSettings !== 'object') return;
  const logo = typeof siteSettings.instituteLogoUrl === 'string' ? siteSettings.instituteLogoUrl.trim() : '';
  if (logo && !logo.startsWith('/api/media/')) {
    registry.logo = logo;
  }
  const certFields = [
    'certificateLogoUrl',
    'certificateCeoSignatureUrl',
    'certificateDirectorSignatureUrl',
    'certificateStampUrl',
  ];
  for (const field of certFields) {
    const val = typeof siteSettings[field] === 'string' ? siteSettings[field].trim() : '';
    if (val && !val.startsWith('/api/media/')) {
      registry.siteCert[field] = val;
    }
  }
}

function compactSiteSettingsForPublic(siteSettings) {
  if (!siteSettings || typeof siteSettings !== 'object') return null;
  const out = { ...siteSettings };
  if (isDataImageUri(out.instituteLogoUrl)) {
    out.instituteLogoUrl = '/api/media/logo';
  }
  const certFields = [
    'certificateLogoUrl',
    'certificateCeoSignatureUrl',
    'certificateDirectorSignatureUrl',
    'certificateStampUrl',
  ];
  for (const field of certFields) {
    if (isDataImageUri(out[field])) {
      out[field] = `/api/media/site-cert/${field}`;
    }
  }
  return out;
}

function compactPaymentQrForPublic(paymentQr) {
  if (!paymentQr || typeof paymentQr !== 'object') return null;
  return { ...paymentQr };
}

function decodeMediaKeySafe(val) {
  const str = String(val || '').trim();
  if (!str) return '';
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export async function resolvePublicMediaAsset(kind, key = '') {
  const rawKey = String(key || '').trim();
  const decodedKey = decodeMediaKeySafe(rawKey);
  const candidateKeys = Array.from(new Set([rawKey, decodedKey].filter(Boolean)));
  const cleanKey = decodedKey || rawKey;

  const lookup = (reg) => {
    if (kind === 'logo') return reg.logo || '';
    if (kind === 'site-cert') {
      if (cleanKey === 'certificateLogoUrl') {
        return reg.siteCert?.certificateLogoUrl || reg.logo || '';
      }
      return reg.siteCert?.[cleanKey] || '';
    }
    if (kind === 'course') {
      if (candidateKeys.length === 0) return '';
      for (const k of candidateKeys) {
        if (reg.coursesById.has(k)) return reg.coursesById.get(k) || '';
        for (const alias of expandServerCourseIdAliases(k)) {
          if (reg.coursesById.has(alias)) return reg.coursesById.get(alias) || '';
        }
      }
      const slugKey = slugifyText(cleanKey);
      for (const [storedKey, val] of reg.coursesById.entries()) {
        if (slugifyText(storedKey) === slugKey) return val;
      }
      return '';
    }
    if (kind === 'course-qr') {
      if (candidateKeys.length === 0) return '';
      for (const k of candidateKeys) {
        if (reg.courseQrById.has(k)) return reg.courseQrById.get(k) || '';
        for (const alias of expandServerCourseIdAliases(k)) {
          if (reg.courseQrById.has(alias)) return reg.courseQrById.get(alias) || '';
        }
      }
      const slugKey = slugifyText(cleanKey);
      for (const [storedKey, val] of reg.courseQrById.entries()) {
        if (slugifyText(storedKey) === slugKey) return val;
      }
      return '';
    }
    if (kind === 'subadmin') {
      if (candidateKeys.length === 0) return '';
      for (const k of candidateKeys) {
        if (reg.subAdminsById.has(k)) return reg.subAdminsById.get(k) || '';
      }
      return reg.subAdminsById.get(slugifyText(cleanKey)) || '';
    }
    return '';
  };

  let found = lookup(cachedMediaRegistry);
  if (found) return found;

  const lookupLocalSnap = () => {
    const localSnap = readLocalSnapshotSafe();
    if (!localSnap || typeof localSnap !== 'object') return '';
    const fallbackReg = createEmptyMediaRegistry();
    registerSiteSettingsMediaAssets(fallbackReg, localSnap.siteSettings);
    for (const c of Array.isArray(localSnap.courses) ? localSnap.courses : []) {
      registerCourseMediaAssets(fallbackReg, c);
    }
    for (const s of Array.isArray(localSnap.subAdmins) ? localSnap.subAdmins : []) {
      registerSubAdminMediaAssets(fallbackReg, s);
    }
    return lookup(fallbackReg);
  };

  let directCourseDocFound = false;

  if (Date.now() >= quotaBlockedUntil) {
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}/documents`;
    try {
      if (kind === 'logo' || kind === 'site-cert') {
        const siteJson = await fetchJsonWithTimeout(`${baseUrl}/system/site_settings`, {}, 4500);
        if (siteJson?.fields) {
          registerSiteSettingsMediaAssets(cachedMediaRegistry, fromFirestoreDoc(siteJson));
          found = lookup(cachedMediaRegistry);
          if (found) return found;
        }
      } else if ((kind === 'course' || kind === 'course-qr') && candidateKeys.length > 0) {
        const courseDocCandidates = Array.from(
          new Set(candidateKeys.flatMap((k) => [k, ...expandServerCourseIdAliases(k)]))
        ).slice(0, 4);
        for (const cid of courseDocCandidates) {
          const docJson = await fetchJsonWithTimeout(`${baseUrl}/courses/${encodeURIComponent(cid)}`, {}, 4500);
          if (docJson?.fields) {
            directCourseDocFound = true;
            const parsedDoc = fromFirestoreDoc(docJson);
            const resolvedDocId = String(docJson?.name?.split('/').pop() || parsedDoc.id || cid);
            registerCourseMediaAssets(cachedMediaRegistry, parsedDoc, resolvedDocId);
            found = lookup(cachedMediaRegistry);
            if (found) return found;
            break;
          }
        }
      } else if (kind === 'subadmin' && candidateKeys.length > 0) {
        for (const k of candidateKeys) {
          if (k.startsWith('subprof_')) {
            const profJson = await fetchJsonWithTimeout(`${baseUrl}/sub_admin_profiles/${encodeURIComponent(k)}`, {}, 4500);
            if (profJson?.fields) {
              const parsedProf = fromFirestoreDoc(profJson);
              registerSubAdminMediaAssets(cachedMediaRegistry, {
                ...parsedProf,
                id: k,
                publicProfileId: parsedProf.publicProfileId || k,
              });
              found = lookup(cachedMediaRegistry);
              if (found) return found;
            }
          }
        }
        const subProfilesJson = await fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              select: {
                fields: [
                  { fieldPath: 'name' },
                  { fieldPath: 'publicProfileId' },
                  { fieldPath: 'avatarUrl' },
                  { fieldPath: 'status' },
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
        }, 5000);
        if (Array.isArray(subProfilesJson)) {
          for (const row of subProfilesJson) {
            if (!row?.document?.fields) continue;
            const d = fromFirestoreDoc(row.document);
            if (d.status !== 'active' || !d.name) continue;
            const rawDocId = String(row.document.name?.split('/').pop() || '').trim();
            const safePublicId = String(
              d.publicProfileId ||
                (rawDocId.startsWith('subprof_') ? rawDocId : deriveServerSubAdminProfileId(rawDocId)) ||
                slugifyText(d.name)
            );
            registerSubAdminMediaAssets(cachedMediaRegistry, {
              ...d,
              id: safePublicId,
              publicProfileId: safePublicId,
            });
          }
          found = lookup(cachedMediaRegistry);
          if (found) return found;
        }
        for (const ps of readPrivateSubAdminsPublicFallbackSafe()) {
          registerSubAdminMediaAssets(cachedMediaRegistry, ps);
        }
        found = lookup(cachedMediaRegistry);
        if (found) return found;
      }
    } catch {
      // Fall through to local snapshot / full catalog fallback
    }
  }

  found = lookupLocalSnap();
  if (found) return found;

  if ((kind === 'course' && !directCourseDocFound) || (kind === 'course-qr' && !directCourseDocFound)) {
    await fetchPublicCatalogSnapshot().catch(() => null);
    found = lookup(cachedMediaRegistry);
    if (found) return found;
  }

  return '';
}

function isCourseMarkedHidden(c) {
  return Boolean(c && (c.isHidden === true || String(c.isHidden || '').toLowerCase() === 'true'));
}

const PERMANENTLY_DELETED_COURSE_IDS = new Set([
  'youtube-blueprint-course-by-al-clipzone',
  'youtube-blueprint-course-by-hamrolms',
]);

function isPermanentlyDeletedCourse(c) {
  if (!c || typeof c !== 'object') return false;
  const id = String(c.id || '').trim().toLowerCase();
  const slug = String(c.slug || '').trim().toLowerCase();
  const title = String(c.title || '').trim().toLowerCase();
  if (PERMANENTLY_DELETED_COURSE_IDS.has(id) || PERMANENTLY_DELETED_COURSE_IDS.has(slug)) {
    return true;
  }
  if (title.includes('youtube blueprint course') || id.includes('youtube-blueprint')) {
    return true;
  }
  return false;
}

function extractHiddenCourseIdsFromList(list, existingHidden = []) {
  const set = new Set((Array.isArray(existingHidden) ? existingHidden : []).map(String).filter(Boolean));
  if (Array.isArray(list)) {
    for (const c of list) {
      if (c && c.id && isCourseMarkedHidden(c)) {
        set.add(String(c.id));
      }
    }
  }
  return Array.from(set);
}

function readLocalSnapshotSafe() {
  const candidates = [
    path.join(process.cwd(), 'data', 'site-snapshot.json'),
    '/tmp/hamrolms-site-snapshot.json',
  ];
  const validSnapshots = [];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (!raw.trim()) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        validSnapshots.push(parsed);
      }
    } catch {
      // ignore invalid file
    }
  }
  const globalMem = globalThis.__HAMROLMS_LOCAL_SNAPSHOT__;
  if (globalMem && typeof globalMem === 'object') {
    validSnapshots.push(globalMem);
  }
  if (validSnapshots.length === 0) return null;

  // Prefer snapshots that actually contain courses, then newest updatedAt
  validSnapshots.sort((a, b) => {
    const aHasCourses = Array.isArray(a.courses) && a.courses.length > 0 ? 1 : 0;
    const bHasCourses = Array.isArray(b.courses) && b.courses.length > 0 ? 1 : 0;
    if (aHasCourses !== bHasCourses) return bHasCourses - aHasCourses;
    return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
  });
  return validSnapshots[0];
}

function writeLocalSnapshotSafe(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return;
  const existing = readLocalSnapshotSafe() || {};
  const hasNewCourses = Array.isArray(snapshot.courses) && snapshot.courses.length > 0;
  // Never overwrite a populated course snapshot with an empty list unless explicitly empty + liveVerified
  const merged = {
    ...existing,
    ...snapshot,
    courses: hasNewCourses
      ? snapshot.courses
      : Array.isArray(existing.courses)
      ? existing.courses
      : [],
    updatedAt: Date.now(),
  };
  globalThis.__HAMROLMS_LOCAL_SNAPSHOT__ = merged;
  const serialized = JSON.stringify(merged, null, 2);
  const projectPath = path.join(process.cwd(), 'data', 'site-snapshot.json');
  const tmpPath = '/tmp/hamrolms-site-snapshot.json';
  try {
    const dir = path.dirname(projectPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(projectPath, serialized, 'utf-8');
  } catch {
    // Ignore read-only filesystem errors (e.g. Vercel serverless)
  }
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
  } catch {
    // Ignore tmp write errors
  }
}

function readPrivateSubAdminsPublicFallbackSafe() {
  const candidates = [
    path.join(process.cwd(), 'data', 'private-subadmins.json'),
    '/tmp/hamrolms-private-subadmins.json',
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (!raw.trim()) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(sanitizePublicSubAdminRecord).filter(Boolean);
      }
    } catch {
      // ignore invalid file
    }
  }
  return [];
}

function sanitizePublicSubAdminRecord(item) {
  if (!item || item.status !== 'active' || !item.name) return null;
  const rawId = String(item.id || '').trim();
  const safeId = String(
    item.publicProfileId ||
      (rawId.startsWith('subprof_')
        ? rawId
        : item.code
        ? deriveServerSubAdminProfileId(item.code)
        : rawId) ||
      slugifyText(item.name)
  );
  const rawAvatar = item.avatarUrl ? String(item.avatarUrl) : undefined;
  const compactPaymentConfig = normalizeCompactPaymentConfig(item?.paymentConfig, safeId);
  return {
    id: safeId,
    publicProfileId: safeId,
    name: String(item.name).trim(),
    courseId: String(item.courseId || ''),
    courseTitle: String(item.courseTitle || ''),
    courseIds: Array.isArray(item.courseIds) ? item.courseIds.map(String).filter(Boolean) : [],
    courseTitles: Array.isArray(item.courseTitles) ? item.courseTitles.map(String).filter(Boolean) : [],
    avatarUrl: rawAvatar
      ? compactMediaField(rawAvatar, `/api/media/subadmin/${encodeURIComponent(safeId)}`)
      : undefined,
    ...(compactPaymentConfig ? { paymentConfig: compactPaymentConfig } : {}),
    ...(typeof item.createdAt === 'number' ? { createdAt: item.createdAt } : {}),
    ...(typeof item.updatedAt === 'number' ? { updatedAt: item.updatedAt } : {}),
    status: 'active',
  };
}

function sanitizePublicLiveSession(item, docId = '') {
  if (!item || typeof item !== 'object') return null;
  const id = String(docId || item.id || '').trim();
  const title = String(item.title || '').trim();
  const courseId = String(item.courseId || '').trim();
  if (!id || !title || !courseId) return null;
  return {
    id,
    courseId,
    courseTitle: String(item.courseTitle || ''),
    title,
    ...(item.description ? { description: String(item.description) } : {}),
    ...(item.scheduledDate ? { scheduledDate: String(item.scheduledDate) } : {}),
    ...(item.scheduledTime ? { scheduledTime: String(item.scheduledTime) } : {}),
    ...(item.durationMinutes ? { durationMinutes: String(item.durationMinutes) } : {}),
    status: item.status === 'live' || item.status === 'ended' ? item.status : 'scheduled',
    hostName: String(item.hostName || 'Instructor'),
    createdByRole: item.createdByRole === 'sub_admin' ? 'sub_admin' : 'main_admin',
    createdAt: Number(item.createdAt || 0),
    updatedAt: Number(item.updatedAt || item.createdAt || 0),
  };
}

function normalizeCompactPaymentConfig(pc, courseId) {
  if (!pc || typeof pc !== 'object') return undefined;
  const out = {};
  for (const key of ['esewaId', 'accountName', 'whatsappNumber', 'bankName', 'bankAccountNo', 'bankBranch', 'paymentInstruction']) {
    if (typeof pc[key] === 'string' && pc[key].trim()) {
      out[key] = normalizeLegacyContactText(pc[key].trim());
    }
  }
  if (typeof pc.qrImageUrl === 'string' && pc.qrImageUrl.trim()) {
    out.qrImageUrl = compactMediaField(pc.qrImageUrl, `/api/media/course-qr/${encodeURIComponent(courseId)}`);
  }
  const hasPayload = Object.keys(out).length > 0;
  if (typeof pc.updatedAt === 'number' && Number.isFinite(pc.updatedAt)) {
    out.updatedAt = pc.updatedAt;
  }
  return hasPayload ? out : undefined;
}

function normalizeServerCourseRecord(c, idx = 0) {
  const normalizedTitle = normalizeLegacyBrandText(String(c?.title || 'Course'))
    .replace(/\s+/g, ' ')
    .trim();
  const courseId = String(c?.id || `course-${idx}`);
  const compactVideos = Array.isArray(c?.videos)
    ? c.videos
        .filter((v) => v && typeof v === 'object' && v.title)
        .map((v) => ({
          title: String(v.title),
          duration: v.duration ? String(v.duration) : '',
          ...(v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}),
        }))
    : undefined;
  const compactPdfs = Array.isArray(c?.pdfs)
    ? c.pdfs
        .filter((p) => p && typeof p === 'object' && p.title)
        .map((p) => ({
          title: String(p.title),
          ...(p.fileSize ? { fileSize: String(p.fileSize) } : {}),
          ...(p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}),
        }))
    : undefined;
  const compactPaymentConfig = normalizeCompactPaymentConfig(c?.paymentConfig, courseId);

  return {
    id: courseId,
    slug: c?.slug ? slugifyText(c.slug) : undefined,
    title: normalizedTitle || 'Course',
    seoTitle: c?.seoTitle ? String(c.seoTitle) : undefined,
    seoDescription: c?.seoDescription ? String(c.seoDescription) : undefined,
    overview: c?.overview ? String(c.overview) : undefined,
    message: c?.message ? normalizeLegacyBrandText(String(c.message)) : undefined,
    category: c?.category ? String(c.category) : 'Online Course',
    level: c?.level ? String(c.level) : 'All Levels',
    price: String(c?.price || 'FREE'),
    amount: typeof c?.amount === 'number' ? c.amount : 0,
    isFree: Boolean(c?.isFree),
    isPopular: Boolean(c?.isPopular),
    popularText: c?.popularText ? String(c.popularText) : undefined,
    order: typeof c?.order === 'number' ? c.order : idx,
    language:
      c?.language && !/nepali|hindi/i.test(String(c.language))
        ? String(c.language)
        : 'English',
    instructorSlug: c?.instructorSlug ? String(c.instructorSlug) : undefined,
    instructorName: c?.instructorName ? String(c.instructorName) : undefined,
    includeCertificate: c?.includeCertificate !== false,
    includeLive: Boolean(c?.includeLive),
    ...(c?.registrationCloseDate ? { registrationCloseDate: String(c.registrationCloseDate).trim() } : {}),
    ...(typeof c?.certificateTitle === 'string' ? { certificateTitle: c.certificateTitle } : {}),
    ...(typeof c?.certificateSubtitle === 'string' ? { certificateSubtitle: c.certificateSubtitle } : {}),
    ...(typeof c?.certificateInstituteName === 'string' ? { certificateInstituteName: c.certificateInstituteName } : {}),
    ...(typeof c?.certificateCourseTitle === 'string' ? { certificateCourseTitle: c.certificateCourseTitle } : {}),
    ...(typeof c?.certificateDescription === 'string' ? { certificateDescription: c.certificateDescription } : {}),
    ...(typeof c?.certificateTheme === 'string' ? { certificateTheme: c.certificateTheme } : {}),
    ...(typeof c?.certificateLogoUrl === 'string' ? { certificateLogoUrl: c.certificateLogoUrl } : {}),
    ...(typeof c?.certificateDirectorName === 'string' ? { certificateDirectorName: c.certificateDirectorName } : {}),
    ...(typeof c?.certificateDirectorTitle === 'string' ? { certificateDirectorTitle: c.certificateDirectorTitle } : {}),
    ...(typeof c?.certificateDirectorSignatureUrl === 'string' ? { certificateDirectorSignatureUrl: c.certificateDirectorSignatureUrl } : {}),
    ...(typeof c?.certificateCeoName === 'string' ? { certificateCeoName: c.certificateCeoName } : {}),
    ...(typeof c?.certificateCeoTitle === 'string' ? { certificateCeoTitle: c.certificateCeoTitle } : {}),
    ...(typeof c?.certificateCeoSignatureUrl === 'string' ? { certificateCeoSignatureUrl: c.certificateCeoSignatureUrl } : {}),
    ...(typeof c?.certificateStampUrl === 'string' ? { certificateStampUrl: c.certificateStampUrl } : {}),
    ...(typeof c?.certificateSealText === 'string' ? { certificateSealText: c.certificateSealText } : {}),
    learn: Array.isArray(c?.learn) ? c.learn.map(String) : [],
    ...(compactVideos ? { videos: compactVideos } : {}),
    ...(compactPdfs ? { pdfs: compactPdfs } : {}),
    ...(compactPaymentConfig ? { paymentConfig: compactPaymentConfig } : {}),
    image: c?.image
      ? compactMediaField(String(c.image), `/api/media/course/${encodeURIComponent(courseId)}`)
      : '/institute-logo-512.webp',
    updatedAt: c?.updatedAt || undefined,
  };
}

function buildFallbackCatalogSnapshot() {
  if (cachedCatalogSnapshot && Date.now() - cachedCatalogAt < CATALOG_CACHE_TTL_MS) {
    return {
      ...cachedCatalogSnapshot,
      subAdminsResolved: Boolean(cachedCatalogSnapshot.subAdminsResolved),
    };
  }
  const localSnap = readLocalSnapshotSafe();
  const deletedIds = Array.isArray(localSnap?.deletedCourseIds)
    ? localSnap.deletedCourseIds.map(String)
    : [];
  const coursesSeeded = Boolean(localSnap?.coursesSeeded || Array.isArray(localSnap?.courses));
  const hiddenCourseIds = extractHiddenCourseIdsFromList(
    localSnap?.courses,
    Array.isArray(localSnap?.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
  );

  const nextMediaReg = createEmptyMediaRegistry();
  registerSiteSettingsMediaAssets(nextMediaReg, localSnap?.siteSettings);

  // Serve last verified real snapshot courses (never resurrect hardcoded deleted/seed courses).
  let courses = [];
  if (Array.isArray(localSnap?.courses) && localSnap.courses.length > 0) {
    for (const c of localSnap.courses) {
      if (isPermanentlyDeletedCourse(c)) continue;
      registerCourseMediaAssets(nextMediaReg, c);
    }
    courses = localSnap.courses
      .filter((c) => c && c.id && !deletedIds.includes(c.id) && !isPermanentlyDeletedCourse(c) && !isCourseMarkedHidden(c) && !hiddenCourseIds.includes(c.id))
      .map((c, idx) => normalizeServerCourseRecord(c, idx))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const rawSubs = Array.isArray(localSnap?.subAdmins) ? localSnap.subAdmins : [];
  for (const s of rawSubs) {
    registerSubAdminMediaAssets(nextMediaReg, s);
  }
  const subAdmins = rawSubs.map(sanitizePublicSubAdminRecord).filter(Boolean);
  const instructors = mergePublicInstructors(courses, subAdmins);
  const hasLocalSubAdmins = Boolean(localSnap && Array.isArray(localSnap.subAdmins) && localSnap.subAdmins.length > 0);
  cachedMediaRegistry = nextMediaReg;

  return {
    courses,
    instructors,
    subAdmins,
    subAdminsResolved: hasLocalSubAdmins,
    deletedCourseIds: deletedIds,
    hiddenCourseIds,
    coursesSeeded: coursesSeeded || courses.length > 0,
    siteSettings: compactSiteSettingsForPublic(normalizeLegacyContactDeep(localSnap?.siteSettings || null)),
    paymentQr: compactPaymentQrForPublic(normalizeLegacyContactDeep(localSnap?.paymentQr || null)),
    faqs: Array.isArray(localSnap?.faqs) ? normalizeLegacyContactDeep(localSnap.faqs) : null,
    liveSessions: Array.isArray(localSnap?.liveSessions) ? localSnap.liveSessions : null,
    liveFetched: false,
    quotaCooldownActive: Date.now() < quotaBlockedUntil,
  };
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    if (res.status === 429) {
      quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      return null;
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPublicCatalogSnapshot(opts = {}) {
  const forceFresh = Boolean(opts && opts.forceFresh);
  const now = Date.now();
  if (!forceFresh && cachedCatalogSnapshot && now - cachedCatalogAt < CATALOG_CACHE_TTL_MS) {
    return cachedCatalogSnapshot;
  }
  if (now < quotaBlockedUntil) {
    return cachedCatalogSnapshot || buildFallbackCatalogSnapshot();
  }
  if (!forceFresh) {
    const freshLocal = readLocalSnapshotSafe();
    if (
      freshLocal &&
      typeof freshLocal.updatedAt === 'number' &&
      now - freshLocal.updatedAt < CATALOG_CACHE_TTL_MS &&
      Array.isArray(freshLocal.courses) &&
      freshLocal.courses.length > 0
    ) {
      const snap = buildFallbackCatalogSnapshot();
      cachedCatalogSnapshot = snap;
      cachedCatalogAt = freshLocal.updatedAt;
      return snap;
    }
  }
  if (!forceFresh && inflightCatalogPromise) {
    return inflightCatalogPromise;
  }

  const runFetchPromise = (async () => {
    const localSnap = readLocalSnapshotSafe();
    const nextMediaReg = createEmptyMediaRegistry();
    let deletedIds = Array.isArray(localSnap?.deletedCourseIds)
      ? localSnap.deletedCourseIds.map(String)
      : [];
    let hiddenIds = extractHiddenCourseIdsFromList(
      localSnap?.courses,
      Array.isArray(localSnap?.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
    );
    // Start empty instead of SEED_COURSES so unverified fallback never flashes fake courses
    let courses = [];
    for (const s of Array.isArray(localSnap?.subAdmins) ? localSnap.subAdmins : []) {
      registerSubAdminMediaAssets(nextMediaReg, s);
    }
    let subAdmins = Array.isArray(localSnap?.subAdmins)
      ? localSnap.subAdmins.map(sanitizePublicSubAdminRecord).filter(Boolean)
      : [];
    let coursesSeeded = Boolean(localSnap?.coursesSeeded || Array.isArray(localSnap?.courses));
    let rawSiteSettings = localSnap?.siteSettings || null;
    registerSiteSettingsMediaAssets(nextMediaReg, rawSiteSettings);
    let paymentQr = localSnap?.paymentQr || null;
    let faqs = Array.isArray(localSnap?.faqs) ? localSnap.faqs.slice(0, 50) : null;
    let liveSessions = Array.isArray(localSnap?.liveSessions)
      ? localSnap.liveSessions
          .map((s) => sanitizePublicLiveSession(s))
          .filter(Boolean)
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, 50)
      : null;
    let liveFetched = false;

    let coursesFetched = false;
    let subAdminsFetched = false;

    try {
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}/documents`;
      const [configJson, coursesJson, subAdminsJson, siteSettingsJson, paymentQrJson, faqsJson, liveSessionsJson] = await Promise.all([
        fetchJsonWithTimeout(`${baseUrl}/system/config`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              select: {
                fields: [
                  { fieldPath: 'id' },
                  { fieldPath: 'slug' },
                  { fieldPath: 'title' },
                  { fieldPath: 'seoTitle' },
                  { fieldPath: 'seoDescription' },
                  { fieldPath: 'overview' },
                  { fieldPath: 'message' },
                  { fieldPath: 'category' },
                  { fieldPath: 'level' },
                  { fieldPath: 'price' },
                  { fieldPath: 'amount' },
                  { fieldPath: 'isFree' },
                  { fieldPath: 'isPopular' },
                  { fieldPath: 'popularText' },
                  { fieldPath: 'order' },
                  { fieldPath: 'language' },
                  { fieldPath: 'instructorSlug' },
                  { fieldPath: 'instructorName' },
                  { fieldPath: 'includeCertificate' },
                  { fieldPath: 'includeLive' },
                  { fieldPath: 'registrationCloseDate' },
                  { fieldPath: 'certificateTitle' },
                  { fieldPath: 'certificateSubtitle' },
                  { fieldPath: 'certificateInstituteName' },
                  { fieldPath: 'certificateCourseTitle' },
                  { fieldPath: 'certificateDescription' },
                  { fieldPath: 'certificateTheme' },
                  { fieldPath: 'certificateLogoUrl' },
                  { fieldPath: 'certificateDirectorName' },
                  { fieldPath: 'certificateDirectorTitle' },
                  { fieldPath: 'certificateDirectorSignatureUrl' },
                  { fieldPath: 'certificateCeoName' },
                  { fieldPath: 'certificateCeoTitle' },
                  { fieldPath: 'certificateCeoSignatureUrl' },
                  { fieldPath: 'certificateStampUrl' },
                  { fieldPath: 'certificateSealText' },
                  { fieldPath: 'learn' },
                  { fieldPath: 'image' },
                  { fieldPath: 'isHidden' },
                  { fieldPath: 'hidden' },
                  { fieldPath: 'status' },
                  { fieldPath: 'updatedAt' },
                ],
              },
              from: [{ collectionId: 'courses' }],
              limit: 50,
            },
          }),
        }, 10000),
        fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
                  { fieldPath: 'paymentConfig' },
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
              limit: 30,
            },
          }),
        }, 8500),
        fetchJsonWithTimeout(`${baseUrl}/system/site_settings`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}/system/payment_qr`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}/system/faqs`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              select: {
                fields: [
                  { fieldPath: 'id' },
                  { fieldPath: 'courseId' },
                  { fieldPath: 'courseTitle' },
                  { fieldPath: 'title' },
                  { fieldPath: 'description' },
                  { fieldPath: 'scheduledDate' },
                  { fieldPath: 'scheduledTime' },
                  { fieldPath: 'durationMinutes' },
                  { fieldPath: 'status' },
                  { fieldPath: 'hostName' },
                  { fieldPath: 'createdByRole' },
                  { fieldPath: 'createdAt' },
                  { fieldPath: 'updatedAt' },
                ],
              },
              from: [{ collectionId: 'live_sessions' }],
              limit: 20,
            },
          }),
        }, 8500),
      ]);

      let configUpdateMs = 0;
      if (configJson?.fields) {
        const cfg = fromFirestoreDoc(configJson);
        coursesSeeded = Boolean(cfg.courses_seeded === true || coursesSeeded);
        if (Array.isArray(cfg.deletedCourseIds)) {
          deletedIds = cfg.deletedCourseIds.map(String);
        }
        const cfgMs = configJson?.updateTime ? Date.parse(String(configJson.updateTime)) : 0;
        if (Number.isFinite(cfgMs)) configUpdateMs = cfgMs;
      }

      const siteSettingsUpdateMs = siteSettingsJson?.updateTime ? Date.parse(String(siteSettingsJson.updateTime)) : 0;
      const isFreshSiteSync = Boolean(
        localSnap?.siteSettings &&
          typeof localSnap.updatedAt === 'number' &&
          Date.now() - localSnap.updatedAt < 60_000 &&
          (!Number.isFinite(siteSettingsUpdateMs) || siteSettingsUpdateMs <= localSnap.updatedAt)
      );
      if ((forceFresh || !isFreshSiteSync) && siteSettingsJson?.fields) {
        rawSiteSettings = normalizeLegacyContactDeep(fromFirestoreDoc(siteSettingsJson));
        registerSiteSettingsMediaAssets(nextMediaReg, rawSiteSettings);
      }

      if (paymentQrJson?.fields) {
        paymentQr = normalizeLegacyContactDeep(fromFirestoreDoc(paymentQrJson));
      }

      if (faqsJson?.fields) {
        const faqsDoc = fromFirestoreDoc(faqsJson);
        if (Array.isArray(faqsDoc?.items)) {
          faqs = normalizeLegacyContactDeep(faqsDoc.items.slice(0, 50));
        }
      }

      if (Array.isArray(liveSessionsJson)) {
        const parsedLive = [];
        for (const row of liveSessionsJson) {
          if (!row?.document?.fields) continue;
          const d = fromFirestoreDoc(row.document);
          const docId = String(row.document.name?.split('/').pop() || d.id || '');
          const clean = sanitizePublicLiveSession(d, docId);
          if (clean) parsedLive.push(clean);
        }
        liveSessions = parsedLive
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, 50);
      }

      let maxFirestoreUpdateMs = configUpdateMs;
      if (Array.isArray(coursesJson)) {
        coursesFetched = true;
        const docList = coursesJson
          .map((row) => row?.document)
          .filter((docItem) => Boolean(docItem?.fields));

        for (const docItem of docList) {
          const parsedMs = docItem?.updateTime ? Date.parse(String(docItem.updateTime)) : 0;
          if (Number.isFinite(parsedMs) && parsedMs > maxFirestoreUpdateMs) {
            maxFirestoreUpdateMs = parsedMs;
          }
        }

        // Only treat local write-through snapshot as authoritative if synced within the last 60s
        // AND newer than Firestore's latest update timestamp; otherwise live Firestore always wins.
        const isFreshLocalSync = Boolean(
          localSnap &&
            typeof localSnap.updatedAt === 'number' &&
            Date.now() - localSnap.updatedAt < 60_000 &&
            (maxFirestoreUpdateMs === 0 || maxFirestoreUpdateMs <= localSnap.updatedAt)
        );
        const localCoursesAuthoritative = Boolean(
          isFreshLocalSync &&
            Array.isArray(localSnap.courses) &&
            localSnap.coursesSeeded === true
        );

        if (localCoursesAuthoritative) {
          hiddenIds = extractHiddenCourseIdsFromList(
            localSnap.courses,
            Array.isArray(localSnap.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
          );
          for (const c of localSnap.courses) {
            registerCourseMediaAssets(nextMediaReg, c);
          }
          courses = localSnap.courses
            .filter(
              (c) =>
                c &&
                c.id &&
                !deletedIds.includes(c.id) &&
                !isPermanentlyDeletedCourse(c) &&
                !isCourseMarkedHidden(c) &&
                !hiddenIds.includes(c.id)
            )
            .map((c, idx) => normalizeServerCourseRecord(c, idx))
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          coursesSeeded = true;
        } else if (docList.length > 0) {
          const liveCourses = [];
          const liveHiddenIds = new Set();
          for (const docItem of docList) {
            const d = fromFirestoreDoc(docItem);
            const docId = String(docItem?.name?.split('/').pop() || d.id || '');
            if (!docId || deletedIds.includes(docId) || isPermanentlyDeletedCourse({ ...d, id: docId })) continue;
            registerCourseMediaAssets(nextMediaReg, d, docId);
            if (isCourseMarkedHidden(d)) {
              liveHiddenIds.add(docId);
              continue;
            }
            liveCourses.push(normalizeServerCourseRecord({ ...d, id: docId, updatedAt: d.updatedAt || docItem.updateTime }));
          }
          hiddenIds = Array.from(liveHiddenIds);
          courses = liveCourses.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          coursesSeeded = true;
        } else if (coursesSeeded) {
          courses = [];
          hiddenIds = [];
        }
      } else if (Array.isArray(localSnap?.courses)) {
        for (const c of localSnap.courses) {
          if (isPermanentlyDeletedCourse(c)) continue;
          registerCourseMediaAssets(nextMediaReg, c);
        }
        courses = localSnap.courses
          .filter((c) => c && c.id && !deletedIds.includes(c.id) && !isPermanentlyDeletedCourse(c) && !isCourseMarkedHidden(c) && !hiddenIds.includes(c.id))
          .map((c, idx) => normalizeServerCourseRecord(c, idx))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      }

      if (Array.isArray(subAdminsJson)) {
        subAdminsFetched = true;
        let maxSubUpdateMs = 0;
        for (const row of subAdminsJson) {
          const parsedMs = row?.document?.updateTime ? Date.parse(String(row.document.updateTime)) : 0;
          if (Number.isFinite(parsedMs) && parsedMs > maxSubUpdateMs) {
            maxSubUpdateMs = parsedMs;
          }
        }
        const isFreshSubSync = Boolean(
          Array.isArray(localSnap?.subAdmins) &&
            localSnap.subAdmins.length > 0 &&
            typeof localSnap?.updatedAt === 'number' &&
            Date.now() - localSnap.updatedAt < 60_000 &&
            (maxSubUpdateMs === 0 || maxSubUpdateMs <= localSnap.updatedAt)
        );
        if (forceFresh || !isFreshSubSync) {
          const liveSubs = [];
          for (const row of subAdminsJson) {
            if (!row?.document?.fields) continue;
            const d = fromFirestoreDoc(row.document);
            if (d.status !== 'active' || !d.name) continue;
            const rawDocId = String(row.document.name?.split('/').pop() || '').trim();
            const safePublicId = String(
              d.publicProfileId ||
                (rawDocId.startsWith('subprof_')
                  ? rawDocId
                  : deriveServerSubAdminProfileId(rawDocId)) ||
                slugifyText(d.name)
            );
            const subRecord = {
              id: safePublicId,
              publicProfileId: safePublicId,
              name: String(d.name).trim(),
              courseId: String(d.courseId || ''),
              courseTitle: String(d.courseTitle || ''),
              courseIds: Array.isArray(d.courseIds) ? d.courseIds.map(String).filter(Boolean) : [],
              courseTitles: Array.isArray(d.courseTitles) ? d.courseTitles.map(String).filter(Boolean) : [],
              avatarUrl: d.avatarUrl ? String(d.avatarUrl) : undefined,
              ...(d.paymentConfig && typeof d.paymentConfig === 'object' ? { paymentConfig: d.paymentConfig } : {}),
              status: 'active',
              createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
              updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
            };
            registerSubAdminMediaAssets(nextMediaReg, subRecord);
            liveSubs.push(sanitizePublicSubAdminRecord(subRecord));
          }
          const filteredLiveSubs = liveSubs
            .filter(Boolean)
            .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
          if (filteredLiveSubs.length > 0) {
            subAdmins = filteredLiveSubs;
          } else if (subAdmins.length === 0) {
            // Public fallback strictly strips secret fields when sub_admin_profiles has not yet been backfilled
            const privSubs = readPrivateSubAdminsPublicFallbackSafe();
            if (privSubs.length > 0) {
              for (const ps of privSubs) registerSubAdminMediaAssets(nextMediaReg, ps);
              subAdmins = privSubs;
            }
          }
        }
      }
      liveFetched = coursesFetched && subAdminsFetched;
    } catch {
      // Silent fallback to local snapshot if Firestore is unreachable
    }

    if (!liveFetched && localSnap && !coursesFetched && Array.isArray(localSnap.courses)) {
      hiddenIds = extractHiddenCourseIdsFromList(
        localSnap.courses,
        Array.isArray(localSnap.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
      );
      for (const c of localSnap.courses) {
        if (isPermanentlyDeletedCourse(c)) continue;
        registerCourseMediaAssets(nextMediaReg, c);
      }
      courses = localSnap.courses
        .filter((c) => c && c.id && !deletedIds.includes(c.id) && !isPermanentlyDeletedCourse(c) && !isCourseMarkedHidden(c) && !hiddenIds.includes(c.id))
        .map((c, idx) => normalizeServerCourseRecord(c, idx))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }

    cachedMediaRegistry = nextMediaReg;
    const subAdminsResolved = Boolean(
      subAdminsFetched || (Array.isArray(localSnap?.subAdmins) && localSnap.subAdmins.length > 0)
    );
    const instructors = mergePublicInstructors(courses, subAdmins);
    const snapshot = {
      courses,
      instructors,
      subAdmins,
      subAdminsResolved,
      deletedCourseIds: deletedIds,
      hiddenCourseIds: hiddenIds,
      coursesSeeded,
      siteSettings: compactSiteSettingsForPublic(rawSiteSettings),
      paymentQr: compactPaymentQrForPublic(paymentQr),
      faqs,
      liveSessions,
      liveFetched,
      quotaCooldownActive: Date.now() < quotaBlockedUntil,
    };

    if (liveFetched) {
      cachedCatalogSnapshot = snapshot;
      cachedCatalogAt = Date.now();
      if (courses.length > 0) {
        writeLocalSnapshotSafe({
          courses,
          subAdmins,
          deletedCourseIds: deletedIds,
          hiddenCourseIds: hiddenIds,
          coursesSeeded: true,
          siteSettings: rawSiteSettings,
          paymentQr,
          faqs,
          liveSessions,
        });
      }
      return snapshot;
    }
    if (coursesFetched && courses.length > 0) {
      // Partial live fetch still gave us fresh public courses — persist to disk so quota outages never blank the site
      writeLocalSnapshotSafe({
        courses,
        subAdmins,
        deletedCourseIds: deletedIds,
        hiddenCourseIds: hiddenIds,
        coursesSeeded: true,
        siteSettings: rawSiteSettings,
        paymentQr,
        faqs,
        liveSessions,
      });
      cachedCatalogSnapshot = snapshot;
      cachedCatalogAt = Date.now();
      return snapshot;
    }
    if (cachedCatalogSnapshot && Array.isArray(cachedCatalogSnapshot.courses) && cachedCatalogSnapshot.courses.length > 0) {
      return {
        ...cachedCatalogSnapshot,
        liveFetched: false,
        quotaCooldownActive: Date.now() < quotaBlockedUntil,
      };
    }
    if (!Array.isArray(snapshot.courses) || snapshot.courses.length === 0) {
      return buildFallbackCatalogSnapshot();
    }
    return snapshot;
  })();

  if (!forceFresh) {
    inflightCatalogPromise = runFetchPromise;
  }

  try {
    return await runFetchPromise;
  } finally {
    if (!forceFresh) {
      inflightCatalogPromise = null;
    }
  }
}

export function buildSitemapXmlFromCatalog(origin, courses, instructors) {
  const today = new Date().toISOString().slice(0, 10);
  const specs = [
    { cleanPath: '/', lastmod: today, changefreq: 'daily', priority: '1.0' },
    { cleanPath: '/courses', lastmod: today, changefreq: 'daily', priority: '0.95' },
    { cleanPath: '/about-us', lastmod: today, changefreq: 'monthly', priority: '0.85' },
    { cleanPath: '/learn', lastmod: today, changefreq: 'monthly', priority: '0.85' },
    { cleanPath: '/instructors', lastmod: today, changefreq: 'weekly', priority: '0.85' },
  ];

  // Dynamic public courses
  const seenCourseSlugs = new Set();
  for (const course of courses || []) {
    const slug = getCourseSlug(course);
    if (!slug || seenCourseSlugs.has(slug)) continue;
    seenCourseSlugs.add(slug);
    specs.push({
      cleanPath: `/courses/${slug}`,
      lastmod: toIsoDateStr(course.updatedAt, today),
      changefreq: 'weekly',
      priority: '0.9',
    });
  }

  // Public instructor profiles
  const seenInstructorSlugs = new Set();
  for (const inst of instructors || []) {
    if (!inst?.slug || seenInstructorSlugs.has(inst.slug)) continue;
    seenInstructorSlugs.add(inst.slug);
    specs.push({
      cleanPath: `/instructors/${inst.slug}`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.75',
    });
  }

  // Legal / trust pages
  specs.push(
    { cleanPath: '/privacy-policy', lastmod: '2026-01-01', changefreq: 'yearly', priority: '0.7' },
    { cleanPath: '/terms', lastmod: '2026-01-01', changefreq: 'yearly', priority: '0.5' }
  );

  const urlNodes = [];
  for (const spec of specs) {
    const alternatesXml = [
      ...SUPPORTED_LOCALES.map((loc) => {
        const href = `${origin}${buildLocalizedPath(spec.cleanPath, loc)}`;
        return `    <xhtml:link rel="alternate" hreflang="${loc}" href="${escapeXml(href)}" />`;
      }),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(
        `${origin}${buildLocalizedPath(spec.cleanPath, 'en')}`
      )}" />`,
    ].join('\n');

    const matchedCourse =
      spec.cleanPath.startsWith('/courses/')
        ? (courses || []).find((c) => `/courses/${getCourseSlug(c)}` === spec.cleanPath)
        : null;
    const imageXml =
      matchedCourse?.image
        ? `\n    <image:image>\n      <image:loc>${escapeXml(resolveAbsImg(matchedCourse.image, origin, `/api/media/course/${encodeURIComponent(matchedCourse.id)}`))}</image:loc>\n      <image:title>${escapeXml(matchedCourse.title)}</image:title>\n    </image:image>`
        : spec.cleanPath === '/'
        ? `\n    <image:image>\n      <image:loc>${escapeXml(`${origin}/institute-logo.png`)}</image:loc>\n      <image:title>HamroLms – Online Learning &amp; Digital Skill Courses</image:title>\n    </image:image>`
        : '';

    for (const loc of SUPPORTED_LOCALES) {
      const fullLoc = `${origin}${buildLocalizedPath(spec.cleanPath, loc)}`;
      urlNodes.push(
        `  <url>\n` +
          `    <loc>${escapeXml(fullLoc)}</loc>\n` +
          `    <lastmod>${escapeXml(spec.lastmod)}</lastmod>\n` +
          `    <changefreq>${spec.changefreq}</changefreq>\n` +
          `    <priority>${loc === 'en' ? spec.priority : (Number(spec.priority) * 0.9).toFixed(2)}</priority>\n` +
          `${alternatesXml}${imageXml}\n` +
          `  </url>`
      );
    }
  }

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
    `        xmlns:xhtml="http://www.w3.org/1999/xhtml"\n` +
    `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    `${urlNodes.join('\n')}\n` +
    `</urlset>\n`
  );
}

export async function generateSitemapXml(origin = DEFAULT_PUBLIC_ORIGIN) {
  try {
    const { courses, coursesSeeded, instructors } = await fetchPublicCatalogSnapshot();
    const seoCourses = courses.length > 0 || coursesSeeded ? courses : SEED_COURSES;
    return buildSitemapXmlFromCatalog(origin, seoCourses, instructors);
  } catch {
    return buildSitemapXmlFromCatalog(origin, SEED_COURSES, CORE_INSTRUCTORS);
  }
}

export function generateRobotsTxt(origin = DEFAULT_PUBLIC_ORIGIN) {
  const safeOrigin = String(origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, '');
  const privateDisallows = [
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /classroom',
    'Disallow: /account',
    'Disallow: /enroll',
    'Disallow: /live',
    'Disallow: /ask',
    'Disallow: /delete-account',
  ];

  const aiCrawlers = [
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'PerplexityBot',
    'ClaudeBot',
    'anthropic-ai',
    'Google-Extended',
    'Applebot-Extended',
  ];

  return [
    'User-agent: *',
    'Allow: /',
    ...privateDisallows,
    '',
    ...aiCrawlers.flatMap((bot) => [
      `User-agent: ${bot}`,
      'Allow: /',
      'Allow: /llms.txt',
      'Allow: /llms-full.txt',
      ...privateDisallows,
      '',
    ]),
    `Sitemap: ${safeOrigin}/sitemap.xml`,
    `# LLMs Context: ${safeOrigin}/llms.txt`,
    `# Full LLMs Context: ${safeOrigin}/llms-full.txt`,
    '',
  ].join('\n');
}

export function buildLlmsTxtFromCatalog(origin, courses, instructors, isFull = false) {
  const safeOrigin = String(origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, '');
  const safeCourses = Array.isArray(courses) ? courses : SEED_COURSES;
  const safeInstructors =
    Array.isArray(instructors) && instructors.length > 0 ? instructors : CORE_INSTRUCTORS;

  const lines = [
    '# HamroLms',
    '',
    '> HamroLms (also known as Hamro LMS) is an online learning management system in Nepal offering practical digital skill courses in AI tools, prompt engineering, video editing, graphic design, YouTube growth, and web development, taught in English by verified instructors with structured video modules, downloadable PDF notes, and certificates.',
    '',
    '## Platform Facts',
    `- Official Website: ${safeOrigin}/`,
    `- Course Catalog: ${safeOrigin}/courses`,
    `- Instructors Directory: ${safeOrigin}/instructors`,
    `- About Us: ${safeOrigin}/about-us`,
    `- Learning Pathway: ${safeOrigin}/learn`,
    `- Privacy Policy: ${safeOrigin}/privacy-policy`,
    `- Terms of Use: ${safeOrigin}/terms`,
    '- Primary Language: English',
    '- Support Email: support.hamrolms@gmail.com',
    '- Region Served: Nepal and global online learners',
    '- Format: Self-paced HD video chapters, downloadable PDF notes, live workshops (course-dependent), and digital certificates of completion',
    '',
    '## Online Courses',
  ];

  for (const c of safeCourses) {
    const cUrl = `${safeOrigin}/courses/${getCourseSlug(c)}`;
    const priceLabel = c.isFree || c.amount === 0 ? 'Free' : c.price || 'Paid';
    const resolvedInst = resolveServerCourseInstructor(c, safeInstructors);
    const instName = resolvedInst?.name || c.instructorName;
    const instLabel = instName ? ` | Instructor: ${instName}` : '';
    const desc = c.overview || c.seoDescription || `Structured online course covering ${c.category || 'digital skills'}.`;
    lines.push(`- [${c.title}](${cUrl}) (${priceLabel}${instLabel}): ${desc}`);
    if (isFull && Array.isArray(c.learn) && c.learn.length > 0) {
      lines.push(`  - Key Skills Covered: ${c.learn.join('; ')}`);
    }
  }

  lines.push('', '## Verified Instructors');
  for (const inst of safeInstructors) {
    const instUrl = `${safeOrigin}/instructors/${inst.slug}`;
    lines.push(`- [${inst.name}](${instUrl}) – ${inst.role}: ${inst.bio}`);
    if (isFull && Array.isArray(inst.expertise) && inst.expertise.length > 0) {
      lines.push(`  - Expertise: ${inst.expertise.join(', ')}`);
    }
  }

  if (isFull) {
    lines.push(
      '',
      '## Frequently Asked Questions',
      '- What is HamroLms? HamroLms is an online learning platform in Nepal designed for students, creators, and professionals seeking practical digital skills in AI tools, video production, and web development.',
      '- How do students enroll in HamroLms courses? Students choose a course from the catalog, complete enrollment (free or via QR/eSewa payment), and activate their access key in the student portal to unlock HD video lessons and study notes.',
      '- Do HamroLms courses include certificates? Eligible self-paced courses include a verifiable Certificate of Completion once enrolled.'
    );
  }

  lines.push('', `Sitemap: ${safeOrigin}/sitemap.xml`, '');
  return lines.join('\n');
}

export async function generateLlmsDocument(origin = DEFAULT_PUBLIC_ORIGIN, isFull = false) {
  try {
    const { courses, coursesSeeded, instructors } = await fetchPublicCatalogSnapshot();
    const seoCourses = courses.length > 0 || coursesSeeded ? courses : SEED_COURSES;
    return buildLlmsTxtFromCatalog(origin, seoCourses, instructors, isFull);
  } catch {
    return buildLlmsTxtFromCatalog(origin, SEED_COURSES, CORE_INSTRUCTORS, isFull);
  }
}

function clampSeoText(text, maxLen) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function resolveAbsImg(img, origin, fallbackPath = '/institute-logo-512.webp') {
  const cleanOrigin = String(origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, '');
  const raw = String(img || '').trim();
  if (!raw || /^data:/i.test(raw)) return `${cleanOrigin}${fallbackPath}`;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${cleanOrigin}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function resolveBrowserImgSrc(img, fallbackPath = '/institute-logo-512.webp') {
  const raw = String(img || '').trim();
  if (!raw || /^data:/i.test(raw)) return fallbackPath;
  if (/^https?:\/\//i.test(raw)) return raw;
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export async function injectRouteSeoMeta(html, pathname, origin = DEFAULT_PUBLIC_ORIGIN) {
  const parsed = parsePathnameToRoute(pathname);
  const dict = SEO_LOCALE_TEXT[parsed.locale] || SEO_LOCALE_TEXT.en;
  const isStaticInfoRoute =
    parsed.view === 'privacy-policy' ||
    parsed.view === 'terms' ||
    parsed.view === 'refund-policy' ||
    parsed.view === 'cookies-policy' ||
    parsed.view === 'about-us' ||
    parsed.view === 'delete-account';

  const {
    courses,
    instructors,
    subAdmins,
    subAdminsResolved,
    deletedCourseIds,
    hiddenCourseIds = [],
    coursesSeeded,
    siteSettings,
    paymentQr,
    faqs,
    liveSessions,
    liveFetched,
  } = isStaticInfoRoute ? buildFallbackCatalogSnapshot() : await fetchPublicCatalogSnapshot();

  let statusCode = 200;
  let title = dict.homeTitle;
  let description = dict.homeDescription;
  let keywords = 'HamroLms, Hamro LMS, Learn AI in Nepal, Best Coding Bootcamp Kathmandu, Online Skill Training, HamroLms Nepal, Online Learning, Digital Skill Courses, AI Course, Video Editing, Web Development';
  const ogType = 'website';
  let ogImage = `${origin}/institute-logo.png`;
  let ogImageAlt = 'HamroLms – Online Learning & Digital Skill Courses';
  let robots = parsed.isPublicIndexable
    ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    : 'noindex, nofollow';

  const breadcrumbItems = [
    { name: 'Home', url: `${origin}${buildLocalizedPath('/', parsed.locale)}` },
  ];
  const extraSchemas = [];

  if (parsed.view === 'course-detail') {
    const course = findCourseBySlug(courses, parsed.slug);
    if (!course) {
      statusCode = 404;
      title = dict.notFoundTitle;
      description = dict.notFoundDescription;
      robots = 'noindex, nofollow';
    } else {
      const cSlug = getCourseSlug(course);
      const courseUrl = `${origin}${buildLocalizedPath(`/courses/${cSlug}`, parsed.locale)}`;
      const inst = resolveServerCourseInstructor(course, instructors);
      title =
        (course.seoTitle && course.seoTitle.trim()) ||
        clampSeoText(`${course.title}${course.category ? ` – ${course.category}` : ''} | Hamro LMS`, 64);
      const topics = Array.isArray(course.learn) ? course.learn.slice(0, 3).join(', ') : '';
      const langNote = course.language ? ` in ${course.language}` : '';
      const instNote = inst?.name ? ` taught by ${inst.name}` : '';
      const fallbackDesc = course.overview?.trim()
        ? `${course.overview.trim()}${langNote}${instNote}.`
        : `Enroll in ${course.title} on Hamro LMS Nepal${instNote}. Covers ${topics || 'practical digital skills'}${langNote}.`;
      description = clampSeoText((course.seoDescription && course.seoDescription.trim()) || fallbackDesc, 160);
      keywords = Array.from(
        new Set([
          course.title,
          course.category || 'Online Course Nepal',
          'Hamro LMS',
          'Hamro LMS Nepal',
          ...(Array.isArray(course.learn) ? course.learn.slice(0, 4) : []),
          inst?.name || '',
        ].filter(Boolean))
      ).join(', ');
      ogImage = resolveAbsImg(course.image, origin, `/api/media/course/${encodeURIComponent(course.id)}`);
      ogImageAlt = `${course.title} – ${course.category || 'Online Course'} on Hamro LMS Nepal`;
      breadcrumbItems.push({ name: course.title, url: courseUrl });
      extraSchemas.push({
        '@type': 'Course',
        '@id': `${courseUrl}#course`,
        url: courseUrl,
        name: course.title,
        description,
        image: ogImage,
        inLanguage:
          course.language && !/nepali|hindi/i.test(course.language) ? course.language : 'en',
        courseCode: course.id,
        educationalLevel: course.level || 'All Levels',
        provider: {
          '@type': 'EducationalOrganization',
          '@id': `${origin}/#organization`,
          name: 'Hamro LMS',
          url: origin,
        },
        ...(inst
          ? {
              instructor: {
                '@type': 'Person',
                name: inst.name,
                url: `${origin}${buildLocalizedPath(`/instructors/${inst.slug}`, parsed.locale)}`,
              },
            }
          : {}),
      });
    }
  } else if (parsed.view === 'instructors') {
    title = dict.instructorsTitle;
    description = dict.instructorsDescription;
    ogImageAlt = 'Teachers and Instructors on Hamro LMS Nepal';
    breadcrumbItems.push({
      name: 'Instructors',
      url: `${origin}${buildLocalizedPath('/instructors', parsed.locale)}`,
    });
  } else if (parsed.view === 'instructor-detail') {
    const targetSlug = slugifyText(parsed.slug || '');
    const inst =
      instructors.find((i) => i.slug === targetSlug) ||
      CORE_INSTRUCTORS.find((i) => i.slug === targetSlug);
    if (!inst) {
      statusCode = 404;
      title = dict.notFoundTitle;
      description = dict.notFoundDescription;
      robots = 'noindex, nofollow';
    } else {
      const instUrl = `${origin}${buildLocalizedPath(`/instructors/${inst.slug}`, parsed.locale)}`;
      title = clampSeoText(`${inst.name} – ${inst.role} | Hamro LMS`, 64);
      description = clampSeoText(inst.bio, 160);
      keywords = `${inst.name}, ${inst.role}, ${(inst.expertise || []).slice(0, 3).join(', ')}, Hamro LMS`;
      ogImage = resolveAbsImg(inst.avatarUrl, origin, `/api/media/subadmin/${encodeURIComponent(inst.slug)}`);
      ogImageAlt = `${inst.name} – ${inst.role} at Hamro LMS`;
      breadcrumbItems.push(
        { name: 'Instructors', url: `${origin}${buildLocalizedPath('/instructors', parsed.locale)}` },
        { name: inst.name, url: instUrl }
      );
      extraSchemas.push({
        '@type': 'Person',
        '@id': `${instUrl}#person`,
        name: inst.name,
        jobTitle: inst.role,
        description: inst.bio,
        url: instUrl,
        image: ogImage,
        worksFor: { '@id': `${origin}/#organization` },
      });
    }
  } else if (parsed.view === 'courses') {
    title = dict.coursesTitle;
    description = dict.coursesDescription;
    ogImageAlt = 'Course Catalog – HamroLms';
    breadcrumbItems.push({
      name: 'Course',
      url: `${origin}${buildLocalizedPath('/courses', parsed.locale)}`,
    });
    const buildRichCourseItem = (c) => {
      const cUrl = `${origin}${buildLocalizedPath(`/courses/${getCourseSlug(c)}`, parsed.locale)}`;
      const isFree = c.isFree === true || c.amount === 0 || /^free$/i.test(String(c.price || '').trim());
      const priceVal = isFree ? 0 : Number(c.amount ?? String(c.price || '').replace(/[^\d.]/g, '')) || 0;
      return {
        '@type': 'Course',
        '@id': `${cUrl}#course`,
        name: c.title,
        description: c.seoDescription || c.overview || `${c.title} online course on HamroLms.`,
        url: cUrl,
        image: resolveAbsImg(c.image, origin, `/api/media/course/${encodeURIComponent(c.id)}`),
        inLanguage: 'en',
        educationalLevel: c.level || 'All Levels',
        teaches: Array.isArray(c.learn) ? c.learn.slice(0, 6) : [],
        provider: { '@id': `${origin}/#organization` },
        offers: {
          '@type': 'Offer',
          category: isFree ? 'Free' : 'Paid',
          priceCurrency: 'NPR',
          price: priceVal,
          availability: 'https://schema.org/InStock',
          url: cUrl,
        },
        hasCourseInstance: {
          '@type': 'CourseInstance',
          courseMode: c.includeLive ? 'Blended' : 'Online',
        },
      };
    };

    extraSchemas.push({
      '@type': 'ItemList',
      '@id': `${origin}/courses#course-catalog`,
      name: 'Online Courses on HamroLms',
      numberOfItems: courses.length,
      itemListElement: courses.map((c, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${origin}${buildLocalizedPath(`/courses/${getCourseSlug(c)}`, parsed.locale)}`,
        item: buildRichCourseItem(c),
      })),
    });
  } else if (parsed.view === 'about-us') {
    title = dict.aboutTitle;
    description = dict.aboutDescription;
    ogImageAlt = 'About Us – HamroLms';
    breadcrumbItems.push({
      name: 'About Us',
      url: `${origin}${buildLocalizedPath('/about-us', parsed.locale)}`,
    });
  } else if (parsed.view === 'learn') {
    title = dict.learnTitle;
    description = dict.learnDescription;
    ogImageAlt = 'Learn. Apply. Grow. – HamroLms';
    breadcrumbItems.push({
      name: 'Learn. Apply. Grow.',
      url: `${origin}${buildLocalizedPath('/learn', parsed.locale)}`,
    });
  } else if (parsed.view === 'privacy-policy') {
    title = 'Privacy Policy | HamroLms';
    description =
      'Read how HamroLms protects student privacy, enrollment records, course credentials, and account security across our online learning platform.';
    breadcrumbItems.push({
      name: 'Privacy Policy',
      url: `${origin}${buildLocalizedPath('/privacy-policy', parsed.locale)}`,
    });
  } else if (parsed.view === 'terms') {
    title = 'Terms of Use | HamroLms';
    description =
      'Review HamroLms online learning platform terms of use, course enrollment policy, intellectual property rules, and learner guidelines.';
    breadcrumbItems.push({
      name: 'Terms of Use',
      url: `${origin}${buildLocalizedPath('/terms', parsed.locale)}`,
    });
  } else if (parsed.view === 'not-found') {
    statusCode = 404;
    title = dict.notFoundTitle;
    description = dict.notFoundDescription;
    robots = 'noindex, nofollow';
  } else if (!parsed.isPublicIndexable) {
    robots = 'noindex, nofollow';
  } else {
    const buildRichCourseItem = (c) => {
      const cUrl = `${origin}${buildLocalizedPath(`/courses/${getCourseSlug(c)}`, parsed.locale)}`;
      const isFree = c.isFree === true || c.amount === 0 || /^free$/i.test(String(c.price || '').trim());
      const priceVal = isFree ? 0 : Number(c.amount ?? String(c.price || '').replace(/[^\d.]/g, '')) || 0;
      return {
        '@type': 'Course',
        '@id': `${cUrl}#course`,
        name: c.title,
        description: c.seoDescription || c.overview || `${c.title} online course on HamroLms.`,
        url: cUrl,
        image: resolveAbsImg(c.image, origin, `/api/media/course/${encodeURIComponent(c.id)}`),
        inLanguage: 'en',
        educationalLevel: c.level || 'All Levels',
        teaches: Array.isArray(c.learn) ? c.learn.slice(0, 6) : [],
        provider: { '@id': `${origin}/#organization` },
        offers: {
          '@type': 'Offer',
          category: isFree ? 'Free' : 'Paid',
          priceCurrency: 'NPR',
          price: priceVal,
          availability: 'https://schema.org/InStock',
          url: cUrl,
        },
        hasCourseInstance: {
          '@type': 'CourseInstance',
          courseMode: c.includeLive ? 'Blended' : 'Online',
        },
      };
    };

    extraSchemas.push({
      '@type': 'ItemList',
      '@id': `${origin}/#course-catalog`,
      name: 'Online Courses on HamroLms',
      numberOfItems: courses.length,
      itemListElement: courses.map((c, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${origin}${buildLocalizedPath(`/courses/${getCourseSlug(c)}`, parsed.locale)}`,
        item: buildRichCourseItem(c),
      })),
    });
  }

  const canonicalPath =
    statusCode === 404
      ? String(pathname || '/').split('?')[0]
      : buildLocalizedPath(parsed.cleanPathWithoutLocale, parsed.locale);
  const canonicalUrl = `${origin}${canonicalPath}`;

  const hreflangTags =
    statusCode === 404 || !parsed.isPublicIndexable
      ? ''
      : [
          ...SUPPORTED_LOCALES.map(
            (loc) =>
              `<link rel="alternate" hreflang="${loc}" href="${escapeHtmlAttr(
                `${origin}${buildLocalizedPath(parsed.cleanPathWithoutLocale, loc)}`
              )}" />`
          ),
          `<link rel="alternate" hreflang="x-default" href="${escapeHtmlAttr(
            `${origin}${buildLocalizedPath(parsed.cleanPathWithoutLocale, 'en')}`
          )}" />`,
        ].join('\n    ');

  const siteNavItems = [
    { name: 'Home', url: `${origin}${buildLocalizedPath('/', parsed.locale)}` },
    { name: 'Course', url: `${origin}${buildLocalizedPath('/courses', parsed.locale)}` },
    { name: 'Privacy Policy', url: `${origin}${buildLocalizedPath('/privacy-policy', parsed.locale)}` },
    { name: 'About Us', url: `${origin}${buildLocalizedPath('/about-us', parsed.locale)}` },
    { name: 'Learn. Apply. Grow.', url: `${origin}${buildLocalizedPath('/learn', parsed.locale)}` },
  ];

  const isHomeRoute = parsed.view === 'home';

  const dynamicGraphScript = `<script id="dynamic-hamrolms-jsonld" type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Organization', 'EducationalOrganization'],
        '@id': `${origin}/#organization`,
        name: 'HamroLms',
        alternateName: ['Hamro LMS', 'HamroLms Nepal'],
        url: `${origin}/`,
        logo: {
          '@type': 'ImageObject',
          url: `${origin}/institute-logo.png`,
          width: 1600,
          height: 1600,
        },
        image: `${origin}/institute-logo.png`,
        description:
          'HamroLms is an online learning platform in Nepal offering practical courses in AI tools, prompt engineering, video editing, graphic design, YouTube growth, and web development taught by verified instructors.',
        email: 'support.hamrolms@gmail.com',
        areaServed: {
          '@type': 'Country',
          name: 'Nepal',
        },
        contactPoint: [
          {
            '@type': 'ContactPoint',
            email: 'support.hamrolms@gmail.com',
            contactType: 'customer support',
            availableLanguage: ['English'],
          },
        ],
        founder: {
          '@type': 'Person',
          '@id': `${origin}/instructors/rajababu-mehta#person`,
          name: 'Rajababu Mehta',
          jobTitle: 'Founder & Lead AI Instructor',
          url: `${origin}/instructors/rajababu-mehta`,
        },
        knowsAbout: [
          'Artificial Intelligence Tools',
          'Prompt Engineering',
          'Video Editing',
          'Graphic Design',
          'YouTube Content Creation',
          'Web Development',
        ],
        sameAs: [
          `${origin}/`,
          'https://rajababumehta.com.np',
          'https://www.facebook.com/profile.php?id=61583901232576',
        ],
      },
      ...(isHomeRoute
        ? [
            {
              '@type': 'WebApplication',
              '@id': `${origin}/#webapp`,
              name: 'HamroLms',
              url: `${origin}/`,
              applicationCategory: 'EducationalApplication',
              operatingSystem: 'All',
              browserRequirements: 'Requires JavaScript. Requires HTML5.',
              description: dict.homeDescription,
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'NPR',
              },
            },
            {
              '@type': 'WebSite',
              '@id': `${origin}/#website`,
              url: `${origin}${buildLocalizedPath('/', parsed.locale)}`,
              name: 'HamroLms',
              alternateName: ['Hamro LMS', 'HamroLms Nepal'],
              inLanguage: 'en',
              description: dict.homeDescription,
              publisher: { '@id': `${origin}/#organization` },
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${origin}/?search={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
            },
            {
              '@type': 'ItemList',
              '@id': `${origin}/#site-navigation`,
              name: 'HamroLms Site Navigation',
              itemListElement: siteNavItems.map((item, idx) => ({
                '@type': 'SiteNavigationElement',
                position: idx + 1,
                name: item.name,
                url: item.url,
              })),
            },
            {
              '@type': 'FAQPage',
              '@id': `${origin}/#platform-faq`,
              mainEntity: [
                {
                  '@type': 'Question',
                  name: 'What is HamroLms?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'HamroLms is an online learning platform and learning management system in Nepal offering practical digital skill courses in AI tools, prompt engineering, video editing, graphic design, and web development taught in English by verified instructors.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'What courses are available on HamroLms?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `HamroLms offers structured courses including ${courses
                      .slice(0, 5)
                      .map((c) => c.title)
                      .join(', ')} with step-by-step video chapters and downloadable study notes.`,
                  },
                },
                {
                  '@type': 'Question',
                  name: 'Do HamroLms courses include certificates?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Yes. Eligible self-paced courses on HamroLms provide a verifiable digital Certificate of Completion in the student dashboard.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'How do students enroll and access lessons on HamroLms?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Students select a course from the HamroLms catalog, complete enrollment (free or paid), and enter their activation code inside the student profile to unlock all HD video lectures and PDF study guides.',
                  },
                },
              ],
            },
          ]
        : []),
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: b.name,
          item: b.url,
        })),
      },
      ...extraSchemas,
    ],
  }).replace(/<\/script/gi, '<\\/script')}</script>`;

  // Faithful, styled initial SSR shell matching the exact real HamroLms UI order
  // (Header + Logo -> Hero Title -> Course Grid -> Compact Footer -> Bottom Bar) so visitors
  // immediately see the real homepage without unstyled link bars, Key Facts dumps, or splash flashes.
  const brandName = escapeHtmlAttr(
    normalizeLegacyBrandText(siteSettings?.instituteName || '') || 'Hamro LMS'
  );
  const rawLogo = String(siteSettings?.instituteLogoUrl || '').trim();
  const ssrLogoSrc =
    !rawLogo || rawLogo === '/logo.png' || rawLogo.endsWith('/logo.png') || rawLogo === '/institute-logo.png'
      ? '/logo.webp'
      : /^data:/i.test(rawLogo)
      ? '/api/media/logo'
      : rawLogo;
  const noticeBannerHtml =
    siteSettings?.showNoticeBanner && siteSettings?.noticeBannerText
      ? `<div style="width:100%;background:linear-gradient(90deg,#000,#4c0519,#000);color:#fecdd3;font-size:12px;font-weight:700;padding:6px 16px;text-align:center;border-bottom:1px solid rgba(244,63,94,.3);">${escapeHtmlAttr(siteSettings.noticeBannerText)}</div>`
      : '';

  const ssrHeaderHtml = `
    <header style="position:sticky;top:0;z-index:100;width:100%;background:rgba(0,0,0,0.95);border-bottom:1px solid #27272a;box-shadow:0 20px 25px -5px rgba(0,0,0,0.6);">
      ${noticeBannerHtml}
      <div style="max-width:1600px;margin:0 auto;padding:0 12px;height:48px;display:flex;align-items:center;justify-content:space-between;gap:12px;position:relative;">
        <a href="/" aria-label="Hamro LMS - Home" style="display:flex;align-items:center;text-decoration:none;flex-shrink:0;">
          <img src="${escapeHtmlAttr(ssrLogoSrc)}" alt="${brandName}" width="120" height="36" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='/logo.webp';}" style="height:34px;width:auto;max-width:135px;object-fit:contain;display:block;" />
        </a>
        <div style="flex:1;max-width:370px;margin:0 auto;">
          <div style="width:100%;height:30px;padding:0 12px 0 32px;background:#18181b;border:1px solid rgba(63,63,70,0.8);border-radius:9999px;display:flex;align-items:center;color:#a1a1aa;font-size:12px;overflow:hidden;white-space:nowrap;">
            Search courses, AI tools...
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
          <span aria-hidden="true" style="width:34px;height:34px;border-radius:9999px;background:#18181b;border:1px solid #3f3f46;display:inline-flex;align-items:center;justify-content:center;color:#d4d4d8;font-size:14px;">&#128276;</span>
          <span aria-hidden="true" style="width:34px;height:34px;border-radius:9999px;background:#18181b;border:1px solid #3f3f46;display:inline-flex;align-items:center;justify-content:center;color:#a1a1aa;font-size:14px;">&#128100;</span>
        </div>
      </div>
    </header>`;

  const gridColsCss =
    courses.length === 1
      ? 'grid-template-columns:minmax(0,1fr);'
      : courses.length === 2
      ? 'grid-template-columns:repeat(auto-fit,minmax(280px,1fr));'
      : 'grid-template-columns:repeat(auto-fit,minmax(280px,1fr));';

  const ssrCourseCardsHtml = courses
    .slice(0, 12)
    .map((c, idx) => {
      const cHref = buildLocalizedPath(`/courses/${getCourseSlug(c)}`, parsed.locale);
      const isFreeCourse = c.isFree === true || c.amount === 0 || /^free$/i.test(String(c.price || '').trim());
      const priceText = isFreeCourse ? 'FREE' : c.price || 'Enroll';
      const cImg = resolveBrowserImgSrc(c.image, `/api/media/course/${encodeURIComponent(c.id)}`);
      const matchedCourseInst = findServerCourseInstructor(c, instructors);
      const resolvedCourseInst =
        matchedCourseInst || (subAdminsResolved ? resolveServerExplicitCourseInstructor(c, instructors) : null);
      const instName = resolvedCourseInst?.name || c.instructorName || '';
      const instAvatarRaw = resolvedCourseInst?.avatarUrl || '/institute-logo-512.webp';
      const instAvatar = resolveBrowserImgSrc(
        instAvatarRaw,
        `/api/media/subadmin/${encodeURIComponent(resolvedCourseInst?.slug || 'instructor')}`
      );
      const learnItems = Array.isArray(c.learn) ? c.learn : [];
      const learnListHtml = learnItems.length
        ? `<ul style="list-style:none;padding:0;margin:14px 0 0 0;display:flex;flex-direction:column;gap:8px;">${learnItems
            .slice(0, 8)
            .map(
              (item) =>
                `<li style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:#d4d4d8;line-height:1.45;"><span style="color:#34d399;flex-shrink:0;">&#10003;</span><span>${escapeHtmlAttr(item)}</span></li>`
            )
            .join('')}</ul>`
        : '';
      const popularBadgeHtml = c.isPopular
        ? `<div style="position:absolute;top:0;left:0;right:0;background:linear-gradient(90deg,#dc2626,#e11d48,#dc2626);color:#fff;text-align:center;padding:6px 10px;font-size:11px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;z-index:2;">${escapeHtmlAttr(c.popularText || 'MOST POPULAR - BEST SELLER')}</div>`
        : '';
      return `<article style="position:relative;background:#09090b;border:1px solid #27272a;border-radius:20px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 20px 30px -15px rgba(0,0,0,0.85);">
        ${popularBadgeHtml}
        <a href="${escapeHtmlAttr(cHref)}" style="display:block;position:relative;aspect-ratio:16/9;background:#000;overflow:hidden;">
          <img src="${escapeHtmlAttr(cImg)}" alt="${escapeHtmlAttr(c.title)} – Online Course on HamroLms" width="1280" height="720" loading="${idx > 1 ? 'lazy' : 'eager'}" decoding="async" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='/institute-logo-512.webp';}" style="width:100%;height:100%;object-fit:cover;display:block;" />
        </a>
        <div style="padding:20px;display:flex;flex-direction:column;flex-grow:1;justify-content:space-between;text-align:left;">
          <div>
            <a href="${escapeHtmlAttr(cHref)}" style="text-decoration:none;color:inherit;display:block;">
              <h2 style="margin:0;font-size:20px;font-weight:800;color:#ffffff;line-height:1.3;">${escapeHtmlAttr(c.title)}</h2>
            </a>
            ${instName ? `<div style="margin-top:8px;display:flex;align-items:center;gap:8px;font-size:12px;color:#a1a1aa;"><img src="${escapeHtmlAttr(instAvatar)}" alt="${escapeHtmlAttr(instName)}" width="20" height="20" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='/institute-logo-512.webp';}" style="width:20px;height:20px;border-radius:9999px;object-fit:cover;border:1px solid #3f3f46;background:#000;" /><span>Instructor: <strong style="color:#e4e4e7;">${escapeHtmlAttr(instName)}</strong></span></div>` : ''}
            <div style="margin-top:12px;font-size:24px;font-weight:900;color:#34d399;">${escapeHtmlAttr(priceText)}</div>
            ${c.includeCertificate !== false ? `<div style="margin-top:10px;"><span style="display:inline-block;background:rgba(23,37,84,0.6);color:#93c5fd;font-size:11px;font-weight:700;padding:4px 10px;border-radius:10px;border:1px solid rgba(59,130,246,0.3);">Certificate</span></div>` : ''}
            ${learnListHtml}
          </div>
          <div style="margin-top:20px;padding-top:16px;border-top:1px solid rgba(39,39,42,0.8);">
            <a href="${escapeHtmlAttr(cHref)}" style="display:flex;align-items:center;justify-content:center;width:100%;padding:12px 16px;border-radius:14px;background:linear-gradient(90deg,#10b981,#0d9488);color:#09090b;font-weight:900;font-size:13px;text-decoration:none;box-sizing:border-box;">Enroll &amp; Activate Course</a>
          </div>
        </div>
      </article>`;
    })
    .join('');

  const ssrHeroHeading = parsed.view === 'courses' ? 'Courses – HamroLms' : 'HamroLms';
  let ssrMainInnerHtml = '';

  if (parsed.view === 'home' || parsed.view === 'courses') {
    const hasVerifiedCourseList = Boolean(liveFetched || courses.length > 0);
    const ssrSkeletonHtml = `<div style="display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));" aria-busy="true" aria-label="Loading courses">${[1, 2, 3]
      .map(
        () =>
          `<div style="background:#09090b;border:1px solid rgba(39,39,42,0.8);border-radius:24px;padding:18px;display:flex;flex-direction:column;height:440px;box-sizing:border-box;"><div style="width:100%;aspect-ratio:16/9;background:#18181b;border-radius:16px;margin-bottom:18px;"></div><div style="height:22px;background:#27272a;border-radius:8px;width:76%;margin-bottom:12px;"></div><div style="height:14px;background:#18181b;border-radius:6px;width:48%;margin-bottom:20px;"></div><div style="display:flex;flex-direction:column;gap:10px;flex:1;"><div style="height:12px;background:#18181b;border-radius:6px;width:100%;"></div><div style="height:12px;background:#18181b;border-radius:6px;width:84%;"></div><div style="height:12px;background:#18181b;border-radius:6px;width:68%;"></div></div><div style="padding-top:16px;border-top:1px solid #18181b;display:flex;justify-content:space-between;align-items:center;"><div style="height:28px;background:#18181b;border-radius:10px;width:100px;"></div><div style="height:38px;background:rgba(16,185,129,0.16);border-radius:12px;width:140px;"></div></div></div>`
      )
      .join('')}</div>`;
    const emptyCoursesHtml = `<div style="background:rgba(9,9,11,0.85);border:1px solid rgba(39,39,42,0.85);border-radius:24px;padding:40px 24px;text-align:center;max-width:560px;margin:0 auto;">
      <h2 style="margin:0 0 8px 0;font-size:20px;font-weight:900;color:#fff;">No Courses Currently Available</h2>
      <p style="margin:0;font-size:13px;color:#a1a1aa;line-height:1.5;">New courses will be available soon. If you already have an Activation Code, open it from the Course or Profile tab.</p>
    </div>`;

    ssrMainInnerHtml = `
      <section style="padding-top:2px;">
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:2px 0;margin-bottom:14px;">
          <div style="display:inline-flex;align-items:center;gap:10px;">
            <span aria-hidden="true" style="width:34px;height:34px;border-radius:12px;background:linear-gradient(135deg,rgba(59,130,246,0.2),rgba(99,102,241,0.12));border:1px solid rgba(96,165,250,0.35);display:inline-flex;align-items:center;justify-content:center;color:#7dd3fc;font-size:16px;">&#127891;</span>
            <h1 style="margin:0;font-family:Outfit,Plus Jakarta Sans,sans-serif;font-size:26px;font-weight:800;letter-spacing:-0.02em;line-height:1;color:#ffffff;">${escapeHtmlAttr(ssrHeroHeading)}</h1>
          </div>
          <div style="margin-top:8px;display:flex;align-items:center;gap:10px;width:210px;" aria-hidden="true">
            <span style="height:1.5px;flex:1;background:linear-gradient(90deg,transparent,rgba(59,130,246,0.7));"></span>
            <span style="color:#38bdf8;font-size:13px;">&#128214;</span>
            <span style="height:1.5px;flex:1;background:linear-gradient(270deg,transparent,rgba(59,130,246,0.7));"></span>
          </div>
        </div>
        ${!hasVerifiedCourseList ? ssrSkeletonHtml : courses.length > 0 ? `<div style="display:grid;gap:16px;${gridColsCss}">${ssrCourseCardsHtml}</div>` : emptyCoursesHtml}
      </section>
      <footer style="margin-top:auto;padding-top:16px;">
        <div style="padding:12px 0 10px 0;border-top:1px solid #18181b;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:#71717a;">
          <span>&copy; ${new Date().getFullYear()} HamroLms. All rights reserved.</span>
          <span>Learn. Apply. Grow. — Structured Online Courses &amp; Certificates</span>
        </div>
      </footer>`;
  } else if (parsed.view === 'course-detail') {
    const targetCourse = findCourseBySlug(courses, parsed.slug);
    if (targetCourse) {
      const matchedTargetInst = findServerCourseInstructor(targetCourse, instructors);
      const resolvedTargetInst =
        matchedTargetInst || (subAdminsResolved ? resolveServerExplicitCourseInstructor(targetCourse, instructors) : null);
      const displayTargetInstName = resolvedTargetInst?.name || targetCourse.instructorName;
      const priceText = targetCourse.isFree || targetCourse.amount === 0 ? 'FREE' : targetCourse.price || 'Available';
      const learnItems = Array.isArray(targetCourse.learn)
        ? `<ul style="margin:12px 0 0 0;padding-left:18px;color:#d4d4d8;font-size:14px;line-height:1.6;">${targetCourse.learn.map((item) => `<li>${escapeHtmlAttr(item)}</li>`).join('')}</ul>`
        : '';
      ssrMainInnerHtml = `
        <article style="max-width:880px;margin:12px auto;background:#09090b;border:1px solid #27272a;border-radius:24px;padding:24px;">
          <img src="${escapeHtmlAttr(resolveBrowserImgSrc(targetCourse.image, `/api/media/course/${encodeURIComponent(targetCourse.id)}`))}" alt="${escapeHtmlAttr(targetCourse.title)}" width="1280" height="720" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='/institute-logo-512.webp';}" style="width:100%;height:auto;border-radius:16px;display:block;margin-bottom:16px;" />
          <h1 style="margin:0 0 8px 0;font-size:24px;font-weight:800;color:#fff;">${escapeHtmlAttr(targetCourse.title)}</h1>
          <p style="margin:0 0 12px 0;color:#a1a1aa;font-size:14px;">${escapeHtmlAttr(priceText)}${displayTargetInstName ? ` • Instructor: ${escapeHtmlAttr(displayTargetInstName)}` : ''}</p>
          <p style="margin:0;color:#d4d4d8;font-size:14px;line-height:1.6;">${escapeHtmlAttr(targetCourse.overview || description)}</p>
          ${learnItems}
        </article>`;
    }
  } else if (parsed.view === 'instructors') {
    const listHtml = instructors
      .slice(0, 8)
      .map(
        (inst) =>
          `<article style="background:#09090b;border:1px solid #27272a;border-radius:16px;padding:16px;"><h2 style="margin:0 0 4px 0;font-size:17px;color:#fff;">${escapeHtmlAttr(inst.name)}</h2><p style="margin:0 0 6px 0;font-size:12px;color:#60a5fa;">${escapeHtmlAttr(inst.role)}</p><p style="margin:0;font-size:13px;color:#a1a1aa;">${escapeHtmlAttr(inst.bio)}</p></article>`
      )
      .join('');
    ssrMainInnerHtml = `<section style="max-width:960px;margin:12px auto;display:flex;flex-direction:column;gap:14px;"><h1 style="margin:0;font-size:24px;font-weight:800;color:#fff;">Instructors &amp; Mentors | HamroLms</h1><p style="margin:0;color:#a1a1aa;font-size:14px;">${escapeHtmlAttr(description)}</p>${listHtml}</section>`;
  } else {
    ssrMainInnerHtml = `<section style="max-width:840px;margin:12px auto;background:#09090b;border:1px solid #27272a;border-radius:20px;padding:24px;"><h1 style="margin:0 0 8px 0;font-size:24px;font-weight:800;color:#fff;">${escapeHtmlAttr(title)}</h1><p style="margin:0;color:#d4d4d8;font-size:14px;line-height:1.6;">${escapeHtmlAttr(description)}</p></section>`;
  }

  const ssrBottomNavHtml = `
    <nav aria-label="App Navigation Bar" style="position:sticky;bottom:0;z-index:4900;background:rgba(9,9,11,0.95);border-top:1px solid rgba(39,39,42,0.9);padding:6px 16px;">
      <div style="max-width:1600px;margin:0 auto;display:flex;align-items:center;justify-content:space-around;">
        <a href="/" style="color:#60a5fa;text-decoration:none;font-size:12px;font-weight:700;padding:6px 12px;">Home</a>
        <a href="/classroom" style="color:#a1a1aa;text-decoration:none;font-size:12px;font-weight:600;padding:6px 12px;">Course</a>
        <a href="/account" style="color:#a1a1aa;text-decoration:none;font-size:12px;font-weight:600;padding:6px 12px;">Profile</a>
      </div>
    </nav>`;

  const minimalBootLoaderHtml = `<div id="root"><div id="hamrolms-boot-loader" style="min-height:100vh;background:#000000;color:#f4f4f5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;"><style>@keyframes hamrolms-boot-spin{to{transform:rotate(360deg)}}</style><img src="${escapeHtmlAttr(ssrLogoSrc)}" alt="${brandName}" width="160" height="48" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='/logo.webp';}" style="height:44px;width:auto;max-width:180px;object-fit:contain;display:block;" /><div aria-hidden="true" style="width:26px;height:26px;border-radius:9999px;border:2.5px solid rgba(59,130,246,0.2);border-top-color:#3b82f6;animation:hamrolms-boot-spin 0.75s linear infinite;"></div></div></div>`;

  const ssrShellHtml = minimalBootLoaderHtml;
  const ssrNoscriptHtml =
    parsed.isPublicIndexable &&
    ssrMainInnerHtml &&
    (courses.length > 0 || (parsed.view !== 'home' && parsed.view !== 'courses'))
      ? `<noscript><div style="max-width:960px;margin:24px auto;padding:24px;font-family:sans-serif;color:#f4f4f5;">${ssrMainInnerHtml}<nav aria-label="Main Navigation" style="margin-top:24px;"><a href="/" style="color:#60a5fa;margin-right:16px;">Home</a><a href="/courses" style="color:#60a5fa;margin-right:16px;">Course</a><a href="/about-us" style="color:#60a5fa;margin-right:16px;">About Us</a><a href="/learn" style="color:#60a5fa;margin-right:16px;">Learn. Apply. Grow.</a><a href="/instructors" style="color:#60a5fa;margin-right:16px;">Instructors</a><a href="/privacy-policy" style="color:#60a5fa;margin-right:16px;">Privacy Policy</a><a href="/terms" style="color:#60a5fa;">Terms of Use</a></nav></div></noscript>`
      : '';

  let updated = html;
  updated = updated.replace(/<html lang="[^"]*"/i, `<html lang="${escapeHtmlAttr(dict.htmlLang)}"`);
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
  updated = updated.replace(
    /<meta name="title" content="[^"]*"\s*\/?>/i,
    `<meta name="title" content="${escapeHtmlAttr(title)}" />`
  );
  updated = updated.replace(
    /<meta name="description" content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`
  );
  updated = updated.replace(/<meta name="keywords" content="[^"]*"\s*\/?>\s*/gi, '');
  updated = updated.replace(
    /<meta name="robots" content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${escapeHtmlAttr(robots)}" />`
  );
  updated = updated.replace(
    /<meta name="googlebot" content="[^"]*"\s*\/?>/i,
    `<meta name="googlebot" content="${escapeHtmlAttr(robots)}" />`
  );
  updated = updated.replace(
    /<meta name="bingbot" content="[^"]*"\s*\/?>/i,
    `<meta name="bingbot" content="${escapeHtmlAttr(robots)}" />`
  );
  updated = updated.replace(
    /<link rel="canonical" href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`
  );
  updated = updated.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*"\s*\/?>\s*/gi, '');
  updated = updated.replace(/<meta property="article:[^"]*" content="[^"]*"\s*\/?>\s*/gi, '');
  updated = updated.replace(/<script id="dynamic-hamrolms-jsonld" type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');
  updated = updated.replace(
    /<meta property="og:site_name" content="[^"]*"\s*\/?>/i,
    `<meta property="og:site_name" content="HamroLms" />`
  );
  updated = updated.replace(
    /<meta property="og:type" content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${escapeHtmlAttr(ogType)}" />`
  );
  updated = updated.replace(
    /<meta property="og:url" content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`
  );
  updated = updated.replace(
    /<meta property="og:title" content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`
  );
  updated = updated.replace(
    /<meta property="og:description" content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`
  );
  updated = updated.replace(
    /<meta property="og:image" content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`
  );
  updated = updated.replace(
    /<meta property="og:image:alt" content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(ogImageAlt)}" />`
  );
  updated = updated.replace(
    /<meta name="twitter:url" content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`
  );
  updated = updated.replace(
    /<meta name="twitter:title" content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`
  );
  updated = updated.replace(
    /<meta name="twitter:description" content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`
  );
  updated = updated.replace(
    /<meta name="twitter:image" content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`
  );
  updated = updated.replace(
    /<meta name="twitter:image:alt" content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(ogImageAlt)}" />`
  );
  updated = updated.replace(/<div id="root"><\/div>/i, () => ssrShellHtml);
  if (ssrNoscriptHtml) {
    updated = updated.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => ssrNoscriptHtml);
  }

  const bootstrapScript = `<script id="hamrolms-bootstrap">window.__HAMROLMS_BOOTSTRAP__=${JSON.stringify({
    courses,
    subAdmins,
    subAdminsResolved: Boolean(subAdminsResolved),
    liveFetched: Boolean(liveFetched),
    deletedCourseIds,
    hiddenCourseIds,
    coursesSeeded,
    siteSettings,
    paymentQr,
    faqs,
    liveSessions,
  })
    .replace(/</g, '\\u003c')
    .replace(/<\/script/gi, '<\\/script')};</script>`;

  const extraHeadParts = [
    `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />`,
    `<meta name="publisher" content="HamroLms" />`,
    `<link rel="sitemap" type="application/xml" title="Sitemap" href="${escapeHtmlAttr(`${origin}/sitemap.xml`)}" />`,
    `<link rel="alternate" type="text/plain" title="LLMs Context" href="${escapeHtmlAttr(`${origin}/llms.txt`)}" />`,
    hreflangTags,
    dynamicGraphScript,
    bootstrapScript,
  ]
    .filter(Boolean)
    .join('\n    ');
  updated = updated.replace('</head>', `    ${extraHeadParts}\n  </head>`);

  return { html: updated, statusCode };
}

