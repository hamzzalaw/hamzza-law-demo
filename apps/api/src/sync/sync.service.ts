import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

@Injectable()
export class SyncService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async pushCaseNote(user: AuthUser, body: any, meta: RequestMeta) {
    const caseId = String(body?.caseId ?? '').trim();
    const text = String(body?.body ?? '').trim();
    const clientKey = String(body?.clientKey ?? '').trim();
    if (!caseId) throw new BadRequestException('القضية مطلوبة');
    if (text.length < 2) throw new BadRequestException('الملاحظة فاضية');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientKey)) throw new BadRequestException('مفتاح المزامنة غير صالح');

    const existing = await this.prisma.caseNote.findUnique({ where: { clientKey } });
    if (existing) return { id: existing.id, caseId: existing.caseId, duplicate: true, createdAt: existing.createdAt };

    const kase = await this.prisma.case.findFirst({ where: { id: caseId, firmId: user.firmId, deletedAt: null } });
    if (!kase) throw new NotFoundException('القضية مش موجودة');

    // وقت الكتابة الأصلي على الجهاز بيتحفظ لو معقول، وإلا بنستخدم وقت الوصول
    const writtenAt = body?.createdAt ? new Date(body.createdAt) : null;
    const createdAt = writtenAt && !Number.isNaN(writtenAt.getTime()) && writtenAt <= new Date() ? writtenAt : undefined;

    const note = await this.prisma.caseNote.create({
      data: { caseId, body: text, isInternal: true, createdById: user.id, clientKey, ...(createdAt ? { createdAt } : {}) },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'case.note.synced',
      entityType: 'CaseNote',
      entityId: note.id,
      after: { caseId, clientKey, writtenAt: createdAt ?? note.createdAt },
    });
    return { id: note.id, caseId: note.caseId, duplicate: false, createdAt: note.createdAt };
  }

  async listCaseNotes(user: AuthUser, caseId?: string) {
    const rows = await this.prisma.caseNote.findMany({
      where: {
        clientKey: { not: null },
        case: { firmId: user.firmId, ...(caseId ? { id: caseId } : {}) },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { case: { select: { internalNumber: true, caseNumber: true, caseYear: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      caseId: r.caseId,
      caseNumber: r.case.internalNumber,
      caseLabel: `${r.case.caseNumber}/${r.case.caseYear}`,
      caseTitle: r.case.internalNumber,
      body: r.body,
      clientKey: r.clientKey,
      createdAt: r.createdAt,
    }));
  }
}
