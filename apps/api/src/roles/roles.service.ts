import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';
import { requiredString } from '../common/validate';
import { ALL_PERMISSION_KEYS } from '../users/permission-matrix';

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private shape(r: any) {
    return {
      id: r.id,
      key: r.key,
      nameAr: r.nameAr,
      isSystem: r.isSystem,
      usersCount: r._count?.userRoles ?? 0,
      permissions: (r.rolePermissions ?? []).map((p: any) => p.permission.key),
    };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.role.findMany({
      where: { firmId: user.firmId },
      orderBy: [{ isSystem: 'desc' }, { nameAr: 'asc' }],
      include: { rolePermissions: { include: { permission: true } }, _count: { select: { userRoles: true } } },
    });
    return rows.map((r) => this.shape(r));
  }

  /** كتالوج الصلاحيات اللي الشاشة بتختار منه. */
  catalog() {
    return ALL_PERMISSION_KEYS.map((key) => ({ key, module: key.split(':')[0], action: key.split(':')[1] ?? '' }));
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const nameAr = requiredString(body?.nameAr, 'اسم الدور', 60);
    const permissions: string[] = Array.isArray(body?.permissions) ? body.permissions.filter((p: any) => ALL_PERMISSION_KEYS.includes(String(p))) : [];
    if (!permissions.length) throw new BadRequestException('اختار صلاحية واحدة على الأقل');

    const base = nameAr
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 24);
    let key = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    let n = 1;
    while (await this.prisma.role.findUnique({ where: { firmId_key: { firmId: user.firmId, key } } })) {
      key = `CUSTOM_${Date.now().toString(36).toUpperCase()}_${n++}`;
    }
    void base;

    const perms = await this.prisma.permission.findMany({ where: { key: { in: permissions } } });
    const role = await this.prisma.role.create({
      data: {
        firmId: user.firmId,
        key,
        nameAr,
        isSystem: false,
        rolePermissions: { create: perms.map((p) => ({ permissionId: p.id })) },
      },
      include: { rolePermissions: { include: { permission: true } }, _count: { select: { userRoles: true } } },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'role.created',
      entityType: 'Role',
      entityId: role.id,
      after: { nameAr, permissions },
    });
    return this.shape(role);
  }

  async update(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const role = await this.prisma.role.findFirst({ where: { id, firmId: user.firmId } });
    if (!role) throw new NotFoundException('الدور مش موجود');
    if (role.key === 'ADMIN') throw new BadRequestException('صلاحيات مدير المكتب كاملة ومش بتتعدل');

    const nameAr = body?.nameAr !== undefined ? requiredString(body.nameAr, 'اسم الدور', 60) : undefined;
    const permissions: string[] | undefined = Array.isArray(body?.permissions)
      ? body.permissions.filter((p: any) => ALL_PERMISSION_KEYS.includes(String(p)))
      : undefined;
    if (permissions && !permissions.length) throw new BadRequestException('الدور لازم يكون فيه صلاحية واحدة على الأقل');

    const before = await this.prisma.rolePermission.findMany({ where: { roleId: id }, include: { permission: true } });

    const updated = await this.prisma.$transaction(async (tx) => {
      if (nameAr) await tx.role.update({ where: { id }, data: { nameAr } });
      if (permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        const perms = await tx.permission.findMany({ where: { key: { in: permissions } } });
        for (const p of perms) await tx.rolePermission.create({ data: { roleId: id, permissionId: p.id } });
      }
      return tx.role.findUniqueOrThrow({
        where: { id },
        include: { rolePermissions: { include: { permission: true } }, _count: { select: { userRoles: true } } },
      });
    });

    await this.audit.log(this.prisma, user, meta, {
      action: 'role.updated',
      entityType: 'Role',
      entityId: id,
      before: { nameAr: role.nameAr, permissions: before.map((b) => b.permission.key) },
      after: { nameAr: updated.nameAr, permissions: updated.rolePermissions.map((p) => p.permission.key) },
    });
    return this.shape(updated);
  }

  async remove(user: AuthUser, id: string, meta: RequestMeta) {
    const role = await this.prisma.role.findFirst({
      where: { id, firmId: user.firmId },
      include: { _count: { select: { userRoles: true } } },
    });
    if (!role) throw new NotFoundException('الدور مش موجود');
    if (role.isSystem) throw new BadRequestException('الأدوار الأساسية مش بتتحذف');
    if (role._count.userRoles > 0) throw new BadRequestException('فيه مستخدمين على الدور ده — غيّر دورهم الأول');
    await this.prisma.role.delete({ where: { id } });
    await this.audit.log(this.prisma, user, meta, { action: 'role.deleted', entityType: 'Role', entityId: id, before: { nameAr: role.nameAr } });
    return { ok: true };
  }
}
