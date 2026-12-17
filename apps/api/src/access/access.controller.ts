import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { AccessService } from './access.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('settings/access')
export class AccessController {
  constructor(private access: AccessService) {}

  @Get()
  @Permissions('settings:manage')
  get(@CurrentUser() user: AuthUser) {
    return this.access.get(user);
  }

  @Put()
  @Permissions('settings:manage')
  update(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.access.update(user, body, meta);
  }

  @Get('otp')
  @Permissions('settings:manage')
  otps(@CurrentUser() user: AuthUser) {
    return this.access.pendingOtps(user);
  }

  @Post('otp/:userId')
  @Permissions('settings:manage')
  issue(@CurrentUser() user: AuthUser, @Param('userId') userId: string, @Meta() meta: RequestMeta) {
    return this.access.issueOtpForUser(user, userId, meta);
  }
}
