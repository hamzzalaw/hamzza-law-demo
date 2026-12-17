import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { IS_PUBLIC_KEY } from './decorators';
import { AuthUser } from './types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private jwt: JwtService,
    private prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers['authorization'] ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new UnauthorizedException('مطلوب تسجيل الدخول');

    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('انتهت الجلسة، سجّل الدخول من جديد');
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const session = await this.prisma.loginSession.findUnique({ where: { tokenHash } });
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('انتهت الجلسة، سجّل الدخول من جديد');
    }

    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, isActive: true, deletedAt: null },
      include: {
        userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
        permissionOverrides: true,
        firm: { select: { requireTwoFactorForAdmin: true } },
      },
    });
    if (!user) throw new UnauthorizedException('المستخدم غير متاح');

    const permissions = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) permissions.add(rp.permission.key);
    }

    // صلاحيات على مستوى المستخدم: المسموح بيزيد، والممنوع بيتشال — الأدمن مش بيتأثر.
    const isAdminRole = user.userRoles.some((r) => r.role.key === 'ADMIN');
    if (!isAdminRole) {
      for (const o of (user as any).permissionOverrides ?? []) {
        if (o.allowed) permissions.add(o.key);
        else permissions.delete(o.key);
      }
    }

    const authUser: AuthUser = {
      id: user.id,
      firmId: user.firmId,
      email: user.email ?? '',
      fullNameAr: user.fullNameAr,
      roles: user.userRoles.map((r) => r.role.key),
      permissions,
      sessionId: session.id,
      previewSession: payload?.pv === true,
    };
    // التحقق بخطوتين إجباري على مدير المكتب: قبل التفعيل مسموح بس بمسارات التفعيل نفسها.
    // جلسة المعاينة (رابط بدون باسورد) معفاة من بوابة الـ2FA — الإعداد نفسه ما بيتغيّرش
    const isPreviewSession = payload?.pv === true;
    if ((user as any).firm?.requireTwoFactorForAdmin === true && authUser.roles.includes('ADMIN') && !user.twoFactorEnabled && !isPreviewSession) {
      const raw: string = String(req.originalUrl ?? req.url ?? '');
      const path = raw.replace(/^\/api/, '').split('?')[0];
      const allowed =
        path.startsWith('/auth/2fa') ||
        path === '/auth/me' ||
        path === '/auth/logout' ||
        path === '/auth/change-password';
      if (!allowed) {
        throw new ForbiddenException('لازم تفعّل التحقق بخطوتين الأول — إجباري على حساب مدير المكتب');
      }
    }

    req.user = authUser;
    return true;
  }
}
