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

export function getCourseEnrollPath(course: Partial<Course>): string {
  return `${getCourseSharePath(course)}?enroll=1`;
}

export function getCourseEnrollUrl(course: Partial<Course>): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hamrolms.vercel.app';
  return `${origin}${getCourseEnrollPath(course)}`;
}

/**
 * Returns an Android Chrome Intent URL when running on Android so TWA/WebView
 * breaks out into external Google Chrome (with fallback to default browser).
 * On iOS/desktop returns the plain HTTPS URL.
 */
export function getChromeExternalUrl(rawUrl: string): string {
  if (typeof navigator === 'undefined') return rawUrl;
  const ua = (navigator.userAgent || '').toLowerCase();
  const isAndroid = ua.includes('android');
  if (!isAndroid) return rawUrl;

  const match = rawUrl.match(/^(https?):\/\/(.+)$/i);
  if (!match) return rawUrl;
  const scheme = match[1].toLowerCase();
  const hostAndPath = match[2];
  return `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(rawUrl)};end`;
}

/**
 * Launches the course enrollment & payment page in external Chrome from the mobile app.
 */
export function openCourseEnrollInChrome(course: Partial<Course>): string {
  const enrollUrl = getCourseEnrollUrl(course);
  const targetUrl = getChromeExternalUrl(enrollUrl);
  try {
    if (typeof document !== 'undefined') {
      const anchor = document.createElement('a');
      anchor.href = targetUrl;
      if (targetUrl.startsWith('http')) {
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
      }
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    }
  } catch {
    // Callers also display the handoff UI with manual "Open in Chrome" link
  }
  return enrollUrl;
}

/**
 * Copies plain text using Clipboard API with a textarea fallback for older WebViews.
 * Zero network or Firestore reads.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    }
  } catch {}

  return false;
}

/**
 * Copies plain text using Clipboard API with a textarea fallback for older WebViews.
 * Zero network or Firestore reads.
 */
export async function copyCourseLinkToClipboard(course: Partial<Course>): Promise<string | null> {
  const url = getCourseShareUrl(course);
  const ok = await copyTextToClipboard(url);
  return ok ? url : null;
}
