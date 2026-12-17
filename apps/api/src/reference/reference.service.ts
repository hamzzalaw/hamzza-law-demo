import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, RequestMeta } from '../common/types';
import { optionalString, requiredString } from '../common/validate';
import { AuditService } from '../common/audit.service';

@Injectable()
export class ReferenceService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async createBranch(user: AuthUser, body: any, meta: RequestMeta) {
    const name = requiredString(body?.name, 'اسم الفرع', 80);
    const branch = await this.prisma.branch.create({
      data: {
        firmId: user.firmId,
        name,
        address: optionalString(body?.address, 'العنوان') ?? undefined,
        phone: optionalString(body?.phone, 'الهاتف') ?? undefined,
        isMain: body?.isMain === true,
      },
    });
    if (branch.isMain) {
      await this.prisma.branch.updateMany({ where: { firmId: user.firmId, id: { not: branch.id } }, data: { isMain: false } });
    }
    await this.audit.log(this.prisma, user, meta, { action: 'branch.created', entityType: 'Branch', entityId: branch.id, after: { name } });
    return branch;
  }

  async updateBranch(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const existing = await this.prisma.branch.findFirst({ where: { id, firmId: user.firmId } });
    if (!existing) throw new NotFoundException('الفرع مش موجود');
    const data: any = {};
    if (body?.name !== undefined) data.name = requiredString(body.name, 'اسم الفرع', 80);
    if (body?.address !== undefined) data.address = optionalString(body.address, 'العنوان') ?? null;
    if (body?.phone !== undefined) data.phone = optionalString(body.phone, 'الهاتف') ?? null;
    if (body?.isMain !== undefined) data.isMain = body.isMain === true;
    const updated = await this.prisma.branch.update({ where: { id }, data });
    if (updated.isMain) {
      await this.prisma.branch.updateMany({ where: { firmId: user.firmId, id: { not: id } }, data: { isMain: false } });
    }
    await this.audit.log(this.prisma, user, meta, {
      action: 'branch.updated',
      entityType: 'Branch',
      entityId: id,
      before: { name: existing.name, address: existing.address, phone: existing.phone, isMain: existing.isMain },
      after: { name: updated.name, address: updated.address, phone: updated.phone, isMain: updated.isMain },
    });
    return updated;
  }

  async deleteBranch(user: AuthUser, id: string, meta: RequestMeta) {
    const existing = await this.prisma.branch.findFirst({ where: { id, firmId: user.firmId }, include: { _count: { select: { users: true } } } });
    if (!existing) throw new NotFoundException('الفرع مش موجود');
    if (existing._count.users > 0) throw new BadRequestException('فيه مستخدمين على الفرع — انقلهم الأول');
    if (existing.isMain) throw new BadRequestException('الفرع الرئيسي مش بيتحذف');
    await this.prisma.branch.delete({ where: { id } });
    await this.audit.log(this.prisma, user, meta, { action: 'branch.deleted', entityType: 'Branch', entityId: id, before: { name: existing.name } });
    return { ok: true };
  }

  async branches(user: AuthUser) {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT id, name, address, phone, "isMain"
      FROM "Branch"
      WHERE "firmId" = ${user.firmId}
      ORDER BY "isMain" DESC, name ASC
    `;
    return rows.map((b) => ({ id: b.id, name: b.name, address: b.address, phone: b.phone ?? null, isMain: b.isMain }));
  }

  async bootstrap(user: AuthUser) {
    const [categories, courts, documentCategories, users, roles, deadlineRules, expertOffices] = await Promise.all([
      this.prisma.caseCategory.findMany({
        where: { firmId: user.firmId, isActive: true },
        orderBy: { sortOrder: 'asc' },
        include: { subcategories: { where: { isActive: true } } },
      }),
      this.prisma.court.findMany({
        where: { firmId: user.firmId, isActive: true },
        orderBy: { name: 'asc' },
        include: { circuits: { where: { isActive: true }, orderBy: { name: 'asc' } } },
      }),
      this.prisma.documentCategory.findMany({ where: { firmId: user.firmId }, orderBy: { nameAr: 'asc' } }),
      this.prisma.user.findMany({
        where: { firmId: user.firmId, isActive: true, deletedAt: null },
        select: { id: true, fullNameAr: true, jobTitle: true, email: true },
        orderBy: { fullNameAr: 'asc' },
      }),
      this.prisma.role.findMany({ where: { firmId: user.firmId }, include: { rolePermissions: { include: { permission: true } } } }),
      this.prisma.deadlineRule.findMany({ where: { firmId: user.firmId, isActive: true }, orderBy: { procedureKey: 'asc' } }),
      this.prisma.expertOffice.findMany({ where: { firmId: user.firmId }, orderBy: { name: 'asc' }, include: { experts: true } }),
    ]);

    return {
      categories,
      courts,
      documentCategories,
      users,
      roles: roles.map((r) => ({ id: r.id, key: r.key, nameAr: r.nameAr, permissions: r.rolePermissions.map((p) => p.permission.key) })),
      deadlineRules,
      expertOffices,
    };
  }
}
