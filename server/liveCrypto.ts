import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

let ephemeralFallbackKey: Buffer | null = null;

function getLiveTokenKey(): Buffer {
  const configuredSecret =
    process.env.LIVE_TOKEN_SECRET?.trim() ||
    process.env.ADMIN_SECRET_CODE?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.FIREBASE_PRIVATE_KEY?.trim() ||
    '';

  if (configuredSecret) {
    return crypto.createHash('sha256').update(configuredSecret).digest();
  }

  if (!ephemeralFallbackKey) {
    if (process.env.NODE_ENV === 'production') {
      console.warn('[Security] LIVE_TOKEN_SECRET is not set in production; using ephemeral process key.');
    }
    ephemeralFallbackKey = crypto.randomBytes(32);
  }
  return ephemeralFallbackKey;
}

const ENC_PREFIX = 'enc_v1:';

export function encryptLivePayload(payload: object): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getLiveTokenKey(), iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptLivePayload(token: string): any | null {
  try {
    const buf = Buffer.from(token, 'base64url');
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const encrypted = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getLiveTokenKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}

export function isEncryptedZoomUrl(value: string): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

const ADMIN_TOK_PREFIX = 'adm_tok_';

export function createSignedAdminToken(deviceId: string, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
  const payload = {
    r: 'main_admin',
    d: String(deviceId || '').trim().slice(0, 128),
    n: crypto.randomBytes(8).toString('hex'),
    exp: Date.now() + ttlMs,
  };
  return `${ADMIN_TOK_PREFIX}${encryptLivePayload(payload)}`;
}

export function verifySignedAdminToken(token: string, deviceId?: string): boolean {
  const raw = String(token || '').trim();
  if (!raw.startsWith(ADMIN_TOK_PREFIX)) return false;
  const payload = decryptLivePayload(raw.slice(ADMIN_TOK_PREFIX.length));
  if (!payload || payload.r !== 'main_admin') return false;
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
  if (payload.d && (!deviceId || payload.d !== String(deviceId).trim())) {
    return false;
  }
  return true;
}

const SUBADMIN_TOK_PREFIX = 'sub_tok_';

export function createSignedSubAdminToken(
  code: string,
  deviceId: string,
  courseIds: string[],
  name: string,
  ttlMs = 7 * 24 * 60 * 60 * 1000
): string {
  const payload = {
    r: 'sub_admin',
    c: String(code || '').trim().toUpperCase().slice(0, 64),
    d: String(deviceId || '').trim().slice(0, 128),
    n: String(name || 'Instructor').trim().slice(0, 80),
    cid: Array.isArray(courseIds) ? courseIds.map(String).filter(Boolean).slice(0, 50) : [],
    jti: crypto.randomBytes(8).toString('hex'),
    exp: Date.now() + ttlMs,
  };
  return `${SUBADMIN_TOK_PREFIX}${encryptLivePayload(payload)}`;
}

export function verifySignedSubAdminToken(
  token: string,
  deviceId?: string
): { code: string; name: string; courseIds: string[] } | null {
  const raw = String(token || '').trim();
  if (!raw.startsWith(SUBADMIN_TOK_PREFIX)) return null;
  const payload = decryptLivePayload(raw.slice(SUBADMIN_TOK_PREFIX.length));
  if (!payload || payload.r !== 'sub_admin' || !payload.c) return null;
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
  if (payload.d && (!deviceId || payload.d !== String(deviceId).trim())) {
    return null;
  }
  return {
    code: String(payload.c).trim().toUpperCase(),
    name: String(payload.n || 'Instructor').trim(),
    courseIds: Array.isArray(payload.cid) ? payload.cid.map(String).filter(Boolean) : [],
  };
}

export function sanitizeHttpUrl(rawUrl: string): string | null {
  try {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed || trimmed.length > 2048) return null;
    const match = trimmed.match(/https?:\/\/\S+/i);
    const candidate = match ? match[0] : trimmed;
    if (!/^https?:\/\//i.test(candidate)) return null;
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    // Block SSRF / internal / loopback / link-local / carrier-grade / IPv6 private hostnames
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '::' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1([01]\d|2[0-7]))\./.test(host) ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function encryptZoomUrl(rawUrl: string): string | null {
  const cleanUrl = sanitizeHttpUrl(rawUrl);
  if (!cleanUrl) return null;
  return ENC_PREFIX + encryptLivePayload({ u: cleanUrl, v: 1 });
}

export function decryptZoomUrl(storedOrPlainUrl: string): string | null {
  const val = String(storedOrPlainUrl || '').trim();
  if (!val) return null;
  if (val.startsWith(ENC_PREFIX)) {
    const payload = decryptLivePayload(val.slice(ENC_PREFIX.length));
    if (payload && typeof payload.u === 'string') {
      return sanitizeHttpUrl(payload.u);
    }
    return null;
  }
  return sanitizeHttpUrl(val);
}

export function buildZoomUrls(rawUrl: string, studentName: string): { webUrl: string; embedUrl: string } | null {
  try {
    const cleanUrl = sanitizeHttpUrl(rawUrl);
    if (!cleanUrl) return null;
    const parsed = new URL(cleanUrl);

    const cleanName = String(studentName || 'Student').trim().slice(0, 60) || 'Student';
    const base64Name = Buffer.from(cleanName, 'utf8').toString('base64');
    const idMatch =
      parsed.pathname.match(/\/(?:j|wc\/join|s)\/(\d{9,12})/i) ||
      parsed.pathname.match(/\/wc\/(\d{9,12})\/join/i);
    const meetingId = idMatch?.[1] || '';
    const pwd = parsed.searchParams.get('pwd') || '';
    const tk = parsed.searchParams.get('tk') || '';

    if (parsed.hostname.toLowerCase().includes('zoom.')) {
      parsed.searchParams.set('uname', cleanName);
    }

    const webUrl = parsed.toString();
    let embedUrl = webUrl;
    if (meetingId) {
      const wc = new URL(`https://app.zoom.us/wc/${meetingId}/join`);
      wc.searchParams.set('prefer', '1');
      wc.searchParams.set('un', base64Name);
      wc.searchParams.set('uname', cleanName);
      if (pwd) wc.searchParams.set('pwd', pwd);
      if (tk) wc.searchParams.set('tk', tk);
      embedUrl = wc.toString();
    }

    return { webUrl, embedUrl };
  } catch {
    return null;
  }
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self)');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
}
