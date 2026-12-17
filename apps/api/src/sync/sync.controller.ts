import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { SyncService } from './sync.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

/**
 * استقبال البيانات اللي اتكتبت أوفلاين. كل عنصر بيجي بمفتاح من الجهاز،
 * فإعادة الإرسال بعد انقطاع مبتعملش تكرار.
 */
@Controller('sync')
export class SyncController {
  constructor(private sync: SyncService) {}

  @Post('case-notes')
  @Permissions('case:read')
  push(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.sync.pushCaseNote(user, body, meta);
  }

  @Get('case-notes')
  @Permissions('case:read')
  list(@CurrentUser() user: AuthUser, @Query('caseId') caseId?: string) {
    return this.sync.listCaseNotes(user, caseId);
  }
}
