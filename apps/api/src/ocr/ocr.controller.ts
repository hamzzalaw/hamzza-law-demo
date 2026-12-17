import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { OcrService } from './ocr.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('ocr')
export class OcrController {
  constructor(private ocr: OcrService) {}

  @Get('search')
  @Permissions('document:read')
  search(@CurrentUser() user: AuthUser, @Query('q') q: string) {
    return this.ocr.search(user, q);
  }

  @Post(':documentId/run')
  @HttpCode(200)
  @Permissions('document:upload')
  run(@CurrentUser() user: AuthUser, @Param('documentId') documentId: string, @Meta() meta: RequestMeta) {
    return this.ocr.rerun(user, documentId, meta);
  }
}
