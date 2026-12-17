import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta, caseScope } from '../common/types';
import { optionalDate, optionalString, requiredString } from '../common/validate';
import { cairoDateTime } from '../common/time';

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async list(user: AuthUser, query: any) {
    const where: Prisma.TaskWhereInput = { firmId: user.firmId };
    if (query?.status) where.status = String(query.status) as any;
    if (query?.caseId) where.caseId = String(query.caseId);
    if (query?.mine === 'true') where.assigneeId = user.id;
    if (!user.permissions.has('case:read:all')) {
      where.OR = [{ assigneeId: user.id }, { createdById: user.id }, { case: { ...caseScope(user) } }];
    }
    return this.prisma.task.findMany({
      where,
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
      take: 200,
      include: { case: { select: { id: true, caseNumber: true, caseYear: true } }, assignee: { select: { id: true, fullNameAr: true } } },
    });
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const title = requiredString(body?.title, 'عنوان المهمة', 300);
    const due = optionalDate(body?.dueDate, 'الموعد النهائي');
    const task = await this.prisma.$transaction(async (tx) => {
      const t = await tx.task.create({
        data: {
          firmId: user.firmId,
          caseId: optionalString(body?.caseId, 'القضية'),
          clientId: optionalString(body?.clientId, 'الموكل'),
          title,
          description: optionalString(body?.description, 'الوصف', 4000),
          assigneeId: optionalString(body?.assigneeId, 'المسؤول') ?? user.id,
          priority: (optionalString(body?.priority, 'الأولوية', 20) as any) ?? 'NORMAL',
          dueDate: due ? cairoDateTime(due, '17:00') : null,
          createdById: user.id,
        },
      });
      await this.audit.log(tx, user, meta, { action: 'task.create', entityType: 'Task', entityId: t.id, after: { title } });
      return t;
    });
    return task;
  }

  async update(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const before = await this.prisma.task.findFirst({ where: { id, firmId: user.firmId } });
    if (!before) throw new NotFoundException('المهمة غير موجودة');
    const status = optionalString(body?.status, 'الحالة', 20) as any;
    if (status && !['NEW', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED'].includes(status)) {
      throw new BadRequestException('حالة المهمة غير صالحة');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const t = await tx.task.update({
        where: { id },
        data: {
          title: body?.title ? requiredString(body.title, 'عنوان المهمة', 300) : undefined,
          description: body?.description !== undefined ? optionalString(body.description, 'الوصف', 4000) : undefined,
          assigneeId: body?.assigneeId !== undefined ? optionalString(body.assigneeId, 'المسؤول') : undefined,
          status: status ?? undefined,
          priority: (optionalString(body?.priority, 'الأولوية', 20) as any) ?? undefined,
          dueDate: body?.dueDate !== undefined ? (body.dueDate ? cairoDateTime(String(body.dueDate), '17:00') : null) : undefined,
          completedAt: status === 'COMPLETED' ? new Date() : undefined,
        },
      });
      await this.audit.log(tx, user, meta, { action: 'task.update', entityType: 'Task', entityId: id, before: { status: before.status }, after: { status: t.status } });
      return t;
    });
    return updated;
  }
}
