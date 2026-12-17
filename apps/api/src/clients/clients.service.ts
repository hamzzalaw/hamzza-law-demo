import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta, has } from '../common/types';
import { optionalString, requiredString } from '../common/validate';

@Injectable()
export class ClientsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async list(user: AuthUser, q?: string) {
    const where: Prisma.ClientWhereInput = { firmId: user.firmId, deletedAt: null };
    if (q && q.trim()) {
      const term = q.trim();
      where.OR = [
        { fullName: { contains: term, mode: 'insensitive' } },
        { primaryPhone: { contains: term } },
        { fileNumber: { contains: term, mode: 'insensitive' } },
        { nationalId: { contains: term } },
      ];
    }
    const clients = await this.prisma.client.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { _count: { select: { parties: true } } },
    });
    return clients.map((c) => ({
      id: c.id,
      fileNumber: c.fileNumber,
      fullName: c.fullName,
      clientType: c.clientType,
      primaryPhone: c.primaryPhone,
      secondaryPhone: c.secondaryPhone,
      governorate: c.governorate,
      caseCount: c._count.parties,
      createdAt: c.createdAt,
    }));
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const fullName = requiredString(body?.fullName, 'اسم الموكل', 200);
    const primaryPhone = requiredString(body?.primaryPhone, 'رقم الهاتف', 40);
    const clientType = body?.clientType ?? 'INDIVIDUAL';
    if (!['INDIVIDUAL', 'COMPANY', 'ORGANIZATION'].includes(clientType)) {
      throw new BadRequestException('نوع الموكل غير صالح');
    }
    if (body?.nationalId) {
      const dup = await this.prisma.client.findFirst({
        where: { firmId: user.firmId, nationalId: String(body.nationalId).trim(), deletedAt: null },
      });
      if (dup) throw new ConflictException(`الرقم القومي مسجل بالفعل للموكل ${dup.fullName} (ملف ${dup.fileNumber})`);
    }

    const fileNumber = body?.fileNumber
      ? requiredString(body.fileNumber, 'رقم ملف الموكل', 40)
      : await this.nextFileNumber(user.firmId);

    const client = await this.prisma.$transaction(async (tx) => {
      const created = await tx.client.create({
        data: {
          firmId: user.firmId,
          fileNumber,
          fullName,
          clientType,
          nationalId: optionalString(body?.nationalId, 'الرقم القومي', 40),
          primaryPhone,
          secondaryPhone: optionalString(body?.secondaryPhone, 'الهاتف البديل', 40),
          email: optionalString(body?.email, 'البريد الإلكتروني', 200),
          address: optionalString(body?.address, 'العنوان', 500),
          governorate: optionalString(body?.governorate, 'المحافظة', 100),
          notes: optionalString(body?.notes, 'الملاحظات', 4000),
          createdById: user.id,
        },
      });
      await this.audit.log(tx, user, meta, {
        action: 'client.create',
        entityType: 'Client',
        entityId: created.id,
        after: { fullName: created.fullName, fileNumber: created.fileNumber },
      });
      return created;
    });
    return client;
  }

  async get(user: AuthUser, id: string) {
    const client = await this.prisma.client.findFirst({
      where: { id, firmId: user.firmId, deletedAt: null },
      include: {
        powersOfAttorney: { orderBy: { createdAt: 'desc' } },
        notesLog: { orderBy: { createdAt: 'desc' }, take: 50, include: { createdBy: { select: { fullNameAr: true } } } },
        parties: {
          include: {
            case: {
              include: {
                category: true,
                court: true,
                circuit: true,
                responsibleLawyer: { select: { id: true, fullNameAr: true } },
                sessions: {
                  where: { status: 'SCHEDULED' },
                  orderBy: { calendarEvent: { startsAt: 'asc' } },
                  take: 1,
                  include: { calendarEvent: true },
                },
              },
            },
          },
        },
      },
    });
    if (!client) throw new NotFoundException('الموكل غير موجود');
    if (!has(user, 'case:read:all')) {
      const allowedCaseIds = new Set(
        (
          await this.prisma.case.findMany({
            where: {
              firmId: user.firmId,
              id: { in: client.parties.map((p) => p.caseId) },
              OR: [
                { responsibleLawyerId: user.id },
                { lawyers: { some: { userId: user.id } } },
                { accessGrants: { some: { userId: user.id } } },
              ],
            },
            select: { id: true },
          })
        ).map((c) => c.id),
      );
      client.parties = client.parties.filter((p) => allowedCaseIds.has(p.caseId));
    }

    const cases = client.parties.map((p) => {
      const c = p.case;
      const next = c.sessions[0]?.calendarEvent ?? null;
      return {
        id: c.id,
        internalNumber: c.internalNumber,
        caseNumber: c.caseNumber,
        caseYear: c.caseYear,
        category: c.category.nameAr,
        court: c.court?.name ?? null,
        circuit: c.circuit?.name ?? null,
        status: c.status,
        latestAction: c.latestAction,
        responsibleLawyer: c.responsibleLawyer?.fullNameAr ?? null,
        nextSessionAt: next?.startsAt ?? null,
      };
    });

    const active = new Set(['NEW', 'IN_PROGRESS', 'ADJOURNED', 'AT_EXPERTS', 'RESERVED_FOR_JUDGMENT', 'SUSPENDED', 'STRUCK_OFF', 'JUDGMENT_ISSUED', 'APPEAL', 'CASSATION', 'EXECUTION']);
    return {
      id: client.id,
      fileNumber: client.fileNumber,
      fullName: client.fullName,
      clientType: client.clientType,
      nationalId: client.nationalId,
      primaryPhone: client.primaryPhone,
      secondaryPhone: client.secondaryPhone,
      email: client.email,
      address: client.address,
      governorate: client.governorate,
      notes: client.notes,
      createdAt: client.createdAt,
      powersOfAttorney: client.powersOfAttorney,
      notesLog: client.notesLog,
      cases,
      counters: {
        total: cases.length,
        active: cases.filter((c) => active.has(c.status)).length,
        atExperts: cases.filter((c) => c.status === 'AT_EXPERTS').length,
        reserved: cases.filter((c) => c.status === 'RESERVED_FOR_JUDGMENT').length,
        completed: cases.filter((c) => c.status === 'COMPLETED' || c.status === 'ARCHIVED').length,
      },
      upcomingSessions: cases.filter((c) => c.nextSessionAt).sort((a, b) => +new Date(a.nextSessionAt!) - +new Date(b.nextSessionAt!)),
    };
  }

  async update(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const before = await this.prisma.client.findFirst({ where: { id, firmId: user.firmId, deletedAt: null } });
    if (!before) throw new NotFoundException('الموكل غير موجود');
    const updated = await this.prisma.$transaction(async (tx) => {
      const c = await tx.client.update({
        where: { id },
        data: {
          fullName: body?.fullName ? requiredString(body.fullName, 'اسم الموكل', 200) : undefined,
          primaryPhone: body?.primaryPhone ? requiredString(body.primaryPhone, 'رقم الهاتف', 40) : undefined,
          secondaryPhone: body?.secondaryPhone !== undefined ? optionalString(body.secondaryPhone, 'الهاتف البديل', 40) : undefined,
          email: body?.email !== undefined ? optionalString(body.email, 'البريد الإلكتروني', 200) : undefined,
          address: body?.address !== undefined ? optionalString(body.address, 'العنوان', 500) : undefined,
          governorate: body?.governorate !== undefined ? optionalString(body.governorate, 'المحافظة', 100) : undefined,
          nationalId: body?.nationalId !== undefined ? optionalString(body.nationalId, 'الرقم القومي', 40) : undefined,
          notes: body?.notes !== undefined ? optionalString(body.notes, 'الملاحظات', 4000) : undefined,
        },
      });
      await this.audit.log(tx, user, meta, {
        action: 'client.update',
        entityType: 'Client',
        entityId: id,
        before: { fullName: before.fullName, primaryPhone: before.primaryPhone },
        after: { fullName: c.fullName, primaryPhone: c.primaryPhone },
      });
      return c;
    });
    return updated;
  }

  async addNote(user: AuthUser, id: string, body: any) {
    const client = await this.prisma.client.findFirst({ where: { id, firmId: user.firmId } });
    if (!client) throw new NotFoundException('الموكل غير موجود');
    return this.prisma.clientNote.create({
      data: { clientId: id, body: requiredString(body?.body, 'الملاحظة', 4000), createdById: user.id },
    });
  }

  private async nextFileNumber(firmId: string) {
    const count = await this.prisma.client.count({ where: { firmId } });
    for (let i = count + 1; i < count + 50; i++) {
      const candidate = `C-${String(i).padStart(4, '0')}`;
      const exists = await this.prisma.client.findFirst({ where: { firmId, fileNumber: candidate } });
      if (!exists) return candidate;
    }
    return `C-${Date.now()}`;
  }
}
