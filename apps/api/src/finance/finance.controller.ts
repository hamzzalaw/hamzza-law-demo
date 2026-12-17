import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { FinanceService } from './finance.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('finance')
export class FinanceController {
  constructor(private finance: FinanceService) {}

  @Get('fees')
  @Permissions('financial:read')
  list(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.finance.list(user, query);
  }

  @Get('summary')
  @Permissions('financial:read')
  summary(@CurrentUser() user: AuthUser) {
    return this.finance.summary(user);
  }

  @Post('fees')
  @Permissions('financial:write')
  create(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.finance.create(user, body, meta);
  }

  @Patch('fees/:id')
  @HttpCode(200)
  @Permissions('financial:write')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.finance.update(user, id, body, meta);
  }

  @Delete('fees/:id')
  @HttpCode(200)
  @Permissions('financial:write')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.finance.cancel(user, id, meta);
  }

  @Post('fees/:id/payments')
  @Permissions('financial:write')
  addPayment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.finance.addPayment(user, id, body, meta);
  }

  @Get('payments/:id')
  @Permissions('financial:read')
  payment(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.finance.getPayment(user, id);
  }
}
