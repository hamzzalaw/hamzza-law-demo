import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { DeadlinesService } from './deadlines.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('deadlines')
export class DeadlinesController {
  constructor(private deadlines: DeadlinesService) {}

  @Get()
  @Permissions('deadline:read')
  list(@CurrentUser() user: AuthUser) {
    return this.deadlines.list(user);
  }

  @Post(':id/review')
  @HttpCode(200)
  @Permissions('deadline:review')
  review(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.deadlines.review(user, id, body, meta);
  }

  @Post(':id/action')
  @HttpCode(200)
  @Permissions('deadline:review')
  action(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.deadlines.recordAction(user, id, body, meta);
  }
}
