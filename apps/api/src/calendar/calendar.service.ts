import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { startOfCairoDay, endOfCairoDay, todayCairoKey } from '../common/time';

@Injectable()
export class CalendarService {
  constructor(private prisma: PrismaService) {}

  async range(user: AuthUser, query: any) {
    const from = startOfCairoDay(query?.from ?? todayCairoKey());
    const to = endOfCairoDay(query?.to ?? query?.from ?? todayCairoKey());
    const where: Prisma.CalendarEventWhereInput = {
      firmId: user.firmId,
      startsAt: { gte: from, lt: to },
      ...(query?.type ? { type: { in: String(query.type).split(',') as any } } : {}),
      ...(query?.lawyerId ? { lawyerId: String(query.lawyerId) } : {}),
      ...(query?.courtId ? { courtId: String(query.courtId) } : {}),
      ...(query?.caseId ? { caseId: String(query.caseId) } : {}),
      ...(query?.status ? { status: String(query.status) as any } : { status: { not: 'CANCELLED' } }),
    };
    if (query?.categoryId) where.case = { categoryId: String(query.categoryId) };
    if (!user.permissions.has('case:read:all')) {
      where.AND = [{ OR: [{ lawyerId: user.id }, { case: { ...caseScope(user) } }, { caseId: null, lawyerId: user.id }] }];
    }

    const events = await this.prisma.calendarEvent.findMany({
      where,
      orderBy: { startsAt: 'asc' },
      take: 500,
      include: {
        case: {
          select: {
            id: true,
            caseNumber: true,
            caseYear: true,
            status: true,
            category: { select: { nameAr: true } },
            parties: { where: { role: 'CLIENT' }, select: { name: true, clientId: true } },
          },
        },
        court: { select: { name: true } },
        circuit: { select: { name: true } },
        lawyer: { select: { id: true, fullNameAr: true } },
        session: { select: { id: true, status: true, decisionType: true } },
      },
    });

    return events.map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      allDay: e.allDay,
      status: e.status,
      location: e.location,
      caseId: e.caseId,
      caseNumber: e.case ? `${e.case.caseNumber} / ${e.case.caseYear}` : null,
      caseStatus: e.case?.status ?? null,
      category: e.case?.category?.nameAr ?? null,
      clients: e.case?.parties.map((p) => p.name) ?? [],
      court: e.court?.name ?? null,
      circuit: e.circuit?.name ?? null,
      lawyer: e.lawyer?.fullNameAr ?? null,
      sessionId: e.session?.id ?? null,
      sessionStatus: e.session?.status ?? null,
      decisionType: e.session?.decisionType ?? null,
    }));
  }
}
