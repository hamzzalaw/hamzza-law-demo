import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomInt } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, RequestMeta } from '../common/types';
import { AuditService } from '../common/audit.service';
import * as QRCode from 'qrcode';
import { generateSecret, otpauthUrl, verifyTotp } from './totp';

import { AuthBase } from './auth.base';
import { ISSUER } from './auth.helpers';
import { cleanIp, describeAgent, normalizeRecovery } from './auth.helpers';

/**
 * حساب المستخدم نفسه: التحقق بخطوتين، خطوات الأمان، الأجهزة، كلمة المرور، والتفضيلات.
 * مفيش أي حاجة للدخول هنا.
 */
@Injectable()
export class AuthAccountService extends AuthBase {
  constructor(prisma: PrismaService, jwt: JwtService, audit: AuditService) {
    super(prisma, jwt, audit);
  }

  async twoFactorStatus(user: AuthUser) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    const remaining = await this.prisma.twoFactorRecoveryCode.count({
      where: { userId: user.id, usedAt: null },
    });
    return {
      enabled: !!db?.twoFactorEnabled,
      pending: !!db?.twoFactorSecret && !db?.twoFactorEnabled,
      recoveryCodesRemaining: remaining,
    };
  }

  /** بداية التفعيل: سر جديد + QR. مفيش تفعيل قبل ما المستخدم يثبت الكود. */

  async setupTwoFactor(user: AuthUser, meta: RequestMeta) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db) throw new UnauthorizedException('الحساب مش موجود');
    if (db.twoFactorEnabled) throw new BadRequestException('التحقق بخطوتين شغّال بالفعل على الحساب');

    const secret = generateSecret();
    await this.prisma.user.update({ where: { id: user.id }, data: { twoFactorSecret: secret, twoFactorEnabled: false } });
    const account = db.email ?? db.username ?? db.fullNameAr;
    const url = otpauthUrl({ secret, account, issuer: ISSUER });
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#0B1F3A', light: '#FFFFFF' } });
    await this.audit.log(this.prisma, user, meta, {
      action: 'auth.2fa_setup_started',
      entityType: 'User',
      entityId: user.id,
    });
    return { secret, otpauth: url, qr, account, issuer: ISSUER };
  }

  /** معلومات الإعداد الجاري (لو موجودة) — بتتنادي كل مرة الصفحة تفتح من غير ما تعمل سر جديد. */

  async twoFactorSetupInfo(user: AuthUser) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db?.twoFactorSecret || db.twoFactorEnabled) return { pending: false };
    const account = db.email ?? db.username ?? db.fullNameAr;
    const url = otpauthUrl({ secret: db.twoFactorSecret, account, issuer: ISSUER });
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#0B1F3A', light: '#FFFFFF' } });
    return { pending: true, secret: db.twoFactorSecret, otpauth: url, qr, account, issuer: ISSUER };
  }

  /** تأكيد التفعيل بكود صحيح، وإصدار أكواد الاسترجاع مرة واحدة. */

  async enableTwoFactor(user: AuthUser, code: string, meta: RequestMeta) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db?.twoFactorSecret) throw new BadRequestException('ابدأ إعداد التحقق بخطوتين الأول');
    if (db.twoFactorEnabled) throw new BadRequestException('التحقق بخطوتين شغّال بالفعل');
    if (!verifyTotp(db.twoFactorSecret, code)) throw new BadRequestException('الكود غلط، جرّب الكود اللي ظاهر دلوقتي في التطبيق');

    const codes = this.makeRecoveryCodes(10);
    const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalizeRecovery(c), 10)));
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
      await tx.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id } });
      for (const codeHash of hashes) {
        await tx.twoFactorRecoveryCode.create({ data: { userId: user.id, codeHash } });
      }
      await tx.auditLog.create({
        data: {
          firmId: user.firmId,
          actorId: user.id,
          action: 'auth.2fa_enabled',
          entityType: 'User',
          entityId: user.id,
          ip: meta?.ip ?? null,
          userAgent: meta?.userAgent ?? null,
        },
      });
    });
    return { ok: true, recoveryCodes: codes };
  }

  /** إيقاف التحقق بخطوتين: لازم باسورد + كود حالي (أو كود استرجاع). */

  async disableTwoFactor(user: AuthUser, password: string, code: string, meta: RequestMeta) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db?.twoFactorEnabled) throw new BadRequestException('التحقق بخطوتين مش شغّال');
    const okPass = await bcrypt.compare(String(password ?? ''), db.passwordHash);
    if (!okPass) throw new BadRequestException('كلمة المرور غلط');
    const okCode = await this.checkSecondFactor(user.id, db.twoFactorSecret, code);
    if (!okCode) throw new BadRequestException('الكود غلط');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false, twoFactorSecret: null } });
      await tx.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({
        data: {
          firmId: user.firmId,
          actorId: user.id,
          action: 'auth.2fa_disabled',
          entityType: 'User',
          entityId: user.id,
          ip: meta?.ip ?? null,
          userAgent: meta?.userAgent ?? null,
        },
      });
    });
    return { ok: true };
  }

  /** أكواد استرجاع جديدة (بتبطّل القديمة). */

  async regenerateRecoveryCodes(user: AuthUser, code: string, meta: RequestMeta) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db?.twoFactorEnabled) throw new BadRequestException('التحقق بخطوتين مش شغّال');
    const okCode = await this.checkSecondFactor(user.id, db.twoFactorSecret, code, false);
    if (!okCode) throw new BadRequestException('الكود غلط');
    const codes = this.makeRecoveryCodes(10);
    const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalizeRecovery(c), 10)));
    await this.prisma.$transaction(async (tx) => {
      await tx.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id } });
      for (const codeHash of hashes) {
        await tx.twoFactorRecoveryCode.create({ data: { userId: user.id, codeHash } });
      }
      await tx.auditLog.create({
        data: {
          firmId: user.firmId,
          actorId: user.id,
          action: 'auth.2fa_recovery_regenerated',
          entityType: 'User',
          entityId: user.id,
          ip: meta?.ip ?? null,
          userAgent: meta?.userAgent ?? null,
        },
      });
    });
    return { ok: true, recoveryCodes: codes };
  }

  /** خطوات الأمان: الحالة الحقيقية من الداتابيز. */

  async securityOverview(user: AuthUser) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db) throw new UnauthorizedException('الحساب مش موجود');
    const codes = await this.prisma.twoFactorRecoveryCode.count({ where: { userId: user.id, usedAt: null } });
    const sessions = await this.prisma.loginSession.count({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    const isAdmin = user.roles.includes('ADMIN');
    return {
      role: isAdmin ? 'ADMIN' : user.roles[0] ?? '',
      password: { enabled: true, locked: true, note: 'أساسي — مينفعش يتوقف' },
      twoFactor: {
        enabled: !!db.twoFactorEnabled,
        locked: isAdmin,
        note: isAdmin ? 'إجباري لمدير المكتب' : db.twoFactorEnabled ? 'اختياري لدورك' : 'اختياري لدورك — مستحسن تشغّله',
      },
      recoveryCodes: {
        enabled: codes > 0,
        available: !!db.twoFactorEnabled,
        remaining: codes,
        note: db.twoFactorEnabled ? 'كل كود بيشتغل مرة واحدة' : 'بيتفعّل بعد التحقق بخطوتين',
      },
      lockout: { enabled: !!db.lockoutEnabled, note: 'قفل ١٥ دقيقة بعد ٨ محاولات غلط' },
      loginAudit: { enabled: !!db.loginAuditEnabled, note: 'كل دخول بيتسجل في سجل التدقيق' },
      sessions: { active: sessions },
    };
  }

  /** تشغيل/إيقاف خطوة من خطوات الأمان — كل تغيير بيتسجل. */

  async setSecurityStep(user: AuthUser, key: string, enabled: boolean, meta: RequestMeta) {
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db) throw new UnauthorizedException('الحساب مش موجود');
    if (key === 'password') throw new BadRequestException('كلمة المرور أساسية ومينفعش تتوقف');
    if (key === 'twoFactor') {
      if (user.roles.includes('ADMIN')) throw new BadRequestException('التحقق بخطوتين إجباري على مدير المكتب');
      throw new BadRequestException('التحقق بخطوتين بيتغيّر من صفحة التحقق (باسورد + كود)');
    }
    if (key === 'recoveryCodes') {
      if (!db.twoFactorEnabled) throw new BadRequestException('فعّل التحقق بخطوتين الأول');
      if (!enabled) {
        await this.prisma.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id, usedAt: null } });
        await this.audit.log(this.prisma, user, meta, {
          action: 'security.recovery_codes_disabled',
          entityType: 'User',
          entityId: user.id,
        });
        return { ok: true, recoveryCodes: [] as string[] };
      }
      const codes = this.makeRecoveryCodes(10);
      const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalizeRecovery(c), 10)));
      await this.prisma.$transaction(async (tx) => {
        await tx.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id } });
        for (const codeHash of hashes) await tx.twoFactorRecoveryCode.create({ data: { userId: user.id, codeHash } });
        await tx.auditLog.create({
          data: {
            firmId: user.firmId,
            actorId: user.id,
            action: 'security.recovery_codes_enabled',
            entityType: 'User',
            entityId: user.id,
            ip: meta?.ip ?? null,
            userAgent: meta?.userAgent ?? null,
          },
        });
      });
      return { ok: true, recoveryCodes: codes };
    }
    if (key === 'lockout') {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { lockoutEnabled: enabled, ...(enabled ? {} : { lockedUntil: null, failedLoginCount: 0 }) },
      });
      await this.audit.log(this.prisma, user, meta, {
        action: 'security.lockout_changed',
        entityType: 'User',
        entityId: user.id,
        after: { enabled },
      });
      return { ok: true };
    }
    if (key === 'loginAudit') {
      await this.prisma.user.update({ where: { id: user.id }, data: { loginAuditEnabled: enabled } });
      await this.audit.log(this.prisma, user, meta, {
        action: 'security.login_audit_changed',
        entityType: 'User',
        entityId: user.id,
        after: { enabled },
      });
      return { ok: true };
    }
    throw new BadRequestException('خطوة أمان غير معروفة');
  }

  /** أجهزة الدخول: الجلسات الحقيقية من الجدول، شاملة المنتهية آخر ٣٠ يوم. */

  async devices(user: AuthUser, all = false) {
    const isAdmin = user.roles.includes('ADMIN');
    const since = new Date(Date.now() - 30 * 86400000);
    const rows = await this.prisma.loginSession.findMany({
      where: isAdmin && all ? { createdAt: { gte: since } } : { userId: user.id, createdAt: { gte: since } },
      include: { user: { select: { id: true, fullNameAr: true, username: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const now = Date.now();
    return rows.map((r) => {
      const info = describeAgent(r.userAgent);
      const active = !r.revokedAt && r.expiresAt.getTime() > now;
      return {
        id: r.id,
        user: r.user?.fullNameAr ?? '',
        username: r.user?.username ?? '',
        userId: r.userId,
        browser: info.browser,
        os: info.os,
        kind: info.kind,
        ip: cleanIp(r.ip),
        createdAt: r.createdAt,
        lastSeenAt: r.revokedAt ?? r.createdAt,
        expiresAt: r.expiresAt,
        revokedAt: r.revokedAt,
        status: active ? 'active' : 'ended',
        current: r.id === user.sessionId,
      };
    });
  }

  /** إخراج جلسة واحدة: صاحبها، أو الأدمن لأي مستخدم. */

  async revokeDevice(user: AuthUser, sessionId: string, meta: RequestMeta) {
    const session = await this.prisma.loginSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new BadRequestException('الجلسة مش موجودة');
    const isAdmin = user.roles.includes('ADMIN');
    if (session.userId !== user.id && !isAdmin) throw new BadRequestException('مش من حقك تقفل الجلسة دي');
    if (session.id === user.sessionId) throw new BadRequestException('إنت على الجهاز ده — استخدم «خروج» بدل ما تقفله');
    if (session.revokedAt) return { ok: true, alreadyEnded: true };
    await this.prisma.loginSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    await this.audit.log(this.prisma, user, meta, {
      action: 'auth.session_revoked',
      entityType: 'LoginSession',
      entityId: session.id,
      after: { userId: session.userId, userAgent: session.userAgent ?? null, ip: session.ip ?? null },
    });
    return { ok: true };
  }

  /** الخروج من كل الأجهزة (كل الجلسات ما عدا الحالية). */

  async logoutAll(user: AuthUser, meta: RequestMeta) {
    const res = await this.prisma.loginSession.updateMany({
      where: { userId: user.id, revokedAt: null, id: { not: user.sessionId } },
      data: { revokedAt: new Date() },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'auth.logout_all_devices',
      entityType: 'User',
      entityId: user.id,
      after: { revokedSessions: res.count },
    });
    return { ok: true, revoked: res.count };
  }

  /** أول دخول بحساب عليه تغيير باسورد إجباري. */

  async changePassword(user: AuthUser, body: any, meta: RequestMeta) {
    const currentPassword = String(body?.currentPassword ?? '');
    const newPassword = String(body?.newPassword ?? '');
    if (newPassword.length < 10) throw new BadRequestException('الباسورد الجديد لازم ١٠ حروف على الأقل');
    if (newPassword === currentPassword) throw new BadRequestException('الباسورد الجديد لازم يختلف عن القديم');
    const db = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!db) throw new UnauthorizedException('الحساب مش موجود');
    const ok = await bcrypt.compare(currentPassword, db.passwordHash);
    if (!ok) throw new BadRequestException('الباسورد الحالي غلط');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(newPassword, 10), mustChangePassword: false },
      });
      await tx.loginSession.updateMany({
        where: { userId: user.id, revokedAt: null, id: { not: user.sessionId } },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          firmId: user.firmId,
          actorId: user.id,
          action: 'USER_CHANGE_PASSWORD',
          entityType: 'User',
          entityId: user.id,
          ip: meta?.ip ?? null,
          userAgent: meta?.userAgent ?? null,
        },
      });
    });
    return { ok: true };
  }

  async setPreferences(user: AuthUser, body: any, meta: RequestMeta) {
    const theme = body?.theme === 'dark' ? 'dark' : 'light';
    await this.prisma.user.update({ where: { id: user.id }, data: { themePreference: theme } });
    await this.audit.log(this.prisma, user, meta, {
      action: 'user.preferences',
      entityType: 'User',
      entityId: user.id,
      after: { theme },
    });
    return { ok: true, theme };
  }

  async logout(user: AuthUser, meta: RequestMeta) {
    await this.prisma.loginSession.update({ where: { id: user.sessionId }, data: { revokedAt: new Date() } });
    await this.audit.log(this.prisma, user, meta, { action: 'auth.logout', entityType: 'User', entityId: user.id });
    return { ok: true };
  }

  async me(user: AuthUser) {
    const db = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { firm: true, branch: true, userRoles: { include: { role: true } } },
    });
    return {
      id: user.id,
      email: user.email ?? '',
      fullNameAr: user.fullNameAr,
      firmNameAr: db?.firm.nameAr,
      branchName: db?.branch?.name ?? null,
      roles: user.roles,
      permissions: [...user.permissions],
      themePreference: db?.themePreference ?? 'light',
      mustChangePassword: (db?.mustChangePassword ?? false) && (db?.firm?.forcePasswordChange ?? false),
      twoFactorEnabled: db?.twoFactorEnabled ?? false,
      twoFactorSetupRequired:
        (db?.firm?.requireTwoFactorForAdmin ?? false) && user.roles.includes('ADMIN') && !(db?.twoFactorEnabled ?? false),
      previewSession: user.previewSession === true,
    };
  }

  // ---------- داخلي ----------

  private makeRecoveryCodes(count: number): string[] {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codes = new Set<string>();
    while (codes.size < count) {
      let raw = '';
      for (let i = 0; i < 8; i++) raw += alphabet[randomInt(alphabet.length)];
      codes.add(`${raw.slice(0, 4)}-${raw.slice(4)}`);
    }
    return [...codes];
  }
}
