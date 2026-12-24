import type { Course } from '../types';
import { getCourseSlug } from './seoRouting';

export function getCourseSharePath(course: Partial<Course>): string {
  return `/courses/${getCourseSlug(course)}`;
}

export function getCourseShareUrl(course: Partial<Course>): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hamrolms.vercel.app';
  return `${origin}${getCourseSharePath(course)}`;
}

/**
 * Copies plain text using Clipboard API with a textarea fallback for older WebViews.
 * Zero network or Firestore reads.
 */
export async function copyCourseLinkToClipboard(course: Partial<Course>): Promise<string | null> {
  const url = getCourseShareUrl(course);
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return url;
    }
  } catch {}

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) return url;
    }
  } catch {}

  return null;
}
