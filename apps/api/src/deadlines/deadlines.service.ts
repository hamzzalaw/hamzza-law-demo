import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';
import { optionalDate, optionalString, requiredDate } from '../common/validate';
import { dateOnly } from '../common/time';

@Injectable()
export class DeadlinesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async list(user: AuthUser) {
    const rows = await this.prisma.legalDeadline.findMany({
      where: { case: { firmId: user.firmId, deletedAt: null } },
      include: {
        case: { include: { parties: { where: { role: 'CLIENT' }, select: { name: true } }, court: { select: { name: true } } } },
        judgment: true,
        rule: true,
        responsibleLawyer: { select: { fullNameAr: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const now = Date.now();
    return rows.map((d) => {
      const end = d.approvedEndDate ?? d.calculatedEndDate;
      return {
        id: d.id,
        caseId: d.caseId,
        caseNumber: `${d.case.caseNumber} / ${d.case.caseYear}`,
        client: d.case.parties.map((p) => p.name).join('، '),
        court: d.case.court?.name ?? null,
        procedureKey: d.procedureKey,
        ruleBaseDays: d.rule?.baseDays ?? null,
        ruleVersion: d.ruleVersion,
        startDate: d.approvedStartDate ?? d.startDate,
        calculatedEndDate: d.calculatedEndDate,
        approvedEndDate: d.approvedEndDate,
        endDate: end,
        daysRemaining: end ? Math.ceil((end.getTime() - now) / 86400000) : null,
        reviewStatus: d.reviewStatus,
        actionTakenAt: d.actionTakenAt,
        legalNotes: d.legalNotes,
        lawyer: d.responsibleLawyer?.fullNameAr ?? null,
        judgmentDate: d.judgment?.judgmentDate ?? null,
        disclaimer: 'الميعاد استرشادي ويجب أن يراجعه المحامي.',
      };
    });
  }

  async review(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const deadline = await this.prisma.legalDeadline.findFirst({ where: { id, case: { firmId: user.firmId } }, include: { rule: true } });
    if (!deadline) throw new NotFoundException('الميعاد غير موجود');
    const approvedStart = requiredDate(body?.approvedStartDate ?? deadline.startDate.toISOString().slice(0, 10), 'تاريخ بداية الميعاد');
    const approvedEnd = requiredDate(body?.approvedEndDate ?? (deadline.calculatedEndDate ?? deadline.startDate).toISOString().slice(0, 10), 'تاريخ نهاية الميعاد');
    if (dateOnly(approvedEnd).getTime() < dateOnly(approvedStart).getTime()) {
      throw new BadRequestException('تاريخ نهاية الميعاد قبل بدايته');
    }
    const legalNotes = optionalString(body?.legalNotes, 'الملاحظات القانونية', 4000);
    if (!legalNotes) throw new BadRequestException('اعتماد الميعاد يحتاج ملاحظة قانونية توضح أساسه');

    await this.prisma.$transaction(async (tx) => {
      await tx.legalDeadline.update({
        where: { id },
        data: {
          approvedStartDate: dateOnly(approvedStart),
          approvedEndDate: dateOnly(approvedEnd),
          reviewStatus: 'APPROVED',
          reviewedById: user.id,
          reviewedAt: new Date(),
          legalNotes,
        },
      });
      if (deadline.calendarEventId) {
        await tx.calendarEvent.update({
          where: { id: deadline.calendarEventId },
          data: { startsAt: new Date(dateOnly(approvedEnd).getTime() + 9 * 3600000) },
        });
        await tx.calendarEventHistory.create({
          data: { eventId: deadline.calendarEventId, changeType: 'DEADLINE_APPROVED', after: { approvedEnd } as any, changedById: user.id },
        });
      }
      await this.audit.log(tx, user, meta, {
        action: 'deadline.review',
        entityType: 'LegalDeadline',
        entityId: id,
        before: { reviewStatus: deadline.reviewStatus, calculatedEnd: deadline.calculatedEndDate },
        after: { reviewStatus: 'APPROVED', approvedStart, approvedEnd, ruleVersion: deadline.ruleVersion },
      });
    });
    return { ok: true };
  }

  async recordAction(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const deadline = await this.prisma.legalDeadline.findFirst({ where: { id, case: { firmId: user.firmId } } });
    if (!deadline) throw new NotFoundException('الميعاد غير موجود');
    const actionTakenAt = requiredDate(body?.actionTakenAt, 'تاريخ اتخاذ الإجراء');
    const reference = optionalString(body?.actionReference, 'مرجع الإجراء', 300);

    await this.prisma.$transaction(async (tx) => {
      await tx.legalDeadline.update({
        where: { id },
        data: { actionTakenAt: dateOnly(actionTakenAt), actionReference: reference, reviewStatus: 'ACTION_TAKEN' },
      });
      if (deadline.calendarEventId) {
        await tx.calendarEvent.update({ where: { id: deadline.calendarEventId }, data: { status: 'COMPLETED' } });
      }
      await tx.caseAction.create({
        data: {
          caseId: deadline.caseId,
          type: 'DEADLINE_ACTION_TAKEN',
          title: 'اتخاذ إجراء الميعاد القانوني',
          description: `${deadline.procedureKey} — ${reference ?? ''}`.trim(),
          createdById: user.id,
        },
      });
      await this.audit.log(tx, user, meta, {
        action: 'deadline.action_taken',
        entityType: 'LegalDeadline',
        entityId: id,
        after: { actionTakenAt, reference },
      });
    });
    return { ok: true };
  }
}
