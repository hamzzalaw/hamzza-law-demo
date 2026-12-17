import { Controller, Get } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/types';

@Controller('dashboard')
export class DashboardController {
  constructor(private dashboard: DashboardService) {}

  @Get()
  @Permissions('case:read')
  summary(@CurrentUser() user: AuthUser) {
    return this.dashboard.summary(user);
  }
}
