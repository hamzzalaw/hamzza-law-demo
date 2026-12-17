import { Prisma } from '@prisma/client';
import { addDays, dateOnly } from '../common/time';

export interface RuleLike {
  id: string;
  baseDays: number;
  dayType: 'CALENDAR' | 'WORKING';
  version: number;
}

/**
 * Durations come from the database (DeadlineRule), never from code.
 * Working-day mode skips Friday/Saturday and the firm's official holidays.
 * The result is always a *proposal*: reviewStatus stays CALCULATED until a
 * lawyer approves it.
 */
export async function calculateEndDate(
  tx: Prisma.TransactionClient | any,
  firmId: string,
  rule: RuleLike,
  startDate: Date,
): Promise<Date> {
  if (rule.dayType === 'CALENDAR') {
    return new Date(startDate.getTime() + rule.baseDays * 86400000);
  }

  const holidays = await tx.officialHoliday.findMany({ where: { firmId } });
  const holidayKeys = new Set(holidays.map((h: any) => h.date.toISOString().slice(0, 10)));

  let cursor = new Date(startDate.getTime());
  let remaining = rule.baseDays;
  let guard = 0;
  while (remaining > 0 && guard < 2000) {
    guard += 1;
    cursor = addDays(cursor, 1);
    const dow = cursor.getUTCDay(); // 5=Fri, 6=Sat
    if (dow === 5 || dow === 6) continue;
    if (holidayKeys.has(cursor.toISOString().slice(0, 10))) continue;
    remaining -= 1;
  }
  return cursor;
}

export function deadlineKey(startDate: Date): string {
  return startDate.toISOString().slice(0, 10);
}

export { dateOnly };
