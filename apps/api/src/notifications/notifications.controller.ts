import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/types';

@Controller('notifications')
export class NotificationsController {
  constructor(private notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('unread') unread?: string) {
    return this.notifications.list(user, unread === '1' || unread === 'true');
  }

  @Post(':id/read')
  @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(user, id);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user);
  }

  /** Manual reminder pass (also runs on a server timer). */
  @Post('run')
  @HttpCode(200)
  @Permissions('settings:manage')
  run(@CurrentUser() user: AuthUser) {
    return this.notifications.runReminders(user.firmId);
  }
}
