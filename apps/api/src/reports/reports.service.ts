import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { addDays, cairoDateKey, endOfCairoDay, startOfCairoDay, todayCairoKey } from '../common/time';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  private range(query: any) {
    const from = String(query?.from ?? cairoDateKey(addDays(new Date(), -30)));
    const to = String(query?.to ?? todayCairoKey());
    return { from, to, fromAt: startOfCairoDay(from), toAt: endOfCairoDay(to) };
  }

  async summary(user: AuthUser, query: any) {
    const { from, to, fromAt, toAt } = this.range(query);
    const caseWhere = { firmId: user.firmId, deletedAt: null, ...caseScope(user) };

    const [byStatus, byCategory, byCourt, byLawyer, archivedInRange, tasks] = await Promise.all([
      this.prisma.case.groupBy({ by: ['status'], where: caseWhere, _count: { _all: true } }),
      this.prisma.case.groupBy({ by: ['categoryId'], where: caseWhere, _count: { _all: true } }),
      this.prisma.case.groupBy({ by: ['courtId'], where: caseWhere, _count: { _all: true } }),
      this.prisma.case.groupBy({ by: ['responsibleLawyerId'], where: caseWhere, _count: { _all: true } }),
      this.prisma.case.count({ where: { ...caseWhere, status: 'ARCHIVED', archivedAt: { gte: fromAt, lt: toAt } } }),
      this.prisma.task.findMany({ where: { firmId: user.firmId }, select: { status: true, dueDate: true } }),
    ]);

    const [categories, courts, users] = await Promise.all([
      this.prisma.caseCategory.findMany({ where: { firmId: user.firmId } }),
      this.prisma.court.findMany({ where: { firmId: user.firmId } }),
      this.prisma.user.findMany({ where: { firmId: user.firmId }, select: { id: true, fullNameAr: true } }),
    ]);
    const nameOf = (list: { id: string }[], map: (x: any) => string, id: string | null) => {
      const found = list.find((x) => x.id === id);
      return found ? map(found) : 'غير محدد';
    };

    const sessions = await this.prisma.caseSession.findMany({
      where: { case: caseWhere, calendarEvent: { startsAt: { gte: fromAt, lt: toAt } } },
      select: { status: true, decisionType: true, calendarEvent: { select: { startsAt: true } } },
    });

    return {
      range: { from, to },
      cases: {
        total: byStatus.reduce((a, b) => a + b._count._all, 0),
        byStatus: byStatus.map((r) => ({ status: r.status, count: r._count._all })),
        byCategory: byCategory
          .map((r) => ({ name: nameOf(categories, (c: any) => c.nameAr, r.categoryId), count: r._count._all }))
          .sort((a, b) => b.count - a.count),
        byCourt: byCourt
          .map((r) => ({ name: nameOf(courts, (c: any) => c.name, r.courtId), count: r._count._all }))
          .sort((a, b) => b.count - a.count),
        byLawyer: byLawyer
          .map((r) => ({ name: nameOf(users, (u: any) => u.fullNameAr, r.responsibleLawyerId), count: r._count._all }))
          .sort((a, b) => b.count - a.count),
        archivedInRange,
      },
      sessions: {
        total: sessions.length,
        byDecision: Object.entries(
          sessions.reduce<Record<string, number>>((acc, s) => {
            const k = s.decisionType ?? s.status;
            acc[k] = (acc[k] ?? 0) + 1;
            return acc;
          }, {}),
        ).map(([key, count]) => ({ key, count })),
      },
      tasks: {
        total: tasks.length,
        completed: tasks.filter((t) => t.status === 'COMPLETED').length,
        overdue: tasks.filter((t) => ['NEW', 'IN_PROGRESS'].includes(t.status) && t.dueDate && t.dueDate.getTime() < Date.now()).length,
      },
    };
  }

  async hearingRoll(user: AuthUser, query: any) {
    const date = String(query?.date ?? todayCairoKey());
    const sessions = await this.prisma.caseSession.findMany({
      where: {
        status: 'SCHEDULED',
        calendarEvent: { startsAt: { gte: startOfCairoDay(date), lt: endOfCairoDay(date) } },
        case: { firmId: user.firmId, deletedAt: null, ...caseScope(user) },
      },
      orderBy: { calendarEvent: { startsAt: 'asc' } },
      include: {
        calendarEvent: true,
        court: true,
        circuit: true,
        lawyer: { select: { fullNameAr: true } },
        case: {
          include: {
            category: true,
            court: true,
            circuit: true,
            responsibleLawyer: { select: { fullNameAr: true } },
            parties: { where: { role: 'CLIENT' }, select: { name: true } },
          },
        },
      },
    });

    return {
      date,
      count: sessions.length,
      rows: sessions.map((s) => ({
        time: s.calendarEvent.startsAt,
        client: s.case.parties.map((p) => p.name).join('، '),
        caseNumber: `${s.case.caseNumber} / ${s.case.caseYear}`,
        category: s.case.category.nameAr,
        court: s.court?.name ?? s.case.court?.name ?? null,
        circuit: s.circuit?.name ?? s.case.circuit?.name ?? null,
        courtroom: s.courtroom ?? s.case.courtroom ?? null,
        lawyer: s.lawyer?.fullNameAr ?? s.case.responsibleLawyer?.fullNameAr ?? null,
        preparation: s.case.nextRequiredAction ?? null,
        notes: s.case.notes ?? null,
      })),
    };
  }

  async casesCsv(user: AuthUser, query: any) {
    const where: any = { firmId: user.firmId, deletedAt: null, ...caseScope(user) };
    if (query?.status) where.status = String(query.status);
    if (query?.archived === 'true') where.status = 'ARCHIVED';
    else if (query?.archived !== 'all' && !query?.status) where.status = { not: 'ARCHIVED' };

    const cases = await this.prisma.case.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        category: true,
        court: true,
        circuit: true,
        responsibleLawyer: { select: { fullNameAr: true } },
        parties: { where: { role: 'CLIENT' }, select: { name: true } },
      },
    });

    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['رقم الملف الداخلي', 'رقم القضية', 'السنة', 'الموكل', 'النوع', 'المحكمة', 'الدائرة', 'الحالة', 'المحامي المسؤول', 'تاريخ القيد', 'آخر إجراء'];
    const lines = [header.join(',')];
    for (const c of cases) {
      lines.push(
        [
          c.internalNumber,
          c.caseNumber,
          c.caseYear,
          c.parties.map((p) => p.name).join('، '),
          c.category.nameAr,
          c.court?.name ?? '',
          c.circuit?.name ?? '',
          c.status,
          c.responsibleLawyer?.fullNameAr ?? '',
          c.registeredAt.toISOString().slice(0, 10),
          c.latestAction ?? '',
        ]
          .map(esc)
          .join(','),
      );
    }
    // BOM so Excel opens Arabic correctly.
    return '\uFEFF' + lines.join('\r\n');
  }
}
