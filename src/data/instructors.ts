import type { Course, PublicInstructorProfile, SubAdminAccount, SubAdminPublicProfile } from '../types.ts';
import { slugifyText } from '../utils/seoRouting.ts';
import { getSubAdminCourseIds, getSubAdminCourseTitles } from '../utils/subAdminCourses.ts';

export const CORE_INSTRUCTORS: PublicInstructorProfile[] = [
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
      'youtube-blueprint-course-by-al-clipzone',
    ],
    isFounder: true,
    socialLinks: {
      website: 'https://rajababumehta.com.np',
      facebook: 'https://www.facebook.com/profile.php?id=61583901232576',
    },
  },
];

/**
 * Built-in public Sub-Admin instructor profiles defined directly in website code.
 * Any active Sub-Admin synced via Admin Dashboard or added here automatically takes
 * precedence as the Course Instructor for their assigned courses even without Firestore.
 */
export const BUILTIN_SUB_ADMIN_INSTRUCTORS: SubAdminPublicProfile[] = [];

const BRAND_ALIAS_INSTRUCTOR_SLUGS = new Set([
  'ai-clipzone',
  'ai-clipzone-nepal',
  'al-clipzone',
  'hamro-lms',
  'hamrolms',
  'hamro-lms-nepal',
]);

function expandCourseIdAliases(courseId: string): string[] {
  if (!courseId) return [];
  if (courseId === 'al-master-class-course-by-al-clipzone') {
    return [courseId, 'Ai master class course by Ai clipzone'];
  }
  if (courseId === 'Ai master class course by Ai clipzone') {
    return [courseId, 'al-master-class-course-by-al-clipzone'];
  }
  return [courseId];
}

function normTitle(val?: string): string {
  return String(val || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Builds sanitized public instructor profiles from core educators and active Sub-Admins.
 * Sub-Admins assigned to courses always take priority as the Course Instructor for those courses.
 * SECURITY: Secret login codes (`code`), device IDs (`activeDeviceId`), and private metadata are NEVER included.
 */
export function buildPublicInstructors(
  courses: Course[],
  activeSubAdmins: (SubAdminAccount | SubAdminPublicProfile)[] = []
): PublicInstructorProfile[] {
  const bySlug = new Map<string, PublicInstructorProfile>();

  // Merge runtime/cached sub-admins with built-in code sub-admins (runtime wins on conflict)
  const mergedSubMap = new Map<string, SubAdminAccount | SubAdminPublicProfile>();
  for (const sub of BUILTIN_SUB_ADMIN_INSTRUCTORS) {
    if (sub && sub.status === 'active' && sub.name?.trim()) {
      mergedSubMap.set(sub.id || slugifyText(sub.name), sub);
    }
  }
  for (const sub of activeSubAdmins) {
    if (sub && sub.status === 'active' && sub.name?.trim()) {
      const key = ('publicProfileId' in sub && sub.publicProfileId) || sub.id || slugifyText(sub.name);
      mergedSubMap.set(key, sub);
    }
  }

  const subAdminOwnedCourseIds = new Set<string>();
  const resolvedSubEntries: Array<{
    sub: SubAdminAccount | SubAdminPublicProfile;
    slug: string;
    cleanName: string;
    assignedCourses: Course[];
    courseIds: string[];
  }> = [];

  mergedSubMap.forEach((sub) => {
    const cleanName = sub.name.trim();
    const rawSlug = slugifyText(cleanName);
    if (!rawSlug || rawSlug === 'item') return;
    const isBrandAlias = BRAND_ALIAS_INSTRUCTOR_SLUGS.has(rawSlug) || rawSlug === 'rajababu-mehta';
    const slug = isBrandAlias ? 'rajababu-mehta' : rawSlug;

    const rawIds = getSubAdminCourseIds(sub);
    const expandedIds = new Set(rawIds.flatMap(expandCourseIdAliases));
    const rawTitles = new Set(getSubAdminCourseTitles(sub, courses).map(normTitle).filter(Boolean));

    const idMatchedCourses = courses.filter((c) => expandedIds.has(c.id));
    const assignedCourses =
      idMatchedCourses.length > 0 || rawIds.length > 0
        ? idMatchedCourses
        : courses.filter((c) => rawTitles.size > 0 && rawTitles.has(normTitle(c.title)));
    const resolvedIds = Array.from(
      new Set(courses.length > 0 ? assignedCourses.map((c) => c.id) : rawIds)
    );

    if (!isBrandAlias) {
      resolvedIds.forEach((cid) => {
        expandCourseIdAliases(cid).forEach((aliasId) => subAdminOwnedCourseIds.add(aliasId));
      });
    }

    resolvedSubEntries.push({
      sub,
      slug,
      cleanName,
      assignedCourses,
      courseIds: resolvedIds,
    });
  });

  CORE_INSTRUCTORS.forEach((inst) => {
    const matchedCourseIds =
      courses.length > 0
        ? courses
            .filter(
              (c) =>
                !subAdminOwnedCourseIds.has(c.id) &&
                (c.instructorSlug === inst.slug ||
                  inst.courseIds.some((id) => expandCourseIdAliases(id).includes(c.id)))
            )
            .map((c) => c.id)
        : inst.courseIds.filter((id) => !subAdminOwnedCourseIds.has(id));
    bySlug.set(inst.slug, {
      ...inst,
      courseIds: Array.from(new Set(matchedCourseIds)),
    });
  });

  resolvedSubEntries.forEach(({ sub, slug, cleanName, assignedCourses, courseIds }) => {
    const existing = bySlug.get(slug);
    if (existing) {
      courseIds.forEach((cid) => {
        if (!existing.courseIds.includes(cid)) {
          existing.courseIds.push(cid);
        }
      });
      if (sub.avatarUrl && (!existing.avatarUrl || existing.avatarUrl === '/institute-logo.png' || existing.avatarUrl === '/institute-logo-512.webp')) {
        existing.avatarUrl = sub.avatarUrl;
      }
      return;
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
          : `${cleanName} teaches and mentors learners on Hamro LMS Nepal with practical feedback, project reviews, and course guidance.`,
      expertise: combinedLearn.length > 0 ? combinedLearn : ['Digital Skills', 'Mentorship'],
      avatarUrl: sub.avatarUrl || '/institute-logo-512.webp',
      languages: primaryCourse?.language ? [primaryCourse.language] : ['English'],
      courseIds,
      isFounder: false,
    });
  });

  // Ensure any remaining course without a Sub-Admin declaring an explicit instructorName/instructorSlug appears cleanly
  courses.forEach((c) => {
    if (subAdminOwnedCourseIds.has(c.id)) return;
    if (c.instructorName && c.instructorName.trim()) {
      const slug = slugifyText(c.instructorSlug || c.instructorName);
      if (!slug || slug === 'item') return;
      const existing = bySlug.get(slug);
      if (existing) {
        if (!existing.courseIds.includes(c.id)) existing.courseIds.push(c.id);
      } else {
        bySlug.set(slug, {
          slug,
          name: c.instructorName.trim(),
          role: 'Course Instructor',
          headline: `Instructor for ${c.title}`,
          bio: `${c.instructorName.trim()} leads ${c.title} on Hamro LMS Nepal with structured lessons and practical assignments.`,
          expertise: c.learn?.slice(0, 4) || ['Online Education'],
          avatarUrl: '/institute-logo-512.webp',
          languages: c.language ? [c.language] : ['English'],
          courseIds: [c.id],
          isFounder: false,
        });
      }
    }
  });

  return Array.from(bySlug.values());
}

export function findCourseInstructor(
  course: Course,
  instructors: PublicInstructorProfile[]
): PublicInstructorProfile | null {
  const aliases = expandCourseIdAliases(course.id);
  const hasCourse = (inst: PublicInstructorProfile) =>
    Array.isArray(inst.courseIds) && aliases.some((id) => inst.courseIds.includes(id));

  const explicitSlug = course.instructorSlug
    ? slugifyText(course.instructorSlug)
    : course.instructorName?.trim()
    ? slugifyText(course.instructorName)
    : '';

  // Sub-Admins assigned to this course ALWAYS take priority as the Course Instructor
  const byAssignedMatchedSlug = explicitSlug
    ? instructors.find((i) => !i.isFounder && hasCourse(i) && i.slug === explicitSlug)
    : undefined;
  if (byAssignedMatchedSlug) return byAssignedMatchedSlug;

  const byAssignedSubAdmin = instructors.find((i) => !i.isFounder && hasCourse(i));
  if (byAssignedSubAdmin) return byAssignedSubAdmin;

  const byExplicitSlug = explicitSlug
    ? instructors.find((i) => i.slug === explicitSlug)
    : undefined;
  if (byExplicitSlug) return byExplicitSlug;

  const byCourseId = instructors.find(hasCourse);
  if (byCourseId) return byCourseId;

  return null;
}

export function resolveExplicitCourseInstructor(
  course: Course,
  instructors: PublicInstructorProfile[]
): PublicInstructorProfile | null {
  const matched = findCourseInstructor(course, instructors);
  if (matched) return matched;
  if (course.instructorName && course.instructorName.trim()) {
    const cleanName = course.instructorName.trim();
    return {
      slug: slugifyText(course.instructorSlug || cleanName) || 'instructor',
      name: cleanName,
      role: 'Course Instructor',
      headline: `Instructor for ${course.title}`,
      bio: `${cleanName} teaches ${course.title} on Hamro LMS Nepal.`,
      expertise: course.learn?.slice(0, 4) || ['Digital Skills'],
      avatarUrl: '/institute-logo-512.webp',
      languages: course.language ? [course.language] : ['English'],
      courseIds: [course.id],
      isFounder: false,
    };
  }
  return null;
}

export function resolveCourseInstructor(
  course: Course,
  instructors: PublicInstructorProfile[]
): PublicInstructorProfile {
  const explicit = resolveExplicitCourseInstructor(course, instructors);
  if (explicit) return explicit;
  return {
    slug: 'hamro-lms',
    name: 'Hamro LMS',
    role: 'Course Instructor Team',
    headline: `Instructor for ${course.title}`,
    bio: `Verified instructors at Hamro LMS Nepal teach ${course.title} with structured modules and practical support.`,
    expertise: course.learn?.slice(0, 4) || ['Digital Skills'],
    avatarUrl: '/institute-logo-512.webp',
    languages: course.language ? [course.language] : ['English'],
    courseIds: [course.id],
    isFounder: false,
  };
}
