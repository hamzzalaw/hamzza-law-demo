import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CasesService } from './cases.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('cases')
export class CasesController {
  constructor(private cases: CasesService) {}

  @Get()
  @Permissions('case:read')
  list(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.cases.list(user, query);
  }

  @Post()
  @Permissions('case:create')
  create(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.cases.create(user, body, meta);
  }

  @Get(':id')
  @Permissions('case:read')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.cases.get(user, id);
  }

  @Patch(':id')
  @Permissions('case:update')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.cases.update(user, id, body, meta);
  }

  @Post(':id/status')
  @HttpCode(200)
  @Permissions('case:status')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.cases.changeStatus(user, id, body, meta);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @Permissions('case:archive')
  archive(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.cases.archive(user, id, body, meta);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @Permissions('case:restore')
  restore(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.cases.restore(user, id, body, meta);
  }
}
