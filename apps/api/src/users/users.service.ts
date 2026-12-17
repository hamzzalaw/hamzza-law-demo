import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';
import { ACTION_LABELS, ALL_PERMISSION_KEYS, MatrixAction, PERMISSION_MATRIX } from './permission-matrix';



@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private select = {
    id: true,
    username: true,
    email: true,
    fullNameAr: true,
    jobTitle: true,
    isActive: true,
    lastLoginAt: true,
    createdAt: true,
    userRoles: { select: { role: { select: { key: true, nameAr: true } } } },
  } as const;

  private shape(r: any) {
    return {
      id: r.id,
      username: r.username ?? '',
      email: r.email,
      fullNameAr: r.fullNameAr,
      jobTitle: r.jobTitle,
      isActive: r.isActive,
      lastLoginAt: r.lastLoginAt,
      createdAt: r.createdAt,
      roles: r.userRoles.map((x: any) => x.role.key),
      roleNames: r.userRoles.map((x: any) => x.role.nameAr),
      isAdmin: r.userRoles.some((x: any) => x.role.key === 'ADMIN'),
    };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.user.findMany({
      where: { firmId: user.firmId, deletedAt: null },
      select: this.select,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => this.shape(r));
  }

  async create(user: AuthUser, body: any, meta: RequestMeta) {
    const username = String(body?.username ?? body?.email ?? '').trim().toLowerCase();
    const rawEmail = String(body?.email ?? '').trim().toLowerCase();
    const email = rawEmail.includes('@') ? rawEmail : null;
    const password = String(body?.password ?? '');
    const fullNameAr = String(body?.fullNameAr ?? '').trim();
    const jobTitle = String(body?.jobTitle ?? '').trim() || null;
    const roleKey = String(body?.role ?? '').trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      throw new BadRequestException('اسم المستخدم ٣–٣٢ حرف: حروف إنجليزي صغيرة وأرقام ونقطة وشرطة ونقطة تحت');
    }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestException('الإيميل مش صحيح');
    if (password.length < 8) throw new BadRequestException('الباسورد لازم ٨ حروف على الأقل');
    if (fullNameAr.length < 3) throw new BadRequestException('اكتب اسم المستخدم');
    if (roleKey === 'ADMIN') throw new BadRequestException('الأدمن مش بيتضاف من هنا');
    const takenUser = await this.prisma.user.findFirst({ where: { username } });
    if (takenUser) throw new BadRequestException('اسم المستخدم ده محجوز');
    const exists = email ? await this.prisma.user.findFirst({ where: { email } }) : null;
    if (exists) throw new BadRequestException('الإيميل ده مستخدم بالفعل');

    const role = await this.prisma.role.findUnique({ where: { firmId_key: { firmId: user.firmId, key: roleKey } } });
    if (!role) throw new BadRequestException('الدور غير موجود في المكتب');

    const created = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          firmId: user.firmId,
          username,
          email,
          passwordHash: await bcrypt.hash(password, 10),
          fullNameAr,
          jobTitle,
          mustChangePassword: true,
          userRoles: { create: [{ roleId: role.id }] },
        },
        select: this.select,
      });
      await this.audit.log(tx, user, meta, {
        action: 'USER_CREATE',
        entityType: 'User',
        entityId: u.id,
        after: { username, email, fullNameAr, role: roleKey },
      });
      return u;
    });
    return this.shape(created);
  }

  /** مصفوفة الصلاحيات: الدور + الاستثناءات، وخانة لكل وحدة/فعل. */
  async permissionMatrix(user: AuthUser, id: string) {
    const target = await this.prisma.user.findFirst({
      where: { id, firmId: user.firmId, deletedAt: null },
      include: {
        userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
        permissionOverrides: true,
      },
    });
    if (!target) throw new NotFoundException('المستخدم مش موجود');
    const isAdmin = target.userRoles.some((r) => r.role.key === 'ADMIN');
    const roleKeys = new Set<string>();
    for (const ur of target.userRoles) for (const rp of ur.role.rolePermissions) roleKeys.add(rp.permission.key);
    const overrides = new Map<string, boolean>((target as any).permissionOverrides.map((o: any) => [o.key, o.allowed]));

    const effective = new Set(roleKeys);
    if (!isAdmin) for (const [k, allowed] of overrides) (allowed ? effective.add(k) : effective.delete(k));

    const modules = PERMISSION_MATRIX.map((m) => ({
      key: m.key,
      nameAr: m.nameAr,
      note: m.note ?? null,
      cells: (Object.keys(ACTION_LABELS) as MatrixAction[]).map((action) => {
        const cell = m.cells[action];
        const key = cell.key;
        return {
          action,
          label: ACTION_LABELS[action],
          key,
          note: cell.note ?? null,
          available: !!key,
          roleGranted: key ? roleKeys.has(key) : false,
          override: key && overrides.has(key) ? overrides.get(key) : null,
          effective: key ? (isAdmin ? true : effective.has(key)) : false,
          locked: isAdmin,
        };
      }),
    }));

    return {
      user: {
        id: target.id,
        fullNameAr: target.fullNameAr,
        username: target.username ?? '',
        roles: target.userRoles.map((r) => r.role.nameAr),
      },
      isAdmin,
      modules,
    };
  }

  /** تغيير خانة واحدة: سماح أو منع صريح لمستخدم معيّن. */
  async setPermission(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const target = await this.prisma.user.findFirst({
      where: { id, firmId: user.firmId, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });
    if (!target) throw new NotFoundException('المستخدم مش موجود');
    if (target.userRoles.some((r) => r.role.key === 'ADMIN')) {
      throw new ForbiddenException('صلاحيات مدير المكتب كاملة دايمًا ومش بتتعدّل');
    }
    const key = String(body?.key ?? '').trim();
    if (!ALL_PERMISSION_KEYS.includes(key)) throw new BadRequestException('مفتاح صلاحية غير معروف');
    const allowed = body?.allowed === true;

    const before = await this.prisma.userPermissionOverride.findUnique({ where: { userId_key: { userId: id, key } } });
    await this.prisma.userPermissionOverride.upsert({
      where: { userId_key: { userId: id, key } },
      create: { userId: id, key, allowed },
      update: { allowed },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'USER_PERMISSION_CHANGED',
      entityType: 'User',
      entityId: id,
      before: before ? { key, allowed: before.allowed } : null,
      after: { key, allowed, targetUser: target.fullNameAr },
    });
    return { ok: true, key, allowed };
  }

  async update(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const target = await this.findTarget(user, id);
    if (target.id === user.id && body?.isActive === false) {
      throw new ForbiddenException('مش ممكن توقف حسابك انت');
    }
    const data: any = {};
    if (typeof body?.fullNameAr === 'string' && body.fullNameAr.trim().length >= 3) data.fullNameAr = body.fullNameAr.trim();
    if (typeof body?.jobTitle === 'string') data.jobTitle = body.jobTitle.trim() || null;
    if (typeof body?.isActive === 'boolean') data.isActive = body.isActive;

    const roleKey = typeof body?.role === 'string' ? body.role.trim() : null;
    if (roleKey) {
      if (target.isAdmin) throw new ForbiddenException('دور الأدمن مش بيتغيّر');
      if (roleKey === 'ADMIN') throw new BadRequestException('دور غير مسموح');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id }, data, select: this.select });
      if (roleKey) {
        const role = await tx.role.findUnique({ where: { firmId_key: { firmId: user.firmId, key: roleKey } } });
        if (role) {
          await tx.userRole.deleteMany({ where: { userId: id } });
          await tx.userRole.create({ data: { userId: id, roleId: role.id } });
        }
      }
      await this.audit.log(tx, user, meta, {
        action: 'USER_UPDATE',
        entityType: 'User',
        entityId: id,
        before: { isActive: target.isActive, roles: target.roles },
        after: { ...data, role: roleKey ?? undefined },
      });
      return u;
    });
    return this.shape(updated);
  }

  async resetPassword(user: AuthUser, id: string, body: any, meta: RequestMeta) {
    const target = await this.findTarget(user, id);
    const password = String(body?.password ?? '');
    if (password.length < 8) throw new BadRequestException('الباسورد لازم ٨ حروف على الأقل');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10), failedLoginCount: 0, lockedUntil: null } });
      await tx.loginSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(tx, user, meta, { action: 'USER_RESET_PASSWORD', entityType: 'User', entityId: id, after: { email: target.email } });
    });
    return { ok: true };
  }

  async remove(user: AuthUser, id: string, meta: RequestMeta) {
    const target = await this.findTarget(user, id);
    if (target.id === user.id) throw new ForbiddenException('مش ممكن تحذف حسابك انت');
    if (target.isAdmin) throw new ForbiddenException('حساب الأدمن مش بيتحذف');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
      await tx.loginSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(tx, user, meta, { action: 'USER_DELETE', entityType: 'User', entityId: id, before: { email: target.email } });
    });
    return { ok: true };
  }

  private async findTarget(user: AuthUser, id: string) {
    const target = await this.prisma.user.findFirst({
      where: { id, firmId: user.firmId, deletedAt: null },
      select: { ...this.select, isActive: true },
    });
    if (!target) throw new NotFoundException('المستخدم مش موجود');
    return { ...this.shape(target), isActive: target.isActive };
  }
}
