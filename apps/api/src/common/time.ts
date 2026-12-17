export const CAIRO = 'Africa/Cairo';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: CAIRO,
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export function cairoOffsetMinutes(at: Date): number {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(at)) p[part.type] = part.value;
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour === '24' ? '00' : p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return (asUtc - at.getTime()) / 60000;
}

/** Build a UTC instant from Cairo wall-clock parts ('YYYY-MM-DD' + 'HH:mm'). */
export function cairoDateTime(dateStr: string, timeStr = '09:00'): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
  if (!y || !m || !d) throw new Error('تاريخ غير صالح');
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = cairoOffsetMinutes(new Date(guess));
  return new Date(guess - offset * 60000);
}

/** Date-only column (@db.Date): stored as UTC midnight of the Cairo calendar date. */
export function dateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) throw new Error('تاريخ غير صالح');
  return new Date(Date.UTC(y, m - 1, d));
}

export function cairoDateKey(at: Date): string {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(at)) p[part.type] = part.value;
  return `${p.year}-${p.month}-${p.day}`;
}

export function startOfCairoDay(dateStr: string): Date {
  return cairoDateTime(dateStr, '00:00');
}

export function endOfCairoDay(dateStr: string): Date {
  return new Date(startOfCairoDay(dateStr).getTime() + 24 * 3600 * 1000);
}

export function addDays(at: Date, days: number): Date {
  return new Date(at.getTime() + days * 24 * 3600 * 1000);
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / (24 * 3600 * 1000));
}

export function todayCairoKey(): string {
  return cairoDateKey(new Date());
}
