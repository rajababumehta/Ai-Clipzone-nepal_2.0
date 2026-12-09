import { resolvePublicMediaAsset } from '../server/seoCatalog.js';

const SAFE_IMAGE_SUBTYPES = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

function safeDecode(val) {
  const str = String(val || '').trim();
  if (!str) return '';
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function parseMediaTarget(req) {
  const rawUrl = String(req?.url || '');
  let kind = typeof req?.query?.kind === 'string' ? req.query.kind : '';
  let id = typeof req?.query?.id === 'string' ? req.query.id : '';

  try {
    const parsed = new URL(rawUrl, 'https://hamrolms.vercel.app');
    if (!kind) kind = parsed.searchParams.get('kind') || '';
    if (!id) id = parsed.searchParams.get('id') || '';

    const cleanPath = parsed.pathname || '';
    if (!kind && cleanPath.startsWith('/api/media/')) {
      const rest = cleanPath.slice('/api/media/'.length);
      const slashIdx = rest.indexOf('/');
      if (slashIdx === -1) {
        kind = safeDecode(rest);
      } else {
        kind = safeDecode(rest.slice(0, slashIdx));
        id = safeDecode(rest.slice(slashIdx + 1));
      }
    }
  } catch {
    // ignore URL parse error
  }

  return {
    kind: String(kind || '').trim(),
    id: safeDecode(id),
  };
}

function sendRedirect(res, location, cacheHeader = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400') {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', cacheHeader);
  res.end();
}

export default async function handler(req, res) {
  const { kind, id } = parseMediaTarget(req);
  const fallbackPath =
    kind === 'subadmin' || kind === 'course'
      ? '/institute-logo-512.webp'
      : kind === 'course-qr'
      ? ''
      : '/logo.webp';

  try {
    const rawAsset = await resolvePublicMediaAsset(kind, id);
    const clean = String(rawAsset || '').trim();

    if (!clean || clean.startsWith('/api/media/')) {
      if (!fallbackPath) {
        res.statusCode = 404;
        res.end();
        return;
      }
      return sendRedirect(res, fallbackPath, 'public, max-age=60');
    }

    const dataMatch = /^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(clean);
    if (dataMatch) {
      const subtype = dataMatch[1].toLowerCase();
      const contentType = SAFE_IMAGE_SUBTYPES[subtype];
      if (!contentType) {
        if (!fallbackPath) {
          res.statusCode = 404;
          res.end();
          return;
        }
        return sendRedirect(res, fallbackPath, 'public, max-age=60');
      }
      const buffer = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
      res.statusCode = 200;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(buffer);
      return;
    }

    if (/^https?:\/\//i.test(clean) || (clean.startsWith('/') && !clean.startsWith('//'))) {
      return sendRedirect(res, clean, 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    }

    if (!fallbackPath) {
      res.statusCode = 404;
      res.end();
      return;
    }
    return sendRedirect(res, fallbackPath, 'public, max-age=60');
  } catch {
    if (!fallbackPath) {
      res.statusCode = 404;
      res.end();
      return;
    }
    return sendRedirect(res, fallbackPath, 'no-store');
  }
}
