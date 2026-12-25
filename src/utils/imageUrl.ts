export const BLOGGER_URL_PLACEHOLDER = 'https://blogger.googleusercontent.com/img/b/...';

export const BLOGGER_REQUIRED_MSG =
  'इमेज यहाँ अपलोड गर्न मिल्दैन। कृपया Blogger मा अपलोड गरेर image URL (https://blogger.googleusercontent.com/...) मात्र राख्नुहोस्।';

/**
 * Returns true if the string is an inline base64 data:image/... URI.
 */
export const isDataImageUrl = (value?: string | null): boolean => {
  if (!value || typeof value !== 'string') return false;
  return /^\s*data:image\//i.test(value);
};

/**
 * Returns true if the URL is a valid HTTPS Blogger-hosted image link.
 */
export const isBloggerImageUrl = (value?: string | null): boolean => {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^data:/i.test(trimmed) || /^javascript:/i.test(trimmed) || /^blob:/i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'blogger.googleusercontent.com' ||
      host.endsWith('.bp.blogspot.com') ||
      host === 'bp.blogspot.com' ||
      host.endsWith('.blogspot.com') ||
      host === 'www.blogger.com' ||
      host === 'blogger.com'
    );
  } catch {
    return false;
  }
};

/**
 * Returns true strictly if the value is empty or a valid HTTPS Blogger image URL.
 * Blocks all base64 data:image URIs, local /api/media pointers, and non-Blogger hosts.
 */
export const isAllowedImageUrl = (value?: string | null): boolean => {
  if (!value || typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return isBloggerImageUrl(trimmed);
};

/**
 * Strips data:image/... and any non-Blogger image URL before writing to Firestore.
 */
export const sanitizeImageUrlForFirestore = (value?: string | null): string => {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return isBloggerImageUrl(trimmed) ? trimmed : '';
};

/**
 * Validates an optional image URL field for admin forms.
 * Returns an error string (Nepali) if invalid, or null if valid.
 */
export const validateExternalImageUrl = (value?: string | null, label = 'Image URL'): string | null => {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isDataImageUrl(trimmed)) {
    return `${label}: ${BLOGGER_REQUIRED_MSG}`;
  }
  if (!isBloggerImageUrl(trimmed)) {
    return `${label}: केवल मान्य Blogger HTTPS image URL (https://blogger.googleusercontent.com/...) मात्र राख्न मिल्छ।`;
  }
  return null;
};
