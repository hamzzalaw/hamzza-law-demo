import { Controller, Get, Query } from '@nestjs/common';
import { CalendarService } from './calendar.service';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/types';

@Controller('calendar')
export class CalendarController {
  constructor(private calendar: CalendarService) {}

  @Get()
  @Permissions('calendar:read')
  range(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.calendar.range(user, query);
  }
}
