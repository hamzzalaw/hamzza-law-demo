import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { addDays, endOfCairoDay, startOfCairoDay, todayCairoKey, cairoDateKey } from '../common/time';

const ACTIVE = ['NEW', 'IN_PROGRESS', 'ADJOURNED', 'AT_EXPERTS', 'RESERVED_FOR_JUDGMENT', 'SUSPENDED', 'STRUCK_OFF', 'JUDGMENT_ISSUED', 'APPEAL', 'CASSATION', 'EXECUTION'] as const;

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  private caseWhere(user: AuthUser, extra: Prisma.CaseWhereInput = {}): Prisma.CaseWhereInput {
    return { firmId: user.firmId, deletedAt: null, ...caseScope(user), ...extra };
  }

  async summary(user: AuthUser) {
    const today = todayCairoKey();
    const tomorrowKey = cairoDateKey(addDays(new Date(), 1));
    const todayFrom = startOfCairoDay(today);
    const todayTo = endOfCairoDay(today);
    const tomorrowFrom = startOfCairoDay(tomorrowKey);
    const tomorrowTo = endOfCairoDay(tomorrowKey);
    const weekTo = endOfCairoDay(cairoDateKey(addDays(new Date(), 7)));
    const monthTo = endOfCairoDay(cairoDateKey(addDays(new Date(), 30)));

    const caseBase = this.caseWhere(user);
    const byCategory = await this.prisma.case.groupBy({ by: ['categoryId'], where: caseBase, _count: { _all: true } });
    const categories = await this.prisma.caseCategory.findMany({ where: { firmId: user.firmId } });
    const catName = new Map(categories.map((c) => [c.id, c.nameAr]));

    const [total, archived, activeCount, experts, reserved, suspended, completed, clients, overdueTasks, struckOff] = await Promise.all([
      this.prisma.case.count({ where: caseBase }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: 'ARCHIVED' }) }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: { in: ACTIVE as any } }) }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: 'AT_EXPERTS' }) }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: 'RESERVED_FOR_JUDGMENT' }) }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: 'SUSPENDED' }) }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: 'COMPLETED' }) }),
      this.prisma.client.count({ where: { firmId: user.firmId, deletedAt: null } }),
      this.prisma.task.count({ where: { firmId: user.firmId, status: { in: ['NEW', 'IN_PROGRESS'] }, dueDate: { lt: new Date() } } }),
      this.prisma.case.count({ where: this.caseWhere(user, { status: 'STRUCK_OFF' }) }),
    ]);

    const sessionInclude = {
      case: {
        include: {
          category: { select: { nameAr: true } },
          court: { select: { name: true } },
          circuit: { select: { name: true } },
          responsibleLawyer: { select: { fullNameAr: true } },
          parties: { where: { role: 'CLIENT' as const }, select: { name: true } },
        },
      },
      court: { select: { name: true } },
      circuit: { select: { name: true } },
      lawyer: { select: { fullNameAr: true } },
    };

    const [todaySessions, tomorrowSessions, weekSessions, missedSessions] = await Promise.all([
      this.prisma.caseSession.findMany({
        where: { status: 'SCHEDULED', calendarEvent: { startsAt: { gte: todayFrom, lt: todayTo } }, case: caseBase },
        orderBy: { calendarEvent: { startsAt: 'asc' } },
        include: { calendarEvent: true, ...sessionInclude },
      }),
      this.prisma.caseSession.count({ where: { status: 'SCHEDULED', calendarEvent: { startsAt: { gte: tomorrowFrom, lt: tomorrowTo } }, case: caseBase } }),
      this.prisma.caseSession.count({ where: { status: 'SCHEDULED', calendarEvent: { startsAt: { gte: todayFrom, lt: weekTo } }, case: caseBase } }),
      this.prisma.caseSession.findMany({
        where: { status: 'SCHEDULED', calendarEvent: { startsAt: { lt: new Date() } }, case: caseBase },
        orderBy: { calendarEvent: { startsAt: 'asc' } },
        take: 20,
        include: { calendarEvent: true, ...sessionInclude },
      }),
    ]);

    const deadlines = await this.prisma.legalDeadline.findMany({
      where: { actionTakenAt: null, reviewStatus: { notIn: ['CANCELLED'] }, case: caseBase },
      include: { case: { include: { parties: { where: { role: 'CLIENT' }, select: { name: true } } } }, judgment: true },
    });
    const now = Date.now();
    const deadlineRows = deadlines
      .map((d) => {
        const end = d.approvedEndDate ?? d.calculatedEndDate;
        return {
          deadlineId: d.id,
          caseId: d.caseId,
          caseNumber: `${d.case.caseNumber} / ${d.case.caseYear}`,
          client: d.case.parties.map((p) => p.name).join('، '),
          procedureKey: d.procedureKey,
          endDate: end,
          daysRemaining: end ? Math.ceil((end.getTime() - now) / 86400000) : null,
          reviewStatus: d.reviewStatus,
        };
      })
      .sort((a, b) => (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999));
    const criticalDeadlines = deadlineRows.filter((d) => d.daysRemaining !== null && d.daysRemaining <= 7);

    const expertAppointments = await this.prisma.expertAssignment.findMany({
      where: { appointmentAt: { gte: new Date(), lte: addDays(new Date(), 14) }, case: caseBase },
      include: { case: { select: { id: true, caseNumber: true, caseYear: true } }, office: { select: { name: true } } },
      orderBy: { appointmentAt: 'asc' },
    });

    const recentActivity = await this.prisma.auditLog.findMany({
      where: { firmId: user.firmId },
      orderBy: { createdAt: 'desc' },
      take: 15,
      include: { actor: { select: { fullNameAr: true } } },
    });

    const upcoming = await this.prisma.caseSession.findMany({
      where: { status: 'SCHEDULED', calendarEvent: { startsAt: { gte: todayTo, lt: monthTo } }, case: caseBase },
      orderBy: { calendarEvent: { startsAt: 'asc' } },
      take: 50,
      include: { calendarEvent: true, ...sessionInclude },
    });

    const sessionRow = (s: any) => ({
      sessionId: s.id,
      caseId: s.caseId,
      startsAt: s.calendarEvent.startsAt,
      client: s.case.parties.map((p: any) => p.name).join('، '),
      caseNumber: `${s.case.caseNumber} / ${s.case.caseYear}`,
      category: s.case.category.nameAr,
      court: s.court?.name ?? s.case.court?.name ?? null,
      circuit: s.circuit?.name ?? s.case.circuit?.name ?? null,
      lawyer: s.lawyer?.fullNameAr ?? s.case.responsibleLawyer?.fullNameAr ?? null,
      latestAction: s.case.latestAction,
      nextRequiredAction: s.case.nextRequiredAction ?? s.nextRequiredAction,
    });

    const bucket = (from: Date, to: Date) => upcoming.filter((s) => s.calendarEvent.startsAt >= from && s.calendarEvent.startsAt < to).map(sessionRow);

    return {
      generatedAt: new Date(),
      timezone: 'Africa/Cairo',
      counters: {
        totalCases: total,
        activeCases: activeCount,
        archivedCases: archived,
        completedCases: completed,
        expertCases: experts,
        reservedForJudgment: reserved,
        suspendedCases: suspended,
        struckOffCases: struckOff,
        todaySessions: todaySessions.length,
        tomorrowSessions,
        weekSessions,
        criticalDeadlines: criticalDeadlines.length,
        clients,
        overdueTasks,
        byCategory: byCategory.map((c) => ({ categoryId: c.categoryId, name: catName.get(c.categoryId) ?? '—', count: c._count._all })),
      },
      todaySessions: todaySessions.map(sessionRow),
      upcoming: {
        tomorrow: bucket(tomorrowFrom, tomorrowTo),
        next3Days: bucket(tomorrowFrom, endOfCairoDay(cairoDateKey(addDays(new Date(), 3)))),
        next7Days: bucket(tomorrowFrom, weekTo),
        next30Days: bucket(tomorrowFrom, monthTo),
      },
      alerts: {
        missedSessions: missedSessions.map(sessionRow),
        criticalDeadlines,
        expertAppointments: expertAppointments.map((a) => ({
          id: a.id,
          caseId: a.caseId,
          caseNumber: `${a.case.caseNumber} / ${a.case.caseYear}`,
          office: a.office?.name ?? null,
          appointmentAt: a.appointmentAt,
          depositStatus: a.depositStatus,
        })),
        overdueTasks,
      },
      recentActivity: recentActivity.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        actor: a.actor?.fullNameAr ?? 'النظام',
        at: a.createdAt,
      })),
    };
  }
}
