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
 * Returns an Android Chrome Intent URL on Android so TWA/WebView opens
 * the website externally in Google Chrome (with fallback to default browser).
 */
export function getExternalBrowserUrl(rawUrl: string): string {
  if (typeof navigator === 'undefined') return rawUrl;
  const ua = (navigator.userAgent || '').toLowerCase();
  if (!ua.includes('android')) return rawUrl;

  const match = rawUrl.match(/^(https?):\/\/(.+)$/i);
  if (!match) return rawUrl;
  return `intent://${match[2]}#Intent;scheme=${match[1].toLowerCase()};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(rawUrl)};end`;
}

/**
 * Directly opens the course payment link in the device's external browser (Chrome on Android).
 */
export function openCourseEnrollInBrowser(course: Partial<Course>): string {
  const enrollUrl = getCourseEnrollUrl(course);
  const targetUrl = getExternalBrowserUrl(enrollUrl);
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
    // Fallback handoff UI remains visible inside the app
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
