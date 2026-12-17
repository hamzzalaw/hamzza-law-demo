import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { PushService } from './push.service';
import { CurrentUser, Meta } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';
import { AuditService } from '../common/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Controller('push')
export class PushController {
  constructor(private push: PushService, private audit: AuditService, private prisma: PrismaService) {}

  @Get('public-key')
  status() {
    return this.push.status();
  }

  @Get('subscriptions')
  list(@CurrentUser() user: AuthUser) {
    return this.push.list(user);
  }

  @Post('subscribe')
  @HttpCode(200)
  async subscribe(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    const res = await this.push.subscribe(user, body);
    await this.audit.log(this.prisma, user, meta, {
      action: 'PUSH_SUBSCRIBE',
      entityType: 'PushSubscription',
      entityId: res.id,
      after: { userAgent: body?.userAgent ?? null },
    });
    return res;
  }

  @Delete('subscribe')
  @HttpCode(200)
  async unsubscribe(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    const res = await this.push.unsubscribe(user, body?.endpoint);
    await this.audit.log(this.prisma, user, meta, {
      action: 'PUSH_UNSUBSCRIBE',
      entityType: 'PushSubscription',
      entityId: user.id,
      after: { removed: res.removed },
    });
    return res;
  }

  @Post('test')
  @HttpCode(200)
  test(@CurrentUser() user: AuthUser) {
    return this.push.sendToUser(user.id, {
      title: 'تنبيه تجريبي من HAMZZA LAW',
      body: 'لو الإشعار ده وصلك، يبقى التنبيهات على الموبايل شغالة.',
      url: '/notifications',
    });
  }
}
