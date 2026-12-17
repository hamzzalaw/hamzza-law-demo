import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { addDays, cairoDateKey, endOfCairoDay, startOfCairoDay, todayCairoKey } from '../common/time';

interface Money {
  fees: number;
  expenses: number;
  paid: number;
  outstanding: number;
}

/**
 * تقارير المالية وأداء المحامين — أرقام من الداتابيز نفسها، من غير أي تقديرات.
 */
@Injectable()
export class InsightsService {
  constructor(private prisma: PrismaService) {}

  private range(query: any) {
    const from = String(query?.from ?? cairoDateKey(addDays(new Date(), -180)));
    const to = String(query?.to ?? todayCairoKey());
    return { from, to, fromAt: startOfCairoDay(from), toAt: endOfCairoDay(to) };
  }

  private num(v: unknown): number {
    if (v === null || v === undefined) return 0;
    return Number(v as any);
  }

  /** المالية: أتعاب ومصاريف ومدفوع ومتأخر، مقسّمة بالمحامي والموكل والقضية والشهر. */
  async financial(user: AuthUser, query: any) {
    const { from, to, fromAt, toAt } = this.range(query);
    const firmId = user.firmId;

    const [fees, payments] = await Promise.all([
      this.prisma.fee.findMany({
        where: { firmId, deletedAt: null },
        select: {
          id: true,
          kind: true,
          amount: true,
          status: true,
          createdAt: true,
          caseId: true,
          clientId: true,
          case: { select: { internalNumber: true, responsibleLawyerId: true } },
          client: { select: { fullName: true } },
        },
      }),
      this.prisma.payment.findMany({
        where: { firmId, paidAt: { gte: fromAt, lt: toAt } },
        select: { amount: true, paidAt: true, feeId: true },
      }),
    ]);

    const inRange = (d: Date) => d >= fromAt && d < toAt;
    const paidByFee = new Map<string, number>();
    let paidInRange = 0;
    for (const p of payments) {
      paidInRange += this.num(p.amount);
      paidByFee.set(p.feeId, (paidByFee.get(p.feeId) ?? 0) + this.num(p.amount));
    }

    const totals: Money = { fees: 0, expenses: 0, paid: 0, outstanding: 0 };
    const byMonth = new Map<string, Money>();
    const byCase = new Map<string, { label: string; money: Money }>();
    const byClient = new Map<string, { label: string; money: Money }>();
    const byLawyer = new Map<string, { label: string; money: Money }>();

    const empty = (): Money => ({ fees: 0, expenses: 0, paid: 0, outstanding: 0 });

    const lawyers = await this.prisma.user.findMany({ where: { firmId }, select: { id: true, fullNameAr: true } });
    const lawyerName = (id: string | null | undefined) =>
      lawyers.find((l) => l.id === id)?.fullNameAr ?? 'غير محدد';

    for (const fee of fees) {
      const amount = this.num(fee.amount);
      const paid = paidByFee.get(fee.id) ?? 0;
      const isFee = fee.kind === 'FEE';
      const isCancelled = fee.status === 'CANCELLED';

      if (!isCancelled) {
        if (isFee) {
          totals.fees += amount;
          totals.outstanding += Math.max(amount - paid, 0);
        } else {
          totals.expenses += amount;
        }
      }

      // التقسيم الزمني على تاريخ الإنشاء، والمدفوع على تاريخ الدفع
      if (inRange(fee.createdAt)) {
        const key = cairoDateKey(fee.createdAt).slice(0, 7);
        const bucket = byMonth.get(key) ?? empty();
        if (isFee) bucket.fees += amount;
        else bucket.expenses += amount;
        byMonth.set(key, bucket);
      }

      const caseKey = fee.caseId ?? 'none';
      const caseBucket = byCase.get(caseKey) ?? { label: fee.case?.internalNumber ?? 'بدون قضية', money: empty() };
      if (isFee) caseBucket.money.fees += amount;
      else caseBucket.money.expenses += amount;
      caseBucket.money.paid += paid;
      byCase.set(caseKey, caseBucket);

      const clientKey = fee.clientId ?? 'none';
      const clientBucket = byClient.get(clientKey) ?? { label: fee.client?.fullName ?? 'بدون موكل', money: empty() };
      if (isFee) clientBucket.money.fees += amount;
      else clientBucket.money.expenses += amount;
      clientBucket.money.paid += paid;
      byClient.set(clientKey, clientBucket);

      const lawyerKey = fee.case?.responsibleLawyerId ?? 'none';
      const lawyerBucket = byLawyer.get(lawyerKey) ?? { label: lawyerName(lawyerKey), money: empty() };
      if (isFee) lawyerBucket.money.fees += amount;
      else lawyerBucket.money.expenses += amount;
      lawyerBucket.money.paid += paid;
      byLawyer.set(lawyerKey, lawyerBucket);
    }

    for (const p of payments) {
      const key = cairoDateKey(p.paidAt).slice(0, 7);
      const bucket = byMonth.get(key) ?? empty();
      bucket.paid += this.num(p.amount);
      byMonth.set(key, bucket);
    }
    totals.paid = paidInRange;

    const round = (n: number) => Math.round(n * 100) / 100;
    const money = (m: Money): Money => ({
      fees: round(m.fees),
      expenses: round(m.expenses),
      paid: round(m.paid),
      outstanding: round(Math.max(m.fees - m.paid, 0)),
    });

    const sortByFees = <T extends { money: Money }>(rows: T[]) => rows.sort((a, b) => b.money.fees - a.money.fees);

    return {
      range: { from, to },
      totals: money(totals),
      net: round(totals.paid - totals.expenses),
      months: [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, m]) => ({ month, ...money(m) })),
      byCase: sortByFees([...byCase.values()].map((r) => ({ ...r, money: money(r.money) }))).slice(0, 20),
      byClient: sortByFees([...byClient.values()].map((r) => ({ ...r, money: money(r.money) }))).slice(0, 20),
      byLawyer: sortByFees([...byLawyer.values()].map((r) => ({ ...r, money: money(r.money) }))),
    };
  }

  /** أداء المحامين: قضايا، جلسات، حضور، قرارات، مهام، ومواعيد اتحققت أو فاتت. */
  async lawyerPerformance(user: AuthUser, query: any) {
    const { from, to, fromAt, toAt } = this.range(query);
    const firmId = user.firmId;
    const caseWhere = { firmId, deletedAt: null, ...caseScope(user) };

    const [lawyers, cases, sessions, tasks, deadlines] = await Promise.all([
      this.prisma.user.findMany({
        where: { firmId, deletedAt: null, userRoles: { some: { role: { key: { in: ['LAWYER', 'ADMIN', 'TRAINEE'] } } } } },
        select: { id: true, fullNameAr: true },
      }),
      this.prisma.case.findMany({ where: caseWhere, select: { responsibleLawyerId: true, status: true } }),
      this.prisma.caseSession.findMany({
        where: { case: caseWhere, calendarEvent: { startsAt: { gte: fromAt, lt: toAt } } },
        select: {
          attendanceStatus: true,
          decisionType: true,
          lawyerId: true,
          case: { select: { responsibleLawyerId: true } },
        },
      }),
      this.prisma.task.findMany({
        where: { firmId, assigneeId: { not: null } },
        select: { assigneeId: true, status: true, dueDate: true, completedAt: true },
      }),
      this.prisma.legalDeadline.findMany({
        where: { case: caseWhere },
        select: { reviewStatus: true, approvedEndDate: true, calculatedEndDate: true, case: { select: { responsibleLawyerId: true } } },
      }),
    ]);

    type Row = {
      id: string;
      name: string;
      cases: number;
      sessions: number;
      attended: number;
      delegated: number;
      absent: number;
      decisions: number;
      adjourned: number;
      tasks: number;
      tasksDone: number;
      tasksOverdue: number;
      deadlinesMet: number;
      deadlinesMissed: number;
    };

    const rows = new Map<string, Row>();
    const row = (id: string, name: string): Row => {
      const found = rows.get(id);
      if (found) return found;
      const created: Row = {
        id,
        name,
        cases: 0,
        sessions: 0,
        attended: 0,
        delegated: 0,
        absent: 0,
        decisions: 0,
        adjourned: 0,
        tasks: 0,
        tasksDone: 0,
        tasksOverdue: 0,
        deadlinesMet: 0,
        deadlinesMissed: 0,
      };
      rows.set(id, created);
      return created;
    };
    for (const l of lawyers) row(l.id, l.fullNameAr);

    for (const c of cases) {
      if (!c.responsibleLawyerId) continue;
      const r = row(c.responsibleLawyerId, lawyers.find((l) => l.id === c.responsibleLawyerId)?.fullNameAr ?? 'غير محدد');
      r.cases += 1;
    }
    for (const s of sessions) {
      const id = s.lawyerId ?? s.case?.responsibleLawyerId;
      if (!id) continue;
      const r = row(id, lawyers.find((l) => l.id === id)?.fullNameAr ?? 'غير محدد');
      r.sessions += 1;
      if (s.attendanceStatus === 'ATTENDED') r.attended += 1;
      else if (s.attendanceStatus === 'DELEGATED') r.delegated += 1;
      else if (s.attendanceStatus === 'NOT_ATTENDED') r.absent += 1;
      if (s.decisionType) r.decisions += 1;
      if (s.decisionType === 'ADJOURNED') r.adjourned += 1;
    }
    const now = new Date();
    for (const t of tasks) {
      if (!t.assigneeId) continue;
      const r = row(t.assigneeId, lawyers.find((l) => l.id === t.assigneeId)?.fullNameAr ?? 'غير محدد');
      r.tasks += 1;
      if (t.completedAt || String(t.status) === 'COMPLETED') r.tasksDone += 1;
      else if (t.dueDate && new Date(t.dueDate) < now) r.tasksOverdue += 1;
    }
    for (const d of deadlines) {
      const id = d.case?.responsibleLawyerId;
      if (!id) continue;
      const r = row(id, lawyers.find((l) => l.id === id)?.fullNameAr ?? 'غير محدد');
      const due = d.approvedEndDate ?? d.calculatedEndDate;
      if (!due) continue;
      const isActioned = String(d.reviewStatus) === 'ACTION_TAKEN';
      if (isActioned) r.deadlinesMet += 1;
      else if (new Date(due) < now) r.deadlinesMissed += 1;
    }

    const list = [...rows.values()].sort((a, b) => b.sessions + b.cases - (a.sessions + a.cases));
    return {
      range: { from, to },
      lawyers: list,
      totals: {
        lawyers: list.length,
        cases: list.reduce((a, b) => a + b.cases, 0),
        sessions: list.reduce((a, b) => a + b.sessions, 0),
        attended: list.reduce((a, b) => a + b.attended, 0),
        decisions: list.reduce((a, b) => a + b.decisions, 0),
        tasksOverdue: list.reduce((a, b) => a + b.tasksOverdue, 0),
        deadlinesMissed: list.reduce((a, b) => a + b.deadlinesMissed, 0),
      },
    };
  }
}
