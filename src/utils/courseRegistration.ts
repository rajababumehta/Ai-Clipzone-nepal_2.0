export function parseRegistrationCloseTimestamp(rawDate?: string | null): number | null {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);
    if (
      endOfDay.getFullYear() !== year ||
      endOfDay.getMonth() !== month - 1 ||
      endOfDay.getDate() !== day
    ) {
      return null;
    }
    return endOfDay.getTime();
  }

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isCourseRegistrationClosed(
  closeDate?: string | null,
  nowMs: number = Date.now()
): boolean {
  const closeTs = parseRegistrationCloseTimestamp(closeDate);
  if (closeTs === null) return false;
  return nowMs > closeTs;
}

export function formatRegistrationCloseDate(rawDate?: string | null): string {
  const closeTs = parseRegistrationCloseTimestamp(rawDate);
  if (closeTs === null) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(closeTs));
  } catch {
    return (rawDate || '').trim();
  }
}
