import { Prisma } from '@prisma/client';

const DEFAULT_MINUTES = 60;

export interface ConflictRow {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  caseId: string | null;
  caseNumber?: string | null;
  courtName?: string | null;
}

/** Overlapping appointments for the same lawyer, same firm. */
export async function findLawyerConflicts(
  tx: Prisma.TransactionClient | any,
  params: { firmId: string; lawyerId: string; startsAt: Date; endsAt?: Date | null; excludeEventId?: string },
): Promise<ConflictRow[]> {
  const dayStart = new Date(params.startsAt);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart.getTime() + 36 * 3600 * 1000);
  const start = params.startsAt.getTime();
  const end = (params.endsAt ?? new Date(start + DEFAULT_MINUTES * 60000)).getTime();

  const events = await tx.calendarEvent.findMany({
    where: {
      firmId: params.firmId,
      lawyerId: params.lawyerId,
      status: 'SCHEDULED',
      startsAt: { gte: dayStart, lt: dayEnd },
      ...(params.excludeEventId ? { id: { not: params.excludeEventId } } : {}),
    },
    include: { case: { select: { id: true, caseNumber: true, caseYear: true } }, court: { select: { name: true } } },
  });

  return events
    .filter((e: any) => {
      const s = e.startsAt.getTime();
      const en = (e.endsAt ?? new Date(s + DEFAULT_MINUTES * 60000)).getTime();
      return s < end && en > start;
    })
    .map((e: any) => ({
      id: e.id,
      title: e.title,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      caseId: e.caseId,
      caseNumber: e.case ? `${e.case.caseNumber} / ${e.case.caseYear}` : null,
      courtName: e.court?.name ?? null,
    }));
}
