import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, RequestMeta } from '../common/types';
import { AuditService } from '../common/audit.service';
import { verifyTotp } from './totp';
import { LOCK_MINUTES, MAX_FAILED, normalizeRecovery, parseDuration } from './auth.helpers';

/**
 * الأساس المشترك لكل خدمات الحساب: الجلسة، الصلاحيات، فحص الكود، وفشل الدخول.
 * مفيش أي منطق خاص بالدخول أو بالإعدادات هنا — بس اللي الاتنين بيحتاجوه.
 */
export abstract class AuthBase {
  constructor(
    protected prisma: PrismaService,
    protected jwt: JwtService,
    protected audit: AuditService,
  ) {}

  protected get secret(): string {
    return process.env.JWT_SECRET ?? 'dev-only-secret';
  }

  protected collectPermissions(user: any): Set<string> {
    const permissions = new Set<string>();
    for (const ur of user.userRoles ?? []) {
      for (const rp of ur.role?.rolePermissions ?? []) permissions.add(rp.permission.key);
    }
    return permissions;
  }

  protected async issueSession(user: any, permissions: Set<string>, meta: RequestMeta, action: string, opts?: { preview?: boolean }) {
    const expiresIn = process.env.JWT_EXPIRES_IN ?? '12h';
    const expiresAt = new Date(Date.now() + parseDuration(expiresIn));
    const token = await this.jwt.signAsync(
      // jti عشوائي: عشان كل جلسة تطلع توقيع مختلف حتى لو اتعملت في نفس الثانية
      { sub: user.id, firmId: user.firmId, email: user.email ?? '', jti: randomUUID(), ...(opts?.preview ? { pv: true } : {}) },
      { expiresIn: expiresIn as any, secret: this.secret },
    );
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const session = await this.prisma.loginSession.create({
      data: { userId: user.id, tokenHash, ip: meta.ip ?? null, userAgent: meta.userAgent ?? null, expiresAt },
    });
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
    const authUser: AuthUser = {
      id: user.id,
      firmId: user.firmId,
      email: user.email ?? '',
      fullNameAr: user.fullNameAr,
      roles: (user.userRoles ?? []).map((r: any) => r.role.key),
      permissions,
      sessionId: session.id,
    };
    if (user.loginAuditEnabled !== false) {
      await this.audit.log(this.prisma, authUser, meta, { action, entityType: 'User', entityId: user.id });
    }
    return {
      token,
      expiresAt,
      user: {
        id: user.id,
        email: user.email ?? '',
        fullNameAr: user.fullNameAr,
        firmNameAr: user.firm?.nameAr ?? '',
        roles: authUser.roles,
        permissions: [...permissions],
        mustChangePassword: user.mustChangePassword,
        twoFactorEnabled: !!user.twoFactorEnabled,
        twoFactorSetupRequired: (user.userRoles ?? []).some((r: any) => r.role?.key === 'ADMIN') && !user.twoFactorEnabled,
      },
    };
  }

  /**
   * كود TOTP أو كود استرجاع. لو كود استرجاع، بيتعلّم مستخدم في نفس اللحظة
   * عشان ميتقريش تاني. consume=false للعمليات الحساسة اللي مش دخول.
   */

  protected async checkSecondFactor(userId: string, secret: string | null, code: string, consume = true): Promise<boolean> {
    if (secret && verifyTotp(secret, code)) return true;
    const normalized = normalizeRecovery(code);
    if (normalized.length !== 8) return false;
    const candidates = await this.prisma.twoFactorRecoveryCode.findMany({ where: { userId, usedAt: null } });
    for (const row of candidates) {
      if (await bcrypt.compare(normalized, row.codeHash)) {
        if (consume) {
          await this.prisma.twoFactorRecoveryCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
        }
        return true;
      }
    }
    return false;
  }

  protected async registerFailure(userId: string, current: number, lockoutEnabled = true) {
    const failed = current + 1;
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: failed,
        // القفل بيتفعّل بس لو المستخدم مسيبه شغال في خطوات الأمان
        lockedUntil: lockoutEnabled && failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
      },
    });
  }

  /** أكواد من حروف مش متلخبطة (بدون 0/O/1/I) بشكل XXXX-XXXX. */
}
