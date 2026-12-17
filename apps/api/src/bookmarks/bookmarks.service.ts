import { Injectable, NotFoundException } from '@nestjs/common';
import { CaseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope, has } from '../common/types';
import { addDays, endOfCairoDay, startOfCairoDay, todayCairoKey, cairoDateKey } from '../common/time';

export type BookmarkKey =
  | 'today'
  | 'tomorrow'
  | 'experts'
  | 'reserved'
  | 'suspended'
  | 'appeal'
  | 'needs-action'
  | 'stale'
  | 'missed'
  | 'archive';

const ACTIVE: CaseStatus[] = ['NEW', 'IN_PROGRESS', 'ADJOURNED', 'AT_EXPERTS', 'RESERVED_FOR_JUDGMENT', 'SUSPENDED', 'STRUCK_OFF', 'JUDGMENT_ISSUED', 'APPEAL', 'CASSATION', 'EXECUTION'];

const SESSION_ROW = {
  include: {
    calendarEvent: true,
    court: { select: { name: true } },
    circuit: { select: { name: true } },
    lawyer: { select: { fullNameAr: true } },
  },
};

@Injectable()
export class BookmarksService {
  constructor(private prisma: PrismaService) {}

  private caseWhere(user: AuthUser, extra: Prisma.CaseWhereInput = {}): Prisma.CaseWhereInput {
    return { firmId: user.firmId, deletedAt: null, ...caseScope(user), ...extra };
  }

  private baseInclude() {
    return {
      category: { select: { nameAr: true } },
      court: { select: { name: true } },
      circuit: { select: { name: true } },
      responsibleLawyer: { select: { id: true, fullNameAr: true } },
      parties: { where: { role: 'CLIENT' as const }, select: { name: true, clientId: true } },
    };
  }

  private async sessionsOn(user: AuthUser, dateKey: string) {
    const sessions = await this.prisma.caseSession.findMany({
      where: {
        status: 'SCHEDULED',
        calendarEvent: { startsAt: { gte: startOfCairoDay(dateKey), lt: endOfCairoDay(dateKey) }, status: 'SCHEDULED' },
        case: this.caseWhere(user),
      },
      orderBy: { calendarEvent: { startsAt: 'asc' } },
      include: {
        ...SESSION_ROW.include,
        case: { include: this.baseInclude() },
      },
    });
    return sessions.map((s) => ({
      sessionId: s.id,
      caseId: s.caseId,
      startsAt: s.calendarEvent.startsAt,
      time: s.calendarEvent.startsAt,
      client: s.case.parties.map((p) => p.name).join('، '),
      caseNumber: `${s.case.caseNumber} / ${s.case.caseYear}`,
      internalNumber: s.case.internalNumber,
      category: s.case.category.nameAr,
      court: s.court?.name ?? s.case.court?.name ?? null,
      circuit: s.circuit?.name ?? s.case.circuit?.name ?? null,
      courtroom: s.courtroom ?? s.case.courtroom,
      lawyer: s.lawyer?.fullNameAr ?? s.case.responsibleLawyer?.fullNameAr ?? null,
      latestAction: s.case.latestAction,
      nextRequiredAction: s.case.nextRequiredAction,
      caseStatus: s.case.status,
    }));
  }

  async list(user: AuthUser, key: BookmarkKey, query: any = {}) {
    switch (key) {
      case 'today':
        return this.wrap(key, 'جلسات اليوم', await this.sessionsOn(user, todayCairoKey()));
      case 'tomorrow': {
        const d = addDays(new Date(), 1);
        return this.wrap(key, 'جلسات الغد', await this.sessionsOn(user, cairoDateKey(d)));
      }
      case 'missed': {
        const rows = await this.prisma.caseSession.findMany({
          where: { status: 'SCHEDULED', calendarEvent: { startsAt: { lt: new Date() } }, case: this.caseWhere(user) },
          orderBy: { calendarEvent: { startsAt: 'desc' } },
          include: { ...SESSION_ROW.include, case: { include: this.baseInclude() } },
        });
        return this.wrap(
          key,
          'جلسات فاتت بدون نتيجة مسجلة',
          rows.map((s) => ({
            sessionId: s.id,
            caseId: s.caseId,
            startsAt: s.calendarEvent.startsAt,
            client: s.case.parties.map((p) => p.name).join('، '),
            caseNumber: `${s.case.caseNumber} / ${s.case.caseYear}`,
            court: s.court?.name ?? null,
            lawyer: s.lawyer?.fullNameAr ?? null,
          })),
        );
      }
      case 'experts': {
        const cases = await this.prisma.case.findMany({
          where: this.caseWhere(user, { status: 'AT_EXPERTS' }),
          orderBy: { updatedAt: 'desc' },
          include: {
            ...this.baseInclude(),
            expertAssignments: { orderBy: { referredAt: 'desc' }, take: 1, include: { office: true, expert: true } },
          },
        });
        return this.wrap(
          key,
          'قضايا الخبراء',
          cases.map((c) => {
            const a = c.expertAssignments[0];
            return {
              caseId: c.id,
              client: c.parties.map((p) => p.name).join('، '),
              caseNumber: `${c.caseNumber} / ${c.caseYear}`,
              internalNumber: c.internalNumber,
              court: c.court?.name ?? null,
              expertOffice: a?.office?.name ?? null,
              expertName: a?.expert?.name ?? null,
              assignmentNumber: a?.assignmentNumber ?? null,
              appointmentAt: a?.appointmentAt ?? null,
              depositStatus: a?.depositStatus ?? null,
              depositAmount: a?.depositAmount ?? null,
              reportSubmittedAt: a?.reportSubmittedAt ?? null,
              nextAction: a?.nextAction ?? c.nextRequiredAction,
              lawyer: c.responsibleLawyer?.fullNameAr ?? null,
            };
          }),
        );
      }
      case 'reserved': {
        const cases = await this.prisma.case.findMany({
          where: this.caseWhere(user, { status: 'RESERVED_FOR_JUDGMENT' }),
          orderBy: { updatedAt: 'desc' },
          include: {
            ...this.baseInclude(),
            sessions: { orderBy: { calendarEvent: { startsAt: 'desc' } }, take: 1, include: { calendarEvent: true, decision: true } },
          },
        });
        return this.wrap(
          key,
          'محجوزة للحكم',
          cases.map((c) => {
            const s = c.sessions[0];
            return {
              caseId: c.id,
              client: c.parties.map((p) => p.name).join('، '),
              caseNumber: `${c.caseNumber} / ${c.caseYear}`,
              court: c.court?.name ?? null,
              circuit: c.circuit?.name ?? null,
              reservedAt: s?.decision?.reservedForJudgmentAt ?? s?.calendarEvent.startsAt ?? null,
              judgmentAnnouncementAt: s?.decision?.judgmentAnnouncementAt ?? null,
              lawyer: c.responsibleLawyer?.fullNameAr ?? null,
            };
          }),
        );
      }
      case 'suspended': {
        const cases = await this.prisma.case.findMany({
          where: this.caseWhere(user, { status: 'SUSPENDED' }),
          orderBy: { updatedAt: 'desc' },
          include: {
            ...this.baseInclude(),
            sessions: { orderBy: { calendarEvent: { startsAt: 'desc' } }, take: 1, include: { calendarEvent: true, decision: true } },
          },
        });
        return this.wrap(
          key,
          'القضايا الموقوفة',
          cases.map((c) => {
            const d = c.sessions[0]?.decision;
            return {
              caseId: c.id,
              client: c.parties.map((p) => p.name).join('، '),
              caseNumber: `${c.caseNumber} / ${c.caseYear}`,
              suspensionType: d?.suspensionType ?? null,
              suspensionReason: d?.suspensionReason ?? null,
              suspensionDate: d?.suspensionDate ?? null,
              reviewDate: d?.reviewDate ?? null,
              requiredProcedure: d?.requiredProcedure ?? c.nextRequiredAction,
              lawyer: c.responsibleLawyer?.fullNameAr ?? null,
            };
          }),
        );
      }
      case 'appeal': {
        const deadlines = await this.prisma.legalDeadline.findMany({
          where: {
            actionTakenAt: null,
            reviewStatus: { notIn: ['CANCELLED'] },
            case: this.caseWhere(user),
          },
          include: {
            case: { include: this.baseInclude() },
            judgment: true,
            responsibleLawyer: { select: { fullNameAr: true } },
          },
        });
        const now = Date.now();
        const rows = deadlines
          .map((d) => {
            const end = d.approvedEndDate ?? d.calculatedEndDate;
            const days = end ? Math.ceil((end.getTime() - now) / 86400000) : null;
            return {
              deadlineId: d.id,
              caseId: d.caseId,
              client: d.case.parties.map((p) => p.name).join('، '),
              caseNumber: `${d.case.caseNumber} / ${d.case.caseYear}`,
              procedureKey: d.procedureKey,
              judgmentDate: d.judgment?.judgmentDate ?? null,
              startDate: d.approvedStartDate ?? d.startDate,
              endDate: end,
              daysRemaining: days,
              reviewStatus: d.reviewStatus,
              ruleVersion: d.ruleVersion,
              actionTakenAt: d.actionTakenAt,
              lawyer: d.responsibleLawyer?.fullNameAr ?? null,
              isCalculatedOnly: d.reviewStatus !== 'APPROVED' && d.reviewStatus !== 'ACTION_TAKEN',
            };
          })
          .sort((a, b) => (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999));
        return this.wrap(key, 'مواعيد الطعون', rows);
      }
      case 'needs-action': {
        const cases = await this.prisma.case.findMany({
          where: this.caseWhere(user, { status: { in: ACTIVE }, nextRequiredAction: { not: null } }),
          orderBy: { updatedAt: 'desc' },
          include: this.baseInclude(),
        });
        return this.wrap(
          key,
          'قضايا تحتاج إجراء',
          cases.map((c) => ({
            caseId: c.id,
            client: c.parties.map((p) => p.name).join('، '),
            caseNumber: `${c.caseNumber} / ${c.caseYear}`,
            requiredAction: c.nextRequiredAction,
            status: c.status,
            lawyer: c.responsibleLawyer?.fullNameAr ?? null,
          })),
        );
      }
      case 'stale': {
        const days = Number(query?.days ?? 30);
        const cutoff = addDays(new Date(), -Math.max(1, days));
        const cases = await this.prisma.case.findMany({
          where: this.caseWhere(user, { status: { in: ACTIVE }, updatedAt: { lt: cutoff } }),
          orderBy: { updatedAt: 'asc' },
          include: this.baseInclude(),
        });
        return this.wrap(
          key,
          `قضايا لم يتم تحديثها منذ ${days} يومًا`,
          cases.map((c) => ({
            caseId: c.id,
            client: c.parties.map((p) => p.name).join('، '),
            caseNumber: `${c.caseNumber} / ${c.caseYear}`,
            status: c.status,
            lastUpdatedAt: c.updatedAt,
            lawyer: c.responsibleLawyer?.fullNameAr ?? null,
          })),
        );
      }
      case 'archive': {
        const cases = await this.prisma.case.findMany({
          where: this.caseWhere(user, { status: 'ARCHIVED' }),
          orderBy: { archivedAt: 'desc' },
          include: this.baseInclude(),
        });
        return this.wrap(
          key,
          'الأرشيف',
          cases.map((c) => ({
            caseId: c.id,
            client: c.parties.map((p) => p.name).join('، '),
            caseNumber: `${c.caseNumber} / ${c.caseYear}`,
            archivedAt: c.archivedAt,
            archiveReason: c.archiveReason,
          })),
        );
      }
      default:
        throw new NotFoundException('علامة مرجعية غير معروفة');
    }
  }

  private wrap(key: string, title: string, rows: any[]) {
    return { key, title, count: rows.length, rows };
  }

  async counts(user: AuthUser) {
    const keys: BookmarkKey[] = ['today', 'tomorrow', 'experts', 'reserved', 'suspended', 'appeal', 'needs-action', 'stale', 'missed', 'archive'];
    const out: Record<string, number> = {};
    for (const k of keys) {
      const res = await this.list(user, k);
      out[k] = res.count;
    }
    return out;
  }
}
