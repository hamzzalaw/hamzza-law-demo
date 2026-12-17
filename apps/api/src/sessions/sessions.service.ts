import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CaseStatus, DecisionType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta, caseScope } from '../common/types';
import { cairoDateTime, dateOnly } from '../common/time';
import { findLawyerConflicts } from '../common/conflicts';
import { optionalDate, optionalDecimal, optionalString, optionalTime, requiredDate, requiredString, oneOf } from '../common/validate';
import { calculateEndDate } from '../deadlines/deadline-engine';

const DECISION_TYPES = ['ADJOURNED', 'RESERVED_FOR_JUDGMENT', 'REFERRED_TO_EXPERT', 'SUSPENDED', 'STRUCK_OFF', 'JUDGMENT', 'OTHER'] as const;

const STATUS_FOR_DECISION: Partial<Record<DecisionType, CaseStatus>> = {
  ADJOURNED: 'ADJOURNED',
  RESERVED_FOR_JUDGMENT: 'RESERVED_FOR_JUDGMENT',
  REFERRED_TO_EXPERT: 'AT_EXPERTS',
  SUSPENDED: 'SUSPENDED',
  STRUCK_OFF: 'STRUCK_OFF',
  JUDGMENT: 'JUDGMENT_ISSUED',
};

@Injectable()
export class SessionsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private async loadCase(user: AuthUser, caseId: string) {
    const c = await this.prisma.case.findFirst({
      where: { id: caseId, firmId: user.firmId, deletedAt: null, ...caseScope(user) },
      include: { court: true, circuit: true },
    });
    if (!c) throw new NotFoundException('القضية غير موجودة أو غير مصرح لك بالوصول إليها');
    if (c.status === 'ARCHIVED') throw new ForbiddenException('القضية مؤرشفة');
    return c;
  }

  async list(user: AuthUser, caseId: string) {
    await this.loadCase(user, caseId);
    return this.prisma.caseSession.findMany({
      where: { caseId },
      orderBy: { calendarEvent: { startsAt: 'desc' } },
      include: { calendarEvent: true, court: true, circuit: true, lawyer: { select: { id: true, fullNameAr: true } }, decision: true },
    });
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const caseId = requiredString(body?.caseId, 'القضية');
    const c = await this.loadCase(user, caseId);
    const dateStr = requiredDate(body?.date, 'تاريخ الجلسة');
    const timeStr = optionalTime(body?.time);
    const startsAt = cairoDateTime(dateStr, timeStr);
    const lawyerId = optionalString(body?.lawyerId, 'المحامي') ?? c.responsibleLawyerId ?? user.id;
    const courtId = optionalString(body?.courtId, 'المحكمة') ?? c.courtId;
    const circuitId = optionalString(body?.circuitId, 'الدائرة') ?? c.circuitId;
    const courtroom = optionalString(body?.courtroom, 'قاعة الجلسة', 100) ?? c.courtroom;

    const conflicts = await findLawyerConflicts(this.prisma, { firmId: user.firmId, lawyerId, startsAt });
    if (conflicts.length && !body?.overrideConflict) {
      throw new ConflictException({
        message: 'عند نفس المحامي موعد تاني في نفس الوقت',
        conflicts: conflicts.map((x) => ({ ...x, startsAt: x.startsAt.toISOString() })),
      });
    }
    if (conflicts.length && body?.overrideConflict && !optionalString(body?.overrideReason, 'سبب التجاوز', 500)) {
      throw new BadRequestException('لازم تكتب سبب تجاوز تعارض المواعيد');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const event = await tx.calendarEvent.create({
        data: {
          firmId: user.firmId,
          type: 'COURT_SESSION',
          title: `جلسة ${c.caseNumber} / ${c.caseYear}`,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 60 * 60000),
          caseId,
          lawyerId,
          courtId,
          circuitId,
          location: courtroom,
          notes: optionalString(body?.notes, 'ملاحظات الجلسة', 2000),
        },
      });
      const session = await tx.caseSession.create({
        data: {
          caseId,
          calendarEventId: event.id,
          courtId,
          circuitId,
          courtroom,
          lawyerId,
          createdById: user.id,
        },
        include: { calendarEvent: true },
      });
      await tx.caseAction.create({
        data: {
          caseId,
          type: 'SESSION_SCHEDULED',
          title: 'جدولة جلسة',
          description: `جلسة بتاريخ ${dateStr} ${timeStr}`,
          sessionId: session.id,
          createdById: user.id,
        },
      });
      await this.audit.log(tx, user, meta, {
        action: 'session.create',
        entityType: 'CaseSession',
        entityId: session.id,
        after: { caseId, startsAt: startsAt.toISOString(), conflictsOverridden: conflicts.length > 0 },
      });
      return session;
    });
    return created;
  }

  async recordDecision(user: AuthUser, sessionId: string, body: any, meta: RequestMeta) {
    const decisionType = oneOf(body?.decisionType, DECISION_TYPES, 'نوع القرار') as DecisionType;
    const session = await this.prisma.caseSession.findUnique({
      where: { id: sessionId },
      include: { case: true, calendarEvent: true, decision: true, court: true, circuit: true },
    });
    if (!session) throw new NotFoundException('الجلسة غير موجودة');
    if (session.case.firmId !== user.firmId) throw new NotFoundException('الجلسة غير موجودة');
    await this.loadCase(user, session.caseId);
    if (session.decision) throw new ConflictException('نتيجة الجلسة دي مسجلة بالفعل. لو محتاج تصححها، ده إجراء منفصل مسجل.');
    if (session.calendarEvent.status === 'CANCELLED') throw new BadRequestException('الجلسة ملغاة');

    const attendanceStatus = body?.attendanceStatus
      ? oneOf(body.attendanceStatus, ['PENDING', 'ATTENDED', 'NOT_ATTENDED', 'DELEGATED'] as const, 'حالة الحضور')
      : 'ATTENDED';
    const whatHappened = optionalString(body?.whatHappened, 'ما حدث في الجلسة', 4000);
    const nextRequiredAction = optionalString(body?.nextRequiredAction, 'الإجراء المطلوب', 2000);

    // Per-decision required fields, validated before any write.
    let nextStartsAt: Date | null = null;
    let nextTime = '09:00';
    if (decisionType === 'ADJOURNED') {
      const nextDate = requiredDate(body?.nextSessionDate, 'تاريخ الجلسة الجديدة');
      nextTime = optionalTime(body?.nextSessionTime);
      nextStartsAt = cairoDateTime(nextDate, nextTime);
      if (nextStartsAt.getTime() <= session.calendarEvent.startsAt.getTime()) {
        throw new BadRequestException('تاريخ الجلسة الجديدة لازم يكون بعد الجلسة الحالية');
      }
      if (!optionalString(body?.reason, 'سبب التأجيل', 500)) {
        throw new BadRequestException('سبب التأجيل مطلوب');
      }
    }
    if (decisionType === 'JUDGMENT') {
      requiredDate(body?.judgment?.date, 'تاريخ الحكم');
      requiredString(body?.judgment?.details, 'منطوق الحكم', 4000);
      requiredString(body?.judgment?.type, 'نوع الحكم', 100);
    }

    const newCourtId = optionalString(body?.courtId, 'المحكمة');
    const newCircuitId = optionalString(body?.circuitId, 'الدائرة');

    const result = await this.prisma.$transaction(async (tx) => {
      let judgment: any = null;
      let deadline: any = null;

      // 1. the decision itself
      const decision = await tx.sessionDecision.create({
        data: {
          sessionId,
          decisionType,
          reason: optionalString(body?.reason, 'السبب', 1000),
          courtId: newCourtId,
          circuitId: newCircuitId,
          reservedForJudgmentAt: optionalDate(body?.reservedForJudgmentAt, 'تاريخ الحجز') ? dateOnly(body.reservedForJudgmentAt) : decisionType === 'RESERVED_FOR_JUDGMENT' ? dateOnly(session.calendarEvent.startsAt.toISOString().slice(0, 10)) : null,
          judgmentAnnouncementAt: optionalDate(body?.judgmentAnnouncementAt, 'تاريخ النطق بالحكم') ? dateOnly(body.judgmentAnnouncementAt) : null,
          suspensionType: optionalString(body?.suspensionType, 'نوع الوقف', 200),
          suspensionReason: optionalString(body?.suspensionReason, 'سبب الوقف', 1000),
          suspensionDate: optionalDate(body?.suspensionDate, 'تاريخ الوقف') ? dateOnly(body.suspensionDate) : decisionType === 'SUSPENDED' ? dateOnly(session.calendarEvent.startsAt.toISOString().slice(0, 10)) : null,
          reviewDate: optionalDate(body?.reviewDate, 'تاريخ المراجعة') ? dateOnly(body.reviewDate) : null,
          requiredProcedure: optionalString(body?.requiredProcedure, 'الإجراء المطلوب', 1000),
          notes: optionalString(body?.notes, 'ملاحظات', 2000),
          createdById: user.id,
        },
      });

      // 2. the old session is preserved forever, never deleted
      await tx.caseSession.update({
        where: { id: sessionId },
        data: {
          status: 'COMPLETED',
          attendanceStatus,
          decisionType,
          whatHappened,
          nextRequiredAction,
        },
      });
      await tx.calendarEvent.update({ where: { id: session.calendarEventId }, data: { status: 'COMPLETED' } });
      await tx.calendarEventHistory.create({
        data: {
          eventId: session.calendarEventId,
          changeType: 'SESSION_RESULT_RECORDED',
          before: { status: session.calendarEvent.status } as any,
          after: { status: 'COMPLETED', decisionType } as any,
          changedById: user.id,
        },
      });

      // 3. the new session (adjournment) — linked, not a copy of the case
      let newSession: any = null;
      if (decisionType === 'ADJOURNED' && nextStartsAt) {
        const courtId = newCourtId ?? session.courtId ?? session.case.courtId;
        const circuitId = newCircuitId ?? session.circuitId ?? session.case.circuitId;
        const lawyerId = session.lawyerId ?? session.case.responsibleLawyerId;

        const conflicts = await findLawyerConflicts(tx, { firmId: user.firmId, lawyerId: lawyerId ?? '', startsAt: nextStartsAt });
        if (conflicts.length && !body?.overrideConflict) {
          throw new ConflictException({
            message: 'الموعد الجديد يتعارض مع جلسة أخرى لنفس المحامي',
            conflicts: conflicts.map((x) => ({ ...x, startsAt: x.startsAt.toISOString() })),
          });
        }
        if (conflicts.length && !optionalString(body?.overrideReason, 'سبب التجاوز', 500)) {
          throw new BadRequestException('لازم تكتب سبب تجاوز تعارض المواعيد');
        }

        const event = await tx.calendarEvent.create({
          data: {
            firmId: user.firmId,
            type: 'COURT_SESSION',
            title: `جلسة ${session.case.caseNumber} / ${session.case.caseYear}`,
            startsAt: nextStartsAt,
            endsAt: new Date(nextStartsAt.getTime() + 60 * 60000),
            caseId: session.caseId,
            lawyerId,
            courtId,
            circuitId,
            location: session.courtroom,
          },
        });
        newSession = await tx.caseSession.create({
          data: {
            caseId: session.caseId,
            calendarEventId: event.id,
            courtId,
            circuitId,
            courtroom: session.courtroom,
            lawyerId,
            previousSessionId: sessionId,
            createdById: user.id,
          },
          include: { calendarEvent: true },
        });

        // obsolete reminders for the old date are cancelled; the new date gets fresh ones
        await tx.notification.deleteMany({ where: { entityType: 'CaseSession', entityId: sessionId, deliveredAt: null } });
      }

      if (decisionType === 'RESERVED_FOR_JUDGMENT' && body?.judgmentAnnouncementAt) {
        await tx.calendarEvent.create({
          data: {
            firmId: user.firmId,
            type: 'JUDGMENT_ANNOUNCEMENT',
            title: `نطق بالحكم ${session.case.caseNumber} / ${session.case.caseYear}`,
            startsAt: cairoDateTime(String(body.judgmentAnnouncementAt), '10:00'),
            allDay: true,
            caseId: session.caseId,
            lawyerId: session.lawyerId,
            courtId: session.courtId,
          },
        });
      }

      if (decisionType === 'REFERRED_TO_EXPERT') {
        const officeId = optionalString(body?.expertOfficeId, 'مكتب الخبراء');
        await tx.expertAssignment.create({
          data: {
            caseId: session.caseId,
            officeId,
            expertId: optionalString(body?.expertId, 'الخبير'),
            assignmentNumber: optionalString(body?.assignmentNumber, 'رقم الإحالة', 100),
            referredAt: dateOnly(session.calendarEvent.startsAt.toISOString().slice(0, 10)),
            appointmentAt: body?.expertAppointmentAt ? cairoDateTime(String(body.expertAppointmentAt), optionalTime(body?.expertAppointmentTime)) : null,
            depositAmount: optionalDecimal(body?.expertDepositAmount, 'قيمة الأمانة'),
            depositStatus: body?.expertDepositAmount ? 'UNPAID' : 'NOT_REQUIRED',
            requiredDocuments: optionalString(body?.requiredDocuments, 'المستندات المطلوبة', 2000),
            nextAction: nextRequiredAction,
          },
        });
        if (body?.expertAppointmentAt) {
          await tx.calendarEvent.create({
            data: {
              firmId: user.firmId,
              type: 'EXPERT_SESSION',
              title: `جلسة خبرة ${session.case.caseNumber} / ${session.case.caseYear}`,
              startsAt: cairoDateTime(String(body.expertAppointmentAt), optionalTime(body?.expertAppointmentTime)),
              caseId: session.caseId,
              lawyerId: session.lawyerId,
              location: optionalString(body?.expertLocation, 'مكان الخبرة', 300),
            },
          });
        }
      }

      if (decisionType === 'SUSPENDED' && body?.reviewDate) {
        await tx.calendarEvent.create({
          data: {
            firmId: user.firmId,
            type: 'OTHER',
            title: `مراجعة إمكانية استئناف السير — ${session.case.caseNumber} / ${session.case.caseYear}`,
            startsAt: cairoDateTime(String(body.reviewDate), '10:00'),
            allDay: true,
            caseId: session.caseId,
            lawyerId: session.lawyerId,
            notes: optionalString(body?.requiredProcedure, 'الإجراء المطلوب', 1000),
          },
        });
      }

      if (decisionType === 'STRUCK_OFF') {
        await tx.task.create({
          data: {
            firmId: user.firmId,
            caseId: session.caseId,
            title: `تجديد الدعوى المشطوبة ${session.case.caseNumber} / ${session.case.caseYear}`,
            description: 'الشطب مش نهاية القضية: التجديد خلال المدة القانونية، وإلا تسقط الدعوى.',
            status: 'NEW',
            priority: 'URGENT',
            dueDate: new Date(Date.now() + 30 * 86400000),
            createdById: user.id,
          },
        });

        // الشطب مش نهاية القضية: ميعاد تجديد ٦٠ يومًا، مدته من قاعدة بيانات لا من الكود.
        const strikeRule = await tx.deadlineRule.findFirst({
          where: { firmId: user.firmId, procedureKey: 'renewal-after-strike', isActive: true },
          orderBy: { version: 'desc' },
        });
        if (strikeRule) {
          const strikeDate = dateOnly(session.calendarEvent.startsAt.toISOString().slice(0, 10));
          const endDate = await calculateEndDate(
            tx,
            user.firmId,
            { id: strikeRule.id, baseDays: strikeRule.baseDays, dayType: strikeRule.dayType, version: strikeRule.version },
            strikeDate,
          );
          const event = await tx.calendarEvent.create({
            data: {
              firmId: user.firmId,
              type: 'FILING_DEADLINE',
              title: `ميعاد تجديد بعد شطب — ${session.case.caseNumber} / ${session.case.caseYear}`,
              startsAt: new Date(endDate.getTime() + 9 * 3600000),
              allDay: true,
              caseId: session.caseId,
              lawyerId: session.case.responsibleLawyerId,
            },
          });
          deadline = await tx.legalDeadline.create({
            data: {
              caseId: session.caseId,
              ruleId: strikeRule.id,
              ruleVersion: strikeRule.version,
              procedureKey: 'renewal-after-strike',
              startEvent: 'PRONOUNCEMENT',
              startDate: strikeDate,
              calculatedEndDate: endDate,
              reviewStatus: 'CALCULATED',
              responsibleLawyerId: session.case.responsibleLawyerId,
              calendarEventId: event.id,
              createdById: user.id,
              legalNotes: 'ميعاد تجديد الدعوى بعد الشطب — يحتاج مراجعة المحامي واعتماده.',
            },
          });
          await tx.calendarEvent.update({ where: { id: event.id }, data: { deadlineId: deadline.id } });
        }
      }

      // 4. judgment record + deadline workflow (calculated, never auto-approved)
      if (decisionType === 'JUDGMENT') {
        judgment = await tx.judgment.create({
          data: {
            caseId: session.caseId,
            judgmentDate: dateOnly(String(body.judgment.date)),
            type: String(body.judgment.type).trim(),
            details: String(body.judgment.details).trim(),
            degree: optionalString(body.judgment.degree, 'درجة التقاضي', 100),
            courtId: session.courtId,
            circuitId: session.circuitId,
            inAbsentia: Boolean(body.judgment.inAbsentia),
            knowledgeDate: optionalDate(body.judgment.knowledgeDate, 'تاريخ العلم') ? dateOnly(body.judgment.knowledgeDate) : null,
            appealRoute: optionalString(body.judgment.appealRoute, 'طريق الطعن', 200),
            createdById: user.id,
          },
        });

        const procedureKey = optionalString(body.judgment.deadlineProcedureKey, 'طريق الطعن للميعاد', 100);
        if (procedureKey) {
          const rule = await tx.deadlineRule.findFirst({
            where: { firmId: user.firmId, procedureKey, isActive: true },
            orderBy: { version: 'desc' },
          });
          if (!rule) throw new BadRequestException('مفيش قاعدة ميعاد مفعّلة لطريق الطعن ده — أضفها من الإعدادات');
          const startDateStr = optionalDate(body.judgment.deadlineStartDate, 'تاريخ بداية الميعاد') ?? String(body.judgment.date);
          const startDate = dateOnly(startDateStr);
          const endDate = await calculateEndDate(tx, user.firmId, { id: rule.id, baseDays: rule.baseDays, dayType: rule.dayType, version: rule.version }, startDate);

          const event = await tx.calendarEvent.create({
            data: {
              firmId: user.firmId,
              type: 'FILING_DEADLINE',
              title: `ميعاد طعن — ${session.case.caseNumber} / ${session.case.caseYear}`,
              startsAt: new Date(endDate.getTime() + 9 * 3600000),
              allDay: true,
              caseId: session.caseId,
              lawyerId: session.case.responsibleLawyerId,
            },
          });
          deadline = await tx.legalDeadline.create({
            data: {
              caseId: session.caseId,
              judgmentId: judgment.id,
              ruleId: rule.id,
              ruleVersion: rule.version,
              procedureKey,
              startEvent: body.judgment.startEvent ? oneOf(body.judgment.startEvent, ['PRONOUNCEMENT', 'NOTIFICATION', 'KNOWLEDGE', 'OTHER'] as const, 'حدث بداية الميعاد') : 'PRONOUNCEMENT',
              startDate,
              calculatedEndDate: endDate,
              reviewStatus: 'CALCULATED',
              responsibleLawyerId: session.case.responsibleLawyerId,
              calendarEventId: event.id,
              createdById: user.id,
              legalNotes: optionalString(body.judgment.legalNotes, 'ملاحظات قانونية', 2000),
            },
          });
          await tx.calendarEvent.update({ where: { id: event.id }, data: { deadlineId: deadline.id } });
        }
      }

      // 5. case status, history, timeline
      const toStatus = STATUS_FOR_DECISION[decisionType];
      let statusChanged = false;
      if (toStatus && session.case.status !== toStatus) {
        await tx.case.update({
          where: { id: session.caseId },
          data: {
            status: toStatus,
            latestAction: describeDecision(decisionType, body),
            nextRequiredAction: nextRequiredAction ?? session.case.nextRequiredAction,
            ...(newCourtId ? { courtId: newCourtId } : {}),
            ...(newCircuitId ? { circuitId: newCircuitId } : {}),
          },
        });
        await tx.caseStatusHistory.create({
          data: { caseId: session.caseId, fromStatus: session.case.status, toStatus, reason: optionalString(body?.reason, 'السبب', 1000), changedById: user.id },
        });
        statusChanged = true;
      } else {
        await tx.case.update({
          where: { id: session.caseId },
          data: {
            latestAction: describeDecision(decisionType, body),
            nextRequiredAction: nextRequiredAction ?? session.case.nextRequiredAction,
          },
        });
      }

      await tx.caseAction.create({
        data: {
          caseId: session.caseId,
          type: 'SESSION_DECISION',
          title: `تسجيل قرار الجلسة: ${decisionLabel(decisionType)}`,
          description: describeDecision(decisionType, body),
          sessionId,
          createdById: user.id,
        },
      });

      await this.audit.log(tx, user, meta, {
        action: 'session.decision',
        entityType: 'CaseSession',
        entityId: sessionId,
        before: { status: session.status, caseStatus: session.case.status },
        after: {
          decisionType,
          newSessionId: newSession?.id ?? null,
          caseStatus: toStatus ?? session.case.status,
          judgmentId: judgment?.id ?? null,
          deadlineId: deadline?.id ?? null,
        },
      });

      return { decision, newSession, judgment, deadline, statusChanged };
    });

    return {
      ok: true,
      decisionId: result.decision.id,
      decisionType,
      previousSession: { id: sessionId, startsAt: session.calendarEvent.startsAt, status: 'COMPLETED' },
      nextSession: result.newSession
        ? { id: result.newSession.id, startsAt: result.newSession.calendarEvent.startsAt }
        : null,
      judgment: result.judgment,
      deadline: result.deadline,
      caseStatus: result.statusChanged ? STATUS_FOR_DECISION[decisionType] : session.case.status,
    };
  }

  async markMissed(user: AuthUser, sessionId: string, body: any, meta: RequestMeta) {
    const session = await this.prisma.caseSession.findUnique({ where: { id: sessionId }, include: { case: true, calendarEvent: true } });
    if (!session || session.case.firmId !== user.firmId) throw new NotFoundException('الجلسة غير موجودة');
    await this.loadCase(user, session.caseId);
    if (session.status !== 'SCHEDULED') throw new ConflictException('الجلسة مش مجدولة');
    await this.prisma.$transaction(async (tx) => {
      await tx.caseSession.update({ where: { id: sessionId }, data: { status: 'MISSED', whatHappened: optionalString(body?.note, 'ملاحظة', 1000) ?? 'لم يتم تسجيل نتيجة الجلسة' } });
      await tx.calendarEvent.update({ where: { id: session.calendarEventId }, data: { status: 'COMPLETED' } });
      await tx.caseAction.create({ data: { caseId: session.caseId, type: 'SESSION_MISSED', title: 'جلسة بدون نتيجة مسجلة', sessionId, createdById: user.id } });
      await this.audit.log(tx, user, meta, { action: 'session.mark_missed', entityType: 'CaseSession', entityId: sessionId });
    });
    return { ok: true };
  }
}

function decisionLabel(d: DecisionType): string {
  return (
    {
      ADJOURNED: 'تأجيل',
      RESERVED_FOR_JUDGMENT: 'حجز للحكم',
      REFERRED_TO_EXPERT: 'إحالة للخبراء',
      SUSPENDED: 'وقف',
      STRUCK_OFF: 'شطب',
      JUDGMENT: 'صدور حكم',
      OTHER: 'قرار آخر',
    } as Record<DecisionType, string>
  )[d];
}

function describeDecision(d: DecisionType, body: any): string {
  if (d === 'ADJOURNED') return `تأجيل إلى ${body?.nextSessionDate}${body?.reason ? ` — ${body.reason}` : ''}`;
  if (d === 'JUDGMENT') return `حكم بتاريخ ${body?.judgment?.date}: ${String(body?.judgment?.details ?? '').slice(0, 200)}`;
  if (d === 'REFERRED_TO_EXPERT') return 'إحالة القضية للخبراء';
  if (d === 'SUSPENDED') return `وقف القضية${body?.suspensionReason ? ` — ${body.suspensionReason}` : ''}`;
  if (d === 'STRUCK_OFF') return 'شطب القضية';
  if (d === 'RESERVED_FOR_JUDGMENT') return 'حجز القضية للحكم';
  return 'قرار آخر';
}
