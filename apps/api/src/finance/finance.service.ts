import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';
import { optionalDate, optionalString, requiredString } from '../common/validate';

function toDate(v: string | null): Date | null {
  return v ? new Date(v) : null;
}

const KINDS = ['FEE', 'EXPENSE'] as const;
const METHODS = ['CASH', 'BANK', 'TRANSFER', 'CHEQUE'] as const;

@Injectable()
export class FinanceService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private money(v: unknown, label: string): number {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) throw new BadRequestException(`${label} لازم رقم أكبر من صفر`);
    if (n > 100_000_000) throw new BadRequestException(`${label} رقم كبير بشكل غير معقول`);
    return Math.round(n * 100) / 100;
  }

  private shapeFee(f: any) {
    const paid = (f.payments ?? []).reduce((s: number, p: any) => s + Number(p.amount), 0);
    const total = Number(f.amount);
    return {
      id: f.id,
      kind: f.kind,
      title: f.title,
      description: f.description,
      amount: total,
      paid,
      remaining: Math.round((total - paid) * 100) / 100,
      status: f.status,
      dueDate: f.dueDate,
      createdAt: f.createdAt,
      case: f.case ? { id: f.case.id, number: `${f.case.caseNumber}/${f.case.caseYear}` } : null,
      client: f.client ? { id: f.client.id, name: f.client.fullName } : null,
      payments: (f.payments ?? []).map((p: any) => ({
        id: p.id,
        amount: Number(p.amount),
        paidAt: p.paidAt,
        method: p.method,
        receiptNo: p.receiptNo,
        notes: p.notes,
      })),
    };
  }

  async list(user: AuthUser, query: any) {
    const where: Prisma.FeeWhereInput = { firmId: user.firmId, deletedAt: null };
    if (query?.kind) where.kind = String(query.kind);
    if (query?.status) where.status = String(query.status);
    if (query?.caseId) where.caseId = String(query.caseId);
    if (query?.clientId) where.clientId = String(query.clientId);
    const rows = await this.prisma.fee.findMany({
      where,
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
      take: 300,
      include: {
        payments: { orderBy: { paidAt: 'asc' } },
        case: { select: { id: true, caseNumber: true, caseYear: true } },
        client: { select: { id: true, fullName: true } },
      },
    });
    return rows.map((r) => this.shapeFee(r));
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const kind = String(body?.kind ?? 'FEE').toUpperCase();
    if (!KINDS.includes(kind as any)) throw new BadRequestException('النوع لازم أتعاب أو مصروف');
    const title = requiredString(body?.title, 'البيان', 200);
    const amount = this.money(body?.amount, 'المبلغ');
    const caseId = optionalString(body?.caseId, 'القضية') ?? null;
    const clientId = optionalString(body?.clientId, 'الموكل') ?? null;
    if (!caseId && !clientId) throw new BadRequestException('اربط البند بقضية أو موكل');
    if (caseId) {
      const c = await this.prisma.case.findFirst({ where: { id: caseId, firmId: user.firmId } });
      if (!c) throw new BadRequestException('القضية مش موجودة');
    }
    if (clientId) {
      const c = await this.prisma.client.findFirst({ where: { id: clientId, firmId: user.firmId } });
      if (!c) throw new BadRequestException('الموكل مش موجود');
    }
    const fee = await this.prisma.fee.create({
      data: {
        firmId: user.firmId,
        kind,
        title,
        description: optionalString(body?.description, 'الوصف') ?? null,
        amount,
        dueDate: toDate(optionalDate(body?.dueDate, 'تاريخ الاستحقاق')),
        caseId,
        clientId,
        createdById: user.id,
      },
      include: { payments: true, case: { select: { id: true, caseNumber: true, caseYear: true } }, client: { select: { id: true, fullName: true } } },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'finance.fee_created',
      entityType: 'Fee',
      entityId: fee.id,
      after: { kind, title, amount, caseId, clientId },
    });
    return this.shapeFee(fee);
  }

  async update(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const fee = await this.prisma.fee.findFirst({ where: { id, firmId: user.firmId, deletedAt: null } });
    if (!fee) throw new NotFoundException('البند مش موجود');
    const data: Prisma.FeeUpdateInput = {};
    if (body?.title !== undefined) data.title = requiredString(body.title, 'البيان', 200);
    if (body?.description !== undefined) data.description = optionalString(body.description, 'الوصف') ?? null;
    if (body?.amount !== undefined) data.amount = this.money(body.amount, 'المبلغ');
    if (body?.dueDate !== undefined) data.dueDate = toDate(optionalDate(body.dueDate, 'تاريخ الاستحقاق'));
    if (body?.status !== undefined) {
      const status = String(body.status).toUpperCase();
      if (!['PENDING', 'PARTIAL', 'PAID', 'CANCELLED'].includes(status)) throw new BadRequestException('حالة غير معروفة');
      data.status = status;
    }
    const updated = await this.prisma.fee.update({
      where: { id },
      data,
      include: { payments: { orderBy: { paidAt: 'asc' } }, case: { select: { id: true, caseNumber: true, caseYear: true } }, client: { select: { id: true, fullName: true } } },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'finance.fee_updated',
      entityType: 'Fee',
      entityId: id,
      before: { title: fee.title, amount: Number(fee.amount), status: fee.status },
      after: { title: updated.title, amount: Number(updated.amount), status: updated.status },
    });
    return this.shapeFee(updated);
  }

  async cancel(user: AuthUser, id: string, meta: RequestMeta) {
    const fee = await this.prisma.fee.findFirst({ where: { id, firmId: user.firmId, deletedAt: null }, include: { payments: true } });
    if (!fee) throw new NotFoundException('البند مش موجود');
    if (fee.payments.length) throw new BadRequestException('البند عليه دفعات — مش بيتلغي');
    await this.prisma.fee.update({ where: { id }, data: { status: 'CANCELLED', deletedAt: new Date() } });
    await this.audit.log(this.prisma, user, meta, { action: 'finance.fee_cancelled', entityType: 'Fee', entityId: id });
    return { ok: true };
  }

  async addPayment(user: AuthUser, feeId: string, body: any, meta: RequestMeta) {
    const fee = await this.prisma.fee.findFirst({
      where: { id: feeId, firmId: user.firmId, deletedAt: null },
      include: { payments: true },
    });
    if (!fee) throw new NotFoundException('البند مش موجود');
    if (fee.status === 'CANCELLED') throw new BadRequestException('البند ملغي');
    const amount = this.money(body?.amount, 'المبلغ');
    const already = fee.payments.reduce((s, p) => s + Number(p.amount), 0);
    const total = Number(fee.amount);
    if (already + amount > total + 0.001) {
      throw new BadRequestException(`المتبقي على البند ${Math.round((total - already) * 100) / 100} جنيه بس`);
    }
    const method = String(body?.method ?? 'CASH').toUpperCase();
    if (!METHODS.includes(method as any)) throw new BadRequestException('طريقة دفع غير معروفة');

    const receiptNo = await this.nextReceiptNo(user.firmId);
    const paid = await this.prisma.payment.create({
      data: {
        firmId: user.firmId,
        feeId,
        amount,
        method,
        receiptNo,
        notes: optionalString(body?.notes, 'ملاحظات') ?? null,
        paidAt: toDate(optionalDate(body?.paidAt, 'تاريخ الدفع')) ?? new Date(),
        createdById: user.id,
      },
    });
    const paidTotal = already + amount;
    const status = paidTotal >= total - 0.001 ? 'PAID' : 'PARTIAL';
    await this.prisma.fee.update({ where: { id: feeId }, data: { status } });
    await this.audit.log(this.prisma, user, meta, {
      action: 'finance.payment_recorded',
      entityType: 'Payment',
      entityId: paid.id,
      after: { feeId, amount, method, receiptNo, feeStatus: status },
    });
    return { id: paid.id, receiptNo, amount, method, paidAt: paid.paidAt, feeStatus: status };
  }

  private async nextReceiptNo(firmId: string): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.payment.count({ where: { firmId, receiptNo: { startsWith: `R-${year}-` } } });
    for (let i = count + 1; i < count + 50; i++) {
      const candidate = `R-${year}-${String(i).padStart(4, '0')}`;
      const exists = await this.prisma.payment.findFirst({ where: { firmId, receiptNo: candidate } });
      if (!exists) return candidate;
    }
    throw new BadRequestException('تعذّر توليد رقم إيصال');
  }

  async summary(user: AuthUser) {
    const fees = await this.prisma.fee.findMany({
      where: { firmId: user.firmId, deletedAt: null },
      include: { payments: true, case: { select: { id: true, caseNumber: true, caseYear: true } }, client: { select: { id: true, fullName: true } } },
    });
    const now = Date.now();
    let feesTotal = 0, expensesTotal = 0, collected = 0, overdue = 0, outstanding = 0;
    const byCase = new Map<string, { label: string; total: number; paid: number }>();
    const byClient = new Map<string, { label: string; total: number; paid: number }>();
    for (const f of fees) {
      if (f.status === 'CANCELLED') continue;
      const total = Number(f.amount);
      const paid = f.payments.reduce((s, p) => s + Number(p.amount), 0);
      const rest = Math.max(0, total - paid);
      if (f.kind === 'FEE') feesTotal += total;
      else expensesTotal += total;
      collected += paid;
      outstanding += rest;
      if (rest > 0 && f.dueDate && f.dueDate.getTime() < now) overdue += rest;
      if (f.case) {
        const row = byCase.get(f.case.id) ?? { label: `${f.case.caseNumber}/${f.case.caseYear}`, total: 0, paid: 0 };
        row.total += total;
        row.paid += paid;
        byCase.set(f.case.id, row);
      }
      if (f.client) {
        const row = byClient.get(f.client.id) ?? { label: f.client.fullName, total: 0, paid: 0 };
        row.total += total;
        row.paid += paid;
        byClient.set(f.client.id, row);
      }
    }
    const recent = await this.prisma.payment.findMany({
      where: { firmId: user.firmId },
      orderBy: { paidAt: 'desc' },
      take: 10,
      include: { fee: { select: { title: true, kind: true } } },
    });
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      totals: { fees: round(feesTotal), expenses: round(expensesTotal), collected: round(collected), outstanding: round(outstanding), overdue: round(overdue) },
      byCase: [...byCase.values()].sort((a, b) => b.total - a.total).slice(0, 10).map((r) => ({ ...r, total: round(r.total), paid: round(r.paid) })),
      byClient: [...byClient.values()].sort((a, b) => b.total - a.total).slice(0, 10).map((r) => ({ ...r, total: round(r.total), paid: round(r.paid) })),
      recentPayments: recent.map((p) => ({ id: p.id, receiptNo: p.receiptNo, amount: Number(p.amount), paidAt: p.paidAt, method: p.method, fee: p.fee.title, kind: p.fee.kind })),
    };
  }

  async getPayment(user: AuthUser, id: string) {
    const p = await this.prisma.payment.findFirst({
      where: { id, firmId: user.firmId },
      include: {
        fee: { include: { case: { select: { caseNumber: true, caseYear: true } }, client: { select: { fullName: true } } } },
        createdBy: { select: { fullNameAr: true } },
      },
    });
    if (!p) throw new NotFoundException('الإيصال مش موجود');
    return {
      id: p.id,
      receiptNo: p.receiptNo,
      amount: Number(p.amount),
      paidAt: p.paidAt,
      method: p.method,
      notes: p.notes,
      feeTitle: p.fee.title,
      feeKind: p.fee.kind,
      caseNumber: p.fee.case ? `${p.fee.case.caseNumber}/${p.fee.case.caseYear}` : null,
      clientName: p.fee.client?.fullName ?? null,
      recordedBy: p.createdBy?.fullNameAr ?? null,
    };
  }
}
