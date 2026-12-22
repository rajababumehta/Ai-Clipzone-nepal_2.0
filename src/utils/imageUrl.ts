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
 * Returns true if the value is empty, a static root-relative path (/...),
 * or an http(s) URL (blocking data:, javascript:, blob:, etc.).
 */
export const isAllowedImageUrl = (value?: string | null): boolean => {
  if (!value || typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^data:/i.test(trimmed) || /^javascript:/i.test(trimmed) || /^blob:/i.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

/**
 * Strips data:image/... and unsafe URLs before writing to Firestore.
 */
export const sanitizeImageUrlForFirestore = (value?: string | null): string => {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return isAllowedImageUrl(trimmed) ? trimmed : '';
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
  if (!isAllowedImageUrl(trimmed)) {
    return `${label}: कृपया मान्य Blogger image URL (https://blogger.googleusercontent.com/...) राख्नुहोस्।`;
  }
  return null;
};
