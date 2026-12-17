import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { DeliveryService } from './delivery.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('notifications')
export class DeliveryController {
  constructor(private delivery: DeliveryService) {}

  @Get('channels')
  @Permissions('settings:manage')
  channels(@CurrentUser() user: AuthUser) {
    return this.delivery.channels(user);
  }

  @Post('channels/:channel')
  @HttpCode(200)
  @Permissions('settings:manage')
  save(@CurrentUser() user: AuthUser, @Param('channel') channel: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.delivery.saveChannel(user, channel, body, meta);
  }

  @Get('deliveries')
  @Permissions('settings:manage')
  deliveries(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.delivery.deliveries(user, query);
  }

  @Post('deliveries/:id/retry')
  @HttpCode(200)
  @Permissions('settings:manage')
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.delivery.retry(user, id, meta);
  }
}
