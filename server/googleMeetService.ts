export type GoogleMeetAccessType = 'OPEN' | 'TRUSTED' | 'RESTRICTED';
export type GoogleMeetEntryPointAccess = 'ALL' | 'CREATOR_APP_ONLY';

export interface GoogleMeetSpaceResult {
  spaceName: string;
  meetingUri: string;
  meetingCode: string;
  accessType?: GoogleMeetAccessType;
  entryPointAccess?: GoogleMeetEntryPointAccess;
}

export interface GoogleMeetConferenceRecord {
  name: string;
  startTime?: string;
  endTime?: string;
  expireTime?: string;
  isActive: boolean;
}

export interface GoogleMeetSpaceDetails extends GoogleMeetSpaceResult {
  accessType: GoogleMeetAccessType;
  entryPointAccess: GoogleMeetEntryPointAccess;
  activeConferenceName?: string;
  conferenceRecords: GoogleMeetConferenceRecord[];
}

export interface CreateGoogleMeetSpaceOptions {
  accessType?: GoogleMeetAccessType;
  entryPointAccess?: GoogleMeetEntryPointAccess;
}

export class GoogleMeetApiError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'GOOGLE_MEET_ERROR') {
    super(message);
    this.name = 'GoogleMeetApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const VALID_ACCESS_TYPES = new Set<GoogleMeetAccessType>(['OPEN', 'TRUSTED', 'RESTRICTED']);
const VALID_ENTRY_POINTS = new Set<GoogleMeetEntryPointAccess>(['ALL', 'CREATOR_APP_ONLY']);

export function normalizeAccessType(raw: unknown, fallback: GoogleMeetAccessType = 'OPEN'): GoogleMeetAccessType {
  const val = String(raw || '').trim().toUpperCase() as GoogleMeetAccessType;
  return VALID_ACCESS_TYPES.has(val) ? val : fallback;
}

export function normalizeEntryPointAccess(
  raw: unknown,
  fallback: GoogleMeetEntryPointAccess = 'ALL'
): GoogleMeetEntryPointAccess {
  const val = String(raw || '').trim().toUpperCase() as GoogleMeetEntryPointAccess;
  return VALID_ENTRY_POINTS.has(val) ? val : fallback;
}

export function isGoogleMeetUrl(rawUrl?: string | null): boolean {
  try {
    const trimmed = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(trimmed)) return false;
    const parsed = new URL(trimmed);
    return parsed.hostname.toLowerCase() === 'meet.google.com';
  } catch {
    return false;
  }
}

export function extractGoogleMeetCode(rawInput?: string | null): string {
  const val = String(rawInput || '').trim();
  if (!val) return '';
  if (isGoogleMeetUrl(val)) {
    const parsed = new URL(val);
    return parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
  }
  if (/^spaces\/[a-zA-Z0-9_-]+$/i.test(val)) {
    return val.slice('spaces/'.length);
  }
  return val.replace(/^\/+|\/+$/g, '').split('?')[0];
}

export function normalizeMeetSpaceName(spaceOrCodeOrUrl: string): string {
  const raw = String(spaceOrCodeOrUrl || '').trim();
  if (!raw) {
    throw new GoogleMeetApiError('Google Meet space name or code is required.', 400, 'INVALID_SPACE_NAME');
  }
  let candidate = raw;
  if (isGoogleMeetUrl(raw)) {
    candidate = extractGoogleMeetCode(raw);
  } else if (candidate.startsWith('spaces/')) {
    candidate = candidate.slice('spaces/'.length);
  }
  const clean = candidate.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) {
    throw new GoogleMeetApiError('Invalid Google Meet space identifier.', 400, 'INVALID_SPACE_NAME');
  }
  return `spaces/${clean}`;
}

function assertMeetToken(accessToken: string): string {
  const token = String(accessToken || '').trim();
  if (!token) {
    throw new GoogleMeetApiError(
      'Please click "Sign in with Google" and grant Google Meet permissions before continuing.',
      401,
      'GOOGLE_MEET_REAUTH'
    );
  }
  return token;
}

function buildMeetApiError(resStatus: number, data: any, fallbackPrefix: string, fallbackCode: string): GoogleMeetApiError {
  const rawMsg =
    data?.error?.message ||
    data?.message ||
    `${fallbackPrefix} (${resStatus})`;
  if (resStatus === 401) {
    return new GoogleMeetApiError(
      'Your Google Meet session has expired. Please click "Sign in with Google" again.',
      401,
      'GOOGLE_MEET_REAUTH'
    );
  }
  if (resStatus === 403) {
    return new GoogleMeetApiError(
      `Google Meet permission missing or denied: ${rawMsg}. Please re-connect via "Sign in with Google" and grant all requested Meet permissions.`,
      403,
      'GOOGLE_MEET_FORBIDDEN'
    );
  }
  return new GoogleMeetApiError(
    rawMsg,
    resStatus >= 400 && resStatus < 500 ? resStatus : 502,
    fallbackCode
  );
}

function parseSpaceResponse(data: any): GoogleMeetSpaceResult {
  const meetingUri = String(data.meetingUri || '');
  const meetingCode =
    String(data.meetingCode || '').trim() ||
    meetingUri.replace(/^https?:\/\/meet\.google\.com\//i, '').split('?')[0];
  return {
    spaceName: String(data.name || ''),
    meetingUri,
    meetingCode,
    accessType: normalizeAccessType(data?.config?.accessType, 'OPEN'),
    entryPointAccess: normalizeEntryPointAccess(data?.config?.entryPointAccess, 'ALL'),
  };
}

export async function createGoogleMeetSpace(
  accessToken: string,
  optionsOrFetchFn?: CreateGoogleMeetSpaceOptions | typeof fetch,
  maybeFetchFn?: typeof fetch
): Promise<GoogleMeetSpaceResult> {
  const token = assertMeetToken(accessToken);
  const options: CreateGoogleMeetSpaceOptions =
    typeof optionsOrFetchFn === 'object' && optionsOrFetchFn !== null ? optionsOrFetchFn : {};
  const fetchFn: typeof fetch =
    typeof optionsOrFetchFn === 'function' ? optionsOrFetchFn : maybeFetchFn || fetch;

  const accessType = normalizeAccessType(options.accessType, 'OPEN');
  const entryPointAccess = options.entryPointAccess
    ? normalizeEntryPointAccess(options.entryPointAccess, 'ALL')
    : undefined;

  const config: Record<string, string> = { accessType };
  if (entryPointAccess) {
    config.entryPointAccess = entryPointAccess;
  }

  const res = await fetchFn('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ config }),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.meetingUri) {
    throw buildMeetApiError(
      res.status,
      data,
      'Google Meet Space creation failed',
      'GOOGLE_MEET_CREATE_FAILED'
    );
  }

  return parseSpaceResponse(data);
}

export async function getGoogleMeetSpaceDetails(
  accessToken: string,
  spaceOrCodeOrUrl: string,
  fetchFn: typeof fetch = fetch
): Promise<GoogleMeetSpaceDetails> {
  const token = assertMeetToken(accessToken);
  const spaceName = normalizeMeetSpaceName(spaceOrCodeOrUrl);

  const res = await fetchFn(`https://meet.googleapis.com/v2/${spaceName}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.name) {
    throw buildMeetApiError(
      res.status,
      data,
      'Failed to read Google Meet space details',
      'GOOGLE_MEET_READ_FAILED'
    );
  }

  const parsed = parseSpaceResponse(data);
  const activeConferenceName = data?.activeConference?.conferenceRecord
    ? String(data.activeConference.conferenceRecord)
    : undefined;

  let conferenceRecords: GoogleMeetConferenceRecord[] = [];
  try {
    const filter = encodeURIComponent(`space.name="${parsed.spaceName || spaceName}"`);
    const recRes = await fetchFn(
      `https://meet.googleapis.com/v2/conferenceRecords?filter=${filter}&pageSize=5`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (recRes.ok) {
      const recData: any = await recRes.json().catch(() => ({}));
      const rawList = Array.isArray(recData?.conferenceRecords) ? recData.conferenceRecords : [];
      conferenceRecords = rawList.map((rec: any) => ({
        name: String(rec?.name || ''),
        startTime: rec?.startTime ? String(rec.startTime) : undefined,
        endTime: rec?.endTime ? String(rec.endTime) : undefined,
        expireTime: rec?.expireTime ? String(rec.expireTime) : undefined,
        isActive: Boolean(rec?.name && !rec?.endTime),
      }));
    }
  } catch {
    // Conference history lookup is supplemental; space details already succeeded.
  }

  return {
    ...parsed,
    accessType: parsed.accessType || 'OPEN',
    entryPointAccess: parsed.entryPointAccess || 'ALL',
    activeConferenceName,
    conferenceRecords,
  };
}

export async function updateGoogleMeetSpaceSettings(
  accessToken: string,
  spaceOrCodeOrUrl: string,
  settings: {
    accessType?: GoogleMeetAccessType;
    entryPointAccess?: GoogleMeetEntryPointAccess;
  },
  fetchFn: typeof fetch = fetch
): Promise<GoogleMeetSpaceResult> {
  const token = assertMeetToken(accessToken);
  const spaceName = normalizeMeetSpaceName(spaceOrCodeOrUrl);

  const updateFields: string[] = [];
  const config: Record<string, string> = {};

  if (settings.accessType !== undefined) {
    config.accessType = normalizeAccessType(settings.accessType, 'OPEN');
    updateFields.push('config.accessType');
  }
  if (settings.entryPointAccess !== undefined) {
    config.entryPointAccess = normalizeEntryPointAccess(settings.entryPointAccess, 'ALL');
    updateFields.push('config.entryPointAccess');
  }

  if (updateFields.length === 0) {
    throw new GoogleMeetApiError('No Google Meet settings were provided to update.', 400, 'NO_SETTINGS_PROVIDED');
  }

  const updateMask = encodeURIComponent(updateFields.join(','));
  const res = await fetchFn(
    `https://meet.googleapis.com/v2/${spaceName}?updateMask=${updateMask}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ config }),
    }
  );

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.name) {
    throw buildMeetApiError(
      res.status,
      data,
      'Failed to update Google Meet space settings',
      'GOOGLE_MEET_SETTINGS_FAILED'
    );
  }

  return parseSpaceResponse(data);
}

export async function endGoogleMeetActiveConference(
  accessToken: string,
  spaceOrCodeOrUrl: string,
  fetchFn: typeof fetch = fetch
): Promise<{ ended: boolean; spaceName: string }> {
  const token = assertMeetToken(accessToken);
  const spaceName = normalizeMeetSpaceName(spaceOrCodeOrUrl);

  const res = await fetchFn(
    `https://meet.googleapis.com/v2/${spaceName}:endActiveConference`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  );

  if (res.ok) {
    return { ended: true, spaceName };
  }

  const data: any = await res.json().catch(() => ({}));
  const msg = String(data?.error?.message || data?.message || '');
  if (res.status === 404 || msg.toLowerCase().includes('no active conference') || msg.toLowerCase().includes('failed_precondition')) {
    throw new GoogleMeetApiError(
      'No active Google Meet conference is currently running in this space.',
      409,
      'NO_ACTIVE_CONFERENCE'
    );
  }

  throw buildMeetApiError(
    res.status,
    data,
    'Failed to end active Google Meet call',
    'GOOGLE_MEET_END_FAILED'
  );
}

