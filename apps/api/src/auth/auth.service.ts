import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, RequestMeta } from '../common/types';
import { AuditService } from '../common/audit.service';
import { AuthBase } from './auth.base';
import { parseDuration } from './auth.helpers';

/**
 * الدخول بكل أشكاله: يوزر/باسورد، إيميل، موبايل + كود، ورابط المعاينة.
 * كل طريقة ليها مفتاح في إعدادات المكتب، والفحص هنا مش في الواجهة.
 */
@Injectable()
export class AuthService extends AuthBase {
  constructor(prisma: PrismaService, jwt: JwtService, audit: AuditService) {
    super(prisma, jwt, audit);
  }

  async login(email: string, password: string, meta: RequestMeta) {
    const identifier = email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { deletedAt: null, OR: [{ email: identifier }, { username: identifier }] },
      include: {
        firm: true,
        userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
      },
    });
    if (!user) throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    // طرق الدخول: كل طريقة ليها توجل في الإعدادات
    const isEmail = identifier.includes('@');
    const isPhone = /^\+?\d{8,15}$/.test(identifier);
    if (isEmail && !user.firm.loginEmail) throw new UnauthorizedException('الدخول بالإيميل مقفول في إعدادات المكتب');
    if (isPhone && !user.firm.loginPhoneOtp) throw new UnauthorizedException('الدخول بالموبايل مقفول في إعدادات المكتب');
    if (!isEmail && !isPhone && !user.firm.loginUsername) throw new UnauthorizedException('الدخول باسم المستخدم مقفول في إعدادات المكتب');
    if (!user.isActive) throw new UnauthorizedException('الحساب موقوف، راجع مدير المكتب');
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException('الحساب مقفول مؤقتًا بعد محاولات دخول خاطئة');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      await this.registerFailure(user.id, user.failedLoginCount, user.lockoutEnabled);
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    // الباسورد صح، بس الحساب عليه تحقق بخطوتين: بنبعت تحدي مدته ٥ دقايق بس،
    // ومن غير ما نعمل جلسة أو نحدّث آخر دخول قبل الكود.
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const challenge = await this.jwt.signAsync(
        { sub: user.id, purpose: '2fa' },
        { expiresIn: '5m', secret: this.secret },
      );
      await this.audit.log(this.prisma, { id: user.id, firmId: user.firmId } as AuthUser, meta, {
        action: 'auth.2fa_challenge',
        entityType: 'User',
        entityId: user.id,
      });
      return { twoFactorRequired: true, challenge, expiresIn: 300 };
    }

    const permissions = this.collectPermissions(user);
    return this.issueSession(user, permissions, meta, 'auth.login');
  }

  /**
   * دخول برابط معاينة: التوكن بيتحفظ كـhash، وبيتقفل بمفتاح previewEnabled،
   * وله تاريخ انتهاء. مالوش أي علاقة بطرق الدخول التانية.
   */

  async previewLogin(token: string, meta: RequestMeta) {
    const hash = createHash('sha256').update(token).digest('hex');
    const firm = await this.prisma.firm.findFirst({ where: { previewEnabled: true, previewTokenHash: hash } });
    if (!firm) throw new UnauthorizedException('رابط المعاينة غير صالح أو اتقفل');
    if (!firm.previewExpiresAt || firm.previewExpiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('انتهت صلاحية رابط المعاينة، اطلب رابط جديد');
    }
    const owner = await this.prisma.user.findFirst({
      where: { firmId: firm.id, deletedAt: null, isActive: true, userRoles: { some: { role: { key: 'ADMIN' } } } },
      include: {
        firm: true,
        userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!owner) throw new UnauthorizedException('مفيش حساب مدير في المكتب');
    await this.audit.log(this.prisma, { id: owner.id, firmId: owner.firmId } as AuthUser, meta, {
      action: 'auth.preview_login',
      entityType: 'Firm',
      entityId: firm.id,
    });
    return this.issueSession(owner, this.collectPermissions(owner), meta, 'auth.preview_login', { preview: true });
  }

  /** إنشاء/تجديد رابط المعاينة — بيرجّع التوكن مرة واحدة بس. */

  async createPreviewLink(user: AuthUser, days: number, meta: RequestMeta) {
    const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
    const expiresAt = new Date(Date.now() + Math.min(Math.max(days, 1), 30) * 86400000);
    await this.prisma.firm.update({
      where: { id: user.firmId },
      data: { previewEnabled: true, previewTokenHash: createHash('sha256').update(token).digest('hex'), previewExpiresAt: expiresAt },
    });
    await this.audit.log(this.prisma, user, meta, { action: 'auth.preview_link_created', entityType: 'Firm', entityId: user.firmId, after: { expiresAt } });
    return { token, expiresAt };
  }

  async previewStatus(user: AuthUser) {
    const firm = await this.prisma.firm.findUnique({ where: { id: user.firmId } });
    return { enabled: !!firm?.previewEnabled, expiresAt: firm?.previewExpiresAt ?? null };
  }

  async disablePreview(user: AuthUser, meta: RequestMeta) {
    await this.prisma.firm.update({
      where: { id: user.firmId },
      data: { previewEnabled: false, previewTokenHash: null, previewExpiresAt: null },
    });
    await this.audit.log(this.prisma, user, meta, { action: 'auth.preview_disabled', entityType: 'Firm', entityId: user.firmId });
    return { enabled: false };
  }

  /** إيه طرق الدخول المفتوحة في المكتب — لشاشة الدخول. */

  async loginOptions(emailOrPhone: string) {
    const identifier = (emailOrPhone ?? '').trim().toLowerCase();
    const user = identifier
      ? await this.prisma.user.findFirst({
          where: { deletedAt: null, OR: [{ email: identifier }, { username: identifier }, { phone: identifier }] },
          include: { firm: true },
        })
      : null;
    if (!user) return { username: false, email: false, phoneOtp: false, registration: false };
    return {
      username: user.firm.loginUsername,
      email: user.firm.loginEmail,
      phoneOtp: user.firm.loginPhoneOtp,
      registration: user.firm.allowSelfRegistration,
    };
  }

  /**
   * الدخول بالموبايل: بنولّد كود ٦ أرقام. مفيش مزوّد SMS متوصل،
   * فالكود بيتشاف من الإعدادات (الأدمن يقولّه للموظف)، والباب مفتوح لمزوّد حقيقي بعدين.
   */

  async requestOtp(phoneRaw: string, meta: RequestMeta) {
    const phone = (phoneRaw ?? '').trim();
    const user = await this.prisma.user.findFirst({ where: { phone, deletedAt: null }, include: { firm: true } });
    if (!user || !user.firm.loginPhoneOtp) return { requested: true };
    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60000);
    await this.prisma.loginOtp.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.loginOtp.create({
      data: { userId: user.id, codePlain: code, codeHash: createHash('sha256').update(code).digest('hex'), expiresAt },
    });
    await this.audit.log(this.prisma, { id: user.id, firmId: user.firmId } as AuthUser, meta, {
      action: 'auth.otp_requested',
      entityType: 'User',
      entityId: user.id,
    });
    return { requested: true, expiresIn: 600 };
  }

  async verifyOtp(phoneRaw: string, code: string, meta: RequestMeta) {
    const phone = (phoneRaw ?? '').trim();
    const user = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null },
      include: {
        firm: true,
        userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
      },
    });
    if (!user || !user.firm.loginPhoneOtp) throw new UnauthorizedException('الدخول بالموبايل مقفول أو الرقم غير مسجل');
    const otp = await this.prisma.loginOtp.findFirst({
      where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw new UnauthorizedException('مفيش كود شغّال — اطلب كود جديد');
    if (otp.attempts >= 5) throw new UnauthorizedException('محاولات كتير على الكود — اطلب كود جديد');
    const hash = createHash('sha256').update(String(code ?? '').trim()).digest('hex');
    if (hash !== otp.codeHash) {
      await this.prisma.loginOtp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException('الكود غلط');
    }
    await this.prisma.loginOtp.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
    return this.issueSession(user, this.collectPermissions(user), meta, 'auth.login_otp');
  }

  /** التسجيل الذاتي: مقفول إلا لو التوجل اتفعّل. */

  async register(body: any, meta: RequestMeta) {
    const firm = await this.prisma.firm.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!firm || !firm.allowSelfRegistration) {
      throw new UnauthorizedException('التسجيل الذاتي مقفول — الحسابات بتتعمل من مدير المكتب');
    }
    throw new BadRequestException('التسجيل الذاتي مفعّل لكن لسه مش مبني — اعمل المستخدم من الإعدادات');
  }

  /** الخطوة التانية: كود من تطبيق المصادقة أو كود استرجاع. */

  async verifyTwoFactor(challenge: string, code: string, meta: RequestMeta) {
    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(challenge, { secret: this.secret });
    } catch {
      throw new UnauthorizedException('انتهت صلاحية خطوة التحقق، سجّل الدخول تاني');
    }
    if (payload?.purpose !== '2fa' || !payload?.sub) {
      throw new UnauthorizedException('خطوة تحقق غير صالحة');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        firm: true,
        userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
      },
    });
    if (!user || user.deletedAt) throw new UnauthorizedException('الحساب مش موجود');
    if (!user.isActive) throw new UnauthorizedException('الحساب موقوف، راجع مدير المكتب');
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException('الحساب مقفول مؤقتًا بعد محاولات دخول خاطئة');
    }

    const passed = await this.checkSecondFactor(user.id, user.twoFactorSecret, code);
    if (!passed) {
      await this.registerFailure(user.id, user.failedLoginCount, user.lockoutEnabled);
      throw new UnauthorizedException('الكود غلط أو انتهت صلاحيته');
    }

    return this.issueSession(user, this.collectPermissions(user), meta, 'auth.login_2fa');
  }

  /** حالة التحقق بخطوتين للحساب الحالي. */
}
