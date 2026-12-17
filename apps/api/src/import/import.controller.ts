import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ImportService } from './import.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('import')
export class ImportController {
  constructor(private importer: ImportService) {}

  @Get('template')
  @Permissions('case:create')
  template(@Query('kind') kind?: string) {
    const k = kind === 'cases' ? 'cases' : 'clients';
    return { kind: k, filename: k === 'cases' ? 'cases-template.csv' : 'clients-template.csv', csv: this.importer.template(k) };
  }

  @Post('preview')
  @HttpCode(200)
  @Permissions('case:create')
  preview(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.importer.preview(user, String(body?.kind ?? 'clients'), String(body?.csv ?? ''));
  }

  @Post('commit')
  @Permissions('case:create')
  commit(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.importer.commit(user, String(body?.kind ?? 'clients'), String(body?.csv ?? ''), meta);
  }
}
