/**
 * Shared time display helpers.
 * The database stores 24-hour strings ("09:39:13"). The UI shows 12-hour time.
 * Values already carrying AM/PM are returned unchanged, so calling twice is safe.
 */

export function formatTime12h(value?: string | null): string {
  if (value === undefined || value === null) return '--:--';
  const clean = String(value).trim();
  if (!clean) return '--:--';

  // Already 12-hour: keep it, just tidy the spacing and case.
  if (/\b(AM|PM)\b/i.test(clean)) {
    return clean.replace(/\s+/g, ' ').toUpperCase();
  }

  const match = clean.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return clean;

  const hours24 = Number(match[1]);
  if (Number.isNaN(hours24) || hours24 > 23) return clean;

  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const hh = String(hours12).padStart(2, '0');
  const minutes = match[2];
  const seconds = match[3];

  return seconds ? `${hh}:${minutes}:${seconds} ${period}` : `${hh}:${minutes} ${period}`;
}

/** "09:00 - 17:00" becomes "09:00 AM - 05:00 PM" for shift labels. */
export function formatShiftRange(start?: string | null, end?: string | null): string {
  return `${formatTime12h(start)} - ${formatTime12h(end)}`;
}

/** Format late minutes as "45m" or "1h 15m" when 60 minutes or more. */
export function formatLateDuration(minutes?: number | null): string {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
