import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

export interface AccessSettings {
  loginUsername: boolean;
  loginEmail: boolean;
  loginPhoneOtp: boolean;
  allowSelfRegistration: boolean;
  forcePasswordChange: boolean;
  requireTwoFactorForAdmin: boolean;
}

/**
 * طرق الدخول والتسجيل: توجلز في الإعدادات.
 * القاعدة الأمنية: ممنوع تقفيل آخر طريقة دخول شغالة، وإلا مفيش حد يقدر يدخل تاني.
 */
@Injectable()
export class AccessService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async get(user: AuthUser) {
    const firm = await this.prisma.firm.findUnique({ where: { id: user.firmId } });
    if (!firm) throw new NotFoundException('المكتب مش موجود');
    const settings: AccessSettings = {
      loginUsername: firm.loginUsername,
      loginEmail: firm.loginEmail,
      loginPhoneOtp: firm.loginPhoneOtp,
      allowSelfRegistration: firm.allowSelfRegistration,
      forcePasswordChange: firm.forcePasswordChange,
      requireTwoFactorForAdmin: firm.requireTwoFactorForAdmin,
    };
    return settings;
  }

  async update(user: AuthUser, body: any, meta: RequestMeta) {
    const before = await this.get(user);
    const next: AccessSettings = {
      loginUsername: body?.loginUsername === undefined ? before.loginUsername : body.loginUsername === true,
      loginEmail: body?.loginEmail === undefined ? before.loginEmail : body.loginEmail === true,
      loginPhoneOtp: body?.loginPhoneOtp === undefined ? before.loginPhoneOtp : body.loginPhoneOtp === true,
      allowSelfRegistration: body?.allowSelfRegistration === undefined ? before.allowSelfRegistration : body.allowSelfRegistration === true,
      forcePasswordChange: body?.forcePasswordChange === undefined ? before.forcePasswordChange : body.forcePasswordChange === true,
      requireTwoFactorForAdmin:
        body?.requireTwoFactorForAdmin === undefined ? before.requireTwoFactorForAdmin : body.requireTwoFactorForAdmin === true,
    };

    // القاعدة: لازم تفضل طريقة واحدة على الأقل مفتوحة
    const open = [next.loginUsername, next.loginEmail, next.loginPhoneOtp].filter(Boolean).length;
    if (open === 0) {
      throw new BadRequestException(
        'ممنوع تقفيل كل طرق الدخول — لازم تسب طريقة واحدة على الأقل مفتوحة، وإلا مش هتقدر تدخل النظام تاني',
      );
    }

    await this.prisma.firm.update({ where: { id: user.firmId }, data: next });
    await this.audit.log(this.prisma, user, meta, {
      action: 'settings.access_updated',
      entityType: 'Firm',
      entityId: user.firmId,
      before,
      after: next,
    });
    return next;
  }

  /** أكواد الدخول بالموبايل اللي الأدمن يقدر يشوفها ويقولها للموظف (مفيش مزوّد SMS متوصل). */
  async pendingOtps(user: AuthUser) {
    const rows = await this.prisma.loginOtp.findMany({
      where: { usedAt: null, expiresAt: { gt: new Date() }, user: { firmId: user.firmId } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: { select: { fullNameAr: true, username: true, phone: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.codePlain,
      user: r.user.fullNameAr,
      username: r.user.username,
      phone: r.user.phone,
      expiresAt: r.expiresAt,
    }));
  }

  async issueOtpForUser(user: AuthUser, userId: string, meta: RequestMeta) {
    const target = await this.prisma.user.findFirst({ where: { id: userId, firmId: user.firmId, deletedAt: null } });
    if (!target) throw new NotFoundException('المستخدم مش موجود');
    const otp = await this.createOtp(target.id);
    await this.audit.log(this.prisma, user, meta, {
      action: 'auth.otp_issued_by_admin',
      entityType: 'User',
      entityId: target.id,
    });
    return { code: otp.code, expiresAt: otp.expiresAt, user: target.fullNameAr };
  }

  /** توليد كود ٦ أرقام صالح ١٠ دقايق. */
  async createOtp(userId: string) {
    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60000);
    await this.prisma.loginOtp.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.loginOtp.create({
      data: { userId, codePlain: code, codeHash: createHash('sha256').update(code).digest('hex'), expiresAt },
    });
    return { code, expiresAt };
  }
}
