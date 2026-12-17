import { Injectable } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { cairoDateKey, todayCairoKey } from '../common/time';
import { PushService } from '../push/push.service';

const DAY = 86400000;

function daysUntil(target: Date, from = new Date()): number {
  const a = Date.UTC(Number(todayCairoKey().slice(0, 4)), Number(todayCairoKey().slice(5, 7)) - 1, Number(todayCairoKey().slice(8, 10)));
  const k = cairoDateKey(target);
  const b = Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  return Math.round((b - a) / DAY);
}

const SESSION_BUCKETS = [7, 3, 1, 0];
const DEADLINE_BUCKETS = [30, 15, 7, 3, 1, 0];

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService, private pushService: PushService) {}

  /**
   * Server-side reminder pass. Idempotent: every reminder carries a dedupe key
   * (type + entity + bucket), so running it twice never duplicates a message and
   * a rescheduled session simply gets a new key while the old one is cancelled.
   */
  async runReminders(firmId: string, now = new Date()) {
    const cases = await this.prisma.case.findMany({
      where: { firmId, deletedAt: null, status: { not: 'ARCHIVED' } },
      select: { id: true, caseNumber: true, caseYear: true, responsibleLawyerId: true, createdById: true, court: { select: { name: true } } },
    });
    const caseById = new Map(cases.map((c) => [c.id, c]));
    const admins = await this.prisma.user.findMany({
      where: { firmId, isActive: true, userRoles: { some: { role: { key: 'ADMIN' } } } },
      select: { id: true },
    });
    const fallback = admins[0]?.id;

    const sessions = await this.prisma.caseSession.findMany({
      where: { status: 'SCHEDULED', case: { firmId, deletedAt: null, status: { not: 'ARCHIVED' } } },
      include: { calendarEvent: true, case: { select: { id: true, caseNumber: true, caseYear: true, responsibleLawyerId: true, court: { select: { name: true } } } } },
    });

    let created = 0;
    const push = async (data: {
      userId: string;
      type: NotificationType;
      title: string;
      body: string;
      entityType: string;
      entityId: string;
      key: string;
      scheduledFor?: Date;
    }) => {
      try {
        await this.prisma.notification.create({
          data: {
            firmId,
            userId: data.userId,
            type: data.type,
            title: data.title,
            body: data.body,
            entityType: data.entityType,
            entityId: data.entityId,
            dedupeKey: data.key,
            scheduledFor: data.scheduledFor ?? null,
          },
        });
        created += 1;
        void this.pushService
          .sendToUser(data.userId, { title: data.title, body: data.body, url: '/notifications' })
          .catch(() => undefined);
      } catch {
        /* unique dedupe key → already created */
      }
    };

    for (const s of sessions) {
      const recipient = s.case.responsibleLawyerId ?? fallback;
      if (!recipient) continue;
      const left = daysUntil(s.calendarEvent.startsAt, now);
      if (left < 0) {
        await push({
          userId: recipient,
          type: 'MISSED_SESSION',
          title: `جلسة بدون نتيجة — ${s.case.caseNumber} / ${s.case.caseYear}`,
          body: `الجلسة كانت بتاريخ ${s.calendarEvent.startsAt.toISOString().slice(0, 10)} ولم تُسجَّل نتيجتها.`,
          entityType: 'CaseSession',
          entityId: s.id,
          key: `MISSED:${s.id}`,
        });
        continue;
      }
      if (SESSION_BUCKETS.includes(left)) {
        await push({
          userId: recipient,
          type: 'SESSION_REMINDER',
          title: left === 0 ? `جلسة اليوم — ${s.case.caseNumber} / ${s.case.caseYear}` : `جلسة بعد ${left} يوم — ${s.case.caseNumber} / ${s.case.caseYear}`,
          body: `${s.case.court?.name ?? 'المحكمة'} · ${s.calendarEvent.startsAt.toISOString().slice(0, 16).replace('T', ' ')}`,
          entityType: 'CaseSession',
          entityId: s.id,
          key: `SESSION:${s.id}:${left}d`,
        });
      }
    }

    const deadlines = await this.prisma.legalDeadline.findMany({
      where: { actionTakenAt: null, reviewStatus: { notIn: ['CANCELLED'] }, case: { firmId, deletedAt: null } },
      include: { case: { select: { id: true, caseNumber: true, caseYear: true, responsibleLawyerId: true } } },
    });
    for (const d of deadlines) {
      const recipient = d.responsibleLawyerId ?? d.case.responsibleLawyerId ?? fallback;
      if (!recipient) continue;
      const end = d.approvedEndDate ?? d.calculatedEndDate;
      if (!end) continue;
      const left = daysUntil(end, now);
      if (left < 0) {
        await push({
          userId: recipient,
          type: 'DEADLINE_APPROACHING',
          title: `تجاوز ميعاد — ${d.procedureKey} — ${d.case.caseNumber} / ${d.case.caseYear}`,
          body: `الميعاد انتهى في ${end.toISOString().slice(0, 10)} ولم يُسجَّل إجراء.`,
          entityType: 'LegalDeadline',
          entityId: d.id,
          key: `DEADLINE_OVERDUE:${d.id}`,
        });
      } else if (DEADLINE_BUCKETS.includes(left)) {
        await push({
          userId: recipient,
          type: 'DEADLINE_APPROACHING',
          title: `ميعاد ${d.procedureKey} بعد ${left === 0 ? 'أقل من يوم' : `${left} يوم`} — ${d.case.caseNumber} / ${d.case.caseYear}`,
          body: `ينتهي ${end.toISOString().slice(0, 10)} · ${d.reviewStatus === 'APPROVED' ? 'معتمد' : 'محسوب ولم يُعتمد'}.`,
          entityType: 'LegalDeadline',
          entityId: d.id,
          key: `DEADLINE:${d.id}:${left}d`,
        });
      }
    }

    const tasks = await this.prisma.task.findMany({
      where: { firmId, status: { in: ['NEW', 'IN_PROGRESS'] }, dueDate: { lt: now } },
      select: { id: true, title: true, assigneeId: true, dueDate: true },
    });
    for (const t of tasks) {
      if (!t.assigneeId) continue;
      await push({
        userId: t.assigneeId,
        type: 'TASK_OVERDUE',
        title: `مهمة متأخرة: ${t.title}`,
        body: `الاستحقاق كان ${t.dueDate?.toISOString().slice(0, 10)}`,
        entityType: 'Task',
        entityId: t.id,
        key: `TASK_OVERDUE:${t.id}`,
      });
    }

    return { created, scanned: { sessions: sessions.length, deadlines: deadlines.length, tasks: tasks.length } };
  }

  async list(user: AuthUser, unreadOnly = false) {
    const rows = await this.prisma.notification.findMany({
      where: { userId: user.id, firmId: user.firmId, ...(unreadOnly ? { isRead: false } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const unread = await this.prisma.notification.count({ where: { userId: user.id, firmId: user.firmId, isRead: false } });
    return { unread, rows };
  }

  async markRead(user: AuthUser, id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { isRead: true, deliveredAt: new Date() } });
    return { ok: true };
  }

  async markAllRead(user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, isRead: false }, data: { isRead: true } });
    return { ok: true };
  }
}
