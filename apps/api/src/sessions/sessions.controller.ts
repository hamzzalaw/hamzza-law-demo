import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { SessionsService } from './sessions.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('sessions')
export class SessionsController {
  constructor(private sessions: SessionsService) {}

  @Get('case/:caseId')
  @Permissions('session:read')
  list(@CurrentUser() user: AuthUser, @Param('caseId') caseId: string) {
    return this.sessions.list(user, caseId);
  }

  @Post()
  @Permissions('session:create')
  create(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.sessions.create(user, body, meta);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @Permissions('session:decision')
  decision(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.sessions.recordDecision(user, id, body, meta);
  }

  @Post(':id/missed')
  @HttpCode(200)
  @Permissions('session:decision')
  missed(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.sessions.markMissed(user, id, body, meta);
  }
}
