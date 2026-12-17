import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CaseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta, caseScope, has } from '../common/types';
import { optionalDate, optionalDecimal, optionalString, requiredDate, requiredInt, requiredString } from '../common/validate';
import { dateOnly } from '../common/time';

export const CASE_INCLUDE = {
  category: true,
  subcategory: true,
  court: true,
  circuit: true,
  responsibleLawyer: { select: { id: true, fullNameAr: true } },
  parties: { include: { client: { select: { id: true, fullName: true, fileNumber: true, primaryPhone: true } } } },
  lawyers: { include: { user: { select: { id: true, fullNameAr: true } } } },
} satisfies Prisma.CaseInclude;

const NEXT_SESSION = {
  where: { status: 'SCHEDULED' as const },
  orderBy: { calendarEvent: { startsAt: 'asc' as const } },
  take: 1,
  include: { calendarEvent: true },
};

@Injectable()
export class CasesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async list(user: AuthUser, query: any) {
    const page = Math.max(1, Number(query?.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Number(query?.pageSize ?? 25)));
    const where: Prisma.CaseWhereInput = { firmId: user.firmId, deletedAt: null, ...caseScope(user) };

    if (query?.q) {
      const term = String(query.q).trim();
      where.AND = [
        {
          OR: [
            { caseNumber: { contains: term } },
            { internalNumber: { contains: term, mode: 'insensitive' } },
            { subject: { contains: term, mode: 'insensitive' } },
            { parties: { some: { name: { contains: term, mode: 'insensitive' } } } },
            { parties: { some: { client: { fullName: { contains: term, mode: 'insensitive' } } } } },
          ],
        },
      ];
    }
    if (query?.status) {
      const statuses = String(query.status).split(',').filter(Boolean) as CaseStatus[];
      where.status = statuses.length === 1 ? statuses[0] : { in: statuses };
    }
    if (query?.categoryId) where.categoryId = String(query.categoryId);
    if (query?.courtId) where.courtId = String(query.courtId);
    if (query?.lawyerId) where.responsibleLawyerId = String(query.lawyerId);
    if (query?.archived === 'true') where.status = 'ARCHIVED';
    else if (!query?.status && query?.archived !== 'all') where.status = { not: 'ARCHIVED' };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.case.count({ where }),
      this.prisma.case.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { ...CASE_INCLUDE, sessions: NEXT_SESSION },
      }),
    ]);

    return {
      total,
      page,
      pageSize,
      rows: rows.map((c) => this.toRow(c)),
    };
  }

  toRow(c: any) {
    const next = c.sessions?.[0]?.calendarEvent ?? null;
    const clients = (c.parties ?? []).filter((p: any) => p.role === 'CLIENT');
    return {
      id: c.id,
      internalNumber: c.internalNumber,
      caseNumber: c.caseNumber,
      caseYear: c.caseYear,
      categoryId: c.categoryId,
      category: c.category?.nameAr ?? null,
      subcategory: c.subcategory?.nameAr ?? null,
      court: c.court?.name ?? null,
      courtId: c.courtId,
      circuit: c.circuit?.name ?? null,
      circuitId: c.circuitId,
      subject: c.subject,
      status: c.status,
      registeredAt: c.registeredAt,
      latestAction: c.latestAction,
      nextRequiredAction: c.nextRequiredAction,
      responsibleLawyer: c.responsibleLawyer?.fullNameAr ?? null,
      responsibleLawyerId: c.responsibleLawyerId,
      clients: clients.map((p: any) => ({ id: p.clientId, name: p.name, fileNumber: p.client?.fileNumber ?? null })),
      opponents: (c.parties ?? []).filter((p: any) => p.role === 'OPPONENT').map((p: any) => p.name),
      nextSessionAt: next?.startsAt ?? null,
      nextSessionId: c.sessions?.[0]?.id ?? null,
      archivedAt: c.archivedAt,
    };
  }

  async get(user: AuthUser, id: string) {
    const c = await this.prisma.case.findFirst({
      where: { id, firmId: user.firmId, deletedAt: null, ...caseScope(user) },
      include: {
        ...CASE_INCLUDE,
        sessions: {
          orderBy: { calendarEvent: { startsAt: 'desc' } },
          include: { calendarEvent: true, court: true, circuit: true, lawyer: { select: { id: true, fullNameAr: true } }, decision: true },
        },
        statusHistory: { orderBy: { changedAt: 'desc' }, include: { changedBy: { select: { fullNameAr: true } } } },
        actions: { orderBy: { occurredAt: 'desc' }, take: 100, include: { createdBy: { select: { fullNameAr: true } } } },
        documents: { where: { deletedAt: null }, orderBy: { uploadedAt: 'desc' } },
        expertAssignments: { orderBy: { referredAt: 'desc' }, include: { office: true, expert: true } },
        judgments: { orderBy: { judgmentDate: 'desc' } },
        deadlines: { orderBy: { approvedEndDate: 'asc' } },
        tasks: { orderBy: { dueDate: 'asc' } },
      },
    });
    if (!c) throw new NotFoundException('القضية غير موجودة أو غير مصرح لك بالوصول إليها');

    const scheduled = c.sessions.filter((s) => s.status === 'SCHEDULED').sort((a, b) => +a.calendarEvent.startsAt - +b.calendarEvent.startsAt);
    return {
      ...this.toRow({ ...c, sessions: scheduled.slice(0, 1) }),
      claims: c.claims,
      claimAmount: c.claimAmount,
      degree: c.degree,
      notes: c.notes,
      courtAddress: c.courtAddress ?? c.court?.address ?? null,
      courtroom: c.courtroom,
      courtBuilding: c.courtBuilding,
      courtMapUrl: c.courtMapUrl ?? c.court?.mapUrl ?? null,
      parties: c.parties,
      lawyers: c.lawyers.map((l) => ({ id: l.userId, name: l.user.fullNameAr, role: l.role })),
      sessions: c.sessions.map((s) => ({
        id: s.id,
        startsAt: s.calendarEvent.startsAt,
        status: s.status,
        attendanceStatus: s.attendanceStatus,
        decisionType: s.decisionType,
        whatHappened: s.whatHappened,
        nextRequiredAction: s.nextRequiredAction,
        court: s.court?.name ?? c.court?.name ?? null,
        circuit: s.circuit?.name ?? c.circuit?.name ?? null,
        courtroom: s.courtroom,
        lawyer: s.lawyer?.fullNameAr ?? null,
        eventStatus: s.calendarEvent.status,
        previousSessionId: s.previousSessionId,
        decision: s.decision,
      })),
      statusHistory: c.statusHistory,
      actions: c.actions,
      documents: c.documents,
      expertAssignments: c.expertAssignments,
      judgments: c.judgments,
      deadlines: c.deadlines,
      tasks: c.tasks,
      archiveRecords: await this.prisma.archiveRecord.findMany({ where: { caseId: id }, orderBy: { archivedAt: 'desc' } }),
    };
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const caseNumber = requiredString(body?.caseNumber, 'رقم القضية', 50);
    const caseYear = requiredInt(body?.caseYear, 'سنة القضية', 1900, 2200);
    const categoryId = requiredString(body?.categoryId, 'نوع القضية');
    const subject = requiredString(body?.subject, 'موضوع القضية', 2000);
    const registeredAt = requiredDate(body?.registeredAt, 'تاريخ قيد القضية');
    const courtId = optionalString(body?.courtId, 'المحكمة');
    const circuitId = optionalString(body?.circuitId, 'الدائرة');

    const category = await this.prisma.caseCategory.findFirst({ where: { id: categoryId, firmId: user.firmId } });
    if (!category) throw new BadRequestException('نوع القضية غير موجود');

    const parties: any[] = Array.isArray(body?.parties) ? body.parties : [];
    if (!parties.some((p) => p?.role === 'CLIENT')) {
      throw new BadRequestException('لازم تضيف موكل واحد على الأقل للقضية');
    }

    // Duplicate prevention (court + number + year + category), overridable with a recorded reason.
    const duplicate = await this.prisma.case.findFirst({
      where: { firmId: user.firmId, courtId: courtId ?? null, caseNumber, caseYear, categoryId, deletedAt: null },
      include: { parties: { where: { role: 'CLIENT' } } },
    });
    if (duplicate && !body?.overrideDuplicate) {
      throw new ConflictException({
        message: `يوجد قضية مسجلة بنفس الرقم والسنة والمحكمة (${duplicate.internalNumber}). لو دي قضية مختلفة أكّد الاستمرار مع ذكر السبب.`,
        duplicateCaseId: duplicate.id,
        duplicateInternalNumber: duplicate.internalNumber,
        duplicateClients: duplicate.parties.map((p) => p.name),
      });
    }
    if (duplicate && body?.overrideDuplicate && !optionalString(body?.overrideReason, 'سبب تجاوز التحذير', 500)) {
      throw new BadRequestException('لازم تكتب سبب تسجيل قضية مكررة');
    }

    const internalNumber = await this.nextInternalNumber(user.firmId, caseYear);

    const created = await this.prisma.$transaction(async (tx) => {
      const c = await tx.case.create({
        data: {
          firmId: user.firmId,
          internalNumber,
          caseNumber,
          caseYear,
          categoryId,
          subcategoryId: optionalString(body?.subcategoryId, 'التصنيف الفرعي'),
          degree: optionalString(body?.degree, 'درجة التقاضي', 100),
          courtId,
          circuitId,
          courtAddress: optionalString(body?.courtAddress, 'عنوان المحكمة', 300),
          courtMapUrl: optionalString(body?.courtMapUrl, 'رابط الموقع', 500),
          courtBuilding: optionalString(body?.courtBuilding, 'مبنى المحكمة', 200),
          courtroom: optionalString(body?.courtroom, 'قاعة الجلسة', 100),
          subject,
          claims: optionalString(body?.claims, 'الطلبات', 4000),
          claimAmount: optionalDecimal(body?.claimAmount, 'قيمة المطالبة'),
          status: 'NEW',
          registeredAt: dateOnly(registeredAt),
          latestAction: optionalString(body?.latestAction, 'آخر إجراء', 500),
          nextRequiredAction: optionalString(body?.nextRequiredAction, 'الإجراء المطلوب', 1000),
          notes: optionalString(body?.notes, 'ملاحظات المحامي', 4000),
          responsibleLawyerId: optionalString(body?.responsibleLawyerId, 'المحامي المسؤول') ?? user.id,
          createdById: user.id,
          parties: {
            create: parties.map((p) => ({
              clientId: optionalString(p?.clientId, 'الموكل'),
              name: requiredString(p?.name, 'اسم الطرف', 200),
              role: p?.role === 'OPPONENT' ? 'OPPONENT' : 'CLIENT',
              legalCapacity: optionalString(p?.legalCapacity, 'صفة الطرف', 200),
              isPrimary: Boolean(p?.isPrimary),
              notes: optionalString(p?.notes, 'ملاحظات الطرف', 1000),
            })),
          },
          lawyers: {
            create: (Array.isArray(body?.lawyerIds) ? body.lawyerIds : [])
              .filter((x: unknown) => typeof x === 'string')
              .map((uid: string) => ({ userId: uid, role: uid === (body?.responsibleLawyerId ?? user.id) ? 'LEAD' : 'ASSISTANT' })),
          },
          statusHistory: { create: { fromStatus: null, toStatus: 'NEW', changedById: user.id, reason: 'تسجيل القضية' } },
        },
        include: CASE_INCLUDE,
      });

      await tx.caseAction.create({
        data: { caseId: c.id, type: 'CASE_CREATED', title: 'تسجيل القضية', description: `قضية رقم ${caseNumber} لسنة ${caseYear}`, createdById: user.id },
      });

      if (duplicate) {
        await tx.caseAction.create({
          data: {
            caseId: c.id,
            type: 'DUPLICATE_OVERRIDE',
            title: 'تجاوز تحذير قضية مكررة',
            description: `سبب: ${optionalString(body?.overrideReason, 'سبب', 500)} — القضية المشابهة ${duplicate.internalNumber}`,
            createdById: user.id,
          },
        });
      }

      await this.audit.log(tx, user, meta, {
        action: 'case.create',
        entityType: 'Case',
        entityId: c.id,
        after: { internalNumber: c.internalNumber, caseNumber, caseYear, categoryId, duplicateOverride: Boolean(duplicate) },
      });
      return c;
    });

    return created;
  }

  async update(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const before = await this.prisma.case.findFirst({ where: { id, firmId: user.firmId, deletedAt: null, ...caseScope(user) } });
    if (!before) throw new NotFoundException('القضية غير موجودة');
    if (before.status === 'ARCHIVED' && !has(user, 'case:restore')) {
      throw new ForbiddenException('القضية مؤرشفة، لا يمكن تعديلها');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const c = await tx.case.update({
        where: { id },
        data: {
          caseNumber: body?.caseNumber !== undefined ? requiredString(body.caseNumber, 'رقم القضية', 50) : undefined,
          caseYear: body?.caseYear !== undefined ? requiredInt(body.caseYear, 'سنة القضية', 1900, 2200) : undefined,
          categoryId: optionalString(body?.categoryId, 'نوع القضية') ?? undefined,
          subcategoryId: body?.subcategoryId !== undefined ? optionalString(body.subcategoryId, 'التصنيف الفرعي') : undefined,
          degree: body?.degree !== undefined ? optionalString(body.degree, 'درجة التقاضي', 100) : undefined,
          courtId: body?.courtId !== undefined ? optionalString(body.courtId, 'المحكمة') : undefined,
          circuitId: body?.circuitId !== undefined ? optionalString(body.circuitId, 'الدائرة') : undefined,
          courtroom: body?.courtroom !== undefined ? optionalString(body.courtroom, 'قاعة الجلسة', 100) : undefined,
          subject: body?.subject !== undefined ? requiredString(body.subject, 'موضوع القضية', 2000) : undefined,
          claims: body?.claims !== undefined ? optionalString(body.claims, 'الطلبات', 4000) : undefined,
          claimAmount: body?.claimAmount !== undefined ? optionalDecimal(body.claimAmount, 'قيمة المطالبة') : undefined,
          latestAction: body?.latestAction !== undefined ? optionalString(body.latestAction, 'آخر إجراء', 500) : undefined,
          nextRequiredAction: body?.nextRequiredAction !== undefined ? optionalString(body.nextRequiredAction, 'الإجراء المطلوب', 1000) : undefined,
          notes: body?.notes !== undefined ? optionalString(body.notes, 'ملاحظات المحامي', 4000) : undefined,
          responsibleLawyerId: body?.responsibleLawyerId !== undefined ? optionalString(body.responsibleLawyerId, 'المحامي المسؤول') : undefined,
        },
        include: CASE_INCLUDE,
      });

      if (body?.parties !== undefined) {
        // Parties are replaced as a set, in the same transaction, so a case never ends up clientless.
        const parties: any[] = Array.isArray(body.parties) ? body.parties : [];
        if (!parties.some((p) => p?.role === 'CLIENT')) throw new BadRequestException('لازم يفضل موكل واحد على الأقل');
        await tx.caseParty.deleteMany({ where: { caseId: id } });
        for (const p of parties) {
          await tx.caseParty.create({
            data: {
              caseId: id,
              clientId: optionalString(p?.clientId, 'الموكل'),
              name: requiredString(p?.name, 'اسم الطرف', 200),
              role: p?.role === 'OPPONENT' ? 'OPPONENT' : 'CLIENT',
              legalCapacity: optionalString(p?.legalCapacity, 'صفة الطرف', 200),
              isPrimary: Boolean(p?.isPrimary),
            },
          });
        }
      }

      await this.audit.log(tx, user, meta, {
        action: 'case.update',
        entityType: 'Case',
        entityId: id,
        before: { subject: before.subject, courtId: before.courtId, nextRequiredAction: before.nextRequiredAction },
        after: { subject: c.subject, courtId: c.courtId, nextRequiredAction: c.nextRequiredAction },
      });
      return c;
    });
    return updated;
  }

  async changeStatus(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const before = await this.prisma.case.findFirst({ where: { id, firmId: user.firmId, deletedAt: null, ...caseScope(user) } });
    if (!before) throw new NotFoundException('القضية غير موجودة');
    const toStatus = requiredString(body?.status, 'الحالة') as CaseStatus;
    const allowed: CaseStatus[] = ['NEW', 'IN_PROGRESS', 'ADJOURNED', 'AT_EXPERTS', 'RESERVED_FOR_JUDGMENT', 'SUSPENDED', 'STRUCK_OFF', 'JUDGMENT_ISSUED', 'APPEAL', 'CASSATION', 'EXECUTION', 'COMPLETED'];
    if (!allowed.includes(toStatus)) throw new BadRequestException('حالة غير مسموحة من هنا');
    if (before.status === 'ARCHIVED') throw new ForbiddenException('القضية مؤرشفة، استرجعها الأول');
    if (before.status === toStatus) return { ok: true, unchanged: true };

    const reason = optionalString(body?.reason, 'سبب تغيير الحالة', 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.case.update({ where: { id }, data: { status: toStatus, latestAction: `تغيير الحالة إلى ${toStatus}` } });
      await tx.caseStatusHistory.create({ data: { caseId: id, fromStatus: before.status, toStatus, reason, changedById: user.id } });
      await tx.caseAction.create({
        data: { caseId: id, type: 'STATUS_CHANGE', title: 'تغيير حالة القضية', description: `${before.status} → ${toStatus}${reason ? ` (${reason})` : ''}`, createdById: user.id },
      });
      await this.audit.log(tx, user, meta, {
        action: 'case.status_change',
        entityType: 'Case',
        entityId: id,
        before: { status: before.status },
        after: { status: toStatus, reason },
      });
    });
    return { ok: true, status: toStatus };
  }

  async archive(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const c = await this.prisma.case.findFirst({
      where: { id, firmId: user.firmId, deletedAt: null },
      include: { sessions: { where: { status: 'SCHEDULED' }, include: { calendarEvent: true } }, deadlines: true, tasks: true, documents: true },
    });
    if (!c) throw new NotFoundException('القضية غير موجودة');
    if (c.status === 'ARCHIVED') throw new ConflictException('القضية مؤرشفة بالفعل');
    if (!['COMPLETED', 'JUDGMENT_ISSUED'].includes(c.status)) {
      throw new BadRequestException(
        c.status === 'STRUCK_OFF'
          ? 'القضية المشطوبة لسه شغالة: ليها ميعاد تجديد ٦٠ يومًا. سجّل التجديد أو انتهاء الميعاد الأول.'
          : 'ما ينفعش تؤرشف قضية لسه شغالة. سجّل انتهاءها الأول.',
      );
    }

    const force = Boolean(body?.force);
    const reason = optionalString(body?.reason, 'سبب الأرشفة', 1000);
    const blockers: string[] = [];

    const openSessions = c.sessions.filter((s) => s.calendarEvent.startsAt.getTime() > Date.now());
    if (openSessions.length) blockers.push(`فيه ${openSessions.length} جلسة قادمة لسه مجدولة`);
    const openDeadlines = c.deadlines.filter((d) => !d.actionTakenAt && d.reviewStatus !== 'CANCELLED');
    const overdueDeadlines = openDeadlines.filter((d) => {
      const end = d.approvedEndDate ?? d.calculatedEndDate;
      return end ? end.getTime() < Date.now() - 86400000 : false;
    });
    if (overdueDeadlines.length) blockers.push(`فيه ${overdueDeadlines.length} ميعاد قانوني عدّى من غير إجراء`);
    if (openDeadlines.length) blockers.push(`فيه ${openDeadlines.length} ميعاد قانوني لسه مفتوح`);
    const openTasks = c.tasks.filter((t) => ['NEW', 'IN_PROGRESS'].includes(t.status));
    if (openTasks.length) blockers.push(`فيه ${openTasks.length} مهمة مفتوحة`);

    if (blockers.length && !force) {
      throw new ConflictException({ message: `ما ينفعش تتم الأرشفة: ${blockers.join('، ')}.`, blockers });
    }
    if (blockers.length && force && !reason) {
      throw new BadRequestException('الأرشفة مع وجود عناصر مفتوحة تحتاج سببًا مكتوبًا');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.case.update({
        where: { id },
        data: { status: 'ARCHIVED', archivedAt: new Date(), archivedById: user.id, archiveReason: reason },
      });
      await tx.caseStatusHistory.create({ data: { caseId: id, fromStatus: c.status, toStatus: 'ARCHIVED', reason, changedById: user.id } });
      await tx.archiveRecord.create({
        data: {
          caseId: id,
          status: 'ARCHIVED',
          archivedById: user.id,
          reason,
          snapshot: {
            caseNumber: c.caseNumber,
            caseYear: c.caseYear,
            sessions: c.sessions.length,
            documents: c.documents.length,
            deadlines: c.deadlines.length,
            blockers,
            forced: force,
          } as any,
        },
      });
      await tx.caseAction.create({ data: { caseId: id, type: 'ARCHIVED', title: 'نقل القضية للأرشيف', description: reason ?? undefined, createdById: user.id } });
      await this.audit.log(tx, user, meta, { action: 'case.archive', entityType: 'Case', entityId: id, before: { status: c.status }, after: { status: 'ARCHIVED', blockers, forced: force } });
    });
    return { ok: true, archived: true, blockers };
  }

  async restore(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const c = await this.prisma.case.findFirst({ where: { id, firmId: user.firmId, deletedAt: null } });
    if (!c) throw new NotFoundException('القضية غير موجودة');
    if (c.status !== 'ARCHIVED') throw new BadRequestException('القضية غير مؤرشفة');
    const reason = optionalString(body?.reason, 'سبب الاسترجاع', 1000);
    await this.prisma.$transaction(async (tx) => {
      await tx.case.update({ where: { id }, data: { status: 'COMPLETED', archivedAt: null, archivedById: null } });
      await tx.caseStatusHistory.create({ data: { caseId: id, fromStatus: 'ARCHIVED', toStatus: 'COMPLETED', reason: reason ?? 'استرجاع من الأرشيف', changedById: user.id } });
      await tx.archiveRecord.create({ data: { caseId: id, status: 'RESTORED', archivedById: user.id, reason } });
      await tx.caseAction.create({ data: { caseId: id, type: 'RESTORED', title: 'استرجاع القضية من الأرشيف', description: reason ?? undefined, createdById: user.id } });
      await this.audit.log(tx, user, meta, { action: 'case.restore', entityType: 'Case', entityId: id, after: { status: 'COMPLETED' } });
    });
    return { ok: true };
  }

  private async nextInternalNumber(firmId: string, year: number) {
    const count = await this.prisma.case.count({ where: { firmId, caseYear: year } });
    for (let i = count + 1; i < count + 100; i++) {
      const candidate = `H-${year}-${String(i).padStart(4, '0')}`;
      const exists = await this.prisma.case.findFirst({ where: { firmId, internalNumber: candidate } });
      if (!exists) return candidate;
    }
    return `H-${year}-${Date.now()}`;
  }
}
