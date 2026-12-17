import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthAccountService } from './auth.account.service';
import { CurrentUser, Meta, Public } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';
import { requiredString } from '../common/validate';

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private account: AuthAccountService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.login(requiredString(body?.email, 'البريد الإلكتروني'), requiredString(body?.password, 'كلمة المرور'), meta);
  }

  /** دخول برابط معاينة — بدون باسورد. بيقفل من الإعدادات. */
  @Public()
  @Post('preview')
  @HttpCode(200)
  preview(@Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.previewLogin(requiredString(body?.token, 'التوكن'), meta);
  }

  @Get('preview/status')
  status(@CurrentUser() user: AuthUser) {
    return this.auth.previewStatus(user);
  }

  @Post('preview/link')
  @HttpCode(200)
  link(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.createPreviewLink(user, Number(body?.days ?? 7), meta);
  }

  @Post('preview/disable')
  @HttpCode(200)
  disable(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.auth.disablePreview(user, meta);
  }

  /** طرق الدخول المفتوحة (لشاشة الدخول). */
  @Public()
  @Get('login-options')
  options(@Query('identifier') identifier?: string) {
    return this.auth.loginOptions(identifier ?? '');
  }

  /** الدخول بالموبايل: طلب كود. */
  @Public()
  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.requestOtp(String(body?.phone ?? ''), meta);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(@Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.verifyOtp(String(body?.phone ?? ''), String(body?.code ?? ''), meta);
  }

  /** التسجيل الذاتي — مقفول افتراضيًا. */
  @Public()
  @Post('register')
  @HttpCode(200)
  register(@Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.register(body, meta);
  }

  /** الخطوة التانية للدخول لما التحقق بخطوتين مفعّل. */
  @Public()
  @Post('2fa/verify')
  @HttpCode(200)
  verifyTwoFactor(@Body() body: any, @Meta() meta: RequestMeta) {
    return this.auth.verifyTwoFactor(
      requiredString(body?.challenge, 'خطوة التحقق'),
      requiredString(body?.code, 'كود التحقق'),
      meta,
    );
  }

  @Get('2fa/status')
  twoFactorStatus(@CurrentUser() user: AuthUser) {
    return this.account.twoFactorStatus(user);
  }

  @Get('2fa/setup')
  twoFactorSetupInfo(@CurrentUser() user: AuthUser) {
    return this.account.twoFactorSetupInfo(user);
  }

  @Post('2fa/setup')
  @HttpCode(200)
  setupTwoFactor(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.account.setupTwoFactor(user, meta);
  }

  @Post('2fa/enable')
  @HttpCode(200)
  enableTwoFactor(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.account.enableTwoFactor(user, requiredString(body?.code, 'كود التحقق'), meta);
  }

  @Post('2fa/disable')
  @HttpCode(200)
  disableTwoFactor(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.account.disableTwoFactor(
      user,
      requiredString(body?.password, 'كلمة المرور'),
      requiredString(body?.code, 'كود التحقق'),
      meta,
    );
  }

  @Post('2fa/recovery-codes')
  @HttpCode(200)
  regenerateRecoveryCodes(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.account.regenerateRecoveryCodes(user, requiredString(body?.code, 'كود التحقق'), meta);
  }

  @Get('security')
  security(@CurrentUser() user: AuthUser) {
    return this.account.securityOverview(user);
  }

  @Post('security/step')
  @HttpCode(200)
  setSecurityStep(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    const key = requiredString(body?.key, 'الخطوة');
    return this.account.setSecurityStep(user, key, body?.enabled === true, meta);
  }

  @Get('security/devices')
  devices(@CurrentUser() user: AuthUser, @Query('all') all?: string) {
    return this.account.devices(user, all === '1' || all === 'true');
  }

  @Post('security/devices/:id/revoke')
  @HttpCode(200)
  revokeDevice(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.account.revokeDevice(user, id, meta);
  }

  @Post('security/logout-all')
  @HttpCode(200)
  logoutAll(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.account.logoutAll(user, meta);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@CurrentUser() user: AuthUser, @Meta() meta: RequestMeta) {
    return this.account.logout(user, meta);
  }

  @Post('change-password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.account.changePassword(user, body, meta);
  }

  @Patch('preferences')
  @HttpCode(200)
  preferences(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.account.setPreferences(user, body, meta);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.account.me(user);
  }
}
